# Bug: Selfwind reads a session's output only after it ends, so a session that waits on a command or hangs is seen at its deadline at the earliest and what it waited on is lost

## Goal

Today the Claude Code adapter collects everything the harness prints and reads it only when the process ends. It keeps only the last 2000 characters of a failed or timed-out session. A session that waits on a command or hangs is therefore seen at its deadline at the earliest, and nothing records what it waited on. On 2026-12-05 the six builder sessions of plan 0063 ran 13.1 to 13.9 minutes each with 0.4 to 1.3 minutes of model time. From 2026-12-01 to 2026-12-05, 12 sessions ran to their 20 minute deadline, and what they did is gone. This plan has the adapter read the stream-json lines of the harness as they arrive. When a result line has come and the process has not ended within a grace time of 15 seconds, the adapter stops the process tree and finishes the session with that result. The harness docs say a print session may wait up to 10 minutes for background work after its result. The adapter also writes every line of each session, with its arrival time, to a stream file of its own under `~/.selfwind/streams`, and removes stream files older than seven days. The deny rules of every session already keep its Read and Edit tools out of that folder. The session's ledger line names that file and holds the time the session spent in tool calls and its longest tool call: the tool name, the start of its input and its duration. `selfwind status` shows each running session of the repo with its current tool call and how long the session and the call have run. Left alone: the deadlines, the models, the ladder and what a session may do. A rule that stops a session for hanging comes later, from a week of these files.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0091-bug-selfwind-reads-what`.
- `src/adapters/claude-code.ts`, 327 lines:
  - `SessionResult` is on line 11, `Outcome` on line 13, and `TAIL` on line 19.
  - `sift` is on lines 146–179, `usageSoFar` on lines 181–215 and `interpret` on lines 217–244. In `interpret`, `ok` is `code === 0 && o.is_error === false && result !== null`.
  - `kill` is on lines 246–257. It stops the whole process tree: `taskkill /T /F` on Windows, and the process group elsewhere, since the child is `detached` there.
  - `startSession` is on lines 261–326:
    - `finish` is on lines 273–279, and `failed` is on line 280.
    - The args are on lines 287–293, and the spawn is on lines 295–309.
    - The stdout and stderr handlers are on lines 311–314. Today they only add to `out` and `err`.
    - `close` is on line 318, and the deadline timer is on lines 319–322.
- `denyRules` (lines 55–59) denies every session the `Read` and `Edit` tools on `~/.selfwind/**`, so those tools cannot reach the stream files under `~/.selfwind/streams`. The test `seat directory denied: ...` in `test/adapter.test.ts` holds that. These rules do not limit Bash, and `settingsFor` (lines 62–67) allows Bash to a builder. So a builder can read the stream files with a shell command, as it can read the rest of `~/.selfwind` today. Nothing in this plan changes that.
- `src/ledger.ts`: `Session` on lines 4–22, `modelTime` on lines 156–160 and `valid` on lines 194–216.
- Every writer of a session line spreads `...modelTime(r)` into it, with `r` the `SessionResult`: `src/cmd/session.ts` line 97, `src/run.ts` line 172, and `src/cmd/start.ts`, `src/intake.ts`, `src/learn.ts`, `src/misses.ts`, `src/planreview.ts`, `src/regrade.ts` and `src/shipfix.ts`. New fields that `modelTime` gives therefore reach every session line, and none of those files changes.
- `src/cmd/status.ts`, 79 lines, the whole file.
- `test/fixtures/fake-harness.ts`, 127 lines, the whole file:
  - Mode `hang` spawns a child and records its pid in the `--out` file.
  - Mode `ok` prints its result line with no line break at the end.
- `test/adapter.test.ts` lines 1–90: the helpers `inDir`, `opts`, `recorded`, `alive` and `gone`.
- `test/session.test.ts` lines 1–60: `sandbox` and `run`, the pattern for running `bin/selfwind.ts` with a home of its own.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - A new test name holds only letters, digits, spaces, commas, colons and hyphens.
  - A test that starts a session passes a `streamDir` inside its own temp folder, so that no test writes to the real home.

Pinned lines:

Criteria of older plans pin the texts below. This plan replaces none of them. Each must still stand exactly once in its file, byte for byte. Add lines next to them, and never repeat one of them in a new line.

- `src/adapters/claude-code.ts`:
  - `const env = cleanEnv(`, `{ CLAUDE_CONFIG_DIR: opts.seat.dir }`, `'Read,Grep,Glob', '--permission-mode', 'dontAsk'`, `'--no-session-persistence',`, `Math.min(opts.deadlineMs, MAX_TIMER_MS)`, `const limited = o.is_error === true`, `if (seatDir) dirs.unshift(toRulePath(seatDir));` (0001)
  - `'--output-format', 'stream-json', '--verbose',`, `return { used, resetsAt: Math.round(at * 1000) };`, `if (five_hour === null && seven_day === null) return null;`, `const limited = LIMIT.test(plain);` (0015)
  - `turns: turnsOf(o),`, `return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;` (0017)
  - `    total.in += u.in;`, `      finish({ ...failed((out + err).slice(-TAIL) || 'timed out'), timedOut: true, usage: usageSoFar(out) });` (0030)
  - `if (child !== undefined) kill(child);`, `opts.signal?.removeEventListener('abort', onAbort);` (0035, 0062)
  - `export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean {`, `const limitModel = limited ? modelLimit(result ?? tail, seen.event, limits, now) : false;` (0040)
  - ``, ...read.map((d) => `Read(${toRulePath(d)}/**)`)];`` (0050)
  - `[...(opts.read ?? []), PRINCIPLES_DIR]` (0069)
  - `{ CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ...(opts.seat.dir` (0074)
  - `    apiMs: apiMsOf(o),` (0081)
