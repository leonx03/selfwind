import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import type { ReviewFailed } from '../src/ledger.ts';
import { loadPlan } from '../src/plan.ts';
import { pinsSection, runPlan, skillBody } from '../src/run.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const PLAN = 'plans/p1.md';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_SEATS: Seat[] = [
  { name: 'a', harness: 'claude-code', dir: null },
  { name: 'b', harness: 'claude-code', dir: null },
];
// Built at run time, so the file holds no secret-shaped literal.
const SECRET = ['gh', 'p_', 'a'.repeat(36)].join('');

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; attempt: number }
interface Spec { cps: { id: string; status?: 'open' | 'done'; use?: string[] }[]; tasks: { id: string; cp: string; waits?: string[]; rules?: { rule: string; test: string }[] }[] }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

// True when git can read the object at `rev` (a path of a commit, for example).
function exists(root: string, rev: string): boolean {
  return spawnSync('git', ['cat-file', '-e', rev], { cwd: root, windowsHide: true }).status === 0;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planFor(spec: Spec): string {
  const tasks = spec.tasks.map((t) => ({
    id: t.id, checkpoint: t.cp, title: `Task ${t.id}`, owns: [`src/${t.id}.js`, `test/${t.id}.test.js`], waits: t.waits ?? [], why: 'test',
    ...(t.rules ? { rules: t.rules } : {}),
  }));
  const cps = spec.cps.map((c) => ({
    id: c.id, title: `Checkpoint ${c.id}`, delivers: 'x', use: c.use ?? ['node', '-e', 'process.exit(0)'],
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
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t18-'));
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

function ladderCfg(ladder: [string, string][]): Config {
  return { ...defaults(), ladder };
}

const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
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

function moduleSource(id: string, value: number, extra = ''): string {
  return `export function run() {\n  return ${value};\n}\n${extra}`;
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
    writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
    return reply(pins(c.task));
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

function runOpts(root: string, start: Start, config: Config, seats: Seat[] = SEAT) {
  return { root, planFile: PLAN, start, seats, config, sleep: async () => {}, log: () => {} };
}

const TWO_CPS: Spec = { cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c2' }] };
const ONE_CP: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }] };

test('skillBody drops the front matter of a role skill', () => {
  const body = skillBody('builder');
  assert.ok(body.startsWith('# Builder'));
  assert.ok(!body.includes('name: builder'));
});

test('runPlan refuses a plan id that does not match the pattern before git runs', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    await assert.rejects(runPlan({ ...runOpts(root, fakeStart([], normal), defaults()), planFile: 'plans/Bad_Name.md' }), /invalid plan id/);
  });
});

test('runPlan refuses a path that is not a plan file', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    await assert.rejects(runPlan({ ...runOpts(root, fakeStart([], normal), defaults()), planFile: '../p1.md' }), /not a plan file/);
  });
});

test('runPlan says when the plan is not committed', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans', 'p2.md'), planFor(ONE_CP));
    await assert.rejects(runPlan({ ...runOpts(root, fakeStart([], normal), defaults()), planFile: 'plans/p2.md' }), /the plan is not committed: plans\/p2.md/);
  });
});

test('runPlan throws the errors of a plan that does not read', async () => {
  await withRepo({ [PLAN]: 'not a plan\n' }, async (root) => {
    await assert.rejects(runPlan(runOpts(root, fakeStart([], normal), defaults())), /sections must be/);
  });
});

test('runPlan throws the errors of a config that does not read', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP), 'selfwind.config.json': '{"ladder": 3}' }, async (root) => {
    await assert.rejects(runPlan({ root, planFile: PLAN, seats: SEAT, sleep: async () => {} }), /ladder must be/);
  });
});

test('runPlan returns done at once when every checkpoint is done', async () => {
  const spec: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), defaults()));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.length, 0);
  });
});

test('resume: a killed run continues at the first open checkpoint', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const calls: Call[] = [];
    // A driver that starts at the first checkpoint again builds t1 a second time, and this fails at once.
    const builtTwice = (c: Call): boolean => c.role === 'builder' && c.task === 't1'
      && calls.filter((x) => x.role === 'builder' && x.task === 't1').length > 1;
    const killed = fakeStart(calls, (c) => {
      if (builtTwice(c)) throw new Error('t1 built twice');
      if (c.task === 't2') throw new Error('killed');
      return normal(c);
    });
    await assert.rejects(runPlan(runOpts(root, killed, ladderCfg(TWO_LEVELS))), /killed/);
    const again = fakeStart(calls, (c) => {
      if (builtTwice(c)) throw new Error('t1 built twice');
      return normal(c);
    });
    const r = await runPlan(runOpts(root, again, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'builder' && c.task === 't1').length, 1);
    assert.equal(calls.filter((c) => c.role === 'builder' && c.task === 't2').length, 2);
  });
});

test('secret refused: a finding refuses the task and no commit holds the secret', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        writeBuild(c.cwd, c.task, moduleSource(c.task, 1, `const key = "${SECRET}";\n`));
        return reply(pins(c.task));
      }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.equal(builds[1].model, 'sonnet');
    assert.ok(builds[1].prompt.includes('## Last attempt'));
    assert.ok(builds[1].prompt.includes('github-token'));
    assert.ok(!git(root, ['log', '-p', 'selfwind/p1']).includes(SECRET));
  });
});

test('done after proof: a failed review sends the task back, and the checkpoint is done only after use', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    let statusAtSecondReview = '';
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer') {
        if (c.attempt === 0) return reply(verdict(false, ['t1: the function is wrong']));
        const text = readFileSync(join(c.cwd, PLAN), 'utf8');
        statusAtSecondReview = loadPlan(text).plan?.checkpoints[0].status ?? '';
        return reply(verdict(true, []));
      }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(statusAtSecondReview, 'open');

    const builds = calls.filter((c) => c.role === 'builder');
    assert.deepEqual(builds.map((c) => c.model), ['haiku', 'sonnet']);

    const text = git(root, ['show', `selfwind/p1:${PLAN}`]);
    const { plan, errors } = loadPlan(text);
    assert.deepEqual(errors, []);
    const cp = plan?.checkpoints[0];
    assert.equal(cp?.status, 'done');
    assert.ok(cp?.commit);
    const isOnBranch = spawnSync('git', ['merge-base', '--is-ancestor', cp.commit as string, 'selfwind/p1'], { cwd: root });
    assert.equal(isOnBranch.status, 0);
    assert.match(cp?.evidence ?? '', /1 of 1 criteria proved\. Tokens 72, wall clock \d+ s, human touches 0\. Levels: t1 sonnet\/high, reviewer sonnet\/high\.$/);
  });
});

test('seat rotation: a limited reply moves the task to another seat and writes a limit line', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const seats: Seat[] = [
      { name: 'a', harness: 'claude-code', dir: null },
      { name: 'b', harness: 'claude-code', dir: null },
    ];
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        return reply('You\'ve hit your session limit', { ok: false, limited: true });
      }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS), seats));
    assert.deepEqual(r, { state: 'done' });
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.notEqual(builds[1].seat, builds[0].seat);
    assert.equal(builds[1].model, 'haiku');
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.ok(limits.some((e) => e.kind === 'limit' && e.seat === builds[0].seat));
  });
});

test('a failed proof steps the task up one level with the proof output as its note', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        writeBuild(c.cwd, c.task, moduleSource(c.task, 3));
        return reply(pins(c.task));
      }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds[1].model, 'sonnet');
    assert.ok(builds[1].prompt.includes('## Last attempt'));
    assert.ok(builds[1].prompt.includes('not proved: t1-run'));
    assert.ok(builds[1].prompt.includes('FAIL t1-run'));
  });
});

const RULED: Spec = { ...ONE_CP, tasks: [{ id: 't1', cp: 'c1', rules: [{ rule: 't1 keeps its rule', test: 't1 holds its rule' }] }] };

// A build whose test file also holds the named test of the rule.
function holds(c: Call): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
  writeFileSync(join(c.cwd, 'test', `${c.task}.test.js`), testSource(c.task) + `\ntest('t1 holds its rule', () => {});\n`);
  return reply(pins(c.task));
}

test('rules run back: a build whose named test is missing goes back to the builder before any review, with the rule named in its note', async () => {
  await withRepo({ [PLAN]: planFor(RULED) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'builder' && c.attempt === 1 ? holds(c) : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const firstReview = calls.findIndex((c) => c.role === 'reviewer');
    const secondBuild = calls.findIndex((c) => c.role === 'builder' && c.attempt === 1);
    assert.ok(secondBuild >= 0 && (firstReview < 0 || secondBuild < firstReview));
    assert.ok(calls[secondBuild].prompt.includes('rule not held: t1 keeps its rule (test "t1 holds its rule")'));
  });
});

test('rules run both: a build that fails a criterion and misses a named test goes back once with both notes', async () => {
  await withRepo({ [PLAN]: planFor(RULED) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        writeBuild(c.cwd, c.task, moduleSource(c.task, 2));
        return reply(pins(c.task));
      }
      if (c.role === 'builder' && c.attempt === 1) return holds(c);
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const firstReview = calls.findIndex((c) => c.role === 'reviewer');
    const secondBuild = calls.findIndex((c) => c.role === 'builder' && c.attempt === 1);
    assert.ok(secondBuild >= 0 && (firstReview < 0 || secondBuild < firstReview));
    const buildsBeforeReview = calls.slice(0, firstReview < 0 ? calls.length : firstReview).filter((c) => c.role === 'builder' && c.task === 't1');
    assert.equal(buildsBeforeReview.length, 2);
    const prompt = calls[secondBuild].prompt;
    assert.ok(prompt.includes('not proved: t1-run'));
    assert.ok(prompt.includes('rule not held: t1 keeps its rule (test "t1 holds its rule")'));
  });
});

test('a task that fails at the top of the ladder is re-planned, and a lead with no plan parks the checkpoint', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder') return reply('boom', { ok: false });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(r.checkpoint, 'c1');
    assert.deepEqual(r.tasks, ['t1']);
    assert.ok(calls.some((c) => c.role === 'lead'));
  });
});

test('a use command that fails sends every task of the checkpoint back, then parks at the top', async () => {
  const spec: Spec = { cps: [{ id: 'c1', use: ['node', '-e', 'process.exit(1)'] }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(ONE_LEVEL)));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.deepEqual(r.tasks, ['t1']);
    assert.equal(calls.filter((c) => c.role === 'reviewer').length, 1);
  });
});

