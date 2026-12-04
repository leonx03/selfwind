# Bug: tests that pass alone fail when the machine is busy

## Goal

Some tests in the suite pass when run alone but fail when the machine is busy. The suite then goes red without a real fault, so a ship logs a flaky test and heal finds main red and stops the queue run. The heal logs in `.selfwind/heal-*.log` show two causes:

1. **The temp folder is removed only once.** `board taken` and `board attach entry` fail with `EPERM, Permission denied` on a `selfwind-daemon-repo-` folder, thrown from `removeDir` at `test/daemon-cmd.test.ts:129`. That `removeDir` relies on `rmSync(dir, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 })`. The logged run times are 3 to 7 s for the whole test, so the 25 retries do not really wait on Windows. A process that the killed daemon started still holds the folder for a moment, and the remove gives up at once.
2. **Tests wait a fixed time, or use a fixed time limit, that a busy machine misses.**
   - `board slow` asserts that the longest event-loop gap is under 250 ms. The log shows 372 ms.
   - `board knock waits about 300 ms` asserts the knock took under 800 ms.
   - `board knock runs alongside the repo reads` asserts the first git call came within 150 ms.
   - `wake: a wake ends the wait at once` and `wake in a round` pause 30 to 80 ms and then assert counts.
   - `session abort` aborts on a fixed 500 ms timer and assumes the harness has started its child by then. It allows 6 s in total and polls for 5 s for the processes to end.

The fix:
- The test fixture `removeDir` in `test/fixtures/rm.ts` already retries with real waits. Its default wait goes up to a deadline long enough for a busy machine, and `test/daemon-cmd.test.ts` and the named tests of `test/board.test.ts` remove their temp folders through it.
- Each named test waits on the event it needs, or on an order of events, with a long deadline instead of a short fixed time.

No code under `src/` changes. The goal is done when each named test passes 20 runs in a row while another full suite runs at the same time, and `npm test` passes.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0062-bug-tests-that-pass-alone-fail-when-the`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - Write TypeScript that Node 24 runs directly. There is no build step, no dependency and nothing to install.
  - Tests use `node:test` and `node:assert/strict`.
  - A test file imports nothing from another test file. `test/fixtures/rm.ts` is a fixture, not a test file, and any test file may import `removeDir` from it.
  - The name of each criterion's test starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern.
  - An existing test changes only where your task says so. New tests go at the end of their file.
  - No secret-shaped literal goes in the repo, tests included. Everything is in English.
- No file under `src/` changes in this plan:
  - Some tasks own a file under `src/` only so that their criterion's mutation can be applied to it.
  - Such a file stays byte-for-byte as it is.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
- Pinned lines. Criteria of earlier plans pin texts in files this plan owns. The test `plans record` of `test/plans-record.test.ts` checks that each one still stands in its file exactly once. This plan replaces none of them. Keep each as it is:
  - `test/fixtures/rm.ts`: `if (!RETRY.includes(code) || Date.now() - started >= waitMs) throw e;` (plan 0003).
  - Every pinned line in `src/board.ts`, `src/daemon.ts` and `src/adapters/claude-code.ts`. Those files do not change at all.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Remove the daemon tests' temp folders with retries that wait","owns":["test/fixtures/rm.ts","test/daemon-cmd.test.ts"],"waits":[],"why":"board taken and board attach entry fail with EPERM because their removeDir gives up at once on Windows"},
  {"id":"t2","checkpoint":"c1","title":"Board tests wait on events and remove temp folders with retries","owns":["test/board.test.ts","src/board.ts"],"waits":[],"why":"board slow and board knock use fixed time limits that a busy machine misses"},
  {"id":"t3","checkpoint":"c1","title":"Wake tests wait for the run counts instead of pausing","owns":["test/daemon.test.ts","src/daemon.ts"],"waits":[],"why":"wake tests pause 30 to 80 ms and then assert counts"},
  {"id":"t4","checkpoint":"c1","title":"Session abort aborts once the harness has started its child","owns":["test/adapter.test.ts","src/adapters/claude-code.ts"],"waits":[],"why":"session abort aborts on a fixed 500 ms timer and uses short time limits"}
]
```

### t1

