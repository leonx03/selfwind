import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import { buildBegun, reviewPlan } from '../src/planreview.ts';
import type { ReviewOpts } from '../src/planreview.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { removeDir } from './fixtures/rm.ts';

const FENCE = '```';
const NOW = 1000000;
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_SEATS: Seat[] = [
  { name: 'a', harness: 'claude-code', dir: null },
  { name: 'b', harness: 'claude-code', dir: null },
];
const LADDER: [string, string][] = [['haiku', 'low'], ['sonnet', 'high'], ['opus', 'high'], ['opus', 'max']];
const CONFIG: Config = { ...defaults(), ladder: LADDER };

interface Call { role: string; cwd: string; prompt: string; model: string; effort: string; seat: string; deadlineMs: number }
interface Harness { calls: Call[]; start: Start }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const head = (root: string): string => git(root, ['rev-parse', 'HEAD']).trim();
const subject = (root: string): string => git(root, ['log', '-1', '--format=%s']).trim();
const planOf = (root: string): string => readFileSync(join(root, 'plans/p1.md'), 'utf8');

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan with one checkpoint c1, one task t1 and one criterion, all open and failed. `goal` is the text of its Goal.
function planOne(goal: string = 'First goal.'): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: '' }];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '', '## Goal', '', goal, '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '### t1', '', 'Task one body.', '',
    '## Checkpoints', '', json(cps), '', '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '', '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// Runs the body with a fresh git repo that holds the committed plan plans/p1.md and ignores .selfwind/.
async function withRepo(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-planreview-'));
  try {
    git(root, ['init', '-q']);
    git(root, ['config', 'user.name', 'test']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    const files: Record<string, string> = { '.gitignore': '.selfwind/\n', 'plans/p1.md': planOne() };
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    }
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'init']);
    await body(root);
  } finally {
    removeDir(root);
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

// A lead gets the next entry of `leads`, every other session the next entry of `reviews`.
// A session that has no entry left throws, so a session too many fails its test.
function harness(reviews: (string | SessionResult)[], leads: (string | SessionResult)[] = []): Harness {
  const calls: Call[] = [];
  let r = 0;
  let l = 0;
  const start: Start = async (o) => {
    calls.push({ role: o.role, cwd: o.cwd, prompt: o.prompt, model: o.model, effort: o.effort, seat: o.seat.name, deadlineMs: o.deadlineMs });
    const x = o.role === 'lead' ? leads[l++] : reviews[r++];
    if (x === undefined) throw new Error(`no ${o.role} reply is queued`);
    return typeof x === 'string' ? reply(x) : x;
  };
  return { calls, start };
}

function optsOf(root: string, h: Harness, lines: string[], over: Partial<ReviewOpts> = {}): ReviewOpts {
  return {
    root, planId: 'p1', ledger: ledgerFile(root), start: h.start, seats: SEAT, config: CONFIG,
    now: () => NOW, sleep: async () => {}, log: (line) => { lines.push(line); }, ...over,
  };
}

const rolesIn = (root: string): string[] => read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e.role] : []));

test('review pass: one session with the skill and the plan review brief reads the plan, and the plan stays as it is', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(true, [])]);
    const lines: string[] = [];
    const before = head(root);
    // The clock moves on while the session runs, so the ledger line shows which moment it holds.
    let clock = NOW;
    const start: Start = async (o) => {
      clock += 250;
      return h.start(o);
    };
    assert.equal(await reviewPlan(optsOf(root, h, lines, { start, now: () => clock })), 'passed');
    assert.equal(clock, NOW + 250);
    assert.deepEqual(lines, ['plan review round 1', 'plan review passed']);
    assert.equal(h.calls.length, 1);
    const c = h.calls[0];
    assert.deepEqual(
      { role: c.role, cwd: c.cwd, model: c.model, effort: c.effort, seat: c.seat, deadlineMs: c.deadlineMs },
      { role: 'reviewer', cwd: root, model: 'sonnet', effort: 'high', seat: 'a', deadlineMs: CONFIG.deadlines.review },
    );
    assert.ok(c.prompt.startsWith('# Plan reviewer\n'), c.prompt.slice(0, 80));
    assert.ok(c.prompt.includes('\n\n# Plan review brief\n\n## Goal\n\nFirst goal.\n'));
    assert.deepEqual(read(ledgerFile(root)), [{
      kind: 'session', at: NOW, plan: 'p1', checkpoint: '', task: '', role: 'plan-reviewer', seat: 'a', model: 'sonnet', effort: 'high',
      in: 10, out: 5, cache_read: 2, cache_write: 1, wall_ms: 100, outcome: 'ok',
    }]);
    assert.equal(head(root), before);
    assert.equal(planOf(root), planOne());
  });
});

