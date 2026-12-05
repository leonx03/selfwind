import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startSession } from '../adapters/claude-code.ts';
import type { SessionResult } from '../adapters/claude-code.ts';
import { actionQuestion, planActions } from '../actions.ts';
import { addQuestions, approvals, bugGoalErrors, checkNewPlan, goalFile, markUsed, openQuestions, parkAnswers, parkedPlans, questionsFile, readQuestions, readReply, writeQuestions } from '../align.ts';
import type { Asked, Question } from '../align.ts';
import { fence, leadBrief } from '../brief.ts';
import { modelsOf, readConfig } from '../config.ts';
import type { Config } from '../config.ts';
import { append, ledgerFile, modelTime, read, summary as ledgerSummary } from '../ledger.ts';
import { checkClose } from '../flakyclose.ts';
import type { CloseCheck } from '../flakyclose.ts';
import { appendPrinciples } from '../principles.ts';
import { isHighGoal, priorityFile } from '../priority.ts';
import { loadPlan } from '../plan.ts';
import { buildBegun, reviewPlan } from '../planreview.ts';
import { setRoute } from '../route.ts';
import { runPlan, skillBody } from '../run.ts';
import type { Start } from '../run.ts';
import { limitLine, loadSeats, pickModel, seatFile } from '../seats.ts';
import type { Seat } from '../seats.ts';
import { handOver, readyLine } from '../signal.ts';
import { keepGoal, originalGoal } from '../requeue.ts';
import { markRepliesUsed, readReplies, repliesFile, unusedReplies, writeReplies } from '../replies.ts';
import { git } from '../tree.ts';
import { catchUp } from '../catchup.ts';
import { copyImages, withImages } from '../attachments.ts';
import { shipPlan } from './ship.ts';
import { regradePlan } from '../regrade.ts';
import { fixSuite } from '../shipfix.ts';

export const summary = 'start "<goal>": write a goal down for the queue';

const USAGE = 'usage: selfwind start "<goal>"';
const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const SLUG_MAX = 40;
const SLUG_WORDS = 4;
const FILLER = new Set(['a', 'an', 'the', 'of', 'from', 'to', 'for', 'in', 'on', 'at', 'by', 'with', 'and', 'or', 'is', 'are', 'was', 'be', 'has', 'have', 'it', 'its', 'this', 'that', 'today', 'when', 'as', 'into', 'so', 'then']);
const NO_PLAN: Asked = {
  id: 'no-plan',
  question: 'No lead wrote a plan that passes the check for this goal. What should change about the goal?',
  recommendation: 'State the goal more narrowly: one change, and how to tell that it works.',
};

// The question of a goal whose tries all ran out of time: it names the time and the three ways out.
export function outOfTime(tries: number, planMs: number): Asked {
  const minutes = Math.round(planMs / 6000) / 10;
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return {
    id: 'no-plan',
    question: `No lead wrote a plan for this goal: each of its ${tries} tries ran out of time after ${time} (deadlines.plan is ${planMs}). What should change?`,
    recommendation: 'Raise deadlines.plan in selfwind.config.json, or give the planner a lower effort there (plan or models.planner), and answer this question: the planner then tries again. Or split the goal into smaller plans and start each on its own.',
  };
}

