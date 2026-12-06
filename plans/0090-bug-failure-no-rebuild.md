# Bug: a failure that no rebuild can fix climbs the whole builder ladder before anyone changes the plan

## Goal

Today every failed step of a checkpoint is handled the same way. A failed use step, proof or review steps the failing tasks up the builder ladder. Only a failure at the top, or the first failed use step of a run, goes to the lead. Some failures cannot change with a rebuild: a use command that prints the usage and exits 2 whatever the code does, a proof that fails on the same criterion, or a review that names the same file or a file no task owns. These still climb rung after rung. Plan 0063 lost 61 minutes on three identical use failures, and plans 0040, 0054 and 0063 spent 265 minutes and 13.4 million tokens on reviews that kept naming a file no task owned. This plan gives each failed step of a checkpoint a fingerprint and writes it into the ledger line of that step:
- for the use step, its exit code and a hash of its output with times and temp paths taken out;
- for the proof, the failing criteria and missed rule tests;
- for the review, the ids and files each reason names.

Before the build of each checkpoint, and again after every re-plan, `runPlan` runs the checkpoint's use command once on the plan branch and keeps its fingerprint. The one exception is a use command that is the suite command. Three kinds of failure send the checkpoint to the lead instead of up the ladder, whatever the level:
- a step that fails with the fingerprint of the last failure of that step in the checkpoint;
- a use step that fails with the fingerprint of its run before the build;
- a review whose verdict lists under a new field `outside` a file that no task of the checkpoint owns.

The lead's brief holds the output or the reasons, plus a section that says what repeated. These re-plans count toward the cap of two re-plans per checkpoint and run that `nextMove` already holds. After the cap, the checkpoint parks with that evidence in its question. A failure with a new fingerprint climbs as today. The open point is settled as advised: the reviewer marks files outside the owned ones in a verdict field, and Selfwind checks that list against the files the checkpoint's tasks own. Left alone: the step deadlines, the order of the ladder, the short-route use check of plan 0079, the steps of the ship, and who answers a park question.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0090-bug-failure-no-rebuild`.
- `src/moves.ts`, the whole file (83 lines):
  - `State` is line 4 and `initialState` lines 18–28.
  - In `nextMove`, the re-plan cap is lines 38–53. A failed use step re-plans while `replans` is 0. A failure at the top re-plans while `replans` is 0 or 1, the second time with advice. From 2 on it parks.
- `src/run.ts`:
  - `detailOf` is lines 109–118. A review move logs `c1 review level <n>`.
  - The start of `runPlan` is lines 120–146.
  - `record` is lines 166–177, `notes` and `addNote` lines 180–184, and `replansBy` and `lastUse` lines 191–194.
  - `proveStep` is lines 319–327 and `proveChecks` lines 329–364. `failed` lists the criteria not passed, and `misses` the rules not held, each with its `test`.
  - `reviewStep` is lines 373–422 and `useStep` lines 424–452. Line 429 is `isSuite`.
  - `stepUp` is lines 484–498.
  - `replan` is lines 501–549. Line 520 calls `replanBrief`.
  - `carry` is lines 552–567.
  - The checkpoint loop starts at line 569. The answered and replies re-plans are lines 589–603, `let step` is line 604, and the budget check comes right after it.
- `src/replan.ts`: `replanBrief`, lines 8–38.
- `src/ledger.ts`:
  - `ReviewFailed` is lines 46–52, `Step` line 103, `SCHEMA` lines 126–152 and `valid` from line 194.
  - The `turns` check of a session line, in plan 0017, is the pattern for an optional field.
- `src/verdict.ts`: `parseVerdict`, lines 25–49. `skills/reviewer/SKILL.md`: the section `## Verdict`. `test/reviewer-skill.test.ts` compares that file line for line with its list `SKILL`.
- `src/proof.ts`: `run(argv, { cwd, env, timeoutMs })` gives `{ code, timedOut, ms, output }`. `src/run.ts` imports it as `runProcess`, and its result type as `Run`.
- `test/run.test.ts`:
  - The helpers are lines 1–165: `withRepo`, `planFor`, `ladderCfg`, `TWO_LEVELS`, `ONE_LEVEL`, `reply`, `verdict`, `normal`, `fakeStart`, `runOpts`, `ONE_CP` and `pins`.
  - `RULED` and `holds` are lines 335–342, and the rules tests lines 344–375.
  - `USE_FAILS` is line 478, the use tests lines 481–516, and the flaky and suite use tests lines 1724–1831, with `countingSuite` at line 1731 and `use red twice` at line 1795.
  - `proof exit`, at line 1436, builds an older plan `p0` whose pinned line makes the proof exit non-zero with every criterion passed.
  - `stepsOf` gives the step lines of the ledger.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - A new test name holds only letters, digits, spaces, commas, colons and hyphens.
  - Some older tests expect a use step, proof or review that fails twice in a row with the same output or reasons to climb the ladder. This plan changes exactly that behaviour. In such a test, change only what the fake prints, so that each failure differs (print `Math.random()`, or name another file in a reason). Keep every assertion, and name the test in your reply.

Pinned lines:

Criteria of older plans pin the texts below. Each must still stand exactly once in its file, byte for byte, and no new line may repeat one of them. Only `run-step-lines` of plan 0081 is replaced, by t1.

- `src/run.ts`:
  - `append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) });`: this is `run-step-lines` of `plans/0081-record-where-time-plan.md`, which t1 replaces.
  - `if (isSuite) {`, `if (again.code === 0) {`, `append(ledger, { kind: 'flaky', at: now(), plan: planId, where: 'use', tests: names });` and `await flakyGoals(root, now(), log);` (0087).
  - `st.use === 'failed' ? lastUse : undefined` (0080) and `move.advice)) ?? 'continue';` (0087).
  - `    if (misses.length > 0) {` (0066) and `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }` (0031).
  - `if (verdict.pass) { st.review = 'passed'; return; }` (0001), `append(ledger, { kind: 'review'` (0004) and `reviewLevel = picked.level;` (0040).
  - `const cp = plan.checkpoints.find((c) => c.status === 'open');` (0001).
  - `if (over !== null) {` and `waited += now() - t;` (0089).
  - `restoreUnowned(work, base, keep);` (0077).
  - `if (opts.answered !== undefined && !answerUsed) {` (0005) and `const [model, effort] = leads[picked.level];` (0040).
