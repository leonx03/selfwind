import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

const PLAN = 'plans/p1.md';
const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const ONE_CP = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }] };
const BUILD_MODELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const ONE_BUILD: [string, string][] = [['haiku', 'low']];
const REVIEW_MODELS: [string, string][] = [['r1', 'low'], ['r2', 'high']];
const LEAD_MODELS: [string, string][] = [['l1', 'low'], ['l2', 'high']];

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; attempt: number }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planFor(spec: { cps: { id: string }[]; tasks: { id: string; cp: string }[] }): string {
  const tasks = spec.tasks.map((t) => ({
    id: t.id, checkpoint: t.cp, title: `Task ${t.id}`, owns: [`src/${t.id}.js`, `test/${t.id}.test.js`], waits: [], why: 'test',
  }));
  const cps = spec.cps.map((c) => ({
    id: c.id, title: `Checkpoint ${c.id}`, delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: 'open', commit: null, evidence: null,
  }));
  const criteria = spec.tasks.map((t) => ({
    id: `${t.id}-run`, task: t.id, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${t.id} returns`, `test/${t.id}.test.js`],
    mutation: { file: `src/${t.id}.js`, intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }));
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-limit-run-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

async function withRepo(files: Record<string, string>, body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo(files);
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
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

function testSource(id: string): string {
  return `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n`
    + `import { run } from '../src/${id}.js';\n\ntest('${id} returns one', () => {\n  assert.equal(run(), 1);\n});\n`;
}

function writeBuild(cwd: string, id: string, value: number): void {
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'test'), { recursive: true });
  writeFileSync(join(cwd, 'src', `${id}.js`), `export function run() {\n  return ${value};\n}\n`);
  writeFileSync(join(cwd, 'test', `${id}.test.js`), testSource(id));
}

// The default behaviour of every role: a correct build, a pass, and an empty lead.
function normal(c: Call): SessionResult {
  if (c.role === 'builder') {
    writeBuild(c.cwd, c.task, 1);
    return reply(json([{ id: `${c.task}-run`, find: 'return 1;', replace: 'return 2;' }]));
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

function cfgWith(models: Config['models']): Config {
  return { ...defaults(), models };
}

// A sleep that the test did not expect: a run that waits fails here.
const noSleep = async (): Promise<void> => { throw new Error('the run slept'); };

function runOpts(root: string, start: Start, config: Config, extra: Record<string, unknown> = {}) {
  return { root, planFile: PLAN, start, seats: SEAT, config, sleep: noSleep, log: () => {}, ...extra };
}

function limitsOf(root: string): Limit[] {
  return read(ledgerFile(root)).filter((e): e is Limit => e.kind === 'limit');
}

function levelsOf(root: string): string {
  return loadPlan(git(root, ['show', `selfwind/p1:${PLAN}`])).plan?.checkpoints[0].evidence ?? '';
}

test('limit run builder: a build limited for its model runs at once on the next builder model', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('You\'ve hit your Opus limit', { ok: false, limited: true, limitModel: true });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, cfgWith({ builder: BUILD_MODELS }), { log: (l: string) => logs.push(l) }));
    assert.deepEqual(r, { state: 'done' });
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.equal(builds[1].model, 'sonnet');
    assert.equal(builds[1].effort, 'high');
    const limits = limitsOf(root);
    assert.equal(limits.length, 1);
    assert.equal(limits[0].model, 'haiku');
    assert.ok(logs.includes('c1 limit haiku: next model sonnet'));
    assert.ok(!logs.some((l) => l.includes('step-up')));
    assert.match(levelsOf(root), / Levels: t1 sonnet\/high, reviewer /);
  });
});

test('limit run seat: a limit the adapter does not call a model limit writes a limit line without a model', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    let clock = 1000000;
    const sleeps: number[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('limited', { ok: false, limited: true, resetAt: clock + 5000 });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, cfgWith({ builder: ONE_BUILD }), {
      now: () => clock,
      sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    }));
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(sleeps, [5000]);
    const limits = limitsOf(root);
    assert.equal(limits.length, 1);
    assert.ok(!('model' in limits[0]));
    assert.equal(limits[0].until, 1005000);
    assert.equal(calls.filter((c) => c.role === 'builder').length, 2);
  });
});

test('limit run reviewer: a review limited for its model runs at once on the next reviewer model, and the evidence names it', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.attempt === 0) return reply('You\'ve hit your Opus limit', { ok: false, limited: true, limitModel: true });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, cfgWith({ reviewer: REVIEW_MODELS })));
    assert.deepEqual(r, { state: 'done' });
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.deepEqual(reviews.map((c) => `${c.model}/${c.effort}`), ['r1/low', 'r2/high']);
    assert.match(levelsOf(root), / Levels: t1 haiku\/low, reviewer r2\/high\.$/);
  });
});

test('limit run replan: a re-plan limited for its model runs at once on the next lead model', async () => {
  const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    let replanned = false;
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead' && c.attempt === 0) return reply('You\'ve hit your Opus limit', { ok: false, limited: true, limitModel: true });
      if (c.role === 'lead') { replanned = true; return reply(newPlan); }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, cfgWith({ builder: ONE_BUILD, lead: LEAD_MODELS })));
    assert.deepEqual(r, { state: 'done' });
    const leads = calls.filter((c) => c.role === 'lead');
    assert.deepEqual(leads.map((c) => c.model), ['l1', 'l2']);
  });
});

test('limit run replan: a seat-wide limit on the re-plan makes it wait, then runs the first lead model again', async () => {
  const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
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
    const r = await runPlan(runOpts(root, start, cfgWith({ builder: ONE_BUILD, lead: LEAD_MODELS }), {
      now: () => clock,
      sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    }));
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(sleeps, [5000]);
    const leads = calls.filter((c) => c.role === 'lead');
    assert.deepEqual(leads.map((c) => c.model), ['l1', 'l1']);
  });
});
