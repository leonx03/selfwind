import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeDir } from './fixtures/rm.ts';

// A child that holds dir as its working directory until ms have passed.
function hold(dir: string, ms: number): ChildProcess {
  const script = `require('node:fs').writeFileSync('ready', '1'); setTimeout(() => {}, ${ms})`;
  return spawn(process.execPath, ['-e', script], { cwd: dir, stdio: 'ignore', windowsHide: true });
}

async function waitForReady(dir: string): Promise<void> {
  const deadline = Date.now() + 10000;
  while (!existsSync(join(dir, 'ready'))) {
    if (Date.now() > deadline) throw new Error('child never became ready');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  child.kill();
  await exited;
}

test('held directory: removed once the process ends', { skip: process.platform !== 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sw-rm-'));
  const child = hold(dir, 1200);
  try {
    await waitForReady(dir);
    const started = Date.now();
    removeDir(dir);
    assert.ok(Date.now() - started >= 500, 'returned before the process could have ended');
    assert.equal(existsSync(dir), false);
  } finally {
    await stop(child);
    removeDir(dir);
  }
});

test('held directory: gives up after the wait with the error', { skip: process.platform !== 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sw-rm-'));
  const child = hold(dir, 3000);
  try {
    await waitForReady(dir);
    const started = Date.now();
    let thrown: unknown = null;
    try {
      removeDir(dir, 300);
    } catch (e) {
      thrown = e;
    }
    const took = Date.now() - started;
    assert.ok(thrown !== null, 'removeDir did not throw');
    const code = (thrown as { code?: unknown }).code;
    assert.ok(code === 'EPERM' || code === 'EBUSY', `unexpected code ${String(code)}`);
    assert.ok(took >= 300, `gave up after ${took} ms`);
    assert.ok(took <= 1500, `took ${took} ms`);
  } finally {
    await stop(child);
    removeDir(dir);
  }
});

test('a tree with files and directories is removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sw-rm-'));
  mkdirSync(join(dir, 'a', 'b'), { recursive: true });
  writeFileSync(join(dir, 'a', 'b', 'file.txt'), 'x');
  writeFileSync(join(dir, 'top.txt'), 'y');
  removeDir(dir);
  assert.equal(existsSync(dir), false);
});

test('a directory that is not there is no error', () => {
  const dir = join(tmpdir(), `sw-rm-missing-${process.pid}-${Date.now()}`);
  assert.equal(existsSync(dir), false);
  removeDir(dir);
  assert.equal(existsSync(dir), false);
});

test('another error is thrown at once', () => {
  const started = Date.now();
  let thrown: unknown = null;
  try {
    removeDir('bad\0path');
  } catch (e) {
    thrown = e;
  }
  const took = Date.now() - started;
  assert.ok(thrown !== null, 'removeDir did not throw');
  assert.equal((thrown as { code?: unknown }).code, 'ERR_INVALID_ARG_VALUE');
  assert.ok(took < 50, `took ${took} ms`);
});
