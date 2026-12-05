import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordErrors } from './plans-record-check.ts';

const DONE_CHECKPOINT = {
  id: 'c1', title: 'Fixture', delivers: 'fixture', use: ['node', '--version'], status: 'done', commit: 'abc1234', evidence: 'proved',
};
const OPEN_CHECKPOINT = { ...DONE_CHECKPOINT, status: 'open', commit: null, evidence: null };

function block(records: object[]): string {
  if (records.length === 0) return '[]';
  return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]`;
}

function crit(id: string, file: string, find: string, status: 'passed' | 'failed' = 'passed', task = 't1') {
  return {
    id, task, claim: `${id} holds.`, test: ['node', '--test'],
    mutation: { file, intent: 'Change it.', find, replace: find === '' ? '' : `${find}!` },
    status, evidence: status === 'passed' ? 'ok' : null,
  };
}

// The same shape as planText of test/cli.test.ts; an optional section Replaced is appended last.
function planText(criteria: object[], tasks: object[], checkpoints: object[] = [DONE_CHECKPOINT], replaced: string[] = []): string {
  const parts = [
    '# Plan fixture', '', '## Goal', '', 'Fixture.', '', '## Read first', '', 'Nothing else.', '',
    '## Tasks', '', '```json', block(tasks), '```', '',
    '## Checkpoints', '', '```json', block(checkpoints), '```', '',
    '## How it runs', '', 'Run it.', '',
    '## The proof', '', '```json', block(criteria), '```', '',
    '## Review and hand over', '', 'Hand over.', '',
  ];
  if (replaced.length > 0) parts.push('## Replaced', '', ...replaced, '');
  return parts.join('\n');
}

function task(owns: string[]) {
  return { id: 't1', checkpoint: 'c1', title: 'Fixture', owns, waits: [], why: '' };
}

// A plan that reads, whose one task owns `file`.
function replacer(file: string): string {
  return planText([crit('x', file, 'zz', 'failed')], [task([file])], [OPEN_CHECKPOINT]);
}

// A temp repo with plans/0001-old.md (criteria a and b, both on a.txt), 0002-new.md and 0003-newer.md.
// The section Replaced of 0001-old.md is `entries`, placed last.
function setup(entries: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), 'plans-record-'));
  mkdirSync(join(dir, 'plans'));
  write(dir, '0001-old.md', planText([crit('a', 'a.txt', 'one'), crit('b', 'a.txt', 'two')], [task(['a.txt'])], [DONE_CHECKPOINT], entries));
  write(dir, '0002-new.md', replacer('a.txt'));
  write(dir, '0003-newer.md', replacer('a.txt'));
  return dir;
}

function write(dir: string, name: string, text: string): void {
  writeFileSync(join(dir, 'plans', name), text);
}

function withDir(entries: string[], extra: [string, string][], run: (dir: string) => void): void {
  const dir = setup(entries);
  try {
    for (const [name, text] of extra) write(dir, name, text);
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('record check short id', () => {
  withDir(['- a, replaced by 0002: one is gone.'], [], (dir) => {
    assert.deepEqual(recordErrors(dir), []);
  });
});

// 0002-new-more.md starts with 0002-new- and does not own a.txt, so only the exact file 0002-new.md passes.
test('record check exact id', () => {
  withDir(['- a, replaced by 0002-new: one is gone.'], [['0002-new-more.md', replacer('b.txt')]], (dir) => {
    assert.deepEqual(recordErrors(dir), []);
  });
});

test('record check no plan', () => {
  withDir(['- a, replaced by 0009: one is gone.'], [], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: a is replaced by 0009, which names no plan file'), errors[0]);
  });
});

test('record check two plans', () => {
  withDir(['- a, replaced by 0002: one is gone.'], [['0002-other.md', replacer('a.txt')]], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: a is replaced by 0002, which names more than one plan file'), errors[0]);
  });
});

test('record check order', () => {
  withDir(['- b, replaced by 0002-new: two is gone.', '- a, replaced by 0002-new: one is gone.'], [], (dir) => {
    assert.deepEqual(recordErrors(dir), []);
  });
});

test('record check second replacement', () => {
  withDir(['- a, replaced by 0003-newer: one is gone again.'], [], (dir) => {
    assert.deepEqual(recordErrors(dir), []);
  });
});

test('record check named twice', () => {
  withDir(['- a, replaced by 0002-new: one is gone.', '- a, replaced by 0003-newer: one is gone again.'], [], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: a is named twice'), errors[0]);
  });
});

test('record check unknown criterion', () => {
  withDir(['- z, replaced by 0002-new: z is gone.'], [], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: z is not a criterion of this plan'), errors[0]);
  });
});

test('record check unreadable plan', () => {
  withDir([], [['0005-broken.md', '# broken\n\n## Replaced\n\n- a, replaced by 0002-new: x']], (dir) => {
    let errors: string[] = [];
    assert.doesNotThrow(() => { errors = recordErrors(dir); });
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0005-broken.md'), errors[0]);
  });
});

test('record check unreadable replacer', () => {
  withDir(['- a, replaced by 0006-bad: one is gone.'], [['0006-bad.md', '# not a plan']], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: a is replaced by 0006-bad, which cannot be read'), errors[0]);
  });
});

test('record check owner', () => {
  withDir(['- a, replaced by 0004-other: one is gone.'], [['0004-other.md', replacer('b.txt')]], (dir) => {
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md: a is replaced by 0004-other, and no task of that plan owns a.txt'), errors[0]);
  });
});

test('record check not at end', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plans-record-'));
  try {
    mkdirSync(join(dir, 'plans'));
    write(dir, '0001-old.md', planText(
      [crit('a', 'a.txt', 'one'), crit('b', 'a.txt', 'two')],
      [task(['a.txt'])],
      [DONE_CHECKPOINT],
      ['- a, replaced by 0002-new: one is gone.', '', '## Notes', '', 'One line.'],
    ));
    write(dir, '0002-new.md', replacer('a.txt'));
    const errors = recordErrors(dir);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('0001-old.md'), errors[0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('record check no entries', () => {
  withDir([], [['0007-loose.md', '# loose']], (dir) => {
    assert.deepEqual(recordErrors(dir), []);
  });
});
