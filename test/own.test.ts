import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownDiff } from '../src/own.ts';
import { git } from '../src/tree.ts';

test("own paths: ownDiff names each own file once, never the plan file or main's files, and is empty when nothing else changed", () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-own-'));
  try {
    git(dir, ['init', '-q', '-b', 'main']);
    git(dir, ['config', 'user.name', 'test']);
    git(dir, ['config', 'user.email', 'test@example.invalid']);
    git(dir, ['config', 'core.autocrlf', 'false']);
    const put = (f: string, t: string): void => { writeFileSync(join(dir, f), t); git(dir, ['add', '--', f]); };
    put('base.txt', 'base\n');
    git(dir, ['commit', '-q', '-m', 'base']);
    const base = git(dir, ['rev-parse', 'HEAD']).trim();
    git(dir, ['checkout', '-q', '-b', 'side']);
    put('m.txt', 'm\n');
    git(dir, ['commit', '-q', '-m', 'side']);
    git(dir, ['checkout', '-q', 'main']);
    put('a.txt', 'a1\n');
    put('plan.md', 'p1\n');
    git(dir, ['commit', '-q', '-m', 'one']);
    put('a.txt', 'a2\n');
    git(dir, ['commit', '-q', '-m', 'two']);
    git(dir, ['merge', '-q', '--no-ff', '-m', 'merge main', 'side']);
    const r = ownDiff(dir, base, 'plan.md');
    assert.deepEqual(r.names, ['a.txt']);
    assert.ok(r.diff.includes('a.txt'));
    assert.ok(r.diff.includes('+a2'), 'the diff runs from the base to the tip of the own commits');
    assert.ok(!r.diff.includes('m.txt'));
    assert.ok(!r.diff.includes('plan.md'));
    const tip = git(dir, ['rev-parse', 'HEAD']).trim();
    put('plan.md', 'p2\n');
    git(dir, ['commit', '-q', '-m', 'plan only']);
    assert.deepEqual(ownDiff(dir, tip, 'plan.md'), { diff: '', names: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('own names: ownDiff names an own file with a non-ASCII name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-own-'));
  const name = 'caf\u{e9}.txt';
  try {
    git(dir, ['init', '-q', '-b', 'main']);
    git(dir, ['config', 'user.name', 'test']);
    git(dir, ['config', 'user.email', 'test@example.invalid']);
    git(dir, ['config', 'core.autocrlf', 'false']);
    writeFileSync(join(dir, 'base.txt'), 'base\n');
    git(dir, ['add', '--', 'base.txt']);
    git(dir, ['commit', '-q', '-m', 'base']);
    const base = git(dir, ['rev-parse', 'HEAD']).trim();
    writeFileSync(join(dir, name), 'x\n');
    git(dir, ['add', '--', name]);
    git(dir, ['commit', '-q', '-m', 'one']);
    const r = ownDiff(dir, base, 'plan.md');
    assert.deepEqual(r.names, [name]);
    assert.ok(r.diff.includes('+x'));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