- `src/moves.ts`:
  - `if (state.replans === 0) return`, `level: t.level + 1 })) };`, `  if (state.review === 'todo') {`, `deadlineMs: cfg.deadlines.build,` and `tasks: startable.map((t) => ({ id: t.id, level: t.level })),` (0001).
  - `const top = cfg.builder.length - 1;` and `Math.min(cfg.reviewer.length - 1, highest)` (0024).
  - `state.use === 'failed' && state.replans === 0` (0080).
  - `if (state.replans === 1) return { kind: 're-plan', tasks: ids, advice: recommendation };` (0087).
- `src/replan.ts`: `${fence(notes)}` (0001), `if (answered !== undefined) parts.push(` (0005), `if (use !== undefined) parts.push(` (0080) and `} else if (advice !== undefined) {` (0087).
- `src/ledger.ts`:
  - `  if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && STEPS.includes(rec.step as string) && STEP_OUTCOMES.includes(rec.outcome as string);` (0081).
  - `checkpoint: 'str', reasons: 'str' }` (0004).
  - The `turns` line of plan 0017.
- `src/verdict.ts`: `return { pass: false, reasons: [UNREADABLE] };` (0001) and `if (!plain && !withPrinciples) return unreadable();` (0069).
- `skills/reviewer/SKILL.md`:
  - `"verdict"` (0001). No new text may hold it.
  - `A line there that names a rule of the task, or a part the task asks for, is a reason.` (0019).
  - `open a file with your tools only when it is not shown there.` (0020).
  - `` , and a rule that a task's section states and its `rules` do not list. `` (0066).

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Send a use step or proof that fails the same way to the lead, after a run of the use command before the build","owns":["src/run.ts","test/run.test.ts","src/moves.ts","test/moves.test.ts","src/replan.ts","test/replan.test.ts","plans/0081-record-where-time-plan.md"],"waits":["t2"],"why":"It calls usePrint and provePrint from src/fingerprint.ts and writes the fingerprint field that the ledger accepts only after t2.","rules":[{"rule":"After a re-plan, a use step that fails with the fingerprint of its run before the build goes to a lead whose brief holds the use output and what repeated, with no builder session in between.","test":"use repeat run: after a re-plan a use step that fails with the fingerprint of its run before the build goes to the lead with that output and no builder session next"},{"rule":"A use step that fails with the fingerprint of its last failure in the checkpoint goes to the lead instead of stepping up, also when its run before the build differed.","test":"use last repeat run: a use step that fails like its last failure but not like its run before the build goes to the lead instead of a step-up"},{"rule":"A proof that fails with the fingerprint of the last failed proof of the checkpoint goes to the lead instead of stepping up.","test":"prove repeat run: a proof that fails twice in a row on the same criterion goes to the lead after the second failure instead of the third builder pair"},{"rule":"A proof that misses the same rule test as the last failed proof of the checkpoint goes to the lead instead of stepping up.","test":"prove miss repeat run: a proof that misses the same rule test twice in a row goes to the lead after the second failure instead of the third builder pair"},{"rule":"A proof that fails with every criterion passed and the same exit code and output as the last failed proof of the checkpoint goes to the lead instead of stepping up.","test":"prove exit repeat run: a proof that fails twice in a row with no failing criterion and the same exit and output goes to the lead after the second failure instead of the third builder pair"},{"rule":"A use step whose fingerprint differs from its last failure and from its run before the build climbs the ladder as today.","test":"use climbs run: after a re-plan a failing use command climbs the builder ladder, gets one more re-plan at the top, and parks after that with no third lead session"},{"rule":"A checkpoint whose use command is the suite command gets no run before the build, so a red first suite run is still checked for flakiness.","test":"use flaky ledger: the two runs write a failed and an ok use step line, one flaky line with the plan, the word use and the failing test, and the log line"},{"rule":"The use command of a checkpoint runs once before its build and again after each accepted re-plan, and each such run logs use before build with the checkpoint and its fingerprint, or ok.","test":"use before build: the use command runs once before the build of a checkpoint and again after an accepted re-plan, and each run logs its fingerprint"},{"rule":"A failed use step line, each failed use step line of a suite run, and a failed prove step line carry their fingerprint, and an ok step line carries no fingerprint field.","test":"print lines: a failed use step line, both failed lines of a suite use run, and a failed prove step line carry their fingerprint, and an ok step line carries none"},{"rule":"A failure that repeated re-plans at any level while fewer than two re-plans ran, where the same failure without the repeat steps up.","test":"repeat re-plan: a failure that repeated re-plans at the first level with no or one re-plan before it, where the same failure without it steps up"},{"rule":"A failure that repeated after two re-plans parks, with a question that holds what repeated.","test":"repeat park: a failure that repeated after two re-plans parks with a question that holds what repeated"},{"rule":"The re-plan brief holds what repeated, fenced under its heading, and its closing line says that a rebuild does not change the failure.","test":"re-plan brief repeat: the brief holds what repeated in a fence under its heading and ends with the line for a failure that a rebuild does not change"}]},
  {"id":"t2","checkpoint":"c1","title":"Fingerprints of a use run and a proof, and a fingerprint field on step and review lines","owns":["src/fingerprint.ts","test/fingerprint.test.ts","src/ledger.ts","test/ledger.test.ts"],"waits":[],"why":"","rules":[{"rule":"clean takes out ISO times, clock times, durations with a unit, duration_ms values and paths under the temp folder in any case and slash form, and leaves other text as it is.","test":"fingerprint clean: times, durations, duration_ms values and paths under the temp folder in any case are taken out and other text stays"},{"rule":"usePrint gives one print for one exit code and one cleaned output, and another print for another code, a timeout or another output.","test":"fingerprint use: the same exit code and output give one print whatever the times and temp paths, and another code, a timeout or another output give another"},{"rule":"provePrint names the failing criteria and missed rule tests sorted and once each, and with neither it gives the exit code and the hash of the cleaned output.","test":"fingerprint prove: failing criteria and missed rule tests in any order give one print, and with neither the print is the exit code and the output hash"},{"rule":"A step line and a review line may hold a fingerprint string, and a line whose fingerprint is not a string is refused.","test":"fingerprint ledger: a step line and a review line keep a fingerprint string, and a line whose fingerprint is not a string is refused"}]},
  {"id":"t3","checkpoint":"c2","title":"Send a review that repeats, or that needs a file no task owns, to the lead","owns":["src/run.ts","test/run.test.ts","src/verdict.ts","test/verdict.test.ts","src/fingerprint.ts","test/fingerprint.test.ts","skills/reviewer/SKILL.md","test/reviewer-skill.test.ts"],"waits":[],"why":"","rules":[{"rule":"A review that fails with the fingerprint of the failed review before it in the checkpoint goes to the lead instead of stepping up.","test":"review repeat run: a review that fails twice in a row on the same task and file goes to the lead after the second failure instead of a step-up"},{"rule":"A failed review whose verdict lists under outside a file that no task of the checkpoint owns goes to the lead at once, and the lead's brief names that file.","test":"review outside run: a failed review whose verdict names under outside a file no task of the checkpoint owns goes to the lead at once with that file in its brief"},{"rule":"A file under outside that a task of the checkpoint owns does not send the checkpoint to the lead.","test":"review owned outside: a file under outside that a task of the checkpoint owns does not send the checkpoint to the lead"},{"rule":"A failed review whose fingerprint differs from the failed review before it climbs the ladder as today.","test":"review new print climbs: a second failed review that names another file climbs the ladder as today"},{"rule":"A review session that did not end ok, or a verdict that does not read, is never compared, so it climbs as today.","test":"review session repeat: two review sessions in a row that end with an error, or two unreadable verdicts, climb the ladder as today"},{"rule":"A failed review line carries the fingerprint of its reasons.","test":"review print line: a failed review line carries the fingerprint of its reasons"},{"rule":"parseVerdict keeps a list of strings outside with each entry trimmed, gives no outside field without one, and reads a verdict whose outside is not a list of strings as unreadable.","test":"verdict outside: a verdict keeps a list outside with each entry trimmed, gives no outside field without one, and is unreadable when outside is not a list of strings"},{"rule":"reviewPrint gives one print for reasons that name the same ids and files, in any order and wording, and another print when a reason names another file.","test":"fingerprint review: reasons that name the same ids and files give one print in any order and wording, and a reason that names another file gives another"},{"rule":"reviewPrint gives a reason with neither an id at its head nor a file its cleaned text in lower case with each run of white space made one space.","test":"fingerprint review plain: a reason with neither an id nor a file gives its cleaned text in lower case with single spaces"},{"rule":"filesNamed finds paths with an extension, without quotes, closing punctuation and line numbers, and skips web addresses and numbers.","test":"fingerprint files: filesNamed finds paths with an extension without quotes, closing punctuation and line numbers, and skips web addresses and numbers"},{"rule":"The reviewer skill asks each reason to name the files its fix changes by their paths from the repo root, and asks for a field outside that lists the files a fix needs that no task of the checkpoint owns.","test":"reviewer skill: the file is this text, line for line"}]}
]
```

### t1

Cause: `nextMove` sees only whether a step failed and at what level. It cannot tell a failure that a rebuild may fix from one that comes back the same way, so every repeat climbs.

`src/moves.ts`:

- `State` gets `repeat?: string`, the evidence of a failure that repeated. It is optional, so older `State` literals still work. `initialState` leaves it out.
- In `nextMove`, right after `const ids = failing.map((t) => t.id);` and before the use line, add:
  - `if (state.repeat !== undefined) {`. The criterion `reproduce` changes this line.
  - Inside it, `if (state.replans < 2) return { kind: 're-plan', tasks: ids };`. The criterion `repeat-park` changes this line.
  - Then return `{ kind: 'park', tasks: ids, question, recommendation }`.
    - The question is `` `Tasks ${ids.join(', ')} failed the same way again after ${state.replans} re-plans: ${state.repeat} Should the goal, the plan or the proof change?` ``.
    - The recommendation is `` `Change what failed the same way (the use command, a criterion, or which task owns the file that must change) so that a rebuild can fix it, and answer with that change.` ``.
- Do not repeat a pinned text. `state.replans < 2` is not `if (state.replans === 0) return`.

`src/replan.ts`, `replanBrief`:

- It gets a last parameter, `repeat?: string`.
- After the use output section, add `if (repeat !== undefined) parts.push(`## What repeated\n\n${fence(repeat)}`);`. The criterion `brief-repeat` changes this line.
- In the closing chain, add a branch `} else if (repeat !== undefined) {` right after the replies branch and before `} else if (advice !== undefined) {`. It pushes `` `Checkpoint ${checkpointId} failed in a way that a rebuild does not change; what repeated stands above. Change the plan, not only the code: correct the use command, a criterion, or which task owns the file that must change, and reply with the whole corrected plan file.` ``.

`src/run.ts`:

- Add `const suiteUse = (use: string[]): boolean => config.suite !== null && config.suite.length === use.length && config.suite.every((s, i) => s === use[i]);`. Line 429 becomes `const isSuite = suiteUse(cp.use);`. Never write the pinned `if (isSuite) {` a second time.
- Add `const useBefore = new Map<string, string>();` and `const lastFail = new Map<string, string>();`. The key of `lastFail` is `` `${cp.id} ${step}` ``. Both live for the whole run, across step-ups and re-plans.
- Add `const printField = (r: Run): { fingerprint?: string } => (r.code === 0 ? {} : { fingerprint: usePrint(r) });`.
  - The first use step line of `useStep` becomes `append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r), ...printField(r) });`. The criterion `use-print` changes this line.
  - The second line, the suite run again, gets `...printField(again)` the same way.
- In `useStep`, right after `st.use = 'failed';`:
  - `const print = usePrint(r);`, `const key = `${cp.id} use`;`, `const last = lastFail.get(key);` and `lastFail.set(key, print);`.
  - When `useBefore.get(cp.id) === print`, set `st.repeat` to `` `The use command of checkpoint ${cp.id} failed after the build with the fingerprint of its run before the build, ${print}: the build did not change what it does.` ``.
  - Else, when `last === print`, set it to `` `The use step of checkpoint ${cp.id} failed with the fingerprint of its last failure, ${print}.` ``.
- In `proveChecks`, the `last` record becomes `{ r: Run; print: string }`, and starts with `print: ''`.
  - On each of its three failure paths, set `last.print` to `provePrint(<failed criterion ids>, <miss tests>, r.code, r.output)`. The miss tests are `misses.map((m) => m.test)` on the path of missed rules, and `[]` on the other two.
  - Then do the same compare as the use step, with key `` `${cp.id} prove` ``. A match sets `st.repeat` to `` `The proof of checkpoint ${cp.id} failed with the fingerprint of its last failure, ${print}.` ``. The criterion `prove-repeat` changes the line that sets it.
  - The prove step line in `proveStep` gets `...(st.proof === 'passed' || last.print === '' ? {} : { fingerprint: last.print })`.
- `stepUp` sets `st.repeat = undefined`.
- `replan` passes `st.repeat` as the new last argument of `replanBrief`. The `carry` line with `move.advice)) ?? 'continue';` stays as it is.
- In the checkpoint loop, right before `let step: Step = 'continue';`:
  - `if (!suiteUse(cp.use)) {`. The criterion `use-before` changes this line.
  - Inside it, run `runProcess(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.use })`.
  - Set `useBefore` of `cp.id` to `''` on exit code 0, else to `usePrint` of the run.
  - Log `` `use before build ${cp.id}: ${print === '' ? 'ok' : print}` ``. The line must not start with `c1 `: the demo test collects those lines as moves.
  - This run writes no ledger line, so the budget and the step counts see no failed step. A re-plan returns `restart`, so the loop runs it again on the new plan.
- `plans/0081-record-where-time-plan.md`: add a section `## Replaced` at the end of the file, with the line `- run-step-lines, replaced by 0090-bug-failure-no-rebuild: The use step still writes one step line with its plan, checkpoint, start time, wall clock and outcome, and a failed one also carries its fingerprint, as use-print holds.`.

