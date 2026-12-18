import type { Derived } from './stats';
import { dayKey, monthKey, startOfWeek, addDays } from './dates';

export interface Badge {
  id: string;
  icon: string;
  name: string;
  desc: string;
  /** [current value, target] - unlocked when value >= target */
  progress: (d: Derived) => [number, number];
}

const reads = (d: Derived) => d.reads.length;
const any = (cond: boolean): [number, number] => [cond ? 1 : 0, 1];

function maxPerDay(d: Derived) {
  let m = 0;
  for (const a of d.activity.values()) m = Math.max(m, a.reads);
  return m;
}

function maxPerWeek(d: Derived) {
  const c = new Map<string, number>();
  for (const r of d.reads) {
    const k = dayKey(startOfWeek(r.date, 1));
    c.set(k, (c.get(k) ?? 0) + 1);
  }
  return Math.max(0, ...c.values());
}

function weekendWarrior(d: Derived) {
  const days = new Set(d.reads.map((r) => r.day));
  for (const r of d.reads) {
    if (r.date.getDay() === 6 && days.has(dayKey(addDays(r.date, 1)))) return true;
  }
  return false;
}

/** This month beats every previous month (with at least 3 months of history). */
function personalBest(d: Derived): [number, number] {
  const byMonth = new Map<string, number>();
  for (const r of d.reads) byMonth.set(monthKey(r.date), (byMonth.get(monthKey(r.date)) ?? 0) + 1);
  const cur = monthKey(d.now);
  const prevBest = Math.max(0, ...[...byMonth].filter(([k]) => k < cur).map(([, v]) => v));
  if (byMonth.size < 3) return [0, 1];
  return [byMonth.get(cur) ?? 0, prevBest + 1];
}

/** Some month where you read more than you added (and at least 3). */
function backlogBuster(d: Derived) {
  return d.backlogSeries.some((m) => m.read >= 3 && m.read > m.added);
}

function venueCount(d: Derived) {
  return new Set(d.reads.map((r) => r.paper.venue).filter(Boolean)).size;
}

const tiers = (n: number, icon: string, name: string): Badge => ({
  id: `papers-${n}`, icon, name, desc: `Finish ${n} paper${n > 1 ? 's' : ''}.`, progress: (d) => [reads(d), n],
});
const streak = (n: number, icon: string, name: string): Badge => ({
  id: `streak-${n}`, icon, name, desc: `Keep a ${n}-day reading streak.`, progress: (d) => [d.streak.longest, n],
});

export const BADGES: Badge[] = [
  tiers(1, '📄', 'First Paper'),
  tiers(10, '📚', 'Bookworm'),
  tiers(25, '🧠', 'Well Read'),
  tiers(50, '🎓', 'Half Century'),
  tiers(100, '💯', 'Centurion'),
  tiers(250, '🏛️', 'Living Library'),
  tiers(500, '🌌', 'Omniscient'),
  streak(3, '🔥', 'Kindling'),
  streak(7, '🔥', 'On Fire'),
  streak(30, '☄️', 'Unstoppable'),
  streak(100, '🌋', 'Volcanic'),
  { id: 'weeks-4', icon: '📅', name: 'Monthly Habit', desc: 'Read at least one paper a week for 4 weeks in a row.', progress: (d) => [d.weekStreak.longest, 4] },
  { id: 'weeks-12', icon: '🗓️', name: 'Quarter of Focus', desc: 'Read at least one paper a week for 12 weeks in a row.', progress: (d) => [d.weekStreak.longest, 12] },
  { id: 'hat-trick', icon: '🎩', name: 'Hat Trick', desc: 'Finish 3 papers in a single day.', progress: (d) => [maxPerDay(d), 3] },
  { id: 'marathon', icon: '🏃', name: 'Marathon Week', desc: 'Finish 10 papers in one week.', progress: (d) => [maxPerWeek(d), 10] },
  { id: 'weekend', icon: '🏖️', name: 'Weekend Warrior', desc: 'Finish a paper on both Saturday and Sunday of the same weekend.', progress: (d) => any(weekendWarrior(d)) },
  { id: 'archaeologist', icon: '🏺', name: 'Archaeologist', desc: 'Read a paper published 20+ years ago.', progress: (d) => any(d.reads.some((r) => r.paper.year && r.paper.year <= d.now.getFullYear() - 20)) },
  { id: 'backlog-slayer', icon: '🗡️', name: 'Backlog Slayer', desc: 'Read a paper that sat in your library for over a year.', progress: (d) => any(d.reads.some((r) => r.waitedDays >= 365)) },
  { id: 'speed-reader', icon: '⚡', name: 'Hot off the Press', desc: 'Read a paper within a day of adding it.', progress: (d) => any(d.reads.some((r) => r.waitedDays <= 1 && r.source !== 'backfill')) },
  { id: 'backlog-buster', icon: '📉', name: 'Backlog Buster', desc: 'Read more papers than you added in a month (min. 3).', progress: (d) => any(backlogBuster(d)) },
  { id: 'personal-best', icon: '🏆', name: 'Personal Best', desc: 'Beat your best month ever, this month.', progress: personalBest },
  { id: 'polymath', icon: '🧭', name: 'Polymath', desc: 'Read papers from 10 different venues.', progress: (d) => [venueCount(d), 10] },
  { id: 'tome', icon: '📖', name: 'Tome Raider', desc: 'Finish a paper of 50+ pages.', progress: (d) => any(d.reads.some((r) => (r.paper.numPages ?? 0) >= 50)) },
  { id: 'highlighter', icon: '🖍️', name: 'Highlighter', desc: 'Make 100 annotations.', progress: (d) => [d.annotationDates.length, 100] },
  { id: 'annotator', icon: '✒️', name: 'Marginalia Master', desc: 'Make 1,000 annotations.', progress: (d) => [d.annotationDates.length, 1000] },
  { id: 'night-owl', icon: '🦉', name: 'Night Owl', desc: 'Annotate between midnight and 4am.', progress: (d) => any(d.annotationDates.some((t) => t.getHours() < 4)) },
  { id: 'early-bird', icon: '🐦', name: 'Early Bird', desc: 'Annotate between 5am and 7am.', progress: (d) => any(d.annotationDates.some((t) => t.getHours() >= 5 && t.getHours() < 7)) },
];

export interface BadgeStatus {
  badge: Badge;
  value: number;
  target: number;
  unlocked: boolean;
}

export function badgeStatuses(d: Derived): BadgeStatus[] {
  return BADGES.map((badge) => {
    const [value, target] = badge.progress(d);
    return { badge, value: Math.min(value, target), target, unlocked: value >= target };
  });
}
