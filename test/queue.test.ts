import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { goalFile, questionsFile, readQuestions, writeQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { statusOf } from '../src/status.ts';
import { stopLogFile } from '../src/stop.ts';
import { BUSY, holderLine, queueAll, summary as queueSummary } from '../src/cmd/queue.ts';
import type { Deps } from '../src/cmd/start.ts';
import { startGoal } from '../src/cmd/start.ts';
import { claim, endpointName, knock } from '../src/endpoint.ts';
import { append, ledgerFile } from '../src/ledger.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const ONE_LEVEL: [string, string][] = [['haiku', 'low']];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; deadlineMs: number }
interface Harness { calls: Call[]; start: Start }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan of one checkpoint c1, one task `task` and one criterion. Done when `done` and its commit is `commit`.
function planFor(task: string, done = false, commit = 'abc1234'): string {
  const tasks = [{ id: task, checkpoint: 'c1', title: `Task ${task}`, owns: [`src/${task}.js`, `test/${task}.test.js`], waits: [], why: 'test', rules: [{ rule: `The module of ${task} returns one.`, test: `${task} returns one` }] }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: done ? 'done' : 'open', commit: done ? commit : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: `${task}-run`, task, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${task} returns`, `test/${task}.test.js`],
    mutation: { file: `src/${task}.js`, intent: 'return two', find: done ? 'return 1;' : '', replace: done ? 'return 2;' : '' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    `# Plan ${task}`, '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-queue-'));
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

// The config the carry uses, and the same values as the repo's config file, which ship reads.
function settings(over: Partial<Config> = {}, ladder: [string, string][] = TWO_LEVELS): { config: Config; files: Record<string, string> } {
  const config: Config = { ...defaults(), ladder, suite: OK_SUITE, ...over };
  const file = { ladder: config.ladder, suite: config.suite, gates: config.gates, release: config.release };
  return { config, files: { 'selfwind.config.json': `${JSON.stringify(file, null, 2)}\n` } };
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

function moduleSource(value: number): string {
  return `export function run() {\n  return ${value};\n}\n`;
}

function writeBuild(cwd: string, id: string, source: string): void {
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'test'), { recursive: true });
  writeFileSync(join(cwd, 'src', `${id}.js`), source);
  writeFileSync(join(cwd, 'test', `${id}.test.js`), testSource(id));
}

function pins(id: string): string {
  return json([{ id: `${id}-run`, find: 'return 1;', replace: 'return 2;' }]);
}

// A builder that builds and pins correctly.
function buildOk(c: Call): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(1));
  return reply(pins(c.task));
}

// Leads reply in order from `leads`; builders run `builder`, and a second build of a task throws;
// reviewers pass. Every session is recorded in `calls`.
function harness(leads: string[], builder: (c: Call) => SessionResult = buildOk): Harness {
  const calls: Call[] = [];
  const built = new Map<string, number>();
  let next = 0;
  const start: Start = async (o) => {
    const task = o.role === 'builder' ? (/# Builder brief: (\S+)/.exec(o.prompt)?.[1] ?? '') : '';
    const c: Call = { role: o.role, task, cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs };
    calls.push(c);
    if (o.role === 'lead') {
      if (o.prompt.includes('# Re-plan brief')) return reply('', { ok: false });
      const x = leads[next++];
      if (x === undefined) throw new Error('no lead reply is queued');
      return reply(x);
    }
    if (o.role === 'builder') {
      const fix = o.prompt.includes('# Ship fix brief');
      const n = built.get(task) ?? 0;
      if (!fix && n > 0) throw new Error(`the task ${task} is built twice`);
      built.set(task, n + 1);
      return builder(c);
    }
    return reply(verdict(true, []));
  };
  return { calls, start };
}

function depsOf(h: Harness, config: Config, lines: string[], extra: Partial<Deps> = {}): Deps {
  return {
    start: h.start, seats: SEAT, config, sleep: async () => {}, log: (line) => { lines.push(line); }, ...extra,
  };
}

const builderCalls = (h: Harness): Call[] => h.calls.filter((c) => c.role === 'builder');

test('in order: two ready plans ship one after the other', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }, { plan: 'b', state: 'shipped' }]);
    const tasks = builderCalls(h).map((c) => c.task);
    assert.ok(tasks.includes('a1') && tasks.includes('b1'), tasks.join(','));
    assert.ok(tasks.lastIndexOf('a1') < tasks.indexOf('b1'), tasks.join(','));
  });
});