test('selfwind run exits 2 on a missing file and prints done for a finished plan', async () => {
  const spec: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const home = mkdtempSync(join(tmpdir(), 'selfwind-t18-home-'));
    try {
      const env = { ...process.env, HOME: home, USERPROFILE: home };
      const missing = spawnSync(process.execPath, [CLI, 'run', 'plans/missing.md'], { cwd: root, env, encoding: 'utf8' });
      assert.equal(missing.status, 2);
      assert.match(missing.stderr, /cannot read plans\/missing\.md/);
      const done = spawnSync(process.execPath, [CLI, 'run', 'plans\\p1.md'], { cwd: root, env, encoding: 'utf8' });
      assert.equal(done.status, 0);
      assert.equal(done.stdout.trim(), 'done p1');
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('selfwind run with no plan to run prints nothing to run', async () => {
  const spec: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const home = mkdtempSync(join(tmpdir(), 'selfwind-t18-home-'));
    try {
      const env = { ...process.env, HOME: home, USERPROFILE: home };
      const r = spawnSync(process.execPath, [CLI, 'run'], { cwd: root, env, encoding: 'utf8' });
      assert.equal(r.status, 0);
      assert.equal(r.stdout.trim(), 'nothing to run');
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('selfwind run with no plan argument skips a plan with a rule error and says why', async () => {
  const spec: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
  const bad = 'not a plan\n';
  await withRepo({ [PLAN]: planFor(spec), 'plans/bad.md': bad }, async (root) => {
    const home = mkdtempSync(join(tmpdir(), 'selfwind-t18-home-'));
    try {
      const env = { ...process.env, HOME: home, USERPROFILE: home };
      const r = spawnSync(process.execPath, [CLI, 'run'], { cwd: root, env, encoding: 'utf8' });
      assert.equal(r.status, 0);
      assert.equal(r.stdout.trim(), 'nothing to run');
      assert.ok(r.stderr.includes(`skip plans/bad.md: ${loadPlan(bad).errors[0]}`), r.stderr);
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('a re-plan that the lead gives is accepted, and the checkpoint starts again from it', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('boom', { ok: false });
      if (c.role === 'lead') return reply(newPlan);
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    const lead = calls.find((c) => c.role === 'lead');
    assert.ok(lead?.prompt.includes('# Re-plan brief'));
    assert.ok(lead?.prompt.includes('the build session ended with error'));
    assert.ok(git(root, ['log', '--format=%s', 'selfwind/p1']).includes('selfwind: p1 c1 re-plan'));
    assert.ok(git(root, ['show', `selfwind/p1:${PLAN}`]).includes('Test goal, re-planned.'));
  });
});

const USE_FAILS = ['node', '-e', 'console.log("use-out-7"); process.exit(1)'];
const USE_PASSES = ['node', '-e', 'process.exit(0)'];

test("use replan run: a checkpoint whose use command fails gets one lead session and no builder session before its next build, and the lead's prompt holds the use output", async () => {
  const failing: Spec = { cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] };
  const fixed = planFor({ ...failing, cps: [{ id: 'c1', use: USE_PASSES }] });
  await withRepo({ [PLAN]: planFor(failing) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(fixed) : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const roles = calls.map((c) => c.role);
    assert.deepEqual(roles.slice(0, 3), ['builder', 'reviewer', 'lead']);
    assert.equal(roles.filter((x) => x === 'lead').length, 1);
    assert.equal(roles[3], 'builder');
    const lead = calls.find((c) => c.role === 'lead');
    assert.ok(lead !== undefined);
    const at = lead.prompt.indexOf("## The use command's output");
    assert.ok(at >= 0);
    assert.ok(lead.prompt.slice(at).includes('use-out-7'));
  });
});

test('use climbs run: after a re-plan a failing use command climbs the builder ladder, gets one more re-plan at the top, and parks after that with no third lead session', async () => {
  const spec: Spec = { cps: [{ id: 'c1', use: ['node', '-e', 'console.log("use-out-" + Math.random()); process.exit(1)'] }], tasks: [{ id: 't1', cp: 'c1' }] };
  const kept = planFor(spec).replace('Test goal.', 'Test goal, re-planned.');
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(kept) : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.deepEqual(r.tasks, ['t1']);
    assert.equal(calls.filter((c) => c.role === 'lead').length, 2);
    const lead = calls.findIndex((c) => c.role === 'lead');
    const after = calls.slice(lead + 1).filter((c) => c.role === 'builder').map((c) => c.model);
    assert.deepEqual(after, ['haiku', 'sonnet', 'haiku', 'sonnet']);
  });
});

test('second re-plan run: after an accepted re-plan a task that fails at the top again gets a second lead session with the advice in its prompt, and the checkpoint is done when that re-plan works', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'lead') {
        const n = calls.filter((x) => x.role === 'lead').length;
        return reply(planFor(ONE_CP).replace('Test goal.', `Test goal, re-planned ${n}.`));
      }
      if (c.role === 'builder' && c.attempt < 2) return reply('boom', { ok: false });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    const leads = calls.filter((c) => c.role === 'lead');
    assert.equal(leads.length, 2);
    assert.ok(!leads[0].prompt.includes('again after a re-plan'));
    assert.ok(leads[1].prompt.includes('failed at the top of the ladder again after a re-plan'));
    assert.ok(leads[1].prompt.includes('Re-plan t1 with smaller slices, or correct the criterion if the proof is wrong.'));
  });
});

function principleLines(root: string): { at: number; plan: string; role: string; name: string; change: string }[] {
  return read(ledgerFile(root)).flatMap((e) => (e.kind === 'principle'
    ? [{ at: e.at, plan: e.plan, role: e.role, name: e.name, change: e.change }] : []));
}

test('principles run: the reply of a builder and the verdict of a reviewer that name principles each write one principle line per name under their role', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder') {
        writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
        return reply(json({
          pins: [{ id: `${c.task}-run`, find: 'return 1;', replace: 'return 2;' }], skipped: [],
          principles: [{ name: 'fix-root-causes', change: 'Fixed the return value at its source.' }],
        }));
      }
      if (c.role === 'reviewer') {
        return reply(json({
          verdict: 'pass', reasons: [], principles: [{ name: 'prove-it-works', change: 'Ran the test of t1.' }],
        }));
      }
      return reply('no plan here');
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL))), { state: 'done' });
    const entries = read(ledgerFile(root));
    const builderAt = entries.find((e) => e.kind === 'session' && e.role === 'builder')?.at;
    const reviewerAt = entries.find((e) => e.kind === 'session' && e.role === 'reviewer')?.at;
    assert.deepEqual(principleLines(root), [
      { at: builderAt, plan: 'p1', role: 'builder', name: 'fix-root-causes', change: 'Fixed the return value at its source.' },
      { at: reviewerAt, plan: 'p1', role: 'reviewer', name: 'prove-it-works', change: 'Ran the test of t1.' },
    ]);
  });
});

test('principles run lead: a re-plan whose reply ends with a principles block writes one principle line per name under the role lead', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
    const block = `${FENCE}principles\n${JSON.stringify([{ name: 'subtract-before-you-add', change: 'Dropped the extra task.' }])}\n${FENCE}`;
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('boom', { ok: false });
      if (c.role === 'lead') return reply(`${newPlan}\n${block}`);
      return normal(c);
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL))), { state: 'done' });
    const lead = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'lead');
    assert.deepEqual(principleLines(root), [
      { at: lead?.at, plan: 'p1', role: 'lead', name: 'subtract-before-you-add', change: 'Dropped the extra task.' },
    ]);
    assert.ok(!git(root, ['show', `selfwind/p1:${PLAN}`]).includes(`${FENCE}principles`));
  });
});

test('principles not ok: a session that is not ok writes no principle line', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        return reply(json({ pins: [], skipped: [], principles: [{ name: 'never-weaken-a-test', change: 'Did not finish.' }] }), { ok: false });
      }
      if (c.role === 'lead') return reply(planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.'));
      return normal(c);
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL))), { state: 'done' });
    assert.deepEqual(principleLines(root), []);
  });
});

test('every seat limited: the driver sleeps until the reset and builds again on that seat', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    let clock = 1000000;
    const sleeps: number[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('limited', { ok: false, limited: true, resetAt: clock + 5000 });
      return normal(c);
    });
    const opts = {
      ...runOpts(root, start, ladderCfg(TWO_LEVELS)),
      now: () => clock,
      sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    };
    const r = await runPlan(opts);
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(sleeps, [5000]);
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.equal(builds[1].seat, builds[0].seat);
  });
});

test('a limited review runs again on another seat, and the task is built once', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.attempt === 0) return reply('limited', { ok: false, limited: true });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, defaults(), TWO_SEATS));
    assert.deepEqual(r, { state: 'done' });
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.equal(reviews.length, 2);
    assert.notEqual(reviews[1].seat, reviews[0].seat);
    assert.equal(calls.filter((c) => c.role === 'builder').length, 1);
  });
});

test('a task that waits for another starts after it is promoted and finds its files', async () => {
  const spec: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1', waits: ['t1'] }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const logs: string[] = [];
    let sawT1 = false;
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.task === 't2') sawT1 = existsSync(join(c.cwd, 'src', 't1.js'));
      return normal(c);
    });
    const r = await runPlan({ ...runOpts(root, start, defaults()), log: (line: string) => { logs.push(line); } });
    assert.deepEqual(r, { state: 'done' });
    assert.ok(sawT1);
    const promotedAt = logs.indexOf('c1 promote t1');
    const startedAt = logs.indexOf('c1 start-tasks t2');
    assert.ok(promotedAt >= 0 && startedAt > promotedAt);
  });
});

test('two tasks that do not wait start in one move, on two seats, before either is promoted', async () => {
  const spec: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const r = await runPlan({ ...runOpts(root, fakeStart(calls, normal), defaults(), TWO_SEATS), log: (line: string) => { logs.push(line); } });
    assert.deepEqual(r, { state: 'done' });
    assert.ok(logs.includes('c1 start-tasks t1 t2'));
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.notEqual(builds[0].seat, builds[1].seat);
  });
});

test('the reviewer reads the diff of the task files and no diff of the plan file', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), defaults()));
    assert.deepEqual(r, { state: 'done' });
    const prompt = calls.find((c) => c.role === 'reviewer')?.prompt ?? '';
    assert.ok(prompt.split('\n').includes('diff --git a/src/t1.js b/src/t1.js'));
    assert.ok(!prompt.split('\n').some((line) => line.startsWith(`diff --git a/${PLAN}`)));
  });
});

test('after a failed review the second work commit of the task holds its criterion as failed', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.attempt === 0) return reply(verdict(false, ['t1: the function is wrong']));
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const commits = git(root, ['log', '--reverse', '--format=%H%x09%s', 'selfwind/p1']).trim().split('\n')
      .map((line) => line.split('\t'))
      .filter(([, subject]) => subject === 'selfwind: p1 t1');
    assert.equal(commits.length, 2);
    const { plan } = loadPlan(git(root, ['show', `${commits[1][0]}:${PLAN}`]));
    assert.equal(plan?.criteria[0].status, 'failed');
  });
});

test('a file outside the owned files and a change to the plan in the scratch do not reach the branch', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role !== 'builder') return normal(c);
      writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
      writeFileSync(join(c.cwd, 'src', 'other.js'), 'export const other = 1;\n');
      const planPath = join(c.cwd, PLAN);
      writeFileSync(planPath, readFileSync(planPath, 'utf8').replace('Test goal.', 'Changed by the builder.'));
      return reply(pins(c.task));
    });
    const r = await runPlan(runOpts(root, start, defaults()));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'builder').length, 1);
    assert.equal(exists(root, 'selfwind/p1:src/other.js'), false);
    const onBranch = git(root, ['show', `selfwind/p1:${PLAN}`]);
    assert.ok(onBranch.includes('Test goal.'));
    assert.ok(!onBranch.includes('Changed by the builder.'));
  });
});

const TWO_TASKS: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1' }] };

function buildsOf(calls: Call[], task: string): Call[] {
  return calls.filter((c) => c.role === 'builder' && c.task === task);
}

function worktreeLines(root: string): number {
  return git(root, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).length;
}

