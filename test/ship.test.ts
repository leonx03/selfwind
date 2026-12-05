import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry, Session, Step } from '../src/ledger.ts';
import { isGitHub, ship } from '../src/ship.ts';
import type { Hub, ShipOpts } from '../src/ship.ts';

const FENCE = '```';
const SUITE_GREEN = [process.execPath, '-e', "process.exit(require('node:fs').existsSync('feature.txt') ? 0 : 1)"];
const SUITE_RED = [process.execPath, '-e', "console.log('boom'); process.exit(1)"];
const SUBJECT = 'selfwind: ship p1';
const BODY = 'Plan: plans/p1.md';
const GITHUB_URL = 'https://github.com/acme/demo';
// A pre-receive hook that writes every ref a push sends, so a test sees a delete even when the remote refuses it.
const RECORD_REFS = '#!/bin/sh\nwhile read old new ref; do echo "$ref" >> received.txt; done\nexit 0\n';

interface Fixture { dir: string; root: string; main: string; bare: string }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function gitOk(cwd: string, args: string[]): boolean {
  return spawnSync('git', args, { cwd, windowsHide: true, stdio: 'ignore' }).status === 0;
}

function write(root: string, rel: string, text: string): void {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planText(status: 'open' | 'done'): string {
  const done = status === 'done';
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['feature.txt'], waits: [], why: '' }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'feature', use: ['node', '-e', 'process.exit(0)'],
    status, commit: done ? 'abc1234' : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'the feature is there', test: ['node', '-e', 'process.exit(0)'],
    mutation: { file: 'feature.txt', intent: 'break the feature', find: 'ok', replace: 'no' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// A repo in a fresh parent directory, with a bare repo beside it for remotes.
function makeRepo(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-t20-'));
  const root = join(dir, 'repo');
  mkdirSync(root);
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  write(root, '.gitignore', '.selfwind/\n');
  write(root, 'package.json', '{"type":"module"}\n');
  write(root, 'shared.txt', 'base\n');
  write(root, 'plans/p1.md', planText('open'));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  const main = git(root, ['symbolic-ref', '--short', 'HEAD']).trim();
  return { dir, root, main, bare: join(dir, 'origin.git') };
}

async function withRepo(fn: (f: Fixture) => Promise<void>): Promise<void> {
  const f = makeRepo();
  try {
    await fn(f);
  } finally {
    rmSync(f.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// The plan's branch: feature.txt, and the plan with its checkpoint done unless status is open.
function makeBranch(f: Fixture, opts: { status?: 'open' | 'done'; extra?: Record<string, string> } = {}): void {
  git(f.root, ['checkout', '-q', '-b', 'selfwind/p1']);
  write(f.root, 'feature.txt', 'ok\n');
  if ((opts.status ?? 'done') === 'done') write(f.root, 'plans/p1.md', planText('done'));
  for (const [rel, text] of Object.entries(opts.extra ?? {})) write(f.root, rel, text);
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'build']);
  git(f.root, ['checkout', '-q', f.main]);
}

function cfg(suite: string[] | null, gates: string[] = []): Config {
  return { ...defaults(), suite, gates, deadlines: { ...defaults().deadlines, suite: 60000 } } as Config;
}

const noHub: Hub = () => {
  throw new Error('hub called');
};

function opts(f: Fixture, extra: Partial<ShipOpts> = {}): ShipOpts {
  return { root: f.root, planFile: 'plans/p1.md', config: cfg(SUITE_GREEN), hub: noHub, ...extra };
}

function mainHead(f: Fixture): string {
  return git(f.root, ['rev-parse', `refs/heads/${f.main}`]).trim();
}

function shippedLines(f: Fixture): Entry[] {
  return read(ledgerFile(f.root)).filter((e) => e.kind === 'shipped');
}

function addBare(f: Fixture): void {
  git(f.dir, ['init', '-q', '--bare', f.bare]);
}

function session(plan: string, at: number): Session {
  return {
    kind: 'session', at, plan, checkpoint: 'c1', task: 't1', role: 'builder', seat: 'a',
    model: 'haiku', effort: 'low', in: 1, out: 1, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok',
  };
}

// The GitHub fact: origin reads as GitHub and lands in the local bare repo.
function githubRemote(f: Fixture): void {
  addBare(f);
  const target = f.bare.replace(/\\/g, '/');
  git(f.root, ['config', `url.${target}.insteadOf`, GITHUB_URL]);
  git(f.root, ['remote', 'add', 'origin', GITHUB_URL]);
  git(f.root, ['push', '-q', 'origin', `refs/heads/${f.main}:refs/heads/${f.main}`]);
}

// What GitHub does on a merge: merge the branch into main in a second clone and push main.
function playGitHubMerge(f: Fixture): void {
  const second = join(f.dir, 'github');
  git(f.dir, ['clone', '-q', f.bare, second]);
  git(second, ['checkout', '-q', '-B', f.main, `origin/${f.main}`]);
  git(second, ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid',
    'merge', '--no-ff', '-m', SUBJECT, '-m', BODY, 'origin/selfwind/p1']);
  git(second, ['push', '-q', 'origin', `HEAD:refs/heads/${f.main}`]);
}

test('merge on green: an open checkpoint is not ready and main does not move', () => withRepo(async (f) => {
  makeBranch(f, { status: 'open' });
  const before = mainHead(f);
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'not-ready', detail: 'open: c1' });
  assert.equal(mainHead(f), before);
}));