Tests in `test/moves.test.ts`, with the exact names from `rules`:

- `repeat re-plan`: one task at level 0 of a two-pair builder list, phase `promoted`, proof `failed`, review `todo`, use `todo`.
  - With `repeat: 'X'` and `replans` 0, and again with `replans` 1, the move is `{ kind: 're-plan', tasks: ['t1'] }`.
  - Without `repeat` it is a `step-up`.
- `repeat park`: the same with `replans` 2. The move is a `park` whose question holds `X` and `after 2 re-plans`.

Test in `test/replan.test.ts`, `re-plan brief repeat`:

- `replanBrief(plan, 'c1', 'notes', undefined, [], 'OUT', undefined, 'IT REPEATED')` holds `## What repeated\n\n${fence('IT REPEATED')}`.
- It ends with the repeat line.
- With an `advice` as well, the closing line is still the repeat line.

Tests at the end of `test/run.test.ts`, with the exact names from `rules`:

- `use repeat run`:
  - A spec with `USE_FAILS` and `TWO_LEVELS`. `kept1` is `planFor(spec)` with `Test goal.` replaced by `Test goal, re-planned.`, and `kept2` the same with `Test goal, re-planned twice.`.
  - The lead replies `kept1` on its first call, `kept2` on its second, and `no plan here` after that. Every other role is `normal`.
  - The result is `parked`, and its question holds `failed the same way`.
  - The roles in order are exactly builder, reviewer, lead, builder, reviewer, lead, builder, reviewer. Every builder model is `haiku`.
  - The second lead prompt holds `## What repeated`, `run before the build` and `use-out-7`.
  - On today's main the sixth call is a builder on `sonnet`.
