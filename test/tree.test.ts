import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { branchName, commit, dropScratch, dropWork, ensureWork, git, gitAsync, makeScratch, mergeMain, resetWork, stage } from '../src/tree.ts';

const HASH = /^[0-9a-f]{40}$/;

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function repo(fn: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-tree-'));
  try {
    git(root, ['init', '-q', '-b', 'master']);
    git(root, ['config', 'user.name', 'test']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
    writeFileSync(join(root, 'a.txt'), 'one\n');
    git(root, ['add', '--', '.gitignore', 'a.txt']);
    git(root, ['commit', '-q', '-m', 'first']);
    fn(root);
  } finally {
    removeDir(root);
  }
}

function addCommit(dir: string, name: string, text: string): void {
  writeFileSync(join(dir, name), text);
  stage(dir, [name]);
  commit(dir, `add ${name}`);
}

function worktreeCount(root: string): number {
  return git(root, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).length;
}

test('branchName is selfwind plus the plan id', () => {
  assert.equal(branchName('p1'), 'selfwind/p1');
});

test('git returns stdout and throws git stderr on failure', () => repo((root) => {
  assert.match(git(root, ['rev-parse', '--show-toplevel']), /\S/);
  assert.throws(() => git(root, ['rev-parse', '--verify', 'no-such-ref-xyz']), /fatal/);
}));

test('ensureWork starts the plan branch at the root commit', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  assert.equal(work, resolve(root, '.selfwind', 'work', 'p1'));
  assert.equal(git(work, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(), branchName('p1'));
  assert.equal(git(work, ['rev-parse', 'HEAD']), git(root, ['rev-parse', 'HEAD']));
}));

test('ensureWork reuses an existing plan branch', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  const tip = git(work, ['rev-parse', 'HEAD']).trim();
  git(root, ['worktree', 'remove', '--force', work]);
  const again = ensureWork(root, 'p1');
  assert.equal(git(again, ['rev-parse', 'HEAD']).trim(), tip);
}));

test('a later run finds the plan worktree and work again from its last commit', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  const tip = git(work, ['rev-parse', 'HEAD']);
  writeFileSync(join(work, 'a.txt'), 'dirty\n');
  writeFileSync(join(work, 'new.txt'), 'untracked\n');
  assert.equal(ensureWork(root, 'p1'), work);
  assert.equal(readFileSync(join(work, 'a.txt'), 'utf8'), 'one\n');
  assert.equal(existsSync(join(work, 'new.txt')), false);
  assert.equal(git(work, ['rev-parse', 'HEAD']), tip);
  assert.equal(git(work, ['status', '--porcelain']), '');
}));

test('resetWork drops untracked files and keeps ignored ones', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  writeFileSync(join(work, 'new.txt'), 'x\n');
  mkdirSync(join(work, '.selfwind'), { recursive: true });
  writeFileSync(join(work, '.selfwind', 'keep.txt'), 'k\n');
  resetWork(work);
  assert.equal(existsSync(join(work, 'new.txt')), false);
  assert.equal(existsSync(join(work, '.selfwind', 'keep.txt')), true);
}));

test('makeScratch gives a fresh scratch even when an old one is in the way', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  const first = makeScratch(root, 'p1', 't1');
  assert.match(first.base, HASH);
  assert.equal(first.base, git(work, ['rev-parse', 'HEAD']).trim());
  assert.equal(readFileSync(join(first.dir, 'b.txt'), 'utf8'), 'two\n');
  assert.equal(git(first.dir, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(), 'HEAD');
  writeFileSync(join(first.dir, 'old.txt'), 'left\n');
  writeFileSync(join(first.dir, 'a.txt'), 'dirty\n');
  const second = makeScratch(root, 'p1', 't1');
  assert.equal(second.dir, first.dir);
  assert.equal(second.base, first.base);
  assert.equal(existsSync(join(second.dir, 'old.txt')), false);
  assert.equal(readFileSync(join(second.dir, 'a.txt'), 'utf8'), 'one\n');
  assert.equal(git(second.dir, ['status', '--porcelain']), '');
}));

test('makeScratch replaces a leftover directory that is not a worktree', () => repo((root) => {
  ensureWork(root, 'p1');
  const leftover = resolve(root, '.selfwind', 'scratch', 'p1-t2');
  mkdirSync(leftover, { recursive: true });
  writeFileSync(join(leftover, 'junk.txt'), 'x\n');
  const s = makeScratch(root, 'p1', 't2');
  assert.equal(s.dir, leftover);
  assert.equal(existsSync(join(s.dir, 'junk.txt')), false);
  assert.equal(readFileSync(join(s.dir, 'a.txt'), 'utf8'), 'one\n');
}));

