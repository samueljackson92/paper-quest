import type { Library, Settings } from '../types';
import { canReadFrom, canWriteFrom, getKeyInfo, zfetch } from './api';

interface ZGroup {
  id: number;
  data: { name: string };
}

/**
 * Every library this key can read: the user's own library plus each group they belong to.
 * Returns the key's username too, for the Settings page.
 */
export async function discoverLibraries(s: Settings, fetchImpl: typeof fetch = fetch): Promise<{ username: string; libraries: Library[] }> {
  const info = await getKeyInfo(s, fetchImpl);
  const own = `users/${s.userId.trim()}`;
  const libraries: Library[] = [];
  if (canReadFrom(info, own)) libraries.push({ id: own, name: 'My Library', canWrite: canWriteFrom(info, own) });

  const groups: ZGroup[] = [];
  for (let start = 0, total = Infinity; start < total; start += 100) {
    const res = await zfetch<ZGroup[]>(`/users/${s.userId.trim()}/groups`, s.apiKey, { limit: 100, start }, fetchImpl);
    total = Number(res.headers.get('Total-Results') ?? res.data.length);
    groups.push(...res.data);
    if (!res.data.length) break;
  }
  groups.sort((a, b) => a.data.name.localeCompare(b.data.name));
  for (const g of groups) {
    const id = `groups/${g.id}`;
    if (canReadFrom(info, id)) libraries.push({ id, name: g.data.name, canWrite: canWriteFrom(info, id) });
  }
  if (!libraries.length) throw new Error("This key can't read any libraries. Tick \"Allow library access\" when creating it.");
  return { username: info.username, libraries };
}
