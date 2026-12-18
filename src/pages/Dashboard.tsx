import { useMemo, useState } from 'react';
import type { Derived } from '../model/stats';
import type { BadgeStatus } from '../model/badges';
import { paperXP } from '../model/game';
import { relativeDay } from '../model/dates';
import type { Settings } from '../types';
import { Heatmap } from '../components/Heatmap';
import { StatCard, XPBar, Empty } from '../components/Bits';
import { PaperRow } from '../components/PaperRow';
import { paperOfTheDay } from './Backlog';
import { MarkReadButton } from '../components/ReadButtons';

function streakMessage(d: Derived) {
  const s = d.streak;
  if (s.current === 0) return 'Read a paper or highlight a few passages today to start a streak.';
  if (!s.activeToday) return `Your ${s.current}-day streak is waiting. Do a little reading today to keep it going.`;
  if (s.current < 7) return `${7 - (s.current % 7)} more day${7 - (s.current % 7) === 1 ? '' : 's'} to earn a streak freeze.`;
  return s.current >= s.longest ? 'This is your longest streak ever. Keep it up!' : `${s.longest - s.current} more days to beat your record of ${s.longest}.`;
}

export function Dashboard({ d, settings, badges }: { d: Derived; settings: Settings; badges: BadgeStatus[] }) {
  const potd = useMemo(() => paperOfTheDay(d.backlog, d.now), [d]);
  const [showAll, setShowAll] = useState(false);
  const nextBadge = badges
    .filter((b) => !b.unlocked && b.target > 1)
    .sort((a, b) => b.value / b.target - a.value / a.target)[0];
  const recent = d.reads.slice(0, showAll ? 25 : 6);
  const gid = settings.libraryType === 'group' ? settings.groupId : undefined;

  return (
    <div className="grid">
      <section className="card hero span-2">
        <XPBar level={d.level} />
        <div className="hero-streak">
          <div className={`flame ${d.streak.activeToday ? 'lit' : d.streak.current ? 'risk' : ''}`} aria-hidden>🔥</div>
          <div>
            <div className="big-number">{d.streak.current}<span className="stat-unit"> day streak</span></div>
            <div className="muted small">{streakMessage(d)}</div>
            <div className="small chips">
              <span className="chip" title="Earned every 7 active days; each one covers a missed day automatically">❄️ {d.streak.freezes} freeze{d.streak.freezes === 1 ? '' : 's'}</span>
              <span className="chip">🏅 Best {d.streak.longest}</span>
              <span className="chip" title="Consecutive weeks with at least one finished paper">📅 {d.weekStreak.current}-week streak{d.weekStreak.thisWeekDone ? ' ✓' : ''}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="stats-row span-2">
        <StatCard p={d.periods.week} />
        <StatCard p={d.periods.month} />
        <StatCard p={d.periods.year} />
      </div>

      <section className="card span-2">
        <h2>Reading activity</h2>
        <Heatmap activity={d.activity} frozenDays={d.streak.frozenDays} now={d.now} weekStart={settings.weekStart} />
      </section>

      <section className="card">
        <h2>Paper of the day</h2>
        {potd ? (
          <>
            <ul className="papers"><PaperRow p={potd} groupId={gid} demo={settings.demo} actions={<MarkReadButton paperKey={potd.key} />} /></ul>
            <p className="small">
              Worth <strong className="xp-text">+{paperXP(potd, d.now).total} XP</strong>
              {paperXP(potd, d.now).backlog > 0 && <> (includes a backlog bonus: it's been waiting {relativeDay(new Date(potd.dateAdded), d.now).replace(' ago', '')})</>}
            </p>
            <a href="#/backlog" className="button">Roll for another 🎲</a>
          </>
        ) : (
          <Empty>Your backlog is empty. Impressive! 🎉</Empty>
        )}
      </section>

      <section className="card">
        <h2>Next badge</h2>
        {nextBadge ? (
          <div className="next-badge">
            <span className="badge-icon">{nextBadge.badge.icon}</span>
            <div style={{ flex: 1 }}>
              <strong>{nextBadge.badge.name}</strong>
              <div className="muted small">{nextBadge.badge.desc}</div>
              <div className="progress"><div style={{ width: `${(nextBadge.value / nextBadge.target) * 100}%` }} /></div>
              <div className="small muted">{nextBadge.value} / {nextBadge.target}</div>
            </div>
          </div>
        ) : <Empty>You've unlocked every badge. 👑</Empty>}
        <a href="#/badges" className="small">See all badges ({badges.filter((b) => b.unlocked).length}/{badges.length}) →</a>
      </section>

      <section className="card span-2">
        <h2>Recently read</h2>
        {recent.length === 0 ? (
          <Empty>
            Nothing yet. Press <strong>✓ Mark read</strong> on a paper in your <a href="#/backlog">Backlog</a>, or tag it <code>{settings.readTags.split(',')[0].trim()}</code> in Zotero and press Sync.
          </Empty>
        ) : (
          <ul className="papers">
            {recent.map((r) => (
              <PaperRow key={r.paper.key} p={r.paper} groupId={gid} demo={settings.demo}
                right={<><div className="xp-text">+{r.xp.total} XP</div><div className="muted small" title={r.date.toLocaleString()}>{relativeDay(r.date, d.now)}{r.source === 'backfill' ? ' ≈' : ''}</div></>} />
            ))}
          </ul>
        )}
        {d.reads.length > 6 && (
          <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : 'Show more'}</button>
        )}
        {d.reads.length > 0 && <> · <a href="#/log" className="small">Full reading log →</a></>}
      </section>
    </div>
  );
}
