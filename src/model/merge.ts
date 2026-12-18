import type { Cache, Library, Paper } from '../types';

export const SEP = ':';
/** Combined id for an item in a library, e.g. "groups/456:ABCD1234". Also the ledger key. */
export const itemId = (lib: string, key: string) => `${lib}${SEP}${key}`;

/**
 * Combine per-library caches into one, prefixing every key with its library so items from
 * different libraries can't collide. Papers remember their library and raw item key.
 */
export function mergeCaches(entries: { lib: Library; cache: Cache }[]): Cache {
  const out: Cache = { libraryVersion: 0, papers: {}, annotations: {}, attachments: {}, collections: {} };
  const many = entries.length > 1;
  let lastSync: string | undefined;
  for (const { lib, cache } of entries) {
    const id = (k: string) => itemId(lib.id, k);
    for (const p of Object.values(cache.papers)) {
      out.papers[id(p.key)] = { ...p, key: id(p.key), itemKey: p.key, lib: lib.id, collections: p.collections.map(id) };
    }
    for (const a of Object.values(cache.annotations)) {
      out.annotations[id(a.key)] = { ...a, key: id(a.key), parentKey: id(a.parentKey) };
    }
    for (const [att, parent] of Object.entries(cache.attachments)) out.attachments[id(att)] = id(parent);
    for (const [k, name] of Object.entries(cache.collections)) out.collections[id(k)] = many ? `${name} (${lib.name})` : name;
    // "Last synced" is the oldest of the libraries' sync times.
    if (cache.lastSync && (!lastSync || cache.lastSync < lastSync)) lastSync = cache.lastSync;
  }
  out.lastSync = lastSync;
  return out;
}

/**
 * Identity of the underlying work, so copies of one paper in several libraries count once:
 * the DOI when known, else the normalised title + year. Very short titles aren't merged.
 */
export function workId(p: Paper): string {
  const doi = p.doi?.trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  if (doi) return `doi:${doi}`;
  const t = p.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
  if (t.length < 12) return `key:${p.key}`;
  return `t:${t}|${p.year ?? ''}`;
}
