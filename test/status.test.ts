import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATES, statusOf } from '../src/status.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const ZEROS = '0'.repeat(40);

function git(dir: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', shell: false });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function block(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
}

// A plan with one checkpoint, one task and one criterion. A done plan carries its commit.
function planText(done: boolean, commit: string | null = null, criterionTask = 't1'): string {
  const checkpoint = {
    id: 'c1', title: 'Only', delivers: 'one thing', use: ['node', '--version'],
    status: done ? 'done' : 'open', commit: done ? commit : null, evidence: done ? 'the suite is green' : null,
  };
  const criterion = {
    id: 'c-one', task: criterionTask, claim: 'it works.',
    test: ['node', '--test', '--test-name-pattern', 'one', 'test/one.test.ts'],
    mutation: { file: 'src/one.ts', intent: 'Break it.', find: 'return 1;', replace: 'return 0;' },
    status: done ? 'passed' : 'failed', evidence: done ? 'the test passed' : null,
  };
  const task = { id: 't1', checkpoint: 'c1', title: 'One', owns: ['src/one.ts'], waits: [], why: '' };
  return [
    '# Plan', '',
    '## Goal', '', 'Do one thing.', '',
    '## Read first', '', 'The one module.', '',
    '## Tasks', '', '### t1', '', 'Write `src/one.ts`.', '',
    block([task]), '',
    '## Checkpoints', '', block([checkpoint]), '',
    '## How it runs', '', 'One builder.', '',
    '## The proof', '', block([criterion]), '',
    '## Review and hand over', '', 'Review once.', '',
  ].join('\n');
}

function questionsText(answered: boolean): string {
  return JSON.stringify([{
    id: 'q1', question: 'Which one?', recommendation: 'A',
    answer: answered ? 'B' : null, asked_at: 1, answered_at: answered ? 2 : null,
  }]);
}

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'status-'));
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.name', 'test']);
  git(dir, ['config', 'user.email', 'test@example.invalid']);
  git(dir, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(dir, '.gitignore'), '.selfwind/\n');
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'first']);
  return dir;
}

function writePlans(dir: string, files: Record<string, string>): void {
  mkdirSync(join(dir, 'plans'), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'plans', name), text);
}

function withRepo(fn: (dir: string) => void): void {
  const dir = makeRepo();
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function withDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'status-plain-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The four-plan repo: one plan in each state.
function fourPlans(dir: string): void {
  const head = git(dir, ['rev-parse', 'HEAD']);
  writePlans(dir, {
    'p-ready.md': planText(false),
    'p-building.md': planText(false),
    'p-asked.md': planText(false),
    'p-asked.questions.json': questionsText(false),
    'p-shipped.md': planText(true, head),
  });
  git(dir, ['branch', 'selfwind/p-building']);
  git(dir, ['branch', 'selfwind/p-asked']);
}

function stateOf(dir: string, id: string) {
  const found = statusOf(dir).filter((p) => p.id === id);
  assert.equal(found.length, 1);
  return found[0];
}

test('four states: every plan is in exactly one of the four', () => {
  withRepo((dir) => {
    fourPlans(dir);
    const all = statusOf(dir);
    assert.deepEqual(all.map((p) => p.id), ['p-asked', 'p-building', 'p-ready', 'p-shipped']);
    assert.deepEqual(all.map((p) => p.state), ['Needs answer', 'Building', 'Ready', 'Shipped']);
    assert.deepEqual(all[0].questions.map((q) => q.id), ['q1']);
    assert.equal(all[0].questions[0].question, 'Which one?');
    for (const p of all.slice(1)) assert.deepEqual(p.questions, []);
    assert.deepEqual([...STATES], ['Ready', 'Building', 'Needs answer', 'Shipped']);
  });
});

test('an open question comes first, and an answer returns the plan to Shipped', () => {
  withRepo((dir) => {
    const head = git(dir, ['rev-parse', 'HEAD']);
    writePlans(dir, { 'q.md': planText(true, head), 'q.questions.json': questionsText(false) });
    const open = stateOf(dir, 'q');
    assert.equal(open.state, 'Needs answer');
    assert.equal(open.questions.length, 1);
    writePlans(dir, { 'q.questions.json': questionsText(true) });
    const answered = stateOf(dir, 'q');
    assert.equal(answered.state, 'Shipped');
    assert.deepEqual(answered.questions, []);
  });
});

test('a done plan is not Shipped without its commit in the history', () => {
  withRepo((dir) => {
    writePlans(dir, { 'z.md': planText(true, ZEROS) });
    assert.equal(stateOf(dir, 'z').state, 'Ready');
    git(dir, ['branch', 'selfwind/z']);
    assert.equal(stateOf(dir, 'z').state, 'Building');
  });
  withRepo((dir) => {
    const first = git(dir, ['symbolic-ref', '--short', 'HEAD']);
    git(dir, ['checkout', '-q', '-b', 'other']);
    writeFileSync(join(dir, 'other.txt'), 'x\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'other']);
    const otherCommit = git(dir, ['rev-parse', 'HEAD']);
    git(dir, ['checkout', '-q', first]);
    writePlans(dir, { 'o.md': planText(true, otherCommit) });
    const s = stateOf(dir, 'o');
    assert.notEqual(s.state, 'Shipped');
    assert.equal(s.state, 'Ready');
  });
});

test('a goal that is being aligned is a plan on the board', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.goal.txt': 'Build the thing.\n' });
    const g = stateOf(dir, 'g');
    assert.equal(g.state, 'Ready');
    assert.equal(g.note, 'no plan yet');
    writePlans(dir, { 'h.questions.json': questionsText(false) });
    const h = stateOf(dir, 'h');
    assert.equal(h.state, 'Needs answer');
    assert.equal(h.note, 'no plan yet');
    assert.equal(h.questions.length, 1);
  });
});

