import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { goalFile, readQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { statusOf } from '../src/status.ts';
import { queueAll } from '../src/cmd/queue.ts';
import type { Deps } from '../src/cmd/start.ts';

const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
// Green in the work tree of a plan, red in the heal check-out, which is named `heal`. Heal runs it
// only when main moved after the plan's branch was made; the tests here make main move in the builder.
const HEAL_RED = [process.execPath, '-e', "if (require('node:path').basename(process.cwd()) === 'heal') { console.log('not ok 1 - heal only'); process.exit(1); } process.exit(0);"];
// Moves main once from inside the work tree of a plan, as if another plan shipped while this one's suite ran.
// carry merges main into the branch before the ship, so main has to move after that for heal to run.
const MOVE_MAIN = "const pm = require('node:path'), fm = require('node:fs'), cm = require('node:child_process'); "
  + "if (pm.basename(pm.dirname(process.cwd())) === 'work') { const r = pm.resolve(process.cwd(), '..', '..', '..'); "
  + "if (!fm.existsSync(pm.join(r, 'main.txt'))) { fm.writeFileSync(pm.join(r, 'main.txt'), 'main\\n'); "
  + "cm.execFileSync('git', ['add', '--', 'main.txt'], { cwd: r }); cm.execFileSync('git', ['commit', '-q', '-m', 'main', '--', 'main.txt'], { cwd: r }); } } ";
// HEAL_RED with main moved by the suite itself, for a ship that carry made current first.
const HEAL_RED_LATE = [process.execPath, '-e', MOVE_MAIN + "if (require('node:path').basename(process.cwd()) === 'heal') { console.log('not ok 1 - heal only'); process.exit(1); } process.exit(0);"];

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

// A plan of one checkpoint c1, one task `task` and one criterion.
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
  const root = mkdtempSync(join(tmpdir(), 'selfwind-requeue-'));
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

// A builder that first commits main.txt on main in `root`, so main moves after the plan's branch was
// made, and then builds as buildOk does.
function movingBuilder(root: string): (c: Call) => SessionResult {
  return (c) => {
    writeFileSync(join(root, 'main.txt'), 'main\n');
    git(root, ['add', '--', 'main.txt']);
    git(root, ['commit', '-q', '-m', 'main', '--', 'main.txt']);
    return buildOk(c);
  };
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

test('requeued: a ship reverted on main brings the goal back as Ready with no stopped question', async () => {
  const s = settings({ suite: HEAL_RED_LATE });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'requeued' }]);
    assert.ok(
      lines.some((l) => /^requeued a: failing heal only; output in \.selfwind\/heal-[0-9a-f]{7}\.log$/.test(l)),
      lines.join('\n'),
    );
    const goal = readFileSync(join(root, goalFile('a')), 'utf8');
    assert.ok(goal.includes('What was learned when plan a was reverted'), goal);
    assert.equal(existsSync(join(root, 'plans/a.md')), false);
    assert.equal(readQuestions(root, 'a').some((q) => q.id === 'stopped'), false);
    assert.equal(statusOf(root).find((p) => p.id === 'a')?.state, 'Ready');
  });
});

test('requeued twice: a second revert through the queue parks with the reverted-twice question', async () => {
  const s = settings({ suite: HEAL_RED_LATE });
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    git(root, ['commit', '--allow-empty', '-q', '-m', 'Revert "selfwind: ship a"']);
    const h = harness([]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'parked' }]);
    assert.ok(lines.includes('requeued a: reverted twice, a question waits'), lines.join('\n'));
    const questions = readQuestions(root, 'a');
    assert.equal(questions.filter((q) => q.id === 'reverted-twice' && q.answer === null).length, 1);
    assert.equal(questions.some((q) => q.id === 'stopped'), false);
    assert.equal(statusOf(root).find((p) => p.id === 'a')?.state, 'Needs answer');
  });
});

test('kept goal: an accepted plan leaves a copy of its goal in .selfwind/goals', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, goalFile('a')), 'Add a thing\n');
    const h = harness([planFor('a1')]);
    const lines: string[] = [];
    const result = await queueAll({ root, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, [{ plan: 'a', state: 'shipped' }]);
    assert.equal(readFileSync(join(root, '.selfwind', 'goals', 'a.txt'), 'utf8'), 'Add a thing\n');
    assert.equal(existsSync(join(root, goalFile('a'))), false);
  });
});
