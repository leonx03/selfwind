import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEARN_FROM, append, ledgerFile } from '../src/ledger.ts';
import type { Entry, Learn, Touch } from '../src/ledger.ts';
import { writeRepos } from '../src/repos.ts';
import { touchLines } from '../src/touches.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 12);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

function touch(at: number, plan = '0080-a', what = 'answer q1'): Touch {
  return { kind: 'touch', at, plan, what };
}

function learn(t: Touch, over: Partial<Learn>): Learn {
  return {
    kind: 'learn', at: t.at + 1000, plan: t.plan, what: t.what, touch_at: t.at,
    verdict: 'needed', cause: '', prevention: '', covered: '', goal: '', ...over,
  };
}

function day(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

function scratch(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function drop(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

// The environment of a child that runs the real entry point with a home of its own.
function envFor(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

function runSync(args: string[], cwd: string, home: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('touches none: no touch in seven days gives no line', () => {
  assert.deepEqual(touchLines([], NOW), []);
  assert.deepEqual(touchLines([touch(NOW - 8 * DAY)], NOW), []);
});

test('touches list: each touch of the last seven days shows its verdict', () => {
  const old = touch(NOW - 8 * DAY, '0079-old', 'answer q0');
  const first = touch(NOW - 6 * DAY, '0080-a', 'answer q1');
  const second = touch(NOW - 2 * DAY, '0081-b', 'approve gate');
  const entries: Entry[] = [
    second,
    learn(second, { verdict: 'avoidable', cause: 'same cause', covered: 'g-1' }),
    old,
    first,
    learn(first, { verdict: 'avoidable', cause: 'the gate was not explained', goal: 'g-9' }),
  ];
  assert.deepEqual(touchLines(entries, NOW), [
    'touches, last 7 days: 2',
    '  2026-12-04 0080-a answer q1: avoidable: the gate was not explained (goal g-9)',
    '  2026-12-08 0081-b approve gate: avoidable: same cause (covered by g-1)',
  ]);
});

test('touches needed: a needed touch without a cause shows needed', () => {
  const bare = touch(NOW - DAY, '0082-c', 'approve gate');
  const explained = touch(NOW - 2 * DAY, '0083-d', 'answer q2');
  const entries: Entry[] = [
    bare,
    learn(bare, { verdict: 'needed' }),
    explained,
    learn(explained, { verdict: 'needed', cause: 'the scope of a goal' }),
  ];
  assert.deepEqual(touchLines(entries, NOW), [
    'touches, last 7 days: 2',
    `  ${day(NOW - 2 * DAY)} 0083-d answer q2: needed: the scope of a goal`,
    `  ${day(NOW - DAY)} 0082-c approve gate: needed`,
  ]);
});

test('touches unlearned: a touch without a learn line says so', () => {
  const now = LEARN_FROM + DAY;
  const before = touch(LEARN_FROM - DAY, '0070-e', 'answer q3');
  const fresh = touch(LEARN_FROM + DAY / 2, '0071-f', 'reply');
  const failed = touch(LEARN_FROM + DAY / 4, '0072-g', 'approve gate');
  const entries: Entry[] = [
    before,
    fresh,
    failed,
    learn(failed, { verdict: 'unread', cause: 'the session gave no verdict' }),
  ];
  assert.deepEqual(touchLines(entries, now), [
    'touches, last 7 days: 3',
    `  ${day(LEARN_FROM - DAY)} 0070-e answer q3: before learning began`,
    `  ${day(LEARN_FROM + DAY / 4)} 0072-g approve gate: unread: the session gave no verdict`,
    `  ${day(LEARN_FROM + DAY / 2)} 0071-f reply: not learned yet`,
  ]);
});

test('touches status: selfwind status prints the touches of the repo', () => {
  const dir = scratch('touches-repo-');
  const home = scratch('touches-home-');
  try {
    const at = Math.max(Date.now() - 1000, LEARN_FROM);
    append(ledgerFile(dir), touch(at, '0080-a', 'answer q1'));
    append(ledgerFile(dir), learn(touch(at, '0080-a', 'answer q1'), { verdict: 'avoidable', cause: 'no cause', goal: 'g-1' }));
    const r = runSync(['status'], dir, home);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, `no plans\n\ntouches, last 7 days: 1\n  ${day(at)} 0080-a answer q1: avoidable: no cause (goal g-1)\n`);
  } finally {
    drop(dir);
    drop(home);
  }
});

test('touches status plans: the touch lines come after the plan lines', () => {
  const dir = scratch('touches-plans-');
  const home = scratch('touches-home-');
  try {
    mkdirSync(join(dir, 'plans'));
    writeFileSync(join(dir, 'plans', '0080-a.md'), '# Plan\n');
    const at = Math.max(Date.now() - 1000, LEARN_FROM);
    append(ledgerFile(dir), touch(at, '0080-a', 'answer q1'));
    const r = runSync(['status'], dir, home);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^Ready +0080-a[^\n]*\n\ntouches, last 7 days: 1\n {2}\d{4}-\d{2}-\d{2} 0080-a answer q1: not learned yet\n$/);
  } finally {
    drop(dir);
    drop(home);
  }
});

test('touches status quiet: no recent touch leaves status as it was', () => {
  const dir = scratch('touches-quiet-');
  const home = scratch('touches-home-');
  try {
    append(ledgerFile(dir), touch(Date.now() - 8 * DAY));
    const r = runSync(['status'], dir, home);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'no plans\n');
  } finally {
    drop(dir);
    drop(home);
  }
});

test('touches status all: each repo on the list shows its touches', () => {
  const withTouch = scratch('touches-a-');
  const without = scratch('touches-b-');
  const home = scratch('touches-home-');
  const other = scratch('touches-other-');
  try {
    const at = Math.max(Date.now() - 1000, LEARN_FROM);
    append(ledgerFile(withTouch), touch(at, '0080-a', 'answer q1'));
    writeRepos([{ path: withTouch, branch: 'main' }, { path: without, branch: 'main' }], home);
    const r = runSync(['status', '--all'], other, home);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`\n${withTouch}\n  touches, last 7 days: 1\n    ${day(at)} 0080-a answer q1: not learned yet\n`), r.stdout);
    assert.ok(r.stdout.indexOf(`${withTouch}  main`) < r.stdout.indexOf(`\n${withTouch}\n  touches`), r.stdout);
    assert.equal(r.stdout.includes(`
${without}
  touches`), false);
  } finally {
    drop(withTouch);
    drop(without);
    drop(home);
    drop(other);
  }
});

test('touches unreadable: a ledger that does not read is named under its repo', () => {
  const broken = scratch('touches-broken-');
  const home = scratch('touches-home-');
  const other = scratch('touches-other-');
  try {
    mkdirSync(ledgerFile(broken), { recursive: true });
    writeRepos([{ path: broken, branch: 'main' }], home);
    const r = runSync(['status', '--all'], other, home);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`\\n${broken.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}\\n  touches do not read: `));
  } finally {
    drop(broken);
    drop(home);
    drop(other);
  }
});