test('a questions file with errors is Needs answer with no questions', () => {
  withRepo((dir) => {
    writePlans(dir, { 'e.questions.json': '{}' });
    const e = stateOf(dir, 'e');
    assert.equal(e.state, 'Needs answer');
    assert.deepEqual(e.questions, []);
    assert.ok(e.note.startsWith('cannot read the questions: '), e.note);
  });
});

test('a plan that check rejects, or that is no plan, is Ready with a check note', () => {
  withRepo((dir) => {
    writePlans(dir, { 'bad.md': planText(false, null, 'nope') });
    const bad = stateOf(dir, 'bad');
    assert.equal(bad.state, 'Ready');
    assert.ok(bad.note.startsWith('check fails: '), bad.note);
    writePlans(dir, { 'junk.md': 'not a plan\n' });
    const junk = stateOf(dir, 'junk');
    assert.equal(junk.state, 'Ready');
    assert.ok(junk.note.startsWith('check fails: '), junk.note);
  });
});

test('file names: other names are ignored, a plan comes once, ids are sorted', () => {
  withRepo((dir) => {
    writePlans(dir, {
      'README.md': planText(false),
      'notes.txt': 'x',
      'Bad Name.md': planText(false),
      'b.md': planText(false),
      'b.questions.json': questionsText(false),
      'b.goal.txt': 'goal\n',
      'a.goal.txt': 'goal\n',
    });
    assert.deepEqual(statusOf(dir).map((p) => p.id), ['a', 'b']);
    assert.equal(stateOf(dir, 'b').state, 'Needs answer');
  });
});

test('no plans directory gives an empty list, and a directory that is no repo gives Ready', () => {
  withRepo((dir) => {
    assert.deepEqual(statusOf(dir), []);
  });
  withDir((dir) => {
    writePlans(dir, { 'p.md': planText(false) });
    const p = stateOf(dir, 'p');
    assert.equal(p.state, 'Ready');
    assert.equal(p.note, '');
  });
});

test('the command prints every plan with its questions and exits 0', () => {
  withRepo((dir) => {
    fourPlans(dir);
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes('Needs answer p-asked'), r.stdout);
    assert.ok(lines.includes('  q1: Which one?'), r.stdout);
    assert.ok(lines.includes('    recommendation: A'), r.stdout);
    assert.ok(lines.includes('Building     p-building'), r.stdout);
    assert.ok(lines.includes('Ready        p-ready'), r.stdout);
    assert.ok(lines.includes('Shipped      p-shipped'), r.stdout);
  });
});

