# Bug: a red ship suite on a plan's own branch stops the plan, where a builder task could fix it

## Goal

Today the whole suite runs only once per plan, at the ship (`src/ship.ts`, step 4). When it is red twice, `ship` returns `red`. `shipIt` in `src/cmd/start.ts` then gets a non-zero code with no question, and `carry` returns `stopped`. The queue turns that into a `stopped` question for the owner. So a plan whose branch breaks one existing test costs a human touch, even when the fix is one line. On 2026-12-04 this happened twice: plan 0055 broke the README test, and plan 0064's Replaced entry named a short id. After this change, a red ship suite that is not flaky becomes one builder task in the plan's worktree. Its brief holds the failing test names and the suite output. The task climbs the builder ladder one session per level. The whole suite proves each attempt, and a green attempt is committed on the plan's branch, after which the ship runs again. The plan stops, with the same suite-red stop question the queue writes today, only when the task has failed on the top level of the ladder. `npm test` passes with tests for all three cases: the builder task instead of a stop, the ship after a green fix, and the stop after a failed fix.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies. Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`. A test that needs files makes a fresh directory under `os.tmpdir()` and removes it.
- `src/cmd/start.ts`: `shipIt` (the change goes here), `Resolved`, `CarryResult`. `shipIt` learns what the ship did only from the lines `shipPlan` passes to `out`.
- `src/cmd/ship.ts`: `shipSteps` logs the line `red <plan id>: the suite fails on selfwind/<plan id>` and then, as the next `out` call, the whole suite output of both red runs as one string.
- `src/ship.ts` step 4: a suite that is red once and green on the second run is flaky and goes on to the merge. Only red twice gives `red`. This file does not change.
- `src/run.ts`: `skillBody`, the `Start` type, and `record` and `startTasks`, which show how a builder session is started, written to the ledger as a `session` line, and handled on a limit (`limitLine`, pick again). Line 260 shows how a staged diff is scanned: `stage` returns the diff, and `scanDiff(diff)` findings read as `<file>:<line> <shape>`.
- `src/learn.ts`: `ask` and `outcomeOf`, the pattern for one session that sleeps while no seat is free, writes its `session` line and its limit line, and picks again after a limit. Each of these files keeps its own private `outcomeOf`.
- `src/tree.ts`: `ensureWork`, `resetWork`, `stage`, `commit`, `git`. `src/scan.ts`: `scanDiff`. `src/failing.ts`: `failingTests`. `src/brief.ts`: `fence`. `src/env.ts`: `cleanEnv`. `src/proof.ts`: `run`. `src/config.ts`: `modelsOf`, and `protected` and `deadlines` in `Config`. `src/seats.ts`: `pickModel`, `limitLine`, `readingFields`. `src/ledger.ts`: `append`, `read`, `ledgerFile`.
- `src/promote.ts`, `isProtected`: a path is protected when its lower-cased form starts with the lower-cased form of an entry.
- `src/stop.ts`, `describeStop`: the queue builds the stop question from the output after the last red line in the log. Nothing the fix logs may hold suite output, or the stop's `tests` would change.
- `test/start.test.ts`: `harness`, `settings`, `depsOf`, `startAndCarry`, `planOne`, `TWO_SEATS`, `TWO_LEVELS`, and the tests `stopped: a red suite stops the line and writes no questions`, `approval kept: …`, and `a limited lead on one seat sleeps until its reset and asks again` (the pattern for a clock and a sleep that records). The first two must still pass.
- `test/queue.test.ts`: `harness` throws when one task is built twice; the tests `stop written: …`, `stop fields: …` and the two `stop log: …` tests run a red suite.