test('park and go on: a plan that parks keeps its question and the next plan ships', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const h = harness([], (c) => (c.task === 'a1' ? reply('no', { ok: false }) : buildOk(c)));
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'parked' }, { plan: 'b', state: 'shipped' }]);
    const qa = readQuestions(root, 'a');
    assert.equal(qa.filter((q) => q.answer === null).length, 1);
    assert.equal(qa[0].id, 'park-c1');
    assert.equal(existsSync(join(root, questionsFile('b'))), false);
  });
});

test('stop written: a red suite on the branch of a plan becomes its question, and the next plan ships', async () => {
  const suite = [process.execPath, '-e', "process.exit(require('node:fs').existsSync('src/a1.js') ? 1 : 0)"];
  const s = settings({ suite });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }, { plan: 'b', state: 'shipped' }]);
    const qa = readQuestions(root, 'a');
    assert.equal(qa.length, 1);
    assert.equal(qa[0].id, 'stopped');
    assert.equal(qa[0].answer, null);
    assert.ok(qa[0].question.startsWith('Plan a stopped: '), qa[0].question);
    assert.ok(qa[0].question.includes('The suite fails on selfwind/a'), qa[0].question);
    assert.ok(builderCalls(h).some((c) => c.prompt.includes('# Ship fix brief: a')));
    assert.equal(statusOf(root).find((p) => p.id === 'a')?.state, 'Needs answer');
  });
});

test('stop written: a plan that throws becomes a question with the message', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/b.md': planFor('b1') }, async (root) => {
    // The plan file of a is written and not committed.
    writeFileSync(join(root, 'plans/a.md'), planFor('a1'));
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }, { plan: 'b', state: 'shipped' }]);
    const qa = readQuestions(root, 'a');
    assert.equal(qa.length, 1);
    assert.equal(qa[0].id, 'stopped');
    assert.ok(qa[0].question.includes('the plan is not committed'), qa[0].question);
  });
});

test('once: a plan whose ship is reverted is not carried a second time', async () => {
  // The suite is green on the plan's branch, which has HEAD on a branch. On the detached check-out of
  // main that heal runs it in, it is red while the file of a is there, so the ship of a is reverted.
  const code = "const fs = require('node:fs'); let on = true; "
    + "try { require('node:child_process').execFileSync('git', ['symbolic-ref', '-q', 'HEAD'], { stdio: 'ignore' }); } catch { on = false; } "
    + "process.exit(!on && fs.existsSync('src/a1.js') ? 1 : 0)";
  const s = settings({ suite: [process.execPath, '-e', code] });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    // The revert of a requeues its goal, so a is Ready again with no question. Only the queue's memory
    // keeps it from a second round.
    const h = harness([], (c) => {
      // main moves while a is built, so heal runs the suite on main instead of skipping it.
      if (c.task === 'a1') {
        writeFileSync(join(root, 'main.txt'), 'main\n');
        git(root, ['add', '--', 'main.txt']);
        git(root, ['commit', '-q', '-m', 'main', '--', 'main.txt']);
      }
      if (c.task === 'b1') rmSync(join(root, questionsFile('a')), { force: true });
      return buildOk(c);
    });
    const lines: string[] = [];
    const deps = depsOf(h, s.config, lines);
    let rounds = 0;
    const log = (line: string): void => {
      if (line === 'queue a' && ++rounds > 1) throw new Error('plan a carried a second time');
      deps.log?.(line);
    };
    const result = await queueAll({ root, ...deps, log });
    assert.deepEqual(result, [{ plan: 'a', state: 'requeued' }, { plan: 'b', state: 'shipped' }]);
    assert.equal(builderCalls(h).filter((c) => c.task === 'a1').length, 1);
    assert.equal(statusOf(root).find((p) => p.id === 'a')?.state, 'Ready');
  });
});