- `use last repeat run`: it reaches the branch `last === print` of `useStep`.
  - A counter file in a temp folder, and the use command `[process.execPath, '-e', code, counter]` with `code` `"const fs=require('node:fs');const c=process.argv[1];const n=(fs.existsSync(c)?Number(fs.readFileSync(c,'utf8')):0)+1;fs.writeFileSync(c,String(n));console.log(n%2===1?'before-'+n:'use-same');process.exit(1)"`. Its odd runs are the runs before the build, and each prints another text. Its even runs are the use steps, and each prints `use-same`.
  - `TWO_LEVELS`, `kept1` and `kept2` as in `use repeat run`, the lead replies `kept1`, then `kept2`, then `no plan here`. Every other role is `normal`.
  - The first failed use step re-plans as today. After the re-plan, the second use step fails like the first one, but not like its run before the build.
  - The first six roles are exactly builder, reviewer, lead, builder, reviewer, lead, and the first five builders and reviewers ran on the first pair: every builder model is `haiku`.
  - The second lead prompt holds `## What repeated` and `its last failure`.
  - Without the `last === print` branch, the sixth call is a builder on `sonnet`.
  - Remove the temp folder.
- `prove repeat run`:
  - A ladder of three pairs, `ONE_CP`, a builder that writes `moduleSource(task, 2)` with the test and replies `pins(task)`, and a lead that replies `no plan here`.
  - The builder models before the first lead call are exactly the first two pairs.
  - The first lead prompt holds `## What repeated` and `criterion t1-run`.
  - The result is `parked`.
- `prove miss repeat run`: the path of missed rules.
  - The ladder of three pairs of `prove repeat run`, `RULED`, `normal` builders (they never write the test `t1 holds its rule`), and a lead that replies `no plan here`.
  - The builder models before the first lead call are exactly the first two pairs.
  - The first lead prompt holds `## What repeated` and `rule t1 holds its rule`.
  - The result is `parked`.