test('merge on green: a red suite is red with its output and does not merge', () => withRepo(async (f) => {
  makeBranch(f);
  const before = mainHead(f);
  const r = await ship(opts(f, { config: cfg(SUITE_RED) }));
  assert.equal(r.state, 'red');
  if (r.state !== 'red') return;
  assert.match(r.output, /boom/);
  assert.equal(mainHead(f), before);
}));

test('merge on green: a green suite merges with two parents and a ledger line', () => withRepo(async (f) => {
  makeBranch(f);
  const before = mainHead(f);
  const r = await ship(opts(f, { now: () => 9000 }));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.already, false);
  assert.equal(r.commit, mainHead(f));
  assert.notEqual(mainHead(f), before);
  assert.equal(git(f.root, ['rev-list', '--parents', '-n', '1', `refs/heads/${f.main}`]).trim().split(' ').length, 3);
  assert.equal(git(f.root, ['log', '-1', '--format=%B', `refs/heads/${f.main}`]).trim(), `${SUBJECT}\n\n${BODY}`);
  assert.equal(existsSync(join(f.root, 'feature.txt')), true);
  assert.equal(shippedLines(f).length, 1);
}));

test('gate: gates merge parks with a question and main does not move', () => withRepo(async (f) => {
  makeBranch(f);
  const before = mainHead(f);
  const r = await ship(opts(f, { config: cfg(SUITE_GREEN, ['merge']) }));
  assert.equal(r.state, 'parked');
  if (r.state !== 'parked') return;
  assert.ok(r.question.length > 0);
  assert.ok(r.recommendation.length > 0);
  assert.equal(mainHead(f), before);
}));

test('gate: approved merge ships through the gate', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f, { config: cfg(SUITE_GREEN, ['merge']), approved: ['merge'] }));
  assert.equal(r.state, 'shipped');
}));

test('gate: the default gates ship with no approved', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
}));

test('no suite parks and main does not move', () => withRepo(async (f) => {
  makeBranch(f);
  const before = mainHead(f);
  const r = await ship(opts(f, { config: cfg(null) }));
  assert.equal(r.state, 'parked');
  assert.equal(mainHead(f), before);
}));

test('the suite runs in the clean environment', () => withRepo(async (f) => {
  makeBranch(f);
  process.env.SELFWIND_T20_MARK = '1';
  let r;
  try {
    r = await ship(opts(f, {
      config: cfg([process.execPath, '-e', 'process.exit(process.env.SELFWIND_T20_MARK === undefined ? 0 : 1)']),
    }));
  } finally {
    delete process.env.SELFWIND_T20_MARK;
  }
  assert.equal(r.state, 'shipped');
}));

test('shipped already: a second call says already and writes no line', () => withRepo(async (f) => {
  makeBranch(f);
  const first = await ship(opts(f));
  assert.equal(first.state, 'shipped');
  const head = mainHead(f);
  const second = await ship(opts(f));
  assert.equal(second.state, 'shipped');
  if (second.state !== 'shipped') return;
  assert.equal(second.already, true);
  assert.equal(second.commit, head);
  assert.equal(mainHead(f), head);
  assert.equal(shippedLines(f).length, 1);
}));

test('shipped before: a shipped line and no merge parks, and ships when approved', () => withRepo(async (f) => {
  makeBranch(f);
  append(ledgerFile(f.root), { kind: 'shipped', at: 1, plan: 'p1', started_at: 1 });
  const before = mainHead(f);
  const parked = await ship(opts(f));
  assert.equal(parked.state, 'parked');
  assert.equal(mainHead(f), before);
  const r = await ship(opts(f, { approved: ['merge'] }));
  assert.equal(r.state, 'shipped');
  assert.notEqual(mainHead(f), before);
}));

test('a plain remote gets main pushed and pushed is true', () => withRepo(async (f) => {
  makeBranch(f);
  addBare(f);
  git(f.root, ['remote', 'add', 'origin', f.bare]);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.pushed, true);
  assert.equal(git(f.bare, ['rev-parse', `refs/heads/${f.main}`]).trim(), mainHead(f));
}));

test('no remote: the merge stays local and pushed is false', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.pushed, false);
}));