test('read each round: a plan that needs an answer by the time its turn comes is not carried', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    // While a is built, b gets an open question, so b is Needs answer when its turn comes.
    const h = harness([], (c) => {
      if (c.task === 'a1') {
        writeQuestions(root, 'b', [{ id: 'q1', question: 'Which?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null }]);
      }
      if (c.task === 'b1') throw new Error('plan b is carried while it needs an answer');
      return buildOk(c);
    });
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.deepEqual(builderCalls(h).map((c) => c.task), ['a1']);
    assert.equal(statusOf(root).find((p) => p.id === 'b')?.state, 'Needs answer');
  });
});

test('left alone: a shipped plan and a plan that needs an answer are not carried', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/b.md': planFor('b1') }, async (root) => {
    const head = git(root, ['rev-parse', 'HEAD']).trim();
    writeFileSync(join(root, 'plans/a.md'), planFor('a1', true, head));
    git(root, ['add', '--', 'plans/a.md']);
    git(root, ['commit', '-q', '-m', 'a done']);
    writeQuestions(root, 'b', [{ id: 'q1', question: 'Which?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null }]);
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, []);
    assert.equal(h.calls.length, 0);
    const states = Object.fromEntries(statusOf(root).map((p) => [p.id, p.state]));
    assert.deepEqual(states, { a: 'Shipped', b: 'Needs answer' });
  });
});

test('a goal without a plan is planned and carried', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const h = harness([planFor('a1')]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.equal(existsSync(join(root, goalFile('a'))), false);
  });
});

test('nothing to carry: an empty result and no session', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    assert.deepEqual(await queueAll({ root, ...depsOf(h, s.config, lines) }), []);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(lines, []);
  });
});

test('the queue command prints its last line and its exit code', () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-queue-home-'));
  const empty = mkdtempSync(join(tmpdir(), 'selfwind-queue-empty-'));
  try {
    const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], {
      cwd: empty, encoding: 'utf8', windowsHide: true, timeout: 10000, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    const none = run(['queue']);
    assert.equal(none.status, 0, none.stderr);
    assert.equal(none.stdout, 'nothing to carry\n');

    const usage = run(['queue', 'x']);
    assert.equal(usage.status, 2);
    assert.ok(usage.stderr.includes('usage: selfwind queue'), usage.stderr);

    const list = run([]);
    assert.equal(list.status, 2);
    assert.ok(list.stderr.includes(queueSummary), list.stderr);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(empty, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('a long reason is cut at a word and its white space is single spaces', async () => {
  const text = `${'word  '.repeat(100)}\n\n   tail\tend`;
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const start: Start = async () => { throw new Error(text); };
    const lines: string[] = [];
    const result = await queueAll({ root, start, seats: SEAT, config: s.config, sleep: async () => {}, log: (line) => { lines.push(line); } });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }]);
    const q = readQuestions(root, 'a')[0];
    const prefix = 'Plan a stopped: ';
    assert.ok(q.question.startsWith(prefix), q.question);
    const reason = q.question.slice(prefix.length);
    assert.ok(reason.length <= 160, reason);
    assert.ok(reason.startsWith('word word word'), reason);
    assert.ok(reason.endsWith('word…'), reason);
    assert.ok(!reason.includes('  '), reason);
    assert.ok(!/\s/.test(reason.replace(/ /g, '')), reason);
  });
});

test('an empty reason is written as no output', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const start: Start = async () => { throw new Error(''); };
    const lines: string[] = [];
    const result = await queueAll({ root, start, seats: SEAT, config: s.config, sleep: async () => {}, log: (line) => { lines.push(line); } });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }]);
    const qa = readQuestions(root, 'a');
    assert.equal(qa.length, 1);
    assert.equal(qa[0].id, 'stopped');
    assert.equal(qa[0].question, 'Plan a stopped: no output');
  });
});

