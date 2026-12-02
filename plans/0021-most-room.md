# Plan 0021: a session goes to the seat whose login has the most room

## Goal

With more than one seat, Selfwind starts each session on the free seat whose login has the most room. Today the picker takes the seat on which Selfwind itself used the fewest tokens in the last five hours, counted from the ledger of the repo it runs in. It does not see what the owner or another repo used on that login. Since plan 0015 the harness says with every session how full the login is: the share that is used of its five-hour window and of its week. Only `selfwind seats --fresh` keeps that today. With this plan every builder, every reviewer of a checkpoint and every lead of a re-plan writes those two windows into its own line of `.selfwind/ledger.jsonl`, and the picker reads the newest such line of each seat in the ledger of the repo it runs in. The room of a login is 1 minus the fuller of its two windows. The free seat with the most room gets the session, and with the same room the rule of today decides: the fewest tokens, then the name. `selfwind seats` shows the reading of that line when it is newer than the reading kept in the home. It works when, with two seats, `selfwind session` runs on the seat with the most room although the other seat used fewer tokens, and `selfwind seats` shows after a build a reading of a few minutes old without `--fresh`. One seat exists today, so the order changes nothing until a second one is added with `selfwind seats add <name>`.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it.
  - Cap every test run at 300 s (`timeout 300 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test files while you build. `test/run.test.ts` takes about a minute. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind seats --fresh` or `selfwind demo`. The driver runs the `use` command of the checkpoint; you do not.
  - No test that exists today is changed, renamed or removed. In `test/seats.test.ts` (t1) one import line changes and a block is added at the end. In `test/run.test.ts` (t2) and `test/seats-cmd.test.ts` (t3) a block is added at the end and no line that is there today changes. `test/readme.test.ts` does not change.
  - A block that is added at the end of a test file holds no import line. Every name it uses is imported or defined in that file above it; the task says which.
  - The name of a new test does not hold a test pattern of an earlier plan for its file. In `test/seats.test.ts` they are `least used`, `limited seat`, `all limited` and `unknown field`. In `test/run.test.ts` they are `resume`, `secret refused`, `done after proof`, `seat rotation`, `answer first`, `answer note`, `answer once`, `pins command`, `turns recorded`, `skipped shown`, `skipped rebuilt`, `review files shown`, `review files gone` and `review files left`. In `test/seats-cmd.test.ts` they are `seats with a reading`, `fresh reading`, `fresh directory` and `fresh without an event`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file:
  - `src/seats.ts`: `return { seat: free[0].seat };`, `const free = uses.filter((u) => u.limitedUntil === null);`, `if (free.length === 0) return { waitUntil: Math.min(...uses.map((u) => u.limitedUntil as number)) };`, `if (!FIELDS.includes(k))`
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`, `` const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}` ``, `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`, `skipped.set(taskId, parseSkipped(replies.get(taskId) ?? ''));`, `` prompt: `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`, ``, `const shown = filesSection(files, 'The files the diff names, as they stand after the build.', 'Not there any more');`
  - `src/cmd/seats.ts`: `renameSync(tmp, file);`, `` const use = reading === null ? `${u.tokens} tokens in window` : readingText(reading, now); ``, `keepReading({ seat: seat.name, at: Date.now(),`, `bin, prompt: ASK, cwd: dir,`, `return listed !== 0 ? listed : missed ? 1 : 0;`
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`, `with every open question, its recommendation and the command that answers it.`, `asks each login first, with one short session per seat`, `nobody reads the rewrite`
- What exists, read on 2026-12-01:
  - A line of `.selfwind/ledger.jsonl` is one JSON object. `read(file)` in `src/ledger.ts` gives the lines that `valid` accepts, each as it was written. `valid` checks the fixed fields of a line and, on a session line, `turns`. A session line may hold more fields than those, and `read` gives them too. `src/ledger.ts` does not change.
  - In `src/seats.ts`, `seatUse(seats, events, now, windowMs)` gives for each seat the tokens of its session lines in the last `windowMs` milliseconds and the moment until which a limit line keeps it out. `pickSeat(seats, events, now, windowMs)` takes the seats that are not limited and gives the one with the fewest tokens, and with the same tokens the first by name. Every caller hands it the lines of the ledger of the repo it runs in: `src/run.ts`, `src/planreview.ts`, `src/cmd/start.ts` and `src/cmd/session.ts`. `src/run.ts` adds one line of its own for each session it is starting at that moment. No caller changes the way it calls `pickSeat`.
  - In `src/run.ts`, inside `runPlan`, the function `record(cpId, task, role, seat, model, effort, at, r)` writes the session line of every session that `runPlan` starts: each builder, each reviewer of a checkpoint and the lead of a re-plan. `r` is the result of the session. `r.limits` is what the harness said about the login: `{ five_hour, seven_day }`, each a window `{ used, resetsAt }` or null, where `used` is the share that is used, with 1 for all of it, and `resetsAt` a moment in milliseconds. `r.limits` is null or not there when the harness said nothing (`src/adapters/claude-code.ts`).
  - In `src/cmd/seats.ts`, `list()` prints one line per seat for `selfwind seats`. `u` is what `seatUse` gives for the seat, read from the ledger of the directory the command runs in. `lastReading(name)` from `src/readings.ts` gives the reading kept in the home directory, `{ seat, at, five_hour, seven_day }`, or null. `readingText(reading, now)` makes the text of a reading, for example `5h 25% (resets 14:10)  week 50% (resets Mon 16:00)  read 2 min ago`.
  - `README.md` has one line that starts with `- `selfwind session ``, and under `## Seats` a paragraph of one line that starts with `A seat is a name, a harness and a config directory`, then an empty line, then the line that starts with `To add a seat, run `selfwind seats add <name>``.
- The code and the tests of the three tasks were run on this PC on 2026-12-01, against the code that exists with plan 0020 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 848 tests, 846 passed, none failed, 2 skipped; the same 2 are skipped without this plan. The suite ran with a home directory of its own in which no harness is logged in.
- Fixtures that exist, by test file:
  - `test/seats.test.ts`: `NOW` is a fixed moment in milliseconds; `seat(name)` gives a seat; `session(who, at, tokens)` gives a session line of the seat `who` with `tokens` in its field `in`; `limit(who, until)` gives a limit line. `test`, `assert`, `WINDOW_MS`, `pickSeat`, `seatUse` and the types `Seat` and `SeatEvent` are imported there.
  - `test/run.test.ts`: `PLAN` is `plans/p1.md`; `planFor(spec)` gives the text of a plan; `ONE_CP` is the spec of one checkpoint with one task, and `TWO_CPS` of two checkpoints `c1` and `c2` with one task each, so its sessions run one after the other; `TWO_SEATS` is the two seats `a` and `b`; `withRepo(files, body)` makes a git repo with those files, awaits its body and removes the repo; `fakeStart(calls, behave)` gives a `Start` that records each call as a `Call` with its `role` and the name of its `seat`, and returns what `behave(call)` gives; `normal(call)` plays a builder that writes the files of its task and replies with its pins, and a reviewer that passes, each with a result that uses 18 tokens and holds no `limits`; `runOpts(root, start, config, seats)` gives the options of `runPlan`, with the one seat `a` when `seats` is left out. `test`, `assert`, `defaults` and `runPlan` are imported there, and so are `read` and `ledgerFile`, both from `src/ledger.ts`. The type `SessionResult` is imported there and the type `Call` is defined there.
  - `test/seats-cmd.test.ts`: `sandbox()` gives a directory with a `home` and a `project` in it and a `cleanup()`; `run(sb, args)` runs the real `bin/selfwind.ts` in `sb.project` with `HOME` and `USERPROFILE` on `sb.home`; `LINE(name, age)` is the pattern of a line that shows 16% and 18% with that age; `FIVE_MS` and `SEVEN_MS` are two moments far after today. `test`, `assert`, `mkdirSync`, `writeFileSync` and `join` are imported there, and so is `keepReading` from `src/readings.ts`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The picker takes the free seat with the most room","owns":["src/seats.ts","test/seats.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"A session of a build writes how full its login was","owns":["src/run.ts","test/run.test.ts"],"waits":["t1"],"why":"src/run.ts imports readingFields, which t1 adds to src/seats.ts, and its second test needs the picker of t1."},
  {"id":"t3","checkpoint":"c1","title":"selfwind seats shows the reading of the ledger, and the README says how a seat is picked","owns":["src/cmd/seats.ts","test/seats-cmd.test.ts","README.md","test/readme-seats.test.ts"],"waits":["t1"],"why":"src/cmd/seats.ts reads the field reading, which t1 adds to what seatUse gives."}
]
```

### t1

The picker reads from the session lines how full the login of each seat is, and takes the free seat with the most room. Two files.

**`src/seats.ts`** becomes exactly the code below. Copy it; change no line. Against the file as it stands: the interfaces `Window` and `SeatReading` are new; `SeatEvent` gets the fields `five_hour` and `seven_day`, and `SeatUse` the fields `reading` and `room`; the functions `windowOf`, `readingFields` and `roomOf` are new, directly before `seatUse`; `seatUse` gets seven lines and its last line gives the two new fields; and the line that sorts in `pickSeat` starts with the room. Nothing else changes: the two comment lines at the top of the file are there today, say nothing this plan builds or tests, and stay as they are.

```ts
// Seats: named harness config directories that a human logged into once.
// Selfwind never reads, copies or stores a credential. A seat only points a harness at a directory.

