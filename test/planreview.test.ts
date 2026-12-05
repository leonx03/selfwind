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
import { principlesIndex } from '../src/principles.ts';
import { checkNewPlan } from '../src/align.ts';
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
const CONFIG: Config = { ...defaults(), ladder: LADDER, models: { planner: LADDER } };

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
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: '', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];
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
    assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 2, not shown 0', 'plan review passed']);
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
      assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 2, not shown 0', 'plan review: no verdict']);
      assert.equal(h.calls.length, 1);
      assert.deepEqual(read(ledgerFile(root)).map((e) => e.kind), ['session']);
      assert.equal(planOf(root), planOne());
    });
  }
});

test('review fail recorded: a failed review is written to the ledger with its reasons and goes to a lead', async () => {
  await withRepo(async (root) => {
    const reasons = ['t1: the rule about a missing file has no test.', 'c1: the use command can never exit 0.'];
    const h = harness([verdict(false, reasons)], [planOne('Second goal.')]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'rewritten');
    assert.deepEqual(lines, [
      'plan review round 1: files shown 0, not there yet 2, not shown 0', 'plan review failed (2)', 'plan fix level 0', 'plan rewritten after review',
    ]);
    const failed = read(ledgerFile(root)).filter((e) => e.kind === 'review');
    assert.deepEqual(failed, [{ kind: 'review', at: NOW, plan: 'p1', checkpoint: '', reasons: reasons.join('\n') }]);
    assert.deepEqual(rolesIn(root), ['plan-reviewer', 'lead']);
    assert.deepEqual(read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'lead'), {
      kind: 'session', at: NOW, plan: 'p1', checkpoint: '', task: '', role: 'lead', seat: 'a', model: 'haiku', effort: 'low',
      in: 10, out: 5, cache_read: 2, cache_write: 1, wall_ms: 100, outcome: 'ok',
    });
    const lead = h.calls[1];
    assert.deepEqual(
      { role: lead.role, cwd: lead.cwd, model: lead.model, effort: lead.effort, deadlineMs: lead.deadlineMs },
      { role: 'lead', cwd: root, model: 'haiku', effort: 'low', deadlineMs: CONFIG.deadlines.plan },
    );
    assert.ok(lead.prompt.startsWith('# Lead\n'), lead.prompt.slice(0, 80));
    assert.ok(lead.prompt.includes('\n\n# Plan fix brief\n\n## Plan\n\n'));
    assert.ok(lead.prompt.includes('First goal.'));
    for (const reason of reasons) assert.ok(lead.prompt.includes(reason), reason);
  });
});

test('plan fix deadline: the lead that rewrites a plan after a failed review runs with deadlines.plan, and the review session with deadlines.review', async () => {
  await withRepo(async (root) => {
    const cfg = { ...CONFIG, deadlines: { ...CONFIG.deadlines, plan: 7000, review: 3000 } };
    const h = harness(
      [verdict(false, ['t1: the rule about a missing file has no test.'])],
      [reply('', { ok: false, timedOut: true }), planOne('Second goal.')],
    );
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines, { config: cfg })), 'rewritten');
    assert.deepEqual(h.calls.map((c) => c.deadlineMs), [3000, 7000, 7000]);
  });
});

test('plan rewrite: the plan a lead rewrites is committed, with nothing else in that commit', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.'])], [planOne('Second goal.')]);
    const before = head(root);
    assert.equal(await reviewPlan(optsOf(root, h, [])), 'rewritten');
    assert.equal(planOf(root), planOne('Second goal.'));
    assert.equal(subject(root), 'selfwind: plan p1 after review');
    assert.equal(git(root, ['rev-parse', 'HEAD~1']).trim(), before);
    assert.equal(git(root, ['show', '--format=', '--name-only', 'HEAD']).trim(), 'plans/p1.md');
    assert.equal(git(root, ['status', '--porcelain']), '');
  });
});