test('the queue command exits 1 and counts a plan that stopped', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-queue-home-'));
  const s = settings();
  try {
    await withRepo(s.files, async (root) => {
      // The plan file is written and not committed, so the plan stops before any session starts.
      mkdirSync(join(root, 'plans'), { recursive: true });
      writeFileSync(join(root, 'plans/a.md'), planFor('a1'));
      const r = spawnSync(process.execPath, [CLI, 'queue'], {
        cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000, env: { ...process.env, HOME: home, USERPROFILE: home },
      });
      assert.equal(r.status, 1, r.stderr);
      const out = r.stdout.split('\n').filter((l) => l !== '');
      assert.equal(out[0], 'queue a');
      assert.equal(out[out.length - 1], 'queue: 0 shipped, 0 parked, 1 stopped');
      assert.ok(readQuestions(root, 'a')[0].question.includes('the plan is not committed'));
    });
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the queue command prints an error of the queue itself on stderr and exits 1', () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-queue-home-'));
  const bad = mkdtempSync(join(tmpdir(), 'selfwind-queue-bad-'));
  try {
    // `plans` is a file, so the plans cannot be listed.
    writeFileSync(join(bad, 'plans'), 'not a directory\n');
    const r = spawnSync(process.execPath, [CLI, 'queue'], {
      cwd: bad, encoding: 'utf8', windowsHide: true, timeout: 10000, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(r.status, 1);
    assert.ok(r.stderr.trim() !== '', 'stderr holds the error');
    assert.equal(r.stdout, '');
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(bad, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

interface Run { code: number | null; stdout: string; stderr: string }

function cliEnv(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

// Starts the command without blocking this process. Ends by itself or is killed after 10 s.
function spawnCli(args: string[], cwd: string, home: string): { child: ChildProcess; done: Promise<Run> } {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, windowsHide: true, timeout: 10000, env: cliEnv(home) });
  let stdout = '';
  let stderr = '';
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.on('data', (d: string) => { stderr += d; });
  const done = new Promise<Run>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  return { child, done };
}

async function runCli(args: string[], cwd: string, home: string): Promise<Run> {
  return spawnCli(args, cwd, home).done;
}

function homeDir(): string {
  return mkdtempSync(join(tmpdir(), 'selfwind-queue-home-'));
}

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// Makes plan `id` done on a branch selfwind/<id>, as a session would leave it, and checks the first branch out again.
function shipOnBranch(root: string, id: string, task: string): void {
  const first = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', `${id}.md`), planFor(task));
  git(root, ['add', '--', `plans/${id}.md`]);
  git(root, ['commit', '-q', '-m', `plan ${id}`]);
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
  writeFileSync(join(root, 'plans', `${id}.md`), planFor(task, true, head));
  git(root, ['add', '--', `plans/${id}.md`]);
  git(root, ['commit', '-q', '-m', `done ${id}`]);
  git(root, ['checkout', '-q', first]);
}

test('one: with max 1 the queue carries one plan and leaves the next', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, max: 1, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.deepEqual(builderCalls(h).map((c) => c.task), ['a1']);
  });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, max: 2, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }, { plan: 'b', state: 'shipped' }]);
  });
});

test('holder line: the root, the plan and the pid', () => {
  assert.equal(holderLine('C:\\r', 'p1', 7), 'C:\\r p1 pid 7');
  assert.equal(holderLine('C:\\r', '', 7), 'C:\\r pid 7');
});

test('busy: a queue that finds the line held exits 3 and names the holder', async () => {
  const home = homeDir();
  const s = settings();
  try {
    await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
      const holder = await claim(endpointName(home, 'worker'), { info: () => 'somebody else' });
      assert.ok(holder, 'the test holds the line');
      try {
        const r = await runCli(['queue'], root, home);
        assert.equal(r.code, BUSY);
        assert.equal(r.stderr, 'the line is busy: somebody else\n');
        assert.equal(r.stdout, '');
        assert.equal(git(root, ['branch', '--list', 'selfwind/a']).trim(), '');
      } finally {
        await holder.close();
      }
    });
  } finally {
    removeDir(home);
  }
});

test('busy without a name: a holder that gives an empty line is still busy', async () => {
  const home = homeDir();
  const s = settings();
  try {
    await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
      const holder = await claim(endpointName(home, 'worker'), { info: () => '' });
      assert.ok(holder, 'the test holds the line');
      try {
        const r = await runCli(['queue'], root, home);
        assert.equal(r.code, BUSY);
        assert.equal(r.stderr, 'the line is busy\n');
        assert.equal(r.stdout, '');
      } finally {
        await holder.close();
      }
    });
  } finally {
    removeDir(home);
  }
});

