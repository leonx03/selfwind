# Every rule of a task names its test

## Goal

Today a task section states its rules in prose. The builder skill says every rule gets a test, and the plan reviewer and the checkpoint reviewer judge whether each rule has one. That does not stick: about 332 of the 542 reasons in the 106 failed reviews in `.selfwind/ledger.jsonl` (2026-12-04) say a rule of a task has no test, and each costs a rebuild round. After this change a task record may carry a field `rules`: a list of records with exactly `rule` (one sentence) and `test` (the full name of the test that fails when that rule is broken, in a test file the task owns). Settled open point: a rule names its test by the full test name, not a pattern. `loadPlan`, and so `selfwind check`, refuses an empty `rules`, a rule that names no test, a rule with another shape, and two rules of one task that name the same test. `checkNewPlan`, which `selfwind add`, the planner and the plan review use, refuses a task without `rules`. A task without the field still loads, so the plans already in `plans/` load and prove as before. After the build and before the review, the driver checks each rule of the checkpoint's tasks. Its test name must stand exactly once, as a string literal, in the files the task owns, and that test must pass when run alone by its name. A rule that fails this check sends its task back with the rule named, like a failed proof. The lead skill writes rules this way and the builder skill builds one test per rule. The reviewer and the plan reviewer check that each test holds its rule and that a task section states no rule outside its list. Left alone: the criteria with their pins, and text in documentation files, which gets no test per sentence by an earlier decision of the owner.

## Read first

- `src/plan.ts`: `Task`, `TASK_KEYS`, `check` (Rule 1 at line 96 checks the exact keys of a task), `loadPlan`, `writePlan`.
- `src/align.ts:271-295`: `checkNewPlan`. `src/cmd/add.ts`, `src/cmd/start.ts:207` and `src/planreview.ts:106` call it. `src/replan.ts` `acceptReplan` uses `loadPlan` only.
- `src/cmd/check.ts`: `selfwind check` prints each error of `loadPlan` to stderr and exits 1.
- `src/proof.ts`: `run(argv, { cwd, env, timeoutMs })` returns `{ code, timedOut, ms, output }`, where `output` is the last 2000 characters.
- `src/run.ts:275-298`: `proveStep`, the step after promote and before review. `addNote`, `st.proof`, `st.blamed`. `config.deadlines.test` is the deadline of one test run. `cleanEnv` comes from `src/env.ts`.
- `src/brief.ts`: the briefs pass each task record whole through `JSON.stringify`, so `rules` reaches builders and reviewers without a change.
- `test/run.test.ts:31-160`: `Spec`, `planFor`, `testSource`, `moduleSource`, `writeBuild`, `normal`, `fakeStart`, `runOpts`, `TWO_LEVELS`, `ONE_CP`.
- `test/add.test.ts:37`: the fixture task record of the add tests.
- `skills/lead/SKILL.md`, `skills/builder/SKILL.md`, `skills/reviewer/SKILL.md`, `skills/plan-reviewer/SKILL.md`, and their tests `test/lead-limits.test.ts`, `test/builder-skill.test.ts` (line for line), `test/reviewer-skill.test.ts` (line for line), `test/plan-reviewer-skill.test.ts` (line for line). `test/skills.test.ts` holds the lead, builder and reviewer skills to at most 80 lines.
- Tests use `node:test` and `node:assert/strict`. Imports carry the `.ts` extension. `npm test` runs `node --test "test/*.test.ts"`.

Pinned lines:

- `src/run.ts` `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }` is pinned by `run-proof-exit` of plan `0031-make-the-plans-in-plans-a-decision`. Task t3 adds its code before this line and leaves the line exactly as it is, so the criterion still holds and no rule is replaced.
- `skills/plan-reviewer/SKILL.md` `A rule with no such test is a reason.` is pinned by `skill-plan-reviewer` of plan `0016-plan-review`. Task t5 changes the line that holds it but keeps this text whole, so no rule is replaced.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The plan field rules: loadPlan checks its shape, checkNewPlan asks for it","owns":["src/plan.ts","src/align.ts","test/plan-rules.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"checkRules finds each named test once in the owned files and runs it alone","owns":["src/rules.ts","test/rules.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The prove step sends a task with a rule not held back before the review","owns":["src/run.ts","test/run.test.ts"],"waits":["t1","t2"],"why":"It reads the rules field that t1 adds to Task and calls checkRules, which t2 writes."},
  {"id":"t4","checkpoint":"c1","title":"Test fixtures that add a new plan give their tasks rules","owns":["test/add.test.ts","test/align.test.ts","test/start.test.ts","test/action-question.test.ts","test/action-found.test.ts","test/config-reread.test.ts","test/planreview.test.ts","test/queue.test.ts","test/requeue.test.ts","test/requeue-carry.test.ts","test/limit-sites.test.ts","test/limit-model.test.ts","test/limit-run.test.ts","test/daemon.test.ts","test/daemon-cmd.test.ts","test/session.test.ts","test/plan-cmd.test.ts","test/boardplan.test.ts","test/ship.test.ts","test/ship-cmd.test.ts"],"waits":["t1"],"why":"Only after t1's checkNewPlan refuses a task without rules can the suite show which fixtures need them."},
  {"id":"t5","checkpoint":"c2","title":"The lead, builder, reviewer and plan reviewer skills work with rules","owns":["skills/lead/SKILL.md","skills/builder/SKILL.md","skills/reviewer/SKILL.md","skills/plan-reviewer/SKILL.md","test/lead-limits.test.ts","test/builder-skill.test.ts","test/reviewer-skill.test.ts","test/plan-reviewer-skill.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/plan.ts`:

- Add `export interface Rule { rule: string; test: string }` and the optional field `rules?: Rule[]` to `Task`.
- Rule 1 accepts a task whose keys are exactly `TASK_KEYS`, or exactly `TASK_KEYS` plus `rules`. Keep a constant for the second list (for example `RULE_TASK_KEYS`) so that the check is one condition: `(sameKeys(t, TASK_KEYS) || sameKeys(t, RULE_TASK_KEYS))`. A task with `rules` and one more key gets the present Rule 1 error, `<task>: task has a missing field, a wrong type or an empty required string`.
- Add Rule 12 at the end of `check`. For each task that has the key `rules`:
  - When `rules` is not an array, or is an array with no items: `<task>: rules must be a non-empty list`.
  - For rule number n (counting from 1): when `test` is missing, is not a string or is blank, `<task>: rule <n> names no test`. Otherwise, when the item is not an object with exactly the keys `rule` and `test`, or `rule` is missing, not a string or blank, or `rule` or `test` holds a line break: `<task>: rule <n> must have exactly the fields rule and test, each one line`.
  - When two rules of one task have the same `test`: `<task>: two rules name the test <test>`, once for each name used more than once.
- `writePlan` needs no change: it writes the task records as they were read, `rules` included.

`src/align.ts`, `checkNewPlan`: after the line `if (isBugPlan(text)) errors.push(...bugPlanErrors(plan));`, add for each task without the key `rules` the error `<task>: a new plan gives each task its rules`. Do not change the pinned lines `return [...errors, ...limitErrors];` and `for (const e of planActions(text).errors) errors.push(`actions: ${e}`);`.

`test/plan-rules.test.ts`, new. It builds its plans in memory with the seven sections, as `test/run.test.ts` `planFor` does. It runs the real command with `spawnSync(process.execPath, [CLI, 'check', file], { encoding: 'utf8' })`, where `CLI` is `bin/selfwind.ts`, on a file in a fresh temp directory that it removes in `finally`. Each rule has one test, whose name starts with:

- `plan rules old:` a plan whose task has no `rules` field: `loadPlan` gives no errors, and `selfwind check` on it exits 0.
- `plan rules no test:` three plans, one each with t1 given `rules: [{"rule": "x holds"}]`, `test: ""` and `test: 5`. For each, `selfwind check` exits 1, and stderr holds `t1: rule 1 names no test`.
- `plan rules empty:` `rules: []` and `rules: "x"` each give the error `t1: rules must be a non-empty list`.
- `plan rules shape:` four rules, each in its own plan, each give `t1: rule 1 must have exactly the fields rule and test, each one line`: a rule with an extra field, a rule whose `rule` holds a line break, a rule whose `test` holds a line break, a rule whose `rule` is `"  "`, and a rule with no `rule` field.
- `plan rules keys:` a task with `rules` (one valid rule) and one more key `extra` gives an error that holds `t1: task has a missing field, a wrong type or an empty required string`. The same task without `extra` gives no error.
- `plan rules twice:` two rules of t1 with the test `a b` give `t1: two rules name the test a b`. The same test name used once each in two different tasks gives no error.
- `plan rules new:` `checkNewPlan` on an open plan whose task has no `rules` returns an error list that holds `t1: a new plan gives each task its rules`. With one valid rule it returns `[]`.
- `plan rules kept:` `writePlan` on a plan with rules writes them back, and `loadPlan` reads the same rules again.

### t2

`src/rules.ts`, new:

```
export interface RuleMiss { task: string; rule: string; test: string; reason: string }
export function escapeName(name: string): string
export async function checkRules(cwd: string, tasks: { id: string; owns: string[]; rules?: { rule: string; test: string }[] }[], opts: { env?: Record<string, string>; timeoutMs?: number }): Promise<RuleMiss[]>
```

`escapeName` puts a backslash before every one of the fourteen characters `\ ^ $ . * + ? ( ) [ ] { } | /` in the name and leaves every other character as it is.

`checkRules` never throws. An error while it checks one rule (such as an owned path that is not a string) gives a miss for that rule with the reason `the rule check failed: <message>`, and the check goes on with the next rule. It returns the misses in the order of the tasks and their rules. A task without `rules` gives none and runs nothing.

- **Count.** For each rule, count the occurrences of the name as a string literal (`'<name>'`, `"<name>"` and `` `<name>` ``) in every file the task owns, from `cwd`. A file that cannot be read, such as a missing file or a directory, counts 0.
  - 0 occurrences: reason `no test named "<name>" in the files the task owns`.
  - More than 1: reason `the test name "<name>" stands <n> times in the files the task owns`.
- **Run.** When the name stands exactly once, in `<file>`, run `[process.execPath, '--test', '--test-reporter=tap', '--test-name-pattern', escapeName(<name>), <file>]` with `run` from `src/proof.ts`, with `cwd`, `opts.env` and `opts.timeoutMs`.
  - The run passes when it did not time out, exits 0, and its output has a line `# pass <n>` with n of 1 or more.
  - A timed-out run: reason `the test "<name>" in <file> timed out`.
  - Exit 0 with no `# pass` line of 1 or more: reason `the test "<name>" in <file> ran no test`.
  - Any other failure: reason `the test "<name>" in <file> does not pass` and, on the next line, the output of the run.

`test/rules.test.ts`, new. Each test writes its own temp directory with a `package.json` of `{"type":"module"}` and test files under `test/` that use `node:test`, and removes the directory in `finally`. Each rule has one test, whose name starts with:

- `rules check missing:` a rule whose name stands in no owned file gives one miss whose reason starts with `no test named`, and no process runs (the owned file holds a test that would fail if it ran).
- `rules check unreadable:` a task owns `test/gone.test.mjs` (missing), `test/dir` (a directory) and `test/x.test.mjs`, which holds a passing test with the rule's name once: the result is `[]`. A rule whose name stands only in a file the task does not own, while the task owns only the missing file and the directory, gives a miss whose reason starts with `no test named`.
- `rules check twice:` a name that stands in two owned files gives the reason `the test name "<name>" stands 2 times in the files the task owns`.
- `rules check quotes:` a passing test whose name is written in double quotes and another whose name is written as `` String.raw`<name>` `` each give `[]`. A name written once in single quotes and once in double quotes in one owned file gives the reason `the test name "<name>" stands 2 times in the files the task owns`.
- `rules check fails:` a named test that fails with `assert.equal(1, 2, 'boom here')` gives a reason whose first line is `the test "<name>" in test/x.test.mjs does not pass` and whose lines after the first hold `boom here`.
- `rules check timeout:` a named test that waits 20 seconds, checked with `timeoutMs: 2000`, gives the reason `the test "<name>" in test/x.test.mjs timed out`.
- `rules check pass:` a passing test named `holds (one) rule` gives `[]`. The parentheses make this test fail when the name is not escaped.
- `rules check escape:` `escapeName('a\\^$.*+?()[]{}|/b')` equals `'a\\\\\\^\\$\\.\\*\\+\\?\\(\\)\\[\\]\\{\\}\\|\\/b'`: one backslash before each of the fourteen characters, nothing else changed.
- `rules check none ran:` a name that stands once, in `test.skip('<name>', ...)`, gives the reason `the test "<name>" in test/x.test.mjs ran no test`.
- `rules check never throws:` a task whose `owns` is `[42 as never]`, with one rule, makes `checkRules` resolve (not reject) to a list of one miss with that task id and rule.
- `rules check old:` a task without `rules`, and a task whose owned file does not exist and that has no rules, give `[]`.
- `rules check order:` two tasks with one miss each give the misses in the order of the tasks, each with its task id, rule and test.

### t3

`src/run.ts`, `proveStep`: after the line that computes `failed` and before the pinned line `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }`, which stays exactly as it is:

- `const misses = await checkRules(work, plan.tasks.filter((t) => t.checkpoint === cp.id), { env: cleanEnv(process.env), timeoutMs: config.deadlines.test });`
- When `misses` is not empty: `st.proof = 'failed'`. `st.blamed` is the tasks of `failed` and the tasks of `misses`, each once. Add the existing notes for the failed criteria (`not proved: ...`, as below) to their tasks. Add a note `rule not held: <rule> (test "<test>"): <reason>` for each miss to its task. Then return. The review does not run.
- With no misses, the code goes on as it does today.

`test/run.test.ts`:

- Give `Spec` tasks an optional `rules`. `planFor` writes the field `rules` only for a task that has one, so every existing test keeps its plan as it is.
- Test `rules run back: a build whose named test is missing goes back to the builder before any review, with the rule named in its note`. Use `ONE_CP` with t1 given `rules: [{ rule: 't1 keeps its rule', test: 't1 holds its rule' }]`, `ladderCfg(TWO_LEVELS)` and `fakeStart`. The first build is `normal`. The second build also writes `test/t1.test.js` with a second passing test named `t1 holds its rule`. Check the following: no reviewer call comes before the second builder call; the prompt of the second builder call holds `rule not held: t1 keeps its rule (test "t1 holds its rule")`; and the run ends `done`.
- Test `rules run both: a build that fails a criterion and misses a named test goes back once with both notes`. Same plan and config. The first build writes `moduleSource('t1', 2)`, so the criterion of t1 fails, and leaves the named test out. The second build is as in `rules run back`. Check the following: no reviewer call comes before the second builder call; the prompt of the second builder call holds both `not proved: t1-run` and `rule not held: t1 keeps its rule (test "t1 holds its rule")`; there are exactly two builder calls for t1 before the first reviewer call; and the run ends `done`.
- The existing tests, whose plans have no rules, still pass: an old plan still runs and proves.

### t4

After t1, `checkNewPlan` refuses a task without `rules`, so fixture plans that go through `addPlan`, `selfwind add`, a lead reply through `startGoal` or the plan review now fail.

- Run `npm test`.
- For every failing test whose output names `a new plan gives each task its rules`, add `rules: [{ rule: '<a short sentence>', test: '<a name>' }]` to every task record of that test's fixture plan. In JSON text, add `"rules": [{"rule": "...", "test": "..."}]`.
- When the same fixture plan also feeds a test that runs the driver (`runPlan`, `startGoal` through a build, the daemon or a carry), the driver checks its rules after the build. Then each rule's `test` is exactly the name of a passing test that the fixture's fake build writes into a file the task owns. For example, `planWith` in `test/action-question.test.ts` feeds both `block checked` and the driver tests `asked at once` and `ship waits`, and its builds write `test('t1 returns one', ...)` into `test/t1.test.js`, so its rule's test is `t1 returns one`. Only a fixture that no driver test runs may use any name.
- A fixture meant to be refused for another reason gets rules too, so that its error list stays as the test expects.
- Change no assertion and no other field.
- In `test/add.test.ts`, the fixture task record at line 37 gets its `rules` on that same line. The test `add: a checked plan lands in plans/, is committed and is Ready` then passes again, and it fails when that `rules` field is dropped.
- A failing file this task does not own is a `skipped` line, never a change.
- `npm test` passes once t4 is in.

### t5

Change existing lines only, and copy the new lines exactly as written below. The lead skill keeps its present number of lines: add no line to it. Keep each sentence that another test file checks whole.

`skills/lead/SKILL.md`:

- The Task line becomes: ``- Task: `id`, `checkpoint`, `title`, `owns`, `waits`, `why`, `rules`. `owns` is a list of files the task alone may change. `waits` is a list of task ids, empty when none. `rules` lists every rule of the task, each a record with exactly `rule`, one sentence, and `test`, the full name of the one test that fails when that rule is broken, in a test file the task owns. Give each task a `### <task id>` section with its signatures and the facts a builder needs, and no rule that `rules` does not list. A sentence a task writes into a documentation file is no rule.``
- The line `- Every checkpoint has a task; every task owns a file and has a criterion.` becomes: ``- Every checkpoint has a task; every task owns a file and has a criterion. Every task has a non-empty `rules`, each rule names a test, and no two rules of one task name the same test.``
- The line `- Each criterion names one test and one intent that the test would catch.` becomes: `- Each criterion names one test and one intent that the test would catch, and each rule names the one test that holds it.`

`skills/builder/SKILL.md`: the line ``- Every rule in the task's section gets a test, and that test's name carries the pattern of its criterion.`` becomes: ``- Write one test for each record in the task's `rules`. Its name is exactly the record's `test`, written once as one string literal in a test file the task owns, and it fails when that rule is broken. Before the review Selfwind runs each one by that name, and a missing or failing one sends the task back.``

`skills/reviewer/SKILL.md`: the line ``- A rule of a task's section that no test covers.`` becomes: ``- A record of a task's `rules` whose test would still pass with that rule broken, and a rule that a task's section states and its `rules` do not list. A sentence a task writes into a documentation file is no rule.``

`skills/plan-reviewer/SKILL.md`:

- The line that starts `A builder gets the Goal` becomes: ``A builder gets the Goal, Read first, How it runs, one task section and the records of that task, and nothing else. After the build Selfwind runs the test each record of a task's `rules` names, and a reviewer fails the checkpoint for every rule of a task section that `rules` does not hold. Name now what would fail then.``
- The line that starts `- Every rule it states:` becomes: ``- Every rule it states: each refusal, each exit code, each "otherwise", each sentence that says what the code does. It must stand in the task's `rules`, with the full name of a test that fails when that rule is broken, and the section must say which owned test file holds that test. A rule with no such test is a reason.`` The pinned text `A rule with no such test is a reason.` stays whole.

Tests:

- `test/builder-skill.test.ts`, `test/reviewer-skill.test.ts` and `test/plan-reviewer-skill.test.ts`: in the line-for-line array of each, change the same lines to the new text. The tests `builder skill: the file is this text, line for line`, `reviewer skill: the file is this text, line for line` and `plan reviewer skill: the file is this text, line for line` then hold each new line.
- `test/lead-limits.test.ts`: a new test `lead rules: the lead skill names the field rules of a task, its record of rule and test, and that each rule names the one test that holds it`. It checks that the lead skill holds each of the three new lines above in full.
- `test/skills.test.ts` keeps passing: no skill goes over 80 lines.

## Checkpoints

```json
[
  {"id":"c1","title":"Rules are a checked field and the driver runs their tests before the review","delivers":"selfwind check refuses a plan whose task has a rule without a test name, selfwind add and the planner refuse a new plan whose task has no rules, a plan without the field still loads and proves, and the driver sends a task whose named test is missing or failing back to its builder before any review, with the rule named. npm test passes.","use":["node","--test","--test-name-pattern","plan rules no test","--test-name-pattern","rules run back","test/plan-rules.test.ts","test/run.test.ts"],"status":"done","commit":"fc4c6c062026b52702f816461586ab01ebd6c57c","evidence":"2026-12-04T21:33:36.070Z: 11 of 11 criteria proved. Tokens 4266437, wall clock 3334 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, t3 haiku/low, t4 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"The skills write, build and grade rules by their tests","delivers":"The lead writes each rule of a task with its test name, the builder builds one test per rule with that exact name, and the reviewer and plan reviewer check each test against its rule and that no section states a rule outside the list.","use":["node","--test","test/lead-limits.test.ts","test/builder-skill.test.ts","test/reviewer-skill.test.ts","test/plan-reviewer-skill.test.ts","test/skills.test.ts"],"status":"done","commit":"3882c2bb9c33fb676f60bc1a76f8ea6ca2a91e16","evidence":"2026-12-04T21:34:55.896Z: 4 of 4 criteria proved. Tokens 337192, wall clock 79 s, human touches 0. Levels: t5 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. `selfwind add` checks this plan. It is written in the format of today's main, so its tasks carry no `rules`.
2. In c1, t1 and t2 build side by side. t3 waits for both. t4 waits for t1 and runs `npm test` in its scratch to find the fixtures that need rules.
3. The driver proves the criteria, a reviewer reads the diff, and the `use` command runs. The `use` command runs `bin/selfwind.ts check` as a child process, and runs `runPlan` on a throwaway repo whose build leaves a named test out.
4. c2 changes only the skills and their tests. The ship runs `npm test`, which must pass.
5. The rule check runs `node --test` with the TAP reporter, as the tests of this repo do. A repo with another test runner is left for later.

## The proof

```json
[
  {"id":"rules-no-test","task":"t1","claim":"selfwind check refuses a plan whose task has a rule without a test name, and names the rule.","test":["node","--test","--test-name-pattern","plan rules no test","test/plan-rules.test.ts"],"mutation":{"file":"src/plan.ts","intent":"Accept a rule whose test is missing or blank instead of reporting that it names no test.","find":"if (!isStr(test) || test.trim() === '') {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-04T21:33:11.865Z test 313 ms, changed run exit 1"},
  {"id":"rules-old","task":"t1","claim":"A plan whose tasks have no rules field loads without errors and selfwind check exits 0 on it.","test":["node","--test","--test-name-pattern","plan rules old","test/plan-rules.test.ts"],"mutation":{"file":"src/plan.ts","intent":"In Rule 1 accept only a task with the field rules, so a task without it is refused.","find":"(sameKeys(t, TASK_KEYS) || sameKeys(t, RULE_TASK_KEYS))","replace":"sameKeys(t, RULE_TASK_KEYS)"},"status":"passed","evidence":"2026-12-04T21:33:12.202Z test 200 ms, changed run exit 1"},
  {"id":"rules-new","task":"t1","claim":"checkNewPlan refuses a task without rules and accepts it with one valid rule.","test":["node","--test","--test-name-pattern","plan rules new","test/plan-rules.test.ts"],"mutation":{"file":"src/align.ts","intent":"Leave the check for tasks without rules out of checkNewPlan.","find":"if (!('rules' in t)) errors.push(","replace":"if (false) errors.push("},"status":"passed","evidence":"2026-12-04T21:33:12.461Z test 126 ms, changed run exit 1"},
  {"id":"rules-twice","task":"t1","claim":"Two rules of one task that name the same test are refused, and the same name in two tasks is not.","test":["node","--test","--test-name-pattern","plan rules twice","test/plan-rules.test.ts"],"mutation":{"file":"src/plan.ts","intent":"Skip the error for two rules of one task that name the same test.","find":"if (count > 1) bad(","replace":"if (count > 9) bad("},"status":"passed","evidence":"2026-12-04T21:33:12.819Z test 140 ms, changed run exit 1"},
  {"id":"rules-missing","task":"t2","claim":"A rule whose test name stands in no owned file is a miss, and nothing runs.","test":["node","--test","--test-name-pattern","rules check missing","test/rules.test.ts"],"mutation":{"file":"src/rules.ts","intent":"Treat a name that stands in no owned file as found once.","find":"if (count === 0) return","replace":"if (count === 0 && false) return"},"status":"passed","evidence":"2026-12-04T21:33:13.126Z test 122 ms, changed run exit 1"},
  {"id":"rules-twice-found","task":"t2","claim":"A test name that stands more than once in the owned files is a miss that says how often it stands.","test":["node","--test","--test-name-pattern","rules check twice","test/rules.test.ts"],"mutation":{"file":"src/rules.ts","intent":"Accept a name that stands more than once as found.","find":"if (count > 1) return","replace":"if (count > 99) return"},"status":"passed","evidence":"2026-12-04T21:33:13.487Z test 139 ms, changed run exit 1"},
  {"id":"rules-failing","task":"t2","claim":"A named test that fails is a miss that says it does not pass.","test":["node","--test","--test-name-pattern","rules check fails","test/rules.test.ts"],"mutation":{"file":"src/rules.ts","intent":"Take every finished run as passing.","find":"if (r.code !== 0) return","replace":"if (r.code !== 0) return null; if (r.code !== 0) return"},"status":"passed","evidence":"2026-12-04T21:33:13.927Z test 217 ms, changed run exit 1"},
  {"id":"rules-none-ran","task":"t2","claim":"A run that passes no test, such as a skipped one, is a miss that says it ran no test.","test":["node","--test","--test-name-pattern","rules check none ran","test/rules.test.ts"],"mutation":{"file":"src/rules.ts","intent":"Accept a run whose pass count is 0.","find":"[1-9]","replace":"[0-9]"},"status":"passed","evidence":"2026-12-04T21:33:14.372Z test 223 ms, changed run exit 1"},
  {"id":"rules-escape","task":"t2","claim":"A passing named test with parentheses in its name gives no miss, because the name is escaped in the pattern.","test":["node","--test","--test-name-pattern","rules check pass","test/rules.test.ts"],"mutation":{"file":"src/rules.ts","intent":"Pass the name to --test-name-pattern without escaping it.","find":"escapeName(name), file","replace":"name, file"},"status":"passed","evidence":"2026-12-04T21:33:14.812Z test 217 ms, changed run exit 1"},
  {"id":"rules-run-back","task":"t3","claim":"A build whose named test is missing goes back to its builder before any review, with the rule named in its note.","test":["node","--test","--test-name-pattern","rules run back","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the call to checkRules out of the prove step, so it finds no miss.","find":"    if (misses.length > 0) {","replace":"    if (misses.length > 0 && false) {"},"status":"passed","evidence":"2026-12-04T21:33:19.206Z test 2665 ms, changed run exit 1"},
  {"id":"rules-fixture-add","task":"t4","claim":"The fixture plan of the add tests gives its task rules, so selfwind add accepts it.","test":["node","--test","--test-name-pattern","add: a checked plan lands in plans/","test/add.test.ts"],"mutation":{"file":"test/add.test.ts","intent":"Drop the rules field from the task record of the fixture plan.","find":", rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];","replace":" }];"},"status":"passed","evidence":"2026-12-04T21:33:20.216Z test 659 ms, changed run exit 1"},
  {"id":"skill-lead-rules","task":"t5","claim":"The lead skill names the field rules, its record of rule and test, and that each rule names the one test that holds it.","test":["node","--test","--test-name-pattern","lead rules","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Drop `rules` from the list of task fields in the Task line.","find":"`why`, `rules`. `owns`","replace":"`why`. `owns`"},"status":"passed","evidence":"2026-12-04T21:34:15.897Z test 118 ms, changed run exit 1"},
  {"id":"skill-builder-rules","task":"t5","claim":"The builder skill says to write one test per rule, named exactly by the rule's test, in a file the task owns.","test":["node","--test","--test-name-pattern","builder skill: the file is this text","test/builder-skill.test.ts"],"mutation":{"file":"skills/builder/SKILL.md","intent":"Say that the test name carries the pattern of its criterion instead of being exactly the record's test.","find":"Its name is exactly the record's `test`,","replace":"Its name carries the pattern of its criterion,"},"status":"passed","evidence":"2026-12-04T21:34:16.134Z test 113 ms, changed run exit 1"},
  {"id":"skill-reviewer-rules","task":"t5","claim":"The reviewer skill fails a rule whose test would pass with the rule broken, and a rule in a section that rules do not list.","test":["node","--test","--test-name-pattern","reviewer skill: the file is this text","test/reviewer-skill.test.ts"],"mutation":{"file":"skills/reviewer/SKILL.md","intent":"Drop the clause about a rule that a task's section states and its rules do not list.","find":", and a rule that a task's section states and its `rules` do not list.","replace":"."},"status":"passed","evidence":"2026-12-04T21:34:16.461Z test 200 ms, changed run exit 1"},
  {"id":"skill-plan-reviewer-rules","task":"t5","claim":"The plan reviewer skill asks that each rule stands in the task's rules with the full name of its test.","test":["node","--test","--test-name-pattern","plan reviewer skill: the file is this text","test/plan-reviewer-skill.test.ts"],"mutation":{"file":"skills/plan-reviewer/SKILL.md","intent":"Drop the sentence part that the rule must stand in the task's rules.","find":"It must stand in the task's `rules`, with the full name of a test that fails when that rule is broken, and the section must say which owned test file holds that test.","replace":"It must name a test that fails when that rule is broken."},"status":"passed","evidence":"2026-12-04T21:34:16.687Z test 108 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the records of each checkpoint and the diff, and checks these points:

- Each test really tests its claim, and each mutation changes behaviour.
- Nothing changed outside the owned files.
- The pinned text `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }` still stands exactly once in `src/run.ts`. The pinned text `A rule with no such test is a reason.` still stands exactly once in `skills/plan-reviewer/SKILL.md`.
- A task without `rules` still loads through `loadPlan` and `acceptReplan`. Only `checkNewPlan` asks for the field.
- t4 changed only fixture plans (it added `rules` fields) and no assertion. A fixture that a driver test runs names, in each rule, a test that its fake build writes.
- The lead skill has no more lines than before, and every skill keeps to 80 lines.

Hand over: the plan file, the ledger and git hold the whole state.

Left out on purpose:

- `selfwind prove` does not run the rule check. The driver runs it in its prove step, so a plan proved by hand checks its criteria only.
- The rule check runs tests through `node --test`. A repo with another test runner needs its own command later.
- The plans already in `plans/` get no `rules`. They load and prove as before.
- A rule miss writes no ledger line. The note to the builder names it.