test('principles review ledger: the plan reviewer and the lead that rewrites the plan each write the principles their reply names under their role', async () => {
  await withRepo(async (root) => {
    const failed = `${FENCE}json\n${JSON.stringify({
      verdict: 'fail', reasons: ['t1: a rule has no test.'], principles: [{ name: 'prove-it-works', change: 'Read the rule of t1 against its test.' }],
    })}\n${FENCE}`;
    const block = `${FENCE}principles\n${JSON.stringify([{ name: 'fix-root-causes', change: 'Named the missing test of t1.' }])}\n${FENCE}`;
    const h = harness([failed], [`${planOne('Second goal.')}\n${block}`]);
    assert.equal(await reviewPlan(optsOf(root, h, [])), 'rewritten');
    const principles = read(ledgerFile(root)).flatMap((e) => (e.kind === 'principle'
      ? [{ at: e.at, plan: e.plan, role: e.role, name: e.name, change: e.change }] : []));
    assert.deepEqual(principles, [
      { at: NOW, plan: 'p1', role: 'plan-reviewer', name: 'prove-it-works', change: 'Read the rule of t1 against its test.' },
      { at: NOW, plan: 'p1', role: 'lead', name: 'fix-root-causes', change: 'Named the missing test of t1.' },
    ]);
    assert.equal(planOf(root), planOne('Second goal.'));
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
      'plan review round 1: files shown 0, not there yet 2, not shown 0', 'plan review failed (1)', 'plan fix level 0', 'plan fix level 1', 'plan fix level 2', 'plan fix level 3',
      'plan review: no rewrite, building as it is',
    ]);
    assert.deepEqual(h.calls.slice(1).map((c) => `${c.role} ${c.model}/${c.effort}`), ['lead haiku/low', 'lead sonnet/high', 'lead opus/high', 'lead opus/max']);
    assert.equal(head(root), before);
    assert.equal(planOf(root), planOne());
    assert.equal(git(root, ['status', '--porcelain']), '');
  });
});

test('rewrite use suite: a rewrite whose use is the suite is not taken', async () => {
  await withRepo(async (root) => {
    // The rewrite's use is the suite of the config, so the check refuses it on every level.
    const suite = ['node', '-e', 'process.exit(0)'];
    const config: Config = { ...CONFIG, suite };
    assert.ok(checkNewPlan(planOne('Second goal.'), suite).some((e) => e.startsWith('c1:')));
    assert.deepEqual(checkNewPlan(planOne('Second goal.'), null), []);
    const h = harness([verdict(false, ['t1: a rule has no test.'])], [planOne('Second goal.'), planOne('Second goal.'), planOne('Second goal.'), planOne('Second goal.')]);
    const before = head(root);
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'failed');
    assert.equal(head(root), before);
    assert.equal(planOf(root), planOne());
    assert.equal(git(root, ['status', '--porcelain']), '');
  });
});

