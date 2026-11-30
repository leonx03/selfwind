import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startSession } from '../adapters/claude-code.ts';
import type { SessionResult } from '../adapters/claude-code.ts';
import { addQuestions, checkNewPlan, goalFile, openQuestions, parkedPlans, questionsFile, readQuestions, readReply, writeQuestions } from '../align.ts';
import type { Asked, Question } from '../align.ts';
import { fence, leadBrief } from '../brief.ts';
import { readConfig } from '../config.ts';
import type { Config } from '../config.ts';
import { append, ledgerFile, read, summary as ledgerSummary } from '../ledger.ts';
import { loadPlan } from '../plan.ts';
import { runPlan, skillBody } from '../run.ts';
import type { Start } from '../run.ts';
import { loadSeats, pickSeat, seatFile } from '../seats.ts';
import type { Seat } from '../seats.ts';
import { git } from '../tree.ts';
import { shipPlan } from './ship.ts';

export const summary = 'start "<goal>" | --plan <plan id>: plan a goal, build it and ship it';

const USAGE = 'usage: selfwind start "<goal>" | --plan <plan id>';
const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const HOUR_MS = 60 * 60 * 1000;
const SLUG_MAX = 40;
const NO_PLAN: Asked = {
  id: 'no-plan',
  question: 'No lead wrote a plan that passes the check for this goal. What should change about the goal?',
  recommendation: 'State the goal more narrowly: one change, and how to tell that it works.',
};

export interface Deps { start?: Start; seats?: Seat[]; config?: Config; now?: () => number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void }
export type CarryResult = { state: 'shipped' } | { state: 'parked'; questions: Question[] } | { state: 'stopped' };

interface Resolved { start: Start; seats: Seat[]; config: Config; now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void }

function readSeats(): Seat[] {
  const file = seatFile();
  const { seats, errors } = loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if (errors.length > 0) throw new Error(errors.join('; '));
  return seats;
}

function readCfg(root: string): Config {
  const { config, errors } = readConfig(root);
  if (config === null || errors.length > 0) throw new Error(errors.join('; ') || 'the config cannot be read');
  return config;
}

function resolveDeps(root: string, d: Deps): Resolved {
  return {
    start: d.start ?? startSession,
    seats: d.seats ?? readSeats(),
    config: d.config ?? readCfg(root),
    now: d.now ?? (() => Date.now()),
    sleep: d.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms))),
    log: d.log ?? (() => {}),
  };
}

function slugOf(goal: string): string {
  let slug = '';
  for (const word of goal.toLowerCase().split(/[^a-z0-9]+/)) {
    if (word === '') continue;
    const next = slug === '' ? word : `${slug}-${word}`;
    if (next.length <= SLUG_MAX) {
      slug = next;
      continue;
    }
    if (slug === '') slug = word.slice(0, SLUG_MAX);
    break;
  }
  return slug === '' ? 'plan' : slug;
}

export function planIdFor(root: string, goal: string): string {
  const dir = join(root, 'plans');
  let highest = 0;
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      const m = /^(\d{4})-/.exec(name);
      if (m) highest = Math.max(highest, Number(m[1]));
    }
  }
  return `${String(highest + 1).padStart(4, '0')}-${slugOf(goal)}`;
}

function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

function parkedState(root: string, planId: string, log: (line: string) => void): CarryResult {
  const open = openQuestions(readQuestions(root, planId));
  for (const q of open) {
    log(`parked ${planId} ${q.id}: ${q.question}`);
    log(`recommendation: ${q.recommendation}`);
  }
  return { state: 'parked', questions: open };
}

function accept(root: string, planId: string, text: string, log: (line: string) => void): void {
  const planFile = `plans/${planId}.md`;
  const plan = loadPlan(text).plan;
  if (plan === null) throw new Error('the plan does not read');
  writeFileSync(join(root, planFile), text);
  rmSync(join(root, goalFile(planId)), { force: true });
  const paths = [planFile];
  if (existsSync(join(root, questionsFile(planId)))) paths.push(questionsFile(planId));
  git(root, ['add', '--', ...paths]);
  git(root, ['commit', '-q', '-m', `selfwind: plan ${planId}`, '--', ...paths]);
  log(`planned ${planId}: ${plan.checkpoints.length} checkpoints, ${plan.tasks.length} tasks, ${plan.criteria.length} criteria`);
}

