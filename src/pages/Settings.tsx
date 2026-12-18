import { useMemo, useRef, useState } from 'react';
import type { Cache, Ledger, Settings as S } from '../types';
import { testConnection } from '../zotero/api';

interface Props {
  settings: S;
  cache: Cache | null;
  ledger: Ledger;
  onSave: (s: S) => void;
  onImport: (l: Ledger) => void;
  onResync: () => void;
  onReset: () => void;
  connectOnly?: boolean;
}

export function Settings({ settings, cache, ledger, onSave, onImport, onResync, onReset, connectOnly }: Props) {
  const [s, setS] = useState<S>(settings);
  const [status, setStatus] = useState<{ ok: boolean | 'warn'; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((p) => ({ ...p, [k]: v }));

  const types = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of Object.values(cache?.papers ?? {})) c.set(p.itemType, (c.get(p.itemType) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]);
  }, [cache]);

  const test = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const { username, canWrite } = await testConnection(s);
      setStatus(canWrite
        ? { ok: true, msg: `Connected as ${username}. ✓ can read · ✓ can write` }
        : { ok: 'warn', msg: `Connected as ${username}. ✓ can read · ✗ can't write. You'll need a key with write access to mark papers as read here.` });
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

  return (
    <div className="grid">
      <section className="card span-2">
        <h2>Connect your Zotero library</h2>
        <ol className="small steps">
          <li>Go to <a href="https://www.zotero.org/settings/keys" target="_blank" rel="noreferrer">zotero.org/settings/keys</a>. Your <strong>user ID</strong> is shown at the top.</li>
          <li>Click <em>Create new private key</em>. Tick <em>Allow library access</em> and <em>Allow write access</em>. For a group library, also set <em>Default group permissions</em> to <em>Read/Write</em>. Save the key.</li>
          <li>Paste both values below.</li>
        </ol>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ ...s, demo: false });
          }}
        >
          <label>
            Library
            <select value={s.libraryType} onChange={(e) => set('libraryType', e.target.value as S['libraryType'])}>
              <option value="user">My library</option>
              <option value="group">A group library</option>
            </select>
          </label>
          <label>
            User ID
            <input inputMode="numeric" value={s.userId} onChange={(e) => set('userId', e.target.value)} placeholder="e.g. 1234567" required={s.libraryType === 'user'} />
          </label>
          {s.libraryType === 'group' && (
            <label>
              Group ID
              <input inputMode="numeric" value={s.groupId} onChange={(e) => set('groupId', e.target.value)} placeholder="From the group's URL" required />
            </label>
          )}
          <label>
            API key
            <input type="password" autoComplete="off" value={s.apiKey} onChange={(e) => set('apiKey', e.target.value)} required />
          </label>
          <p className="muted small">
            Write access lets you mark papers as read here: the site adds your read tag to the item in Zotero and never changes anything else. Your key is stored only in this browser's local storage and is sent only to api.zotero.org. This site has no server.
          </p>
          <div className="row">
            <button type="button" className="button" onClick={test} disabled={testing || !s.apiKey}>
              {testing ? 'Testing…' : 'Test connection'}
            </button>
            <button type="submit" className="button primary">Save &amp; sync</button>
          </div>
          {status && <p className={status.ok === true ? 'ok' : status.ok === 'warn' ? 'warn' : 'error'} role="status">{status.msg}</p>}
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
