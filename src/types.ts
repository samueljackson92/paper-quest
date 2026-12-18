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
  collections: string[];
}

/** A PDF annotation or a child note. parentKey is an attachment key (annotation) or a paper key (note). */
export interface Annotation {
  key: string;
  parentKey: string;
  dateAdded: string;
  kind: string;
}

export interface Cache {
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
  libraryType: 'user' | 'group';
  groupId: string;
  readTags: string; // comma separated, case-insensitive
  weekStart: 0 | 1; // 0 = Sunday, 1 = Monday
  excludeTypes: string[];
  demo: boolean;
}

export const emptyCache = (): Cache => ({
  libraryVersion: 0,
  papers: {},
  annotations: {},
  attachments: {},
  collections: {},
});
