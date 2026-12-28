import { describe, expect, it } from 'vitest';
import { mergeCaches, workId } from './merge';
import { derive } from './stats';
import { emptyCache, type Cache, type Paper } from '../types';

const now = new Date(2026, 11, 18, 15);
const paper = (key: string, extra: Partial<Paper> = {}): Paper => ({
  key, title: `A paper called ${key}`, creators: [], dateAdded: '2026-01-01T10:00:00Z', dateModified: '2026-01-01T10:00:00Z',
  tags: [], itemType: 'journalArticle', collections: [], ...extra,
});
const cacheOf = (...ps: Paper[]): Cache => {
  const c = emptyCache();
  for (const p of ps) c.papers[p.key] = p;
  return c;
};
const ME = { id: 'users/1', name: 'My Library', canWrite: true };
const LAB = { id: 'groups/7', name: 'Lab', canWrite: true };

describe('mergeCaches', () => {
  it('prefixes keys with the library so identical item keys never collide', () => {
    const a = cacheOf(paper('K', { collections: ['C'] }));
    a.attachments.ATT = 'K';
    a.annotations.N = { key: 'N', parentKey: 'ATT', dateAdded: 'x', kind: 'highlight' };
    a.collections.C = 'Thesis';
    const m = mergeCaches([{ lib: ME, cache: a }, { lib: LAB, cache: cacheOf(paper('K')) }]);
    expect(Object.keys(m.papers).sort()).toEqual(['groups/7:K', 'users/1:K']);
    expect(m.papers['users/1:K']).toMatchObject({ itemKey: 'K', lib: 'users/1', collections: ['users/1:C'] });
    expect(m.attachments['users/1:ATT']).toBe('users/1:K');
    expect(m.annotations['users/1:N'].parentKey).toBe('users/1:ATT');
    expect(m.collections['users/1:C']).toBe('Thesis (My Library)');
  });
});

describe('workId', () => {
  it('uses DOI, case- and prefix-insensitively', () => {
    expect(workId(paper('a', { doi: '10.1/ABC' }))).toBe(workId(paper('b', { doi: 'https://doi.org/10.1/abc', title: 'other' })));
  });
  it('falls back to normalised title + year, but never merges very short titles', () => {
    expect(workId(paper('a', { title: 'Attention Is All You Need', year: 2017 }))).toBe(workId(paper('b', { title: 'attention is all you need!', year: 2017 })));
    expect(workId(paper('a', { title: 'Attention Is All You Need', year: 2017 }))).not.toBe(workId(paper('b', { title: 'Attention Is All You Need', year: 2018 })));
    expect(workId(paper('a', { title: 'Notes' }))).not.toBe(workId(paper('b', { title: 'Notes' })));
  });
});

describe('derive across libraries', () => {
  const opts = { readTags: ['read'], weekStart: 1 as const, excludeTypes: [], now, preferLibs: ['users/1', 'groups/7'] };

  it('counts a paper held in two libraries once, dated by the earliest read', () => {
    const m = mergeCaches([
      { lib: ME, cache: cacheOf(paper('A', { doi: '10.1/x', dateAdded: '2026-03-01T00:00:00Z' }), paper('B')) },
      { lib: LAB, cache: cacheOf(paper('Z', { doi: '10.1/X', dateAdded: '2025-01-01T00:00:00Z' })) },
    ]);
    const ledger = {
      'users/1:A': { date: '2026-12-10T10:00:00Z', source: 'detected' as const },
      'groups/7:Z': { date: '2026-12-01T10:00:00Z', source: 'detected' as const },
    };
    const d = derive(m, ledger, opts);
    expect(d.reads).toHaveLength(1);
    expect(d.reads[0].date.toISOString()).toBe('2026-12-01T10:00:00.000Z');
    expect(d.reads[0].readCopies.sort()).toEqual(['groups/7:Z', 'users/1:A']);
    expect(d.reads[0].paper.inLibs!.sort()).toEqual(['groups/7', 'users/1']);
    expect(d.reads[0].paper.dateAdded).toBe('2025-01-01T00:00:00Z'); // earliest copy
    expect(d.libraryCount).toBe(2);
    expect(d.backlog.map((p) => p.key)).toEqual(['users/1:B']);
  });

  it('keeps a paper out of the backlog if any copy is read, and shows the preferred copy otherwise', () => {
    const m = mergeCaches([
      { lib: ME, cache: cacheOf(paper('A', { doi: '10.1/y' })) },
      { lib: LAB, cache: cacheOf(paper('Z', { doi: '10.1/y' }), paper('Q', { doi: '10.1/q' })) },
    ]);
    const unread = derive(m, {}, opts);
    expect(unread.backlog.map((p) => p.key).sort()).toEqual(['groups/7:Q', 'users/1:A']);
    const read = derive(m, { 'groups/7:Z': { date: '2026-12-01T10:00:00Z', source: 'detected' } }, opts);
    expect(read.backlog.map((p) => p.key)).toEqual(['groups/7:Q']);
  });

  it('records when the newest copy was added, so a paper just added to another library sorts as new', () => {
    const m = mergeCaches([
      { lib: ME, cache: cacheOf(paper('A', { doi: '10.1/n', dateAdded: '2026-12-27T09:00:00Z' })) },
      { lib: LAB, cache: cacheOf(paper('Z', { doi: '10.1/n', dateAdded: '2024-05-01T09:00:00Z' })) },
    ]);
    const [p] = derive(m, {}, opts).backlog;
    expect(p.dateAdded).toBe('2024-05-01T09:00:00Z'); // earliest: drives the backlog XP bonus
    expect(p.latestAdded).toBe('2026-12-27T09:00:00Z'); // newest: drives "Newest first"
  });

  it('caps annotation XP per paper, not per copy', () => {
    const a = cacheOf(paper('A', { doi: '10.1/z' }));
    const b = cacheOf(paper('Z', { doi: '10.1/z' }));
    for (let i = 0; i < 8; i++) {
      a.annotations[`a${i}`] = { key: `a${i}`, parentKey: 'A', dateAdded: '2026-12-17T10:00:00Z', kind: 'note' };
      b.annotations[`b${i}`] = { key: `b${i}`, parentKey: 'Z', dateAdded: '2026-12-17T11:00:00Z', kind: 'note' };
    }
    const d = derive(mergeCaches([{ lib: ME, cache: a }, { lib: LAB, cache: b }]), {}, opts);
    expect(d.annotationXPTotal).toBe(50);
  });
});
