import { describe, expect, it } from 'vitest';
import { computeStreak, computeWeeklyStreak, levelCost, levelInfo, paperXP, annotationXP } from './game';
import { addDays, dayKey } from './dates';
import type { Paper } from '../types';

const today = new Date(2026, 11, 18, 15); // Fri 18 Dec 2026
const days = (...offsets: number[]) => new Set(offsets.map((o) => dayKey(addDays(today, -o))));

const paper = (over: Partial<Paper> = {}): Paper => ({
  key: 'K', title: 't', creators: [], dateAdded: today.toISOString(), dateModified: today.toISOString(),
  tags: [], itemType: 'journalArticle', collections: [], ...over,
});

describe('streaks', () => {
  it('is zero with no activity', () => {
    expect(computeStreak(new Set(), today).current).toBe(0);
  });
  it('counts consecutive days including today', () => {
    const s = computeStreak(days(0, 1, 2), today);
    expect(s).toMatchObject({ current: 3, longest: 3, activeToday: true });
  });
  it('does not break before today is over', () => {
    const s = computeStreak(days(1, 2, 3), today);
    expect(s).toMatchObject({ current: 3, activeToday: false });
  });
  it('breaks after a missed day without freezes', () => {
    expect(computeStreak(days(0, 2, 3), today).current).toBe(1);
    expect(computeStreak(days(0, 2, 3), today).longest).toBe(2);
  });
  it('earns a freeze after 7 days and spends it on a missed day', () => {
    // days 10..4 active (7 days), day 3 missed, days 2..0 active
    const s = computeStreak(days(10, 9, 8, 7, 6, 5, 4, 2, 1, 0), today);
    expect(s.current).toBe(10);
    expect(s.freezes).toBe(0);
    expect(s.frozenDays).toEqual([dayKey(addDays(today, -3))]);
  });
  it('resets when two days are missed with one freeze', () => {
    const s = computeStreak(days(11, 10, 9, 8, 7, 6, 5, 2, 1, 0), today);
    expect(s.current).toBe(3);
    expect(s.longest).toBe(7);
  });
  it('works across a year boundary', () => {
    const jan2 = new Date(2027, 0, 2);
    const s = computeStreak(new Set(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']), jan2);
    expect(s.current).toBe(4);
  });
  it('weekly streak spans weeks and tolerates an unfinished current week', () => {
    const reads = [addDays(today, -7), addDays(today, -14), addDays(today, -21)];
    expect(computeWeeklyStreak(reads, today, 1)).toMatchObject({ current: 3, longest: 3, thisWeekDone: false });
    expect(computeWeeklyStreak([...reads, today], today, 1).current).toBe(4);
    expect(computeWeeklyStreak([addDays(today, -14)], today, 1).current).toBe(0);
  });
});

describe('xp', () => {
  it('gives base XP for a fresh paper of unknown length', () => {
    expect(paperXP(paper(), today).total).toBe(100);
  });
  it('adds page and backlog bonuses', () => {
    const p = paper({ numPages: 30, dateAdded: addDays(today, -200).toISOString() });
    expect(paperXP(p, today)).toMatchObject({ base: 100, length: 20, backlog: 50, total: 170 });
    expect(paperXP(paper({ numPages: 500, dateAdded: addDays(today, -40).toISOString() }), today)).toMatchObject({ length: 100, backlog: 25 });
  });
  it('caps annotation XP per paper per day', () => {
    expect(annotationXP(3)).toBe(15);
    expect(annotationXP(40)).toBe(50);
  });
  it('levels up on the cost curve', () => {
    expect(levelInfo(0).level).toBe(1);
    expect(levelInfo(99).level).toBe(1);
    expect(levelInfo(100).level).toBe(2);
    expect(levelInfo(100 + levelCost(2)).level).toBe(3);
    const l = levelInfo(150);
    expect(l.xpIntoLevel).toBe(50);
    expect(l.xpForLevel).toBe(levelCost(2));
  });
});