Pinned lines. No line below may change, and each must stand exactly once in `src/cmd/start.ts`. This plan replaces no older criterion:
- `const approved = given.map((a) => a.gate);` (0009)
- `const spent = seen.shipped ? given.map((a) => a.id) : [];` (0009)
- `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));` (0009)
- `return { state: 'requeued' };` (0041)
- `keepGoal(root, planId);` (0041)
- `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);` (0001)
- `if (openQuestions(readQuestions(root, planId)).length > 0) return parkedState(root, planId, d.log);` and `if (waiting.length > 0) return parkedState(root, planId, d.log);` (0027)
- Outside `shipIt` and the import lines, no line of `src/cmd/start.ts` changes. Plans 0012, 0016, 0024, 0030, 0038, 0039, 0040, 0048, 0049, 0050 and 0067 pin lines there.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A red ship suite becomes one builder task in the plan's worktree, and the plan stops only after that task fails on the top level","owns":["src/shipfix.ts","src/cmd/start.ts","test/start.test.ts","test/queue.test.ts"],"waits":[],"why":"The bug is that shipIt stops on a red ship; the fix task, its wiring into shipIt and the tests that prove both are one change.","rules":[{"rule":"A red ship suite in carry starts one fix builder session in the plan's worktree, whose brief holds the failing test names and the suite output, and once that fix makes the suite green it is committed, `ship fix <plan>: green` is logged, the plan ships and no question is written.","test":"ship fix green: a plan whose branch breaks an existing test gets one builder task at the ship and ships once the suite is green"},{"rule":"A fix that leaves the suite red is tried once on each level of the builder ladder, in order, and after the top level the fix logs `ship fix <plan>: failed on every level` and carry returns stopped with main, the branch and the worktree as they were.","test":"ship fix fails: a fix that leaves the suite red climbs the builder ladder and the plan stops after the top level"},{"rule":"A fix that changes a protected path is not taken, even when it would make the suite green.","test":"ship fix protected: a fix that changes a protected path is not taken"},{"rule":"A fix that changes the plan's own file is not taken, even when it would make the suite green.","test":"ship fix plan file: a fix that changes the plan's own file is not taken"},{"rule":"The brief of a level after a failed level holds the reason of that failure under Last attempt.","test":"ship fix note: the next level's brief holds why the level before failed"},{"rule":"A fix session that does not end ok has its changes reset, and the next level's brief names the outcome it ended with.","test":"ship fix not ok: a fix session that ends with an error is reset and the next level's brief names that outcome"},{"rule":"A green fix whose staged change holds a scan finding is reset and not taken, and the next level's brief names the finding.","test":"ship fix findings: a green fix whose staged change holds a secret-shaped line is not taken"},{"rule":"A limited fix session writes a limit line and runs again on the same level.","test":"ship fix limit: a limited fix session writes a limit line and the same level runs again"},{"rule":"While no seat is free, the fix sleeps until the first seat frees and then starts its session.","test":"ship fix wait: while no seat is free the fix sleeps until a seat frees and then runs"},{"rule":"After a fix that leaves the suite red, the next level's brief holds `the suite is still red` and the failing test names under Last attempt.","test":"ship fix red note: after a red fix the next level's brief says the suite is still red and names the failing tests"},{"rule":"No line the fix logs holds suite output, and a red attempt logs `ship fix <plan> level <level>: red`.","test":"ship fix quiet log: no line the fix logs holds suite output"},{"rule":"There is at most one fix per shipIt, so a second red ship after a green fix stops the plan without another fix session.","test":"ship fix once: a second red ship after a green fix stops the plan without another fix"},{"rule":"After the fix sessions of a plan fail, the queue writes the suite-red stop question of that plan, naming the suite failure of the ship run.","test":"stop written: a red suite on the branch of a plan becomes its question, and the next plan ships"}]}
]
```

### t1

This task adds the test that fails on the current main and makes the fix. On main, `carry` returns `stopped` at a red ship suite and starts no builder, so `ship fix green` is red.

**`src/shipfix.ts`** (new)

```ts
export const FIX_TASK = 'ship-fix';
export interface FixOpts {
  root: string; planId: string; output: string;
  start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}
export type FixResult = { state: 'fixed'; commit: string } | { state: 'failed' };
export function fixBrief(planId: string, output: string, protectedPaths: string[]): string;
export async function fixSuite(opts: FixOpts): Promise<FixResult>;
```

The file keeps its own private `outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited'`, the same one line as in `src/learn.ts`. It imports nothing from `src/cmd/start.ts`.

