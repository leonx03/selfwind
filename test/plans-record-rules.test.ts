import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordErrors } from './plans-record-check.ts';

const TASK = { id: 't1', checkpoint: 'c1', title: 'Fixture', owns: ['a.txt'], waits: [], why: '' };
const DONE_CHECKPOINT = {
  id: 'c1', title: 'Fixture', delivers: 'fixture', use: ['node', '--version'], status: 'done', commit: 'abc1234', evidence: 'proved',
};

function block(records: object[]): string {
  if (records.length === 0) return '[]';
  return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]`;
}

function crit(id: string, file: string, find: string) {
  return {
    id, task: 't1', claim: `${id} holds.`, test: ['node', '--test'],
    mutation: { file, intent: 'Change it.', find, replace: `${find}!` },
    status: 'passed', evidence: 'ok',
  };
}

// The same shape as planText of test/replaced.test.ts; an optional section Replaced is appended last.
function planText(criteria: object[], tasks: object[] = [TASK], replaced: string[] = []): string {
  const parts = [
    '# Plan fixture', '', '## Goal', '', 'Fixture.', '', '## Read first', '', 'Nothing else.', '',
    '## Tasks', '', '```json', block(tasks), '```', '',
    '## Checkpoints', '', '```json', block([DONE_CHECKPOINT]), '```', '',
    '## How it runs', '', 'Run it.', '',
    '## The proof', '', '```json', block(criteria), '```', '',
    '## Review and hand over', '', 'Hand over.', '',
  ];
  if (replaced.length > 0) parts.push('## Replaced', '', ...replaced, '');
  return parts.join('\n');
}

// Writes the fixture plans, runs the record check on them, and removes the folder.
// The plan 0001-old holds criteria a and b; 0002-new and 0003-newer both own a.txt.
function check(replaced: string[], extra: Record<string, string> = {}): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'record-rules-'));
  try {
    const plans = join(dir, 'plans');
    mkdirSync(plans);
    const files: Record<string, string> = {
      '0001-old.md': planText([crit('a', 'a.txt', 'one'), crit('b', 'a.txt', 'two')], [TASK], replaced),
      '0002-new.md': planText([crit('n', 'a.txt', 'three')]),
      '0003-newer.md': planText([crit('w', 'a.txt', 'four')]),
      ...extra,
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(plans, name), text);
    return recordErrors(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('record check short id', () => {
  assert.deepEqual(check(['- a, replaced by 0002: add sums again.']), []);
});

test('record check exact id', () => {
  const extra = {
    '0002-new-more.md': planText([crit('c', 'c.txt', 'x')], [{ ...TASK, owns: ['c.txt'] }]),
  };
  assert.deepEqual(check(['- a, replaced by 0002-new: add sums again.'], extra), []);
});

test('record check order', () => {
  assert.deepEqual(check([
    '- b, replaced by 0002-new: the total.',
    '- a, replaced by 0002-new: add sums again.',
  ]), []);
});

test('record check second replacement', () => {
  assert.deepEqual(check(['- a, replaced by 0003-newer: add sums again.']), []);
});

test('record check unknown criterion', () => {
  const errors = check(['- z, replaced by 0002-new: nothing.']);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md: z is not a criterion of this plan'), errors[0]);
});

test('record check short id matches none', () => {
  const errors = check(['- a, replaced by 0009: nothing.']);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md: a is '), errors[0]);
});

test('record check short id matches two', () => {
  const extra = { '0002-other.md': planText([crit('o', 'a.txt', 'five')]) };
  const errors = check(['- a, replaced by 0002: nothing.'], extra);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md: a is '), errors[0]);
});

test('record check replacer unreadable', () => {
  const errors = check(['- a, replaced by 0006-bad: nothing.'], { '0006-bad.md': '# not a plan' });
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md: a is '), errors[0]);
});

test('record check replacer owner', () => {
  const extra = { '0004-other.md': planText([crit('p', 'b.txt', 'six')], [{ ...TASK, owns: ['b.txt'] }]) };
  const errors = check(['- a, replaced by 0004-other: nothing.'], extra);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md: a is '), errors[0]);
});

test('record check unreadable plan', () => {
  const extra = { '0005-broken.md': '# broken\n\n## Replaced\n\n- a, replaced by 0002-new: x' };
  let errors: string[] = [];
  assert.doesNotThrow(() => {
    errors = check(['- a, replaced by 0002-new: add sums again.'], extra);
  });
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0005-broken.md'), errors[0]);
});

test('record check not at end', () => {
  const errors = check(['- a, replaced by 0002-new: add sums again.', '', '## Notes', '', 'One line.']);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('0001-old.md'), errors[0]);
});

test('record check no entries', () => {
  assert.deepEqual(check([], { '0007-loose.md': '# loose' }), []);
});