test('released: when the queue command ends the line is free again', async () => {
  const home = homeDir();
  const empty = mkdtempSync(join(tmpdir(), 'selfwind-queue-empty-'));
  try {
    const r = await runCli(['queue'], empty, home);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'nothing to carry\n');
    const again = await claim(endpointName(home, 'worker'), { info: () => '' });
    assert.ok(again, 'the line is free');
    await again.close();
  } finally {
    removeDir(home);
    removeDir(empty);
  }
});

test('released after an error: the line is free after an error of the queue itself', async () => {
  const home = homeDir();
  const bad = mkdtempSync(join(tmpdir(), 'selfwind-queue-bad-'));
  try {
    writeFileSync(join(bad, 'plans'), 'not a directory\n');
    const r = await runCli(['queue'], bad, home);
    assert.equal(r.code, 1);
    const again = await claim(endpointName(home, 'worker'), { info: () => '' });
    assert.ok(again, 'the line is free');
    await again.close();
  } finally {
    removeDir(home);
    removeDir(bad);
  }
});

test('held while it carries: a knock during a carry gets the plan and the pid', async () => {
  const home = homeDir();
  const suite = [process.execPath, '-e', 'setTimeout(() => process.exit(0), 1500)'];
  const s = settings({ suite });
  try {
    await withRepo(s.files, async (root) => {
      shipOnBranch(root, 'a', 'a1');
      const { child, done } = spawnCli(['queue'], root, home);
      try {
        const deadline = Date.now() + 20000;
        const want = `${root} a pid ${child.pid}`;
        let answer: string | null = null;
        while (Date.now() < deadline) {
          answer = await knock(endpointName(home, 'worker'));
          if (answer === want) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.equal(answer, want);
        const r = await done;
        assert.equal(r.code, 0, r.stderr);
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }
    });
  } finally {
    removeDir(home);
  }
});

test('the queue command with --one carries one plan and stops', async () => {
  const home = homeDir();
  const s = settings();
  try {
    await withRepo(s.files, async (root) => {
      shipOnBranch(root, 'a', 'a1');
      shipOnBranch(root, 'b', 'b1');

      const one = await runCli(['queue', '--one'], root, home);
      assert.equal(one.code, 0, one.stderr);
      assert.equal(one.stdout.trimEnd().split('\n').at(-1), 'queue: 1 shipped, 0 parked, 0 stopped');
      const states = Object.fromEntries(statusOf(root).map((p) => [p.id, p.state]));
      assert.equal(states.a, 'Shipped');
      assert.equal(states.b, 'Building');

      const free = await claim(endpointName(home, 'worker'), { info: () => '' });
      assert.ok(free, 'the line is free after a carry');
      await free.close();

      const second = await runCli(['queue', '--one'], root, home);
      assert.equal(second.code, 0, second.stderr);
      assert.equal(second.stdout.trimEnd().split('\n').at(-1), 'queue: 1 shipped, 0 parked, 0 stopped');

      const third = await runCli(['queue', '--one'], root, home);
      assert.equal(third.code, 0, third.stderr);
      assert.equal(third.stdout, 'nothing to carry\n');
    });
  } finally {
    removeDir(home);
  }
});

test('the queue command exits 2 for arguments it does not know', async () => {
  const home = homeDir();
  const empty = mkdtempSync(join(tmpdir(), 'selfwind-queue-empty-'));
  try {
    const holder = await claim(endpointName(home, 'worker'), { info: () => 'x' });
    assert.ok(holder, 'the test holds the line');
    try {
      for (const args of [['queue', '--two'], ['queue', '--one', 'x'], ['queue', '--one', '--one']]) {
        const r = spawnSync(process.execPath, [CLI, ...args], {
          cwd: empty, encoding: 'utf8', windowsHide: true, timeout: 10000, env: cliEnv(home),
        });
        assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
        assert.ok(r.stderr.includes('usage: selfwind queue [--one]'), r.stderr);
      }
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(home);
    removeDir(empty);
  }
});

test('selfwind with no arguments lists the new summary of queue', () => {
  const home = homeDir();
  const empty = mkdtempSync(join(tmpdir(), 'selfwind-queue-empty-'));
  try {
    const r = spawnSync(process.execPath, [CLI], {
      cwd: empty, encoding: 'utf8', windowsHide: true, timeout: 10000, env: cliEnv(home),
    });
    assert.equal(r.status, 2, r.stderr);
    assert.ok(
      r.stderr.includes('queue [--one]: carry every ready plan, one after the other, or one plan only'),
      r.stderr,
    );
  } finally {
    removeDir(home);
    removeDir(empty);
  }
});

// The same plan as planFor, titled as a bug. Its checkpoint is k1: a task and a checkpoint may not share an id.
function bug(task: string): string {
  return planFor(task)
    .replace(`# Plan ${task}`, `# Bug: ${task}`)
    .replace('"id": "c1",\n    "title": "Checkpoint c1"', '"id": "k1",\n    "title": "Checkpoint c1"')
    .replace('"checkpoint": "c1"', '"checkpoint": "k1"');
}

test('priority queue first: high bugs go before every feature, and each group keeps its order', async () => {
  const s = settings();
  const files = {
    ...s.files,
    'plans/0001-a.md': planFor('a1'),
    'plans/0002-b.md': bug('b1'),
    'plans/0003-c.md': bug('c1'),
    'plans/0003-c.priority': 'high\n',
    'plans/0004-d.md': bug('d1'),
    'plans/0004-d.priority': 'high\n',
  };
  await withRepo(files, async (root) => {
    assert.deepEqual(statusOf(root).map((p) => p.id), ['0003-c', '0004-d', '0001-a', '0002-b']);
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [
      { plan: '0003-c', state: 'shipped' },
      { plan: '0004-d', state: 'shipped' },
      { plan: '0001-a', state: 'shipped' },
      { plan: '0002-b', state: 'shipped' },
    ]);
    assert.deepEqual(builderCalls(h).map((c) => c.task), ['c1', 'd1', 'a1', 'b1']);
  });
});

test('priority queue next: a high bug started during a build is carried right after it, before the waiting feature', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-a.md': planFor('a1'), 'plans/0002-b.md': planFor('b1') }, async (root) => {
    // The bug's plan: the builder pins `reproduce`, as the lead's plan says.
    const bugC = bug('c1').replace('"id": "c1-run"', '"id": "reproduce"');
    const h = harness([bugC], (c) => {
      if (c.task !== 'c1') return buildOk(c);
      writeBuild(c.cwd, 'c1', moduleSource(1));
      return reply(json([{ id: 'reproduce', find: 'return 1;', replace: 'return 2;' }]));
    });
    const inner = h.start;
    let bugId = '';
    // A bug is started while the build of a1 runs.
    const start: Start = async (o) => {
      if (o.role === 'builder' && bugId === '' && /# Builder brief: a1(\s|$)/.test(o.prompt)) {
        bugId = (await startGoal({ root, goal: 'Bug: c1 returns two. Priority: high.' })).plan;
      }
      return inner(o);
    };
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf({ ...h, start }, s.config, lines) });
    assert.deepEqual(result, [
      { plan: '0001-a', state: 'shipped' },
      { plan: bugId, state: 'shipped' },
      { plan: '0002-b', state: 'shipped' },
    ]);
    const tasks = builderCalls(h).map((c) => c.task);
    assert.ok(tasks.lastIndexOf('a1') < tasks.indexOf('c1'), tasks.join(','));
    assert.ok(tasks.lastIndexOf('c1') < tasks.indexOf('b1'), tasks.join(','));
  });
});

