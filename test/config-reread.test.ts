import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { readReply } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { carry, outOfTime, startGoal } from '../src/cmd/start.ts';
import type { Deps } from '../src/cmd/start.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
const TIMED_OUT = (): SessionResult => reply('', { ok: false, timedOut: true });
const LIMITED = (resetAt: number, over: Partial<SessionResult> = {}): SessionResult => reply('', { ok: false, limited: true, resetAt, ...over });

interface Call { role: string; model: string; effort: string; prompt: string; cwd: string }

function git(cwd: string, args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// One checkpoint c1, one task t1 and one criterion, all open and failed.
function planOne(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test' }];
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

// The file that ship and the carry read: only the models and the suite matter here.
function configText(models: Config['models']): string {
  return `${JSON.stringify({ models, suite: OK_SUITE }, null, 2)}\n`;
}

// A config given to the carry, as the tests hand it over.
function given(models: Config['models']): Config {
  return { ...defaults(), models, suite: OK_SUITE };
}

// Records each call and answers it with `respond`; `n` counts the calls before this one.
function recorder(respond: (c: Call, n: number) => SessionResult): { calls: Call[]; start: Start } {
  const calls: Call[] = [];
  const start: Start = async (o) => {
    const c: Call = { role: o.role, model: o.model, effort: o.effort, prompt: o.prompt, cwd: o.cwd };
    calls.push(c);
    return respond(c, calls.length - 1);
  };
  return { calls, start };
}

test('config reread: a planner that waits for a seat reads selfwind.config.json again, and its next try, the plan review and the build run on the models the new config names', async () => {
  await withRepo({ 'selfwind.config.json': configText({ planner: [['claude-fable-5-2', 'xhigh']] }) }, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => {
      clock += ms;
      writeFileSync(join(root, 'selfwind.config.json'), configText({
        planner: [['claude-sonnet-5-5', 'high']], reviewer: [['rev-new', 'low']], builder: [['b-new', 'low']],
      }));
    };
    let limited = false;
    const h = recorder((c) => {
      if (c.role === 'lead') {
        if (c.model === 'claude-fable-5-2' && !limited) {
          limited = true;
          return LIMITED(clock + 5000, { limitModel: true });
        }
        return reply(planOne());
      }
      if (c.role === 'reviewer') return reply(verdict(true, []));
      throw new Error('builder reached');
    });
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, sleep, now: () => clock, log: () => {} };
    await assert.rejects(carry({ root, planId: plan, ...deps }), /builder reached/);
    assert.deepEqual(h.calls.map((c) => [c.role, c.model]), [
      ['lead', 'claude-fable-5-2'],
      ['lead', 'claude-sonnet-5-5'],
      ['reviewer', 'rev-new'],
      ['builder', 'b-new'],
    ]);
  });
});

test('config given: a carry that was given a config keeps it after a wait and does not read the file', async () => {
  await withRepo({ 'selfwind.config.json': configText({ planner: [['m-file', 'high']] }) }, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const h = recorder((c, n) => (n === 0 ? LIMITED(clock + 5000) : reply(questionJson('q1'))));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, config: given({ planner: [['m-given', 'high']] }), sleep, now: () => clock, log: () => {} };
    const result = await carry({ root, planId: plan, ...deps });
    assert.equal(result.state, 'parked');
    assert.deepEqual(h.calls.map((c) => c.model), ['m-given', 'm-given']);
  });
});

test('wait keeps tries: a wait between align tries keeps the try level, the note of the last attempt and whether every try timed out', async () => {
  const planner: Config['models'] = { planner: [['p1', 'high']] };

  // Case 1: try 0 fails the check, try 1 is limited for the seat and then asks a question.
  await withRepo({}, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const h = recorder((c, n) => {
      if (n === 0) return reply('I cannot plan this');
      if (n === 1) return LIMITED(clock + 5000);
      return reply(questionJson('q1'));
    });
    const lines: string[] = [];
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, config: given(planner), sleep, now: () => clock, log: (l) => { lines.push(l); } };
    const result = await carry({ root, planId: plan, ...deps });
    assert.equal(result.state, 'parked');
    assert.equal(h.calls.length, 3);
    assert.deepEqual(lines.filter((l) => l.startsWith('align level ')), ['align level 0', 'align level 1', 'align level 1']);
    const last = h.calls[2].prompt;
    assert.ok(last.includes('## Last attempt'));
    const got = readReply('I cannot plan this', false);
    assert.equal(got.kind, 'refused');
    for (const e of (got as { errors: string[] }).errors) assert.ok(last.includes(e), e);
  });

  // Case 2: try 0 times out, try 1 is limited for the seat and then times out too.
  await withRepo({}, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const h = recorder((c, n) => (n === 0 ? TIMED_OUT() : n === 1 ? LIMITED(clock + 5000) : TIMED_OUT()));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, config: given(planner), sleep, now: () => clock, log: () => {} };
    const result = await carry({ root, planId: plan, ...deps });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'no-plan');
    assert.equal(result.questions[0].question, outOfTime(2, defaults().deadlines.plan).question);
    assert.equal(h.calls.length, 3);
  });

  // Case 3: try 0 fails the check, so not every try timed out; try 1 is limited, waits, and then times out.
  // The wait must keep that, so the goal parks on the check's question and not on the out-of-time one.
  await withRepo({}, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const h = recorder((c, n) => (n === 0 ? reply('I cannot plan this') : n === 1 ? LIMITED(clock + 5000) : TIMED_OUT()));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, config: given(planner), sleep, now: () => clock, log: () => {} };
    const result = await carry({ root, planId: plan, ...deps });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'no-plan');
    assert.ok(result.questions[0].question.startsWith('No lead wrote a plan that passes the check'));
    assert.equal(h.calls.length, 3);
  });
});

test('wait keeps tries: a resumed align whose level is past the tries of a shorter config runs no try and parks as after its last try', async () => {
  await withRepo({ 'selfwind.config.json': configText({ planner: [['p1', 'high'], ['p2', 'high'], ['p3', 'high']] }) }, async (root) => {
    let clock = 1000000;
    const sleep = async (ms: number): Promise<void> => {
      clock += ms;
      writeFileSync(join(root, 'selfwind.config.json'), configText({ planner: [['p-new', 'high']] }));
    };
    // Tries 0 and 1 time out; try 2 is limited for the seat and waits. The config then has one planner, so tries is 2.
    const h = recorder((_c, n) => (n === 2 ? LIMITED(clock + 5000) : TIMED_OUT()));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, sleep, now: () => clock, log: () => {} };
    const result = await carry({ root, planId: plan, ...deps });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'no-plan');
    assert.equal(result.questions[0].question, outOfTime(2, defaults().deadlines.plan).question);
    assert.deepEqual(h.calls.map((c) => c.model), ['p1', 'p2', 'p3']);
  });
});

test('planner role: the ledger line of an align session has role planner and the planner model, and the harness call has role lead', async () => {
  await withRepo({}, async (root) => {
    const h = recorder(() => reply(questionJson('q1')));
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const deps: Deps = { start: h.start, seats: SEAT, config: given({ planner: [['p-role', 'high']] }), now: () => 1000000, log: () => {} };
    await carry({ root, planId: plan, ...deps });
    assert.equal(h.calls[0].role, 'lead');
    const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.plan === plan);
    assert.ok(line?.kind === 'session');
    assert.equal(line.role, 'planner');
    assert.equal(line.model, 'p-role');
  });
});
