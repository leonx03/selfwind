import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WINDOW_MS, loadSeats, pickSeat, readingFields, roomOf, seatFile, seatUse } from '../src/seats.ts';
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

const HOUR = 3_600_000;
// A session line of a seat with a reading: the share that is used of the five-hour window and of the week. Both windows reset after NOW.
const reading = (who: string, at: number, five: number | null, week: number | null, tokens = 0): SeatEvent => ({
  kind: 'session', at, seat: who, in: tokens,
  five_hour: five === null ? null : { used: five, resetsAt: NOW + HOUR },
  seven_day: week === null ? null : { used: week, resetsAt: NOW + 24 * HOUR },
});

test('reading fields: a session line gets the two windows the harness sent, and nothing when it sent none', () => {
  const five_hour = { used: 0.5, resetsAt: NOW + HOUR };
  assert.deepEqual(readingFields({ five_hour, seven_day: null }), { five_hour, seven_day: null });
  assert.deepEqual(readingFields(null), {});
  assert.deepEqual(readingFields(undefined), {});
});

test('room of a login: 1 minus the fuller of its two windows, where a window that has reset or is null counts as empty', () => {
  const at = NOW - 10;
  const win = (used: number, resetsAt: number = NOW + HOUR) => ({ used, resetsAt });
  assert.equal(roomOf(null, NOW), 1);
  assert.equal(roomOf({ at, five_hour: win(0.75), seven_day: win(0.25) }, NOW), 0.25);
  assert.equal(roomOf({ at, five_hour: win(0.25), seven_day: win(0.5) }, NOW), 0.5);
  // The five-hour window reset at NOW, or a moment before it: only the week counts.
  assert.equal(roomOf({ at, five_hour: win(0.75, NOW), seven_day: win(0.5) }, NOW), 0.5);
  assert.equal(roomOf({ at, five_hour: win(0.75, NOW - 1), seven_day: win(0.5) }, NOW), 0.5);
  assert.equal(roomOf({ at, five_hour: null, seven_day: win(0.75) }, NOW), 0.25);
  // A window that says more than all of it is used leaves no room.
  assert.equal(roomOf({ at, five_hour: win(1.5), seven_day: null }, NOW), 0);
});

test('seat reading: seatUse gives the reading of the newest session line of a seat that holds one, and the room it leaves', () => {
  const seats = [seat('a'), seat('b'), seat('c')];
  const events: SeatEvent[] = [
    reading('a', NOW - 300, 0.75, 0.25),
    reading('a', NOW - 100, 0.25, 0.5),
    // Newer and without a reading: the reading of NOW - 100 stays.
    session('a', NOW - 50, 7),
    // Before the five hours of the token count: its tokens are not counted, its reading is.
    reading('b', NOW - WINDOW_MS - 5, 0.5, null, 1000),
    // No window that reads: none of these seven lines is a reading.
    ...[{ used: 'x', resetsAt: NOW + HOUR }, { used: -0.5, resetsAt: NOW + HOUR }, { used: Number.NaN, resetsAt: NOW + HOUR }, { used: 0.5, resetsAt: 0 }, [0.5], 5, null]
      .map((w): SeatEvent => ({ kind: 'session', at: NOW - 20, seat: 'c', in: 1, five_hour: w, seven_day: w })),
  ];
  const uses = seatUse(seats, events, NOW, WINDOW_MS);
  assert.deepEqual(uses.map((u) => u.reading), [
    { at: NOW - 100, five_hour: { used: 0.25, resetsAt: NOW + HOUR }, seven_day: { used: 0.5, resetsAt: NOW + 24 * HOUR } },
    { at: NOW - WINDOW_MS - 5, five_hour: { used: 0.5, resetsAt: NOW + HOUR }, seven_day: null },
    null,
  ]);
  assert.deepEqual(uses.map((u) => u.room), [0.5, 0.5, 1]);
  assert.deepEqual(uses.map((u) => u.tokens), [7, 0, 7]);
  // A window of which nothing is used reads too.
  const empty = seatUse([seat('d')], [reading('d', NOW - 5, 0, null)], NOW, WINDOW_MS)[0];
  assert.deepEqual(empty.reading, { at: NOW - 5, five_hour: { used: 0, resetsAt: NOW + HOUR }, seven_day: null });
  assert.equal(empty.room, 1);
});

test('most room: the free seat whose login has the most room is picked whatever its tokens, and with the same room the fewest tokens win', () => {
  const seats = [seat('a'), seat('b'), seat('c')];
  // The room is 0.25 for a, 0.5 for b and 0.25 for c. b used by far the most tokens, and c the fewest.
  const events = [reading('a', NOW - 10, 0.75, 0.25, 10), reading('b', NOW - 10, 0.25, 0.5, 5000), reading('c', NOW - 10, 0.5, 0.75, 5)];
  assert.deepEqual(pickSeat(seats, events, NOW, WINDOW_MS), { seat: seat('b') });
  // d has no reading, so its room is 1.
  assert.deepEqual(pickSeat([...seats, seat('d')], [...events, session('d', NOW - 10, 9000)], NOW, WINDOW_MS), { seat: seat('d') });
  // With b at its limit, a and c are left with the same room: c used fewer tokens, although a comes first by name.
  assert.deepEqual(pickSeat(seats, [...events, limit('b', NOW + 1000)], NOW, WINDOW_MS), { seat: seat('c') });
});
