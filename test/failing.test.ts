import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failingTests } from '../src/failing.ts';

test('failing names: TAP and spec output give the failing test names', () => {
  assert.deepEqual(failingTests('ok 1 - fine\nnot ok 2 - alpha\n   not ok 3 - beta\n'), ['alpha', 'beta']);
  assert.deepEqual(
    failingTests('✔ fine (1ms)\n✖ gamma (12.5ms)\n  ✖ delta (3ms)\n\n✖ failing tests:\n\n✖ gamma (12.5ms)\n'),
    ['gamma', 'delta'],
  );
  assert.deepEqual(failingTests('not ok 1 - alpha\n✖ alpha (1ms)\nnot ok 2 - alpha\n'), ['alpha']);
  assert.deepEqual(failingTests('all good\nok 1 - fine\n'), []);
});
