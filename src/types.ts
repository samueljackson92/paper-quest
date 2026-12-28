export interface Paper {
  key: string;
  title: string;
  creators: string[];
  year?: number;
  dateAdded: string;
  dateModified: string;
  tags: string[];
  itemType: string;
  venue?: string;
  numPages?: number;
  url?: string;
  doi?: string;
  collections: string[];
  /** Set on merged (multi-library) papers: library id ("users/1" | "groups/2") and the raw Zotero item key. */
  lib?: string;
  itemKey?: string;
  /** Every library holding a copy of this paper (after duplicate merging). */
  inLibs?: string[];
  /** When the most recent copy was added (dateAdded is the earliest copy). */
  latestAdded?: string;
}

export interface Library {
  id: string; // "users/123" or "groups/456"
  name: string;
  canWrite: boolean;
}

/** A PDF annotation or a child note. parentKey is an attachment key (annotation) or a paper key (note). */
export interface Annotation {
  key: string;
  parentKey: string;
  dateAdded: string;
  kind: string;
}

/**
 * Bump when the way Zotero items are turned into papers changes. A cache built with an older
 * schema is re-downloaded in full, because incremental sync never re-sends unchanged items.
 */
export const CACHE_SCHEMA = 2;

export interface Cache {
  schema?: number;
  libraryVersion: number;
  lastSync?: string;
  papers: Record<string, Paper>;
  annotations: Record<string, Annotation>;
  /** attachment key -> parent paper key */
  attachments: Record<string, string>;
  /** collection key -> name */
  collections: Record<string, string>;
}

export type LedgerSource = 'detected' | 'backfill' | 'manual';
export interface LedgerEntry {
  date: string; // ISO timestamp
  source: LedgerSource;
}
export type Ledger = Record<string, LedgerEntry>;

export interface Settings {
  userId: string;
  apiKey: string;
  /** Selected library ids. Empty means just your own library. */
  libraries: string[];
  readTags: string; // comma separated, case-insensitive
  weekStart: 0 | 1; // 0 = Sunday, 1 = Monday
  excludeTypes: string[];
  demo: boolean;
}

export const emptyCache = (): Cache => ({
  schema: CACHE_SCHEMA,
  libraryVersion: 0,
  papers: {},
  annotations: {},
  attachments: {},
  collections: {},
});
