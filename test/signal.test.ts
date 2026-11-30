import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claim, endpointName } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import { handOver, readyLine, tellDaemon } from '../src/signal.ts';

// A fresh home, removed by the caller.
function freshHome(): string {
  return mkdtempSync(join(tmpdir(), 'selfwind-signal-'));
}

// Plays the daemon of a home: holds its endpoint and counts the knocks.
async function holdDaemon(home: string, info: string): Promise<{ held: Held; knocks: () => number }> {
  let count = 0;
  const held = await claim(endpointName(home, 'daemon'), { info: () => info, onKnock: () => { count += 1; } });
  if (held === null) throw new Error('the test could not hold the daemon endpoint');
  return { held, knocks: () => count };
}

test('tell: with a daemon the knock arrives and the result is true', async () => {
  const home = freshHome();
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    daemon = await holdDaemon(home, 'pid 1');
    assert.equal(await tellDaemon(home), true);
    assert.equal(daemon.knocks(), 1);
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('tell nobody: without a daemon the result is false', async () => {
  const home = freshHome();
  try {
    assert.equal(await tellDaemon(home), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('tell a silent daemon: a holder that gives an empty line still counts', async () => {
  const home = freshHome();
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    daemon = await holdDaemon(home, '');
    assert.equal(await tellDaemon(home), true);
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('hand over none: without a daemon the answer is none', async () => {
  const home = freshHome();
  const root = join(home, 'repo');
  try {
    writeRepos([{ path: root, branch: 'main' }], home);
    assert.equal(await handOver(root, home), 'none');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('hand over daemon: with a daemon and the root on the list the answer is daemon', async () => {
  const home = freshHome();
  const root = join(home, 'repo');
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    writeRepos([{ path: root, branch: 'main' }], home);
    daemon = await holdDaemon(home, 'pid 1');
    assert.equal(await handOver(root, home), 'daemon');
    assert.equal(daemon.knocks(), 1);
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('hand over case: the root may differ in case on Windows', { skip: process.platform !== 'win32' }, async () => {
  const home = freshHome();
  const root = join(home, 'Repo');
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    writeRepos([{ path: root, branch: 'main' }], home);
    daemon = await holdDaemon(home, 'pid 1');
    assert.equal(await handOver(root.toLowerCase(), home), 'daemon');
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('hand over unlisted: with a daemon and the root not on the list the answer is unlisted', async () => {
  const home = freshHome();
  const root = join(home, 'repo');
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    daemon = await holdDaemon(home, 'pid 1');
    // Another repo on the list, and the root is not on it.
    writeRepos([{ path: join(home, 'other'), branch: 'main' }], home);
    assert.equal(await handOver(root, home), 'unlisted');
    // No list at all.
    rmSync(reposFile(home), { force: true });
    assert.equal(await handOver(root, home), 'unlisted');
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('hand over broken list: a list that cannot be read counts as unlisted', async () => {
  const home = freshHome();
  const root = join(home, 'repo');
  let daemon: { held: Held; knocks: () => number } | null = null;
  try {
    daemon = await holdDaemon(home, 'pid 1');
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(reposFile(home), '{');
    assert.equal(await handOver(root, home), 'unlisted');
  } finally {
    if (daemon) await daemon.held.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('ready lines: the three lines', () => {
  assert.equal(readyLine('p1', 'daemon'), 'ready p1: the daemon carries it on');
  assert.equal(readyLine('p1', 'unlisted'), 'ready p1: a daemon runs, but this repo is not on its list: selfwind repos add');
  assert.equal(readyLine('p1', 'none'), 'ready p1: selfwind queue carries it on');
});
