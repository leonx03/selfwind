import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { lookBrief } from '../src/brief.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import type { LookResult } from '../src/look.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Session } from '../src/ledger.ts';
import { runPlan } from '../src/run.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const PLAN = 'plans/p1.md';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const TWO_SEATS: Seat[] = [
  { name: 'a', harness: 'claude-code', dir: null },
  { name: 'b', harness: 'claude-code', dir: null },
];
const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const THREE_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high'], ['opus', 'high']];
const NAMES = ['board-desktop', 'board-phone', 'artboard-desktop', 'artboard-phone'];

interface Call { role: Role; task: string; cwd: string; prompt: string; model: string; effort: string; seat: string; attempt: number }
type LookFn = (work: string, outDir: string) => Promise<LookResult>;
// What a fake look answers: a skip or a failed picture, or null for the four pictures.
type Shot = { skipped: string } | { failed: string } | null;

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// The tasks of checkpoint c1: t1 with the files of the given name, and t2 with those of `second` when it is given.
// The files of a task are src/<name>.ts and test/<name>.test.js.
function planOn(name: string, use?: string[], second?: string): string {
  const named: [string, string][] = [['t1', name]];
  if (second !== undefined) named.push(['t2', second]);
  const tasks = named.map(([id, n]) => ({ id, checkpoint: 'c1', title: `Task ${id}`, owns: [`src/${n}.ts`, `test/${n}.test.js`], waits: [], why: 'test' }));
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: use ?? ['node', '-e', 'process.exit(0)'],
    status: 'open', commit: null, evidence: null,
  }];
  const criteria = named.map(([id, n]) => ({
    id: `${id}-run`, task: id, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${id} returns`, `test/${n}.test.js`],
    mutation: { file: `src/${n}.ts`, intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }));
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-look-run-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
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

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function pins(id: string): string {
  return json([{ id: `${id}-run`, find: 'return 1;', replace: 'return 2;' }]);
}

// A board or other owned source that builds to `return 1;` and a test that holds it, named for its task.
function writeOwned(cwd: string, name: string, task: string): void {
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'test'), { recursive: true });
  writeFileSync(join(cwd, 'src', `${name}.ts`), 'export function run() {\n  return 1;\n}\n');
  writeFileSync(join(cwd, 'test', `${name}.test.js`), [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    `import { run } from '../src/${name}.ts';`,
    '',
    `test('${task} returns one', () => {`,
    '  assert.equal(run(), 1);',
    '});',
    '',
  ].join('\n'));
}

// The default answers of the builder and the code reviewer; a look session is answered by the test itself.
function codeAndBuild(name: string, c: Call): SessionResult {
  if (c.role === 'builder') {
    writeOwned(c.cwd, name, c.task);
    return reply(pins(c.task));
  }
  if (c.role === 'reviewer') return reply(verdict(true, []));
  return reply('no plan here');
}

// The builders of a two-task plan: t1 writes the board, and t2 the note of planOn(..., 'note').
const buildTwo = (c: Call): SessionResult => codeAndBuild(c.task === 't2' ? 'note' : 'board', c);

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

const isLook = (c: Call): boolean => c.role === 'reviewer' && c.prompt.startsWith('# Look brief:');
const looksOf = (calls: Call[]): Call[] => calls.filter(isLook);
const buildsOf = (calls: Call[]): Call[] => calls.filter((c) => c.role === 'builder');

// A fake look: it writes four pictures into its folder, or answers a skip or a failure as `behave` says.
function looking(behave: (n: number) => Shot = () => null): { shots: { work: string; outDir: string }[]; look: LookFn } {
  const shots: { work: string; outDir: string }[] = [];
  const look: LookFn = async (work, outDir) => {
    const n = shots.length;
    shots.push({ work, outDir });
    const r = behave(n);
    if (r !== null) return r;
    mkdirSync(outDir, { recursive: true });
    const pictures = NAMES.map((name) => {
      const file = join(outDir, `${name}.png`);
      writeFileSync(file, 'png');
      return { name, file };
    });
    return { pictures };
  };
  return { shots, look };
}

function opts(root: string, start: Start, look: LookFn, config: Config = ladderCfg(TWO_LEVELS), seats: Seat[] = SEAT, lines: string[] = []) {
  return { root, planFile: PLAN, start, seats, config, sleep: async () => {}, log: (line: string) => { lines.push(line); }, look };
}

test('run look pass: a board change gets pictures and a look session before its commit', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const { shots, look } = looking();
    const start = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(true, [])) : codeAndBuild('board', c)));
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(shots.length, 1);
    assert.equal(looksOf(calls).length, 1);
  });
});

test('run look fail: a failed look sends the task back with its reasons and one level up', async () => {
  await withRepo({ [PLAN]: planOn('board', undefined, 'note') }, async (root) => {
    const calls: Call[] = [];
    const { look } = looking();
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        return looksOf(calls).length === 1
          ? reply(verdict(false, ['t1: the cards have no 3 px border.']))
          : reply(verdict(true, []));
      }
      return buildTwo(c);
    });
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    const builds = buildsOf(calls).filter((c) => c.task === 't1');
    assert.equal(builds.length, 2);
    assert.ok(builds[1].prompt.includes('## Last attempt'));
    assert.ok(builds[1].prompt.includes('t1: the cards have no 3 px border.'));
    assert.equal(builds[0].model, 'haiku');
    assert.equal(builds[1].model, 'sonnet');
    // The reason names t1 only, so t2 is not built again.
    assert.equal(buildsOf(calls).filter((c) => c.task === 't2').length, 1);
  });
});

test('run look fail: a reason that names no task sends every task back', async () => {
  await withRepo({ [PLAN]: planOn('board', undefined, 'note') }, async (root) => {
    const calls: Call[] = [];
    const { look } = looking();
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        return looksOf(calls).length === 1
          ? reply(verdict(false, ['the header is too tall.']))
          : reply(verdict(true, []));
      }
      return buildTwo(c);
    });
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    for (const task of ['t1', 't2']) {
      const builds = buildsOf(calls).filter((c) => c.task === task);
      assert.equal(builds.length, 2);
      assert.ok(builds[1].prompt.includes('the header is too tall.'));
    }
  });
});

test('run look again: after a failed look the rebuilt checkpoint is looked at again', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const { shots, look } = looking();
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        return looksOf(calls).length === 1
          ? reply(verdict(false, ['t1: the cards have no 3 px border.']))
          : reply(verdict(true, []));
      }
      return codeAndBuild('board', c);
    });
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(shots.length, 2);
    const looks = looksOf(calls);
    assert.equal(looks.length, 2);
    assert.ok(calls.indexOf(looks[1]) > calls.indexOf(buildsOf(calls)[1]));
    assert.equal(buildsOf(calls).length, 2);
  });
});

test('run look none: a checkpoint that changes no screen takes no pictures', async () => {
  await withRepo({ [PLAN]: planOn('add') }, async (root) => {
    const calls: Call[] = [];
    const lines: string[] = [];
    const { shots, look } = looking();
    const start = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(true, [])) : codeAndBuild('add', c)));
    const r = await runPlan(opts(root, start, look, ladderCfg(TWO_LEVELS), SEAT, lines));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(shots.length, 0);
    assert.equal(looksOf(calls).length, 0);
    assert.ok(!lines.includes('c1 look'));
  });
});

test('run look skipped: no browser logs one line and the checkpoint commits', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const lines: string[] = [];
    const { look } = looking(() => ({ skipped: 'no Edge or Chrome found' }));
    const start = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(false, ['t1: never'])) : codeAndBuild('board', c)));
    const r = await runPlan(opts(root, start, look, ladderCfg(TWO_LEVELS), SEAT, lines));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(looksOf(calls).length, 0);
    assert.equal(lines.filter((l) => l === 'c1 look skipped: no Edge or Chrome found').length, 1);
  });
});

test('run look folder: the pictures are kept under .selfwind/looks and the session may read them', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const reads: string[][] = [];
    const { shots, look } = looking();
    const base = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(true, [])) : codeAndBuild('board', c)));
    const start: Start = (o) => {
      if (o.prompt.startsWith('# Look brief:')) reads.push(o.read ?? []);
      return base(o);
    };
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    const dir = join(root, '.selfwind', 'looks', 'p1', 'c1');
    assert.equal(shots[0].outDir, dir);
    for (const name of NAMES) assert.ok(existsSync(join(dir, `${name}.png`)));
    assert.equal(reads.length, 1);
    assert.ok(reads[0].includes(dir));
  });
});

test('run look ledger: the look move is logged and its session is in the ledger', async () => {
  const stampDir = mkdtempSync(join(tmpdir(), 'selfwind-look-stamp-'));
  const stamp = join(stampDir, 'use.txt');
  try {
    const use = [process.execPath, '-e', "require('node:fs').writeFileSync(process.argv[1], String(Date.now()))", stamp];
    await withRepo({ [PLAN]: planOn('board', use) }, async (root) => {
      const calls: Call[] = [];
      const lines: string[] = [];
      const { look } = looking();
      const start = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(true, [])) : codeAndBuild('board', c)));
      const r = await runPlan(opts(root, start, look, ladderCfg(TWO_LEVELS), SEAT, lines));
      assert.deepEqual(r, { state: 'done' });
      assert.ok(lines.includes('c1 look'));
      const useAt = Number(readFileSync(stamp, 'utf8'));
      const reviews = read(ledgerFile(root)).filter((e) => e.kind === 'session' && e.checkpoint === 'c1' && e.role === 'reviewer') as Session[];
      assert.equal(reviews.length, 2);
      const after = reviews.filter((e) => e.at > useAt);
      assert.equal(after.length, 1);
      assert.equal(after[0].plan, 'p1');
      assert.equal(after[0].checkpoint, 'c1');
      assert.equal(after[0].role, 'reviewer');
      assert.equal(after[0].task, '');
    });
  } finally {
    rmSync(stampDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('run look board fails: a board that does not start sends every task back', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const { look } = looking((n) => (n === 0 ? { failed: 'the board did not start: boom' } : null));
    const start = fakeStart(calls, (c) => (isLook(c) ? reply(verdict(true, [])) : codeAndBuild('board', c)));
    const r = await runPlan(opts(root, start, look));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(looksOf(calls).length, 1);
    const builds = buildsOf(calls);
    assert.equal(builds.length, 2);
    assert.ok(builds[1].prompt.includes('the look failed: the board did not start: boom'));
  });
});

test('run look error: a look session that ends with an error fails the look', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const { look } = looking();
    // The first look session times out, the second ends with an error, and the third passes.
    const ends: Partial<SessionResult>[] = [{ ok: false, timedOut: true }, { ok: false }];
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        const n = looksOf(calls).length - 1;
        return n < ends.length ? reply('boom', ends[n]) : reply(verdict(true, []));
      }
      return codeAndBuild('board', c);
    });
    const r = await runPlan(opts(root, start, look, ladderCfg(THREE_LEVELS)));
    assert.deepEqual(r, { state: 'done' });
    assert.equal(looksOf(calls).length, 3);
    const builds = buildsOf(calls);
    assert.equal(builds.length, 3);
    assert.ok(builds[1].prompt.includes('the look session ended with timeout'));
    assert.ok(builds[2].prompt.includes('the look session ended with error'));
  });
});

test('run look limited: a limited look runs again on another seat and the task is built once', async () => {
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const calls: Call[] = [];
    const { look } = looking();
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        return looksOf(calls).length === 1 ? reply('limited', { ok: false, limited: true }) : reply(verdict(true, []));
      }
      return codeAndBuild('board', c);
    });
    const r = await runPlan(opts(root, start, look, defaults(), TWO_SEATS));
    assert.deepEqual(r, { state: 'done' });
    const looks = looksOf(calls);
    assert.equal(looks.length, 2);
    assert.notEqual(looks[1].seat, looks[0].seat);
    assert.equal(buildsOf(calls).length, 1);
  });
});

test('run look wait: with every seat limited the look sleeps until the reset and runs again', async () => {
  const calls: Call[] = [];
  let clock = 1000000;
  const sleeps: number[] = [];
  await withRepo({ [PLAN]: planOn('board') }, async (root) => {
    const { look } = looking();
    const start = fakeStart(calls, (c) => {
      if (isLook(c)) {
        return looksOf(calls).length === 1
          ? reply('limited', { ok: false, limited: true, resetAt: clock + 5000 })
          : reply(verdict(true, []));
      }
      return codeAndBuild('board', c);
    });
    const o = {
      ...opts(root, start, look),
      now: () => clock,
      sleep: async (ms: number) => { sleeps.push(ms); clock += ms; },
    };
    const r = await runPlan(o);
    assert.deepEqual(r, { state: 'done' });
  });
  assert.deepEqual(sleeps, [5000]);
  const looks = looksOf(calls);
  assert.equal(looks.length, 2);
  assert.equal(looks[1].seat, looks[0].seat);
});

test('look brief: the brief names each picture, the task sections and DESIGN.md', () => {
  const plan = planOn('board').replace('## Tasks\n\n', '## Tasks\n\n### t1\n\nBuild the cards.\n\n');
  const pictures = [{ name: 'board-desktop', file: '/looks/board-desktop.png' }];
  const text = lookBrief(plan, 'c1', 'Cards have a 3 px border.', pictures);
  assert.ok(text.startsWith('# Look brief: c1 Checkpoint c1'));
  assert.ok(text.includes('- board-desktop: /looks/board-desktop.png'));
  assert.ok(text.includes('### t1'));
  assert.ok(text.includes('Build the cards.'));
  assert.ok(text.includes('## DESIGN.md'));
  assert.ok(text.includes('Cards have a 3 px border.'));
  assert.ok(text.includes('Test goal.'));
  // DESIGN.md sits inside a data fence under its heading.
  assert.match(text, /## DESIGN\.md\n\n[\s\S]*?BEGIN DATA (\w+)\nCards have a 3 px border\.\nEND DATA \1/);
  // The verdict record the session must answer with.
  assert.ok(text.includes('{"verdict": "fail", "reasons": ["t1: the cards have no 3 px border."]}'));
  assert.ok(lookBrief(plan, 'c1', null, pictures).includes('No DESIGN.md.'));
});