test('a push that fails leaves the merge, and the next call pushes it', () => withRepo(async (f) => {
  makeBranch(f);
  addBare(f);
  git(f.root, ['remote', 'add', 'origin', join(f.dir, 'missing.git')]);
  const before = mainHead(f);
  const failed = await ship(opts(f));
  assert.equal(failed.state, 'failed');
  if (failed.state !== 'failed') return;
  assert.equal(failed.step, 'push');
  assert.notEqual(mainHead(f), before);
  git(f.root, ['remote', 'set-url', 'origin', f.bare]);
  const again = await ship(opts(f));
  assert.equal(again.state, 'shipped');
  if (again.state !== 'shipped') return;
  assert.equal(again.already, true);
  assert.equal(git(f.bare, ['rev-parse', `refs/heads/${f.main}`]).trim(), mainHead(f));
}));

test('a conflict fails at merge, leaves the tree clean and main where it was', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'shared.txt': 'branch\n' } });
  write(f.root, 'shared.txt', 'main\n');
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'main change']);
  const before = mainHead(f);
  const r = await ship(opts(f));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'merge');
  assert.equal(git(f.root, ['status', '--porcelain']), '');
  assert.equal(mainHead(f), before);
}));

test('GitHub: pr create, then pr merge, then the pull; pushed is true', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const calls: string[][] = [];
  const hub: Hub = (args) => {
    calls.push(args);
    if (args[0] === 'pr' && args[1] === 'merge') playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.pushed, true);
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['pr', 'create'], ['pr', 'merge']]);
  const create = calls[0];
  assert.equal(create[create.indexOf('--base') + 1], f.main);
  assert.equal(create[create.indexOf('--head') + 1], 'selfwind/p1');
  assert.ok(calls[1].includes('--merge'));
  assert.equal(gitOk(f.bare, ['rev-parse', '--verify', '--quiet', 'refs/heads/selfwind/p1']), false);
  assert.equal(git(f.root, ['log', '-1', '--format=%s', `refs/heads/${f.main}`]).trim(), SUBJECT);
  assert.equal(git(f.root, ['rev-list', '--parents', '-n', '1', `refs/heads/${f.main}`]).trim().split(' ').length, 3);
}));

test('GitHub: pr create that says already exists goes on to pr merge', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const calls: string[][] = [];
  const hub: Hub = (args) => {
    calls.push(args);
    if (args[1] === 'create') return { code: 1, output: 'a pull request already exists' };
    playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'shipped');
  assert.ok(calls.some((c) => c[1] === 'merge'));
}));

test('GitHub: pr create with any other output fails at pull-request and skips pr merge', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const calls: string[][] = [];
  const hub: Hub = (args) => {
    calls.push(args);
    return { code: 1, output: 'HTTP 500' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'pull-request');
  assert.equal(r.detail, 'HTTP 500');
  assert.equal(calls.some((c) => c[1] === 'merge'), false);
}));

test('GitHub: pr merge that fails is failed at pull-request and main does not move', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const before = mainHead(f);
  const hub: Hub = (args) => (args[1] === 'merge' ? { code: 1, output: 'merge refused' } : { code: 0, output: '' });
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'pull-request');
  assert.equal(mainHead(f), before);
}));

test('isGitHub: true for the three forms in any case, false for other hosts and paths', () => {
  assert.equal(isGitHub('https://github.com/a/b'), true);
  assert.equal(isGitHub('git@github.com:a/b.git'), true);
  assert.equal(isGitHub('ssh://git@github.com/a/b'), true);
  assert.equal(isGitHub('HTTPS://GitHub.com/a/b'), true);
  assert.equal(isGitHub('https://gitlab.com/a/b'), false);
  assert.equal(isGitHub('https://example.com/github.com/a'), false);
  assert.equal(isGitHub('C:/src/origin.git'), false);
});

test('started_at: the first line of the plan in the ledger is the start', () => withRepo(async (f) => {
  makeBranch(f);
  append(ledgerFile(f.root), session('p1', 1000));
  const r = await ship(opts(f, { now: () => 5000 }));
  assert.equal(r.state, 'shipped');
  const line = shippedLines(f)[0];
  assert.ok(line.kind === 'shipped');
  assert.equal(line.at, 5000);
  assert.equal(line.started_at, 1000);
}));

test('started_at: with no line of the plan it equals the at of the line', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f, { now: () => 7000 }));
  assert.equal(r.state, 'shipped');
  const line = shippedLines(f)[0];
  assert.ok(line.kind === 'shipped');
  assert.equal(line.at, 7000);
  assert.equal(line.started_at, 7000);
}));

test('no branch: not-ready with its name', () => withRepo(async (f) => {
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'not-ready', detail: 'no branch selfwind/p1' });
}));

test('no branch: main holds the ship, so it is shipped already', () => withRepo(async (f) => {
  makeBranch(f);
  const first = await ship(opts(f));
  assert.equal(first.state, 'shipped');
  git(f.root, ['worktree', 'remove', '--force', join(f.root, '.selfwind', 'work', 'p1')]);
  git(f.root, ['branch', '-D', 'selfwind/p1']);
  const head = mainHead(f);
  const second = await ship(opts(f));
  assert.deepEqual(second, { state: 'shipped', main: f.main, commit: head, already: true, pushed: false });
  assert.equal(shippedLines(f).length, 1);
  assert.equal(existsSync(join(f.root, '.selfwind', 'work', 'p1')), false);
}));

