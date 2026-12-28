import type { Annotation, Cache, Ledger, Library, Paper, Settings } from '../types';
import { libraryPrefix, zfetch } from './api';
import { updateLedger } from '../model/readEvents';
import { CACHE_SCHEMA, emptyCache } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ZItem {
  key: string;
  version: number;
  data: Record<string, any>;
}

const PAGE = 100;
const STANDALONE_DOCS = new Set(['application/pdf', 'application/epub+zip']);

/** Fetch every page of a multi-object endpoint. Restarts if the library changes mid-way. */
async function fetchAll(
  path: string,
  s: Settings,
  params: Record<string, string | number>,
  onPage: (done: number, total: number) => void,
  fetchImpl: typeof fetch,
): Promise<{ items: ZItem[]; version: number }> {
  for (let tryNo = 0; tryNo < 3; tryNo++) {
    const items: ZItem[] = [];
    let version = -1;
    let total = Infinity;
    let changed = false;
    for (let start = 0; start < total; start += PAGE) {
      const res = await zfetch<ZItem[]>(path, s.apiKey, { ...params, limit: PAGE, start }, fetchImpl);
      const v = Number(res.headers.get('Last-Modified-Version') || 0);
      if (version === -1) version = v;
      else if (v !== version) {
        changed = true;
        break;
      }
      items.push(...res.data);
      // If the browser can't read Total-Results, keep paging until a short page.
      const header = res.headers.get('Total-Results');
      total = header !== null ? Number(header) : res.data.length < PAGE ? items.length : Infinity;
      onPage(items.length, Number.isFinite(total) ? total : 0);
      if (res.data.length === 0) break;
    }
    // If Last-Modified-Version couldn't be read, the newest object's version is the library version.
    if (version <= 0) version = items.reduce((m, it) => Math.max(m, it.version ?? 0), 0);
    if (!changed) return { items, version };
  }
  throw new Error('Library kept changing during sync; try again in a moment.');
}

function parsePages(pages: unknown): number | undefined {
  if (typeof pages !== 'string') return undefined;
  const m = pages.match(/^\s*(\d+)\s*[-–—]+\s*(\d+)\s*$/);
  if (!m) return undefined;
  const n = Number(m[2]) - Number(m[1]) + 1;
  return n > 0 && n < 2000 ? n : undefined;
}

export function toPaper(it: ZItem): Paper {
  const d = it.data;
  const authors = (d.creators ?? []).filter((c: any) => c.creatorType === 'author');
  const creators = (authors.length ? authors : d.creators ?? [])
    .map((c: any) => c.lastName || c.name || '')
    .filter(Boolean);
  const year = typeof d.date === 'string' ? d.date.match(/\b(1[5-9]\d\d|20\d\d)\b/)?.[1] : undefined;
  const numPages = Number(d.numPages) > 0 ? Number(d.numPages) : parsePages(d.pages);
  return {
    key: it.key,
    title: d.title || '(untitled)',
    creators,
    year: year ? Number(year) : undefined,
    dateAdded: d.dateAdded,
    dateModified: d.dateModified,
    tags: (d.tags ?? []).map((t: any) => t.tag),
    itemType: d.itemType,
    venue:
      d.publicationTitle ||
      d.proceedingsTitle ||
      d.conferenceName ||
      d.bookTitle ||
      d.repository ||
      d.university ||
      d.websiteTitle ||
      undefined,
    numPages,
    url: d.url || (d.DOI ? `https://doi.org/${d.DOI}` : undefined),
    doi: d.DOI || (typeof d.extra === 'string' ? d.extra.match(/^DOI:\s*(\S+)/im)?.[1] : undefined) || undefined,
    collections: d.collections ?? [],
  };
}

