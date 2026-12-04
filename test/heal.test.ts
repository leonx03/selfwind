import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { heal, lastShip, release, revertShip } from '../src/heal.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import { loadPlan } from '../src/plan.ts';

const FENCE = '```';
const RED = [process.execPath, '-e', "console.log('boom'); process.exit(require('node:fs').existsSync('feature.txt') ? 1 : 0)"];
const GREEN = [process.execPath, '-e', 'process.exit(0)'];
const ALWAYS_RED = [process.execPath, '-e', 'console.log("nope"); process.exit(1)'];
const FAIL = [process.execPath, '-e', 'process.exit(1)'];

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

// A plan with one checkpoint, open or done, in the section layout that loadPlan reads.
function planText(status: 'open' | 'done'): string {
  const done = status === 'done';
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test' }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status, commit: done ? 'abc1234' : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: 'c1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: done ? 'return 1;' : '', replace: done ? 'return 2;' : '' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

interface Repo { root: string; main: string; cleanup: () => void }

function makeRepo(status: 'open' | 'done' = 'open'): Repo {
  const root = mkdtempSync(join(tmpdir(), 'heal-'));
  sh(root, ['init', '-q']);
  sh(root, ['config', 'user.name', 'test']);
  sh(root, ['config', 'user.email', 'test@example.invalid']);
  sh(root, ['config', 'core.autocrlf', 'false']);
  writeFile(join(root, '.gitignore'), '.selfwind/\n');
  writeFile(join(root, 'package.json'), '{"type":"module"}\n');
  writeFile(join(root, 'plans', 'p1.md'), planText(status));
  sh(root, ['add', '-A']);
  sh(root, ['commit', '-q', '-m', 'init']);
  const main = sh(root, ['symbolic-ref', '--short', 'HEAD']).trim();
  return { root, main, cleanup: () => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}

// A branch that adds feature.txt and a plan file with its checkpoint done, merged into main by hand.
function ship(repo: Repo, message: string[] = ['-m', 'selfwind: ship p1', '-m', 'Plan: plans/p1.md']): string {
  const { root, main } = repo;
  sh(root, ['checkout', '-q', '-b', 'selfwind/p1']);
  writeFile(join(root, 'feature.txt'), 'feature\n');
  writeFile(join(root, 'plans', 'p1.md'), planText('done'));
  sh(root, ['add', '-A']);
  sh(root, ['commit', '-q', '-m', 'work']);
  sh(root, ['checkout', '-q', main]);
  sh(root, ['merge', '--no-ff', '-q', ...message, 'selfwind/p1']);
  return sh(root, ['rev-parse', 'HEAD']).trim();
}

function head(root: string): string {
  return sh(root, ['rev-parse', 'HEAD']).trim();
}

function cfg(over: Partial<Config> = {}): Config {
  return { ...defaults(), suite: RED, deadlines: { ...defaults().deadlines, suite: 60000 }, ...over } as Config;
}

function outFile(): string {
  return join(tmpdir(), `heal-out-${process.pid}-${Math.random().toString(36).slice(2)}.txt`);
}

function writeTo(path: string, text: string): string[] {
  return [process.execPath, '-e', "require('node:fs').writeFileSync(process.argv[1], process.argv[2])", path, text];
}

function planOnMain(root: string): ReturnType<typeof loadPlan> {
  return loadPlan(readFileSync(join(root, 'plans', 'p1.md'), 'utf8'));
}

test('revert: a red main reverts its last merge and puts the plan back to Ready', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const res = await heal({ root, config: cfg() });
    assert.ok(res.state === 'reverted');
    assert.equal(res.merge, merge);
    assert.equal(res.plan, 'p1');
    assert.equal(res.pushed, false);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
    assert.equal(sh(root, ['branch', '--list', 'selfwind/p1']).trim(), '');
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'selfwind: reopen p1');
    assert.equal(sh(root, ['log', '-1', '--skip=1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
    const plan = planOnMain(root);
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.plan?.checkpoints[0]?.status, 'open');
    assert.ok(plan.plan?.checkpoints[0]?.evidence?.includes(`reverted ${merge.slice(0, 7)}`));
    const again = await heal({ root, config: cfg() });
    assert.equal(again.state, 'green');
  } finally {
    repo.cleanup();
  }
});

test('revert: a merge already reverted is not reverted twice', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const config = cfg({ suite: ALWAYS_RED });
    const first = await heal({ root, config });
    assert.equal(first.state, 'reverted');
    const after = head(root);
    const second = await heal({ root, config });
    assert.deepEqual(second.state, 'red');
    assert.ok(second.state === 'red' && second.detail === 'no ship to revert');
    assert.equal(head(root), after);
  } finally {
    repo.cleanup();
  }
});

