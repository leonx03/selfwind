# Plan 0015: how full a seat's login is

## Goal

`selfwind seats` shows for each seat how full its login is, as the harness itself says it: the share of the five-hour window and of the weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` first asks each login, with one short session per seat. Today `selfwind seats` shows only the tokens that Selfwind's own sessions used in the repo you are in: on 2026-12-01 it said `default  0 tokens in window  free` while the owner's login stood at 16% of its five hours. Selfwind still never reads a login: the harness prints the numbers in every session it runs. This is the first of two parts. The second lets every session of the line keep its reading and lets the seat picker take the seat with the most room.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code).
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it.
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind seats --fresh` without `--bin`. Without `--bin` that command starts the real harness on the owner's login.
  - A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory: the seat file and the readings are kept under the home directory.
  - No test that exists today is renamed or removed. One line of one test changes; t1 names it.
  - A new test name does not hold a pattern of an earlier plan. In `test/adapter.test.ts` they are `session env`, `session seat`, `read-only tools`, `prompt on stdin`, `session deadline`, `session limited` and `seat directory denied`. In `test/readme.test.ts` they are `readme start line`, `readme answer line`, `readme one builder`, `readme daemon line`, `readme repos line`, `readme signal` and `readme status line`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file:
  - `src/adapters/claude-code.ts`: `const env = cleanEnv(`, `{ CLAUDE_CONFIG_DIR: opts.seat.dir }`, `'Read,Grep,Glob', '--permission-mode', 'dontAsk'`, `'--no-session-persistence',`, `Math.min(opts.deadlineMs, MAX_TIMER_MS)`, `const limited = o.is_error === true`, `if (seatDir) dirs.unshift(toRulePath(seatDir));`
  - `src/cmd/seats.ts`: `renameSync(tmp, file);`
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`, `with every open question, its recommendation and the command that answers it.`
- What exists, read on 2026-12-01:
  - `startSession(opts)` in `src/adapters/claude-code.ts` runs the harness command, `opts.bin` or `['claude']`, with the prompt on standard input, and resolves with a `SessionResult`: `ok`, `text`, `timedOut`, `limited`, `resetAt`, `usage` and `wallMs`. It asks the harness for `--output-format json` and reads standard output as one JSON object, the result.
  - Asked for `--output-format stream-json --verbose`, the real harness prints one JSON object per line. One real session on 2026-12-01 (harness 2.1.333) printed four lines, here without the fields nothing reads:

    ```text
    {"type":"system","subtype":"init"}
    {"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"ok"}]}}
    {"type":"rate_limit_event","rate_limit_info":{"status":"allowed","resetsAt":1796121000,"rateLimitType":"five_hour","unifiedWindows":{"five_hour":{"utilization":0.16,"resetsAt":1796121000,"status":"allowed"},"seven_day":{"utilization":0.18,"resetsAt":1796655600,"status":"allowed"}}}}
    {"type":"result","subtype":"success","is_error":false,"api_error_status":null,"result":"ok","usage":{"input_tokens":2,"output_tokens":4,"cache_read_input_tokens":3223,"cache_creation_input_tokens":3460}}
    ```

    The last line is the result object the adapter reads today, with the same fields. `utilization` is a share, where 1 is the whole window. `resetsAt` is in seconds since 1970. The third line is not in the documentation of the harness, so it can be missing or change shape: nothing may fail when it does.
  - `test/fixtures/fake-harness.ts` plays the harness in tests. It records what it was given in the file named by `--out` and then does what `--mode` says. Its modes print one result object, or plain text, or hang.
  - A seat is `{ name, harness, dir }` (`src/seats.ts`). A name matches `^[a-z0-9][a-z0-9-]*$`. `dir` is the config directory of the login, or `null` for the harness's own login. With no seat file there is one seat, `default`.
  - `selfwind seats` (`src/cmd/seats.ts`) prints one line per seat, `<name>  <tokens> tokens in window  <state>`, where the state is `free` or `limited until <time>`. Two tests in `test/session.test.ts` compare that output as a whole. They stay green: a seat without a reading keeps that line.
  - The tools of every session are denied the directory `~/.selfwind` (`denyRules` in the adapter), so no session can read or change a reading.
- The code and the tests of t1, t2, t3 and t4 were run on this PC on 2026-12-01 against the code that exists: the tests of this plan passed, every pin made its test fail, the whole suite stayed green, and the saved output of the real session above came through the changed adapter with both windows.
- Fixtures that exist:
  - `test/adapter.test.ts`: `inDir(fn)` runs an `async` body with a fresh directory and awaits it; `opts(dir, mode)` gives the options of a session that runs the fake harness in that mode and records in `<dir>/out.json`.
  - `removeDir(dir)` in `test/fixtures/rm.ts` removes a directory and retries where Windows needs it.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The adapter reads the limit event","owns":["src/adapters/claude-code.ts","test/adapter.test.ts","test/fixtures/fake-harness.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The store of readings","owns":["src/readings.ts","test/readings.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"seats shows the readings, and --fresh asks","owns":["src/cmd/seats.ts","test/seats-cmd.test.ts"],"waits":["t1","t2"],"why":"It reads the limits field of a session and uses the stream mode of the fake harness, which t1 writes, and it calls keepReading, lastReading and readingText, which t2 writes in src/readings.ts."},
  {"id":"t4","checkpoint":"c1","title":"README: the seats line","owns":["README.md","test/readme.test.ts"],"waits":[],"why":""}
]
```

### t1

The adapter asks the harness for one JSON line per event and reads the limit event among them. Three files.

**`src/adapters/claude-code.ts`**: four changes. Nothing else in the file changes.

1. The line that starts with `export interface SessionResult` becomes these three lines:

```ts
export interface Window { used: number; resetsAt: number }
export interface Limits { five_hour: Window | null; seven_day: Window | null }
export interface SessionResult { ok: boolean; text: string; timedOut: boolean; limited: boolean; resetAt: number | null; usage: { in: number; out: number; cache_read: number; cache_write: number }; limits?: Limits | null; wallMs: number }
```

2. The whole function `interpret`, from its line `function interpret(` to its closing brace, becomes the block below: four helpers and the new `interpret`. Copy it; change no line.

```ts
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function windowOf(v: unknown): Window | null {
  if (!isRecord(v)) return null;
  const used = v.utilization;
  const at = v.resetsAt;
  if (typeof used !== 'number' || !Number.isFinite(used) || used < 0) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return null;
  return { used, resetsAt: Math.round(at * 1000) };
}

// The limit event of the harness: how full the two windows of the login are. null when neither window reads.
export function limitsOf(event: unknown): Limits | null {
  if (!isRecord(event) || !isRecord(event.rate_limit_info)) return null;
  const windows = event.rate_limit_info.unifiedWindows;
  if (!isRecord(windows)) return null;
  const five_hour = windowOf(windows.five_hour);
  const seven_day = windowOf(windows.seven_day);
  if (five_hour === null && seven_day === null) return null;
  return { five_hour, seven_day };
}

// What the harness printed, line by line: its last result line, its last limit event that reads,
// and the lines that are no JSON object.
function sift(stdout: string): { result: Record<string, unknown> | null; limits: Limits | null; plain: string } {
  let result: Record<string, unknown> | null = null;
  let limits: Limits | null = null;
  const plain: string[] = [];
  for (const line of stdout.split('\n')) {
    let o: unknown = null;
    try {
      o = JSON.parse(line);
    } catch {
      o = null;
    }
    if (!isRecord(o)) {
      plain.push(line);
      continue;
    }
    if (o.type === 'result') result = o;
    if (o.type === 'rate_limit_event') limits = limitsOf(o) ?? limits;
  }
  if (result === null) {
    try {
      const whole: unknown = JSON.parse(stdout.trim());
      if (isRecord(whole)) result = whole;
    } catch {
      // not one JSON object either
    }
  }
  return { result, limits, plain: plain.join('\n') };
}

function interpret(code: number | null, stdout: string, stderr: string, now: number): Outcome {
  const tail = (stdout + stderr).slice(-TAIL);
  const seen = sift(stdout);
  const limits = seen.limits;
  if (seen.result === null) {
    const plain = seen.plain + stderr;
    const limited = LIMIT.test(plain);
    return { ok: false, text: tail, timedOut: false, limited, resetAt: limited ? resetFrom(plain, now) : null, usage: { ...NO_USAGE }, limits };
  }
  const o = seen.result;
  const result = typeof o.result === 'string' ? o.result : null;
  const limited = o.is_error === true && (o.api_error_status === 429 || (result !== null && LIMIT.test(result)));
  const ok = code === 0 && o.is_error === false && result !== null;
  return {
    ok,
    text: result ?? tail,
    timedOut: false,
    limited,
    resetAt: limited ? resetFrom(result ?? tail, now) : null,
    usage: usageOf(o),
    limits,
  };
}
```

3. In `startSession`, the one line that holds `const failed = ` becomes the line below. It keeps the four spaces it starts with today:

```ts
const failed = (text: string): Outcome => ({ ok: false, text, timedOut: false, limited: false, resetAt: null, usage: { ...NO_USAGE }, limits: null });
```

4. In `startSession`, the one line that holds `'-p', '--output-format', 'json',` becomes the line below. It keeps the six spaces it starts with today:

```ts
'-p', '--output-format', 'stream-json', '--verbose', '--model', opts.model, '--effort', opts.effort,
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- A session asks the harness for `--output-format stream-json` and `--verbose`; without `--verbose` the real harness refuses that format. (`stream flags`)
- Standard output is read line by line. The last line that is a JSON object with the type `result` is the result, and everything the adapter read from the result before, it reads from that line. (`window reading`, and every test that exists)
- When no line has the type `result`, standard output as a whole is tried as one JSON object, as before. (every test that exists: the old modes of the fake harness print one object and no line break)
- `limitsOf(event)` reads `rate_limit_info.unifiedWindows.five_hour` and `.seven_day`. A window reads when its `utilization` is a finite number of 0 or more and its `resetsAt` is a finite number above 0. `used` is the `utilization` as it is. `resetsAt` comes in seconds and is kept in milliseconds, rounded. (`window reading`, `limit event shapes`)
- A window that does not read is `null` and the other one stays. With no window that reads, `limitsOf` gives `null`. (`window half`, `window broken`, `limit event shapes`)
- `limits` in the result is what the last limit event that reads gave. It is `null` for a session that printed none, and for a command that could not start. A session with a broken limit event is still `ok`. (`window missing`, `window broken`)
- In the type the field is optional, `limits?: Limits | null`: other code builds a `SessionResult` without it, `src/cmd/demo.ts` for one, and stays right that way. Whoever reads it takes `r.limits ?? null`.
- A session that printed no result is limited only when the limit message stands in a line that is no JSON object, or on standard error. A JSON line that quotes the message does not count: with one line per event, everything a session says passes through standard output. (`quoted limit`, and the tests `session plain limit` and `session garbage` that exist)

The pins change these lines:

- `adapter-stream-flags`: `'-p', '--output-format', 'stream-json', '--verbose', '--model', opts.model, '--effort', opts.effort,`
- `adapter-window-reading`: `return { used, resetsAt: Math.round(at * 1000) };`
- `adapter-window-half`: `if (five_hour === null && seven_day === null) return null;`
- `adapter-quoted-limit`: `const limited = LIMIT.test(plain);`

**`test/fixtures/fake-harness.ts`** becomes exactly the code below. Next to what it did, it records its working directory as `cwd`, and it has four modes that print one JSON line per event: `stream` (both windows), `stream-half` (one window that does not read), `stream-broken` (no window that reads) and `stream-quote` (an assistant line that quotes the limit message, no result, exit 1). The resets of its windows are fixed moments in the year 2100, so a reading from it is never past its reset.

```ts
// Plays the Claude Code harness for tests. It is never the real claude.
// It records what it was given in the file named by --out, then does what --mode says.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const value = (name: string): string => {
  const i = args.indexOf(name);
  return i === -1 ? '' : (args[i + 1] ?? '');
};

