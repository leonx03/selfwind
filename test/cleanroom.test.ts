import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlan } from '../src/plan.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

// Built at run time so that no line of this file is itself secret-shaped.
const HIDDEN = 'SW_' + 'PROBE_' + 'NAME';
const HIDDEN_VALUE = 'canary-' + 'value-' + '4471';
const KEPT_VALUE = 'Canary' + 'Zone' + '7731';
const SHAPE = 'ghp_' + 'a1B2'.repeat(9);

const MODULE = 'export function add(a, b) {\n  return a + b;\n}\n';
const TEST = [
  "import { test } from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { add } from './thing.mjs';",
  '',
  "test('add sums', () => {",
  '  assert.equal(add(2, 3), 5);',
  '});',
  '',
  "test('canary is hidden', () => {",
  `  assert.equal(process.env[${JSON.stringify(HIDDEN)}], undefined);`,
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

function cli(cwd: string, args: string[], extra: Record<string, string> = {}) {
  // A nested `node --test` must not inherit the outer runner's context variable.
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function inFixture(plan: string, body: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-cleanroom-'));
  try {
    writeFileSync(join(dir, 'thing.mjs'), MODULE);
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

test('prove is clean: a variable in the parent is not visible to the tests', () => {
  inFixture(planText([CRITERION]), (dir) => {
    const r = cli(dir, ['prove', 'plan.md'], { [HIDDEN]: HIDDEN_VALUE });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /PASS add-sum/);
  });
});

test('prove is quiet: a second run on unchanged code leaves the plan file byte for byte the same', () => {
  inFixture(planText([CRITERION]), (dir) => {
    const first = cli(dir, ['prove', 'plan.md']);
    assert.equal(first.code, 0, first.err);
    const c = readPlan(dir).criteria[0];
    assert.equal(c.status, 'passed');
    assert.match(c.evidence ?? '', /test \d+ ms, changed run exit 1$/);
    const before = readFileSync(join(dir, 'plan.md'));

    const second = cli(dir, ['prove', 'plan.md']);
    assert.equal(second.code, 0, second.err);
    const after = readFileSync(join(dir, 'plan.md'));
    assert.ok(before.equals(after), 'the plan file changed on the second run');
  });
});

test('env prints names and never a value', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-env-'));
  try {
    const r = cli(dir, ['env'], { TZ: KEPT_VALUE, [HIDDEN]: HIDDEN_VALUE });
    assert.equal(r.code, 0, r.err);
    const lines = r.out.split('\n').filter((line) => line !== '');
    assert.deepEqual(lines, [...lines].sort());
    for (const line of lines) assert.doesNotMatch(line, /=/);
    assert.ok(lines.includes('TZ'), 'TZ is on the allowlist and must be listed');
    assert.ok(!lines.includes(HIDDEN), 'a name off the allowlist must not be listed');
    assert.ok(!r.out.includes(KEPT_VALUE));
    assert.ok(!r.out.includes(HIDDEN_VALUE));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function git(dir: string, args: string[]): void {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
}

// A throwaway repo with one commit. Identity is passed per commit: no global config is assumed.
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-scan-'));
  git(dir, ['init', '-q']);
  writeFileSync(join(dir, 'app.txt'), 'hello\n');
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base']);
  return dir;
}

test('scan command: a clean tree prints clean and exits 0', () => {
  const dir = repo();
  try {
    const r = cli(dir, ['scan']);
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out.trim(), 'clean');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scan command: a secret added to a tracked file is reported with its line and not shown', () => {
  const dir = repo();
  try {
    writeFileSync(join(dir, 'app.txt'), `hello\ntoken ${SHAPE}\n`);
    const r = cli(dir, ['scan']);
    assert.equal(r.code, 1, r.err);
    assert.match(r.out, /^app\.txt:2 github-token ghp_…40$/m);
    assert.ok(!r.out.includes(SHAPE));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scan command: a secret in an untracked file is reported with its line and not shown', () => {
  const dir = repo();
  try {
    writeFileSync(join(dir, 'notes.txt'), `token ${SHAPE}\n`);
    const r = cli(dir, ['scan']);
    assert.equal(r.code, 1, r.err);
    assert.match(r.out, /^notes\.txt:1 github-token ghp_…40$/m);
    assert.ok(!r.out.includes(SHAPE));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scan command: run from a subdirectory it still reads an untracked secret at the repository root', () => {
  const dir = repo();
  try {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'ordinary.txt'), 'plain\n');
    writeFileSync(join(dir, 'notes.txt'), `token ${SHAPE}\n`);
    const r = cli(join(dir, 'sub'), ['scan']);
    assert.equal(r.code, 1, r.err);
    assert.match(r.out, /^notes\.txt:1 github-token ghp_…40$/m);
    assert.ok(!r.out.includes(SHAPE));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scan command: outside a repository it fails with a message and never prints clean', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-norepo-'));
  try {
    const r = cli(dir, ['scan']);
    assert.equal(r.code, 2, r.out + r.err);
    assert.notEqual(r.err.trim(), '');
    assert.ok(!r.out.includes('clean'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
