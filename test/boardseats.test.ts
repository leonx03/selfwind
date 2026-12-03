import { test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { seatsData } from '../src/boardseats.ts';
import { keepReading, readingFile } from '../src/readings.ts';
import { append, ledgerFile } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import { loadSeats, seatFile } from '../src/seats.ts';
import { removeDir } from './fixtures/rm.ts';

const DAY = 86400000;
const NAMES = ['alpha', 'beta', 'gamma', 'delta'];

const homes: string[] = [];
function freshHome(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-boardseats-'));
  homes.push(home);
  return home;
}

function writeSeatFile(home: string, text: string): void {
  fs.mkdirSync(path.dirname(seatFile(home)), { recursive: true });
  fs.writeFileSync(seatFile(home), text);
}

function session(seat: string, at: number, fields: Record<string, unknown> = {}): Entry {
  return {
    kind: 'session', at, plan: 'p', checkpoint: 'c', task: 't', role: 'builder', seat, model: 'm', effort: 'e',
    in: 0, out: 0, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok', ...fields,
  } as Entry;
}

function homeReading(seat: string, at: number, week: number, home: string): void {
  keepReading({ seat, at, five_hour: null, seven_day: { used: week, resetsAt: at + 3 * DAY } }, home);
}

// The shared setup: four seats, a home reading for three of them, and ledgers for two repos.
function fixture(home: string, now: number): { R1: string; R2: string; dirs: Record<string, string> } {
  const dirs: Record<string, string> = {};
  for (const n of NAMES) dirs[n] = path.join(home, `seat-${n}`);
  writeSeatFile(home, JSON.stringify(NAMES.map((name) => ({ name, harness: 'claude-code', dir: dirs[name] }))));
  const R1 = path.join(home, 'repo-1');
  const R2 = path.join(home, 'repo-2');
  fs.mkdirSync(R1);
  fs.mkdirSync(R2);

  homeReading('alpha', now - 600000, 0.42, home);
  homeReading('beta', now - 60000, 0.3, home);
  homeReading('delta', now - 900000, 0.2, home);

  append(ledgerFile(R1), session('alpha', now - 300000, { seven_day: { used: 0.55, resetsAt: now + 3 * DAY } }));
  append(ledgerFile(R2), session('alpha', now - 1200000, { seven_day: { used: 0.9, resetsAt: now + 3 * DAY } }));
  append(ledgerFile(R1), session('beta', now - 1800000, { seven_day: { used: 0.8, resetsAt: now + 3 * DAY } }));
  append(ledgerFile(R1), session('delta', now - 900000, { seven_day: { used: 0.7, resetsAt: now + 3 * DAY } }));
  append(ledgerFile(R1), session('gamma', now - 60000, { in: 100 }));
  append(ledgerFile(R2), session('gamma', now - 120000, { out: 50 }));
  append(ledgerFile(R2), session('gamma', now - 6 * 3600000, { in: 1000 }));
  append(ledgerFile(R2), { kind: 'limit', at: now - 1000, seat: 'beta', until: now + 3600000 });
  append(ledgerFile(R1), { kind: 'limit', at: now - 1000, seat: 'beta', until: now + 7200000 });
  append(ledgerFile(R2), { kind: 'limit', at: now - 1000, seat: 'gamma', until: now - 500 });
  return { R1, R2, dirs };
}

// Every path under a root, with size and mtime, so a change anywhere shows.
function snapshot(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      const st = fs.statSync(p);
      out.push(`${path.relative(root, p)} ${st.size} ${st.mtimeMs}`);
      if (st.isDirectory()) walk(p);
    }
  };
  walk(root);
  return out.sort();
}

// Wraps the named functions of an object. With `paths`, the log gets the first argument; otherwise the name.
function spy(target: object, names: string[], log: string[], paths: boolean): () => void {
  const t = target as Record<string, unknown>;
  const originals = names.map((name) => [name, t[name]] as const);
  for (const [name, original] of originals) {
    t[name] = function (this: unknown, ...args: unknown[]) {
      log.push(paths ? String(args[0]) : name);
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    };
  }
  return () => {
    for (const [name, original] of originals) t[name] = original;
  };
}

