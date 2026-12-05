import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { learnMisses, disprovePrompt, dueKinds, openPrincipleGoal, parseDisprove, principleGoal } from '../src/candidates.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { queueAll } from '../src/cmd/queue.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Candidate, Entry, Unused } from '../src/ledger.ts';
import { MISS_FROM } from '../src/misses.ts';
import { loadPrinciples } from '../src/principles.ts';
import type { Start } from '../src/run.ts';
import { seatFile } from '../src/seats.ts';
import type { Seat } from '../src/seats.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const DAY = 24 * 60 * 60 * 1000;
const NOW = MISS_FROM + 60_000;
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const CONFIG: Config = { ...defaults(), suite: [process.execPath, '-e', 'process.exit(0)'] };
const PRINCIPLE_A = '---\nname: a\nwhen: when a thing happens.\n---\n# A\n\nDo the thing.\n';
type QueueOpts = Parameters<typeof queueAll>[0];
type Call = Parameters<Start>[0];

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function makeRepo(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-candidates-'));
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

// A repo with one principle, `a`, unless the files say otherwise.
async function withRepo(files: Record<string, string>, body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo({ 'principles/a.md': PRINCIPLE_A, ...files });
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function verdictReply(value: Record<string, unknown>): SessionResult {
  return reply(json(value));
}

const STANDS = (): SessionResult => verdictReply({ verdict: 'stands', reason: 'Checked the plans and the ledger.' });

// A start that answers a sort brief with the kinds given, and the n-th disprove brief with `disprove(n)`, where n counts from 1.
function fakeRun(disprove: (n: number) => SessionResult = STANDS, kinds: string[] = ['rule-without-test']) {
  const calls: Call[] = [];
  let disproves = 0;
  const start: Start = async (o) => {
    calls.push(o);
    if (o.prompt.includes('# Sort brief')) {
      return reply(json({ kinds: kinds.map((name) => ({ name, what: `${name} was missed.`, principle: null })) }));
    }
    if (o.prompt.includes('# Disprove brief')) {
      disproves += 1;
      return disprove(disproves);
    }
    return reply('');
  };
  const disproveCalls = (): Call[] => calls.filter((c) => c.prompt.includes('# Disprove brief'));
  return { calls, start, disproveCalls };
}

function opts(root: string, start: Start, log: (line: string) => void = () => {}, over: Partial<QueueOpts> = {}): QueueOpts {
  // max 0 keeps the queue from carrying a goal that the learn starts, so only the learn runs.
  return { root, learn: true, max: 0, start, seats: SEAT, config: CONFIG, now: () => NOW, sleep: async () => {}, log, ...over };
}

function ledgerOf(root: string): Entry[] {
  return read(ledgerFile(root));
}

function put(root: string, entry: Entry): void {
  append(ledgerFile(root), entry);
}

function review(root: string, plan: string, at: number, reasons = 'The rule has no test.', checkpoint = ''): void {
  put(root, { kind: 'review', at, plan, checkpoint, reasons });
}

function miss(root: string, plan: string, name: string, at: number, reviewAt: number, principle = '', checkpoint = ''): void {
  put(root, { kind: 'miss', at, plan, checkpoint, review_at: reviewAt, name, what: `${name} was missed.`, principle });
}

// Two failed reviews in two plans, both sorted as the kind `rule-without-test` at NOW.
function twoPlans(root: string): void {
  review(root, '0001-a', MISS_FROM + 1000);
  review(root, '0002-b', MISS_FROM + 2000);
}

function candidates(root: string): Candidate[] {
  return ledgerOf(root).filter((e): e is Candidate => e.kind === 'candidate');
}

function goalFiles(root: string): string[] {
  const dir = join(root, 'plans');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.goal.txt'));
}

// The part of a prompt that holds the line which starts with `start`.
function lineStarting(prompt: string, start: string): string | undefined {
  return prompt.split('\n').find((l) => l.startsWith(start));
}

// The environment of a child that runs the real entry point with a home of its own.
function envFor(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

test('candidate goal: two failed reviews in two plans with the same kind lead to one candidate, three disprove sessions and one goal', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun();
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 5, 'two sorts and three disproves');
    assert.equal(h.disproveCalls().length, 3);
    assert.equal(goalFiles(root).length, 1);
    const cs = candidates(root);
    assert.equal(cs.length, 1);
    assert.equal(cs[0].verdict, 'stands');
    assert.equal(cs[0].goal, goalFiles(root)[0].slice(0, -'.goal.txt'.length));
  });
});

