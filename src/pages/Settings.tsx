import { useMemo, useRef, useState } from 'react';
import type { Cache, Ledger, Library, Settings as S } from '../types';
import { discoverLibraries } from '../zotero/libraries';
import { readTagList } from '../zotero/sync';
import { workId } from '../model/merge';

interface Props {
  settings: S;
  /** Libraries the key can read, as last discovered. */
  libraries: Library[];
  onLibraries?: (libs: Library[]) => void;
  cache: Cache | null;
  /** Per-library sync status, for troubleshooting. */
  syncStatus?: { name: string; papers: number; lastSync?: string; version: number; newest?: { title: string; dateAdded: string } }[];
  ledger: Ledger;
  onSave: (s: S) => void;
  onImport: (l: Ledger) => void;
  onResync: () => void;
  onReset: () => void;
  connectOnly?: boolean;
}

export function Settings({ settings, libraries, onLibraries, cache, syncStatus, ledger, onSave, onImport, onResync, onReset, connectOnly }: Props) {
  const [s, setS] = useState<S>(settings);
  const [status, setStatus] = useState<{ ok: boolean | 'warn'; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((p) => ({ ...p, [k]: v }));
  const [found, setFound] = useState<Library[]>(settings.demo ? [] : libraries);
  const own = `users/${s.userId.trim()}`;
  const chosen = s.libraries.length ? s.libraries : [own];
  const toggleLib = (id: string, on: boolean) => {
    const next = on ? [...new Set([...chosen, id])] : chosen.filter((x) => x !== id);
    if (next.length) set('libraries', next);
  };

  const types = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of Object.values(cache?.papers ?? {})) c.set(p.itemType, (c.get(p.itemType) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]);
  }, [cache]);

  const test = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const { username, libraries: libs } = await discoverLibraries(s);
      setFound(libs);
      if (!s.demo && s.userId.trim() === settings.userId.trim()) onLibraries?.(libs);
      // Drop selected libraries this key can't read.
      const keep = chosen.filter((id) => libs.some((l) => l.id === id));
      if (keep.length !== chosen.length) set('libraries', keep);
      const readOnly = libs.filter((l) => !l.canWrite);
      setStatus(readOnly.length
        ? { ok: 'warn', msg: `Connected as ${username}. Found ${libs.length} ${libs.length === 1 ? 'library' : 'libraries'}. This key can't write to ${readOnly.map((l) => l.name).join(', ')}, so you can't mark papers read there. Create a key with write access to fix that.` }
        : { ok: true, msg: `Connected as ${username}. Found ${libs.length} ${libs.length === 1 ? 'library' : 'libraries'}, all readable and writable. Choose which to include below.` });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const exportLedger = () => {
    const blob = new Blob([JSON.stringify({ app: 'paper-quest', version: 1, ledger }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `paper-quest-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importLedger = async (f: File) => {
    try {
      const json = JSON.parse(await f.text());
      if (json.app !== 'paper-quest' || typeof json.ledger !== 'object') throw new Error('Not a Paper Quest progress file.');
      onImport(json.ledger);
      setStatus({ ok: true, msg: `Imported ${Object.keys(json.ledger).length} read dates.` });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    }
  };

  const isLive = !settings.demo;

  // "Look up a paper": explain where a synced item ended up.
  const [lookup, setLookup] = useState('');
  const lookupResults = useMemo(() => {
    const q = lookup.trim().toLowerCase();
    if (q.length < 3 || !cache) return null;
    const all = Object.values(cache.papers);
    const readTags = readTagList(settings);
    const libName = (id?: string) => libraries.find((l) => l.id === id)?.name ?? id ?? '';
    return all
      .filter((p) => p.title.toLowerCase().includes(q))
      .slice(0, 10)
      .map((p) => {
        const copies = all.filter((o) => o.key !== p.key && workId(o) === workId(p));
        const status = settings.excludeTypes.includes(p.itemType)
          ? `hidden: the item type "${p.itemType}" is unticked under Item types to count`
          : ledger[p.key] || p.tags.some((t) => readTags.includes(t.toLowerCase()))
            ? 'read: it is in your Log, not the Backlog'
            : copies.some((c) => ledger[c.key])
              ? `read via its copy in ${libName(copies.find((c) => ledger[c.key])!.lib)}`
              : 'unread: in the Backlog';
        return { p, status, copies: copies.map((c) => libName(c.lib)) };
      });
  }, [lookup, cache, ledger, settings, libraries]);

  return (
    <div className="grid">
      <section className="card span-2">
        <h2>Connect your Zotero libraries</h2>
        <ol className="small steps">
          <li>Go to <a href="https://www.zotero.org/settings/keys" target="_blank" rel="noreferrer">zotero.org/settings/keys</a>. Your <strong>user ID</strong> is shown at the top.</li>
          <li>Click <em>Create new private key</em>. Tick <em>Allow library access</em> and <em>Allow write access</em>. For your groups, set <em>Default group permissions</em> to <em>Read/Write</em>. Save the key.</li>
          <li>Paste both values below and press <em>Test connection &amp; find libraries</em>, then tick your library and any groups to include.</li>
        </ol>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ ...s, demo: false });
          }}
        >
          <label>
            User ID
            <input inputMode="numeric" value={s.userId} onChange={(e) => set('userId', e.target.value)} placeholder="e.g. 1234567" required />
          </label>
          <label>
            API key
            <input type="password" autoComplete="off" value={s.apiKey} onChange={(e) => set('apiKey', e.target.value)} required />
          </label>
          <p className="muted small">
            Write access lets you mark papers as read here: the site adds your read tag to the item in Zotero and never changes anything else. Your key is stored only in this browser's local storage and is sent only to api.zotero.org. This site has no server.
          </p>
          <div className="row">
            <button type="button" className="button" onClick={test} disabled={testing || !s.apiKey || !s.userId}>
              {testing ? 'Checking…' : found.length ? 'Refresh libraries' : 'Test connection & find libraries'}
            </button>
            <button type="submit" className="button primary">Save &amp; sync</button>
          </div>
          {status && <p className={status.ok === true ? 'ok' : status.ok === 'warn' ? 'warn' : 'error'} role="status">{status.msg}</p>}
          {found.length > 0 && (
            <fieldset>
              <legend>Libraries to include</legend>
              <ul className="lib-list">
                {found.map((l) => (
                  <li key={l.id}>
                    <label>
                      <input type="checkbox" checked={chosen.includes(l.id)} onChange={(e) => toggleLib(l.id, e.target.checked)} />
                      {l.name}
                      <span className="muted small">{l.canWrite ? '· read & write' : '· read only'}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <span className="muted small">Your stats combine every library you tick. A paper that's in more than one library counts once.</span>
            </fieldset>
          )}
        </form>
      </section>

      {!connectOnly && <>
      <section className="card">
        <h2>Reading rules</h2>
        <div className="form">
          <label>
            Read tag(s)
            <input value={s.readTags} onChange={(e) => set('readTags', e.target.value)} />
            <span className="muted small">Separate tags with commas; case doesn't matter. Any item with one of these tags counts as read.</span>
          </label>
          <label>
            Week starts on
            <select value={s.weekStart} onChange={(e) => set('weekStart', Number(e.target.value) as 0 | 1)}>
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
            </select>
          </label>
          {types.length > 0 && (
            <fieldset>
              <legend>Item types to count</legend>
              {types.map(([t, n]) => (
                <label key={t} className="check">
                  <input
                    type="checkbox"
                    checked={!s.excludeTypes.includes(t)}
                    onChange={(e) => set('excludeTypes', e.target.checked ? s.excludeTypes.filter((x) => x !== t) : [...s.excludeTypes, t])}
                  />
                  {t.replace(/([A-Z])/g, ' $1').toLowerCase()} <span className="muted">({n})</span>
                </label>
              ))}
            </fieldset>
          )}
          <button className="button primary" onClick={() => onSave(s)}>Save</button>
        </div>
      </section>

      <section className="card">
        <h2>Your progress data</h2>
        <p className="muted small">
          Read dates are recorded in this browser the first time a sync sees a read tag. To move your history to another device, export it here and import it there.
        </p>
        <div className="row">
          <button className="button" onClick={exportLedger} disabled={!Object.keys(ledger).length}>Export progress</button>
          <button className="button" onClick={() => fileRef.current?.click()}>Import progress</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importLedger(e.target.files[0])} />
        </div>
        {isLive && (
          <>
            <h3>Sync status</h3>
            {syncStatus?.length ? (
              <table className="sync-table small">
                <thead><tr><th>Library</th><th>Papers</th><th>Newest item</th><th>Last synced</th></tr></thead>
                <tbody>
                  {syncStatus.map((l) => (
                    <tr key={l.name}>
                      <td>{l.name}</td>
                      <td>{l.papers}</td>
                      <td>{l.newest ? <><span title={l.newest.title}>{l.newest.title.length > 40 ? l.newest.title.slice(0, 40) + '…' : l.newest.title}</span><div className="muted">added {new Date(l.newest.dateAdded).toLocaleString()}</div></> : '–'}</td>
                      <td>{l.lastSync ? new Date(l.lastSync).toLocaleString() : 'never'}<div className="muted">version {l.version}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="muted small">Not synced yet.</p>}
            <label className="lookup">
              <span className="small">Look up a paper by title</span>
              <input type="search" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Type at least 3 letters of the title" />
            </label>
            {lookupResults && (lookupResults.length === 0 ? (
              <p className="warn small">
                No synced paper matches "{lookup.trim()}". The sync hasn't received it. Check it's in one of the ticked libraries above, then press Sync. If it's still missing, use Full re-sync below.
              </p>
            ) : (
              <ul className="lookup-results small">
                {lookupResults.map(({ p, status, copies }) => (
                  <li key={p.key}>
                    <strong>{p.title}</strong>
                    <div className="muted">
                      {libraries.find((l) => l.id === p.lib)?.name ?? p.lib} · {p.itemType} · added {new Date(p.dateAdded).toLocaleString()}
                      {copies.length > 0 && <> · also in {copies.join(', ')} (counted once)</>}
                    </div>
                    <div>{status}</div>
                  </li>
                ))}
              </ul>
            ))}
            <p className="muted small">
              The app syncs when it opens, when you switch back to it, and every 5 minutes while it's open. If a paper you just added isn't in the newest item above, press Sync. Papers count once even if they're in several libraries.
            </p>
            <h3>Troubleshooting</h3>
            <div className="row">
              <button className="button" onClick={onResync}>Full re-sync</button>
              <button className="button danger" onClick={() => confirm('Delete the cached library and all recorded read dates for this library? Export first if you want to keep them.') && onReset()}>Reset everything</button>
            </div>
            <p className="muted small">A full re-sync downloads the library again and keeps your recorded read dates.</p>
          </>
        )}
      </section>
      </>}
    </div>
  );
}
