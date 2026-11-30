import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { claim, endpointName, knock } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';

const ENDPOINT_URL = pathToFileURL(join(import.meta.dirname, '..', 'src', 'endpoint.ts')).href;

// Every child process a test starts gets this timeout; a test kills its children before it ends.
const CHILD_TIMEOUT_MS = 30000;

function withDir(body: (dir: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'selfwind-endpoint-'));
    try {
      await body(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

// A holder in another process. It gets the home directory as its first argument and derives the
// name from it, because a name on Linux starts with a NUL character, which argv cannot carry.
// It claims the name with the info `child`, prints `held` or `null`, and then stays alive.
function writeHolder(dir: string): string {
  const file = join(dir, 'holder.mjs');
  writeFileSync(file, [
    `import { claim, endpointName } from ${JSON.stringify(ENDPOINT_URL)};`,
    `const [home, mode] = process.argv.slice(2);`,
    `const h = await claim(endpointName(home, 'test'), { info: () => 'child' });`,
    `console.log(h ? 'held' : 'null');`,
    `if (mode === 'block') setTimeout(() => { const end = Date.now() + 2000; while (Date.now() < end) {} }, 200);`,
    `setTimeout(() => {}, 20000);`,
    '',
  ].join('\n'));
  return file;
}

// A script that knocks on the names of two home directories with a time of 60 s and prints both results as JSON.
function writeKnocker(dir: string): string {
  const file = join(dir, 'knocker.mjs');
  writeFileSync(file, [
    `import { endpointName, knock } from ${JSON.stringify(ENDPOINT_URL)};`,
    `const [a, b] = process.argv.slice(2);`,
    `const x = await knock(endpointName(a, 'test'), 60000);`,
    `const y = await knock(endpointName(b, 'test'), 60000);`,
    `console.log(JSON.stringify([x, y]));`,
    '',
  ].join('\n'));
  return file;
}

interface Started { proc: ChildProcess; first: string; at: number }

// Starts a script with node and resolves with its first printed line.
function start(file: string, args: string[]): Promise<Started> {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [file, ...args], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: CHILD_TIMEOUT_MS,
    });
    let out = '';
    proc.stdout!.setEncoding('utf8');
    proc.stdout!.on('data', (chunk: string) => {
      out += chunk;
      const i = out.indexOf('\n');
      if (i >= 0) resolve({ proc, first: out.slice(0, i), at: Date.now() });
    });
    proc.on('error', reject);
    proc.on('exit', () => reject(new Error('script exited before it printed')));
  });
}

function holder(dir: string, mode?: string): Promise<Started> {
  const file = writeHolder(dir);
  return start(file, mode ? [dir, mode] : [dir]);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('endpoint name: one name per home and per name', withDir(async (dir) => {
  const other = mkdtempSync(join(tmpdir(), 'selfwind-endpoint-other-'));
  try {
    const a = endpointName(dir, 'test');
    assert.equal(endpointName(dir, 'test'), a);
    assert.notEqual(endpointName(other, 'test'), a);
    assert.notEqual(endpointName(dir, 'other'), a);
    const id = a.slice(a.indexOf('selfwind-test-') + 'selfwind-test-'.length);
    assert.match(id, /^[0-9a-f]{12}$/);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
}));

test('endpoint name form: a pipe on Windows and an abstract socket elsewhere', withDir(async (dir) => {
  assert.ok(endpointName(dir, 'test', 'win32').startsWith('\\\\.\\pipe\\selfwind-test-'));
  assert.ok(endpointName(dir, 'test', 'linux').startsWith('\0selfwind-test-'));
}));

test('claim one holder: a second claim gets null while the first holds', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const first = await claim(name, { info: () => 'a' });
  assert.ok(first);
  try {
    assert.equal(await claim(name, { info: () => 'b' }), null);
  } finally {
    await first.close();
  }
}));

test('claim other process: a claim gets null while another process holds', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const h = await holder(dir);
  try {
    assert.equal(h.first, 'held');
    assert.equal(await claim(name, { info: () => 'b' }), null);
  } finally {
    h.proc.kill();
  }
}));

test('claim after close: the endpoint is free again, and close twice is fine', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const first = await claim(name, { info: () => 'a' });
  assert.ok(first);
  await first.close();
  const second = await claim(name, { info: () => 'b' });
  assert.ok(second);
  await second.close();
  await first.close();
}));

