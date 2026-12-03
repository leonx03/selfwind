import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  checkStop,
  cutAtWord,
  describeStop,
  failedTests,
  glossOf,
  KIND_LABEL,
  kindOf,
  stopLogFile,
  SUMMARY_MAX,
  whatLine,
  type Stop,
} from '../src/stop.ts';

function freshDir(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), 'stop-')));
}

test('stop tests: spec output gives each failing test with its error and file:line', () => {
  const dir = freshDir();
  try {
    mkdirSync(join(dir, 'test'));
    const body = [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      "test('passes one', () => {",
      '  assert.equal(1, 1);',
      '});',
      "test('breaks the lock', () => {",
      "  throw new Error(\"EPERM: operation not permitted, rmdir 'tmp'\");",
      '});',
      '',
    ].join('\n');
    writeFileSync(join(dir, 'test', 'x.test.ts'), body);
    const line = body.split('\n').findIndex((l) => l.includes('throw new Error')) + 1;
    for (const reporter of ['spec', 'tap']) {
      // Inside node:test the child would emit v8 output unless this variable is cleared.
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const run = spawnSync(
        process.execPath,
        ['--test', `--test-reporter=${reporter}`, 'test/x.test.ts'],
        { cwd: dir, encoding: 'utf8', timeout: 60_000, env },
      );
      const out = `${run.stdout}\n${run.stderr}`;
      const tests = failedTests(out, [dir]);
      assert.equal(tests.length, 1, reporter);
      assert.equal(tests[0].name, 'breaks the lock', reporter);
      // The spec reporter prints "Error: …"; the TAP error value is the message alone.
      if (reporter === 'spec') assert.ok(tests[0].error.startsWith('Error: EPERM'), reporter);
      else assert.ok(tests[0].error.startsWith('EPERM'), reporter);
      assert.equal(tests[0].where, `test/x.test.ts:${line}`, reporter);
      assert.ok(!tests.some((t) => t.name === 'passes one'), reporter);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stop where: the fallbacks when no frame names a test file', () => {
  const base = freshDir();
  try {
    const tap = [
      'not ok 1 - lost file',
      '  ---',
      `  location: '${pathToFileURL(join(base, 'test', 'y.test.ts')).href}:7:3'`,
      '  error: |-',
      '    ENOENT: no such file',
      '  ...',
      '',
    ].join('\n');
    assert.deepEqual(failedTests(tap, [base]), [
      { name: 'lost file', error: 'ENOENT: no such file', where: 'test/y.test.ts:7' },
    ]);

    const spec = [
      'test at C:\\w\\test\\z.test.ts:9:1',
      '✖ broke (3ms)',
      '  Error: boom',
    ].join('\n');
    assert.deepEqual(failedTests(spec, ['c:\\W']), [
      { name: 'broke', error: 'Error: boom', where: 'test/z.test.ts:9' },
    ]);

    assert.deepEqual(failedTests('✖ lone (1ms)\n  TypeError: x', []), [
      { name: 'lone', error: 'TypeError: x', where: '' },
    ]);

    assert.deepEqual(failedTests('✖ framed (1ms)\n    at f (/elsewhere/test/q.test.ts:4:2)', [base]), [
      { name: 'framed', error: '', where: '/elsewhere/test/q.test.ts:4' },
    ]);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('stop gloss: each error gets its rule', () => {
  assert.equal(glossOf('Error: EPERM: x', 'win32'), 'file lock on Windows');
  assert.equal(glossOf('Error: EPERM: x', 'linux'), 'file in use');
  assert.equal(glossOf('EBUSY: resource busy', 'win32'), 'file lock on Windows');
  assert.equal(glossOf('EBUSY: resource busy', 'darwin'), 'file in use');
  assert.equal(glossOf('ENOENT: no such file', 'linux'), 'missing file');
  assert.equal(glossOf('ETIMEDOUT', 'linux'), 'timed out');
  assert.equal(glossOf('the request Timed Out', 'linux'), 'timed out');
  assert.equal(glossOf('Timeout of 2000ms', 'linux'), 'timed out');
  assert.equal(glossOf('AssertionError [ERR_ASSERTION]: x', 'linux'), 'assertion failed');
  assert.equal(glossOf('EPERM and AssertionError', 'linux'), 'file in use');
  assert.equal(glossOf('TypeError: x', 'linux'), null);
  assert.equal(glossOf('SUPEREPERMX', 'linux'), null);
});

test('stop summary: a red suite names the failing test with its gloss and no passed test', () => {
  const plan = 'p';
  const red = `red ${plan}: the suite fails on selfwind/${plan}`;
  const root = 'C:/nowhere/repo';
  const spec = (errors: string[]) => {
    const lines = ['✔ passed one (1ms)'];
    errors.forEach((e, i) => {
      lines.push(`✖ broken ${i + 1} (2ms)`, `  ${e}`);
    });
    return lines.join('\n');
  };
  const LOCK = 'file lock on Windows';
  const FIX = "Fix the failing test on the plan's branch, then run the suite again.";
  const LOCK_LINE = 'Probably a file lock, not a fault in the plan: run the suite again.';
  const NO_NAME = 'The suite fails on selfwind/p, and its output names no failing test.';

  const one = describeStop({
    plan, root, logged: [red, spec(['Error: EPERM: x'])], thrown: null, platform: 'win32',
  });
  assert.equal(one.stop.kind, 'suite-red');
  assert.equal(one.stop.summary, '1 test failed: broken 1 (file lock on Windows)');
  assert.equal(one.recommendation, LOCK_LINE);
  assert.ok(!one.stop.summary.includes('passed one'));

  const linux = describeStop({
    plan, root, logged: [red, spec(['Error: EPERM: x'])], thrown: null, platform: 'linux',
  });
  assert.equal(linux.stop.summary, '1 test failed: broken 1 (file in use)');
  assert.equal(linux.recommendation, FIX);

  const typed = describeStop({
    plan, root, logged: [red, spec(['TypeError: x is not a function'])], thrown: null, platform: 'win32',
  });
  assert.equal(typed.stop.summary, '1 test failed: broken 1');
  assert.equal(typed.recommendation, FIX);

  const two = describeStop({
    plan, root, logged: [red, spec(['Error: EPERM: x', 'Error: EPERM: y'])], thrown: null, platform: 'win32',
  });
  assert.equal(two.stop.summary, '2 tests failed: broken 1 (file lock on Windows) and 1 more');
  assert.equal(two.recommendation, LOCK_LINE);

  const mixed = describeStop({
    plan, root, logged: [red, spec(['Error: EPERM: x', 'TypeError: x'])], thrown: null, platform: 'win32',
  });
  assert.equal(mixed.stop.summary, '2 tests failed: broken 1 (file lock on Windows) and 1 more');
  assert.equal(mixed.recommendation, FIX);

  const none = describeStop({ plan, root, logged: [red, 'no tests here'], thrown: null, platform: 'win32' });
  assert.equal(none.stop.summary, NO_NAME);
  assert.deepEqual(none.stop.tests, []);

  const merge = describeStop({
    plan,
    root,
    logged: ['failed p pull-request: GraphQL: Pull Request has merge conflicts (mergePullRequest)'],
    thrown: null,
  });
  assert.equal(merge.stop.kind, 'merge');
  assert.equal(
    merge.stop.summary,
    'The merge stopped at pull-request: GraphQL: Pull Request has merge conflicts (mergePullRequest)',
  );
  assert.equal(
    merge.recommendation,
    "Merge main into the plan's branch and fix the conflicts, then try the merge again.",
  );

  const empty = describeStop({ plan, root, logged: [], thrown: '' });
  assert.equal(empty.stop.summary, 'no output');
});

test('stop rules: thrown, merge, not ready, main red and otherwise', () => {
  const plan = 'p';
  const root = 'C:/nowhere/repo';
  const MERGE = "Fix the cause on the plan's branch, then try the merge again.";
  const REVERT = 'Find why main went red and fix it, then carry the plan on.';
  const LIMIT = "Wait until the seat's limit resets, then carry the plan on.";
  const STOPPED = 'Read the full log, fix the cause, then carry the plan on.';
  const cases: Array<{
    name: string;
    logged: string[];
    thrown: string | null;
    kind: Stop['kind'];
    summary: string;
    advice: string;
  }> = [
    { name: 'thrown limit', logged: [], thrown: 'You have hit your usage limit', kind: 'limit', summary: 'You have hit your usage limit', advice: LIMIT },
    { name: 'thrown git', logged: [], thrown: 'git failed', kind: 'stopped', summary: 'git failed', advice: STOPPED },
    { name: 'merge', logged: ['failed p push: rejected\nmore'], thrown: null, kind: 'merge', summary: 'The merge stopped at push: rejected', advice: MERGE },
    { name: 'not ready', logged: ['not ready p: c2 is open'], thrown: null, kind: 'stopped', summary: 'The plan is not ready to ship: c2 is open', advice: STOPPED },
    { name: 'main red', logged: ['red main: test x fails'], thrown: null, kind: 'revert', summary: 'Main is red after the merge: test x fails', advice: REVERT },
    { name: 'limit text', logged: ['working', 'session limit reached', '  '], thrown: null, kind: 'limit', summary: 'session limit reached', advice: LIMIT },
    { name: 'no session', logged: ['working', 'no session'], thrown: null, kind: 'stopped', summary: 'no session', advice: STOPPED },
    { name: 'no entries', logged: [], thrown: null, kind: 'stopped', summary: 'no output', advice: STOPPED },
  ];
  for (const c of cases) {
    const r = describeStop({ plan, root, logged: c.logged, thrown: c.thrown, platform: 'linux' });
    assert.equal(r.stop.kind, c.kind, c.name);
    assert.equal(r.stop.summary, c.summary, c.name);
    assert.equal(r.recommendation, c.advice, c.name);
    assert.deepEqual(r.stop.tests, [], c.name);
  }
  const long = describeStop({
    plan, root, logged: [`not ready p: ${'word '.repeat(60)}`], thrown: null,
  });
  assert.ok(long.stop.summary.length <= SUMMARY_MAX);
  assert.ok(long.stop.summary.endsWith('word…'));
});

test('stop cut: at a word, never inside one', () => {
  const cut = cutAtWord('word '.repeat(100), 30);
  assert.ok(cut.endsWith('word…'));
  assert.ok(cut.length <= 30);
  assert.equal(cutAtWord('abc def', 6), 'abc…');
  assert.equal(cutAtWord('one two, three', 10), 'one two…');
  assert.equal(cutAtWord('one two; three', 10), 'one two…');
  assert.equal(cutAtWord('one two: three', 10), 'one two…');
  const single = cutAtWord('x'.repeat(50), 20);
  assert.equal(single, `${'x'.repeat(19)}…`);
  assert.equal(single.length, 20);
  assert.equal(cutAtWord('  short   text  ', 160), 'short text');
});

test('stop kind: a question without a stop field gets its kind from its id or action', () => {
  assert.equal(kindOf({ id: 'park-c1' }), 'review-failed');
  assert.equal(kindOf({ id: 'ship-merge' }), 'merge');
  assert.equal(kindOf({ id: 'ship-suite' }), 'merge');
  assert.equal(kindOf({ id: 'reverted-twice' }), 'revert');
  assert.equal(kindOf({ id: 'stopped' }), 'stopped');
  assert.equal(kindOf({ id: 'stopped-2' }), 'stopped');
  assert.equal(kindOf({ id: 'stopped-x' }), null);
  assert.equal(kindOf({ id: 'act-1', action: {} }), 'manual-action');
  assert.equal(kindOf({ id: 'no-plan' }), null);
  assert.notEqual(checkStop({ kind: 'odd', summary: 's', tests: [] }), null);
  assert.notEqual(checkStop({ kind: 'merge', summary: 's', tests: [], extra: 1 }), null);
});

test('stop check: a valid stop passes and each bad shape is refused', () => {
  const ok = { kind: 'suite-red', summary: 's', tests: [{ name: 'n', error: 'e', where: 'w' }] };
  assert.equal(checkStop(ok), null);
  const bad: unknown[] = [
    null,
    'x',
    { kind: 'merge', summary: 's' },
    { kind: 'odd', summary: 's', tests: [] },
    { kind: 'merge', summary: '  ', tests: [] },
    { kind: 'suite-red', summary: 's', tests: [{ name: '', error: 'e', where: 'w' }] },
    { kind: 'suite-red', summary: 's', tests: [{ name: 'n', error: 'e', where: 'w', extra: 1 }] },
    { kind: 'merge', summary: 's', tests: [], extra: 1 },
  ];
  for (const v of bad) {
    const reason = checkStop(v);
    assert.equal(typeof reason, 'string', JSON.stringify(v));
    assert.ok(reason !== '', JSON.stringify(v));
  }
});

test('stop what: a stop gives its own kind and summary', () => {
  const stop: Stop = { kind: 'merge', summary: 'The merge stopped at push: x', tests: [] };
  assert.equal(kindOf({ id: 'park-c1', stop }), 'merge');
  const limit: Stop = { kind: 'limit', summary: 's', tests: [] };
  assert.equal(kindOf({ id: 'no-plan', action: {}, stop: limit }), 'limit');
  assert.equal(whatLine({ question: 'q', stop }), 'The merge stopped at push: x');
  const long = 'word '.repeat(80);
  assert.equal(whatLine({ question: long }), cutAtWord(long, SUMMARY_MAX));
  assert.equal(whatLine({ question: 'short' }), 'short');
});

test('stop error: a failing test\'s error is cut at a word within the summary limit', () => {
  const long = `Error: ${'word '.repeat(80)}`;
  const [t] = failedTests(`✖ long (1ms)\n  ${long}`, []);
  assert.ok(t.error.length <= SUMMARY_MAX);
  assert.ok(t.error.endsWith('word…'));
  assert.equal(t.error, cutAtWord(long, SUMMARY_MAX));
});

test('stop refuse: a test error or where that is not a string is refused', () => {
  const ok = { kind: 'suite-red', summary: 's', tests: [{ name: 'n', error: 'e', where: 'w' }] };
  assert.equal(checkStop(ok), null);
  const badError = { ...ok, tests: [{ name: 'n', error: 3, where: 'w' }] };
  const badWhere = { ...ok, tests: [{ name: 'n', error: 'e', where: null }] };
  assert.match(checkStop(badError) ?? '', /error/);
  assert.match(checkStop(badWhere) ?? '', /where/);
});

test('stop labels: each kind has its label and the log file is named by its plan', () => {
  assert.deepEqual(KIND_LABEL, {
    'suite-red': 'suite red',
    'review-failed': 'review failed',
    limit: 'limit',
    revert: 'revert',
    merge: 'merge',
    'manual-action': 'manual action',
    stopped: 'stopped',
  });
  assert.equal(stopLogFile('0047-x'), '.selfwind/stops/0047-x.log');
});

test('stop where: the location value of TAP with doubled backslashes gives a path under the base', () => {
  const base = 'C:\\Users\\Me\\repo';
  const tap = [
    'not ok 1 - helper fails',
    '  ---',
    "  location: 'C:\\\\Users\\\\Me\\\\repo\\\\test\\\\w.test.ts:5:1'",
    '  error: "boom"',
    '  ...',
    '',
  ].join('\n');
  assert.deepEqual(failedTests(tap, [base]), [
    { name: 'helper fails', error: 'boom', where: 'test/w.test.ts:5' },
  ]);
});
