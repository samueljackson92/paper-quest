import type { ReactNode } from 'react';
import { InstallButton } from '../pwa';

export function Welcome({ onDemo, settingsForm }: { onDemo: () => void; settingsForm: ReactNode }) {
  return (
    <div className="app welcome">
      <header className="welcome-hero">
        <div className="logo big">📚 Paper Quest</div>
        <p className="lede">Turn your Zotero reading pile into a game. Keep streaks, earn XP for every paper you finish, unlock badges, and watch your backlog shrink.</p>
        <ul className="welcome-points">
          <li>🔥 <strong>Daily streaks</strong> with freezes, and a calendar of your reading year</li>
          <li>⭐ <strong>XP and levels</strong>, with bonuses for long papers and old backlog items</li>
          <li>🏅 <strong>27 badges</strong>, from <em>First Paper</em> to <em>Night Owl</em></li>
          <li>🎲 <strong>Backlog nudges</strong>: a paper of the day and a dice roll for when you can't choose</li>
        </ul>
        <p className="muted small">How it works: when you finish a paper, press <strong>Mark read</strong> here or tag it <code>read</code> in Zotero yourself. Highlights and notes in Zotero's PDF reader count toward your streak too.</p>
        <div className="row">
          <button className="button" onClick={onDemo}>👀 Try it with demo data</button>
          <InstallButton />
        </div>
      </header>
      {settingsForm}
    </div>
  );
}