const LIMIT_TEXT = "You've hit your session limit · resets 3:45pm";
const LIMIT_NO_RESET = "You've hit your session limit";
const USAGE = { input_tokens: 11, output_tokens: 22, cache_read_input_tokens: 33, cache_creation_input_tokens: 44 };
const FIVE = { utilization: 0.16, resetsAt: 4102444800, status: 'allowed' };
const SEVEN = { utilization: 0.18, resetsAt: 4102531200, status: 'allowed' };
const INIT = { type: 'system', subtype: 'init' };
const SAID = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'fake done' }] } };
const QUOTE = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: LIMIT_TEXT }] } };
const limitEvent = (windows: unknown): unknown => ({
  type: 'rate_limit_event',
  rate_limit_info: { status: 'allowed', resetsAt: 4102444800, rateLimitType: 'five_hour', unifiedWindows: windows },
});

async function main(): Promise<void> {
  const out = value('--out');
  const mode = value('--mode');

  let stdin = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) stdin += chunk;

  let child: number | null = null;
  if (mode === 'hang') {
    const kid = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'ignore', windowsHide: true });
    child = kid.pid ?? null;
  }
  writeFileSync(out, JSON.stringify({ argv: args, env: process.env, stdin, pid: process.pid, child, cwd: process.cwd() }));

  const reply = (obj: unknown, code: number): void => {
    process.stdout.write(JSON.stringify(obj));
    process.exitCode = code;
  };
  const base = { type: 'result', num_turns: 1, duration_ms: 5, total_cost_usd: 0.01, permission_denials: [] };
  const done = { ...base, subtype: 'success', is_error: false, api_error_status: null, result: 'fake done', usage: USAGE };
  const lines = (events: unknown[], code: number): void => {
    process.stdout.write(events.map((e) => `${JSON.stringify(e)}\n`).join(''));
    process.exitCode = code;
  };
  switch (mode) {
    case 'ok':
      reply({ ...base, subtype: 'success', is_error: false, api_error_status: null, result: 'fake done', usage: USAGE }, 0);
      break;
    case 'error':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: null, result: 'fake failure', usage: {} }, 1);
      break;
    case 'limit':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: 429, result: LIMIT_TEXT, usage: {} }, 1);
      break;
    case 'limit-text':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: null, result: LIMIT_TEXT, usage: {} }, 1);
      break;
    case 'limit-no-reset':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: 429, result: LIMIT_NO_RESET, usage: {} }, 1);
      break;
    case 'stream':
      lines([INIT, SAID, limitEvent({ five_hour: FIVE, seven_day: SEVEN }), done], 0);
      break;
    case 'stream-half':
      lines([INIT, SAID, limitEvent({ five_hour: FIVE, seven_day: { utilization: 'much', resetsAt: 4102531200 } }), done], 0);
      break;
    case 'stream-broken':
      lines([INIT, SAID, limitEvent({ five_hour: { utilization: -1, resetsAt: 4102444800 }, seven_day: null }), done], 0);
      break;
    case 'stream-quote':
      lines([INIT, QUOTE], 1);
      break;
    case 'limit-plain':
      process.stdout.write(LIMIT_TEXT);
      process.exitCode = 1;
      break;
    case 'garbage':
      process.stdout.write('this is not json');
      process.exitCode = 1;
      break;
    case 'hang':
      setTimeout(() => {}, 8000);
      break;
    default:
      process.stderr.write(`fake-harness: unknown mode ${mode}`);
      process.exitCode = 2;
  }
}