test('uncommitted plan: a plan file that git does not hold is not read, and no session starts', async () => {
  await withRepo(async (root) => {
    writeFileSync(join(root, 'plans/p2.md'), planOne());
    const h = harness([]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines, { planId: 'p2' })), 'no-verdict');
    assert.deepEqual(lines, ['plan review: the plan is not committed']);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(read(ledgerFile(root)), []);
  });
  // A repo that has no commit yet.
  const root = mkdtempSync(join(tmpdir(), 'selfwind-planreview-'));
  try {
    git(root, ['init', '-q']);
    mkdirSync(join(root, 'plans'));
    writeFileSync(join(root, 'plans/p1.md'), planOne());
    const h = harness([]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'no-verdict');
    assert.deepEqual(lines, ['plan review: the plan is not committed']);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(read(ledgerFile(root)), []);
  } finally {
    removeDir(root);
  }
});

test('review level: with a ladder of one level the plan is read at that level', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(true, [])]);
    const config: Config = { ...defaults(), ladder: [['haiku', 'low']] };
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'passed');
    assert.equal(h.calls[0].model, 'haiku');
    assert.equal(h.calls[0].effort, 'low');
  });
});

test('no verdict: a session that is not ok, a reply that is no verdict and a fail without a reason let the plan through', async () => {
  const firsts: (string | SessionResult)[] = [
    reply('', { ok: false }), reply('', { ok: false, timedOut: true }), 'This plan looks fine to me.',
    verdict(false, []), verdict(false, ['', '  ']),
  ];
  for (const first of firsts) {
    await withRepo(async (root) => {
      const h = harness([first]);
      const lines: string[] = [];
      assert.equal(await reviewPlan(optsOf(root, h, lines)), 'no-verdict');
      assert.deepEqual(lines, ['plan review round 1', 'plan review: no verdict']);
      assert.equal(h.calls.length, 1);
      assert.deepEqual(read(ledgerFile(root)).map((e) => e.kind), ['session']);
      assert.equal(planOf(root), planOne());
    });
  }
});

test('review fail recorded: a failed review is written to the ledger with its reasons and goes to a lead', async () => {
  await withRepo(async (root) => {
    const reasons = ['t1: the rule about a missing file has no test.', 'c1: the use command can never exit 0.'];
    const h = harness([verdict(false, reasons), verdict(true, [])], [planOne('Second goal.')]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'passed');
    assert.deepEqual(lines, [
      'plan review round 1', 'plan review failed (2)', 'plan fix level 0', 'plan rewritten after review',
      'plan review round 2', 'plan review passed',
    ]);
    const failed = read(ledgerFile(root)).filter((e) => e.kind === 'review');
    assert.deepEqual(failed, [{ kind: 'review', at: NOW, plan: 'p1', checkpoint: '', reasons: reasons.join('\n') }]);
    assert.deepEqual(rolesIn(root), ['plan-reviewer', 'lead', 'plan-reviewer']);
    assert.deepEqual(read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'lead'), {
      kind: 'session', at: NOW, plan: 'p1', checkpoint: '', task: '', role: 'lead', seat: 'a', model: 'haiku', effort: 'low',
      in: 10, out: 5, cache_read: 2, cache_write: 1, wall_ms: 100, outcome: 'ok',
    });
    const lead = h.calls[1];
    assert.deepEqual(
      { role: lead.role, cwd: lead.cwd, model: lead.model, effort: lead.effort, deadlineMs: lead.deadlineMs },
      { role: 'lead', cwd: root, model: 'haiku', effort: 'low', deadlineMs: CONFIG.deadlines.review },
    );
    assert.ok(lead.prompt.startsWith('# Lead\n'), lead.prompt.slice(0, 80));
    assert.ok(lead.prompt.includes('\n\n# Plan fix brief\n\n## Plan\n\n'));
    assert.ok(lead.prompt.includes('First goal.'));
    for (const reason of reasons) assert.ok(lead.prompt.includes(reason), reason);
  });
});

test('plan rewrite: the plan a lead rewrites is committed, and it is the plan the second round reads', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.']), verdict(true, [])], [planOne('Second goal.')]);
    const before = head(root);
    assert.equal(await reviewPlan(optsOf(root, h, [])), 'passed');
    assert.equal(planOf(root), planOne('Second goal.'));
    assert.equal(subject(root), 'selfwind: plan p1 after review');
    assert.equal(git(root, ['rev-parse', 'HEAD~1']).trim(), before);
    assert.equal(git(root, ['show', '--format=', '--name-only', 'HEAD']).trim(), 'plans/p1.md');
    assert.equal(git(root, ['status', '--porcelain']), '');
    const second = h.calls[2];
    assert.equal(second.role, 'reviewer');
    assert.ok(second.prompt.includes('## Goal\n\nSecond goal.\n'));
    assert.equal(second.prompt.includes('First goal.'), false);
  });
});