- `test/fixtures/rm.ts`: `export function removeDir(dir: string, waitMs: number = 30000): void`. Only the default changes, from `5000` to `30000`. The pinned line stays exactly as it is.
- `test/daemon-cmd.test.ts`:
  - Drop the local `removeDir` at line 128. Import `removeDir` from `./fixtures/rm.ts` instead, and call it with no second argument everywhere. Remove `rmSync` from the `node:fs` import if nothing else uses it.
  - `stopDaemon`: wait up to 30000 ms for the exit instead of 10000.
  - `board attach entry`: the tab loop's deadline goes from 10000 to 60000 ms. Nothing else in that test changes.
  - New test at the end of the file: `remove dir held: a repo folder that a process holds for 8 s is removed once the process ends`, with `{ skip: process.platform !== 'win32' }`.
    - Make a temp folder with `mkdtempSync(join(tmpdir(), 'selfwind-daemon-repo-'))`.
    - Spawn `process.execPath -e` with a script that writes a file `ready` in its working directory and then stays alive for 8000 ms. Use `cwd` = the folder, `stdio: 'ignore'` and `windowsHide: true`.
    - Wait until `ready` exists, with a 30000 ms deadline.
    - Call this file's `removeDir(dir)`, then assert that the folder no longer exists.
    - In `finally`, kill the child if it still runs, wait for its exit, then call `removeDir(dir)`.
    - On the current main this test is red: the `rmSync` retries give up within moments with `EPERM`. With the fix, `removeDir` waits until the child ends.

### t2

- Import `removeDir` from `./fixtures/rm.ts`. In the `finally` of `board slow`, `board knock waits about 300 ms for a silent builder` and `board knock runs alongside the repo reads`, replace `rmSync(dir, { recursive: true, force: true })` with `removeDir(dir)`.
- `board slow`:
  - Keep `assert.equal(calls, 0)`. That check catches a synchronous read of the repos.
  - Raise the gap limit from 250 to 1000 ms, and keep the message `the longest gap was ${...} ms`.
- `board knock waits about 300 ms for a silent builder`:
  - Keep the lower limit `took >= 250`. A timer never fires early, so load cannot break it.
  - Raise the upper limit from 800 to 5000 ms. Only a knock that hangs misses that.
- `board knock runs alongside the repo reads`:
  - Replace the millisecond check with an order of events. `knock` in `src/endpoint.ts` calls `socket.destroy()` when it settles, and the repo reads call `childProcess.execFile`.
  - Keep the `execFile` spy exactly as it is now: `mock.method(childProcess, 'execFile')` with no implementation, and `const before = spy.mock.callCount()` taken just before `boardData(home)`.
  - Add a second spy on `net.Socket.prototype.destroy`, and this one has an implementation. Before you mock it, keep the real method in `const realDestroy = net.Socket.prototype.destroy`. The implementation is a plain `function` (not an arrow, so `this` is the socket). On its first call only, it stores `spy.mock.callCount()` (the `execFile` count) in a variable `gitAtDestroy` that starts as `-1`. On every call it returns `realDestroy.apply(this, args)`.
  - After `await boardData(home)`, assert `gitAtDestroy > before`, with a message that gives both numbers. So the first git call came before the knock's socket was destroyed.
  - Restore both spies in `finally`, then call `syncBuiltinESMExports()`.
  - Drop `started`, `firstGit`, the `setInterval` poller and the `firstGit < 150` check.
- `src/board.ts` does not change.

### t3

- Add a helper at the end of the file: `async function until(cond: () => boolean, ms: number): Promise<void>`. It polls every 10 ms and throws `the condition did not come true within ${ms} ms` after `ms`.
- `settle`: deadline 10000 ms instead of 1000, with the message changed to match.
- `wake: a wake ends the wait at once`:
  - Wait until A and B have each run once, with a 10000 ms deadline.
  - Call `d.wake()`.
  - Wait until A has run twice, with a 10000 ms deadline. `roundMs` is one hour, so only the wake can bring that second run.
  - No `pause` remains in this test.
- `wake in a round: a wake that comes during a round starts the next round right after it`:
  - Replace `await pause(30)` with a wait, with a 10000 ms deadline, until `f.calls` has one entry. Then keep `assert.deepEqual(f.calls, ['C:\\a'])`.
  - After `d.wake(); release();`, replace `await pause(80)` with a wait, with a 10000 ms deadline, until A has run twice.
  - Keep the closing `await pause(50)` and the assertion that A ran exactly twice. Load can only delay a wrong third run, never cause one.
- `src/daemon.ts` does not change.

### t4

- `session abort`:
  - In the not-early case, replace `setTimeout(() => controller.abort(), 500)` with an abort that comes once `out.json` exists in `dir`. The fake harness writes that file after it has started its child. For example, poll every 20 ms, with a 30000 ms deadline that aborts anyway.
  - Clear that poller when the session ends.
  - The time check becomes `Date.now() - started < 15000`, with the same message. That limit is still below the session's 20000 ms deadline, and `r.timedOut === false` stays asserted.
