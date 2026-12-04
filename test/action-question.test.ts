import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { checkNewPlan, addQuestions, loadQuestions, questionsFile, readQuestions, writeQuestions } from '../src/align.ts';
import type { Asked, Question } from '../src/align.ts';
import { readActions, stepLines } from '../src/actions.ts';
import type { Action } from '../src/actions.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { answer } from '../src/cmd/answer.ts';
import { askPlanActions, carry } from '../src/cmd/start.ts';
import type { CarryResult, Deps } from '../src/cmd/start.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const ONE_LEVEL: [string, string][] = [['haiku', 'low']];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
const NODE_OK = ['node', '-e', 'process.exit(0)'];

const FIRST: Action = {
  id: 'first', what: 'Create the account.', why: 'Only the owner can sign up.',
  steps: [
    { kind: 'open', url: 'https://example.invalid/signup', fill: [{ field: 'Name', value: 'demo' }] },
    { kind: 'ask', name: 'otp', prompt: 'The code from the mail' },
    { kind: 'run', command: ['node', '-e', 'process.exit(0)', '{otp}'] },
  ],
};
const SECOND: Action = {
  id: 'second', what: 'Log in once.', why: 'Only a human can log in.',
  steps: [
    { kind: 'run', command: NODE_OK, login: true },
    { kind: 'run', command: NODE_OK, logout: true },
  ],
};

interface Call { role: string; task: string; cwd: string; prompt: string }
interface Harness { calls: Call[]; start: Start }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const head = (root: string): string => git(root, ['rev-parse', 'HEAD']).trim();
const touches = (root: string) => read(ledgerFile(root)).filter((e) => e.kind === 'touch');

// The bare JSON of a block: a block is already fenced by the plan.
const raw = (value: unknown): string => JSON.stringify(value, null, 2);

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// The plan of one task t1 and checkpoints c1 on, all open. With a block, How it runs holds it as its actions block.
function planWith(block: string | null, checkpoints = 1): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];
  const cps = Array.from({ length: checkpoints }, (_, i) => ({
    id: `c${i + 1}`, title: `Checkpoint c${i + 1}`, delivers: 'x', use: NODE_OK,
    status: 'open', commit: null, evidence: null,
  }));
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  const how = block === null ? ['Test.'] : ['Test.', '', `${FENCE}actions`, block, FENCE];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', ...how, '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-action-question-'));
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

function withHome(body: (home: string) => void): void {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-action-home-'));
  try {
    body(home);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// An environment of its own: no test mark, no factory mark, no session mark, and a home that is the given one.
function cleanEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.NODE_TEST_CONTEXT;
  delete env.SELFWIND_FACTORY;
  delete env.CLAUDECODE;
  return env;
}

function cliAt(cwd: string, home: string, args: string[], input = '') {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', windowsHide: true, input, env: cleanEnv(home),
  });
}

function settings(over: Partial<Config> = {}): { config: Config; files: Record<string, string> } {
  const ladder = ONE_LEVEL;
  const config: Config = { ...defaults(), ladder, models: { planner: ladder }, suite: OK_SUITE, ...over };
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
function buildOk(c: { task: string; cwd: string }): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(1));
  return reply(pins(c.task));
}

