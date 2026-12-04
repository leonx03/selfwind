import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv } from '../src/env.ts';
import { checkRules, escapeName } from '../src/rules.ts';

// The runs start from the clean environment, which drops NODE_TEST_CONTEXT of this test run.
const OPTS = { env: cleanEnv(process.env) };

const NAME = 'the rule holds';
const PASSING = `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${NAME}', () => { assert.equal(1, 1); });\n`;

async function withDir(files: Record<string, string>, fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'rules-'));
  try {
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    mkdirSync(join(dir, 'test'), { recursive: true });
    for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function task(id: string, owns: string[], rules: { rule: string; test: string }[]) {
  return { id, owns, rules };
}

test('rules check missing: a name in no owned file is a miss and nothing runs', async () => {
  await withDir({ 'test/x.test.mjs': "import test from 'node:test';\ntest('other', () => { throw new Error('ran'); });\n" }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses.length, 1);
    assert.ok(misses[0].reason.startsWith('no test named'), misses[0].reason);
  });
});

test('rules check unreadable: a missing file and a directory count 0 and the rest still counts', async () => {
  await withDir({ 'test/x.test.mjs': PASSING }, async (dir) => {
    mkdirSync(join(dir, 'test', 'dir'));
    const misses = await checkRules(dir, [task('t1', ['test/gone.test.mjs', 'test/dir', 'test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.deepEqual(misses, []);
  });
  await withDir({ 'test/other.test.mjs': PASSING }, async (dir) => {
    mkdirSync(join(dir, 'test', 'dir'));
    const misses = await checkRules(dir, [task('t1', ['test/gone.test.mjs', 'test/dir'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses.length, 1);
    assert.ok(misses[0].reason.startsWith('no test named'), misses[0].reason);
  });
});

test('rules check twice: a name in two owned files is a miss that says it stands 2 times', async () => {
  await withDir({ 'test/a.test.mjs': PASSING, 'test/b.test.mjs': PASSING }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/a.test.mjs', 'test/b.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses.length, 1);
    assert.equal(misses[0].reason, `the test name "${NAME}" stands 2 times in the files the task owns`);
  });
});

test('rules check quotes: double quotes and String.raw count, and single plus double count twice', async () => {
  const dq = `import test from 'node:test';\ntest("${NAME}", () => {});\n`;
  const raw = `import test from 'node:test';\ntest(String.raw\`${NAME}\`, () => {});\n`;
  const both = `import test from 'node:test';\ntest('${NAME}', () => {});\ntest("${NAME}", () => {});\n`;
  await withDir({ 'test/x.test.mjs': dq }, async (dir) => {
    assert.deepEqual(await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS), []);
  });
  await withDir({ 'test/x.test.mjs': raw }, async (dir) => {
    assert.deepEqual(await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS), []);
  });
  await withDir({ 'test/x.test.mjs': both }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses[0].reason, `the test name "${NAME}" stands 2 times in the files the task owns`);
  });
});

test('rules check fails: a named test that fails is a miss that says it does not pass', async () => {
  const src = `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${NAME}', () => { assert.equal(1, 2, 'boom here'); });\n`;
  await withDir({ 'test/x.test.mjs': src }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses.length, 1);
    const [first, ...rest] = misses[0].reason.split('\n');
    assert.equal(first, `the test "${NAME}" in test/x.test.mjs does not pass`);
    assert.ok(rest.join('\n').includes('boom here'), misses[0].reason);
  });
});

test('rules check timeout: a named test that waits too long is a miss that says it timed out', async () => {
  const src = `import test from 'node:test';\ntest('${NAME}', async () => { await new Promise((r) => setTimeout(r, 20000)); });\n`;
  await withDir({ 'test/x.test.mjs': src }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], { ...OPTS, timeoutMs: 2000 });
    assert.equal(misses[0].reason, `the test "${NAME}" in test/x.test.mjs timed out`);
  });
});

test('rules check pass: a passing test with parentheses in its name is no miss', async () => {
  const name = 'holds (one) rule';
  const src = `import test from 'node:test';\ntest('${name}', () => {});\n`;
  await withDir({ 'test/x.test.mjs': src }, async (dir) => {
    assert.deepEqual(await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: name }])], OPTS), []);
  });
});

test('rules check escape: each of the fourteen characters gets one backslash', () => {
  assert.equal(escapeName('a\\^$.*+?()[]{}|/b'), 'a\\\\\\^\\$\\.\\*\\+\\?\\(\\)\\[\\]\\{\\}\\|\\/b');
});

test('rules check none ran: a skipped test is a miss that says it ran no test', async () => {
  const src = `import test from 'node:test';\ntest.skip('${NAME}', () => {});\n`;
  await withDir({ 'test/x.test.mjs': src }, async (dir) => {
    const misses = await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS);
    assert.equal(misses[0].reason, `the test "${NAME}" in test/x.test.mjs ran no test`);
  });
});

test('rules check never throws: an owned path that is not a string is one miss for that rule', async () => {
  await withDir({}, async (dir) => {
    const misses = await checkRules(dir, [{ id: 't9', owns: [42 as never], rules: [{ rule: 'r', test: NAME }] }], OPTS);
    assert.equal(misses.length, 1);
    assert.equal(misses[0].task, 't9');
    assert.equal(misses[0].rule, 'r');
    assert.ok(misses[0].reason.startsWith('the rule check failed: '), misses[0].reason);
  });
});

test('rules check old: a task without rules gives no miss and runs nothing', async () => {
  await withDir({}, async (dir) => {
    assert.deepEqual(await checkRules(dir, [{ id: 't1', owns: ['test/gone.test.mjs'] }], OPTS), []);
  });
});

test('rules check order: misses come in the order of the tasks', async () => {
  await withDir({ 'test/x.test.mjs': PASSING }, async (dir) => {
    const misses = await checkRules(dir, [
      task('t1', ['test/x.test.mjs'], [{ rule: 'first', test: 'absent one' }]),
      task('t2', ['test/x.test.mjs'], [{ rule: 'second', test: 'absent two' }]),
    ], OPTS);
    assert.deepEqual(misses.map((m) => [m.task, m.rule, m.test]), [['t1', 'first', 'absent one'], ['t2', 'second', 'absent two']]);
  });
});

test('rules check describe: a passing test inside a describe block, then long output, is no miss', async () => {
  // The noisy test runs after the named one, so its line would fall out of the last 2000 characters of the run's output.
  const noise = "test('noise', () => { console.log('x'.repeat(3000)); });";
  const src = `import test, { describe } from 'node:test';\ndescribe('group', () => { test('${NAME}', () => {}); });\n${noise}\n`;
  await withDir({ 'test/x.test.mjs': src }, async (dir) => {
    assert.deepEqual(await checkRules(dir, [task('t1', ['test/x.test.mjs'], [{ rule: 'r', test: NAME }])], OPTS), []);
  });
});
