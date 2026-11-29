import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WINDOW_MS, loadSeats, pickSeat, seatFile, seatUse } from '../src/seats.ts';
import type { Seat, SeatEvent } from '../src/seats.ts';

const NOW = 1_000_000_000_000;
const seat = (name: string, dir: string | null = null): Seat => ({ name, harness: 'claude-code', dir });
const session = (who: string, at: number, tokens: number): SeatEvent => ({ kind: 'session', at, seat: who, in: tokens });
const limit = (who: string, until: number): SeatEvent => ({ kind: 'limit', at: NOW, seat: who, until });
const fileText = (value: unknown): string => JSON.stringify(value);

test('seatFile sits under the home directory', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'selfwind-seats-'));
  try {
    assert.equal(seatFile(home), path.join(home, '.selfwind', 'seats.json'));
    assert.equal(seatFile(), path.join(os.homedir(), '.selfwind', 'seats.json'));
    fs.mkdirSync(path.join(home, '.selfwind'));
    fs.writeFileSync(seatFile(home), fileText([{ name: 'a', harness: 'claude-code', dir: null }]));
    const read = loadSeats(fs.readFileSync(seatFile(home), 'utf8'));
    assert.deepEqual(read.seats, [seat('a')]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('no seat file means one default seat with the harness login', () => {
  assert.deepEqual(loadSeats(null), { seats: [{ name: 'default', harness: 'claude-code', dir: null }], errors: [] });
});

test('a valid seat file loads every seat with its directory', () => {
  const dir = path.resolve(os.tmpdir(), 'selfwind-seat-dir');
  const out = loadSeats(fileText([{ name: 'a', harness: 'claude-code', dir: null }, { name: 'b-2', harness: 'claude-code', dir }]));
  assert.deepEqual(out, { seats: [seat('a'), seat('b-2', dir)], errors: [] });
});

test('an empty array or invalid JSON is an error and no seats', () => {
  assert.equal(loadSeats('[]').seats.length, 0);
  assert.equal(loadSeats('[]').errors.length, 1);
  assert.equal(loadSeats('{').seats.length, 0);
  assert.equal(loadSeats('{').errors.length, 1);
});

test('a JSON object or a list of non-objects is an error and no seats', () => {
  for (const text of ['{}', '[1]']) {
    const out = loadSeats(text);
    assert.deepEqual(out.seats, [], text);
    assert.ok(out.errors.length >= 1, text);
  }
});

test('a missing field is an error that names the seat and the field', () => {
  const out = loadSeats(fileText([{ name: 'a', harness: 'claude-code' }]));
  assert.deepEqual(out.seats, []);
  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /"a".*dir/);
});

test('a bad name, a duplicate name, a bad harness and a relative dir are errors', () => {
  assert.match(loadSeats(fileText([{ name: 'A_b', harness: 'claude-code', dir: null }])).errors[0], /name/);
  const dup = loadSeats(fileText([{ name: 'a', harness: 'claude-code', dir: null }, { name: 'a', harness: 'claude-code', dir: null }]));
  assert.deepEqual(dup.seats, []);
  assert.match(dup.errors[0], /unique/);
  assert.match(loadSeats(fileText([{ name: 'a', harness: 'codex', dir: null }])).errors[0], /harness/);
  assert.match(loadSeats(fileText([{ name: 'a', harness: 'claude-code', dir: 'relative/dir' }])).errors[0], /dir/);
});

test('a seat file with an unknown field is rejected', () => {
  const out = loadSeats(fileText([{ name: 'a', harness: 'claude-code', dir: null, token: 'x' }]));
  assert.deepEqual(out.seats, []);
  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /unknown field "token"/);
});

test('seatUse sums session tokens inside the window and skips the rest', () => {
  const seats = [seat('a'), seat('b')];
  const events: SeatEvent[] = [
    { kind: 'session', at: NOW - 10, seat: 'a', in: 1, out: 2, cache_read: 3, cache_write: 4 },
    { kind: 'session', at: NOW - WINDOW_MS, seat: 'a', in: 1000 },
    { kind: 'session', at: NOW - 5, seat: 'a', in: Number.NaN, out: 5 },
    { kind: 'session', at: NOW - 5, seat: 'b', in: 7 },
    { kind: 'session', at: NOW - 5, seat: 'other', in: 7 },
  ];
  const uses = seatUse(seats, events, NOW, WINDOW_MS);
  assert.deepEqual(uses.map((u) => u.tokens), [15, 7]);
  assert.deepEqual(uses.map((u) => u.limitedUntil), [null, null]);
});

test('seatUse keeps the latest future limit and ignores past ones', () => {
  const events = [limit('a', NOW - 1), limit('a', NOW + 100), limit('a', NOW + 50)];
  assert.deepEqual(seatUse([seat('a')], events, NOW, WINDOW_MS)[0].limitedUntil, NOW + 100);
});

test('the least used seat is picked, and ties go by name', () => {
  const seats = [seat('a'), seat('b'), seat('c')];
  // b wins only because this session, before the window, is not counted: ignored, b would lose to c.
  const events = [
    session('a', NOW - 10, 300), session('b', NOW - 10, 100), session('c', NOW - 10, 200),
    session('b', NOW - WINDOW_MS - 1, 1_000_000_000),
  ];
  assert.deepEqual(pickSeat(seats, events, NOW, WINDOW_MS), { seat: seat('b') });
  const tie = pickSeat([seat('z'), seat('m')], [], NOW, WINDOW_MS);
  assert.deepEqual(tie, { seat: seat('m') });
});

test('a limited seat is skipped until its reset time', () => {
  const seats = [seat('a'), seat('b')];
  const events = [limit('a', NOW + 1000), session('b', NOW - 10, 500)];
  assert.deepEqual(pickSeat(seats, events, NOW, WINDOW_MS), { seat: seat('b') });
  const later = pickSeat(seats, [limit('a', NOW + 1000)], NOW + 1000, WINDOW_MS);
  assert.deepEqual(later, { seat: seat('a') });
});

test('with all limited the pool returns the earliest reset, not a seat', () => {
  const seats = [seat('a'), seat('b')];
  const events = [limit('a', NOW + 5000), limit('b', NOW + 2000)];
  assert.deepEqual(pickSeat(seats, events, NOW, WINDOW_MS), { waitUntil: NOW + 2000 });
});

test('pickSeat throws on an empty list of seats', () => {
  assert.throws(() => pickSeat([], [], NOW, WINDOW_MS));
});
