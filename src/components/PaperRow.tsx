import { createContext, useContext } from 'react';
import type { Library, Paper } from '../types';

/** The libraries in view, so rows can show which library a paper is in. */
export const LibrariesCtx = createContext<Library[]>([]);

export function zoteroLink(p: Paper) {
  const key = p.itemKey ?? p.key;
  return p.lib?.startsWith('groups/')
    ? `zotero://select/groups/${p.lib.slice('groups/'.length)}/items/${key}`
    : `zotero://select/library/items/${key}`;
}

export function authorLine(p: Paper) {
  const a = p.creators;
  const who = a.length === 0 ? '' : a.length === 1 ? a[0] : a.length === 2 ? `${a[0]} & ${a[1]}` : `${a[0]} et al.`;
  return [who, p.venue, p.year].filter(Boolean).join(' · ');
}

export function PaperRow({ p, right, actions, demo }: { p: Paper; right?: React.ReactNode; actions?: React.ReactNode; demo?: boolean }) {
  const libs = useContext(LibrariesCtx);
  const names = libs.length > 1 ? (p.inLibs ?? (p.lib ? [p.lib] : [])).map((id) => libs.find((l) => l.id === id)?.name ?? id) : [];
  return (
    <li className="paper">
      <div className="paper-main">
        <div className="paper-title">{p.title}</div>
        <div className="muted small">
          {authorLine(p)}
          {names.map((n) => <span key={n} className="lib-chip">{n}</span>)}
        </div>
        <div className="paper-links small">
          {!demo && <a href={zoteroLink(p)}>Open in Zotero</a>}
          {p.url && <a href={p.url} target="_blank" rel="noreferrer">Web ↗</a>}
          {actions}
        </div>
      </div>
      {right && <div className="paper-right">{right}</div>}
    </li>
  );
}