- `prove exit repeat run`: the path where every criterion passed and the proof still exits non-zero.
  - The older plan `plans/p0.md` and `planFor(TWO_TASKS)` of the first half of `proof exit`, so that the proof fails twice with `PINNED p0 t1-run` and no failing criterion. The ladder of three pairs of `prove repeat run`, `normal` builders, and a lead that replies `no plan here`.
  - The builder models of `t1` before the first lead call are exactly the first two pairs.
  - The first lead prompt holds `## What repeated` and `The proof of checkpoint c1 failed with the fingerprint of its last failure, exit `.
  - The result is `parked`.
- `use climbs run`: change only its use command, to `['node', '-e', 'console.log("use-out-" + Math.random()); process.exit(1)']`, so each failure has a new fingerprint. Keep every assertion.
- `use before build`:
  - A counter file in a temp folder, and the use command `[process.execPath, '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", counter]`.
  - `ONE_LEVEL`. The builder fails (`reply('boom', { ok: false })`) on its first call and is `normal` after that. The lead replies the plan with `Test goal.` replaced by `Test goal, re-planned.`.
  - A `log` collects its lines.
  - The result is `{ state: 'done' }`.
  - The counter holds exactly `xxx`: one run before the build, one after the re-plan, and the use step.
  - Exactly two log lines equal `use before build c1: ok`.
  - Remove the temp folder.
- `print lines`:
  - A run with `USE_FAILS` on `ONE_LEVEL`, with a lead that gives no plan. Every failed use step line has a `fingerprint` that matches `/^exit 1 [0-9a-f]{12}$/`.
  - A run set up as `use red twice`: `countingSuite` as both the use command and the suite, with a lead that replies the plan with `USE_PASSES`. Both failed use step lines have a `fingerprint` that matches `/^exit 1 [0-9a-f]{12}$/`, and the two differ, since one printed `run-1` and the other `run-2`. This holds the `...printField(again)` of the second line.
  - A run whose builder writes `moduleSource(task, 2)`. Its failed prove step line has `fingerprint` `criterion t1-run`.
  - A run where every role is `normal`. Its step lines have no `fingerprint` field.

### t2

New file `src/fingerprint.ts`. It is pure apart from `node:crypto` and `node:os`.

- `export function clean(text: string, tmp: string = tmpdir()): string` works in this order:
  - `\r\n` becomes `\n`.
  - ISO times (`/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g`) become `<time>`.
  - Clock times (`/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g`) become `<time>`.
  - `/duration_ms\s*:?\s*\d+(?:\.\d+)?/g` becomes `duration_ms <time>`.
  - `/\b\d+(?:\.\d+)?\s?(?:ms|s)\b/g` becomes `<time>`.
  - Every place where `tmp` stands, in each of its three forms, becomes `<tmp>`, together with the characters that follow it up to white space, a quote or the end. The three forms are as it is, with `/` for each `\`, and with `\\` for each `\`. The match ignores case. The criterion `print-clean` changes this step.
- `const hash = (text: string): string` is the first 12 hex characters of the sha256 of `clean(text)`.
- `export function usePrint(r: { code: number | null; timedOut: boolean; output: string }): string` gives `` `timeout ${hash(r.output)}` `` when `timedOut`, else `` `exit ${r.code} ${hash(r.output)}` ``.
- `export function provePrint(criteria: string[], rules: string[], code: number | null, output: string): string`:
  - The parts are `criterion <id>` for each unique criterion id, then `rule <test>` for each unique rule test, each group sorted. They are joined by `; `.
  - With no part, it gives `` `exit ${code} ${hash(output)}` ``.

`src/ledger.ts`:

- `Step` and `ReviewFailed` get `fingerprint?: string`. `SCHEMA` does not change.
- In `valid`, add `if ((kind === 'step' || kind === 'review') && rec.fingerprint !== undefined && typeof rec.fingerprint !== 'string') return false;` on a line of its own, before the pinned step line. The criterion `print-ledger` changes it.

Tests in the new `test/fingerprint.test.ts`, with the exact names from `rules`. Pass `tmp` explicitly, for example `C:\Temp\x` and `/tmp/x`.

- `fingerprint clean`:
  - `at 2026-12-05T14:50:01.123Z took 0.15s, 12 ms and 3 s, duration_ms 52.1, ok 14:50:01 in C:\Temp\x\selfwind-use-ab12\a.ts and C:/Temp/x/b c` gives exactly `at <time> took <time>, <time> and <time>, duration_ms <time>, ok <time> in <tmp> and <tmp> c`, with `tmp` `C:\Temp\x`.
  - `in c:\TEMP\X\d.ts now` and `in c:/temp/X/d.ts now` each give exactly `in <tmp> now`, with `tmp` `C:\Temp\x`: the match ignores case.
  - `2 sessions, 3 tasks` stays as it is.
- `fingerprint use`:
  - Two outputs that differ only in a duration and a temp path give one print for exit code 2, and it matches `/^exit 2 [0-9a-f]{12}$/`.
  - Exit code 1, `timedOut: true`, or another word in the output each give another print.
- `fingerprint prove`:
  - `provePrint(['b', 'a', 'a'], ['x y'], 1, '')` is exactly `criterion a; criterion b; rule x y`, and equals `provePrint(['a', 'b'], ['x y'], 1, 'other')`.
  - `provePrint([], [], 1, 'PINNED p0 t1-run')` matches `/^exit 1 [0-9a-f]{12}$/`.

Test in `test/ledger.test.ts`, `fingerprint ledger`:

- `append` and `read` keep a step line and a review line with `fingerprint: 'exit 1 abc'`.
- `valid` gives false for a step line or a review line with `fingerprint: 3`.
- A step line without the field stays valid.

### t3

Cause: a review fails with free text, and nothing compares it with the review before it or with the files the checkpoint owns.

`src/verdict.ts`:

- `export const UNREADABLE`.
- `Verdict` gets `outside?: string[]`.
- In `parseVerdict`, the keys are read without `outside`: `Object.keys(record).filter((k) => k !== 'outside').sort()`. The pinned `if (!plain && !withPrinciples) return unreadable();` stays.
- When `outside` is there and is not a list of strings, the verdict is `unreadable()`.
- The result holds `outside`, with each entry trimmed, only when the record has the field. The criterion `verdict-outside` changes that part.

`src/fingerprint.ts` gets:

- `export function filesNamed(reason: string): string[]`, the unique files in the order found. For each token split on white space:
  - Turn `\` into `/`.
  - Strip leading and trailing `` ` ``, `'`, `"`, `(`, `)`, and trailing `,`, `.`, `;`, `:`. Drop a `:<digits>` or `:<digits>:<digits>` at the end.
  - Skip a token that holds `://`.
  - Keep it when it matches `/^([A-Za-z0-9_.-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.[A-Za-z][A-Za-z0-9]{0,4}$/`.