// Leads reply in order from `leads`; builders run `builder`; reviewers pass.
function harness(leads: string[], builder: (c: Call) => SessionResult = buildOk): Harness {
  const calls: Call[] = [];
  let next = 0;
  const start: Start = async (o) => {
    const task = o.role === 'builder' ? (/# Builder brief: (\S+)/.exec(o.prompt)?.[1] ?? '') : '';
    const c: Call = { role: o.role, task, cwd: o.cwd, prompt: o.prompt };
    calls.push(c);
    if (o.role === 'lead') {
      const x = leads[next++];
      if (x === undefined) throw new Error('no lead reply is queued');
      return reply(x);
    }
    if (o.role === 'builder') return builder(c);
    return reply(verdict(true, []));
  };
  return { calls, start };
}

function depsOf(h: Harness, config: Config, lines: string[]): Deps {
  return {
    start: h.start, seats: SEAT, config, sleep: async () => {}, log: (line) => { lines.push(line); },
  };
}

const open = (id: string): Question => ({ id, question: `Q ${id}?`, recommendation: 'script it', answer: null, asked_at: 1, answered_at: null });

test('question holds: a question keeps a valid action through adding, writing and reading, and a broken one is refused', () => {
  const asked: Asked = { id: 'action-first', question: 'Do it?', recommendation: 'script it', action: FIRST };
  const [withAction] = addQuestions([], [asked], 5);
  assert.deepEqual(withAction.action, FIRST);

  const [plain] = addQuestions([], [{ id: 'plain', question: 'Which?', recommendation: 'A' }], 5);
  assert.equal('action' in plain, false);

  withRepoSync({ 'plans/p1.md': '' }, (root) => {
    writeQuestions(root, 'p1', [withAction, plain]);
    assert.deepEqual(readQuestions(root, 'p1'), [withAction, plain]);
  });

  const broken = JSON.stringify([{ ...withAction, action: { id: 'x' } }]);
  const { questions, errors } = loadQuestions(broken);
  assert.deepEqual(questions, []);
  assert.deepEqual(errors, ['action-first: action is not a valid action: x: missing field what']);
});

test('block checked: a new plan with a broken actions block is refused, with the limit errors still last', () => {
  const broken = raw([{ id: 'first', why: 'Only a human can.', steps: [{ kind: 'run', command: NODE_OK }] }]);
  const errors = checkNewPlan(planWith(broken));
  assert.ok(errors.includes('actions: first: missing field what'), errors.join('\n'));

  const good = checkNewPlan(planWith(raw([FIRST, SECOND])));
  assert.deepEqual(good, []);
  assert.deepEqual(checkNewPlan(planWith(null)), []);

  const both = checkNewPlan(planWith(broken, 3));
  assert.equal(both.at(-1)?.startsWith('a new plan has 3 checkpoints'), true, both.join('\n'));
  assert.ok(both.findIndex((e) => e.startsWith('actions: ')) < both.findIndex((e) => e.startsWith('a new plan has')), both.join('\n'));
});

test('asked at once: a plan that names actions parks on one question each before any session reviews or builds it, and a plan whose block does not read stops with its first error', async () => {
  const s = settings();
  withRepoSync({ 'plans/p3.md': planWith(raw([FIRST, SECOND])) }, (root) => {
    assert.deepEqual(askPlanActions(root, 'p3', 3), ['action-first', 'action-second']);
    assert.deepEqual(askPlanActions(root, 'p3', 4), []);
    assert.deepEqual(readQuestions(root, 'p3').map((q) => q.id), ['action-first', 'action-second']);
  });

  await withRepo({ ...s.files, 'plans/p1.md': planWith(raw([FIRST, SECOND])) }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result: CarryResult = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.deepEqual(result.questions.map((q) => q.id), ['action-first', 'action-second']);
    assert.deepEqual(result.questions[0].action, FIRST);
    assert.equal(h.calls.length, 0);
    assert.ok(lines.some((l) => l.startsWith('parked p1 action-first: ')));
    const again = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(again.state, 'parked');
    assert.equal(h.calls.length, 0);

    for (const id of ['action-first', 'action-second']) {
      const a = answer({ root, planId: 'p1', questionId: id, text: 'I will do it myself' });
      assert.equal(a.state, 'answered');
    }
    const built = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(built.state, 'shipped');
    assert.deepEqual(readQuestions(root, 'p1').map((q) => q.id), ['action-first', 'action-second']);
    assert.ok(h.calls.some((c) => c.role === 'builder' && c.task === 't1'));
  });

  await withRepo({ ...s.files, 'plans/p2.md': planWith('not json') }, async (root) => {
    const h = harness([]);
    await assert.rejects(
      carry({ root, planId: 'p2', ...depsOf(h, s.config, []) }),
      /the actions of p2 do not read: the actions block is not JSON/,
    );
    assert.equal(h.calls.length, 0);
    assert.equal(existsSync(join(root, questionsFile('p2'))), false);
  });
});

test('ship waits: a plan whose run is done does not ship while a question is open, and an action a re-plan named is asked then', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/p1.md': planWith(null) }, async (root) => {
    let added = false;
    const h = harness([], (c) => {
      if (!added) {
        added = true;
        // A builder that adds the block to the plan of the work tree, as a re-plan would.
        const file = join(root, '.selfwind', 'work', 'p1', 'plans', 'p1.md');
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, planWith(raw([FIRST])));
      }
      return buildOk(c);
    });
    const lines: string[] = [];
    const before = head(root);
    const first = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(first.state, 'parked');
    if (first.state !== 'parked') return;
    assert.deepEqual(first.questions.map((q) => q.id), ['action-first']);
    assert.equal(head(root), before);
    assert.equal(lines.some((l) => l.startsWith('shipped ')), false);

    const r = answer({ root, planId: 'p1', questionId: 'action-first', text: 'I will do it myself' });
    assert.equal(r.state, 'answered');
    const second = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(second.state, 'shipped');
    assert.notEqual(head(root), before);
  });
});

