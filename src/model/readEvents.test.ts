import { describe, expect, it } from 'vitest';
import { updateLedger } from './readEvents';
import { emptyCache, type Cache, type Paper } from '../types';

const p = (key: string, tags: string[], dateModified: string): Paper => ({
  key, title: key, creators: [], dateAdded: '2025-01-01T00:00:00Z', dateModified, tags, itemType: 'journalArticle', collections: [],
});

function lib(...papers: Paper[]): Cache {
  const c = emptyCache();
  for (const x of papers) c.papers[x.key] = x;
  return c;
}

const U = 'users/1';

describe('updateLedger', () => {
  it('backfills on the first sync, using an earlier last annotation when present', () => {
    const c = lib(p('A', ['read'], '2026-06-01T00:00:00Z'), p('B', ['Read'], '2026-06-01T00:00:00Z'), p('C', [], '2026-06-01T00:00:00Z'));
    c.attachments.ATT = 'B';
    c.annotations.N1 = { key: 'N1', parentKey: 'ATT', dateAdded: '2026-03-01T10:00:00Z', kind: 'highlight' };
    c.annotations.N2 = { key: 'N2', parentKey: 'ATT', dateAdded: '2026-03-05T10:00:00Z', kind: 'highlight' };
    const { ledger, newlyRead } = updateLedger({}, c, ['read'], true, U);
    expect(newlyRead).toEqual([]);
    expect(ledger['users/1:A']).toEqual({ date: '2026-06-01T00:00:00Z', source: 'backfill' });
    expect(ledger['users/1:B']).toEqual({ date: '2026-03-05T10:00:00Z', source: 'backfill' });
    expect(ledger['users/1:C']).toBeUndefined();
  });

  it('records newly tagged papers as detected and locks their date', () => {
    const first = updateLedger({}, lib(p('A', [], '2026-06-01T00:00:00Z')), ['read'], true, U).ledger;
    const second = updateLedger(first, lib(p('A', ['read'], '2026-12-10T09:00:00Z')), ['read'], false, U);
    expect(second.newlyRead).toEqual(['users/1:A']);
    expect(second.ledger['users/1:A']).toEqual({ date: '2026-12-10T09:00:00Z', source: 'detected' });
    const third = updateLedger(second.ledger, lib(p('A', ['read', 'x'], '2026-12-15T09:00:00Z')), ['read'], false, U);
    expect(third.ledger['users/1:A'].date).toBe('2026-12-10T09:00:00Z');
    expect(third.newlyRead).toEqual([]);
  });

  it('drops papers that lose the tag or are deleted', () => {
    const l = { 'users/1:A': { date: 'x', source: 'manual' as const }, 'users/1:B': { date: 'y', source: 'detected' as const } };
    expect(updateLedger(l, lib(p('A', [], 'z')), ['read'], false, U).ledger).toEqual({});
  });

  it("only touches its own library's entries", () => {
    const l = { 'groups/9:A': { date: 'g', source: 'detected' as const }, 'users/1:A': { date: 'u', source: 'detected' as const } };
    const { ledger } = updateLedger(l, lib(p('A', [], 'z')), ['read'], false, U);
    expect(ledger).toEqual({ 'groups/9:A': { date: 'g', source: 'detected' } });
  });
});
