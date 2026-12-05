import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkClose } from '../src/flakyclose.ts';
import type { CloseCheck } from '../src/flakyclose.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';

const PLAN = '0001-bug-flaky-one';
const TEST = 'the flaky one';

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

// Everything a check could change: the ledger text, the refs, the working tree and the full hash of HEAD.
function snapshot(dir: string): string {
  const refs = spawnSync('git', ['for-each-ref', '--format=%(refname) %(objectname)'], { cwd: dir, encoding: 'utf8', windowsHide: true }).stdout;
  const status = spawnSync('git', ['status', '--porcelain', '--ignored'], { cwd: dir, encoding: 'utf8', windowsHide: true }).stdout;
  const ledger = existsSync(ledgerFile(dir)) ? readFileSync(ledgerFile(dir), 'utf8') : '';
  return [refs, status, ledger, head(dir)].join('\n--\n');
}

// The full hash of HEAD.
function head(dir: string): string {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8', windowsHide: true });
  return r.stdout.trim();
}

// The name of the checked out branch.
function branch(dir: string): string {
  return spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8', windowsHide: true }).stdout.trim();
}

// A fresh temporary git repo whose first commit at 0 s holds the given files. The ledger folder is ignored.
async function inRepo(fn: (dir: string) => Promise<void>, first: Record<string, string> = { 'test/x.test.ts': "test('the flaky one', () => {});\n" }): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-close-'));
  try {
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'builder@example.com']);
    git(dir, ['config', 'user.name', 'builder']);
    commit(dir, { '.gitignore': '.selfwind/\n', ...first });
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

// The ledger of the plan: the flaky lines at the given times and the flaky-goal line that starts from them.
function standard(dir: string, flakyAt: number[] = [5000, 6000], goalPlan = PLAN): void {
  put(dir, [
    ...flakyAt.map((at) => flaky(at, TEST)),
    { kind: 'flaky-goal', at: 7000, plan: goalPlan, test: TEST },
  ]);
}

// A second commit at 10 s that changes the test file, unless other files are given. It returns the full hash.
function second(dir: string, files: Record<string, string> = { 'test/x.test.ts': "test('the flaky one', () => {});\n// second\n" }, at = 10): string {
  commit(dir, files, at);
  return head(dir);
}

// The reason of a refused close. It fails the test when the close passed.
function refusal(r: CloseCheck): string {
  if (r.ok) assert.fail('the close passed');
  return r.reason;
}

test('close check passes: a commit on main that changed the test file after every flaky run passes with its full hash and its time', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const hash = second(dir);
    assert.deepEqual(checkClose(dir, PLAN, hash.slice(0, 7)), { ok: true, test: TEST, newest: 6000, commit: hash, commit_at: 10000 });
  });
});

test('close check newer: a flaky run newer than the commit refuses the close', async () => {
  await inRepo(async (dir) => {
    standard(dir, [5000, 11000]);
    const hash = second(dir);
    assert.ok(refusal(checkClose(dir, PLAN, hash)).includes('is newer than commit'));
  });
});

test('close check equal: a flaky run at the time of the commit does not refuse the close', async () => {
  await inRepo(async (dir) => {
    standard(dir, [5000, 10000]);
    const hash = second(dir);
    assert.deepEqual(checkClose(dir, PLAN, hash), { ok: true, test: TEST, newest: 10000, commit: hash, commit_at: 10000 });
  });
});

test('close check none: with no flaky run of the test the close passes with newest 0', async () => {
  await inRepo(async (dir) => {
    standard(dir, []);
    const hash = second(dir);
    assert.deepEqual(checkClose(dir, PLAN, hash), { ok: true, test: TEST, newest: 0, commit: hash, commit_at: 10000 });
  });
});

test('close check branch: a commit that is not on main refuses the close', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const base = branch(dir);
    git(dir, ['checkout', '-q', '-b', 'side']);
    const hash = second(dir);
    git(dir, ['checkout', '-q', base]);
    assert.equal(refusal(checkClose(dir, PLAN, hash)), `commit ${hash} is not on main`);
  });
});

test('close check file: a commit that changed no file of the test refuses the close', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const hash = second(dir, { 'notes.txt': 'note\n' });
    assert.ok(refusal(checkClose(dir, PLAN, hash)).includes('changed neither'));
  });
});

test('close check import: a commit that changed only a file the test imports by a relative path passes, in each import form', async () => {
  const imports = [
    "import { a } from '../src/a.ts';",
    'import { b } from "./b.ts";',
    "import '../src/c.ts';",
    'import "./d.ts";',
    "test('the flaky one', () => {});",
  ].join('\n') + '\n';
  const sources = {
    'src/a.ts': 'export const a = 1;\n',
    'test/b.ts': 'export const b = 1;\n',
    'src/c.ts': 'export const c = 1;\n',
    'test/d.ts': 'export const d = 1;\n',
  };
  for (const changed of Object.keys(sources)) {
    await inRepo(async (dir) => {
      standard(dir);
      const hash = second(dir, { [changed]: 'export const x = 2;\n' });
      assert.deepEqual(checkClose(dir, PLAN, hash), { ok: true, test: TEST, newest: 6000, commit: hash, commit_at: 10000 });
    }, { 'test/x.test.ts': imports, ...sources });
  }
});

test('close check merge: the merge commit of a branch that changed the test file passes', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const base = branch(dir);
    git(dir, ['checkout', '-q', '-b', 'side']);
    second(dir);
    git(dir, ['checkout', '-q', base]);
    commit(dir, { 'notes.txt': 'note\n' }, 11);
    git(dir, ['merge', '--no-ff', '-q', '-m', 'merge', 'side'], 12);
    const hash = head(dir);
    assert.deepEqual(checkClose(dir, PLAN, hash), { ok: true, test: TEST, newest: 6000, commit: hash, commit_at: 12000 });
  });
});

test('close check root: a commit without a parent refuses the close and does not throw', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const first = head(dir);
    second(dir);
    assert.ok(refusal(checkClose(dir, PLAN, first)).includes('changed neither'));
  });
});

test('close check rule: a plan without a flaky-goal line of its own refuses the close', async () => {
  await inRepo(async (dir) => {
    standard(dir, [5000, 6000], '0002-other');
    const hash = second(dir);
    assert.equal(refusal(checkClose(dir, PLAN, hash)), 'a close is only for a goal that Selfwind filed for a flaky test');
  });
});

test('close check unknown: a hash that no commit has refuses the close and does not throw', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const zeros = '0'.repeat(40);
    assert.equal(refusal(checkClose(dir, PLAN, zeros)), `commit ${zeros} is not in this repo`);
  });
});

test('flaky-closed line: the ledger reads back a flaky-closed line', async () => {
  await inRepo(async (dir) => {
    const line: Entry = { kind: 'flaky-closed', at: 11000, plan: PLAN, test: TEST, newest: 9000, commit: 'abc1234', commit_at: 10000 };
    append(ledgerFile(dir), line);
    assert.deepEqual(read(ledgerFile(dir)), [line]);
  });
});

test('close check reads only: a check writes no file and moves no ref', async () => {
  await inRepo(async (dir) => {
    standard(dir);
    const hash = second(dir);
    const before = snapshot(dir);
    assert.equal(checkClose(dir, PLAN, hash).ok, true);
    checkClose(dir, PLAN, hash.slice(0, 7));
    checkClose(dir, '0002-other', hash);
    checkClose(dir, PLAN, '0'.repeat(40));
    assert.equal(snapshot(dir), before);
  });
});
