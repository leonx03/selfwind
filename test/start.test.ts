import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { approvals, bugGoalErrors, checkNewPlan, goalFile, parkAnswers, questionsFile, readQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry, Regrade, Session } from '../src/ledger.ts';
import { openQuestions } from '../src/align.ts';
import { writeRepos } from '../src/repos.ts';
import { readReplies, repliesFile, writeReplies } from '../src/replies.ts';
import { loadPlan } from '../src/plan.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { answer } from '../src/cmd/answer.ts';
import { summary as answerSummary } from '../src/cmd/answer.ts';
import { carry, outOfTime, planIdFor, startGoal, summary as startSummary } from '../src/cmd/start.ts';
import { revertShip } from '../src/heal.ts';
import { markOf } from '../src/priority.ts';
import type { CarryResult, Deps } from '../src/cmd/start.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_SEATS: Seat[] = [
  { name: 'a', harness: 'claude-code', dir: null },
  { name: 'b', harness: 'claude-code', dir: null },
];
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

const head = (root: string): string => git(root, ['rev-parse', 'HEAD']).trim();
const subject = (root: string): string => git(root, ['log', '-1', '--format=%s']).trim();
const touches = (root: string) => read(ledgerFile(root)).filter((e) => e.kind === 'touch');

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// One checkpoint c1, one task t1 and one criterion, all open and failed.
function planOne(done = false): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: done ? 'done' : 'open', commit: done ? 'abc1234' : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: done ? 'return 1;' : '', replace: done ? 'return 2;' : '' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t25-'));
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

async function withDir(body: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-t25-dir-'));
  try {
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// The config the carry uses, and the same values as the repo's config file, which ship reads.
function settings(over: Partial<Config> = {}, ladder: [string, string][] = TWO_LEVELS): { config: Config; files: Record<string, string> } {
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
function buildOk(c: Call): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(1));
  return reply(pins(c.task));
}

// Leads reply in order from `leads`; builders run `builder`; reviewers pass.
function harness(leads: (string | SessionResult)[], builder: (c: Call) => SessionResult = buildOk): Harness {
  const calls: Call[] = [];
  let next = 0;
  const start: Start = async (o) => {
    const task = o.role === 'builder' ? (/# Builder brief: (\S+)/.exec(o.prompt)?.[1] ?? '') : '';
    const c: Call = { role: o.role, task, cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs };
    calls.push(c);
    if (o.role === 'lead') {
      if (o.prompt.includes('# Re-plan brief')) return reply('', { ok: false });
      const x = leads[next++];
      if (x === undefined) throw new Error('no lead reply is queued');
      return typeof x === 'string' ? reply(x) : x;
    }
    if (o.role === 'builder') return builder(c);
    return reply(verdict(true, []));
  };
  return { calls, start };
}

function depsOf(h: Harness, config: Config, lines: string[], extra: Partial<Deps> = {}): Deps {
  return {
    start: h.start, seats: SEAT, config, sleep: async () => {}, log: (line) => { lines.push(line); }, ...extra,
  };
}

// Writes the goal down and carries the plan, as the queue does.
async function startAndCarry(opts: { root: string; goal: string } & Deps): Promise<{ plan: string; result: CarryResult }> {
  const { goal, ...rest } = opts;
  const { plan } = await startGoal({ root: opts.root, goal, log: opts.log });
  return { plan, result: await carry({ ...rest, planId: plan }) };
}

// Writes the answer down and carries the plan, as the queue does. A refusal comes back as it is.
async function answerAndCarry(opts: { root: string; planId: string; questionId: string; text: string | null } & Deps): Promise<CarryResult | { state: 'refused'; detail: string }> {
  const { questionId, text, ...rest } = opts;
  const r = answer({ root: opts.root, planId: opts.planId, questionId, text, now: opts.now });
  if (r.state === 'refused') return r;
  return carry(rest);
}

const leadCalls = (h: Harness): Call[] => h.calls.filter((c) => c.role === 'lead');
const builderCalls = (h: Harness): Call[] => h.calls.filter((c) => c.role === 'builder');

// Each wanted line starts after the one before it.
function inOrder(lines: string[], wants: string[]): void {
  let at = -1;
  for (const w of wants) {
    const i = lines.findIndex((l, j) => j > at && l.startsWith(w));
    assert.ok(i > at, `no line after #${at} starts with: ${w}`);
    at = i;
  }
}

function questionJson(id: string, withRecommendation = true): string {
  const q: Record<string, string> = { id, question: 'Which?' };
  if (withRecommendation) q.recommendation = 'A';
  return json([q]);
}

test('a goal is carried from the lead to a shipped change', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    inOrder(lines, [
      `plan ${id}`, 'align level 0', `planned ${id}: 1 checkpoints, 1 tasks, 1 criteria`,
      'c1 start-tasks t1', 'c1 commit', `shipped ${id} `,
    ]);
    const last = lines[lines.length - 1];
    assert.ok(last.startsWith('tokens '), last);
    assert.ok(last.includes('sessions 3'), last);
    assert.ok(last.includes('human touches 0'), last);
    assert.equal(subject(root), `selfwind: ship ${id}`);
    assert.ok(git(root, ['log', '--format=%s']).split('\n').includes(`selfwind: plan ${id}`));
    assert.equal(existsSync(join(root, goalFile(id))), false);
    const planText = git(root, ['show', `HEAD:plans/${id}.md`]);
    assert.equal(loadPlan(planText).plan?.checkpoints[0].status, 'done');
    const entries = read(ledgerFile(root));
    assert.ok(entries.some((e) => e.kind === 'session' && e.role === 'planner' && e.plan === id && e.checkpoint === ''));
    assert.equal(entries.filter((e) => e.kind === 'shipped').length, 1);
    const leadRun = leadCalls(h)[0];
    assert.equal(leadRun.effort, TWO_LEVELS[0][1]);
    assert.equal(leadRun.cwd, root);
    assert.equal(leadRun.deadlineMs, s.config.deadlines.plan);
    const lead = entries.find((e) => e.kind === 'session' && e.role === 'planner');
    assert.ok(lead?.kind === 'session');
    assert.deepEqual(
      {
        seat: lead.seat, model: lead.model, effort: lead.effort, task: lead.task, outcome: lead.outcome, wall_ms: lead.wall_ms,
        in: lead.in, out: lead.out, cache_read: lead.cache_read, cache_write: lead.cache_write,
      },
      { seat: 'a', model: 'haiku', effort: 'low', task: '', outcome: 'ok', wall_ms: 100, in: 10, out: 5, cache_read: 2, cache_write: 1 },
    );
  });
});

test('principles planner: the lead that plans a goal writes the principles its reply names under the role planner, and the committed plan holds no principles block', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const block = `${'```'}principles\n${JSON.stringify([{ name: 'test-behaviour-not-implementation', change: 'Named the behaviour of t1.' }])}\n${'```'}`;
    const h = harness([`${planOne()}\n${block}`]);
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, [], {}) });
    assert.deepEqual(result, { state: 'shipped' });
    const planner = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'planner');
    assert.deepEqual(
      read(ledgerFile(root)).flatMap((e) => (e.kind === 'principle'
        ? [{ at: e.at, plan: e.plan, role: e.role, name: e.name, change: e.change }] : [])),
      [{ at: planner?.at, plan: id, role: 'planner', name: 'test-behaviour-not-implementation', change: 'Named the behaviour of t1.' }],
    );
    assert.ok(!git(root, ['show', `HEAD:plans/${id}.md`]).includes('```principles'));
  });
});

test('rejected plan: a plan that check rejects is not run and goes back to the lead with its errors', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const bad = planOne().replace('# Plan p1', '# Bad plan').replace('"task": "t1"', '"task": "t9"').replace('"status": "failed"', '"status": "passed"');
    const h = harness([bad, planOne()]);
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    const leads = leadCalls(h);
    assert.equal(leads.length, 2);
    assert.equal(leads[0].model, 'haiku');
    assert.equal(leads[1].model, 'sonnet');
    assert.ok(leads[1].prompt.includes('## Last attempt'));
    const errors = checkNewPlan(bad);
    assert.ok(errors.length >= 2, errors.join(' | '));
    assert.ok(leads[1].prompt.includes(errors.join('\n')));
    assert.equal(builderCalls(h).length, 1);
    assert.equal(git(root, ['log', '--all', '-p']).includes('# Bad plan'), false);
  });
});

test('parks one plan on a question and no other', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1'), planOne()]);
    const lines: string[] = [];
    const first = await startAndCarry({ root, goal: '  Add the first thing  ', ...depsOf(h, s.config, lines) });
    assert.equal(first.result.state, 'parked');
    if (first.result.state !== 'parked') return;
    assert.equal(first.result.questions[0].id, 'q1');
    assert.equal(first.result.questions[0].question, 'Which?');
    assert.ok(first.plan.startsWith('0001-'));
    assert.equal(readFileSync(join(root, goalFile(first.plan)), 'utf8'), 'Add the first thing\n');
    assert.ok(existsSync(join(root, goalFile(first.plan))));
    assert.ok(existsSync(join(root, questionsFile(first.plan))));
    assert.equal(existsSync(join(root, `plans/${first.plan}.md`)), false);
    assert.equal(builderCalls(h).length, 0);
    assert.ok(lines.includes(`parked ${first.plan} q1: Which?`));
    assert.ok(lines.includes('recommendation: A'));

    const second = await startAndCarry({ root, goal: 'Add the second thing', ...depsOf(h, s.config, lines) });
    assert.equal(second.result.state, 'shipped');
    assert.ok(second.plan.startsWith('0002-'));
    assert.equal(readQuestions(root, first.plan)[0].answer, null);

    const leadsBefore = leadCalls(h).length;
    const again = await carry({ root, planId: first.plan, ...depsOf(h, s.config, lines) });
    assert.equal(again.state, 'parked');
    assert.equal(leadCalls(h).length, leadsBefore);
  });
});

test('a touch: an answer is logged as one human touch and carries the plan on', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1'), planOne()]);
    const lines: string[] = [];
    const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    const r = await answerAndCarry({ root, planId: id, questionId: 'q1', text: 'yes', ...depsOf(h, s.config, lines) });
    assert.deepEqual(r, { state: 'shipped' });
    const t = touches(root);
    assert.equal(t.length, 1);
    assert.equal(t[0].plan, id);
    assert.equal(t[0].what, 'answer q1');
    const q = readQuestions(root, id)[0];
    assert.equal(q.answer, 'yes');
    assert.equal(typeof q.answered_at, 'number');
    const prompt = leadCalls(h)[1].prompt;
    assert.ok(prompt.includes('## Answers'));
    assert.ok(prompt.includes('yes'));
    assert.ok(prompt.includes('Your one round of questions is answered. Reply with the plan.'));
  });
});

test('gate answer: an answer in words approves nothing, an accepted gate question approves its gate', async () => {
  const s = settings({ gates: ['merge'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'ship-merge');
    const before = head(root);
    assert.equal(subject(root), `selfwind: plan ${id}`);

    const words = await answerAndCarry({ root, planId: id, questionId: 'ship-merge', text: 'yes', ...depsOf(h, s.config, lines) });
    assert.equal(words.state, 'parked');
    if (words.state !== 'parked') return;
    assert.equal(head(root), before);
    assert.equal(readQuestions(root, id)[0].answer, 'yes');
    assert.equal(words.questions[0].id, 'ship-merge-2');

    const gate = await answerAndCarry({ root, planId: id, questionId: 'ship-merge-2', text: null, ...depsOf(h, s.config, lines) });
    assert.deepEqual(gate, { state: 'shipped' });
    assert.equal(subject(root), `selfwind: ship ${id}`);
    const merge2 = readQuestions(root, id).find((q) => q.id === 'ship-merge-2');
    assert.ok(merge2);
    assert.equal(merge2.answer, merge2.recommendation);
    assert.equal(touches(root).length, 2);
  });
});

test('planIdFor starts at 0001 when there is no plans directory', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Add a version command that prints the version from package.json'), '0001-add-version-command-prints');
    assert.equal(planIdFor(dir, '!!!'), '0001-plan');
  });
});

