import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawn, spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATES, factsOf, factsOfAsync, statusOf } from '../src/status.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import type { Held } from '../src/endpoint.ts';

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

// The environment of a child that runs the real entry point with a home of its own.
function envFor(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

function scratch(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function drop(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

function runSync(args: string[], cwd: string, home: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// Starts the real entry point with spawn and waits for its close event.
function runAsync(args: string[], cwd: string, home: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, env: envFor(home), timeout: 30_000 });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (c: string) => { stdout += c; });
  child.stderr.on('data', (c: string) => { stderr += c; });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('status all: the overview of a home with one repo', () => {
  withRepo((dir) => {
    fourPlans(dir);
    const branch = git(dir, ['symbolic-ref', '--short', 'HEAD']);
    const home = scratch('status-home-');
    const other = scratch('status-other-');
    try {
      writeRepos([{ path: dir, branch }], home);
      const r = runSync(['status', '--all'], other, home);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, [
        'daemon: not running',
        'builder: idle',
        '',
        `${dir}  ${branch}`,
        '  Needs answer p-asked',
        '    q1: Which one?',
        '      recommendation: A',
        `      answer in ${dir}: selfwind answer p-asked q1 <text> | --accept`,
        '  Building     p-building',
        '  Ready        p-ready',
        '',
      ].join('\n'));
    } finally {
      drop(home);
      drop(other);
    }
  });
});

test('status all no repos: a home with no list says how to add a repo', () => {
  const home = scratch('status-home-');
  const other = scratch('status-other-');
  try {
    const r = runSync(['status', '--all'], other, home);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'daemon: not running\nbuilder: idle\n\nno repos on the list: add one with selfwind repos add\n');
  } finally {
    drop(home);
    drop(other);
  }
});

test('status all with a daemon and a builder: both are named', async () => {
  const home = scratch('status-home-');
  const other = scratch('status-other-');
  const daemon = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1' });
  const worker = await claim(endpointName(home, 'worker'), { info: () => 'C:\\r p1 pid 2' });
  try {
    assert.notEqual(daemon, null);
    assert.notEqual(worker, null);
    const r = await runAsync(['status', '--all'], other, home);
    assert.equal(r.code, 0, r.stderr);
    const lines = r.stdout.split('\n');
    assert.equal(lines[0], 'daemon: running, pid 1');
    assert.equal(lines[1], 'builder: building, C:\\r p1 pid 2');
  } finally {
    await worker?.close();
    await daemon?.close();
    drop(home);
    drop(other);
  }
});

test('status all list fails: a list that cannot be read is an error', () => {
  const home = scratch('status-home-');
  const other = scratch('status-other-');
  try {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(reposFile(home), '{');
    const r = runSync(['status', '--all'], other, home);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('cannot read '), r.stderr);
    assert.equal(r.stdout, '');
  } finally {
    drop(home);
    drop(other);
  }
});

test('status usage: an argument it does not know', () => {
  const home = scratch('status-home-');
  const other = scratch('status-other-');
  try {
    for (const args of [['status', '--all', 'x'], ['status', '--every'], ['status', 'x', '--all']]) {
      const r = runSync(args, other, home);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes('usage: selfwind status [--all]'), r.stderr);
    }
  } finally {
    drop(home);
    drop(other);
  }
});

test('status alone is as before: no home is read and nobody is knocked on', async () => {
  const home = scratch('status-home-');
  const repo = makeRepo();
  let knocks = 0;
  const daemon = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1', onKnock: () => { knocks += 1; } });
  try {
    assert.notEqual(daemon, null);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(reposFile(home), '{');
    fourPlans(repo);
    const r = await runAsync(['status'], repo, home);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(knocks, 0);
    assert.equal(r.stdout, [
      'Needs answer p-asked',
      '  q1: Which one?',
      '    recommendation: A',
      'Building     p-building',
      'Ready        p-ready',
      'Shipped      p-shipped',
      '',
    ].join('\n'));
  } finally {
    await daemon?.close();
    drop(home);
    drop(repo);
  }
});

