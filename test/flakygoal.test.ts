import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { flakyGoals } from '../src/flakygoal.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';

// Runs git with the author and committer date set to `at` seconds since the epoch (0 by default).
function git(cwd: string, args: string[], at = 0): void {
  const date = `@${at} +0000`;
  const r = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

function write(dir: string, rel: string, text: string): void {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
}

function commit(dir: string, files: Record<string, string>, at = 0): void {
  for (const [rel, text] of Object.entries(files)) write(dir, rel, text);
  git(dir, ['add', '-A'], at);
  git(dir, ['commit', '-q', '-m', 'files'], at);
}

// A fresh temporary git repo with a committed test file that holds the test name `the flaky one`.
async function inRepo(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-goal-'));
  try {
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'builder@example.com']);
    git(dir, ['config', 'user.name', 'builder']);
    commit(dir, { 'test/x.test.ts': "test('the flaky one', () => {});\n" });
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function flaky(at: number, tests: string): Entry {
  return { kind: 'flaky', at, plan: '', where: 'ship', tests };
}

function put(dir: string, entries: Entry[]): void {
  for (const e of entries) append(ledgerFile(dir), e);
}

function goalNames(dir: string): string[] {
  const plans = join(dir, 'plans');
  return existsSync(plans) ? readdirSync(plans).filter((n) => n.endsWith('.goal.txt')) : [];
}

function goalOf(dir: string, plan: string): string {
  return readFileSync(join(dir, 'plans', `${plan}.goal.txt`), 'utf8');
}

const noop = (): void => {};

test('flaky goal two: two flaky lines start one high bug goal', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), { kind: 'flaky', at: 200, plan: '0009-x', where: 'heal', tests: 'the flaky one' }]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    const names = goalNames(dir);
    assert.equal(names.length, 1);
    assert.equal(names[0], `${ids[0]}.goal.txt`);
    const text = goalOf(dir, ids[0]);
    const lines = text.split('\n');
    assert.equal(lines[0], 'Bug: flaky test the flaky one. The ledger recorded it as flaky 2 times: red on one run of the suite and green on the next.');
    assert.ok(lines.includes('Test: the flaky one'));
    assert.ok(lines.includes('File: test/x.test.ts'));
    assert.ok(lines.includes(`- ${new Date(100).toISOString()}, ship, plan none`));
    assert.ok(lines.includes(`- ${new Date(200).toISOString()}, heal, plan 0009-x`));
    assert.ok(text.trimEnd().endsWith('Priority: high.'));
    assert.equal(readFileSync(join(dir, 'plans', `${ids[0]}.priority`), 'utf8').trim(), 'high');
  });
});

test('flaky goal count: three counted lines say three times and list each one', async () => {
  await inRepo(async (dir) => {
    put(dir, [
      flaky(100, 'the flaky one'),
      { kind: 'flaky', at: 200, plan: '0009-x', where: 'heal', tests: 'the flaky one' },
      flaky(300, 'the flaky one'),
    ]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    const lines = goalOf(dir, ids[0]).split('\n');
    assert.equal(lines[0], 'Bug: flaky test the flaky one. The ledger recorded it as flaky 3 times: red on one run of the suite and green on the next.');
    assert.ok(lines.includes(`- ${new Date(100).toISOString()}, ship, plan none`));
    assert.ok(lines.includes(`- ${new Date(200).toISOString()}, heal, plan 0009-x`));
    assert.ok(lines.includes(`- ${new Date(300).toISOString()}, ship, plan none`));
  });
});

test('flaky goal one: one flaky line starts no goal', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one')]);
    assert.deepEqual(await flakyGoals(dir, 1000, noop), []);
    assert.equal(goalNames(dir).length, 0);
    assert.equal(read(ledgerFile(dir)).some((e) => e.kind === 'flaky-goal'), false);
  });
});

test('flaky goal open: a third line while the goal is open starts no second goal', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    assert.equal((await flakyGoals(dir, 1000, noop)).length, 1);
    // Two lines after the goal line (at 1000) are enough to start a second goal, so the open check is what stops it.
    put(dir, [flaky(1500, 'the flaky one'), flaky(1600, 'the flaky one')]);
    assert.deepEqual(await flakyGoals(dir, 1700, noop), []);
    assert.equal(read(ledgerFile(dir)).filter((e) => e.kind === 'flaky-goal').length, 1);
  });
});

test('flaky goal open md: a goal whose plan file exists and goal file is gone is still open', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    rmSync(join(dir, 'plans', `${ids[0]}.goal.txt`));
    write(dir, `plans/${ids[0]}.md`, '# plan\n');
    put(dir, [flaky(1500, 'the flaky one'), flaky(1600, 'the flaky one')]);
    assert.deepEqual(await flakyGoals(dir, 1700, noop), []);
    assert.equal(read(ledgerFile(dir)).filter((e) => e.kind === 'flaky-goal').length, 1);
  });
});