test('seats view merge: each seat gets the newest reading over the home and the listed ledgers, the tokens of five hours and the latest open limit', () => {
  const now = Date.now();
  try {
    const home = freshHome();
    const { R1, R2 } = fixture(home, now);
    const view = seatsData(home, [R1, R2], now);
    assert.equal(view.error, null);
    const line = (name: string) => view.seats.find((s) => s.name === name);

    const alpha = line('alpha');
    assert.equal(alpha?.reading?.seat, 'alpha');
    assert.equal(alpha?.reading?.at, now - 300000);
    assert.equal(alpha?.reading?.seven_day?.used, 0.55);

    assert.equal(line('beta')?.reading?.at, now - 60000);
    assert.equal(line('beta')?.reading?.seven_day?.used, 0.3);

    assert.equal(line('delta')?.reading?.seven_day?.used, 0.2);
    assert.equal(line('delta')?.reading?.at, now - 900000);

    assert.equal(line('gamma')?.reading, null);
    assert.equal(line('gamma')?.tokens, 150);

    assert.equal(line('beta')?.limitedUntil, now + 7200000);
    assert.equal(line('gamma')?.limitedUntil, null);
    assert.equal(line('alpha')?.limitedUntil, null);

    // Broken repos: a missing path and a ledger that cannot be read add nothing.
    const R3 = path.join(home, 'repo-3');
    fs.mkdirSync(ledgerFile(R3), { recursive: true });
    const missing = path.join(home, 'missing');
    assert.deepEqual(seatsData(home, [missing, R3, R1, R2], now).seats, view.seats);

    // Seat file: none, not JSON, not objects, and a directory in its place.
    const bare = freshHome();
    const none = seatsData(bare, [], now);
    assert.equal(none.error, null);
    assert.equal(none.seats.length, 1);
    assert.equal(none.seats[0].name, 'default');
    assert.equal(none.seats[0].reading, null);

    const notJson = freshHome();
    writeSeatFile(notJson, '{');
    assert.deepEqual(seatsData(notJson, [], now), { now, error: 'seat file: not valid JSON', seats: [] });

    const notObjects = freshHome();
    writeSeatFile(notObjects, '[1, 2]');
    const objectErrors = loadSeats('[1, 2]').errors;
    assert.equal(objectErrors.length, 2);
    const objectView = seatsData(notObjects, [], now);
    assert.equal(objectView.error, 'seat #1: must be an object; seat #2: must be an object');
    assert.equal(objectView.error, objectErrors.join('; '));
    assert.deepEqual(objectView.seats, []);

    const isDir = freshHome();
    fs.mkdirSync(seatFile(isDir), { recursive: true });
    let message = '';
    try {
      fs.readFileSync(seatFile(isDir), 'utf8');
    } catch (e) {
      message = (e as Error).message;
    }
    assert.notEqual(message, '');
    const dirView = seatsData(isDir, [], now);
    assert.equal(dirView.error, message);
    assert.deepEqual(dirView.seats, []);
  } finally {
    for (const h of homes.splice(0)) removeDir(h);
  }
});

test('seats view private: building the view reads nothing inside a seat directory, writes nothing and carries no directory', () => {
  const now = Date.now();
  try {
    const home = freshHome();
    const { R1, R2, dirs } = fixture(home, now);
    fs.mkdirSync(dirs.alpha, { recursive: true });
    fs.writeFileSync(path.join(dirs.alpha, 'marker.txt'), 'inside-the-seat');

    const before = snapshot(home);
    const seen: string[] = [];
    const effects: string[] = [];
    const restore = [
      spy(fs, ['readFileSync', 'existsSync', 'statSync', 'lstatSync', 'readdirSync', 'openSync', 'accessSync', 'realpathSync'], seen, true),
      spy(fs, ['writeFileSync', 'appendFileSync', 'mkdirSync', 'rmSync', 'unlinkSync', 'renameSync', 'copyFileSync', 'writeSync'], effects, false),
      spy(childProcess, ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'], effects, false),
      spy(http, ['request', 'get'], effects, false),
      spy(https, ['request', 'get'], effects, false),
      spy(net, ['connect', 'createConnection'], effects, false),
      spy(globalThis, ['fetch'], effects, false),
    ];
    let view;
    try {
      syncBuiltinESMExports();
      view = seatsData(home, [R1, R2], now);
    } finally {
      for (const r of restore) r();
      syncBuiltinESMExports();
    }
    const after = snapshot(home);

    assert.ok(seen.includes(readingFile('alpha', home)));
    const norm = (p: string): string => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
    const alphaDir = norm(dirs.alpha);
    for (const p of seen) {
      const r = norm(p);
      assert.ok(r !== alphaDir && !r.startsWith(alphaDir + path.sep), `read inside a seat: ${p}`);
    }
    assert.deepEqual(effects, []);
    assert.deepEqual(after, before);
    for (const line of view.seats) {
      assert.deepEqual(Object.keys(line), ['name', 'reading', 'limitedUntil', 'tokens']);
    }
    const text = JSON.stringify(view);
    assert.ok(!text.includes(dirs.alpha));
    assert.ok(!text.includes(JSON.stringify(dirs.alpha).slice(1, -1)));
    assert.ok(!text.includes('inside-the-seat'));
  } finally {
    for (const h of homes.splice(0)) removeDir(h);
  }
});