main();
```

**`test/adapter.test.ts`**: three lines change and a block is added. No other line changes.

- The line that imports from `../src/adapters/claude-code.ts` becomes `import { limitsOf, startSession, parseReset } from '../src/adapters/claude-code.ts';`
- The line that starts with `type Mode = ` becomes `type Mode = 'ok' | 'error' | 'limit' | 'limit-text' | 'limit-plain' | 'limit-no-reset' | 'garbage' | 'hang' | 'stream' | 'stream-half' | 'stream-broken' | 'stream-quote';`
- In the test whose name starts with `command flags`, the line `assert.equal(argAfter(argv, '--output-format'), 'json');` becomes `assert.equal(argAfter(argv, '--output-format'), 'stream-json');`
- At the end of the file comes the block below. Copy it; change no line.

```ts
const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

test('window reading: a session that prints the limit event gives both windows in milliseconds', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream'));
    assert.equal(r.ok, true);
    assert.equal(r.text, 'fake done');
    assert.deepEqual(r.usage, { in: 11, out: 22, cache_read: 33, cache_write: 44 });
    assert.deepEqual(r.limits, { five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });
  });
});

test('window missing: a session that prints no limit event gives null', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok'));
    assert.equal(r.ok, true);
    assert.equal(r.limits, null);
  });
  await inDir(async (dir) => {
    const r = await startSession({ ...opts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.limits, null);
  });
});

test('window half: one window that does not read is null and the other stays', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-half'));
    assert.deepEqual(r.limits, { five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: null });
  });
});

test('window broken: a limit event with no window that reads gives null and the session stays ok', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-broken'));
    assert.equal(r.ok, true);
    assert.equal(r.limits, null);
  });
});

test('quoted limit: an assistant line that quotes the limit message does not count as a limit', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-quote'));
    assert.equal(r.ok, false);
    assert.equal(r.limited, false);
    assert.equal(r.resetAt, null);
  });
});

test('stream flags: the session asks the harness for one JSON line per event', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok'));
    const argv = (JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as { argv: string[] }).argv;
    assert.equal(argv[argv.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(argv.includes('--verbose'));
  });
});

test('limit event shapes: limitsOf reads seconds as milliseconds and gives null for what is no reading', () => {
  const ev = (w: unknown): unknown => ({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: w } });
  assert.deepEqual(limitsOf(ev({ five_hour: { utilization: 0, resetsAt: 10 } })), { five_hour: { used: 0, resetsAt: 10000 }, seven_day: null });
  assert.deepEqual(limitsOf(ev({ seven_day: { utilization: 1.2, resetsAt: 10.4 } })), { five_hour: null, seven_day: { used: 1.2, resetsAt: 10400 } });
  for (const bad of [null, 'x', [], {}, { rate_limit_info: null }, { rate_limit_info: {} }, ev(null), ev([]), ev({}),
    ev({ five_hour: { utilization: -0.1, resetsAt: 10 } }), ev({ five_hour: { utilization: '0.1', resetsAt: 10 } }),
    ev({ five_hour: { utilization: 0.1, resetsAt: 0 } }), ev({ five_hour: { utilization: 0.1 } }),
    ev({ five_hour: { utilization: Number.NaN, resetsAt: 10 } })]) {
    assert.equal(limitsOf(bad), null, JSON.stringify(bad));
  }
});
```

### t2

`src/readings.ts`, new. The file is exactly the code below. Copy it; change no line.

```ts
// The last reading of each seat: how full its login was when the harness last said so.
// One small file per seat under the home directory, shared by every repo.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';

export interface Window { used: number; resetsAt: number }
export interface Reading { seat: string; at: number; five_hour: Window | null; seven_day: Window | null }

const SEAT_RE = /^[a-z0-9][a-z0-9-]*$/;
const FIELDS = ['seat', 'at', 'five_hour', 'seven_day'];
const WINDOW_FIELDS = ['used', 'resetsAt'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasOnly = (o: Record<string, unknown>, fields: string[]): boolean => {
  const keys = Object.keys(o);
  return keys.length === fields.length && fields.every((f) => keys.includes(f));
};

// <home>/.selfwind/readings/<seat>.json
export function readingFile(seat: string, home: string = os.homedir()): string {
  return join(home, '.selfwind', 'readings', `${seat}.json`);
}

function validWindow(v: unknown): boolean {
  if (v === null) return true;
  if (!isRecord(v) || !hasOnly(v, WINDOW_FIELDS)) return false;
  if (typeof v.used !== 'number' || !Number.isFinite(v.used) || v.used < 0) return false;
  return typeof v.resetsAt === 'number' && Number.isFinite(v.resetsAt) && v.resetsAt > 0;
}

export function validReading(v: unknown): v is Reading {
  if (!isRecord(v) || !hasOnly(v, FIELDS)) return false;
  if (typeof v.seat !== 'string' || !SEAT_RE.test(v.seat)) return false;
  if (typeof v.at !== 'number' || !Number.isFinite(v.at) || v.at < 0) return false;
  if (!validWindow(v.five_hour) || !validWindow(v.seven_day)) return false;
  return v.five_hour !== null || v.seven_day !== null;
}

// Keeps a reading as the last one of its seat. Never throws: false when it is not valid or cannot be written.
export function keepReading(reading: Reading, home: string = os.homedir()): boolean {
  if (!validReading(reading)) return false;
  const file = readingFile(reading.seat, home);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(tmp, `${JSON.stringify(reading)}\n`);
    renameSync(tmp, file);
    return true;
  } catch {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // nothing was written
    }
    return false;
  }
}