// Two tasks on two levels; the first review gives `first`, every later session is normal.
async function reviewFirstGives(first: SessionResult): Promise<Call[]> {
  const calls: Call[] = [];
  await withRepo({ [PLAN]: planFor(TWO_TASKS) }, async (root) => {
    const start = fakeStart(calls, (c) => (c.role === 'reviewer' && c.attempt === 0 ? first : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
  });
  return calls;
}

test('a review that names a criterion sends back only the task of that criterion', async () => {
  const calls = await reviewFirstGives(reply(verdict(false, ['t2-run: wrong'])));
  assert.equal(buildsOf(calls, 't1').length, 1);
  assert.equal(buildsOf(calls, 't2').length, 2);
});

test('a review that names no task sends back every task of the checkpoint', async () => {
  const calls = await reviewFirstGives(reply(verdict(false, ['something is wrong'])));
  assert.equal(buildsOf(calls, 't1').length, 2);
  assert.equal(buildsOf(calls, 't2').length, 2);
});

test('a review session that is not ok sends back every task, with its reason in the prompt', async () => {
  const calls = await reviewFirstGives(reply('boom', { ok: false }));
  for (const task of ['t1', 't2']) {
    const builds = buildsOf(calls, task);
    assert.equal(builds.length, 2);
    assert.ok(builds[1].prompt.includes('the review session ended with error'));
  }
});

test('a review that names a task sends back only that task', async () => {
  const calls = await reviewFirstGives(reply(verdict(false, ['t2: wrong'])));
  assert.equal(buildsOf(calls, 't1').length, 1);
  assert.equal(buildsOf(calls, 't2').length, 2);
});

test('failed review writes one review line with the plan, the checkpoint and the reasons; a passed review writes none', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart([], (c) => {
      if (c.role === 'reviewer') {
        if (c.attempt === 0) return reply(verdict(false, ['t1: the function is wrong', 'second reason']));
        return reply(verdict(true, []));
      }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const lines = read(ledgerFile(root)).filter((e): e is ReviewFailed => e.kind === 'review');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].plan, 'p1');
    assert.equal(lines[0].checkpoint, 'c1');
    assert.equal(lines[0].reasons, 't1: the function is wrong\nsecond reason');
  });
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const r = await runPlan(runOpts(root, fakeStart([], normal), defaults()));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'review').length, 0);
  });
});

test('failed review of a session that timed out or errored writes a line with its synthetic reason', async () => {
  const ends: [SessionResult, string][] = [
    [reply('', { ok: false, timedOut: true }), 'the review session ended with timeout'],
    [reply('boom', { ok: false }), 'the review session ended with error'],
  ];
  for (const [first, reason] of ends) {
    await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
      const start = fakeStart([], (c) => (c.role === 'reviewer' && c.attempt === 0 ? first : normal(c)));
      const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
      assert.deepEqual(r, { state: 'done' });
      const lines = read(ledgerFile(root)).filter((e): e is ReviewFailed => e.kind === 'review');
      assert.equal(lines.length, 1);
      assert.equal(lines[0].plan, 'p1');
      assert.equal(lines[0].checkpoint, 'c1');
      assert.equal(lines[0].reasons, reason);
    });
  }
});

test('a limited review is not a failed review and writes no review line', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.attempt === 0) return reply('limited', { ok: false, limited: true });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS), TWO_SEATS));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'reviewer').length, 2);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'review').length, 0);
  });
});

test('the review of a second checkpoint holds the diff of its own task only', async () => {
  const calls: Call[] = [];
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
  });
  const reviews = calls.filter((c) => c.role === 'reviewer');
  assert.equal(reviews.length, 2);
  const lines = reviews[1].prompt.split('\n');
  assert.ok(lines.includes('diff --git a/src/t2.js b/src/t2.js'));
  assert.ok(!lines.some((line) => line.startsWith('diff --git a/src/t1.js')));
});

test('a re-plan the first lead does not accept goes up the ladder, and the next lead accepts', async () => {
  const calls: Call[] = [];
  const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
  let replanned = false;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead' && c.model === 'sonnet') { replanned = true; return reply(newPlan); }
      if (c.role === 'lead') return reply('no plan here');
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
  });
  assert.deepEqual(calls.filter((c) => c.role === 'lead').map((c) => c.model), ['haiku', 'sonnet']);
});

test('a limited lead is called again at the same level on another seat', async () => {
  const calls: Call[] = [];
  const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
  let replanned = false;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead' && c.attempt === 0) return reply('limited', { ok: false, limited: true });
      if (c.role === 'lead') { replanned = true; return reply(newPlan); }
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL), TWO_SEATS));
    assert.deepEqual(r, { state: 'done' });
  });
  const leads = calls.filter((c) => c.role === 'lead');
  assert.equal(leads.length, 2);
  assert.deepEqual(leads.map((c) => c.model), ['haiku', 'haiku']);
  assert.notEqual(leads[1].seat, leads[0].seat);
});

test('a review with every seat limited sleeps until the reset and reviews again', async () => {
  const calls: Call[] = [];
  let clock = 1000000;
  const sleeps: number[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => {
      if (c.role === 'reviewer' && c.attempt === 0) return reply('limited', { ok: false, limited: true, resetAt: clock + 5000 });
      return normal(c);
    });
    const opts = {
      ...runOpts(root, start, ladderCfg(TWO_LEVELS)),
      now: () => clock,
      sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    };
    const r = await runPlan(opts);
    assert.deepEqual(r, { state: 'done' });
  });
  assert.deepEqual(sleeps, [5000]);
  const reviews = calls.filter((c) => c.role === 'reviewer');
  assert.equal(reviews.length, 2);
  assert.equal(reviews[1].seat, reviews[0].seat);
  assert.equal(buildsOf(calls, 't1').length, 1);
});

test('a park leaves no scratch directory behind', async () => {
  let scratchLeft = true;
  let worktrees = -1;
  await withRepo({ [PLAN]: planFor(TWO_TASKS) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.task === 't1') return reply('boom', { ok: false });
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.equal(r.state, 'parked');
    scratchLeft = existsSync(join(root, '.selfwind', 'scratch', 'p1-t2'));
    worktrees = worktreeLines(root);
  });
  assert.equal(scratchLeft, false);
  assert.equal(worktrees, 2);
});

test('an accepted re-plan leaves no scratch behind when the checkpoint starts again', async () => {
  const newPlan = planFor(TWO_TASKS).replace('Test goal.', 'Test goal, re-planned.');
  let replanned = false;
  let starts = 0;
  let scratchAtRestart: boolean | null = null;
  await withRepo({ [PLAN]: planFor(TWO_TASKS) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.task === 't1' && !replanned) return reply('boom', { ok: false });
      if (c.role === 'lead') { replanned = true; return reply(newPlan); }
      return normal(c);
    });
    const opts = {
      ...runOpts(root, start, ladderCfg(ONE_LEVEL)),
      log: (line: string) => {
        if (line === 'c1 start-tasks t1 t2' && ++starts === 2) {
          scratchAtRestart = existsSync(join(root, '.selfwind', 'scratch', 'p1-t2'));
        }
      },
    };
    const r = await runPlan(opts);
    assert.deepEqual(r, { state: 'done' });
  });
  assert.equal(starts, 2);
  assert.equal(scratchAtRestart, false);
});

const RESTORE_NEXT: Spec = { cps: [{ id: 'c1' }], tasks: [{ id: 't2', cp: 'c1' }] };
const LATER: Spec = { cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1' }, { id: 't3', cp: 'c2' }] };
const LATER_NEXT: Spec = { cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't2', cp: 'c1' }, { id: 't1', cp: 'c2' }, { id: 't3', cp: 'c2' }] };

// Runs a checkpoint whose first round builds the tasks of firstBuilds, fails its review on t1, and re-plans to next. Returns the re-plan commit.
async function replanCommit(root: string, next: Spec, firstBuilds: Record<string, string>): Promise<string> {
  let replanned = false;
  const start = fakeStart([], (c) => {
    const source = firstBuilds[c.task];
    if (c.role === 'builder' && !replanned && source !== undefined) {
      writeBuild(c.cwd, c.task, source);
      return reply(pins(c.task));
    }
    if (c.role === 'reviewer' && !replanned) return reply(verdict(false, ['t1: wrong scope']));
    if (c.role === 'lead') { replanned = true; return reply(planFor(next)); }
    return normal(c);
  });
  const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
  assert.deepEqual(r, { state: 'done' });
  const line = git(root, ['log', '--format=%H %s', 'selfwind/p1']).split('\n')
    .find((l) => l.endsWith(' selfwind: p1 c1 re-plan'));
  assert.ok(line, 'the re-plan commit is on the plan branch');
  return line.split(' ')[0];
}

test('re-plan restore: a file that the first round changed and no task of the new plan owns has its content from the checkpoint start in the re-plan commit', async () => {
  await withRepo({ [PLAN]: planFor(TWO_TASKS), 'src/t1.js': moduleSource('t1', 0) }, async (root) => {
    const sha = await replanCommit(root, RESTORE_NEXT, { t2: moduleSource('t2', 1, '// first round\n') });
    assert.equal(git(root, ['show', `${sha}:src/t1.js`]), moduleSource('t1', 0));
    assert.equal(exists(root, `${sha}:test/t1.test.js`), false);
  });
});

test('re-plan keep: a file that the first round changed and a task of the new plan owns keeps its change in the re-plan commit', async () => {
  await withRepo({ [PLAN]: planFor(TWO_TASKS), 'src/t1.js': moduleSource('t1', 0) }, async (root) => {
    const sha = await replanCommit(root, RESTORE_NEXT, { t2: moduleSource('t2', 1, '// first round\n') });
    assert.ok(git(root, ['show', `${sha}:src/t2.js`]).includes('// first round'));
  });
});

test('re-plan keep later: a file that the first round changed and a task of a later checkpoint of the new plan owns keeps its change in the re-plan commit', async () => {
  await withRepo({ [PLAN]: planFor(LATER), 'src/t1.js': moduleSource('t1', 0) }, async (root) => {
    const sha = await replanCommit(root, LATER_NEXT, { t1: moduleSource('t1', 1, '// first round\n') });
    assert.ok(git(root, ['show', `${sha}:src/t1.js`]).includes('// first round'));
  });
});

function firstLead(calls: Call[], plan: string): string {
  return calls.filter((x) => x.role === "lead").length === 1 ? plan : "no plan here";
}

const ANSWER = { question: 'Which way?', answer: 'Take the short path.' };

test('answer first: a run with an answer asks the lead before any build', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(ONE_CP))) : normal(c)));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), answered: ANSWER, log: (l) => logs.push(l) });
    assert.deepEqual(r, { state: 'done' });
    const first = calls[0];
    assert.equal(first.role, 'lead');
    assert.ok(first.prompt.includes('# Re-plan brief'));
    assert.ok(first.prompt.includes("## The owner's answer"));
    assert.ok(first.prompt.includes('Question: Which way?'));
    assert.ok(first.prompt.includes('Answer: Take the short path.'));
    assert.ok(calls.some((c) => c.role === 'builder'));
    assert.ok(logs.includes('c1 re-plan answer'));
    assert.ok(git(root, ['log', '--format=%s', 'selfwind/p1']).includes('selfwind: p1 c1 re-plan'));
  });
});

test('answer note: with no accepted re-plan the builders get the answer', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply('no plan here') : normal(c)));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(TWO_LEVELS)), answered: ANSWER });
    assert.deepEqual(r, { state: 'done' });
    const build = calls.find((c) => c.role === 'builder');
    assert.ok(build?.prompt.includes('## Last attempt'));
    assert.ok(build?.prompt.includes('the owner answered: Take the short path.'));
  });
});