test('revert: the plan worktree and its branch are removed', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    sh(root, ['worktree', 'add', '-q', '.selfwind/work/p1', 'selfwind/p1']);
    const res = await heal({ root, config: cfg() });
    assert.equal(res.state, 'reverted');
    assert.equal(existsSync(join(root, '.selfwind', 'work', 'p1')), false);
    assert.equal(sh(root, ['branch', '--list', 'selfwind/p1']).trim(), '');
  } finally {
    repo.cleanup();
  }
});

test('revert: a ship without a Plan line is reverted with no reopen commit', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo, ['-m', 'selfwind: ship p1']);
    const res = await heal({ root, config: cfg() });
    assert.equal(res.state, 'reverted');
    assert.equal(res.state === 'reverted' && res.pushed, false);
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
  } finally {
    repo.cleanup();
  }
});

test('revert: a failed revert leaves main and the tree as they were', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    writeFile(join(root, 'plans', 'p1.md'), 'uncommitted change\n');
    const res = revertShip(root, 'why', Date.now());
    assert.ok('error' in res && res.error.startsWith('revert failed'));
    assert.equal(head(root), before);
    assert.equal(existsSync(join(root, '.git', 'REVERT_HEAD')), false);
    const lines = sh(root, ['status', '--porcelain']).split('\n').filter((l) => l.length > 0);
    assert.deepEqual(lines, [' M plans/p1.md']);
  } finally {
    repo.cleanup();
  }
});

test('revert: the evidence is one line of at most 300 characters', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const now = Date.UTC(2026, 10, 30, 12, 0, 0);
    const why = `line one\n\n${'a'.repeat(1000)}`;
    const res = revertShip(root, why, now);
    assert.ok(!('error' in res));
    const evidence = planOnMain(root).plan?.checkpoints[0]?.evidence ?? '';
    const prefix = `${new Date(now).toISOString()}: reverted ${merge.slice(0, 7)}: `;
    assert.ok(evidence.startsWith(prefix));
    assert.equal(evidence.includes('\n'), false);
    const tail = evidence.slice(prefix.length);
    assert.ok(tail.length <= 300);
    assert.equal(tail, ('line one ' + 'a'.repeat(1000)).slice(0, 300));
  } finally {
    repo.cleanup();
  }
});

test('revert: heal red with a ship that has no plan file writes no reopen commit', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo, ['-m', 'selfwind: ship p1']);
    const res = revertShip(root, 'why', Date.now());
    assert.ok(!('error' in res));
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
  } finally {
    repo.cleanup();
  }
});

test('green: a green main is left as it was', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    const res = await heal({ root, config: cfg({ suite: GREEN }) });
    assert.deepEqual(res, { state: 'green', main: repo.main });
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
  }
});

test('no-suite: nothing runs when no suite is set', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    const lines: string[] = [];
    const passed = { commit: before, tree: sh(root, ['rev-parse', 'HEAD^{tree}']).trim() };
    const res = await heal({ root, config: cfg({ suite: null }), log: (l) => lines.push(l), passed });
    assert.deepEqual(res, { state: 'no-suite' });
    assert.deepEqual(lines, []);
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
  }
});

test('no ship: a red main whose last merge is not a ship, or that has no merge, is left alone', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo, ['-m', 'Merge p1 by hand']);
    const before = head(root);
    const res = await heal({ root, config: cfg() });
    assert.deepEqual(res.state, 'red');
    assert.ok(res.state === 'red' && res.detail === 'no ship to revert');
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
  }
  const bare = makeRepo();
  try {
    const before = head(bare.root);
    const res = await heal({ root: bare.root, config: cfg({ suite: ALWAYS_RED }) });
    assert.ok(res.state === 'red' && res.detail === 'no ship to revert');
    assert.equal(head(bare.root), before);
  } finally {
    bare.cleanup();
  }
});

