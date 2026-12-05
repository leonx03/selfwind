import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goalFile } from '../src/align.ts';
import { boardData } from '../src/board.ts';
import { makeDemoHome } from '../src/boarddemo.ts';
import { main } from '../src/cmd/board.ts';
import { seatFile } from '../src/seats.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const DEMO_IDS = ['0001-attach-from-board', '0002-fix-the-board-scroll', '0003-show-the-lanes', '0004-nightly-backup'];

function scratch(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function drop(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// The environment of a child that runs the real entry point with a home of its own.
function envFor(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

// The first line the child prints on stdout.
function firstLine(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => {
      out += d;
      const i = out.indexOf('\n');
      if (i >= 0) resolve(out.slice(0, i).replace(/\r$/, ''));
    });
    child.stderr?.on('data', (d: string) => { err += d; });
    child.once('exit', (code) => reject(new Error(`child exited ${code}: ${err}`)));
  });
}

test('board demo lanes: the demo home gives a card in each of the three lanes', async () => {
  const home = scratch('board-lanes-');
  try {
    makeDemoHome(home);
    const data = await boardData(home);
    assert.equal(data.repos.length, 2);
    const states: string[] = data.cards.map((c) => c.state);
    for (const lane of ['Needs answer', 'Ready', 'Building']) assert.ok(states.includes(lane), lane);
  } finally {
    drop(home);
  }
});

test('board demo content: a bug card, an infrastructure card and two seats', async () => {
  const home = scratch('board-content-');
  try {
    makeDemoHome(home);
    const data = await boardData(home);
    const ready = data.cards.filter((c) => c.state === 'Ready');
    const bug = ready.find((c) => readFileSync(join(c.repo, goalFile(c.id)), 'utf8').startsWith('Bug: '));
    assert.ok(bug, 'a Ready card whose goal starts with Bug: ');
    assert.ok(ready.some((c) => c.repo.endsWith('infrastructure')), 'a Ready card from infrastructure');
    const names = (JSON.parse(readFileSync(seatFile(home), 'utf8')) as { name: string }[]).map((s) => s.name);
    assert.ok(names.includes('leon'));
    assert.ok(names.includes('agents'));
  } finally {
    drop(home);
  }
});

test('board cmd stop: main closes the board, returns 0 and leaves the folder when stop resolves', async () => {
  const dir = scratch('board-stop-');
  const folder = join(dir, 'demo');
  const real = process.stdout.write.bind(process.stdout);
  try {
    let url = '';
    let seeUrl!: () => void;
    const seen = new Promise<void>((resolve) => { seeUrl = resolve; });
    process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      const m = /^board: (http:\/\/\S+)\n$/.exec(String(chunk));
      if (m) {
        url = m[1];
        seeUrl();
        return true;
      }
      return (real as (...a: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stdout.write;
    let resolveStop!: () => void;
    const stop = new Promise<void>((resolve) => { resolveStop = resolve; });
    const code = main(['--demo', folder], stop);
    await Promise.race([seen, code]);
    assert.notEqual(url, '');
    const res = await fetch(url);
    assert.equal(res.status, 200);
    await res.arrayBuffer();
    process.stdout.write = real;
    resolveStop();
    assert.equal(await code, 0);
    await assert.rejects(fetch(url));
    assert.ok(existsSync(join(folder, 'repos')));
  } finally {
    process.stdout.write = real;
    drop(dir);
  }
});

test('board cmd serves: board --demo prints its url and serves the demo cards', async () => {
  const dir = scratch('board-serves-');
  const home = join(dir, 'home');
  const folder = join(dir, 'demo');
  mkdirSync(home);
  const child = spawn(process.execPath, [CLI, 'board', '--demo', folder], { cwd: ROOT, env: envFor(home), stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const line = await firstLine(child);
    assert.match(line, /^board: http:\/\/127\.0\.0\.1:\d+\/$/);
    const url = line.slice('board: '.length);
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Selfwind board/);
    const fragment = await (await fetch(`${url}board`)).text();
    for (const id of DEMO_IDS) assert.ok(fragment.includes(id), id);
  } finally {
    child.kill();
    drop(dir);
  }
});

test('board cmd refuses: board --demo refuses a folder that is not empty and leaves it as it was', () => {
  const dir = scratch('board-refuses-');
  const home = join(dir, 'home');
  const folder = join(dir, 'demo');
  mkdirSync(home);
  mkdirSync(folder);
  writeFileSync(join(folder, 'keep.txt'), 'mine\n');
  try {
    const r = spawnSync(process.execPath, [CLI, 'board', '--demo', folder], { cwd: ROOT, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /is not empty/);
    assert.equal(r.stderr.trim().split('\n').length, 1);
    assert.deepEqual(readdirSync(folder), ['keep.txt']);
  } finally {
    drop(dir);
  }
});

test('board cmd usage: board without --demo and one folder prints the usage line and exits 2', () => {
  const dir = scratch('board-usage-');
  const home = join(dir, 'home');
  const folder = join(dir, 'demo');
  mkdirSync(home);
  try {
    const cases: string[][] = [[], ['--demo'], ['x', folder], ['--demo', folder, 'extra']];
    for (const args of cases) {
      const r = spawnSync(process.execPath, [CLI, 'board', ...args], { cwd: ROOT, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
      assert.equal(r.status, 2, args.join(' '));
      assert.match(r.stderr, /usage: selfwind board --demo <folder>/, args.join(' '));
    }
    assert.equal(existsSync(folder), false);
  } finally {
    drop(dir);
  }
});
