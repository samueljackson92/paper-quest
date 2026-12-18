import type { Annotation, Cache, Ledger, Paper } from '../types';

export function isRead(p: Paper, readTags: string[]): boolean {
  return p.tags.some((t) => readTags.includes(t.toLowerCase()));
}

/** Resolve the paper an annotation belongs to (annotation -> attachment -> paper, or note -> paper). */
export function paperKeyFor(a: Annotation, cache: Cache): string | undefined {
  if (cache.papers[a.parentKey]) return a.parentKey;
  const parent = cache.attachments[a.parentKey];
  return parent && cache.papers[parent] ? parent : undefined;
}

export function annotationsByPaper(cache: Cache): Map<string, Annotation[]> {
  const m = new Map<string, Annotation[]>();
  for (const a of Object.values(cache.annotations)) {
    const k = paperKeyFor(a, cache);
    if (!k) continue;
    let arr = m.get(k);
    if (!arr) m.set(k, (arr = []));
    arr.push(a);
  }
  return m;
}

/**
 * Reconcile the local read-date ledger with the current library.
 * - A paper that newly carries a read tag is stamped with its dateModified (the moment it was tagged)
 *   and that date is locked: later edits to the item do not move it.
 * - On the very first sync every tagged paper is a "backfill": we use dateModified, or the paper's
 *   last annotation if that is earlier (usually closer to when it was actually read).
 * - Papers that lost their read tag, or were deleted, leave the ledger.
 */
export function updateLedger(
  prev: Ledger,
  cache: Cache,
  readTags: string[],
  isInitial: boolean,
): { ledger: Ledger; newlyRead: string[] } {
  const ledger: Ledger = {};
  const newlyRead: string[] = [];
  const byPaper = isInitial ? annotationsByPaper(cache) : undefined;
  for (const p of Object.values(cache.papers)) {
    if (!isRead(p, readTags)) continue;
    const existing = prev[p.key];
    if (existing) {
      ledger[p.key] = existing;
      continue;
    }
    if (isInitial) {
      let date = p.dateModified;
      const anns = byPaper!.get(p.key);
      if (anns?.length) {
        const last = anns.reduce((m, a) => (a.dateAdded > m ? a.dateAdded : m), anns[0].dateAdded);
        if (new Date(last) < new Date(date)) date = last;
      }
      ledger[p.key] = { date, source: 'backfill' };
    } else {
      ledger[p.key] = { date: p.dateModified, source: 'detected' };
      newlyRead.push(p.key);
    }
  }
  return { ledger, newlyRead };
}