export interface Deps { start?: Start; seats?: Seat[]; config?: Config; now?: () => number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void; useCheckMs?: number }
export type CarryResult = { state: 'shipped' } | { state: 'parked'; questions: Question[] } | { state: 'stopped' } | { state: 'requeued' };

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
  let text = goal.replace(/\s+/g, ' ').trim();
  const bug = text.startsWith('Bug: ');
  if (bug) text = text.slice('Bug: '.length);
  const cuts = [text.indexOf(': '), text.indexOf('. ')].filter((i) => i >= 0);
  if (cuts.length > 0) text = text.slice(0, Math.min(...cuts));
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w !== '' && !FILLER.has(w));
  let slug = '';
  for (const word of (bug ? ['bug', ...words] : words).slice(0, SLUG_WORDS)) {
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

// Asks one question for each action the plan names that has none yet. The plan is read as the build has it.
export function askPlanActions(root: string, planId: string, now: number): string[] {
  const built = join(root, '.selfwind', 'work', planId, 'plans', `${planId}.md`);
  const file = existsSync(built) ? built : join(root, `plans/${planId}.md`);
  const { actions, errors } = planActions(readFileSync(file, 'utf8'));
  if (errors.length > 0) throw new Error(`the actions of ${planId} do not read: ${errors[0]}`);
  const have = new Set(readQuestions(root, planId).map((q) => q.id));
  const fresh = actions.map(actionQuestion).filter((q) => !have.has(q.id));
  if (fresh.length === 0) return [];
  writeQuestions(root, planId, addQuestions(readQuestions(root, planId), fresh, now));
  return fresh.map((q) => q.id);
}

function accept(root: string, planId: string, text: string, log: (line: string) => void): void {
  const planFile = `plans/${planId}.md`;
  const plan = loadPlan(text).plan;
  if (plan === null) throw new Error('the plan does not read');
  writeFileSync(join(root, planFile), text);
  keepGoal(root, planId);
  rmSync(join(root, goalFile(planId)), { force: true });
  const paths = [planFile];
  if (existsSync(join(root, questionsFile(planId)))) paths.push(questionsFile(planId));
  if (existsSync(join(root, priorityFile(planId)))) paths.push(priorityFile(planId));
  if (existsSync(join(root, repliesFile(planId)))) paths.push(repliesFile(planId));
  git(root, ['add', '--', ...paths]);
  git(root, ['commit', '-q', '-m', `selfwind: plan ${planId}`, '--', ...paths]);
  log(`planned ${planId}: ${plan.checkpoints.length} checkpoints, ${plan.tasks.length} tasks, ${plan.criteria.length} criteria`);
}

// Closes a flaky goal whose fix the check has passed: the record goes to the ledger and to a closed file, and the goal is committed as closed.
function closeGoal(root: string, planId: string, check: Extract<CloseCheck, { ok: true }>, now: number, ledger: string, log: (line: string) => void): void {
  const record = { at: now, plan: planId, test: check.test, newest: check.newest, commit: check.commit, commit_at: check.commit_at };
  append(ledger, { kind: 'flaky-closed', ...record });
  const closed = `plans/${planId}.closed.json`;
  writeFileSync(join(root, closed), `${JSON.stringify(record, null, 2)}\n`);
  rmSync(join(root, goalFile(planId)), { force: true });
  const paths = [closed, ...[questionsFile(planId), priorityFile(planId), repliesFile(planId)].filter((p) => existsSync(join(root, p)))];
  git(root, ['add', '--', ...paths]);
  git(root, ['commit', '-q', '-m', `selfwind: close ${planId}`, '--', ...paths]);
  log(`closed ${planId}: ${check.test}, fixed by ${check.commit.slice(0, 7)}`);
}

// Where a wait leaves the align loop: the try to run next, the note of the last attempt and whether every try so far timed out.
interface From { level: number; note: string | null; everyTimeout: boolean }
type AlignState = 'planned' | 'parked' | 'closed' | { wait: number; from: From };

async function align(root: string, planId: string, d: Resolved, ledger: string, from: From): Promise<AlignState> {
  const goalPath = join(root, goalFile(planId));
  if (!existsSync(goalPath)) throw new Error(`no goal for ${planId}`);
  const goal = readFileSync(goalPath, 'utf8').trim();
  const answers = readQuestions(root, planId).flatMap((q) => (q.answer === null ? [] : [{ question: q.question, answer: q.answer }]));
  const replies = readReplies(root, planId);
  const answered = answers.length > 0;
  const base = `${skillBody('lead')}\n\n${leadBrief(goal, answers, replies)}`;
  let note: string | null = from.note;

  const planners = modelsOf(d.config, 'planner');
  const tries = Math.max(2, planners.length);
  let everyTimeout = from.everyTimeout;
  for (let level = from.level; level < tries; level++) {
    const [model, effort] = planners[Math.min(level, planners.length - 1)];
    const own = Math.min(level, planners.length - 1);
    const prompt = note === null ? base : `${base}\n## Last attempt\n\n${fence(note)}`;
    let r: SessionResult;
    for (;;) {
      const picked = pickModel(d.seats, read(ledger), d.now(), d.config.window_ms, planners, own);
      if (!('seat' in picked)) return { wait: picked.waitUntil, from: { level, note, everyTimeout } };
      const seat = picked.seat;
      const [runModel, runEffort] = planners[picked.level];
      if (picked.level !== own) d.log(`align limit ${model}: next model ${runModel}`);
      d.log(`align level ${level}`);
      const at = d.now();
      r = await d.start({ prompt, cwd: root, model: runModel, effort: runEffort, role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs: d.config.deadlines.plan });
      const u = r.usage;
      append(ledger, {
        kind: 'session', at, plan: planId, checkpoint: '', task: '', role: 'planner', seat: seat.name, model: runModel, effort: runEffort,
        in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
        ...modelTime(r),
      });
      if (r.ok) appendPrinciples(ledger, r.text, { at, plan: planId, role: `planner` });
      if (!r.limited) break;
      append(ledger, limitLine(seat.name, runModel, r, d.now()));
    }
    if (outcomeOf(r) !== 'timeout') everyTimeout = false;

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
    if (got.kind === 'close') {
      const check = checkClose(root, planId, got.commit);
      if (!check.ok) {
        note = `the close is refused: ${check.reason}`;
        continue;
      }
      closeGoal(root, planId, check, d.now(), ledger, d.log);
      return 'closed';
    }
    const errors = checkNewPlan(got.text, d.config.suite);
    errors.push(...bugGoalErrors(goal, got.text));
    if (errors.length > 0) {
      note = errors.join('\n');
      continue;
    }
    if (replies.length > 0) writeReplies(root, planId, markRepliesUsed(readReplies(root, planId), replies.length, d.now()));
    accept(root, planId, got.text, d.log);
    return 'planned';
  }

  const asked = everyTimeout ? outOfTime(tries, d.config.deadlines.plan) : NO_PLAN;
  writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
  return 'parked';
}

async function shipIt(root: string, planId: string, d: Resolved, ledger: string): Promise<CarryResult> {
  const planFile = `plans/${planId}.md`;
  const given = approvals(readQuestions(root, planId));
  const approved = given.map((a) => a.gate);
  const seen = { shipped: false, requeued: false, question: null as string | null, recommendation: null as string | null, red: null as string | null };
  const prefix = `parked ${planId}: `;
  const requeuedPrefix = `requeued ${planId}: `;
  const redLine = `red ${planId}: the suite fails on selfwind/${planId}`;
  let redNext = false;
  const out = (line: string): void => {
    d.log(line);
    if (redNext) {
      seen.red = line;
      redNext = false;
    }
    if (line === redLine) redNext = true;
    if (line.startsWith('shipped ')) seen.shipped = true;
    else if (line.startsWith(requeuedPrefix)) seen.requeued = true;
    else if (line.startsWith(prefix)) seen.question = line.slice(prefix.length);
    else if (line.startsWith('recommendation: ')) seen.recommendation = line.slice('recommendation: '.length);
  };
  let code = await shipPlan({ root, planFile, approved, out });
  if (code !== 0 && seen.red !== null) {
    const fix = await fixSuite({ log: d.log, root, planId, output: seen.red, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep });
    if (fix.state === 'fixed') code = await shipPlan({ root, planFile, approved, out });
  }
  const spent = seen.shipped ? given.map((a) => a.id) : [];
  if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));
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
  if (seen.requeued) {
    const open = openQuestions(readQuestions(root, planId));
    if (open.length > 0) return parkedState(root, planId, d.log);
    return { state: 'requeued' };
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
export async function carry(opts: { root: string; planId: string } & Deps): Promise<CarryResult> {
  const { root, planId } = opts;
  if (!PLAN_ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
  const d = resolveDeps(root, opts);
  const ledger = ledgerFile(root);
  const planFile = `plans/${planId}.md`;

  if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);
  if (existsSync(join(root, planFile)) && !existsSync(join(root, goalFile(planId))) && !buildBegun(root, planId) && unusedReplies(readReplies(root, planId)).length > 0) {
    writeFileSync(join(root, goalFile(planId)), `${originalGoal(root, planId, readFileSync(join(root, planFile), 'utf8'))}\n`);
    d.log(`replan ${planId}: replies`);
  }
  let note: string | null = null;
  let sentBack = false;
  for (;;) {
    if (!existsSync(join(root, planFile)) || (existsSync(join(root, goalFile(planId))) && !buildBegun(root, planId))) {
      let got = await align(root, planId, d, ledger, { level: 0, note, everyTimeout: true });
      while (typeof got === 'object') {
        await d.sleep(Math.max(0, got.wait - d.now()));
        if (opts.config === undefined) d.config = readCfg(root);
        got = await align(root, planId, d, ledger, got.from);
      }
      if (got === 'parked') return parkedState(root, planId, d.log);
      if (got === 'closed') return { state: 'shipped' };
    }
    askPlanActions(root, planId, d.now());
    if (openQuestions(readQuestions(root, planId)).length > 0) return parkedState(root, planId, d.log);
    if (buildBegun(root, planId)) break;
    const set = await setRoute({ root, planId, ledger, now: d.now, log: d.log, useCheckMs: opts.useCheckMs });
    if (set.hung === null) {
      if (set.route === 'normal') await reviewPlan({ root, planId, ledger, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log });
      break;
    }
    writeFileSync(join(root, goalFile(planId)), `${originalGoal(root, planId, readFileSync(join(root, planFile), 'utf8'))}
`);
    if (sentBack) {
      const asked: Asked = {
        id: 'use-hangs',
        question: `${set.hung} The planner had this fact once and its new plan has the same fault. What should change?`,
        recommendation: 'Give each checkpoint a use command that ends on its own within a minute, for example with a timeout of its own, and answer this question: the planner then tries again.',
      };
      writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
      return parkedState(root, planId, d.log);
    }
    sentBack = true;
    d.log(`replan ${planId}: use command still running`);
    note = set.hung;
  }

  const parks = parkAnswers(readQuestions(root, planId));
  const last = parks[parks.length - 1];
  const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };
  const run = await runPlan({ root, planFile, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log, answered });
  if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));
  if (run.state === 'parked') {
    const asked: Asked = { id: `park-${run.checkpoint}`, question: run.question, recommendation: run.recommendation };
    writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
    return parkedState(root, planId, d.log);
  }
  askPlanActions(root, planId, d.now());
  const waiting = openQuestions(readQuestions(root, planId));
  if (waiting.length > 0) return parkedState(root, planId, d.log);
  if (!heldByMain(root, planId)) {
    const caught = await catchUp({
      root, planId, checkpoint: '', start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep,
      log: d.log,
    });
    if (caught.state === 'parked') {
      const asked: Asked = { id: 'park-main', question: caught.question, recommendation: caught.recommendation };
      writeQuestions(root, planId, addQuestions(readQuestions(root, planId), [asked], d.now()));
      return parkedState(root, planId, d.log);
    }
  }
  const shipped = await shipIt(root, planId, d, ledger);
  if (shipped.state === 'shipped') {
    try {
      await regradePlan({
        root, planId, start: d.start, seats: d.seats, config: d.config, now: d.now,
        log: d.log,
      });
    } catch (e) {
      d.log(`regrade ${planId}: ${(e as Error).message}`);
    }
  }
  return shipped;
}

