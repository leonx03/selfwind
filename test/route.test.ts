import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import { currentRoute, setRoute } from '../src/route.ts';

const PLAN_ID = '0001-add';
const EXIT_OK = [process.execPath, '-e', 'process.exit(0)'];
const EXIT_FAIL = [process.execPath, '-e', 'process.exit(3)'];
const HANG = [process.execPath, '-e', 'setInterval(() => {}, 1000)'];
const SECTIONS = ['Goal', 'Read first', 'Tasks', 'Checkpoints', 'How it runs', 'The proof', 'Review and hand over'];

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

// A plan with one task, one criterion and one open checkpoint per use command given.
function planText(uses: string[][]): string {
  const tasks = uses.map((_, i) => ({ id: `t${i + 1}`, checkpoint: `c${i + 1}`, title: 'Add', owns: [`src/t${i + 1}.ts`], waits: [], why: '' }));
  const cps = uses.map((use, i) => ({ id: `c${i + 1}`, title: 'Add', delivers: 'Adds', use, status: 'open', commit: null, evidence: null }));
  const crits = uses.map((_, i) => ({
    id: `t${i + 1}-a`, task: `t${i + 1}`, claim: 'Adds.', test: ['node', '--test'],
    mutation: { file: `src/t${i + 1}.ts`, intent: 'Break it.', find: 'a', replace: 'b' }, status: 'failed', evidence: null,
  }));
  const body: Record<string, unknown> = { Tasks: tasks, Checkpoints: cps, 'The proof': crits };
  const lines = [`# Plan ${PLAN_ID}`, ''];
  for (const s of SECTIONS) {
    lines.push(`## ${s}`, '');
    if (s in body) lines.push('```json', JSON.stringify(body[s], null, 2), '```', '');
    else lines.push('Text.', '');
  }
  return lines.join('\n');
}

function repo(plan: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-route-'));
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.name', 'selfwind-test']);
  git(dir, ['config', 'user.email', 'test@example.invalid']);
  git(dir, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(dir, '.gitignore'), '.selfwind/\n');
  mkdirSync(join(dir, 'plans'), { recursive: true });
  if (plan !== null) writeFileSync(join(dir, 'plans', `${PLAN_ID}.md`), plan);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'plan']);
  return dir;
}