- `src/ledger.ts`:
  - `s.tokens = s.in + s.out + s.cache_read + s.cache_write;`, `try { parsed = JSON.parse(line); } catch { continue; }` (0001)
  - `checkpoint: 'str', reasons: 'str' }` (0004)
  - `&& kind !== 'released') return false;`, `&& e.plan === plan) last = e.kind;` (0006)
  - `if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;` (0017)
  - `(typeof model !== 'string' || model === '')` (0040)
  - `&& kind !== 'flaky-goal'` (0065)
  - `if (kind === 'learn') return fieldsHold(rec, SCHEMA.learn)` (0070)
  - `typeof rec.verdict === 'string' && LEARN_VERDICTS.includes(rec.verdict);` (0075)
  - `  if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && STEPS.includes(rec.step as string) && STEP_OUTCOMES.includes(rec.outcome as string);` (0081)
  - `&& (rec.verdict === 'pass' || rec.verdict === 'fail');` (0082)
  - Every other line of the file that this plan does not name stays as it is. Plan 0090 also changes this file.
- `src/cmd/status.ts`:
  - `const lines = overviewLines(await gather());` (0013)
  - `${p.id}${mark}${note}` (0039)
  - `${note}${said}` (0049)
  - `const touches = touchLines(read(ledgerFile(process.cwd())), Date.now());`, `const got = repoTouches(repo.path);` (0075)
  - `if (tally.passed + tally.failed > 0) {` (0082)

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Read the harness lines as they arrive, and finish a session whose process outlives its result line after a grace time","owns":["src/adapters/claude-code.ts","test/adapter-grace.test.ts","test/fixtures/fake-harness.ts"],"waits":[],"why":"","rules":[{"rule":"A session whose harness has printed its result line and has not ended within the grace time is stopped with its whole process tree and finished with that result, not as timed out.","test":"session grace: a harness that prints its result line and keeps running is finished with that result after the grace time, and its process tree is stopped"},{"rule":"A harness that ends on its own within the grace time after its result line is finished by its close, with its own exit code.","test":"session grace close: a harness that ends after its result line is finished by its own exit code before the grace time"},{"rule":"Without a grace time given, the grace time is 15 seconds.","test":"session grace default: without a grace time given, a harness that keeps running after its result line is stopped after 15 seconds"},{"rule":"A result line that arrives in two parts still starts the grace timer once it is complete.","test":"session grace split: a result line that arrives in two parts still finishes the session after the grace time"},{"rule":"A session finished by its close leaves no grace timer running, so the process that started it can exit before the grace time ends.","test":"session grace cleared: a process whose session ended by its close exits before the grace time ends"}]},
  {"id":"t2","checkpoint":"c2","title":"Write the stream file of a session, count its tool time, prune old files and read the running sessions back","owns":["src/stream.ts","test/stream.test.ts"],"waits":[],"why":"","rules":[{"rule":"A stream file holds a start record, then one record per line in the order given, each with its time and its text unchanged, then one end record.","test":"stream file: every line goes into the file in order between a start and an end record, each with its time"},{"rule":"openStream names the file <at>-<role>-<pid of this process>-<n>.jsonl, with n counting the streams this process opened, so two streams opened at the same time get two files.","test":"stream name: the file is named by its start time, role, process id and a count, and two streams opened at once get two files"},{"rule":"The tool time of a stream is the time during which at least one tool call was open, and its longest call gives the tool name, the input and the duration.","test":"stream tool time: the time in tool calls counts the span with at least one call open, and the longest call gives its name, input and duration"},{"rule":"A tool_use whose id is already open and a tool_result whose id is not open change no call.","test":"stream ids: a tool use whose id is already open and a tool result whose id is not open change nothing"},{"rule":"longest is null before any call has closed, and of two calls with the same duration it gives the one that closed first.","test":"stream longest: longest is null before a call closes, and of two calls of the same duration it gives the one that closed first"},{"rule":"At the end of a stream, every call still open is closed at the end time, and a line or an end given after the end is neither written nor counted.","test":"stream end closes: a call still open at the end counts up to the end time, and a line or an end given after the end is not written"},{"rule":"The input of a Bash call is its command, the input of another tool is its file path, pattern, path or url, else its JSON, with each run of white space made one space and cut to 80 characters.","test":"stream input: the input of a Bash call is its command, of another tool its file path, pattern, path or url, else its JSON, with white space made one space and cut to 80 characters"},{"rule":"A stream whose start record cannot be written has no file, a stream whose later writes fail skips them, and neither throws or stops counting its tool calls.","test":"stream write fails: a stream whose start cannot be written has no file, and a stream whose writes fail throws nothing and still counts its tool calls"},{"rule":"pruneStreams removes the jsonl files of the folder whose last change is older than the keep time, and leaves newer files and other files.","test":"stream prune: files older than the keep time are removed and newer ones stay"},{"rule":"pidAlive is true for a running process and for one this process may not signal, and false for a pid of 0 or less and for a finished process.","test":"pid alive: the pid of this process and a pid it may not signal are alive, and a pid of 0 or less and a finished process are not"},{"rule":"A stream file is live when it has a start record, no end record and a pid that is alive, and its tool is the call opened last that is still open, or null.","test":"live sessions: a stream file without an end record whose pid is alive is live with its open tool call, and one with an end record or a dead pid is not"},{"rule":"liveSessions gives an empty list for a missing folder, skips lines that do not parse, and sorts the live sessions by their start time.","test":"live sessions order: a missing folder gives none, a line that does not parse is skipped, and live sessions come sorted by start time"},{"rule":"The line of a live session names its role, model, effort, seat, place and run time, then the open tool call with its input and run time, or no tool call.","test":"live line: the line of a live session names role, model, effort, seat, place, run time and the tool call with its run time, or no tool call"}]},
  {"id":"t3","checkpoint":"c2","title":"Have each session write every line to its stream file as it arrives, and give its file, tool time and longest tool call","owns":["src/adapters/claude-code.ts","test/adapter-stream.test.ts","test/adapter.test.ts","test/adapter-grace.test.ts","test/limit-model.test.ts","test/session.test.ts","test/fixtures/fake-harness.ts"],"waits":["t2"],"why":"It calls openStream and pruneStreams of src/stream.ts, which t2 writes.","rules":[{"rule":"A session writes every stdout line of its harness to a stream file of its own in the stream folder, and gives the path of that file as stream.","test":"session stream: a session writes every line its harness prints to a stream file of its own and gives that file"},{"rule":"Each line goes into the stream file when it arrives, before the session ends.","test":"session lines as they arrive: a line of a running session is in its stream file before the session ends"},{"rule":"A last line without a line break goes into the stream file when the harness ends, before the end record.","test":"session last line: a last line without a line break goes into the stream file before its end record"},{"rule":"The prompt of a session does not go into its stream file.","test":"session no prompt: the prompt of a session is not in its stream file"},{"rule":"A session gives the time it spent in tool calls as toolMs and its longest tool call as longestTool.","test":"session tool time: a session gives its time in tool calls and its longest tool call"},{"rule":"A session killed at its deadline during a tool call ends its stream with timeout and counts that call up to the deadline.","test":"session timeout tool: a session killed at its deadline during a tool call ends its stream as timeout and counts that call up to the deadline"},{"rule":"The end record of a stream says exit for a harness that ended on its own, grace for one stopped after its result line, and aborted for an aborted session.","test":"session end record: the end record says exit for a harness that ended, grace for one stopped after its result line, and aborted for an aborted session"},{"rule":"A harness that cannot start ends its stream with error.","test":"session spawn error: a command that does not exist ends its stream with the end record error"},{"rule":"A spawn that throws gives no stream file, and a null tool time and longest tool call.","test":"session spawn throws: a command the spawn refuses gives no stream file, and null tool time and longest tool call"},{"rule":"Each session start removes the stream files of the stream folder that are older than seven days.","test":"session prune: a session start removes stream files older than seven days and keeps newer ones"}]},
  {"id":"t4","checkpoint":"c2","title":"Put the stream file, the tool time and the longest tool call of a session in its ledger line","owns":["src/ledger.ts","test/ledger-stream.test.ts"],"waits":[],"why":"","rules":[{"rule":"modelTime gives stream, tool_ms and longest_tool from a session result when each holds its type, and leaves out each that is missing or does not hold its type.","test":"session line stream: modelTime gives the stream file, the tool time and the longest tool call of a session, and leaves out each that is missing"},{"rule":"A session line with a stream that is no non-empty string, a tool_ms that is no number of 0 or more, or a longest_tool that is no record of a non-empty string name, a string input and a duration of 0 or more is not valid, and a session line without them stays valid.","test":"session line stream check: a session line whose stream, tool time or longest tool call does not hold its type is refused, and one without them is valid"}]},
  {"id":"t5","checkpoint":"c2","title":"Show each running session of the repo in selfwind status, with its current tool call and how long it has run","owns":["src/cmd/status.ts","test/status-running.test.ts"],"waits":["t2"],"why":"It reads the running sessions through liveSessions and liveLine of src/stream.ts, which t2 writes.","rules":[{"rule":"Plain status shows, under a line running:, one line per live session whose folder is the repo or inside it, with that folder relative to the repo or . for the repo itself, its tool call and how long it has run.","test":"status running: plain status shows each running session of this repo with its folder, its tool call and how long it has run"},{"rule":"Plain status shows no session of a folder outside the repo, no session whose stream has ended and no session whose process is gone, and prints no running: line when none is left.","test":"status running filter: a session of another folder, an ended session and a session whose process is gone are not shown"}]}
]
```

### t1

Cause: `startSession` reads stdout only in `close`, through `interpret`. A harness that prints its result line and then waits for background work is seen only when it exits or when the deadline kills it, and then as `timedOut`.

`src/adapters/claude-code.ts`:

- `startSession` opts get `graceMs?: number`. Add `const GRACE_MS = 15000;` next to the other constants. The grace time is `opts.graceMs ?? GRACE_MS`.
- The stdout handler still adds to `out`. It also keeps a line buffer: each complete line, split on `\n`, is read when it arrives. Keep the rest of a chunk for the next one.
- When a complete line parses to a JSON object with `type === 'result'`, start the grace timer. Put that check on a line of its own, for example `if (isRecord(o) && o.type === 'result') startGrace();`. The criterion `reproduce` changes that line.
- When the grace timer fires: `kill(child)`, then `finish(interpret(0, out, err, Date.now()))`. Pass 0 because the result line is the session's answer, and the process was only waiting for background work.
- `finish` clears the grace timer as well as the deadline timer. A `close` within the grace time finishes as today, with its own exit code.
- Change nothing else. The deadline, the abort and `interpret` stay as they are.

`test/fixtures/fake-harness.ts` gets three modes:

- `result-hang`: like `hang`, it spawns a child that lives 30 s and records its pid as `child` in the `--out` file. Then it prints `INIT` and the `done` line, each followed by `\n`, and keeps running 30 s.
- `result-exit`: prints `INIT` and the `done` line, each followed by `\n`, and sets `process.exitCode = 1`.
- `result-split`: prints `INIT` followed by `\n`, then the first half of the `done` line. After 200 ms it prints the rest of that line and `\n`, then keeps running 30 s.

Tests in `test/adapter-grace.test.ts`, a new file, with the exact names from `rules`. Copy the helpers you need from `test/adapter.test.ts` lines 14–90 (`inDir`, `opts`, `recorded`, `alive`, `gone`). Do not import from that file.

- `session grace`: mode `result-hang`, `deadlineMs: 10000` and `graceMs: 300`.
  - `ok` is true, `text` is `fake done` and `timedOut` is false.
  - `wallMs` is below 8000.
  - The harness pid and its child pid from the `--out` file are gone, checked with `gone`.
  - On today's main this test fails: the session is timed out at 10 s.
- `session grace close`: mode `result-exit` and `graceMs: 5000`.
  - `ok` is false, `timedOut` is false and `wallMs` is below 5000.
- `session grace default`: mode `result-hang`, `deadlineMs: 40000` and no `graceMs`.
  - `ok` is true and `timedOut` is false.
  - `wallMs` is at least 14500 and below 25000.
- `session grace split`: mode `result-split`, `deadlineMs: 10000` and `graceMs: 300`.
  - `ok` is true, `text` is `fake done`, `timedOut` is false and `wallMs` is below 8000.
- `session grace cleared`:
  - Write a script `run.mjs` into the test's temp folder. It imports `startSession` from the file URL of `src/adapters/claude-code.ts`, runs one session with the same `bin` as the `opts` helper in mode `result-exit`, with `graceMs: 20000` and `deadlineMs: 60000`, and prints its `ok`.
  - Run it with `spawnSync(process.execPath, [script], { timeout: 60000 })`.
  - It exits with status 0 in less than 10000 ms. With a grace timer left running, it lives 20 s.

Change no other test.

### t2

New `src/stream.ts`. It imports only `node:fs`, `node:os` and `node:path`.

```ts
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
export function streamDir(home: string = os.homedir()): string; // join(home, '.selfwind', 'streams')
export interface StreamStart { role: string; seat: string; model: string; effort: string; cwd: string; pid: number }
export interface ToolCall { name: string; input: string; ms: number }
export interface Stream {
  file: string | null;
  line(text: string, at: number): void;
  end(how: string, at: number): void;
  toolMs(): number;
  longest(): ToolCall | null;
}
export function openStream(dir: string, start: StreamStart, at: number): Stream;
export function inputOf(name: string, input: unknown): string;
export function pruneStreams(dir: string, now: number, keepMs: number = KEEP_MS): void;
export function pidAlive(pid: number): boolean;
export interface Live { file: string; start: StreamStart; since: number; tool: { name: string; input: string; since: number } | null }
export function liveSessions(dir: string, alive: (pid: number) => boolean = pidAlive): Live[];
export function liveLine(live: Live, now: number, where: string): string;
```

- The file format is JSONL. Write each record as `JSON.stringify(record) + '\n'` with `appendFileSync`:
  - first `{"at":<ms>,"start":<StreamStart>}`;
  - then `{"at":<ms>,"line":"<text>"}` per line;
  - last `{"at":<ms>,"end":"<how>"}`.
- `openStream` makes `dir` with `recursive: true`. It names the file `<at>-<role>-<process.pid>-<n>.jsonl`, where `n` counts the streams opened by this process from 1, and writes the start record.
  - Making the folder and each write throw nothing. When the start record cannot be written, `file` is `null`. A later write that fails is skipped.
- `line(text, at)` writes the record and reads the text as JSON, ignoring text that does not parse:
  - An object with `type: 'assistant'` whose `message.content` is an array opens one call per block with `type: 'tool_use'` and a string `id` and `name`. The call holds `name`, `inputOf(name, block.input)` and `at`. An id that is already open is ignored.
  - An object with `type: 'user'` whose `message.content` is an array closes the open call named by the `tool_use_id` of each block with `type: 'tool_result'`. Its duration is `at` minus its start. An id that is not open is ignored.
- `end(how, at)` closes every open call at `at`, then writes the end record. `line` and `end` after the end do nothing.
- `toolMs()` is the time during which at least one call was open. Two calls that overlap count their overlap once.
- `longest()` is the closed call with the largest `ms`, the one that closed first on a tie, or `null` when no call has closed.
- `inputOf`:
  - Bash: `input.command`.
  - Any other tool: the first of `file_path`, `pattern`, `path` and `url` that is a string.
  - Otherwise: `JSON.stringify(input) ?? ''`.
  - Then make each run of white space one space, trim, and cut to 80 characters.
- `pruneStreams` removes each `.jsonl` file of `dir` whose `mtimeMs` is below `now - keepMs`. It throws nothing, and a missing folder is fine.
- `pidAlive(pid)`: false for a pid of 0 or less. Otherwise `process.kill(pid, 0)` gives true, and an `EPERM` error counts as alive.
- `liveSessions` reads every `.jsonl` file of `dir`. A missing folder gives `[]`, and lines that do not parse are skipped.
  - A file is live when its first record has a `start` with a number `pid`, no record has `end`, and `alive(pid)` is true.
  - Replay its line records as `line` does to find the calls still open. `tool` is the one opened last, with `since` its start time, or `null`.
  - `since` is the time of the start record. The result is sorted by `since`.
- `liveLine` gives exactly `<role> <model>/<effort> seat <seat> · <where> · <dur(now - since)> · <name> <input> for <dur(now - tool.since)>`. With no tool, the last part is `no tool call`.
  - `dur(ms)` takes `s = Math.floor(ms / 1000)`. It gives `<s>s` below 60, else `<m>m<ss>s` with the seconds padded to two digits, so `3m07s`.

Tests in `test/stream.test.ts`, a new file, with the exact names from `rules`. Each test uses its own temp folder and removes it after.

- `stream file`: open at 1000 with role `builder` and pid 42. Give lines `a`, `{"type":"system"}` and `c` at 1100, 1200 and 1300, and end with `exit` at 1400. The file has exactly five records: the start with time 1000 and the given start, the three lines with their times and texts unchanged, and the end `exit` at 1400.
- `stream name`: open two streams in one folder at 1000 with role `builder`. Each base name matches `^1000-builder-<process.pid>-\d+\.jsonl$`, and the two names differ.
- `stream tool time`, one stream:
  - At 0, an assistant line opens Bash `npm test` (`u1`). At 100, an assistant line opens Read `src/a.ts` (`u2`). At 300, a user line closes `u2`. At 1000, a user line closes `u1`. End at 2000.
  - `toolMs()` is 1000 and `longest()` is `{ name: 'Bash', input: 'npm test', ms: 1000 }`.
- `stream ids`: at 0 an assistant line opens Bash `u1`. At 500 another assistant line opens `u1` again. At 600 a user line closes `u9`. At 1000 a user line closes `u1`, and at 1500 another closes `u1`. `toolMs()` is 1000 and `longest().ms` is 1000.
- `stream longest`: open Bash `u1` at 0, and `longest()` is `null`. Close `u1` at 100, open Read `u2` at 200 and close it at 300. `longest()` is the Bash call with `ms` 100.
- `stream end closes`: open Bash `sleep 60` at 0 and end with `timeout` at 5000.
  - `toolMs()` is 5000 and `longest().ms` is 5000.
  - A line given at 6000 is not in the file, and `toolMs()` stays 5000.
  - An `end('exit', 7000)` after that adds nothing: the file holds exactly one end record, `timeout` at 5000.
- `stream input`:
  - `inputOf('Bash', { command: 'npm   test\n --x' })` is `npm test --x`.
  - `inputOf('Read', { file_path: 'a.ts' })` is `a.ts`, and `inputOf('Grep', { pattern: 'x' })` is `x`.
  - `inputOf('Glob', { path: 'src' })` is `src`, `inputOf('WebFetch', { url: 'https://example.com' })` is `https://example.com`, and `inputOf('Grep', { pattern: 'x', path: 'src' })` is `x`.
  - `inputOf('Other', { a: 1 })` is `{"a":1}`.
  - A command of 200 characters gives 80.
