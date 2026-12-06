import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSession } from './adapters/claude-code.ts';
import { actionQuestion } from './actions.ts';
import { attachmentsDir } from './attachments.ts';
import { addQuestions, readQuestions, writeQuestions } from './align.ts';
import type { Role, SessionResult } from './adapters/claude-code.ts';
import { builderBrief, fence, reviewerBrief } from './brief.ts';
import { modelsOf, readConfig } from './config.ts';
import type { Config } from './config.ts';
import { cleanEnv } from './env.ts';
import { failingTests } from './failing.ts';
import { provePrint, usePrint } from './fingerprint.ts';
import { flakyGoals } from './flakygoal.ts';
import { budgetBrief, budgetQuestion, fixedAdvice, runSpend, spentBudget } from './budget.ts';
import type { Spend } from './budget.ts';
import { append, ledgerFile, modelTime, proveOutcome, read, regradeTally, stepOutcome, summary as ledgerSummary } from './ledger.ts';
import type { Session } from './ledger.ts';
import { initialState, nextMove } from './moves.ts';
import type { Move, State } from './moves.ts';
import { appendPrinciples, principlesIndex, withoutPrinciples } from './principles.ts';
import { safePath } from './paths.ts';
import { loadPlan, writePlan } from './plan.ts';
import type { Checkpoint, Plan } from './plan.ts';
import { currentRoute } from './route.ts';
import { filesSection, readFiles } from './planreview.ts';
import { promote } from './promote.ts';
import { run as runProcess } from './proof.ts';
import type { Run } from './proof.ts';
import { checkRules } from './rules.ts';
import { acceptReplan, replanBrief } from './replan.ts';
import { markRepliesUsed, readReplies, unusedReplies, writeReplies } from './replies.ts';
import { scanDiff } from './scan.ts';
import { limitLine, loadSeats, pickModel, readingFields, seatFile } from './seats.ts';
import type { Seat, SeatEvent } from './seats.ts';
import { BIN } from './self.ts';
import { commit, dropScratch, ensureWork, git, makeScratch, resetWork, restoreUnowned, stage } from './tree.ts';
import { parseActions, parsePins, parseSkipped, parseVerdict } from './verdict.ts';

export type Start = (opts: {
  prompt: string; cwd: string; model: string; effort: string; role: Role;
  seat: { name: string; dir: string | null }; deadlineMs: number; read?: string[];
}) => Promise<SessionResult>;

// The attachments folder of a plan, as the one folder a session of that plan may read, when it exists.
function attachmentsRead(root: string, planId: string): string[] | undefined {
  const dir = attachmentsDir(root, planId);
  return existsSync(dir) ? [dir] : undefined;
}

export interface RunOpts {
  root: string; planFile: string; start?: Start; seats?: Seat[]; config?: Config;
  now?: () => number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void;
  answered?: { question: string; answer: string };
  since?: number; waited?: number;
}

export type RunResult =
  | { state: 'done' }
  | { state: 'parked'; checkpoint: string; tasks: string[]; question: string; recommendation: string };

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const PROVE_SLACK_MS = 60000;

// The role's SKILL.md without its front matter: the text after the second `---` line.
export function skillBody(role: Role): string {
  const text = readFileSync(join(SELFWIND, 'skills', role, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '---' && ++seen === 2) return `${lines.slice(i + 1).join('\n').trim()}\n\n${principlesIndex()}`;
  }
  throw new Error(`no front matter in the ${role} skill`);
}

// What a builder is told about the pins command: the command of the Selfwind that runs, for its plan file and its task.
export function pinsSection(planFile: string, taskId: string): string {
  const bin = BIN.replace(/\\/g, '/');
  return [
    '## Pins command',
    '',
    'Write your pins to `.selfwind/pins.json` and run this once, from your working directory:',
    '',
    '```',
    `node "${bin}" pins ${planFile} ${taskId} .selfwind/pins.json`,
    '```',
    '',
  ].join('\n');
}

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