test('dropScratch removes a scratch and never throws', () => repo((root) => {
  ensureWork(root, 'p1');
  const s = makeScratch(root, 'p1', 't1');
  assert.equal(worktreeCount(root), 3);
  dropScratch(root, s.dir);
  assert.equal(existsSync(s.dir), false);
  assert.equal(worktreeCount(root), 2);
  assert.doesNotThrow(() => dropScratch(root, s.dir));
  assert.doesNotThrow(() => dropScratch(root, join(root, '.selfwind', 'scratch', 'missing')));
}));

test('named paths only: another changed file stays out of the commit', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  writeFileSync(join(work, 'a.txt'), 'changed\n');
  writeFileSync(join(work, 'c.txt'), 'new\n');
  const diff = stage(work, ['c.txt']);
  assert.match(diff, /diff --git a\/c\.txt b\/c\.txt/);
  assert.doesNotMatch(diff, /a\.txt/);
  const h = commit(work, 'only c');
  assert.match(h, HASH);
  assert.equal(h, git(work, ['rev-parse', 'HEAD']).trim());
  assert.equal(git(work, ['show', '--name-only', '--format=', 'HEAD']).trim(), 'c.txt');
  assert.equal(git(work, ['status', '--porcelain']), ' M a.txt\n');
}));

test('stage stages a deletion and ignores a path git never knew', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  rmSync(join(work, 'a.txt'));
  const diff = stage(work, ['a.txt', 'never-known.txt']);
  assert.match(diff, /deleted file mode/);
  commit(work, 'drop a');
  assert.equal(git(work, ['status', '--porcelain']), '');
}));

test('shell characters in a path are data, not syntax', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  const name = 'x & y;z.txt';
  writeFileSync(join(work, name), 'q\n');
  stage(work, [name]);
  commit(work, 'odd name');
  assert.equal(git(work, ['show', '--name-only', '--format=', 'HEAD']).trim(), name);
}));

test('commit makes an empty commit and returns its full hash', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  const h = commit(work, 'nothing');
  assert.match(h, HASH);
  assert.equal(h, git(work, ['rev-parse', 'HEAD']).trim());
}));

test('drop work: the merged branch and its worktree are gone', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  git(root, ['merge', '--no-ff', '-q', '-m', 'merge p1', branchName('p1')]);
  dropWork(root, 'p1');
  assert.equal(existsSync(work), false);
  assert.equal(worktreeCount(root), 1);
  assert.equal(git(root, ['branch', '--list', branchName('p1')]).trim(), '');
}));

test('drop work: a branch that main does not hold stays', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  const tip = git(work, ['rev-parse', 'HEAD']).trim();
  dropWork(root, 'p1');
  assert.equal(existsSync(work), false);
  assert.equal(git(root, ['rev-parse', branchName('p1')]).trim(), tip);
}));

test('drop work: nothing to drop does not throw', () => repo((root) => {
  assert.doesNotThrow(() => dropWork(root, 'p1'));
  assert.equal(worktreeCount(root), 1);
}));

test('drop work: a second call does not throw', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  git(root, ['merge', '--no-ff', '-q', '-m', 'merge p1', branchName('p1')]);
  dropWork(root, 'p1');
  assert.doesNotThrow(() => dropWork(root, 'p1'));
}));

test('drop work: a branch a worktree holds stays and does not throw', () => repo((root) => {
  git(root, ['branch', branchName('p1')]);
  const other = join(root, '.selfwind', 'other');
  git(root, ['worktree', 'add', other, branchName('p1')]);
  const tip = git(root, ['rev-parse', branchName('p1')]).trim();
  assert.doesNotThrow(() => dropWork(root, 'p1'));
  assert.equal(git(root, ['rev-parse', branchName('p1')]).trim(), tip);
  assert.equal(worktreeCount(root), 2);
}));

test('ensureWork recovers a plan worktree whose directory was removed by hand', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  rmSync(work, { recursive: true, force: true });
  const again = ensureWork(root, 'p1');
  assert.equal(again, work);
  assert.equal(git(again, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(), branchName('p1'));
  assert.equal(readFileSync(join(again, 'a.txt'), 'utf8'), 'one\n');
}));

test('gitAsync: returns what git returns and rejects with the same message', () => repoAsync(async (root) => {
  assert.equal(await gitAsync(root, ['rev-parse', 'HEAD']), git(root, ['rev-parse', 'HEAD']));
  const bad = ['rev-parse', '--verify', 'no-such-ref'];
  assert.equal(await messageOf(gitAsync(root, bad)), thrownBy(() => git(root, bad)));
  const gone = join(root, 'no-such-dir');
  assert.equal(await messageOf(gitAsync(gone, ['rev-parse', 'HEAD'])), thrownBy(() => git(gone, ['rev-parse', 'HEAD'])));
}));