test('refused rewrite: a lead that is not ok, a reply that is no plan, a plan the check rejects and the plan as it stands each go up one level', async () => {
  await withRepo(async (root) => {
    const rejected = planOne('Rejected goal.').replace('"status": "failed"', '"status": "passed"');
    const h = harness([verdict(false, ['t1: a rule has no test.'])], [reply('', { ok: false }), 'I cannot fix this.', rejected, planOne()]);
    const lines: string[] = [];
    const before = head(root);
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'failed');
    assert.deepEqual(lines, [
      'plan review round 1', 'plan review failed (1)', 'plan fix level 0', 'plan fix level 1', 'plan fix level 2', 'plan fix level 3',
      'plan review: no rewrite, building as it is',
    ]);
    assert.deepEqual(h.calls.slice(1).map((c) => `${c.role} ${c.model}/${c.effort}`), ['lead haiku/low', 'lead sonnet/high', 'lead opus/high', 'lead opus/max']);
    assert.equal(head(root), before);
    assert.equal(planOf(root), planOne());
    assert.equal(git(root, ['status', '--porcelain']), '');
  });
});

test('still failing: a plan that fails its second review is built as it is, with both reviews in the ledger', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: first.']), verdict(false, ['t1: second.', 'c1: third.'])], [planOne('Second goal.')]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'failed');
    assert.deepEqual(lines.slice(-3), ['plan review round 2', 'plan review failed (2)', 'plan review: still failing, building as it is']);
    assert.deepEqual(h.calls.map((c) => c.role), ['reviewer', 'lead', 'reviewer']);
    const failed = read(ledgerFile(root)).flatMap((e) => (e.kind === 'review' ? [e.reasons] : []));
    assert.deepEqual(failed, ['t1: first.', 't1: second.\nc1: third.']);
    assert.equal(planOf(root), planOne('Second goal.'));
  });
});

test('limited review: a limited session writes its limit line, and the review waits for the seat and asks again', async () => {
  await withRepo(async (root) => {
    let clock = NOW;
    const slept: number[] = [];
    const sleep = async (ms: number): Promise<void> => {
      slept.push(ms);
      if (slept.length > 3) throw new Error('slept too often');
      clock += ms;
    };
    const h = harness([reply('', { ok: false, limited: true, resetAt: NOW + 5000 }), verdict(true, [])]);
    assert.equal(await reviewPlan(optsOf(root, h, [], { now: () => clock, sleep })), 'passed');
    assert.deepEqual(slept, [5000]);
    const entries = read(ledgerFile(root));
    assert.deepEqual(entries.map((e) => (e.kind === 'session' ? `session ${e.outcome}` : e.kind)), ['session limited', 'limit', 'session ok']);
    assert.deepEqual(entries[1], { kind: 'limit', at: NOW, seat: 'a', until: NOW + 5000 });
  });
  await withRepo(async (root) => {
    const h = harness([reply('', { ok: false, limited: true }), verdict(true, [])]);
    assert.equal(await reviewPlan(optsOf(root, h, [], { seats: TWO_SEATS })), 'passed');
    assert.deepEqual(h.calls.map((c) => c.seat), ['a', 'b']);
    const limit = read(ledgerFile(root)).find((e) => e.kind === 'limit');
    assert.deepEqual(limit, { kind: 'limit', at: NOW, seat: 'a', until: NOW + 3600000 });
  });
});

test('build begun: a plan with a park question or with its branch has begun, a plan with neither has not', async () => {
  const question = (id: string) => ({ id, question: 'Which?', recommendation: 'A', answer: 'B', asked_at: 1, answered_at: 2 });
  await withRepo(async (root) => {
    assert.equal(buildBegun(root, 'p1'), false);
    writeFileSync(join(root, 'plans/p1.questions.json'), JSON.stringify([question('q1'), question('ship-merge')]));
    assert.equal(buildBegun(root, 'p1'), false);
    writeFileSync(join(root, 'plans/p1.questions.json'), JSON.stringify([question('q1'), question('park-c1')]));
    assert.equal(buildBegun(root, 'p1'), true);
  });
  await withRepo(async (root) => {
    git(root, ['branch', 'selfwind/p2']);
    assert.equal(buildBegun(root, 'p1'), false);
    git(root, ['branch', 'selfwind/p1']);
    assert.equal(buildBegun(root, 'p1'), true);
  });
});