test('ticket reply carry entry: through the real queue command, a Ready plan with an unread reply gets its goal file back for the lead, and with no lead to reach the reply stays unread', { timeout: 120000 }, async (t) => {
  const gitDir = (process.env.PATH ?? '').split(delimiter).find((dir) => dir !== '' && (existsSync(join(dir, 'git')) || existsSync(join(dir, 'git.exe'))));
  if (gitDir === undefined) return t.skip('no git on PATH');
  if (['claude', 'claude.exe', 'claude.cmd', 'claude.bat'].some((name) => existsSync(join(gitDir, name)))) return t.skip('a claude stands beside git');
  const home = homeDir();
  const s = settings();
  try {
    await withRepo(s.files, async (root) => {
      mkdirSync(join(root, 'plans'), { recursive: true });
      writeFileSync(join(root, 'plans/a.md'), planFor('a1'));
      git(root, ['add', '--', 'plans/a.md']);
      git(root, ['commit', '-q', '-m', 'plan a']);
      mkdirSync(join(root, '.selfwind', 'goals'), { recursive: true });
      writeFileSync(join(root, '.selfwind', 'goals', 'a.txt'), 'Kept goal of a.\n');
      writeFileSync(join(root, 'plans/a.replies.json'), `${JSON.stringify([{ text: 'One more thing.', at: 1 }], null, 2)}\n`);
      const before = readFileSync(join(root, 'plans/a.md'), 'utf8');
      // Only the directory of git is on PATH, so no claude can start the lead.
      const env: NodeJS.ProcessEnv = { HOME: home, USERPROFILE: home, PATH: gitDir };
      if (process.env.SystemRoot !== undefined) env.SystemRoot = process.env.SystemRoot;
      const r = spawnSync(process.execPath, [CLI, 'queue', '--one'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120000, env });
      assert.ok(r.stdout.split('\n').includes('replan a: replies'), `${r.stdout}\n${r.stderr}`);
      assert.equal(readFileSync(join(root, goalFile('a')), 'utf8').trim(), 'Kept goal of a.');
      const replies = JSON.parse(readFileSync(join(root, 'plans/a.replies.json'), 'utf8'));
      assert.equal(replies[0].used_at, undefined);
      assert.equal(readFileSync(join(root, 'plans/a.md'), 'utf8'), before);
    });
  } finally {
    removeDir(home);
  }
});

