// The learning of principles from misses: a kind of miss that two plans show is due. Three fresh read-only sessions on the
// cheapest model try to disprove it; only when all three say it stands does a goal start that adds its principle.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { startSession } from './adapters/claude-code.ts';
import { fence } from './brief.ts';
import { startGoal } from './cmd/start.ts';
import type { Deps } from './cmd/start.ts';
import { outcomeOf, readCfg, readSeats } from './learn.ts';
import { append, ledgerFile, read } from './ledger.ts';
import type { Entry, Miss, ReviewFailed } from './ledger.ts';
import { askCheap, MISS_DAYS, sortReviews, unsortedReviews } from './misses.ts';
import type { Ctx } from './misses.ts';
import { loadPrinciples } from './principles.ts';
import type { Principle } from './principles.ts';

export const DISPROVERS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const EVIDENCE_MAX = 600;
const UNREAD_NO_VERDICT = 'the reply held no verdict';
const JSON_BLOCK = /```json[ \t]*\n([\s\S]*?)```/g;

export interface Due { name: string; what: string; plans: string[]; misses: Miss[] }
interface Verdict { verdict: 'stands' | 'disproved'; reason: string }

// The goal of the first candidate or unused line whose goal is still open, or null. A goal is open until it ships.
export function openPrincipleGoal(root: string, entries: Entry[]): string | null {
  for (const e of entries) {
    if (e.kind !== 'candidate' && e.kind !== 'unused') continue;
    if (e.goal !== '' && goalOpen(root, entries, e.goal)) return e.goal;
  }
  return null;
}

function goalOpen(root: string, entries: Entry[], goal: string): boolean {
  if (entries.some((e) => e.kind === 'shipped' && e.plan === goal)) return false;
  return existsSync(join(root, 'plans', `${goal}.goal.txt`)) || existsSync(join(root, 'plans', `${goal}.md`));
}

// The kinds that are due, in the order of their names: no goal is open, and two or more plans show the kind
// in miss lines after its newest candidate line, within MISS_DAYS, with no principle that covers it.
export function dueKinds(root: string, entries: Entry[], now: number): Due[] {
  if (openPrincipleGoal(root, entries) !== null) return [];
  const since = now - MISS_DAYS * DAY_MS;
  const names = [...new Set(entries.filter((e): e is Miss => e.kind === 'miss' && e.name !== '').map((e) => e.name))].sort();
  const due: Due[] = [];
  for (const name of names) {
    let cut = 0;
    for (const e of entries) if (e.kind === 'candidate' && e.name === name) cut = Math.max(cut, e.at);
    const misses = entries
      .filter((e): e is Miss => e.kind === 'miss' && e.name === name && e.principle === '' && e.at > cut && e.at >= since)
      .sort((a, b) => a.at - b.at);
    const plans: string[] = [];
    for (const m of misses) if (!plans.includes(m.plan)) plans.push(m.plan);
    if (plans.length < 2) continue;
    due.push({ name, what: misses[0].what, plans, misses });
  }
  return due;
}

// The verdict of a disprove reply: the last fenced json block of it, or else the whole reply. Null when there is no valid verdict.
export function parseDisprove(text: string): Verdict | null {
  let body = text.trim();
  for (const m of text.matchAll(JSON_BLOCK)) body = m[1].trim();
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const rec = parsed as Record<string, unknown>;
  const verdict = rec.verdict;
  if (verdict !== 'stands' && verdict !== 'disproved') return null;
  if (typeof rec.reason !== 'string') return null;
  const reason = rec.reason.trim();
  if (verdict === 'disproved' && reason === '') return null;
  return { verdict, reason };
}

// Squeezes every run of white space to one space, so a value takes one line.
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

// One evidence line of a counted miss: its review date, plan, checkpoint and the reasons of that review.
function evidenceLine(m: Miss, entries: Entry[]): string {
  const review = entries.find((e): e is ReviewFailed =>
    e.kind === 'review' && e.plan === m.plan && e.checkpoint === m.checkpoint && e.at === m.review_at);
  const reasons = review === undefined ? 'not found' : oneLine(review.reasons).slice(0, EVIDENCE_MAX);
  const where = m.checkpoint === '' ? 'plan review' : `checkpoint ${m.checkpoint}`;
  return `- ${new Date(m.review_at).toISOString().slice(0, 10)}, plan ${m.plan}, ${where}: ${reasons}`;
}

function evidence(due: Due, entries: Entry[]): string {
  return due.misses.map((m) => evidenceLine(m, entries)).join('\n');
}

