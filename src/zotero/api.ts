import type { Settings } from '../types';

const BASE = 'https://api.zotero.org';

export function libraryPrefix(s: Settings): string {
  return s.libraryType === 'group' ? `/groups/${s.groupId.trim()}` : `/users/${s.userId.trim()}`;
}

export function libraryId(s: Settings): string {
  if (s.demo) return 'demo';
  return libraryPrefix(s).slice(1);
}

export class ZoteroError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let backoffUntil = 0;

export interface ZResponse<T> {
  data: T;
  headers: Headers;
}

export async function zfetch<T>(
  path: string,
  apiKey: string,
  params: Record<string, string | number> = {},
  fetchImpl: typeof fetch = fetch,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<ZResponse<T>> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const wait = backoffUntil - Date.now();
    if (wait > 0) await sleep(wait);
    const res = await fetchImpl(url.toString(), {
      method: init.method ?? 'GET',
      headers: {
        'Zotero-API-Version': '3',
        'Zotero-API-Key': apiKey.trim(),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const backoff = res.headers.get('Backoff');
    if (backoff) backoffUntil = Date.now() + Number(backoff) * 1000;
    if ((res.status === 429 || res.status === 503) && attempt < 4) {
      const retry = Number(res.headers.get('Retry-After') || 2 ** attempt);
      await sleep(retry * 1000);
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const isWrite = (init.method ?? 'GET') !== 'GET';
      const msg =
        res.status === 403 && isWrite
          ? "This key can't write to this library. Create a key with write access."
          : res.status === 412
            ? 'The item changed in Zotero while saving.'
            : res.status === 403
          ? 'Access denied: check your API key and that it can read this library.'
          : res.status === 404
            ? 'Library not found: check your user or group ID.'
            : `Zotero API error ${res.status}: ${text.slice(0, 200)}`;
      throw new ZoteroError(res.status, msg);
    }
    const text = res.status === 204 ? '' : await res.text();
    return { data: (text ? JSON.parse(text) : null) as T, headers: res.headers };
  }
}

interface Perm {
  library?: boolean;
  write?: boolean;
}
export interface KeyInfo {
  userID: number;
  username: string;
  access: { user?: Perm; groups?: Record<string, Perm> };
}

/** Whether a key's permissions allow writing to the configured library. */
export function canWriteFrom(info: KeyInfo, s: Settings): boolean {
  if (s.libraryType === 'user') return !!info.access?.user?.write;
  const g = info.access?.groups ?? {};
  const perm = g[s.groupId.trim()] ?? g.all;
  return !!perm?.write;
}

export async function getKeyAccess(s: Settings, fetchImpl: typeof fetch = fetch): Promise<{ username: string; canWrite: boolean; info: KeyInfo }> {
  const { data } = await zfetch<KeyInfo>('/keys/current', s.apiKey, {}, fetchImpl);
  return { username: data.username, canWrite: canWriteFrom(data, s), info: data };
}

export async function testConnection(s: Settings, fetchImpl: typeof fetch = fetch): Promise<{ username: string; canWrite: boolean }> {
  const { username, canWrite, info } = await getKeyAccess(s, fetchImpl);
  if (s.libraryType === 'user' && String(info.userID) !== s.userId.trim()) {
    throw new Error(`This key belongs to user ID ${info.userID}, not ${s.userId}.`);
  }
  // Check the library itself is readable.
  await zfetch(libraryPrefix(s) + '/items/top', s.apiKey, { limit: 1 }, fetchImpl);
  return { username, canWrite };
}
