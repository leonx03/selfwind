# Skip the second suite run after a ship when main holds the tree the ship suite passed

## Goal

Today a ship runs the whole suite on the plan's branch. Then it merges and pushes. Then heal runs the whole suite again on main, even when main holds exactly what the ship suite just tested. For plan 0052 that cost 15 of its 27 minutes. After this change, `ship` reports the tree (`git rev-parse HEAD^{tree}`) of the commit in the plan's work tree that its suite passed on, but only for a fresh merge. `shipPlan` hands heal the merge commit together with that tree. Heal skips the suite and counts main as green only when two things hold: the head of main is still that merge commit, and its tree is the tested tree. When it skips, heal writes one line, `heal <main> skip: <short sha> has the tree the ship suite passed`, through its log. The queue's log is the daemon log, so the daemon log names the skip. The suite runs as today in these cases: main has any other commit, the merge tree differs from the tested tree because main moved while the plan ran, the ship found its merge already in place, or `selfwind heal` runs on its own. A red main still reverts itself as today. Three tests stage a ship that turns main red. Each of them gets a commit on main after its branch exists, so heal still runs the suite there.

The goal says "main equals the commit the ship suite passed". With `--no-ff` the head of main is a merge commit and never the tested commit. So this plan checks both things: main is the same commit the ship made, and it holds the same tree the suite passed on.

## Read first

- `src/ship.ts`: `ship`, steps 1 to 8, and the `ShipResult` type.
- `src/heal.ts`: `heal` and the `HealOpts` type.
- `src/cmd/ship.ts`: `shipSteps`, the call to `heal`.
- `test/ship.test.ts`, `test/heal.test.ts`, `test/ship-cmd.test.ts`, `test/queue.test.ts`, `test/requeue-carry.test.ts`: their helpers.
- `package.json`: the test script is `node --test "test/*.test.ts"`. The use command runs node directly, because `npm` is not spawnable on Windows without a shell.

Pinned lines: this plan changes no line that a criterion of an older plan pins. These lines must stay exactly as they are, once each:

- `src/heal.ts`: `const rv = revertShip(root, detail, now());`, `if (config.rollback !== null) {`, `if (second.code === 0) {`, `${whole(first.output)}`.
- `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });`, `if (suiteRun.code !== 0) {`, `config.gates.includes('merge') || shippedBefore`, `lineFor(ledgerFile(root), planId, now());`, `if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };`, `if (after.includes(`This reverts commit ${hash}`)) return null;`, `gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);`.
- `src/cmd/ship.ts`: `const s = await ship({ root, planFile, approved, log: out });`, `if (s.already && released(read(ledgerFile(root)), id)) return 0;`, `append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });`, `if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));`.