- `stream write fails`:
  - `dir` is a path below an existing file. `file` is `null`, nothing throws, and a call opened at 0 and closed at 50 gives `toolMs()` 50.
  - A second stream opens in a fresh folder, and then that folder is removed. A call opened at 0 and closed at 50 throws nothing and gives `toolMs()` 50.
- `stream prune`: an old and a new `.jsonl` file and an old `.txt` file, with `utimesSync` setting the old ones 8 days back. After `pruneStreams(dir, Date.now())`, only the old `.jsonl` file is gone.
- `pid alive`:
  - `pidAlive(process.pid)` is true.
  - `pidAlive(0)` and `pidAlive(-1)` are false.
  - The pid of a finished `spawnSync(process.execPath, ['-e', ''])` is false.
  - `pidAlive(process.platform === 'win32' ? 4 : 1)` is true. That process exists, and this process may not signal it unless it runs as root.
- `live sessions`: three files, each written through `openStream`:
  - One without end, with a Bash call `u1` that a user line closed and a Read call `u2` still open.
  - One with an end record.
  - One with pid 999999, which `alive` reports dead.
  - With `alive` true for every pid but 999999, exactly one live session comes back. Its `tool` is Read with its input and its start time.
- `live sessions order`:
  - `liveSessions` of a folder that does not exist gives `[]`.
  - In one folder, open a stream at 1000 and then one at 900, neither ended. Append the line `not json` to the file of the first.
  - With `alive` true, two sessions come back: `since` 900 first, then 1000.