async function repoAsync(fn: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-tree-'));
  try {
    git(root, ['init', '-q', '-b', 'master']);
    git(root, ['config', 'user.name', 'test']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
    writeFileSync(join(root, 'a.txt'), 'one\n');
    git(root, ['add', '--', '.gitignore', 'a.txt']);
    git(root, ['commit', '-q', '-m', 'first']);
    await fn(root);
  } finally {
    removeDir(root);
  }
}

async function messageOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof Error);
    return e.message;
  }
  throw new Error('expected a rejection');
}

function thrownBy(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof Error);
    return e.message;
  }
  throw new Error('expected a throw');
}

function noMergeInProgress(work: string): boolean {
  return !existsSync(resolve(work, git(work, ['rev-parse', '--git-path', 'MERGE_HEAD']).trim()));
}

test('main merged in: a branch behind main gets one merge commit with main as second parent', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(work, 'b.txt', 'two\n');
  addCommit(root, 'c.txt', 'three\n');
  const r = mergeMain(root, 'p1');
  assert.ok(r.state === 'merged');
  assert.equal(r.commit, git(work, ['rev-parse', 'HEAD']).trim());
  assert.equal(git(work, ['rev-parse', 'HEAD^2']).trim(), git(root, ['rev-parse', 'HEAD']).trim());
  assert.equal(readFileSync(join(work, 'c.txt'), 'utf8'), 'three\n');
  assert.equal(git(work, ['status', '--porcelain']), '');
  const behind = ensureWork(root, 'p2');
  const before = git(behind, ['rev-parse', 'HEAD']).trim();
  addCommit(root, 'd.txt', 'four\n');
  const again = mergeMain(root, 'p2');
  assert.ok(again.state === 'merged');
  assert.equal(git(behind, ['rev-parse', 'HEAD^1']).trim(), before);
  assert.equal(git(behind, ['rev-parse', 'HEAD^2']).trim(), git(root, ['rev-parse', 'HEAD']).trim());
}));

test('no empty merge: a branch already up to date gets no commit', () => repo((root) => {
  const work = ensureWork(root, 'p1');
  const tip = git(work, ['rev-parse', 'HEAD']).trim();
  assert.deepEqual(mergeMain(root, 'p1'), { state: 'current' });
  assert.equal(git(work, ['rev-parse', 'HEAD']).trim(), tip);
  addCommit(root, 'c.txt', 'three\n');
  assert.equal(mergeMain(root, 'p1').state, 'merged');
  const after = git(work, ['rev-parse', 'HEAD']).trim();
  assert.notEqual(after, tip);
  assert.equal(git(work, ['rev-parse', 'HEAD^2']).trim(), git(root, ['rev-parse', 'HEAD']).trim());
  assert.deepEqual(mergeMain(root, 'p1'), { state: 'current' });
  assert.equal(git(work, ['rev-parse', 'HEAD']).trim(), after);
}));

test('main conflict: a conflict is aborted and names the files', () => repo((root) => {
  addCommit(root, 'shared.txt', 'base\n');
  addCommit(root, 'also.txt', 'base\n');
  const work = ensureWork(root, 'p1');
  addCommit(work, 'shared.txt', 'plan\n');
  addCommit(work, 'also.txt', 'plan\n');
  addCommit(root, 'shared.txt', 'main\n');
  addCommit(root, 'also.txt', 'main\n');
  assert.deepEqual(mergeMain(root, 'p1'), { state: 'conflict', files: ['also.txt', 'shared.txt'] });
  assert.equal(git(work, ['status', '--porcelain']), '');
  assert.equal(noMergeInProgress(work), true);
  const kept = mergeMain(root, 'p1', { keep: true });
  assert.ok(kept.state === 'conflict');
  assert.equal(noMergeInProgress(work), false);
  assert.match(readFileSync(join(work, 'shared.txt'), 'utf8'), /<<<<<<</);
}));

test("merge refused: a merge git refuses without a conflict throws git's message", () => repo((root) => {
  const work = ensureWork(root, 'p1');
  addCommit(root, 'new.txt', 'main\n');
  writeFileSync(join(work, 'new.txt'), 'other\n');
  const head = git(work, ['rev-parse', 'HEAD']).trim();
  assert.throws(() => mergeMain(root, 'p1'), /new\.txt/);
  assert.equal(noMergeInProgress(work), true);
  assert.equal(git(work, ['rev-parse', 'HEAD']).trim(), head);
}));
