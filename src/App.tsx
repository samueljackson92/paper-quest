import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Cache, Ledger, Library, Paper, Settings as S } from './types';
import { emptyCache } from './types';
import {
  DEMO_LIBS, clearAll, clearCache, isConfigured, loadCache, loadLedger, loadLibraries, loadSeen, loadSettings,
  saveCache, saveLedger, saveLibraries, saveSeen, saveSettings, selectedLibraries,
} from './store/db';
import { accountId } from './zotero/api';
import { discoverLibraries } from './zotero/libraries';
import { SEP, itemId, mergeCaches } from './model/merge';
import { LibrariesCtx } from './components/PaperRow';
import { setReadTag } from './zotero/write';
import { paperXP } from './model/game';
import { ReadCtx, type ReadActions } from './components/ReadButtons';
import { readTagList, syncAll, type SyncProgress } from './zotero/sync';
import { updateLedger } from './model/readEvents';
import { derive } from './model/stats';
import { badgeStatuses } from './model/badges';
import { makeDemo } from './model/demo';
import { relativeDay } from './model/dates';
import { useToast } from './components/Toasts';
import { Dashboard } from './pages/Dashboard';
import { Stats } from './pages/Stats';
import { Backlog } from './pages/Backlog';
import { Badges } from './pages/Badges';
import { Log } from './pages/Log';
import { Settings } from './pages/Settings';
import { Welcome } from './pages/Welcome';
import { InstallButton } from './pwa';

const ROUTES = [
  ['', 'Dashboard'],
  ['backlog', 'Backlog'],
  ['stats', 'Stats'],
  ['badges', 'Badges'],
  ['log', 'Log'],
  ['settings', 'Settings'],
] as const;