test('the command shows a note in brackets, prints no plans, and rejects an argument', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.goal.txt': 'goal\n' });
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.split('\n').includes('Ready        g (no plan yet)'), r.stdout);
  });
  withRepo((dir) => {
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'no plans\n');
  });
  withRepo((dir) => {
    const r = spawnSync(process.execPath, [CLI, 'status', 'extra'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('usage: selfwind status'), r.stderr);
  });
});

// A plan with one checkpoint per spec, each with its own task and criterion.
function planCheckpoints(specs: { done: boolean; commit: string | null }[]): string {
  const checkpoints = specs.map((s, i) => ({
    id: `c${i + 1}`, title: `Step ${i + 1}`, delivers: 'a step', use: ['node', '--version'],
    status: s.done ? 'done' : 'open', commit: s.done ? s.commit : null, evidence: s.done ? 'green' : null,
  }));
  const tasks = specs.map((_, i) => ({ id: `t${i + 1}`, checkpoint: `c${i + 1}`, title: `Task ${i + 1}`, owns: [`src/t${i + 1}.ts`], waits: [], why: '' }));
  const criteria = specs.map((s, i) => ({
    id: `c-${i + 1}`, task: `t${i + 1}`, claim: 'it works.',
    test: ['node', '--test', '--test-name-pattern', 'one', `test/t${i + 1}.test.ts`],
    mutation: { file: `src/t${i + 1}.ts`, intent: 'Break it.', find: 'return 1;', replace: 'return 0;' },
    status: s.done ? 'passed' : 'failed', evidence: s.done ? 'passed' : null,
  }));
  return [
    '# Plan', '',
    '## Goal', '', 'Do two things.', '',
    '## Read first', '', 'The modules.', '',
    '## Tasks', '', '### t1', '', 'One.', '', '### t2', '', 'Two.', '',
    block(tasks), '',
    '## Checkpoints', '', block(checkpoints), '',
    '## How it runs', '', 'One builder per task.', '',
    '## The proof', '', block(criteria), '',
    '## Review and hand over', '', 'Review once.', '',
  ].join('\n');
}

test('shipped needs every checkpoint done and in the history', () => {
  withRepo((dir) => {
    const head = git(dir, ['rev-parse', 'HEAD']);
    writePlans(dir, { 'both.md': planCheckpoints([{ done: true, commit: head }, { done: true, commit: head }]) });
    assert.equal(stateOf(dir, 'both').state, 'Shipped');
    writePlans(dir, { 'open2.md': planCheckpoints([{ done: true, commit: head }, { done: false, commit: null }]) });
    assert.equal(stateOf(dir, 'open2').state, 'Ready');
    writePlans(dir, { 'zero2.md': planCheckpoints([{ done: true, commit: head }, { done: true, commit: ZEROS }]) });
    assert.equal(stateOf(dir, 'zero2').state, 'Ready');
  });
});

test('questions keep the open ones in file order, and the command prints them in that order', () => {
  withRepo((dir) => {
    const qs = [
      { id: 'q3', question: 'Third?', recommendation: 'D', answer: null, asked_at: 1, answered_at: null },
      { id: 'q2', question: 'Second?', recommendation: 'B', answer: 'C', asked_at: 1, answered_at: 2 },
      { id: 'q1', question: 'First?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null },
    ];
    writePlans(dir, { 'h.questions.json': JSON.stringify(qs) });
    assert.deepEqual(stateOf(dir, 'h').questions.map((q) => q.id), ['q3', 'q1']);
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n');
    const i3 = lines.indexOf('  q3: Third?');
    const i1 = lines.indexOf('  q1: First?');
    assert.ok(i3 >= 0 && i1 > i3, r.stdout);
    assert.equal(lines[i3 + 1], '    recommendation: D');
    assert.equal(lines[i1 + 1], '    recommendation: A');
    assert.equal(lines.includes('  q2: Second?'), false);
  });
});

test('a read that throws makes the command exit 1 with the message on stderr', () => {
  withRepo((dir) => {
    writeFileSync(join(dir, 'plans'), 'not a directory\n');
    assert.throws(() => statusOf(dir));
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.notEqual(r.stderr.trim(), '');
  });
});