test('no branch: a reverted ship is not ready', () => withRepo(async (f) => {
  makeBranch(f);
  const first = await ship(opts(f));
  assert.equal(first.state, 'shipped');
  const merge = mainHead(f);
  git(f.root, ['revert', '-m', '1', '--no-edit', merge]);
  git(f.root, ['worktree', 'remove', '--force', join(f.root, '.selfwind', 'work', 'p1')]);
  git(f.root, ['branch', '-D', 'selfwind/p1']);
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'not-ready', detail: 'no branch selfwind/p1' });
}));

test('no branch: a ship of another plan does not count', () => withRepo(async (f) => {
  git(f.root, ['checkout', '-q', '-b', 'other']);
  write(f.root, 'other.txt', 'o\n');
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'other']);
  git(f.root, ['checkout', '-q', f.main]);
  git(f.root, ['merge', '--no-ff', '-q', '-m', 'selfwind: ship p2', 'other']);
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'not-ready', detail: 'no branch selfwind/p1' });
}));

test('no branch: the newest ship on main counts after an older one is reverted', () => withRepo(async (f) => {
  git(f.root, ['commit', '--allow-empty', '-q', '-m', SUBJECT]);
  const older = mainHead(f);
  git(f.root, ['commit', '--allow-empty', '-q', '-m', `Revert "${SUBJECT}"`, '-m', `This reverts commit ${older}.`]);
  git(f.root, ['commit', '--allow-empty', '-q', '-m', SUBJECT]);
  const head = mainHead(f);
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'shipped', main: f.main, commit: head, already: true, pushed: false });
}));

test('remote branch: GitHub loses the plan branch after the pull', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const hub: Hub = (args) => {
    if (args[0] === 'pr' && args[1] === 'merge') playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'shipped');
  assert.equal(gitOk(f.bare, ['rev-parse', '--verify', '--quiet', 'refs/heads/selfwind/p1']), false);
}));

test('remote branch: a remote that refuses the delete still ships', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  git(f.bare, ['config', 'receive.denyDeletes', 'true']);
  const hub: Hub = (args) => {
    if (args[0] === 'pr' && args[1] === 'merge') playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.pushed, true);
  assert.ok(gitOk(f.bare, ['rev-parse', '--verify', '--quiet', 'refs/heads/selfwind/p1']));
}));

test('remote branch: a plain remote is asked for no delete', () => withRepo(async (f) => {
  makeBranch(f);
  addBare(f);
  git(f.bare, ['config', 'receive.denyDeletes', 'true']);
  git(f.root, ['remote', 'add', 'origin', f.bare]);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  assert.equal(gitOk(f.bare, ['rev-parse', '--verify', '--quiet', 'refs/heads/selfwind/p1']), false);
}));

test('remote branch: a plain remote is never sent a delete', () => withRepo(async (f) => {
  makeBranch(f);
  addBare(f);
  writeFileSync(join(f.bare, 'hooks', 'pre-receive'), RECORD_REFS);
  git(f.bare, ['config', 'receive.denyDeletes', 'true']);
  git(f.root, ['remote', 'add', 'origin', f.bare]);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  assert.equal(readFileSync(join(f.bare, 'received.txt'), 'utf8'), `refs/heads/${f.main}\n`);
}));

test('remote branch: the delete after the pull logs no line', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const hub: Hub = (args) => {
    if (args[0] === 'pr' && args[1] === 'merge') playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const lines: string[] = [];
  const r = await ship(opts(f, { hub, log: (line) => lines.push(line) }));
  assert.equal(r.state, 'shipped');
  assert.deepEqual(lines, ['ship p1 suite', 'ship p1 merge', 'ship p1 push']);
}));

test('the argument checks throw before git runs, in a directory that is no repo', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-t20-args-'));
  try {
    const base = { root: dir, planFile: 'plans/p1.md', config: cfg(SUITE_GREEN), hub: noHub };
    await assert.rejects(ship({ ...base, planFile: '../p1.md' }), { message: 'not a plan file: ../p1.md' });
    await assert.rejects(ship({ ...base, planFile: 'plans/p1.txt' }), { message: 'not a plan file: plans/p1.txt' });
    await assert.rejects(ship({ ...base, planFile: 'plans/P1.md' }), { message: 'invalid plan id: P1' });
    await assert.rejects(ship({ ...base, root: 'repo' }), { message: 'root must be an absolute path: repo' });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the plan is not on the branch when it is deleted there', () => withRepo(async (f) => {
  git(f.root, ['checkout', '-q', '-b', 'selfwind/p1']);
  git(f.root, ['rm', '-q', 'plans/p1.md']);
  git(f.root, ['commit', '-q', '-m', 'drop plan']);
  git(f.root, ['checkout', '-q', f.main]);
  const r = await ship(opts(f));
  assert.deepEqual(r, { state: 'not-ready', detail: 'the plan is not on selfwind/p1' });
}));