test('candidate off: a queue run without learn sorts nothing and disproves nothing', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun();
    await queueAll(opts(root, h.start, () => {}, { learn: false }));
    assert.equal(h.calls.length, 0);
    assert.equal(candidates(root).length, 0);
  });
});

test('candidate disproved: a candidate that one session disproves starts nothing', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun((n) => (n === 1 ? verdictReply({ verdict: 'disproved', reason: 'Already covered by a check.' }) : STANDS()));
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 3, 'two sorts and one disprove');
    assert.equal(goalFiles(root).length, 0);
    const cs = candidates(root);
    assert.equal(cs[0].verdict, 'disproved');
    assert.equal(cs[0].reason, 'Already covered by a check.');
  });
});

test('candidate one plan: a kind that shows in one plan only is no candidate', async () => {
  await withRepo({}, async (root) => {
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1);
    miss(root, '0001-a', 'rule-without-test', NOW - 500, MISS_FROM + 2);
    assert.deepEqual(dueKinds(root, ledgerOf(root), NOW), []);
    const h = fakeRun();
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 0);
  });
});

test('candidate covered: a miss that a principle covers does not count', async () => {
  await withRepo({}, async (root) => {
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1, 'a');
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2, 'a');
    assert.deepEqual(dueKinds(root, ledgerOf(root), NOW), []);
  });
});

test('candidate window: a miss older than 30 days does not count', async () => {
  await withRepo({}, async (root) => {
    const old = NOW - 31 * DAY;
    miss(root, '0001-a', 'rule-without-test', old, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', old, MISS_FROM + 2);
    assert.deepEqual(dueKinds(root, ledgerOf(root), NOW), []);
  });
});

test('candidate again: a kind returns only after two more plans show it', async () => {
  await withRepo({}, async (root) => {
    miss(root, '0001-a', 'rule-without-test', NOW - 20_000, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', NOW - 19_000, MISS_FROM + 2);
    put(root, { kind: 'candidate', at: NOW - 10_000, name: 'rule-without-test', what: 'x', plans: '0001-a; 0002-b', verdict: 'disproved', reason: 'r', goal: '' });
    miss(root, '0003-c', 'rule-without-test', NOW - 5000, MISS_FROM + 3);
    assert.deepEqual(dueKinds(root, ledgerOf(root), NOW), []);
    miss(root, '0004-d', 'rule-without-test', NOW - 4000, MISS_FROM + 4);
    const due = dueKinds(root, ledgerOf(root), NOW);
    assert.equal(due.length, 1);
    assert.deepEqual(due[0].plans, ['0003-c', '0004-d']);
  });
});

test('candidate open goal: while a principle goal is open no further candidate starts', async () => {
  await withRepo({ 'plans/0009-g.goal.txt': 'Goal\n' }, async (root) => {
    put(root, { kind: 'candidate', at: NOW - 5000, name: 'other-kind', what: 'x', plans: '0008-h', verdict: 'stands', reason: '', goal: '0009-g' });
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2);
    const h = fakeRun();
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 0, 'the open goal holds the kind back');
  });
  await withRepo({ 'plans/0009-g.goal.txt': 'Goal\n' }, async (root) => {
    put(root, { kind: 'candidate', at: NOW - 5000, name: 'other-kind', what: 'x', plans: '0008-h', verdict: 'stands', reason: '', goal: '0009-g' });
    put(root, { kind: 'shipped', at: NOW - 4000, plan: '0009-g', started_at: NOW - 6000 });
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2);
    const h = fakeRun();
    await queueAll(opts(root, h.start));
    assert.equal(h.disproveCalls().length, 3, 'a shipped goal holds nothing back');
  });
  await withRepo({ 'plans/0009-g.goal.txt': 'Goal\n' }, async (root) => {
    const unused: Unused = { kind: 'unused', at: NOW - 5000, name: 'other-kind', goal: '0009-g' };
    put(root, unused);
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2);
    const h = fakeRun();
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 0, 'an unused line with an open goal holds the kind back');
  });
});

