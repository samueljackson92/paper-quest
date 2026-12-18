import type { Cache, Ledger, Paper } from '../types';
import { DAY, addDays, startOfDay } from './dates';

/** Deterministic PRNG (mulberry32) so the demo is the same on every load. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = ['Towards', 'Rethinking', 'Scaling', 'Learning', 'On the Limits of', 'Revisiting', 'Understanding', 'A Survey of', 'Efficient', 'Robust', 'Provable', 'Emergent'];
const B = ['Sparse', 'Contrastive', 'Causal', 'Bayesian', 'Self-Supervised', 'Diffusion-Based', 'Graph', 'Multimodal', 'Federated', 'Neural', 'Probabilistic', 'Hierarchical'];
const C = ['Representations', 'Attention', 'Inference', 'Optimization', 'World Models', 'Retrieval', 'Program Synthesis', 'Protein Folding', 'Reinforcement Learning', 'Language Models', 'Uncertainty', 'Generalization'];
const D = ['', '', ' at Scale', ' in the Wild', ' with Few Labels', ' via Distillation', ': A Unified View', ' Without Tears'];
const VENUES = ['NeurIPS', 'ICML', 'ICLR', 'Nature', 'Science', 'JMLR', 'ACL', 'CVPR', 'arXiv', 'PNAS', 'AAAI', 'TMLR', 'Cell', 'EMNLP'];
const NAMES = ['Nguyen', 'Okafor', 'Silva', 'Kowalski', 'Tanaka', 'Haddad', 'Larsen', 'Ivanova', 'Mensah', 'Chen', 'García', 'Patel', 'Müller', 'Rossi', 'Kim', 'Novak'];
const TAGS = ['methods', 'theory', 'survey', 'to-cite', 'thesis', 'benchmark', 'reading-group'];

/** Demo data: "My Library" plus a lab group that shares some papers with it. */
export function makeDemo(now = new Date()): { caches: Record<string, Cache>; ledger: Ledger } {
  const r = rng(42);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const today = startOfDay(now);
  const cache: Cache = { libraryVersion: 1, lastSync: now.toISOString(), papers: {}, annotations: {}, attachments: {}, collections: { C1: 'Thesis', C2: 'Reading group', C3: 'Side project' } };
  const ledger: Ledger = {};
  const span = 900; // days of history
  let annN = 0;
  const annotate = (attKey: string, day: Date, n: number) => {
    for (let i = 0; i < n; i++) {
      const hour = r() < 0.05 ? Math.floor(r() * 4) : 8 + Math.floor(r() * 15);
      const t = new Date(day.getTime() + hour * 3600_000 + Math.floor(r() * 3600_000));
      if (t > now) continue;
      const key = `N${annN++}`;
      cache.annotations[key] = { key, parentKey: attKey, dateAdded: t.toISOString(), kind: r() < 0.8 ? 'highlight' : 'note' };
    }
  };

  for (let i = 0; i < 320; i++) {
    const key = `D${String(i).padStart(4, '0')}`;
    // more papers added recently
    const ageDays = Math.floor(Math.pow(r(), 1.4) * span);
    const added = new Date(today.getTime() - ageDays * DAY + Math.floor(r() * 20) * 3600_000);
    const year = Math.max(1975, now.getFullYear() - Math.floor(Math.pow(r(), 3) * 40));
    const p: Paper = {
      key,
      title: `${pick(A)} ${pick(B)} ${pick(C)}${pick(D)}`,
      creators: Array.from({ length: 1 + Math.floor(r() * 4) }, () => pick(NAMES)),
      year,
      dateAdded: added.toISOString(),
      dateModified: added.toISOString(),
      tags: r() < 0.5 ? [pick(TAGS)] : [],
      itemType: r() < 0.85 ? (r() < 0.5 ? 'journalArticle' : 'conferencePaper') : r() < 0.5 ? 'preprint' : 'book',
      venue: pick(VENUES),
      numPages: r() < 0.8 ? 6 + Math.floor(Math.pow(r(), 2) * 60) : undefined,
      url: 'https://example.org/paper/' + key,
      doi: `10.5555/demo.${key.toLowerCase()}`,
      collections: r() < 0.6 ? [pick(['C1', 'C2', 'C3'])] : [],
    };
    if (p.itemType === 'book') p.numPages = 200 + Math.floor(r() * 300);
    cache.papers[key] = p;
    cache.attachments[key + 'A'] = key;

    // read probability rises with age; reading speeds up in recent months
    if (r() < 0.25 + 0.4 * Math.min(1, ageDays / 200)) {
      const wait = Math.floor(Math.pow(r(), 2.5) * ageDays);
      const readDay = addDays(startOfDay(added), wait);
      if (readDay > today) continue;
      const readAt = new Date(readDay.getTime() + (9 + Math.floor(r() * 13)) * 3600_000);
      if (readAt > now) continue;
      p.tags.push('read');
      p.dateModified = readAt.toISOString();
      ledger[`users/0:${key}`] = { date: readAt.toISOString(), source: 'detected' };
      annotate(key + 'A', readDay, Math.floor(r() * 12));
      if (r() < 0.4) annotate(key + 'A', addDays(readDay, -1), Math.floor(r() * 6));
    }
  }

  // A live streak: some activity on each of the last 11 days.
  const keys = Object.keys(cache.papers);
  for (let d = 0; d <= 11; d++) annotate(pick(keys) + 'A', addDays(today, -d), 1 + Math.floor(r() * 4));
  // ...including today, so the demo shows a lit flame.
  cache.annotations.TODAY = { key: 'TODAY', parentKey: pick(keys) + 'A', dateAdded: new Date(Math.max(today.getTime(), now.getTime() - 1800_000)).toISOString(), kind: 'highlight' };

  // A shared lab group: 50 papers of its own plus 10 that are also in My Library (same DOI).
  const lab: Cache = { libraryVersion: 1, lastSync: now.toISOString(), papers: {}, annotations: {}, attachments: {}, collections: { L1: 'Journal club' } };
  for (let i = 0; i < 60; i++) {
    const key = `G${String(i).padStart(4, '0')}`;
    const shared = i < 10 ? cache.papers[keys[i * 7]] : undefined;
    const ageDays = Math.floor(r() * 400);
    const added = new Date(today.getTime() - ageDays * DAY).toISOString();
    const p: Paper = shared
      ? { ...shared, key, tags: [], dateAdded: added, dateModified: added, collections: ['L1'] }
      : {
        key, title: `${pick(A)} ${pick(B)} ${pick(C)}${pick(D)}`, creators: [pick(NAMES), pick(NAMES)], year: now.getFullYear() - Math.floor(r() * 5),
        dateAdded: added, dateModified: added, tags: [], itemType: 'journalArticle', venue: pick(VENUES), numPages: 8 + Math.floor(r() * 20),
        url: 'https://example.org/paper/' + key, doi: `10.5555/demo.${key.toLowerCase()}`, collections: r() < 0.5 ? ['L1'] : [],
      };
    lab.papers[key] = p;
    if (!shared && r() < 0.3) {
      const readAt = new Date(Math.min(now.getTime() - 3600_000, Date.parse(added) + Math.floor(r() * 60) * DAY));
      p.tags.push('read');
      ledger[`groups/1:${key}`] = { date: readAt.toISOString(), source: 'detected' };
    }
  }
  return { caches: { 'users/0': cache, 'groups/1': lab }, ledger };
}
