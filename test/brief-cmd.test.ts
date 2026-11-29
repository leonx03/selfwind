import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builderBrief } from '../src/brief.ts';
import { summary } from '../src/cmd/brief.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

const TASKS = [
  { id: 't1', checkpoint: 'c1', title: 'Adder', owns: ['thing.mjs'], waits: [], why: '' },
  { id: 't2', checkpoint: 'c1', title: 'Other', owns: ['other.mjs'], waits: [], why: '' },
];
const CHECKPOINTS = [
  { id: 'c1', title: 'Adder', delivers: 'add sums', use: ['node', '--version'], status: 'open', commit: null, evidence: null },
];
const CRITERIA = [
  {
    id: 'add-sum', task: 't1', claim: 'add sums two numbers.',
    test: ['node', '--test', 'thing.test.mjs'],
    mutation: { file: 'thing.mjs', intent: 'Subtract instead of add.', find: 'return a + b;', replace: 'return a - b;' },
    status: 'failed', evidence: null,
  },
  {
    id: 'other-one', task: 't2', claim: 'other works.',
    test: ['node', '--test', 'other.test.mjs'],
    mutation: { file: 'other.mjs', intent: 'Break it.', find: 'return 1;', replace: 'return 0;' },
    status: 'failed', evidence: null,
  },
];

function block(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
}

function planText(tasks: unknown = TASKS): string {
  return [
    '# Plan', '',
    '## Goal', '', 'Add two numbers.', '',
    '## Read first', '', 'The adder.', '',
    '## Tasks', '', '### t1', '', 'Write the adder in `thing.mjs`.', '', '### t2', '', 'Write the other module.', '',
    block(tasks), '',
    '## Checkpoints', '', block(CHECKPOINTS), '',
    '## How it runs', '', 'One builder per task.', '',
    '## The proof', '', block(CRITERIA), '',
    '## Review and hand over', '', 'Review once.', '',
  ].join('\n');
}

function withDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-brief-cmd-'));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function cli(dir: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, 'brief', ...args], { cwd: dir, encoding: 'utf8' });
}

test('brief command has its one-line summary', () => {
  assert.equal(summary, 'brief <plan> <task>: print the builder brief of a task');
});

test('brief command prints the builder brief of a task', () => {
  withDir((dir) => {
    const text = planText();
    writeFileSync(join(dir, 'plan.md'), text);
    const run = cli(dir, ['plan.md', 't1']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, builderBrief(text, 't1'));
    assert.equal(run.stderr, '');
  });
});

test('brief command exits 1 for an unknown task with nothing on stdout', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'plan.md'), planText());
    const run = cli(dir, ['plan.md', 'nope']);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, '');
    assert.equal(run.stderr, 'unknown task nope\n');
  });
});

test('brief command exits 2 with usage when an argument is missing', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'plan.md'), planText());
    const noTask = cli(dir, ['plan.md']);
    assert.equal(noTask.status, 2);
    assert.equal(noTask.stderr, 'usage: selfwind brief <plan> <task>\n');
    const none = cli(dir, []);
    assert.equal(none.status, 2);
    assert.equal(none.stdout, '');
  });
});

test('brief command exits 2 when the plan file cannot be read', () => {
  withDir((dir) => {
    const run = cli(dir, ['missing.md', 't1']);
    assert.equal(run.status, 2);
    assert.equal(run.stderr, 'cannot read missing.md\n');
    assert.equal(run.stdout, '');
  });
});

test('brief command prints the plan errors and exits 1 when the structure cannot be read', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'plan.md'), '# Plan\n\n## Goal\n\nNothing here.\n');
    const run = cli(dir, ['plan.md', 't1']);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /^sections must be /);
  });
});

test('brief command still prints the brief when the plan has rule errors', () => {
  withDir((dir) => {
    // t2 has the criterion other-one; t3 has no criterion. That rule error is reported by check, not by brief.
    const text = planText([...TASKS, { id: 't3', checkpoint: 'c1', title: 'Bare', owns: ['bare.mjs'], waits: [], why: '' }]);
    writeFileSync(join(dir, 'plan.md'), text);
    const run = cli(dir, ['plan.md', 't1']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, builderBrief(text, 't1'));
  });
});