test('planIdFor is one more than the highest number in plans, whatever the name ends in', async () => {
  await withDir(async (dir) => {
    mkdirSync(join(dir, 'plans'));
    for (const name of ['0001-x.md', '0007-y.questions.json', 'notes.md']) writeFileSync(join(dir, 'plans', name), '');
    assert.equal(planIdFor(dir, '!!!'), '0008-plan');
  });
});

test('planIdFor cuts the slug at 40 characters and takes the first word of a long goal', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'a'.repeat(50)), `0001-${'a'.repeat(40)}`);
    assert.equal(planIdFor(dir, '  Fix: the BUG!  '), '0001-fix');
  });
});

test('short id words: a slug holds at most 4 meaningful words', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Publish selfwind to npm and pypi when a tag is pushed'), '0001-publish-selfwind-npm-pypi');
    assert.equal(planIdFor(dir, 'Give the planner a deadline of its own'), '0001-give-planner-deadline-own');
  });
});

test('short id filler: filler words never stand in a slug', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Attach a repo from the board. Today a plan id is long'), '0001-attach-repo-board');
    assert.equal(planIdFor(dir, 'The a of'), '0001-plan');
  });
});

test('short id sentence: the slug comes from the first sentence only', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Short plan names. Today a plan id is the number'), '0001-short-plan-names');
    assert.equal(planIdFor(dir, 'Board part 3 of 5: new goal from the page'), '0001-board-part-3-5');
  });
});

test('short id first cut: the cut is at whichever of a colon or a full stop comes first', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Rename the flag. Reason: old'), '0001-rename-flag');
    assert.equal(planIdFor(dir, 'Board part 3: new goal. More'), '0001-board-part-3');
  });
});

test('short id squeeze: a line break counts as a space before the cut', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Add a cache.\nKeep it warm'), '0001-add-cache');
  });
});

test('short id length: a slug stays within 40 characters', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Internationalization accessibility documentation configuration'), '0001-internationalization-accessibility');
  });
});

test('short id bug: a bug goal\'s slug starts with bug', async () => {
  await withDir(async (dir) => {
    assert.equal(planIdFor(dir, 'Bug: the selected plan panel has no gap'), '0001-bug-selected-plan-panel');
    assert.equal(planIdFor(dir, 'Bug: the'), '0001-bug');
  });
});

test('short id entry: the start command gives a new plan a short id', async () => {
  await withDir(async (dir) => {
    await withHome(async (home) => {
      mkdirSync(join(home, '.selfwind'), { recursive: true });
      writeFileSync(join(home, '.selfwind', 'seats.json'), '{');
      const r = cliAt(dir, home, ['start', 'Publish selfwind to npm and pypi when a tag is pushed']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, 'plan 0001-publish-selfwind-npm-pypi\nready 0001-publish-selfwind-npm-pypi: selfwind queue carries it on\n');
      assert.equal(existsSync(join(dir, 'plans/0001-publish-selfwind-npm-pypi.goal.txt')), true);
    });
  });
});

test('startGoal refuses a goal of spaces', async () => {
  await withDir(async (dir) => {
    const h = harness([]);
    await assert.rejects(startGoal({ root: dir, goal: '   ', ...depsOf(h, settings().config, []) }), /a goal is needed/);
  });
});

test('carry refuses a plan id that does not match the pattern', async () => {
  await withDir(async (dir) => {
    const h = harness([]);
    await assert.rejects(carry({ root: dir, planId: 'Bad_Id', ...depsOf(h, settings().config, []) }), /invalid plan id: Bad_Id/);
  });
});

test('carry says there is no goal for a plan that has neither a plan file nor a goal file', async () => {
  await withDir(async (dir) => {
    const h = harness([]);
    await assert.rejects(carry({ root: dir, planId: 'p1', ...depsOf(h, settings().config, []) }), /no goal for p1/);
  });
});

test('a second round of questions is refused: the lead on the next level must reply with the plan', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1'), questionJson('q2'), planOne()]);
    const lines: string[] = [];
    const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    const r = await answerAndCarry({ root, planId: id, questionId: 'q1', text: 'yes', ...depsOf(h, s.config, lines) });
    assert.deepEqual(r, { state: 'shipped' });
    const leads = leadCalls(h);
    assert.equal(leads.length, 3);
    assert.equal(leads[2].model, 'sonnet');
    assert.ok(leads[2].prompt.includes('the one round of questions is used'));
    assert.equal(readQuestions(root, id).length, 1);
  });
});

test('a refused reply goes up one level with its errors and writes no questions', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1', false), planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.ok(leadCalls(h)[1].prompt.includes('a question needs a recommendation'));
    assert.equal(existsSync(join(root, questionsFile(id))), false);
  });
});

test('a lead session that is not ok goes up one level with its outcome', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([reply('', { ok: false }), planOne()]);
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.ok(leadCalls(h)[1].prompt.includes('the lead session ended with error'));
    assert.ok(read(ledgerFile(root)).some((e) => e.kind === 'session' && e.role === 'planner' && e.outcome === 'error'));
  });
});

test('a limited lead is asked again on the other seat, and the ledger has its limit line', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([reply('', { ok: false, limited: true }), planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines, { seats: TWO_SEATS, now: () => 1000000 }) });
    assert.deepEqual(result, { state: 'shipped' });
    const leads = leadCalls(h);
    assert.equal(leads[0].seat, 'a');
    assert.equal(leads[1].seat, 'b');
    assert.equal(leads[1].model, 'haiku');
    const limit = read(ledgerFile(root)).find((e) => e.kind === 'limit' && e.seat === 'a');
    assert.equal(limit?.kind === 'limit' ? limit.until : null, 1000000 + 3600000);
    assert.equal(id.startsWith('0001-'), true);
  });
});

test('a limited lead on one seat sleeps until its reset and asks again', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    let clock = 1000000;
    const slept: number[] = [];
    const sleep = async (ms: number): Promise<void> => { slept.push(ms); clock += ms; };
    const h = harness([reply('', { ok: false, limited: true, resetAt: 1000000 + 5000 }), planOne()]);
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines, { now: () => clock, sleep }) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.ok(slept.includes(5000));
    const limit = read(ledgerFile(root)).find((e) => e.kind === 'limit');
    assert.equal(limit?.kind === 'limit' ? limit.until : null, 1005000);
    assert.equal(leadCalls(h).length, 2);
  });
});

test('no level gives a plan: the goal parks on no-plan, and an answer starts a lead with it', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    const h = harness(['I cannot plan this', 'I cannot plan this', planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'no-plan');
    assert.equal(existsSync(join(root, `plans/${id}.md`)), false);
    const r = await answerAndCarry({ root, planId: id, questionId: 'no-plan', text: 'Make it one change.', ...depsOf(h, s.config, lines) });
    assert.deepEqual(r, { state: 'shipped' });
    const prompt = leadCalls(h)[2].prompt;
    assert.ok(prompt.includes('## Answers'));
    assert.ok(prompt.includes('Make it one change.'));
  });
});

const NO_PLAN_QUESTION = 'No lead wrote a plan that passes the check for this goal. What should change about the goal?';
const NO_PLAN_RECOMMENDATION = 'State the goal more narrowly: one change, and how to tell that it works.';
const TIMED_OUT = (): SessionResult => reply('', { ok: false, timedOut: true });

test('planner deadline: a planner that runs past deadlines.plan is killed at that deadline, and not at deadlines.review', async () => {
  const short = settings({ deadlines: { ...defaults().deadlines, plan: 120000, review: 600000 } }, ONE_LEVEL);
  await withRepo(short.files, async (root) => {
    const h = slowPlanner(harness([planOne()]));
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, short.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'no-plan');
    assert.deepEqual(leadCalls(h).map((c) => c.deadlineMs), [120000, 120000]);
    assert.equal(builderCalls(h).length, 0);
    const outcomes = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' && e.role === 'planner' ? [e.outcome] : []));
    assert.deepEqual(outcomes, ['timeout', 'timeout']);
  });

  const long = settings({ deadlines: { ...defaults().deadlines, plan: 600000, review: 120000 } }, ONE_LEVEL);
  await withRepo(long.files, async (root) => {
    const h = slowPlanner(harness([planThree()]));
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, long.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadCalls(h).map((c) => c.deadlineMs), [600000]);
    assert.equal(planReviews(h)[0].deadlineMs, 120000);
  });
});

test('out of time: a goal whose tries all end on a timeout parks on no-plan with the time and the three ways out', async () => {
  const s = settings({ deadlines: { ...defaults().deadlines, plan: 120000 } }, ONE_LEVEL);
  const recommendation = 'Raise deadlines.plan in selfwind.config.json, or give the planner a lower effort there (plan or models.planner), and answer this question: the planner then tries again. Or split the goal into smaller plans and start each on its own.';
  await withRepo(s.files, async (root) => {
    const h = harness([TIMED_OUT(), TIMED_OUT()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions.length, 1);
    const question = 'No lead wrote a plan for this goal: each of its 2 tries ran out of time after 2 minutes (deadlines.plan is 120000). What should change?';
    assert.equal(result.questions[0].id, 'no-plan');
    assert.equal(result.questions[0].question, question);
    assert.equal(result.questions[0].recommendation, recommendation);
    assert.ok(lines.includes(`parked ${id} no-plan: ${question}`), lines.join('\n'));
    assert.ok(lines.includes(`recommendation: ${recommendation}`), lines.join('\n'));
    assert.equal(existsSync(join(root, `plans/${id}.md`)), false);
  });

  const three = settings({ deadlines: { ...defaults().deadlines, plan: 120000 } }, [['haiku', 'low'], ['sonnet', 'high'], ['opus', 'high']]);
  await withRepo(three.files, async (root) => {
    const h = harness([TIMED_OUT(), TIMED_OUT(), TIMED_OUT()]);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, three.config, []) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.ok(result.questions[0].question.includes('each of its 3 tries'), result.questions[0].question);
  });

  const limitedFirst = settings({ deadlines: { ...defaults().deadlines, plan: 120000 } }, ONE_LEVEL);
  await withRepo(limitedFirst.files, async (root) => {
    const h = harness([reply('', { ok: false, limited: true }), TIMED_OUT(), TIMED_OUT()]);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, limitedFirst.config, [], { seats: TWO_SEATS, now: () => 1000000 }) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(leadCalls(h).length, 3);
    assert.ok(result.questions[0].question.includes('each of its 2 tries'), result.questions[0].question);
  });

  assert.equal(
    outOfTime(2, 1800000).question,
    'No lead wrote a plan for this goal: each of its 2 tries ran out of time after 30 minutes (deadlines.plan is 1800000). What should change?',
  );
  assert.ok(outOfTime(2, 90000).question.includes('after 1.5 minutes (deadlines.plan is 90000)'));
  assert.ok(outOfTime(2, 60000).question.includes('after 1 minute (deadlines.plan is 60000)'));
});

test('not only time: when one try ends otherwise, the no-plan question stays as it was', async () => {
  const s = settings({}, ONE_LEVEL);
  const badPlan = planOne().replace('"task": "t1"', '"task": "t9"');
  assert.ok(checkNewPlan(badPlan).length > 0);
  const cases: (string | SessionResult)[][] = [
    [TIMED_OUT(), 'I cannot plan this'],
    [reply('', { ok: false }), TIMED_OUT()],
    [TIMED_OUT(), badPlan],
  ];
  for (const leads of cases) {
    await withRepo(s.files, async (root) => {
      const h = harness(leads);
      const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
      assert.equal(result.state, 'parked');
      if (result.state !== 'parked') return;
      assert.equal(result.questions[0].id, 'no-plan');
      assert.equal(result.questions[0].question, NO_PLAN_QUESTION);
      assert.equal(result.questions[0].recommendation, NO_PLAN_RECOMMENDATION);
    });
  }
});