test('a plan with errors on the branch throws them', () => withRepo(async (f) => {
  git(f.root, ['checkout', '-q', '-b', 'selfwind/p1']);
  write(f.root, 'feature.txt', 'ok\n');
  write(f.root, 'plans/p1.md', planText('done').replace('"status": "passed"', '"status": "failed"'));
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'broken plan']);
  git(f.root, ['checkout', '-q', f.main]);
  await assert.rejects(ship(opts(f)), { message: /criterion t1-run is not passed/ });
}));

test('a config with errors throws them', () => withRepo(async (f) => {
  makeBranch(f);
  write(f.root, 'selfwind.config.json', '{"bogus":1}\n');
  await assert.rejects(ship({ root: f.root, planFile: 'plans/p1.md', hub: noHub }), { message: /unknown key bogus/ });
}));

test('GitHub: a push that fails is failed at push, hub is not called and main does not move', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['config', `url.${join(f.dir, 'missing.git').replace(/\\/g, '/')}.insteadOf`, GITHUB_URL]);
  git(f.root, ['remote', 'add', 'origin', GITHUB_URL]);
  const before = mainHead(f);
  const calls: string[][] = [];
  const hub: Hub = (args) => {
    calls.push(args);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'push');
  assert.equal(calls.length, 0);
  assert.equal(mainHead(f), before);
}));

test('GitHub: a pr merge that merges nothing is failed at pull and main does not move', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  const before = mainHead(f);
  const hub: Hub = () => ({ code: 0, output: '' });
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'pull');
  assert.equal(mainHead(f), before);
}));

test('GitHub: a pull that cannot fast-forward is failed at pull', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  write(f.root, 'local.txt', 'local\n');
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'local change']);
  const before = mainHead(f);
  const hub: Hub = (args) => {
    if (args[1] === 'merge') playGitHubMerge(f);
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub }));
  assert.equal(r.state, 'failed');
  if (r.state !== 'failed') return;
  assert.equal(r.step, 'pull');
  assert.equal(mainHead(f), before);
}));

test('a detached HEAD throws with its message', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['checkout', '-q', '--detach']);
  await assert.rejects(ship(opts(f)), { message: 'the root has no branch checked out' });
}));

test('log: a ship to a plain remote logs suite, merge and push in order', () => withRepo(async (f) => {
  makeBranch(f);
  addBare(f);
  git(f.root, ['remote', 'add', 'origin', f.bare]);
  const lines: string[] = [];
  const r = await ship(opts(f, { log: (line) => lines.push(line) }));
  assert.equal(r.state, 'shipped');
  assert.deepEqual(lines, ['ship p1 suite', 'ship p1 merge', 'ship p1 push']);
}));

test('found in place: a merge with no shipped line gets its line once', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['merge', '--no-ff', '-m', SUBJECT, '-m', BODY, 'selfwind/p1']);
  const r = await ship(opts(f, { now: () => 7000 }));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.already, true);
  const lines = shippedLines(f);
  assert.equal(lines.length, 1);
  const line = lines[0];
  assert.ok(line.kind === 'shipped');
  assert.equal(line.plan, 'p1');
  assert.equal(line.at, 7000);
  assert.equal(line.started_at, line.at);
  const again = await ship(opts(f, { now: () => 8000 }));
  assert.equal(again.state, 'shipped');
  assert.equal(shippedLines(f).length, 1);
}));

test('found in place: started_at is the earliest line of the plan', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['merge', '--no-ff', '-m', SUBJECT, '-m', BODY, 'selfwind/p1']);
  append(ledgerFile(f.root), session('p1', 1000));
  const r = await ship(opts(f, { now: () => 5000 }));
  assert.equal(r.state, 'shipped');
  const line = shippedLines(f)[0];
  assert.ok(line.kind === 'shipped');
  assert.equal(line.at, 5000);
  assert.equal(line.started_at, 1000);
}));

test('no branch: a ship that main holds writes no ledger line', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['merge', '--no-ff', '-m', SUBJECT, '-m', BODY, 'selfwind/p1']);
  git(f.root, ['branch', '-D', 'selfwind/p1']);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.already, true);
  assert.deepEqual(read(ledgerFile(f.root)), []);
}));

test('in place, push refused: failed at push, no shipped line, and the next call writes it', () => withRepo(async (f) => {
  makeBranch(f);
  git(f.root, ['merge', '--no-ff', '-m', SUBJECT, '-m', BODY, 'selfwind/p1']);
  addBare(f);
  git(f.root, ['remote', 'add', 'origin', join(f.dir, 'missing.git')]);
  const failed = await ship(opts(f));
  assert.equal(failed.state, 'failed');
  if (failed.state !== 'failed') return;
  assert.equal(failed.step, 'push');
  assert.deepEqual(shippedLines(f), []);
  git(f.root, ['remote', 'set-url', 'origin', f.bare]);
  const again = await ship(opts(f));
  assert.equal(again.state, 'shipped');
  assert.equal(shippedLines(f).length, 1);
}));