// The last reading of a seat. null when there is none, or its file does not hold a valid reading of that seat.
export function lastReading(seat: string, home: string = os.homedir()): Reading | null {
  if (!SEAT_RE.test(seat)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(readingFile(seat, home), 'utf8'));
  } catch {
    return null;
  }
  if (!validReading(parsed) || parsed.seat !== seat) return null;
  return parsed;
}

const two = (n: number): string => String(n).padStart(2, '0');

// A moment in local time: "11:30" on the day of now, "Mon 16:00" on another day.
export function clock(ms: number, now: number): string {
  const d = new Date(ms);
  const n = new Date(now);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return sameDay ? time : `${DAYS[d.getDay()]} ${time}`;
}

// How long ago: "just now", "5 min ago", "3 h ago", "2 d ago".
export function age(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 172800) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function windowText(label: string, w: Window | null, now: number): string {
  if (w === null) return `${label} -`;
  if (w.resetsAt <= now) return `${label} reset since`;
  return `${label} ${Math.round(w.used * 100)}% (resets ${clock(w.resetsAt, now)})`;
}

// A reading as `selfwind seats` shows it: both windows and how old the reading is.
export function readingText(r: Reading, now: number): string {
  return `${windowText('5h', r.five_hour, now)}  ${windowText('week', r.seven_day, now)}  read ${age(r.at, now)}`;
}
```

What the code does, rule by rule, each with its test in brackets.

- The last reading of a seat is one file, `<home>/.selfwind/readings/<seat>.json`, for every repo together. (`reading file`)
- A reading is `{ seat, at, five_hour, seven_day }` and nothing else. `at` is when it was read, in milliseconds. A window is `null` or `{ used, resetsAt }` and nothing else. It is valid when the seat name matches `^[a-z0-9][a-z0-9-]*$`, `at` is a finite number of 0 or more, each window is `null` or has a finite `used` of 0 or more and a finite `resetsAt` above 0, and at least one window is not `null`. (`refused reading`)
- `keepReading` writes a valid reading as the last one of its seat and gives `true`: one line of JSON and a line break, written to a temp file next to it and then moved into place, so no temp file is left. A later reading takes the place of an earlier one, and the reading of another seat is left alone. (`last reading`, `reading per seat`)
- `keepReading` never throws. It gives `false` for a reading that is not valid, and writes nothing then; it gives `false` when the file cannot be written. (`refused reading`, `unkept reading`)
- `lastReading` gives the reading of a seat, or `null`: for a seat name that is no seat name, with no file, with a file that is no JSON, with a file that holds no valid reading, and with a file that holds the reading of another seat. (`unreadable reading`)
- `readingText` is `5h <window>  week <window>  read <age>`, with two spaces between the three parts. A window is `<share>% (resets <clock>)`, the share as a whole percentage; `-` when it is `null`; `reset since` when its reset is not after now, because the share of before the reset says nothing any more. (`reading text`, `reset window`)
- `clock` is the local time as `HH:MM` for a moment on the day of now, and `<Sun to Sat> HH:MM` for a moment on another day. (`clock`)
- `age` is `just now` under a minute and for a reading from the future, then `<n> min ago`, from one hour `<n> h ago`, from 48 hours `<n> d ago`, each rounded down. (`age`)

The pins change these lines:

- `readings-kept`: `renameSync(tmp, file);`
- `readings-refused`: `if (!validReading(reading)) return false;`
- `readings-other-seat`: `if (!validReading(parsed) || parsed.seat !== seat) return null;`
- `readings-reset`: ``if (w.resetsAt <= now) return `${label} reset since`;``
- `readings-share`: ``return `${label} ${Math.round(w.used * 100)}% (resets ${clock(w.resetsAt, now)})`;``

`test/readings.test.ts`, new. The file is exactly the code below. Copy it; change no line. Every test passes a temp directory as the home, so none touches the real home.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { age, clock, keepReading, lastReading, readingFile, readingText, validReading } from '../src/readings.ts';
import { removeDir } from './fixtures/rm.ts';

const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

// Runs a body with a fresh home directory and removes it afterwards.
async function inDir(fn: (dir: string) => Promise<void> | void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sw-readings-'));
  try {
    await fn(dir);
  } finally {
    removeDir(dir);
  }
}

const reading = (seat: string, at: number, used = 0.16) => ({ seat, at, five_hour: { used, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });

test('reading file: it sits under the home directory, named by its seat', () => {
  assert.equal(readingFile('work', join('h', 'x')), join('h', 'x', '.selfwind', 'readings', 'work.json'));
});

test('last reading: a kept reading is the last reading of its seat, and a later one takes its place', async () => {
  await inDir((home) => {
    assert.equal(lastReading('default', home), null);
    assert.equal(keepReading(reading('default', 1000), home), true);
    assert.deepEqual(lastReading('default', home), reading('default', 1000));
    assert.equal(keepReading(reading('default', 2000, 0.5), home), true);
    assert.deepEqual(lastReading('default', home), reading('default', 2000, 0.5));
    assert.equal(readFileSync(readingFile('default', home), 'utf8'), `${JSON.stringify(reading('default', 2000, 0.5))}\n`);
    assert.deepEqual(readdirSync(dirname(readingFile('default', home))), ['default.json']);
  });
});

test('reading per seat: a reading of one seat leaves the other seat alone', async () => {
  await inDir((home) => {
    keepReading(reading('default', 1000), home);
    keepReading(reading('work', 2000, 0.9), home);
    assert.deepEqual(lastReading('default', home), reading('default', 1000));
    assert.deepEqual(lastReading('work', home), reading('work', 2000, 0.9));
  });
});

test('refused reading: a reading that is not valid is not kept', async () => {
  await inDir((home) => {
    const good = reading('default', 1000);
    const bads: unknown[] = [
      null, 'x', [], { ...good, extra: 1 }, { seat: 'default', at: 1000, five_hour: null },
      { ...good, seat: '../x' }, { ...good, seat: 'Work' }, { ...good, at: -1 }, { ...good, at: '1' },
      { ...good, five_hour: null, seven_day: null }, { ...good, five_hour: { used: -1, resetsAt: 5 } },
      { ...good, five_hour: { used: 0.1, resetsAt: 0 } }, { ...good, five_hour: { used: 0.1, resetsAt: 5, more: 1 } },
      { ...good, seven_day: { used: 0.1 } }, { ...good, seven_day: [] },
    ];
    for (const bad of bads) {
      assert.equal(validReading(bad), false, JSON.stringify(bad));
      assert.equal(keepReading(bad as never, home), false, JSON.stringify(bad));
    }
    assert.equal(existsSync(join(home, '.selfwind')), false);
    assert.equal(validReading({ ...good, seven_day: null }), true);
  });
});

test('unreadable reading: no file, a file that is no JSON, a file that is no reading and a file of another seat give null', async () => {
  await inDir((home) => {
    assert.equal(lastReading('default', home), null);
    assert.equal(lastReading('../x', home), null);
    mkdirSync(dirname(readingFile('default', home)), { recursive: true });
    writeFileSync(readingFile('default', home), 'not json');
    assert.equal(lastReading('default', home), null);
    writeFileSync(readingFile('default', home), JSON.stringify({ seat: 'default' }));
    assert.equal(lastReading('default', home), null);
    writeFileSync(readingFile('default', home), JSON.stringify(reading('work', 1000)));
    assert.equal(lastReading('default', home), null);
  });
});

test('unkept reading: a reading that cannot be written gives false and throws nothing', async () => {
  await inDir((home) => {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(join(home, '.selfwind', 'readings'), 'a file where the directory should be');
    assert.equal(keepReading(reading('default', 1000), home), false);
  });
});

test('reading text: both windows with their share, their reset and the age of the reading', () => {
  const now = new Date(2026, 11, 1, 9, 9, 0).getTime();
  const r = {
    seat: 'default', at: now - 125000,
    five_hour: { used: 0.16, resetsAt: new Date(2026, 11, 1, 11, 30, 0).getTime() },
    seven_day: { used: 0.184, resetsAt: new Date(2026, 11, 7, 16, 0, 0).getTime() },
  };
  assert.equal(readingText(r, now), '5h 16% (resets 11:30)  week 18% (resets Mon 16:00)  read 2 min ago');
});

test('reset window: a window whose reset has passed says so, and a window that is null shows a dash', () => {
  const now = new Date(2026, 11, 1, 12, 0, 0).getTime();
  const r = { seat: 'default', at: now, five_hour: { used: 0.8, resetsAt: now }, seven_day: null };
  assert.equal(readingText(r, now), '5h reset since  week -  read just now');
  const r2 = { seat: 'default', at: now, five_hour: null, seven_day: { used: 1.04, resetsAt: now + 1000 } };
  assert.equal(readingText(r2, now), '5h -  week 104% (resets 12:00)  read just now');
});

test('clock: a moment on the day of now is its time, on another day it carries its weekday', () => {
  const now = new Date(2026, 11, 1, 9, 0, 0).getTime();
  assert.equal(clock(new Date(2026, 11, 1, 23, 5, 0).getTime(), now), '23:05');
  assert.equal(clock(new Date(2026, 11, 2, 0, 30, 0).getTime(), now), 'Wed 00:30');
  assert.equal(clock(new Date(2026, 11, 6, 7, 0, 0).getTime(), now), 'Sun 07:00');
});

test('age: under a minute, minutes, hours and days', () => {
  const now = 10_000_000_000;
  assert.equal(age(now + 5000, now), 'just now');
  assert.equal(age(now - 59_999, now), 'just now');
  assert.equal(age(now - 60_000, now), '1 min ago');
  assert.equal(age(now - 3_599_999, now), '59 min ago');
  assert.equal(age(now - 3_600_000, now), '1 h ago');
  assert.equal(age(now - 172_799_999, now), '47 h ago');
  assert.equal(age(now - 172_800_000, now), '2 d ago');
});
```

