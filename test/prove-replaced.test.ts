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
const DONE = { ...CHECKPOINT, status: 'done', commit: 'abc1234', evidence: 'by hand' };
const SUM = { ...CRITERION, status: 'passed', evidence: 'an old proof' };
const OLD = {
  id: 'add-old',
  task: 't1',
  claim: 'add was old.',
  test: ['node', '-e', "require('node:fs').writeFileSync('ran.txt', 'x')"],
  mutation: { file: 'thing.mjs', intent: 'Subtract.', find: 'return a * b;', replace: 'return a - b;' },
  status: 'passed',
  evidence: 'an old proof',
};
const TAIL = '\n## Replaced\n\n- add-old, replaced by 0002-new: add sums again.\n';
const LABEL = {
  id: 'label-sum',
  task: 'o1',
  claim: 'the label is sum.',
  test: ['node', '--test', 'thing.test.mjs'],
  mutation: { file: 'thing.mjs', intent: 'Change the label.', find: "export const label = 'sum';", replace: "export const label = 'all';" },
  status: 'passed',
  evidence: 'an old proof',
};
const O1 = { id: 'o1', checkpoint: 'k1', title: 'Label', owns: ['thing.mjs'], waits: [], why: '' };
const K1 = { ...DONE, id: 'k1' };
const TIMES = {
  ...LABEL,
  id: 'add-times',
  mutation: { file: 'thing.mjs', intent: 'Multiply.', find: 'return a * b;', replace: 'return a - b;' },
};
const MODULE_TOTAL = MODULE.replace("'sum'", "'total'");
const OTHER = { ...LABEL, mutation: { ...LABEL.mutation, file: 'other.mjs' } };
const O2 = { ...O1, owns: ['other.mjs'] };
const T2 = { id: 't2', checkpoint: 'c2', title: 'Other', owns: ['other.mjs'], waits: [], why: '' };
const C2 = { ...CHECKPOINT, id: 'c2' };
const X = {
  id: 'other-x',
  task: 't2',
  claim: 'no pin.',
  test: ['node', '--test', 'thing.test.mjs'],
  mutation: { file: 'other.mjs', intent: 'Nothing.', find: '', replace: '' },
  status: 'failed',
  evidence: null,
};