test('flaky goal since: a line before the ship of the goal does not count', async () => {
  await inRepo(async (dir) => {
    put(dir, [
      flaky(100, 'the flaky one'),
      flaky(200, 'the flaky one'),
      { kind: 'flaky-goal', at: 300, plan: '0001-x', test: 'the flaky one' },
      { kind: 'shipped', at: 500, plan: '0001-x', started_at: 0 },
      flaky(400, 'the flaky one'),
      flaky(600, 'the flaky one'),
    ]);
    assert.deepEqual(await flakyGoals(dir, 1000, noop), []);
  });
});

test('flaky goal cut: a line whose at equals the cut does not count', async () => {
  await inRepo(async (dir) => {
    put(dir, [
      { kind: 'flaky-goal', at: 300, plan: '0001-x', test: 'the flaky one' },
      { kind: 'shipped', at: 500, plan: '0001-x', started_at: 0 },
      flaky(500, 'the flaky one'),
      flaky(600, 'the flaky one'),
    ]);
    assert.deepEqual(await flakyGoals(dir, 1000, noop), []);
  });
});

test('flaky goal split: a line naming two tests counts for each', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one; other one'), flaky(200, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    assert.equal(goalNames(dir).length, 1);
    assert.ok(goalOf(dir, ids[0]).split('\n').includes('Test: the flaky one'));
    const goals = read(ledgerFile(dir)).filter((e) => e.kind === 'flaky-goal');
    assert.equal(goals.length, 1);
    assert.ok(goals.every((e) => e.kind === 'flaky-goal' && e.test !== 'other one'));
  });
});

test('flaky goal empty: empty test names never start a goal', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, ''), flaky(200, '')]);
    assert.deepEqual(await flakyGoals(dir, 1000, noop), []);
    assert.equal(goalNames(dir).length, 0);
  });
});

test('flaky goal order: goals follow the order the tests first appear in the ledger', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'zeta test'), flaky(200, 'alpha test'), flaky(300, 'zeta test'), flaky(400, 'alpha test')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 2);
    assert.ok(goalOf(dir, ids[0]).split('\n').includes('Test: zeta test'));
    assert.ok(goalOf(dir, ids[1]).split('\n').includes('Test: alpha test'));
  });
});

test('flaky goal error: a failing start is logged and does not throw', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    writeFileSync(join(dir, 'plans'), 'not a directory');
    const log: string[] = [];
    assert.deepEqual(await flakyGoals(dir, 1000, (l) => log.push(l)), []);
    assert.ok(log.some((l) => l.startsWith('flaky goal failed: ')));
    assert.equal(read(ledgerFile(dir)).some((e) => e.kind === 'flaky-goal'), false);
  });
});

test('flaky goal file: the File line keeps only tracked code paths', async () => {
  await inRepo(async (dir) => {
    commit(dir, { 'plans/old.md': 'the flaky one\n', 'notes.md': 'the flaky one\n' });
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    assert.ok(goalOf(dir, ids[0]).split('\n').includes('File: test/x.test.ts'));
  });
});

test('flaky goal nofile: a name no tracked file holds says so', async () => {
  await inRepo(async (dir) => {
    // notes.md holds the second name, but only a .md file does, so the filter leaves no path.
    commit(dir, { 'notes.md': 'only in notes\n' });
    put(dir, [flaky(100, 'nowhere test'), flaky(200, 'nowhere test'), flaky(300, 'only in notes'), flaky(400, 'only in notes')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 2);
    for (const id of ids) assert.ok(goalOf(dir, id).split('\n').includes('File: not found in the tracked files'));
  });
});

test('flaky goal fix: the goal says how to fix the test', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.ok(goalOf(dir, ids[0]).split('\n').includes('The fix: make the test wait on the event it needs instead of a fixed time or a race, or delete the test when it holds nothing the rest of the suite does not.'));
  });
});

test('flaky goal log: each goal started is logged with its plan and test', async () => {
  await inRepo(async (dir) => {
    put(dir, [flaky(100, 'the flaky one'), flaky(200, 'the flaky one')]);
    const log: string[] = [];
    const ids = await flakyGoals(dir, 1000, (l) => log.push(l));
    assert.ok(log.includes(`flaky goal ${ids[0]}: the flaky one`));
  });
});