test('a park of the loop: a builder that is not ok parks the plan on park-c1', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()], () => reply('no', { ok: false }));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'park-c1');
    assert.ok(lines.some((l) => l.startsWith(`parked ${id} park-c1: `)));
    assert.ok(lines.some((l) => l.startsWith('recommendation: ')));
  });
});

// Like harness, but a re-plan that carries the owner's answer gets the plan as it stands.
function answeringLead(h: Harness): Harness {
  const start: Start = async (o) => {
    if (o.role === 'lead' && o.prompt.includes("## The owner's answer")) {
      h.calls.push({ role: o.role, task: '', cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
      return reply(planOne());
    }
    return h.start(o);
  };
  return { calls: h.calls, start };
}

test('park answer: the answer to a park question reaches the lead before any build', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = answeringLead(harness([planOne()], (c) => (++n === 1 ? reply('no', { ok: false }) : buildOk(c))));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    const asked = readQuestions(root, id).find((q) => q.id === 'park-c1');
    assert.ok(asked);
    const before = h.calls.length;
    await answerAndCarry({ root, planId: id, questionId: 'park-c1', text: 'split t1 in two', ...depsOf(h, s.config, lines) });
    const after = h.calls.slice(before);
    assert.equal(after[0].role, 'lead');
    assert.ok(after[0].prompt.includes("## The owner's answer"));
    assert.ok(after[0].prompt.includes(asked.question));
    assert.ok(after[0].prompt.includes('split t1 in two'));
    assert.ok(after.some((c) => c.role === 'builder'));
  });
});

test('park answer: accept sends the recommendation as the answer', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = answeringLead(harness([planOne()], (c) => (++n === 1 ? reply('no', { ok: false }) : buildOk(c))));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    const asked = readQuestions(root, id).find((q) => q.id === 'park-c1');
    assert.ok(asked);
    const before = h.calls.length;
    await answerAndCarry({ root, planId: id, questionId: 'park-c1', text: null, ...depsOf(h, s.config, lines) });
    const after = h.calls.slice(before);
    assert.equal(after[0].role, 'lead');
    assert.ok(after[0].prompt.includes("## The owner's answer"));
    assert.ok(after[0].prompt.includes(asked.recommendation));
  });
});

test('other answers: an answer to a lead\'s question starts no re-plan', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1'), planOne()]);
    const lines: string[] = [];
    const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    const r = await answerAndCarry({ root, planId: id, questionId: 'q1', text: 'yes', ...depsOf(h, s.config, lines) });
    assert.deepEqual(r, { state: 'shipped' });
    assert.equal(h.calls.some((c) => c.prompt.includes('# Re-plan brief')), false);
  });
});

test('other answers: an accepted gate starts no re-plan', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'selfwind-t25-out-'));
  const target = join(outDir, 'released.txt');
  try {
    const release = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(target)}, 'released')`];
    const s = settings({ gates: ['release'], release });
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()]);
      const lines: string[] = [];
      const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
      assert.equal(result.state, 'parked');
      const r = await answerAndCarry({ root, planId: id, questionId: 'ship-release', text: null, ...depsOf(h, s.config, lines) });
      assert.deepEqual(r, { state: 'shipped' });
      assert.equal(existsSync(target), true);
      assert.equal(h.calls.some((c) => c.prompt.includes('# Re-plan brief')), false);
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('carry hands its answer to the run', async () => {
  const s = settings({}, ONE_LEVEL);
  const rec = { id: 'park-c1', question: 'Which?', recommendation: 'A', answer: 'split t1', asked_at: 1, answered_at: 2 };
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.questions.json': JSON.stringify([rec]) }, async (root) => {
    const h = answeringLead(harness([], buildOk));
    const lines: string[] = [];
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    const first = h.calls[0];
    assert.equal(first.role, 'lead');
    assert.ok(first.prompt.includes("## The owner's answer"));
    assert.ok(first.prompt.includes('split t1'));
    assert.ok(first.prompt.includes('Which?'));
  });
});

test('park answer spent: a used answer starts no re-plan', async () => {
  const s = settings({}, ONE_LEVEL);
  const rec = { id: 'park-c1', question: 'Which?', recommendation: 'A', answer: 'split t1', asked_at: 1, answered_at: 2, used_at: 3 };
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.questions.json': JSON.stringify([rec]) }, async (root) => {
    const h = answeringLead(harness([], buildOk));
    const lines: string[] = [];
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(h.calls.some((c) => c.prompt.includes("## The owner's answer")), false);
  });
});

test('park answers, two unused: the run gets the last one and both are marked used', async () => {
  const s = settings({}, ONE_LEVEL);
  const first = { id: 'park-c1', question: 'Which first?', recommendation: 'A', answer: 'take the first', asked_at: 1, answered_at: 2 };
  const second = { id: 'park-c1-2', question: 'Which second?', recommendation: 'A', answer: 'take the second', asked_at: 3, answered_at: 4 };
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.questions.json': JSON.stringify([first, second]) }, async (root) => {
    const h = answeringLead(harness([], buildOk));
    const lines: string[] = [];
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(h.calls[0].role, 'lead');
    const prompt = h.calls[0].prompt;
    assert.ok(prompt.includes('take the second'));
    assert.equal(prompt.includes('take the first'), false);
    const qs = readQuestions(root, 'p1');
    assert.equal(typeof qs[0].used_at, 'number');
    assert.equal(typeof qs[1].used_at, 'number');
  });
});

test('park answer kept: a run that throws leaves the answer unused', async () => {
  const s = settings({}, ONE_LEVEL);
  const rec = { id: 'park-c1', question: 'Which?', recommendation: 'A', answer: 'split t1', asked_at: 1, answered_at: 2 };
  await withRepo(s.files, async (root) => {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans/p1.md'), planOne());
    writeFileSync(join(root, questionsFile('p1')), JSON.stringify([rec]));
    const h = harness([], buildOk);
    await assert.rejects(carry({ root, planId: 'p1', ...depsOf(h, s.config, []) }), /the plan is not committed/);
    assert.equal(readQuestions(root, 'p1')[0].used_at, undefined);
  });
});

const RED_SUITE = [process.execPath, '-e', 'process.exit(1)'];

// Writes the repo's config file, as ship reads it, with the given suite.
function writeConfig(root: string, config: Config, suite: string[] | null): void {
  const file = { ladder: config.ladder, suite, gates: config.gates, release: config.release };
  writeFileSync(join(root, 'selfwind.config.json'), `${JSON.stringify(file, null, 2)}\n`);
}

test('approval kept: a ship that stops before the merge keeps the approval, and the next carry ships with it', async () => {
  const s = settings({ gates: ['merge'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    assert.equal(answer({ root, planId: id, questionId: 'ship-merge', text: null }).state, 'answered');
    writeConfig(root, s.config, RED_SUITE);
    const stopped = await carry({ root, planId: id, ...depsOf(h, s.config, lines) });
    assert.deepEqual(stopped, { state: 'stopped' });
    assert.equal(readQuestions(root, id).find((q) => q.id === 'ship-merge')?.used_at, undefined);
    assert.equal(subject(root), `selfwind: plan ${id}`);
    writeConfig(root, s.config, OK_SUITE);
    const shipped = await carry({ root, planId: id, ...depsOf(h, s.config, lines) });
    assert.deepEqual(shipped, { state: 'shipped' });
    assert.equal(typeof readQuestions(root, id).find((q) => q.id === 'ship-merge')?.used_at, 'number');
  });
});

test('approval used: after the ship the accepted answer is used and approves nothing more', async () => {
  const s = settings({ gates: ['merge'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    const r = await answerAndCarry({ root, planId: id, questionId: 'ship-merge', text: null, ...depsOf(h, s.config, lines) });
    assert.deepEqual(r, { state: 'shipped' });
    assert.equal(typeof readQuestions(root, id).find((q) => q.id === 'ship-merge')?.used_at, 'number');
    assert.deepEqual(approvals(readQuestions(root, id)), []);
  });
});

test('release approval: the merge approval is used while the release waits, and the release approval once it ran', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'selfwind-t25-out-'));
  const target = join(outDir, 'released.txt');
  try {
    const release = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(target)}, 'released')`];
    const s = settings({ gates: ['merge', 'release'], release });
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()]);
      const lines: string[] = [];
      const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
      const parked = await answerAndCarry({ root, planId: id, questionId: 'ship-merge', text: null, ...depsOf(h, s.config, lines) });
      assert.equal(parked.state, 'parked');
      if (parked.state !== 'parked') return;
      assert.equal(parked.questions[0].id, 'ship-release');
      const qs = readQuestions(root, id);
      assert.equal(typeof qs.find((q) => q.id === 'ship-merge')?.used_at, 'number');
      assert.equal(qs.find((q) => q.id === 'ship-release')?.used_at, undefined);
      assert.equal(existsSync(target), false);
      const r = await answerAndCarry({ root, planId: id, questionId: 'ship-release', text: null, ...depsOf(h, s.config, lines) });
      assert.deepEqual(r, { state: 'shipped' });
      assert.equal(typeof readQuestions(root, id).find((q) => q.id === 'ship-release')?.used_at, 'number');
      assert.equal(existsSync(target), true);
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('park answer used: after the run the answer is marked used', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = answeringLead(harness([planOne()], (c) => (++n === 1 ? reply('no', { ok: false }) : buildOk(c))));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    await answerAndCarry({ root, planId: id, questionId: 'park-c1', text: 'split t1 in two', ...depsOf(h, s.config, lines) });
    assert.equal(typeof readQuestions(root, id).find((q) => q.id === 'park-c1')?.used_at, 'number');
    assert.deepEqual(parkAnswers(readQuestions(root, id)), []);
  });
});

test('park again: an answer handed to a run that parks again is used too', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo(s.files, async (root) => {
    const h = answeringLead(harness([planOne()], () => reply('no', { ok: false })));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    const again = await answerAndCarry({ root, planId: id, questionId: 'park-c1', text: 'split t1 in two', ...depsOf(h, s.config, lines) });
    assert.equal(again.state, 'parked');
    const qs = readQuestions(root, id);
    assert.equal(typeof qs.find((q) => q.id === 'park-c1')?.used_at, 'number');
    assert.deepEqual(qs.filter((q) => q.answered_at === null).map((q) => q.id), ['park-c1-2']);
  });
});

test('start records: the goal is written down, the plan id is logged and nothing else happens', async () => {
  await withDir(async (dir) => {
    writeFileSync(join(dir, 'selfwind.config.json'), '{');
    const lines: string[] = [];
    const r = await startGoal({ root: dir, goal: '  Add a thing  ', log: (line) => { lines.push(line); } });
    assert.deepEqual(r, { plan: '0001-add-thing' });
    assert.equal(readFileSync(join(dir, 'plans/0001-add-thing.goal.txt'), 'utf8'), 'Add a thing\n');
    assert.deepEqual(lines, ['plan 0001-add-thing']);
    assert.deepEqual(readdirSync(join(dir, 'plans')), ['0001-add-thing.goal.txt']);
    assert.equal(existsSync(join(dir, '.selfwind')), false);
  });
});

test('the start command writes the goal down, prints two lines and exits 0', async () => {
  await withDir(async (dir) => {
    await withHome(async (home) => {
      mkdirSync(join(home, '.selfwind'), { recursive: true });
      writeFileSync(join(home, '.selfwind', 'seats.json'), '{');
      const r = cliAt(dir, home, ['start', 'Add a thing']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, 'plan 0001-add-thing\nready 0001-add-thing: selfwind queue carries it on\n');
      assert.equal(existsSync(join(dir, 'plans/0001-add-thing.goal.txt')), true);
      assert.equal(existsSync(join(dir, '.selfwind')), false);
    });
  });
});

test('the start command exits 1 for a goal of spaces', async () => {
  await withDir(async (dir) => {
    await withHome(async (home) => {
      const r = cliAt(dir, home, ['start', '   ']);
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes('a goal is needed'), r.stderr);
      assert.equal(existsSync(join(dir, 'plans')), false);
    });
  });
});