// A suite that prints one passing test, then one failing test with its error and frame, and fails.
function redSuite(): string[] {
  const script = [
    "const path = require('node:path');",
    "console.log('✔ passing one (1ms)');",
    "console.log('✖ board attach entry (2ms)');",
    "console.log(\"  Error: EPERM: operation not permitted, rmdir 'x'\");",
    "console.log('      at TestContext.<anonymous> (' + path.join(process.cwd(), 'test', 'x.test.ts') + ':12:5)');",
    'process.exit(1);',
  ].join('\n');
  return [process.execPath, '-e', script];
}

test('stop fields: a red suite gives kind suite-red, the failing test with its error and file:line, and a summary without passed tests', async () => {
  const s = settings({ suite: redSuite() });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }]);
    const q = readQuestions(root, 'a')[0];
    assert.equal(q.id, 'stopped');
    assert.equal(q.stop?.kind, 'suite-red');
    assert.deepEqual(q.stop?.tests, [{ name: 'board attach entry', error: "Error: EPERM: operation not permitted, rmdir 'x'", where: 'test/x.test.ts:12' }]);
    assert.ok(q.stop?.summary.startsWith('1 test failed: board attach entry'), q.stop?.summary);
    assert.ok(!q.stop?.summary.includes('passing one'), q.stop?.summary);
    assert.ok(!q.question.includes('passing one'), q.question);
    const expected = process.platform === 'win32'
      ? 'Probably a file lock, not a fault in the plan: run the suite again.'
      : "Fix the failing test on the plan's branch, then run the suite again.";
    assert.equal(q.recommendation, expected);
  });
});

test('stop log: the whole run is kept in .selfwind/stops/<plan>.log', async () => {
  const s = settings({ suite: redSuite() });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    mkdirSync(join(root, '.selfwind', 'stops'), { recursive: true });
    writeFileSync(join(root, stopLogFile('a')), 'old run\n');
    const h = harness([]);
    const lines: string[] = [];
    await queueAll({ root, ...depsOf(h, s.config, lines) });
    const text = readFileSync(join(root, stopLogFile('a')), 'utf8');
    assert.ok(text.includes('passing one'), text);
    assert.ok(text.includes('board attach entry'), text);
    assert.ok(!text.includes('old run'), text);
  });
});

test('stop log: the whole run of a plan that throws ends with its error as the last line', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const start: Start = async () => { throw new Error('boom'); };
    const lines: string[] = [];
    await queueAll({ root, start, seats: SEAT, config: s.config, sleep: async () => {}, log: (line) => { lines.push(line); } });
    const last = readFileSync(join(root, stopLogFile('a')), 'utf8').trimEnd().split('\n').at(-1);
    assert.equal(last, 'error: boom');
  });
});