// A suite red on its first run only: it leaves a file in the counter's directory and fails once.
function flakySuite(counter: string): string[] {
  const code = "const fs=require('node:fs');const c=process.argv[1];if(fs.existsSync(c))process.exit(0);fs.writeFileSync(c,'1');console.log('not ok 1 - the flaky one');process.exit(1)";
  return [process.execPath, '-e', code, counter];
}

// A suite that is always red and prints its run number, taken from the counter file.
function countingSuite(counter: string): string[] {
  const code = "const fs=require('node:fs');const c=process.argv[1];const n=Number(fs.readFileSync(c,'utf8'))+1;fs.writeFileSync(c,String(n));console.log('run-'+n);process.exit(1)";
  return [process.execPath, '-e', code, counter];
}

test('tested: a fresh ship gives the tree its suite passed on', () => withRepo(async (f) => {
  makeBranch(f);
  const tree = git(f.root, ['rev-parse', 'selfwind/p1^{tree}']).trim();
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  if (r.state !== 'shipped') return;
  assert.equal(r.tested, tree);
  assert.equal(r.tested, git(f.root, ['rev-parse', `${f.main}^{tree}`]).trim());
  const again = await ship(opts(f));
  assert.equal(again.state, 'shipped');
  assert.equal('tested' in again, false);
}));

test('flaky: a ship suite red once then green merges', () => withRepo(async (f) => {
  makeBranch(f);
  const tree = git(f.root, ['rev-parse', 'selfwind/p1^{tree}']).trim();
  const counter = join(f.dir, 'counter.txt');
  const lines: string[] = [];
  const r = await ship(opts(f, { config: cfg(flakySuite(counter)), now: () => 9000, log: (l) => lines.push(l) }));
  assert.equal(r.state, 'shipped');
  assert.equal(r.state === 'shipped' && r.tested, tree);
  assert.ok(lines.includes('ship p1 flaky: the flaky one'));
  const flaky = read(ledgerFile(f.root)).filter((e) => e.kind === 'flaky');
  assert.deepEqual(flaky, [{ kind: 'flaky', at: 9000, plan: 'p1', where: 'ship', tests: 'the flaky one' }]);
}));

test('flaky goal ship: a ship whose suite is flaky for a test already in the ledger starts one high bug goal', () => withRepo(async (f) => {
  makeBranch(f);
  const counter = join(f.dir, 'counter.txt');
  append(ledgerFile(f.root), { kind: 'flaky', at: 1, plan: '', where: 'ship', tests: 'the flaky one' });
  const r = await ship(opts(f, { config: cfg(flakySuite(counter)), now: () => 9000 }));
  assert.equal(r.state, 'shipped');
  const goals = readdirSync(join(f.root, 'plans')).filter((n) => n.endsWith('.goal.txt'));
  const naming = goals.filter((n) => readFileSync(join(f.root, 'plans', n), 'utf8').includes('the flaky one'));
  assert.equal(naming.length, 1);
  const plan = naming[0].replace(/\.goal\.txt$/, '');
  assert.equal(readFileSync(join(f.root, 'plans', `${plan}.priority`), 'utf8').trim(), 'high');
  assert.equal(read(ledgerFile(f.root)).filter((e) => e.kind === 'flaky-goal').length, 1);
}));

test('flaky unnamed: a ship suite red once with no test name logs no test named', () => withRepo(async (f) => {
  makeBranch(f);
  const counter = join(f.dir, 'counter.txt');
  const code = "const fs=require('node:fs');const c=process.argv[1];if(fs.existsSync(c))process.exit(0);fs.writeFileSync(c,'1');console.log('boom');process.exit(1)";
  const lines: string[] = [];
  const r = await ship(opts(f, { config: cfg([process.execPath, '-e', code, counter]), now: () => 9100, log: (l) => lines.push(l) }));
  assert.equal(r.state, 'shipped');
  assert.ok(lines.includes('ship p1 flaky: no test named'));
  const flaky = read(ledgerFile(f.root)).filter((e) => e.kind === 'flaky');
  assert.deepEqual(flaky, [{ kind: 'flaky', at: 9100, plan: 'p1', where: 'ship', tests: '' }]);
}));

test('red twice: a ship suite red twice is red with the output of both runs', () => withRepo(async (f) => {
  makeBranch(f);
  const counter = join(f.dir, 'count.txt');
  writeFileSync(counter, '0');
  const before = mainHead(f);
  const r = await ship(opts(f, { config: cfg(countingSuite(counter)) }));
  assert.equal(r.state, 'red');
  if (r.state !== 'red') return;
  assert.ok(r.output.indexOf('run-1') >= 0);
  assert.ok(r.output.indexOf('run-2') > r.output.indexOf('run-1'));
  assert.equal(mainHead(f), before);
}));

