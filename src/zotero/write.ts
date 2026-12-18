import type { Settings } from '../types';
import { ZoteroError, libraryPrefix, zfetch } from './api';
import { readTagList } from './sync';

interface ZTag {
  tag: string;
  type?: number;
}

export interface WriteResult {
  changed: boolean;
  tags: string[];
  dateModified?: string;
}

/**
 * Add (read=true) or remove (read=false) the read tag on an item in Zotero.
 * A PATCH replaces the whole tag list, so we fetch the item's current tags and version first,
 * and send If-Unmodified-Since-Version so we never overwrite a concurrent edit (retry once on 412).
 */
export async function setReadTag(
  s: Settings,
  libId: string,
  itemKey: string,
  read: boolean,
  fetchImpl: typeof fetch = fetch,
): Promise<WriteResult> {
  const readTags = readTagList(s);
  if (!readTags.length) throw new Error('Set a read tag in Settings first.');
  const firstTag = s.readTags.split(',').map((t) => t.trim()).find(Boolean)!;
  const path = `${libraryPrefix(libId)}/items/${itemKey}`;

  for (let attempt = 0; ; attempt++) {
    const { data: item } = await zfetch<{ version: number; data: { tags?: ZTag[]; dateModified?: string } }>(path, s.apiKey, {}, fetchImpl);
    const tags = item.data.tags ?? [];
    const isRead = tags.some((t) => readTags.includes(t.tag.toLowerCase()));
    if (isRead === read) return { changed: false, tags: tags.map((t) => t.tag), dateModified: item.data.dateModified };
    const next = read ? [...tags, { tag: firstTag }] : tags.filter((t) => !readTags.includes(t.tag.toLowerCase()));
    try {
      await zfetch(path, s.apiKey, {}, fetchImpl, {
        method: 'PATCH',
        body: { tags: next },
        headers: { 'If-Unmodified-Since-Version': String(item.version) },
      });
      return { changed: true, tags: next.map((t) => t.tag), dateModified: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
    } catch (e) {
      if (e instanceof ZoteroError && e.status === 412 && attempt === 0) continue;
      throw e;
    }
  }
}