test('answer scripts: an answer that starts with script writes the action to plans/<id>.actions.json', () => {
  withRepoSync({
    'plans/p1.md': planWith(null),
    [questionsFile('p1')]: JSON.stringify([
      { ...open('action-first'), action: FIRST },
      { ...open('action-second'), action: SECOND },
    ], null, 2),
  }, (root) => {
    const a = answer({ root, planId: 'p1', questionId: 'action-first', text: null, now: () => 5 });
    assert.deepEqual(a, {
      state: 'answered', open: [{ ...open('action-second'), action: SECOND }], action: { id: 'first', scripted: true, steps: stepLines(FIRST) },
    });
    const b = answer({ root, planId: 'p1', questionId: 'action-second', text: 'SCRIPT, go on', now: () => 6 });
    assert.equal(b.state, 'answered');
    if (b.state !== 'answered') return;
    assert.equal(b.action?.scripted, true);
    assert.deepEqual(readActions(root, 'p1'), [FIRST, SECOND]);
    assert.equal(touches(root).length, 2);
  });
});

test('answer lists: any other answer writes no file and gives the steps as a list', () => {
  withRepoSync({
    'plans/p1.md': planWith(null),
    [questionsFile('p1')]: JSON.stringify([{ ...open('action-first'), action: FIRST }, open('plain')], null, 2),
  }, (root) => {
    const a = answer({ root, planId: 'p1', questionId: 'action-first', text: 'I will do it myself', now: () => 5 });
    assert.deepEqual(a, { state: 'answered', open: [open('plain')], action: { id: 'first', scripted: false, steps: stepLines(FIRST) } });
    assert.equal(existsSync(join(root, 'plans', 'p1.actions.json')), false);
    const b = answer({ root, planId: 'p1', questionId: 'plain', text: 'yes', now: () => 6 });
    assert.deepEqual(b, { state: 'answered', open: [] });
    assert.equal('action' in b, false);
  });

  withRepoSync({
    'plans/0001-demo.md': planWith(null),
    'plans/0001-demo.questions.json': JSON.stringify([{ ...open('action-first'), action: FIRST }], null, 2),
  }, (root) => {
    withHome((home) => {
      const r = cliAt(root, home, ['answer', '0001-demo', 'action-first', 'I will do it myself']);
      assert.equal(r.status, 0, r.stderr);
      const lines = r.stdout.split('\n');
      assert.ok(lines.includes('do it yourself, 0001-demo first:'), r.stdout);
      for (const line of stepLines(FIRST)) assert.ok(lines.includes(`  ${line}`), `${line}\n${r.stdout}`);
      assert.equal(existsSync(join(root, 'plans', '0001-demo.actions.json')), false);
    });
  });
});

test('broken file: an answer that cannot write the actions file leaves its question open, logs no touch and exits 1', () => {
  withRepoSync({
    'plans/0001-demo.md': planWith(null),
    'plans/0001-demo.actions.json': 'not json',
    'plans/0001-demo.questions.json': JSON.stringify([{ ...open('action-first'), action: FIRST }], null, 2),
  }, (root) => {
    const questionsBefore = readFileSync(join(root, questionsFile('0001-demo')), 'utf8');
    withHome((home) => {
      const r = cliAt(root, home, ['answer', '0001-demo', 'action-first', '--accept']);
      assert.equal(r.status, 1, r.stderr);
      assert.ok(r.stderr.includes('cannot read plans/0001-demo.actions.json: the actions file is not JSON'), r.stderr);
      assert.equal(readFileSync(join(root, questionsFile('0001-demo')), 'utf8'), questionsBefore);
      assert.equal(readFileSync(join(root, 'plans', '0001-demo.actions.json'), 'utf8'), 'not json');
      assert.equal(touches(root).length, 0);
    });
  });
});

test('action flow: through the entry point an accepted action question becomes a file that selfwind act prints', () => {
  withRepoSync({
    'plans/0001-demo.md': planWith(null),
    'plans/0001-demo.questions.json': JSON.stringify([{ ...open('action-first'), action: FIRST }], null, 2),
  }, (root) => {
    withHome((home) => {
      const r = cliAt(root, home, ['answer', '0001-demo', 'action-first', '--accept']);
      assert.equal(r.status, 0, r.stderr);
      const out = r.stdout.split('\n').filter((l) => l !== '');
      assert.deepEqual(out.slice(0, 3), [
        'answered 0001-demo action-first',
        'scripted 0001-demo first: plans/0001-demo.actions.json',
        'start it yourself: selfwind act 0001-demo first',
      ]);
      assert.equal(out.at(-1), 'ready 0001-demo: selfwind queue carries it on');
      assert.deepEqual(readActions(root, '0001-demo'), [FIRST]);

      const dry = cliAt(root, home, ['act', '0001-demo', 'first', '--dry-run']);
      assert.equal(dry.status, 0, dry.stderr);
      for (const line of stepLines(FIRST)) assert.ok(dry.stdout.includes(line), `${line}\n${dry.stdout}`);
    });
  });
});

// Like withRepo, for the tests that need no session.
function withRepoSync(files: Record<string, string>, body: (root: string) => void): void {
  const root = makeRepo(files);
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
