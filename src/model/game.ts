import type { Paper } from '../types';
import { addDays, dayKey, daysBetween, parseDayKey, startOfWeek } from './dates';

/* ---------------------------------------------------------------- XP */

export const XP = {
  paper: 100,
  perPageOver10: 1,
  pageBonusCap: 100,
  backlog30: 25,
  backlog180: 50,
  annotation: 5,
  annotationDailyCapPerPaper: 50,
};

export interface PaperXP {
  base: number;
  length: number;
  backlog: number;
  total: number;
}

/** XP for finishing a paper. `readAt` defaults to now, used for the Backlog page's preview. */
export function paperXP(p: Paper, readAt: Date = new Date()): PaperXP {
  const base = XP.paper;
  const length = p.numPages ? Math.min(XP.pageBonusCap, Math.max(0, p.numPages - 10) * XP.perPageOver10) : 0;
  const waited = daysBetween(new Date(p.dateAdded), readAt);
  const backlog = waited > 180 ? XP.backlog180 : waited > 30 ? XP.backlog30 : 0;
  return { base, length, backlog, total: base + length + backlog };
}

/** XP from annotations: count per (paper, day), capped per paper per day. */
export function annotationXP(countForPaperOnDay: number): number {
  return Math.min(XP.annotationDailyCapPerPaper, countForPaperOnDay * XP.annotation);
}

/* ---------------------------------------------------------------- Levels */

/** XP needed to go from level n to n+1. */
export const levelCost = (n: number) => Math.round(100 * Math.pow(n, 1.5));

const TITLES: [number, string][] = [
  [1, 'Abstract Skimmer'],
  [2, 'Figure Glancer'],
  [3, 'Intro Reader'],
  [4, 'Related-Work Wanderer'],
  [5, 'Methods Decoder'],
  [6, 'Citation Hunter'],
  [7, 'Footnote Diver'],
  [8, 'Appendix Explorer'],
  [9, 'Reviewer #2'],
  [10, 'Peer Reviewer'],
  [11, 'Workshop Organizer'],
  [12, 'Area Chair'],
  [13, 'Senior Area Chair'],
  [14, 'Program Chair'],
  [15, 'Keynote Speaker'],
  [16, 'Editor-in-Chief'],
  [17, 'Fellow'],
  [18, 'Distinguished Scholar'],
  [19, 'Laureate'],
  [20, 'Emeritus'],
];

export function levelTitle(level: number): string {
  let t = TITLES[0][1];
  for (const [l, name] of TITLES) if (level >= l) t = name;
  return t;
}

export interface LevelInfo {
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForLevel: number;
  totalXP: number;
}

export function levelInfo(totalXP: number): LevelInfo {
  let level = 1;
  let remaining = totalXP;
  while (remaining >= levelCost(level)) {
    remaining -= levelCost(level);
    level++;
  }
  return { level, title: levelTitle(level), xpIntoLevel: remaining, xpForLevel: levelCost(level), totalXP };
}

/* ---------------------------------------------------------------- Streaks */

export const MAX_FREEZES = 2;
export const DAYS_PER_FREEZE = 7;

export interface StreakInfo {
  current: number;
  longest: number;
  freezes: number;
  activeToday: boolean;
  frozenDays: string[];
}

/**
 * Daily streak over the set of active day keys. Every 7 consecutive active days earn a freeze
 * (max 2 banked) that automatically covers one missed day. Today not being active yet does not
 * break the streak: you still have until midnight.
 */
export function computeStreak(activeDays: Set<string>, today: Date): StreakInfo {
  const todayKey = dayKey(today);
  if (activeDays.size === 0) return { current: 0, longest: 0, freezes: 0, activeToday: false, frozenDays: [] };
  const first = [...activeDays].sort()[0];
  let cur = 0, longest = 0, freezes = 0, sinceFreeze = 0;
  let frozenDays: string[] = [];
  const pendingFrozen: string[] = [];
  const end = parseDayKey(todayKey);
  for (let d = parseDayKey(first); d <= end; d = addDays(d, 1)) {
    const k = dayKey(d);
    if (activeDays.has(k)) {
      cur++;
      sinceFreeze++;
      if (sinceFreeze === DAYS_PER_FREEZE) {
        freezes = Math.min(MAX_FREEZES, freezes + 1);
        sinceFreeze = 0;
      }
      frozenDays.push(...pendingFrozen);
      pendingFrozen.length = 0;
    } else if (k === todayKey) {
      // grace period for today
    } else if (cur > 0 && freezes > 0) {
      freezes--;
      pendingFrozen.push(k);
    } else {
      cur = 0;
      sinceFreeze = 0;
      freezes = 0;
      pendingFrozen.length = 0;
    }
    longest = Math.max(longest, cur);
  }
  // Frozen days that are still "bridging" to today count as protected too.
  frozenDays = frozenDays.concat(pendingFrozen);
  return { current: cur, longest, freezes, activeToday: activeDays.has(todayKey), frozenDays };
}

export interface WeekStreakInfo {
  current: number;
  longest: number;
  thisWeekDone: boolean;
}

/** Consecutive weeks with at least one finished paper. The current week can still be completed. */
export function computeWeeklyStreak(readDays: Date[], today: Date, weekStart: 0 | 1): WeekStreakInfo {
  const weeks = new Set(readDays.map((d) => dayKey(startOfWeek(d, weekStart))));
  const thisWeek = startOfWeek(today, weekStart);
  const thisWeekDone = weeks.has(dayKey(thisWeek));
  if (weeks.size === 0) return { current: 0, longest: 0, thisWeekDone };
  const first = parseDayKey([...weeks].sort()[0]);
  let cur = 0, longest = 0;
  for (let w = first; w <= thisWeek; w = addDays(w, 7)) {
    const k = dayKey(w);
    if (weeks.has(k)) cur++;
    else if (k !== dayKey(thisWeek)) cur = 0;
    longest = Math.max(longest, cur);
  }
  return { current: cur, longest, thisWeekDone };
}