### t3

`src/cmd/seats.ts` becomes exactly the code below. Copy it; change no line. Against the file of today: the summary and the usage line are new, `list` shows a reading where there is one, and `fresh`, `binOf` and two more branches in `main` are new. `fail`, `loadFile` and `add` are what they were, except that `add` prints the new usage line for a name that is no seat name.

```ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startSession } from '../adapters/claude-code.ts';
import { ledgerFile, read } from '../ledger.ts';
import { keepReading, lastReading, readingText } from '../readings.ts';
import { loadSeats, seatFile, seatUse, WINDOW_MS } from '../seats.ts';
import type { Seat } from '../seats.ts';

export const summary = 'seats [--fresh]: list seats and how full their logins are, or `seats add <name>` to add one';

const USAGE = 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>';
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const ASK = 'Reply with the single word ok.';
const ASK_MS = 60000;

function fail(lines: string[], code: number): number {
  for (const line of lines) process.stderr.write(`${line}\n`);
  return code;
}

function loadFile(file: string): { seats: Seat[]; errors: string[] } {
  return loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
}

function list(): number {
  const { seats, errors } = loadFile(seatFile());
  if (errors.length > 0) return fail(errors, 1);
  const now = Date.now();
  const uses = seatUse(seats, read(ledgerFile(process.cwd())), now, WINDOW_MS);
  const lines = uses.map((u) => {
    const state = u.limitedUntil === null ? 'free' : `limited until ${new Date(u.limitedUntil).toISOString()}`;
    const reading = lastReading(u.seat.name);
    const use = reading === null ? `${u.tokens} tokens in window` : readingText(reading, now);
    return `${u.seat.name}  ${use}  ${state}`;
  });
  process.stdout.write(lines.length > 0 ? `${lines.join('\n')}\n` : '');
  return 0;
}

// Asks the login of each seat how full it is, with one short session per seat, keeps what it says, then lists.
async function fresh(bin: string[] | undefined): Promise<number> {
  const { seats, errors } = loadFile(seatFile());
  if (errors.length > 0) return fail(errors, 1);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'selfwind-ask-'));
  let missed = false;
  try {
    for (const seat of seats) {
      const r = await startSession({
        bin, prompt: ASK, cwd: dir, model: 'haiku', effort: 'low', role: 'reviewer',
        seat: { name: seat.name, dir: seat.dir }, deadlineMs: ASK_MS,
      });
      const limits = r.limits ?? null;
      if (limits !== null && keepReading({ seat: seat.name, at: Date.now(), five_hour: limits.five_hour, seven_day: limits.seven_day })) continue;
      missed = true;
      const why = limits !== null ? 'the reading could not be kept' : r.ok ? 'the harness sent no limit event' : 'the session failed';
      process.stderr.write(`${seat.name}: no reading, ${why}\n`);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // an empty temp directory that stays is harmless
    }
  }
  const listed = list();
  return listed !== 0 ? listed : missed ? 1 : 0;
}

function add(name: string | undefined): number {
  if (name === undefined || !NAME_RE.test(name)) return fail([USAGE], 2);
  const file = seatFile();
  const { seats, errors } = loadFile(file);
  if (errors.length > 0) return fail(errors, 1);
  if (seats.some((s) => s.name === name)) return fail([`seat ${name} already exists`], 1);

  const dir = path.join(os.homedir(), '.selfwind', 'seats', name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const next: Seat[] = [...seats, { name, harness: 'claude-code', dir }];
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(tmp, file);

  const login = process.platform === 'win32'
    ? `$env:CLAUDE_CONFIG_DIR = '${dir}'; claude auth login`
    : `CLAUDE_CONFIG_DIR='${dir}' claude auth login`;
  process.stdout.write([
    `seat ${name} added at ${dir}`,
    'Log in there once, with this command:',
    `  ${login}`,
    "Check your own plan's terms before you run several seats.",
    '',
  ].join('\n'));
  return 0;
}

// The command a test puts in place of the harness: a JSON array of strings, or null when it is not one.
function binOf(text: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every((x) => typeof x === 'string')) return null;
  return parsed as string[];
}

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) return list();
  if (args[0] === 'add' && args.length <= 2) return add(args[1]);
  if (args[0] === '--fresh' && args.length === 1) return fresh(undefined);
  if (args[0] === '--fresh' && args.length === 3 && args[1] === '--bin') {
    const bin = binOf(args[2]);
    if (bin === null) return fail(['--bin must be a JSON array of strings', USAGE], 2);
    return fresh(bin);
  }
  return fail([USAGE], 2);
}
```