test('stop log: the whole run still writes the question when the log cannot be written', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    mkdirSync(join(root, '.selfwind'), { recursive: true });
    writeFileSync(join(root, '.selfwind', 'stops'), 'a file, not a folder\n');
    const start: Start = async () => { throw new Error('boom'); };
    const lines: string[] = [];
    const result = await queueAll({ root, start, seats: SEAT, config: s.config, sleep: async () => {}, log: (line) => { lines.push(line); } });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }]);
    const q = readQuestions(root, 'a')[0];
    assert.equal(q.id, 'stopped');
    assert.equal(q.stop?.kind, 'stopped');
  });
});

test('stop log: the whole run keeps every logged entry, not only the last one', async () => {
  const s = settings({ suite: redSuite() });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    await queueAll({ root, ...depsOf(h, s.config, lines) });
    const text = readFileSync(join(root, stopLogFile('a')), 'utf8');
    assert.ok(text.includes('red a: the suite fails on selfwind/a'), text);
    assert.ok(text.includes('passing one'), text);
  });
});

test('budget from the queue line: the time the planner takes counts against the time budget, the plan parks before its first build, and the next plan ships', async () => {
  const s = settings({ budget_ms: 60000 });
  await withRepo({ ...s.files, 'plans/b.md': planFor('b1') }, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const h = harness([planFor('a1'), 'Split the goal into smaller plans.']);
    let clock = 1700000000000;
    const start: Start = async (o) => {
      const r = await h.start(o);
      if (o.role === 'lead') clock += 120000;
      return r;
    };
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines, { start, now: () => clock }) });
    assert.deepEqual(result, [{ plan: 'a', state: 'parked' }, { plan: 'b', state: 'shipped' }]);
    assert.equal(builderCalls(h).some((c) => c.task === 'a1'), false);
    const open = readQuestions(root, 'a').filter((q) => q.answer === null);
    assert.equal(open.length, 1);
    assert.equal(open[0].id, 'park-c1');
    assert.ok(open[0].question.includes('time budget'), open[0].question);
  });
});

test('budget carry waits: time the carry waits for a free seat before the plan is written does not count against the time budget', async () => {
  const s = settings({ budget_ms: 60000 });
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    let clock = 1700000000000;
    const start0 = clock;
    append(ledgerFile(root), { kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 });
    const h = harness([planFor('a1')]);
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines, { now: () => clock, sleep }) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.ok(clock - start0 >= 3600000, String(clock - start0));
  });
});

test('budget carry waits: time the carry waits for a seat at the plan review does not count against the time budget', async () => {
  const s = settings({ budget_ms: 60000 });
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    let clock = 1700000000000;
    const start0 = clock;
    // Three tasks take the normal route, which runs the plan review: a plan of one task skips it.
    const ids = ['a1', 'a2', 'a3'];
    const tasks = ids.map((task) => ({ id: task, checkpoint: 'c1', title: `Task ${task}`, owns: [`src/${task}.js`, `test/${task}.test.js`], waits: [], why: 'test', rules: [{ rule: `The module of ${task} returns one.`, test: `${task} returns one` }] }));
    const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
    const criteria = ids.map((task) => ({ id: `${task}-run`, task, claim: 'returns one', test: ['node', '--test', '--test-name-pattern', `${task} returns`, `test/${task}.test.js`], mutation: { file: `src/${task}.js`, intent: 'return two', find: '', replace: '' }, status: 'failed', evidence: null }));
    const three = [
      '# Plan a', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
      '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
      '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
      '## Review and hand over', '', 'Test.', '',
    ].join('\n');
    const h = harness([three]);
    // The seat is limited once the lead has written the plan, so the plan review waits for it.
    const start: Start = async (o) => {
      const r = await h.start(o);
      if (o.role === 'lead') append(ledgerFile(root), { kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 });
      return r;
    };
    const sleep = async (ms: number): Promise<void> => { clock += ms; };
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines, { start, now: () => clock, sleep }) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.ok(lines.includes('plan review passed'), lines.join('\n'));
    assert.ok(clock - start0 >= 3600000, String(clock - start0));
  });
});
