import type { Paper } from '../types';

export function zoteroLink(p: Paper, groupId?: string) {
  return groupId ? `zotero://select/groups/${groupId}/items/${p.key}` : `zotero://select/library/items/${p.key}`;
}

export function authorLine(p: Paper) {
  const a = p.creators;
  const who = a.length === 0 ? '' : a.length === 1 ? a[0] : a.length === 2 ? `${a[0]} & ${a[1]}` : `${a[0]} et al.`;
  return [who, p.venue, p.year].filter(Boolean).join(' · ');
}

export function PaperRow({ p, right, actions, groupId, demo }: { p: Paper; right?: React.ReactNode; actions?: React.ReactNode; groupId?: string; demo?: boolean }) {
  return (
    <li className="paper">
      <div className="paper-main">
        <div className="paper-title">{p.title}</div>
        <div className="muted small">{authorLine(p)}</div>
        <div className="paper-links small">
          {!demo && <a href={zoteroLink(p, groupId)}>Open in Zotero</a>}
          {p.url && <a href={p.url} target="_blank" rel="noreferrer">Web ↗</a>}
          {actions}
        </div>
      </div>
      {right && <div className="paper-right">{right}</div>}
    </li>
  );
}