test('answer once: a second checkpoint gets no re-plan', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(TWO_CPS))) : normal(c)));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), answered: ANSWER });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
    const second = calls.find((c) => c.role === 'builder' && c.task === 't2');
    assert.ok(second !== undefined);
    assert.ok(!second.prompt.includes('## Last attempt'));
  });
});

test('answer spent: tasks that fail at the top after the re-plan of the answer get one more re-plan and then park', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(ONE_CP))) : reply('boom', { ok: false })));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), answered: ANSWER });
    assert.equal(r.state, 'parked');
    assert.equal(calls.filter((c) => c.role === 'lead').length, 2);
  });
});

test('no answer: a run without one starts with a build', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), defaults()));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls[0].role, 'builder');
  });
});

test('a finished plan ignores the answer', async () => {
  const spec: Spec = { cps: [{ id: 'c1', status: 'done' }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan({ ...runOpts(root, fakeStart(calls, normal), defaults()), answered: ANSWER });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.length, 0);
  });
});

test('pins command: a builder is told the pins command of the Selfwind that runs, for the plan file and the task of its run', async () => {
  const bin = join(ROOT, 'bin', 'selfwind.ts').replace(/\\/g, '/');
  const sectionFor = (file: string, id: string) => [
    '## Pins command', '',
    'Write your pins to `.selfwind/pins.json` and run this once, from your working directory:', '',
    FENCE, `node "${bin}" pins ${file} ${id} .selfwind/pins.json`, FENCE, '',
  ].join('\n');
  assert.equal(pinsSection(PLAN, 't1'), sectionFor(PLAN, 't1'));
  assert.equal(pinsSection('plans/p7.md', 't7'), sectionFor('plans/p7.md', 't7'));
  assert.equal(bin.includes('\\'), false);
  const PLAN7 = 'plans/p7.md';
  const ONE_T7 = planFor(ONE_CP).replaceAll('t1', 't7');
  await withRepo({ [PLAN7]: ONE_T7 }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'builder' && c.attempt === 0 ? reply('boom', { ok: false }) : normal(c)));
    assert.deepEqual(await runPlan({ ...runOpts(root, start, ladderCfg(TWO_LEVELS)), planFile: PLAN7 }), { state: 'done' });
    const section = sectionFor(PLAN7, 't7');
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.ok(builds[0].prompt.endsWith(`\n${FENCE}\n\n${section}`), builds[0].prompt.slice(-400));
    assert.ok(builds[1].prompt.includes(`\n${FENCE}\n\n${section}\n## Last attempt\n\n`), builds[1].prompt.slice(-600));
    const others = calls.filter((c) => c.role !== 'builder');
    assert.ok(others.length > 0);
    assert.equal(others.some((c) => c.prompt.includes('## Pins command')), false);
  });
});

test('turns recorded: a session that gives its turns has them in its ledger line, and one that gives none has no such field', async () => {
  const sessionsOf = (root: string) => read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
    const start = fakeStart([], (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('boom', { ok: false, turns: null });
      if (c.role === 'lead') return reply(newPlan, { turns: 3 });
      if (c.role === 'builder') return { ...normal(c), turns: 7 };
      return { ...normal(c), turns: 0 };
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL))), { state: 'done' });
    assert.deepEqual(sessionsOf(root).map((e) => `${e.role} ${'turns' in e ? e.turns : 'none'}`), ['builder none', 'lead 3', 'builder 7', 'reviewer 0']);
  });
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    assert.deepEqual(await runPlan(runOpts(root, fakeStart([], normal), defaults())), { state: 'done' });
    assert.deepEqual(sessionsOf(root).map((e) => `${e.role} ${'turns' in e ? e.turns : 'none'}`), ['builder none', 'reviewer none']);
  });
});

test('model time recorded: a session that gives its model time has api_ms in its ledger line, and one that gives none has no such field', async () => {
  const sessionsOf = (root: string) => read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart([], (c) => (c.role === 'builder' ? { ...normal(c), apiMs: 4200 } : { ...normal(c), apiMs: null }));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults())), { state: 'done' });
    assert.deepEqual(sessionsOf(root).map((e) => `${e.role} ${'api_ms' in e ? e.api_ms : 'none'}`), ['builder 4200', 'reviewer none']);
  });
});

const stepsOf = (root: string) => read(ledgerFile(root)).flatMap((e) => (e.kind === 'step' ? [e] : []));

test('step lines: a checkpoint that passes writes a prove step line and a use step line with its plan, its checkpoint, a start time, a wall clock and outcome ok', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    assert.deepEqual(await runPlan(runOpts(root, fakeStart([], normal), defaults())), { state: 'done' });
    const steps = stepsOf(root);
    assert.deepEqual(steps.map((s) => s.step).sort(), ['prove', 'use']);
    for (const s of steps) {
      assert.equal(s.plan, 'p1');
      assert.equal(s.checkpoint, 'c1');
      assert.equal(typeof s.at, 'number');
      assert.ok(typeof s.wall_ms === 'number' && s.wall_ms >= 0);
      assert.equal(s.outcome, 'ok');
    }
  });
});

test('step lines failed: a use command that fails writes a use step line with outcome failed', async () => {
  const spec: Spec = { cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] };
  const kept = planFor(spec).replace('Test goal.', 'Test goal, re-planned.');
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const start = fakeStart([], (c) => (c.role === 'lead' ? reply(kept) : normal(c)));
    await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    const uses = stepsOf(root).filter((s) => s.step === 'use');
    assert.ok(uses.length > 0);
    assert.ok(uses.every((s) => s.outcome === 'failed'));
  });
});

test('step lines prove failed: a proof that fails writes a prove step line with outcome failed', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart([], (c) => {
      if (c.role !== 'builder') return normal(c);
      writeBuild(c.cwd, c.task, moduleSource(c.task, 2));
      return reply(pins(c.task));
    });
    await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    const proves = stepsOf(root).filter((s) => s.step === 'prove');
    assert.ok(proves.length > 0);
    assert.ok(proves.every((s) => s.outcome === 'failed'));
  });
});

test('step lines rule time: a rule test that waits 1500 ms gives the prove step line a wall clock of 1500 ms or more', async () => {
  const spec: Spec = { ...ONE_CP, tasks: [{ id: 't1', cp: 'c1', rules: [{ rule: 't1 waits', test: 't1 slow rule' }] }] };
  // The task owns a second test file, which holds the rule's test; the criterion's test stays in its own file. The wait is far longer than a prove run, so only the rule check can account for it.
  const plan = planFor(spec).replace('"test/t1.test.js"', '"test/t1.test.js",\n      "test/rule.test.js"');
  await withRepo({ [PLAN]: plan }, async (root) => {
    const start = fakeStart([], (c) => {
      if (c.role !== 'builder') return normal(c);
      writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
      writeFileSync(join(c.cwd, 'test', 'rule.test.js'), `import { test } from 'node:test';\ntest('t1 slow rule', async () => {\n  await new Promise((r) => setTimeout(r, 8000));\n});\n`);
      return reply(pins(c.task));
    });
    assert.deepEqual(await runPlan(runOpts(root, start, defaults())), { state: 'done' });
    const prove = stepsOf(root).find((s) => s.step === 'prove');
    assert.equal(prove?.outcome, 'ok');
    assert.ok((prove?.wall_ms ?? 0) >= 8000, String(prove?.wall_ms));
  });
});

// A builder that builds its task and replies with the record of its pins and of what it skipped.
function buildSaying(c: Call, skipped: string[]): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(c.task, 1));
  return reply(json({ pins: [{ id: `${c.task}-run`, find: 'return 1;', replace: 'return 2;' }], skipped }));
}

// The lines of the section `## Skipped by the builders` of a reviewer's prompt, which stands directly before `## Diff`,
// or null when no line of the prompt is that heading. The reviewer skill names the heading inside a sentence.
function saidIn(prompt: string): string | null {
  const m = /\n## Skipped by the builders\n\nThe lines between BEGIN DATA (\w+) and END DATA \1 [^\n]*\nBEGIN DATA \1\n([\s\S]*?)\nEND DATA \1\n\n## Diff\n/.exec(prompt);
  if (m === null) assert.equal(prompt.split('\n').includes('## Skipped by the builders'), false);
  return m === null ? null : m[2];
}

test('skipped shown: the reviewer of a checkpoint gets what the builders of its tasks skipped, in the order of the plan', async () => {
  const spec: Spec = {
    cps: [{ id: 'c1' }, { id: 'c2' }],
    tasks: [{ id: 't1', cp: 'c1', waits: ['t2'] }, { id: 't2', cp: 'c1' }, { id: 't3', cp: 'c2' }],
  };
  const lines: Record<string, string[]> = {
    t1: ['did not check Windows paths'],
    t2: ['left the retry out', 'no test for an empty list'],
    t3: [],
  };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'builder' ? buildSaying(c, lines[c.task]) : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults())), { state: 'done' });
    assert.deepEqual(calls.filter((c) => c.role === 'builder').map((c) => c.task), ['t2', 't1', 't3']);
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.equal(reviews.length, 2);
    assert.equal(saidIn(reviews[0].prompt), 't1: did not check Windows paths\nt2: left the retry out\nt2: no test for an empty list');
    assert.ok(reviews[0].prompt.indexOf('\n## Records\n') < reviews[0].prompt.indexOf('\n## Skipped by the builders\n'));
    assert.equal(saidIn(reviews[1].prompt), null);
    const plan = git(root, ['show', 'selfwind/p1:plans/p1.md']);
    assert.equal(loadPlan(plan).plan?.checkpoints.every((c) => c.status === 'done'), true);
    for (const kept of [plan, readFileSync(ledgerFile(root), 'utf8')]) {
      assert.equal(kept.includes('did not check Windows paths') || kept.includes('left the retry out'), false);
    }
  });
});

test('skipped rebuilt: a task that is built again shows what its last build skipped, and nothing when that build skipped nothing', async () => {
  const failOnce = (c: Call): SessionResult => (c.attempt === 0 ? reply(verdict(false, ['t1: a rule has no test'])) : normal(c));
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder') return buildSaying(c, [c.attempt === 0 ? 'first build: no test for zero' : 'second build: zero is tested, minus one is not']);
      return c.role === 'reviewer' ? failOnce(c) : normal(c);
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS))), { state: 'done' });
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.equal(reviews.length, 2);
    assert.equal(saidIn(reviews[0].prompt), 't1: first build: no test for zero');
    assert.equal(saidIn(reviews[1].prompt), 't1: second build: zero is tested, minus one is not');
    // A failed review writes its reasons to the ledger and a note for the builder, and neither holds what was skipped.
    for (const kept of [git(root, ['show', 'selfwind/p1:plans/p1.md']), readFileSync(ledgerFile(root), 'utf8')]) {
      assert.equal(kept.includes('first build: no test for zero') || kept.includes('second build: zero is tested'), false);
    }
  });
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) return buildSaying(c, ['first build: no test for zero']);
      return c.role === 'reviewer' ? failOnce(c) : normal(c);
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS))), { state: 'done' });
    const reviews = calls.filter((c) => c.role === 'reviewer');
    assert.equal(reviews.length, 2);
    assert.equal(saidIn(reviews[0].prompt), 't1: first build: no test for zero');
    assert.equal(saidIn(reviews[1].prompt), null);
  });
});