test('candidate open plan: a goal whose plan file exists holds kinds back, and one whose files are gone does not', async () => {
  await withRepo({ 'plans/0009-g.md': '# Plan\n' }, async (root) => {
    put(root, { kind: 'candidate', at: NOW - 5000, name: 'other-kind', what: 'x', plans: '0008-h', verdict: 'stands', reason: '', goal: '0009-g' });
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2);
    assert.equal(openPrincipleGoal(root, ledgerOf(root)), '0009-g');
    assert.deepEqual(dueKinds(root, ledgerOf(root), NOW), []);
    rmSync(join(root, 'plans', '0009-g.md'));
    assert.equal(openPrincipleGoal(root, ledgerOf(root)), null);
    assert.equal(dueKinds(root, ledgerOf(root), NOW).length, 1);
  });
});

test('candidate line: the candidate line of a goal names its plans and its goal', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: fakeRun().start, now: () => NOW, log: () => {} });
    const [c] = candidates(root);
    assert.equal(c.name, 'rule-without-test');
    assert.equal(c.what, 'rule-without-test was missed.');
    assert.equal(c.plans, '0001-a; 0002-b');
    assert.equal(c.verdict, 'stands');
    assert.equal(c.reason, '');
    assert.equal(c.goal, goalFiles(root)[0].slice(0, -'.goal.txt'.length));
  });
});

test('candidate unread: a disprove session without a verdict starts nothing', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun((n) => (n === 1 ? reply('I could not decide.') : STANDS()));
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: () => {} });
    assert.equal(h.disproveCalls().length, 1);
    assert.equal(goalFiles(root).length, 0);
    assert.equal(candidates(root)[0].verdict, 'unread');
    assert.equal(candidates(root)[0].reason, 'the reply held no verdict');
  });
});

test('candidate limited: a limited disprove session writes no candidate line', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun((n) => (n === 1 ? STANDS() : { ...reply(''), ok: false, limited: true }));
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: () => {} });
    const sessions = ledgerOf(root).filter((e) => e.kind === 'session' && e.role === 'disprover');
    assert.equal(sessions.length, 2);
    assert.equal(candidates(root).length, 0);
  });
});

test('candidate session: each disprove session is read-only on the cheapest model with a disprover line', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const h = fakeRun();
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: () => {} });
    const calls = h.disproveCalls();
    assert.equal(calls.length, 3);
    for (const c of calls) {
      assert.equal(c.model, 'haiku');
      assert.equal(c.effort, 'low');
      assert.equal(c.role, 'reviewer');
    }
    const lines = ledgerOf(root).filter((e) => e.kind === 'session' && e.role === 'disprover');
    assert.equal(lines.length, 3);
    assert.ok(lines.every((e) => e.kind === 'session' && e.plan === ''));
  });
});

test('candidate prompt: the prompt holds the candidate, its evidence and the principles', async () => {
  await withRepo({}, async (root) => {
    review(root, '0001-a', MISS_FROM + 1000, 'A rule had no test.');
    review(root, '0002-b', MISS_FROM + 2000, 'Another rule had no test.');
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1000);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2000);
    const entries = ledgerOf(root);
    const [due] = dueKinds(root, entries, NOW);
    const prompt = disprovePrompt(due, entries, loadPrinciples(join(root, 'principles')));
    assert.ok(prompt.startsWith('# Disprove brief'));
    assert.ok(prompt.includes('Name: rule-without-test'));
    assert.ok(prompt.includes('What: rule-without-test was missed.'));
    assert.ok(prompt.includes('plan 0001-a, plan review: A rule had no test.'));
    assert.ok(prompt.includes('plan 0002-b, plan review: Another rule had no test.'));
    assert.ok(prompt.includes('- a: when a thing happens.'));
  });
});