test('clean environment: the suite runs on the commit of main, not on the tree of root', async () => {
  const repo = makeRepo();
  const canary = 'HEAL_TEST_CANARY';
  try {
    const { root } = repo;
    writeFile(join(root, 'stray.txt'), 'untracked\n');
    const stray = [process.execPath, '-e', "process.exit(require('node:fs').existsSync('stray.txt') ? 1 : 0)"];
    const res = await heal({ root, config: cfg({ suite: stray }) });
    assert.deepEqual(res, { state: 'green', main: repo.main });
    assert.equal(existsSync(join(root, 'stray.txt')), true);
    assert.equal(existsSync(join(root, '.selfwind', 'heal')), false);

    const variable = [process.execPath, '-e', `process.exit(process.env.${canary} ? 1 : 0)`];
    process.env[canary] = '1';
    try {
      const res2 = await heal({ root, config: cfg({ suite: variable }) });
      assert.deepEqual(res2, { state: 'green', main: repo.main });
    } finally {
      delete process.env[canary];
    }
  } finally {
    repo.cleanup();
  }
});

test('push: a reverted main is pushed to origin', async () => {
  const repo = makeRepo();
  const bare = mkdtempSync(join(tmpdir(), 'heal-bare-'));
  try {
    const { root, main } = repo;
    sh(bare, ['init', '-q', '--bare', '.']);
    sh(root, ['remote', 'add', 'origin', bare]);
    ship(repo);
    sh(root, ['push', '-q', 'origin', `refs/heads/${main}:refs/heads/${main}`]);
    const res = await heal({ root, config: cfg() });
    assert.ok(res.state === 'reverted' && res.pushed === true);
    assert.equal(sh(bare, ['rev-parse', `refs/heads/${main}`]).trim(), head(root));
  } finally {
    repo.cleanup();
    rmSync(bare, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('lastShip: gives the merge, the plan id and the plan path of a ship', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    assert.deepEqual(lastShip(root), { merge, plan: 'p1', planFile: 'plans/p1.md' });
    revertShip(root, 'why', Date.now());
    assert.equal(lastShip(root), null);
  } finally {
    repo.cleanup();
  }
});

test('lastShip: the plan file is null without a Plan line, with an unsafe path, and for another subject', () => {
  const cases: [string[], string | null][] = [
    [['-m', 'selfwind: ship p1'], null],
    [['-m', 'selfwind: ship p1', '-m', 'Plan: ../x.md'], null],
    [['-m', 'Merge p1 by hand', '-m', 'Plan: plans/p1.md'], 'other'],
  ];
  for (const [message, expected] of cases) {
    const repo = makeRepo();
    try {
      ship(repo, message);
      const found = lastShip(repo.root);
      if (expected === 'other') assert.equal(found, null);
      else assert.equal(found?.planFile ?? null, expected);
    } finally {
      repo.cleanup();
    }
  }
});

test('rollback: a release whose health check fails is rolled back', async () => {
  const repo = makeRepo();
  const out = outFile();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const config = cfg({ release: writeTo(out, 'v2'), health: FAIL, rollback: writeTo(out, 'v1') });
    const res = await release({ root, config });
    assert.deepEqual(res.state, 'rolled-back');
    assert.ok(res.state === 'rolled-back');
    assert.equal(res.step, 'health');
    assert.equal(res.rollback, 'ok');
    assert.equal(res.merge, merge);
    assert.equal(readFileSync(out, 'utf8'), 'v1');
    assert.equal(existsSync(join(root, 'feature.txt')), false);
    const plan = planOnMain(root).plan;
    assert.equal(plan?.checkpoints[0]?.status, 'open');
    assert.ok(plan?.checkpoints[0]?.evidence?.includes('reverted'));
  } finally {
    repo.cleanup();
    rmSync(out, { force: true });
  }
});

test('rollback: no rollback command gives none and still reverts the merge', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const res = await release({ root, config: cfg({ health: FAIL }) });
    assert.ok(res.state === 'rolled-back' && res.rollback === 'none' && res.merge === merge);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
  } finally {
    repo.cleanup();
  }
});

test('rollback: a rollback that exits 1 gives failed and still reverts the merge', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const res = await release({ root, config: cfg({ health: FAIL, rollback: FAIL }) });
    assert.ok(res.state === 'rolled-back' && res.rollback === 'failed' && res.merge === merge);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
  } finally {
    repo.cleanup();
  }
});

test('release: no release and no health gives none', async () => {
  const repo = makeRepo();
  try {
    const res = await release({ root: repo.root, config: cfg() });
    assert.deepEqual(res, { state: 'none' });
  } finally {
    repo.cleanup();
  }
});