const REVIEW_FILES = '\n\n## Files\n\nThe files the diff names, as they stand after the build.\n\n';

// The files a reviewer's prompt shows under `## Files`: the name and the text of each, in order. A name stands on a `### ` line,
// and the text between the BEGIN DATA and END DATA lines of the fence that follows it.
function filesIn(prompt: string): [string, string][] {
  const at = prompt.indexOf(REVIEW_FILES);
  assert.ok(at > 0, 'the prompt has a section Files');
  const fenced = /\n### ([^\n]+)\n\nThe lines between BEGIN DATA (\w+) and END DATA \2 [^\n]*\nBEGIN DATA \2\n([\s\S]*?)\nEND DATA \2(?=\n)/g;
  return [...prompt.slice(at).matchAll(fenced)].map((m) => [m[1], m[3]]);
}

// Runs the plan with these sessions. Gives the prompts of its reviewers and the lines that were logged.
async function reviewsOf(root: string, behave: (c: Call) => SessionResult): Promise<{ prompts: string[]; lines: string[] }> {
  const calls: Call[] = [];
  const lines: string[] = [];
  const r = await runPlan({ ...runOpts(root, fakeStart(calls, behave), defaults()), log: (line) => { lines.push(line); } });
  assert.deepEqual(r, { state: 'done' });
  return { prompts: calls.filter((c) => c.role === 'reviewer').map((c) => c.prompt), lines };
}

test('review files shown: the reviewer of a checkpoint gets each file its diff names, with its text in a fence, after the diff', async () => {
  const spec: Spec = { cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1' }, { id: 't3', cp: 'c2' }] };
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const { prompts, lines } = await reviewsOf(root, normal);
    assert.equal(prompts.length, 2);
    assert.deepEqual(filesIn(prompts[0]), [
      ['src/t1.js', moduleSource('t1', 1)], ['src/t2.js', moduleSource('t2', 1)],
      ['test/t1.test.js', testSource('t1')], ['test/t2.test.js', testSource('t2')],
    ]);
    assert.deepEqual(filesIn(prompts[1]), [['src/t3.js', moduleSource('t3', 1)], ['test/t3.test.js', testSource('t3')]]);
    for (const prompt of prompts) {
      assert.ok(prompt.startsWith('# Reviewer\n') && prompt.includes('\n\n# Reviewer brief: c'));
      assert.equal(prompt.split(REVIEW_FILES).length, 2);
      const diff = prompt.indexOf('\n## Diff\n');
      assert.ok(diff > 0 && prompt.indexOf(`${REVIEW_FILES}### src/t`) > diff);
      assert.equal(prompt.includes('Not there any more') || prompt.includes('Not shown here'), false);
    }
    assert.deepEqual(lines.filter((l) => l.startsWith('review of ')), [
      'review of c1: files shown 4, not there 0, not shown 0', 'review of c2: files shown 2, not there 0, not shown 0',
    ]);
  });
});

test('review files gone: a file that the build removed is named as not there any more and is not shown', async () => {
  // Task t1 also owns docs/old.md, which stands in the repo before the build. Its builder removes it.
  const plan = planFor(ONE_CP).replace('"src/t1.js",', '"src/t1.js",\n      "docs/old.md",');
  await withRepo({ [PLAN]: plan, 'docs/old.md': '# Old\n' }, async (root) => {
    const { prompts, lines } = await reviewsOf(root, (c) => {
      if (c.role === 'builder') rmSync(join(c.cwd, 'docs', 'old.md'));
      return normal(c);
    });
    assert.equal(prompts.length, 1);
    assert.equal(exists(root, 'selfwind/p1:docs/old.md'), false);
    assert.deepEqual(filesIn(prompts[0]), [['src/t1.js', moduleSource('t1', 1)], ['test/t1.test.js', testSource('t1')]]);
    assert.ok(prompts[0].includes(`${REVIEW_FILES}Not there any more: \`docs/old.md\`\n\n### src/t1.js\n`));
    assert.equal(prompts[0].includes('Not there yet') || prompts[0].includes('Not shown here'), false);
    assert.deepEqual(lines.filter((l) => l.startsWith('review of ')), ['review of c1: files shown 2, not there 1, not shown 0']);
  });
});

test('review files left: a file that holds a NUL character, or does not fit in what is left of the 200,000 characters, is named as not shown, and a smaller file after it is shown', async () => {
  // Task t1 also owns docs/bin.md and docs/mid.md, which its builder writes. The diff names them in this order, then src/t1.js and test/t1.test.js.
  // docs/bin.md holds a NUL character. docs/mid.md takes 150,000 characters, so src/t1.js of about 60,000 does not fit in the 50,000 left.
  const plan = planFor(ONE_CP).replace('"src/t1.js",', '"docs/bin.md",\n      "docs/mid.md",\n      "src/t1.js",');
  await withRepo({ [PLAN]: plan }, async (root) => {
    const big = moduleSource('t1', 1, '// filler\n'.repeat(6000));
    assert.ok(big.length > 50000 && big.length < 200000);
    const { prompts, lines } = await reviewsOf(root, (c) => {
      if (c.role !== 'builder') return normal(c);
      mkdirSync(join(c.cwd, 'docs'), { recursive: true });
      writeFileSync(join(c.cwd, 'docs', 'bin.md'), 'a\0b\n');
      writeFileSync(join(c.cwd, 'docs', 'mid.md'), 'x'.repeat(150000));
      writeBuild(c.cwd, c.task, big);
      return reply(pins(c.task));
    });
    assert.equal(prompts.length, 1);
    assert.deepEqual(filesIn(prompts[0]), [['docs/mid.md', 'x'.repeat(150000)], ['test/t1.test.js', testSource('t1')]]);
    assert.ok(prompts[0].includes(`${REVIEW_FILES}Not shown here: \`docs/bin.md\`, \`src/t1.js\`\n\n### docs/mid.md\n`));
    assert.equal(prompts[0].includes('Not there any more'), false);
    assert.deepEqual(lines.filter((l) => l.startsWith('review of ')), ['review of c1: files shown 2, not there 0, not shown 2']);
  });
});

// What the harness says with a session about the login: the share that is used of the five-hour window and of the week.
const windows = (five: number, week: number): SessionResult['limits'] => ({
  five_hour: { used: five, resetsAt: 4102444800000 }, seven_day: { used: week, resetsAt: 4102531200000 },
});

test('reading written: the line of a session holds the two windows the harness sent, and the line of a session without them holds neither', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart([], (c) => (c.role === 'builder' ? { ...normal(c), limits: windows(0.25, 0.5) } : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults())), { state: 'done' });
    const lines = read(ledgerFile(root)).filter((e) => e.kind === 'session') as unknown as Record<string, unknown>[];
    assert.deepEqual(lines.map((l) => l.role), ['builder', 'reviewer']);
    assert.deepEqual(lines[0].five_hour, { used: 0.25, resetsAt: 4102444800000 });
    assert.deepEqual(lines[0].seven_day, { used: 0.5, resetsAt: 4102531200000 });
    assert.equal('five_hour' in lines[1] || 'seven_day' in lines[1], false);
  });
});

test('roomier seat: a run sends a session to the seat with the most room, from the readings its own sessions wrote', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const calls: Call[] = [];
    // The login of the first seat is three quarters full. The login of the second is half full, and each session on it uses 10,000 tokens.
    const [first, second] = TWO_SEATS.map((s) => s.name);
    const start = fakeStart(calls, (c) => (c.seat === first
      ? { ...normal(c), limits: windows(0.75, 0.25) }
      : { ...normal(c), limits: windows(0.25, 0.5), usage: { in: 10000, out: 0, cache_read: 0, cache_write: 0 } }));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults(), TWO_SEATS)), { state: 'done' });
    assert.deepEqual(calls.map((c) => c.role), ['builder', 'reviewer', 'builder', 'reviewer']);
    // No reading yet: the first name. Then the seat without a reading. Then the seat with the most room, which used the most tokens.
    assert.deepEqual(calls.map((c) => c.seat), [first, second, second, second]);
  });
});

// Every role of a run has a list of its own here, and the ladder holds one pair that no session may run on.
const OWN_LISTS: Config = {
  ...defaults(),
  ladder: [['ladder-model', 'max']],
  models: {
    builder: [['b0', 'low'], ['b1', 'high']],
    reviewer: [['r0', 'medium'], ['r1', 'max'], ['r2', 'xhigh']],
    lead: [['l0', 'low'], ['l1', 'xhigh']],
  },
};
// The pairs the sessions of one role ran on, in the order they started.
const pairsOf = (calls: Call[], role: Role): string[] => calls.filter((c) => c.role === role).map((c) => `${c.model}/${c.effort}`);

// A run in which the first review fails: the task is built at level 0 and at level 1, and reviewed after each build.
async function twoRounds(): Promise<{ calls: Call[]; evidence: string; sessions: string[] }> {
  const calls: Call[] = [];
  let evidence = '';
  let sessions: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => (c.role === 'reviewer' && c.attempt === 0 ? reply(verdict(false, ['t1: wrong'])) : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, OWN_LISTS)), { state: 'done' });
    evidence = loadPlan(git(root, ['show', `selfwind/p1:${PLAN}`])).plan?.checkpoints[0].evidence ?? '';
    sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [`${e.role} ${e.model}/${e.effort}`] : []));
  });
  return { calls, evidence, sessions };
}

test('own list builder: a task is built on the first pair of the builder list, and on the next pair after a failed review', async () => {
  const { calls } = await twoRounds();
  assert.deepEqual(pairsOf(calls, 'builder'), ['b0/low', 'b1/high']);
});

test('own list reviewer: a checkpoint is reviewed on the pair of the reviewer list at the level of its highest task, and its evidence names the pairs', async () => {
  const { calls, evidence, sessions } = await twoRounds();
  assert.deepEqual(pairsOf(calls, 'reviewer'), ['r0/medium', 'r1/max']);
  assert.match(evidence, / Levels: t1 b1\/high, reviewer r1\/max\.$/);
  assert.deepEqual(sessions, ['builder b0/low', 'reviewer r0/medium', 'builder b1/high', 'reviewer r1/max']);
});

test('own list lead: a task that fails on the last pair of the builder list is re-planned on each pair of the lead list', async () => {
  const calls: Call[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => (c.role === 'builder' ? reply('boom', { ok: false }) : normal(c)));
    const r = await runPlan(runOpts(root, start, OWN_LISTS));
    assert.equal(r.state, 'parked');
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['b0/low', 'b1/high']);
  assert.deepEqual(pairsOf(calls, 'lead'), ['l0/low', 'l1/xhigh', 'l0/low', 'l1/xhigh']);
  assert.deepEqual(pairsOf(calls, 'reviewer'), []);
});