- `export function reviewPrint(reasons: string[]): string`. Each reason gives one entry:
  - Its head is the text before the first `:`, trimmed, when that head matches `/^[a-z0-9][a-z0-9.-]*$/`, else empty. A reason with no `:` has an empty head.
  - The entry is the head and the sorted files of `filesNamed`, joined as `` `${head} ${files.join(',')}` `` and trimmed. The criterion `review-print` changes the line that adds the files.
  - With neither a head nor a file, the entry is the cleaned reason in lower case, with each run of white space made one space.
  - The unique entries, sorted, are joined by ` | `.

`src/run.ts`, in `reviewStep`, after `reasons` and `tasks`:

- `const print = reviewPrint(reasons);`. The review line becomes `append(ledger, { kind: 'review', at: now(), plan: planId, checkpoint: cp.id, reasons: reasons.join('\n'), fingerprint: print });`.
- `const compared = outcome === 'ok' && !(verdict.reasons.length === 1 && verdict.reasons[0] === UNREADABLE);`. When it is false, nothing below runs.
- `const owned = new Set(tasks.flatMap((t) => t.owns));`
- `const outside = (verdict.outside ?? []).map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')).filter((f) => !owned.has(f));`. The criterion `review-outside` changes this line.
- Set `lastFail` of `` `${cp.id} review` `` to `print` after reading its last value.
- When `outside` is not empty, set `st.repeat` to `` `The review names files that no task of checkpoint ${cp.id} owns: ${outside.join(', ')}. No rebuild of this checkpoint may change them.` ``.
- Else, when the last value equals `print`, set it to `` `The review of checkpoint ${cp.id} failed with the fingerprint of the review before it, ${print}.` ``. The criterion `review-repeat` changes this line.

`skills/reviewer/SKILL.md`, in `## Verdict`, right after the line that starts with `` `verdict` is `"pass"` ``, add an empty line and then this one line, byte for byte:

`` In each reason, name each file the fix changes by its path from the repo root. When a fix needs a change to a file that no task of this checkpoint owns, add a field `outside` that lists those files by their paths from the repo root, as in `"outside": ["src/ship.ts"]`, and leave it out otherwise. ``

The new text must not hold `"verdict"`.

`test/reviewer-skill.test.ts`: in the list `SKILL`, right after the entry of the line that starts with `` `verdict` is ``, add the entry `''` and the entry of that new line, so `reviewer skill` holds the file line for line. Change nothing else in that test.

Tests in `test/verdict.test.ts`, `verdict outside`:

- `{"verdict":"fail","reasons":["t1: x"],"outside":["src/x.ts"]}` gives `{ pass: false, reasons: ['t1: x'], outside: ['src/x.ts'] }`.
- `"outside":[" src/x.ts "]` gives `outside: ['src/x.ts']`.
- Without the field, the result deep-equals `{ pass: false, reasons: ['t1: x'] }`.
- `"outside": "src/x.ts"` and `"outside": [1]` give `unreadable verdict`.
- With `principles` and `outside`, it reads.

Tests in `test/fingerprint.test.ts`:

- `fingerprint review`:
  - `reviewPrint(['t1: src/a.ts misses x.', 't1-run: the test passes.'])` is exactly `t1 src/a.ts | t1-run`.
  - It equals `reviewPrint(['t1-run: the test still passes with the pin.', 't1: in `src/a.ts`, x is missing'])`.
  - It differs from `reviewPrint(['t1: src/b.ts misses x.'])`.
- `fingerprint review plain`:
  - `reviewPrint(['The   Build is WRONG.'])` is exactly `the build is wrong.`.
  - It equals `reviewPrint(['the build\tis wrong.'])`.
- `fingerprint files`: `filesNamed('t1: in `src/a.ts:12`, see plans/0035-x.md. Not https://example.com/a.ts or 1.5 or done.')` is exactly `['src/a.ts', 'plans/0035-x.md']`.

Tests at the end of `test/run.test.ts`, with the exact names from `rules`. Use `ONE_CP`, a ladder of three pairs, `normal` builders, and a lead that replies `no plan here` unless the test says otherwise. A reviewer that fails returns `verdict(false, [...])`, or the JSON record with `outside` in a `json` fence.

- `review repeat run`:
  - The reviewer fails twice with `t1: src/t1.js returns the wrong value.` and passes after.
  - The first five roles are exactly builder, reviewer, builder, reviewer, lead.
  - The lead prompt holds `## What repeated` and `src/t1.js`.
- `review outside run`:
  - The first review fails with reason `t1: src/other.js must export run too.` and `outside: ['src/other.js']`. Later reviews pass.
  - The lead replies the plan with `Test goal.` replaced by `Test goal, re-planned.`.
  - The first three roles are exactly builder, reviewer, lead.
  - The lead prompt holds `src/other.js` and `no task of checkpoint c1 owns`.
  - The result is `{ state: 'done' }`.
- `review owned outside`: as `review outside run`, with `outside: ['./src/t1.js']`. The first three roles are builder, reviewer, builder.
- `review new print climbs`:
  - The reviewer fails first with `t1: src/t1.js is wrong.`, then with `t1: test/t1.test.js is wrong.`, then passes.
  - There is no lead call, three builder calls, and the result is done.