test('release: the gate parks the release until it is approved', async () => {
  const repo = makeRepo();
  const out = outFile();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    const config = cfg({ gates: ['release'], release: writeTo(out, 'v2') });
    const parked = await release({ root, config });
    assert.equal(parked.state, 'parked');
    assert.ok(parked.state === 'parked' && parked.question.length > 0 && parked.recommendation.length > 0);
    assert.equal(existsSync(out), false);
    const done = await release({ root, config, approved: ['release'] });
    assert.deepEqual(done, { state: 'released' });
    assert.equal(readFileSync(out, 'utf8'), 'v2');
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
    rmSync(out, { force: true });
  }
});

test('release: a failed release rolls back and does not run the health check', async () => {
  const repo = makeRepo();
  const out = outFile();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const res = await release({ root, config: cfg({ release: FAIL, health: writeTo(out, 'health ran') }) });
    assert.ok(res.state === 'rolled-back' && res.step === 'release' && res.rollback === 'none' && res.merge === merge);
    assert.equal(existsSync(out), false);
  } finally {
    repo.cleanup();
    rmSync(out, { force: true });
  }
});

test('release: a release and a health check that pass leave main as it was', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    const res = await release({ root, config: cfg({ release: GREEN, health: GREEN }) });
    assert.deepEqual(res, { state: 'released' });
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
  }
});

test('detached: a detached HEAD throws in heal and in release', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    sh(root, ['checkout', '-q', '--detach']);
    await assert.rejects(heal({ root, config: cfg() }), /the root has no branch checked out/);
    await assert.rejects(release({ root, config: cfg({ release: GREEN }) }), /the root has no branch checked out/);
  } finally {
    repo.cleanup();
  }
});

test('log: a heal that reverts logs its two lines in order', async () => {
  const repo = makeRepo();
  try {
    const { root, main } = repo;
    ship(repo);
    const lines: string[] = [];
    await heal({ root, config: cfg(), log: (l) => lines.push(l) });
    assert.deepEqual(lines, [`heal ${main} suite`, `heal ${main} revert`]);
  } finally {
    repo.cleanup();
  }
});

test('log: a release that rolls back logs its three lines in order', async () => {
  const repo = makeRepo();
  const out = outFile();
  try {
    const { root, main } = repo;
    ship(repo);
    const lines: string[] = [];
    const config = cfg({ release: GREEN, health: FAIL, rollback: writeTo(out, 'v1') });
    await release({ root, config, log: (l) => lines.push(l) });
    assert.deepEqual(lines, [`release ${main} release`, `release ${main} health`, `release ${main} rollback`]);
  } finally {
    repo.cleanup();
    rmSync(out, { force: true });
  }
});

test('release: commands run in root with the environment of the process', async () => {
  const repo = makeRepo();
  const out = outFile();
  const variable = 'HEAL_RELEASE_VAR';
  try {
    const { root } = repo;
    const script = "require('node:fs').writeFileSync(process.argv[1], process.cwd() + '\\n' + (process.env.HEAL_RELEASE_VAR ?? ''))";
    process.env[variable] = 'set-by-test';
    try {
      const res = await release({ root, config: cfg({ release: [process.execPath, '-e', script, out] }) });
      assert.deepEqual(res, { state: 'released' });
    } finally {
      delete process.env[variable];
    }
    const [dir, value] = readFileSync(out, 'utf8').split('\n');
    assert.equal(realpathSync(dir as string), realpathSync(root));
    assert.equal(value, 'set-by-test');
  } finally {
    repo.cleanup();
    rmSync(out, { force: true });
  }
});

test('revert: a ship whose plan file is missing is reverted with no reopen commit', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo, ['-m', 'selfwind: ship p1', '-m', 'Plan: plans/nope.md']);
    const res = await heal({ root, config: cfg() });
    assert.equal(res.state, 'reverted');
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
  } finally {
    repo.cleanup();
  }
});

test('revert: a plan with no open checkpoint is reverted with no reopen commit', async () => {
  const repo = makeRepo('done');
  try {
    const { root } = repo;
    ship(repo);
    const res = await heal({ root, config: cfg() });
    assert.equal(res.state, 'reverted');
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
  } finally {
    repo.cleanup();
  }
});