test('flaky goal line: the ledger reads back a flaky-goal line', async () => {
  await inRepo(async (dir) => {
    append(ledgerFile(dir), { kind: 'flaky-goal', at: 5, plan: '0002-y', test: 't' });
    const got = read(ledgerFile(dir));
    assert.deepEqual(got, [{ kind: 'flaky-goal', at: 5, plan: '0002-y', test: 't' }]);
  });
});

test('flaky goal changed: lines before the last change to the test file start no goal', async () => {
  await inRepo(async (dir) => {
    commit(dir, { 'test/x.test.ts': "test('the flaky one', () => { /* changed */ });\n" }, 10);
    put(dir, [flaky(5000, 'the flaky one'), flaky(6000, 'the flaky one')]);
    const log: string[] = [];
    assert.deepEqual(await flakyGoals(dir, 1000, (l) => log.push(l)), []);
    assert.equal(goalNames(dir).length, 0);
    assert.equal(read(ledgerFile(dir)).some((e) => e.kind === 'flaky-goal'), false);
    assert.equal(log.some((l) => l.startsWith('flaky goal ')), false);
  });
});

test('flaky goal fixture: lines before the last change to a file the test imports from its folder start no goal', async () => {
  await inRepo(async (dir) => {
    commit(dir, {
      'test/x.test.ts': "import { f } from './fixtures/f.ts';\ntest('the flaky one', () => { f(); });\n",
      'test/fixtures/f.ts': 'export const f = () => {};\n',
    }, 0);
    commit(dir, { 'test/fixtures/f.ts': 'export const f = () => 1;\n' }, 10);
    put(dir, [flaky(5000, 'the flaky one'), flaky(6000, 'the flaky one')]);
    assert.deepEqual(await flakyGoals(dir, 1000, noop), []);
    assert.equal(goalNames(dir).length, 0);
  });
});

test('flaky goal source: a change to a file the test imports from outside its folder does not move the cut', async () => {
  await inRepo(async (dir) => {
    commit(dir, {
      'test/x.test.ts': "import { a } from '../src/a.ts';\ntest('the flaky one', () => { a(); });\n",
      'src/a.ts': 'export const a = () => {};\n',
    }, 0);
    commit(dir, { 'src/a.ts': 'export const a = () => 1;\n' }, 10);
    put(dir, [flaky(5000, 'the flaky one'), flaky(6000, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    assert.equal(goalNames(dir).length, 1);
  });
});

test('flaky goal after: only lines after the last change to the test file are counted and listed', async () => {
  await inRepo(async (dir) => {
    commit(dir, { 'test/x.test.ts': "test('the flaky one', () => { /* changed */ });\n" }, 10);
    put(dir, [flaky(5000, 'the flaky one'), flaky(11000, 'the flaky one'), flaky(12000, 'the flaky one')]);
    const ids = await flakyGoals(dir, 1000, noop);
    assert.equal(ids.length, 1);
    const lines = goalOf(dir, ids[0]).split('\n');
    assert.equal(lines[0], 'Bug: flaky test the flaky one. The ledger recorded it as flaky 2 times: red on one run of the suite and green on the next.');
    assert.ok(lines.includes(`- ${new Date(11000).toISOString()}, ship, plan none`));
    assert.ok(lines.includes(`- ${new Date(12000).toISOString()}, ship, plan none`));
    assert.equal(lines.includes(`- ${new Date(5000).toISOString()}, ship, plan none`), false);
  });
});

test('flaky closed cut: flaky runs no newer than the commit of a close start no goal, and two newer runs do', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-goal-'));
  try {
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'builder@example.com']);
    git(dir, ['config', 'user.name', 'builder']);
    commit(dir, {
      '.gitignore': '.selfwind/\n',
      'test/x.test.ts': "import { a } from '../src/a.ts';\ntest('the flaky one', () => {});\n",
      'src/a.ts': 'export const a = 1;\n',
    });
    put(dir, [
      flaky(5000, 'the flaky one'),
      flaky(6000, 'the flaky one'),
      { kind: 'flaky-goal', at: 7000, plan: '0001-bug-flaky-one', test: 'the flaky one' },
      flaky(8000, 'the flaky one'),
      flaky(9000, 'the flaky one'),
    ]);
    commit(dir, { 'src/a.ts': 'export const a = 2;\n' }, 10);
    const hash = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
    put(dir, [{ kind: 'flaky-closed', at: 11000, plan: '0001-bug-flaky-one', test: 'the flaky one', newest: 9000, commit: hash, commit_at: 10000 }]);

    assert.deepEqual(await flakyGoals(dir, 20000, noop), []);

    put(dir, [flaky(12000, 'the flaky one'), flaky(13000, 'the flaky one')]);
    const ids = await flakyGoals(dir, 20000, noop);
    assert.equal(ids.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