function branchExists(dir: string): boolean {
  return spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/heads/selfwind/${PLAN_ID}`], { cwd: dir, windowsHide: true }).status === 0;
}

function removeRepo(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function routeLines(dir: string): Entry[] {
  return read(ledgerFile(dir)).filter((e) => e.kind === 'route');
}

function opts(dir: string, log: (line: string) => void = () => {}, useCheckMs = 500) {
  return { root: dir, planId: PLAN_ID, ledger: ledgerFile(dir), now: () => 1000, log, useCheckMs };
}

test('route rule: a plan of one or two tasks takes the short route and a plan of three tasks the normal route', async () => {
  const dir = repo(planText([EXIT_OK]));
  try {
    assert.equal((await setRoute(opts(dir))).route, 'short');
  } finally { removeRepo(dir); }
  const two = repo(planText([EXIT_OK, EXIT_OK]));
  try {
    assert.equal((await setRoute(opts(two))).route, 'short');
  } finally { removeRepo(two); }
  const three = repo(planText([EXIT_OK, EXIT_OK, EXIT_OK]));
  try {
    assert.equal((await setRoute(opts(three))).route, 'normal');
  } finally { removeRepo(three); }
});

test('route line: setting the route appends one route line with the plan, the route and the number of tasks', async () => {
  const dir = repo(planText([EXIT_OK]));
  try {
    await setRoute(opts(dir));
    assert.deepEqual(routeLines(dir), [{ kind: 'route', at: 1000, plan: PLAN_ID, route: 'short', tasks: 1 }]);
  } finally { removeRepo(dir); }
});

test('route line refused: the ledger refuses a route line whose route is not short, normal or short to normal', () => {
  const dir = repo(planText([EXIT_OK]));
  try {
    const bad = { kind: 'route', at: 1, plan: PLAN_ID, route: 'long', tasks: 1 } as unknown as Entry;
    assert.throws(() => append(ledgerFile(dir), bad), /ledger: entry is not valid/);
    assert.deepEqual(routeLines(dir), []);
  } finally { removeRepo(dir); }
});

test('route refuses: setting the route of a plan whose file does not read throws and appends no route line', async () => {
  const missing = repo(null);
  try {
    await assert.rejects(setRoute(opts(missing)));
    assert.deepEqual(routeLines(missing), []);
  } finally { removeRepo(missing); }
  const bad = repo('# Plan 0001-add\n\nnothing here\n');
  try {
    await assert.rejects(setRoute(opts(bad)));
    assert.deepEqual(routeLines(bad), []);
  } finally { removeRepo(bad); }
});

test('route current: the newest route line of a plan decides, and short to normal or no line reads as normal', () => {
  const line = (route: 'short' | 'normal' | 'short to normal', plan = PLAN_ID): Entry => ({ kind: 'route', at: 1, plan, route, tasks: 1 });
  assert.equal(currentRoute([line('normal'), line('short')], PLAN_ID), 'short');
  assert.equal(currentRoute([line('short'), line('short to normal')], PLAN_ID), 'normal');
  assert.equal(currentRoute([line('short'), line('normal')], PLAN_ID), 'normal');
  assert.equal(currentRoute([], PLAN_ID), 'normal');
  assert.equal(currentRoute([line('short', 'other-plan')], PLAN_ID), 'normal');
});

test('use check hang: a use command still running at the deadline gives the hang fact and its log line and leaves no plan branch', async () => {
  const dir = repo(planText([HANG]));
  const logged: string[] = [];
  try {
    const r = await setRoute(opts(dir, (line) => logged.push(line)));
    assert.equal(r.route, 'short');
    assert.ok(r.hung !== null);
    assert.match(r.hung, /c1/);
    assert.match(r.hung, /0\.5 s/);
    assert.ok(r.hung.includes(JSON.stringify(HANG)), r.hung);
    assert.ok(logged.includes('use check 0001-add: c1 still running after 0.5 s'), logged.join('\n'));
    assert.equal(branchExists(dir), false);
  } finally { removeRepo(dir); }
});

test('use check stops: after a use command that hangs, the use command of a later open checkpoint does not run', async () => {
  const marker = join(tmpdir(), `selfwind-route-marker-${process.pid}-${Date.now()}.txt`);
  const writes = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`];
  const dir = repo(planText([HANG, writes]));
  try {
    const r = await setRoute(opts(dir));
    assert.ok(r.hung !== null);
    assert.match(r.hung, /checkpoint c1 /);
    assert.equal(existsSync(marker), false);
  } finally {
    removeRepo(dir);
    rmSync(marker, { force: true });
  }
});

test('use check ends: a use command that ends, even with a failing exit code, passes and leaves the plan branch', async () => {
  const dir = repo(planText([EXIT_FAIL]));
  const logged: string[] = [];
  try {
    const r = await setRoute(opts(dir, (line) => logged.push(line)));
    assert.equal(r.hung, null);
    assert.ok(logged.includes('use check 0001-add: every use command ended'), logged.join('\n'));
    assert.equal(branchExists(dir), true);
  } finally { removeRepo(dir); }
});

test('use check normal: a plan of three tasks runs no use command and gets no plan branch', async () => {
  const marker = join(tmpdir(), `selfwind-route-normal-${process.pid}-${Date.now()}.txt`);
  const writes = [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`];
  const dir = repo(planText([writes, writes, writes]));
  try {
    const r = await setRoute(opts(dir));
    assert.deepEqual(r, { route: 'normal', hung: null });
    assert.equal(existsSync(marker), false);
    assert.equal(branchExists(dir), false);
  } finally {
    removeRepo(dir);
    rmSync(marker, { force: true });
  }
});
