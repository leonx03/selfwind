# Bug: a flaky suite run fails the task, and the ladder asks the owner what its own lead can answer

## Goal

Plan 0078 had a checkpoint whose `use` command was the suite. One run of that suite went red on `board quiet`, a flaky test in a file that no task of the checkpoint owned. The use step took that single red run as proof against the task. So the task was re-planned, built again on every level of the ladder, and then the checkpoint parked. The park asked the owner "Should the goal, the plan or the proof change?", and the owner could only repeat the recommendation that came with the question. This plan fixes both halves. First, the use step treats a red suite run the way ship and heal already do: when the `use` command is the suite command of the config, a red run counts only when the same command is red again on the same work tree. A run that is green the second time is written to the ledger as a flaky run, the flaky rule may start its bug goal, and the checkpoint goes on. Second, a failure at the top of the ladder after one re-plan no longer goes to the owner at once. The lead gets one more re-plan, and its brief holds the advice that the park used to give the owner as its recommendation. Only a failure after that second re-plan parks. Left alone: the text of the park question, the step deadlines, and the two limits of goals 0089 and 0090 (a budget per run, and failures that repeat).

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0087-bug-after-re-plan`.
- `src/run.ts`:
  - `useStep`, lines 389–400: it runs `cp.use` once, writes one `step` ledger line, and on a red run blames every task of the checkpoint.
  - `replan`, lines 449–497, and the `re-plan` case of `carry`, line 509.
- `src/ship.ts` lines 157–167: the rule this plan copies. The comment there says: a red run is proof only when the same suite on the same work tree is red again.
- `src/moves.ts` lines 38–51: the branch of `nextMove` for failing tasks, with the re-plan and the park.
- `src/replan.ts` lines 8–36: `replanBrief` and its four closing lines.
- `src/failing.ts`: `failingTests(output)` gives the names of the failing tests in a suite output.
- `src/flakygoal.ts`: `flakyGoals(root, now, log)` starts a bug goal for a test that has two counted flaky lines. It never throws.
- `test/run.test.ts` is long. Read lines 1–165 for the helpers, lines 477–515 for the two use tests, and line 1112 for `stepsOf`.
- `test/ship.test.ts` lines 679–688: `flakySuite` and `countingSuite`, two fake suite commands to copy.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - A new test name holds only letters, digits, spaces, commas, colons and hyphens.

Pinned lines:

Criteria of older plans pin the texts below. This plan replaces none of them. Each must still stand exactly once in its file, byte for byte, so add lines next to them and never repeat one of them in a new line.

- `src/run.ts`:
  - `append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) });` (0081)
  - `st.use === 'failed' ? lastUse : undefined` (0080)
  - `if (opts.answered !== undefined && !answerUsed) {` (0005)
  - `const [model, effort] = leads[picked.level];` (0040)
  - `restoreUnowned(work, base, keep);` (0077)
  - Every other line of the file that this plan does not name stays as it is.
- `src/moves.ts`:
  - `if (state.replans === 0) return` (0001)
  - `state.use === 'failed' && state.replans === 0` (0080)
  - `level: t.level + 1 })) };` (0001)
  - `const top = cfg.builder.length - 1;` (0024)
- `src/replan.ts`:
  - `${fence(notes)}` (0001)
  - `if (answered !== undefined) parts.push(` (0005)
  - `if (use !== undefined) parts.push(` (0080)
  - `const data = JSON.stringify(replies.map((r) => ({ at: new Date(r.at).toISOString(), text: r.text })), null, 2);` (0049)

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Run a red suite again in the use step, and record a run that is green the second time as flaky","owns":["src/run.ts","test/run.test.ts"],"waits":[],"why":"","rules":[{"rule":"A checkpoint whose use command is the suite command of the config, red on its first run and green on its second, is done with one builder session and no lead session.","test":"use flaky done: a checkpoint whose use is the suite, red on one run and green on the next, is done with one build and no lead session"},{"rule":"A flaky use run writes a use step line for each of its two runs, the first failed and the second ok, one flaky ledger line with the plan, the where use and the names of the tests that failed in the first run, and the log line of the checkpoint id, the words use flaky and those names.","test":"use flaky ledger: the two runs write a failed and an ok use step line, one flaky line with the plan, the word use and the failing test, and the log line"},{"rule":"A flaky use run of a test that the ledger already holds one counted flaky line for starts one high bug goal for that test.","test":"use flaky goal: a flaky use run of a test that the ledger already holds a flaky line for starts one high bug goal"},{"rule":"A use command that is the suite and is red on both runs fails the use step, writes no flaky line, and gives the lead the output of both runs.","test":"use red twice: a suite use that is red on both runs goes to the lead with the output of both runs and writes no flaky line"},{"rule":"A failing use command that is not the suite command of the config runs once.","test":"use other once: a failing use command that is not the suite runs once before the re-plan"}]},
  {"id":"t2","checkpoint":"c2","title":"Give the lead a second re-plan with the advice of the park before the owner is asked","owns":["src/moves.ts","test/moves.test.ts","src/replan.ts","test/replan.test.ts","src/run.ts","test/run.test.ts"],"waits":[],"why":"","rules":[{"rule":"A failure at the top of the ladder after one re-plan is a re-plan move that names every failing task and carries as its advice the recommendation that the park gives.","test":"second re-plan: a failure at the top after one re-plan is a re-plan whose advice is the recommendation of the park"},{"rule":"A failure at the top of the ladder after two or more re-plans parks with the failing tasks, a question and a recommendation.","test":"re-plan then park: a failure at the top re-plans twice, then parks with a question and a recommendation"},{"rule":"With advice, the last line of the re-plan brief says that the checkpoint failed at the top of the ladder again after a re-plan and that this is the last re-plan before the owner is asked, and holds the advice, also when the brief holds the use output.","test":"advice brief: with advice the last line says the checkpoint failed at the top again after a re-plan, that the owner is asked next, and holds the advice"},{"rule":"Without advice the last line of the re-plan brief is what it was.","test":"re-plan brief gives the plan and the failure to the lead as fenced data"},{"rule":"After an accepted re-plan, a task that fails at the top of the ladder again gets a second lead session whose prompt holds the advice line, and the checkpoint is done when that re-plan works.","test":"second re-plan run: after an accepted re-plan a task that fails at the top again gets a second lead session with the advice in its prompt, and the checkpoint is done when that re-plan works"},{"rule":"A checkpoint that fails at the top of the ladder after two re-plans parks with no third lead session.","test":"use climbs run: after a re-plan a failing use command climbs the builder ladder, gets one more re-plan at the top, and parks after that with no third lead session"}]}
]
```

### t1

Cause: `useStep` in `src/run.ts` runs the use command once and takes one red run as proof. Ship and heal run a red suite again. The use step does not, even when its command is the suite.

Change `useStep` in `src/run.ts`. Keep its first lines as they are, up to and including `if (r.code === 0) { st.use = 'passed'; return; }`. Add after that line:

- `const isSuite`: true when `config.suite` is not `null` and holds the same strings as `cp.use`, in the same order and of the same length.
- `if (isSuite) {` on one line of its own. The criteria `reproduce` and `use-other-once` change that line. Inside it:
  - Run `cp.use` a second time, with the same `cwd`, `env` and `timeoutMs` as the first run. Name the result `again` and its start time `againAt`.
  - Write a second `step` ledger line for that run, with `at: againAt`, `step: 'use'`, `wall_ms: now() - againAt` and `outcome: stepOutcome(again)`. Its text differs from the pinned line of 0081, which must still stand exactly once.
  - `if (again.code === 0) {` on one line of its own. The criterion `use-red-twice` changes that line. Inside it, in this order:
    1. `const names = failingTests(r.output).join('; ');`
    2. `log(`${cp.id} use flaky: ${names}`);`
    3. `append(ledger, { kind: 'flaky', at: now(), plan: planId, where: 'use', tests: names });` on one line of its own. The criterion `use-flaky-ledger` changes it.
    4. `await flakyGoals(root, now(), log);` on one line of its own. The criterion `use-flaky-goal` changes it.
    5. `st.use = 'passed';` and `return;`
- When the second run is red too, the output of the use step is the output of the first run, a line break, and the output of the second run. `lastUse` and the note of each task hold that text. When the command is not the suite, they hold the output of the one run, as today.

Import `failingTests` from `./failing.ts` and `flakyGoals` from `./flakygoal.ts`. `src/flakygoal.ts` imports `src/cmd/start.ts`, which may import `src/run.ts`. That cycle is fine, because none of these modules calls another while it loads.

Add five tests at the end of `test/run.test.ts`, with the exact names from `rules`. Use the helpers of the file: `withRepo`, `planFor`, `fakeStart`, `normal`, `reply`, `runOpts`, `ladderCfg`, `TWO_LEVELS`, `USE_FAILS`, `USE_PASSES` and `stepsOf`.

- The fake suites. Copy `flakySuite(counter)` and `countingSuite(counter)` from `test/ship.test.ts` lines 679–688.
  - `flakySuite` is red on its first run only, and prints `not ok 1 - the flaky one`.
  - `countingSuite` is always red, and prints `run-1`, `run-2` and so on. Its counter file must hold `0` before the first run.
  - The counter file stands in a temp folder of its own, outside the repo and the work tree. Make that folder with `mkdtempSync` before the repo, and remove it in a `finally` with `rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })`.
- A config whose suite is a command `x` is `{ ...ladderCfg(TWO_LEVELS), suite: x }`.
- `use flaky done`:
  - The plan has one checkpoint whose `use` is `flakySuite(counter)`, and the config has that same list as its suite. Every session is `normal`.
  - The result is `{ state: 'done' }`. There is one builder call, one reviewer call and no lead call.
  - On today's main this test fails: the one red run sends the checkpoint to the lead.
- `use flaky ledger`: the same setup, with a `log` that collects its lines.
  - The outcomes of the `use` step lines are `['failed', 'ok']`.
  - The ledger has exactly one `flaky` line. Its `plan` is `p1`, its `where` is `use` and its `tests` is `the flaky one`.
  - The log holds the line `c1 use flaky: the flaky one`.
- `use flaky goal`: the same setup.
  - Before the run, append `{ kind: 'flaky', at: 1, plan: '', where: 'ship', tests: 'the flaky one' }` to the ledger of the repo.
  - After the run, exactly one file in `plans/` of the repo ends with `.goal.txt` and holds `the flaky one`.
  - The `.priority` file of that plan id holds `high`.
  - The ledger has one `flaky-goal` line.
- `use red twice`:
  - `use` and the suite are both `countingSuite(counter)`.
  - The lead replies with the same plan whose `use` is `USE_PASSES`.
  - The result is `{ state: 'done' }`, and there is one lead call.
  - The prompt of that lead, after the heading `## The use command's output`, holds `run-1` and `run-2`.
  - The ledger has no `flaky` line.
  - The outcomes of the `use` step lines are `['failed', 'failed', 'ok']`.
- `use other once`:
  - `use` is `USE_FAILS`, and the suite of the config is `USE_PASSES`.
  - The lead replies with the same plan whose `use` is `USE_PASSES`.
  - The outcomes of the `use` step lines are `['failed', 'ok']`.
  - The ledger has no `flaky` line.

Change no other test of the file.

### t2

Cause: in `src/moves.ts`, a failure at the top of the ladder with `replans` above 0 parks. The owner then gets a question that only the lead can answer, with the lead's own advice as its recommendation.

Change `src/moves.ts`:

- The `re-plan` member of `Move` becomes `{ kind: 're-plan'; tasks: string[]; advice?: string }`.
- In `nextMove`, inside `if (failing.some((t) => t.level >= top)) {`:
  - Keep the pinned line `if (state.replans === 0) return { kind: 're-plan', tasks: ids };` as it is. That move has no `advice` key.
  - After it, put the recommendation text of the park into a constant, `recommendation`. Its text does not change.
  - Then add `if (state.replans === 1) return { kind: 're-plan', tasks: ids, advice: recommendation };` on one line of its own. The criteria `second-replan` and `park-after-two` change that line.
  - The park follows, with the same question as today and that `recommendation`.
- The line for a failed use before any re-plan does not change.

Change `src/replan.ts`:

- `replanBrief` gets a seventh parameter, `advice?: string`.
- Its closing line gets one more branch, after the branch for replies and before the branch for the use output. Start it with `} else if (advice !== undefined) {` on one line. The criterion `advice-brief` changes that line. The branch writes:

```text
Checkpoint <id> failed at the top of the ladder again after a re-plan. This is the last re-plan before the owner is asked. <advice> Reply with the whole corrected plan file.
```

- The section with the use output still stands when `use` is given. Nothing else in the brief changes.

Change `src/run.ts`:

- `replan` gets a sixth parameter, `advice?: string`, and passes it to `replanBrief` as the seventh argument.
- The `re-plan` case of `carry` passes `move.advice` as that sixth argument, on the line that holds the pinned text `st.use === 'failed' ? lastUse : undefined`. The criterion `second-replan-run` changes that line.

Tests in `test/moves.test.ts`:

- New test `second re-plan`. Take three states with the task `a` at level 2 and `replans: 1`: a failed proof with `blamed: ['a']`, a failed use with `blamed: []`, and the task in phase `failed`. For each state, the move deep-equals `{ kind: 're-plan', tasks: ['a'], advice: <text> }`. `<text>` is the `recommendation` of the park that the same state gives with `replans: 2`, and it holds `a`.
- Older tests that change, because the rule changed:
  - `re-plan then park: a failure at the top re-plans once, then parks with a question and a recommendation` gets the name `re-plan then park: a failure at the top re-plans twice, then parks with a question and a recommendation`.
    - With `replans: 0` the move deep-equals `{ kind: 're-plan', tasks: ['a'] }`.
    - With `replans: 1` it is a re-plan with the tasks `['a']` and a non-empty `advice`.
    - With `replans: 2`, and with `replans: 3`, it is a park with the tasks `['a']`, a question that holds `a` and a non-empty recommendation.
  - `use climbs: …` gets the name `use climbs: a failed use after a re-plan steps the failing tasks up one level, re-plans once more at the top, and parks at the top after two re-plans`.
    - Its first assertion, a step-up at level 0 with `replans: 1`, stays.
    - At the top with `replans: 1` the move is a re-plan with the tasks `['a']`.
    - At the top with `replans: 2` it is a park with the tasks `['a']`.
  - `re-plan then park: several failing tasks with one at the top …`: the park assertion uses `replans: 2`. Add that `replans: 1` gives a re-plan with the tasks `['a', 'b', 'c']`.
  - `re-plan then park: the park question names each failing task …`: its state gets `replans: 2`.
- Change no other test of that file unless it fails because of the new rule. If one does, change only the `replans` value it needs, and say so in your reply.

Tests in `test/replan.test.ts`:

- New test `advice brief`, with the fixture `planWith()`.
  - `replanBrief(plan, 'c2', notes, undefined, [], undefined, 'Re-plan t2 with smaller slices.')` ends with two line breaks, then `Checkpoint c2 failed at the top of the ladder again after a re-plan. This is the last re-plan before the owner is asked. Re-plan t2 with smaller slices. Reply with the whole corrected plan file.` and one line break.
  - The same call with the use output `use-out` as its sixth argument holds the heading `## The use command's output` and ends with the same line.
- Every older test of that file stays unchanged.

Tests in `test/run.test.ts`:

- New test `second re-plan run`, with `ONE_CP` and `ONE_LEVEL`.
  - The builder ends with `reply('boom', { ok: false })` on its attempts 0 and 1, and builds as `normal` after that.
  - Each lead call replies with `planFor(ONE_CP)` whose goal line is changed.
  - The result is `{ state: 'done' }`, and there are two lead calls.
  - The prompt of the first lead does not hold `again after a re-plan`.
  - The prompt of the second lead holds `failed at the top of the ladder again after a re-plan` and `Re-plan t1 with smaller slices, or correct the criterion if the proof is wrong.`
- Older tests that change, because the rule changed:
  - `use climbs run: …` gets the name from `rules`.
    - The result is still `parked`, with the tasks `['t1']`.
    - There are two lead calls.
    - The models of the builder calls after the first lead call are `['haiku', 'sonnet', 'haiku', 'sonnet']`.
  - `answer spent: …` gets the name `answer spent: tasks that fail at the top after the re-plan of the answer get one more re-plan and then park`. The result is still `parked`, and there are two lead calls.
  - `own list lead: …` keeps its name. Its lead pairs are `['l0/low', 'l1/xhigh', 'l0/low', 'l1/xhigh']`. Its builder and reviewer pairs stay.
- Change no other test of that file unless it fails because of the new rule. If one does, say so in your reply. The five tests that t1 added stay unchanged.

## Checkpoints

```json
[
  {"id":"c1","title":"A red suite run in the use step counts only when it is red twice","delivers":"A checkpoint whose use command is the suite goes on when a red run is green on the next run. That run is in the ledger as a flaky line with where use, and the flaky rule can start its bug goal. A suite that is red twice fails the use step as before, and every other use command runs once. The loop still carries the demo plan from build to done with no re-plan.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c1-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('done 0001-add')||!out.includes('c1 use')||out.includes('c1 re-plan')){console.error('demo',r.status,out,r.stderr);process.exit(1);}console.log(out);"],"status":"done","commit":"d87ad018c6460d3d45295808b5ebbaaf32a8c73e","evidence":"2026-12-05T21:42:34.846Z: 5 of 5 criteria proved. Tokens 753163, wall clock 358 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"A second failure at the top of the ladder goes to the lead before it goes to the owner","delivers":"A checkpoint whose tasks fail at the top of the ladder after one re-plan gets a second re-plan. The brief of that lead holds the advice that the park used to give the owner. Only a failure after that second re-plan parks. The loop still carries the demo plan from build to done with no re-plan and no park.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c2-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('done 0001-add')||out.includes('c1 re-plan')||out.includes('c1 park')){console.error('demo',r.status,out,r.stderr);process.exit(1);}console.log(out);"],"status":"done","commit":"eb8fa7d6f1cb8790995cf3b2de68eca96ecb4086","evidence":"2026-12-05T21:50:53.906Z: 4 of 4 criteria proved. Tokens 1414971, wall clock 498 s, human touches 0. Levels: t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. c1 has one task, t1. It changes only `useStep` in `src/run.ts`, and adds five tests at the end of `test/run.test.ts`.
2. c2 has one task, t2. It runs after c1 is done, and it owns `src/run.ts` and `test/run.test.ts` in its own checkpoint.
3. No step needs the human.

The use commands. `selfwind run` has no fake adapter, so the CLI cannot show a flaky suite or a second re-plan without real sessions. The tests show both through `runPlan`, with sessions that reply from a list. Each use command runs Selfwind through its real entry point, `bin/selfwind.ts demo --adapter fake`, in a temp folder with a home of its own. It expects exit code 0 and the line `done 0001-add`, with no re-plan in c1 and no re-plan or park in c2. It removes the temp folder, and its child process has a time limit.

Decisions:

- **Which use commands run again.** Only a use command that equals the suite command of the config. The plan check allows that only for a checkpoint whose tasks own nothing but test files. Every other use command runs once, as today.
- **The same rule as ship and heal.** A red run is proof only when the same command is red again on the same work tree. The use step does not look at which file a failing test stands in.
  - A test of another file that the task really broke is red on both runs, and still fails the task.
  - A flaky test gets its ledger line, and after two counted lines its bug goal.
  - A flaky test that is red on both runs still fails the use step. The lead then gets the output of both runs, and after c2 a second re-plan, before the owner is asked.
- **No run on main and no look-up in the ledger.** One more run on the same tree separates a flaky test from a broken one, and heal already guards main.
- **Two re-plans, then the park.** A checkpoint is re-planned at most twice in one run.
  - This is the number the owner chose in goal 0089.
  - The count is the `replans` of today. It also counts the re-plan after an answer or a reply of the owner.
  - The park that follows goes to the owner, with the question and the recommendation of today.
  - Goal 0089 builds the budget per run and counts every self re-plan against that cap. Goal 0090 sends a failure that repeats to the lead at once. This plan builds neither.
- **The advice stands in the brief's own last line**, not in the notes. The notes go to the lead as fenced data, which it is told not to follow.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A checkpoint whose use command is the suite, red on one run and green on the next, is done with one build and no lead session.","test":["node","--test","--test-name-pattern","use flaky done","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Make the check that the use command is the suite always false, so a red suite run is never run again.","find":"if (isSuite) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-05T21:41:55.092Z test 1755 ms, changed run exit 1"},
  {"id":"use-flaky-ledger","task":"t1","claim":"A flaky use run writes one flaky ledger line with the plan, the where use and the failing test names.","test":["node","--test","--test-name-pattern","use flaky ledger","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the append of the flaky line in the use step.","find":"append(ledger, { kind: 'flaky', at: now(), plan: planId, where: 'use', tests: names });","replace":"void names;"},"status":"passed","evidence":"2026-12-05T21:41:58.723Z test 1895 ms, changed run exit 1"},
  {"id":"use-flaky-goal","task":"t1","claim":"A flaky use run of a test that the ledger already holds a flaky line for starts one high bug goal.","test":["node","--test","--test-name-pattern","use flaky goal","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the flakyGoals call in the use step.","find":"await flakyGoals(root, now(), log);","replace":"void root;"},"status":"passed","evidence":"2026-12-05T21:42:02.353Z test 1901 ms, changed run exit 1"},
  {"id":"use-red-twice","task":"t1","claim":"A suite use that is red on both runs fails the use step and goes to the lead with the output of both runs.","test":["node","--test","--test-name-pattern","use red twice","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Count the use step as passed after the second run, whatever its exit code.","find":"if (again.code === 0) {","replace":"if (true) {"},"status":"passed","evidence":"2026-12-05T21:42:07.265Z test 3063 ms, changed run exit 1"},
  {"id":"use-other-once","task":"t1","claim":"A failing use command that is not the suite runs once.","test":["node","--test","--test-name-pattern","use other once","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Run every failing use command again, also one that is not the suite.","find":"if (isSuite) {","replace":"if (true) {"},"status":"passed","evidence":"2026-12-05T21:42:13.181Z test 2864 ms, changed run exit 1"},
  {"id":"second-replan","task":"t2","claim":"A failure at the top of the ladder after one re-plan is a re-plan with the advice of the park.","test":["node","--test","--test-name-pattern","second re-plan: a failure","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Make the line of the second re-plan never match, so a failure at the top after one re-plan parks.","find":"if (state.replans === 1) return { kind: 're-plan', tasks: ids, advice: recommendation };","replace":"if (state.replans === 9) return { kind: 're-plan', tasks: ids, advice: recommendation };"},"status":"passed","evidence":"2026-12-05T21:50:25.898Z test 119 ms, changed run exit 1"},
  {"id":"park-after-two","task":"t2","claim":"A failure at the top of the ladder after two re-plans parks.","test":["node","--test","--test-name-pattern","re-plan then park: a failure at the top re-plans twice","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Make the line of the second re-plan match after two re-plans as well, so the checkpoint never parks.","find":"if (state.replans === 1) return { kind: 're-plan', tasks: ids, advice: recommendation };","replace":"if (state.replans >= 1) return { kind: 're-plan', tasks: ids, advice: recommendation };"},"status":"passed","evidence":"2026-12-05T21:50:26.138Z test 116 ms, changed run exit 1"},
  {"id":"advice-brief","task":"t2","claim":"With advice, the last line of the re-plan brief says the checkpoint failed again after a re-plan and holds the advice.","test":["node","--test","--test-name-pattern","advice brief","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Never take the advice branch, so the brief ends with one of its older lines.","find":"} else if (advice !== undefined) {","replace":"} else if (advice !== undefined && false) {"},"status":"passed","evidence":"2026-12-05T21:50:26.401Z test 128 ms, changed run exit 1"},
  {"id":"second-replan-run","task":"t2","claim":"The lead of the second re-plan gets the advice line in its prompt.","test":["node","--test","--test-name-pattern","second re-plan run","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Pass undefined instead of the advice of the move from the re-plan case of carry to replan.","find":"move.advice)) ?? 'continue';","replace":"undefined)) ?? 'continue';"},"status":"passed","evidence":"2026-12-05T21:50:31.935Z test 2695 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does each pinned text under Read first still stand exactly once in its file?
- Does `useStep` run the use command a second time only when it equals the suite command of the config, with the same `cwd`, `env` and time limit as the first run?
- Does a flaky use run write its two step lines, its flaky line and its log line, and call the flaky rule, before the step counts as passed?
- Does a suite that is red twice still fail the use step, with the output of both runs in the note and in the brief of the lead?
- Does `nextMove` re-plan with advice only at the top of the ladder with exactly one re-plan behind it, and park from two re-plans on?
- Does the move with `replans: 0` still have no `advice` key?
- Do the older tests that changed assert the new rule and nothing weaker, and is every other older test unchanged?
- Do the new tests leave no temp folder behind?
- Did anything change outside the owned files, and does `npm test` pass?

The hand over says plainly:

- A use command that is the suite now runs a second time when it is red. A run that is green the second time is a `flaky` ledger line with `where` `use`, and it can start a flaky bug goal.
- A checkpoint is now re-planned up to twice in one run before it parks. The second lead is told that the owner is asked next, and gets the advice that the park gives as its recommendation.
- The park question and its recommendation did not change. Goal 0089 writes a better park question and counts every self re-plan against its cap. Goal 0090 sends a failure that repeats to the lead at once.
- What the two use commands printed.