test('start tells the daemon: the goal is written down and the daemon is knocked on and named', async () => {
  await withDir(async (dir) => {
    await withHome(async (home) => {
      writeRepos([{ path: dir, branch: 'main' }], home);
      let knocks = 0;
      const holder = await claim(endpointName(home, 'daemon'), { info: () => `pid ${process.pid}`, onKnock: () => { knocks++; } });
      assert.ok(holder, 'the test holds the daemon endpoint');
      try {
        const r = await spawnStart(['start', 'Add a thing'], dir, home);
        assert.equal(r.code, 0, r.stderr);
        assert.equal(r.stdout, 'plan 0001-add-thing\nready 0001-add-thing: the daemon carries it on\n');
        assert.equal(existsSync(join(dir, 'plans/0001-add-thing.goal.txt')), true);
        assert.equal(knocks, 1);
      } finally {
        await holder.close();
      }
    });
  });
});

test('start unlisted: a daemon that does not know this directory is said', async () => {
  await withDir(async (dir) => {
    await withHome(async (home) => {
      let knocks = 0;
      const holder = await claim(endpointName(home, 'daemon'), { info: () => `pid ${process.pid}`, onKnock: () => { knocks++; } });
      assert.ok(holder, 'the test holds the daemon endpoint');
      try {
        const r = await spawnStart(['start', 'Add a thing'], dir, home);
        assert.equal(r.code, 0, r.stderr);
        assert.equal(r.stdout.split('\n')[1], 'ready 0001-add-thing: a daemon runs, but this repo is not on its list: selfwind repos add');
        assert.equal(knocks, 1);
      } finally {
        await holder.close();
      }
    });
  });
});