`fixBrief` gives this text:
- `# Ship fix brief: <planId>`, followed by these instructions:
  - Every checkpoint of the plan is done, but the whole suite fails twice on the branch `selfwind/<planId>`, so it is not flaky.
  - Make the smallest change that makes the whole suite green again. Fix the cause; do not delete or skip a test to hide it.
  - You work in the plan's worktree. Any file may change except `plans/<planId>.md` and the protected paths, which the brief lists.
  - Commit nothing; reply in one short paragraph with what you changed.
- `## Failing tests`: one `- <name>` line for each name `failingTests(output)` gives, or `- no test named`.
- `## Suite output`: `fence()` of the last 20000 characters of `output`.

`fixSuite`:
1. `work = ensureWork(root, planId)`, `planFile = plans/<planId>.md`, `builders = modelsOf(config, 'builder')`. `fixSuite` runs only after a ship that ran the suite, so it uses `config.suite` as it is.
2. For each `level` from 0 to `builders.length - 1`, in order, make one attempt:
   - Pick a seat with `pickModel(seats, read(ledger), now(), config.window_ms, builders, level)`. While none is free, `sleep(max(0, waitUntil - now()))` and pick again, as `ask` in `src/learn.ts` does.
   - Log `ship fix <planId> level <level>`.
   - Start the session with these values:
     - `prompt`: `${skillBody('builder')}\n\n${fixBrief(...)}`, followed by `\n## Last attempt\n\n${fence(note)}` when an earlier level left a note.
     - `cwd: work`, `role: 'builder'`, `deadlineMs: config.deadlines.build`, and the model and effort of the level `pickModel` returned.
   - Append a `session` line the way `record` in `src/run.ts` does, with `checkpoint: ''`, `task: FIX_TASK` and `outcome: outcomeOf(r)`.
   - On a limit: append `limitLine(seat.name, model, r, now())`, `resetWork(work)`, and run the same level again.
3. After each session that is not limited:
   - **Session not ok**: `resetWork`, note `the fix session ended with <outcomeOf(r)>`, next level.
   - **Changed paths**: read them from `git status --porcelain -z --untracked-files=all` in `work`. A rename counts with both paths.
     - None: note `the fix session changed nothing`, next level.
     - Any path equals `planFile`, or is protected the way `isProtected` in `src/promote.ts` matches `config.protected`: `resetWork`, note `changed a protected path: <path>`, next level.
   - **Suite**: run `config.suite` in `work` with `env: cleanEnv(process.env)` and `timeoutMs: config.deadlines.suite`.
     - Red: note `the suite is still red`, then one `- <name>` line for each name `failingTests` gives, then the last 20000 characters of its output. Then `resetWork`, log `ship fix <planId> level <level>: red`, next level. No log line holds the suite output.
     - Green: `diff = stage(work, changed)`, then `scanDiff(diff)`.
       - Any finding: `resetWork`, note `the fix holds secret-shaped text:` followed by one `<file>:<line> <shape>` line per finding, next level.
       - No finding: `commit(work, 'selfwind: <planId> ship fix')`, log `ship fix <planId>: green`, and return `fixed` with the commit.
4. After the top level: log `ship fix <planId>: failed on every level` and return `failed`.

**`src/cmd/start.ts`**, `shipIt` only:
- `seen` gains `red: null as string | null`. The `out` callback also watches for `red <planId>: the suite fails on selfwind/<planId>`. The string of the next `out` call is that red output, which it keeps as `seen.red`.
- After the first `shipPlan` call, when the code is not 0 and `seen.red` is not null, call `fixSuite({ root, planId, output: seen.red, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log })`.
  - **`fixed`**: call `shipPlan` once more with the same arguments and the same `out`, and use that code from then on.
  - **`failed`**: go on as today, so `carry` returns `{ state: 'stopped' }` and the queue writes its suite-red stop question.
- There is at most one fix per `shipIt`. A second red ship after a green fix goes on as today and stops.
- The first ship call becomes `let code = …`. Every pinned line stays exactly as it is, exactly once.
- `selfwind ship` (`src/cmd/ship.ts`) does not change. It has no seats, so it fixes nothing.

