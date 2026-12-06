# Bug: flaky test board quiet

## Goal

The test `board quiet` in `test/board.test.ts` went red on one suite run and green on the next, on the ships of 0070 (2026-12-05) and 0054 (2026-12-06). The red run in `.selfwind/heal-1ffed30.log` shows the cause. The test took 6349 ms and `boardData(home).builder` was `''` instead of `'x 0001-a pid 1'`.

`boardData` in `src/board.ts` asks the worker endpoint for the builder's line with a fixed 500 ms timer (`BOARD_KNOCK_MS`). In this test the same process holds the endpoint and asks it. While the whole suite loads the machine, the test's process can be busy for more than 500 ms between the knock and the reply. The timer then runs before the reply is read, and the line comes back empty. The test races a wall clock it does not control.

The fix lets a caller of `boardData` set how long it waits for the builder's line. The default stays 500 ms, so the board and the daemon behave as before. `board quiet` then waits for the reply itself, with a far deadline.

The test also gets a deterministic copy of the stall: it holds its own process for 700 ms right after `boardData` starts. On today's main the timer wins and the test is red every time. With the fix the reply arrives and the test is green.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0094-bug-flaky-test-board`: the name of its file in `plans/` without `.md`.
- What is there today:
  - `src/board.ts:33`: `const BOARD_KNOCK_MS = 500;`
  - `src/board.ts:145`: `export async function boardData(home: string = os.homedir()): Promise<BoardData> {`
  - `src/board.ts:147`: `const knocking = knock(endpointName(home, 'worker'), BOARD_KNOCK_MS);`
  - `knock(path, timeoutMs)` in `src/endpoint.ts` resolves `''` when its timer fires before a line arrives.
  - The only caller outside the tests is `src/cmd/daemon.ts:211`, which calls `boardData(home)` and keeps the default.
  - `test/fixtures/rm.ts` exports `removeDir(dir, waitMs = 30000)`, which retries `EPERM`, `EBUSY` and `ENOTEMPTY`.