// Files that main holds before a branch begins, committed on main.
function onMain(f: Fixture, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) write(f.root, rel, text);
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-q', '-m', 'main files']);
}

const PRINCIPLE_RECOMMENDATION = 'Yes, when every session should work by this from now on: the suite is green and every checkpoint is done.';

test('principle gate add: a branch that adds a principle file parks with the principle question and main does not move', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'principles/x.md': 'Rule x.\n' } });
  const before = mainHead(f);
  const r = await ship(opts(f));
  assert.deepEqual(r, {
    state: 'parked',
    question: `Plan p1 adds or removes a principle: principles/x.md. A principle is learned or removed only when the owner says yes. Merge it into ${f.main}?`,
    recommendation: PRINCIPLE_RECOMMENDATION,
  });
  assert.equal(mainHead(f), before);
}));

test('principle gate delete: a branch that deletes a principle file parks with the principle question', () => withRepo(async (f) => {
  onMain(f, { 'principles/a.md': 'Rule a.\n' });
  makeBranch(f);
  git(f.root, ['checkout', '-q', 'selfwind/p1']);
  git(f.root, ['rm', '-q', 'principles/a.md']);
  git(f.root, ['commit', '-q', '-m', 'drop principle']);
  git(f.root, ['checkout', '-q', f.main]);
  const before = mainHead(f);
  const r = await ship(opts(f));
  assert.equal(r.state, 'parked');
  if (r.state !== 'parked') return;
  assert.ok(r.question.includes('principles/a.md'));
  assert.ok(r.question.startsWith('Plan p1 adds or removes a principle: principles/a.md.'));
  assert.equal(mainHead(f), before);
}));

test('principle gate approved: an approved merge ships a branch that adds a principle file', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'principles/x.md': 'Rule x.\n' } });
  const before = mainHead(f);
  const r = await ship(opts(f, { approved: ['merge'] }));
  assert.equal(r.state, 'shipped');
  assert.notEqual(mainHead(f), before);
}));

test('principle gate edit: a branch that only edits a principle file ships with no approval', () => withRepo(async (f) => {
  onMain(f, { 'principles/a.md': 'Rule a.\n' });
  makeBranch(f, { extra: { 'principles/a.md': 'Rule a, changed.\n' } });
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
}));

test('principle gate other: a file in a subfolder, with another ending or in another principles folder does not make the merge wait', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'principles/notes.txt': 'n\n', 'principles/deep/x.md': 'x\n', 'docs/principles/x.md': 'x\n' } });
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
}));

test('principle gate files: the question names each added and deleted principle file in the order of the paths', () => withRepo(async (f) => {
  onMain(f, { 'principles/a.md': 'Rule a.\n' });
  makeBranch(f, { extra: { 'principles/c.md': 'c\n', 'principles/b.md': 'b\n' } });
  git(f.root, ['checkout', '-q', 'selfwind/p1']);
  git(f.root, ['rm', '-q', 'principles/a.md']);
  git(f.root, ['commit', '-q', '-m', 'drop principle']);
  git(f.root, ['checkout', '-q', f.main]);
  const r = await ship(opts(f));
  assert.equal(r.state, 'parked');
  if (r.state !== 'parked') return;
  assert.ok(r.question.includes('principles/a.md, principles/b.md, principles/c.md'));
}));

test('principle gate main moved: a principle that main gained after the branch began does not make the merge wait', () => withRepo(async (f) => {
  makeBranch(f);
  onMain(f, { 'principles/b.md': 'b\n' });
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
}));

test('principle gate shipped before: a plan shipped before keeps the question about merging again', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'principles/x.md': 'Rule x.\n' } });
  append(ledgerFile(f.root), { kind: 'shipped', at: 1, plan: 'p1', started_at: 1 });
  const r = await ship(opts(f));
  assert.equal(r.state, 'parked');
  if (r.state !== 'parked') return;
  assert.ok(r.question.startsWith('Plan p1 was shipped before'));
}));

test('principle gate with gates: the principle question comes before the question of the merge gate', () => withRepo(async (f) => {
  makeBranch(f, { extra: { 'principles/x.md': 'Rule x.\n' } });
  const r = await ship(opts(f, { config: cfg(SUITE_GREEN, ['merge']) }));
  assert.equal(r.state, 'parked');
  if (r.state !== 'parked') return;
  assert.ok(r.question.startsWith('Plan p1 adds or removes a principle: principles/x.md.'));
  assert.equal(r.recommendation, PRINCIPLE_RECOMMENDATION);
}));

// The step lines of a plan's ship with the name `step`.
function stepsOf(f: Fixture, step: string): Step[] {
  return read(ledgerFile(f.root)).filter((e): e is Step => e.kind === 'step' && e.step === step);
}

