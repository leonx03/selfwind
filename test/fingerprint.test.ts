import { test } from 'node:test';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { clean, provePrint, usePrint } from '../src/fingerprint.ts';

const TMP = 'C:\\Temp\\x';

test('fingerprint clean: times, durations, duration_ms values and paths under the temp folder in any case are taken out and other text stays', () => {
  const text = 'at 2026-12-05T14:50:01.123Z took 0.15s, 12 ms and 3 s, duration_ms 52.1, ok 14:50:01 in C:\\Temp\\x\\selfwind-use-ab12\\a.ts and C:/Temp/x/b c';
  assert.equal(clean(text, TMP), 'at <time> took <time>, <time> and <time>, duration_ms <time>, ok <time> in <tmp> and <tmp> c');
});

test('fingerprint clean: a temp folder path in any case is taken out', () => {
  assert.equal(clean('in c:\\TEMP\\X\\d.ts now', TMP), 'in <tmp> now');
  assert.equal(clean('in c:/temp/X/d.ts now', TMP), 'in <tmp> now');
});

test('fingerprint clean: counts of sessions and tasks stay as they are', () => {
  assert.equal(clean('2 sessions, 3 tasks', TMP), '2 sessions, 3 tasks');
});

test('fingerprint use: the same exit code and output give one print whatever the times and temp paths, and another code, a timeout or another output give another', () => {
  const dir = tmpdir();
  const a = usePrint({ code: 2, timedOut: false, output: `took 12 ms in ${dir}/selfwind-use-ab12/a.ts at 2026-12-05T14:50:01Z` });
  const b = usePrint({ code: 2, timedOut: false, output: `took 99 ms in ${dir}/selfwind-use-cd34/b.ts at 2026-12-06T01:02:03Z` });
  assert.equal(a, b);
  assert.match(a, /^exit 2 [0-9a-f]{12}$/);
  assert.notEqual(a, usePrint({ code: 1, timedOut: false, output: 'took 12 ms' }));
  assert.notEqual(a, usePrint({ code: 2, timedOut: true, output: 'took 12 ms' }));
  assert.notEqual(a, usePrint({ code: 2, timedOut: false, output: 'another word' }));
});

test('fingerprint prove: failing criteria and missed rule tests in any order give one print, and with neither the print is the exit code and the output hash', () => {
  assert.equal(provePrint(['b', 'a', 'a'], ['x y'], 1, ''), 'criterion a; criterion b; rule x y');
  assert.equal(provePrint(['b', 'a', 'a'], ['x y'], 1, ''), provePrint(['a', 'b'], ['x y'], 1, 'other'));
  assert.equal(provePrint(['b', 'a', 'a'], ['y z', 'x y', 'x y'], 1, ''), 'criterion a; criterion b; rule x y; rule y z');
  assert.equal(provePrint(['b', 'a', 'a'], ['y z', 'x y', 'x y'], 1, ''), provePrint(['a', 'b'], ['x y', 'y z'], 1, 'other'));
  assert.notEqual(provePrint(['a'], ['x y'], 1, ''), provePrint(['a'], ['y z', 'x y'], 1, ''));
  assert.match(provePrint([], [], 1, 'PINNED p0 t1-run'), /^exit 1 [0-9a-f]{12}$/);
  assert.notEqual(provePrint([], [], 1, 'first output'), provePrint([], [], 1, 'second output'));
});
