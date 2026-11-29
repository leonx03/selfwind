import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prove, recover, run } from '../src/proof.ts';

const CHECK = ['node', 'check.mjs'];
const MUT = { file: 'value.mjs', find: 'value = 1;', replace: 'value = 2;' };

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'proof-'));
  writeFileSync(join(dir, 'value.mjs'), 'export const value = 1;\n');
  writeFileSync(join(dir, 'check.mjs'), "import { value } from './value.mjs';\nif (value !== 1) process.exit(1);\n");
  return dir;
}

test('proof holds when the test passes, the change fails it and the file is back byte for byte', async () => {
  const dir = fixture();
  try {
    const before = readFileSync(join(dir, 'value.mjs'));
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, true, r.detail);
    assert.equal(r.step, 'done');
    assert.deepEqual(readFileSync(join(dir, 'value.mjs')), before);
    assert.equal(existsSync(join(dir, '.selfwind', 'mutation.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('failing test on the unchanged code is refused', async () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'value.mjs'), 'export const value = 3;\n');
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'test');
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 3;\n');
    const missing = await prove({ test: ['no-such-program-for-selfwind'], mutation: MUT }, { cwd: dir });
    assert.equal(missing.ok, false);
    assert.equal(missing.step, 'test');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('weak test: a test that still passes with the change is refused', async () => {
  const dir = fixture();
  try {
    const weak = { file: 'value.mjs', find: 'value = 1;', replace: 'value = 1; /* same */' };
    const r = await prove({ test: CHECK, mutation: weak }, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'mutant');
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 1;\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('not unique: a find text that occurs twice, overlapping or not at all is refused', async () => {
  const dir = fixture();
  try {
    const cases = [
      { text: 'export const value = 1;\n// value = 1;\n', mutation: MUT },
      { text: 'aaa', mutation: { file: 'value.mjs', find: 'aa', replace: 'b' } },
      { text: 'export const value = 1;\n', mutation: { file: 'value.mjs', find: 'nope', replace: 'b' } },
    ];
    for (const c of cases) {
      writeFileSync(join(dir, 'value.mjs'), c.text);
      const r = await prove({ test: ['node', '-e', ''], mutation: c.mutation }, { cwd: dir });
      assert.equal(r.ok, false, c.text);
      assert.equal(r.step, 'mutation', c.text);
      assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), c.text);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file that is not UTF-8 is refused untouched', async () => {
  const dir = fixture();
  try {
    const bytes = Buffer.concat([Buffer.from('export const value = 1;\n// '), Buffer.from([0xe9]), Buffer.from('\n')]);
    writeFileSync(join(dir, 'value.mjs'), bytes);
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'mutation');
    assert.deepEqual(readFileSync(join(dir, 'value.mjs')), bytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a setup error is a failed proof, not a crash', async () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, '.selfwind'), 'not a directory');
    const before = readFileSync(join(dir, 'value.mjs'));
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'mutation');
    assert.deepEqual(readFileSync(join(dir, 'value.mjs')), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('recover drops a journal whose file is in a missing directory', () => {
  const dir = fixture();
  try {
    mkdirSync(join(dir, '.selfwind'));
    const journal = join(dir, '.selfwind', 'mutation.json');
    writeFileSync(journal, JSON.stringify({ file: 'nodir/a.mjs', original: 'x', changed: 'y' }));
    assert.equal(recover(dir), null);
    assert.equal(existsSync(journal), false);

    writeFileSync(join(dir, 'x'), 'a regular file');
    writeFileSync(journal, JSON.stringify({ file: 'x/a.mjs', original: 'x', changed: 'y' }));
    assert.equal(recover(dir), null);
    assert.equal(existsSync(journal), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prove stops with a restore failure when recover cannot read, and keeps the journal', async () => {
  const dir = fixture();
  try {
    mkdirSync(join(dir, 'a.dir'));
    mkdirSync(join(dir, '.selfwind'));
    const journal = join(dir, '.selfwind', 'mutation.json');
    writeFileSync(journal, JSON.stringify({ file: 'a.dir', original: 'x', changed: 'y' }));
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'restore');
    assert.equal(r.testMs, 0);
    assert.equal(existsSync(journal), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('recover leaves a file alone that was edited after the run', () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'value.mjs'), 'export const value = 5;\n');
    mkdirSync(join(dir, '.selfwind'));
    const journal = join(dir, '.selfwind', 'mutation.json');
    writeFileSync(journal, JSON.stringify({ file: 'value.mjs', original: 'export const value = 1;\n', changed: 'export const value = 2;\n' }));
    assert.equal(recover(dir), null);
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 5;\n');
    assert.equal(existsSync(journal), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('proof holds for a file with a BOM, CRLF line ends and a non-ASCII comment', async () => {
  const dir = fixture();
  try {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('export const value = 1;\r\n// café ✓\r\n')]);
    writeFileSync(join(dir, 'value.mjs'), bytes);
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, true, r.detail);
    assert.deepEqual(readFileSync(join(dir, 'value.mjs')), bytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('recover runs first in prove: a killed run leaves a proof that holds', async () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'value.mjs'), 'export const value = 2;\n');
    mkdirSync(join(dir, '.selfwind'));
    const journal = join(dir, '.selfwind', 'mutation.json');
    writeFileSync(journal, JSON.stringify({ file: 'value.mjs', original: 'export const value = 1;\n', changed: 'export const value = 2;\n' }));
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir });
    assert.equal(r.ok, true, r.detail);
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 1;\n');
    assert.equal(existsSync(journal), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('recover restores a file left changed by a killed run and removes the journal', () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'value.mjs'), 'export const value = 2;\n');
    mkdirSync(join(dir, '.selfwind'));
    const journal = join(dir, '.selfwind', 'mutation.json');
    writeFileSync(journal, JSON.stringify({ file: 'value.mjs', original: 'export const value = 1;\n', changed: 'export const value = 2;\n' }));
    assert.equal(recover(dir), 'value.mjs');
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 1;\n');
    assert.equal(existsSync(journal), false);
    assert.equal(recover(dir), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('recover ignores a journal it cannot trust', () => {
  const dir = fixture();
  try {
    const work = join(dir, 'work');
    mkdirSync(join(work, '.selfwind'), { recursive: true });
    const journal = join(work, '.selfwind', 'mutation.json');
    writeFileSync(journal, '{"file": "value.mjs", "orig');
    assert.equal(recover(work), null);
    assert.equal(existsSync(journal), false);

    writeFileSync(journal, JSON.stringify({ file: '../outside.txt', original: 'x' }));
    assert.equal(recover(work), null);
    assert.equal(existsSync(journal), false);
    assert.equal(existsSync(join(dir, 'outside.txt')), false);
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 1;\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('no shell: arguments with shell characters arrive unchanged', async () => {
  const dir = fixture();
  try {
    const r = await run(['node', '-e', 'process.stdout.write(process.argv[1])', 'a && echo b'], { cwd: dir });
    assert.equal(r.output, 'a && echo b');
    const injected = await run(['node & echo x'], { cwd: dir });
    assert.equal(injected.code, null);
    assert.equal(injected.output.split(/\r?\n/).includes('x'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deadline: a child that hangs is stopped, is dead, and is reported as timed out', async () => {
  const dir = fixture();
  try {
    const t0 = Date.now();
    const script = "require('fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 8000)";
    const r = await run(['node', '-e', script], { cwd: dir, timeoutMs: 1000 });
    const took = Date.now() - t0;
    assert.equal(r.timedOut, true);
    assert.ok(took < 5000, `run took ${took} ms`);
    const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    let gone = false;
    for (let i = 0; i < 20 && !gone; i++) {
      try {
        process.kill(pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch {
        gone = true;
      }
    }
    assert.equal(gone, true, `process ${pid} is still running`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file outside the working directory is refused', async () => {
  const dir = fixture();
  try {
    const work = join(dir, 'work');
    mkdirSync(work);
    writeFileSync(join(dir, 'victim.txt'), 'value = 1;\n');
    const r = await prove({ test: ['node', '-e', ''], mutation: { file: '../victim.txt', find: 'value = 1;', replace: 'value = 2;' } }, { cwd: work });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'mutation');
    assert.equal(readFileSync(join(dir, 'victim.txt'), 'utf8'), 'value = 1;\n');
    const spaced = await prove({ test: ['node', '-e', ''], mutation: { file: 'inner/.. /victim.txt', find: 'value = 1;', replace: 'value = 2;' } }, { cwd: work });
    assert.equal(spaced.ok, false);
    assert.equal(spaced.step, 'mutation');
    assert.equal(readFileSync(join(dir, 'victim.txt'), 'utf8'), 'value = 1;\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deadline: a timed-out run stops the whole process tree, grandchild included', async () => {
  // On Windows a child that is not detached dies with its parent anyway, so it must be detached to test /T; on POSIX a detached child leaves the group the kill targets.
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'parent.mjs'), "import { spawn } from 'node:child_process';\nimport { writeFileSync } from 'node:fs';\nspawn(process.execPath, ['child.mjs'], { stdio: 'ignore', detached: process.platform === 'win32' }).unref();\nwriteFileSync('pid', String(process.pid));\nsetTimeout(() => {}, 8000);\n");
    writeFileSync(join(dir, 'child.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('gpid', String(process.pid));\nsetTimeout(() => {}, 8000);\n");
    const r = await run(['node', 'parent.mjs'], { cwd: dir, timeoutMs: 1500 });
    assert.equal(r.timedOut, true);
    for (const name of ['pid', 'gpid']) {
      const pid = Number(readFileSync(join(dir, name), 'utf8'));
      let gone = false;
      for (let i = 0; i < 30 && !gone; i++) {
        try {
          process.kill(pid, 0);
          await new Promise((resolve) => setTimeout(resolve, 100));
        } catch {
          gone = true;
        }
      }
      assert.equal(gone, true, `${name} process ${pid} is still running`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deadline: a test command that hangs fails the proof at its deadline', async () => {
  const dir = fixture();
  try {
    const r = await prove({ test: ['node', '-e', 'setTimeout(() => {}, 8000)'], mutation: MUT }, { cwd: dir, timeoutMs: 1500 });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'test');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deadline: a changed run that hangs counts as failing, so the proof holds', async () => {
  const dir = fixture();
  try {
    writeFileSync(join(dir, 'check.mjs'), "import { value } from './value.mjs';\nif (value === 2) setTimeout(() => {}, 8000);\nelse if (value !== 1) process.exit(1);\n");
    const r = await prove({ test: CHECK, mutation: MUT }, { cwd: dir, timeoutMs: 1500 });
    assert.equal(r.ok, true, r.detail);
    assert.equal(r.step, 'done');
    assert.equal(readFileSync(join(dir, 'value.mjs'), 'utf8'), 'export const value = 1;\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prove never rejects: an undefined criterion is a failed proof', async () => {
  const dir = fixture();
  try {
    const r = await prove(undefined as never, { cwd: dir });
    assert.equal(r.ok, false);
    assert.equal(r.step, 'mutation');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a malformed criterion is a failed proof, not a crash', async () => {
  const dir = fixture();
  try {
    const bad = { test: ['node', '-e', ''], mutation: { find: 'a', replace: 'b' } } as never;
    const r = await prove(bad, { cwd: dir });
    assert.deepEqual(r, { ok: false, step: 'mutation', detail: 'malformed criterion', testMs: 0, mutantCode: null });
    for (const test of ['node check.mjs', []]) {
      const m = await prove({ test, mutation: MUT } as never, { cwd: dir });
      assert.deepEqual(m, { ok: false, step: 'mutation', detail: 'malformed criterion', testMs: 0, mutantCode: null });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
