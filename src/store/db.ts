import { del, get, set } from 'idb-keyval';
import type { Cache, Ledger, Settings } from '../types';
import { emptyCache } from '../types';

const SETTINGS_KEY = 'pq.settings';

export const defaultSettings: Settings = {
  userId: '',
  apiKey: '',
  libraryType: 'user',
  groupId: '',
  readTags: 'read',
  weekStart: 1,
  excludeTypes: [],
  demo: false,
};

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export const isConfigured = (s: Settings) =>
  s.demo || (!!s.apiKey && (s.libraryType === 'user' ? !!s.userId : !!s.groupId));

export async function loadCache(lib: string): Promise<Cache> {
  return (await get<Cache>(`cache:${lib}`)) ?? emptyCache();
}
export const saveCache = (lib: string, c: Cache) => set(`cache:${lib}`, c);

export async function loadLedger(lib: string): Promise<Ledger> {
  return (await get<Ledger>(`ledger:${lib}`)) ?? {};
}
export const saveLedger = (lib: string, l: Ledger) => set(`ledger:${lib}`, l);

export async function clearCache(lib: string) {
  await del(`cache:${lib}`);
}

export async function clearAll(lib: string) {
  await del(`cache:${lib}`);
  await del(`ledger:${lib}`);
  localStorage.removeItem(`pq.seen:${lib}`);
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
