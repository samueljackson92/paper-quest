import { describe, expect, it } from 'vitest';
import { sync } from './sync';
import { emptyCache, type Settings } from '../types';

const settings: Settings = { userId: '42', apiKey: 'k', libraryType: 'user', groupId: '', readTags: 'read', weekStart: 1, excludeTypes: [], demo: false };

const item = (key: string, data: Record<string, unknown>) => ({ key, version: 1, data: { key, dateAdded: '2026-01-01T00:00:00Z', dateModified: '2026-02-01T00:00:00Z', ...data } });

/** Minimal fake of the Zotero Web API v3. */
function fakeZotero(items: ReturnType<typeof item>[], version: number, deleted: string[] = []) {
  const calls: string[] = [];
  const f = (async (input: string) => {
    const url = new URL(input);
    calls.push(url.pathname + url.search);
    const json = (body: unknown, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'Last-Modified-Version': String(version), ...extra } });
    if (url.pathname.endsWith('/deleted')) return json({ items: deleted, collections: [] });
    if (url.pathname.endsWith('/collections')) return json([{ key: 'COL', version: 1, data: { name: 'Thesis' } }], { 'Total-Results': '1' });
    const start = Number(url.searchParams.get('start'));
    const limit = Number(url.searchParams.get('limit'));
    return json(items.slice(start, start + limit), { 'Total-Results': String(items.length) });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('sync', () => {
  it('paginates, classifies items and backfills on first sync', async () => {
    const items = [
      item('P1', { itemType: 'journalArticle', title: 'Paper one', tags: [{ tag: 'read' }], pages: '10-29', creators: [{ creatorType: 'author', lastName: 'Lovelace' }], date: '2019-05' }),
      item('P2', { itemType: 'preprint', title: 'Paper two', tags: [], repository: 'arXiv' }),
      item('ATT', { itemType: 'attachment', parentItem: 'P1' }),
      item('ANN', { itemType: 'annotation', parentItem: 'ATT', annotationType: 'highlight', dateAdded: '2026-01-15T00:00:00Z' }),
      item('TR', { itemType: 'journalArticle', title: 'Trashed', deleted: 1 }),
      ...Array.from({ length: 150 }, (_, i) => item(`X${i}`, { itemType: 'note', parentItem: 'P2' })),
    ];
    const { f, calls } = fakeZotero(items, 77);
    const res = await sync(settings, emptyCache(), {}, () => {}, f);
    expect(calls.filter((c) => c.startsWith('/users/42/items')).length).toBe(2);
    expect(Object.keys(res.cache.papers).sort()).toEqual(['P1', 'P2']);
    expect(res.cache.papers.P1).toMatchObject({ numPages: 20, year: 2019, creators: ['Lovelace'] });
    expect(res.cache.papers.P2.venue).toBe('arXiv');
    expect(res.cache.attachments.ATT).toBe('P1');
    expect(Object.keys(res.cache.annotations)).toHaveLength(151);
    expect(res.cache.libraryVersion).toBe(77);
    expect(res.cache.collections.COL).toBe('Thesis');
    expect(res.ledger.P1).toEqual({ date: '2026-01-15T00:00:00Z', source: 'backfill' });
    expect(res.newlyRead).toEqual([]);
  });

  it('syncs incrementally: deletions, newly read papers', async () => {
    const first = await sync(settings, emptyCache(), {}, () => {}, fakeZotero([
      item('P1', { itemType: 'journalArticle', tags: [] }),
      item('P2', { itemType: 'journalArticle', tags: [] }),
    ], 10).f);
    const { f, calls } = fakeZotero([
      item('P1', { itemType: 'journalArticle', tags: [{ tag: 'read' }], dateModified: '2026-12-18T09:00:00Z' }),
    ], 11, ['P2']);
    const res = await sync(settings, first.cache, first.ledger, () => {}, f);
    expect(calls.some((c) => c.includes('since=10'))).toBe(true);
    expect(Object.keys(res.cache.papers)).toEqual(['P1']);
    expect(res.newlyRead).toEqual(['P1']);
    expect(res.ledger.P1).toEqual({ date: '2026-12-18T09:00:00Z', source: 'detected' });
  });
});