- `review session repeat`:
  - A reviewer that returns `reply('', { ok: false })` twice, then passes.
  - In a second run, a reviewer that returns `not json` twice, then passes.
  - Each run has no lead call and ends done.
- `review print line`: one failed review with `t1: src/t1.js is wrong.`, then a pass. The one review line has `fingerprint` `t1 src/t1.js`.

## Checkpoints

```json
[
  {"id":"c1","title":"A use step or proof that fails the same way goes to the lead, not up the ladder","delivers":"Before the build of each checkpoint, and again after every re-plan, the use command runs once on the plan branch and logs its fingerprint. A use command that is the suite command is the exception. A failed use step or proof writes its fingerprint into its ledger step line. A use step that fails like its run before the build, and a use step or proof that fails like its last failure, go to the lead with the evidence. After two re-plans they park with it. A failure with a new fingerprint climbs as before. The fake demo shows the run before the build and still ends done.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c1-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:180000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const lines=String(r.stdout).split('\\n').map((l)=>l.trim()).filter((l)=>l!=='');const pre=lines.find((l)=>l.startsWith('use before build c1: exit '));console.log([pre,lines.at(-1)].join(' | '));if(r.status!==0||pre===undefined||!lines.includes('done 0001-add')){console.error('demo',r.status,r.stdout,r.stderr);process.exit(1);}"],"status":"done","commit":"06c6fa5c2e2a262beffaa854db19fccdbb0d6964","evidence":"2026-12-06T03:10:54.112Z: 8 of 8 criteria proved. Tokens 5445135, wall clock 2149 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"A review that repeats, or that needs a file no task owns, goes to the lead","delivers":"A failed review line carries the fingerprint of the ids and files its reasons name. The reviewer can list under outside the files a fix needs that no task owns. A review that names such a file goes to the lead at once, and a review that fails like the one before it goes to the lead instead of a step-up. A review session that failed, or a verdict that does not read, climbs as before. The fake demo's passing review still ends done.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c2-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:180000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const lines=String(r.stdout).split('\\n').map((l)=>l.trim()).filter((l)=>l!=='');const bad=lines.filter((l)=>l.startsWith('c1 re-plan')||l.startsWith('c1 park')||l.startsWith('c1 step-up'));console.log(lines.filter((l)=>l.startsWith('c1 review')||l.startsWith('done ')).join(' | '));if(r.status!==0||bad.length>0||!lines.some((l)=>l.startsWith('c1 review level '))||!lines.includes('done 0001-add')){console.error('demo',r.status,r.stdout,r.stderr);process.exit(1);}"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. c1 has two tasks:
   - t2 writes the pure fingerprints in `src/fingerprint.ts` and the optional `fingerprint` field of step and review lines.
   - t1 waits for t2. It wires the run before the build, the fingerprints of the use step and the proof, the repeat branch of `nextMove`, and the `## What repeated` section of the re-plan brief. It also replaces `run-step-lines` of plan 0081.
2. c2 has one task, t3, which runs after c1 is done. It adds `outside` to the verdict and to the reviewer skill and its line-for-line test, the fingerprint of a review, and the review routing in `runPlan`.
3. No step needs the human.

The use commands run the real `bin/selfwind.ts demo --adapter fake` in a temp folder that is also its home, with a time limit, and remove the folder afterwards.
- The demo's use command fails before the build, because its test file does not exist yet. So c1 checks for the line `use before build c1: exit …` and for `done 0001-add`.
- The demo's review passes. So c2 checks that a review ran (its log line is `c1 review level <n>`, from `detailOf`) with no re-plan, park or step-up, and that the plan ends done.
- `selfwind run` has no fake adapter, so the tests show the lead routes through `runPlan` with sessions that reply from a list.

Decisions:

- **Where the outside mark lives.** A field `outside` of the verdict, as the goal advises. Selfwind does not trust the field blindly: it keeps only the listed files that no task of the checkpoint owns, so a reviewer that lists an owned file sends nothing to the lead. File names read from the reason text serve only the fingerprint, never this check.
- **The run before the build** happens in `runPlan` at the start of each checkpoint. It comes after an answered or replies re-plan, so the loop runs it again after every accepted re-plan. It uses the deadline of the use step and writes no ledger line, so the budget, `runSpend` and the step counts of plans 0081 and 0087 see no new failed step. It logs `use before build <checkpoint>: <fingerprint or ok>`.
  - A use command that is the suite command gets no such run. Plan 0087 already runs a red suite twice for flakiness, and a suite run is slow.
  - On the short route, the one-minute use check of plan 0079 still runs in `carry`. It only looks for a hang, and this plan leaves it alone.
