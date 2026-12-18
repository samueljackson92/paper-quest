import type { LevelInfo } from '../model/game';
import type { PeriodStat } from '../model/stats';

export function XPBar({ level }: { level: LevelInfo }) {
  const pct = Math.round((level.xpIntoLevel / level.xpForLevel) * 100);
  return (
    <div className="xp">
      <div className="xp-head">
        <span className="level-badge" aria-label={`Level ${level.level}`}>{level.level}</span>
        <div>
          <div className="xp-title">{level.title}</div>
          <div className="muted small">{level.totalXP.toLocaleString()} XP total</div>
        </div>
      </div>
      <div className="xp-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="xp-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="muted small">
        {(level.xpForLevel - level.xpIntoLevel).toLocaleString()} XP to level {level.level + 1}
      </div>
    </div>
  );
}

export function StatCard({ p }: { p: PeriodStat }) {
  const diff = p.count - p.prev;
  const cls = diff > 0 ? 'delta up' : diff < 0 ? 'delta down' : 'delta';
  return (
    <div className="card stat">
      <div className="stat-label">{p.label}</div>
      <div className="stat-value">{p.count}<span className="stat-unit"> paper{p.count === 1 ? '' : 's'}</span></div>
      <div className={cls}>
        {diff > 0 ? '▲' : diff < 0 ? '▼' : '='} {diff === 0 ? 'level with' : `${Math.abs(diff)} ${diff > 0 ? 'ahead of' : 'behind'}`} {p.prevLabel}
      </div>
      <div className="muted small">+{p.xp.toLocaleString()} XP</div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
