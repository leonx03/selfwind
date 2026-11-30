import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { goalFile, questionsFile, readQuestions, writeQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { statusOf } from '../src/status.ts';
import { queueAll, summary as queueSummary } from '../src/cmd/queue.ts';
import type { Deps } from '../src/cmd/start.ts';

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
  const tasks = [{ id: task, checkpoint: 'c1', title: `Task ${task}`, owns: [`src/${task}.js`, `test/${task}.test.js`], waits: [], why: 'test' }];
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
      const n = built.get(task) ?? 0;
      if (n > 0) throw new Error(`the task ${task} is built twice`);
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
    assert.ok(qa[0].question.includes('red a: the suite fails on selfwind/a'), qa[0].question);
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
    // The stop of a is its question, and so a waits. While b is built the question goes away, so a is
    // Ready again, and only the queue's memory keeps it from a second round.
    const h = harness([], (c) => {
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
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }, { plan: 'b', state: 'shipped' }]);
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
      cwd: empty, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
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

test('a long reason is cut to 300 characters and its white space is single spaces', async () => {
  const text = `${'word  '.repeat(100)}\n\n   tail\tend`;
  // The suite prints the text and fails, so its output is the last line of the run.
  const suite = [process.execPath, '-e', `process.stdout.write(${JSON.stringify(text)}); process.exit(1)`];
  const s = settings({ suite });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'stopped' }]);
    const q = readQuestions(root, 'a')[0];
    const prefix = 'Plan a stopped: ';
    assert.ok(q.question.startsWith(prefix), q.question);
    const reason = q.question.slice(prefix.length);
    assert.equal(reason.length, 300);
    assert.ok(reason.startsWith('word word word'), reason);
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
        cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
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
      cwd: bad, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(r.status, 1);
    assert.ok(r.stderr.trim() !== '', 'stderr holds the error');
    assert.equal(r.stdout, '');
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(bad, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
