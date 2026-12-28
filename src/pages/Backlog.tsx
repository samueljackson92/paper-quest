import { useContext, useMemo, useState } from 'react';
import type { Derived } from '../model/stats';
import type { Cache, Paper, Settings } from '../types';
import { paperXP } from '../model/game';
import { dayKey, relativeDay } from '../model/dates';
import { LibrariesCtx, PaperRow } from '../components/PaperRow';
import { Empty } from '../components/Bits';
import { MarkReadButton } from '../components/ReadButtons';

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A stable pick for each calendar day, favouring older papers (they're worth more XP). */
export function paperOfTheDay(backlog: Paper[], now: Date): Paper | undefined {
  if (!backlog.length) return undefined;
  const sorted = [...backlog].sort((a, b) => a.key.localeCompare(b.key));
  return sorted[hash(dayKey(now)) % sorted.length];
}

type Sort = 'oldest' | 'newest' | 'xp' | 'title';

export function Backlog({ d, cache, settings }: { d: Derived; cache: Cache; settings: Settings }) {
  const [sort, setSort] = useState<Sort>('oldest');
  const [q, setQ] = useState('');
  const [collection, setCollection] = useState('');
  const [tag, setTag] = useState('');
  const [library, setLibrary] = useState('');
  const libs = useContext(LibrariesCtx);
  const [rolled, setRolled] = useState<Paper | null>(null);
  const [rolling, setRolling] = useState(false);
  const [shown, setShown] = useState(50);

  const tags = useMemo(() => {
    const s = new Set<string>();
    d.backlog.forEach((p) => p.tags.forEach((t) => s.add(t)));
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [d.backlog]);

  const list = useMemo(() => {
    const ql = q.toLowerCase();
    let xs = d.backlog.filter((p) =>
      (!collection || p.collections.includes(collection)) &&
      (!tag || p.tags.includes(tag)) &&
      (!library || (p.inLibs ?? []).includes(library)) &&
      (!ql || p.title.toLowerCase().includes(ql) || p.creators.join(' ').toLowerCase().includes(ql)));
    if (sort === 'newest') xs = [...xs].sort((a, b) => (b.latestAdded ?? b.dateAdded).localeCompare(a.latestAdded ?? a.dateAdded));
    if (sort === 'xp') xs = [...xs].sort((a, b) => paperXP(b, d.now).total - paperXP(a, d.now).total);
    if (sort === 'title') xs = [...xs].sort((a, b) => a.title.localeCompare(b.title));
    return xs;
  }, [d, sort, q, collection, tag, library]);

  const roll = () => {
    if (!list.length) return;
    setRolling(true);
    let n = 0;
    const iv = setInterval(() => {
      setRolled(list[Math.floor(Math.random() * list.length)]);
      if (++n > 8) {
        clearInterval(iv);
        setRolling(false);
      }
    }, 70);
  };

  const potd = paperOfTheDay(d.backlog, d.now);
  const old = d.backlog.filter((p) => paperXP(p, d.now).backlog > 0).length;

  return (
    <div className="grid">
      <section className="card">
        <h2>Roll the dice</h2>
        <p className="muted small">Can't decide what to read? Let fate pick from {list.length === d.backlog.length ? 'your backlog' : 'the filtered list'}.</p>
        <button className="button primary" onClick={roll} disabled={!list.length || rolling}>🎲 Roll</button>
        {rolled && (
          <ul className={`papers ${rolling ? 'rolling' : 'rolled'}`}>
            <PaperRow p={rolled} demo={settings.demo} actions={d.readKeys.has(rolled.key) ? <span className="ok small">✓ Read</span> : <MarkReadButton paperKey={rolled.key} />} right={<div className="xp-text">+{paperXP(rolled, d.now).total} XP</div>} />
          </ul>
        )}
      </section>
      <section className="card">
        <h2>Paper of the day</h2>
        {potd ? (
          <ul className="papers"><PaperRow p={potd} demo={settings.demo} actions={<MarkReadButton paperKey={potd.key} />} right={<div className="xp-text">+{paperXP(potd, d.now).total} XP</div>} /></ul>
        ) : <Empty>Nothing left to read!</Empty>}
        <p className="muted small">A new pick every day. {old} backlog paper{old === 1 ? '' : 's'} carry a bonus for being older than 30 days.</p>
      </section>

      <section className="card span-2">
        <div className="section-head">
          <h2>Backlog <span className="muted">({list.length}{list.length !== d.backlog.length ? ` of ${d.backlog.length}` : ''})</span></h2>
          <div className="filters">
            <input type="search" placeholder="Search title or author" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
            {libs.length > 1 && (
              <select value={library} onChange={(e) => setLibrary(e.target.value)} aria-label="Library">
                <option value="">All libraries</option>
                {libs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
            {Object.keys(cache.collections).length > 0 && (
              <select value={collection} onChange={(e) => setCollection(e.target.value)} aria-label="Collection">
                <option value="">All collections</option>
                {Object.entries(cache.collections).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
            )}
            {tags.length > 0 && (
              <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag">
                <option value="">All tags</option>
                {tags.map((t) => <option key={t}>{t}</option>)}
              </select>
            )}
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              <option value="oldest">Oldest first</option>
              <option value="newest">Newest first</option>
              <option value="xp">Most XP</option>
              <option value="title">Title</option>
            </select>
          </div>
        </div>
        {list.length === 0 ? <Empty>No papers match.</Empty> : (
          <ul className="papers">
            {list.slice(0, shown).map((p) => {
              const xp = paperXP(p, d.now);
              return (
                <PaperRow key={p.key} p={p} demo={settings.demo} actions={<MarkReadButton paperKey={p.key} />}
                  right={<>
                    <div className="xp-text" title={`Base ${xp.base} + length ${xp.length} + backlog ${xp.backlog}`}>+{xp.total} XP</div>
                    <div className="muted small">added {relativeDay(new Date(p.dateAdded), d.now)}</div>
                  </>} />
              );
            })}
          </ul>
        )}
        {list.length > shown && <button className="link" onClick={() => setShown(shown + 50)}>Show 50 more ({list.length - shown} remaining)</button>}
      </section>
    </div>
  );
}
