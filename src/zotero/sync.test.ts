import { describe, expect, it } from 'vitest';
import { sync, syncAll } from './sync';
import { discoverLibraries } from './libraries';
import { emptyCache, type Settings } from '../types';

const settings: Settings = { userId: '42', apiKey: 'k', libraries: [], readTags: 'read', weekStart: 1, excludeTypes: [], demo: false };

const item = (key: string, data: Record<string, unknown>) => ({ key, version: 1, data: { key, dateAdded: '2026-01-01T00:00:00Z', dateModified: '2026-02-01T00:00:00Z', ...data } });

type Item = ReturnType<typeof item>;

/** Minimal fake of the Zotero Web API v3. `libs` maps "/users/42" etc. to that library's items. */
function fakeZotero(libs: Record<string, Item[]>, version: number, deleted: string[] = [], extra: (url: URL) => Response | undefined = () => undefined) {
  const calls: string[] = [];
  const f = (async (input: string) => {
    const url = new URL(input);
    calls.push(url.pathname + url.search);
    const json = (body: unknown, h: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'Last-Modified-Version': String(version), ...h } });
    const special = extra(url);
    if (special) return special;
    const prefix = Object.keys(libs).find((p) => url.pathname.startsWith(p + '/'));
    if (!prefix) return new Response('nope', { status: 404 });
    if (url.pathname.endsWith('/deleted')) return json({ items: deleted, collections: [] });
    if (url.pathname.endsWith('/collections')) return json([{ key: 'COL', version: 1, data: { name: 'Thesis' } }], { 'Total-Results': '1' });
    const items = libs[prefix];
    const start = Number(url.searchParams.get('start'));
    const limit = Number(url.searchParams.get('limit'));
    return json(items.slice(start, start + limit), { 'Total-Results': String(items.length) });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('sync', () => {
  it('paginates, classifies items and backfills on first sync', async () => {
    const items = [
      item('P1', { itemType: 'journalArticle', title: 'Paper one', tags: [{ tag: 'read' }], pages: '10-29', creators: [{ creatorType: 'author', lastName: 'Lovelace' }], date: '2019-05', DOI: '10.1/abc' }),
      item('P2', { itemType: 'preprint', title: 'Paper two', tags: [], repository: 'arXiv', extra: 'DOI: 10.2/xyz' }),
      item('ATT', { itemType: 'attachment', parentItem: 'P1' }),
      item('ANN', { itemType: 'annotation', parentItem: 'ATT', annotationType: 'highlight', dateAdded: '2026-01-15T00:00:00Z' }),
      item('TR', { itemType: 'journalArticle', title: 'Trashed', deleted: 1 }),
      ...Array.from({ length: 150 }, (_, i) => item(`X${i}`, { itemType: 'note', parentItem: 'P2' })),
    ];
    const { f, calls } = fakeZotero({ '/users/42': items }, 77);
    const res = await sync(settings, 'users/42', emptyCache(), {}, () => {}, f);
    expect(calls.filter((c) => c.startsWith('/users/42/items')).length).toBe(2);
    expect(Object.keys(res.cache.papers).sort()).toEqual(['P1', 'P2']);
    expect(res.cache.papers.P1).toMatchObject({ numPages: 20, year: 2019, creators: ['Lovelace'], doi: '10.1/abc' });
    expect(res.cache.papers.P2).toMatchObject({ venue: 'arXiv', doi: '10.2/xyz' });
    expect(res.cache.attachments.ATT).toBe('P1');
    expect(Object.keys(res.cache.annotations)).toHaveLength(151);
    expect(res.cache.libraryVersion).toBe(77);
    expect(res.cache.collections.COL).toBe('Thesis');
    expect(res.ledger['users/42:P1']).toEqual({ date: '2026-01-15T00:00:00Z', source: 'backfill' });
    expect(res.newlyRead).toEqual([]);
  });

  it('syncs incrementally: deletions, newly read papers', async () => {
    const first = await sync(settings, 'users/42', emptyCache(), {}, () => {}, fakeZotero({ '/users/42': [
      item('P1', { itemType: 'journalArticle', tags: [] }),
      item('P2', { itemType: 'journalArticle', tags: [] }),
    ] }, 10).f);
    const { f, calls } = fakeZotero({ '/users/42': [
      item('P1', { itemType: 'journalArticle', tags: [{ tag: 'read' }], dateModified: '2026-12-18T09:00:00Z' }),
    ] }, 11, ['P2']);
    const res = await sync(settings, 'users/42', first.cache, first.ledger, () => {}, f);
    expect(calls.some((c) => c.includes('since=10'))).toBe(true);
    expect(Object.keys(res.cache.papers)).toEqual(['P1']);
    expect(res.newlyRead).toEqual(['users/42:P1']);
    expect(res.ledger['users/42:P1']).toEqual({ date: '2026-12-18T09:00:00Z', source: 'detected' });
  });
});

describe('sync robustness', () => {
  it('pages to the end and finds the version even if the browser hides Total-Results / Last-Modified-Version', async () => {
    const items = Array.from({ length: 230 }, (_, i) => ({ ...item(`P${i}`, { itemType: 'journalArticle', title: `T${i}` }), version: i + 1 }));
    const f = (async (input: string) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/collections')) return new Response('[]', { status: 200 });
      const start = Number(url.searchParams.get('start'));
      return new Response(JSON.stringify(items.slice(start, start + 100)), { status: 200 }); // no headers at all
    }) as unknown as typeof fetch;
    const res = await sync(settings, 'users/42', emptyCache(), {}, () => {}, f);
    expect(Object.keys(res.cache.papers)).toHaveLength(230);
    expect(res.cache.libraryVersion).toBe(230);
  });

  it('counts standalone PDFs as papers, and moves them under their parent once Zotero adds one', async () => {
    const pdf = item('PDF1', { itemType: 'attachment', title: 'Smith 2024 - Something.pdf', contentType: 'application/pdf' });
    const img = item('IMG1', { itemType: 'attachment', title: 'figure.png', contentType: 'image/png' });
    const first = await sync(settings, 'users/42', emptyCache(), {}, () => {}, fakeZotero({ '/users/42': [pdf, img] }, 3).f);
    expect(Object.keys(first.cache.papers)).toEqual(['PDF1']);
    expect(first.cache.papers.PDF1).toMatchObject({ title: 'Smith 2024 - Something.pdf', itemType: 'attachment' });
    const later = await sync(settings, 'users/42', first.cache, first.ledger, () => {}, fakeZotero({ '/users/42': [
      item('PAR', { itemType: 'journalArticle', title: 'Something' }),
      item('PDF1', { itemType: 'attachment', parentItem: 'PAR', contentType: 'application/pdf' }),
    ] }, 4).f);
    expect(Object.keys(later.cache.papers)).toEqual(['PAR']);
    expect(later.cache.attachments.PDF1).toBe('PAR');
  });
});