/** Apply a batch of changed items from the API to the cache (mutates). */
export function applyItems(cache: Cache, items: ZItem[]) {
  for (const it of items) {
    const k = it.key;
    delete cache.papers[k];
    delete cache.annotations[k];
    delete cache.attachments[k];
    const d = it.data;
    if (d.deleted) continue; // in trash
    if (d.itemType === 'annotation') {
      if (d.parentItem) cache.annotations[k] = { key: k, parentKey: d.parentItem, dateAdded: d.dateAdded, kind: d.annotationType ?? 'highlight' } satisfies Annotation;
    } else if (d.itemType === 'note') {
      if (d.parentItem) cache.annotations[k] = { key: k, parentKey: d.parentItem, dateAdded: d.dateAdded, kind: 'note' };
    } else if (d.itemType === 'attachment') {
      if (d.parentItem) cache.attachments[k] = d.parentItem;
      // A PDF/EPUB with no parent item (e.g. Zotero couldn't retrieve its metadata) is still a paper.
      else if (STANDALONE_DOCS.has(d.contentType)) cache.papers[k] = toPaper(it);
    } else if (!d.parentItem) {
      cache.papers[k] = toPaper(it);
    }
  }
}

export interface SyncProgress {
  phase: string;
  done: number;
  total: number;
}

export interface SyncResult {
  cache: Cache;
  ledger: Ledger;
  /** Ledger keys ("<lib>:<itemKey>") of papers that gained a read tag since the last sync. */
  newlyRead: string[];
  changed: number;
}

/** Incrementally sync one library and reconcile its entries in the (account-wide) ledger. */
export async function sync(
  s: Settings,
  libId: string,
  prevCache: Cache,
  prevLedger: Ledger,
  onProgress: (p: SyncProgress) => void = () => {},
  fetchImpl: typeof fetch = fetch,
): Promise<SyncResult> {
  // A cache from an older version of the app may be missing items it didn't understand: start over.
  const cache: Cache = (prevCache.schema ?? 1) < CACHE_SCHEMA ? emptyCache() : structuredClone(prevCache);
  const since = cache.libraryVersion || 0;
  const prefix = libraryPrefix(libId);

  if (since > 0) {
    onProgress({ phase: 'Checking deletions', done: 0, total: 1 });
    const { data } = await zfetch<{ items: string[]; collections: string[] }>(
      prefix + '/deleted', s.apiKey, { since }, fetchImpl,
    );
    for (const k of data.items ?? []) {
      delete cache.papers[k];
      delete cache.annotations[k];
      delete cache.attachments[k];
    }
    for (const k of data.collections ?? []) delete cache.collections[k];
  }

  const cols = await fetchAll(prefix + '/collections', s, { since }, (done, total) =>
    onProgress({ phase: 'Collections', done, total }), fetchImpl);
  for (const c of cols.items) {
    if (c.data.deleted) delete cache.collections[c.key];
    else cache.collections[c.key] = c.data.name;
  }

  const { items, version } = await fetchAll(
    prefix + '/items', s, { since, includeTrashed: 1, format: 'json' },
    (done, total) => onProgress({ phase: 'Items', done, total }), fetchImpl,
  );
  applyItems(cache, items);
  cache.libraryVersion = Math.max(version, since);
  cache.schema = CACHE_SCHEMA;
  cache.lastSync = new Date().toISOString();

  const { ledger, newlyRead } = updateLedger(prevLedger, cache, readTagList(s), since === 0, libId);
  return { cache, ledger, newlyRead, changed: items.length };
}

export interface SyncAllResult {
  caches: Record<string, Cache>;
  ledger: Ledger;
  newlyRead: string[];
  errors: { lib: Library; message: string }[];
}

/** Sync each library in turn. One library failing doesn't stop the others. */
export async function syncAll(
  s: Settings,
  libs: Library[],
  prevCaches: Record<string, Cache>,
  prevLedger: Ledger,
  onProgress: (p: SyncProgress) => void = () => {},
  fetchImpl: typeof fetch = fetch,
): Promise<SyncAllResult> {
  const caches = { ...prevCaches };
  let ledger = prevLedger;
  const newlyRead: string[] = [];
  const errors: SyncAllResult['errors'] = [];
  for (const lib of libs) {
    const label = libs.length > 1 ? `${lib.name} · ` : '';
    try {
      const res = await sync(s, lib.id, caches[lib.id] ?? emptyCache(), ledger,
        (p) => onProgress({ ...p, phase: label + p.phase }), fetchImpl);
      caches[lib.id] = res.cache;
      ledger = res.ledger;
      newlyRead.push(...res.newlyRead);
    } catch (e) {
      errors.push({ lib, message: (e as Error).message });
    }
  }
  return { caches, ledger, newlyRead, errors };
}

export function readTagList(s: Settings): string[] {
  return s.readTags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}
