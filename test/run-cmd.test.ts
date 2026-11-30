import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerQuestion, readQuestions, writeQuestions } from '../src/align.ts';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { runOne } from '../src/cmd/run.ts';
import { runPlan } from '../src/run.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { statusOf } from '../src/status.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const PLAN = 'plans/p1.md';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; attempt: number }
interface Spec { cps: { id: string; status?: 'open' | 'done' }[]; tasks: { id: string; cp: string }[] }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planFor(spec: Spec): string {
  const tasks = spec.tasks.map((t) => ({
    id: t.id, checkpoint: t.cp, title: `Task ${t.id}`, owns: [`src/${t.id}.js`, `test/${t.id}.test.js`], waits: [], why: 'test',
  }));
  const cps = spec.cps.map((c) => ({
    id: c.id, title: `Checkpoint ${c.id}`, delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: c.status ?? 'open', commit: c.status === 'done' ? 'abc1234' : null, evidence: c.status === 'done' ? 'old' : null,
  }));
  const criteria = spec.tasks.map((t) => ({
    id: `${t.id}-run`, task: t.id, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${t.id} returns`, `test/${t.id}.test.js`],
    mutation: spec.cps.find((c) => c.id === t.cp)?.status === 'done'
      ? { file: `src/${t.id}.js`, intent: 'return two', find: 'return 1;', replace: 'return 2;' }
      : { file: `src/${t.id}.js`, intent: 'return two', find: '', replace: '' },
    status: spec.cps.find((c) => c.id === t.cp)?.status === 'done' ? 'passed' : 'failed',
    evidence: spec.cps.find((c) => c.id === t.cp)?.status === 'done' ? 'old' : null,
  }));
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t3-'));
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

async function withHome(body: (home: string) => void): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t3-home-'));
  try {
    body(home);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function ladderCfg(ladder: [string, string][]): Config {
  return { ...defaults(), ladder };
}

const ONE_LEVEL: [string, string][] = [['haiku', 'low']];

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

// The default behaviour of every role: a correct build, a pass, and an empty lead.
function normal(c: Call): SessionResult {
  if (c.role === 'builder') {
    writeBuild(c.cwd, c.task, moduleSource(1));
    return reply(pins(c.task));
  }
  if (c.role === 'reviewer') return reply(verdict(true, []));
  return reply('no plan here');
}

// A build that always fails at the top of the ladder: the lead gives no plan, so the checkpoint parks.
function parking(c: Call): SessionResult {
  if (c.role === 'builder') return reply('boom', { ok: false });
  return normal(c);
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

function cli(root: string, home: string, args: string[]) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  return spawnSync(process.execPath, [CLI, 'run', ...args], { cwd: root, env, encoding: 'utf8', windowsHide: true });
}

// The questions file of a plan p1 that a park leaves with one open question.
const OPEN_FILE = `${JSON.stringify([{
  id: 'park-c1', question: 'Which name?', recommendation: 'Use the short one.', answer: null, asked_at: 1, answered_at: null,
}], null, 2)}\n`;
const OPEN_LINES = 'parked p1 park-c1: Which name?\nrecommendation: Use the short one.\n';

const DONE: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
const ONE_CP: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }] };

test('skip parked: no plan named leaves out a plan with an open question', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP), 'plans/p1.questions.json': OPEN_FILE }, async (root) => {
    await withHome((home) => {
      const r = cli(root, home, []);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, 'nothing to run\n');
      assert.ok(r.stderr.includes('skip plans/p1.md: needs answer'), r.stderr);
      assert.equal(git(root, ['branch', '--list', 'selfwind/p1']).trim(), '');
    });
  });
});

test('named parked: a named plan with an open question is not run', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP), 'plans/p1.questions.json': OPEN_FILE }, async (root) => {
    await withHome((home) => {
      const r = cli(root, home, [PLAN]);
      assert.equal(r.status, 1, r.stderr);
      assert.equal(r.stdout, OPEN_LINES);
      assert.equal(git(root, ['branch', '--list', 'selfwind/p1']).trim(), '');
    });
  });
});

test('park written: a run that parks writes its question', async () => {
  // The question of a park is the one runPlan gives, so take it from a second repo run with the same fake.
  let expected: { question: string; recommendation: string } | null = null;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (other) => {
    const r = await runPlan({ root: other, planFile: PLAN, start: fakeStart([], parking), seats: SEAT, config: ladderCfg(ONE_LEVEL), sleep: async () => {} });
    assert.equal(r.state, 'parked');
    if (r.state === 'parked') expected = { question: r.question, recommendation: r.recommendation };
  });
  assert.ok(expected !== null);
  const want = expected as { question: string; recommendation: string };

  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const code = await runOne({ root, planFile: PLAN, start: fakeStart([], parking), seats: SEAT, config: ladderCfg(ONE_LEVEL), sleep: async () => {} });
    assert.equal(code, 1);
    const qs = readQuestions(root, 'p1');
    assert.equal(qs.length, 1);
    assert.equal(qs[0].id, 'park-c1');
    assert.equal(qs[0].question, want.question);
    assert.equal(qs[0].recommendation, want.recommendation);
    assert.equal(qs[0].answer, null);
    assert.equal(statusOf(root).find((s) => s.id === 'p1')?.state, 'Needs answer');
  });
});

test('park written: an answered question does not stop the run, and the next park is park-c1-2', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const first = await runOne({ root, planFile: PLAN, start: fakeStart([], parking), seats: SEAT, config: ladderCfg(ONE_LEVEL), sleep: async () => {} });
    assert.equal(first, 1);
    const answered = answerQuestion(readQuestions(root, 'p1'), 'park-c1', 'Use the long one.', 2);
    assert.ok(!('error' in answered));
    writeQuestions(root, 'p1', answered.questions);

    const calls: Call[] = [];
    const second = await runOne({ root, planFile: PLAN, start: fakeStart(calls, parking), seats: SEAT, config: ladderCfg(ONE_LEVEL), sleep: async () => {} });
    assert.equal(second, 1);
    assert.ok(calls.some((c) => c.role === 'builder'), 'the answered plan runs');
    const qs = readQuestions(root, 'p1');
    assert.deepEqual(qs.map((q) => q.id), ['park-c1', 'park-c1-2']);
    assert.equal(qs[0].answer, 'Use the long one.');
    assert.equal(qs[1].answer, null);
  });
});

test('a run that ends done returns 0 and writes no questions file', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const code = await runOne({ root, planFile: PLAN, start: fakeStart([], normal), seats: SEAT, config: ladderCfg(ONE_LEVEL), sleep: async () => {} });
    assert.equal(code, 0);
    assert.equal(existsSync(join(root, 'plans', 'p1.questions.json')), false);
  });
});

test('a plan with no open checkpoint gets no skip line', async () => {
  await withRepo({
    [PLAN]: planFor(ONE_CP),
    'plans/p1.questions.json': OPEN_FILE,
    'plans/p2.md': planFor(DONE).replace('Plan p1', 'Plan p2'),
  }, async (root) => {
    await withHome((home) => {
      const r = cli(root, home, []);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, 'nothing to run\n');
      assert.ok(r.stderr.includes('skip plans/p1.md: needs answer'), r.stderr);
      assert.ok(!r.stderr.includes('plans/p2.md'), r.stderr);
    });
  });
});

test('a plan that is not committed exits 1 with the message of runPlan', async () => {
  await withRepo({}, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, PLAN), planFor(ONE_CP));
    await withHome((home) => {
      const r = cli(root, home, [PLAN]);
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes('the plan is not committed: plans/p1.md'), r.stderr);
    });
  });
});

test('a throw in a parallel run is printed with its prefix and counts as exit code 1', async () => {
  // Neither plan is committed, so each run throws at once and no session starts.
  await withRepo({}, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, PLAN), planFor(ONE_CP));
    writeFileSync(join(root, 'plans', 'p2.md'), planFor(ONE_CP).replace('Plan p1', 'Plan p2'));
    await withHome((home) => {
      const r = cli(root, home, []);
      assert.equal(r.status, 1, r.stderr);
      assert.ok(r.stderr.includes('p1 the plan is not committed: plans/p1.md\n'), r.stderr);
      assert.ok(r.stderr.includes('p2 the plan is not committed: plans/p2.md\n'), r.stderr);
    });
  });
});

test('parked questions print in file order, and an answered one is left out', async () => {
  const questions = [
    { id: 'zeta', question: 'First asked?', recommendation: 'Yes.', answer: null, asked_at: 1, answered_at: null },
    { id: 'mid', question: 'Answered?', recommendation: 'No.', answer: 'Done.', asked_at: 1, answered_at: 2 },
    { id: 'alpha', question: 'Second asked?', recommendation: 'Maybe.', answer: null, asked_at: 1, answered_at: null },
  ];
  await withRepo({ [PLAN]: planFor(ONE_CP), 'plans/p1.questions.json': `${JSON.stringify(questions, null, 2)}\n` }, async (root) => {
    await withHome((home) => {
      const r = cli(root, home, [PLAN]);
      assert.equal(r.status, 1, r.stderr);
      assert.equal(r.stdout, 'parked p1 zeta: First asked?\nrecommendation: Yes.\nparked p1 alpha: Second asked?\nrecommendation: Maybe.\n');
    });
  });
});