import os from 'node:os';
import path from 'node:path';

export interface Seat { name: string; harness: string; dir: string | null }
// One window of a login: the share of it that is used, where 1 is all of it, and the moment it resets, in milliseconds.
export interface Window { used: number; resetsAt: number }
export interface SeatEvent { kind: string; at: number; seat?: string; until?: number; in?: number; out?: number; cache_read?: number; cache_write?: number; five_hour?: unknown; seven_day?: unknown }
// What the newest session line of a seat with a reading says: how full its login was, and when.
export interface SeatReading { at: number; five_hour: Window | null; seven_day: Window | null }
export interface SeatUse { seat: Seat; tokens: number; limitedUntil: number | null; reading: SeatReading | null; room: number }

export const WINDOW_MS = 18000000; // five hours

const FIELDS = ['name', 'harness', 'dir'];
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const TOKEN_FIELDS = ['in', 'out', 'cache_read', 'cache_write'] as const;

export function seatFile(home: string = os.homedir()): string {
  return path.join(home, '.selfwind', 'seats.json');
}

export function loadSeats(text: string | null): { seats: Seat[]; errors: string[] } {
  if (text === null) {
    return { seats: [{ name: 'default', harness: 'claude-code', dir: null }], errors: [] };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { seats: [], errors: ['seat file: not valid JSON'] };
  }
  if (!Array.isArray(data) || data.length === 0) {
    return { seats: [], errors: ['seat file: must be a JSON array of at least one seat'] };
  }

  const errors: string[] = [];
  const seats: Seat[] = [];
  const names = new Set<string>();

  data.forEach((raw: unknown, i: number) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      errors.push(`seat #${i + 1}: must be an object`);
      return;
    }
    const o = raw as Record<string, unknown>;
    const label = typeof o.name === 'string' ? `seat ${JSON.stringify(o.name)}` : `seat #${i + 1}`;
    const before = errors.length;

    for (const k of Object.keys(o)) {
      if (!FIELDS.includes(k)) errors.push(`${label}: unknown field ${JSON.stringify(k)}`);
    }
    for (const f of FIELDS) {
      if (!(f in o)) errors.push(`${label}: missing field ${f}`);
    }
    if ('name' in o) {
      if (typeof o.name !== 'string' || !NAME_RE.test(o.name)) {
        errors.push(`${label}: field name must match ${NAME_RE.source}`);
      } else if (names.has(o.name)) {
        errors.push(`${label}: field name is not unique`);
      }
    }
    if ('harness' in o && o.harness !== 'claude-code') {
      errors.push(`${label}: field harness must be claude-code`);
    }
    if ('dir' in o && o.dir !== null && (typeof o.dir !== 'string' || !path.isAbsolute(o.dir))) {
      errors.push(`${label}: field dir must be null or an absolute path`);
    }

    if (errors.length === before) {
      const name = o.name as string;
      names.add(name);
      seats.push({ name, harness: o.harness as string, dir: o.dir as string | null });
    }
  });

  if (errors.length > 0) return { seats: [], errors };
  return { seats, errors: [] };
}

