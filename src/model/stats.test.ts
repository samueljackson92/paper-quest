import { describe, expect, it } from 'vitest';
import { derive } from './stats';
import { badgeStatuses } from './badges';
import { makeDemo } from './demo';
import { mergeCaches } from './merge';
import { emptyCache, type Paper } from '../types';

const now = new Date(2026, 11, 18, 15); // Friday

const paper = (key: string, added: string, extra: Partial<Paper> = {}): Paper => ({
  key, title: key, creators: ['Ada'], dateAdded: added, dateModified: added, tags: ['read'], itemType: 'journalArticle', collections: [], venue: 'V', ...extra,
});

describe('derive', () => {
  it('computes periods, backlog and XP', () => {
    const c = emptyCache();
    c.papers.A = paper('A', '2026-12-01T10:00:00');
    c.papers.B = paper('B', '2025-01-01T10:00:00', { year: 1990 });
    c.papers.C = paper('C', '2026-01-01T10:00:00', { tags: [] });
    c.papers.W = paper('W', '2026-01-01T10:00:00', { itemType: 'webpage' });
    const ledger = {
      A: { date: new Date(2026, 11, 16, 10).toISOString(), source: 'detected' as const }, // Wed this week
      B: { date: new Date(2026, 11, 9, 10).toISOString(), source: 'detected' as const }, // last week
      W: { date: new Date(2026, 11, 17, 10).toISOString(), source: 'detected' as const },
    };
    const d = derive(c, ledger, { readTags: ['read'], weekStart: 1, excludeTypes: ['webpage'], now });
    expect(d.reads.map((r) => r.paper.key)).toEqual(['A', 'B']);
    expect(d.periods.week.count).toBe(1);
    expect(d.periods.week.prev).toBe(1); // B was Wed last week, within same span
    expect(d.periods.month.count).toBe(2);
    expect(d.backlog.map((p) => p.key)).toEqual(['C']);
    expect(d.totalXP).toBe(100 + 150);
    expect(d.libraryCount).toBe(3);
    const badges = Object.fromEntries(badgeStatuses(d).map((b) => [b.badge.id, b.unlocked]));
    expect(badges['papers-1']).toBe(true);
    expect(badges['archaeologist']).toBe(true);
    expect(badges['backlog-slayer']).toBe(true);
    expect(badges['papers-10']).toBe(false);
  });

  it('handles the demo library without errors', () => {
    const { caches, ledger } = makeDemo(now);
    const merged = mergeCaches([
      { lib: { id: 'users/0', name: 'Me', canWrite: true }, cache: caches['users/0'] },
      { lib: { id: 'groups/1', name: 'Lab', canWrite: true }, cache: caches['groups/1'] },
    ]);
    const d = derive(merged, ledger, { readTags: ['read'], weekStart: 1, excludeTypes: [], now });
    // 10 lab papers duplicate My Library papers and are merged
    expect(d.libraryCount).toBe(Object.keys(merged.papers).length - 10);
    expect(d.backlog.some((p) => p.inLibs?.length === 2)).toBe(true);
    expect(d.reads.length).toBeGreaterThan(50);
    expect(d.streak.current).toBeGreaterThanOrEqual(12);
    expect(d.streak.activeToday).toBe(true);
    expect(d.backlogSeries).toHaveLength(24);
    expect(badgeStatuses(d).filter((b) => b.unlocked).length).toBeGreaterThan(5);
  });
});
