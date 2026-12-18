import { describe, expect, it } from 'vitest';
import { setReadTag } from './write';
import { canWriteFrom, type KeyInfo } from './api';
import type { Settings } from '../types';

const settings: Settings = { userId: '42', apiKey: 'k', libraryType: 'user', groupId: '', readTags: 'Read, done', weekStart: 1, excludeTypes: [], demo: false };

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: { tags: { tag: string; type?: number }[] };
}

/** Fake item endpoint. `patchStatuses` are returned in order for successive PATCHes. */
function fakeItem(tags: { tag: string; type?: number }[], patchStatuses: number[] = [204]) {
  const calls: Call[] = [];
  let version = 5;
  const f = (async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined });
    if (method === 'GET') {
      return new Response(JSON.stringify({ key: 'ABC', version, data: { key: 'ABC', tags } }), { status: 200 });
    }
    const status = patchStatuses.shift() ?? 204;
    if (status === 412) version++; // someone else edited it
    return new Response(status === 204 ? null : 'err', { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('setReadTag', () => {
  it('adds the first read tag, keeping existing tags and their type, with a version precondition', async () => {
    const { f, calls } = fakeItem([{ tag: 'ml' }, { tag: 'auto', type: 1 }]);
    const res = await setReadTag(settings, 'ABC', true, f);
    expect(res.changed).toBe(true);
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.url).toBe('https://api.zotero.org/users/42/items/ABC');
    expect(patch.headers['If-Unmodified-Since-Version']).toBe('5');
    expect(patch.headers['Content-Type']).toBe('application/json');
    expect(patch.body).toEqual({ tags: [{ tag: 'ml' }, { tag: 'auto', type: 1 }, { tag: 'Read' }] });
    expect(res.tags).toEqual(['ml', 'auto', 'Read']);
  });

  it('does nothing if the item already has a read tag (any case)', async () => {
    const { f, calls } = fakeItem([{ tag: 'DONE' }]);
    const res = await setReadTag(settings, 'ABC', true, f);
    expect(res.changed).toBe(false);
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('removes every configured read tag when unmarking', async () => {
    const { f, calls } = fakeItem([{ tag: 'read' }, { tag: 'ml' }, { tag: 'Done', type: 1 }]);
    await setReadTag(settings, 'ABC', false, f);
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ tags: [{ tag: 'ml' }] });
  });

  it('re-fetches and retries once on 412', async () => {
    const { f, calls } = fakeItem([], [412, 204]);
    await setReadTag(settings, 'ABC', true, f);
    const patches = calls.filter((c) => c.method === 'PATCH');
    expect(patches.map((p) => p.headers['If-Unmodified-Since-Version'])).toEqual(['5', '6']);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('gives up after a second 412', async () => {
    const { f } = fakeItem([], [412, 412]);
    await expect(setReadTag(settings, 'ABC', true, f)).rejects.toThrow(/changed in Zotero/);
  });

  it('explains a 403 on write', async () => {
    const { f } = fakeItem([], [403]);
    await expect(setReadTag(settings, 'ABC', true, f)).rejects.toThrow(/can't write/);
  });

  it('writes to group libraries', async () => {
    const { f, calls } = fakeItem([]);
    await setReadTag({ ...settings, libraryType: 'group', groupId: '99' }, 'ABC', true, f);
    expect(calls[0].url).toBe('https://api.zotero.org/groups/99/items/ABC');
  });
});

describe('canWriteFrom', () => {
  const info = (access: KeyInfo['access']): KeyInfo => ({ userID: 42, username: 'me', access });
  it('reads user library permission', () => {
    expect(canWriteFrom(info({ user: { library: true, write: true } }), settings)).toBe(true);
    expect(canWriteFrom(info({ user: { library: true } }), settings)).toBe(false);
  });
  it('reads a specific group, falling back to all groups', () => {
    const g = { ...settings, libraryType: 'group' as const, groupId: '99' };
    expect(canWriteFrom(info({ groups: { '99': { library: true, write: true } } }), g)).toBe(true);
    expect(canWriteFrom(info({ groups: { all: { library: true, write: true } } }), g)).toBe(true);
    expect(canWriteFrom(info({ groups: { all: { library: true, write: true }, '99': { library: true, write: false } } }), g)).toBe(false);
    expect(canWriteFrom(info({ user: { write: true } }), g)).toBe(false);
  });
});
