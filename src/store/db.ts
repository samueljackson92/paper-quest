import { del, get, set } from 'idb-keyval';
import type { Cache, Ledger, Library, Settings } from '../types';
import { emptyCache } from '../types';

const SETTINGS_KEY = 'pq.settings';

export const defaultSettings: Settings = {
  userId: '',
  apiKey: '',
  libraries: [],
  readTags: 'read',
  weekStart: 1,
  excludeTypes: [],
  demo: false,
};

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    // v1 settings had a single library chosen with libraryType/groupId.
    if (!Array.isArray(raw.libraries)) {
      raw.libraries = raw.libraryType === 'group' && raw.groupId ? [`groups/${String(raw.groupId).trim()}`] : [];
    }
    delete raw.libraryType;
    delete raw.groupId;
    return { ...defaultSettings, ...raw };
  } catch {
    return defaultSettings;
  }
}

/** The library ids to sync: the user's selection, or just their own library. */
export function selectedLibraries(s: Settings): string[] {
  if (s.demo) return DEMO_LIBS.map((l) => l.id);
  return s.libraries.length ? s.libraries : [`users/${s.userId.trim()}`];
}

export const DEMO_LIBS = [
  { id: 'users/0', name: 'My Library', canWrite: true },
  { id: 'groups/1', name: 'Lab reading group', canWrite: true },
];

export function saveSettings(s: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export const isConfigured = (s: Settings) =>
  s.demo || (!!s.apiKey && !!s.userId.trim());

export async function loadCache(lib: string): Promise<Cache> {
  return (await get<Cache>(`cache:${lib}`)) ?? emptyCache();
}
export const saveCache = (lib: string, c: Cache) => set(`cache:${lib}`, c);

export const saveLedger = (account: string, l: Ledger) => set(`ledger:${account}`, l);

/**
 * Load the account's ledger. Keys are "<libraryId>:<itemKey>".
 * v1 kept one ledger per library with bare item keys: those are prefixed and merged in once.
 */
export async function loadLedger(account: string, libs: string[]): Promise<Ledger> {
  const ledger: Ledger = {};
  let migrated = false;
  for (const [k, e] of Object.entries((await get<Ledger>(`ledger:${account}`)) ?? {})) {
    if (k.includes(':')) ledger[k] = e;
    else {
      ledger[`${account}:${k}`] = e;
      migrated = true;
    }
  }
  for (const lib of libs) {
    if (lib === account || !lib.startsWith('groups/')) continue;
    const old = await get<Ledger>(`ledger:${lib}`);
    if (!old) continue;
    for (const [k, e] of Object.entries(old)) ledger[`${lib}:${k}`] ??= e;
    await del(`ledger:${lib}`);
    migrated = true;
  }
  if (migrated) await saveLedger(account, ledger);
  return ledger;
}

export async function loadLibraries(account: string): Promise<Library[] | undefined> {
  return get<Library[]>(`libraries:${account}`);
}
export const saveLibraries = (account: string, l: Library[]) => set(`libraries:${account}`, l);

export async function clearCache(lib: string) {
  await del(`cache:${lib}`);
}

export async function clearAll(account: string, libs: string[]) {
  for (const lib of libs) await del(`cache:${lib}`);
  await del(`ledger:${account}`);
  localStorage.removeItem(`pq.seen:${account}`);
}

/* Celebration bookkeeping: which badges / level the user has already been shown. */
export interface Seen {
  badges: string[];
  level: number;
}
export function loadSeen(lib: string): Seen | null {
  try {
    return JSON.parse(localStorage.getItem(`pq.seen:${lib}`) || 'null');
  } catch {
    return null;
  }
}
export function saveSeen(lib: string, s: Seen) {
  localStorage.setItem(`pq.seen:${lib}`, JSON.stringify(s));
}