function outcomeOf(r: SessionResult): Session['outcome'] {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

function detailOf(m: Move): string {
  switch (m.kind) {
    case 'start-tasks': case 'step-up': return ` ${m.tasks.map((t) => t.id).join(' ')}`;
    case 're-plan': case 'park': return ` ${m.tasks.join(' ')}`;
    case 'promote': return ` ${m.task}`;
    case 'review': return ` level ${m.level}`;
    case 'wait-until': return ` ${new Date(m.at).toISOString()}`;
    default: return '';
  }
}

export async function runPlan(opts: RunOpts): Promise<RunResult> {
  const root = opts.root;
  const planFile = opts.planFile;
  if (!isAbsolute(root)) throw new Error(`root must be an absolute path: ${root}`);
  if (!safePath(planFile) || !planFile.endsWith('.md')) throw new Error(`not a plan file: ${planFile}`);
  const planId = planFile.slice(planFile.lastIndexOf('/') + 1, -3);
  if (!PLAN_ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);

  const start: Start = opts.start ?? startSession;
  const seats = opts.seats ?? readSeats();
  const config = opts.config ?? readCfg(root);
  const builders = modelsOf(config, 'builder');
  const reviewers = modelsOf(config, 'reviewer');
  const leads = modelsOf(config, 'lead');
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const log = opts.log ?? (() => {});
  const since = opts.since ?? now();
  let waited = opts.waited ?? 0;
  // A wait for a free seat or a limit is not spent time, so it is left out of the budget.
  const wait = async (ms: number): Promise<void> => { const t = now(); await sleep(ms); waited += now() - t; };

  const ledger = ledgerFile(root);
  const work = ensureWork(root, planId);
  const planPath = join(work, planFile);
  if (!existsSync(planPath)) throw new Error(`the plan is not committed: ${planFile}`);

  const planText = (): string => readFileSync(planPath, 'utf8');
  const loadCurrent = (): Plan => {
    const { plan, errors } = loadPlan(planText());
    if (plan === null || errors.length > 0) throw new Error(errors.join('; ') || 'the plan structure cannot be read');
    return plan;
  };
  const saveText = (text: string): void => { writeFileSync(planPath, text); };

  // Sessions running now, so that sessions started together spread over seats.
  let pending: SeatEvent[] = [];
  // The first level from `from` with a free seat for its model. A level past `from` is a move on a limit of its model, and is logged.
  const pick = (models: [string, string][], from: number): { seat: Seat; level: number } | { waitUntil: number } => {
    const picked = pickModel(seats, [...read(ledger), ...pending], now(), config.window_ms, models, from);
    if (!('seat' in picked)) return picked;
    if (picked.level !== from) log(`${currentCp} limit ${models[from][0]}: next model ${models[picked.level][0]}`);
    pending.push({ kind: 'session', at: now(), seat: picked.seat.name, in: 1 });
    return picked;
  };

  const record = (cpId: string, task: string, role: Role, seat: Seat, model: string, effort: string, at: number, r: SessionResult): void => {
    const u = r.usage;
    append(ledger, {
      kind: 'session', at, plan: planId, checkpoint: cpId, task, role, seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
      ...modelTime(r),
      ...readingFields(r.limits),
    });
    if (r.ok) appendPrinciples(ledger, r.text, { at, plan: planId, role });
    if (r.limited) append(ledger, limitLine(seat.name, model, r, now()));
  };

  // Notes of failures for this checkpoint, scratch directories and builder replies of the tasks in flight.
  const notes = new Map<string, string>();
  const addNote = (task: string, text: string): void => {
    const prev = notes.get(task);
    notes.set(task, prev === undefined ? text : `${prev}\n${text}`);
  };
  const scratch = new Map<string, { dir: string; base: string }>();
  const replies = new Map<string, string>();
  // The builder pair of each task's last build that ended ok, which the checkpoint's evidence names.
  const builtWith = new Map<string, [string, string]>();
  // What the builder of each task said it skipped, as the reply of its last promoted build has it.
  const skipped = new Map<string, string[]>();
  const replansBy = new Map<string, number>();
  let reviewLevel = 0;
  // The output of the last use command that failed, which the lead of a re-plan reads.
  let lastUse = '';
  // The use print of each checkpoint's run before its build, and the print of the last failure of each step of a checkpoint.
  const useBefore = new Map<string, string>();
  const lastFail = new Map<string, string>();
  let answerUsed = false;
  let currentCp = '';

  // The notes of every task as the text a lead reads.
  const notesText = (): string => [...notes.entries()].map(([id, note]) => `${id}:\n${note}`).join('\n\n');

  // Drops the scratch of every task still in flight, when a plan is accepted or the run parks.
  const dropAllScratch = (): void => {
    for (const sc of scratch.values()) dropScratch(root, sc.dir);
    scratch.clear();
    replies.clear();
  };

  // One lead session writes the recommendation from the evidence; when it does not, or no seat is free, the fixed text stands.
  const budgetPark = async (cp: Checkpoint, taskIds: string[], spend: Spend, which: 'time' | 'token'): Promise<RunResult> => {
    const question = budgetQuestion(planId, cp.id, spend, config, which);
    const fixed = fixedAdvice(cp.id, spend);
    const park = (recommendation: string): RunResult => ({ state: 'parked', checkpoint: cp.id, tasks: taskIds, question, recommendation });
    const picked = pick(leads, 0);
    if (!('seat' in picked)) return park(fixed);
    const [lm, le] = leads[picked.level];
    const at = now();
    const r = await start({
      prompt: budgetBrief(planText(), question, notesText(), cp.id),
      cwd: work, model: lm, effort: le, role: 'lead', seat: { name: picked.seat.name, dir: picked.seat.dir },
      deadlineMs: config.deadlines.review, read: attachmentsRead(root, planId),
    });
    pending = [];
    record(cp.id, '', 'lead', picked.seat, lm, le, at, r);
    if (outcomeOf(r) === 'ok') {
      const text = withoutPrinciples(r.text).replace(/\s+/g, ' ').trim();
      if (text !== '') return park(text);
    }
    return park(fixed);
  };

  const startTasks = async (move: Extract<Move, { kind: 'start-tasks' }>, st: State): Promise<void> => {
    st.seatsFreeAt = null;
    const text = planText();
    const launches: { id: string; seat: Seat; level: number; dir: string; prompt: string }[] = [];
    for (const t of move.tasks) {
      const picked = pick(builders, t.level);
      if (!('seat' in picked)) { st.seatsFreeAt = picked.waitUntil; break; }
      const sc = makeScratch(root, planId, t.id);
      scratch.set(t.id, sc);
      const note = notes.get(t.id);
      const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}`
        + (note === undefined ? '' : `\n## Last attempt\n\n${fence(note)}`);
      launches.push({ id: t.id, seat: picked.seat, level: picked.level, dir: sc.dir, prompt });
    }
    if (launches.length === 0) { pending = []; return; }
    const results = await Promise.all(launches.map(async (l) => {
      const at = now();
      const [model, effort] = builders[l.level];
      const folder = attachmentsRead(root, planId);
      const r = await start({
        prompt: l.prompt, cwd: l.dir, model, effort, role: 'builder',
        seat: { name: l.seat.name, dir: l.seat.dir }, deadlineMs: move.deadlineMs,
        read: folder,
      });
      return { l, at, r, model, effort };
    }));
    pending = [];
    for (const { l, at, r, model, effort } of results) {
      record(currentCp, l.id, 'builder', l.seat, model, effort, at, r);
      const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number];
      const outcome = outcomeOf(r);
      if (outcome === 'limited') {
        dropScratch(root, l.dir);
        scratch.delete(l.id);
      } else if (outcome === 'ok') {
        task.phase = 'built';
        replies.set(l.id, r.text);
        builtWith.set(l.id, [model, effort]);
      } else {
        task.phase = 'failed';
        addNote(l.id, `the build session ended with ${outcome}`);
        dropScratch(root, l.dir);
        scratch.delete(l.id);
      }
    }
  };

  const promoteTask = (taskId: string, st: State): void => {
    const plan = loadCurrent();
    const task = plan.tasks.find((t) => t.id === taskId) as Plan['tasks'][number];
    const sc = scratch.get(taskId);
    if (!sc) throw new Error(`no scratch directory for ${taskId}`);
    const result = promote({
      from: sc.dir, to: work, base: sc.base, owns: task.owns, protectedPaths: [...config.protected, planFile],
    });
    const pins = parsePins(replies.get(taskId) ?? '', plan.criteria.filter((c) => c.task === taskId).map((c) => c.id));
    skipped.set(taskId, parseSkipped(replies.get(taskId) ?? ''));
    // An action a builder names becomes one question, unless its question is there already from an earlier build.
    const asked = new Set(readQuestions(root, planId).map((q) => q.id));
    const fresh = parseActions(replies.get(taskId) ?? '').filter((a) => !asked.has(`action-${a.id}`));
    if (fresh.length > 0) {
      writeQuestions(root, planId, addQuestions(readQuestions(root, planId), fresh.map((a) => actionQuestion(a)), now()));
      for (const a of fresh) log(`${task.checkpoint} action ${a.id}`);
    }
    if (pins.length > 0) {
      for (const pin of pins) {
        const c = plan.criteria.find((x) => x.id === pin.id);
        if (c) { c.mutation.find = pin.find; c.mutation.replace = pin.replace; }
      }
      saveText(writePlan(planText(), plan));
    }
    const diff = stage(work, [...result.promoted, planFile]);
    const findings = scanDiff(diff).map((f) => `${f.file}:${f.line} ${f.shape}`);
    dropScratch(root, sc.dir);
    scratch.delete(taskId);
    replies.delete(taskId);
    const t = st.tasks.find((x) => x.id === taskId) as State['tasks'][number];
    if (findings.length > 0) {
      resetWork(work);
      t.phase = 'failed';
      addNote(taskId, findings.join('\n'));
    } else {
      commit(work, `selfwind: ${planId} ${taskId}`);
      t.phase = 'promoted';
    }
  };

  // The prove step: its wall clock covers the prove run and the rule check, and it writes its step line on every exit.
  const proveStep = async (deadlineMs: number, st: State, cp: Checkpoint): Promise<void> => {
    const at = now();
    const last: { r: Run; print: string } = { r: { code: null, timedOut: false, ms: 0, output: '' }, print: '' };
    try {
      await proveChecks(deadlineMs, st, cp, last);
    } finally {
      append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'prove', wall_ms: now() - at, outcome: proveOutcome(st.proof === 'passed', last.r), ...(st.proof === 'passed' || last.print === '' ? {} : { fingerprint: last.print }) });
    }
  };

  const proveChecks = async (deadlineMs: number, st: State, cp: Checkpoint, last: { r: Run; print: string }): Promise<void> => {
    // Keeps the print of a failed proof and sets the repeat evidence when the last failed proof of the checkpoint has the same print.
    const failedPrint = (print: string): void => {
      last.print = print;
      const key = `${cp.id} prove`;
      const prev = lastFail.get(key);
      lastFail.set(key, print);
      if (prev === print) st.repeat = `The proof of checkpoint ${cp.id} failed with the fingerprint of its last failure, ${print}.`;
    };
    const plan = loadCurrent();
    const ids = new Set(plan.tasks.filter((t) => t.checkpoint === cp.id).map((t) => t.id));
    const count = plan.criteria.filter((c) => ids.has(c.task)).length;
    const bin = BIN;
    const r = await runProcess([process.execPath, bin, 'prove', planFile, cp.id], {
      cwd: work, env: cleanEnv(process.env), timeoutMs: deadlineMs * 2 * count + PROVE_SLACK_MS,
    });
    last.r = r;
    const failed = loadCurrent().criteria.filter((c) => ids.has(c.task) && c.status !== 'passed');
    const misses = await checkRules(work, plan.tasks.filter((t) => t.checkpoint === cp.id), { env: cleanEnv(process.env), timeoutMs: config.deadlines.test });
    if (misses.length > 0) {
      st.proof = 'failed';
      st.blamed = [...new Set([...failed.map((c) => c.task), ...misses.map((m) => m.task)])];
      for (const task of st.blamed) {
        const names = failed.filter((c) => c.task === task).map((c) => c.id).join(', ');
        if (names !== '') addNote(task, `not proved: ${names}\n${r.output}`);
      }
      for (const m of misses) addNote(m.task, `rule not held: ${m.rule} (test "${m.test}"): ${m.reason}`);
      failedPrint(provePrint(failed.map((c) => c.id), misses.map((m) => m.test), r.code, r.output));
      return;
    }
    if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }
    if (failed.length === 0) {
      // Every criterion passed, but prove exited with another code (a PINNED line of another plan, for one).
      st.proof = 'failed';
      st.blamed = [];
      for (const task of ids) addNote(task, `the proof failed\n${r.output}`);
      failedPrint(provePrint([], [], r.code, r.output));
      return;
    }
    st.proof = 'failed';
    st.blamed = [...new Set(failed.map((c) => c.task))];
    for (const task of st.blamed) {
      const names = failed.filter((c) => c.task === task).map((c) => c.id).join(', ');
      addNote(task, `not proved: ${names}\n${r.output}`);
    }
    failedPrint(provePrint(failed.map((c) => c.id), [], r.code, r.output));
  };

  // The commit a checkpoint's changes start from: the commit of the checkpoint before it, or else the fork point from the root's HEAD.
  const baseOf = (plan: Plan, cpId: string): string => {
    const idx = plan.checkpoints.findIndex((c) => c.id === cpId);
    const prev = idx > 0 ? plan.checkpoints[idx - 1] : undefined;
    return prev?.commit ?? git(work, ['merge-base', 'HEAD', git(root, ['rev-parse', 'HEAD']).trim()]).trim();
  };

  const reviewStep = async (level: number, deadlineMs: number, st: State, cp: Checkpoint): Promise<void> => {
    st.seatsFreeAt = null;
    const picked = pick(reviewers, level);
    if (!('seat' in picked)) { st.seatsFreeAt = picked.waitUntil; return; }
    const plan = loadCurrent();
    const base = baseOf(plan, cp.id);
    const diff = git(work, [
      '-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
      base, 'HEAD', '--', '.', `:(exclude)${planFile}`,
    ]);
    // The files the diff names, as they stand in the work tree, so the reviewer does not fetch them one by one.
    const names = git(work, ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--', '.', `:(exclude)${planFile}`]);
    const files = readFiles(work, names.split('\0').filter((name) => name !== ''));
    const shown = filesSection(files, 'The files the diff names, as they stand after the build.', 'Not there any more');
    log(`review of ${cp.id}: files shown ${files.shown.length}, not there ${files.fresh.length}, not shown ${files.left.length}`);
    const said = plan.tasks.filter((t) => t.checkpoint === cp.id).map((t) => ({ task: t.id, lines: skipped.get(t.id) ?? [] }));
    const [model, effort] = reviewers[picked.level];
    const at = now();
    const r = await start({
      prompt: `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`,
      cwd: work, model, effort, role: 'reviewer', seat: { name: picked.seat.name, dir: picked.seat.dir }, deadlineMs,
      read: attachmentsRead(root, planId),
    });
    pending = [];
    record(cp.id, '', 'reviewer', picked.seat, model, effort, at, r);
    reviewLevel = picked.level;
    const outcome = outcomeOf(r);
    if (outcome === 'limited') return;
    const verdict = outcome === 'ok'
      ? parseVerdict(r.text)
      : { pass: false, reasons: [`the review session ended with ${outcome}`] };
    if (verdict.pass) { st.review = 'passed'; return; }

    const reasons = verdict.reasons.length > 0 ? verdict.reasons : ['the review failed without a reason'];
    const tasks = plan.tasks.filter((t) => t.checkpoint === cp.id);
    const criteria = plan.criteria.filter((c) => tasks.some((t) => t.id === c.task));
    const named = new Set<string>();
    for (const reason of reasons) {
      const head = reason.split(':')[0].trim();
      const t = tasks.find((x) => x.id === head);
      if (t) named.add(t.id);
      const c = criteria.find((x) => x.id === head);
      if (c) named.add(c.task);
    }
    const blamed = named.size > 0 ? [...named] : tasks.map((t) => t.id);
    append(ledger, { kind: 'review', at: now(), plan: planId, checkpoint: cp.id, reasons: reasons.join('\n') });
    st.review = 'failed';
    st.blamed = blamed;
    for (const id of blamed) addNote(id, reasons.join('\n'));
  };

  const suiteUse = (use: string[]): boolean => config.suite !== null && config.suite.length === use.length && config.suite.every((s, i) => s === use[i]);
  // The fingerprint field of a failed step line; an ok step line carries none.
  const printField = (r: Run): { fingerprint?: string } => (r.code === 0 ? {} : { fingerprint: usePrint(r) });

  const useStep = async (deadlineMs: number, st: State, cp: Checkpoint): Promise<void> => {
    const at = now();
    const r = await runProcess(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: deadlineMs });
    append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r), ...printField(r) });
    if (r.code === 0) { st.use = 'passed'; return; }
    const isSuite = suiteUse(cp.use);
    let output = r.output;
    if (isSuite) {
      // A red run is proof only when the same suite on the same work tree is red again.
      const againAt = now();
      const again = await runProcess(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: deadlineMs });
      append(ledger, { kind: 'step', at: againAt, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - againAt, outcome: stepOutcome(again), ...printField(again) });
      if (again.code === 0) {
        const names = failingTests(r.output).join('; ');
        log(`${cp.id} use flaky: ${names}`);
        append(ledger, { kind: 'flaky', at: now(), plan: planId, where: 'use', tests: names });
        await flakyGoals(root, now(), log);
        st.use = 'passed';
        return;
      }
      output = `${r.output}\n${again.output}`;
    }
    st.use = 'failed';
    const print = usePrint(r);
    const key = `${cp.id} use`;
    const last = lastFail.get(key);
    lastFail.set(key, print);
    if (useBefore.get(cp.id) === print) {
      st.repeat = `The use command of checkpoint ${cp.id} failed after the build with the fingerprint of its run before the build, ${print}: the build did not change what it does.`;
    } else if (last === print) {
      st.repeat = `The use step of checkpoint ${cp.id} failed with the fingerprint of its last failure, ${print}.`;
    }
    lastUse = output;
    st.blamed = [];
    for (const t of loadCurrent().tasks.filter((x) => x.checkpoint === cp.id)) {
      addNote(t.id, `the use command failed\n${output}`);
    }
  };

  const commitCheckpoint = (st: State, cp: Checkpoint): void => {
    const plan = loadCurrent();
    const cur = plan.checkpoints.find((c) => c.id === cp.id) as Checkpoint;
    const tasks = plan.tasks.filter((t) => t.checkpoint === cp.id);
    const ids = new Set(tasks.map((t) => t.id));
    const criteria = plan.criteria.filter((c) => ids.has(c.task));
    const proved = criteria.filter((c) => c.status === 'passed').length;
    const entries = read(ledger).filter((e) => e.kind === 'session' && e.plan === planId && e.checkpoint === cp.id) as Session[];
    const tokens = entries.reduce((sum, e) => sum + e.in + e.out + e.cache_read + e.cache_write, 0);
    const first = entries.reduce((m, e) => Math.min(m, e.at), Infinity);
    const seconds = entries.length > 0 ? Math.floor((now() - first) / 1000) : 0;
    const touches = ledgerSummary(read(ledger), planId).touches;
    const levels = tasks.map((t) => {
      const level = st.tasks.find((x) => x.id === t.id)?.level ?? 0;
      const [m, e] = builtWith.get(t.id) ?? builders[level];
      return `${t.id} ${m}/${e}`;
    });
    const [rm, re] = reviewers[reviewLevel];
    const evidence = `${new Date(now()).toISOString()}: ${proved} of ${criteria.length} criteria proved.`
      + ` Tokens ${tokens}, wall clock ${seconds} s, human touches ${touches}.`
      + ` Levels: ${[...levels, `reviewer ${rm}/${re}`].join(', ')}.`;
    cur.status = 'done';
    cur.commit = git(work, ['rev-parse', 'HEAD']).trim();
    cur.evidence = evidence;
    saveText(writePlan(planText(), plan));
    stage(work, [planFile]);
    commit(work, `selfwind: ${planId} ${cp.id} done`);
    notes.clear();
  };

  const stepUp = (tasks: { id: string; level: number }[], st: State): void => {
    for (const t of tasks) {
      const task = st.tasks.find((x) => x.id === t.id) as State['tasks'][number];
      task.level = t.level;
      task.phase = 'todo';
      const sc = scratch.get(t.id);
      if (sc) { dropScratch(root, sc.dir); scratch.delete(t.id); }
      replies.delete(t.id);
    }
    resetWork(work);
    st.proof = 'todo';
    st.review = 'todo';
    st.use = 'todo';
    st.blamed = [];
    st.repeat = undefined;
  };

  // Returns 'restart' when the plan was replaced, or nothing when no level gave an accepted plan.
  const replan = async (
    st: State, cp: Checkpoint, answered?: { question: string; answer: string },
    replies: { text: string; at: number }[] = [], use?: string, advice?: string,
  ): Promise<'restart' | void> => {
    const count = (replansBy.get(cp.id) ?? 0) + 1;
    replansBy.set(cp.id, count);
    const text = planText();
    const noteText = notesText();
    const top = leads.length - 1;
    for (let level = 0; level <= top; level++) {
      for (;;) {
        const picked = pick(leads, level);
        if (!('seat' in picked)) {
          await wait(Math.max(0, picked.waitUntil - now()));
          continue;
        }
        const [model, effort] = leads[picked.level];
        const at = now();
        const r = await start({
          prompt: `${skillBody('lead')}\n\n${replanBrief(text, cp.id, noteText, answered, replies, use, advice, st.repeat)}`,
          cwd: work, model, effort, role: 'lead', seat: { name: picked.seat.name, dir: picked.seat.dir },
          deadlineMs: config.deadlines.review,
          read: attachmentsRead(root, planId),
        });
        pending = [];
        record(cp.id, '', 'lead', picked.seat, model, effort, at, r);
        const outcome = outcomeOf(r);
        if (outcome === 'limited') continue;
        if (outcome === 'ok') {
          const accepted = acceptReplan(text, r.text);
          if ('text' in accepted) {
            const base = baseOf(loadCurrent(), cp.id);
            resetWork(work);
            saveText(accepted.text);
            const keep = [planFile, ...(loadPlan(accepted.text).plan?.tasks ?? []).flatMap((t) => t.owns)];
            restoreUnowned(work, base, keep);
            stage(work, [planFile]);
            commit(work, `selfwind: ${planId} ${cp.id} re-plan`);
            notes.clear();
            dropAllScratch();
            return 'restart';
          }
        }
        break;
      }
    }
    st.replans = count;
    return undefined;
  };

  type Step = 'continue' | 'restart' | RunResult;
  const carry = async (move: Move, st: State, cp: Checkpoint): Promise<Step> => {
    switch (move.kind) {
      case 'start-tasks': await startTasks(move, st); return 'continue';
      case 'promote': promoteTask(move.task, st); return 'continue';
      case 'prove': await proveStep(move.deadlineMs, st, cp); return 'continue';
      case 'review': await reviewStep(move.level, move.deadlineMs, st, cp); return 'continue';
      case 'use': await useStep(move.deadlineMs, st, cp); return 'continue';
      case 'commit': commitCheckpoint(st, cp); return 'restart';
      case 'step-up': stepUp(move.tasks, st); return 'continue';
      case 're-plan': return (await replan(st, cp, undefined, [], st.use === 'failed' ? lastUse : undefined, move.advice)) ?? 'continue';
      case 'park':
        dropAllScratch();
        return { state: 'parked', checkpoint: cp.id, tasks: move.tasks, question: move.question, recommendation: move.recommendation };
      case 'wait-until': await wait(Math.max(0, move.at - now())); return 'continue';
    }
  };

  for (;;) {
    const plan = loadCurrent();
    const cp = plan.checkpoints.find((c) => c.status === 'open');
    if (!cp) return { state: 'done' };
    currentCp = cp.id;
    let short = currentRoute(read(ledger), planId) === 'short';
    const first = short ? Math.min(1, builders.length - 1) : 0;
    const from = first > 0 && regradeTally(read(ledger)).stopped ? 0 : first;
    if (short) log(`short route ${cp.id}: builders start on level ${from}`);
    const tasks = plan.tasks.filter((t) => t.checkpoint === cp.id);
    const st = initialState(tasks.map((t) => ({ id: t.id, waits: t.waits })), replansBy.get(cp.id) ?? 0, from);
    // The replies unread at the start of this checkpoint. Only the first `all.length` replies are marked read after the lead saw them.
    const all = readReplies(root, planId);
    const waiting = unusedReplies(all);
    const markWaiting = (): void => {
      if (waiting.length > 0) writeReplies(root, planId, markRepliesUsed(readReplies(root, planId), all.length, now()));
    };
    const addReplyNotes = (list: { text: string }[]): void => {
      for (const task of tasks) for (const r of list) addNote(task.id, `the owner replied: ${r.text}`);
    };
    if (opts.answered !== undefined && !answerUsed) {
      answerUsed = true;
      log(`${cp.id} re-plan answer`);
      const outcome = await replan(st, cp, opts.answered, waiting);
      markWaiting();
      if (outcome === 'restart') continue;
      for (const t of tasks) addNote(t.id, `the owner answered: ${opts.answered.answer}`);
      addReplyNotes(waiting);
    } else if (waiting.length > 0) {
      log(`${cp.id} re-plan replies`);
      const outcome = await replan(st, cp, undefined, waiting);
      markWaiting();
      if (outcome === 'restart') continue;
      addReplyNotes(waiting);
    }
    // The use command runs once before the build, so that a failure the build does not change is known (a suite runs its own check).
    if (!suiteUse(cp.use)) {
      const before = await runProcess(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.use });
      const print = before.code === 0 ? '' : usePrint(before);
      useBefore.set(cp.id, print);
      log(`use before build ${cp.id}: ${print === '' ? 'ok' : print}`);
    }
    let step: Step = 'continue';
    while (step === 'continue') {
      const spend = runSpend(read(ledger), planId, since, now(), waited);
      const over = spentBudget(spend, config);
      if (over !== null) {
        log(`${cp.id} park budget ${over}`);
        dropAllScratch();
        step = await budgetPark(cp, tasks.map((t) => t.id), spend, over);
        break;
      }
      const move = nextMove(st, now(), { builder: builders, reviewer: reviewers, deadlines: config.deadlines });
      if (short && (move.kind === 'step-up' || move.kind === 're-plan' || move.kind === 'park')) {
        append(ledger, { kind: 'route', at: now(), plan: planId, route: 'short to normal', tasks: plan.tasks.length });
        log(`route ${planId}: short to normal at ${cp.id}`);
        short = false;
      }
      log(`${cp.id} ${move.kind}${detailOf(move)}`);
      step = await carry(move, st, cp);
    }
    if (step !== 'restart') return step;
  }
}