function windowOf(v: unknown): Window | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const w = v as Record<string, unknown>;
  if (typeof w.used !== 'number' || !Number.isFinite(w.used) || w.used < 0) return null;
  if (typeof w.resetsAt !== 'number' || !Number.isFinite(w.resetsAt) || w.resetsAt <= 0) return null;
  return { used: w.used, resetsAt: w.resetsAt };
}

// The part of a session line that keeps what the harness said about the login: its two windows, or nothing when it said nothing.
export function readingFields(limits: { five_hour: Window | null; seven_day: Window | null } | null | undefined): { five_hour?: Window | null; seven_day?: Window | null } {
  if (limits === null || limits === undefined) return {};
  return { five_hour: limits.five_hour, seven_day: limits.seven_day };
}

// The share of a login that is still free, from 0 to 1: 1 minus the fuller of its two windows.
// A window whose reset has passed counts as empty, and so does a window that is null. Without a reading the room is 1.
export function roomOf(reading: SeatReading | null, now: number): number {
  if (reading === null) return 1;
  const used = (w: Window | null): number => (w === null || w.resetsAt <= now ? 0 : Math.min(1, w.used));
  return 1 - Math.max(used(reading.five_hour), used(reading.seven_day));
}

export function seatUse(seats: Seat[], events: SeatEvent[], now: number, windowMs: number): SeatUse[] {
  const since = now - windowMs;
  return seats.map((seat) => {
    let tokens = 0;
    let limitedUntil: number | null = null;
    let reading: SeatReading | null = null;
    for (const e of events) {
      if (e.seat !== seat.name) continue;
      if (e.kind === 'session') {
        const five_hour = windowOf(e.five_hour);
        const seven_day = windowOf(e.seven_day);
        const reads = five_hour !== null || seven_day !== null;
        if (reads && (reading === null || e.at >= reading.at)) reading = { at: e.at, five_hour, seven_day };
      }
      if (e.kind === 'session' && e.at > since) {
        for (const k of TOKEN_FIELDS) {
          const v = e[k];
          if (typeof v === 'number' && Number.isFinite(v)) tokens += v;
        }
      } else if (e.kind === 'limit' && typeof e.until === 'number' && e.until > now) {
        if (limitedUntil === null || e.until > limitedUntil) limitedUntil = e.until;
      }
    }
    return { seat, tokens, limitedUntil, reading, room: roomOf(reading, now) };
  });
}