test('ship steps: a ship writes a suite step line and then a merge step line, both of the plan with an empty checkpoint and outcome ok, before its shipped line', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f));
  assert.equal(r.state, 'shipped');
  const entries = read(ledgerFile(f.root));
  const steps = entries.filter((e): e is Step => e.kind === 'step');
  assert.deepEqual(steps.map((s) => s.step), ['suite', 'merge']);
  for (const s of steps) {
    assert.equal(s.plan, 'p1');
    assert.equal(s.checkpoint, '');
    assert.equal(s.outcome, 'ok');
  }
  const merge = entries.findIndex((e) => e.kind === 'step' && e.step === 'merge');
  const shipped = entries.findIndex((e) => e.kind === 'shipped');
  assert.ok(merge >= 0 && shipped > merge);
}));

test('ship steps red: a suite that is red twice writes two suite step lines with outcome failed and no merge step line', () => withRepo(async (f) => {
  makeBranch(f);
  const r = await ship(opts(f, { config: cfg(SUITE_RED) }));
  assert.equal(r.state, 'red');
  const steps = read(ledgerFile(f.root)).filter((e): e is Step => e.kind === 'step');
  assert.deepEqual(steps.map((s) => [s.step, s.outcome]), [['suite', 'failed'], ['suite', 'failed']]);
}));

test('ship steps merge failed: a merge conflict, a failed push to a plain remote, and a failed push, pr create, pr merge or pull on GitHub each write one merge step line with outcome failed', async () => {
  await withRepo(async (f) => {
    makeBranch(f, { extra: { 'shared.txt': 'branch\n' } });
    write(f.root, 'shared.txt', 'main\n');
    git(f.root, ['add', '-A']);
    git(f.root, ['commit', '-q', '-m', 'main change']);
    assert.equal((await ship(opts(f))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    addBare(f);
    git(f.root, ['remote', 'add', 'origin', join(f.dir, 'missing.git')]);
    assert.equal((await ship(opts(f))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    git(f.root, ['config', `url.${join(f.dir, 'missing.git').replace(/\\/g, '/')}.insteadOf`, GITHUB_URL]);
    git(f.root, ['remote', 'add', 'origin', GITHUB_URL]);
    assert.equal((await ship(opts(f, { hub: () => ({ code: 0, output: '' }) }))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    githubRemote(f);
    const hub: Hub = () => ({ code: 1, output: 'HTTP 500' });
    assert.equal((await ship(opts(f, { hub }))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    githubRemote(f);
    const hub: Hub = (args) => (args[1] === 'merge' ? { code: 1, output: 'merge refused' } : { code: 0, output: '' });
    assert.equal((await ship(opts(f, { hub }))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    githubRemote(f);
    write(f.root, 'local.txt', 'local\n');
    git(f.root, ['add', '-A']);
    git(f.root, ['commit', '-q', '-m', 'local change']);
    const hub: Hub = (args) => {
      if (args[1] === 'merge') playGitHubMerge(f);
      return { code: 0, output: '' };
    };
    assert.equal((await ship(opts(f, { hub }))).state, 'failed');
    assert.deepEqual(stepsOf(f, 'merge').map((s) => s.outcome), ['failed']);
  });
});

test('ship steps merge time: on GitHub, a pr merge during which the clock moves 5000 ms gives a merge step line with a wall clock of 5000 ms or more', () => withRepo(async (f) => {
  makeBranch(f);
  githubRemote(f);
  let t = 1000;
  const now = (): number => (t += 1);
  const hub: Hub = (args) => {
    if (args[1] === 'merge') {
      playGitHubMerge(f);
      t += 5000;
    }
    return { code: 0, output: '' };
  };
  const r = await ship(opts(f, { hub, now }));
  assert.equal(r.state, 'shipped');
  const merge = stepsOf(f, 'merge');
  assert.equal(merge.length, 1);
  assert.ok((merge[0]?.wall_ms ?? 0) >= 5000);
}));

test('ship steps none: a ship that is not ready, already shipped or has no suite writes no step line, and one parked at the gate writes no merge step line', async () => {
  const stepCount = (f: Fixture): number => read(ledgerFile(f.root)).filter((e) => e.kind === 'step').length;
  await withRepo(async (f) => {
    makeBranch(f, { status: 'open' });
    assert.equal((await ship(opts(f))).state, 'not-ready');
    assert.equal(stepCount(f), 0);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    assert.equal((await ship(opts(f, { config: cfg(null) }))).state, 'parked');
    assert.equal(stepCount(f), 0);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    assert.equal((await ship(opts(f))).state, 'shipped');
    const before = stepCount(f);
    assert.equal((await ship(opts(f))).state, 'shipped');
    assert.equal(stepCount(f), before);
  });
  await withRepo(async (f) => {
    makeBranch(f);
    const r = await ship(opts(f, { config: cfg(SUITE_GREEN, ['merge']) }));
    assert.equal(r.state, 'parked');
    assert.deepEqual(stepsOf(f, 'suite').map((s) => s.outcome), ['ok']);
    assert.equal(stepsOf(f, 'merge').length, 0);
  });
});
