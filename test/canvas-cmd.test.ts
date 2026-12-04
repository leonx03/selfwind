import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasFile } from '../src/canvas.ts';
import { publishSession } from '../src/cmd/canvas.ts';
import type { Open } from '../src/cmd/canvas.ts';

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(SELFWIND, 'bin', 'selfwind.ts');
const LINK = 'https://claude.ai/artifact/abc';
const made: string[] = [];

after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function run(root: string, args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}

function put(root: string, rel: string, text: string): void {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function commit(root: string, msg: string): string {
  run(root, ['add', '-A']);
  run(root, ['commit', '-m', msg]);
  return run(root, ['rev-parse', 'HEAD']);
}

// A repo whose canvas is one commit behind: the first commit publishes Board.dc.html, the second changes it.
function behind(config?: string): { root: string; base: string; head: string } {
  const root = mkdtempSync(join(tmpdir(), 'canvas-cmd-'));
  made.push(root);
  run(root, ['init', '-b', 'main']);
  put(root, 'DESIGN.md', `The canvas with every Selfwind screen: ${LINK}\n`);
  put(root, 'design/project/Board.dc.html', 'v1');
  const base = commit(root, 'first');
  put(root, 'design/project/Board.dc.html', 'v2');
  const head = commit(root, 'second');
  if (config !== undefined) put(root, 'selfwind.config.json', config);
  return { root, base, head };
}

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SELFWIND_FACTORY;
  delete env.CLAUDECODE;
  return { ...env, ...extra };
}

function spawnCanvas(cwd: string, args: string[], env: NodeJS.ProcessEnv = cleanEnv()) {
  return spawnSync(process.execPath, [BIN, 'canvas', ...args], { cwd, env, encoding: 'utf8', timeout: 120000 });
}

function fakeOpen(result: number) {
  const calls: Parameters<Open>[0][] = [];
  const open: Open = async (o) => {
    calls.push(o);
    return result;
  };
  return { calls, open };
}

const SESSION_CONFIG = '{"plan":["m1","high"],"models":{"intake":[["m4","xhigh"],["m5","low"]]}}';

test('canvas publish session: a session that ends with 0 gets the link, the changed file and the commits, and its head commit is recorded', async () => {
  const { root, base, head } = behind(SESSION_CONFIG);
  const fake = fakeOpen(0);
  const lines: string[] = [];
  assert.equal(await publishSession({ root, open: fake.open, log: (l) => lines.push(l) }), 0);
  assert.equal(fake.calls.length, 1);
  const call = fake.calls[0];
  assert.ok(call.prompt.includes(LINK));
  assert.ok(call.prompt.includes('design/project/Board.dc.html'));
  assert.ok(call.prompt.includes(base));
  assert.ok(call.prompt.includes(head));
  assert.equal(call.cwd, root);
  assert.equal(call.model, 'm4');
  assert.equal(call.effort, 'xhigh');
  assert.equal(JSON.parse(readFileSync(canvasFile(root), 'utf8')).commit, head);
  assert.deepEqual(lines, [`recorded the canvas publish at ${head.slice(0, 7)}`]);

  // Once recorded, the canvas is current: a second run opens nothing.
  const again = fakeOpen(0);
  assert.equal(await publishSession({ root, open: again.open, log: () => {} }), 0);
  assert.equal(again.calls.length, 0);
});

test('canvas publish session: the session gets the prompt, cwd, model and effort and no other option', async () => {
  const { root } = behind(SESSION_CONFIG);
  const fake = fakeOpen(0);
  assert.equal(await publishSession({ root, open: fake.open, log: () => {} }), 0);
  assert.equal(fake.calls.length, 1);
  assert.deepEqual(Object.keys(fake.calls[0]).sort(), ['cwd', 'effort', 'model', 'prompt']);
});

test('canvas publish failed: a session that ends with another code records nothing and returns that code', async () => {
  for (const code of [1, 3]) {
    const { root } = behind(SESSION_CONFIG);
    const fake = fakeOpen(code);
    const lines: string[] = [];
    assert.equal(await publishSession({ root, open: fake.open, log: (l) => lines.push(l) }), code);
    assert.equal(existsSync(canvasFile(root)), false);
    assert.deepEqual(lines, [`the session ended with code ${code}; nothing is recorded`]);
  }
});

test('canvas publish config: a config that does not read rejects before any session opens', async () => {
  const { root } = behind('{"x":1,"y":2}');
  const fake = fakeOpen(0);
  await assert.rejects(
    publishSession({ root, open: fake.open, log: () => {} }),
    (err: Error) => err.message === 'unknown key x; unknown key y',
  );
  assert.equal(fake.calls.length, 0);

  const r = spawnCanvas(root, ['publish']);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('unknown key x; unknown key y'));
  assert.equal(existsSync(canvasFile(root)), false);
});

test('canvas publish current: with nothing after the first commit, publish says so and opens nothing', () => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-cmd-'));
  made.push(root);
  run(root, ['init', '-b', 'main']);
  put(root, 'DESIGN.md', `Canvas: ${LINK}\n`);
  put(root, 'design/project/Board.dc.html', 'v1');
  commit(root, 'first');

  const r = spawnCanvas(root, ['publish']);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'nothing to publish: the design canvas is current\n');
  assert.equal(existsSync(canvasFile(root)), false);
});

test('canvas publish current: a current canvas returns 0 before the config is read, so an unreadable config opens nothing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-cmd-'));
  made.push(root);
  run(root, ['init', '-b', 'main']);
  put(root, 'DESIGN.md', `Canvas: ${LINK}\n`);
  put(root, 'design/project/Board.dc.html', 'v1');
  commit(root, 'first');
  put(root, 'selfwind.config.json', '{"x":1,"y":2}');

  const fake = fakeOpen(0);
  const lines: string[] = [];
  assert.equal(await publishSession({ root, open: fake.open, log: (l) => lines.push(l) }), 0);
  assert.deepEqual(lines, ['nothing to publish: the design canvas is current']);
  assert.equal(fake.calls.length, 0);
  assert.equal(existsSync(canvasFile(root)), false);
});

test('canvas publish agent: an agent mark makes publish refuse before anything else', () => {
  // The config does not read, so a publish that got past the mark would fail here and open no session.
  const { root } = behind('{"x":1,"y":2}');
  const r = spawnCanvas(root, ['publish'], cleanEnv({ CLAUDECODE: '1' }));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('never by an agent'));
  assert.equal(existsSync(canvasFile(root)), false);
});

test('canvas show: a behind repo prints the title, the link, the changed artboards and the publish command', () => {
  const { root } = behind();
  const r = spawnCanvas(root, []);
  assert.equal(r.status, 0);
  assert.deepEqual(r.stdout.split('\n').filter((l) => l !== ''), [
    'The design canvas is 1 commit behind',
    `canvas: ${LINK}`,
    'changed: Board.dc.html',
    'publish it yourself: selfwind canvas publish',
  ]);

  const none = mkdtempSync(join(tmpdir(), 'canvas-cmd-'));
  made.push(none);
  run(none, ['init', '-b', 'main']);
  put(none, 'README.md', 'no design here\n');
  commit(none, 'first');
  const quiet = spawnCanvas(none, []);
  assert.equal(quiet.status, 0);
  assert.equal(quiet.stdout, 'the design canvas is current, or DESIGN.md names no canvas\n');
});

test('canvas usage: an unknown argument prints the usage and exits 2', () => {
  const { root } = behind();
  const r = spawnCanvas(root, ['nope']);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes('usage: selfwind canvas [publish]'));
});
