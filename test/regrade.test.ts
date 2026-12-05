import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { readQuestions } from '../src/align.ts';
import { reviewerBrief } from '../src/brief.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry, Limit, Regrade, ShortStop } from '../src/ledger.ts';
import { loadPlan, writePlan } from '../src/plan.ts';
import { regradePlan } from '../src/regrade.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
// The reviewer list is the ladder without its first pair: haiku/high, sonnet/medium, opus/high. The last pair is opus/high.
const LADDER: [string, string][] = [['haiku', 'low'], ['haiku', 'high'], ['sonnet', 'medium'], ['opus', 'high']];
const CONFIG: Config = { ...defaults(), ladder: LADDER };

interface Call { cwd: string; prompt: string; model: string; effort: string; seat: string; read?: string[] }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function write(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan of one checkpoint, c1, with the task t1 that owns src/a.js. It goes through writePlan, so its text is the one the plan code writes.
function planMd(id: string, cp: { status: 'open' | 'done'; commit: string | null; evidence: string | null }, passed: boolean): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/a.js'], waits: [], why: 'test' }];
  const checkpoints = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'returns one', use: ['node', '-e', 'process.exit(0)'], ...cp }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: passed
      ? { file: 'src/a.js', intent: 'return two', find: 'return 1;', replace: 'return 2;' }
      : { file: 'src/a.js', intent: 'return two', find: '', replace: '' },
    status: passed ? 'passed' : 'failed', evidence: passed ? 'old' : null,
  }];
  const raw = [
    `# Plan ${id}`, '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(checkpoints), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
  const { plan, errors } = loadPlan(raw);
  if (plan === null || errors.length > 0) throw new Error(`test plan does not load: ${errors.join('; ')}`);
  return writePlan(raw, plan);
}

// A repo with a first commit on main that holds src/old.js.
function setup(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-regrade-'));
  git(root, ['init', '-q', '-b', 'main']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  write(root, '.gitignore', '.selfwind/\n');
  write(root, 'src/old.js', 'export const old = 1;\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

async function withRepo(body: (root: string) => Promise<void>): Promise<void> {
  const root = setup();
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Puts plan `id` on its branch as three commits, then merges it into main with `subject`. Returns commit 1, the checkpoint's commit.
function ship(root: string, id: string, subject = `selfwind: ship ${id}`): string {
  git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
  write(root, `plans/${id}.md`, planMd(id, { status: 'open', commit: null, evidence: null }, false));
  write(root, 'src/a.js', 'export function run() {\n  return 1;\n}\n');
  git(root, ['rm', '-q', 'src/old.js']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `selfwind: ${id} t1`]);
  const commit1 = git(root, ['rev-parse', 'HEAD']).trim();
  write(root, `plans/${id}.md`, planMd(id, { status: 'open', commit: null, evidence: null }, true));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `selfwind: ${id} t1 proved`]);
  write(root, `plans/${id}.md`, planMd(id, { status: 'done', commit: commit1, evidence: 'old' }, true));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `selfwind: ${id} c1 done`]);
  git(root, ['checkout', '-q', 'main']);
  git(root, ['merge', '--no-ff', '-q', '-m', subject, `selfwind/${id}`]);
  return commit1;
}

function seed(root: string, entries: Entry[]): void {
  for (const e of entries) append(ledgerFile(root), e);
}

function route(id: string, value: 'short' | 'normal' | 'short to normal', at: number): Entry {
  return { kind: 'route', at, plan: id, route: value, tasks: 1 };
}

