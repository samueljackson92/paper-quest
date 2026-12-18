import type { Annotation, Cache, Ledger, LedgerSource, Paper } from '../types';
import { addDays, dayKey, daysBetween, monthKey, startOfDay, startOfWeek } from './dates';
import {
  annotationXP, computeStreak, computeWeeklyStreak, levelInfo, paperXP,
  type LevelInfo, type PaperXP, type StreakInfo, type WeekStreakInfo,
} from './game';
import { annotationsByPaper, paperKeyFor } from './readEvents';

export interface ReadEvent {
  paper: Paper;
  date: Date;
  day: string;
  source: LedgerSource;
  xp: PaperXP;
  waitedDays: number;
}

export interface DayActivity {
  reads: number;
  annotations: number;
  xp: number;
}

export interface PeriodStat {
  label: string;
  count: number;
  prev: number;
  prevLabel: string;
  xp: number;
}

export interface Derived {
  now: Date;
  reads: ReadEvent[]; // newest first
  readKeys: Set<string>;
  activity: Map<string, DayActivity>;
  annotationDates: Date[];
  annByPaper: Map<string, Annotation[]>;
  totalXP: number;
  annotationXPTotal: number;
  level: LevelInfo;
  streak: StreakInfo;
  weekStreak: WeekStreakInfo;
  periods: { week: PeriodStat; month: PeriodStat; year: PeriodStat };
  monthly: { key: string; date: Date; count: number; xp: number }[];
  backlog: Paper[];
  libraryCount: number;
  pagesRead: number;
  topVenues: [string, number][];
  topAuthors: [string, number][];
  topTags: [string, number][];
  waitMedian: number | null;
  backlogSeries: { key: string; date: Date; unread: number; added: number; read: number }[];
  weekday: number[];
  hours: number[];
  hasBackfill: boolean;
}