What the code does, rule by rule, each with its test in brackets.

- `selfwind seats` prints one line per seat, in the order of the seat file. A seat with a last reading: `<name>  <the text of readingText>  <state>`. A seat without one: `<name>  <tokens> tokens in window  <state>`, as before. The state is what it was. (`seats with a reading`, `seats without a reading`, and the tests of `seats` in `test/session.test.ts`)
- `selfwind seats --fresh` asks every seat, one after the other, with one session: the prompt `Reply with the single word ok.`, the model `haiku` at the effort `low`, the role `reviewer`, which has no tool that writes or runs, on that seat. (`fresh reading`)
- The deadline of that session is 60 s. No test waits for it: see "Left out on purpose".
- The session runs in a fresh empty directory under the temp directory, so the harness finds nothing of a repo there, and the directory is removed afterwards. (`fresh directory`)
- What a session says about its limits is kept as the reading of the seat that was asked, with the time of that moment. (`fresh reading`)
- A seat that got no reading has one line on standard error, `<seat>: no reading, <why>`. The why is `the reading could not be kept` when the session gave limits and they could not be written, `the harness sent no limit event` when the session was ok and gave none, and `the session failed` otherwise. (`fresh unkept`, `fresh without an event`, `fresh failed session`)
- After the last seat the command prints the list, as `selfwind seats` does. It exits with the code of the list when that is not 0, else with 1 when a seat got no reading, else with 0. (`fresh reading`, `fresh without an event`)
- A seat file that does not load: its errors on standard error, exit 1, no session and no list. (`fresh with a malformed seat file`)
- `--fresh --bin <json array>` puts a command in place of the harness, as `selfwind session --bin` does. It is what the tests use. A value that is no JSON array of strings, or an empty one, gives `--bin must be a JSON array of strings` and the usage line on standard error and exit 2. (`fresh usage`)
- Every other form of arguments gives the usage line `usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>` on standard error and exit 2, and no session runs. `selfwind seats add` with a name that is no seat name gives that same line. (`fresh usage`, `usage of add`)
- The summary is the one of the code. (`seats summary`)
- The sessions of `--fresh` are written to no ledger: the directory the command was started in gets no `.selfwind` directory. (`fresh reading`)

The pins change these lines:

- `seats-reading-shown`: ``const use = reading === null ? `${u.tokens} tokens in window` : readingText(reading, now);``
- `seats-fresh-seat`: `if (limits !== null && keepReading({ seat: seat.name, at: Date.now(), five_hour: limits.five_hour, seven_day: limits.seven_day })) continue;`
- `seats-fresh-dir`: `bin, prompt: ASK, cwd: dir, model: 'haiku', effort: 'low', role: 'reviewer',`
- `seats-fresh-missed`: `return listed !== 0 ? listed : missed ? 1 : 0;`

`test/seats-cmd.test.ts`, new. The file is exactly the code below. Copy it; change no line. Every test runs the real entry point with a home of its own, and every `--fresh` in it carries `--bin` with the fake harness.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepReading, lastReading } from '../src/readings.ts';
import { removeDir } from './fixtures/rm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FAKE = join(ROOT, 'test', 'fixtures', 'fake-harness.ts');
const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

interface Sandbox { root: string; home: string; project: string; cleanup: () => void }
function sandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), 'sw-seats-'));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  return { root, home, project, cleanup: () => removeDir(root) };
}
function run(sb: Sandbox, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = sb.home;
  env.USERPROFILE = sb.home;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: sb.project, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
const bin = (sb: Sandbox, mode: string): string => JSON.stringify([process.execPath, FAKE, '--out', join(sb.root, 'out.json'), '--mode', mode]);
const LINE = (name: string, age: string): RegExp => new RegExp(`^${name}  5h 16% \\(resets .+\\)  week 18% \\(resets .+\\)  read ${age}  free$`);

test('seats with a reading: a seat with a kept reading shows its windows in place of the token count', () => {
  const sb = sandbox();
  try {
    assert.equal(keepReading({ seat: 'default', at: Date.now() - 330000, five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } }, sb.home), true);
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], LINE('default', '5 min ago'));
    assert.ok(!r.stdout.includes('tokens in window'));
  } finally { sb.cleanup(); }
});

test('seats without a reading: the line is the token count', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'default  0 tokens in window  free\n');
  } finally { sb.cleanup(); }
});

test('fresh reading: seats --fresh asks each seat once, keeps what it says under that seat and shows it', () => {
  const sb = sandbox();
  try {
    const work = join(sb.home, '.selfwind', 'seats', 'work');
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'seats.json'), JSON.stringify([
      { name: 'default', harness: 'claude-code', dir: null },
      { name: 'work', harness: 'claude-code', dir: work },
    ]));
    const before = Date.now();
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], LINE('default', 'just now'));
    assert.match(lines[1], LINE('work', 'just now'));
    for (const name of ['default', 'work']) {
      const kept = lastReading(name, sb.home);
      assert.ok(kept !== null, name);
      assert.deepEqual(kept.five_hour, { used: 0.16, resetsAt: FIVE_MS });
      assert.deepEqual(kept.seven_day, { used: 0.18, resetsAt: SEVEN_MS });
      assert.ok(kept.at >= before && kept.at <= Date.now());
    }
    const rec = JSON.parse(readFileSync(join(sb.root, 'out.json'), 'utf8')) as { argv: string[]; env: Record<string, string>; stdin: string; cwd: string };
    assert.equal(rec.stdin, 'Reply with the single word ok.');
    assert.equal(rec.argv[rec.argv.indexOf('--model') + 1], 'haiku');
    assert.equal(rec.argv[rec.argv.indexOf('--effort') + 1], 'low');
    assert.equal(rec.argv[rec.argv.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(rec.env.CLAUDE_CONFIG_DIR, work);
    assert.equal(existsSync(join(sb.project, '.selfwind')), false);
  } finally { sb.cleanup(); }
});