test('revert: a push to a missing origin gives pushed false and keeps the revert', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    sh(root, ['remote', 'add', 'origin', join(root, '..', `missing-${process.pid}-${Math.random().toString(36).slice(2)}`)]);
    ship(repo);
    const res = await heal({ root, config: cfg() });
    assert.ok(res.state === 'reverted' && res.pushed === false);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
    assert.equal(sh(root, ['log', '-1', '--skip=1', '--format=%s']).trim(), 'Revert "selfwind: ship p1"');
  } finally {
    repo.cleanup();
  }
});

test('rollback: a rollback whose revert fails leaves main as it was', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const before = head(root);
    const dirty = "require('node:fs').writeFileSync('feature.txt', 'dirty'); process.exit(1)";
    const res = await release({ root, config: cfg({ health: [process.execPath, '-e', dirty] }) });
    assert.deepEqual(res, { state: 'rolled-back', step: 'health', output: res.state === 'rolled-back' ? res.output : '', rollback: 'none', merge: null, pushed: false });
    assert.equal(head(root), before);
  } finally {
    repo.cleanup();
  }
});

test('leftover: an earlier heal directory is removed and the result is the same', async () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    ship(repo);
    const leftover = join(root, '.selfwind', 'heal');
    writeFile(join(leftover, 'stale.txt'), 'left by an earlier run\n');
    const res = await heal({ root, config: cfg() });
    assert.equal(res.state, 'reverted');
    assert.equal(existsSync(leftover), false);
  } finally {
    repo.cleanup();
  }
});

// A suite script in tmpdir, run as node <script> <counter file>.
function scriptFile(lines: string[]): string {
  const path = join(tmpdir(), `heal-script-${process.pid}-${Math.random().toString(36).slice(2)}.cjs`);
  writeFileSync(path, lines.join('\n'));
  return path;
}

// Red the first time its counter file is missing, with one named test; green after that.
const FLAKY_NAMED = [
  "const fs = require('node:fs');",
  'if (!fs.existsSync(process.argv[2])) {',
  "  fs.writeFileSync(process.argv[2], '');",
  "  console.log('not ok 1 - the flaky one');",
  '  process.exitCode = 1;',
  '}',
];

// The same as FLAKY_NAMED, but the red run prints no test name.
const FLAKY_SILENT = [
  "const fs = require('node:fs');",
  'if (!fs.existsSync(process.argv[2])) {',
  "  fs.writeFileSync(process.argv[2], '');",
  '  process.exitCode = 1;',
  '}',
];