test('proof exit: a checkpoint whose proof names a pinned line of another plan is built again with that line as its note, and is done once the older plan names the criterion under Replaced', async () => {
  const OLD = planFor({ cps: [{ id: 'k1', status: 'done' }], tasks: [{ id: 't1', cp: 'k1' }] })
    .replace('"find": "return 1;"', '"find": "return 7;"');
  await withRepo({ [PLAN]: planFor(TWO_TASKS), 'plans/p0.md': OLD }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(TWO_LEVELS)));
    assert.equal(r.state, 'parked');
    for (const task of ['t1', 't2']) {
      const builds = buildsOf(calls, task);
      assert.equal(builds.length, 2);
      assert.equal(builds[1].model, 'sonnet');
      assert.ok(builds[1].prompt.includes('## Last attempt'));
      assert.ok(builds[1].prompt.includes('the proof failed'));
      assert.ok(builds[1].prompt.includes('PINNED p0 t1-run'));
    }
    assert.deepEqual(calls.filter((c) => c.role === 'reviewer'), []);
  });
  const REPLACED = OLD + '\n## Replaced\n\n- t1-run, replaced by p1: the module returns one.\n';
  await withRepo({ [PLAN]: planFor(TWO_TASKS), 'plans/p0.md': REPLACED }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(buildsOf(calls, 't1').length, 1);
    assert.equal(buildsOf(calls, 't2').length, 1);
    assert.equal(calls.filter((c) => c.role === 'reviewer').length, 1);
  });
});

const LATE = { text: 'Use the long path.', at: Date.UTC(2026, 11, 3, 9) };

function seedReplies(root: string, list: { text: string; at: number; used_at?: number }[] = [LATE]): void {
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', 'p1.replies.json'), JSON.stringify(list, null, 2));
}

function repliesOf(root: string): { text: string; at: number; used_at?: number }[] {
  return JSON.parse(readFileSync(join(root, 'plans', 'p1.replies.json'), 'utf8'));
}

test('ticket reply checkpoint: an unread reply sends the checkpoint to the lead before any build, with the reply in its prompt, and marks the reply read', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedReplies(root);
    const calls: Call[] = [];
    const logs: string[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(ONE_CP))) : normal(c)));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), log: (l) => logs.push(l) });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls[0].role, 'lead');
    assert.ok(calls[0].prompt.includes("## The owner's replies"));
    assert.ok(calls[0].prompt.includes('Use the long path.'));
    assert.ok(calls.some((c) => c.role === 'builder'));
    assert.ok(logs.includes('c1 re-plan replies'));
    assert.notEqual(repliesOf(root)[0].used_at, undefined);
  });
});

test('ticket reply once: a reply that was read gives the next checkpoint no re-plan', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    seedReplies(root);
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(TWO_CPS))) : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
  });
});

test('ticket reply note: with no accepted re-plan the builders get the reply as a note', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedReplies(root);
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply('no plan here') : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    const build = calls.find((c) => c.role === 'builder');
    assert.ok(build?.prompt.includes('## Last attempt'));
    assert.ok(build?.prompt.includes('the owner replied: Use the long path.'));
    assert.notEqual(repliesOf(root)[0].used_at, undefined);
  });
});

test('ticket reply restart: with an accepted re-plan the checkpoint starts again from the new plan, the replies are read once, and no builder gets them as a note', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedReplies(root);
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(ONE_CP))) : normal(c)));
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
    assert.ok(git(root, ['log', '--format=%s', 'selfwind/p1']).includes('selfwind: p1 c1 re-plan'));
    assert.ok(calls.some((c) => c.role === 'builder'));
    assert.ok(calls.filter((c) => c.role === 'builder').every((c) => !c.prompt.includes('the owner replied:')));
    assert.notEqual(repliesOf(root)[0].used_at, undefined);
  });
});

test('ticket reply with answer: an answer and an unread reply at the same checkpoint give one re-plan that holds both, and mark the reply read', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedReplies(root);
    const calls: Call[] = [];
    const logs: string[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(firstLead(calls, planFor(ONE_CP))) : normal(c)));
    const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), answered: ANSWER, log: (l) => logs.push(l) });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
    assert.equal(calls[0].role, 'lead');
    assert.ok(calls[0].prompt.includes('Take the short path.'));
    assert.ok(calls[0].prompt.includes('Use the long path.'));
    assert.ok(logs.includes('c1 re-plan answer'));
    assert.ok(!logs.includes('c1 re-plan replies'));
    assert.notEqual(repliesOf(root)[0].used_at, undefined);
  });
});

test('ticket reply running: a reply written while a checkpoint builds does not stop it, and reaches the lead at the start of the next checkpoint', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const calls: Call[] = [];
    const logAtLead: string[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.task === 't1' && c.attempt === 0) seedReplies(root);
      if (c.role === 'lead') logAtLead.push(git(root, ['log', '--format=%s', 'selfwind/p1']));
      return c.role === 'lead' ? reply(firstLead(calls, planFor(TWO_CPS))) : normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    const lead = calls.findIndex((c) => c.role === 'lead');
    const t2 = calls.findIndex((c) => c.role === 'builder' && c.task === 't2');
    assert.ok(lead > 0 && lead < t2);
    assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
    assert.equal(calls.slice(0, lead).filter((c) => c.role === 'builder' && c.task === 't1').length, 1);
    assert.ok(calls.slice(0, lead).some((c) => c.role === 'reviewer'), 'the review of c1 ran before the lead');
    assert.ok(logAtLead[0].includes('selfwind: p1 c1 done'), 'c1 was committed before the lead started');
    assert.ok(calls[lead].prompt.includes('Use the long path.'));
    assert.ok(git(root, ['log', '--format=%s', 'selfwind/p1']).includes('selfwind: p1 c1 done'));
  });

  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.task === 't1' && c.attempt === 0) seedReplies(root);
      return normal(c);
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(calls.filter((c) => c.role === 'lead').length, 0);
    assert.equal(repliesOf(root)[0].used_at, undefined);
  });
});

test('board image run read: with an attachments folder of the plan, the builder, reviewer and re-plan lead sessions get it as read, and without it they get no read', async () => {
  const replan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
  const failFirst = (calls: Call[]): Start => fakeStart(calls, (c) => {
    if (c.role === 'builder' && c.attempt === 0) return reply('boom', { ok: false });
    if (c.role === 'lead') return reply(replan);
    return normal(c);
  });
  const seenBy = (seen: { role: string; read?: string[] }[]): Start => {
    const inner = failFirst([]);
    return async (o) => {
      seen.push({ role: o.role, read: o.read });
      return inner(o);
    };
  };
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    mkdirSync(join(root, '.selfwind', 'attachments', 'p1'), { recursive: true });
    const seen: { role: string; read?: string[] }[] = [];
    const r = await runPlan(runOpts(root, seenBy(seen), ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    const folder = join(root, '.selfwind', 'attachments', 'p1');
    for (const role of ['builder', 'reviewer', 'lead']) {
      assert.ok(seen.some((s) => s.role === role), `a ${role} session ran`);
      assert.ok(seen.filter((s) => s.role === role).every((s) => s.read?.length === 1 && s.read[0] === folder), `the ${role} session gets the folder as read`);
    }
  });
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const seen: { role: string; read?: string[] }[] = [];
    const r = await runPlan(runOpts(root, seenBy(seen), ladderCfg(ONE_LEVEL)));
    assert.deepEqual(r, { state: 'done' });
    assert.ok(seen.length > 0);
    assert.ok(seen.every((s) => s.read === undefined), 'no session gets a read folder');
  });
});

// The route tests: a ladder of three pairs, so a builder list of two pairs and a reviewer list of two pairs.
const THREE_LEVELS: [string, string][] = [['m0', 'low'], ['m1', 'mid'], ['m2', 'high']];
const seedRoute = (root: string, route: 'short' | 'normal', tasks: number): void => {
  append(ledgerFile(root), { kind: 'route', at: 1, plan: 'p1', route, tasks });
};
const routeLines = (root: string): string[] => read(ledgerFile(root)).flatMap((e) => (e.kind === 'route' ? [e.route] : []));

test('short route start: a short-route plan starts its builders on the second builder pair and its first review on the second reviewer pair', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedRoute(root, 'short', 1);
    const opts = { ...runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['m1/mid']);
  assert.deepEqual(pairsOf(calls, 'reviewer'), ['m2/high']);
  assert.ok(lines.includes('short route c1: builders start on level 1'));
});

test('short route one pair: with one builder pair a short-route plan starts its builders on that pair', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedRoute(root, 'short', 1);
    const opts = { ...runOpts(root, fakeStart(calls, normal), ladderCfg(ONE_LEVEL)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['haiku/low']);
  assert.ok(lines.includes('short route c1: builders start on level 0'));
});

test('short route fail: a short-route checkpoint whose first review fails writes a route line short to normal with the number of tasks, logs it, and its builders climb to the third pair', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  let routes: string[] = [];
  let last: unknown = null;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedRoute(root, 'short', 1);
    const start = fakeStart(calls, (c) => (c.role === 'reviewer' && c.attempt === 0 ? reply(verdict(false, ['t1: wrong'])) : normal(c)));
    const opts = { ...runOpts(root, start, ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
    routes = routeLines(root);
    last = read(ledgerFile(root)).filter((e) => e.kind === 'route').at(-1);
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['m1/mid', 'm2/high']);
  assert.deepEqual(routes, ['short', 'short to normal']);
  assert.equal((last as { tasks: number }).tasks, 1);
  assert.ok(lines.includes('route p1: short to normal at c1'));
});

test('short route later checkpoint: after short to normal the next checkpoint starts its builders on the first pair', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    seedRoute(root, 'short', 2);
    const start = fakeStart(calls, (c) => (c.role === 'reviewer' && c.attempt === 0 ? reply(verdict(false, ['t1: wrong'])) : normal(c)));
    const opts = { ...runOpts(root, start, ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
  });
  assert.equal(calls.find((c) => c.role === 'builder' && c.task === 't2')?.model, 'm0');
  assert.equal(lines.some((l) => l.startsWith('short route c2:')), false);
});

test('normal route start: a plan whose newest route line says normal, or with no route line, starts its builders on the first pair', async () => {
  for (const withLine of [true, false]) {
    const calls: Call[] = [];
    const lines: string[] = [];
    await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
      if (withLine) seedRoute(root, 'normal', 1);
      const opts = { ...runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
      assert.deepEqual(await runPlan(opts), { state: 'done' });
    });
    assert.deepEqual(pairsOf(calls, 'builder'), ['m0/low']);
    assert.equal(lines.some((l) => l.startsWith('short route ')), false);
  }
});

test('short route stopped: with a short-stop line a short-route plan starts its builders on the first pair, its first review on the first reviewer pair, and logs level 0', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedRoute(root, 'short', 1);
    append(ledgerFile(root), { kind: 'short-stop', at: 2, failed: 3, of: 10 });
    const opts = { ...runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['m0/low']);
  assert.deepEqual(pairsOf(calls, 'reviewer'), ['m1/mid']);
  assert.ok(lines.includes('short route c1: builders start on level 0'));
});

test('short route not stopped: failed regrade lines without a short-stop line still start a short-route plan on the second builder pair', async () => {
  const calls: Call[] = [];
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    seedRoute(root, 'short', 1);
    for (let i = 0; i < 3; i++) append(ledgerFile(root), { kind: 'regrade', at: 2 + i, plan: 'p0', checkpoint: 'c0', passed_by: 'm1/mid', graded_by: 'm2/high', verdict: 'fail', reasons: 'x' });
    const opts = { ...runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_LEVELS)), log: (l: string) => lines.push(l) };
    assert.deepEqual(await runPlan(opts), { state: 'done' });
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['m1/mid']);
  assert.ok(lines.includes('short route c1: builders start on level 1'));
});

// A suite red on its first run only: it leaves a file in the counter's directory and fails once.
function flakySuite(counter: string): string[] {
  const code = "const fs=require('node:fs');const c=process.argv[1];if(fs.existsSync(c))process.exit(0);fs.writeFileSync(c,'1');console.log('not ok 1 - the flaky one');process.exit(1)";
  return [process.execPath, '-e', code, counter];
}

