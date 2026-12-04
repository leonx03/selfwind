# Flaky twice becomes a bug goal

## Goal

Today `ship` and `heal` write a `flaky` line to `.selfwind/ledger.jsonl` when the suite is red once and then green on the second run. Nothing reads those lines. After this change, each time `ship` or `heal` writes a flaky line, Selfwind counts the flaky lines for each test name. A flaky line can name several tests, split by `; `, and an empty name is never counted. When a test name reaches two, Selfwind starts one bug goal for that test through `startGoal`, the same function `selfwind start` uses. The goal ends with `Priority: high.`, so it gets a `high` priority file and the queue takes it before features. The goal names the test and its file, and gives the plan, time and place of each flaky line that counted. It says the fix is to make the test wait on the event it needs, or to delete it when it holds nothing the rest of the suite does not. Selfwind writes a `flaky-goal` line to the ledger for each goal it starts. While that goal is open (its goal file or plan file exists and the ledger has no `shipped` line for its plan), more flaky lines for the same test start no second goal. Settled open point: only lines written after the last bug goal Selfwind started for that test count toward the two, and once that goal has shipped, only lines after its ship count. One flaky line therefore starts nothing, and neither does a line that came while the goal was open. Left alone: a suite still counts as red only when it is red twice, and the other parts of GitHub issue 83 (a revert, a stuck plan, a repeated limit). This builds on plan 0062.

## Read first

- `src/ledger.ts`: the `Flaky` line, `SCHEMA`, `valid`, `append`, `read`.
- `src/ship.ts:148-155` and `src/heal.ts:154-158`: where the flaky line is written today. Heal writes `tests: ''` when the red run names no test.
- `src/cmd/start.ts`: `startGoal` and `planIdFor`. The goal text decides the slug, which `slugOf` cuts at the first `: ` or `. `. `startGoal` throws when `plans` is a file, because `planIdFor` reads it as a directory.
- `src/cmd/heal.ts`: the `selfwind heal` command. It reads `selfwind.config.json` in the working directory and prints `green <main>` on a green or flaky main.
- `src/priority.ts`: `isHighGoal`, which needs `Bug: ` at the start and the sentence `Priority: high.`.
- `src/align.ts`: `goalFile`.
- `test/ship.test.ts:679-726` and `test/heal.test.ts:607-679`: the flaky suites (`FLAKY_NAMED` prints `not ok 1 - the flaky one`) and repos the existing tests set up. `test/add.test.ts:87` shows how a test runs `bin/selfwind.ts` as a child process.

Pinned lines:

- `src/ledger.ts` `&& kind !== 'released') return false;` is pinned by `ledger-released-line` of plan `0006-cut-off-ship`. Task t1 adds the new kind to that line before the pinned text and leaves that text whole, so the criterion still holds and no rule is replaced.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Count flaky lines per test and start one high priority bug goal at two","owns":["src/ledger.ts","src/flakygoal.ts","test/flakygoal.test.ts"],"waits":[],"why":"The rule lives in one module that reads the ledger, so ship and heal only call it."},
  {"id":"t2","checkpoint":"c1","title":"Ship and heal call the rule right after they write a flaky line","owns":["src/ship.ts","src/heal.ts","test/ship.test.ts","test/heal.test.ts"],"waits":["t1"],"why":"Ship and heal call flakyGoals, which t1 writes."}
]
```

### t1

`src/ledger.ts`:
- Add `export interface FlakyGoal { kind: 'flaky-goal'; at: number; plan: string; test: string }` and add it to `Entry`.
- Add `'flaky-goal': { at: 'num', plan: 'str', test: 'str' }` to `SCHEMA`.
- In the kind check of `valid`, add `&& kind !== 'flaky-goal'` before `&& kind !== 'released') return false;`. That pinned text must stay exactly as it is.

`src/flakygoal.ts`, new: `export async function flakyGoals(root: string, now: number, log: (line: string) => void): Promise<string[]>`. It returns the ids of the plans it started and never throws. Wrap the whole body in one `try`. On any error it logs `flaky goal failed: <message>` and returns the ids it has started so far.

- Read the ledger with `read(ledgerFile(root))`. Each `flaky` line names the tests in `tests.split('; ')`. Drop empty names.
- For each test name, find the newest `flaky-goal` line with `test` equal to that name.
  - That goal is **open** when `plans/<plan>.goal.txt` or `plans/<plan>.md` exists and the ledger has no `shipped` line for `<plan>`. When it is open, skip this test.
  - The cut is 0 when there is no such goal line. Otherwise it is that goal line's `at`, or the `at` of the newest `shipped` line of its plan when that is later.
- The lines that count are the flaky lines naming the test with `at > cut` (strictly greater). Start a goal when there are 2 or more.
- To start a goal, call `startGoal({ root, goal })` from `./cmd/start.ts`. That import makes a cycle (`cmd/start` → `cmd/ship` → `ship` → `flakygoal`). The cycle is safe only because nothing calls across it at module top level. Then `append` `{ kind: 'flaky-goal', at: now, plan, test }`, log `flaky goal <plan>: <test>`, and add the plan id to the list it returns.
- The goal text, one item per line:
  - `Bug: flaky test <name>. The ledger recorded it as flaky <n> times: red on one run of the suite and green on the next.`
  - `Test: <name>`
  - `File: <files>`. Find them with `git grep -l -F -e <name>` in `root`, using `git` from `src/tree.ts`. Keep only paths that are not under `plans/` and do not end in `.md`, joined with `, `. Write `not found in the tracked files` when none are left or git fails.
  - `Flaky lines:`, then one line per counted flaky line: `- <ISO time of at>, <where>, plan <plan or "none">`.
  - `The fix: make the test wait on the event it needs instead of a fixed time or a race, or delete the test when it holds nothing the rest of the suite does not.`
  - `Priority: high.` as the last line.
- Handle the tests in the order they first appear in the ledger, so one call can start goals for several tests.

`test/flakygoal.test.ts`: each test uses a fresh temporary git repo with a committed `test/x.test.ts` that holds the test name `the flaky one`, and writes the ledger lines with `append`. Each test name starts with the words given here, followed by `: ` and a short description:

- `flaky goal two`: two flaky lines for `the flaky one` at 100 and 200. `flakyGoals` returns exactly one plan id. Exactly one `plans/*.goal.txt` exists. It starts with `Bug: flaky test the flaky one.`, holds `Test: the flaky one`, `File: test/x.test.ts`, the ISO times of 100 and 200, and ends with `Priority: high.`. The priority file of that plan holds `high`.
- `flaky goal one`: one flaky line starts no goal file, returns `[]` and writes no `flaky-goal` line.
- `flaky goal open`: two flaky lines, then a call that starts a goal, then a third flaky line and a second call. The second call returns `[]` and the ledger holds one `flaky-goal` line.
- `flaky goal since`: flaky lines at 100 and 200, a `flaky-goal` line at 300 for plan `0001-x` (no files for that plan), a `shipped` line for `0001-x` at 500, then flaky lines at 400 and 600. The call returns `[]`, because the line at 400 came before the ship and only the line at 600 counts.
- `flaky goal cut`: a `flaky-goal` line at 300 for plan `0001-x`, a `shipped` line for it at 500, and flaky lines at 500 and 600. The call returns `[]`, because a line whose `at` equals the cut does not count.
- `flaky goal split`: flaky lines with tests `the flaky one; other one` and `the flaky one`. The call starts one goal, for `the flaky one`, and no `flaky-goal` line names `other one`.
- `flaky goal empty`: two flaky lines with tests `''`. The call returns `[]` and writes no goal file.
- `flaky goal order`: flaky lines for `zeta test`, then `alpha test`, then `zeta test`, then `alpha test`. The call returns two ids, and the first is the goal whose `Test:` line is `zeta test`.
- `flaky goal error`: two flaky lines, and `plans` is a file in the repo, so `startGoal` throws. The call resolves to `[]`, one log line starts with `flaky goal failed: `, and the ledger has no `flaky-goal` line.
- `flaky goal file`: `the flaky one` is also committed in `plans/old.md` and in `notes.md`. The goal's `File:` line is exactly `File: test/x.test.ts`.
- `flaky goal nofile`: two flaky lines for `nowhere test`, which no tracked file holds. The goal's `File:` line is exactly `File: not found in the tracked files`.
- `flaky goal fix`: the goal text holds the line that starts `The fix: make the test wait on the event it needs`.
- `flaky goal log`: the log holds `flaky goal <plan>: the flaky one`, where `<plan>` is the id the call returned.
- `flaky goal line`: `append` a `flaky-goal` line, and `read` gives it back with its `at`, `plan` and `test`.

### t2

- `src/ship.ts`: right after the line that appends the `flaky` line, add `await flakyGoals(root, now(), log);`.
- `src/heal.ts`: right after the line that appends the `flaky` line, add `await flakyGoals(root, now(), log);`, before `return { state: 'green', main };`.
- Do not change the existing flaky lines or the existing tests. One flaky line still logs nothing more, so the `deepEqual` on the heal log lines keeps passing.
- `test/ship.test.ts`: test `flaky goal ship: ...`. Before the ship, `append` one `flaky` line `{ kind: 'flaky', at: 1, plan: '', where: 'ship', tests: 'the flaky one' }` to the ledger of the repo. Then run a ship with `flakySuite`. Check that exactly one `plans/*.goal.txt` naming `the flaky one` exists, that its priority file holds `high`, and that the ledger has one `flaky-goal` line.
- `test/heal.test.ts`: test `flaky goal heal: ...`, which goes through the real `selfwind heal` command. Set up as in the test `flaky: a main suite red once then green is not reverted`: `makeRepo()`, `ship(repo)`, a counter from `outFile()` and a script from `scriptFile(FLAKY_NAMED)`. Write `selfwind.config.json` in the repo root with the suite `[process.execPath, script, counter]` (and any other field `cfg` sets that the config needs). `append` one `flaky` line `{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }` to the ledger of the repo. Then run `bin/selfwind.ts heal` with `spawnSync(process.execPath, [CLI, 'heal'], { cwd: root, encoding: 'utf8' })`, as `test/add.test.ts` does. Check that the exit code is 0, that stdout holds `green ` and a line `flaky goal <plan>: the flaky one`, that exactly one `plans/*.goal.txt` naming `the flaky one` exists, that its priority file holds `high`, and that the ledger has one `flaky-goal` line. Clean up the repo, the counter and the script in `finally`.

## Checkpoints

```json
[
  {"id":"c1","title":"A test flaky twice starts one high priority bug goal","delivers":"After ship or heal writes a flaky line, a test name with two flaky lines that count gets exactly one high priority bug goal that names the test, its file and its lines. One line starts nothing, and an open goal blocks a second one. The use command runs the real selfwind heal command (bin/selfwind.ts) on a throwaway repo whose suite is flaky and whose ledger already holds one flaky line, and that run starts the goal.","use":["node","--test","--test-name-pattern","flaky goal heal","test/heal.test.ts"],"status":"done","commit":"d494f10df39e439751977f2832b6b99b3e3536ab","evidence":"2026-12-04T20:19:44.675Z: 16 of 16 criteria proved. Tokens 2087112, wall clock 798 s, human touches 0. Levels: t1 haiku/high, t2 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. `selfwind add` checks this plan. The driver builds t1, then t2 (t2 waits for t1), each in its own scratch worktree. It promotes the files each task owns, proves the criteria, has a reviewer read the diff, runs the `use` command and commits c1.
2. The `use` command runs `selfwind heal` through `bin/selfwind.ts` as a child process in a throwaway repo. Running heal on this repo itself would run the whole suite on main and revert a ship when main is red twice, so a throwaway repo with a flaky suite is the safe way through the real entry point.
3. The ship runs `npm test` on the branch, the full suite, which must pass.

## The proof

```json
[
  {"id":"flaky-goal-two","task":"t1","claim":"Two flaky lines for one test name start exactly one bug goal with priority high that names the test, its file and both lines, and flakyGoals returns its plan id.","test":["node","--test","--test-name-pattern","flaky goal two","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Start a goal only at three counted lines instead of two.","find":"if (counted.length < COUNT_TO_START) continue;","replace":"if (counted.length < COUNT_TO_START + 1) continue;"},"status":"passed","evidence":"2026-12-04T20:19:17.441Z test 391 ms, changed run exit 1"},
  {"id":"flaky-goal-one","task":"t1","claim":"One flaky line for a test name starts no goal.","test":["node","--test","--test-name-pattern","flaky goal one","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Start a goal at one counted line instead of two.","find":"const COUNT_TO_START = 2;","replace":"const COUNT_TO_START = 1;"},"status":"passed","evidence":"2026-12-04T20:19:18.256Z test 436 ms, changed run exit 1"},
  {"id":"flaky-goal-open","task":"t1","claim":"A third flaky line for a test whose goal is still open starts no second goal.","test":["node","--test","--test-name-pattern","flaky goal open","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Treat every earlier goal as closed, so the open check never skips the test.","find":"if (shippedAt === null && planOpen) continue;","replace":"if (false) continue;"},"status":"passed","evidence":"2026-12-04T20:19:19.566Z test 673 ms, changed run exit 1"},
  {"id":"flaky-goal-since","task":"t1","claim":"When a test's goal shipped after its goal line, a flaky line between the goal line and the ship does not count, so it and one line after the ship start nothing.","test":["node","--test","--test-name-pattern","flaky goal since","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Use the goal line's at as the cut even when a shipped line of its plan is later.","find":"cut = shippedAt === null ? goal.at : Math.max(goal.at, shippedAt);","replace":"cut = goal.at;"},"status":"passed","evidence":"2026-12-04T20:19:20.395Z test 435 ms, changed run exit 1"},
  {"id":"flaky-goal-cut","task":"t1","claim":"A flaky line whose at equals the cut does not count.","test":["node","--test","--test-name-pattern","flaky goal cut","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Count lines with at >= cut instead of at > cut.","find":"f.at > cut","replace":"f.at >= cut"},"status":"passed","evidence":"2026-12-04T20:19:21.197Z test 337 ms, changed run exit 1"},
  {"id":"flaky-goal-split","task":"t1","claim":"A flaky line that names two tests split by '; ' counts for each of them on its own.","test":["node","--test","--test-name-pattern","flaky goal split","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Take the whole tests string as one name instead of splitting it on '; '.","find":"f.tests.split('; ').includes(test))","replace":"f.tests === test)"},"status":"passed","evidence":"2026-12-04T20:19:21.916Z test 374 ms, changed run exit 1"},
  {"id":"flaky-goal-empty","task":"t1","claim":"Flaky lines with an empty test name never start a goal.","test":["node","--test","--test-name-pattern","flaky goal empty","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Keep empty names instead of dropping them after the split.","find":"if (name !== '' && !names.includes(name)) names.push(name);","replace":"if (!names.includes(name)) names.push(name);"},"status":"passed","evidence":"2026-12-04T20:19:22.777Z test 436 ms, changed run exit 1"},
  {"id":"flaky-goal-order","task":"t1","claim":"One call starts goals for several tests in the order the tests first appear in the ledger.","test":["node","--test","--test-name-pattern","flaky goal order","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Sort the test names alphabetically before handling them.","find":"for (const test of names) {","replace":"for (const test of [...names].sort()) {"},"status":"passed","evidence":"2026-12-04T20:19:23.730Z test 510 ms, changed run exit 1"},
  {"id":"flaky-goal-error","task":"t1","claim":"When starting a goal throws, flakyGoals does not throw, logs 'flaky goal failed: ' with the message and returns the plans started so far.","test":["node","--test","--test-name-pattern","flaky goal error","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Rethrow the error in the catch instead of logging it.","find":"log(`flaky goal failed: ${(e as Error).message}`);","replace":"throw e;"},"status":"passed","evidence":"2026-12-04T20:19:24.680Z test 371 ms, changed run exit 1"},
  {"id":"flaky-goal-file","task":"t1","claim":"The File line names only tracked paths that are not under plans/ and do not end in .md.","test":["node","--test","--test-name-pattern","flaky goal file","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Keep every path git grep finds, without the plans/ and .md filter.","find":".filter((p) => p !== '' && !p.startsWith('plans/') && !p.endsWith('.md'));","replace":".filter((p) => p !== '');"},"status":"passed","evidence":"2026-12-04T20:19:25.722Z test 469 ms, changed run exit 1"},
  {"id":"flaky-goal-nofile","task":"t1","claim":"When no tracked file holds the test name, the File line says 'not found in the tracked files'.","test":["node","--test","--test-name-pattern","flaky goal nofile","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Write an empty file list instead of the fallback text.","find":"return keep.length === 0 ? NOT_FOUND : keep.join(', ');","replace":"return keep.join(', ');"},"status":"passed","evidence":"2026-12-04T20:19:26.792Z test 494 ms, changed run exit 1"},
  {"id":"flaky-goal-fix","task":"t1","claim":"The goal text says the fix is to make the test wait on the event it needs or to delete it.","test":["node","--test","--test-name-pattern","flaky goal fix","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Leave the fix line out of the goal text.","find":"FIX,","replace":"'Done.',"},"status":"passed","evidence":"2026-12-04T20:19:27.644Z test 379 ms, changed run exit 1"},
  {"id":"flaky-goal-log","task":"t1","claim":"Each goal started is logged as 'flaky goal <plan>: <test>'.","test":["node","--test","--test-name-pattern","flaky goal log","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Leave out the log call after a goal starts.","find":"log(`flaky goal ${plan}: ${test}`);","replace":"void 0;"},"status":"passed","evidence":"2026-12-04T20:19:28.410Z test 372 ms, changed run exit 1"},
  {"id":"flaky-goal-line","task":"t1","claim":"The ledger accepts a flaky-goal line with its time, plan and test.","test":["node","--test","--test-name-pattern","flaky goal line","test/flakygoal.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Refuse the flaky-goal kind in valid.","find":"&& kind !== 'flaky-goal'","replace":"&& kind !== 'flaky'"},"status":"passed","evidence":"2026-12-04T20:19:29.205Z test 451 ms, changed run exit 1"},
  {"id":"flaky-goal-ship","task":"t2","claim":"A ship whose suite is flaky, for a test the ledger already holds one flaky line for, starts one high priority bug goal for that test.","test":["node","--test","--test-name-pattern","flaky goal ship","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Leave out the call to flakyGoals after the flaky line.","find":"await flakyGoals(root, now(), log);","replace":"void 0;"},"status":"passed","evidence":"2026-12-04T20:19:31.473Z test 1184 ms, changed run exit 1"},
  {"id":"flaky-goal-heal","task":"t2","claim":"The selfwind heal command on a main whose suite is flaky, for a test the ledger already holds one flaky line for, starts one high priority bug goal for that test.","test":["node","--test","--test-name-pattern","flaky goal heal","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Leave out the call to flakyGoals after the flaky line.","find":"await flakyGoals(root, now(), log);","replace":"void 0;"},"status":"passed","evidence":"2026-12-04T20:19:34.393Z test 1465 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the records of c1 and the diff, and checks these points:

- Each test really tests its claim, and each mutation changes behaviour.
- Nothing changed outside the owned files.
- The pinned text `&& kind !== 'released') return false;` still stands exactly once in `src/ledger.ts`.
- Nothing calls across the import cycle at module top level.
- The goal text starts with `Bug: ` and ends with `Priority: high.`.
- The `flaky goal heal` test runs `bin/selfwind.ts heal` as a child process in a throwaway repo, never in this repo.

Hand over: the plan file, the ledger and git hold the whole state.

Left out on purpose:

- The 11 flaky lines already in the ledger count as soon as this ships, so the next flaky line after the ship may start goals for `board taken` and `board attach entry`. Plan 0062 fixes those tests. A goal for one of them may still come up and is cheap to close.
- Reverts, stuck plans and repeated limits from issue 83 come later.