test('flaky: a main suite red once then green is not reverted', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(FLAKY_NAMED);
  try {
    const { root, main } = repo;
    const merge = ship(repo);
    const lines: string[] = [];
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }), now: () => 1000, log: (l) => lines.push(l) });
    assert.deepEqual(res, { state: 'green', main });
    assert.equal(head(root), merge);
    assert.equal(sh(root, ['log', '-1', '--format=%s']).trim(), 'selfwind: ship p1');
    assert.ok(lines.includes(`heal ${main} flaky: the flaky one`));
    const flaky = read(ledgerFile(root)).filter((e) => e.kind === 'flaky');
    assert.deepEqual(flaky, [{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }]);
    const text = readFileSync(join(root, '.selfwind', `heal-${merge.slice(0, 7)}.log`), 'utf8');
    const i1 = text.indexOf('# run 1 exit 1');
    const i2 = text.indexOf('not ok 1 - the flaky one');
    const i3 = text.indexOf('# run 2 exit 0');
    assert.ok(i1 >= 0 && i1 < i2 && i2 < i3);
    assert.equal(existsSync(join(root, '.selfwind', 'heal')), false);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('flaky unnamed: a main suite red once with no test name logs no test named', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(FLAKY_SILENT);
  try {
    const { root, main } = repo;
    ship(repo);
    const lines: string[] = [];
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }), now: () => 1000, log: (l) => lines.push(l) });
    assert.deepEqual(res, { state: 'green', main });
    assert.ok(lines.includes(`heal ${main} flaky: no test named`));
    const flaky = read(ledgerFile(root)).filter((e) => e.kind === 'flaky');
    assert.deepEqual(flaky, [{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: '' }]);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('skip: a main that is the ship merge with the tested tree runs no suite', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(["require('node:fs').appendFileSync(process.argv[2], 'x');"]);
  try {
    const { root, main } = repo;
    ship(repo);
    const passed = { commit: head(root), tree: sh(root, ['rev-parse', 'HEAD^{tree}']).trim() };
    const lines: string[] = [];
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }), log: (l) => lines.push(l), passed });
    assert.deepEqual(res, { state: 'green', main });
    assert.equal(existsSync(counter), false);
    assert.deepEqual(lines, [`heal ${main} skip: ${passed.commit.slice(0, 7)} has the tree the ship suite passed`]);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('skip: a commit on main after the ship runs the suite', async () => {
  const repo = makeRepo();
  try {
    const { root, main } = repo;
    ship(repo);
    const passed = { commit: head(root), tree: sh(root, ['rev-parse', 'HEAD^{tree}']).trim() };
    writeFile(join(root, 'other.txt'), 'other\n');
    sh(root, ['add', '-A']);
    sh(root, ['commit', '-q', '-m', 'other']);
    const lines: string[] = [];
    const res = await heal({ root, config: cfg(), log: (l) => lines.push(l), passed });
    assert.equal(res.state, 'reverted');
    assert.equal(lines[0], `heal ${main} suite`);
    assert.equal(lines.some((l) => l.includes(' skip: ')), false);
  } finally {
    repo.cleanup();
  }

  const other = makeRepo();
  const counter = outFile();
  const script = scriptFile(["require('node:fs').appendFileSync(process.argv[2], 'x');"]);
  try {
    const { root } = other;
    ship(other);
    const passed = { commit: head(root), tree: sh(root, ['rev-parse', 'HEAD~1^{tree}']).trim() };
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }), passed });
    assert.deepEqual(res, { state: 'green', main: other.main });
    assert.equal(readFileSync(counter, 'utf8'), 'x');
  } finally {
    other.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }

  // An empty commit on top of the merge keeps the tested tree but moves the head, so the suite still runs.
  const empty = makeRepo();
  try {
    const { root, main } = empty;
    ship(empty);
    const passed = { commit: head(root), tree: sh(root, ['rev-parse', 'HEAD^{tree}']).trim() };
    sh(root, ['commit', '-q', '--allow-empty', '-m', 'empty']);
    assert.equal(sh(root, ['rev-parse', 'HEAD^{tree}']).trim(), passed.tree);
    const lines: string[] = [];
    const res = await heal({ root, config: cfg(), log: (l) => lines.push(l), passed });
    assert.equal(res.state, 'reverted');
    assert.equal(lines[0], `heal ${main} suite`);
    assert.equal(lines.some((l) => l.includes(' skip: ')), false);
  } finally {
    empty.cleanup();
  }
});

test('skip: a flaky main that is not the tested tree runs twice and logs flaky', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(FLAKY_NAMED);
  try {
    const { root, main } = repo;
    ship(repo);
    const passed = { commit: head(root), tree: sh(root, ['rev-parse', 'HEAD~1^{tree}']).trim() };
    const lines: string[] = [];
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }), now: () => 1000, log: (l) => lines.push(l), passed });
    assert.deepEqual(res, { state: 'green', main });
    assert.deepEqual(lines, [`heal ${main} suite`, `heal ${main} flaky: the flaky one`]);
    const flaky = read(ledgerFile(root)).filter((e) => e.kind === 'flaky');
    assert.deepEqual(flaky, [{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }]);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('green once: a green main runs the suite once and writes no heal log', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(["require('node:fs').appendFileSync(process.argv[2], 'x');"]);
  try {
    const { root } = repo;
    ship(repo);
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }) });
    assert.deepEqual(res, { state: 'green', main: repo.main });
    assert.equal(readFileSync(counter, 'utf8'), 'x');
    const files = existsSync(join(root, '.selfwind')) ? readdirSync(join(root, '.selfwind')) : [];
    assert.equal(files.some((f) => f.startsWith('heal-')), false);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

// Runs 1 and 2 each print one test of their own and share one, and leave marker.txt in their cwd.
const TWO_RUNS = [
  "const fs = require('node:fs');",
  'const counter = process.argv[2];',
  "const n = (fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0) + 1;",
  'fs.writeFileSync(counter, String(n));',
  "console.log('run-' + n + ' marker ' + (fs.existsSync('marker.txt') ? 'yes' : 'no'));",
  "console.log('not ok 1 - shared');",
  "console.log('not ok 2 - only-run-' + n);",
  "fs.writeFileSync('marker.txt', '');",
  'process.exitCode = 1;',
];

