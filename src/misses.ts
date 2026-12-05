// The sort of a failed review: one read-only session on the cheapest model says which kinds of miss its reasons show.
// Each kind becomes a miss line, so a kind that comes back in two plans can be proposed as a principle.
import { fence } from './brief.ts';
import { outcomeOf } from './learn.ts';
import type { SessionResult } from './adapters/claude-code.ts';
import type { Config } from './config.ts';
import { append, modelTime, read } from './ledger.ts';
import type { Entry, ReviewFailed } from './ledger.ts';
import type { Principle } from './principles.ts';
import type { Start } from './run.ts';
import { limitLine, pickModel } from './seats.ts';
import type { Seat } from './seats.ts';

export const MISS_FROM = Date.UTC(2026, 11, 6);
export const MISS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const NAME_MAX = 60;
const WHAT_MAX = 300;
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const JSON_BLOCK = /```json[ \t]*\n([\s\S]*?)```/g;

export interface Ctx {
  root: string;
  ledger: string;
  seats: Seat[];
  config: Config;
  start: Start;
  now: () => number;
  log: (line: string) => void;
  principles: Principle[];
}

export interface MissKind { name: string; what: string; principle: string }

// One session on the cheapest model, written as a session line. Null when no seat is free or the session is limited;
// a limited session writes its limit line. It never waits for a seat.
export async function askCheap(c: Ctx, as: 'sorter' | 'disprover', plan: string, prompt: string): Promise<SessionResult | null> {
  const models: [string, string][] = [c.config.ladder[0]];
  const picked = pickModel(c.seats, read(c.ledger), c.now(), c.config.window_ms, models, 0);
  if (!('seat' in picked)) return null;
  const seat = picked.seat;
  const [model, effort] = models[picked.level];
  const at = c.now();
  const r = await c.start({
    prompt, cwd: c.root, model, effort, role: 'reviewer',
    seat: { name: seat.name, dir: seat.dir }, deadlineMs: c.config.deadlines.review,
  });
  const u = r.usage;
  append(c.ledger, {
    kind: 'session', at, plan, checkpoint: '', task: '', role: as, seat: seat.name, model, effort,
    in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
    ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
    ...modelTime(r),
  });
  if (r.limited) { append(c.ledger, limitLine(seat.name, model, r, c.now())); return null; }
  return r;
}

const keyOf = (plan: string, checkpoint: string, at: number): string => JSON.stringify([plan, checkpoint, at]);

// The failed reviews from MISS_FROM on that have no miss line yet, oldest first.
export function unsortedReviews(entries: Entry[]): ReviewFailed[] {
  const sorted = new Set<string>();
  for (const e of entries) if (e.kind === 'miss') sorted.add(keyOf(e.plan, e.checkpoint, e.review_at));
  return entries
    .filter((e): e is ReviewFailed => e.kind === 'review' && e.at >= MISS_FROM && !sorted.has(keyOf(e.plan, e.checkpoint, e.at)))
    .sort((a, b) => a.at - b.at);
}

// The kinds of a reply: the list `kinds` of its last fenced json block, or else of the whole reply. Null when there is no such list.
export function parseKinds(text: string, principles: string[]): MissKind[] | null {
  let body = text.trim();
  for (const m of text.matchAll(JSON_BLOCK)) body = m[1].trim();
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const kinds = (parsed as Record<string, unknown>).kinds;
  if (!Array.isArray(kinds)) return null;
  const seen = new Set<string>();
  const out: MissKind[] = [];
  for (const item of kinds) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = rec.name;
    if (typeof name !== 'string' || name.length > NAME_MAX || !NAME_RE.test(name) || seen.has(name)) continue;
    if (typeof rec.what !== 'string') continue;
    const what = rec.what.replace(/\s+/g, ' ').trim().slice(0, WHAT_MAX);
    if (what === '') continue;
    seen.add(name);
    const principle = typeof rec.principle === 'string' && principles.includes(rec.principle) ? rec.principle : '';
    out.push({ name, what, principle });
  }
  return out;
}

// The brief of the sort: the review, its reasons, the kinds of the last 30 days and the principles.
export function sortPrompt(review: ReviewFailed, entries: Entry[], principles: Principle[], now: number): string {
  const since = now - MISS_DAYS * DAY_MS;
  const firstWhat = new Map<string, string>();
  for (const e of entries) {
    if (e.kind !== 'miss' || e.name === '' || e.at < since) continue;
    if (!firstWhat.has(e.name)) firstWhat.set(e.name, e.what);
  }
  const kinds = [...firstWhat].map(([name, what]) => `- ${name}: ${what}`);
  return [
    '# Sort brief',
    '',
    'A review failed. Sort its reasons into kinds of miss. Read only; change nothing.',
    '',
    'Reply with one JSON object and nothing else: `{"kinds": [{"name": "...", "what": "...", "principle": "<name>" | null}]}`.',
    '',
    '- One record per kind of miss among the reasons, not one per reason.',
    '- `name`: the name of a kind under Kinds so far when it fits, exactly as written; else a new name of two to five lower-case words joined with hyphens.',
    '- `what`: one sentence that says what was missed, in words that fit any plan.',
    '- `principle`: the name of the principle listed below that already tells a session how to avoid this miss, else null.',
    '',
    '## Review',
    '',
    `Plan: ${review.plan}`,
    `Checkpoint: ${review.checkpoint === '' ? 'plan review' : review.checkpoint}`,
    '',
    '## Reasons',
    '',
    fence(review.reasons),
    '',
    '## Kinds so far',
    '',
    kinds.length === 0 ? 'none' : fence(kinds.join('\n')),
    '',
    '## Principles',
    '',
    principles.length === 0 ? 'none' : principles.map((p) => `- ${p.name}: ${p.when}`).join('\n'),
    '',
  ].join('\n');
}

// Sorts each unsorted review in turn, oldest first. The prompt of each review reads the ledger afresh, so it sees the kinds
// that an earlier review of this run named. The run stops at the first session that is limited or has no seat.
export async function sortReviews(c: Ctx): Promise<void> {
  for (const review of unsortedReviews(read(c.ledger))) {
    const prompt = sortPrompt(review, read(c.ledger), c.principles, c.now());
    const r = await askCheap(c, 'sorter', review.plan, prompt);
    if (r === null) return;
    const kinds = r.ok ? parseKinds(r.text, c.principles.map((p) => p.name)) : null;
    const where = review.checkpoint === '' ? 'plan' : review.checkpoint;
    const base = { kind: 'miss' as const, at: c.now(), plan: review.plan, checkpoint: review.checkpoint, review_at: review.at };
    if (kinds === null || kinds.length === 0) {
      const what = r.ok ? 'the reply held no kinds' : `the sort session ended with ${outcomeOf(r)}`;
      append(c.ledger, { ...base, name: '', what, principle: '' });
      c.log(`miss ${review.plan} ${where}: unread`);
      continue;
    }
    for (const k of kinds) append(c.ledger, { ...base, name: k.name, what: k.what, principle: k.principle });
    c.log(`miss ${review.plan} ${where}: ${kinds.map((k) => k.name).join(', ')}`);
  }
}
