import type { Settings } from '../types';

const BASE = 'https://api.zotero.org';

/** API path prefix for a library id such as "users/123" or "groups/456". */
export const libraryPrefix = (libId: string) => `/${libId}`;

/** Storage namespace for this account: the user's own library id. */
export function accountId(s: Settings): string {
  return s.demo ? 'demo' : `users/${s.userId.trim()}`;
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
      cache: 'no-store', // never reuse a cached response: we need the library's current state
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

function permFor(info: KeyInfo, libId: string): Perm | undefined {
  if (libId.startsWith('users/')) return info.access?.user;
  const g = info.access?.groups ?? {};
  return g[libId.slice('groups/'.length)] ?? g.all;
}

/** Whether a key may read / write a library ("users/1" or "groups/2"). */
export const canReadFrom = (info: KeyInfo, libId: string) => !!permFor(info, libId)?.library;
export const canWriteFrom = (info: KeyInfo, libId: string) => !!permFor(info, libId)?.write;

export async function getKeyInfo(s: Settings, fetchImpl: typeof fetch = fetch): Promise<KeyInfo> {
  const { data } = await zfetch<KeyInfo>('/keys/current', s.apiKey, {}, fetchImpl);
  if (String(data.userID) !== s.userId.trim()) {
    throw new Error(`This key belongs to user ID ${data.userID}, not ${s.userId.trim()}.`);
  }
  return data;
}