test('one read: a plan that fails its read is rewritten once, and no session reads the rewrite', async () => {
  await withRepo(async (root) => {
    // A second read would ask the harness for a reply that is not queued, and that throws.
    const h = harness([verdict(false, ['t1: first.'])], [planOne('Second goal.')]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'rewritten');
    assert.deepEqual(lines.slice(-3), ['plan review failed (1)', 'plan fix level 0', 'plan rewritten after review']);
    assert.deepEqual(h.calls.map((c) => c.role), ['reviewer', 'lead']);
    const failed = read(ledgerFile(root)).flatMap((e) => (e.kind === 'review' ? [e.reasons] : []));
    assert.deepEqual(failed, ['t1: first.']);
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

// A plan with one task per entry, each in the checkpoint it names and owning the files it names.
function planWith(tasks: { id: string; cp: string; owns: string[] }[]): string {
  const records = tasks.map((t) => ({ id: t.id, checkpoint: t.cp, title: `Task ${t.id}`, owns: t.owns, waits: [], why: '', rules: [{ rule: `The module of ${t.id} returns one.`, test: `${t.id} returns one` }] }));
  const cps = [...new Set(tasks.map((t) => t.cp))].map((id) => ({
    id, title: `Checkpoint ${id}`, delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null,
  }));
  const criteria = tasks.map((t) => ({
    id: `${t.id}-run`, task: t.id, claim: 'runs',
    test: ['node', '--test', '--test-name-pattern', `${t.id} runs`, 'test/x.test.js'],
    mutation: { file: t.owns[0], intent: 'break it', find: '', replace: '' },
    status: 'failed', evidence: null,
  }));
  return [
    '# Plan p3', '', '## Goal', '', 'Files.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(records), '', ...tasks.flatMap((t) => [`### ${t.id}`, '', 'Body.', '']),
    '## Checkpoints', '', json(cps), '', '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '', '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// Writes the files into the repo, commits the plan as plans/p3.md and has it read once.
// Gives the prompt of the reader and the lines that were logged.
async function readWith(root: string, plan: string, files: Record<string, string>): Promise<{ prompt: string; lines: string[] }> {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  writeFileSync(join(root, 'plans/p3.md'), plan);
  git(root, ['add', '--', 'plans/p3.md']);
  git(root, ['commit', '-q', '-m', 'plan p3']);
  const h = harness([verdict(true, [])]);
  const lines: string[] = [];
  assert.equal(await reviewPlan(optsOf(root, h, lines, { planId: 'p3' })), 'passed');
  return { prompt: h.calls[0].prompt, lines };
}

// The files a prompt shows under `## Files`: the name and the text of each, in order. A name stands on a `### ` line,
// and the text between the BEGIN DATA and END DATA lines of the fence that follows it.
function shownIn(prompt: string): [string, string][] {
  const at = prompt.indexOf('\n## Files\n');
  assert.ok(at > 0, 'the prompt has a section Files');
  const fenced = /\n### ([^\n]+)\n\nThe lines between BEGIN DATA (\w+) and END DATA \2 [^\n]*\nBEGIN DATA \2\n([\s\S]*?)\nEND DATA \2(?=\n)/g;
  return [...prompt.slice(at).matchAll(fenced)].map((m) => [m[1], m[3]]);
}

const FILES_HEAD = '\n\n## Files\n\nThe files the tasks own, as they stand before the build.\n\n';

test('files shown: the reader gets each file the tasks own once, with its text in a fence, in the order of the plan', async () => {
  await withRepo(async (root) => {
    const plan = planWith([
      { id: 't1', cp: 'c1', owns: ['src/b.js', 'docs/a.md'] },
      { id: 't2', cp: 'c2', owns: ['docs/a.md', 'src/c.js'] },
    ]);
    const files = { 'src/b.js': 'export const b = 2;\n', 'docs/a.md': '# A\n\n## Files\n\n### src/c.js\n', 'src/c.js': 'export const c = 3;\r\n' };
    const { prompt, lines } = await readWith(root, plan, files);
    assert.deepEqual(shownIn(prompt), [['src/b.js', files['src/b.js']], ['docs/a.md', files['docs/a.md']], ['src/c.js', files['src/c.js']]]);
    assert.deepEqual(lines, ['plan review round 1: files shown 3, not there yet 0, not shown 0', 'plan review passed']);
    const records = prompt.indexOf('\n## Records\n');
    const section = prompt.indexOf(`${FILES_HEAD}### src/b.js\n\nThe lines between BEGIN DATA `);
    assert.ok(records > 0 && section > records, `${records} ${section}`);
    assert.equal(prompt.split(FILES_HEAD).length, 2);
    assert.equal(prompt.includes('Not there yet') || prompt.includes('Not shown here'), false);
    assert.ok(prompt.startsWith('# Plan reviewer\n') && prompt.includes('\n\n# Plan review brief\n\n## Goal\n\nFiles.\n'));
  });
  // A plan that breaks a rule of the plan check, here with a path that is not safe: no file is read.
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['src/b.js', 'src/../docs/a.md'] }]);
    const { prompt, lines } = await readWith(root, plan, { 'src/b.js': 'export const b = 2;\n', 'docs/a.md': '# A\n' });
    assert.deepEqual(shownIn(prompt), []);
    assert.ok(prompt.endsWith(`${FILES_HEAD.trimEnd()}\n`));
    assert.equal(prompt.includes('Not there yet') || prompt.includes('Not shown here'), false);
    assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 0, not shown 0', 'plan review passed']);
  });
});

test('files new: a file that is not there yet is named and not shown', async () => {
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['src/new.js', 'src/old.js', 'test/new.test.js'] }]);
    const { prompt, lines } = await readWith(root, plan, { 'src/old.js': 'export const old = 1;\n' });
    assert.deepEqual(shownIn(prompt), [['src/old.js', 'export const old = 1;\n']]);
    assert.ok(prompt.includes(`${FILES_HEAD}Not there yet: \`src/new.js\`, \`test/new.test.js\`\n\n### src/old.js\n`));
    assert.equal(prompt.includes('Not shown here'), false);
    assert.deepEqual(lines, ['plan review round 1: files shown 1, not there yet 2, not shown 0', 'plan review passed']);
  });
  await withRepo(async (root) => {
    const { prompt, lines } = await readWith(root, planWith([{ id: 't1', cp: 'c1', owns: ['a.txt'] }]), {});
    assert.deepEqual(shownIn(prompt), []);
    assert.ok(prompt.endsWith(`${FILES_HEAD}Not there yet: \`a.txt\`\n`));
    assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 1, not shown 0', 'plan review passed']);
  });
});

