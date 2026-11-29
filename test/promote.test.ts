import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promote } from '../src/promote.ts';

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd, stdio: 'pipe' });
}

// A repo with two committed files; `base` is its HEAD. Removed afterwards, junctions included.
function withRepo(fn: (f: { root: string; from: string; to: string; base: string }) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'promote-'));
  const from = join(root, 'from');
  const to = join(root, 'to');
  try {
    mkdirSync(from);
    mkdirSync(to);
    git(from, 'init', '-q');
    writeFileSync(join(from, 'keep.txt'), 'keep\n');
    writeFileSync(join(from, 'gone.txt'), 'gone\n');
    git(from, 'add', '.');
    git(from, 'commit', '-q', '-m', 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: from, encoding: 'utf8' }).trim();
    fn({ root, from, to, base });
  } finally {
    try { rmdirSync(join(from, 'junc')); } catch { /* not made */ }
    try { unlinkSync(join(from, 'link.txt')); } catch { /* not made */ }
    rmSync(root, { recursive: true, force: true });
  }
}

test('owned changed file arrives with its bytes', () => {
  withRepo(({ from, to, base }) => {
    writeFileSync(join(from, 'keep.txt'), 'changed\n');
    const r = promote({ from, to, base, owns: ['keep.txt'] });
    assert.deepEqual(r.promoted, ['keep.txt']);
    assert.equal(readFileSync(join(to, 'keep.txt'), 'utf8'), 'changed\n');
  });
});

test('owned untracked file arrives in a new directory', () => {
  withRepo(({ from, to, base }) => {
    mkdirSync(join(from, 'new', 'dir'), { recursive: true });
    writeFileSync(join(from, 'new', 'dir', 'a.txt'), 'added\n');
    const r = promote({ from, to, base, owns: ['new/dir/a.txt'] });
    assert.deepEqual(r.promoted, ['new/dir/a.txt']);
    assert.equal(readFileSync(join(to, 'new', 'dir', 'a.txt'), 'utf8'), 'added\n');
  });
});

test('outside owned: changed and untracked files the task does not own never arrive', () => {
  withRepo(({ from, to, base }) => {
    writeFileSync(join(from, 'keep.txt'), 'changed\n');
    writeFileSync(join(from, 'other.txt'), 'untracked\n');
    writeFileSync(join(from, 'mine.txt'), 'mine\n');
    const r = promote({ from, to, base, owns: ['mine.txt'] });
    assert.deepEqual(r.promoted, ['mine.txt']);
    assert.deepEqual([...r.dropped].sort(), ['keep.txt', 'other.txt']);
    assert.equal(existsSync(join(to, 'keep.txt')), false);
    assert.equal(existsSync(join(to, 'other.txt')), false);
  });
});

test('symlink in the place of an owned file is refused', (t) => {
  withRepo(({ from, to, base }) => {
    const ext = join(dirname(from), 'outside');
    mkdirSync(ext);
    writeFileSync(join(ext, 'f.txt'), 'outside the repo\n');
    try {
      symlinkSync(join(ext, 'f.txt'), join(from, 'link.txt'), 'file');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EPERM') throw e;
      t.skip('no right to make a file symlink on this machine');
      return;
    }
    const r = promote({ from, to, base, owns: ['link.txt'] });
    assert.deepEqual(r.promoted, []);
    assert.deepEqual(r.refused.map((x) => x.file), ['link.txt']);
    assert.equal(existsSync(join(to, 'link.txt')), false);
  });
});

test('symlink above an owned file is refused: a directory link is not followed', () => {
  withRepo(({ from, to, base }) => {
    const ext = join(dirname(from), 'outside');
    mkdirSync(ext);
    writeFileSync(join(ext, 'f.txt'), 'outside the repo\n');
    symlinkSync(ext, join(from, 'junc'), 'junction');
    const r = promote({ from, to, base, owns: ['junc/f.txt'] });
    assert.deepEqual(r.promoted, []);
    assert.deepEqual(r.refused.map((x) => x.file), ['junc/f.txt']);
    assert.equal(existsSync(join(to, 'junc', 'f.txt')), false);
  });
});

test('protected path is refused whatever the task owns', () => {
  withRepo(({ from, to, base }) => {
    mkdirSync(join(from, '.claude'));
    writeFileSync(join(from, '.claude', 'settings.json'), '{}\n');
    mkdirSync(join(from, '.SelfWind'));
    writeFileSync(join(from, '.SelfWind', 'state.json'), '{}\n');
    const r = promote({ from, to, base, owns: ['.claude/settings.json', '.SelfWind/state.json'] });
    assert.deepEqual(r.promoted, []);
    assert.deepEqual(
      [...r.refused].sort((a, b) => (a.file < b.file ? -1 : 1)),
      [
        { file: '.SelfWind/state.json', reason: 'protected path' },
        { file: '.claude/settings.json', reason: 'protected path' },
      ],
    );
    assert.equal(existsSync(join(to, '.claude', 'settings.json')), false);
    assert.equal(existsSync(join(to, '.SelfWind', 'state.json')), false);
  });
});

test('file over maxBytes is refused', () => {
  withRepo(({ from, to, base }) => {
    writeFileSync(join(from, 'big.txt'), 'x'.repeat(2000));
    const r = promote({ from, to, base, owns: ['big.txt'], maxBytes: 1000 });
    assert.deepEqual(r.promoted, []);
    assert.equal(r.refused.length, 1);
    assert.equal(r.refused[0].file, 'big.txt');
    assert.equal(existsSync(join(to, 'big.txt')), false);
  });
});

test('owned deleted file is deleted in to', () => {
  withRepo(({ from, to, base }) => {
    rmSync(join(from, 'gone.txt'));
    writeFileSync(join(to, 'gone.txt'), 'old copy\n');
    const r = promote({ from, to, base, owns: ['gone.txt'] });
    assert.deepEqual(r.promoted, ['gone.txt']);
    assert.equal(existsSync(join(to, 'gone.txt')), false);
  });
});

test('unknown base throws git message and copies nothing', () => {
  withRepo(({ from, to }) => {
    writeFileSync(join(from, 'keep.txt'), 'changed\n');
    assert.throws(() => promote({ from, to, base: '0'.repeat(40), owns: ['keep.txt'] }), (e: Error) => e.message.length > 0);
    assert.deepEqual(readdirSync(to), []);
  });
});
