import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeDir } from './fixtures/rm.ts';

const CLI = fileURLToPath(new URL('../bin/selfwind.ts', import.meta.url));
const FENCE = '```';
const USAGE = 'usage: selfwind pins <plan> <task> <pins file>\n';
const PLAN = 'plans/p1.md';

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan with the task t1, whose two criteria check src/a.js and src/b.js, and the task t2, whose one test always fails loudly.
function planText(): string {
  const tasks = [
    { id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/a.js', 'src/b.js'], waits: [], why: '' },
    { id: 't2', checkpoint: 'c1', title: 'Task t2', owns: ['src/c.js'], waits: [], why: '' },
  ];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criterion = (id: string, task: string, testArgv: string[], file: string) => ({
    id, task, claim: 'holds', test: testArgv, mutation: { file, intent: 'change the value', find: '', replace: '' }, status: 'failed', evidence: null,
  });
  const criteria = [
    criterion('a-one', 't1', ['node', 'check.js', 'a', '1'], 'src/a.js'),
    criterion('b-two', 't1', ['node', 'check.js', 'b', '2'], 'src/b.js'),
    criterion('c-loud', 't2', ['node', 'loud.js'], 'src/c.js'),
  ];
  return [
    '# Plan p1', '', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '', '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '', '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

const FILES: Record<string, string> = {
  'package.json': '{"type":"module"}\n',
  'src/a.js': 'export function a() {\n  return 1;\n}\n',
  'src/b.js': 'export function b() {\n  return 2;\n}\n',
  'src/c.js': 'export const c = 3;\n',
  // check.js <name> <value>: exits 0 when the function <name> of src/<name>.js returns <value>.
  'check.js': "const [name, want] = process.argv.slice(2);\nconst mod = await import(`./src/${name}.js`);\nprocess.exit(mod[name]() === Number(want) ? 0 : 1);\n",
  'loud.js': "for (let i = 0; i < 40; i++) console.log(`line ${i} of the failing test`);\nprocess.exit(1);\n",
  [PLAN]: planText(),
};

const PIN_A = { id: 'a-one', find: 'return 1;', replace: 'return 5;' };
const PIN_B = { id: 'b-two', find: 'return 2;', replace: 'return 6;' };
const PIN_C = { id: 'c-loud', find: 'export const c = 3;', replace: 'export const c = 4;' };

interface Ran { status: number | null; stdout: string; stderr: string }

// Runs the body with a fresh directory that holds FILES and with `pins(args)`, which runs the real entry point there with a home of its own.
async function withDir(body: (dir: string, pins: (args: string[]) => Ran, text: (rel: string) => string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-pins-'));
  try {
    const home = join(dir, 'home');
    mkdirSync(home);
    for (const [rel, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    const pins = (args: string[]): Ran => {
      const r = spawnSync(process.execPath, [CLI, 'pins', ...args], {
        cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, HOME: home, USERPROFILE: home },
      });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr };
    };
    await body(dir, pins, (rel) => readFileSync(join(dir, rel), 'utf8'));
  } finally {
    removeDir(dir);
  }
}

test('pins hold: every pin of the task is tried in the order of the plan, and no file is changed', async () => {
  await withDir(async (dir, pins, text) => {
    const reply = `Here are my pins.\n\n${json([PIN_B, PIN_C, PIN_A])}\n`;
    writeFileSync(join(dir, 'pins.json'), reply);
    const r = pins([PLAN, 't1', 'pins.json']);
    assert.equal(r.stdout, 'PASS a-one\nPASS b-two\n2 of 2 pins hold\n');
    assert.equal(r.stderr, '');
    assert.equal(r.status, 0);
    for (const rel of ['src/a.js', 'src/b.js', 'src/c.js', PLAN]) assert.equal(text(rel), FILES[rel], rel);
    assert.equal(text('pins.json'), reply);
  });
});

test('pin fails: a change that leaves the test passing and a line that is not there are FAIL lines, and the command exits 1', async () => {
  await withDir(async (dir, pins, text) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([{ ...PIN_A, replace: 'return 1; // the same value' }, PIN_B]));
    const kept = pins([PLAN, 't1', 'pins.json']);
    assert.equal(kept.stdout, 'FAIL a-one mutant: the test still passes with the change\nPASS b-two\n1 of 2 pins hold\n');
    assert.equal(kept.status, 1);
    assert.equal(text('src/a.js'), FILES['src/a.js']);

    writeFileSync(join(dir, 'pins.json'), JSON.stringify([{ ...PIN_A, find: 'return 9;' }, PIN_B]));
    const absent = pins([PLAN, 't1', 'pins.json']);
    assert.equal(absent.stdout, 'FAIL a-one mutation: find does not occur exactly once in src/a.js\nPASS b-two\n1 of 2 pins hold\n');
    assert.equal(absent.status, 1);
  });
});

test('missing pin: a criterion without a pin is a FAIL line of its own', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A]));
    const one = pins([PLAN, 't1', 'pins.json']);
    assert.equal(one.stdout, 'PASS a-one\nFAIL b-two pin: no pin for this criterion\n1 of 2 pins hold\n');
    assert.equal(one.status, 1);

    writeFileSync(join(dir, 'pins.json'), 'I have no pins yet.\n');
    const none = pins([PLAN, 't1', 'pins.json']);
    assert.equal(none.stdout, 'FAIL a-one pin: no pin for this criterion\nFAIL b-two pin: no pin for this criterion\n0 of 2 pins hold\n');
    assert.equal(none.status, 1);
  });
});

test('one line: what a failing test printed comes out on one line of at most 300 characters', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A, PIN_B, PIN_C]));
    const r = pins([PLAN, 't2', 'pins.json']);
    assert.equal(r.status, 1);
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 3, r.stdout);
    assert.deepEqual(lines.slice(1), ['0 of 1 pins hold', '']);
    const head = 'FAIL c-loud test: line 0 of the failing test line 1 of the failing test ';
    assert.ok(lines[0].startsWith(head), lines[0]);
    assert.equal(lines[0].length, 'FAIL c-loud test: '.length + 300);
  });
});

test('pins usage: wrong arguments, a file that cannot be read, a plan that does not load and an unknown task', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A, PIN_B]));
    for (const args of [[], [PLAN, 't1'], [PLAN, 't1', 'pins.json', 'more']]) {
      assert.deepEqual(pins(args), { status: 2, stdout: '', stderr: USAGE }, args.join(' '));
    }
    assert.deepEqual(pins(['plans/none.md', 't1', 'pins.json']), { status: 2, stdout: '', stderr: 'cannot read plans/none.md\n' });
    assert.deepEqual(pins([PLAN, 't1', 'none.json']), { status: 2, stdout: '', stderr: 'cannot read none.json\n' });
    assert.deepEqual(pins([PLAN, 't9', 'pins.json']), { status: 2, stdout: '', stderr: 'unknown task t9\n' });
    writeFileSync(join(dir, 'bad.md'), 'not a plan\n');
    const bad = pins(['bad.md', 't1', 'pins.json']);
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.ok(bad.stderr.startsWith('sections must be '), bad.stderr);
  });
});

test('pins summary: selfwind with no arguments lists the pins command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-pins-'));
  try {
    const r = spawnSync(process.execPath, [CLI], { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, HOME: dir, USERPROFILE: dir } });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('\n  pins <plan> <task> <pins file>: try the pins of a task, one line per pin\n'), r.stderr);
  } finally {
    removeDir(dir);
  }
});