test('candidate prompt fence: the candidate and the evidence stand between BEGIN DATA and END DATA', async () => {
  await withRepo({}, async (root) => {
    review(root, '0001-a', MISS_FROM + 1000);
    review(root, '0002-b', MISS_FROM + 2000);
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1000);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2000);
    const entries = ledgerOf(root);
    const [due] = dueKinds(root, entries, NOW);
    const prompt = disprovePrompt(due, entries, []);
    const m = /BEGIN DATA (\w+)\nName: rule-without-test\nWhat: [^\n]*\nEND DATA \1/.exec(prompt);
    assert.ok(m, prompt);
    // Each fence draws its own marker, so the evidence fence is read with its own.
    const ev = /## Evidence\n\n[^\n]*\nBEGIN DATA (\w+)\n([\s\S]*?)\nEND DATA \1/.exec(prompt);
    assert.ok(ev, prompt);
    assert.ok(ev[2].includes('plan 0001-a, plan review: The rule has no test.'));
    assert.ok(ev[2].includes('plan 0002-b, plan review: The rule has no test.'));
  });
});

test('candidate evidence cut: the reasons of an evidence line are squeezed to one line and cut to 600 characters', async () => {
  await withRepo({}, async (root) => {
    const reasons = [`first ${'a'.repeat(200)}`, `second ${'b'.repeat(200)}`, `third ${'c'.repeat(400)}`].join('\n');
    assert.ok(reasons.length > 700);
    review(root, '0001-a', MISS_FROM + 1000, reasons);
    review(root, '0002-b', MISS_FROM + 2000);
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1000);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2000);
    const entries = ledgerOf(root);
    const [due] = dueKinds(root, entries, NOW);
    const prompt = disprovePrompt(due, entries, []);
    const line = lineStarting(prompt, '- 2026-12-06, plan 0001-a, plan review: ');
    assert.ok(line !== undefined, prompt);
    const squeezed = reasons.replace(/\s+/g, ' ').trim();
    assert.equal(line, `- 2026-12-06, plan 0001-a, plan review: ${squeezed.slice(0, 600)}`);
    assert.ok(!line.includes(squeezed.slice(0, 601)));
  });
});

test('candidate evidence missing: an evidence line without its review says not found', async () => {
  await withRepo({}, async (root) => {
    review(root, '0002-b', MISS_FROM + 2000);
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1000);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2000);
    const entries = ledgerOf(root);
    const [due] = dueKinds(root, entries, NOW);
    const line = lineStarting(disprovePrompt(due, entries, []), '- 2026-12-06, plan 0001-a');
    assert.ok(line !== undefined);
    assert.ok(line.endsWith(': not found'), line);
  });
});

test('candidate parse: the last json block is the verdict', () => {
  const text = `Thinking.\n${FENCE}json\n{"verdict": "disproved", "reason": "old"}\n${FENCE}\nFinal:\n${FENCE}json\n{"verdict": "stands", "reason": "  Checked the plans. "}\n${FENCE}`;
  assert.deepEqual(parseDisprove(text), { verdict: 'stands', reason: 'Checked the plans.' });
  assert.deepEqual(parseDisprove('{"verdict": "disproved", "reason": "Covered."}'), { verdict: 'disproved', reason: 'Covered.' });
});

test('candidate parse refuses: a malformed verdict gives null', () => {
  assert.equal(parseDisprove('{"verdict": "maybe", "reason": "x"}'), null);
  assert.equal(parseDisprove('{"verdict": "stands", "reason": 3}'), null);
  assert.equal(parseDisprove('{"verdict": "disproved", "reason": "   "}'), null);
  assert.equal(parseDisprove('no json at all'), null);
});

test('candidate goal text: the goal names the principle, its evidence, its file and the yes of the owner', async () => {
  await withRepo({}, async (root) => {
    review(root, '0001-a', MISS_FROM + 1000);
    review(root, '0002-b', MISS_FROM + 2000);
    miss(root, '0001-a', 'rule-without-test', NOW - 1000, MISS_FROM + 1000);
    miss(root, '0002-b', 'rule-without-test', NOW - 500, MISS_FROM + 2000);
    const entries = ledgerOf(root);
    const [due] = dueKinds(root, entries, NOW);
    const text = principleGoal(due, entries);
    assert.ok(text.startsWith('Add the principle rule-without-test: rule-without-test was missed.\n'));
    assert.ok(text.includes('came back in 2 plans in the last 30 days'));
    assert.ok(text.includes('- 2026-12-06, plan 0001-a, plan review: The rule has no test.'));
    assert.ok(text.includes('- 2026-12-06, plan 0002-b, plan review: The rule has no test.'));
    assert.ok(text.includes('principles/rule-without-test.md'));
    assert.ok(text.includes('the owner says yes at the merge'));
  });
});