- `live line`:
  - With `since` at 0, a tool since 60000 and `now` 187000, the line is exactly `builder sonnet/medium seat a · .selfwind/scratch/p-t1 · 3m07s · Bash npm test for 2m07s`.
  - With no tool and `now` 42000, it ends with `· 42s · no tool call`.

### t3

`src/adapters/claude-code.ts`:

- Import `openStream`, `pruneStreams`, `streamDir` and the type `ToolCall` from `../stream.ts`.
- `SessionResult` gets `stream?: string | null; toolMs?: number | null; longestTool?: ToolCall | null`.
- `startSession` opts get `streamDir?: string`. The folder is `opts.streamDir ?? streamDir()`.
- Before the spawn: `pruneStreams(folder, Date.now())`.
- Right after the spawn: `stream = openStream(folder, { role, seat: seat.name, model, effort, cwd, pid: child.pid ?? 0 }, Date.now())`. When the spawn throws, there is no stream.
- In the stdout handler, hand each complete line to `stream.line(line, Date.now())` on a line of its own, next to the grace check of c1. The criterion `session-stream` changes it. In `close`, hand a rest without a line break to the stream as one last line, before `finish`.
- `finish` calls `stream.end(how, Date.now())` first:
  - `how` is `timeout` for the deadline timer, `grace` for the grace timer and `aborted` for an abort.
  - It is `exit` for a `close` and `error` for a spawn error.
  - Then it resolves with `stream: stream?.file ?? null`, `toolMs: stream ? stream.toolMs() : null` and `longestTool: stream?.longest() ?? null`.
  - Keep the pinned timeout line as it is. Find `how` from a flag that the timer sets, or from `o.timedOut`.
