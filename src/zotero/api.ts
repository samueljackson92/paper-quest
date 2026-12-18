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
): Promise<ZResponse<T>> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const wait = backoffUntil - Date.now();
    if (wait > 0) await sleep(wait);
    const res = await fetchImpl(url.toString(), {
      headers: { 'Zotero-API-Version': '3', 'Zotero-API-Key': apiKey.trim() },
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
      const msg =
        res.status === 403
          ? 'Access denied: check your API key and that it can read this library.'
          : res.status === 404
            ? 'Library not found: check your user or group ID.'
            : `Zotero API error ${res.status}: ${text.slice(0, 200)}`;
      throw new ZoteroError(res.status, msg);
    }
    return { data: (await res.json()) as T, headers: res.headers };
  }
}

export interface KeyInfo {
  userID: number;
  username: string;
  access: unknown;
}

export async function testConnection(s: Settings, fetchImpl: typeof fetch = fetch): Promise<string> {
  const { data } = await zfetch<KeyInfo>('/keys/current', s.apiKey, {}, fetchImpl);
  if (s.libraryType === 'user' && String(data.userID) !== s.userId.trim()) {
    throw new Error(`This key belongs to user ID ${data.userID}, not ${s.userId}.`);
  }
  // Check the library itself is readable.
  await zfetch(libraryPrefix(s) + '/items/top', s.apiKey, { limit: 1 }, fetchImpl);
  return data.username;
}