test('files left out: a file that does not fit, that holds a NUL character or that cannot be read is named and not shown', async () => {
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['big.txt', 'second.txt', 'small.txt', 'zero.bin', 'dir'] }]);
    // 199,990 and 10 characters fill the 200,000 exactly. The 11 in between do not fit after the first file.
    const files = { 'big.txt': 'a'.repeat(199990), 'second.txt': 'b'.repeat(11), 'small.txt': 'c'.repeat(10), 'zero.bin': 'x\0y' };
    mkdirSync(join(root, 'dir'));
    const { prompt, lines } = await readWith(root, plan, files);
    assert.deepEqual(shownIn(prompt), [['big.txt', files['big.txt']], ['small.txt', files['small.txt']]]);
    assert.ok(prompt.includes(`${FILES_HEAD}Not shown here: \`second.txt\`, \`zero.bin\`, \`dir\`\n\n### big.txt\n`));
    assert.equal(prompt.includes('Not there yet'), false);
    assert.equal(prompt.includes('x\0y') || prompt.includes('b'.repeat(11)), false);
    assert.deepEqual(lines, ['plan review round 1: files shown 2, not there yet 0, not shown 3', 'plan review passed']);
  });
});

test('files left all: when every file the tasks own is left out, the line names all of them and no file is shown', async () => {
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['zero.bin', 'dir'] }]);
    mkdirSync(join(root, 'dir'));
    const { prompt, lines } = await readWith(root, plan, { 'zero.bin': 'x\0y' });
    assert.deepEqual(shownIn(prompt), []);
    assert.ok(prompt.endsWith(`${FILES_HEAD}Not shown here: \`zero.bin\`, \`dir\`\n`));
    assert.equal(prompt.includes('Not there yet'), false);
    assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 0, not shown 2', 'plan review passed']);
  });
});

test('review turns: the turns of the reader and of the lead that rewrites go into the ledger, and a session without turns has none', async () => {
  await withRepo(async (root) => {
    const reader = reply(verdict(false, ['t1: a rule has no test.']), { turns: 7 });
    const h = harness([reader], [reply('I cannot fix this.', { turns: null }), reply(planOne('Second goal.'), { turns: 3 })]);
    assert.equal(await reviewPlan(optsOf(root, h, [])), 'rewritten');
    const sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
    assert.deepEqual(sessions.map((e) => [e.role, e.turns]), [['plan-reviewer', 7], ['lead', undefined], ['lead', 3]]);
    assert.equal('turns' in sessions[1], false);
  });
});

// The role and the pair of each session, in the order they started.
const ranOn = (h: Harness): string[] => h.calls.map((c) => `${c.role} ${c.model}/${c.effort}`);

test('reader pair: a new plan is read on the first pair of the reviewer list', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(true, [])]);
    const config: Config = { ...defaults(), ladder: LADDER, models: { reviewer: [['r0', 'medium'], ['r1', 'max']] } };
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'passed');
    assert.deepEqual(ranOn(h), ['reviewer r0/medium']);
  });
});

