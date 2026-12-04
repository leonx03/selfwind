import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { checkNewPlan } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { carry, outOfTime, startGoal } from '../src/cmd/start.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
const CONFIG_FILE = 'selfwind.config.json';

interface Call { role: Role; model: string; prompt: string }

function git(cwd: string, args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// One checkpoint c1, one task t1 and one criterion: a plan that passes the check.
function planOne(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: 'open', commit: null, evidence: null,
  }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// A plan that the check rejects: its task names no checkpoint's task, and its criterion claims a pass.
function badPlan(): string {
  return planOne().replace('"task": "t1"', '"task": "t9"').replace('"status": "failed"', '"status": "passed"');
}

function questionJson(id: string): string {
  return json([{ id, question: 'Which?', recommendation: 'A' }]);
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t4-'));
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

// The file the carry reads when it is given no config: the planner, reviewer and builder models.
function configFile(models: Record<string, [string, string][]>): string {
  return `${JSON.stringify({ models, suite: OK_SUITE }, null, 2)}\n`;
}

type StartOpts = Parameters<Start>[0];

// Records each call. The lead answers with `lead`, given the call number from 1; reviewers pass; builders run `builder`.
function fakeStart(calls: Call[], lead: (o: StartOpts, n: number) => SessionResult, builder: () => SessionResult = () => { throw new Error('builder reached'); }): Start {
  let leads = 0;
  return async (o) => {
    calls.push({ role: o.role, model: o.model, prompt: o.prompt });
    if (o.role === 'lead') {
      leads += 1;
      return lead(o, leads);
    }
    if (o.role === 'builder') return builder();
    return reply(verdict(true, []));
  };
}

test('config reread: a planner that waits for a seat reads the config again, and the next try and its later steps use the new models', async () => {
  let clock = 1000000;
  await withRepo({
    [CONFIG_FILE]: configFile({ planner: [['claude-fable-5-2', 'xhigh']], reviewer: [['rev-old', 'low']], builder: [['b-old', 'low']] }),
  }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(
      calls,
      (o, n) => {
        // A carry that keeps the old config would ask fable again and again: stop it instead of looping.
        if (n > 3) throw new Error('the carry asked the lead again after the wait');
        return o.model === 'claude-fable-5-2'
          ? reply('', { ok: false, limited: true, limitModel: true, resetAt: clock + 5000 })
          : reply(planOne());
      },
    );
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const sleep = async (ms: number): Promise<void> => {
      clock += ms;
      writeFileSync(join(root, CONFIG_FILE), configFile({ planner: [['claude-sonnet-5-5', 'high']], reviewer: [['rev-new', 'low']], builder: [['b-new', 'low']] }));
    };
    await assert.rejects(carry({ root, planId: plan, start, seats: SEAT, now: () => clock, sleep }));
    assert.deepEqual(calls.slice(1).map((c) => `${c.role}:${c.model}`), ['lead:claude-sonnet-5-5', 'reviewer:rev-new', 'builder:b-new']);
  });
});

test('config given: a carry given a config keeps it after a wait and does not read the file', async () => {
  let clock = 1000000;
  await withRepo({ [CONFIG_FILE]: configFile({ planner: [['m-file', 'high']] }) }, async (root) => {
    const config = { ...defaults(), models: { planner: [['m-given', 'high']] } } as Config;
    const calls: Call[] = [];
    const start = fakeStart(calls, (o, n) => (n === 1
      ? reply('', { ok: false, limited: true, resetAt: clock + 5000 })
      : reply(questionJson('q1'))));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const result = await carry({ root, planId: plan, start, seats: SEAT, config, now: () => clock, sleep: async (ms) => { clock += ms; } });
    assert.deepEqual(calls.filter((c) => c.role === 'lead').map((c) => c.model), ['m-given', 'm-given']);
    assert.equal(result.state, 'parked');
  });
});

test('wait keeps tries: a wait between align tries keeps the try level, the note of the last attempt and whether every try timed out', async () => {
  const config = { ...defaults(), models: { planner: [['p1', 'high']] } } as Config;
  const limitedOnce = (clock: { now: number }) => (_o: StartOpts, n: number): SessionResult => (n === 2
    ? reply('', { ok: false, limited: true, resetAt: clock.now + 5000 })
    : n === 3 ? reply(questionJson('q1')) : reply(badPlan()));

  // Case 1: try 0 fails the check, try 1 is limited once and then asks a question.
  await withRepo({}, async (root) => {
    const clock = { now: 1000000 };
    const calls: Call[] = [];
    const lines: string[] = [];
    const start = fakeStart(calls, limitedOnce(clock));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const sleep = async (ms: number): Promise<void> => { clock.now += ms; };
    const result = await carry({ root, planId: plan, start, seats: SEAT, config, now: () => clock.now, sleep, log: (l) => { lines.push(l); } });
    assert.equal(result.state, 'parked');
    assert.equal(calls.filter((c) => c.role === 'lead').length, 3);
    assert.deepEqual(lines.filter((l) => l.startsWith('align level')), ['align level 0', 'align level 1', 'align level 1']);
    const errors = checkNewPlan(badPlan());
    assert.ok(errors.length > 0);
    const last = calls.filter((c) => c.role === 'lead')[2];
    assert.ok(last.prompt.includes('## Last attempt'));
    assert.ok(last.prompt.includes(errors.join('\n')));
  });

  // Case 2: try 0 times out, try 1 is limited once and then times out too: the carry parks with the out-of-time question.
  await withRepo({}, async (root) => {
    const clock = { now: 1000000 };
    const calls: Call[] = [];
    const start = fakeStart(calls, (o, n) => (n === 2
      ? reply('', { ok: false, limited: true, resetAt: clock.now + 5000 })
      : reply('', { ok: false, timedOut: true })));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const sleep = async (ms: number): Promise<void> => { clock.now += ms; };
    const result = await carry({ root, planId: plan, start, seats: SEAT, config, now: () => clock.now, sleep });
    assert.equal(result.state, 'parked');
    assert.equal(calls.filter((c) => c.role === 'lead').length, 3);
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].question, outOfTime(2, config.deadlines.plan).question);
  });

  // Case 3: try 0 fails the check, so not every try timed out; try 1 is limited once and then times out.
  // The carry keeps that across the wait and parks with the no-plan question, not the out-of-time one.
  await withRepo({}, async (root) => {
    const clock = { now: 1000000 };
    const calls: Call[] = [];
    const start = fakeStart(calls, (o, n) => (n === 1
      ? reply(badPlan())
      : n === 2 ? reply('', { ok: false, limited: true, resetAt: clock.now + 5000 })
      : reply('', { ok: false, timedOut: true })));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const sleep = async (ms: number): Promise<void> => { clock.now += ms; };
    const result = await carry({ root, planId: plan, start, seats: SEAT, config, now: () => clock.now, sleep });
    assert.equal(result.state, 'parked');
    assert.equal(calls.filter((c) => c.role === 'lead').length, 3);
    if (result.state !== 'parked') return;
    assert.notEqual(result.questions[0].question, outOfTime(2, config.deadlines.plan).question);
    assert.match(result.questions[0].question, /passes the check/);
  });

  // Case 4: the config that the wait reads has two tries, so the third try the wait was for is past them:
  // no try runs, and the carry parks as after its last try.
  await withRepo({ [CONFIG_FILE]: configFile({ planner: [['p1', 'high'], ['p2', 'high'], ['p3', 'high']] }) }, async (root) => {
    const clock = { now: 1000000 };
    const calls: Call[] = [];
    const start = fakeStart(calls, (o, n) => (n === 3
      ? reply('', { ok: false, limited: true, resetAt: clock.now + 5000 })
      : reply(badPlan())));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const sleep = async (ms: number): Promise<void> => {
      clock.now += ms;
      writeFileSync(join(root, CONFIG_FILE), configFile({ planner: [['p1', 'high'], ['p2', 'high']] }));
    };
    const result = await carry({ root, planId: plan, start, seats: SEAT, now: () => clock.now, sleep });
    assert.equal(result.state, 'parked');
    assert.equal(calls.filter((c) => c.role === 'lead').length, 3);
    if (result.state !== 'parked') return;
    assert.match(result.questions[0].question, /passes the check/);
  });
});

test('planner role: the align session line is the planner role on its model, and its harness call is the lead', async () => {
  const config = { ...defaults(), models: { planner: [['p-model', 'high']], builder: [['b-x', 'low']] } } as Config;
  await withRepo({}, async (root) => {
    const clock = { now: 1000000 };
    const calls: Call[] = [];
    const start = fakeStart(calls, () => reply(planOne()));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    await assert.rejects(carry({ root, planId: plan, start, seats: SEAT, config, now: () => clock.now, sleep: async () => {} }));
    const align = read(ledgerFile(root)).filter((e) => e.kind === 'session' && e.role === 'planner' && e.checkpoint === '');
    assert.equal(align.length, 1);
    assert.equal(align[0].model, 'p-model');
    assert.deepEqual(calls.filter((c) => c.role === 'lead').map((c) => c.role), ['lead']);
  });
});