// A suite that is always red and prints its run number, taken from the counter file.
function countingSuite(counter: string): string[] {
  const code = "const fs=require('node:fs');const c=process.argv[1];const n=Number(fs.readFileSync(c,'utf8'))+1;fs.writeFileSync(c,String(n));console.log('run-'+n);process.exit(1)";
  return [process.execPath, '-e', code, counter];
}

test('use flaky done: a checkpoint whose use is the suite, red on one run and green on the next, is done with one build and no lead session', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const suite = flakySuite(join(dir, 'counter'));
    const spec: Spec = { cps: [{ id: 'c1', use: suite }], tasks: [{ id: 't1', cp: 'c1' }] };
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const calls: Call[] = [];
      const r = await runPlan(runOpts(root, fakeStart(calls, normal), { ...ladderCfg(TWO_LEVELS), suite }));
      assert.deepEqual(r, { state: 'done' });
      assert.deepEqual(calls.map((c) => c.role), ['builder', 'reviewer']);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('use flaky ledger: the two runs write a failed and an ok use step line, one flaky line with the plan, the word use and the failing test, and the log line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const suite = flakySuite(join(dir, 'counter'));
    const spec: Spec = { cps: [{ id: 'c1', use: suite }], tasks: [{ id: 't1', cp: 'c1' }] };
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const lines: string[] = [];
      const opts = { ...runOpts(root, fakeStart([], normal), { ...ladderCfg(TWO_LEVELS), suite }), log: (line: string) => { lines.push(line); } };
      assert.deepEqual(await runPlan(opts), { state: 'done' });
      assert.deepEqual(stepsOf(root).filter((s) => s.step === 'use').map((s) => s.outcome), ['failed', 'ok']);
      const flakies = read(ledgerFile(root)).flatMap((e) => (e.kind === 'flaky' ? [e] : []));
      assert.equal(flakies.length, 1);
      assert.equal(flakies[0].plan, 'p1');
      assert.equal(flakies[0].where, 'use');
      assert.equal(flakies[0].tests, 'the flaky one');
      assert.ok(lines.includes('c1 use flaky: the flaky one'));
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('use flaky goal: a flaky use run of a test that the ledger already holds a flaky line for starts one high bug goal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const suite = flakySuite(join(dir, 'counter'));
    const spec: Spec = { cps: [{ id: 'c1', use: suite }], tasks: [{ id: 't1', cp: 'c1' }] };
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      append(ledgerFile(root), { kind: 'flaky', at: 1, plan: '', where: 'ship', tests: 'the flaky one' });
      assert.deepEqual(await runPlan(runOpts(root, fakeStart([], normal), { ...ladderCfg(TWO_LEVELS), suite })), { state: 'done' });
      const goals = readdirSync(join(root, 'plans')).filter((f) => f.endsWith('.goal.txt'));
      assert.equal(goals.length, 1);
      assert.ok(readFileSync(join(root, 'plans', goals[0]), 'utf8').includes('the flaky one'));
      const goalPlan = goals[0].slice(0, -'.goal.txt'.length);
      assert.equal(readFileSync(join(root, 'plans', `${goalPlan}.priority`), 'utf8').trim(), 'high');
      const starts = read(ledgerFile(root)).flatMap((e) => (e.kind === 'flaky-goal' ? [e] : []));
      assert.equal(starts.length, 1);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('use red twice: a suite use that is red on both runs goes to the lead with the output of both runs and writes no flaky line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const counter = join(dir, 'counter');
    writeFileSync(counter, '0');
    const suite = countingSuite(counter);
    const spec: Spec = { cps: [{ id: 'c1', use: suite }], tasks: [{ id: 't1', cp: 'c1' }] };
    const fixed = planFor({ ...spec, cps: [{ id: 'c1', use: USE_PASSES }] });
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const calls: Call[] = [];
      const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(fixed) : normal(c)));
      assert.deepEqual(await runPlan(runOpts(root, start, { ...ladderCfg(TWO_LEVELS), suite })), { state: 'done' });
      const leads = calls.filter((c) => c.role === 'lead');
      assert.equal(leads.length, 1);
      const at = leads[0].prompt.indexOf("## The use command's output");
      assert.ok(at >= 0);
      const out = leads[0].prompt.slice(at);
      assert.ok(out.includes('run-1') && out.includes('run-2'));
      assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'flaky').length, 0);
      assert.deepEqual(stepsOf(root).filter((s) => s.step === 'use').map((s) => s.outcome), ['failed', 'failed', 'ok']);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('use other once: a failing use command that is not the suite runs once before the re-plan', async () => {
  const spec: Spec = { cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] };
  const fixed = planFor({ ...spec, cps: [{ id: 'c1', use: USE_PASSES }] });
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(fixed) : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, { ...ladderCfg(TWO_LEVELS), suite: USE_PASSES })), { state: 'done' });
    assert.deepEqual(stepsOf(root).filter((s) => s.step === 'use').map((s) => s.outcome), ['failed', 'ok']);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'flaky').length, 0);
  });
});

// A builder and a lead that always fail, so that the run climbs or re-plans until a budget is spent.
function alwaysFails(c: Call): SessionResult {
  return c.role === 'lead' ? reply('lead down', { ok: false }) : reply('boom', { ok: false });
}

test('budget tokens park: a run that has used its token budget parks at the next step boundary with one builder session', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, alwaysFails), { ...ladderCfg(TWO_LEVELS), budget_tokens: 18 }));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(r.checkpoint, 'c1');
    assert.deepEqual(r.tasks, ['t1']);
    assert.equal(calls.filter((c) => c.role === 'builder').length, 1);
    assert.match(r.question, /token budget/);
  });
});

test('budget time park: a run past its time budget parks at the next step boundary after the running session ends', async () => {
  let clock = 1000000;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder') clock += 3600000;
      return alwaysFails(c);
    });
    const r = await runPlan({ ...runOpts(root, start, { ...ladderCfg(TWO_LEVELS), budget_ms: 1800000 }), now: () => clock });
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(calls.filter((c) => c.role === 'builder').length, 1);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'session' && e.role === 'builder').length, 1);
    assert.match(r.question, /time budget/);
    assert.match(r.question, /60 of 30 minutes/);
  });
});

test('budget question: the park question names the budget, the use by role and each failed step with its count, and the fixed recommendation names the failed steps', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, alwaysFails), { ...ladderCfg(TWO_LEVELS), budget_tokens: 36 }));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(calls.filter((c) => c.role === 'builder').length, 2);
    assert.match(r.question, /used its token budget at checkpoint c1/);
    assert.match(r.question, /of 150 minutes/);
    assert.match(r.question, /36 of 36 tokens/);
    assert.match(r.question, /builder 36 tokens in 2 sessions/);
    assert.match(r.question, /Failed steps: c1 build t1 2 times/);
    assert.equal(
      r.recommendation,
      'Re-plan checkpoint c1 so that these steps pass: c1 build t1 2 times. Or split the goal into smaller plans.',
    );
  });
});

test('budget waits: time waited for a free seat does not count against the time budget', async () => {
  let clock = 1000000;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    append(ledgerFile(root), { kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 } as Entry);
    const calls: Call[] = [];
    const start = fakeStart(calls, normal);
    const r = await runPlan({
      ...runOpts(root, start, { ...ladderCfg(ONE_LEVEL), budget_ms: 1800000 }),
      now: () => clock, sleep: async (ms: number) => { clock += ms; },
    });
    assert.deepEqual(r, { state: 'done' });
    assert.ok(clock - 1000000 >= 3600000);
  });
});

test('budget replan waits: time a re-plan waits for a free seat does not count against the time budget', async () => {
  let clock = 1000000;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder' && c.attempt === 0) {
        append(ledgerFile(root), { kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 } as Entry);
      }
      return alwaysFails(c);
    });
    const r = await runPlan({
      ...runOpts(root, start, { ...ladderCfg(ONE_LEVEL), budget_ms: 1800000 }),
      now: () => clock, sleep: async (ms: number) => { clock += ms; },
    });
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.doesNotMatch(r.question, /budget/);
    assert.equal(calls.filter((c) => c.role === 'lead').length, 2);
    assert.ok(clock - 1000000 >= 3600000);
  });
});

test('budget within: a run under both budgets is done as today with no park', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const lines: string[] = [];
    const calls: Call[] = [];
    const cfg = { ...ladderCfg(TWO_LEVELS), budget_tokens: 100000, budget_ms: 3600000 };
    const r = await runPlan({ ...runOpts(root, fakeStart(calls, normal), cfg), log: (l: string) => { lines.push(l); } });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(lines.some((l) => l.includes('budget')), false);
  });
});

test('budget last commit: a budget spent during the commit of the last checkpoint leaves the run done', async () => {
  let clock = 1000000;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const lines: string[] = [];
    const calls: Call[] = [];
    const log = (l: string): void => {
      lines.push(l);
      if (l.startsWith('c1 commit')) clock += 3600000;
    };
    const r = await runPlan({ ...runOpts(root, fakeStart(calls, normal), { ...ladderCfg(TWO_LEVELS), budget_ms: 1800000 }), now: () => clock, log });
    assert.deepEqual(r, { state: 'done' });
    assert.equal(lines.some((l) => l.includes('budget')), false);
  });
});

test('budget before commit: a budget spent before the commit move parks the checkpoint before it commits', async () => {
  let clock = 1000000;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const lines: string[] = [];
    const calls: Call[] = [];
    const log = (l: string): void => {
      lines.push(l);
      if (l.startsWith('c1 use')) clock += 3600000;
    };
    const r = await runPlan({ ...runOpts(root, fakeStart(calls, normal), { ...ladderCfg(TWO_LEVELS), budget_ms: 1800000 }), now: () => clock, log });
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(r.checkpoint, 'c1');
    assert.match(r.question, /time budget/);
    assert.equal(lines.some((l) => l.startsWith('c1 commit')), false);
  });
});

// A builder that always fails, and a lead whose reply the test sets.
function failingWithLead(lead: (c: Call) => SessionResult): (c: Call) => SessionResult {
  return (c) => (c.role === 'lead' ? lead(c) : reply('boom', { ok: false }));
}

test('budget lead: at a budget park one lead writes the recommendation from the question and the failed steps', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const leadText = 'Split t1\ninto   two\ttasks.\n\n' + FENCE + 'principles\n[{"name":"prove-it-works","change":"x"}]\n' + FENCE;
    const r = await runPlan(runOpts(root, fakeStart(calls, failingWithLead(() => reply(leadText))), { ...ladderCfg(TWO_LEVELS), budget_tokens: 36 }));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(r.recommendation, 'Split t1 into two tasks.');
    const leads = calls.filter((c) => c.role === 'lead');
    assert.equal(leads.length, 1);
    assert.match(leads[0].prompt, /# Budget brief/);
    assert.match(leads[0].prompt, /c1 build t1 2 times/);
    assert.equal(leads[0].prompt.startsWith(skillBody('lead')), false);
  });
});

