import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Cache, Ledger, Settings as S } from './types';
import { emptyCache } from './types';
import {
  clearAll, clearCache, isConfigured, loadCache, loadLedger, loadSeen, loadSettings,
  saveCache, saveLedger, saveSeen, saveSettings,
} from './store/db';
import { getKeyAccess, libraryId } from './zotero/api';
import { setReadTag } from './zotero/write';
import { paperXP } from './model/game';
import { ReadCtx, type ReadActions } from './components/ReadButtons';
import { readTagList, sync, type SyncProgress } from './zotero/sync';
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

export default function App() {
  const [settings, setSettings] = useState<S>(loadSettings);
  const route = useHash();
  const lib = libraryId(settings);
  const configured = isConfigured(settings);
  const [cache, setCache] = useState<Cache | null>(null);
  const [ledger, setLedger] = useState<Ledger>({});
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [error, setError] = useState('');
  const [, tick] = useState(0);
  const toast = useToast();
  const syncing = useRef(false);
  const [access, setAccess] = useState<{ canWrite: boolean; whyNot: string }>({ canWrite: false, whyNot: 'Checking key permissions…' });

  // Latest state for async actions (e.g. an Undo clicked several seconds after Mark read).
  const cacheRef = useRef(cache);
  const ledgerRef = useRef(ledger);
  cacheRef.current = cache;
  ledgerRef.current = ledger;

  const runSync = useCallback(async (s: S, c: Cache, l: Ledger) => {
    if (s.demo || syncing.current) return;
    syncing.current = true;
    setError('');
    setProgress({ phase: 'Connecting', done: 0, total: 0 });
    const libId = libraryId(s);
    try {
      const res = await sync(s, c, l, setProgress);
      await saveCache(libId, res.cache);
      await saveLedger(libId, res.ledger);
      setCache(res.cache);
      setLedger(res.ledger);
      const fresh = res.newlyRead.map((k) => res.cache.papers[k]).filter(Boolean);
      fresh.slice(0, 3).forEach((p) => toast({ icon: '📄', title: 'Paper finished! +XP', body: p.title }, true));
      if (fresh.length > 3) toast({ icon: '📚', title: `…and ${fresh.length - 3} more papers` });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      syncing.current = false;
      setProgress(null);
    }
  }, [toast]);

  // Load this library's data when the library changes.
  useEffect(() => {
    let cancelled = false;
    setCache(null);
    setLedger({});
    if (!configured) return;
    if (settings.demo) {
      const demo = makeDemo();
      setCache(demo.cache);
      setLedger(demo.ledger);
      return;
    }
    Promise.all([loadCache(lib), loadLedger(lib)]).then(([c, l]) => {
      if (cancelled) return;
      setCache(c);
      setLedger(l);
      if (!c.lastSync || Date.now() - Date.parse(c.lastSync) > AUTO_SYNC_MS) runSync(settings, c, l);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, configured, settings.demo]);

  // Does the key allow writing tags?
  useEffect(() => {
    if (!configured) return;
    if (settings.demo) {
      setAccess({ canWrite: true, whyNot: '' });
      return;
    }
    let cancelled = false;
    setAccess({ canWrite: false, whyNot: 'Checking key permissions…' });
    getKeyAccess(settings)
      .then(({ canWrite }) => !cancelled && setAccess({
        canWrite,
        whyNot: canWrite ? '' : 'Your API key is read-only. Create a key with "Allow write access" and add it in Settings.',
      }))
      .catch((e) => !cancelled && setAccess({ canWrite: false, whyNot: `Couldn't check key permissions: ${(e as Error).message}` }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, configured, settings.demo, settings.apiKey]);

  // Refresh "synced x ago" and catch day rollovers.
  useEffect(() => {
    const iv = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(iv);
  }, []);

  const derived = useMemo(
    () => cache && derive(cache, ledger, { readTags: readTagList(settings), weekStart: settings.weekStart, excludeTypes: settings.excludeTypes }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cache, ledger, settings.readTags, settings.weekStart, settings.excludeTypes, new Date().toDateString()],
  );
  const badges = useMemo(() => (derived ? badgeStatuses(derived) : []), [derived]);

  // Celebrate newly unlocked badges and level-ups (silently record the starting point on first load).
  useEffect(() => {
    if (!derived || !cache?.lastSync) return;
    const unlocked = badges.filter((b) => b.unlocked).map((b) => b.badge.id);
    const seen = loadSeen(lib);
    if (seen) {
      const fresh = badges.filter((b) => b.unlocked && !seen.badges.includes(b.badge.id));
      fresh.forEach((b) => toast({ icon: b.badge.icon, title: `Badge unlocked: ${b.badge.name}`, body: b.badge.desc }, true));
      if (derived.level.level > seen.level) {
        toast({ icon: '⬆️', title: `Level ${derived.level.level}!`, body: `You are now a ${derived.level.title}.` }, true);
      }
    }
    saveSeen(lib, { badges: [...new Set([...(seen?.badges ?? []), ...unlocked])], level: Math.max(seen?.level ?? 0, derived.level.level) });
  }, [badges, derived, lib, cache?.lastSync, toast]);

  const save = (s: S) => {
    const prev = settings;
    saveSettings(s);
    setSettings(s);
    const sameLib = libraryId(s) === libraryId(prev) && s.demo === prev.demo;
    if (sameLib && cache && !s.demo) {
      let l = ledger;
      if (s.readTags !== prev.readTags) {
        // Papers that match a newly configured tag were read before: treat as backfill, not "today".
        l = updateLedger(ledger, cache, readTagList(s), true).ledger;
        setLedger(l);
        saveLedger(lib, l);
      }
      if (s.apiKey !== prev.apiKey) runSync(s, cache, l);
    }
    if (!sameLib) window.location.hash = '#/';
    else toast({ icon: '✅', title: 'Settings saved' });
  };

  const setReadDate = (key: string, iso: string) => {
    const l = { ...ledger, [key]: { date: iso, source: 'manual' as const } };
    setLedger(l);
    if (!settings.demo) saveLedger(lib, l);
  };

  /** Apply a local change to cache + ledger and persist it (live mode only). */
  const commit = (c: Cache, l: Ledger) => {
    cacheRef.current = c;
    ledgerRef.current = l;
    setCache(c);
    setLedger(l);
    if (!settings.demo) {
      saveCache(lib, c);
      saveLedger(lib, l);
    }
  };

  const readTagsLower = readTagList(settings);
  const firstReadTag = settings.readTags.split(',').map((t) => t.trim()).find(Boolean) ?? 'read';

  const setRead = async (key: string, read: boolean) => {
    const c0 = cacheRef.current;
    const l0 = ledgerRef.current;
    const p = c0?.papers[key];
    if (!c0 || !p) return;
    const now = new Date().toISOString();
    const tags = read ? [...p.tags, firstReadTag] : p.tags.filter((t) => !readTagsLower.includes(t.toLowerCase()));
    const l1 = { ...l0 };
    if (read) l1[key] = l0[key] ?? { date: now, source: 'detected' };
    else delete l1[key];
    // Optimistic update, rolled back if Zotero refuses.
    commit({ ...c0, papers: { ...c0.papers, [key]: { ...p, tags, dateModified: now } } }, l1);
    try {
      if (!settings.demo) {
        const res = await setReadTag(settings, key, read);
        const c = cacheRef.current!;
        commit({ ...c, papers: { ...c.papers, [key]: { ...c.papers[key], tags: res.tags, dateModified: res.dateModified ?? now } } }, ledgerRef.current);
      }
      if (read) {
        toast({
          icon: '📄',
          title: `Paper finished! +${paperXP(p).total} XP`,
          body: p.title,
          action: { label: 'Undo', onClick: () => setRead(key, false) },
        }, true);
      } else {
        toast({ icon: '↩️', title: 'Marked as unread', body: p.title });
      }
    } catch (e) {
      const c = cacheRef.current!;
      const l = { ...ledgerRef.current };
      if (l0[key]) l[key] = l0[key];
      else delete l[key];
      commit({ ...c, papers: { ...c.papers, [key]: p } }, l);
      toast({ icon: '⚠️', title: read ? "Couldn't mark as read" : "Couldn't unmark", body: (e as Error).message });
    }
  };

  const readActions: ReadActions = {
    canWrite: access.canWrite,
    whyNot: access.whyNot,
    markRead: (k) => setRead(k, true),
    unmarkRead: (k) => setRead(k, false),
  };

  const importLedger = (incoming: Ledger) => {
    const l = { ...ledger };
    for (const [k, e] of Object.entries(incoming)) {
      if (!l[k] || l[k].source === 'backfill') l[k] = e;
    }
    setLedger(l);
    if (!settings.demo) saveLedger(lib, l);
  };

  if (!configured) {
    return <Welcome onDemo={() => save({ ...settings, demo: true })} settingsForm={<Settings connectOnly settings={settings} cache={null} ledger={{}} onSave={save} onImport={() => {}} onResync={() => {}} onReset={() => {}} />} />;
  }

  const page = route.split('/')[0];
  const showBackfill = derived?.hasBackfill && !settings.demo && !localStorage.getItem(`pq.backfillNote:${lib}`);

  return (
    <ReadCtx.Provider value={readActions}>
    <div className="app">
      <header className="topbar">
        <a href="#/" className="logo">📚 <span>Paper Quest</span></a>
        <nav>
          {ROUTES.map(([r, name]) => (
            <a key={r} href={`#/${r}`} className={page === r ? 'active' : ''} aria-current={page === r ? 'page' : undefined}>{name}</a>
          ))}
        </nav>
        <div className="topbar-right">
          {derived && (
            <>
              <span className="chip" title="Daily streak">🔥 {derived.streak.current}</span>
              <span className="chip" title={`${derived.level.title}: ${derived.level.totalXP} XP`}>Lv {derived.level.level}</span>
            </>
          )}
          {!settings.demo && (
            <button className="button sync" onClick={() => cache && runSync(settings, cache, ledger)} disabled={!!progress || !cache}
              title={cache?.lastSync ? `Last synced ${new Date(cache.lastSync).toLocaleString()}` : 'Never synced'}>
              <span className={progress ? 'spin' : ''}>↻</span>{' '}
              {progress ? `${progress.phase}${progress.total ? ` ${progress.done}/${progress.total}` : '…'}` : cache?.lastSync ? `Synced ${relativeDay(new Date(cache.lastSync), new Date()) === 'today' ? agoShort(cache.lastSync) : relativeDay(new Date(cache.lastSync), new Date())}` : 'Sync'}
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
            Sync failed: {error} <a href="#/settings">Check settings</a>
          </div>
        )}
        {showBackfill && (
          <div className="banner">
            Papers you had already tagged before this first sync have <strong>approximate</strong> read dates (≈), taken from when each item was last modified or annotated. From now on, a new read is dated when its tag appears. You can correct dates in the <a href="#/log">Log</a>.{' '}
            <button className="link" onClick={() => { localStorage.setItem(`pq.backfillNote:${lib}`, '1'); tick((n) => n + 1); }}>Dismiss</button>
          </div>
        )}
        {!derived ? (
          <div className="loading">{progress ? `Syncing your library: ${progress.phase} ${progress.done}/${progress.total || '?'}` : 'Loading…'}</div>
        ) : page === 'settings' ? (
          <Settings settings={settings} cache={cache} ledger={ledger} onSave={save} onImport={importLedger}
            onResync={async () => { await clearCache(lib); const c = emptyCache(); setCache(c); runSync(settings, c, ledger); }}
            onReset={async () => { await clearAll(lib); const c = emptyCache(); setCache(c); setLedger({}); runSync(settings, c, {}); }} />
        ) : page === 'stats' ? (
          <Stats d={derived} weekStart={settings.weekStart} />
        ) : page === 'backlog' ? (
          <Backlog d={derived} cache={cache!} settings={settings} />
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
    </ReadCtx.Provider>
  );
}

function agoShort(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
}
