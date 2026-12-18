import type { BadgeStatus } from '../model/badges';
import type { Derived } from '../model/stats';
import { levelCost, levelTitle } from '../model/game';

export function Badges({ badges, d }: { badges: BadgeStatus[]; d: Derived }) {
  const unlocked = badges.filter((b) => b.unlocked).length;
  const ladder = [];
  for (let l = Math.max(1, d.level.level - 2), cum = 0, i = 1; ladder.length < 6; i++) {
    if (i >= l) ladder.push({ level: i, title: levelTitle(i), at: cum });
    cum += levelCost(i);
  }
  return (
    <div className="grid">
      <section className="card span-2">
        <div className="section-head">
          <h2>Badges</h2>
          <span className="muted">{unlocked} of {badges.length} unlocked</span>
        </div>
        <div className="badge-grid">
          {badges.map((b) => (
            <div key={b.badge.id} className={`badge ${b.unlocked ? 'unlocked' : 'locked'}`}>
              <div className="badge-icon">{b.badge.icon}</div>
              <div className="badge-name">{b.badge.name}</div>
              <div className="muted small">{b.badge.desc}</div>
              {!b.unlocked && b.target > 1 && (
                <>
                  <div className="progress"><div style={{ width: `${(b.value / b.target) * 100}%` }} /></div>
                  <div className="small muted">{b.value} / {b.target}</div>
                </>
              )}
              {b.unlocked && <div className="small unlocked-label">✓ Unlocked</div>}
            </div>
          ))}
        </div>
      </section>
      <section className="card span-2">
        <h2>Level ladder</h2>
        <ol className="ladder">
          {ladder.map((l) => (
            <li key={l.level} className={l.level === d.level.level ? 'current' : l.level < d.level.level ? 'done' : ''}>
              <span className="level-badge small-badge">{l.level}</span>
              <span>{l.title}</span>
              <span className="muted small">{l.at.toLocaleString()} XP</span>
            </li>
          ))}
        </ol>
        <h3>How to earn XP</h3>
        <ul className="small">
          <li><strong>100 XP</strong> for each finished paper (tagged as read in Zotero).</li>
          <li><strong>+1 XP per page</strong> over 10, up to +100, when the page count is known.</li>
          <li><strong>+25 XP</strong> if the paper waited more than 30 days in your library; <strong>+50 XP</strong> if more than 180 days.</li>
          <li><strong>5 XP</strong> per highlight or note, up to 50 XP per paper per day.</li>
          <li>Every 7 active days in a row earns a <strong>❄️ streak freeze</strong> (you can bank up to 2). A freeze covers a missed day automatically.</li>
        </ul>
      </section>
    </div>
  );
}
