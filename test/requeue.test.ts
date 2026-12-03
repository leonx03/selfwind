import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readQuestions } from '../src/align.ts';
import { revertShip } from '../src/heal.ts';
import { keptGoalFile, requeue, reverts } from '../src/requeue.ts';
import { statusOf } from '../src/status.ts';

const FENCE = '```';
const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);

function sh(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function writeFile(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan in the section layout that loadPlan reads. Its checkpoint is done when `status` is done.
function planText(status: 'open' | 'done'): string {
  const done = status === 'done';
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['feature.txt'], waits: [], why: 'test' }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status, commit: done ? 'abc1234' : null, evidence: null,
  }];
  const criteria = [{
    id: 'c1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

interface Repo { root: string; main: string; cleanup: () => void }

function makeRepo(): Repo {
  const root = mkdtempSync(join(tmpdir(), 'requeue-'));
  sh(root, ['init', '-q']);
  sh(root, ['config', 'user.name', 'test']);
  sh(root, ['config', 'user.email', 'test@example.invalid']);
  sh(root, ['config', 'core.autocrlf', 'false']);
  writeFile(join(root, '.gitignore'), '.selfwind/\n');
  writeFile(join(root, 'package.json'), '{"type":"module"}\n');
  writeFile(join(root, 'plans', 'p1.md'), planText('open'));
  sh(root, ['add', '-A']);
  sh(root, ['commit', '-q', '-m', 'init']);
  const main = sh(root, ['symbolic-ref', '--short', 'HEAD']).trim();
  return { root, main, cleanup: () => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}

// A branch that adds feature.txt and a plan file with its checkpoint done, merged into main as the ship of p1.
function ship(repo: Repo): string {
  const { root, main } = repo;
  sh(root, ['checkout', '-q', '-b', 'selfwind/p1']);
  writeFile(join(root, 'feature.txt'), 'feature\n');
  writeFile(join(root, 'plans', 'p1.md'), planText('done'));
  sh(root, ['add', '-A']);
  sh(root, ['commit', '-q', '-m', 'work']);
  sh(root, ['checkout', '-q', main]);
  sh(root, ['merge', '--no-ff', '-q', '-m', 'selfwind: ship p1', '-m', 'Plan: plans/p1.md', 'selfwind/p1']);
  return sh(root, ['rev-parse', 'HEAD']).trim();
}

// The ship of p1 reverted by revertShip, with a red log of the given text on disk.
function reverted(repo: Repo, logText: string): { merge: string; log: string } {
  const merge = ship(repo);
  const rv = revertShip(repo.root, 'the suite is red twice on main', NOW);
  if ('error' in rv) throw new Error(rv.error);
  const log = `.selfwind/heal-${merge.slice(0, 7)}.log`;
  writeFile(join(repo.root, log), logText);
  return { merge, log };
}

function head(root: string): string {
  return sh(root, ['rev-parse', 'HEAD']).trim();
}

test('requeue: a reverted plan comes back as a Ready goal with what was learned', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const { merge, log } = reverted(repo, 'not ok 1 - t1 returns one\nexpected 1 got 2\n');
    writeFile(keptGoalFile(root, 'p1'), 'Make p1 return one.\n');
    const res = requeue(root, { plan: 'p1', merge, log, tests: ['t1 returns one'], now: NOW });
    assert.equal(res.state, 'requeued');
    const goal = readFileSync(join(root, 'plans', 'p1.goal.txt'), 'utf8');
    assert.ok(goal.startsWith('Make p1 return one.\n'));
    assert.ok(goal.includes('Checkpoint c1'));
    assert.ok(goal.includes('feature.txt'));
    assert.ok(goal.includes('Failing tests: t1 returns one'));
    assert.ok(goal.includes(`Reverted commit: ${merge.slice(0, 7)}`));
    assert.equal(sh(root, ['ls-tree', 'HEAD', '--', 'plans/p1.md']).trim(), '');
    assert.equal(statusOf(root).find((p) => p.id === 'p1')?.state, 'Ready');
  } finally {
    repo.cleanup();
  }
});

test('requeue: a second revert of the same goal parks with a question', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const { merge, log } = reverted(repo, 'not ok 1 - t1 returns one\n');
    sh(root, ['commit', '-q', '--allow-empty', '-m', 'Revert "selfwind: ship p1"']);
    const res = requeue(root, { plan: 'p1', merge, log, tests: ['t1 returns one'], now: NOW });
    assert.equal(reverts(root, 'p1'), 2);
    assert.equal(res.state, 'parked');
    const open = readQuestions(root, 'p1').filter((q) => q.answer === null);
    assert.equal(open.length, 1);
    assert.equal(open[0]?.id, 'reverted-twice');
    assert.equal(statusOf(root).find((p) => p.id === 'p1')?.state, 'Needs answer');
  } finally {
    repo.cleanup();
  }
});

test('requeue fallback: no kept goal gives the Goal section, and no plan file gives the not-found line', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const { merge, log } = reverted(repo, 'boom\n');
    requeue(root, { plan: 'p1', merge, log, tests: [], now: NOW });
    const goalPath = join(root, 'plans', 'p1.goal.txt');
    const first = readFileSync(goalPath, 'utf8');
    assert.ok(first.startsWith('Test goal.\n'));
    assert.ok(first.includes('Failing tests: none named'));
    assert.ok(first.trimEnd().split('\n').pop()?.startsWith('Question for the planner:'));

    rmSync(goalPath);
    const before = head(root);
    const res = requeue(root, { plan: 'p1', merge, log, tests: [], now: NOW });
    assert.equal(res.pushed, false);
    assert.equal(head(root), before);
    assert.ok(readFileSync(goalPath, 'utf8').startsWith('The original goal text was not found.'));
  } finally {
    repo.cleanup();
  }
});

test('requeue push: a push to a missing origin gives pushed false and keeps the commit', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const { merge, log } = reverted(repo, 'not ok 1 - t1 returns one\n');
    sh(root, ['config', 'remote.origin.url', join(root, 'missing-remote.git')]);
    const res = requeue(root, { plan: 'p1', merge, log, tests: ['t1 returns one'], now: NOW });
    assert.equal(res.pushed, false);
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'selfwind: requeue p1');
  } finally {
    repo.cleanup();
  }
});

test('requeue output cut: the goal holds the last 60 lines of the log, at most 4000 characters', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const lines = Array.from({ length: 100 }, (_, i) => `line-${i + 1}`).join('\n') + '\n';
    const { merge, log } = reverted(repo, lines);
    requeue(root, { plan: 'p1', merge, log, tests: ['t1 returns one'], now: NOW });
    const goal = readFileSync(join(root, 'plans', 'p1.goal.txt'), 'utf8').split('\n');
    assert.ok(goal.includes('  line-41'));
    assert.ok(goal.includes('  line-100'));
    assert.ok(!goal.includes('  line-40'));

    const longLog = 'x'.repeat(9000) + '\n';
    writeFile(join(root, log), longLog);
    requeue(root, { plan: 'p1', merge, log, tests: ['t1 returns one'], now: NOW });
    const runs = readFileSync(join(root, 'plans', 'p1.goal.txt'), 'utf8').match(/x+/g) ?? [];
    assert.equal(Math.max(...runs.map((r) => r.length)), 4000);
    assert.equal(existsSync(join(root, log)), true);
  } finally {
    repo.cleanup();
  }
});