async function align(root: string, planId: string, d: Resolved, ledger: string): Promise<'planned' | 'parked'> {
  const goalPath = join(root, goalFile(planId));
  if (!existsSync(goalPath)) throw new Error(`no goal for ${planId}`);
  const goal = readFileSync(goalPath, 'utf8').trim();
  const answers = readQuestions(root, planId).flatMap((q) => (q.answer === null ? [] : [{ question: q.question, answer: q.answer }]));
  const answered = answers.length > 0;
  const base = `${skillBody('lead')}\n\n${leadBrief(goal, answers)}`;
  let note: string | null = null;

  for (let level = 0; level < d.config.ladder.length; level++) {
    const [model, effort] = d.config.ladder[level];
    const prompt = note === null ? base : `${base}\n## Last attempt\n\n${fence(note)}`;
    let r: SessionResult;
    for (;;) {
      let picked = pickSeat(d.seats, read(ledger), d.now(), d.config.window_ms);
      while (!('seat' in picked)) {
        await d.sleep(Math.max(0, picked.waitUntil - d.now()));
        picked = pickSeat(d.seats, read(ledger), d.now(), d.config.window_ms);
      }
      const seat = picked.seat;
      d.log(`align level ${level}`);
      const at = d.now();
      r = await d.start({ prompt, cwd: root, model, effort, role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs: d.config.deadlines.review });
      const u = r.usage;
      append(ledger, {
        kind: 'session', at, plan: planId, checkpoint: '', task: '', role: 'lead', seat: seat.name, model, effort,
        in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      });
      if (!r.limited) break;
      append(ledger, { kind: 'limit', at: d.now(), seat: seat.name, until: r.resetAt ?? d.now() + HOUR_MS });
    }

    if (!r.ok) {
      note = `the lead session ended with ${outcomeOf(r)}`;
      continue;
    }
    const got = readReply(r.text, answered);
    if (got.kind === 'questions') {
      writeQuestions(root, planId, addQuestions(readQuestions(root, planId), got.questions, d.now()));
      return 'parked';
    }
    if (got.kind === 'refused') {
      note = got.errors.join('\n');
      continue;
    }
    const errors = checkNewPlan(got.text);
    if (errors.length > 0) {
      note = errors.join('\n');
      continue;
    }
    accept(root, planId, got.text, d.log);
    return 'planned';
  }

  writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [NO_PLAN], d.now()));
  return 'parked';
}

async function shipIt(root: string, planId: string, d: Resolved, ledger: string, approved: string[]): Promise<CarryResult> {
  const planFile = `plans/${planId}.md`;
  const seen = { shipped: false, question: null as string | null, recommendation: null as string | null };
  const prefix = `parked ${planId}: `;
  const out = (line: string): void => {
    d.log(line);
    if (line.startsWith('shipped ')) seen.shipped = true;
    else if (line.startsWith(prefix)) seen.question = line.slice(prefix.length);
    else if (line.startsWith('recommendation: ')) seen.recommendation = line.slice('recommendation: '.length);
  };
  const code = await shipPlan({ root, planFile, approved, out });
  if (code === 0) {
    const entries = read(ledger);
    const s = ledgerSummary(entries, planId);
    let wall = 0;
    for (const e of entries) {
      if (e.kind === 'shipped' && e.plan === planId) wall = Math.floor((e.at - e.started_at) / 1000);
    }
    d.log(`tokens ${s.tokens} · sessions ${s.sessions} · wall clock ${wall} s · human touches ${s.touches}`);
    return { state: 'shipped' };
  }
  if (seen.question !== null) {
    const id = seen.shipped ? 'ship-release' : d.config.suite === null ? 'ship-suite' : 'ship-merge';
    const asked: Asked = { id, question: seen.question, recommendation: seen.recommendation ?? 'approve the step' };
    writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
    return parkedState(root, planId, d.log);
  }
  return { state: 'stopped' };
}

// Takes one plan as far as it goes, from where it stands.
export async function carry(opts: { root: string; planId: string; approved?: string[]; answered?: { question: string; answer: string } } & Deps): Promise<CarryResult> {
  const { root, planId } = opts;
  if (!PLAN_ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
  const d = resolveDeps(root, opts);
  const ledger = ledgerFile(root);
  const planFile = `plans/${planId}.md`;

  if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);
  if (!existsSync(join(root, planFile))) {
    if ((await align(root, planId, d, ledger)) === 'parked') return parkedState(root, planId, d.log);
  }

  const run = await runPlan({ root, planFile, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log, answered: opts.answered });
  if (run.state === 'parked') {
    const asked: Asked = { id: `park-${run.checkpoint}`, question: run.question, recommendation: run.recommendation };
    writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
    return parkedState(root, planId, d.log);
  }
  return shipIt(root, planId, d, ledger, opts.approved ?? []);
}

export async function startGoal(opts: { root: string; goal: string } & Deps): Promise<{ plan: string; result: CarryResult }> {
  const { root, goal: raw, ...deps } = opts;
  const goal = raw.trim();
  if (goal === '') throw new Error('a goal is needed');
  const planId = planIdFor(root, goal);
  resolveDeps(root, deps).log(`plan ${planId}`);
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, goalFile(planId)), `${goal}\n`);
  const result = await carry({ ...deps, root, planId });
  return { plan: planId, result };
}

// Prints the result as the command's lines and returns its exit code.
export function printResult(planId: string, result: CarryResult, log: (line: string) => void): number {
  if (result.state === 'parked') log(`answer: selfwind answer ${planId} <question id> <text> | --accept`);
  return result.state === 'shipped' ? 0 : 1;
}

export async function main(args: string[]): Promise<number> {
  const usage = (): number => {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  };
  const goalArg = args.length === 1 && !args[0].startsWith('--');
  const planArg = args.length === 2 && args[0] === '--plan' && PLAN_ID.test(args[1]);
  if (!goalArg && !planArg) return usage();

  const root = process.cwd();
  const log = (line: string): void => { process.stdout.write(`${line}\n`); };
  try {
    if (goalArg) {
      const { plan, result } = await startGoal({ root, goal: args[0], log });
      return printResult(plan, result, log);
    }
    const result = await carry({ root, planId: args[1], log });
    return printResult(args[1], result, log);
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
