import { useState } from 'react';
import type { Derived, ReadEvent } from '../model/stats';
import { dayKey, monthKey } from '../model/dates';
import type { Settings } from '../types';
import { PaperRow } from '../components/PaperRow';
import { Empty } from '../components/Bits';
import { UnmarkButton } from '../components/ReadButtons';

const SOURCE_LABEL = {
  detected: 'Date recorded when the read tag appeared',
  backfill: 'Approximate: already tagged before you set up Paper Quest',
  manual: 'Date set by you',
};

export function Log({ d, settings, onSetDate }: { d: Derived; settings: Settings; onSetDate: (key: string, iso: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const gid = settings.libraryType === 'group' ? settings.groupId : undefined;
  if (!d.reads.length) return <Empty>No papers read yet.</Empty>;

  const groups = new Map<string, ReadEvent[]>();
  for (const r of d.reads) {
    const k = monthKey(r.date);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  return (
    <section className="card">
      <h2>Reading log</h2>
      <p className="muted small">
        Dates marked ≈ are approximate. Click a date to correct it. Corrections are stored in this browser.
      </p>
      {[...groups].map(([k, rs]) => (
        <div key={k}>
          <h3 className="month-head">
            {rs[0].date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            <span className="muted small"> · {rs.length} paper{rs.length === 1 ? '' : 's'} · {rs.reduce((s, r) => s + r.xp.total, 0).toLocaleString()} XP</span>
          </h3>
          <ul className="papers">
            {rs.map((r) => (
              <PaperRow key={r.paper.key} p={r.paper} groupId={gid} demo={settings.demo} actions={<UnmarkButton paperKey={r.paper.key} />}
                right={
                  <>
                    <div className="xp-text">+{r.xp.total} XP</div>
                    {editing === r.paper.key ? (
                      <input
                        type="date" autoFocus defaultValue={dayKey(r.date)} max={dayKey(d.now)} aria-label="Read date"
                        onBlur={() => setEditing(null)}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const [y, m, day] = e.target.value.split('-').map(Number);
                          onSetDate(r.paper.key, new Date(y, m - 1, day, 12).toISOString());
                          setEditing(null);
                        }}
                      />
                    ) : (
                      <button className="link small" title={SOURCE_LABEL[r.source]} onClick={() => setEditing(r.paper.key)}>
                        {r.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{r.source === 'backfill' ? ' ≈' : ''} ✎
                      </button>
                    )}
                  </>
                } />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