// True when there is no plan branch or main already holds it: then carry merges nothing into it before the ship.
function heldByMain(root: string, planId: string): boolean {
  const ref = `refs/heads/selfwind/${planId}`;
  try {
    git(root, ['rev-parse', '--verify', '--quiet', ref]);
  } catch {
    return true;
  }
  try {
    git(root, ['merge-base', '--is-ancestor', ref, 'HEAD']);
    return true;
  } catch {
    return false;
  }
}

// Writes the goal down and starts nothing: the queue carries the plan on.
export async function startGoal(opts: { root: string; goal: string; log?: (line: string) => void; images?: string[] }): Promise<{ plan: string }> {
  const goal = opts.goal.trim();
  if (goal === '') throw new Error('a goal is needed');
  const planId = planIdFor(opts.root, goal);
  mkdirSync(join(opts.root, 'plans'), { recursive: true });
  const kept = opts.images !== undefined && opts.images.length > 0 ? copyImages(opts.root, planId, 'goal', opts.images) : [];
  if (kept.length === 0) writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);
  else writeFileSync(join(opts.root, goalFile(planId)), `${withImages(goal, kept)}\n`);
  if (isHighGoal(goal)) writeFileSync(join(opts.root, priorityFile(planId)), 'high\n');
  (opts.log ?? (() => {}))(`plan ${planId}`);
  return { plan: planId };
}

export async function main(args: string[]): Promise<number> {
  const usage = (): number => {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  };
  if (args.length !== 1 || args[0].startsWith('--')) return usage();

  const log = (line: string): void => { process.stdout.write(`${line}\n`); };
  try {
    const { plan } = await startGoal({ root: process.cwd(), goal: args[0], log });
    log(readyLine(plan, await handOver(process.cwd())));
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