- The prompt never goes into the stream file. Only stdout lines do.

`test/fixtures/fake-harness.ts` gets two modes:

- `tools`:
  - It prints `INIT`, then an assistant line with a `tool_use` block `{ type: 'tool_use', id: 'u1', name: 'Bash', input: { command: 'npm test' } }`.
  - After 1000 ms it prints a user line with `{ type: 'tool_result', tool_use_id: 'u1', content: 'ok' }`, then an assistant line with a Read `tool_use` `u2` of `{ file_path: 'src/a.ts' }`.
  - After 100 ms it prints the user line that closes `u2`, then the `done` line, and exits 0.
  - Each line ends with `\n`.
- `tool-hang`: prints `INIT` and an assistant line with a Bash `tool_use` `u1` of `{ command: 'sleep 60' }`, then keeps running 30 s.

`test/adapter.test.ts`: in the `opts` helper only, add `streamDir: join(dir, 'streams')`. In `test/adapter-grace.test.ts`, add the same to its `opts` helper and to the session options in the script of `session grace cleared`. In `test/limit-model.test.ts` and `test/session.test.ts`, each direct `startSession` call gets a `streamDir` inside the test's temp folder. Change nothing else in these four files.

Tests in `test/adapter-stream.test.ts`, a new file, with the exact names from `rules`. Copy the helpers you need from `test/adapter.test.ts`, and pass `streamDir: join(dir, 'streams')` in each.

- `session stream`: mode `tools`.
  - `r.stream` is a file in `join(dir, 'streams')`.
  - Its line records are, in order, JSON of the types `system`, `assistant`, `user`, `assistant`, `user` and `result`.
  - It has one start record with role `reviewer` and seat `seat-a`, and its last record is the end `exit`.
- `session lines as they arrive`: mode `tools`. While the session runs, poll `join(dir, 'streams')` every 50 ms. Before the promise resolves, a file holds a line record with `tool_use`.
- `session last line`: mode `ok`, whose result line has no line break. The stream file has exactly one line record, which parses to an object of type `result`, and after it the end `exit`.
- `session no prompt`: mode `tools` with the prompt `prompt-c0ffee-7`. The text of the stream file does not hold `prompt-c0ffee-7`.
- `session tool time`: mode `tools`.
  - `r.toolMs` is at least 1000 and at most `r.wallMs`.
  - `r.longestTool.name` is `Bash`, its `input` is `npm test` and its `ms` is at least 900.
