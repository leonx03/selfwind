import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { claim, endpointName } from '../src/endpoint.ts';
import { gather, overviewLines, viewRepo } from '../src/overview.ts';
import type { Overview } from '../src/overview.ts';
import { reposFile, writeRepos } from '../src/repos.ts';

function git(dir: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', shell: false, timeout: 30000 });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'overview-'));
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

// A plan with one checkpoint, one task and one criterion. A done plan carries its commit.
function planText(done: boolean, commit: string | null = null): string {
  const checkpoint = {
    id: 'c1', title: 'Only', delivers: 'one thing', use: ['node', '--version'],
    status: done ? 'done' : 'open', commit: done ? commit : null, evidence: done ? 'the suite is green' : null,
  };
  const criterion = {
    id: 'c-one', task: 't1', claim: 'it works.',
    test: ['node', '--test', '--test-name-pattern', 'one', 'test/one.test.ts'],
    mutation: { file: 'src/one.ts', intent: 'Break it.', find: 'return 1;', replace: 'return 0;' },
    status: done ? 'passed' : 'failed', evidence: done ? 'the test passed' : null,
  };
  const task = { id: 't1', checkpoint: 'c1', title: 'One', owns: ['src/one.ts'], waits: [], why: '' };
  const block = (value: unknown) => ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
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

function currentBranch(dir: string): string {
  return git(dir, ['symbolic-ref', '--short', 'HEAD']);
}

function freshHome(): string {
  return mkdtempSync(join(tmpdir(), 'overview-home-'));
}

const NONE: Overview = { daemon: null, builder: null, repos: [] };

test('lines top: the daemon and the builder each have three forms', () => {
  const top = (daemon: string | null, builder: string | null) =>
    overviewLines({ daemon, builder, repos: [] }).slice(0, 2);
  assert.deepEqual(top(null, null), ['daemon: not running', 'builder: idle']);
  assert.deepEqual(top('', ''), ['daemon: running', 'builder: building']);
  assert.deepEqual(top('pid 12', 'C:\\r p1 pid 34'), ['daemon: running, pid 12', 'builder: building, C:\\r p1 pid 34']);
});

test('lines no repos: an empty list says how to add one', () => {
  assert.deepEqual(overviewLines(NONE), [
    'daemon: not running',
    'builder: idle',
    '',
    'no repos on the list: add one with selfwind repos add',
  ]);
});

test('lines repo: a repo with nothing open, and a plan with and without a note', () => {
  const base = { repo: { path: 'C:\\x', branch: 'master' }, branch: 'master', error: null };
  const empty: Overview = { daemon: null, builder: null, repos: [{ ...base, plans: [] }] };
  assert.deepEqual(overviewLines(empty).slice(2), ['', 'C:\\x  master', '  nothing open']);
  const plans: Overview = {
    daemon: null,
    builder: null,
    repos: [{
      ...base,
      plans: [
        { id: '0003-c', state: 'Ready', note: 'no plan yet', questions: [] },
        { id: '0004-d', state: 'Building', note: '', questions: [] },
      ],
    }],
  };
  assert.deepEqual(overviewLines(plans).slice(2), [
    '',
    'C:\\x  master',
    '  Ready        0003-c (no plan yet)',
    '  Building     0004-d',
  ]);
});

test('lines answer: an open question shows its words, the advice and the command with the repo', () => {
  const o: Overview = {
    daemon: null,
    builder: null,
    repos: [{
      repo: { path: 'C:\\x', branch: 'master' },
      branch: 'master',
      error: null,
      plans: [{
        id: '0002-b', state: 'Needs answer', note: '',
        questions: [{ id: 'park-c1', question: 'Which one?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null }],
      }],
    }],
  };
  assert.deepEqual(overviewLines(o).slice(2), [
    '',
    'C:\\x  master',
    '  Needs answer 0002-b',
    '    park-c1: Which one?',
    '      recommendation: A',
    '      answer in C:\\x: selfwind answer 0002-b park-c1 <text> | --accept',
  ]);
});

test('lines skip: a repo on another branch says that the daemon skips it, and still shows its plans', () => {
  const o: Overview = {
    daemon: null,
    builder: null,
    repos: [{
      repo: { path: 'C:\\x', branch: 'release' },
      branch: 'main',
      error: null,
      plans: [{ id: '0005-e', state: 'Ready', note: '', questions: [] }],
    }],
  };
  assert.deepEqual(overviewLines(o).slice(2), [
    '',
    'C:\\x  release',
    '  on main, ships to release: the daemon skips this repo',
    '  Ready        0005-e',
  ]);
});

test('lines error: a repo that cannot be read shows the error and nothing more', () => {
  const o: Overview = {
    daemon: null,
    builder: null,
    repos: [{ repo: { path: 'C:\\x', branch: 'master' }, branch: null, error: 'not a git repository: C:\\x', plans: [] }],
  };
  assert.deepEqual(overviewLines(o).slice(2), [
    '',
    'C:\\x  master',
    '  cannot read: not a git repository: C:\\x',
  ]);
});

test('lines order: the repos come in the order of the list, each after an empty line', () => {
  const view = (path: string) => ({ repo: { path, branch: 'master' }, branch: 'master', error: null, plans: [] });
  const o: Overview = { daemon: null, builder: null, repos: [view('C:\\a'), view('C:\\b')] };
  assert.deepEqual(overviewLines(o).slice(2), [
    '', 'C:\\a  master', '  nothing open',
    '', 'C:\\b  master', '  nothing open',
  ]);
});

test('view: a repo shows its branch and its plans that are not shipped', () => {
  const dir = makeRepo();
  try {
    fourPlans(dir);
    const v = viewRepo({ path: dir, branch: currentBranch(dir) });
    assert.equal(v.branch, currentBranch(dir));
    assert.equal(v.error, null);
    assert.deepEqual(v.plans.map((p) => p.id), ['p-asked', 'p-building', 'p-ready']);
    assert.deepEqual(v.plans[0].questions.map((q) => q.id), ['q1']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('view gone: a directory that does not exist has an error and no plans', () => {
  const dir = join(tmpdir(), `overview-gone-${process.pid}-${Date.now()}`);
  const v = viewRepo({ path: dir, branch: 'master' });
  assert.ok(v.error !== null && v.error.startsWith('not a git repository: '));
  assert.equal(v.branch, null);
  assert.deepEqual(v.plans, []);
});

test('view detached: a repo with no branch checked out has an error and no plans', () => {
  const dir = makeRepo();
  try {
    git(dir, ['checkout', '-q', '--detach']);
    const v = viewRepo({ path: dir, branch: 'master' });
    assert.ok(v.error !== null && v.error.startsWith('no branch is checked out in '));
    assert.deepEqual(v.plans, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('view unreadable: a repo whose plans cannot be read has that error', () => {
  const dir = makeRepo();
  try {
    writeFileSync(join(dir, 'plans'), 'not a directory\n');
    const v = viewRepo({ path: dir, branch: currentBranch(dir) });
    assert.notEqual(v.error, null);
    assert.equal(v.branch, currentBranch(dir));
    assert.deepEqual(v.plans, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('gather: the daemon, the builder and the repos of a home', async () => {
  const home = freshHome();
  const a = makeRepo();
  const b = makeRepo();
  let knocks = 0;
  const daemon = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1', onKnock: () => { knocks += 1; } });
  const builder = await claim(endpointName(home, 'worker'), { info: () => 'C:\\r p1 pid 2' });
  try {
    assert.ok(daemon !== null && builder !== null);
    writeRepos([{ path: a, branch: currentBranch(a) }, { path: b, branch: currentBranch(b) }], home);
    const o = await gather(home);
    assert.equal(o.daemon, 'pid 1');
    assert.equal(o.builder, 'C:\\r p1 pid 2');
    assert.deepEqual(o.repos.map((v) => v.repo.path), [a, b]);
    assert.equal(knocks, 1);
  } finally {
    await daemon?.close();
    await builder?.close();
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('gather nobody: without a daemon and without a builder both are null', async () => {
  const home = freshHome();
  try {
    const o = await gather(home);
    assert.equal(o.daemon, null);
    assert.equal(o.builder, null);
    assert.deepEqual(o.repos, []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('gather list fails: a list that cannot be read throws and knocks on nobody', async () => {
  const home = freshHome();
  let knocks = 0;
  const daemon = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1', onKnock: () => { knocks += 1; } });
  try {
    mkdirSync(dirname(reposFile(home)), { recursive: true });
    writeFileSync(reposFile(home), '{');
    await assert.rejects(gather(home), (e: Error) => e.message.startsWith('cannot read '));
    assert.equal(knocks, 0);
  } finally {
    await daemon?.close();
    rmSync(home, { recursive: true, force: true });
  }
});