test('budget lead fails: a lead that fails, is limited or replies empty leaves the fixed recommendation and is not started again', async () => {
  const leads: SessionResult[] = [reply('', { ok: false }), reply('', { limited: true }), reply('   ')];
  for (const lead of leads) {
    await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
      const calls: Call[] = [];
      const r = await runPlan(runOpts(root, fakeStart(calls, failingWithLead(() => lead)), { ...ladderCfg(TWO_LEVELS), budget_tokens: 36 }));
      assert.equal(r.state, 'parked');
      if (r.state !== 'parked') return;
      assert.equal(calls.filter((c) => c.role === 'lead').length, 1);
      assert.equal(
        r.recommendation,
        'Re-plan checkpoint c1 so that these steps pass: c1 build t1 2 times. Or split the goal into smaller plans.',
      );
    });
  }
});

test('budget lead no seat: with no free seat the park starts no lead and does not wait', async () => {
  let sleeps = 0;
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => {
      if (c.role === 'builder') {
        append(ledgerFile(root), { kind: 'limit', at: Date.now(), seat: 'a', until: Date.now() + 3600000 } as Entry);
        return reply('boom', { ok: false });
      }
      return reply('should not run');
    });
    const r = await runPlan({
      ...runOpts(root, start, { ...ladderCfg(ONE_LEVEL), budget_tokens: 18 }),
      sleep: async () => { sleeps += 1; },
    });
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.equal(calls.filter((c) => c.role === 'lead').length, 0);
    assert.equal(sleeps, 0);
    assert.match(r.recommendation, /^Re-plan checkpoint c1 so that these steps pass:/);
  });
});

test('use repeat run: after a re-plan a use step that fails with the fingerprint of its run before the build goes to the lead with that output and no builder session next', async () => {
  const spec: Spec = { cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] };
  const kept1 = planFor(spec).replace('Test goal.', 'Test goal, re-planned.');
  const kept2 = planFor(spec).replace('Test goal.', 'Test goal, re-planned twice.');
  await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
    const calls: Call[] = [];
    const leadReplies = [kept1, kept2];
    const start = fakeStart(calls, (c) => {
      if (c.role !== 'lead') return normal(c);
      return reply(leadReplies[calls.filter((x) => x.role === 'lead').length - 1] ?? 'no plan here');
    });
    const r = await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.ok(r.question.includes('failed the same way'));
    assert.deepEqual(calls.map((c) => c.role), ['builder', 'reviewer', 'lead', 'builder', 'reviewer', 'lead', 'builder', 'reviewer']);
    assert.ok(calls.filter((c) => c.role === 'builder').every((c) => c.model === 'haiku'));
    const leads = calls.filter((c) => c.role === 'lead');
    assert.ok(leads[1].prompt.includes('## What repeated'));
    assert.ok(leads[1].prompt.includes('run before the build'));
    assert.ok(leads[1].prompt.includes('use-out-7'));
  });
});

test('use last repeat run: a use step that fails like its last failure but not like its run before the build goes to the lead instead of a step-up', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const counter = join(dir, 'counter');
    const code = "const fs=require('node:fs');const c=process.argv[1];const n=(fs.existsSync(c)?Number(fs.readFileSync(c,'utf8')):0)+1;fs.writeFileSync(c,String(n));console.log(n%2===1?'before-'+n:'use-same');process.exit(1)";
    const use = [process.execPath, '-e', code, counter];
    const spec: Spec = { cps: [{ id: 'c1', use }], tasks: [{ id: 't1', cp: 'c1' }] };
    const kept1 = planFor(spec).replace('Test goal.', 'Test goal, re-planned.');
    const kept2 = planFor(spec).replace('Test goal.', 'Test goal, re-planned twice.');
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const calls: Call[] = [];
      const leadReplies = [kept1, kept2];
      const start = fakeStart(calls, (c) => {
        if (c.role !== 'lead') return normal(c);
        return reply(leadReplies[calls.filter((x) => x.role === 'lead').length - 1] ?? 'no plan here');
      });
      await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS)));
      assert.deepEqual(calls.slice(0, 6).map((c) => c.role), ['builder', 'reviewer', 'lead', 'builder', 'reviewer', 'lead']);
      assert.ok(calls.slice(0, 5).filter((c) => c.role === 'builder').every((c) => c.model === 'haiku'));
      const leads = calls.filter((c) => c.role === 'lead');
      assert.ok(leads[1].prompt.includes('## What repeated'));
      assert.ok(leads[1].prompt.includes('its last failure'));
      assert.equal(calls[5].role, 'lead');
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

const THREE_PAIRS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high'], ['opus', 'high']];

// A builder that writes the wrong value, so the criterion of t1 fails; any other role behaves as normal.
function wrongValue(c: Call): SessionResult {
  if (c.role !== 'builder') return normal(c);
  writeBuild(c.cwd, c.task, moduleSource(c.task, 2));
  return reply(pins(c.task));
}

test('prove repeat run: a proof that fails twice in a row on the same criterion goes to the lead after the second failure instead of the third builder pair', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, wrongValue), ladderCfg(THREE_PAIRS)));
    assert.equal(r.state, 'parked');
    const firstLead = calls.findIndex((c) => c.role === 'lead');
    assert.ok(firstLead >= 0);
    assert.deepEqual(calls.slice(0, firstLead).filter((c) => c.role === 'builder').map((c) => c.model), ['haiku', 'sonnet']);
    assert.ok(calls[firstLead].prompt.includes('## What repeated'));
    assert.ok(calls[firstLead].prompt.includes('criterion t1-run'));
  });
});

test('prove miss repeat run: a proof that misses the same rule test twice in a row goes to the lead after the second failure instead of the third builder pair', async () => {
  await withRepo({ [PLAN]: planFor(RULED) }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_PAIRS)));
    assert.equal(r.state, 'parked');
    const firstLead = calls.findIndex((c) => c.role === 'lead');
    assert.ok(firstLead >= 0);
    assert.deepEqual(calls.slice(0, firstLead).filter((c) => c.role === 'builder').map((c) => c.model), ['haiku', 'sonnet']);
    assert.ok(calls[firstLead].prompt.includes('## What repeated'));
    assert.ok(calls[firstLead].prompt.includes('rule t1 holds its rule'));
  });
});

test('prove exit repeat run: a proof that fails twice in a row with no failing criterion and the same exit and output goes to the lead after the second failure instead of the third builder pair', async () => {
  const OLD = planFor({ cps: [{ id: 'k1', status: 'done' }], tasks: [{ id: 't1', cp: 'k1' }] })
    .replace('"find": "return 1;"', '"find": "return 7;"');
  await withRepo({ [PLAN]: planFor(TWO_TASKS), 'plans/p0.md': OLD }, async (root) => {
    const calls: Call[] = [];
    const r = await runPlan(runOpts(root, fakeStart(calls, normal), ladderCfg(THREE_PAIRS)));
    assert.equal(r.state, 'parked');
    const firstLead = calls.findIndex((c) => c.role === 'lead');
    assert.ok(firstLead >= 0);
    assert.deepEqual(calls.slice(0, firstLead).filter((c) => c.role === 'builder' && c.task === 't1').map((c) => c.model), ['haiku', 'sonnet']);
    assert.ok(calls[firstLead].prompt.includes('## What repeated'));
    assert.ok(calls[firstLead].prompt.includes('The proof of checkpoint c1 failed with the fingerprint of its last failure, exit '));
  });
});

test('use before build: the use command runs once before the build of a checkpoint and again after an accepted re-plan, and each run logs its fingerprint', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const counter = join(dir, 'counter');
    const use = [process.execPath, '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", counter];
    const spec: Spec = { cps: [{ id: 'c1', use }], tasks: [{ id: 't1', cp: 'c1' }] };
    const replanned = planFor(spec).replace('Test goal.', 'Test goal, re-planned.');
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const calls: Call[] = [];
      const lines: string[] = [];
      const start = fakeStart(calls, (c) => {
        if (c.role === 'builder' && calls.filter((x) => x.role === 'builder').length === 1) return reply('boom', { ok: false });
        if (c.role === 'lead') return reply(replanned);
        return normal(c);
      });
      const r = await runPlan({ ...runOpts(root, start, ladderCfg(ONE_LEVEL)), log: (line: string) => { lines.push(line); } });
      assert.deepEqual(r, { state: 'done' });
      assert.equal(readFileSync(counter, 'utf8'), 'xxx');
      assert.equal(lines.filter((l) => l === 'use before build c1: ok').length, 2);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('use before build: a failing run before the build logs its fingerprint', async () => {
  const lines: string[] = [];
  await withRepo({ [PLAN]: planFor({ cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] }) }, async (root) => {
    await runPlan({ ...runOpts(root, fakeStart([], (c) => (c.role === 'lead' ? reply('no plan here') : normal(c))), ladderCfg(ONE_LEVEL)), log: (line: string) => { lines.push(line); } });
  });
  assert.ok(lines.some((l) => /^use before build c1: exit 1 [0-9a-f]{12}$/.test(l)), lines.join('\n'));
});

test('print lines: a failed use step line, both failed lines of a suite use run, and a failed prove step line carry their fingerprint, and an ok step line carries none', async () => {
  const print = /^exit 1 [0-9a-f]{12}$/;
  // A failed use step line of a use command that prints the same usage every run.
  const failing: Spec = { cps: [{ id: 'c1', use: USE_FAILS }], tasks: [{ id: 't1', cp: 'c1' }] };
  await withRepo({ [PLAN]: planFor(failing) }, async (root) => {
    await runPlan(runOpts(root, fakeStart([], (c) => (c.role === 'lead' ? reply('no plan here') : normal(c))), ladderCfg(ONE_LEVEL)));
    const uses = stepsOf(root).filter((s) => s.step === 'use' && s.outcome === 'failed');
    assert.ok(uses.length > 0);
    for (const s of uses) assert.match(String(s.fingerprint), print);
  });
  // Both failed use lines of a suite run that is red twice, with a different output each run.
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-use-'));
  try {
    const counter = join(dir, 'counter');
    writeFileSync(counter, '0');
    const suite = countingSuite(counter);
    const spec: Spec = { cps: [{ id: 'c1', use: suite }], tasks: [{ id: 't1', cp: 'c1' }] };
    const fixed = planFor({ ...spec, cps: [{ id: 'c1', use: USE_PASSES }] });
    await withRepo({ [PLAN]: planFor(spec) }, async (root) => {
      const calls: Call[] = [];
      const start = fakeStart(calls, (c) => (c.role === 'lead' ? reply(fixed) : normal(c)));
      await runPlan(runOpts(root, start, { ...ladderCfg(TWO_LEVELS), suite }));
      const two = stepsOf(root).filter((s) => s.step === 'use' && s.outcome === 'failed').slice(0, 2);
      assert.equal(two.length, 2);
      for (const s of two) assert.match(String(s.fingerprint), print);
      assert.notEqual(two[0].fingerprint, two[1].fingerprint);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  // A failed prove step line carries the failing criterion.
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const calls: Call[] = [];
    await runPlan(runOpts(root, fakeStart(calls, wrongValue), ladderCfg(TWO_LEVELS)));
    const proves = stepsOf(root).filter((s) => s.step === 'prove' && s.outcome !== 'ok');
    assert.ok(proves.length > 0);
    for (const s of proves) assert.equal(s.fingerprint, 'criterion t1-run');
  });
  // An ok step line carries no fingerprint.
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    assert.deepEqual(await runPlan(runOpts(root, fakeStart([], normal), ladderCfg(TWO_LEVELS))), { state: 'done' });
    const oks = stepsOf(root).filter((s) => s.outcome === 'ok');
    assert.ok(oks.length > 0);
    for (const s of oks) assert.equal('fingerprint' in s, false);
  });
});