// The brief of a disprove session: the candidate, its evidence and the principles.
export function disprovePrompt(due: Due, entries: Entry[], principles: Principle[]): string {
  return [
    '# Disprove brief',
    '',
    'A kind of miss came back in more than one plan. Selfwind wants to make a principle of it: a rule every session works by from then on. Try to disprove that. Read only; change nothing.',
    '',
    'You may read the plans under `plans/`. Search `.selfwind/ledger.jsonl` with Grep; never read it whole.',
    '',
    'Reply with one JSON object and nothing else: `{"verdict": "disproved" | "stands", "reason": "..."}`.',
    '',
    '- `disproved`: the reasons below are not one kind of miss, or a principle listed below already covers it, or the plans show that the reviews were wrong, or a check of Selfwind already stops this miss today. `reason` says which, in one sentence.',
    '- `stands`: you looked and found none of these. `reason` says what you checked.',
    '',
    '## Candidate',
    '',
    fence(`Name: ${due.name}\nWhat: ${due.what}`),
    '',
    '## Evidence',
    '',
    fence(evidence(due, entries)),
    '',
    '## Principles',
    '',
    principles.length === 0 ? 'none' : principles.map((p) => `- ${p.name}: ${p.when}`).join('\n'),
    '',
  ].join('\n');
}

// The text of the goal that adds the principle of a due kind that no session could disprove.
export function principleGoal(due: Due, entries: Entry[]): string {
  return [
    `Add the principle ${due.name}: ${due.what}`,
    `A miss of this kind came back in ${due.plans.length} plans in the last ${MISS_DAYS} days, no principle covers it, and three sessions could not disprove it.`,
    'Evidence:',
    evidence(due, entries),
    `Add one file principles/${due.name}.md in the form of the other files there: its name, one when line and a short body in our own words. Give it a better name when one says the rule more clearly.`,
    'Owner choice: a principle is learned only when the owner says yes at the merge. Selfwind asks that question itself when the branch adds the file.',
  ].join('\n');
}

// Writes the candidate line of a due kind and logs its verdict.
function settle(c: Ctx, due: Due, verdict: 'stands' | 'disproved' | 'unread', reason: string, goal: string): void {
  append(c.ledger, {
    kind: 'candidate', at: c.now(), name: due.name, what: due.what, plans: due.plans.join('; '), verdict, reason, goal,
  });
  const tail = verdict === 'stands' ? `, goal ${goal}` : verdict === 'disproved' ? `: ${reason}` : '';
  c.log(`candidate ${due.name}: ${verdict}${tail}`);
}

// Runs up to DISPROVERS sessions on one due kind, one after the other. False when the run must stop: no seat or a limit.
async function handle(c: Ctx, due: Due): Promise<boolean> {
  for (let i = 0; i < DISPROVERS; i += 1) {
    const r = await askCheap(c, 'disprover', '', disprovePrompt(due, read(c.ledger), c.principles));
    if (r === null) return false;
    const v = r.ok ? parseDisprove(r.text) : null;
    if (v === null) {
      settle(c, due, 'unread', r.ok ? UNREAD_NO_VERDICT : `a disprove session ended with ${outcomeOf(r)}`, '');
      return true;
    }
    if (v.verdict === 'disproved') {
      settle(c, due, 'disproved', v.reason, '');
      return true;
    }
  }
  const { plan } = await startGoal({ root: c.root, goal: principleGoal(due, read(c.ledger)) });
  settle(c, due, 'stands', '', plan);
  return true;
}

// Learns the kinds of the failed reviews and proposes the principles that stand. It never throws:
// an error is logged as `miss failed` and the queue goes on.
export async function learnMisses(opts: { root: string } & Deps): Promise<void> {
  const { root } = opts;
  const log = opts.log ?? (() => {});
  try {
    if (!existsSync(join(root, 'principles'))) return;
    const ledger = ledgerFile(root);
    const now = opts.now ?? (() => Date.now());
    const entries = read(ledger);
    if (unsortedReviews(entries).length === 0 && dueKinds(root, entries, now()).length === 0) return;

    const seats = opts.seats ?? readSeats();
    const config = opts.config ?? readCfg(root);
    const start = opts.start ?? startSession;
    const principles = loadPrinciples(join(root, 'principles'));
    const c: Ctx = { root, ledger, seats, config, start, now, log, principles };

    await sortReviews(c);
    for (;;) {
      const due = dueKinds(root, read(ledger), now())[0];
      if (due === undefined) return;
      if (!(await handle(c, due))) return;
    }
  } catch (e) {
    log(`miss failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
