import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safePath } from '../src/paths.ts';

test('safe paths are accepted', () => {
  for (const p of ['src/a.ts', '.gitignore', 'a/.b/c', 'app/[slug]/page.tsx', 'app/(marketing)/+page.svelte', 'packages/@scope/x.ts', 'docs/My File.md', 'console.ts', 'nulls/a.ts']) {
    assert.equal(safePath(p), true, p);
  }
});

test('unsafe paths are refused', () => {
  for (const p of ['', '/abs/a.ts', 'C:/a.ts', 'a\\b.ts', 'a//b', './a', 'a/./b', '../a', 'a/../b', 'a/.. /b', 'a /b', 'a./b', 'a/b.', 'a/b ', 'a/b:stream', 'a*', 'a?', 'a"b', 'a<b', 'a>b', 'a|b', 'a\u0000b', 'a\nb', 'CON', 'con.txt', 'dir/NUL', 'COM1', 'lpt9.log', 'aux/x']) {
    assert.equal(safePath(p), false, JSON.stringify(p));
  }
});