test('red twice: the heal log file holds the output of both runs', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile(TWO_RUNS);
  try {
    const { root, main } = repo;
    const merge = ship(repo);
    const short = merge.slice(0, 7);
    const logPath = join(root, '.selfwind', `heal-${short}.log`);
    writeFile(logPath, 'old text\n');
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter] }) });
    assert.equal(res.state, 'reverted');
    assert.ok(res.state === 'reverted' && res.log === `.selfwind/heal-${short}.log`);
    assert.ok(res.state === 'reverted' && JSON.stringify(res.tests) === JSON.stringify(['shared', 'only-run-1', 'only-run-2']));
    const text = readFileSync(logPath, 'utf8');
    const i1 = text.indexOf('# run 1 exit 1');
    const i2 = text.indexOf('run-1 marker no');
    const i3 = text.indexOf('# run 2 exit 1');
    const i4 = text.indexOf('run-2 marker no');
    assert.ok(i1 >= 0 && i1 < i2 && i2 < i3 && i3 < i4);
    assert.equal(text.includes('old text'), false);
    assert.equal(existsSync(logPath), true);
    assert.equal(existsSync(join(root, '.selfwind', 'heal')), false);
    const evidence = planOnMain(root).plan?.checkpoints[0]?.evidence ?? '';
    assert.ok(evidence.includes(`the suite is red twice on ${main}, output in .selfwind/heal-${short}.log`));
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

// A side branch with other.txt, left unmerged, with main checked out again.
function sideBranch(repo: Repo): void {
  const { root, main } = repo;
  sh(root, ['checkout', '-q', '-b', 'side']);
  writeFile(join(root, 'other.txt'), 'other\n');
  sh(root, ['add', '-A']);
  sh(root, ['commit', '-q', '-m', 'side']);
  sh(root, ['checkout', '-q', main]);
}

test('revert: a merge that lands on main during the suite run does not hide the tested ship', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile([
    "const fs = require('node:fs');",
    "const cp = require('node:child_process');",
    'if (!fs.existsSync(process.argv[2])) {',
    "  fs.writeFileSync(process.argv[2], '');",
    "  cp.spawnSync('git', ['merge', '--no-ff', '-q', '-m', 'Merge side by hand', 'side'], { cwd: process.argv[3] });",
    '}',
    'process.exitCode = 1;',
  ]);
  try {
    const { root } = repo;
    const merge = ship(repo);
    sideBranch(repo);
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter, root] }) });
    assert.ok(res.state === 'reverted');
    assert.equal(res.merge, merge);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
    assert.equal(existsSync(join(root, 'other.txt')), true);
    const subjects = sh(root, ['log', '--format=%s']).split('\n');
    assert.ok(subjects.includes('Merge side by hand'));
    assert.ok(subjects.includes('Revert "selfwind: ship p1"'));
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('flaky: the ledger names the tested ship when a hand merge comes in during the run', async () => {
  const repo = makeRepo();
  const counter = outFile();
  const script = scriptFile([
    "const fs = require('node:fs');",
    "const cp = require('node:child_process');",
    'if (!fs.existsSync(process.argv[2])) {',
    "  fs.writeFileSync(process.argv[2], '');",
    "  cp.spawnSync('git', ['merge', '--no-ff', '-q', '-m', 'Merge side by hand', 'side'], { cwd: process.argv[3] });",
    "  console.log('not ok 1 - the flaky one');",
    '  process.exitCode = 1;',
    '}',
  ]);
  try {
    const { root, main } = repo;
    ship(repo);
    sideBranch(repo);
    const res = await heal({ root, config: cfg({ suite: [process.execPath, script, counter, root] }), now: () => 1000 });
    assert.deepEqual(res, { state: 'green', main });
    assert.ok(sh(root, ['log', '--format=%s']).split('\n').includes('Merge side by hand'));
    const flaky = read(ledgerFile(root)).filter((e) => e.kind === 'flaky');
    assert.deepEqual(flaky, [{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }]);
  } finally {
    repo.cleanup();
    rmSync(counter, { force: true });
    rmSync(script, { force: true });
  }
});

test('lastShip: a ship reverted on main after the tested sha is not given again', () => {
  const repo = makeRepo();
  try {
    const { root } = repo;
    const merge = ship(repo);
    const res = revertShip(root, 'why', Date.now());
    assert.ok(!('error' in res));
    assert.equal(lastShip(root, merge), null);
    assert.equal(lastShip(root, 'HEAD'), null);
  } finally {
    repo.cleanup();
  }
});