function useHash() {
  const get = () => window.location.hash.replace(/^#\/?/, '');
  const [h, setH] = useState(get);
  useEffect(() => {
    const on = () => {
      setH(get());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
}

const AUTO_SYNC_MS = 5 * 60_000;
/** While the app is open: sync when it regains focus (if idle this long), and periodically. */
const FOCUS_SYNC_MS = 60_000;
const PERIODIC_SYNC_MS = 5 * 60_000;

export default function App() {
  const [settings, setSettings] = useState<S>(loadSettings);
  const route = useHash();
  const account = accountId(settings);
  const configured = isConfigured(settings);
  const selected = selectedLibraries(settings);
  const selectedKey = selected.join(',');
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [accessChecked, setAccessChecked] = useState(false);
  const [caches, setCaches] = useState<Record<string, Cache> | null>(null);
  const [ledger, setLedger] = useState<Ledger>({});
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [error, setError] = useState('');
  const [, tick] = useState(0);
  const toast = useToast();
  const syncing = useRef(false);
  const lastSyncStart = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Latest state for async actions (e.g. an Undo clicked several seconds after Mark read).
  const cachesRef = useRef(caches);
  const ledgerRef = useRef(ledger);
  cachesRef.current = caches;
  ledgerRef.current = ledger;

  /** The selected libraries, with names once known. */
  const activeLibs: Library[] = useMemo(
    () => selected.map((id) => libraries.find((l) => l.id === id) ?? { id, name: id.startsWith('users/') ? 'My Library' : id.replace('groups/', 'Group '), canWrite: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedKey, libraries],
  );

  const runSync = useCallback(async (s: S, c: Record<string, Cache>, l: Ledger) => {
    if (s.demo || syncing.current) return;
    syncing.current = true;
    lastSyncStart.current = Date.now();
    setError('');
    setProgress({ phase: 'Connecting', done: 0, total: 0 });
    const acct = accountId(s);
    try {
      const { libraries: found } = await discoverLibraries(s);
      setLibraries(found);
      setAccessChecked(true);
      await saveLibraries(acct, found);
      const wanted = selectedLibraries(s);
      const libs = found.filter((lib) => wanted.includes(lib.id));
      const missing = wanted.filter((id) => !found.some((lib) => lib.id === id));
      const res = await syncAll(s, libs, c, l, setProgress);
      for (const lib of libs) if (res.caches[lib.id] !== c[lib.id]) await saveCache(lib.id, res.caches[lib.id]);
      await saveLedger(acct, res.ledger);
      setCaches(res.caches);
      setLedger(res.ledger);
      const fresh = res.newlyRead.map((id) => {
        const i = id.indexOf(SEP);
        return res.caches[id.slice(0, i)]?.papers[id.slice(i + 1)];
      }).filter(Boolean);
      fresh.slice(0, 3).forEach((p) => toast({ icon: '📄', title: 'Paper finished! +XP', body: p!.title }, true));
      if (fresh.length > 3) toast({ icon: '📚', title: `…and ${fresh.length - 3} more papers` });
      const problems = [
        ...res.errors.map((e) => `${e.lib.name}: ${e.message}`),
        ...missing.map((id) => `${id}: this key can no longer read it (deselect it in Settings).`),
      ];
      if (problems.length) setError(problems.join(' · '));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      syncing.current = false;
      setProgress(null);
    }
  }, [toast]);

  // Load the selected libraries' data when the account or selection changes.
  useEffect(() => {
    let cancelled = false;
    setCaches(null);
    setLedger({});
    setAccessChecked(false);
    if (!configured) return;
    if (settings.demo) {
      const demo = makeDemo();
      setLibraries(DEMO_LIBS);
      setAccessChecked(true);
      setCaches(demo.caches);
      setLedger(demo.ledger);
      return;
    }
    (async () => {
      const [libs, l, ...cs] = await Promise.all([loadLibraries(account), loadLedger(account, selected), ...selected.map(loadCache)]);
      if (cancelled) return;
      const c = Object.fromEntries(selected.map((id, i) => [id, cs[i]]));
      if (libs) setLibraries(libs);
      setCaches(c);
      setLedger(l);
      // Always sync on load: it refreshes the key's permissions and is cheap when nothing changed.
      const stale = cs.some((x) => !x.lastSync || Date.now() - Date.parse(x.lastSync) > AUTO_SYNC_MS);
      if (stale || !libs) runSync(settings, c, l);
      else {
        discoverLibraries(settings).then(({ libraries: found }) => {
          if (cancelled) return;
          setLibraries(found);
          setAccessChecked(true);
          saveLibraries(account, found);
        }).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, configured, settings.demo, selectedKey]);

  // Keep the library fresh while the app is open: on focus, and every few minutes while visible.
  useEffect(() => {
    if (!configured || settings.demo) return;
    const maybeSync = (minGap: number) => {
      if (document.visibilityState !== 'visible' || !cachesRef.current) return;
      if (Date.now() - lastSyncStart.current < minGap) return;
      runSync(settingsRef.current, cachesRef.current, ledgerRef.current);
    };
    const onFocus = () => maybeSync(FOCUS_SYNC_MS);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const iv = setInterval(() => maybeSync(PERIODIC_SYNC_MS), PERIODIC_SYNC_MS);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      clearInterval(iv);
    };
  }, [configured, settings.demo, runSync]);

  // Refresh "synced x ago" and catch day rollovers.
  useEffect(() => {
    const iv = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(iv);
  }, []);

  const merged = useMemo(
    () => caches && mergeCaches(activeLibs.filter((l) => caches[l.id]).map((lib) => ({ lib, cache: caches[lib.id] }))),
    [caches, activeLibs],
  );
  const derived = useMemo(
    () => merged && derive(merged, ledger, {
      readTags: readTagList(settings), weekStart: settings.weekStart, excludeTypes: settings.excludeTypes,
      // Show your own library's copy of a duplicated paper, then ones you can edit.
      preferLibs: [...activeLibs].sort((a, b) => Number(b.id.startsWith('users/')) - Number(a.id.startsWith('users/')) || Number(b.canWrite) - Number(a.canWrite)).map((l) => l.id),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [merged, ledger, activeLibs, settings.readTags, settings.weekStart, settings.excludeTypes, new Date().toDateString()],
  );
  const badges = useMemo(() => (derived ? badgeStatuses(derived) : []), [derived]);

  // Celebrate newly unlocked badges and level-ups (silently record the starting point on first load).
  useEffect(() => {
    if (!derived || !merged?.lastSync) return;
    const unlocked = badges.filter((b) => b.unlocked).map((b) => b.badge.id);
    const seen = loadSeen(account);
    if (seen) {
      const fresh = badges.filter((b) => b.unlocked && !seen.badges.includes(b.badge.id));
      fresh.forEach((b) => toast({ icon: b.badge.icon, title: `Badge unlocked: ${b.badge.name}`, body: b.badge.desc }, true));
      if (derived.level.level > seen.level) {
        toast({ icon: '⬆️', title: `Level ${derived.level.level}!`, body: `You are now a ${derived.level.title}.` }, true);
      }
    }
    saveSeen(account, { badges: [...new Set([...(seen?.badges ?? []), ...unlocked])], level: Math.max(seen?.level ?? 0, derived.level.level) });
  }, [badges, derived, account, merged?.lastSync, toast]);

  const save = (s: S) => {
    const prev = settings;
    saveSettings(s);
    setSettings(s);
    const sameAccount = accountId(s) === accountId(prev) && s.demo === prev.demo;
    const sameLibs = selectedLibraries(s).join(',') === selectedKey;
    if (sameAccount && caches && !s.demo) {
      let l = ledger;
      if (s.readTags !== prev.readTags) {
        // Papers that match a newly configured tag were read before: treat as backfill, not "today".
        for (const [lib, c] of Object.entries(caches)) l = updateLedger(l, c, readTagList(s), true, lib).ledger;
        setLedger(l);
        saveLedger(account, l);
      }
      // A changed selection reloads (and syncs) via the load effect.
      if (s.apiKey !== prev.apiKey && sameLibs) runSync(s, caches, l);
    }
    if (!sameAccount) window.location.hash = '#/';
    else toast({ icon: '✅', title: 'Settings saved' });
  };

  const setReadDate = (key: string, iso: string) => {
    const l = { ...ledger, [key]: { date: iso, source: 'manual' as const } };
    setLedger(l);
    if (!settings.demo) saveLedger(account, l);
  };

  /** Apply a local change to one library's cache + the ledger, and persist it (live mode only). */
  const commit = (lib: string, c: Cache, l: Ledger) => {
    const all = { ...cachesRef.current, [lib]: c };
    cachesRef.current = all;
    ledgerRef.current = l;
    setCaches(all);
    setLedger(l);
    if (!settings.demo) {
      saveCache(lib, c);
      saveLedger(account, l);
    }
  };

  const readTagsLower = readTagList(settings);
  const firstReadTag = settings.readTags.split(',').map((t) => t.trim()).find(Boolean) ?? 'read';
  const split = (id: string) => [id.slice(0, id.indexOf(SEP)), id.slice(id.indexOf(SEP) + 1)] as const;

  /** Add/remove the read tag on one copy. Optimistic; rolled back and rethrown if Zotero refuses. */
  const setReadOne = async (id: string, read: boolean) => {
    const [lib, itemKey] = split(id);
    const c0 = cachesRef.current?.[lib];
    const l0 = ledgerRef.current;
    const p = c0?.papers[itemKey];
    if (!c0 || !p) return;
    const now = new Date().toISOString();
    const tags = read ? [...p.tags, firstReadTag] : p.tags.filter((t) => !readTagsLower.includes(t.toLowerCase()));
    const l1 = { ...l0 };
    if (read) l1[id] = l0[id] ?? { date: now, source: 'detected' };
    else delete l1[id];
    commit(lib, { ...c0, papers: { ...c0.papers, [itemKey]: { ...p, tags, dateModified: now } } }, l1);
    try {
      if (settings.demo) return;
      const res = await setReadTag(settings, lib, itemKey, read);
      const c = cachesRef.current![lib];
      commit(lib, { ...c, papers: { ...c.papers, [itemKey]: { ...c.papers[itemKey], tags: res.tags, dateModified: res.dateModified ?? now } } }, ledgerRef.current);
    } catch (e) {
      const c = cachesRef.current![lib];
      const l = { ...ledgerRef.current };
      if (l0[id]) l[id] = l0[id];
      else delete l[id];
      commit(lib, { ...c, papers: { ...c.papers, [itemKey]: p } }, l);
      throw e;
    }
  };

  const markRead = async (id: string) => {
    const [lib, itemKey] = split(id);
    const p = cachesRef.current?.[lib]?.papers[itemKey];
    if (!p) return;
    try {
      await setReadOne(id, true);
      toast({
        icon: '📄',
        title: `Paper finished! +${paperXP(p).total} XP`,
        body: p.title,
        action: { label: 'Undo', onClick: () => unmarkRead([id]) },
      }, true);
    } catch (e) {
      toast({ icon: '⚠️', title: "Couldn't mark as read", body: (e as Error).message });
    }
  };

  const unmarkRead = async (ids: string[]) => {
    const [lib, itemKey] = split(ids[0]);
    const title = cachesRef.current?.[lib]?.papers[itemKey]?.title;
    try {
      for (const id of ids) await setReadOne(id, false);
      toast({ icon: '↩️', title: 'Marked as unread', body: title });
    } catch (e) {
      toast({ icon: '⚠️', title: "Couldn't unmark", body: (e as Error).message });
    }
  };

  const readActions: ReadActions = {
    whyNot: (id) => {
      if (settings.demo) return '';
      const lib = libraries.find((l) => l.id === split(id)[0]);
      if (!accessChecked) return 'Checking key permissions…';
      if (!lib?.canWrite) return `Your API key can't write to ${lib?.name ?? 'this library'}. Create a key with "Allow write access" (and Read/Write group permissions) and add it in Settings.`;
      return '';
    },
    markRead,
    unmarkRead,
  };

  const importLedger = (incoming: Ledger) => {
    const l = { ...ledger };
    for (const [k0, e] of Object.entries(incoming)) {
      const k = k0.includes(SEP) ? k0 : itemId(account, k0); // v1 export: bare keys from your own library
      if (!l[k] || l[k].source === 'backfill') l[k] = e;
    }
    setLedger(l);
    if (!settings.demo) saveLedger(account, l);
  };

  if (!configured) {
    return <Welcome onDemo={() => save({ ...settings, demo: true })} settingsForm={<Settings connectOnly settings={settings} libraries={[]} cache={null} ledger={{}} onSave={save} onImport={() => {}} onResync={() => {}} onReset={() => {}} />} />;
  }

  const page = route.split('/')[0];
  const showBackfill = derived?.hasBackfill && !settings.demo && !localStorage.getItem(`pq.backfillNote:${account}`);

  return (
    <ReadCtx.Provider value={readActions}>
    <LibrariesCtx.Provider value={activeLibs}>
    <div className="app">
      <header className="topbar">
        <a href="#/" className="logo">📚 <span>Paper Quest</span></a>
        <nav>
          {ROUTES.map(([r, name]) => (
            <a key={r} href={`#/${r}`} className={page === r ? 'active' : ''} aria-current={page === r ? 'page' : undefined}>{name}</a>
          ))}
        </nav>
        <div className="topbar-right">
          <InstallButton />
          {derived && (
            <>
              <span className="chip" title="Daily streak">🔥 {derived.streak.current}</span>
              <span className="chip" title={`${derived.level.title}: ${derived.level.totalXP} XP`}>Lv {derived.level.level}</span>
            </>
          )}
          {!settings.demo && (
            <button className="button sync" onClick={() => caches && runSync(settings, caches, ledger)} disabled={!!progress || !caches}
              title={merged?.lastSync ? `Last synced ${new Date(merged.lastSync).toLocaleString()}` : 'Never synced'}>
              <span className={progress ? 'spin' : ''}>↻</span>{' '}
              {progress ? `${progress.phase}${progress.total ? ` ${progress.done}/${progress.total}` : '…'}` : merged?.lastSync ? `Synced ${relativeDay(new Date(merged.lastSync), new Date()) === 'today' ? agoShort(merged.lastSync) : relativeDay(new Date(merged.lastSync), new Date())}` : 'Sync'}
            </button>
          )}
        </div>
      </header>

      <main>
        {settings.demo && (
          <div className="banner">
            You're looking at <strong>demo data</strong>.{' '}
            <button className="link" onClick={() => save({ ...settings, demo: false })}>Connect your Zotero library →</button>
          </div>
        )}
        {error && (
          <div className="banner error" role="alert">
            Sync problem: {error} <a href="#/settings">Check settings</a>
          </div>
        )}
        {showBackfill && (
          <div className="banner">
            Papers you had already tagged before this first sync have <strong>approximate</strong> read dates (≈), taken from when each item was last modified or annotated. From now on, a new read is dated when its tag appears. You can correct dates in the <a href="#/log">Log</a>.{' '}
            <button className="link" onClick={() => { localStorage.setItem(`pq.backfillNote:${account}`, '1'); tick((n) => n + 1); }}>Dismiss</button>
          </div>
        )}
        {!derived ? (
          <div className="loading">{progress ? `Syncing: ${progress.phase} ${progress.done}/${progress.total || '?'}` : 'Loading…'}</div>
        ) : page === 'settings' ? (
          <Settings settings={settings} libraries={libraries} cache={merged} ledger={ledger}
            syncStatus={activeLibs.filter((l) => caches?.[l.id]).map((l) => {
              const c = caches![l.id];
              const newest = Object.values(c.papers).reduce<Paper | undefined>((m, p) => (!m || p.dateAdded > m.dateAdded ? p : m), undefined);
              return { name: l.name, papers: Object.keys(c.papers).length, lastSync: c.lastSync, version: c.libraryVersion, newest: newest && { title: newest.title, dateAdded: newest.dateAdded } };
            })} onSave={save} onImport={importLedger}
            onLibraries={(found) => { setLibraries(found); setAccessChecked(true); saveLibraries(account, found); }}
            onResync={async () => {
              for (const id of selected) await clearCache(id);
              const c = Object.fromEntries(selected.map((id) => [id, emptyCache()]));
              setCaches(c);
              runSync(settings, c, ledger);
            }}
            onReset={async () => {
              await clearAll(account, selected);
              const c = Object.fromEntries(selected.map((id) => [id, emptyCache()]));
              setCaches(c);
              setLedger({});
              runSync(settings, c, {});
            }} />
        ) : page === 'stats' ? (
          <Stats d={derived} weekStart={settings.weekStart} />
        ) : page === 'backlog' ? (
          <Backlog d={derived} cache={merged!} settings={settings} />
        ) : page === 'badges' ? (
          <Badges d={derived} badges={badges} />
        ) : page === 'log' ? (
          <Log d={derived} settings={settings} onSetDate={setReadDate} />
        ) : (
          <Dashboard d={derived} settings={settings} badges={badges} />
        )}
      </main>
      <footer className="muted small">
        Paper Quest runs entirely in your browser. Your data goes only to api.zotero.org.
      </footer>
    </div>
    </LibrariesCtx.Provider>
    </ReadCtx.Provider>
  );
}

function agoShort(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
}
