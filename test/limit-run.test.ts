import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Limit } from '../src/ledger.ts';
import { loadPlan } from '../src/plan.ts';
import { runPlan } from '../src/run.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const PLAN = 'plans/p1.md';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const ONE_LEVEL: [string, string][] = [['haiku', 'low']];
const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const ONE_CP = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }] };

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; attempt: number }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planFor(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test' }];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one', test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' }, status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t2-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all: Record<string, string> = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', [PLAN]: planFor() };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

async function withRepo(body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo();
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function cfg(models: Config['models']): Config {
  return { ...defaults(), models };
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function writeBuild(cwd: string): void {
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'test'), { recursive: true });
  writeFileSync(join(cwd, 'src', 't1.js'), 'export function run() {\n  return 1;\n}\n');
  writeFileSync(join(cwd, 'test', 't1.test.js'),
    "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { run } from '../src/t1.js';\n\n"
    + "test('t1 returns one', () => {\n  assert.equal(run(), 1);\n});\n");
}

const PINS = json([{ id: 't1-run', find: 'return 1;', replace: 'return 2;' }]);

// The default behaviour of every role: a correct build, a pass, and an empty lead.
function normal(c: Call): SessionResult {
  if (c.role === 'builder') {
    writeBuild(c.cwd);
    return reply(PINS);
  }
  if (c.role === 'reviewer') return reply(verdict(true, []));
  return reply('no plan here');
}

function fakeStart(calls: Call[], behave: (c: Call) => SessionResult): Start {
  return async (o) => {
    const task = o.role === 'builder' ? (/# Builder brief: (\S+)/.exec(o.prompt)?.[1] ?? '') : '';
    const c: Call = {
      role: o.role, task, cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name,
      attempt: calls.filter((x) => x.role === o.role && x.task === task).length,
    };
    calls.push(c);
    return behave(c);
  };
}

function limitsOf(root: string): Limit[] {
  return read(ledgerFile(root)).filter((e): e is Limit => e.kind === 'limit');
}

test('limit run builder: a build limited for its model runs at once on the next builder model, keeps its level, and the evidence names that model', async () => {
  await withRepo(async (root) => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('limited', { ok: false, limited: true, limitModel: true });
      return normal(c);
    });
    const r = await runPlan({
      root, planFile: PLAN, start, seats: SEAT, config: cfg({ builder: TWO_LEVELS, reviewer: TWO_LEVELS }),
      sleep: async () => { throw new Error('the run slept'); }, log: (line) => logs.push(line),
    });
    assert.deepEqual(r, { state: 'done' });
    const builds = calls.filter((c) => c.role === 'builder');
    assert.deepEqual(builds.map((c) => c.model), ['haiku', 'sonnet']);
    assert.ok(limitsOf(root).some((l) => l.model === 'haiku'));
    assert.ok(logs.includes('c1 limit haiku: next model sonnet'));
    assert.ok(!logs.some((line) => line.includes('step-up')));
    // The review level comes from the task levels in the run state: the task kept level 0 through the move.
    assert.ok(logs.includes('c1 review level 0'));
    const { plan } = loadPlan(git(root, ['show', `selfwind/p1:${PLAN}`]));
    assert.match(plan?.checkpoints[0].evidence ?? '', /Levels: t1 sonnet\/high, reviewer sonnet\/high\.$/);
  });
});

test('limit run seat: a limited session the adapter does not call a model limit writes a limit line without a model', async () => {
  await withRepo(async (root) => {
    const calls: Call[] = [];
    let clock = 1000000;
    const sleeps: number[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('limited', { ok: false, limited: true, resetAt: clock + 5000 });
      return normal(c);
    });
    const r = await runPlan({
      root, planFile: PLAN, start, seats: SEAT, config: cfg({ builder: TWO_LEVELS, reviewer: ONE_LEVEL }),
      now: () => clock, sleep: async (ms: number) => { sleeps.push(ms); clock += ms; }, log: () => {},
    });
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(sleeps, [5000]);
    const limits = limitsOf(root);
    assert.equal(limits.length, 1);
    assert.equal('model' in limits[0], false);
    assert.equal(limits[0].until, 1005000);
    const builds = calls.filter((c) => c.role === 'builder');
    assert.deepEqual(builds.map((c) => c.model), ['haiku', 'haiku']);
  });
});

test('limit run reviewer: a review limited for its model runs at once on the next reviewer model, and the evidence names that model', async () => {
  await withRepo(async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.model === 'r1') return reply('limited', { ok: false, limited: true, limitModel: true });
      return normal(c);
    });
    const r = await runPlan({
      root, planFile: PLAN, start, seats: SEAT, config: cfg({ builder: ONE_LEVEL, reviewer: [['r1', 'low'], ['r2', 'high']] }),
      sleep: async () => { throw new Error('the run slept'); }, log: () => {},
    });
    assert.deepEqual(r, { state: 'done' });
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.deepEqual(reviews.map((c) => c.model), ['r1', 'r2']);
    const { plan } = loadPlan(git(root, ['show', `selfwind/p1:${PLAN}`]));
    assert.match(plan?.checkpoints[0].evidence ?? '', /Levels: t1 haiku\/low, reviewer r2\/high\.$/);
  });
});

test('limit run replan: a re-plan limited for its model runs at once on the next lead model, and a seat-wide limit makes it wait', async () => {
  const newPlan = planFor().replace('Test goal.', 'Test goal, re-planned.');
  const models = { builder: ONE_LEVEL, lead: [['l1', 'low'], ['l2', 'high']] } as Config['models'];

  await withRepo(async (root) => {
    const calls: Call[] = [];
    let replanned = false;
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead' && c.model === 'l1') return reply('limited', { ok: false, limited: true, limitModel: true });
      if (c.role === 'lead') { replanned = true; return reply(newPlan); }
      return normal(c);
    });
    const r = await runPlan({
      root, planFile: PLAN, start, seats: SEAT, config: cfg(models),
      sleep: async () => { throw new Error('the run slept'); }, log: () => {},
    });
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(calls.filter((c) => c.role === 'lead').map((c) => c.model), ['l1', 'l2']);
  });

  await withRepo(async (root) => {
    const calls: Call[] = [];
    let clock = 1000000;
    const sleeps: number[] = [];
    let replanned = false;
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead' && c.attempt === 0) return reply('limited', { ok: false, limited: true, resetAt: clock + 5000 });
      if (c.role === 'lead') { replanned = true; return reply(newPlan); }
      return normal(c);
    });
    const r = await runPlan({
      root, planFile: PLAN, start, seats: SEAT, config: cfg(models),
      now: () => clock, sleep: async (ms: number) => { sleeps.push(ms); clock += ms; }, log: () => {},
    });
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(sleeps, [5000]);
    assert.deepEqual(calls.filter((c) => c.role === 'lead').map((c) => c.model), ['l1', 'l1']);
  });
});
