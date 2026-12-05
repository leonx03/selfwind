// The learn of a human touch: one fresh read-only session says whether the owner had to decide it, or whether Selfwind
// could have gone on. An avoidable touch starts one bug goal, unless an open goal already covers its cause.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startSession } from './adapters/claude-code.ts';
import type { SessionResult } from './adapters/claude-code.ts';
import { goalFile, readQuestions } from './align.ts';
import type { Question } from './align.ts';
import { fence } from './brief.ts';
import { startGoal } from './cmd/start.ts';
import type { Deps } from './cmd/start.ts';
import { modelsOf, readConfig } from './config.ts';
import type { Config } from './config.ts';
import { append, LEARN_FROM, ledgerFile, learnOf, modelTime, read } from './ledger.ts';
import type { Entry, Touch } from './ledger.ts';
import { originalGoal } from './requeue.ts';
import { readReplies } from './replies.ts';
import { limitLine, loadSeats, pickModel, seatFile } from './seats.ts';
import type { Seat } from './seats.ts';
import { statusOf } from './status.ts';
import { stopLogFile } from './stop.ts';
import type { Start } from './run.ts';

export const LEARN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const STOP_TAIL = 8000;
const NOT_FOUND = 'not found';
const UNREAD_NO_VERDICT = 'the reply held no verdict';
const JSON_BLOCK = /```json[ \t]*\n([\s\S]*?)```/g;

export interface LearnVerdict { verdict: 'needed' | 'avoidable'; cause: string; prevention: string; covered: string | null }

const isText = (v: unknown): v is string => typeof v === 'string';

// The verdict of a reply: the last fenced json block of it, or else the whole reply, read as one JSON object. Null when the reply holds no valid verdict.
export function parseLearn(text: string): LearnVerdict | null {
  let body = text.trim();
  for (const m of text.matchAll(JSON_BLOCK)) body = m[1].trim();
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const rec = parsed as Record<string, unknown>;
  const verdict = rec.verdict;
  if (verdict !== 'needed' && verdict !== 'avoidable') return null;
  if (!isText(rec.cause) || rec.cause.trim() === '') return null;
  if (!isText(rec.prevention)) return null;
  if (verdict === 'avoidable' && rec.prevention.trim() === '') return null;
  const covered = rec.covered;
  if (covered !== undefined && covered !== null && !isText(covered)) return null;
  return { verdict, cause: rec.cause.trim(), prevention: rec.prevention.trim(), covered: isText(covered) ? covered : null };
}

// The open goals in the queue: each plan that is not shipped, with its goal text.
function openGoals(root: string): { id: string; text: string }[] {
  return statusOf(root)
    .filter((p) => p.state !== 'Shipped')
    .map((p) => {
      const planPath = join(root, 'plans', `${p.id}.md`);
      const planText = existsSync(planPath) ? readFileSync(planPath, 'utf8') : null;
      const goalPath = join(root, goalFile(p.id));
      const text = existsSync(goalPath) ? readFileSync(goalPath, 'utf8') : originalGoal(root, p.id, planText);
      return { id: p.id, text };
    });
}

// The question, its recommendation and the answer of a touch, as the ledger and the question files give them.
function touchView(root: string, touch: Touch): { question: string; recommendation: string; answer: string } {
  const what = touch.what;
  if (what.startsWith('answer ')) {
    const id = what.slice('answer '.length);
    let questions: Question[] = [];
    try {
      questions = readQuestions(root, touch.plan);
    } catch {
      return { question: NOT_FOUND, recommendation: NOT_FOUND, answer: NOT_FOUND };
    }
    const q = questions.find((x) => x.id === id);
    if (q === undefined) return { question: NOT_FOUND, recommendation: NOT_FOUND, answer: NOT_FOUND };
    return { question: q.question, recommendation: q.recommendation, answer: q.answer ?? 'none' };
  }
  if (what.startsWith('approve ')) {
    return { question: `approve the ${what.slice('approve '.length)} gate`, recommendation: 'none', answer: 'approved' };
  }
  if (what === 'reply') {
    let replies: { text: string; at: number }[] = [];
    try {
      replies = readReplies(root, touch.plan);
    } catch {
      replies = [];
    }
    const own = replies.find((r) => r.at === touch.at) ?? replies[replies.length - 1];
    return { question: 'none: a reply on the plan', recommendation: 'none', answer: own === undefined ? NOT_FOUND : own.text };
  }
  return { question: what, recommendation: 'none', answer: 'none' };
}