**`test/start.test.ts`**:
- **Fix sessions in the harness.** A fix session is a builder call whose prompt holds `# Ship fix brief`. Its `task` is `''`. Give each new test its own builder function: fix sessions do what the test needs, and other builds use `buildOk`. "Fix calls" below are the builder calls whose prompt holds `# Ship fix brief`. "Last attempt" means the part of a prompt after `## Last attempt`. Each suite below is a `node -e` command in the test's config.
- **`ship fix green: a plan whose branch breaks an existing test gets one builder task at the ship and ships once the suite is green`**:
  - The suite prints `✖ old test breaks (1ms)` and exits 1 when `src/t1.js` exists and `fix.txt` does not; otherwise it exits 0.
  - The fix session writes `fix.txt` in its `cwd`.
  - Assert these:
    - The result is `{ state: 'shipped' }`.
    - There is exactly one fix call. Its `cwd` resolves to `<root>/.selfwind/work/<id>`, and its prompt holds `old test breaks`.
    - The red line comes before `ship fix <id>: green`, which comes before `shipped <id>` in `lines`.
    - `git log --format=%s` on main holds `selfwind: <id> ship fix`.
    - No questions file exists.
    - The ledger has a `session` line with `task` `ship-fix`, `role` `builder` and `outcome` `ok`.
- **`ship fix fails: a fix that leaves the suite red climbs the builder ladder and the plan stops after the top level`**:
  - The suite is always red and prints one `✖` line; the ladder is `TWO_LEVELS`. Each fix writes `half.txt`.
  - Assert these:
    - The result is `{ state: 'stopped' }`.
    - There are two fix calls, on `haiku` and then on `sonnet`.
    - `lines` holds `ship fix <id>: failed on every level`.
    - `subject(root)` is `selfwind: plan <id>`.
    - The branch `selfwind/<id>` has no `ship fix` commit.
    - `git status --porcelain` in the worktree is empty.
- **`ship fix protected: a fix that changes a protected path is not taken`**:
  - The suite is red unless `selfwind.config.json` in its working directory contains `patched`.
  - The level 0 fix appends ` ` + `patched` to `selfwind.config.json`. The level 1 fix changes nothing.
  - Assert that the result is `{ state: 'stopped' }`, that main has no `ship fix` commit, and that the Last attempt of the level 1 prompt holds `changed a protected path: selfwind.config.json`.
- **`ship fix plan file: a fix that changes the plan's own file is not taken`**:
  - The suite is red unless some `.md` file under `plans/` in its working directory contains `patched`.
  - The level 0 fix appends ` ` + `patched` to `plans/<id>.md` in its `cwd`. The level 1 fix changes nothing.
  - Assert that the result is `{ state: 'stopped' }`, that main has no `ship fix` commit, and that `plans/<id>.md` on main does not contain `patched`.
- **`ship fix note: the next level's brief holds why the level before failed`**: the level 0 fix changes nothing. The level 1 prompt holds `## Last attempt`, and its Last attempt holds `the fix session changed nothing`.
- **`ship fix not ok: a fix session that ends with an error is reset and the next level's brief names that outcome`**:
  - The suite is the one from `ship fix green`.
  - The level 0 fix writes `fix.txt` and returns `reply('', { ok: false })`. The level 1 fix changes nothing.
  - Assert that the result is `{ state: 'stopped' }`, that the Last attempt of the level 1 prompt holds `the fix session ended with error`, and that main has no `ship fix` commit. Without the reset, the left-over `fix.txt` would turn the level 1 attempt green.
- **`ship fix findings: a green fix whose staged change holds a secret-shaped line is not taken`**:
  - The suite is the one from `ship fix green`.
  - The level 0 fix writes `fix.txt` with one line that `scanDiff` reports as `aws-access-key-id`. The test builds that line at run time by joining `AKIA` and sixteen upper-case letters, so the test file holds no secret-shaped text. The level 1 fix changes nothing.
  - Assert that the result is `{ state: 'stopped' }`, that the Last attempt of the level 1 prompt holds `fix.txt:1 aws-access-key-id`, and that main has no `ship fix` commit.
