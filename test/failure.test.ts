import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errTail, failureGoal, KEPT_LINES, LINE_CUT, TAIL_BYTES } from '../src/failure.ts';
import type { Failure } from '../src/failure.ts';
import { scan } from '../src/scan.ts';
import type { Action } from '../src/actions.ts';

// Secret-shaped texts are built at run time so no line of this file holds a full secret.
const GH = 'ghp_' + 'a1B2'.repeat(9);

const ACTION: Action = {
  id: 'demo',
  what: 'Demo action.',
  why: 'Only the owner holds the account.',
  steps: [
    { kind: 'ask', name: 'word', prompt: 'Which word?' },
    { kind: 'run', command: ['tool', 'publish', '--otp', '{word}'] },
  ],
};

function failure(stderr: string, asked: [string, string][] = [], code: number | null = 1): Failure {
  return { plan: '0001-demo', action: ACTION, step: 2, code, stderr, asked };
}

// The lines of a failure text from its sixth line on: the line that introduces the kept lines, then the kept lines.
const keptOf = (text: string): string[] => text.split('\n').slice(5);

test('err tail: the bytes a command wrote read back whole, and past the limit only the last ones without their first, cut line', () => {
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

  const split = errTail(16);
  split.add(enc('first line\nsec'));
  split.add(enc('ond\nthird\n'));
  assert.equal(split.held(), 16);
  assert.equal(split.text(), 'second\nthird\n');

  const noBreak = errTail(16);
  noBreak.add(enc('a'.repeat(20)));
  assert.equal(noBreak.held(), 16);
  assert.equal(noBreak.text(), '');

  const short = errTail(16);
  short.add(enc('abcdefghij'));
  assert.equal(short.held(), 10);
  assert.equal(short.text(), 'abcdefghij');

  const accent = errTail(16);
  for (const b of Buffer.from('é')) accent.add(Uint8Array.of(b));
  assert.equal(accent.text(), 'é');

  const big = errTail();
  for (let i = 0; i < 7; i++) {
    big.add(new Uint8Array(10000).fill(97));
    assert.ok(big.held() <= TAIL_BYTES);
  }
  assert.equal(big.held(), 65536);
  assert.equal(TAIL_BYTES, 65536);
});

test('failure goal: the text names the plan, the action, what it does, the step line and how it ended, and holds the last 20 lines', () => {
  assert.equal(KEPT_LINES, 20);
  assert.equal(LINE_CUT, 300);

  const numbered = Array.from({ length: 25 }, (_, i) => `numbered ${i + 1}`);
  const stderr =
    numbered.map((l) => `${l}\r\n`).join('') + '\n' + '   \n' + '10%\r50%\rdone\n' + 'x'.repeat(400);
  const expected = [
    'Manual action demo of plan 0001-demo failed at step 2. Its steps stand in plans/0001-demo.actions.json. Find the cause and fix it in the repo, or, when only the owner can fix it, say exactly what the owner has to change. Then the owner reruns `selfwind act 0001-demo demo`, which goes on at the failed step.',
    '',
    'What the action does: Demo action.',
    'The step that failed: 2. run: tool publish --otp {word}',
    'How it ended: exit code 1',
    'The last lines it wrote on standard error, with each value the owner typed shown as its {name}:',
    ...numbered.slice(7),
    'done',
    'x'.repeat(300),
  ].join('\n');
  assert.equal(failureGoal(failure(stderr)), expected);

  assert.equal(failureGoal(failure('plain\n', [], null)).split('\n')[4], 'How it ended: did not start');

  const nothing = failureGoal(failure('  \n\r\n \n'));
  assert.equal(nothing.split('\n').slice(-1)[0], 'It wrote nothing on standard error.');
  assert.ok(!nothing.endsWith('\n'));
  assert.equal(failureGoal(failure('')).split('\n').slice(-1)[0], 'It wrote nothing on standard error.');
});

test('asked hidden: every value an ask step got stands in the kept lines only as its name in braces', () => {
  const frodo = failureGoal(failure('frodo x frodo\nfrodo', [['word', 'frodo']]));
  assert.deepEqual(keptOf(frodo), [
    'The last lines it wrote on standard error, with each value the owner typed shown as its {name}:',
    '{word} x {word}',
    '{word}',
  ]);
  assert.ok(!frodo.includes('frodo'));

  assert.deepEqual(keptOf(failureGoal(failure('abcd abc', [['a', 'abc'], ['b', 'abcd']]))).slice(1), ['{b} {a}']);
  assert.deepEqual(keptOf(failureGoal(failure('x1 a', [['a', 'x1'], ['b', 'a']]))).slice(1), ['{a} {b}']);
  assert.deepEqual(keptOf(failureGoal(failure('a.b*c( and axb', [['word', 'a.b*c(']]))).slice(1), ['{word} and axb']);
  assert.deepEqual(keptOf(failureGoal(failure('plain', [['word', '']]))).slice(1), ['plain']);

  const demo = failureGoal(failure('Demo down', [['word', 'Demo']]));
  assert.deepEqual(keptOf(demo).slice(1), ['{word} down']);
  assert.ok(demo.split('\n').includes('What the action does: Demo action.'));

  const publish = failureGoal(failure('cannot publish', [['word', 'publish']]));
  assert.deepEqual(keptOf(publish).slice(1), ['cannot {word}']);
  assert.ok(publish.split('\n').includes('The step that failed: 2. run: tool publish --otp {word}'));
});

test('secret left out: kept lines in which scan finds a secret are left out, and the text says so', () => {
  const left = 'The lines it wrote on standard error are left out: they hold what reads as a secret.';

  const plain = failureGoal(failure('plain line\ntoken ' + GH + '\n'));
  assert.ok(plain.endsWith(left));
  assert.ok(!plain.split('\n').includes('plain line'));
  assert.equal(scan(plain).length, 0);

  const long = failureGoal(failure('x'.repeat(290) + ' ' + GH));
  assert.ok(long.endsWith(left));
  assert.equal(scan(long).length, 0);

  const asked = failureGoal(failure('token ' + GH + '\nplain', [['word', GH]]));
  assert.deepEqual(keptOf(asked).slice(1), ['token {word}', 'plain']);
  assert.ok(!asked.endsWith(left));

  const numbered = Array.from({ length: 25 }, (_, i) => (i === 0 ? GH : `line ${i + 1}`));
  const kept = keptOf(failureGoal(failure(numbered.join('\n')))).slice(1);
  assert.deepEqual(kept, numbered.slice(5));
});