test('fresh directory: the question runs in a directory of its own that is gone afterwards', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 0, r.stderr);
    const rec = JSON.parse(readFileSync(join(sb.root, 'out.json'), 'utf8')) as { cwd: string };
    assert.notEqual(rec.cwd.toLowerCase(), sb.project.toLowerCase());
    assert.ok(!rec.cwd.toLowerCase().startsWith(sb.root.toLowerCase()));
    assert.equal(existsSync(rec.cwd), false);
  } finally { sb.cleanup(); }
});

test('fresh without an event: a seat whose session sends no limit event is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'ok')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the harness sent no limit event\n');
    assert.equal(r.stdout, 'default  0 tokens in window  free\n');
  } finally { sb.cleanup(); }
});

test('fresh failed session: a seat whose session fails is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'error')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the session failed\n');
  } finally { sb.cleanup(); }
});

test('fresh unkept: a reading that cannot be kept is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'readings'), 'a file where the directory should be');
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the reading could not be kept\n');
  } finally { sb.cleanup(); }
});

test('fresh usage: a wrong flag, a --bin that is no JSON array of strings and a word too many exit 2, and no session runs', () => {
  const sb = sandbox();
  try {
    const usage = 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>\n';
    for (const args of [['--frosh'], ['--fresh', 'x'], ['--fresh', '--bin'], ['--fresh', '--bin', bin(sb, 'stream'), 'x'], ['--bin', bin(sb, 'stream')]]) {
      const r = run(sb, ['seats', ...args]);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stderr, usage, args.join(' '));
    }
    for (const bad of ['not json', '[]', '["a", 1]', '"a"']) {
      const r = run(sb, ['seats', '--fresh', '--bin', bad]);
      assert.equal(r.status, 2, bad);
      assert.equal(r.stderr, `--bin must be a JSON array of strings\n${usage}`, bad);
    }
    assert.equal(existsSync(join(sb.root, 'out.json')), false);
  } finally { sb.cleanup(); }
});

test('fresh with a malformed seat file: the errors go to stderr, the exit is 1 and no session runs', () => {
  const sb = sandbox();
  try {
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'seats.json'), '{}');
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 1);
    assert.notEqual(r.stderr, '');
    assert.equal(r.stdout, '');
    assert.equal(existsSync(join(sb.root, 'out.json')), false);
  } finally { sb.cleanup(); }
});

test('usage of add: a name that is no seat name gives the usage line, and nothing is written', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', 'add', 'Bad']);
    assert.equal(r.status, 2);
    assert.equal(r.stderr, 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>\n');
    assert.equal(existsSync(join(sb.home, '.selfwind')), false);
  } finally { sb.cleanup(); }
});

test('seats summary: selfwind with no arguments lists the summary of seats', () => {
  const sb = sandbox();
  try {
    const r = run(sb, []);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('seats [--fresh]: list seats and how full their logins are, or `seats add <name>` to add one'));
  } finally { sb.cleanup(); }
});
```

### t4

`README.md`: one line changes, the one that starts with `` - `selfwind seats` ``. It becomes the line of the block below, exactly as it stands there, and it stays where it is. No other line changes.

```text
- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.
```

The pin of `readme-seats` changes the words `asks each login first, with one short session per seat` in that line.

`test/readme.test.ts`, which exists and holds the lines of the README as the list `readme`: the block below comes at the end of the file. Copy it; change no line. No other line of the file changes.

```ts
const SEATS = '- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.';