test('selfwind with no arguments lists the new summary of status', () => {
  const home = scratch('status-home-');
  const other = scratch('status-other-');
  try {
    const r = runSync([], other, home);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('status [--all]: show the plans of this repo in their four states, or with --all what is open in every repo on the list'), r.stderr);
  } finally {
    drop(home);
    drop(other);
  }
});

test('priority status: selfwind status lists the high bug first and prints the bug mark and the priority', () => {
  const dir = makeRepo();
  const home = scratch('selfwind-priority-home-');
  try {
    const ids: string[] = [];
    for (const g of ['Add a feature.', 'Bug: run returns two. Priority: high.', 'Bug: run prints nothing.']) {
      const r = runSync(['start', g], dir, home);
      assert.equal(r.status, 0, r.stderr);
      const first = r.stdout.split('\n')[0];
      assert.ok(first.startsWith('plan '), r.stdout);
      ids.push(first.slice('plan '.length));
    }
    const [feature, high, bug] = ids;
    const s = runSync(['status'], dir, home);
    assert.equal(s.status, 0, s.stderr);
    assert.equal(s.stdout, [
      `${'Ready'.padEnd(12)} ${high} [bug, high] (no plan yet)`,
      `${'Ready'.padEnd(12)} ${feature} (no plan yet)`,
      `${'Ready'.padEnd(12)} ${bug} [bug] (no plan yet)`,
    ].join('\n') + '\n');
    assert.equal(readFileSync(join(dir, 'plans', `${high}.priority`), 'utf8'), 'high\n');
  } finally {
    drop(home);
    drop(dir);
  }
});

test('status few git', () => withRepo((dir) => {
  const head = git(dir, ['rev-parse', 'HEAD']);
  const files: Record<string, string> = {};
  for (let i = 0; i < 50; i += 1) files[`shipped-${String(i).padStart(2, '0')}.md`] = planText(true, head);
  files['short-shipped.md'] = planText(true, head.slice(0, 7));
  for (let i = 0; i < 5; i += 1) files[`building-${i}.md`] = planText(false);
  for (let i = 0; i < 4; i += 1) files[`ready-${i}.md`] = planText(false);
  writePlans(dir, files);
  for (let i = 0; i < 5; i += 1) git(dir, ['branch', `selfwind/building-${i}`]);

  const spy = mock.method(childProcess, 'spawnSync');
  syncBuiltinESMExports();
  let plans: ReturnType<typeof statusOf> = [];
  let calls = 0;
  try {
    const before = spy.mock.callCount();
    plans = statusOf(dir);
    calls = spy.mock.callCount() - before;
  } finally {
    spy.mock.restore();
    syncBuiltinESMExports();
  }
  assert.ok(calls <= 2, `statusOf made ${calls} synchronous child processes`);
  assert.equal(plans.length, 60);
  assert.equal(plans.filter((p) => p.state === 'Shipped').length, 51);
  assert.equal(plans.filter((p) => p.state === 'Building').length, 5);
  assert.equal(plans.filter((p) => p.state === 'Ready').length, 4);
}));

test('status short hash', () => withDir((dir) => {
  const h1 = `abcd1${'2'.repeat(35)}`;
  const h2 = `abcd2${'3'.repeat(35)}`;
  const h3 = `ffff0${'4'.repeat(35)}`;
  writePlans(dir, {
    'p-five.md': planText(true, h1.slice(0, 5)),
    'p-four.md': planText(true, h1.slice(0, 4)),
    'p-six.md': planText(true, '000000'),
    'p-plus.md': planText(true, `${h1}0`),
    'p-upper.md': planText(true, h3.toUpperCase()),
  });
  const facts = { branches: new Set<string>(), history: new Set([h1, h2, h3]) };
  const state = (id: string) => statusOf(dir, facts).find((p) => p.id === id)?.state;
  assert.equal(state('p-five'), 'Shipped');
  assert.equal(state('p-four'), 'Ready');
  assert.equal(state('p-six'), 'Ready');
  assert.equal(state('p-plus'), 'Ready');
  assert.equal(state('p-upper'), 'Shipped');
}));