export function pickSeat(seats: Seat[], events: SeatEvent[], now: number, windowMs: number): { seat: Seat } | { waitUntil: number } {
  if (seats.length === 0) throw new Error('pickSeat: no seats');
  const uses = seatUse(seats, events, now, windowMs);
  const free = uses.filter((u) => u.limitedUntil === null);
  if (free.length === 0) return { waitUntil: Math.min(...uses.map((u) => u.limitedUntil as number)) };
  free.sort((a, b) => b.room - a.room || a.tokens - b.tokens || (a.seat.name < b.seat.name ? -1 : a.seat.name > b.seat.name ? 1 : 0));
  return { seat: free[0].seat };
}
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/seats.test.ts`.

- `readingFields(limits)` gives the two windows of what the harness said, as the fields `five_hour` and `seven_day`, and an empty object when `limits` is null or undefined. (`reading fields`)
- `roomOf(reading, now)` gives 1 minus the fuller of the two windows of a reading. A window whose `resetsAt` is `now` or earlier counts as empty, a window that is null counts as empty, and a window that says more than 1 counts as 1. Without a reading the room is 1. (`room of a login`)
- `seatUse` gives each seat the field `reading`: the two windows and the moment `at` of its newest session line that holds a reading, or null when it has none. A newer session line without a reading does not take the reading away, and a session line from before the `windowMs` of the token count still gives its reading. (`seat reading`)
- A window reads when it is an object, no list, whose `used` is a number of 0 or more and whose `resetsAt` is a number above 0. A window of which nothing is used reads. A session line of which neither window reads holds no reading. (`seat reading`)
- `seatUse` gives each seat the field `room`: `roomOf` of that reading at `now`. (`seat reading`)
- `pickSeat` gives the free seat with the most room, whatever its tokens. A seat without a reading has room 1. With the same room the seat with the fewest tokens goes first, also when another seat comes first by name. (`most room`)
- Without any reading the order is the one of today: the fewest tokens, then the name. (the test `the least used seat is picked, and ties go by name`, which exists)

**`test/seats.test.ts`**: two changes. No other line that is there today changes.

1. The line that starts with `import { WINDOW_MS, loadSeats, pickSeat, ` becomes the line of the block below.

```ts
import { WINDOW_MS, loadSeats, pickSeat, readingFields, roomOf, seatFile, seatUse } from '../src/seats.ts';
```

2. At the end of the file, after one empty line, comes the block below. Copy it; change no line. It holds no import line: `readingFields` and `roomOf` come from the import line above, and every other name it uses is imported or defined in the file above it.

```ts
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
```

The pins change these lines of `src/seats.ts`. Each block shows the line as this plan writes it; the change that fits the intent is yours to write:

- `seats-most-room`: Sort the free seats by their tokens before their room.

```ts
free.sort((a, b) => b.room - a.room || a.tokens - b.tokens || (a.seat.name < b.seat.name ? -1 : a.seat.name > b.seat.name ? 1 : 0));
```

- `seats-room`: Take the emptier of the two windows.

```ts
return 1 - Math.max(used(reading.five_hour), used(reading.seven_day));
```

- `seats-reading`: Keep the oldest reading of a seat.

```ts
if (reads && (reading === null || e.at >= reading.at)) reading = { at: e.at, five_hour, seven_day };
```

- `seats-reading-fields`: Read the windows of a result that holds none.

```ts
if (limits === null || limits === undefined) return {};
```

### t2

Every session that a build starts writes into its line of the ledger how full its login was. Two files. This task waits for t1: `readingFields` and the picker come from `src/seats.ts` as t1 writes it.

**`src/run.ts`**: two changes. No other line of the file changes.

1. The line `import { loadSeats, pickSeat, seatFile } from './seats.ts';` becomes the line of the block below.

```ts
import { loadSeats, pickSeat, readingFields, seatFile } from './seats.ts';
```

2. In `record`, directly after the line `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`, comes the line of the block below, with the same six spaces in front of it.

```ts
      ...readingFields(r.limits),
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; both are in `test/run.test.ts`.

- The session line of a session whose result holds `limits` gets the fields `five_hour` and `seven_day`, each as the harness sent it. The session line of a session whose result holds no `limits` gets neither field. (`reading written`)
- A run sends a session to the seat with the most room, from the readings that its own earlier sessions wrote: the seat that used the most tokens gets the session when its login has the most room. (`roomier seat`)

**`test/run.test.ts`**: at the end of the file, after one empty line, comes the block below. Copy it; change no line. No line that is there today changes. The block holds no import line: every name it uses is imported or defined in the file above it.

```ts
// What the harness says with a session about the login: the share that is used of the five-hour window and of the week.
const windows = (five: number, week: number): SessionResult['limits'] => ({
  five_hour: { used: five, resetsAt: 4102444800000 }, seven_day: { used: week, resetsAt: 4102531200000 },
});

test('reading written: the line of a session holds the two windows the harness sent, and the line of a session without them holds neither', async () => {
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart([], (c) => (c.role === 'builder' ? { ...normal(c), limits: windows(0.25, 0.5) } : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults())), { state: 'done' });
    const lines = read(ledgerFile(root)).filter((e) => e.kind === 'session') as unknown as Record<string, unknown>[];
    assert.deepEqual(lines.map((l) => l.role), ['builder', 'reviewer']);
    assert.deepEqual(lines[0].five_hour, { used: 0.25, resetsAt: 4102444800000 });
    assert.deepEqual(lines[0].seven_day, { used: 0.5, resetsAt: 4102531200000 });
    assert.equal('five_hour' in lines[1] || 'seven_day' in lines[1], false);
  });
});

test('roomier seat: a run sends a session to the seat with the most room, from the readings its own sessions wrote', async () => {
  await withRepo({ [PLAN]: planFor(TWO_CPS) }, async (root) => {
    const calls: Call[] = [];
    // The login of the first seat is three quarters full. The login of the second is half full, and each session on it uses 10,000 tokens.
    const [first, second] = TWO_SEATS.map((s) => s.name);
    const start = fakeStart(calls, (c) => (c.seat === first
      ? { ...normal(c), limits: windows(0.75, 0.25) }
      : { ...normal(c), limits: windows(0.25, 0.5), usage: { in: 10000, out: 0, cache_read: 0, cache_write: 0 } }));
    assert.deepEqual(await runPlan(runOpts(root, start, defaults(), TWO_SEATS)), { state: 'done' });
    assert.deepEqual(calls.map((c) => c.role), ['builder', 'reviewer', 'builder', 'reviewer']);
    // No reading yet: the first name. Then the seat without a reading. Then the seat with the most room, which used the most tokens.
    assert.deepEqual(calls.map((c) => c.seat), [first, second, second, second]);
  });
});
```

The two pins change the same line of `src/run.ts`. The block shows the line as this plan writes it. A pin may put a line in its place that hands `readingFields` nothing, for example `...readingFields(null),`:

- `run-reading-written`: Leave the reading out of the session line.

```ts
...readingFields(r.limits),
```

- `run-roomier-seat`: Write no reading, so the picker falls back on the tokens.

```ts
...readingFields(r.limits),
```

### t3

`selfwind seats` shows the reading that the picker uses, and the README says how a seat is picked. Four files. This task waits for t1: `u.reading` is the field that t1 adds to what `seatUse` gives.

**`src/cmd/seats.ts`**: in `list`, the line `const reading = lastReading(u.seat.name);` becomes the three lines of the block below, with the same four spaces in front of each. No other line of the file changes.

```ts
    const kept = lastReading(u.seat.name);
    // The reading of the newest session line of the seat in this repo's ledger, unless the reading kept in the home is newer.
    const reading = u.reading !== null && (kept === null || u.reading.at > kept.at) ? { seat: u.seat.name, ...u.reading } : kept;
```

**`test/seats-cmd.test.ts`**: at the end of the file, after one empty line, comes the block below. Copy it; change no line. No line that is there today changes. The block holds no import line: every name it uses is imported or defined in the file above it.

```ts
test('seats ledger reading: a seat shows the reading of its newest session line in this repo, unless the kept reading is newer', () => {
  const sb = sandbox();
  try {
    const line = (ageMs: number, used: number): string => JSON.stringify({
      kind: 'session', at: Date.now() - ageMs, plan: 'p', checkpoint: 'c1', task: 't1', role: 'builder', seat: 'default', model: 'haiku', effort: 'low',
      in: 1, out: 1, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok',
      five_hour: { used, resetsAt: FIVE_MS }, seven_day: { used: 0.5, resetsAt: SEVEN_MS },
    });
    // Two session lines of the seat: the one of fifteen minutes ago says 75%, the one of two minutes ago says 25%.
    mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.project, '.selfwind', 'ledger.jsonl'), `${line(900000, 0.75)}\n${line(130000, 0.25)}\n`);
    const fromLedger = /^default  5h 25% \(resets .+\)  week 50% \(resets .+\)  read 2 min ago  free\n$/;
    const kept = (ageMs: number) => ({ seat: 'default', at: Date.now() - ageMs, five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });

    // No kept reading: the newest line of the ledger shows.
    assert.match(run(sb, ['seats']).stdout, fromLedger);
    // A kept reading of ten minutes ago is older than that line: the line still shows.
    assert.equal(keepReading(kept(600000), sb.home), true);
    assert.match(run(sb, ['seats']).stdout, fromLedger);
    // A kept reading of five seconds ago is newer than that line: the kept reading shows.
    assert.equal(keepReading(kept(5000), sb.home), true);
    assert.match(run(sb, ['seats']).stdout.split('\n')[0], LINE('default', 'just now'));
  } finally { sb.cleanup(); }
});
```

**`README.md`**: two changes. No other line of the file changes.

1. The line that starts with `- `selfwind session `` becomes the line of the block below.

```text
- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.
```

2. Under `## Seats`, directly after the line that starts with `A seat is a name, a harness and a config directory`, come an empty line and the line of the block below. The empty line that stood after that paragraph stays, so the new line has one empty line above it and one below it.

```text
A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.
```

**`test/readme-seats.test.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');

const SESSION = '- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.';
const ROOM = 'A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.';

test('readme session line: one session runs on the seat with the most room', () => {
  const hits = readme.filter((line) => line.startsWith('- `selfwind session '));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], SESSION);
});