- `session timeout tool`: mode `tool-hang` and `deadlineMs: 1500`.
  - `r.timedOut` is true and `r.longestTool.name` is `Bash`, with `ms` at least 1000.
  - The last record of the stream file is the end `timeout`.
- `session end record`, three sessions:
  - mode `stream` ends with `exit`;
  - mode `result-hang` with `graceMs: 300` ends with `grace`;
  - mode `tool-hang` with a signal aborted after the `--out` file appears ends with `aborted`.
- `session spawn error`: `bin` is `[join(dir, 'no-such-command.exe')]`. `r.ok` is false, and `r.stream` is a file whose last record is the end `error`.
- `session spawn throws`: `bin` is `['bad\u0000command']`, which the spawn refuses before it starts. `r.ok` is false, `r.stream`, `r.toolMs` and `r.longestTool` are `null`, and `join(dir, 'streams')` holds no `.jsonl` file.
- `session prune`: before a session in mode `ok`, put an old `.jsonl` file (mtime 8 days back) and a new one in `join(dir, 'streams')`. After the session, the old one is gone and the new one stays.

Change no other test.

### t4

`src/ledger.ts`:

- `Session` gets `stream?: string; tool_ms?: number; longest_tool?: { name: string; input: string; ms: number }`.
- `modelTime(r)` takes `{ apiMs?: number | null; stream?: string | null; toolMs?: number | null; longestTool?: { name: string; input: string; ms: number } | null }`. It gives:
  - `api_ms`, as today;
  - `stream` when it is a non-empty string;
  - `tool_ms` when `toolMs` is a finite number of 0 or more;
  - `longest_tool: { name, input, ms }` when `longestTool` is a record with a non-empty string `name`, a string `input` and a finite `ms` of 0 or more.
  - Each field that does not hold its type is left out.
  - Its comment becomes: the time fields of a session line, and where its stream file is. Its name stays, because every writer of a session line already spreads it, so this one change reaches them all.
- `valid`: for a session line, `stream`, `tool_ms` and `longest_tool` may be absent. When one is present, it holds the type above, or the line is not valid. Add these checks next to the `api_ms` check.

Tests in `test/ledger-stream.test.ts`, a new file, with the exact names from `rules`:

- `session line stream`:
  - `modelTime({ apiMs: 5, stream: '/s/a.jsonl', toolMs: 700, longestTool: { name: 'Bash', input: 'npm test', ms: 600 } })` deep-equals `{ api_ms: 5, stream: '/s/a.jsonl', tool_ms: 700, longest_tool: { name: 'Bash', input: 'npm test', ms: 600 } }`.
  - `modelTime({ stream: null, toolMs: null, longestTool: null })` and `modelTime({ stream: '', toolMs: -1, longestTool: { name: '', input: 'x', ms: 1 } })` deep-equal `{}`.
  - `modelTime({ longestTool: { name: 'Bash', input: 3 as unknown as string, ms: 1 } })` deep-equals `{}`.
- `session line stream check`:
  - A session line with all three fields valid passes `valid`, and so does one without them.
  - Each of `stream: ''`, `stream: 3`, `tool_ms: -1`, `tool_ms: 'x'`, `longest_tool: 'Bash'`, `longest_tool: { name: 'Bash', input: 'x', ms: -1 }` and `longest_tool: { name: 'Bash', input: 3, ms: 1 }` makes it fail.
  - `append` of a line built with `...modelTime(...)` from the first case does not throw, and `read` gives it back with the three fields.

### t5

`src/cmd/status.ts`, in `main`, after the loop over the plans and before the touch lines:

- `const here = process.cwd();`.
- `const running = liveSessions(streamDir()).filter(...)` keeps a session whose `relative(here, l.start.cwd)` neither starts with `..` nor is absolute.
- When any is left: push `''` and `running:`, then per session `  ${liveLine(l, Date.now(), where)}`.
  - `where` is that relative path with forward slashes, or `.` when it is empty.
  - Do this in one block that pushes the lines. The criterion `status-running` changes it.
- `status --all` is left as it is.

Tests in `test/status-running.test.ts`, a new file, with the exact names from `rules`. Each test runs `bin/selfwind.ts status` with `spawnSync`, `cwd` a temp project folder, and `HOME` and `USERPROFILE` a temp home, as in `test/session.test.ts` lines 29–41. It writes stream files with `openStream(streamDir(home), ...)` from `../src/stream.ts`.

- `status running`:
  - A stream with pid `process.pid` and cwd `join(project, '.selfwind', 'scratch', 'p-t1')`, started 2 minutes ago, with an open Bash `npm test` call.
  - A second stream with pid `process.pid` and cwd `project` itself, with an open Read `src/a.ts` call.
  - The output holds the line `running:`, a line that holds `.selfwind/scratch/p-t1`, `Bash npm test for` and `2m`, and a line that holds ` · . · ` and `Read src/a.ts for`.
- `status running filter`, three streams, each with an open Bash call:
  - one with cwd in another temp folder;
  - one in the project that has ended;
  - one in the project whose pid is that of a finished `spawnSync(process.execPath, ['-e', ''])`.
  - The output holds no `running:` and no `Bash`.

Change no other test.

## Checkpoints