// The part of the prompt that holds the touch's evidence: the stop log tail, the plan file, the open goals and the recent learn lines.
function learnedLines(entries: Entry[], now: number): string {
  const since = now - LEARN_DAYS * DAY_MS;
  const lines: string[] = [];
  for (const e of entries) {
    if (e.kind !== 'learn' || e.at < since) continue;
    lines.push(`- ${new Date(e.at).toISOString().slice(0, 10)}, plan ${e.plan}, ${e.what}, ${e.verdict}, cause: ${e.cause}, prevention: ${e.prevention || 'none'}, goal: ${e.goal || 'none'}, covered: ${e.covered || 'none'}`);
  }
  return lines.length === 0 ? 'none' : fence(lines.join('\n'));
}

export function learnPrompt(root: string, touch: Touch, entries: Entry[], now: number): string {
  const view = touchView(root, touch);
  const stopPath = join(root, stopLogFile(touch.plan));
  const stop = existsSync(stopPath) ? readFileSync(stopPath, 'utf8').slice(-STOP_TAIL) : null;
  const planPath = join(root, 'plans', `${touch.plan}.md`);
  const goalPath = join(root, goalFile(touch.plan));
  const planText = existsSync(planPath) ? readFileSync(planPath, 'utf8') : existsSync(goalPath) ? readFileSync(goalPath, 'utf8') : null;
  const goals = openGoals(root);
  const goalSection = goals.length === 0 ? 'none' : goals.map((g) => `### ${g.id}\n\n${fence(g.text)}`).join('\n\n');
  return [
    '# Learn brief',
    '',
    'A human touched a plan. Decide whether Selfwind could have gone on without that touch. Read only; change nothing.',
    '',
    'Reply with one JSON object and nothing else: `{"verdict": "needed" | "avoidable", "cause": "...", "prevention": "...", "covered": "<open goal id>" | null}`.',
    '',
    '- `needed`: only the owner could decide it (taste, money, an account or the scope of a goal). `cause` says why in one sentence, and `prevention` is `""`.',
    '- `avoidable`: `cause` says in one sentence why Selfwind needed the human, and `prevention` names the change to Selfwind that would have prevented it.',
    '- `covered`: the id of the open goal listed below whose text already covers this cause, else null.',
    '',
    '## Touch',
    '',
    `Plan: ${touch.plan}`,
    `What: ${touch.what}`,
    `At: ${new Date(touch.at).toISOString()}`,
    '',
    '## Question',
    '',
    fence(view.question),
    '',
    '## Recommendation',
    '',
    fence(view.recommendation),
    '',
    '## Answer',
    '',
    fence(view.answer),
    '',
    '## Stop log',
    '',
    stop === null ? 'none' : fence(stop),
    '',
    '## Plan',
    '',
    planText === null ? 'none' : fence(planText),
    '',
    '## Open goals',
    '',
    goalSection,
    '',
    `## Learned, last ${LEARN_DAYS} days`,
    '',
    learnedLines(entries, now),
    '',
  ].join('\n');
}

// Squeezes every run of white space to one space, so a value takes one line.
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

// The text of the bug goal of an avoidable touch.
function goalText(root: string, touch: Touch, cause: string, prevention: string): string {
  const view = touchView(root, touch);
  const stopRel = stopLogFile(touch.plan);
  const planRel = `plans/${touch.plan}.md`;
  const evidence = existsSync(join(root, stopRel)) ? stopRel : existsSync(join(root, planRel)) ? planRel : 'none';
  return [
    `Bug: ${cause}`,
    `A human touch was avoidable: ${touch.what} on plan ${touch.plan} at ${new Date(touch.at).toISOString()}.`,
    `Question: ${view.question}`,
    `Recommendation: ${view.recommendation}`,
    `Answer: ${view.answer}`,
    `Evidence: ${evidence}`,
    `Prevention: ${prevention}`,
    'Priority: high.',
  ].map(oneLine).join('\n');
}

