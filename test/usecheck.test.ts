import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlan } from '../src/plan.ts';
import type { Plan } from '../src/plan.ts';
import { underTestFolder, useErrors } from '../src/usecheck.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

const SECTION_TEXT: Record<string, string> = {
  Goal: 'A goal.',
  'Read first': 'Read the charter.',
  'How it runs': 'It runs.',
  'The proof': '',
  'Review and hand over': 'Review.',
};

function planText(tasks: unknown[], cps: unknown[], crits: unknown[]): string {
  const lines: string[] = ['# Use plan', ''];
  for (const s of ['Goal', 'Read first', 'Tasks', 'Checkpoints', 'How it runs', 'The proof', 'Review and hand over']) {
    lines.push(`## ${s}`, '');
    if (s === 'Tasks') lines.push('```json', JSON.stringify(tasks, null, 2), '```', '');
    else if (s === 'Checkpoints') lines.push('```json', JSON.stringify(cps, null, 2), '```', '');
    else if (s === 'The proof') lines.push('```json', JSON.stringify(crits, null, 2), '```', '');
    else lines.push(SECTION_TEXT[s], '');
  }
  return lines.join('\n');
}

const TASK = { id: 't1', checkpoint: 'c1', title: 'Task', owns: ['src/a.ts'], waits: [], why: '', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] };
const CRIT = { id: 'c1-a', task: 't1', claim: 'Claim.', test: ['node', '--test'], mutation: { file: 'src/a.ts', intent: 'Break it.', find: 'a', replace: 'b' }, status: 'failed', evidence: null };

function cpWith(use: string[], status: 'open' | 'done' = 'open'): Record<string, unknown> {
  return { id: 'c1', title: 'Checkpoint', delivers: 'Something', use, status, commit: null, evidence: null };
}

// A plan object for the unit tests: one checkpoint c1 whose task t1 owns `owns`.
function planOf(use: string[], owns: string[] = ['src/a.ts'], status: 'open' | 'done' = 'open'): Plan {
  return {
    tasks: [{ id: 't1', checkpoint: 'c1', title: 'Task', owns, waits: [], why: '' }],
    checkpoints: [{ id: 'c1', title: 'Checkpoint', delivers: 'Something', use, status, commit: null, evidence: null }],
    criteria: [],
  };
}

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'usecheck-'));
}

function runCheck(dir: string, file: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, 'check', file], {
    cwd: dir,
    env: { ...process.env, HOME: dir, USERPROFILE: dir },
    encoding: 'utf8',
    timeout: 30_000,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('use check runner: a use that names a path under a test folder is refused with the checkpoint and the path', () => {
  const errors = useErrors(planOf(['node', '--test', 'test/x.test.ts']), null);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].startsWith('c1: '), errors[0]);
  assert.ok(errors[0].includes('test/x.test.ts'), errors[0]);
});

test('use check backslash: a path under a test folder written with backslashes is under a test folder', () => {
  assert.equal(underTestFolder('test\\x.test.ts'), true);
  const errors = useErrors(planOf(['node', '--test', 'test\\x.test.ts']), null);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes('test\\x.test.ts'), errors[0]);
});

test('use check not a folder: test.ts, --test and bin/selfwind.ts are not under a test folder', () => {
  assert.equal(underTestFolder('test.ts'), false);
  assert.equal(underTestFolder('--test'), false);
  assert.equal(underTestFolder('test'), false);
  assert.equal(underTestFolder('bin/selfwind.ts'), false);
  assert.equal(underTestFolder('./tests/a.py'), true);
  assert.equal(underTestFolder('src/__tests__/b.js'), true);
});

test('use check suite: a use that equals or starts with the suite is refused', () => {
  const suite = ['npm', 'test'];
  for (const use of [['npm', 'test'], ['npm', 'test', '--', 'x']]) {
    const errors = useErrors(planOf(use), suite);
    assert.equal(errors.length, 1, use.join(' '));
    assert.ok(errors[0].startsWith('c1: use runs the suite command'), errors[0]);
  }
});

test('use check one error: a use that is the suite and names a test path gives only the suite error', () => {
  const errors = useErrors(planOf(['node', '--test', 'test/x.test.ts']), ['node', '--test']);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].startsWith('c1: use runs the suite command'), errors[0]);
});

test('use check tests only: the suite command is allowed in a checkpoint whose tasks own only test files', () => {
  const suite = ['npm', 'test'];
  assert.deepEqual(useErrors(planOf(['npm', 'test'], ['test/x.test.ts']), suite), []);
  assert.equal(useErrors(planOf(['npm', 'test'], ['src/a.ts']), suite).length, 1);
});

test('use check no task: a checkpoint with no task may not use the suite command', () => {
  const plan: Plan = { tasks: [], checkpoints: planOf(['npm', 'test']).checkpoints, criteria: [] };
  const errors = useErrors(plan, ['npm', 'test']);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].startsWith('c1: use runs the suite command'), errors[0]);
});

test('use check done: a done checkpoint is not checked', () => {
  assert.deepEqual(useErrors(planOf(['npm', 'test'], ['src/a.ts'], 'done'), ['npm', 'test']), []);
  assert.deepEqual(useErrors(planOf(['node', '--test', 'test/x.test.ts'], ['src/a.ts'], 'done'), null), []);
});

test('use check program: a use that runs the program is accepted', () => {
  assert.deepEqual(useErrors(planOf(['node', 'bin/selfwind.ts', 'check', 'p.md']), ['npm', 'test']), []);
});

test('use check cli refuses: selfwind check refuses a test-runner use and accepts a program use', () => {
  const dir = scratch();
  try {
    const refused = planText([TASK], [cpWith(['node', '--test', 'test/x.test.ts'])], [CRIT]);
    writeFileSync(join(dir, 'p.md'), refused);
    const bad = runCheck(dir, 'p.md');
    assert.equal(bad.status, 1);
    assert.ok(bad.stderr.includes('c1: use names test/x.test.ts under a test folder'), bad.stderr);

    writeFileSync(join(dir, 'p.md'), planText([TASK], [cpWith(['node', 'bin/selfwind.ts', 'check', 'p.md'])], [CRIT]));
    const good = runCheck(dir, 'p.md');
    assert.equal(good.status, 0, good.stderr);
    assert.ok(good.stdout.startsWith('ok: '), good.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('use check cli config: selfwind check refuses a use that is the suite of the config in its folder', () => {
  const dir = scratch();
  try {
    writeFileSync(join(dir, 'selfwind.config.json'), JSON.stringify({ suite: ['npm', 'test'] }));
    writeFileSync(join(dir, 'p.md'), planText([TASK], [cpWith(['npm', 'test'])], [CRIT]));
    const r = runCheck(dir, 'p.md');
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('c1: use runs the suite command'), r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('use check cli broken: a plan with a checkpoint without use gets only the errors of loadPlan', () => {
  const dir = scratch();
  try {
    const { use: _use, ...noUse } = cpWith(['npm', 'test']);
    const text = planText([TASK], [noUse], [CRIT]);
    writeFileSync(join(dir, 'p.md'), text);
    const expected = loadPlan(text).errors;
    assert.ok(expected.length > 0);
    const r = runCheck(dir, 'p.md');
    assert.equal(r.status, 1);
    assert.deepEqual(r.stderr.trimEnd().split('\n'), expected);
    assert.equal(r.stderr.includes('TypeError'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