describe('cache schema', () => {
  it('re-downloads a library cached by an older version of the app, keeping read dates', async () => {
    const old = { libraryVersion: 50, papers: {}, annotations: {}, attachments: {}, collections: {} }; // no schema: v1
    const ledger = { 'users/42:P1': { date: '2026-03-01T00:00:00Z', source: 'detected' as const } };
    const { f, calls } = fakeZotero({ '/users/42': [
      item('P1', { itemType: 'journalArticle', tags: [{ tag: 'read' }] }),
      item('PDF', { itemType: 'attachment', contentType: 'application/pdf', title: 'skipped by v1.pdf' }),
    ] }, 50);
    const res = await sync(settings, 'users/42', old, ledger, () => {}, f);
    expect(calls.some((c) => c.includes('/deleted'))).toBe(false); // full sync, not incremental
    expect(calls.find((c) => c.includes('/items'))).toContain('since=0');
    expect(Object.keys(res.cache.papers).sort()).toEqual(['P1', 'PDF']);
    expect(res.ledger['users/42:P1'].date).toBe('2026-03-01T00:00:00Z');
    expect(res.cache.schema).toBeGreaterThan(1);
  });
});

describe('syncAll', () => {
  it('syncs each library into its own cache and one ledger; a failing library does not stop the rest', async () => {
    const { f } = fakeZotero({
      '/users/42': [item('A', { itemType: 'journalArticle', tags: [{ tag: 'read' }] })],
      '/groups/7': [item('A', { itemType: 'book', tags: [{ tag: 'read' }] }), item('B', { itemType: 'book', tags: [] })],
    }, 5);
    const libs = [
      { id: 'users/42', name: 'My Library', canWrite: true },
      { id: 'groups/7', name: 'Lab', canWrite: true },
      { id: 'groups/404', name: 'Gone', canWrite: false },
    ];
    const res = await syncAll(settings, libs, {}, {}, () => {}, f);
    expect(Object.keys(res.caches).sort()).toEqual(['groups/7', 'users/42']);
    expect(Object.keys(res.caches['groups/7'].papers).sort()).toEqual(['A', 'B']);
    expect(Object.keys(res.ledger).sort()).toEqual(['groups/7:A', 'users/42:A']);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].lib.name).toBe('Gone');
  });
});

describe('discoverLibraries', () => {
  const keys = (access: unknown, userID = 42) => (url: URL) =>
    url.pathname === '/keys/current' ? new Response(JSON.stringify({ userID, username: 'ada', access }), { status: 200 }) : undefined;
  const groups = [{ id: 7, data: { name: 'Zeta lab' } }, { id: 8, data: { name: 'Alpha club' } }, { id: 9, data: { name: 'No access' } }];
  const groupsRoute = (url: URL) =>
    url.pathname === '/users/42/groups' ? new Response(JSON.stringify(groups), { status: 200, headers: { 'Total-Results': '3' } }) : undefined;

  it('lists your library and the groups the key can read, with write access', async () => {
    const access = { user: { library: true, write: true }, groups: { '7': { library: true, write: true }, '8': { library: true, write: false } } };
    const { f } = fakeZotero({}, 1, [], (u) => keys(access)(u) ?? groupsRoute(u));
    const { username, libraries } = await discoverLibraries(settings, f);
    expect(username).toBe('ada');
    expect(libraries).toEqual([
      { id: 'users/42', name: 'My Library', canWrite: true },
      { id: 'groups/8', name: 'Alpha club', canWrite: false },
      { id: 'groups/7', name: 'Zeta lab', canWrite: true },
    ]);
  });

  it('applies "all groups" permissions', async () => {
    const access = { user: { library: true }, groups: { all: { library: true, write: true } } };
    const { f } = fakeZotero({}, 1, [], (u) => keys(access)(u) ?? groupsRoute(u));
    const { libraries } = await discoverLibraries(settings, f);
    expect(libraries.map((l) => [l.id, l.canWrite])).toEqual([['users/42', false], ['groups/8', true], ['groups/9', true], ['groups/7', true]]);
  });

  it("rejects a key that belongs to someone else", async () => {
    const { f } = fakeZotero({}, 1, [], keys({ user: { library: true } }, 99));
    await expect(discoverLibraries(settings, f)).rejects.toThrow(/belongs to user ID 99/);
  });
});