function top(counter: Map<string, number>, n = 8): [string, number][] {
  return [...counter.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

function bump(m: Map<string, number>, k: string, by = 1) {
  m.set(k, (m.get(k) ?? 0) + by);
}

export interface DeriveOptions {
  readTags: string[];
  weekStart: 0 | 1;
  excludeTypes: string[];
  now?: Date;
}

export function derive(cache: Cache, ledger: Ledger, opts: DeriveOptions): Derived {
  const now = opts.now ?? new Date();
  const exclude = new Set(opts.excludeTypes);
  const inScope = (p: Paper) => !exclude.has(p.itemType);
  const papers = Object.values(cache.papers).filter(inScope);

  /* reads */
  const reads: ReadEvent[] = [];
  for (const [key, entry] of Object.entries(ledger)) {
    const p = cache.papers[key];
    if (!p || !inScope(p)) continue;
    const date = new Date(entry.date);
    reads.push({
      paper: p, date, day: dayKey(date), source: entry.source,
      xp: paperXP(p, date), waitedDays: Math.max(0, daysBetween(new Date(p.dateAdded), date)),
    });
  }
  reads.sort((a, b) => b.date.getTime() - a.date.getTime());
  const readKeys = new Set(reads.map((r) => r.paper.key));

  /* activity + XP */
  const activity = new Map<string, DayActivity>();
  const act = (d: string) => {
    let a = activity.get(d);
    if (!a) activity.set(d, (a = { reads: 0, annotations: 0, xp: 0 }));
    return a;
  };
  let totalXP = 0;
  for (const r of reads) {
    const a = act(r.day);
    a.reads++;
    a.xp += r.xp.total;
    totalXP += r.xp.total;
  }
  const annByPaper = annotationsByPaper(cache);
  const annotationDates: Date[] = [];
  const perPaperDay = new Map<string, number>();
  for (const ann of Object.values(cache.annotations)) {
    const pk = paperKeyFor(ann, cache);
    if (!pk || !inScope(cache.papers[pk])) continue;
    const d = new Date(ann.dateAdded);
    annotationDates.push(d);
    const day = dayKey(d);
    act(day).annotations++;
    bump(perPaperDay, `${pk}|${day}`);
  }
  let annotationXPTotal = 0;
  for (const [k, count] of perPaperDay) {
    const xp = annotationXP(count);
    act(k.split('|')[1]).xp += xp;
    annotationXPTotal += xp;
  }
  totalXP += annotationXPTotal;

  /* streaks */
  const activeDays = new Set(activity.keys());
  const streak = computeStreak(activeDays, now);
  const weekStreak = computeWeeklyStreak(reads.map((r) => r.date), now, opts.weekStart);

  /* periods (to-date comparisons, so a Tuesday isn't compared to a whole week) */
  const countIn = (from: Date, to: Date) => reads.filter((r) => r.date >= from && r.date < to);
  const tomorrow = addDays(startOfDay(now), 1);
  const wk = startOfWeek(now, opts.weekStart);
  const elapsedWeek = tomorrow.getTime() - wk.getTime();
  const weekReads = countIn(wk, tomorrow);
  const prevWk = addDays(wk, -7);
  const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const pmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pmDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const pmEnd = new Date(pmStart.getFullYear(), pmStart.getMonth(), Math.min(now.getDate(), pmDays) + 1);
  const yStart = new Date(now.getFullYear(), 0, 1);
  const pyStart = new Date(now.getFullYear() - 1, 0, 1);
  const pyEnd = addDays(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()), 1);
  const monthReads = countIn(mStart, tomorrow);
  const yearReads = countIn(yStart, tomorrow);
  const xpOf = (rs: ReadEvent[]) => rs.reduce((s, r) => s + r.xp.total, 0);
  const periods = {
    week: { label: 'This week', count: weekReads.length, prev: countIn(prevWk, new Date(prevWk.getTime() + elapsedWeek)).length, prevLabel: 'same point last week', xp: xpOf(weekReads) },
    month: { label: 'This month', count: monthReads.length, prev: countIn(pmStart, pmEnd).length, prevLabel: 'same point last month', xp: xpOf(monthReads) },
    year: { label: `${now.getFullYear()}`, count: yearReads.length, prev: countIn(pyStart, pyEnd).length, prevLabel: `same point in ${now.getFullYear() - 1}`, xp: xpOf(yearReads) },
  };

  /* monthly, last 24 months */
  const monthCounts = new Map<string, { count: number; xp: number }>();
  for (const r of reads) {
    const k = monthKey(r.date);
    const m = monthCounts.get(k) ?? { count: 0, xp: 0 };
    m.count++;
    m.xp += r.xp.total;
    monthCounts.set(k, m);
  }
  const monthly = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const m = monthCounts.get(monthKey(d));
    monthly.push({ key: monthKey(d), date: d, count: m?.count ?? 0, xp: m?.xp ?? 0 });
  }

  /* backlog */
  const backlog = papers.filter((p) => !readKeys.has(p.key)).sort((a, b) => a.dateAdded.localeCompare(b.dateAdded));

  /* breakdowns */
  const venues = new Map<string, number>(), authors = new Map<string, number>(), tags = new Map<string, number>();
  const lowerRead = new Set(opts.readTags);
  let pagesRead = 0;
  const weekday = new Array(7).fill(0);
  for (const r of reads) {
    if (r.paper.venue) bump(venues, r.paper.venue);
    for (const a of r.paper.creators.slice(0, 3)) bump(authors, a);
    for (const t of r.paper.tags) if (!lowerRead.has(t.toLowerCase())) bump(tags, t);
    pagesRead += r.paper.numPages ?? 0;
    weekday[r.date.getDay()]++;
  }
  const hours = new Array(24).fill(0);
  for (const d of annotationDates) hours[d.getHours()]++;
  const waits = reads.map((r) => r.waitedDays).sort((a, b) => a - b);
  const waitMedian = waits.length ? waits[Math.floor(waits.length / 2)] : null;

  /* backlog size at the end of each of the last 24 months */
  const addedByMonth = new Map<string, number>();
  for (const p of papers) bump(addedByMonth, monthKey(new Date(p.dateAdded)));
  const firstMonth = monthly[0].key;
  let unread = 0;
  for (const p of papers) if (monthKey(new Date(p.dateAdded)) < firstMonth) unread++;
  for (const r of reads) if (monthKey(r.date) < firstMonth) unread--;
  const backlogSeries = monthly.map((m) => {
    const added = addedByMonth.get(m.key) ?? 0;
    unread += added - m.count;
    return { key: m.key, date: m.date, unread: Math.max(0, unread), added, read: m.count };
  });

  return {
    now, reads, readKeys, activity, annotationDates, annByPaper, totalXP, annotationXPTotal,
    level: levelInfo(totalXP), streak, weekStreak, periods, monthly, backlog,
    libraryCount: papers.length, pagesRead, topVenues: top(venues), topAuthors: top(authors), topTags: top(tags),
    waitMedian, backlogSeries, weekday, hours, hasBackfill: reads.some((r) => r.source === 'backfill'),
  };
}