// The review that passed c1: a reviewer session with no task and outcome ok.
function review(id: string, at: number, model = 'sonnet', effort = 'medium'): Entry {
  return { kind: 'session', at, plan: id, checkpoint: 'c1', task: '', role: 'reviewer', seat: 'a', model, effort, in: 1, out: 1, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok' };
}

function regradeLine(id: string, verdict: 'pass' | 'fail', at: number): Entry {
  return { kind: 'regrade', at, plan: id, checkpoint: 'c1', passed_by: 'sonnet/medium', graded_by: 'opus/high', verdict, reasons: '' };
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return { ok: true, text, timedOut: false, limited: false, resetAt: null, usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over };
}

const PASS = (): SessionResult => reply(verdict(true, []));

// Runs the regrade of plan `id` with a fake session that answers `result`, and returns what it was asked and what it logged.
async function grade(root: string, id: string, result: (c: Call) => SessionResult, seats: Seat[] = SEAT): Promise<{ calls: Call[]; logs: string[] }> {
  const calls: Call[] = [];
  const logs: string[] = [];
  const start: Start = async (o) => {
    const c: Call = { cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, read: o.read };
    calls.push(c);
    return result(c);
  };
  await regradePlan({ root, planId: id, start, seats, config: CONFIG, now: () => 100, log: (line) => logs.push(line) });
  return { calls, logs };
}

function regrades(root: string): Regrade[] {
  return read(ledgerFile(root)).filter((e): e is Regrade => e.kind === 'regrade');
}

test('regrade runs: a short-route checkpoint passed below the last pair gets one reviewer session on the last pair, one regrade line with both pairs, the verdict and the reasons, and one verdict log line', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const { calls, logs } = await grade(root, 'p1', () => reply(verdict(false, ['t1: the build does not match the brief'])));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].model, 'opus');
    assert.equal(calls[0].effort, 'high');
    const lines = regrades(root);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].plan, 'p1');
    assert.equal(lines[0].checkpoint, 'c1');
    assert.equal(lines[0].passed_by, 'sonnet/medium');
    assert.equal(lines[0].graded_by, 'opus/high');
    assert.equal(lines[0].verdict, 'fail');
    assert.equal(lines[0].reasons, 't1: the build does not match the brief');
    assert.deepEqual(logs, ['regrade p1 c1: fail, passed by sonnet/medium, graded by opus/high']);
  });
});

test('regrade brief: the regrade prompt holds the reviewer brief of the plan text the first reviewer saw and the diff of the checkpoint from git', async () => {
  await withRepo(async (root) => {
    const commit1 = ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const plan = planMd('p1', { status: 'open', commit: null, evidence: null }, true);
    const diff = git(root, [
      '-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
      `${commit1}^`, commit1, '--', '.', ':(exclude)plans/p1.md',
    ]);
    const { calls } = await grade(root, 'p1', PASS);
    assert.equal(calls.length, 1);
    // The data fences of a brief carry a random token per call, so both texts are compared with the tokens made equal.
    const tokens = (text: string): string => text.replace(/(BEGIN|END) DATA [0-9a-f]+/g, '$1 DATA token');
    assert.ok(tokens(calls[0].prompt).includes(tokens(reviewerBrief(plan, 'c1', diff))));
  });
});

test('regrade files: the regrade prompt shows the files as they stand at the checkpoint\'s commit and a deleted file under Not there any more', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1');
    write(root, 'src/a.js', 'export function run() {\n  return 3;\n}\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'main: change a']);
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const { calls } = await grade(root, 'p1', PASS);
    assert.equal(calls.length, 1);
    const prompt = calls[0].prompt;
    assert.ok(prompt.includes('### src/a.js'));
    assert.ok(prompt.includes('export function run() {\n  return 1;\n}'));
    assert.ok(!prompt.includes('return 3;'));
    assert.ok(prompt.includes('Not there any more: `src/old.js`'));
  });
});

test('regrade leaves repo: a failing regrade leaves HEAD, branches, the work tree and the worktree list as they were and writes no questions', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const snapshot = (): string => [
      git(root, ['rev-parse', 'HEAD']), git(root, ['branch', '--list']),
      git(root, ['status', '--porcelain']), git(root, ['worktree', 'list', '--porcelain']),
    ].join('\n----\n');
    const before = snapshot();
    const { calls } = await grade(root, 'p1', () => reply(verdict(false, ['t1: no'])));
    assert.equal(calls.length, 1);
    assert.equal(snapshot(), before);
    assert.deepEqual(readQuestions(root, 'p1'), []);
  });
});