test('selfwind with no arguments lists the new summary of start', () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t25-home-'));
  try {
    const r = spawnSync(process.execPath, [CLI], {
      cwd: ROOT, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('start "<goal>": write a goal down for the queue'), r.stderr);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('no suite parks the plan on ship-suite and main stays where it was', async () => {
  const s = settings({ suite: null });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    if (result.state !== 'parked') return;
    assert.equal(result.questions[0].id, 'ship-suite');
    assert.equal(subject(root), `selfwind: plan ${id}`);
  });
});

test('a release gate parks on ship-release, and an accepted answer runs the release', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'selfwind-t25-out-'));
  const target = join(outDir, 'released.txt');
  try {
    const release = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(target)}, 'released')`];
    const s = settings({ gates: ['release'], release });
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()]);
      const lines: string[] = [];
      const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
      assert.equal(result.state, 'parked');
      if (result.state !== 'parked') return;
      assert.equal(result.questions[0].id, 'ship-release');
      assert.equal(subject(root), `selfwind: ship ${id}`);
      assert.equal(existsSync(target), false);
      const r = await answerAndCarry({ root, planId: id, questionId: 'ship-release', text: null, ...depsOf(h, s.config, lines) });
      assert.deepEqual(r, { state: 'shipped' });
      assert.equal(existsSync(target), true);
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('stopped: a red suite stops the line and writes no questions', async () => {
  const s = settings({ suite: [process.execPath, '-e', 'process.exit(1)'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'stopped' });
    assert.equal(existsSync(join(root, questionsFile(id))), false);
    assert.ok(lines.includes(`red ${id}: the suite fails on selfwind/${id}`));
  });
});

// A suite that is red while `cond` holds in its working directory: it prints a failing line and exits 1.
function redWhile(cond: string): string[] {
  return [process.execPath, '-e', `const fs = require('node:fs'); if (${cond}) { console.log('✖ old test breaks (1ms)'); process.exit(1); }`];
}

// Red until the fix writes fix.txt, while src/t1.js exists.
const RED_UNTIL_FIX = redWhile("fs.existsSync('src/t1.js') && !fs.existsSync('fix.txt')");
const GOAL = 'Add a thing';
const isFix = (c: Call): boolean => c.prompt.includes('# Ship fix brief');
const fixCalls = (h: Harness): Call[] => h.calls.filter((c) => c.role === 'builder' && isFix(c));
const lastAttempt = (c: Call): string => {
  const i = c.prompt.indexOf('## Last attempt');
  return i < 0 ? '' : c.prompt.slice(i);
};
const subjectsOf = (root: string, ref = 'HEAD'): string[] => git(root, ['log', '--format=%s', ref]).split('\n');
// Fix sessions run `fix`; every other build runs buildOk.
function fixing(fix: (c: Call) => SessionResult): (c: Call) => SessionResult {
  return (c) => (isFix(c) ? fix(c) : buildOk(c));
}

test('ship fix green: a plan whose branch breaks an existing test gets one builder task at the ship and ships once the suite is green', async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()], fixing((c) => {
      writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
      return reply('');
    }));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 1);
    assert.equal(resolve(fixes[0].cwd), resolve(root, '.selfwind', 'work', id));
    assert.ok(fixes[0].prompt.includes('old test breaks'));
    inOrder(lines, [`red ${id}: the suite fails on selfwind/${id}`, `ship fix ${id}: green`, `shipped ${id} `]);
    assert.ok(subjectsOf(root).includes(`selfwind: ${id} ship fix`));
    assert.equal(existsSync(join(root, questionsFile(id))), false);
    const session = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.task === 'ship-fix');
    assert.ok(session?.kind === 'session');
    assert.equal(session.role, 'builder');
    assert.equal(session.outcome, 'ok');
  });
});

test('ship fix fails: a fix that leaves the suite red climbs the builder ladder and the plan stops after the top level', async () => {
  const s = settings({ suite: redWhile('true') }, TWO_LEVELS);
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()], fixing((c) => {
      writeFileSync(join(c.cwd, 'half.txt'), 'half\n');
      return reply('');
    }));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'stopped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.deepEqual(fixes.map((c) => c.model), ['haiku', 'sonnet']);
    assert.ok(lines.includes(`ship fix ${id}: failed on every level`));
    assert.equal(subject(root), `selfwind: plan ${id}`);
    assert.equal(subjectsOf(root, `selfwind/${id}`).some((x) => x.includes('ship fix')), false);
    assert.equal(git(join(root, '.selfwind', 'work', id), ['status', '--porcelain']), '');
  });
});

test('ship fix protected: a fix that changes a protected path is not taken', async () => {
  // The marker is joined at run time: the suite is stored in selfwind.config.json, which must not hold the marker itself.
  const s = settings({ suite: redWhile("!fs.readFileSync('selfwind.config.json', 'utf8').includes('pat' + 'ched')") });
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) {
        const file = join(c.cwd, 'selfwind.config.json');
        writeFileSync(file, `${readFileSync(file, 'utf8')} patched`);
      }
      return reply('');
    }));
    const { plan: id, result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'stopped' });
    assert.equal(subjectsOf(root).some((x) => x.includes('ship fix')), false);
    assert.ok(lastAttempt(fixCalls(h)[1]).includes('changed a protected path: selfwind.config.json'), id);
  });
});

test("ship fix plan file: a fix that changes the plan's own file is not taken", async () => {
  const s = settings({ suite: redWhile(`!fs.readdirSync('plans').some((f) => f.endsWith('.md') && fs.readFileSync('plans/' + f, 'utf8').includes('patched'))`) });
  await withRepo(s.files, async (root) => {
    const id = planIdFor(root, GOAL);
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) {
        const file = join(c.cwd, 'plans', `${id}.md`);
        writeFileSync(file, `${readFileSync(file, 'utf8')} patched`);
      }
      return reply('');
    }));
    const { plan: planned, result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.equal(planned, id);
    assert.deepEqual(result, { state: 'stopped' });
    assert.equal(subjectsOf(root).some((x) => x.includes('ship fix')), false);
    assert.equal(readFileSync(join(root, 'plans', `${id}.md`), 'utf8').includes('patched'), false);
  });
});

test("ship fix note: the next level's brief holds why the level before failed", async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()], fixing(() => reply('')));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'stopped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.ok(fixes[1].prompt.includes('## Last attempt'));
    assert.ok(lastAttempt(fixes[1]).includes('the fix session changed nothing'));
  });
});

test("ship fix not ok: a fix session that ends with an error is reset and the next level's brief names that outcome", async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) {
        writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
        return reply('', { ok: false });
      }
      return reply('');
    }));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'stopped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.ok(lastAttempt(fixes[1]).includes('the fix session ended with error'));
    assert.equal(subjectsOf(root).some((x) => x.includes('ship fix')), false);
  });
});

test('ship fix findings: a green fix whose staged change holds a secret-shaped line is not taken', async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  const key = `AKIA${'ABCDEFGHIJKLMNOP'}`;
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) writeFileSync(join(c.cwd, 'fix.txt'), `key = ${key}\n`);
      return reply('');
    }));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'stopped' });
    assert.ok(lastAttempt(fixCalls(h)[1]).includes('fix.txt:1 aws-access-key-id'));
    assert.equal(subjectsOf(root).some((x) => x.includes('ship fix')), false);
  });
});

test('ship fix limit: a limited fix session writes a limit line and the same level runs again', async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) return reply('', { ok: false, limited: true });
      writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
      return reply('');
    }));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, [], { seats: TWO_SEATS, now: () => 1000000 }) });
    assert.deepEqual(result, { state: 'shipped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.deepEqual(fixes.map((c) => c.model), ['haiku', 'haiku']);
    assert.deepEqual(fixes.map((c) => c.seat), ['b', 'a']);
    assert.ok(read(ledgerFile(root)).some((e) => e.kind === 'limit' && e.seat === 'b'));
  });
});

test('ship fix wait: while no seat is free the fix sleeps until a seat frees and then runs', async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    let clock = 1000000;
    const slept: number[] = [];
    const sleep = async (ms: number): Promise<void> => { slept.push(ms); clock += ms; };
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) return reply('', { ok: false, limited: true, resetAt: clock + 5000 });
      writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
      return reply('');
    }));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, [], { now: () => clock, sleep }) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.ok(slept.includes(5000));
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.equal(fixes[1].model, 'haiku');
  });
});

test("ship fix red note: after a red fix the next level's brief says the suite is still red and names the failing tests", async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  await withRepo(s.files, async (root) => {
    let n = 0;
    const h = harness([planOne()], fixing((c) => {
      n++;
      if (n === 1) writeFileSync(join(c.cwd, 'half.txt'), 'half\n');
      return reply('');
    }));
    const { result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'stopped' });
    const fixes = fixCalls(h);
    assert.equal(fixes.length, 2);
    assert.ok(lastAttempt(fixes[1]).includes('the suite is still red'));
    assert.ok(lastAttempt(fixes[1]).includes('old test breaks'));
  });
});

test('ship fix quiet log: no line the fix logs holds suite output', async () => {
  const suite = [process.execPath, '-e', "console.log('✖ old test breaks (1ms)'); console.log('suite-marker-output'); process.exit(1)"];
  const s = settings({ suite });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()], fixing((c) => {
      writeFileSync(join(c.cwd, 'half.txt'), 'half\n');
      return reply('');
    }));
    const lines: string[] = [];
    const { plan: id } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, lines) });
    assert.ok(lines.includes(`ship fix ${id} level 0: red`));
    assert.equal(lines.filter((l) => l.includes('suite-marker-output')).length, 1);
  });
});

test('ship fix once: a second red ship after a green fix stops the plan without another fix', async () => {
  await withDir(async (dir) => {
    const flag = join(dir, 'flag').replace(/\\/g, '/');
    const suite = [process.execPath, '-e', `const fs = require('node:fs'); if (fs.existsSync('fix.txt') && !fs.existsSync('${flag}')) { fs.writeFileSync('${flag}', 'x'); process.exit(0); } console.log('✖ old test breaks (1ms)'); process.exit(1);`];
    const s = settings({ suite });
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()], fixing((c) => {
        writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
        return reply('');
      }));
      const { plan: id, result } = await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, []) });
      assert.deepEqual(result, { state: 'stopped' });
      assert.equal(fixCalls(h).length, 1);
      assert.ok(subjectsOf(root, `selfwind/${id}`).some((x) => x.includes('ship fix')));
      assert.equal(subjectsOf(root).some((x) => x.includes('ship fix')), false);
    });
  });
});

test('--plan carries a plan that is committed to shipped, with no lead session', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(leadCalls(h).length, 0);
    assert.equal(subject(root), 'selfwind: ship 0001-manual');
  });
});

test('answer refused: an unknown question id, an answered question and no questions file change nothing', async () => {
  const open = { id: 'q1', question: 'Which?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null };
  const done = { ...open, answer: 'B', answered_at: 2 };
  const cases: { files: Record<string, string>; id: string; text: string; detail: string }[] = [
    { files: { 'plans/p1.questions.json': JSON.stringify([open]) }, id: 'nope', text: 'x', detail: 'unknown question nope' },
    { files: { 'plans/p1.questions.json': JSON.stringify([done]) }, id: 'q1', text: 'x', detail: 'already answered: q1' },
    { files: {}, id: 'q1', text: 'x', detail: 'unknown question q1' },
  ];
  for (const c of cases) {
    const s = settings();
    await withRepo({ ...s.files, ...c.files }, async (root) => {
      const h = harness([]);
      const planId = 'p1';
      const before = existsSync(join(root, questionsFile(planId))) ? readFileSync(join(root, questionsFile(planId)), 'utf8') : null;
      const r = await answer({ root, planId, questionId: c.id, text: c.text, ...depsOf(h, s.config, []) });
      assert.deepEqual(r, { state: 'refused', detail: c.detail });
      const after = existsSync(join(root, questionsFile(planId))) ? readFileSync(join(root, questionsFile(planId)), 'utf8') : null;
      assert.equal(after, before);
      assert.equal(touches(root).length, 0);
      assert.equal(h.calls.length, 0);
    });
  }
});

test('one of two: an answer to the first open question parks on the second and starts no session', async () => {
  const q = (id: string) => ({ id, question: `Q ${id}?`, recommendation: 'A', answer: null, asked_at: 1, answered_at: null });
  const s = settings();
  await withRepo({ ...s.files, 'plans/p1.questions.json': JSON.stringify([q('q1'), q('q2')]) }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const r = await answerAndCarry({ root, planId: 'p1', questionId: 'q1', text: 'yes', ...depsOf(h, s.config, lines) });
    assert.equal(r.state, 'parked');
    if (r.state !== 'parked') return;
    assert.deepEqual(r.questions.map((x) => x.id), ['q2']);
    assert.equal(touches(root).length, 1);
    assert.equal(h.calls.length, 0);
    assert.ok(lines.some((l) => l.startsWith('parked p1 q2: ')));
  });
});

test('the usage of start and answer exits 2 through the real entry point', () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t25-home-'));
  try {
    const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], {
      cwd: ROOT, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    const startUsage = 'usage: selfwind start "<goal>"';
    const answerUsage = 'usage: selfwind answer <plan> <question id> <text> | --accept';
    for (const args of [['start'], ['start', 'one', 'two'], ['start', '--plan'], ['start', '--plan', 'Bad_Id'], ['start', '--plan', 'p1']]) {
      const r = run(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes(startUsage), r.stderr);
    }
    for (const args of [['answer', 'p1', 'q1'], ['answer', 'p1', 'q1', '--accept', 'more'], ['answer', 'Bad_Id', 'q1', 'yes']]) {
      const r = run(args);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes(answerUsage), r.stderr);
    }
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the answer command through the real entry point parks, writes, and refuses', async () => {
  const q = (id: string) => ({ id, question: `Q ${id}?`, recommendation: 'A', answer: null, asked_at: 1, answered_at: null });
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t25-home-'));
  try {
    await withRepo({ 'plans/p1.questions.json': JSON.stringify([q('q1'), q('q2')]) }, async (root) => {
      const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], {
        cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
      });
      const parked = run(['answer', 'plans\\p1.md', 'q1', 'two', 'words']);
      assert.equal(parked.status, 0, parked.stderr);
      const out = parked.stdout.split('\n');
      assert.equal(out[0], 'answered p1 q1');
      assert.ok(out.some((l) => l.startsWith('parked p1 q2: ')), parked.stdout);
      assert.ok(out.includes('answer: selfwind answer p1 <question id> <text> | --accept'));
      assert.equal(readQuestions(root, 'p1')[0].answer, 'two words');
      assert.equal(touches(root).length, 1);

      const unknown = run(['answer', 'p1', 'nope', 'yes']);
      assert.equal(unknown.status, 1);
      assert.ok(unknown.stderr.includes('unknown question nope'), unknown.stderr);
    });
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

function cliAt(cwd: string, home: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

// Starts the real entry point with spawn, so the test can answer a knock while the command runs.
function spawnStart(args: string[], cwd: string, home: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd, windowsHide: true, timeout: 30000, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c: string) => { stdout += c; });
    child.stderr.on('data', (c: string) => { stderr += c; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function withHome(body: (home: string) => Promise<void>): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t25-home-'));
  try {
    await body(home);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('the plan commit holds only the plan file when the plan parks on ship-suite', async () => {
  const s = settings({ suite: null });
  await withRepo(s.files, async (root) => {
    writeFileSync(join(root, 'other.txt'), 'other\n');
    git(root, ['add', '--', 'other.txt']);
    const h = harness([planOne()]);
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.equal(result.state, 'parked');
    const commit = git(root, ['log', '-1', '--format=%H', `--grep=selfwind: plan ${id}`]).trim();
    assert.deepEqual(git(root, ['show', '--name-only', '--format=', commit]).trim().split('\n'), [`plans/${id}.md`]);
    const staged = git(root, ['status', '--porcelain']).split('\n').filter((l) => l.endsWith('other.txt'));
    assert.equal(staged.length, 1);
    assert.ok(staged[0].startsWith('A '), staged[0]);
  });
});

test('the plan commit holds the plan file and the questions file after a question is answered', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([questionJson('q1'), planOne()]);
    const { plan: id } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    const r = await answerAndCarry({ root, planId: id, questionId: 'q1', text: 'yes', ...depsOf(h, s.config, []) });
    assert.deepEqual(r, { state: 'shipped' });
    const commit = git(root, ['log', '-1', '--format=%H', `--grep=selfwind: plan ${id}`]).trim();
    const files = git(root, ['show', '--name-only', '--format=', commit]).trim().split('\n').sort();
    assert.deepEqual(files, [`plans/${id}.md`, `plans/${id}.questions.json`].sort());
  });
});

test('answer --accept through the entry point takes the recommendation and keeps the open question parked', async () => {
  const q = (id: string) => ({ id, question: `Q ${id}?`, recommendation: `Rec ${id}`, answer: null, asked_at: 1, answered_at: null });
  await withHome(async (home) => {
    await withRepo({ 'plans/p1.questions.json': JSON.stringify([q('q1'), q('q2'), q('q3')]) }, async (root) => {
      assert.equal(cliAt(root, home, ['answer', 'p1', 'q1', 'two', 'words']).status, 0);
      const acc = cliAt(root, home, ['answer', 'p1', 'q2', '--accept']);
      assert.equal(acc.status, 0, acc.stderr);
      assert.ok(acc.stdout.split('\n').some((l) => l.startsWith('parked p1 q3: ')), acc.stdout);
      assert.equal(readQuestions(root, 'p1')[1].answer, 'Rec q2');
    });
  });
});

test('answer on a questions file that is not a list exits 1 with its error', async () => {
  const s = settings();
  await withHome(async (home) => {
    await withRepo({ ...s.files, 'plans/p1.questions.json': '{}' }, async (root) => {
      const r = cliAt(root, home, ['answer', 'p1', 'q1', 'yes']);
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes('cannot read plans/p1.questions.json'), r.stderr);
    });
  });
});

test('selfwind with no arguments lists start and answer with their summaries', () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-t25-home-'));
  try {
    const r = spawnSync(process.execPath, [CLI], {
      cwd: ROOT, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes(startSummary), r.stderr);
    assert.ok(r.stderr.includes(answerSummary), r.stderr);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

const planReviews = (h: Harness): Call[] => h.calls.filter((c) => c.prompt.includes('# Plan review brief'));

// Like harness, but the first review of a plan fails with the given reasons.
function failingPlanReview(h: Harness, reasons: string[]): Harness {
  let failed = false;
  const start: Start = async (o) => {
    if (!failed && o.prompt.includes('# Plan review brief')) {
      failed = true;
      h.calls.push({ role: o.role, task: '', cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
      return reply(verdict(false, reasons));
    }
    return h.start(o);
  };
  return { calls: h.calls, start };
}

// Like the harness it wraps, but a lead whose session may run less than 300000 ms ends on a timeout: a planner that needs longer.
function slowPlanner(h: Harness): Harness {
  const start: Start = async (o) => {
    if (o.role === 'lead' && o.deadlineMs < 300000) {
      h.calls.push({ role: o.role, task: '', cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
      return reply('', { ok: false, timedOut: true });
    }
    return h.start(o);
  };
  return { calls: h.calls, start };
}

test('plan review first: a new plan is read by one review session before its first builder', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-manual.md': planThree() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(h.calls.map((c) => c.role), ['reviewer', 'builder', 'builder', 'builder', 'reviewer']);
    assert.equal(planReviews(h).length, 1);
    assert.equal(planReviews(h)[0], h.calls[0]);
    assert.equal(h.calls[0].cwd, root);
    inOrder(lines, ['plan review round 1', 'plan review passed', 'c1 start-tasks']);
    const sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [`${e.role} ${e.plan}`] : []));
    assert.equal(sessions[0], 'plan-reviewer 0001-manual');
  });
  await withRepo(s.files, async (root) => {
    const h = harness([planThree()]);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(h.calls.map((c) => c.role), ['lead', 'reviewer', 'builder', 'builder', 'builder', 'reviewer']);
    assert.equal(planReviews(h)[0], h.calls[1]);
  });
});

test('plan review skipped: a plan whose branch exists and a plan with a park question are not read again', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    git(root, ['branch', 'selfwind/0001-manual']);
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(planReviews(h).length, 0);
    assert.equal(lines.some((l) => l.startsWith('plan review')), false);
    assert.equal(h.calls[0].role, 'builder');
    assert.deepEqual(routeLines(root, '0001-manual'), []);
    assert.equal(lines.some((l) => l.startsWith('route ') || l.startsWith('use check')), false);
  });
  const spent = { id: 'park-c1', question: 'Which?', recommendation: 'A', answer: 'split t1', asked_at: 1, answered_at: 2, used_at: 3 };
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.questions.json': JSON.stringify([spent]) }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(planReviews(h).length, 0);
    assert.equal(lines.some((l) => l.startsWith('plan review')), false);
    assert.equal(h.calls[0].role, 'builder');
    assert.deepEqual(routeLines(root, 'p1'), []);
    assert.equal(lines.some((l) => l.startsWith('route ') || l.startsWith('use check')), false);
  });
});

test('plan review rewrite: the plan a lead rewrote after a failed review is the plan that is built', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-manual.md': planThree() }, async (root) => {
    const rewritten = planThree().replace('Test goal.', 'Rewritten goal.');
    const h = failingPlanReview(harness([rewritten]), ['t1: a rule has no test.']);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    inOrder(lines, ['plan review round 1', 'plan review failed (1)', 'plan fix level 0', 'plan rewritten after review', 'c1 start-tasks']);
    assert.equal(lines.some((l) => l.startsWith('plan review round 2') || l.startsWith('plan review passed')), false);
    assert.equal(planReviews(h).length, 1);
    assert.ok(builderCalls(h)[0].prompt.includes('Rewritten goal.'));
    assert.ok(git(root, ['show', 'HEAD:plans/0001-manual.md']).includes('Rewritten goal.'));
    assert.ok(git(root, ['log', '--format=%s']).split('\n').includes('selfwind: plan 0001-manual after review'));
  });
});

test('plan review is no gate: a plan that fails its review and gets no rewrite is still built and ships', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-manual.md': planThree() }, async (root) => {
    const h = failingPlanReview(harness(['I cannot fix this.', 'Neither can I.']), ['t1: a rule has no test.']);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    inOrder(lines, [
      'plan review round 1', 'plan review failed (1)', 'plan fix level 0', 'plan fix level 1',
      'plan review: no rewrite, building as it is', 'c1 start-tasks', 'shipped 0001-manual ',
    ]);
    assert.equal(planReviews(h).length, 1);
    assert.equal(builderCalls(h).length, 3);
    assert.equal(git(root, ['log', '--format=%s']).split('\n').includes('selfwind: plan 0001-manual after review'), false);
    const failed = read(ledgerFile(root)).filter((e) => e.kind === 'review');
    assert.equal(failed.length, 1);
    assert.equal(failed[0].kind === 'review' ? `${failed[0].plan} ${failed[0].checkpoint}|${failed[0].reasons}` : '', '0001-manual |t1: a rule has no test.');
  });
});

// The pair of each lead session, in the order they started.
const leadPairs = (h: Harness): string[] => leadCalls(h).map((c) => `${c.model}/${c.effort}`);

test('planner plans: the lead that plans a goal runs on the pair of plan when the planner has no list of its own', async () => {
  const s = settings({ models: {}, plan: ['p0', 'max'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadPairs(h), ['p0/max']);
    const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'planner' && e.plan === id);
    assert.equal(line?.kind === 'session' ? `${line.model}/${line.effort}` : '', 'p0/max');
  });
});

test('align use suite: a lead plan whose use is the suite goes back to the lead with the reason', async () => {
  const s = settings({ models: { planner: [['p0', 'max']] } });
  await withRepo(s.files, async (root) => {
    // The first "node" in the text is the use of c1; it is replaced with the suite's own executable.
    const suiteUse = planOne().replace('"node",', `${JSON.stringify(OK_SUITE[0])},`);
    assert.ok(checkNewPlan(suiteUse, OK_SUITE).some((e) => e.startsWith('c1:')));
    const h = harness([suiteUse, planOne()]);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadPairs(h), ['p0/max', 'p0/max']);
    assert.ok(leadCalls(h)[1].prompt.includes('## Last attempt'));
    assert.ok(leadCalls(h)[1].prompt.includes(checkNewPlan(suiteUse, OK_SUITE).join('\n')));
  });
});

test('planner twice: a planner of one pair plans a goal a second time with the errors of the first plan, and the goal parks after that', async () => {
  const s = settings({ models: { planner: [['p0', 'max']] } });
  await withRepo(s.files, async (root) => {
    const bad = planOne().replace('"status": "failed"', '"status": "passed"');
    const h = harness([bad, planOne()]);
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadPairs(h), ['p0/max', 'p0/max']);
    assert.ok(checkNewPlan(bad).length > 0);
    assert.ok(leadCalls(h)[1].prompt.includes(`## Last attempt`));
    assert.ok(leadCalls(h)[1].prompt.includes(checkNewPlan(bad).join('\n')));
    inOrder(lines, ['align level 0', 'align level 1', 'planned ']);
  });
  // Two replies that are no plan: the goal parks on no-plan, and no third session starts.
  await withRepo(s.files, async (root) => {
    const h = harness(['I cannot plan this', 'Nor can I']);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.equal(result.state === 'parked' ? result.questions[0].id : result.state, 'no-plan');
    assert.deepEqual(leadPairs(h), ['p0/max', 'p0/max']);
  });
});