test('candidate no folder: a repo without principles learns nothing', async () => {
  const root = makeRepo({});
  try {
    twoPlans(root);
    const lines: string[] = [];
    const h = fakeRun();
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: (l) => lines.push(l) });
    assert.equal(h.calls.length, 0);
    assert.deepEqual(lines, []);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('candidate quiet: nothing to do reads no seats and no config', async () => {
  await withRepo({ 'selfwind.config.json': '{ not json' }, async (root) => {
    const lines: string[] = [];
    const h = fakeRun();
    await learnMisses({ root, seats: SEAT, start: h.start, now: () => NOW, log: (l) => lines.push(l) });
    assert.equal(h.calls.length, 0);
    assert.equal(lines.some((l) => l.startsWith('miss failed')), false);
  });
});

test('candidate failed: an error while learning never stops the queue', async () => {
  await withRepo({ 'plans/p2.md': '# Plan p2\n' }, async (root) => {
    twoPlans(root);
    const lines: string[] = [];
    const h = fakeRun();
    const start: Start = async (o) => {
      if (o.prompt.includes('# Disprove brief')) throw new Error('the session broke');
      return h.start(o);
    };
    const carried = await queueAll(opts(root, start, (line) => lines.push(line), { max: undefined }));
    assert.ok(lines.some((l) => l.startsWith('miss failed')), lines.join('\n'));
    assert.ok(carried.some((l) => l.plan === 'p2'), JSON.stringify(carried));
    assert.equal(candidates(root).length, 0);
  });
});

test('candidate main: selfwind queue --one learns misses', async () => {
  await withRepo({}, async (root) => {
    const at = Date.now() - 60_000;
    miss(root, '0001-a', 'rule-without-test', at, MISS_FROM + 1);
    miss(root, '0002-b', 'rule-without-test', at, MISS_FROM + 2);
    const home = mkdtempSync(join(tmpdir(), 'selfwind-home-'));
    try {
      mkdirSync(join(home, '.selfwind'), { recursive: true });
      writeFileSync(seatFile(home), 'not json');
      const r = spawnSync(process.execPath, [CLI, 'queue', '--one'], { cwd: root, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('miss failed: seat file: not valid JSON'), r.stdout);
      assert.equal(candidates(root).length, 0);
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('candidate log: each candidate logs its verdict', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    const lines: string[] = [];
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: fakeRun().start, now: () => NOW, log: (l) => lines.push(l) });
    assert.ok(lines.some((l) => /^candidate rule-without-test: stands, goal \S+$/.test(l)), lines.join('\n'));
  });
  await withRepo({}, async (root) => {
    twoPlans(root);
    const lines: string[] = [];
    const h = fakeRun((n) => (n === 1 ? verdictReply({ verdict: 'disproved', reason: 'Covered.' }) : STANDS()));
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: (l) => lines.push(l) });
    assert.ok(lines.includes('candidate rule-without-test: disproved: Covered.'), lines.join('\n'));
  });
});

test('candidate next: after a disproved candidate the next due kind gets its sessions', async () => {
  await withRepo({}, async (root) => {
    twoPlans(root);
    // `another-kind` sorts before `rule-without-test`, so it is handled first and is disproved.
    const h = fakeRun((n) => (n === 1 ? verdictReply({ verdict: 'disproved', reason: 'Not one kind.' }) : STANDS()), ['another-kind', 'rule-without-test']);
    await learnMisses({ root, seats: SEAT, config: CONFIG, start: h.start, now: () => NOW, log: () => {} });
    const cs = candidates(root);
    assert.deepEqual(cs.map((c) => [c.name, c.verdict]), [['another-kind', 'disproved'], ['rule-without-test', 'stands']]);
    assert.equal(h.disproveCalls().length, 4);
  });
});