test('regrade skips: normal route, after short to normal, passed on the last pair, regraded before, or stopped starts no session and writes no regrade line', async () => {
  const cases: { name: string; seed: Entry[]; regradesBefore: number }[] = [
    { name: 'normal route', seed: [route('p1', 'normal', 1), review('p1', 2)], regradesBefore: 0 },
    { name: 'no route line', seed: [review('p1', 2)], regradesBefore: 0 },
    { name: 'after short to normal', seed: [route('p1', 'short', 1), route('p1', 'short to normal', 3), review('p1', 4)], regradesBefore: 0 },
    { name: 'passed on the last pair', seed: [route('p1', 'short', 1), review('p1', 2, 'opus', 'high')], regradesBefore: 0 },
    { name: 'regraded before', seed: [route('p1', 'short', 1), review('p1', 2), regradeLine('p1', 'pass', 3)], regradesBefore: 1 },
    {
      name: 'stopped',
      seed: [route('p1', 'short', 1), review('p1', 2), { kind: 'short-stop', at: 3, failed: 3, of: 10 }],
      regradesBefore: 0,
    },
  ];
  for (const c of cases) {
    await withRepo(async (root) => {
      ship(root, 'p1');
      seed(root, c.seed);
      const { calls } = await grade(root, 'p1', PASS);
      assert.equal(calls.length, 0, c.name);
      assert.equal(regrades(root).length, c.regradesBefore, c.name);
    });
  }
});

test('regrade no grade: no ship merge, no free seat or a session that does not end ok writes no regrade line and logs no grade', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1', 'selfwind: merge p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const { calls, logs } = await grade(root, 'p1', PASS);
    assert.equal(calls.length, 0);
    assert.deepEqual(logs, ['regrade p1 c1: no grade, no ship merge']);
    assert.equal(regrades(root).length, 0);
  });

  await withRepo(async (root) => {
    ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2), { kind: 'limit', at: 3, seat: 'a', until: 1e12 }]);
    const { calls, logs } = await grade(root, 'p1', PASS);
    assert.equal(calls.length, 0);
    assert.deepEqual(logs, ['regrade p1 c1: no grade, no free seat for opus']);
    assert.equal(regrades(root).length, 0);
  });

  await withRepo(async (root) => {
    ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const { calls, logs } = await grade(root, 'p1', () => reply('', { ok: false }));
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['regrade p1 c1: no grade, the session ended with error']);
    assert.equal(regrades(root).length, 0);
  });
});

test('regrade limit: a regrade session that ends limited appends a limit line for its seat and no regrade line', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1');
    seed(root, [route('p1', 'short', 1), review('p1', 2)]);
    const { calls, logs } = await grade(root, 'p1', () => reply('', { ok: false, limited: true, resetAt: 5000 }));
    assert.equal(calls.length, 1);
    assert.deepEqual(logs, ['regrade p1 c1: no grade, the session ended with limited']);
    assert.equal(regrades(root).length, 0);
    const limits = read(ledgerFile(root)).filter((e): e is Limit => e.kind === 'limit');
    assert.equal(limits.length, 1);
    assert.equal(limits[0].seat, 'a');
    assert.equal(limits[0].until, 5000);
  });
});

test('regrade stop: the third failure among the last 10 regrades appends one short-stop line and logs it, and a later failure appends no second', async () => {
  await withRepo(async (root) => {
    ship(root, 'p1');
    // Nine regrade lines of other checkpoints: seven passes and two failures.
    const seeded: Entry[] = [];
    for (let i = 0; i < 9; i++) seeded.push(regradeLine(`old-${i}`, i === 2 || i === 5 ? 'fail' : 'pass', 3 + i));
    seed(root, [route('p1', 'short', 1), review('p1', 2), ...seeded]);

    const first = await grade(root, 'p1', () => reply(verdict(false, ['t1: no'])));
    assert.equal(first.calls.length, 1);
    assert.deepEqual(first.logs, [
      'regrade p1 c1: fail, passed by sonnet/medium, graded by opus/high',
      'short route: step up stopped, 3 of the last 10 regrades failed',
    ]);
    const stops = read(ledgerFile(root)).filter((e): e is ShortStop => e.kind === 'short-stop');
    assert.equal(stops.length, 1);
    assert.equal(stops[0].failed, 3);
    assert.equal(stops[0].of, 10);

    // A later regrade of another plan runs nothing once the step up is stopped.
    seed(root, [route('p2', 'short', 1), review('p2', 2)]);
    const later = await grade(root, 'p2', () => reply(verdict(false, ['t1: no'])));
    assert.equal(later.calls.length, 0);
    assert.deepEqual(later.logs, []);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'short-stop').length, 1);
  });
});