- `gone(pid)` does not change. It keeps its 5000 ms limit (50 polls of 100 ms). The `hang` harness and its child each live only 8000 ms, and the abort comes right after the child starts. A limit of 8 s or more lets them end on their own, and the test would then pass even when the abort leaves them running.
- No other assertion changes.
- `src/adapters/claude-code.ts` does not change.

## Checkpoints

```json
[
  {"id":"c1","title":"The named tests survive a busy machine","delivers":"The tests named in the goal remove their temp folders with retries that really wait, and wait on events or long deadlines instead of short fixed times, so a busy machine no longer turns the suite red.","use":["node","--test","--test-name-pattern","remove dir held|board taken|board attach entry|board slow|board knock|wake: a wake|wake in a round|session abort","test/daemon-cmd.test.ts","test/board.test.ts","test/daemon.test.ts","test/adapter.test.ts"],"status":"done","commit":"113409b019d58b06fa6ceca2c3ef3206f18bd67b","evidence":"2026-12-04T11:09:00.925Z: 5 of 5 criteria proved. Tokens 1253208, wall clock 204 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, reviewer haiku/high."}
]
```

## How it runs

The four tasks run side by side. Each owns its own test file. Three of them also own one `src/` file, which they use only for their mutation. `t1` changes the default wait of the fixture `removeDir`. `test/board.test.ts` and `test/adapter.test.ts` use that fixture too, but they work with either default, so no task waits for another.

The driver runs the proof and then `npm test`.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A repo folder that a process holds for 8 s is removed once the process ends, where the old removeDir gave up at once with EPERM.","test":["node","--test","--test-name-pattern","remove dir held","test/daemon-cmd.test.ts"],"mutation":{"file":"test/fixtures/rm.ts","intent":"Set the default wait of removeDir back to 5000 ms.","find":"waitMs: number = 30000","replace":"waitMs: number = 5000"},"status":"passed","evidence":"2026-12-04T11:06:57.472Z test 8351 ms, changed run exit 1"},
  {"id":"knock-before-git","task":"t2","claim":"boardData starts its first git call before the knock on a silent builder settles.","test":["node","--test","--test-name-pattern","board knock runs alongside","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Await the knock before reading the repos.","find":"  let repos: Repo[];","replace":"  await knocking; let repos: Repo[];"},"status":"passed","evidence":"2026-12-04T11:06:58.983Z test 686 ms, changed run exit 1"},
  {"id":"board-slow-async","task":"t2","claim":"boardData reads 50 shipped plans and 10 goals without a synchronous child process.","test":["node","--test","--test-name-pattern","board slow","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Read each repo with the synchronous viewRepo in boardData again.","find":"viewRepoAsync(r)","replace":"viewRepo(r)"},"status":"passed","evidence":"2026-12-04T11:07:00.315Z test 596 ms, changed run exit 1"},
  {"id":"wake-waits","task":"t3","claim":"A wake during the hour-long wait brings the second run of A.","test":["node","--test","--test-name-pattern","wake: a wake ends the wait","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Let a wake do nothing.","find":"woken = true; endWait?.();","replace":"woken = true;"},"status":"passed","evidence":"2026-12-04T11:07:10.661Z test 155 ms, changed run exit 1"},
  {"id":"abort-after-start","task":"t4","claim":"An abort that comes after the harness has started its child ends the session as aborted, and the harness and its child are gone.","test":["node","--test","--test-name-pattern","session abort","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave the child running when the signal aborts.","find":"if (child !== undefined) kill(child);","replace":"if (child !== undefined) void child;"},"status":"passed","evidence":"2026-12-04T11:07:19.358Z test 452 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks these points:
  - No file under `src/` changed.
  - The pinned line of `test/fixtures/rm.ts` stands exactly once.
  - No named test still passes or fails depending on a short fixed time: a pause before an assertion, or a time limit under 1 s on a measured time.
- Before the hand over, the driver checks the goal's done condition on Windows:
  - Start a full `npm test` in a second shell.
  - While it runs, run the `use` command of `c1` 20 times in a row.
  - All 20 runs must pass.
  - After that, `npm test` passes on its own.
- The hand over names each named test and gives the cause and the fix for it in one line.
- It says plainly that the 20-run check was done, or that it was skipped.