Older criteria run these tests: "once: a plan whose ship is reverted" (`test/queue.test.ts`), "requeued: a ship reverted on main" (`test/requeue-carry.test.ts`), "flaky: a ship suite red once" (`test/ship.test.ts`, plan 0041), and "cut off: a red main after the cut-off merge" (`test/ship-cmd.test.ts`, plan 0006). Those tests keep their names and their assertions. The first two gain a commit on main in their setup. The flaky test gains one assertion. The cut-off test does not change.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Ship reports the tree its suite passed on","owns":["src/ship.ts","test/ship.test.ts"],"waits":[],"why":"Heal can only skip when it knows exactly what the ship suite tested."},
  {"id":"t2","checkpoint":"c1","title":"Heal skips the suite when main is the ship's merge with the tested tree","owns":["src/heal.ts","test/heal.test.ts"],"waits":[],"why":"This removes the second whole-suite run, and any other main still runs the suite."},
  {"id":"t3","checkpoint":"c1","title":"shipPlan hands the ship's merge and tested tree to heal","owns":["src/cmd/ship.ts","test/ship-cmd.test.ts","test/queue.test.ts","test/requeue-carry.test.ts"],"waits":["t1","t2"],"why":"It reads the tested field that t1 adds to the shipped result and passes the passed option that t2 adds to heal."}
]
```

### t1

`src/ship.ts`:

- The `shipped` member of `ShipResult` gains an optional field `tested?: string`, the tree hash the suite passed on.
- In step 4, right before the suite runs (after the `config.suite === null` check), read `const tested = git(work, ['rev-parse', 'HEAD^{tree}']).trim();`. `ensureWork` has already reset and cleaned the work tree, so its HEAD tree is what the suite runs on.
- Only the step 8 return carries it: `{ state: 'shipped', main, commit: ..., already: false, pushed, tested }`. Keep that return on one line. The two `already: true` returns (steps 1 and 3) stay exactly as they are, with no `tested` key. The `deepEqual` checks in `test/ship.test.ts` at the already paths must keep passing unchanged.
- A suite that is red once and then green still merges as today, and it carries `tested` too.
- Change nothing else.

`test/ship.test.ts`:

- Add `test('tested: a fresh ship gives the tree its suite passed on', ...)`, using the file's own fixture helpers:
  - Before the ship, read `git rev-parse selfwind/<plan>^{tree}`.
  - Ship with a green suite.
  - Assert that `r.state === 'shipped'`, that `r.tested` equals that tree, and that it equals `git rev-parse <main>^{tree}` after the merge.
  - Call `ship` again. The merge is now in place, so assert that its result has no `tested` key: `'tested' in r` is false.
- In the existing `test('flaky: a ship suite red once then green merges', ...)`, read `git rev-parse selfwind/p1^{tree}` in `f.root` after `makeBranch(f)` and before the ship. Add one assertion after `assert.equal(r.state, 'shipped')`: `r.state === 'shipped' && r.tested` equals that tree. The name and the other assertions stay.

The criterion `ship-in-place-no-skip` runs the t1 test `tested: a fresh ship gives the tree its suite passed on` from `test/ship.test.ts`. Its second call finds the merge in place at step 3, and the test asserts that the result has no `tested`. The cut-off test in `test/ship-cmd.test.ts` does not change; it still guards the heal-runs-the-suite path end to end in t3.

### t2

`src/heal.ts`:

- `HealOpts` gains `passed?: { commit: string; tree: string }`, which is the merge commit the ship made and the tree its suite passed on.
- In `heal`, after `sha` and `short` are computed and before `log(`heal ${main} suite`)`, read the tree of main with `tryGit(root, ['rev-parse', `${sha}^{tree}`])?.trim()`.
- Then the skip, with its condition on one line: `if (opts.passed !== undefined && sha === opts.passed.commit && tree === opts.passed.tree) {`. Inside it, `log(`heal ${main} skip: ${short} has the tree the ship suite passed`)` and `return { state: 'green', main };`.
- In every other case heal runs exactly as today, with the two runs, the flaky line, and the revert. The line `if (first.code === 0) return { state: 'green', main };` stays as it is.
- `no-suite` still returns before the skip. The line `if (config.suite === null) return { state: 'no-suite' };` stays as it is.
- Do not touch the pinned lines listed in Read first.

`test/heal.test.ts`: use the file's helpers (`makeRepo`, `ship`, `cfg`, `outFile`, `scriptFile`, `FLAKY_NAMED`). Add or change:

- `test('skip: a main that is the ship merge with the tested tree runs no suite', ...)`
  - Call `ship(repo)`. Set `passed = { commit: head(root), tree: <rev-parse HEAD^{tree}> }`.
  - The suite is the counter script that appends `x` to a file.
  - Call `heal` with `log` collecting its lines.
  - Assert that the result is `{ state: 'green', main }`, that the counter file does not exist, and that `lines` deep-equals `[`heal ${main} skip: ${head.slice(0, 7)} has the tree the ship suite passed`]`.
- `test('skip: a commit on main after the ship runs the suite', ...)`
  - Call `ship(repo)` and take `passed` as above.
  - Then commit a new file `other.txt` on main.
  - Call `heal` with the `RED` suite, which is red while `feature.txt` exists.
  - Assert `state === 'reverted'`, that `lines[0] === `heal ${main} suite``, and that no line contains ` skip: `.
  - Second part, in a fresh repo: `passed.commit` is the head but `passed.tree` is the tree of `HEAD~1`, with the counter suite. Assert that the result is green and that the counter file holds `x`, so the suite ran once.
- `test('skip: a flaky main that is not the tested tree runs twice and logs flaky', ...)`
  - Call `ship(repo)`. Set `passed = { commit: head(root), tree: <rev-parse HEAD~1^{tree}> }`, so the tree does not match.
  - The suite is `[process.execPath, scriptFile(FLAKY_NAMED), counter]`, red once and then green. Call `heal` with `passed`, `now: () => 1000` and `log` collecting its lines.
  - Assert that the result is `{ state: 'green', main }`, that `lines` deep-equals `[`heal ${main} suite`, `heal ${main} flaky: the flaky one`]`, and that the flaky lines of the ledger deep-equal `[{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }]`.
- In the existing `test('no-suite: nothing runs when no suite is set', ...)`, pass `passed: { commit: before, tree: <rev-parse HEAD^{tree}> }` to `heal`, which matches main. Its assertions stay: the result is `{ state: 'no-suite' }`, `lines` is `[]`, and the head is unchanged. So a skip that moved above the no-suite check would show.

### t3

`src/cmd/ship.ts`:

- In `shipSteps`, right before the heal call, add one line: `const passed = s.state === 'shipped' && s.tested !== undefined ? { commit: s.commit, tree: s.tested } : undefined;`.
- The heal call becomes `heal({ root, log: out, passed })`, on one line. Nothing else changes.
- A ship found in place (`already: true`) has no `tested`, so `passed` is `undefined` and heal runs the suite. The existing `test('cut off: a red main after the cut-off merge is reverted', ...)` guards that path: it must keep passing unchanged, with exit 1, a `reverted p1 ` line, and no `released p1` line.

`test/ship-cmd.test.ts`:

- Add `test('skip: a ship followed by heal runs the suite once', ...)`.
  - Use `withTrace` and a suite that appends `x` to the trace file: `['node', '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", trace]`.
  - Call `cli(root, ['ship', PLAN])` and expect exit 0.
  - Assert that the trace file holds exactly `x`, that a stdout line starts with `heal ${main} skip: ` and ends with ` has the tree the ship suite passed`, and that `green ${main}` comes after it.
- In "ship command reverts a ship that turns main red" and in "ship command marks the ship and its revert as pushed to origin", add a commit on main before the `cli(root, ['ship', PLAN])` call. The commit writes `main.txt` with `main\n`, then runs `git add -A` and `git commit -q -m main`. In the pushed test, add it before the push of `HEAD` to origin, so origin has it too. The merge tree then differs from the tested tree, so heal runs the suite as before. All asserts stay.
- Leave "cut off: a red main after the cut-off merge is reverted" exactly as it is.

`test/queue.test.ts`, "once: a plan whose ship is reverted is not carried a second time":

- The builder callback, when `c.task === 'a1'`, first commits a new file `main.txt` on main in `root`: write the file, then `git add -- main.txt`, then `git commit -q -m main -- main.txt`. Then it returns `buildOk(c)` as before.
- Update the comment to say that main moves while a is built, so heal runs the suite.
- Name and assertions stay.

`test/requeue-carry.test.ts`: in "requeued: a ship reverted on main brings the goal back as Ready with no stopped question" and in "requeued twice: a second revert through the queue parks with the reverted-twice question", pass `harness([], builder)`, where `builder` commits `main.txt` on main in `root` in the same way and then returns `buildOk(c)`. Update the `HEAL_RED` comment to say that it is red only in heal, and that heal runs only when main moved after the branch was made. Names and assertions stay.

## Checkpoints

```json
[
  {"id":"c1","title":"One suite run per ship when main is the tested tree","delivers":"A ship followed by heal runs the suite once and logs the skip; a main that holds any other commit or tree runs the suite in heal as today, and a red main is still reverted.","use":["node","--test","test/*.test.ts"],"status":"done","commit":"32a4e8d2ffaa3c89812884d7aa18affbf64c6976","evidence":"2026-12-04T10:51:28.548Z: 8 of 8 criteria proved. Tokens 4332138, wall clock 2454 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, t3 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. t1 and t2 build side by side. They own separate files.
2. t3 waits for both. It uses `ShipResult.tested` from t1 and `HealOpts.passed` from t2. It also moves the setup of the existing heal-red tests, which would otherwise ship green, because heal now skips when nothing moved.
3. The use command runs the full suite through node directly, with the same glob as `npm test`. It covers the queue and requeue tests that t3 edits, so their setup changes get a recorded run.
4. The driver does the rest in its fixed order: build, promote the owned files, prove the criteria, review, run `use`, commit, then ship.

Left alone on purpose:

- `selfwind heal` on its own always runs the suite, because it has no `passed`.
- A ship that finds its merge already in place gives no `tested`, so heal runs the suite.
- The release flow, the requeue, and the flaky handling.

## The proof

```json
[
  {"id":"ship-tested-tree","task":"t1","claim":"A fresh ship reports the tree its suite passed on.","test":["node","--test","--test-name-pattern","tested: a fresh ship gives the tree","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Leave tested out of the step 8 shipped result.","find":"already: false, pushed, tested };","replace":"already: false, pushed };"},"status":"passed","evidence":"2026-12-04T10:38:55.713Z test 1163 ms, changed run exit 1"},
  {"id":"ship-flaky-tested","task":"t1","claim":"A ship suite that is red once and then green still merges and reports the tree it passed on.","test":["node","--test","--test-name-pattern","flaky: a ship suite red once then green merges","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"In the step 8 shipped result, give tested only when the first suite run was green: tested: suiteRun.code === 0 ? tested : undefined.","find":"already: false, pushed, tested };","replace":"already: false, pushed, tested: suiteRun.code === 0 ? tested : undefined };"},"status":"passed","evidence":"2026-12-04T10:38:57.577Z test 936 ms, changed run exit 1"},
  {"id":"ship-in-place-no-skip","task":"t1","claim":"A ship whose merge is found in place reports no tested tree, so heal gets no passed and runs the suite.","test":["node","--test","--test-name-pattern","tested: a fresh ship gives the tree","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Add tested to the step 3 already return, so a ship found in place reports a tree.","find":"already: true, pushed };","replace":"already: true, pushed, tested: 'x' };"},"status":"passed","evidence":"2026-12-04T10:47:04.043Z test 1641 ms, changed run exit 1"},
  {"id":"heal-skip","task":"t2","claim":"Heal runs no suite and logs one skip line when main is the ship's merge with the tested tree.","test":["node","--test","--test-name-pattern","skip: a main that is the ship merge","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Make the skip condition always false, so heal always runs the suite.","find":"opts.passed !== undefined && sha === opts.passed.commit && tree === opts.passed.tree","replace":"false"},"status":"passed","evidence":"2026-12-04T10:39:02.281Z test 756 ms, changed run exit 1"},
  {"id":"heal-other-commit","task":"t2","claim":"Heal runs the suite and reverts a red main when main holds another commit or another tree than the ship suite passed.","test":["node","--test","--test-name-pattern","skip: a commit on main after the ship","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Reduce the skip condition to opts.passed !== undefined, dropping the commit and tree checks.","find":"sha === opts.passed.commit && tree === opts.passed.tree","replace":"true"},"status":"passed","evidence":"2026-12-04T10:39:05.914Z test 2785 ms, changed run exit 1"},
  {"id":"heal-flaky-passed","task":"t2","claim":"With passed set and a tree that does not match, a suite red once then green still runs twice, logs the flaky line and writes the flaky ledger line.","test":["node","--test","--test-name-pattern","skip: a flaky main that is not the tested tree","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Return green after the first run whenever opts.passed is set: if (first.code === 0 || opts.passed !== undefined) return { state: 'green', main };.","find":"if (first.code === 0) return { state: 'green', main };","replace":"if (first.code === 0 || opts.passed !== undefined) return { state: 'green', main };"},"status":"passed","evidence":"2026-12-04T10:39:08.520Z test 1594 ms, changed run exit 1"},
  {"id":"heal-no-suite-first","task":"t2","claim":"A config with no suite returns no-suite and logs nothing, even when passed matches main.","test":["node","--test","--test-name-pattern","no-suite: nothing runs when no suite is set","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Let the no-suite check pass by when passed is set: if (config.suite === null && opts.passed === undefined) return { state: 'no-suite' };.","find":"if (config.suite === null) return { state: 'no-suite' };","replace":"if (config.suite === null && opts.passed === undefined) return { state: 'no-suite' };"},"status":"passed","evidence":"2026-12-04T10:39:10.225Z test 868 ms, changed run exit 1"},
  {"id":"ship-suite-once","task":"t3","claim":"A ship followed by heal through the ship command runs the suite once and prints the skip line.","test":["node","--test","--test-name-pattern","skip: a ship followed by heal","test/ship-cmd.test.ts"],"mutation":{"file":"src/cmd/ship.ts","intent":"Call heal without the passed option.","find":"heal({ root, log: out, passed })","replace":"heal({ root, log: out })"},"status":"passed","evidence":"2026-12-04T10:39:14.223Z test 1426 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and its diff, and answers:

- Does each test really test its claim?
- Does each mutation match its intent and turn the test red?
- Does heal skip only when both the head of main and its tree match the ones the ship passed?
- Does `no-suite` still return before the skip, and does a flaky main with `passed` set but not matching still run twice and log the flaky line?
- Does a flaky ship still carry `tested`?
- Does every path without a fresh merge (the merge already in place, `selfwind heal` on its own) still run the suite, and does the cut-off red-main test still pass unchanged?
- Do the moved heal-red tests, the extended flaky ship test and the extended no-suite test keep their names and their assertions?
- Does every line under Pinned lines still stand exactly once in its file?
- Did anything change outside the owned files?
- Is there anything secret-shaped in the diff?

Hand over: the plan file and git are the whole state. After c1, a ship whose merge leaves main on the tested tree runs the suite once, and the daemon log shows `heal <main> skip: <sha> has the tree the ship suite passed`. Any other main is checked by heal and reverted when it is red, as today.