test('readme room: the section Seats says which seat a session goes to', () => {
  const at = readme.indexOf('## Seats');
  assert.ok(at >= 0);
  assert.ok(readme[at + 2].startsWith('A seat is a name, a harness and a config directory'));
  assert.deepEqual(readme.slice(at + 3, at + 6), ['', ROOM, '']);
  assert.ok(readme[at + 6].startsWith('To add a seat, run `selfwind seats add <name>`'));
  assert.equal(readme.filter((line) => line.includes('most room')).length, 2);
});
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- `selfwind seats` shows for a seat the reading of its newest session line in the ledger of the directory it runs in, with the age of that line: of two session lines, the newer one. It does so when no reading of the seat is kept in the home, and when the kept reading is older than that line. When the kept reading is newer, it shows the kept reading. (`ledger reading` in `test/seats-cmd.test.ts`)
- The line of the README about `selfwind session` says that the session runs on the free seat whose login has the most room. (`readme session line` in `test/readme-seats.test.ts`)
- The section `## Seats` of the README says how a seat is picked, in one line between the paragraph about what a seat is and the paragraph about adding one. (`readme room` in `test/readme-seats.test.ts`)

The pins change these lines. Each block shows the line as this plan writes it; the change that fits the intent is yours to write:

- `seats-ledger-reading`, in `src/cmd/seats.ts`: Show the kept reading when the line of the ledger is newer.

