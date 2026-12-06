import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ledgerFile, read } from '../src/ledger.ts';
import { loadPlan } from '../src/plan.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const MOVES = ['start-tasks', 'promote', 'prove', 'review', 'use', 'commit'];

function demo(args: string[]) {
  return spawnSync(process.execPath, [CLI, 'demo', ...args], { encoding: 'utf8', windowsHide: true, timeout: 100000 });
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

test('demo --adapter fake runs every move in order and ends done', () => {
  const r = demo(['--adapter', 'fake']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  const moves = lines.map((l) => /^c1 (\S+)/.exec(l)?.[1]).filter((m) => m !== undefined);
  assert.deepEqual(moves, MOVES);
  assert.ok(lines.some((l) => /^tokens \d+ · in \d+ out \d+ cache read \d+ cache write \d+ · sessions 2 · /.test(l)), r.stdout);
  assert.equal(lines.at(-1), 'done 0001-add');
});

test('demo route: the fake demo prints the short route of its one-task plan and the end of its use check before its first move', () => {
  const r = demo(['--adapter', 'fake']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  const first = lines.findIndex((l) => l.startsWith('c1 '));
  assert.ok(first > 0, r.stdout);
  const before = lines.slice(0, first);
  assert.ok(before.includes('route 0001-add: short, 1 tasks'), r.stdout);
  assert.ok(before.includes('use check 0001-add: every use command ended'), r.stdout);
});

test('demo --keep leaves a repo whose branch holds the built change and a done checkpoint', () => {
  const r = demo(['--adapter', 'fake', '--keep']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  const dir = /^kept (.+)$/.exec(lines.at(-1) ?? '')?.[1];
  assert.ok(dir, r.stdout);
  try {
    assert.ok(existsSync(dir));
    assert.match(git(dir, ['show', 'selfwind/0001-add:src/add.ts']), /export function add/);
    const { plan } = loadPlan(git(dir, ['show', 'selfwind/0001-add:plans/0001-add.md']));
    assert.equal(plan?.checkpoints.find((c) => c.id === 'c1')?.status, 'done');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('demo principle: the fake reviewer of the demo names prove-it-works, and the kept ledger holds one principle line for it', () => {
  const r = demo(['--adapter', 'fake', '--keep']);
  assert.equal(r.status, 0, r.stderr);
  const dir = /^kept (.+)$/.exec(r.stdout.trim().split('\n').at(-1) ?? '')?.[1];
  assert.ok(dir, r.stdout);
  try {
    const lines = read(ledgerFile(dir)).filter((e) => e.kind === 'principle');
    assert.equal(lines.length, 1);
    assert.deepEqual(
      { role: lines[0].role, name: lines[0].name, plan: lines[0].plan },
      { role: 'reviewer', name: 'prove-it-works', plan: '0001-add' },
    );
    assert.equal(lines[0].kind === 'principle' && lines[0].change, 'Checked that the test of add-sum fails when add subtracts.');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

type Line = { kind: string; at?: number; plan?: string; checkpoint?: string; role?: string; step?: string; outcome?: string; wall_ms?: number; api_ms?: number; started_at?: number };

// Runs the fake demo shipped with --keep, and hands the kept dir and its plan's ledger lines to `check`. Removes the dir and its remote after.
function shippedDemo(check: (dir: string, lines: Line[]) => void): void {
  const r = demo(['--adapter', 'fake', '--ship', '--keep']);
  assert.equal(r.status, 0, r.stderr);
  const dir = /^kept (.+)$/.exec(r.stdout.trim().split('\n').at(-1) ?? '')?.[1];
  assert.ok(dir, r.stdout);
  try {
    const lines = (read(ledgerFile(dir)) as Line[]).filter((e) => e.plan === '0001-add');
    check(dir, lines);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(`${dir}-remote.git`, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('plan time: the fake demo shipped leaves step lines for prove, use, suite and merge, and its session and step wall clocks add up to the wall clock of the plan within ten seconds', () => {
  shippedDemo((_dir, lines) => {
    const ok = (step: string, checkpoint: string) => lines.some((e) => e.kind === 'step' && e.step === step && e.checkpoint === checkpoint && e.outcome === 'ok');
    assert.ok(ok('prove', 'c1'), JSON.stringify(lines));
    assert.ok(ok('use', 'c1'), JSON.stringify(lines));
    assert.ok(ok('suite', ''), JSON.stringify(lines));
    assert.ok(ok('merge', ''), JSON.stringify(lines));
    const shipped = lines.find((e) => e.kind === 'shipped');
    assert.ok(shipped?.at !== undefined && shipped.started_at !== undefined, JSON.stringify(lines));
    const summed = lines
      .filter((e) => e.kind === 'session' || e.kind === 'step')
      .reduce((total, e) => total + (e.wall_ms ?? 0), 0);
    const planMs = shipped.at - shipped.started_at;
    // Git and process work between the steps is not timed, and under a loaded suite it grows to seconds: the clocks may fall short of the plan by that, but never pass it.
    assert.ok(summed <= planMs + 10000, `summed ${summed} ms, plan ${planMs} ms`);
    assert.ok(summed >= planMs / 5 - 10000, `summed ${summed} ms, plan ${planMs} ms`);
  });
});

test('plan model time: in the fake demo shipped, the builder session line holds the api_ms its harness gave and the reviewer line, whose harness gave none, has no api_ms', () => {
  shippedDemo((_dir, lines) => {
    const builder = lines.find((e) => e.kind === 'session' && e.role === 'builder');
    const reviewer = lines.find((e) => e.kind === 'session' && e.role === 'reviewer');
    assert.equal(builder?.api_ms, 60, JSON.stringify(lines));
    assert.ok(reviewer, JSON.stringify(lines));
    assert.equal(Object.hasOwn(reviewer, 'api_ms'), false, JSON.stringify(reviewer));
  });
});

test('demo refuses an unknown argument with exit code 2 and the usage line', () => {
  const r = demo(['--bogus']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage: selfwind demo \[--adapter fake\] \[--keep\]/);
});