- **`ship fix limit: a limited fix session writes a limit line and the same level runs again`**:
  - The suite is the one from `ship fix green`. The seats are `TWO_SEATS`, and `now` is `() => 1000000`.
  - The first fix call changes nothing and returns `reply('', { ok: false, limited: true })`. The next one writes `fix.txt`.
  - Assert that the result is `{ state: 'shipped' }`, that there are two fix calls, both on `haiku`, the first on seat `a` and the second on seat `b`, and that the ledger has a `limit` line for seat `a`.
- **`ship fix wait: while no seat is free the fix sleeps until a seat frees and then runs`**:
  - The suite is the one from `ship fix green`. There is one seat. The clock and the recording sleep are as in `a limited lead on one seat sleeps until its reset and asks again`.
  - The first fix call returns `reply('', { ok: false, limited: true, resetAt: <clock at that call> + 5000 })`. The next one writes `fix.txt`.
  - Assert that the result is `{ state: 'shipped' }`, that the sleeps include `5000`, and that the second fix call is on `haiku`.
- **`ship fix red note: after a red fix the next level's brief says the suite is still red and names the failing tests`**:
  - The suite is the one from `ship fix green`.
  - The level 0 fix writes `half.txt`. The level 1 fix changes nothing.
  - Assert that the Last attempt of the level 1 prompt holds `the suite is still red` and `old test breaks`.
- **`ship fix quiet log: no line the fix logs holds suite output`**:
  - The suite is always red. It prints `✖ old test breaks (1ms)` and a line `suite-marker-output`. Each fix writes `half.txt`.
  - Assert that `lines` holds `ship fix <id> level 0: red`, and that exactly one line of `lines` contains `suite-marker-output`, which is the red output of the ship.
- **`ship fix once: a second red ship after a green fix stops the plan without another fix`**:
  - The suite uses a flag file at an absolute path in a temp folder of the test. It exits 0 only when `fix.txt` exists in its working directory and the flag file does not; that run creates the flag file. Every other run prints `✖ old test breaks (1ms)` and exits 1. So the check inside `fixSuite` is green, and the second ship is red twice.
  - The fix session writes `fix.txt`.
  - Assert that the result is `{ state: 'stopped' }`, that there is exactly one fix call, that the branch `selfwind/<id>` holds the `ship fix` commit, and that main does not.
- **Existing tests.** `stopped: a red suite stops the line and writes no questions` and `approval kept: …` stay as they are and must still pass.

**`test/queue.test.ts`**:
- In `harness`, the built-twice check skips builder calls whose prompt holds `# Ship fix brief`. Fix sessions go to the test's `builder` like any build.
- **`stop written: a red suite on the branch of a plan becomes its question, and the next plan ships`**:
  - Keep its name and its assertions.
  - Add an assertion that at least one fix call of plan `a` was made: a builder call whose prompt holds `# Ship fix brief: a`.
  - Add an assertion that the stop question still names `The suite fails on selfwind/a`.
- **Unchanged tests.** `stop fields: …` and the two `stop log: …` tests stay as they are and must still pass. The fix logs no suite output, so the stop's `tests` are those of the red ship run.

## Checkpoints