```ts
const reading = u.reading !== null && (kept === null || u.reading.at > kept.at) ? { seat: u.seat.name, ...u.reading } : kept;
```

- `readme-session-room`, in `README.md`: Say that the session runs on the seat with the least use.

```text
- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.
```

- `readme-room`, in `README.md`: Say that the emptier of the two windows counts.

```text
A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.
```

## Checkpoints

```json
[
  {"id":"c1","title":"A session goes to the seat whose login has the most room","delivers":"Every builder, every reviewer of a checkpoint and every lead of a re-plan writes how full its login was into its line of the ledger. `selfwind queue`, `selfwind run`, `selfwind session` and the daemon start a session on the free seat with the most room, and `selfwind seats` shows the reading they use.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const top=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(top,'home'),repo=path.join(top,'repo');fs.mkdirSync(path.join(home,'.selfwind'),{recursive:true});fs.mkdirSync(path.join(repo,'.selfwind'),{recursive:true});fs.writeFileSync(path.join(home,'.selfwind','seats.json'),JSON.stringify(['a','b'].map((name)=>({name,harness:'claude-code',dir:null}))));const at=Date.now()-60000;const line=(seat,tokens,used)=>JSON.stringify({kind:'session',at,plan:'p',checkpoint:'c1',task:'t1',role:'builder',seat,model:'haiku',effort:'low',in:tokens,out:0,cache_read:0,cache_write:0,wall_ms:1,outcome:'ok',five_hour:{used,resetsAt:at+3600000},seven_day:{used:0.25,resetsAt:at+86400000}});const ledger=path.join(repo,'.selfwind','ledger.jsonl');fs.writeFileSync(ledger,line('a',10,0.75)+'\\n'+line('b',5000,0.5)+'\\n');const env={...process.env,HOME:home,USERPROFILE:home};for(const k of Object.keys(env))if(k.toUpperCase()==='CLAUDE_CONFIG_DIR')delete env[k];const cli=path.resolve('bin/selfwind.ts'),fake=path.resolve('test/fixtures/fake-harness.ts');const run=(args)=>cp.spawnSync(process.execPath,[cli,...args],{cwd:repo,env,encoding:'utf8',timeout:60000});const seats=run(['seats']);const sess=run(['session','--role','reviewer','--prompt','hi','--bin',JSON.stringify([process.execPath,fake,'--out',path.join(top,'out.json'),'--mode','ok'])]);const rows=fs.readFileSync(ledger,'utf8').trim().split('\\n').map((l)=>JSON.parse(l));const last=rows[rows.length-1];const ok=seats.status===0&&/^a  5h 75% /m.test(seats.stdout)&&/^b  5h 50% /m.test(seats.stdout)&&sess.status===0&&rows.length===3&&last.seat==='b';process.stdout.write(String(seats.stdout)+String(seats.stderr)+String(sess.stderr)+'the session ran on seat '+String(last.seat)+'\\n');fs.rmSync(top,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"416c6f052d9a195974947aa31cd638ed788140f5","evidence":"2026-12-01T14:43:50.485Z: 9 of 9 criteria proved. Tokens 978792, wall clock 301 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1 goes first. t2 and t3 wait for it and then run side by side: neither reads what the other writes.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree, so `bin/selfwind.ts` is the code this plan builds. The command makes a directory of its own with a home and a repo in it. The home holds a seat file with the two seats `a` and `b`. The ledger of the repo holds one session line for each, written a minute ago: `a` used 10 tokens and its five-hour window is 75% used, `b` used 5,000 tokens and its five-hour window is 50% used. Then it runs the real entry point twice in that repo, with `HOME` and `USERPROFILE` on that home: `selfwind seats`, and `selfwind session` with the fake harness of the tests (`test/fixtures/fake-harness.ts`) as its `--bin`, so no session of a real harness starts. It passes when both commands exit 0, `selfwind seats` prints a line that starts with `a  5h 75% ` and one that starts with `b  5h 50% `, and the ledger then holds three lines, of which the last, the one `selfwind session` added, names the seat `b`. Then it removes its directory. On the code of before this plan it exits 1: `selfwind seats` prints the tokens of each seat, and the session runs on `a`, the seat with the fewest tokens. It takes a few seconds.
4. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"seats-most-room","task":"t1","claim":"The picker gives the free seat whose login has the most room, whatever its tokens.","test":["node","--test","--test-name-pattern","most room","test/seats.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Sort the free seats by their tokens before their room.","find":"b.room - a.room || a.tokens - b.tokens","replace":"a.tokens - b.tokens || b.room - a.room"},"status":"passed","evidence":"2026-12-01T14:43:30.059Z test 133 ms, changed run exit 1"},
  {"id":"seats-room","task":"t1","claim":"The room of a login is 1 minus the fuller of its two windows.","test":["node","--test","--test-name-pattern","room of a login","test/seats.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Take the emptier of the two windows.","find":"return 1 - Math.max(used(reading.five_hour), used(reading.seven_day));","replace":"return 1 - Math.min(used(reading.five_hour), used(reading.seven_day));"},"status":"passed","evidence":"2026-12-01T14:43:30.309Z test 120 ms, changed run exit 1"},
  {"id":"seats-reading","task":"t1","claim":"The reading of a seat is the one of its newest session line that holds one.","test":["node","--test","--test-name-pattern","seat reading","test/seats.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Keep the oldest reading of a seat.","find":"if (reads && (reading === null || e.at >= reading.at))","replace":"if (reads && (reading === null || e.at <= reading.at))"},"status":"passed","evidence":"2026-12-01T14:43:30.535Z test 110 ms, changed run exit 1"},
  {"id":"seats-reading-fields","task":"t1","claim":"A result without limits gives a session line no reading.","test":["node","--test","--test-name-pattern","reading fields","test/seats.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Read the windows of a result that holds none.","find":"if (limits === null || limits === undefined) return {};","replace":"if (limits === null || limits === undefined) return { five_hour: { used: 0, resetsAt: 1 } };"},"status":"passed","evidence":"2026-12-01T14:43:30.762Z test 111 ms, changed run exit 1"},
  {"id":"run-reading-written","task":"t2","claim":"The line of a session of a build holds the two windows the harness sent.","test":["node","--test","--test-name-pattern","reading written","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the reading out of the session line.","find":"...readingFields(r.limits),","replace":"...readingFields(null),"},"status":"passed","evidence":"2026-12-01T14:43:33.601Z test 1457 ms, changed run exit 1"},
  {"id":"run-roomier-seat","task":"t2","claim":"A run sends a session to the seat with the most room, from the readings its own sessions wrote.","test":["node","--test","--test-name-pattern","roomier seat","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Write no reading, so the picker falls back on the tokens.","find":"...readingFields(r.limits),","replace":"...readingFields(null),"},"status":"passed","evidence":"2026-12-01T14:43:38.300Z test 2321 ms, changed run exit 1"},
  {"id":"seats-ledger-reading","task":"t3","claim":"selfwind seats shows the reading of the newest session line of a seat, unless the kept reading is newer.","test":["node","--test","--test-name-pattern","ledger reading","test/seats-cmd.test.ts"],"mutation":{"file":"src/cmd/seats.ts","intent":"Show the kept reading when the line of the ledger is newer.","find":"u.reading.at > kept.at","replace":"u.reading.at < kept.at"},"status":"passed","evidence":"2026-12-01T14:43:38.895Z test 331 ms, changed run exit 1"},
  {"id":"readme-session-room","task":"t3","claim":"The README says that selfwind session runs on the seat with the most room.","test":["node","--test","--test-name-pattern","readme session line","test/readme-seats.test.ts"],"mutation":{"file":"README.md","intent":"Say that the session runs on the seat with the least use.","find":"runs one session on the free seat whose login has the most room, and logs","replace":"runs one session on the seat with the least use, and logs"},"status":"passed","evidence":"2026-12-01T14:43:39.109Z test 103 ms, changed run exit 1"},
  {"id":"readme-room","task":"t3","claim":"The section Seats of the README says how a seat is picked.","test":["node","--test","--test-name-pattern","readme room","test/readme-seats.test.ts"],"mutation":{"file":"README.md","intent":"Say that the emptier of the two windows counts.","find":"The fuller of the two counts, and a window whose reset has passed counts as empty.","replace":"The emptier of the two counts, and a window whose reset has passed counts as empty."},"status":"passed","evidence":"2026-12-01T14:43:39.347Z test 132 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, is `src/seats.ts` the code of this plan line for line, did `src/run.ts` change in the two places its task names and nowhere else, did `src/cmd/seats.ts` change in the one place its task names, do the diffs of `test/run.test.ts` and `test/seats-cmd.test.ts` show only lines added at their end, does the diff of `test/seats.test.ts` show one changed import line and lines added at its end, is `test/readme-seats.test.ts` the code of this plan line for line, did `README.md` change in the two places its task names, does any test start a real session, and does any test leave a directory behind.

Hand over: the plan file and git are the whole state. What to read after this plan: the `session` lines of the builders and the reviewers in `.selfwind/ledger.jsonl` of the plans that follow hold `five_hour` and `seven_day`, and `selfwind seats` shows that reading with its age. This is also the first plan whose reviewer gets the files of its diff in its prompt: its `reviewer` line next to the one of plan 0019 (692,881 tokens, 18 turns, a diff of 15 files), and the line `review of c1: files shown ...` in `~/.selfwind/daemon.log`.

Left out on purpose, with the reason:

- The reading in the session lines of the reader of a new plan (`src/planreview.ts`), of the lead that plans a goal (`src/cmd/start.ts`) and of `selfwind session` (`src/cmd/session.ts`). They are picked by room with this plan, because they call the same `pickSeat`; their own lines write no reading yet. The sessions of a build are most of the sessions. A later plan adds the three.
- A reading in the home directory after every session. A line of the ledger needs no path to a home, so a test cannot write into the home of the person who runs it. The cost: a second repo does not see the reading that a session in this repo wrote, until its own first session on that seat.
- A share at which a seat is skipped before it is full. Nobody asked for it, and a seat at its limit is skipped already.
- Sessions that start together still go to the same seat when it has the most room. With the same room they spread, as today.
- Nothing was run on Linux.

Next plans, in order. Each is planned when its turn comes:

1. The top of the README: the logo and the drawing of the board.
2. The session lines of the reader of a new plan, of the lead that plans a goal and of `selfwind session` hold the reading too.
3. A short README with the rest in `docs/`.

## Replaced

- readme-session-room, replaced by 0023-readme-short: The line that selfwind session runs on the seat with the most room now stands in docs/commands.md, which commands-lines holds.
- readme-room, replaced by 0023-readme-short: The section Seats of the README now stands in docs/commands.md, which commands-seats holds.