test('planner in turn: a planner of more than one pair plans a goal once on each pair', async () => {
  const s = settings({ models: { planner: [['p0', 'low'], ['p1', 'high'], ['p2', 'max']] } });
  await withRepo(s.files, async (root) => {
    const h = harness(['I cannot plan this', 'Nor can I', 'Neither can I']);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.equal(result.state === 'parked' ? result.questions[0].id : result.state, 'no-plan');
    assert.deepEqual(leadPairs(h), ['p0/low', 'p1/high', 'p2/max']);
  });
});

// A bug plan: the title carries the bug mark and the one criterion is named reproduce.
function bugOne(): string {
  return planOne().replace('# Plan p1', '# Bug: p1').replace('"id": "t1-run"', '"id": "reproduce"');
}

function bugThree(): string {
  return planThree().replace('# Plan p3', '# Bug: p1').replace('"id": "t1-run"', '"id": "reproduce"');
}

// A builder for bugOne: it builds and pins reproduce correctly.
function bugBuild(c: Call): SessionResult {
  writeBuild(c.cwd, c.task, moduleSource(1));
  return reply(json([{ id: c.task === 't1' ? 'reproduce' : `${c.task}-run`, find: 'return 1;', replace: 'return 2;' }]));
}

test('bug goal plan: the plan of a bug goal without the bug mark goes back to the lead with the error, and a bug plan with reproduce ships', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([planOne(), bugOne()], bugBuild);
    const { plan, result } = await startAndCarry({ root, goal: 'Bug: run returns two', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(leadCalls(h).length, 2);
    assert.equal(checkNewPlan(planOne()).length, 0);
    assert.ok(leadCalls(h)[1].prompt.includes('## Last attempt'));
    assert.ok(leadCalls(h)[1].prompt.includes(bugGoalErrors('Bug: x', planOne()).join('\n')));
    assert.equal(git(root, ['show', `HEAD:plans/${plan}.md`]).split('\n')[0], '# Bug: p1');
  });
});

test('bug rewrite: a rewrite after a failed review that drops the bug mark is not taken', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/0001-bug.md': bugThree() }, async (root) => {
    const r = bugThree().replace('# Bug: p1', '# Plan p1').replace('Test goal.', 'Rewritten goal.');
    const h = failingPlanReview(harness([r, r], bugBuild), ['t1: a rule has no test.']);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-bug', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    inOrder(lines, ['plan fix level 0', 'plan fix level 1', 'plan review: no rewrite, building as it is']);
    assert.equal(git(root, ['log', '--format=%s']).split('\n').includes('selfwind: plan 0001-bug after review'), false);
    assert.equal(git(root, ['show', 'HEAD:plans/0001-bug.md']).split('\n')[0], '# Bug: p1');
    assert.equal(builderCalls(h)[0].prompt.includes('Rewritten goal.'), false);
    const onDisk = readFileSync(join(root, 'plans', '0001-bug.md'), 'utf8');
    assert.equal(onDisk.split('\n')[0], '# Bug: p1');
    assert.equal(onDisk.includes('Rewritten goal.'), false);
    assert.equal(git(root, ['log', '--all', '-p']).includes('Rewritten goal.'), false);
  });
});

test('priority start: a bug goal with Priority: high. gets the priority file, and no other goal does', async () => {
  await withRepo({}, async (root) => {
    const { plan: id } = await startGoal({ root, goal: '  Bug: run returns two. Priority: high.' });
    assert.equal(readFileSync(join(root, goalFile(id)), 'utf8'), 'Bug: run returns two. Priority: high.\n');
    assert.equal(readFileSync(join(root, `plans/${id}.priority`), 'utf8'), 'high\n');
    const plain = await startGoal({ root, goal: 'Bug: run returns two.' });
    assert.equal(existsSync(join(root, `plans/${plain.plan}.priority`)), false);
    const feature = await startGoal({ root, goal: 'Add x. Priority: high.' });
    assert.equal(existsSync(join(root, `plans/${feature.plan}.priority`)), false);
  });
});

test('priority kept: the priority file is committed with the plan and outlives a revert of the ship', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([bugOne()], (c) => {
      writeBuild(c.cwd, c.task, moduleSource(1));
      return reply(json([{ id: 'reproduce', find: 'return 1;', replace: 'return 2;' }]));
    });
    const { plan: id, result } = await startAndCarry({ root, goal: 'Bug: run returns two. Priority: high.', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    const planCommits = git(root, ['log', '--format=%H%x09%s']).split('\n').filter((l) => l.endsWith(`\tselfwind: plan ${id}`));
    assert.equal(planCommits.length, 1);
    const hash = planCommits[0].split('\t')[0];
    assert.deepEqual(
      git(root, ['show', '--name-only', '--format=', hash]).split('\n').filter((l) => l !== '').sort(),
      [`plans/${id}.md`, `plans/${id}.priority`].sort(),
    );
    assert.equal(git(root, ['show', `HEAD:plans/${id}.priority`]), 'high\n');
    const reverted = revertShip(root, 'test', 0);
    assert.equal('error' in reverted, false);
    assert.equal(readFileSync(join(root, `plans/${id}.priority`), 'utf8'), 'high\n');
    assert.deepEqual(markOf(root, id), { bug: true, high: true });
  });
});

// A kept goal of a plan, written where the accept of a plan keeps it.
function keepGoalText(root: string, planId: string, text: string): void {
  mkdirSync(join(root, '.selfwind', 'goals'), { recursive: true });
  writeFileSync(join(root, '.selfwind', 'goals', `${planId}.txt`), `${text}\n`);
}

const planCommit = (root: string, id: string): string => git(root, ['log', '-1', '--format=%H', `--grep=selfwind: plan ${id}`]).trim();

test('ticket reply goal: a goal is planned with all its replies, read ones too, and the accepted plan commits the replies marked read', async () => {
  const s = settings();
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const { plan: id } = await startGoal({ root, goal: 'Add a thing' });
    writeReplies(root, id, [{ text: 'Old reply.', at: 1, used_at: 2 }, { text: 'New reply.', at: 3 }]);
    const result = await carry({ root, planId: id, ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    const prompt = leadCalls(h)[0].prompt;
    assert.ok(prompt.includes('Old reply.') && prompt.includes('New reply.'));
    const commit = planCommit(root, id);
    const kept = JSON.parse(git(root, ['show', `${commit}:plans/${id}.replies.json`]));
    assert.equal(kept[0].used_at, 2);
    assert.equal(typeof kept[1].used_at, 'number');
  });
});

test('ticket reply ready: a Ready plan whose build has not begun is planned again from its kept goal and its unread replies', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/p1.md': planOne() }, async (root) => {
    keepGoalText(root, 'p1', 'Kept goal of p1.');
    writeReplies(root, 'p1', [{ text: 'Also do X.', at: 5 }]);
    const h = harness([planOne()]);
    const result = await carry({ root, planId: 'p1', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    const prompt = leadCalls(h)[0].prompt;
    assert.ok(prompt.includes('Kept goal of p1.') && prompt.includes('Also do X.'));
    assert.ok(planCommit(root, 'p1') !== '');
    assert.equal(existsSync(join(root, goalFile('p1'))), false);
    assert.equal(typeof readReplies(root, 'p1')[0].used_at, 'number');
  });
  await withRepo({ ...s.files, 'plans/p1.md': planOne() }, async (root) => {
    writeReplies(root, 'p1', [{ text: 'Also do X.', at: 5 }]);
    const h = harness([planOne()]);
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, []) });
    assert.ok(leadCalls(h)[0].prompt.includes('Test goal.'));
  });
});

test('ticket reply built: a plan whose build has begun is not planned again, and its goal file is not written', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'plans/p1.md': planOne() }, async (root) => {
    git(root, ['branch', 'selfwind/p1']);
    keepGoalText(root, 'p1', 'Kept goal of p1.');
    writeReplies(root, 'p1', [{ text: 'Late reply.', at: 5 }]);
    const h = harness([]);
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, []) });
    assert.equal(existsSync(join(root, goalFile('p1'))), false);
    assert.equal(read(ledgerFile(root)).some((e) => e.kind === 'session' && e.role === 'planner'), false);
    assert.equal(h.calls.some((c) => c.role === 'lead' && c.prompt.includes('# Lead brief')), false);
  });
});