test('rewrite on the planner: the lead that rewrites a plan runs on each pair of the planner in turn', async () => {
  // Without a list of its own the planner is the one pair of `plan`: one lead session, and no second one when it gives no plan.
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.'])], ['I cannot fix this.']);
    const lines: string[] = [];
    const config: Config = { ...defaults(), ladder: LADDER, plan: ['p0', 'max'] };
    assert.equal(await reviewPlan(optsOf(root, h, lines, { config })), 'failed');
    assert.deepEqual(ranOn(h), ['reviewer sonnet/high', 'lead p0/max']);
    assert.deepEqual(lines.slice(2), ['plan fix level 0', 'plan review: no rewrite, building as it is']);
  });
  // A planner list of two pairs: the second pair rewrites after the first gave no plan. The list of the lead is not used.
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.'])], ['I cannot fix this.', planOne('Second goal.')]);
    const config: Config = { ...defaults(), ladder: LADDER, models: { planner: [['p1', 'high'], ['p2', 'xhigh']], lead: [['l0', 'low']] } };
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'rewritten');
    assert.deepEqual(ranOn(h), ['reviewer sonnet/high', 'lead p1/high', 'lead p2/xhigh']);
    assert.deepEqual(read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [`${e.role} ${e.model}/${e.effort}`] : [])),
      ['plan-reviewer sonnet/high', 'lead p1/high', 'lead p2/xhigh']);
  });
});

test('principles plan review: the prompt of the plan reviewer holds the index after its skill', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(true, [])]);
    const lines: string[] = [];
    assert.equal(await reviewPlan(optsOf(root, h, lines)), 'passed');
    const prompt = h.calls[0].prompt;
    assert.ok(prompt.startsWith('# Plan reviewer\n'), prompt.slice(0, 80));
    assert.ok(prompt.includes(`\n\n${principlesIndex()}\n\n# Plan review brief\n`));
  });
});

test('plan review model time: the plan review session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withRepo(async (root) => {
      const h = harness([verdict(true, [])]);
      const lines: string[] = [];
      const start: Start = async (o) => {
        const r = await h.start(o);
        return ms === null ? r : { ...r, apiMs: ms };
      };
      assert.equal(await reviewPlan(optsOf(root, h, lines, { start })), 'passed');
      const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'plan-reviewer');
      assert.ok(line?.kind === 'session');
      assert.equal(line.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in line, false);
    });
  }
});

test('reader tests shown: a test file that names a file a task owns from its own folder or from the root is shown under Tests that read these files', async () => {
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['docs/a.md'] }]);
    const files = {
      'docs/a.md': '# A\n',
      'test/a.test.js': "const t = readFileSync(new URL('../docs/a.md', import.meta.url), 'utf8');\n",
      'test/sub/b.test.js': "const t = readFileSync(join(root, \"docs/a.md\"), 'utf8');\n",
      'test/c.test.js': "const t = 'docs/b.md';\n",
    };
    const { prompt } = await readWith(root, plan, files);
    const what = 'Test files that no task owns and whose text names a file a task owns, as they stand before the build. A task that changes such a file keeps each of them green: it owns the test too, or its rules hold what the test checks.';
    const at = prompt.indexOf('\n\n## Tests that read these files\n\n');
    assert.ok(at > 0, 'the prompt has a section Tests that read these files');
    assert.ok(prompt.includes(`\n\n## Tests that read these files\n\n${what}\n\n### test/a.test.js\n`));
    // The Files section ends with the line break after its last END DATA line, which `shownIn` needs: the slice keeps it.
    assert.deepEqual(shownIn(prompt.slice(0, at + 1)), [['docs/a.md', files['docs/a.md']]]);
    assert.deepEqual(shownIn(prompt).slice(1), [['test/a.test.js', files['test/a.test.js']], ['test/sub/b.test.js', files['test/sub/b.test.js']]]);
    assert.equal(prompt.includes('### test/c.test.js'), false);
    assert.equal(prompt.includes('Not shown here'), false);
  });
});

test('reader tests imports: an import, a test file a task owns and a file outside a test folder are no readers, and no reader means no section', async () => {
  await withRepo(async (root) => {
    const plan = planWith([{ id: 't1', cp: 'c1', owns: ['src/m.js', 'test/own.test.js'] }]);
    const files = {
      'src/m.js': 'export const m = 1;\n',
      'test/imp.test.js': "import { m } from '../src/m.js';\nconst n = await import('../src/m.js');\n",
      'test/own.test.js': "const t = readFileSync('src/m.js', 'utf8');\n",
      'tools/x.js': "const t = 'src/m.js';\n",
    };
    const { prompt } = await readWith(root, plan, files);
    assert.equal(prompt.includes('Tests that read these files'), false);
    assert.deepEqual(shownIn(prompt), [['src/m.js', files['src/m.js']], ['test/own.test.js', files['test/own.test.js']]]);
    assert.match(prompt, /\nEND DATA \w+\n$/);
  });
});
