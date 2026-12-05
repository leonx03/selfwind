import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { queueAll } from '../src/cmd/queue.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import type { Principle } from '../src/principles.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { removalGoal, unusedPrinciples, UNUSED_PLANS } from '../src/unused.ts';

const BORN = 1_000_000;
const T0 = Date.now() + 60_000;
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const CONFIG: Config = { ...defaults(), suite: [process.execPath, '-e', 'process.exit(0)'] };
const PRINCIPLE_A = '---\nname: a\nwhen: a rule a session reads\n---\nThe body of a.\n';
const PRINCIPLE_B = '---\nname: b\nwhen: a second rule\n---\nThe body of b.\n';
const A: Principle = { name: 'a', when: 'a rule a session reads', file: 'principles/a.md', body: 'The body of a.' };
type QueueOpts = Parameters<typeof queueAll>[0];
type Call = Parameters<Start>[0];

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function makeRepo(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-unused-'));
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

const noSleep = async (): Promise<void> => {};

// A start that must never run: these tests start no session.
function noStart(): { calls: Call[]; start: Start } {
  const calls: Call[] = [];
  const start: Start = async (o) => {
    calls.push(o);
    throw new Error('no session in this test');
  };
  return { calls, start };
}

function opts(root: string, start: Start, log: (line: string) => void = () => {}, over: Partial<QueueOpts> = {}): QueueOpts {
  // max 0 keeps the queue from carrying a plan, so only the learn runs.
  return { root, learn: true, max: 0, start, seats: SEAT, config: CONFIG, now: () => T0 + 5000, sleep: noSleep, log, ...over };
}

// Shipped lines of `count` plans that began at startedFrom, startedFrom + 1, and so on.
function plansRun(count: number, startedFrom: number, prefix = 'p'): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < count; i++) {
    const started = startedFrom + i;
    out.push({ kind: 'shipped', at: started + 1000, plan: `${prefix}${String(i).padStart(2, '0')}`, started_at: started });
  }
  return out;
}

function principleLine(plan: string, name: string, at = BORN + 5): Entry {
  return { kind: 'principle', at, plan, role: 'builder', name, change: 'changed' };
}

function unusedLine(name: string, at: number): Entry {
  return { kind: 'unused', at, name, goal: '0001-x' };
}

function goalFiles(root: string): string[] {
  const dir = join(root, 'plans');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.goal.txt'));
}

function goalIdOf(file: string): string {
  return file.slice(0, -'.goal.txt'.length);
}

function appendAll(root: string, entries: Entry[]): void {
  for (const e of entries) append(ledgerFile(root), e);
}

test('unused goal: a principle no reply named in the last 20 shipped plans gets one removal goal', async () => {
  await withRepo({ 'principles/a.md': PRINCIPLE_A }, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    const h = noStart();
    await queueAll(opts(root, h.start));
    assert.equal(goalFiles(root).length, 1);
    const unused = read(ledgerFile(root)).filter((e) => e.kind === 'unused');
    assert.equal(unused.length, 1);
    assert.equal(unused[0].kind === 'unused' && unused[0].name, 'a');
    assert.equal(unused[0].kind === 'unused' && unused[0].goal, goalIdOf(goalFiles(root)[0]));
    assert.equal(h.calls.length, 0);
  });
});

test('unused off: a queue run without learn proposes nothing', async () => {
  await withRepo({ 'principles/a.md': PRINCIPLE_A }, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    const h = noStart();
    await queueAll(opts(root, h.start, () => {}, { learn: false }));
    assert.equal(goalFiles(root).length, 0);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'unused').length, 0);
  });
});

test('unused named: a principle named in one of the 20 plans stays', () => {
  const plain = unusedPrinciples(plansRun(UNUSED_PLANS, BORN + 1), [A], () => BORN);
  assert.equal(plain.length, 1);
  const named = unusedPrinciples([...plansRun(UNUSED_PLANS, BORN + 1), principleLine('p05', 'a')], [A], () => BORN);
  assert.deepEqual(named, []);
});

test('unused young: a principle with fewer than 20 shipped plans since it was added stays', () => {
  assert.deepEqual(unusedPrinciples(plansRun(UNUSED_PLANS - 1, BORN + 1), [A], () => BORN), []);
  assert.equal(unusedPrinciples(plansRun(UNUSED_PLANS, BORN + 1), [A], () => BORN).length, 1);
});

test('unused before: a plan that began before the principle was added does not count', () => {
  const before = plansRun(UNUSED_PLANS, BORN - 100_000);
  assert.deepEqual(unusedPrinciples(before, [A], () => BORN), []);
  const mixed = [...before, ...plansRun(UNUSED_PLANS, BORN + 1000, 'q')];
  const found = unusedPrinciples(mixed, [A], () => BORN);
  assert.equal(found.length, 1);
  assert.ok(found[0].plans.every((p) => p.startsWith('q')));
});

test('unused newest: a principle named only in an older plan is unused', () => {
  const runs = plansRun(25, BORN + 1);
  const found = unusedPrinciples([...runs, principleLine('p00', 'a')], [A], () => BORN);
  assert.equal(found.length, 1);
  assert.equal(found[0].plans.length, UNUSED_PLANS);
  assert.equal(found[0].plans[0], 'p24');
  assert.deepEqual(unusedPrinciples([...runs, principleLine('p24', 'a')], [A], () => BORN), []);
});