function block(records: object[]): string {
  if (records.length === 0) return '[]';
  return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]`;
}

function planText(criteria: object[], tasks: object[] = [TASK], checkpoints: object[] = [CHECKPOINT], tail = ''): string {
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
  ].join('\n') + tail;
}

function cli(cwd: string, ...args: string[]) {
  // A nested `node --test` must not inherit the outer runner's context variable.
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function lines(out: string): string[] {
  return out.split('\n').filter((l) => l !== '');
}

function withDir(files: Record<string, string>, body: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-replaced-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      const path = join(dir, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('replaced skipped: a criterion its plan names under Replaced is not run and not counted, and the plan file stays as it is', () => {
  // Case 1: the replaced criterion is not run, and the plan file keeps its bytes.
  withDir({ 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([SUM, OLD], [TASK], [DONE], TAIL) }, (dir) => {
    const before = readFileSync(join(dir, 'plan.md'), 'utf8');
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.equal(r.code, 0, r.err);
    assert.throws(() => readFileSync(join(dir, 'ran.txt')));
    assert.ok(!lines(r.out).some((l) => l.startsWith('FAIL')), r.out);
    assert.equal(lines(r.out).at(-1), '1 of 1 proved, 1 replaced');
    assert.equal(readFileSync(join(dir, 'plan.md'), 'utf8'), before);
  });

  // Case 2: without the Replaced section the criterion runs and fails.
  withDir({ 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([SUM, OLD], [TASK], [DONE]) }, (dir) => {
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.equal(r.code, 1);
    assert.equal(readFileSync(join(dir, 'ran.txt'), 'utf8'), 'x');
    assert.ok(lines(r.out).some((l) => l.startsWith('FAIL add-old mutation')), r.out);
    const { plan } = loadPlan(readFileSync(join(dir, 'plan.md'), 'utf8'));
    assert.equal(plan?.checkpoints[0].status, 'open');
  });

  // Case 3: only replaced criteria remain.
  withDir({ 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([OLD], [TASK], [DONE], TAIL) }, (dir) => {
    const before = readFileSync(join(dir, 'plan.md'), 'utf8');
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.equal(r.code, 0, r.err);
    assert.equal(lines(r.out).at(-1), '0 of 0 proved, 1 replaced');
    assert.equal(readFileSync(join(dir, 'plan.md'), 'utf8'), before);
  });

  // Case 4: a record that names no chosen criterion changes nothing.
  withDir(
    {
      'thing.mjs': MODULE,
      'thing.test.mjs': TEST,
      'plan.md': planText([SUM], [TASK], [DONE], '\n## Replaced\n\n- no-such, replaced by 0002-new: nothing.\n'),
    },
    (dir) => {
      const r = cli(dir, 'prove', 'plan.md', 'c1');
      assert.equal(r.code, 0, r.err);
      assert.equal(lines(r.out).at(-1), '1 of 1 proved');
      assert.ok(!lines(r.out).some((l) => l.startsWith('REPLACED')), r.out);
    },
  );
});

test('replaced named: prove prints that a criterion was replaced and by which plan, at its place in the order of the plan', () => {
  // Case 1: the replaced criterion is printed after the criteria before it.
  withDir({ 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([SUM, OLD], [TASK], [DONE], TAIL) }, (dir) => {
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.deepEqual(lines(r.out), ['PASS add-sum', 'REPLACED add-old by 0002-new', '1 of 1 proved, 1 replaced']);
  });

  // Case 2: the order of the plan decides the place of the line.
  withDir({ 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([OLD, SUM], [TASK], [DONE], TAIL) }, (dir) => {
    const r = cli(dir, 'prove', 'plan.md', 'c1');
    assert.deepEqual(lines(r.out), ['REPLACED add-old by 0002-new', 'PASS add-sum', '1 of 1 proved, 1 replaced']);
  });

  // Case 3: the first record of a criterion counts.
  withDir(
    { 'thing.mjs': MODULE, 'thing.test.mjs': TEST, 'plan.md': planText([SUM, OLD], [TASK], [DONE], TAIL + '- add-old, replaced by 0003-later: add subtracts.\n') },
    (dir) => {
      const r = cli(dir, 'prove', 'plan.md', 'c1');
      assert.ok(lines(r.out).includes('REPLACED add-old by 0002-new'), r.out);
      assert.ok(!lines(r.out).some((l) => l.includes('0003-later')), r.out);
    },
  );
});

test('pinned line: a checkpoint that changes a pinned line of another plan fails its proof with a line that names that plan and criterion, and passes once the older plan names it under Replaced', () => {
  const PINNED_LINE =
    "PINNED 0001-old label-sum: its line does not stand exactly once in thing.mjs, and plans/0001-old.md does not name it under Replaced";

  // Case 1: the older plan's pin is broken by the new checkpoint's change.
  withDir(
    {
      'thing.mjs': MODULE_TOTAL,
      'thing.test.mjs': TEST,
      'plans/0001-old.md': planText([LABEL], [O1], [K1]),
      'plans/0002-new.md': planText([CRITERION]),
    },
    (dir) => {
      const oldBefore = readFileSync(join(dir, 'plans/0001-old.md'), 'utf8');
      const r = cli(dir, 'prove', 'plans/0002-new.md', 'c1');
      assert.equal(r.code, 1, r.err);
      assert.deepEqual(lines(r.out), ['PASS add-sum', PINNED_LINE, '1 of 1 proved']);
      const { plan } = loadPlan(readFileSync(join(dir, 'plans/0002-new.md'), 'utf8'));
      assert.equal(plan?.criteria[0].status, 'passed');
      assert.equal(readFileSync(join(dir, 'plans/0001-old.md'), 'utf8'), oldBefore);
    },
  );

  // Case 2: the older plan names the criterion under Replaced, and the proof passes.
  withDir(
    {
      'thing.mjs': MODULE_TOTAL,
      'thing.test.mjs': TEST,
      'plans/0001-old.md': planText([LABEL], [O1], [K1]) + '\n## Replaced\n\n- label-sum, replaced by 0002-new: the label is total.\n',
      'plans/0002-new.md': planText([CRITERION]),
    },
    (dir) => {
      const r = cli(dir, 'prove', 'plans/0002-new.md', 'c1');
      assert.equal(r.code, 0, r.err);
      assert.ok(!lines(r.out).some((l) => l.startsWith('PINNED')), r.out);
      assert.equal(lines(r.out).at(-1), '1 of 1 proved');

      // Case 3: the older plan's own checkpoint reports the replaced criterion.
      const old = cli(dir, 'prove', 'plans/0001-old.md', 'k1');
      assert.equal(old.code, 0, old.err);
      assert.deepEqual(lines(old.out), ['REPLACED label-sum by 0002-new', '0 of 0 proved, 1 replaced']);
    },
  );

  // Case 4: two broken pins print one line each, in their order.
  withDir(
    {
      'thing.mjs': MODULE_TOTAL,
      'thing.test.mjs': TEST,
      'plans/0001-old.md': planText([LABEL, TIMES], [O1], [K1]),
      'plans/0002-new.md': planText([CRITERION]),
    },
    (dir) => {
      const r = cli(dir, 'prove', 'plans/0002-new.md', 'c1');
      assert.equal(r.code, 1, r.err);
      assert.deepEqual(lines(r.out), [
        'PASS add-sum',
        PINNED_LINE,
        'PINNED 0001-old add-times: its line does not stand exactly once in thing.mjs, and plans/0001-old.md does not name it under Replaced',
        '1 of 1 proved',
      ]);
    },
  );
});

test('pinned scope: only the files of the chosen checkpoints are checked, and a plan is not checked against itself', () => {
  // Case 1: c1 does not own other.mjs; c2 does, and its check names the older plan.
  withDir(
    {
      'thing.mjs': MODULE,
      'thing.test.mjs': TEST,
      'plans/0001-old.md': planText([OTHER], [O2], [K1]),
      'plans/0002-new.md': planText([CRITERION, X], [TASK, T2], [CHECKPOINT, C2]),
    },
    (dir) => {
      const r1 = cli(dir, 'prove', 'plans/0002-new.md', 'c1');
      assert.equal(r1.code, 0, r1.err);
      assert.ok(!lines(r1.out).some((l) => l.startsWith('PINNED')), r1.out);

      const r2 = cli(dir, 'prove', 'plans/0002-new.md', 'c2');
      assert.equal(r2.code, 1);
      assert.ok(
        lines(r2.out).some((l) => l.startsWith('PINNED 0001-old label-sum: its line does not stand exactly once in other.mjs')),
        r2.out,
      );
    },
  );

  // Case 2: with no checkpoint named, the files of every open checkpoint count.
  withDir(
    {
      'thing.mjs': MODULE,
      'thing.test.mjs': TEST,
      'plans/0001-old.md': planText([OTHER], [O2], [K1]),
      'plans/0002-new.md': planText([CRITERION, X], [TASK, T2], [CHECKPOINT, C2]),
    },
    (dir) => {
      const r = cli(dir, 'prove', 'plans/0002-new.md');
      assert.equal(r.code, 1);
      assert.ok(
        lines(r.out).some((l) => l.startsWith('PINNED 0001-old label-sum: its line does not stand exactly once in other.mjs')),
        r.out,
      );
    },
  );

  // Case 3: a plan is not checked against itself.
  withDir(
    {
      'thing.mjs': MODULE_TOTAL,
      'thing.test.mjs': TEST,
      'plans/0002-new.md': planText([LABEL, CRITERION], [O1, TASK], [K1, CHECKPOINT]),
    },
    (dir) => {
      const r = cli(dir, 'prove', 'plans/0002-new.md', 'c1');
      assert.equal(r.code, 0, r.err);
      assert.ok(!lines(r.out).some((l) => l.startsWith('PINNED')), r.out);
    },
  );

  // Case 4: a backslash path names the same plan; the part after the last backslash is the id.
  withDir(
    {
      'thing.mjs': MODULE_TOTAL,
      'thing.test.mjs': TEST,
    },
    (dir) => {
      mkdirSync(join(dir, 'plans'), { recursive: true });
      writeFileSync(join(dir, '.\\plans\\0002-new.md'), planText([LABEL, CRITERION], [O1, TASK], [K1, CHECKPOINT]));
      const r = cli(dir, 'prove', '.\\plans\\0002-new.md', 'c1');
      assert.equal(r.code, 0, r.err);
      assert.ok(!lines(r.out).some((l) => l.startsWith('PINNED')), r.out);
    },
  );
});
