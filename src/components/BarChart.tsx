import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTooltip } from './Tooltip';

export interface Bar {
  label: string; // axis label (may be '')
  value: number;
  tip: ReactNode;
  muted?: boolean;
}

/** Path for a bar with 4px rounded top corners and a square base on the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function BarChart({ bars, height = 180, ariaLabel }: { bars: Bar[]; height?: number; ariaLabel: string }) {
  const tip = useTooltip();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padL = 30, padB = 22, padT = 14;
  const slot = Math.max(8, (width - padL) / Math.max(1, bars.length));
  const w = bars.length * slot;
  const max = Math.max(1, ...bars.map((b) => b.value));
  const niceMax = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const plotH = height - padB - padT;
  const y = (v: number) => padT + plotH - (v / niceMax) * plotH;
  const ticks = niceMax <= 4 ? Array.from({ length: niceMax + 1 }, (_, i) => i) : [0, niceMax / 4, niceMax / 2, (3 * niceMax) / 4, niceMax];
  const maxIdx = bars.findIndex((b) => b.value === max);
  return (
    <div className="chart" ref={ref}>
      <svg width={w + padL} height={height} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w + padL} y1={y(t)} y2={y(t)} className={t === 0 ? 'baseline' : 'gridline'} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="axis-label">{t}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const gap = Math.max(2, Math.min(8, slot * 0.25));
          const x = padL + i * slot + gap / 2;
          const bw = slot - gap;
          const showValue = b.value > 0 && (i === maxIdx || i === bars.length - 1);
          return (
            <g key={i}>
              <path d={barPath(x, y(b.value), bw, y(0) - y(b.value))} className={b.muted ? 'bar bar-muted' : 'bar'} />
              {showValue && <text x={x + bw / 2} y={y(b.value) - 4} textAnchor="middle" className="value-label">{b.value}</text>}
              {b.label && <text x={x + bw / 2} y={height - 6} textAnchor="middle" className="axis-label">{b.label}</text>}
              <rect
                x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent"
                onPointerEnter={(e) => tip.show(e, b.tip)} onPointerLeave={tip.hide}
              />
            </g>
          );
        })}
      </svg>
      {tip.el}
    </div>
  );
}

/** Ranked list with inline bars: for top venues/authors/tags. */
export function RankList({ items, empty }: { items: [string, number][]; empty: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  const max = items[0][1];
  return (
    <ol className="ranklist">
      {items.map(([name, n]) => (
        <li key={name}>
          <span className="rank-name" title={name}>{name}</span>
          <span className="rank-bar"><span style={{ width: `${(n / max) * 100}%` }} /></span>
          <span className="rank-n">{n}</span>
        </li>
      ))}
    </ol>
  );
}