```json
[
  {"id":"c1","title":"A red ship suite gets a builder task before it stops the plan","delivers":"When the whole suite is red twice at the ship, carry runs one fix builder task in the plan's worktree up the builder ladder, with the failing tests and their output as its brief. A green fix is committed on the plan's branch and the plan ships. Only after the top level fails does the plan stop with the suite-red question.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-shipfix-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'queue','--one'],{cwd:dir,env:env,encoding:'utf8',timeout:60000});fs.rmSync(dir,{recursive:true,force:true});if(r.status!==0||!r.stdout.includes('nothing to carry')){console.error(r.status,r.stdout,r.stderr);process.exit(1);}console.log(r.stdout.trim());"],"status":"done","commit":"839199e85fac2c8725f37278ec0954daea7594b2","evidence":"2026-12-05T03:06:45.970Z: 3 of 3 criteria proved. Tokens 4745918, wall clock 1546 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint with one task. t1 is the bug fix:
- its reproducing test, `ship fix green`
- the fix task in `src/shipfix.ts`
- its call from `shipIt`

Decisions this plan settles:
- **Where the fix runs.** Only in `carry`, so in the queue and the daemon, which have seats and a session starter. `selfwind ship` by hand stays as it is.
- **Which red counts.** Only the red that `ship` already treats as not flaky: red on both runs. A red run followed by a green one still goes on as flaky and starts no fix.
- **What proves the fix.** The whole suite in the worktree, the same command the ship then runs again. One fix per carry, one session per ladder level.
- **What a fix may touch.** Any file but the plan's own file and `config.protected`. `selfwind.config.json` is in that list, so a fix cannot make the suite green by changing the suite command. Older plan files may change, as plan 0064's fix needed.
- **The question after a failed fix.** It is the suite-red stop question the queue writes today, with its failing tests and advice. No new question kind is needed.

The use command runs the real `bin/selfwind.ts queue --one` in a temp folder that is also its home. That loads `src/cmd/start.ts` and the new `src/shipfix.ts` through the real entry point and shows that the queue still runs. A real fix needs a builder seat that no agent holds. The tests with a fake session prove the fix itself:
- a builder task instead of a stop, and a ship after a green fix
- a stop only after the top level fails
- no fix taken that touches a protected path or the plan's own file, or that holds secret-shaped text

`npm test` must pass after the checkpoint.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A plan whose branch breaks an existing test gets one fix builder task at the ship and ships once the suite is green.","test":["node","--test","--test-name-pattern","ship fix green","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Change the condition in shipIt that calls fixSuite after a red ship to false, so a red suite stops the plan as before.","find":"if (code !== 0 && seen.red !== null) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-05T03:05:39.586Z test 3559 ms, changed run exit 1"},
  {"id":"ship-fix-ladder","task":"t1","claim":"A fix that leaves the suite red is tried on every level of the builder ladder before the plan stops.","test":["node","--test","--test-name-pattern","ship fix fails","test/start.test.ts"],"mutation":{"file":"src/shipfix.ts","intent":"Make the level loop of fixSuite run level 0 only instead of every level of the builder ladder.","find":"for (let level = 0; level < builders.length; level++) {","replace":"for (let level = 0; level < 1; level++) {"},"status":"passed","evidence":"2026-12-05T03:05:45.090Z test 2899 ms, changed run exit 1"},
  {"id":"ship-fix-protected","task":"t1","claim":"A fix that changes a protected path is not taken, even when it turns the suite green.","test":["node","--test","--test-name-pattern","ship fix protected","test/start.test.ts"],"mutation":{"file":"src/shipfix.ts","intent":"Make the protected path check in fixSuite find no path, so a fix that changes a protected path is taken.","find":"const guarded = changed.find((p) => p === planFile || isProtected(p, config.protected));","replace":"const guarded = changed.find((p) => p === planFile);"},"status":"passed","evidence":"2026-12-05T03:05:50.887Z test 2595 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against the task section and checks these points:
- `src/ship.ts`, `src/cmd/ship.ts`, `src/stop.ts` and `src/cmd/queue.ts` are unchanged.
- In `src/cmd/start.ts`, only `shipIt` and the imports changed. Every pinned line in Read first stands exactly once, as it was.
- The fix runs in the plan's worktree, never in the root. It refuses changes to the plan's own file and to `config.protected`. It is proved by the whole suite, and it commits only a green, scan-clean change.
- No line the fix logs holds suite output, so the stop question after a failed fix still names the failing tests of the ship run.
- After a failed fix, the worktree is clean and the branch holds no fix commit.

The driver runs the checkpoint's use command, then `npm test`. The hand-over tells the owner:
- A red ship suite no longer stops a plan at once. One fix builder task works in the plan's worktree with the failing tests and their output, one session per level of the builder ladder. A green fix is committed on the branch as `selfwind: <plan> ship fix`, and the plan ships.
- The plan stops with the suite-red question only when the top level fails.
- A ship run by hand with `selfwind ship` behaves as before.