test('readme seats line: seats shows how full each login is and --fresh asks', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind seats`'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], SEATS);
});
```

## Checkpoints

```json
[
  {"id":"c1","title":"How full a seat's login is","delivers":"`selfwind seats` shows per seat the share of its five-hour and its weekly window that is used, when each resets and how old the reading is, and `selfwind seats --fresh` asks each login first.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),work=path.join(dir,'work');fs.mkdirSync(home);fs.mkdirSync(work);const env={...process.env,HOME:home,USERPROFILE:home};delete env.CLAUDE_CONFIG_DIR;const bin=JSON.stringify([process.execPath,path.resolve('test/fixtures/fake-harness.ts'),'--out',path.join(dir,'out.json'),'--mode','stream']);const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'seats','--fresh','--bin',bin],{cwd:work,env,encoding:'utf8',timeout:60000});const ok=r.status===0&&/^default  5h 16% \\(resets .+\\)  week 18% \\(resets .+\\)  read just now  free\\n$/.test(r.stdout);process.stdout.write(r.stdout+r.stderr);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"c2802104f95d999a06fb12fe512a2e2e28e399ae","evidence":"2026-12-01T09:22:31.919Z: 14 of 14 criteria proved. Tokens 2191433, wall clock 384 s, human touches 0. Levels: t1 haiku/high, t2 haiku/low, t3 haiku/high, t4 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1, t2 and t4 run side by side. t3 waits for t1 and t2: it reads the `limits` of a session, uses the `stream` mode of the fake harness, and calls the store of readings.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command runs `selfwind seats --fresh --bin <the fake harness in its stream mode>` through the real entry point, with a home of its own. It passes when the command exits 0 and prints the one line `default  5h 16% (resets <a time>)  week 18% (resets <a time>)  read just now  free`. On the code of before this plan the command prints its usage and exits 2.
4. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"adapter-stream-flags","task":"t1","claim":"A session asks the harness for one JSON line per event.","test":["node","--test","--test-name-pattern","stream flags","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave out --verbose, without which the harness prints no stream.","find":"'--output-format', 'stream-json', '--verbose',","replace":"'--output-format', 'stream-json',"},"status":"passed","evidence":"2026-12-01T09:22:16.975Z test 205 ms, changed run exit 1"},
  {"id":"adapter-window-reading","task":"t1","claim":"The result of a session holds both windows of the limit event, with each reset in milliseconds.","test":["node","--test","--test-name-pattern","window reading","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Keep the reset in seconds.","find":"return { used, resetsAt: Math.round(at * 1000) };","replace":"return { used, resetsAt: at };"},"status":"passed","evidence":"2026-12-01T09:22:17.339Z test 185 ms, changed run exit 1"},
  {"id":"adapter-window-half","task":"t1","claim":"A window that does not read leaves the other window standing.","test":["node","--test","--test-name-pattern","window half","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Give no reading when one of the two windows does not read.","find":"if (five_hour === null && seven_day === null) return null;","replace":"if (five_hour === null || seven_day === null) return null;"},"status":"passed","evidence":"2026-12-01T09:22:17.726Z test 174 ms, changed run exit 1"},
  {"id":"adapter-quoted-limit","task":"t1","claim":"A JSON line that quotes the limit message does not make a session without a result limited.","test":["node","--test","--test-name-pattern","quoted limit","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Look for the limit message in everything the session printed.","find":"const limited = LIMIT.test(plain);","replace":"const limited = LIMIT.test(stdout + stderr);"},"status":"passed","evidence":"2026-12-01T09:22:18.092Z test 185 ms, changed run exit 1"},
  {"id":"readings-kept","task":"t2","claim":"A kept reading is the last reading of its seat.","test":["node","--test","--test-name-pattern","last reading","test/readings.test.ts"],"mutation":{"file":"src/readings.ts","intent":"Never move the written file into place.","find":"renameSync(tmp, file);","replace":"renameSync(tmp, tmp);"},"status":"passed","evidence":"2026-12-01T09:22:18.320Z test 114 ms, changed run exit 1"},
  {"id":"readings-refused","task":"t2","claim":"A reading that is not valid is not kept.","test":["node","--test","--test-name-pattern","refused reading","test/readings.test.ts"],"mutation":{"file":"src/readings.ts","intent":"Keep everything that is not null.","find":"if (!validReading(reading)) return false;","replace":"if (reading === null) return false;"},"status":"passed","evidence":"2026-12-01T09:22:18.547Z test 112 ms, changed run exit 1"},
  {"id":"readings-other-seat","task":"t2","claim":"A file that holds the reading of another seat gives no reading.","test":["node","--test","--test-name-pattern","unreadable reading","test/readings.test.ts"],"mutation":{"file":"src/readings.ts","intent":"Take a reading whatever seat it names.","find":"if (!validReading(parsed) || parsed.seat !== seat) return null;","replace":"if (!validReading(parsed)) return null;"},"status":"passed","evidence":"2026-12-01T09:22:18.794Z test 128 ms, changed run exit 1"},
  {"id":"readings-reset","task":"t2","claim":"A window whose reset has passed says so and shows no share.","test":["node","--test","--test-name-pattern","reset window","test/readings.test.ts"],"mutation":{"file":"src/readings.ts","intent":"Never treat a reset as passed.","find":"if (w.resetsAt <= now)","replace":"if (w.resetsAt < 0)"},"status":"passed","evidence":"2026-12-01T09:22:19.023Z test 113 ms, changed run exit 1"},
  {"id":"readings-share","task":"t2","claim":"A window shows its share as a whole percentage.","test":["node","--test","--test-name-pattern","reading text","test/readings.test.ts"],"mutation":{"file":"src/readings.ts","intent":"Round the share itself and not the percentage.","find":"Math.round(w.used * 100)","replace":"Math.round(w.used)"},"status":"passed","evidence":"2026-12-01T09:22:19.243Z test 109 ms, changed run exit 1"},
  {"id":"seats-reading-shown","task":"t3","claim":"A seat with a reading shows its windows in place of the token count.","test":["node","--test","--test-name-pattern","seats with a reading","test/seats-cmd.test.ts"],"mutation":{"file":"src/cmd/seats.ts","intent":"Show the token count for every seat.","find":"const use = reading === null ? `${u.tokens} tokens in window` : readingText(reading, now);","replace":"const use = `${u.tokens} tokens in window`;"},"status":"passed","evidence":"2026-12-01T09:22:19.619Z test 187 ms, changed run exit 1"},
  {"id":"seats-fresh-seat","task":"t3","claim":"seats --fresh keeps each reading under the seat that was asked.","test":["node","--test","--test-name-pattern","fresh reading","test/seats-cmd.test.ts"],"mutation":{"file":"src/cmd/seats.ts","intent":"Keep every reading under the seat default.","find":"keepReading({ seat: seat.name, at: Date.now(),","replace":"keepReading({ seat: 'default', at: Date.now(),"},"status":"passed","evidence":"2026-12-01T09:22:20.255Z test 322 ms, changed run exit 1"},
  {"id":"seats-fresh-dir","task":"t3","claim":"The question of seats --fresh runs in a directory of its own.","test":["node","--test","--test-name-pattern","fresh directory","test/seats-cmd.test.ts"],"mutation":{"file":"src/cmd/seats.ts","intent":"Run the question in the directory the command was started in.","find":"bin, prompt: ASK, cwd: dir,","replace":"bin, prompt: ASK, cwd: process.cwd(),"},"status":"passed","evidence":"2026-12-01T09:22:20.757Z test 247 ms, changed run exit 1"},
  {"id":"seats-fresh-missed","task":"t3","claim":"seats --fresh exits 1 when a seat gave no reading.","test":["node","--test","--test-name-pattern","fresh without an event","test/seats-cmd.test.ts"],"mutation":{"file":"src/cmd/seats.ts","intent":"Give the exit code of the list whatever was missed.","find":"return listed !== 0 ? listed : missed ? 1 : 0;","replace":"return listed;"},"status":"passed","evidence":"2026-12-01T09:22:21.291Z test 270 ms, changed run exit 1"},
  {"id":"readme-seats","task":"t4","claim":"The README says what seats shows and what --fresh does.","test":["node","--test","--test-name-pattern","readme seats line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out that --fresh asks each login.","find":"asks each login first, with one short session per seat","replace":"asks nobody"},"status":"passed","evidence":"2026-12-01T09:22:21.504Z test 105 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, are `src/readings.ts`, `src/cmd/seats.ts`, `test/fixtures/fake-harness.ts`, `test/readings.test.ts` and `test/seats-cmd.test.ts` the code of this plan line for line, did `src/adapters/claude-code.ts` change in the four places of t1 and nowhere else, does the diff of `README.md` show exactly one changed line, does any test run `seats --fresh` without `--bin` or the real entry point without a home of its own, and does any test leave a directory or a child process behind.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- The sessions of the line (`selfwind queue`, `selfwind start`, `selfwind session`) do not keep their reading yet, and the seat picker still counts Selfwind's own tokens per repo. That is the next plan. This one reads and shows, so the owner can see the numbers first.
- `limited` and `resetAt` of a session still come from the result and the limit message, as before. What the limit event holds at or over a limit has not been seen yet.
- The limit event is not in the documentation of the harness. So nothing depends on it: a session without one is a session as before, and a seat without a reading shows its token count.
- The sessions of `--fresh` are written to no ledger. The command also runs outside a repo, where there is no ledger, and one such session took 6,689 tokens on 2026-12-01. The reading itself counts them: it is the login's own number.
- A reading is not refreshed by itself. `selfwind seats` shows how old it is, and `--fresh` asks again.
- The 60 s deadline of a `--fresh` session has no test of its own: such a test would wait a minute. That a session past its deadline is killed is proved for the adapter, in the test `session deadline` that exists.
- `selfwind status --all` does not show the readings. One place first.
- A seat with a config directory of its own was not tried against the real harness: this PC has only the seat `default`. The fake harness covers it.
- Standard output of a session is kept in memory until the session ends, as before. With one line per event it is larger than the one result object of before. Nothing measured says it hurts.
- A reading file is never removed, not even when its seat leaves the seat file. It is one small file per seat.

Next plans, in order. Each is planned when its turn comes:

1. Every session of the line keeps its reading, and the seat picker takes the seat with the most room and skips a full one until its reset.

## Replaced

- readme-seats, replaced by 0023-readme-short: The line about what seats shows and what --fresh does now stands in docs/commands.md, which commands-seats holds.