test('unused twice: a plan shipped twice counts once', () => {
  const again: Entry = { kind: 'shipped', at: BORN + 9000, plan: 'p05', started_at: BORN + 6 };
  assert.deepEqual(unusedPrinciples([...plansRun(19, BORN + 1), again], [A], () => BORN), []);
  assert.equal(unusedPrinciples([...plansRun(20, BORN + 1), again], [A], () => BORN).length, 1);
  // The newest shipped line decides the order: a second line of p00 that shipped last puts p00 first, once.
  const late: Entry = { kind: 'shipped', at: BORN + 99_000, plan: 'p00', started_at: BORN + 1 };
  const found = unusedPrinciples([...plansRun(25, BORN + 1), late], [A], () => BORN);
  assert.equal(found.length, 1);
  assert.equal(found[0].plans[0], 'p00');
  assert.equal(new Set(found[0].plans).size, UNUSED_PLANS);
});

test('unused again: a principle the owner kept is proposed again only after 20 more shipped plans', () => {
  const U = BORN + 2000;
  const before = [...plansRun(UNUSED_PLANS, BORN + 1), unusedLine('a', U)];
  assert.deepEqual(unusedPrinciples(before, [A], () => BORN), []);
  const some = [...before, ...plansRun(UNUSED_PLANS - 1, U + 1, 'q')];
  assert.deepEqual(unusedPrinciples(some, [A], () => BORN), []);
  const more = [...some, ...plansRun(1, U + 100, 'r')];
  const found = unusedPrinciples(more, [A], () => BORN);
  assert.equal(found.length, 1);
  assert.equal(found[0].plans.length, UNUSED_PLANS);
});

test('unused goal text: the goal names the principle, its file, its when line, its plans and the yes of the owner', () => {
  const u = unusedPrinciples(plansRun(UNUSED_PLANS, BORN + 1), [A], () => BORN)[0];
  // The 20 plans, newest first: p19 down to p00.
  const ids = Array.from({ length: UNUSED_PLANS }, (_, i) => `p${String(UNUSED_PLANS - 1 - i).padStart(2, '0')}`);
  assert.deepEqual(u.plans, ids);
  assert.equal(removalGoal(u), [
    'Remove the principle a: no reply named it in the last 20 shipped plans.',
    'Its file is principles/a.md and its when line is: a rule a session reads',
    `The plans: ${ids.join(', ')}`,
    'Delete the file, and change every test and every line that names the principle.',
    'Owner choice: a principle is removed only when the owner says yes at the merge. Selfwind asks that question itself when the branch deletes the file.',
  ].join('\n'));
});

test('unused one: a run starts one goal, for the first unused principle by name', async () => {
  await withRepo({ 'principles/a.md': PRINCIPLE_A, 'principles/b.md': PRINCIPLE_B }, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    const h = noStart();
    await queueAll(opts(root, h.start));
    const files = goalFiles(root);
    assert.equal(files.length, 1);
    assert.ok(readFileSync(join(root, 'plans', files[0]), 'utf8').startsWith('Remove the principle a: '));
  });
});

test('unused untracked: a principle file that no commit added stays', async () => {
  await withRepo({ 'principles/a.md': PRINCIPLE_A }, async (root) => {
    writeFileSync(join(root, 'principles/b.md'), PRINCIPLE_B);
    appendAll(root, [...plansRun(UNUSED_PLANS, T0 + 1), principleLine('p05', 'a', T0 + 2)]);
    const h = noStart();
    await queueAll(opts(root, h.start));
    assert.equal(goalFiles(root).length, 0);
  });
});

test('unused open goal: while a principle goal is open no removal goal starts', async () => {
  // Either line that a candidate or an unused run wrote names the open goal.
  const openLines: Entry[][] = [
    [{ kind: 'candidate', at: T0 + 2, name: 'x', what: 'w', plans: 'p1; p2', verdict: 'stands', reason: '', goal: '0009-g' }],
    [{ kind: 'unused', at: T0 + 2, name: 'x', goal: '0009-g' }],
  ];
  for (const lines of openLines) {
    await withRepo({ 'principles/a.md': PRINCIPLE_A }, async (root) => {
      appendAll(root, [...plansRun(UNUSED_PLANS, T0 + 1), ...lines]);
      mkdirSync(join(root, 'plans'), { recursive: true });
      writeFileSync(join(root, 'plans/0009-g.goal.txt'), 'Add the principle x\n');
      const h = noStart();
      await queueAll(opts(root, h.start));
      assert.deepEqual(goalFiles(root), ['0009-g.goal.txt']);
      const unused = read(ledgerFile(root)).filter((e) => e.kind === 'unused').length;
      assert.equal(unused, lines.filter((e) => e.kind === 'unused').length);
    });
  }
});

test('unused no folder: a repo without principles proposes nothing', async () => {
  await withRepo({}, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    const logged: string[] = [];
    const h = noStart();
    await queueAll(opts(root, h.start, (line) => logged.push(line)));
    assert.equal(goalFiles(root).length, 0);
    assert.equal(logged.some((l) => l.startsWith('unused')), false);
  });
});

test('unused failed: an error while proposing never stops the queue', async () => {
  await withRepo({ 'principles/bad.md': 'no front matter here\n' }, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans/p2.md'), '# p2\n\nA plan.\n');
    const logged: string[] = [];
    const h = noStart();
    const lines = await queueAll(opts(root, h.start, (line) => logged.push(line), { max: undefined }));
    assert.ok(logged.some((l) => l.startsWith('unused failed')));
    assert.ok(lines.some((l) => l.plan === 'p2'));
  });
});

test('unused log: a removal goal logs its principle and its plan', async () => {
  await withRepo({ 'principles/a.md': PRINCIPLE_A }, async (root) => {
    appendAll(root, plansRun(UNUSED_PLANS, T0 + 1));
    const logged: string[] = [];
    const h = noStart();
    await queueAll(opts(root, h.start, (line) => logged.push(line)));
    const id = goalIdOf(goalFiles(root)[0]);
    assert.ok(logged.includes(`unused a: goal ${id}`));
  });
});