- **What counts as a repeat.** Equal fingerprints of the same step in the same checkpoint and run, across step-ups and re-plans. For a use step, its run before the build counts too. A review whose session did not end ok, or whose verdict does not read, is never compared: its reason says nothing about the code.
- **The fingerprints.** Use: the exit code (or `timeout`) and 12 hex characters of the sha256 of the output, with times and temp paths taken out. Proof: the ids of the failing criteria, since each criterion names one test, and the tests of missed rules. With neither (a pinned line of another plan, for one), it is the exit code and the output hash. Review: per reason, the task or criterion id at its head and the files it names.
- **Only the steps of a checkpoint.** The step lines of the ship (suite, merge, heal) stay as they are. The goal's fingerprints are those of the use step, the proof and the review.
- **The cap.** A repeat re-plans while fewer than two re-plans ran in this run, and parks after that. The park question holds the evidence of what repeated. `nextMove` reads the evidence from the run state, so neither the `re-plan` move nor the `carry` line changes.
- **A step-up clears the evidence.** Only the newest failure decides.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"After a re-plan, a use step that fails like its run before the build goes to the lead with no builder session next.","test":["node","--test","--test-name-pattern","use repeat run:","test/run.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Make the repeat branch of nextMove never match, so a failure that repeated steps up as before.","find":"if (state.repeat !== undefined) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-06T03:09:05.426Z test 7155 ms, changed run exit 1"},
  {"id":"prove-repeat","task":"t1","claim":"A proof that fails twice in a row on the same criterion goes to the lead after the second failure.","test":["node","--test","--test-name-pattern","prove repeat run:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Never set the repeat evidence when a failed proof has the fingerprint of the last failed proof.","find":"if (prev === print) st.repeat = ","replace":"if (false) st.repeat = "},"status":"passed","evidence":"2026-12-06T03:09:11.891Z test 2583 ms, changed run exit 1"},
  {"id":"use-print","task":"t1","claim":"A failed use step line carries its fingerprint.","test":["node","--test","--test-name-pattern","print lines:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the fingerprint out of the first use step line of useStep.","find":", ...printField(r) });","replace":" });"},"status":"passed","evidence":"2026-12-06T03:09:25.918Z test 11518 ms, changed run exit 1"},
  {"id":"use-before","task":"t1","claim":"The use command runs once before the build and again after an accepted re-plan.","test":["node","--test","--test-name-pattern","use before build:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Skip the run of the use command before the build.","find":"if (!suiteUse(cp.use)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-06T03:09:37.278Z test 5823 ms, changed run exit 1"},
  {"id":"repeat-park","task":"t1","claim":"A failure that repeated after two re-plans parks.","test":["node","--test","--test-name-pattern","repeat park:","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Re-plan a failure that repeated also after two re-plans, so it never parks.","find":"if (state.replans < 2) return { kind: 're-plan', tasks: ids };","replace":"if (true) return { kind: 're-plan', tasks: ids };"},"status":"passed","evidence":"2026-12-06T03:09:37.677Z test 128 ms, changed run exit 1"},
  {"id":"brief-repeat","task":"t1","claim":"The re-plan brief holds what repeated under its own heading.","test":["node","--test","--test-name-pattern","re-plan brief repeat:","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Leave out the push of the What repeated section.","find":"if (repeat !== undefined) parts.push(","replace":"if (false) parts.push("},"status":"passed","evidence":"2026-12-06T03:09:37.968Z test 144 ms, changed run exit 1"},
  {"id":"print-clean","task":"t2","claim":"clean takes paths under the temp folder out of the text.","test":["node","--test","--test-name-pattern","fingerprint clean:","test/fingerprint.test.ts"],"mutation":{"file":"src/fingerprint.ts","intent":"Leave paths under the temp folder in the cleaned text.","find":"for (const re of tmpPatterns(tmp)) out = out.replace(re, '<tmp>');","replace":"for (const re of tmpPatterns(tmp)) out = out;"},"status":"passed","evidence":"2026-12-06T03:09:38.230Z test 124 ms, changed run exit 1"},
  {"id":"print-ledger","task":"t2","claim":"A step line whose fingerprint is not a string is refused.","test":["node","--test","--test-name-pattern","fingerprint ledger:","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Accept a step or review line whatever its fingerprint holds.","find":"(kind === 'step' || kind === 'review') && rec.fingerprint !== undefined","replace":"(kind === 'step' || kind === 'review') && false && rec.fingerprint !== undefined"},"status":"passed","evidence":"2026-12-06T03:09:38.502Z test 134 ms, changed run exit 1"},
  {"id":"review-repeat","task":"t3","claim":"A review that fails twice in a row on the same task and file goes to the lead instead of a step-up.","test":["node","--test","--test-name-pattern","review repeat run:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Never set the repeat evidence when a review has the fingerprint of the review before it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"review-outside","task":"t3","claim":"A review that lists a file no task of the checkpoint owns goes to the lead at once.","test":["node","--test","--test-name-pattern","review outside run:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Keep no file of outside, so a file no task owns never sends the checkpoint to the lead.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"verdict-outside","task":"t3","claim":"parseVerdict keeps the list outside of a verdict.","test":["node","--test","--test-name-pattern","verdict outside:","test/verdict.test.ts"],"mutation":{"file":"src/verdict.ts","intent":"Leave outside out of the verdict that parseVerdict returns.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"review-print","task":"t3","claim":"The fingerprint of a review holds the files its reasons name.","test":["node","--test","--test-name-pattern","fingerprint review:","test/fingerprint.test.ts"],"mutation":{"file":"src/fingerprint.ts","intent":"Leave the files out of the entry of each reason.","find":"","replace":""},"status":"failed","evidence":null}
]
```

`find` and `replace` start empty. Each builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does each pinned text under Read first still stand exactly once in its file? Does `plans/0081-record-where-time-plan.md` end with a `## Replaced` section that holds the `run-step-lines` line?
- Does the use command run before the build of every checkpoint and after every accepted re-plan, but never when it is the suite command? Does that run write no ledger line, and log a line that does not start with the checkpoint id?
- Do a failed use step line (both of a red suite run), a failed prove step line and a failed review line carry their fingerprint, and does an ok step line carry none?
- Does a repeat re-plan only while fewer than two re-plans ran, and then park with the evidence in the question? Is a failure with a new fingerprint still stepped up as before?
- Does the re-plan lead get the use output or the reasons in `## What failed`, and what repeated under `## What repeated`?
- Is `outside` checked against the files the checkpoint's tasks own? Is a review session that did not end ok, or a verdict that does not read, never compared?
- Do `skills/reviewer/SKILL.md` and the list in `test/reviewer-skill.test.ts` change by the same two lines?
- Did any older test change? If one did, was only its fake output changed so that its failures differ, with every assertion kept, and does the reply name it?
- Did anything change outside the owned files, and does `npm test` pass?

The hand over says plainly:

- Every failed use step, proof and review now writes a fingerprint into its ledger line.
- The use command of each checkpoint runs once before its build and after each re-plan, unless it is the suite command.
- A use step that fails like its run before the build, a step that fails like its last failure, or a review that lists a file no task owns now goes to the lead with the evidence instead of up the ladder. After two re-plans it parks with that evidence.
- The reviewer can now list such files under `outside` in its verdict.
- A failure with a new fingerprint climbs as before.
- Which older tests had their fake output changed, if any.
- What the two use commands printed.
