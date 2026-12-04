import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNewPlan } from '../src/align.ts';
import { loadPlan, writePlan } from '../src/plan.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A task of checkpoint c1 that owns its source file; the extra fields are merged in.
function task(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, checkpoint: 'c1', title: `Task ${id}`, owns: [`src/${id}.ts`], waits: [], why: '', ...extra };
}

// The seven sections, one open checkpoint c1 and one failed criterion for each task.
function planText(tasks: Record<string, unknown>[]): string {
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: 'open', commit: null, evidence: null,
  }];
  const criteria = tasks.map((t) => ({
    id: `${t.id}-run`, task: t.id, claim: 'returns one',
    test: ['node', '--test', 'test/plan-rules.test.ts'],
    mutation: { file: `src/${t.id}.ts`, intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }));
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// Runs the real command on the text, in a directory of its own that is removed after the call.
function check(text: string): { status: number | null; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-rules-'));
  try {
    const file = join(dir, 'plan.md');
    writeFileSync(file, text);
    const r = spawnSync(process.execPath, [CLI, 'check', file], { encoding: 'utf8' });
    return { status: r.status, stderr: r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('plan rules old: a task without rules loads and checks', () => {
  const text = planText([task('t1')]);
  assert.deepEqual(loadPlan(text).errors, []);
  const r = check(text);
  assert.equal(r.status, 0, r.stderr);
});

test('plan rules no test: a rule that names no test is refused', () => {
  const rules = [{ rule: 'x holds' }, { rule: 'x holds', test: '' }, { rule: 'x holds', test: 5 }];
  for (const rule of rules) {
    const r = check(planText([task('t1', { rules: [rule] })]));
    assert.equal(r.status, 1, JSON.stringify(rule));
    assert.ok(r.stderr.includes('t1: rule 1 names no test'), r.stderr);
  }
});

test('plan rules empty: rules that are empty or not a list are refused', () => {
  for (const rules of [[], 'x']) {
    const errors = loadPlan(planText([task('t1', { rules })])).errors;
    assert.ok(errors.includes('t1: rules must be a non-empty list'), errors.join('\n'));
  }
});

test('plan rules shape: a rule with another shape is refused', () => {
  const shapes: Record<string, unknown>[] = [
    { rule: 'x holds', test: 't1 holds', extra: 1 },
    { rule: 'x\nholds', test: 't1 holds' },
    { rule: 'x holds', test: 't1\nholds' },
    { rule: '  ', test: 't1 holds' },
    { test: 't1 holds' },
  ];
  for (const rule of shapes) {
    const errors = loadPlan(planText([task('t1', { rules: [rule] })])).errors;
    assert.ok(errors.includes('t1: rule 1 must have exactly the fields rule and test, each one line'), JSON.stringify(rule));
  }
});

test('plan rules keys: an extra task field is refused, and without it the task loads', () => {
  const rules = [{ rule: 'x holds', test: 't1 holds' }];
  const extra = loadPlan(planText([task('t1', { rules, extra: 'x' })])).errors;
  assert.ok(extra.includes('t1: task has a missing field, a wrong type or an empty required string'), extra.join('\n'));
  assert.deepEqual(loadPlan(planText([task('t1', { rules })])).errors, []);
});

test('plan rules twice: two rules of one task naming the same test are refused', () => {
  const same = loadPlan(planText([task('t1', { rules: [{ rule: 'a', test: 'a b' }, { rule: 'b', test: 'a b' }] })])).errors;
  assert.ok(same.includes('t1: two rules name the test a b'), same.join('\n'));
  const two = loadPlan(planText([
    task('t1', { rules: [{ rule: 'a', test: 'a b' }] }),
    task('t2', { rules: [{ rule: 'b', test: 'a b' }] }),
  ])).errors;
  assert.deepEqual(two, []);
});

test('plan rules new: checkNewPlan asks each task for its rules', () => {
  const without = checkNewPlan(planText([task('t1')]));
  assert.ok(without.includes('t1: a new plan gives each task its rules'), without.join('\n'));
  const withOne = checkNewPlan(planText([task('t1', { rules: [{ rule: 'x holds', test: 't1 holds' }] })]));
  assert.deepEqual(withOne, []);
});

test('plan rules kept: writePlan writes the rules back and loadPlan reads them again', () => {
  const rules = [{ rule: 'x holds', test: 't1 holds' }];
  const text = planText([task('t1', { rules })]);
  const { plan } = loadPlan(text);
  assert.ok(plan);
  const again = loadPlan(writePlan(text, plan));
  assert.deepEqual(again.errors, []);
  assert.deepEqual(again.plan?.tasks[0].rules, rules);
});