export function readSeats(): Seat[] {
  const file = seatFile();
  const { seats, errors } = loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if (errors.length > 0) throw new Error(errors.join('; '));
  return seats;
}

export function readCfg(root: string): Config {
  const { config, errors } = readConfig(root);
  if (config === null || errors.length > 0) throw new Error(errors.join('; ') || 'the config cannot be read');
  return config;
}

export function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

// One fresh session on the first free seat of the planner models, written as a learner line. A limited session writes its limit line and picks again.
async function ask(o: { root: string; ledger: string; seats: Seat[]; config: Config; start: Start; now: () => number; sleep: (ms: number) => Promise<void>; plan: string; prompt: string }): Promise<SessionResult> {
  const models = modelsOf(o.config, 'planner');
  for (;;) {
    let picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, models, 0);
    while (!('seat' in picked)) {
      await o.sleep(Math.max(0, picked.waitUntil - o.now()));
      picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, models, 0);
    }
    const seat = picked.seat;
    const [model, effort] = models[picked.level];
    const at = o.now();
    const r = await o.start({
      prompt: o.prompt, cwd: o.root, model, effort, role: 'reviewer',
      seat: { name: seat.name, dir: seat.dir }, deadlineMs: o.config.deadlines.review,
    });
    const u = r.usage;
    append(o.ledger, {
      kind: 'session', at, plan: o.plan, checkpoint: '', task: '', role: 'learner', seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
      ...modelTime(r),
    });
    if (!r.limited) return r;
    append(o.ledger, limitLine(seat.name, model, r, o.now()));
  }
}

// Learns each touch line from LEARN_FROM on that has no learn line yet, oldest first. It never throws:
// an error is logged as `learn failed` and the queue goes on.
export async function learnTouches(opts: { root: string } & Deps): Promise<void> {
  const { root } = opts;
  const log = opts.log ?? (() => {});
  try {
    const ledger = ledgerFile(root);
    const first = read(ledger);
    const todo = first
      .filter((e): e is Touch => e.kind === 'touch' && e.at >= LEARN_FROM && learnOf(first, e) === null)
      .sort((a, b) => a.at - b.at);
    if (todo.length === 0) return;

    const seats = opts.seats ?? readSeats();
    const config = opts.config ?? readCfg(root);
    const now = opts.now ?? (() => Date.now());
    const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
    const start = opts.start ?? startSession;

    for (const touch of todo) {
      const entries = read(ledger);
      const prompt = learnPrompt(root, touch, entries, now());
      const shown = openGoals(root).map((g) => g.id);
      const r = await ask({ root, ledger, seats, config, start, now, sleep, plan: touch.plan, prompt });
      const v = r.ok ? parseLearn(r.text) : null;
      const base = { kind: 'learn' as const, at: now(), plan: touch.plan, what: touch.what, touch_at: touch.at };

      if (v === null) {
        const cause = r.ok ? UNREAD_NO_VERDICT : `the learn session ended with ${outcomeOf(r)}`;
        append(ledger, { ...base, verdict: 'unread', cause, prevention: '', covered: '', goal: '' });
        log(`learn ${touch.plan} ${touch.what}: unread`);
        continue;
      }
      if (v.verdict === 'needed') {
        append(ledger, { ...base, verdict: 'needed', cause: v.cause, prevention: v.prevention, covered: '', goal: '' });
        log(`learn ${touch.plan} ${touch.what}: needed`);
        continue;
      }
      if (v.covered !== null && shown.includes(v.covered)) {
        append(ledger, { ...base, verdict: 'avoidable', cause: v.cause, prevention: v.prevention, covered: v.covered, goal: '' });
        log(`learn ${touch.plan} ${touch.what}: avoidable, covered by ${v.covered}`);
        continue;
      }
      const { plan: goal } = await startGoal({ root, goal: goalText(root, touch, v.cause, v.prevention) });
      append(ledger, { ...base, verdict: 'avoidable', cause: v.cause, prevention: v.prevention, covered: '', goal });
      log(`learn ${touch.plan} ${touch.what}: avoidable, goal ${goal}`);
    }
  } catch (e) {
    log(`learn failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