```json
[
  {"id":"c1","title":"A session whose harness waits after its result line ends with that result after a grace time","delivers":"The adapter reads the stream-json lines of the harness as they arrive. A harness that prints its result line and keeps running is stopped with its process tree after 15 seconds, and the session ends ok with that result instead of running to its deadline. A harness that exits on its own ends as today.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c1-'));const home=path.join(dir,'home'),proj=path.join(dir,'project');fs.mkdirSync(home);fs.mkdirSync(proj);const fake=path.join(dir,'fake.js');fs.writeFileSync(fake,`process.stdout.write(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'grace done',num_turns:1,duration_api_ms:5,usage:{input_tokens:1,output_tokens:1}})+String.fromCharCode(10));setInterval(()=>{},1000);`);const env={...process.env,HOME:home,USERPROFILE:home};delete env.CLAUDE_CONFIG_DIR;const t0=Date.now();const r=cp.spawnSync(process.execPath,[bin,'session','--role','lead','--prompt','hi','--deadline','120000','--bin',JSON.stringify([process.execPath,fake])],{cwd:proj,env:env,encoding:'utf8',timeout:150000});const ms=Date.now()-t0;fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('grace done')||!out.endsWith('ok')||ms>60000){console.error('session',r.status,ms,out,r.stderr);process.exit(1);}console.log(out,ms+' ms');"],"status":"done","commit":"14db04d627382c91eed281258d6f58a69aa26151","evidence":"2026-12-06T03:52:01.969Z: 1 of 1 criteria proved. Tokens 773255, wall clock 318 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"Every line of a session is kept as it happens, its ledger line says where its time went, and status shows what it runs now","delivers":"Each session writes every line of its harness, as it arrives, to a stream file under ~/.selfwind/streams, out of reach of the Read and Edit tools of every session. Files older than seven days are removed. The ledger line of the session names that file and holds its time in tool calls and its longest tool call with tool name, input and duration. selfwind status shows each running session of the repo with its current tool call and how long the session and the call have run.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c2-'));const home=path.join(dir,'home'),proj=path.join(dir,'project');fs.mkdirSync(home);fs.mkdirSync(proj);const fake=path.join(dir,'fake.js');fs.writeFileSync(fake,`const w=(o)=>process.stdout.write(JSON.stringify(o)+String.fromCharCode(10));w({type:'system',subtype:'init'});w({type:'assistant',message:{id:'m1',role:'assistant',content:[{type:'tool_use',id:'u1',name:'Bash',input:{command:'sleep 8'}}],usage:{input_tokens:1,output_tokens:1}}});setTimeout(()=>{w({type:'user',message:{role:'user',content:[{type:'tool_result',tool_use_id:'u1',content:'slept'}]}});w({type:'result',subtype:'success',is_error:false,result:'tools done',num_turns:1,duration_api_ms:5,usage:{input_tokens:1,output_tokens:1}});},8000);`);const env={...process.env,HOME:home,USERPROFILE:home};delete env.CLAUDE_CONFIG_DIR;const done=(ok,...a)=>{fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});if(!ok){console.error(...a);process.exit(1);}console.log(...a);};const t0=Date.now();const s=cp.spawn(process.execPath,[bin,'session','--role','builder','--prompt','hi','--deadline','120000','--bin',JSON.stringify([process.execPath,fake])],{cwd:proj,env:env,stdio:['ignore','pipe','pipe']});let out='';s.stdout.on('data',(d)=>{out+=d;});s.stderr.on('data',(d)=>{out+=d;});let seen='';const poll=()=>{const st=cp.spawnSync(process.execPath,[bin,'status'],{cwd:proj,env:env,encoding:'utf8',timeout:30000});const text=String(st.stdout);if(text.includes('Bash sleep 8 for')){seen=text;return;}if(Date.now()-t0<12000)setTimeout(poll,200);};poll();s.on('close',(code)=>{try{const ledger=fs.readFileSync(path.join(proj,'.selfwind','ledger.jsonl'),'utf8').trim().split(String.fromCharCode(10)).map((x)=>JSON.parse(x));const l=ledger.find((e)=>e.kind==='session');const recs=fs.readFileSync(l.stream,'utf8').trim().split(String.fromCharCode(10)).map((x)=>JSON.parse(x));const lines=recs.filter((x)=>typeof x.line==='string');const ok=code===0&&seen!==''&&l.stream.startsWith(path.join(home,'.selfwind','streams'))&&lines.length===4&&recs.some((x)=>x.end!==undefined)&&l.tool_ms>=7000&&l.longest_tool.name==='Bash'&&l.longest_tool.input==='sleep 8'&&l.longest_tool.ms>=7000;done(ok,'session',code,out,'status',seen,'ledger',JSON.stringify(l));}catch(e){done(false,'session',code,out,String(e));}});"],"status":"done","commit":"fe51573db8da9f648473e88d1a09c8b9d146ed7f","evidence":"2026-12-06T04:00:37.665Z: 5 of 5 criteria proved. Tokens 2453256, wall clock 514 s, human touches 0. Levels: t2 haiku/high, t3 haiku/low, t4 haiku/low, t5 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. c1 has one task. t1 adds the line reading and the grace time to the adapter, and the test that is red on today's main.
2. c2 runs after c1 is done:
   - t2 writes `src/stream.ts`.
   - t3 waits for t2, because the adapter calls `openStream` and `pruneStreams`.
   - t5 waits for t2, because status reads `liveSessions` and `liveLine`.
   - t4 runs alongside them. It only reads fields of a session result, so it needs no other task.
3. No step needs the human.

The use commands. Each one runs Selfwind through its real entry point, `bin/selfwind.ts session --bin <fake harness>`, in a temp folder with a home of its own. The fake harness is a small script that the command writes into that temp folder, not a file of the repo. Each command removes the temp folder, and its child processes have a time limit.

- c1: the harness prints a result line and keeps running. The session must end with exit code 0 and the result `grace done` within 60 s, where on today's main it runs to its 120 s deadline.
- c2: the harness opens a Bash call of 8 s, then closes it and ends. While it runs, `selfwind status` in the project folder must show `Bash sleep 8 for`. After it ends:
  - the ledger line must name a stream file under the temp home's `.selfwind/streams`;
  - that file must hold the four printed lines and an end record;
  - the ledger line must hold a `tool_ms` of at least 7000 and a `longest_tool` of Bash `sleep 8` with at least 7000 ms.

Decisions:

- **The probe of the open point did not run.** This planning session has only read-only tools and no harness login, so it could not start a print session in a home of its own. The grace time is built anyway, because it costs nothing when the harness does not wait: a `close` within the grace time clears the timer, and the session ends exactly as today. The end record `grace` in the stream files shows over the next week how often a harness really waited after its result.
- **The grace time is 15 seconds.** A harness that ends normally exits well within a second of its result line, so 15 seconds never cuts a normal session short. Against the 10 minutes the harness may wait, it saves almost all of the wait.
- **Stream files are kept seven days**, as the goal advises. That is the week of files that the later hang rule needs. Each session start prunes the folder, so no separate job is needed.
- **The stream file is the source of the facts.** The ledger line gets three fields, and status reads the same files. The tool time counts the span in which at least one call was open, so parallel calls are not counted twice. A call still open when a session is killed counts up to the kill. That is the case the goal names: what a session waited on at its deadline.
- **Arrival times come from the adapter's clock**, not from the harness. stream-json lines carry no time of their own, and the adapter sees each line when it arrives.
- **`modelTime` carries the new fields.** Every writer of a session line already spreads it, so one change in `src/ledger.ts` reaches all nine, and none of them changes.
- **Status finds a session of the repo by its folder.** Leads and builders run in the repo or in its `.selfwind/work` and `.selfwind/scratch` folders, and the scratch folder name holds the plan and task. So the adapter needs no plan id, and no caller changes. A session counts as running only while its harness pid is alive, so a stream left without an end record by a crash is not shown.
- **Who can read the stream files.** The deny rules keep the Read and Edit tools of every session out of `~/.selfwind`, and so out of the stream files. A builder's Bash is not limited by them and can read the files, as it can read the ledger and the rest of `~/.selfwind` today. Closing Bash off would change what a session may do, which the goal leaves alone. The stream files hold only what the harness printed to the session that wrote them, and no prompt.
- **Left alone:** the deadlines, the 2000 character tail that the text of a failed session keeps, the models, the ladder, `status --all` and the deny rules.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A harness that prints its result line and keeps running is finished with that result after the grace time, not at its deadline.","test":["node","--test","--test-name-pattern","session grace:","test/adapter-grace.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Start no grace timer when a result line arrives, so a harness that keeps running after its result is seen only at its deadline.","find":"if (isRecord(o) && o.type === 'result') startGrace();","replace":"if (isRecord(o) && o.type === 'result') void o;"},"status":"passed","evidence":"2026-12-06T03:51:22.389Z test 624 ms, changed run exit 1"},
  {"id":"stream-tools","task":"t2","claim":"The tool time of a stream counts the span with at least one call open, and the longest call gives its name, input and duration.","test":["node","--test","--test-name-pattern","stream tool time:","test/stream.test.ts"],"mutation":{"file":"src/stream.ts","intent":"Close no tool call when its tool_result line arrives, so every call stays open until the end.","find":"if (!c) return; open.delete(id);","replace":"if (!c) return;"},"status":"passed","evidence":"2026-12-06T03:59:56.887Z test 136 ms, changed run exit 1"},
  {"id":"stream-live","task":"t2","claim":"A stream file with an end record is not a live session.","test":["node","--test","--test-name-pattern","live sessions:","test/stream.test.ts"],"mutation":{"file":"src/stream.ts","intent":"Count a stream file that holds an end record as live.","find":"if (ended) continue;","replace":"if (false) continue;"},"status":"passed","evidence":"2026-12-06T03:59:57.146Z test 130 ms, changed run exit 1"},
  {"id":"session-stream","task":"t3","claim":"Each line of a running session is in its stream file before the session ends.","test":["node","--test","--test-name-pattern","session lines as they arrive:","test/adapter-stream.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave out handing a complete line to the stream in the stdout data handler.","find":"        stream?.line(p, Date.now());","replace":"        void p;"},"status":"passed","evidence":"2026-12-06T03:59:59.932Z test 1437 ms, changed run exit 1"},
  {"id":"ledger-stream","task":"t4","claim":"The ledger fields of a session name its stream file and hold its tool time and longest tool call.","test":["node","--test","--test-name-pattern","session line stream:","test/ledger-stream.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Leave the stream file out of what modelTime gives.","find":"out.stream = r.stream;","replace":"void 0;"},"status":"passed","evidence":"2026-12-06T04:00:00.186Z test 126 ms, changed run exit 1"},
  {"id":"status-running","task":"t5","claim":"Plain status shows each running session of the repo with its tool call and how long it has run.","test":["node","--test","--test-name-pattern","status running:","test/status-running.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave out the push of the running lines into what plain status prints.","find":"if (running.length > 0) lines.push('', 'running:', ...running.map((l) => `  ${liveLine(l, Date.now(), whereOf(here, l.start.cwd))}`));","replace":"void 0;"},"status":"passed","evidence":"2026-12-06T04:00:00.874Z test 284 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does each pinned text under Read first still stand exactly once in its file?
- Does the adapter read each stdout line when it arrives, and keep the rest of a chunk for the next one? Does it start the grace timer only on a result line, clear it on `close`, and stop the whole process tree when it fires?
- Does a session finished by the grace time end ok with its result, and does a harness that exits on its own keep its exit code?
- Does every stdout line, and no prompt text, go into the stream file in order between one start and one end record?
- Does the end record say `exit`, `grace`, `timeout`, `aborted` or `error` as the task says? Does a failed write never break a session?
- Is the tool time the span with at least one call open? Does a call still open at the deadline count up to it?
- Does `modelTime` give the three fields only when they hold their types, and does `valid` refuse a session line whose fields do not?
- Does plain status show only live sessions in the repo or below it, and leave `status --all` as it was?
- Does every test that starts a session pass a `streamDir` in its temp folder, and leave no temp folder behind?
- Do the plan and the hand over say only what the deny rules really do: they keep the Read and Edit tools out of the stream files, and a builder's Bash is not limited by them?
- Did anything change outside the owned files, and does `npm test` pass?

The hand over says plainly:

- A session whose harness waits after its result line now ends 15 seconds after that line, with that result.
- Every line of every session is written as it arrives to `~/.selfwind/streams/<start>-<role>-<pid>-<n>.jsonl`, with its time, and kept seven days. The session's ledger line names the file and holds `tool_ms` and `longest_tool`.
- The Read and Edit tools of a session cannot reach the stream files. A builder's Bash can read them, as it can read the rest of `~/.selfwind` today.
- `selfwind status` shows each running session of the repo with its current tool call and run times.
- The probe of the open point did not run in planning. The `grace` end records of the coming week show how often a harness really waited after its result.
- What the two use commands printed.