test('status facts empty', async () => {
  withDir((dir) => {
    assert.deepEqual(factsOf(dir), { branches: new Set(), history: new Set() });
  });
  await withDirAsync(async (dir) => {
    assert.deepEqual(await factsOfAsync(dir), { branches: new Set(), history: new Set() });
  });
  const fresh = mkdtempSync(join(tmpdir(), 'status-fresh-'));
  try {
    git(fresh, ['init', '-q']);
    assert.deepEqual(factsOf(fresh), { branches: new Set(), history: new Set() });
    assert.deepEqual(await factsOfAsync(fresh), { branches: new Set(), history: new Set() });
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
  withRepo((dir) => {
    git(dir, ['branch', 'selfwind/x']);
    const head = git(dir, ['rev-parse', 'HEAD']);
    const expected = { branches: new Set(['refs/heads/selfwind/x']), history: new Set([head]) };
    assert.deepEqual(factsOf(dir), expected);
  });
  await withRepoAsync(async (dir) => {
    git(dir, ['branch', 'selfwind/x']);
    const head = git(dir, ['rev-parse', 'HEAD']);
    assert.deepEqual(await factsOfAsync(dir), { branches: new Set(['refs/heads/selfwind/x']), history: new Set([head]) });
  });
});

async function withDirAsync(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'status-plain-'));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function withRepoAsync(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = makeRepo();
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('ticket reply status: a plan with replies ends its line with the count and the replies not read yet, and a broken replies file says so', () => {
  withRepo((dir) => {
    writePlans(dir, {
      'r-two.goal.txt': 'Do it.\n',
      'r-two.replies.json': JSON.stringify([{ text: 'a', at: 1, used_at: 2 }, { text: 'b', at: 3 }]),
      'r-none.goal.txt': 'Do it.\n',
      'r-bad.goal.txt': 'Do it.\n',
      'r-bad.replies.json': '{',
    });
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes('Ready        r-two (no plan yet) · 2 replies, 1 not read yet'), r.stdout);
    assert.ok(lines.includes('Ready        r-none (no plan yet)'), r.stdout);
    assert.ok(
      lines.includes('Ready        r-bad (no plan yet) · replies do not read: cannot read plans/r-bad.replies.json: replies file is not JSON'),
      r.stdout,
    );
  });
});

const CLOSED_COMMIT = '0123abc' + '1'.repeat(33);

function closedText(): string {
  return JSON.stringify({ at: 3, plan: 'g', test: 't', newest: 1, commit: CLOSED_COMMIT, commit_at: 2 });
}

test('closed goal listed: a plan id whose only file is its closed file is on the list', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.closed.json': closedText() });
    assert.deepEqual(statusOf(dir).map((p) => p.id), ['g']);
  });
});

test('closed goal shipped: a closed goal with an answered question is Shipped with a note that names the commit', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.closed.json': closedText(), 'g.questions.json': questionsText(true) });
    const s = stateOf(dir, 'g');
    assert.equal(s.state, 'Shipped');
    assert.equal(s.note, 'closed: fixed by 0123abc');
    assert.deepEqual(s.questions, []);
  });
});

test('closed goal open: a closed goal with an open question needs an answer', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.closed.json': closedText(), 'g.questions.json': questionsText(false) });
    assert.equal(stateOf(dir, 'g').state, 'Needs answer');
  });
});

test('closed goal broken: a closed file that does not read is Shipped with the note closed', () => {
  withRepo((dir) => {
    writePlans(dir, { 'g.closed.json': 'not json' });
    const s = stateOf(dir, 'g');
    assert.equal(s.state, 'Shipped');
    assert.equal(s.note, 'closed');
  });
});