test('ticket reply parks: when the planning again parks on questions, the plan and the goal file stay, the reply stays unread, and the carry after the answer plans again', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/p1.md': planOne() }, async (root) => {
    keepGoalText(root, 'p1', 'Kept goal of p1.');
    writeReplies(root, 'p1', [{ text: 'Also do X.', at: 5 }]);
    const before = readFileSync(join(root, 'plans/p1.md'), 'utf8');
    const h = harness([questionJson('q1'), planOne()]);
    const parked = await carry({ root, planId: 'p1', ...depsOf(h, s.config, []) });
    assert.equal(parked.state, 'parked');
    assert.equal(readFileSync(join(root, 'plans/p1.md'), 'utf8'), before);
    assert.equal(readFileSync(join(root, goalFile('p1')), 'utf8').trim(), 'Kept goal of p1.');
    assert.equal(readReplies(root, 'p1')[0].used_at, undefined);

    const answered = await answerAndCarry({ root, planId: 'p1', questionId: 'q1', text: 'split it in two', ...depsOf(h, s.config, []) });
    assert.deepEqual(answered, { state: 'shipped' });
    const prompt = leadCalls(h)[1].prompt;
    assert.ok(prompt.includes('Also do X.') && prompt.includes('split it in two'));
    assert.equal(typeof readReplies(root, 'p1')[0].used_at, 'number');
  });
});

test('ticket reply needs answer: a reply never unparks a plan with an open question', async () => {
  const s = settings();
  const open = { id: 'q1', question: 'Which?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null };
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.questions.json': JSON.stringify([open]) }, async (root) => {
    writeReplies(root, 'p1', [{ text: 'Also do X.', at: 5 }]);
    const h = harness([]);
    const result = await carry({ root, planId: 'p1', ...depsOf(h, s.config, []) });
    assert.equal(result.state, 'parked');
    assert.equal(h.calls.length, 0);
    assert.equal(existsSync(join(root, goalFile('p1'))), false);
    assert.equal(readReplies(root, 'p1')[0].used_at, undefined);
  });
});

test('ticket reply none: a Ready plan without unread replies is not planned again, and a goal file that stands is not written over', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'plans/p1.md': planOne() }, async (root) => {
    writeReplies(root, 'p1', [{ text: 'Old one.', at: 1, used_at: 2 }]);
    const h = harness([]);
    const lines: string[] = [];
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(existsSync(join(root, goalFile('p1'))), false);
    assert.equal(h.calls.some((c) => c.role === 'lead'), false);
    assert.equal(read(ledgerFile(root)).some((e) => e.kind === 'session' && e.role === 'planner'), false);
    assert.equal(lines.includes('replan p1: replies'), false);
  });
  await withRepo({ ...s.files, 'plans/p1.md': planOne(), 'plans/p1.goal.txt': 'Other text.\n' }, async (root) => {
    writeReplies(root, 'p1', [{ text: 'New one.', at: 5 }]);
    const h = harness([planOne()]);
    const lines: string[] = [];
    await carry({ root, planId: 'p1', ...depsOf(h, s.config, lines) });
    assert.equal(lines.includes('replan p1: replies'), false);
    assert.ok(leadCalls(h)[0].prompt.includes('Other text.'));
  });
});

test('board image goal file: startGoal with images copies them as goal-1 and goal-2 into the plan\'s attachments folder and writes the goal file once with the Image lines, and without images writes the goal as before', async () => {
  await withDir(async (dir) => {
    const src = join(dir, 'src');
    mkdirSync(src);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(8)]);
    const one = join(src, 'idea-1.png');
    const two = join(src, 'idea-2.jpg');
    writeFileSync(one, png);
    writeFileSync(two, jpeg);
    const { plan } = await startGoal({ root: dir, goal: '  Add a thing  ', images: [one, two] });
    assert.equal(plan, '0001-add-thing');
    const kept = join(dir, '.selfwind', 'attachments', plan);
    assert.deepEqual(readFileSync(join(kept, 'goal-1.png')), png);
    assert.deepEqual(readFileSync(join(kept, 'goal-2.jpg')), jpeg);
    assert.equal(
      readFileSync(join(dir, goalFile(plan)), 'utf8'),
      `Add a thing\n\nImage: ${join(kept, 'goal-1.png')}\nImage: ${join(kept, 'goal-2.jpg')}\n`,
    );

    const bare = await startGoal({ root: dir, goal: 'Another thing', images: [] });
    assert.equal(bare.plan, '0002-another-thing');
    assert.equal(readFileSync(join(dir, goalFile(bare.plan)), 'utf8'), 'Another thing\n');
    assert.equal(existsSync(join(dir, '.selfwind', 'attachments', bare.plan)), false);
  });
});

