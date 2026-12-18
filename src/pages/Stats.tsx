import type { Derived } from '../model/stats';
import { BarChart, RankList } from '../components/BarChart';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function Stats({ d, weekStart }: { d: Derived; weekStart: 0 | 1 }) {
  const monthLabel = (dt: Date) => `${MON[dt.getMonth()]} ${dt.getFullYear()}`;
  const thisYear = d.now.getFullYear();
  const yearTotals = new Map<number, number>();
  for (const r of d.reads) yearTotals.set(r.date.getFullYear(), (yearTotals.get(r.date.getFullYear()) ?? 0) + 1);
  const years = [...yearTotals.keys()].sort();
  const wdOrder = weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const best = Math.max(0, ...d.monthly.map((m) => m.count));
  const avg12 = d.monthly.slice(-12).reduce((s, m) => s + m.count, 0) / 12;
  const lastBacklog = d.backlogSeries[d.backlogSeries.length - 1];
  const yearAgo = d.backlogSeries[d.backlogSeries.length - 13];

  return (
    <div className="grid">
      <div className="stats-row span-2">
        <div className="card stat"><div className="stat-label">Papers read</div><div className="stat-value">{d.reads.length}</div><div className="muted small">of {d.libraryCount} in library ({d.libraryCount ? Math.round((d.reads.length / d.libraryCount) * 100) : 0}%)</div></div>
        <div className="card stat"><div className="stat-label">Pages read</div><div className="stat-value">{d.pagesRead.toLocaleString()}</div><div className="muted small">where page counts are known</div></div>
        <div className="card stat"><div className="stat-label">Annotations</div><div className="stat-value">{d.annotationDates.length.toLocaleString()}</div><div className="muted small">+{d.annotationXPTotal.toLocaleString()} XP</div></div>
        <div className="card stat"><div className="stat-label">Median wait</div><div className="stat-value">{d.waitMedian ?? '–'}<span className="stat-unit"> days</span></div><div className="muted small">from adding a paper to reading it</div></div>
      </div>

      <section className="card span-2">
        <div className="section-head">
          <h2>Papers per month</h2>
          <span className="muted small">Best month: {best} · last-12-month average: {avg12.toFixed(1)}</span>
        </div>
        <BarChart
          ariaLabel="Papers read per month, last 24 months"
          bars={d.monthly.map((m, i) => ({
            label: i % 3 === 0 || i === d.monthly.length - 1 ? `${MON[m.date.getMonth()]}${m.date.getMonth() === 0 || i === 0 ? ` ’${String(m.date.getFullYear()).slice(2)}` : ''}` : '',
            value: m.count,
            tip: <><strong>{monthLabel(m.date)}</strong><div>{m.count} paper{m.count === 1 ? '' : 's'} · {m.xp} XP</div></>,
          }))}
        />
      </section>

      <section className="card">
        <h2>Year by year</h2>
        {years.length ? (
          <BarChart height={160} ariaLabel="Papers read per year"
            bars={years.map((y) => ({
              label: String(y), value: yearTotals.get(y)!,
              tip: <><strong>{y}</strong><div>{yearTotals.get(y)} papers{y === thisYear ? ' so far' : ''}</div></>,
            }))} />
        ) : <p className="muted">No reads yet.</p>}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Backlog size</h2>
          {lastBacklog && yearAgo && (
            <span className={`small ${lastBacklog.unread <= yearAgo.unread ? 'delta up' : 'delta down'}`}>
              {lastBacklog.unread <= yearAgo.unread ? '▼' : '▲'} {Math.abs(lastBacklog.unread - yearAgo.unread)} vs a year ago
            </span>
          )}
        </div>
        <BarChart height={160} ariaLabel="Unread papers at the end of each month"
          bars={d.backlogSeries.map((m, i) => ({
            label: i % 6 === 0 || i === d.backlogSeries.length - 1 ? MON[m.date.getMonth()] : '',
            value: m.unread,
            tip: <><strong>{monthLabel(m.date)}</strong><div>{m.unread} unread at month end</div><div className="muted">+{m.added} added · −{m.read} read</div></>,
          }))} />
      </section>

      <section className="card">
        <h2>Which days you finish papers</h2>
        <BarChart height={150} ariaLabel="Papers read by weekday"
          bars={wdOrder.map((i) => ({ label: WD[i], value: d.weekday[i], tip: <><strong>{WD[i]}</strong><div>{d.weekday[i]} papers</div></> }))} />
      </section>
      <section className="card">
        <h2>Hours you annotate</h2>
        <BarChart height={150} ariaLabel="Annotations by hour of day"
          bars={d.hours.map((n, h) => ({ label: h % 6 === 0 ? `${h}h` : '', value: n, tip: <><strong>{h}:00–{h + 1}:00</strong><div>{n} annotations</div></> }))} />
      </section>

      <section className="card"><h2>Top venues</h2><RankList items={d.topVenues} empty="No venue data yet." /></section>
      <section className="card"><h2>Most-read authors</h2><RankList items={d.topAuthors} empty="No author data yet." /></section>
      <section className="card span-2"><h2>Top tags among papers you've read</h2><RankList items={d.topTags} empty="Tag your papers in Zotero to see topics here." /></section>
    </div>
  );
}
