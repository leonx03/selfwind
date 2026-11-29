import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlan } from '../src/plan.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

const MODULE = 'export function add(a, b) {\n  return a + b;\n}\nexport const label = \'sum\';\n';
const TEST = [
  "import { test } from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { add } from './thing.mjs';",
  '',
  "test('add sums', () => {",
  '  assert.equal(add(2, 3), 5);',
  '});',
  '',
].join('\n');

const TASK = { id: 't1', checkpoint: 'c1', title: 'Add', owns: ['thing.mjs', 'thing.test.mjs'], waits: [], why: '' };
const CHECKPOINT = {
  id: 'c1',
  title: 'Adder',
  delivers: 'add sums two numbers',
  use: ['node', '--test', 'thing.test.mjs'],
  status: 'open',
  commit: null,
  evidence: null,
};
const CRITERION = {
  id: 'add-sum',
  task: 't1',
  claim: 'add sums two numbers.',
  test: ['node', '--test', 'thing.test.mjs'],
  mutation: { file: 'thing.mjs', intent: 'Subtract instead of add.', find: 'return a + b;', replace: 'return a - b;' },
  status: 'failed',
  evidence: null,
};

function block(records: object[]): string {
  if (records.length === 0) return '[]';
  return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]`;
}

function planText(criteria: object[], tasks: object[] = [TASK], checkpoints: object[] = [CHECKPOINT]): string {
  return [
    '# Plan 0001: fixture',
    '',
    '## Goal',
    '',
    'Add two numbers.',
    '',
    '## Read first',
    '',
    'Nothing else.',
    '',
    '## Tasks',
    '',
    '```json',
    block(tasks),
    '```',
    '',
    '## Checkpoints',
    '',
    '```json',
    block(checkpoints),
    '```',
    '',
    '## How it runs',
    '',
    'Run it.',
    '',
    '## The proof',
    '',
    '```json',
    block(criteria),
    '```',
    '',
    '## Review and hand over',
    '',
    'Hand over.',
    '',
  ].join('\n');
}

function cli(cwd: string, ...args: string[]) {
  // A nested `node --test` must not inherit the outer runner's context variable.
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function inFixture(plan: string, body: (dir: string) => void, module = MODULE) {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-cli-'));
  try {
    writeFileSync(join(dir, 'thing.mjs'), module);
    writeFileSync(join(dir, 'thing.test.mjs'), TEST);
    writeFileSync(join(dir, 'plan.md'), plan);
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function readPlan(dir: string) {
  const { plan, errors } = loadPlan(readFileSync(join(dir, 'plan.md'), 'utf8'));
  assert.deepEqual(errors, []);
  assert.ok(plan);
  return plan;
}

test('usage lists the commands and exits 2', () => {
  inFixture(planText([CRITERION]), (dir) => {
    for (const args of [[], ['nope'], ['../x']]) {
      const r = cli(dir, ...args);
      assert.equal(r.code, 2);
      assert.match(r.err, /check <plan>/);
      assert.match(r.err, /prove <plan>/);
    }
  });
});

test('check accepts the real plan', () => {
  const r = cli(ROOT, 'check', 'plans/0001-the-loop.md');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^ok: /m);
});

test('check rejects a bad plan and names the problem', () => {
  const text = planText([CRITERION], [{ ...TASK, owns: ['../thing.mjs'] }]);
  const expected = loadPlan(text).errors;
  assert.ok(expected.length >= 2, `fixture needs two errors, has ${expected.length}`);
  inFixture(text, (dir) => {
    const r = cli(dir, 'check', 'plan.md');
    assert.equal(r.code, 1);
    assert.deepEqual(r.err.split('\n').filter((line) => line !== ''), expected);
  });
});

test('check accepts a good plan', () => {
  inFixture(planText([CRITERION]), (dir) => {
    const r = cli(dir, 'check', 'plan.md');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^ok: 1 checkpoints, 1 tasks, 1 criteria, 0 passed$/m);
  });
});

test('prove passes a proved criterion and writes its evidence', () => {
  inFixture(planText([CRITERION]), (dir) => {
    const r = cli(dir, 'prove', 'plan.md');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /PASS add-sum/);
    const c = readPlan(dir).criteria[0];
    assert.equal(c.status, 'passed');
    assert.match(c.evidence ?? '', /test \d+ ms, changed run exit 1$/);
  });
});

test('prove fails leaves unproved criteria failed and exits 1', () => {
  const unpinned = { ...CRITERION, id: 'add-none', mutation: { ...CRITERION.mutation, find: '', replace: '' } };
  const weak = {
    ...CRITERION,
    id: 'add-weak',
    mutation: { file: 'thing.mjs', intent: 'Rename the label.', find: "export const label = 'sum';", replace: "export const label = 'total';" },
  };
  inFixture(planText([unpinned, weak]), (dir) => {
    const r = cli(dir, 'prove', 'plan.md');
    assert.equal(r.code, 1);
    assert.match(r.out, /FAIL add-none mutation: not pinned/);
    assert.match(r.out, /FAIL add-weak mutant/);
    for (const c of readPlan(dir).criteria) {
      assert.equal(c.status, 'failed');
      assert.equal(c.evidence, null);
    }
  });
});

test('prove reopens a done checkpoint whose proof fails', () => {
  const done = { ...CHECKPOINT, status: 'done', commit: 'abc1234', evidence: 'by hand' };
  const passed = { ...CRITERION, status: 'passed', evidence: 'an old proof' };
  inFixture(planText([passed], [TASK], [done]), (dir) => {
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.equal(r.code, 1);
    const plan = readPlan(dir);
    assert.equal(plan.criteria[0].status, 'failed');
    assert.equal(plan.checkpoints[0].status, 'open');
    assert.equal(plan.checkpoints[0].commit, 'abc1234');
    assert.equal(cli(dir, 'check', 'plan.md').code, 0);
  }, MODULE.replace('a + b', 'a * b'));
});

test('prove keeps a done checkpoint whose proof still holds', () => {
  const done = { ...CHECKPOINT, status: 'done', commit: 'abc1234', evidence: 'by hand' };
  const passed = { ...CRITERION, status: 'passed', evidence: 'an old proof' };
  inFixture(planText([passed], [TASK], [done]), (dir) => {
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.equal(r.code, 0, r.err);
    assert.equal(readPlan(dir).checkpoints[0].status, 'done');
  });
});

test('prove regresses sends a passed criterion back to failed', () => {
  const mutation = { ...CRITERION.mutation, find: 'return a * b;', replace: 'return a - b;' };
  const passed = { ...CRITERION, mutation, status: 'passed', evidence: 'an old proof' };
  inFixture(planText([passed]), (dir) => {
    const r = cli(dir, 'prove', 'plan.md');
    assert.equal(r.code, 1);
    assert.match(r.out, /FAIL add-sum test/);
    const c = readPlan(dir).criteria[0];
    assert.equal(c.status, 'failed');
    assert.equal(c.evidence, null);
  }, MODULE.replace('a + b', 'a * b'));
});