// One checkpoint c1 with three tasks t1, t2 and t3, each with its own module, test and criterion.
function planThree(): string {
  const tasks = ['t1', 't2', 't3'].map((id) => ({ id, checkpoint: 'c1', title: `Task ${id}`, owns: [`src/${id}.js`, `test/${id}.test.js`], waits: [], why: 'test', rules: [{ rule: `The module of ${id} returns one.`, test: `${id} returns one` }] }));
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criteria = ['t1', 't2', 't3'].map((id) => ({
    id: `${id}-run`, task: id, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${id} returns`, `test/${id}.test.js`],
    mutation: { file: `src/${id}.js`, intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }));
  return [
    '# Plan p3', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

const THREE_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high'], ['opus', 'max']];
const routeLines = (root: string, planId: string): string[] =>
  read(ledgerFile(root)).flatMap((e) => (e.kind === 'route' && e.plan === planId ? [`${e.route} ${e.tasks}`] : []));
const sessionRoles = (root: string): string[] => read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e.role] : []));

test('short route carry: a plan of one task ships with a route line short with 1 task, no plan-reviewer session and no plan fix, its first builder on the second builder pair', async () => {
  const s = settings({}, THREE_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(routeLines(root, '0001-manual'), ['short 1']);
    const roles = sessionRoles(root);
    assert.equal(roles.includes('plan-reviewer'), false);
    assert.equal(roles.includes('lead'), false);
    assert.equal(planReviews(h).length, 0);
    assert.equal(lines.some((l) => l.startsWith('plan review') || l.startsWith('plan fix')), false);
    assert.equal(builderCalls(h)[0].model, 'sonnet');
  });
});

test('normal route carry: a plan of three tasks is read by the plan review before its first builder, which runs on the first builder pair', async () => {
  const s = settings({}, THREE_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planThree() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(routeLines(root, '0001-manual'), ['normal 3']);
    assert.equal(planReviews(h).length, 1);
    inOrder(lines, ['plan review round 1', 'plan review passed', 'c1 start-tasks']);
    assert.equal(h.calls[0], planReviews(h)[0]);
    assert.equal(builderCalls(h)[0].model, 'haiku');
  });
});

test('short route climbs: a short-route plan whose first review fails ships as a normal plan, with route lines short and short to normal', async () => {
  const s = settings({}, THREE_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    let reviews = 0;
    const start: Start = async (o) => {
      if (o.role === 'reviewer' && !o.prompt.includes('# Plan review brief')) {
        reviews++;
        if (reviews === 1) {
          h.calls.push({ role: o.role, task: '', cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
          return reply(verdict(false, ['t1: not good.']));
        }
      }
      return h.start(o);
    };
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf({ calls: h.calls, start }, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(routeLines(root, '0001-manual'), ['short 1', 'short to normal 1']);
    assert.equal(planReviews(h).length, 0);
    assert.deepEqual(builderCalls(h).map((c) => c.model), ['sonnet', 'opus']);
  });
});

const HANG_USE = [process.execPath, '-e', 'setInterval(() => {}, 1000)'];
function hangingPlan(title: string): string {
  return planOne()
    .replace('# Plan p1', title)
    .replace('"node",', `${JSON.stringify(HANG_USE[0])},`)
    .replace('"process.exit(0)"', JSON.stringify(HANG_USE[2]));
}

test('use hang carry: a short-route plan whose use command never ends logs the replan and goes back to the planner with that fact before any builder starts', async () => {
  const s = settings({}, THREE_LEVELS);
  await withRepo(s.files, async (root) => {
    const h = harness([hangingPlan('# Plan hang one'), planOne()]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines, { useCheckMs: 300 }) });
    assert.ok(lines.includes(`replan ${id}: use command still running`), lines.join('\n'));
    const leads = leadCalls(h);
    assert.equal(leads.length, 2);
    assert.ok(leads[1].prompt.includes('still running'));
    assert.ok(leads[1].prompt.includes('c1'));
    assert.ok(builderCalls(h).length > 0);
    assert.ok(h.calls.indexOf(builderCalls(h)[0]) > h.calls.indexOf(leads[1]));
    assert.deepEqual(result, { state: 'shipped' });
  });
});

test('use hang twice: a new plan whose use command never ends either parks the goal with the question use-hangs and starts no builder', async () => {
  const s = settings({}, THREE_LEVELS);
  await withRepo(s.files, async (root) => {
    const h = harness([hangingPlan('# Plan hang one'), hangingPlan('# Plan hang two')]);
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines, { useCheckMs: 300 }) });
    assert.equal(result.state, 'parked');
    assert.ok(readQuestions(root, id).some((q) => q.id === 'use-hangs'));
    assert.equal(builderCalls(h).length, 0);
    assert.equal(leadCalls(h).length, 2);
  });
});

// Wraps the fake start so that every session reports the model time given, or none when null.
function withApiMs(h: Harness, ms: number | null): Start {
  return async (o) => {
    const r = await h.start(o);
    return ms === null ? r : { ...r, apiMs: ms };
  };
}

test('planner model time: the planner session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  const s = settings();
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()]);
      const lines: string[] = [];
      const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines, { start: withApiMs(h, ms) }) });
      assert.deepEqual(result, { state: 'shipped' });
      const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'planner' && e.plan === id);
      assert.ok(line?.kind === 'session');
      assert.equal(line.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in line, false);
    });
  }
});

test('ship fix model time: the ship-fix session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  const s = settings({ suite: RED_UNTIL_FIX });
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()], fixing((c) => {
        writeFileSync(join(c.cwd, 'fix.txt'), 'fixed\n');
        return reply('');
      }));
      const lines: string[] = [];
      await startAndCarry({ root, goal: GOAL, ...depsOf(h, s.config, lines, { start: withApiMs(h, ms) }) });
      const session = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.task === 'ship-fix');
      assert.ok(session?.kind === 'session');
      assert.equal(session.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in session, false);
    });
  }
});

// Four pairs: the short route builds on pair 2, its first review runs on pair 3 and its regrade runs on pair 4.
const FOUR_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'low'], ['sonnet', 'high'], ['opus', 'max']];
const regradeLines = (root: string): Entry[] => read(ledgerFile(root)).filter((e) => e.kind === 'regrade');
const reviewsOn = (h: Harness, model: string, effort: string): Call[] => h.calls.filter((c) => c.role === 'reviewer' && c.model === model && c.effort === effort);

// A harness whose reviewer on `model` is answered by `reply` (or throws), and every other call goes to `h`.
function reviewerOn(h: Harness, model: string, answer: SessionResult | Error): Start {
  return async (o) => {
    if (o.role !== 'reviewer' || o.model !== model) return h.start(o);
    h.calls.push({ role: o.role, task: '', cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
    if (answer instanceof Error) throw answer;
    return answer;
  };
}

test('regrade after ship: a one-task plan on four pairs ships and leaves one regrade line passed by pair 3 and graded by pair 4 from a reviewer session on pair 4', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    const grades = regradeLines(root);
    assert.equal(grades.length, 1);
    const [g] = grades as Regrade[];
    assert.equal(g.plan, '0001-manual');
    assert.equal(g.checkpoint, 'c1');
    assert.equal(g.passed_by, 'sonnet/high');
    assert.equal(g.graded_by, 'opus/max');
    assert.equal(g.verdict, 'pass');
    const sessions = read(ledgerFile(root)).filter((e): e is Session => e.kind === 'session' && e.task === 'regrade');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].model, 'opus');
    assert.equal(reviewsOn(h, 'opus', 'max').length, 1);
    assert.equal(subject(root), `selfwind: ship 0001-manual`);
  });
});

test('regrade same brief: the regrade prompt equals the prompt of the review that passed c1', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    const [passed] = reviewsOn(h, 'sonnet', 'high');
    const [graded] = reviewsOn(h, 'opus', 'max');
    assert.ok(passed, 'the review on pair 3 ran');
    assert.ok(graded, 'the regrade on pair 4 ran');
    // The data fences carry a random nonce per call; the text between them is what must match.
    const nonce = (text: string): string => text.replace(/DATA [0-9a-f]{16}/g, 'DATA N');
    assert.equal(nonce(graded.prompt), nonce(passed.prompt));
  });
});

test('regrade fail after ship: a failing regrade leaves the result shipped, main on the ship merge, and no open question', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const start = reviewerOn(h, 'opus', reply(verdict(false, ['t1: the regrade says no.'])));
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, [], { start }) });
    assert.deepEqual(result, { state: 'shipped' });
    const [g] = regradeLines(root) as Regrade[];
    assert.equal(g.verdict, 'fail');
    assert.equal(subject(root), 'selfwind: ship 0001-manual');
    assert.equal(git(root, ['status', '--porcelain']).trim(), '');
    assert.equal(openQuestions(readQuestions(root, '0001-manual')).length, 0);
  });
});

test('regrade normal route: a plan of three tasks ships with no regrade session and no regrade line', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planThree() }, async (root) => {
    const h = harness([]);
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(regradeLines(root).length, 0);
    assert.equal(h.calls.filter((c) => c.task === 'regrade').length, 0);
    assert.equal(reviewsOn(h, 'opus', 'max').length, 0);
  });
});

test('regrade no ship: a one-task plan on four pairs whose carry does not ship starts no regrade session and writes no regrade line', async () => {
  const s = settings({ gates: ['merge'] }, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, []) });
    assert.equal(result.state, 'parked');
    assert.equal(reviewsOn(h, 'opus', 'max').length, 0);
    assert.equal(regradeLines(root).length, 0);
  });
});

test('regrade error after ship: a regrade that throws is logged and the result stays shipped', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne() }, async (root) => {
    const h = harness([]);
    const lines: string[] = [];
    const start = reviewerOn(h, 'opus', new Error('boom'));
    const result = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, lines, { start }) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.ok(lines.includes('regrade 0001-manual: boom'), lines.join('\n'));
    assert.equal(subject(root), 'selfwind: ship 0001-manual');
  });
});

test('regrade stops the step up: the third failed regrade among the last 10 leaves a short-stop line and the next short-route plan starts its first builder on pair 1', async () => {
  const s = settings({}, FOUR_LEVELS);
  await withRepo({ ...s.files, 'plans/0001-manual.md': planOne(), 'plans/0002-second.md': planOne().replace('# Plan p1', '# Plan p2') }, async (root) => {
    const seeded = Array.from({ length: 9 }, (_, i) => ({
      kind: 'regrade' as const, at: i + 1, plan: '0000-seed', checkpoint: 'c0', passed_by: 'sonnet/high', graded_by: 'opus/max',
      verdict: i < 2 ? 'fail' as const : 'pass' as const, reasons: 'seed',
    }));
    for (const e of seeded) append(ledgerFile(root), e);
    const h = harness([]);
    const start = reviewerOn(h, 'opus', reply(verdict(false, ['t1: no.'])));
    const first = await carry({ root, planId: '0001-manual', ...depsOf(h, s.config, [], { start }) });
    assert.deepEqual(first, { state: 'shipped' });
    const stops = read(ledgerFile(root)).filter((e) => e.kind === 'short-stop');
    assert.equal(stops.length, 1);
    const second = await carry({ root, planId: '0002-second', ...depsOf(h, s.config, [], { start }) });
    assert.deepEqual(second, { state: 'shipped' });
    assert.equal(builderCalls(h).at(-1)?.model, 'haiku');
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'short-stop').length, 1);
  });
});

// One checkpoint whose task t1 also owns shared.txt, so its build can change that file.
const planShared = (): string => planOne().replace('"test/t1.test.js"', '"test/t1.test.js",\n        "shared.txt"');

// A builder whose build changes shared.txt in its cwd and, once, commits another change of it to main in the root.
function sharedBuilder(root: string, resolve: (c: Call) => SessionResult): (c: Call) => SessionResult {
  let mainDone = false;
  return (c) => {
    if (c.prompt.includes('## Resolve the merge of main')) return resolve(c);
    writeFileSync(join(c.cwd, 'shared.txt'), 'plan side\n');
    if (!mainDone) {
      mainDone = true;
      writeFileSync(join(root, 'shared.txt'), 'main side\n');
      git(root, ['add', '--', 'shared.txt']);
      git(root, ['commit', '-q', '-m', 'main shared']);
    }
    return buildOk(c);
  };
}

test('resolve before ship: a conflict with main becomes a resolve session before the ship, not a park', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'shared.txt': 'base\n' }, async (root) => {
    const h = harness([planShared()], sharedBuilder(root, (c) => {
      writeFileSync(join(c.cwd, 'shared.txt'), 'both sides\n');
      return reply('resolved');
    }));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'shipped');
    assert.equal(h.calls.filter((c) => c.prompt.includes('## Resolve the merge of main')).length, 1);
    assert.ok(git(root, ['log', '--format=%s', 'HEAD']).split('\n').includes(`selfwind: ${id} merge main`));
  });
});

test('main park: a resolve that fails before the ship asks park-main and does not ship', async () => {
  const s = settings({}, ONE_LEVEL);
  await withRepo({ ...s.files, 'shared.txt': 'base\n' }, async (root) => {
    const h = harness([planShared()], sharedBuilder(root, () => reply('', { ok: false })));
    const lines: string[] = [];
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    const q = readQuestions(root, id).find((x) => x.id === 'park-main');
    assert.ok(q, 'the plan asks park-main');
    assert.ok(q.question.includes('shared.txt'));
    assert.equal(git(root, ['log', '--format=%s', 'HEAD']).split('\n').includes(`selfwind: ship ${id}`), false);
  });
});

test('shipped branch: carry merges nothing into a branch that main already holds', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'selfwind-t25-out-'));
  const target = join(outDir, 'released.txt');
  try {
    const release = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(target)}, 'released')`];
    const s = settings({ gates: ['release'], release }, ONE_LEVEL);
    await withRepo(s.files, async (root) => {
      const h = harness([planOne()]);
      const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
      assert.equal(result.state, 'parked');
      if (result.state !== 'parked') return;
      assert.equal(result.questions[0].id, 'ship-release');
      writeFileSync(join(root, 'later.txt'), 'later\n');
      git(root, ['add', '--', 'later.txt']);
      git(root, ['commit', '-q', '-m', 'later on main']);
      const lines: string[] = [];
      const r = await answerAndCarry({ root, planId: id, questionId: 'ship-release', text: null, ...depsOf(h, s.config, lines) });
      assert.deepEqual(r, { state: 'shipped' });
      assert.equal(existsSync(target), true);
      assert.equal(lines.some((l) => l.startsWith('merged main into')), false);
      assert.equal(git(root, ['log', '--all', '--format=%s']).split('\n').includes(`selfwind: ${id} merge main`), false);
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

const FLAKY_TEST = 'the flaky one';

// Fixes the flaky test in one commit, files its goal and logs two flaky runs: the second is at `second`. Returns the plan and the fixing commit.
async function fixedFlakyGoal(root: string, second: number): Promise<{ plan: string; fix: string }> {
  writeFileSync(join(root, 'test/x.test.ts'), `// fixed\ntest('${FLAKY_TEST}', () => {});\n`);
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'fix the flaky one']);
  const fix = head(root);
  const { plan } = await startGoal({ root, goal: `Bug: flaky test ${FLAKY_TEST}.\nTest: ${FLAKY_TEST}\nPriority: high.` });
  append(ledgerFile(root), { kind: 'flaky', at: 5000, plan, where: 'test', tests: FLAKY_TEST });
  append(ledgerFile(root), { kind: 'flaky', at: second, plan, where: 'test', tests: FLAKY_TEST });
  append(ledgerFile(root), { kind: 'flaky-goal', at: 7000, plan, test: FLAKY_TEST });
  return { plan, fix };
}

test('close goal closed: a close that names the fixing commit closes the goal with no question and no plan', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'test/x.test.ts': `test('${FLAKY_TEST}', () => {});\n` }, async (root) => {
    const { plan, fix } = await fixedFlakyGoal(root, 6000);
    const h = harness([json({ close: fix })]);
    const lines: string[] = [];
    const result = await carry({ root, planId: plan, ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.equal(existsSync(join(root, goalFile(plan))), false);
    assert.equal(existsSync(join(root, `plans/${plan}.md`)), false);
    const closed = JSON.parse(readFileSync(join(root, `plans/${plan}.closed.json`), 'utf8'));
    assert.equal(closed.commit, fix);
    assert.equal(closed.test, FLAKY_TEST);
    assert.deepEqual(readQuestions(root, plan), []);
    assert.equal(leadCalls(h).length, 1);
    assert.equal(builderCalls(h).length, 0);
    assert.ok(lines.includes(`closed ${plan}: ${FLAKY_TEST}, fixed by ${fix.slice(0, 7)}`), lines.join('\n'));
  });
});

test('close goal ledger: the close writes one flaky-closed line with the plan, the test, the newest flaky run and the commit with its time', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'test/x.test.ts': `test('${FLAKY_TEST}', () => {});\n` }, async (root) => {
    const { plan, fix } = await fixedFlakyGoal(root, 6000);
    const h = harness([json({ close: fix })]);
    await carry({ root, planId: plan, ...depsOf(h, s.config, []) });
    const closes = read(ledgerFile(root)).filter((e) => e.kind === 'flaky-closed');
    assert.equal(closes.length, 1);
    const { at, ...rest } = closes[0] as Extract<Entry, { kind: 'flaky-closed' }>;
    assert.equal(typeof at, 'number');
    const seconds = Number(git(root, ['show', '-s', '--format=%ct', fix]).trim());
    assert.deepEqual(rest, { kind: 'flaky-closed', plan, test: FLAKY_TEST, newest: 6000, commit: fix, commit_at: 1000 * seconds });
  });
});

test('close goal commit: the closed file and the priority file are committed as selfwind: close and the plan id', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'test/x.test.ts': `test('${FLAKY_TEST}', () => {});\n` }, async (root) => {
    const { plan, fix } = await fixedFlakyGoal(root, 6000);
    const answered = { id: 'q0', question: 'Which?', recommendation: 'A', answer: 'A', asked_at: 1, answered_at: 2 };
    writeFileSync(join(root, questionsFile(plan)), JSON.stringify([answered]));
    writeReplies(root, plan, [{ text: 'a note', at: 3 }]);
    const h = harness([json({ close: fix })]);
    await carry({ root, planId: plan, ...depsOf(h, s.config, []) });
    assert.equal(subject(root), `selfwind: close ${plan}`);
    const files = git(root, ['show', '--name-only', '--format=', 'HEAD']).split('\n').map((p) => p.trim());
    assert.ok(files.includes(`plans/${plan}.closed.json`), files.join('\n'));
    assert.ok(files.includes(`plans/${plan}.priority`), files.join('\n'));
    assert.ok(files.includes(questionsFile(plan)), files.join('\n'));
    assert.ok(files.includes(repliesFile(plan)), files.join('\n'));
  });
});

test('close goal refused: a flaky run newer than the commit sends the reason to the lead and the goal ends in its question', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'test/x.test.ts': `test('${FLAKY_TEST}', () => {});\n` }, async (root) => {
    const { plan, fix } = await fixedFlakyGoal(root, Date.now() + 3600000);
    const h = harness([json({ close: fix }), questionJson('q1')]);
    const lines: string[] = [];
    const result = await carry({ root, planId: plan, ...depsOf(h, s.config, lines) });
    assert.equal(result.state, 'parked');
    assert.deepEqual(openQuestions(readQuestions(root, plan)).map((q) => q.id), ['q1']);
    assert.equal(existsSync(join(root, goalFile(plan))), true);
    assert.equal(existsSync(join(root, `plans/${plan}.closed.json`)), false);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'flaky-closed').length, 0);
    assert.equal(leadCalls(h).length, 2);
    assert.ok(leadCalls(h)[1].prompt.includes('the close is refused: '), leadCalls(h)[1].prompt);
    assert.ok(leadCalls(h)[1].prompt.includes('is newer than commit'), leadCalls(h)[1].prompt);
  });
});