- Pinned lines. Criteria of earlier plans pin these texts in `src/board.ts`. Each stays in its file exactly as it is, exactly once. This plan replaces none of them:
  - `endpointName(home, 'worker')` (plan 0033, criterion `board-quiet`). It stays inside the changed knock line.
  - `Promise.all(repos.map((r) => viewRepoAsync(r)))`, `return lastLines.get(home) ?? '';` and `c.progress = await progressOfAsync(c.repo, c.id);` (plan 0045).
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Let the caller of boardData set its wait for the builder, and make board quiet wait for the reply","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":"The wait parameter and the test that needs it are one change in these two files.","rules":[{"rule":"boardData gives the worker's line when the caller's wait outlasts a 700 ms stall of the process, a stall longer than the board's own 500 ms bound.","test":"board quiet"},{"rule":"Without a wait from the caller, boardData still gives up on a silent builder in under 800 ms and keeps the builder's last line.","test":"board busy builder"}]}
]
```

### t1

- In `src/board.ts`:
  - The signature becomes `export async function boardData(home: string = os.homedir(), knockMs: number = BOARD_KNOCK_MS): Promise<BoardData>`.
  - Line 147 becomes `const knocking = knock(endpointName(home, 'worker'), knockMs);`. The text `endpointName(home, 'worker')` stays exactly once in the file.
  - Add one sentence to the comment above the function: `knockMs` is how long it waits for the builder's line.
  - `BOARD_KNOCK_MS` keeps its value of 500, and nothing else in the file changes.
- In `test/board.test.ts`, test `board quiet`:
  - Add a module constant `const BUILDER_WAIT_MS = 60000;`.
  - The first call becomes three lines:
    - `const pending = boardData(home, BUILDER_WAIT_MS);`
    - `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700);`
    - `const d = await pending;`
  - Add a comment that the hold stands for a machine busy with the whole suite. It runs before the event loop can read the reply, so a 500 ms timer always fires first.
  - Keep every assertion as it is.
  - In `finally`, remove the folders with `removeDir` from `./fixtures/rm.ts` (already imported) instead of `rmSync`.
- The same race exists in the calls that expect a live holder's line: `board busy builder` line 1823 and `board builder home` line 1854. Pass `BUILDER_WAIT_MS` there too. Leave every call that faces a silent server or no holder on the default, because those calls test the 500 ms bound.
- `board busy builder` keeps its check that a call without a wait ends in under 800 ms.
- Before the fix, run `node --test --test-name-pattern "board quiet" test/board.test.ts` with only the test change in place and see it red with builder `''`. Then make the `src/board.ts` change and see it green.
- The pin of `reproduce`: in `src/board.ts`, set `find` to `knock(endpointName(home, 'worker'), knockMs)` and `replace` to `knock(endpointName(home, 'worker'), BOARD_KNOCK_MS)`.

## Checkpoints

```json
[
  {"id":"c1","title":"The board waits as long as its caller says for the builder's line","delivers":"boardData takes a wait for the builder's line with the old 500 ms as default, and board quiet gets the builder's line even when its process stalls past 500 ms; the real CLI still starts and reports an empty repo.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-quiet-'));const env={...process.env,HOME:dir,USERPROFILE:dir};cp.spawnSync('git',['init','-q'],{cwd:dir,env:env,timeout:20000});const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:dir,env:env,encoding:'utf8',timeout:30000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();console.log(out);if(r.status!==0||out!=='no plans'){console.error(r.status,r.error?String(r.error):'',r.stderr);process.exit(1);}"],"status":"done","commit":"6205587e304de81008254aa44e20800b5130eb6e","evidence":"2026-12-06T07:43:55.257Z: 1 of 1 criteria proved. Tokens 397808, wall clock 85 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one task in one checkpoint, and no step needs the human.

The builder first writes the test change and sees it red on today's code. Then it makes the change in `src/board.ts`, sees the test green, writes the pin and replies. The driver runs the proof and then the suite.

The use command of c1 runs `selfwind status` through `bin/selfwind.ts` in a fresh git repo with a home of its own. It expects the one line `no plans` and exit code 0. Every child process has a time limit. The board server has no command that ends on its own, so this command only shows that the real entry point still starts after the change.

Decisions:

- **The fix is a wait the caller sets, not a longer bound.** A higher `BOARD_KNOCK_MS` only moves the race and makes a busy builder slow down the board. The board and the daemon keep the 500 ms bound, and `board busy builder` still holds it.
- **The test waits for the reply with a far deadline.** It does not wait a fixed time. Once the reply arrives, `knock` resolves at once, so a green run costs only the 700 ms hold.
- **The hold makes the flake deterministic.** It copies the stall of a loaded machine in the test's own process, so on today's main `board quiet` is red on every run, not on one in many.
- **The test stays.** It holds facts no other test holds: the board never knocks the daemon, it names each repo's problem, and it handles a broken list.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"boardData gives the worker's line after a 700 ms stall of the process when its caller waits longer than the board's own 500 ms bound.","test":["node","--test","--test-name-pattern","board quiet","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Make the worker knock use BOARD_KNOCK_MS again instead of the caller's knockMs.","find":"knock(endpointName(home, 'worker'), knockMs)","replace":"knock(endpointName(home, 'worker'), BOARD_KNOCK_MS)"},"status":"passed","evidence":"2026-12-06T07:43:44.460Z test 3066 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks these points:
  - The diff changes only `src/board.ts` and `test/board.test.ts`.
  - `BOARD_KNOCK_MS` is still 500, and `src/cmd/daemon.ts` still calls `boardData(home)` with no wait.
  - Every pinned line under Read first stands exactly once in `src/board.ts`.
  - No assertion of `board quiet` was dropped or loosened.
  - Calls that face a silent server or no holder still use the default bound.
- The hand over says plainly:
  - The cause: a fixed 500 ms timer raced the reply of a builder in the same busy process.
  - The fix, and the time of `board quiet` before and after.
  - That the same race was closed in `board busy builder` and `board builder home`.