test('claim after a kill: the endpoint of a killed holder is free', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const h = await holder(dir);
  assert.equal(h.first, 'held');
  const exited = new Promise<void>((resolve) => h.proc.on('exit', () => resolve()));
  h.proc.kill();
  await exited;
  let got: Held | null = null;
  const deadline = Date.now() + 5000;
  while (!got && Date.now() < deadline) {
    got = await claim(name, { info: () => 'b' });
    if (!got) await sleep(100);
  }
  assert.ok(got, 'the endpoint was not free within 5 s');
  await got.close();
}));

test('claim error: a listen that fails for another reason rejects', withDir(async (dir) => {
  await assert.rejects(claim(join(dir, 'missing', 'x'), { info: () => 'a' }));
}));

test('knock line: the holder answers with its info', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const one = await claim(name, { info: () => 'hello' });
  assert.ok(one);
  try {
    assert.equal(await knock(name), 'hello');
  } finally {
    await one.close();
  }
  const two = await claim(name, { info: () => 'one\ntwo' });
  assert.ok(two);
  try {
    assert.equal(await knock(name), 'one');
  } finally {
    await two.close();
  }
}));

test('knock nobody: an endpoint nobody holds gives null', withDir(async (dir) => {
  assert.equal(await knock(endpointName(dir, 'test')), null);
}));

test('knock silent: a holder that gives no line in time counts as held', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const h = await holder(dir, 'block');
  try {
    assert.equal(h.first, 'held');
    await sleep(Math.max(0, h.at + 250 - Date.now()));
    assert.equal(await knock(name, 300), '');
  } finally {
    h.proc.kill();
  }
}));

test('knock closed: a holder that ends the connection without a line gives an empty text', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(name, () => resolve());
  });
  try {
    assert.equal(await knock(name), '');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}));

test('knock on a plain file: an error that does not mean nobody gives an empty text', { skip: process.platform !== 'win32' }, withDir(async (dir) => {
  const file = join(dir, 'plain.txt');
  writeFileSync(file, 'text\n');
  assert.equal(await knock(file), '');
}));

test('knock leaves nothing behind: a process that knocked ends by itself', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const one = await claim(name, { info: () => 'holder' });
  assert.ok(one);
  try {
    const file = writeKnocker(dir);
    const proc = spawn(process.execPath, [file, dir, join(dir, 'free')], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: CHILD_TIMEOUT_MS,
    });
    let out = '';
    proc.stdout!.setEncoding('utf8');
    proc.stdout!.on('data', (chunk: string) => { out += chunk; });
    // 'close' comes after the output is read in full, unlike 'exit'.
    const code = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => { proc.kill(); resolve(null); }, 10000);
      proc.on('close', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0);
    assert.equal(out.trim(), JSON.stringify(['holder', null]));
  } finally {
    await one.close();
  }
}));

test('early leaver: the holder outlives a knock that left before the answer', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const h = await holder(dir, 'block');
  try {
    assert.equal(h.first, 'held');
    await sleep(Math.max(0, h.at + 250 - Date.now()));
    assert.equal(await knock(name, 300), '');
    await sleep(Math.max(0, h.at + 3000 - Date.now()));
    assert.equal(await knock(name), 'child');
  } finally {
    h.proc.kill();
  }
}));

test('on knock: every knock calls onKnock once', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  let n = 0;
  const h = await claim(name, { info: () => 'a', onKnock: () => { n++; } });
  assert.ok(h);
  try {
    for (let i = 0; i < 3; i++) await knock(name);
    assert.equal(n, 3);
  } finally {
    await h.close();
  }
}));

test('close with a guest: close resolves while a connection is still open', withDir(async (dir) => {
  const name = endpointName(dir, 'test');
  const h = await claim(name, { info: () => 'a' });
  assert.ok(h);
  // allowHalfOpen keeps the guest connected after the holder ends its side, so the connection stays open.
  const guest = net.connect({ path: name, allowHalfOpen: true });
  guest.on('error', () => {});
  try {
    await new Promise<void>((resolve, reject) => {
      guest.once('connect', () => resolve());
      guest.once('error', reject);
    });
    const outcome = await Promise.race([
      h.close().then(() => 'closed'),
      sleep(2000).then(() => 'late'),
    ]);
    assert.equal(outcome, 'closed');
  } finally {
    guest.destroy();
    await h.close();
  }
}));
