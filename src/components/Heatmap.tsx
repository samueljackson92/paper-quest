import { addDays, dayKey, startOfWeek } from '../model/dates';
import type { DayActivity } from '../model/stats';
import { useTooltip } from './Tooltip';

const CELL = 12;
const GAP = 3;
const STEP = CELL + GAP;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface Props {
  activity: Map<string, DayActivity>;
  frozenDays: string[];
  now: Date;
  weekStart: 0 | 1;
  weeks?: number;
}

/** Contribution-style calendar. Shade = XP earned that day (sequential, one hue). */
export function Heatmap({ activity, frozenDays, now, weekStart, weeks = 53 }: Props) {
  const tip = useTooltip();
  const frozen = new Set(frozenDays);
  const start = addDays(startOfWeek(now, weekStart), -7 * (weeks - 1));
  const todayKey = dayKey(now);

  // thresholds from the distribution of non-zero days, so a heavy reader and a light one both get range
  const xs = [...activity.values()].map((a) => a.xp).filter((x) => x > 0).sort((a, b) => a - b);
  const q = (p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] ?? 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (xp: number) => (xp <= 0 ? 0 : xp <= cuts[0] ? 1 : xp <= cuts[1] ? 2 : xp <= cuts[2] ? 3 : 4);

  const cells = [];
  const monthLabels: { x: number; label: string }[] = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const weekDate = addDays(start, w * 7);
    if (weekDate.getMonth() !== lastMonth) {
      if (w < weeks - 2) monthLabels.push({ x: w * STEP, label: MONTHS[weekDate.getMonth()] });
      lastMonth = weekDate.getMonth();
    }
    for (let d = 0; d < 7; d++) {
      const date = addDays(weekDate, d);
      if (date > now) continue;
      const k = dayKey(date);
      const a = activity.get(k);
      const lv = level(a?.xp ?? 0);
      const isFrozen = frozen.has(k);
      cells.push(
        <rect
          key={k}
          x={w * STEP}
          y={d * STEP + 18}
          width={CELL}
          height={CELL}
          rx={3}
          className={`hm-cell hm-${lv}${isFrozen ? ' hm-frozen' : ''}${k === todayKey ? ' hm-today' : ''}`}
          onPointerEnter={(e) =>
            tip.show(e, (
              <>
                <strong>{date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</strong>
                <div>
                  {a ? `${a.reads} paper${a.reads === 1 ? '' : 's'} · ${a.annotations} annotation${a.annotations === 1 ? '' : 's'} · ${a.xp} XP` : isFrozen ? '❄️ Streak freeze used' : 'No reading'}
                </div>
              </>
            ))
          }
          onPointerLeave={tip.hide}
        />,
      );
    }
  }
  const dayNames = weekStart === 1 ? ['Mon', '', 'Wed', '', 'Fri', '', ''] : ['', 'Mon', '', 'Wed', '', 'Fri', ''];
  const width = weeks * STEP;
  return (
    <div className="heatmap">
      <div className="heatmap-scroll">
        <svg viewBox={`-28 0 ${width + 28} ${7 * STEP + 18}`} style={{ width: '100%', minWidth: width + 28, height: 'auto' }} role="img" aria-label="Reading activity over the past year">
          {monthLabels.map((m) => (
            <text key={m.x} x={m.x} y={11} className="axis-label">{m.label}</text>
          ))}
          {dayNames.map((n, i) => n && (
            <text key={i} x={-6} y={i * STEP + 18 + CELL - 2} textAnchor="end" className="axis-label">{n}</text>
          ))}
          {cells}
        </svg>
      </div>
      <div className="heatmap-legend">
        <span className="muted">Less</span>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`hm-swatch hm-${l}`} />)}
        <span className="muted">More</span>
        <span className="hm-swatch hm-frozen hm-0" style={{ marginLeft: 12 }} />
        <span className="muted">Freeze used</span>
      </div>
      {tip.el}
    </div>
  );
}
