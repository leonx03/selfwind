# Plan 0031: the plans are a decision record

## Goal

The plans in `plans/` become a decision record: what a shipped plan states either still holds, or the plan says at its end that a later plan replaced it (issue #62). Since 2026-11-30 a later plan may change a line that a criterion of an older plan pins with its `find`; `selfwind prove` on the older plan then fails on that criterion, and nothing in the older plan says so, so a reader has to go through every later plan to know what is still true. With this plan an older plan gets a last section, Replaced, with one line per replaced criterion: the criterion id, the id of the plan that replaced it, and the new rule in one sentence. Only criteria are marked this way, and the rest of the older plan stays as it was built. `selfwind prove` does not run a criterion that its own plan names there, does not count it, and prints that it was replaced and by which plan. The proof of a checkpoint fails when the line of a criterion of another plan no longer stands exactly once in a file that the tasks of the checkpoint own, unless that plan names the criterion under Replaced; the failure names the plan and the criterion, a criterion with an empty `find` is not checked, and the driver takes the exit code of `selfwind prove` as part of the proof. The plan skill tells the planner the rule, and so does the lead skill, because the planner of a goal in the queue reads the lead skill and not the plan skill: a plan that changes a pinned line names its criterion under Pinned lines, and the task that changes the line adds the Replaced line to the older plan, so one commit holds both. The cases of today are cleaned up here: every criterion of a shipped plan whose line a later plan changed gets its line, with the plan found with git, and `ship-parked-release` of plan 0001, replaced by plan 0006, is one of them. It works when `selfwind prove plans/0001-the-loop.md c7` exits with 0 and says that `ship-parked-release` was replaced by `0006-cut-off-ship`; when no plan on main has a criterion whose line is gone without a Replaced line; and when a demo checkpoint that changes a pinned line of another plan fails its proof with a line that names that plan and criterion, and passes once the older plan has the Replaced line.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: copy the helpers you need.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind plan` or `selfwind act`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory: it writes the plan file when a criterion fails. A test starts `bin/selfwind.ts prove` only in a directory of its own under `os.tmpdir()`.
  - No test that exists today is renamed, removed or changed, with three exceptions: the constant `AGREED` of `test/plan-skill.test.ts` gets one line (t4), and `test/lead-limits.test.ts` (t4) and `test/run.test.ts` (t3) each get one test at their end.
  - Every text under "Pinned lines" stays in its file exactly as it is, exactly once. Criteria of earlier plans change these texts. This plan changes none of them, so no task of it adds a Replaced line for its own change.
- The section Replaced of a plan file. It is the last section of the file: one empty line, the heading, one empty line, then one line per replaced criterion, and nothing after them. A line has the form `- <criterion id>, replaced by <plan id>: <the new rule in one sentence>`. The plan id is the file name of the plan without `.md`. Both ids match `^[a-z0-9][a-z0-9.-]*$`. The end of a plan file with one such line:

```text
Hand over: the plan file and git are the whole state.

## Replaced

- ship-parked-release, replaced by 0006-cut-off-ship: A merge that is in place ends the call only when the ledger says that the ship ran to its end.
```

- The shapes of `src/replaced.ts`. t1 writes them, t2 and t5 import them:
  - `interface Replaced { criterion: string; plan: string; rule: string }`
  - `interface Broken { plan: string; criterion: string; file: string }`
  - `replacedOf(text: string): Replaced[]` gives the records of the section Replaced of one plan text, in the order of their lines.
  - `brokenPins(root: string, own: string, files: string[] | null): Broken[]` gives every criterion of the plans in `<root>/plans`, the plan with the id `own` left out, whose `find` does not stand exactly once in its `mutation.file` and that its plan does not name under Replaced. With a list as `files` only criteria whose `mutation.file` is in the list are checked, and with null all are. A criterion with an empty `find` is never checked.
- The two new lines of `selfwind prove`. t2 prints them, and the test of t3 reads the second:
  - `REPLACED <criterion id> by <plan id>`
  - `PINNED <plan id> <criterion id>: its line does not stand exactly once in <file>, and plans/<plan id>.md does not name it under Replaced`
- Pinned lines, by file. Each text is one line of the file as it stands there:

`src/cmd/prove.ts`:

```text
writeFileSync(file, text);
return proved === criteria.length ? 0 : 1;
let status: 'passed' | 'failed' = 'failed';
env: cleanEnv(process.env)
c.evidence = wasPassed && status === 'passed' && priorEvidence !== null ? priorEvidence : evidence;
```

`src/run.ts`:

```text
const cp = plan.checkpoints.find((c) => c.status === 'open');
if (findings.length > 0) {
if (verdict.pass) { st.review = 'passed'; return; }
if (outcome === 'limited') {
append(ledger, { kind: 'review'
if (opts.answered !== undefined && !answerUsed) {
for (const t of tasks) addNote(t.id,
const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}`
...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
${reviewerBrief(planText(), cp.id, diff, said)}
skipped.set(taskId, parseSkipped(replies.get(taskId) ?? ''));
const shown = filesSection(files, 'The files the diff names, as they stand after the build.', 'Not there any more');
...readingFields(r.limits),
const builders = modelsOf(config, 'builder');
const reviewers = modelsOf(config, 'reviewer');
const leads = modelsOf(config, 'lead');
const bin = BIN;
const bin = BIN.replace(
const fresh = parseActions(replies.get(taskId) ?? '').filter((a) => !asked.has(`action-${a.id}`));
```

`skills/plan/SKILL.md`: the heading of step 1, the line `Then stop and wait. Go on only after the human says yes.` and the bullet that starts with `- Plan the smallest change that reaches the goal:`.

`skills/lead/SKILL.md`: `name: lead`, `A new plan has at most 2 checkpoints`, the line that starts with `Plan the smallest change that reaches the goal.` and the fence line that opens the `actions` block.

- What exists, read on 2026-12-02 with plan 0028 as the last plan shipped on main; plans 0029 and 0030 are planned and not built:
  - `src/cmd/prove.ts`: `main(args)` takes `<plan> [checkpoint]`, and the current directory is the repo root. A missing argument or a file that cannot be read gives 2, errors of `loadPlan` give 1, an unknown checkpoint gives 2. It takes the criteria of the named checkpoint, or of every `open` checkpoint when none is named, in the order of the plan. For each it prints `PASS <id>`, `FAIL <id> mutation: not pinned` or `FAIL <id> <step>: <detail>`, sets the status and the evidence, sets a `done` checkpoint with a failed criterion back to `open`, and writes the plan file. A criterion that was `passed` and still proves keeps its evidence, so the file stays byte for byte the same. Its last line is `<n> of <m> proved`, and it returns 0 only when n equals m.
  - `src/proof.ts`: a `find` stands exactly once in a text when `text.indexOf(find) !== -1` and `text.indexOf(find) === text.lastIndexOf(find)`. `run(argv, opts)` resolves with `{ code, timedOut, ms, output }`; `output` is the last 2000 characters.
  - `src/plan.ts`: `loadPlan(text)` gives `{ plan, errors }`. `plan` is null only when the structure cannot be read. A heading that is not one of the seven names is not counted, so a plan with a last section Replaced passes `selfwind check` as the code is today. `writePlan` changes the three data blocks and no other byte. A `Task` has `id`, `checkpoint` and `owns`; a `Criterion` has `id`, `task`, `mutation` with `file`, `intent`, `find` and `replace`, `status` and `evidence`.
  - `src/paths.ts`: `safePath(p)` is true for a relative path with forward slashes and no `.` or `..` part.
  - `src/run.ts`, `proveStep`: it starts `selfwind prove <plan file> <checkpoint id>` in the work tree as `const r = await runProcess([process.execPath, bin, 'prove', planFile, cp.id], ...)` and then reads the plan file: `const failed = loadCurrent().criteria.filter((c) => ids.has(c.task) && c.status !== 'passed');`. The next line is `if (failed.length === 0) { st.proof = 'passed'; return; }`, so the exit code of `selfwind prove` is not looked at. Otherwise it sets `st.proof = 'failed'`, blames the tasks of the failed criteria and gives each the note `not proved: <ids>` and the output. An empty `st.blamed` sends every task of the checkpoint one level up.
  - `test/cli.test.ts` has, not exported: `MODULE` (a module with `return a + b;` and the line `export const label = 'sum';`), `TEST`, `TASK` (`t1`, owns `thing.mjs` and `thing.test.mjs`), `CHECKPOINT` (`c1`, open), `CRITERION` (`add-sum`, pinned on `return a + b;`), `block`, `planText(criteria, tasks, checkpoints)`, `cli(cwd, ...args)`, which starts `bin/selfwind.ts` without `NODE_TEST_CONTEXT`, `inFixture` and `readPlan`. A text of `planText` ends with `Hand over.` and one line break.
  - `test/run.test.ts` has `planFor(spec)`, `withRepo`, `fakeStart(calls, behave)`, `normal`, `runOpts`, `ladderCfg`, `TWO_LEVELS`, `ONE_CP`, `TWO_TASKS` (one checkpoint `c1` with the tasks `t1` and `t2`), `buildsOf(calls, task)` (the builder sessions of one task, in their order) and `PLAN` (`plans/p1.md`). `planFor` gives task `<id>` the files `src/<id>.js` and `test/<id>.test.js`. For a `done` checkpoint its criterion `<id>-run` is `passed` and pinned, and the text holds `"find": "return 1;"`. `normal` builds a module with one `return 1;` and pins it. Its test `a failed proof steps the task up one level with the proof output as its note` shows how the second build is read.
  - `skills/plan/SKILL.md` has 65 lines, and `test/plan-skill.test.ts` holds it line for line in the template text `AGREED`, with each backtick written as a backslash and a backtick. `skills/lead/SKILL.md` has 65 lines; its section `Plan rules` has three paragraphs, the second starts with `Plan the smallest change` and the third with `On a re-plan`. `test/lead-limits.test.ts` has two tests, and `lead smallest change` shows how a sentence is held to a line of its own in that section. `test/skills.test.ts` holds each role skill to 80 lines.
  - `src/cmd/start.ts` gives the planner of a goal the lead skill, and `src/cmd/plan.ts` gives a plan session the plan skill with the lead skill as its plan form.
  - No plan file has a section Replaced today.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The section Replaced and the pins of other plans: read both, write nothing","owns":["src/replaced.ts","test/replaced.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"selfwind prove skips a replaced criterion and fails on a broken pin of another plan","owns":["src/cmd/prove.ts","test/prove-replaced.test.ts"],"waits":["t1"],"why":"It imports replacedOf and brokenPins of src/replaced.ts, which t1 writes."},
  {"id":"t3","checkpoint":"c1","title":"The driver takes the exit code of selfwind prove as part of the proof","owns":["src/run.ts","test/run.test.ts"],"waits":["t2"],"why":"Its test runs the real prove through the driver, and only the prove of t2 prints a PINNED line and exits with 1 for it."},
  {"id":"t4","checkpoint":"c1","title":"The plan skill and the lead skill tell the planner what a changed pinned line needs","owns":["skills/plan/SKILL.md","skills/lead/SKILL.md","test/plan-skill.test.ts","test/lead-limits.test.ts"],"waits":[],"why":""},
  {"id":"t5","checkpoint":"c2","title":"Every criterion of today whose line a later plan changed gets its Replaced line","owns":["plans/0001-the-loop.md","plans/0002-add-a-version-command-that-prints-the.md","plans/0003-loose-ends.md","plans/0004-when-a-review-fails-append-a-line-to-the.md","plans/0005-answer-reaches-the-lead.md","plans/0006-cut-off-ship.md","plans/0007-the-queue.md","plans/0008-the-plan-session.md","plans/0009-answers-on-disk.md","plans/0010-one-builder.md","plans/0011-the-daemon.md","plans/0012-the-signal.md","plans/0013-status-all.md","plans/0014-refuse-a-new-plan-with-more-than-2.md","plans/0015-seat-readings.md","plans/0016-plan-review.md","plans/0017-pins-command.md","plans/0018-read-once.md","plans/0019-least-new-code.md","plans/0020-review-with-files.md","plans/0021-most-room.md","plans/0022-readme-top.md","plans/0023-readme-short.md","plans/0024-models-per-role.md","plans/0025-javascript-package.md","plans/0026-pip-package.md","plans/0027-manual-actions-a-plan-can-name-steps.md","plans/0028-when-a-manual-action-fails-its-error.md","plans/0029-publish-selfwind-to-npm-and-pypi-when.md","plans/0030-give-the-planner-a-deadline-of-its-own.md","test/plans-record.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/replaced.ts` and `test/replaced.test.ts` are new. `src/replaced.ts` exports `Replaced`, `Broken`, `replacedOf` and `brokenPins` as Read first gives them.

- The lines of `src/replaced.ts` that start with `import` are the four below and no other, and the file holds neither `import(` nor `require(`. So neither function has a way to write a file or to start a process. (`broken pins`)

```text
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan } from './plan.ts';
import { safePath } from './paths.ts';
```

`replacedOf(text)`:

- `\r\n` is read as `\n`, and the text is taken line by line. (`replaced lines`)
- A fenced block opens at a line that starts with three backticks and closes at the next line that is exactly three backticks. A line of a fenced block, its opening and its closing line included, is neither a heading nor a record. (`replaced lines`)
- The section starts after the first line outside a fenced block that is exactly `## Replaced`. It ends before the next line outside a fenced block that starts with `## `, or at the end of the text. A text without that heading gives the empty list. (`replaced lines`)
- A line of the section is a record when the whole line matches `^- ([a-z0-9][a-z0-9.-]*), replaced by ([a-z0-9][a-z0-9.-]*): (.*)$` and its third part, without the white space at its ends, is not empty. The record is `criterion` from the first part, `plan` from the second and `rule` from the third without the white space at its ends. (`replaced lines`)
- Every other line of the section gives nothing, and the records come in the order of their lines. (`replaced lines`)

The test `replaced lines` calls `replacedOf` with texts it writes itself:

1. A text with the heading `## Goal`, the line `- early-one, replaced by 0002-b: a line before the section.` under it and no heading Replaced gives the empty list.
2. The same text followed by the heading Replaced, an empty line, the line `- add-old, replaced by 0002-new: add sums again.`, the line `Some words.` and the line `- label-sum, replaced by 0003-later.one:   the label is total.  ` gives exactly two records: `add-old`, `0002-new`, `add sums again.` and `label-sum`, `0003-later.one`, `the label is total.`
3. That text with every line break as `\r\n` gives the same two records.
4. Each of these lines, alone in the section, gives nothing: `- add-old replaced by 0002-new: no comma`, `- Add-old, replaced by 0002-new: an upper-case letter`, `- add-old, replaced by 0002-new:`, `- add-old, replaced by 0002-new:    `, `  - add-old, replaced by 0002-new: indented` and `* add-old, replaced by 0002-new: a star`.
5. A record line that stands after a later heading `## Notes` gives nothing, and the record before that heading counts.
6. A heading Replaced inside a fenced block starts no section. In a real section, a record line inside a fenced block gives nothing, and a record line after the closing line of that block counts.

`brokenPins(root, own, files)`:

- The plans are the files directly in `<root>/plans` whose names end in `.md`, in the order `sort()` gives their names. The id of a plan is its file name without `.md`. A root without a directory `plans` gives the empty list. (`pins scope`)
- The plan whose id is `own` is left out. (`pins scope`)
- A file for which `loadPlan` gives `plan: null` is left out. The `errors` of `loadPlan` are not looked at. (`pins scope`)
- The criteria of a plan are taken in the order of its list. A criterion is not checked when its `mutation` is not an object whose `file` and `find` are strings, when its `find` is the empty text, or when `files` is a list that does not hold its `mutation.file`. (`pins scope`)
- A criterion is not checked when `replacedOf` of the text of its plan has a record with its id. (`broken pins`)
- A checked criterion holds when `safePath(mutation.file)` is true, the file `<root>/<mutation.file>` can be read, and `find` stands exactly once in its text read as UTF-8, by the rule of `src/proof.ts` that Read first gives. A path that is not safe is not read. (`broken pins`)
- Every checked criterion that does not hold gives one record with the plan id, the criterion id and `mutation.file`, in the order of the plans and, inside a plan, of its criteria. With `files` null every file counts. (`broken pins`)

Both tests build plan texts with their own copies of `block` and `planText` of `test/cli.test.ts`. Their root is a directory `repo` inside the fresh directory.

The test `broken pins`: `repo/a.txt` holds `one\ntwo\ntwo\n`, and `secret.txt` in the fresh directory, above the root, holds `one`. `repo/plans/0001-a.md` is a plan with one task that owns `a.txt` and `gone.txt`, one `done` checkpoint and six `passed` criteria, in this order: `once` (file `a.txt`, find `one`), `twice` (`a.txt`, `two`), `none` (`a.txt`, `three`), `no-file` (`gone.txt`, `x`), `marked` (`a.txt`, `four`) and `outside` (`../secret.txt`, `one`). Its text ends with a section Replaced that holds the line `- marked, replaced by 0002-b: four is gone.` `repo/plans/0002-b.md` is a plan with the one criterion `b-none` (`a.txt`, `five`). `brokenPins(<repo>, '', null)` is exactly these five records in this order: `0001-a twice a.txt`, `0001-a none a.txt`, `0001-a no-file gone.txt`, `0001-a outside ../secret.txt` and `0002-b b-none a.txt`. Afterwards `a.txt` and the two plan files have the bytes they had.

The test `broken pins` also reads `src/replaced.ts`, which it finds from its own place with `join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'replaced.ts')`, with `\r\n` read as `\n`. It asserts that the lines that start with `import` are, sorted, exactly the four lines above, sorted, and that the text holds neither `import(` nor `require(`.

The test `pins scope` uses the same fixture and adds these files. It imports `loadPlan` from `../src/plan.ts` for the one assertion about `0005-e.md`:

- `repo/plans/0003-c.md`, an open plan whose one criterion has `a.txt` as its file and the empty text as `find` and `replace`.
- `repo/plans/notes.md` with the text `hello`.
- `repo/plans/list.txt` with the text of `0002-b.md`.
- `repo/plans/0004-d.md`, a plan text with three criterion records, none of which may give a record: `d-bare` has no `mutation` field; `d-file` has a `mutation` whose `file` is the number 7 and whose `find` is `nine`; `d-find` has a `mutation` whose `file` is `a.txt` and whose `find` is the number 7.
- `repo/plans/0005-e.md`, a plan text with the task and the checkpoint of `0002-b.md` and the one criterion `e-none` (`a.txt`, `six`), which names the task `no-such`, a task the plan does not have. The test asserts that `loadPlan` of this text gives a plan that is not null and at least one error: a plan with errors is still checked.

It asserts:

1. `brokenPins(<repo>, '', null)` is the five records of the test `broken pins` and then `0005-e e-none a.txt`, six records and no more.
2. `brokenPins(<repo>, '0001-a', null)` is the record of `0002-b` and then the record of `0005-e`.
3. `brokenPins(<repo>, '', ['gone.txt'])` is the one record of `no-file`, and `brokenPins(<repo>, '', [])` is the empty list.
4. `brokenPins` of a fresh directory without `plans` is the empty list.
5. The order of the plans does not come from the file system. The test takes the default export of `node:fs` and `syncBuiltinESMExports` of `node:module`. It sets `readdirSync` of that object to a function that counts its calls, calls the real function with the same arguments and gives its list reversed, and then calls `syncBuiltinESMExports()`, so that the `readdirSync` that `src/replaced.ts` imported is the new one. `brokenPins(<repo>, '', null)` is then the six records of assertion 1 in the same order, and the count is at least one. In a `finally` the test puts the real function back and calls `syncBuiltinESMExports()` again.

The test names in `test/replaced.test.ts`:

- `replaced lines: the section Replaced gives one record per line of the form, and no line outside it or in another form counts`
- `broken pins: a criterion whose text does not stand exactly once in its file is reported, unless its plan names it under Replaced`
- `pins scope: the plan named as own, a file that is not asked for, an empty find and a file that is no plan are left out`

### t2

`src/cmd/prove.ts` changes and `test/prove-replaced.test.ts` is new. `test/cli.test.ts` and `test/cleanroom.test.ts` do not change and stay green: they run `prove` in a directory without `plans`, where nothing of the second part below applies. `src/cmd/prove.ts` imports `replacedOf` and `brokenPins` from `../replaced.ts`. Its `summary`, its usage and its refusals stay as they are. The five pinned lines of the file stay: `criteria` may become the list without the replaced criteria, and a broken pin may return 1 on a line of its own before the pinned `return`.

Replaced criteria:

- The records are `replacedOf` of the text of the plan file as it is read at the start. For a criterion id that two records name, the first counts. (`replaced named`)
- The criteria of the chosen checkpoints are gone through in the order of the plan, as today. A criterion that a record names is not run: neither its test nor its change. (`replaced skipped`)
- For it `prove` prints `REPLACED <criterion id> by <plan id>` at its place in that order. (`replaced named`)
- Its record keeps its status and its evidence, its checkpoint keeps its status, and the plan file is not written for it. (`replaced skipped`)
- It counts in neither number of the last line. The last line is `<n> of <m> proved`, with `m` the number of chosen criteria that are not replaced. When at least one chosen criterion is replaced the line goes on with `, <k> replaced`, and without one it is as today. (`replaced skipped`)
- A record that names no chosen criterion prints nothing and changes nothing. (`replaced skipped`)

Pinned lines of other plans:

- After the last criterion `prove` calls `brokenPins(process.cwd(), own, files)`. `own` is the last part of the path of the `<plan>` argument, after its last `/` or `\`, without `.md` at its end. `files` holds every path in `owns` of the tasks of the chosen checkpoints: the named checkpoint, or every `open` one when none is named. (`pinned scope`)
- For each record it prints one line, `PINNED <plan id> <criterion id>: its line does not stand exactly once in <file>, and plans/<plan id>.md does not name it under Replaced`, after the lines of the criteria and before the last line. (`pinned line`)
- `prove` returns 0 only when every criterion that was run passed and no `PINNED` line was printed. Otherwise it returns 1. (`pinned line`)
- The criteria of the proved plan are decided and written as without the check, and the file of the other plan is not written. (`pinned line`)

The tests start `bin/selfwind.ts` as a process, with their own copies of `MODULE`, `TEST`, `TASK`, `CHECKPOINT`, `CRITERION`, `block`, `planText`, `cli` and `readPlan` of `test/cli.test.ts`. More records:

- `DONE` is `CHECKPOINT` with `status: 'done'`, `commit: 'abc1234'` and `evidence: 'by hand'`. `SUM` is `CRITERION` with `status: 'passed'` and `evidence: 'an old proof'`.
- `OLD` is a criterion `add-old` of task `t1`, `passed` with the evidence `an old proof`. Its test is `['node', '-e', "require('node:fs').writeFileSync('ran.txt', 'x')"]`, and its mutation has the file `thing.mjs`, the find `return a * b;` and the replace `return a - b;`. Its line is not in the module, and its test leaves `ran.txt` behind when it runs.
- `TAIL` is `'\n## Replaced\n\n- add-old, replaced by 0002-new: add sums again.\n'`.
- `LABEL` is a criterion `label-sum` of task `o1`, `passed` with the evidence `an old proof`. Its test is `['node', '--test', 'thing.test.mjs']`, and its mutation has the file `thing.mjs`, the find `export const label = 'sum';` and the replace `export const label = 'all';`. `O1` is a task `o1` of checkpoint `k1` that owns `thing.mjs`. `K1` is `DONE` with the id `k1`.
- `TIMES` is `LABEL` with the id `add-times`, the find `return a * b;` and the replace `return a - b;`. Its line is not in the module.

The test `replaced skipped`, each case in a directory of its own with `thing.mjs`, `thing.test.mjs` and `plan.md`:

1. `planText([SUM, OLD], [TASK], [DONE])` with `TAIL` at its end. `prove plan.md c1` exits with 0, `ran.txt` is not there, no line of stdout starts with `FAIL`, the last line of stdout that is not empty is `1 of 1 proved, 1 replaced`, and `plan.md` has the bytes it had.
2. The same plan without `TAIL`. It exits with 1, `ran.txt` is there, a line of stdout starts with `FAIL add-old mutation`, and `c1` is `open` in the file.
3. `planText([OLD], [TASK], [DONE])` with `TAIL`. It exits with 0, the last line is `0 of 0 proved, 1 replaced`, and the file has the bytes it had.
4. `planText([SUM], [TASK], [DONE])` with a section Replaced whose one line is `- no-such, replaced by 0002-new: nothing.` It exits with 0, the last line is `1 of 1 proved`, and no line starts with `REPLACED`.

The test `replaced named`, with the fixture of case 1 above:

1. The lines of stdout that are not empty are exactly `PASS add-sum`, `REPLACED add-old by 0002-new` and `1 of 1 proved, 1 replaced`.
2. With the criteria in the order `[OLD, SUM]` they are `REPLACED add-old by 0002-new`, `PASS add-sum` and `1 of 1 proved, 1 replaced`.
3. With a second line `- add-old, replaced by 0003-later: add subtracts.` at the end of the section, the line still says `by 0002-new`.

The test `pinned line` is the demo. Its directory holds `thing.mjs` as `MODULE` with `'sum'` replaced by `'total'`, `thing.test.mjs`, `plans/0001-old.md` as `planText([LABEL], [O1], [K1])` and `plans/0002-new.md` as `planText([CRITERION])`:

1. `prove plans/0002-new.md c1` exits with 1. The lines of stdout that are not empty are exactly `PASS add-sum`, then `PINNED 0001-old label-sum: its line does not stand exactly once in thing.mjs, and plans/0001-old.md does not name it under Replaced`, then `1 of 1 proved`. `add-sum` is `passed` in `plans/0002-new.md`, and `plans/0001-old.md` has the bytes it had.
2. The test adds `'\n## Replaced\n\n- label-sum, replaced by 0002-new: the label is total.\n'` to the end of `plans/0001-old.md`. `prove plans/0002-new.md c1` then exits with 0, no line starts with `PINNED`, and the last line is `1 of 1 proved`.
3. `prove plans/0001-old.md k1` then exits with 0, and its lines are exactly `REPLACED label-sum by 0002-new` and `0 of 0 proved, 1 replaced`.
4. A fresh directory as at the start of case 1, but with `plans/0001-old.md` as `planText([LABEL, TIMES], [O1], [K1])`: two broken pins. `prove plans/0002-new.md c1` exits with 1, and the lines of stdout that are not empty are exactly `PASS add-sum`, the `PINNED` line of case 1, `PINNED 0001-old add-times: its line does not stand exactly once in thing.mjs, and plans/0001-old.md does not name it under Replaced` and `1 of 1 proved`: one line for each record, in their order.

The test `pinned scope`. `OTHER` is `LABEL` with the file `other.mjs`, and `O2` is `O1` owning `other.mjs` instead; no file `other.mjs` exists. `T2` is a task `t2` of checkpoint `c2` that owns `other.mjs`, `C2` is `CHECKPOINT` with the id `c2`, and `X` is a criterion `other-x` of task `t2` with the file `other.mjs` and the empty text as `find` and `replace`:

1. A directory with `thing.mjs` as `MODULE`, `thing.test.mjs`, `plans/0001-old.md` as `planText([OTHER], [O2], [K1])` and `plans/0002-new.md` as `planText([CRITERION, X], [TASK, T2], [CHECKPOINT, C2])`. `prove plans/0002-new.md c1` exits with 0 and no line starts with `PINNED`: `c1` does not own `other.mjs`. `prove plans/0002-new.md c2` exits with 1, and a line of its stdout starts with `PINNED 0001-old label-sum: its line does not stand exactly once in other.mjs`.
2. In a fresh copy of that directory `prove plans/0002-new.md`, with no checkpoint, exits with 1 and prints that `PINNED` line: the files of every open checkpoint count.
3. A directory with `thing.mjs` whose label is `'total'`, `thing.test.mjs` and only `plans/0002-new.md`, as `planText([LABEL, CRITERION], [O1, TASK], [K1, CHECKPOINT])`. `prove plans/0002-new.md c1` exits with 0 and no line starts with `PINNED`: a plan is not checked against itself.
4. A fresh copy of the directory of case 3. The test writes the text of that plan once more, to the path that `join` of `node:path` gives for the directory and the name `.\plans\0002-new.md`, written with backslashes: on Windows that is the file `plans/0002-new.md` again, and on other systems it is a file with that name in the directory itself. `prove .\plans\0002-new.md c1`, with the argument written that way, exits with 0 and no line starts with `PINNED`: `own` is what stands after the last `\`, so the plan is still not checked against itself.

The test names in `test/prove-replaced.test.ts`:

- `replaced skipped: a criterion its plan names under Replaced is not run and not counted, and the plan file stays as it is`
- `replaced named: prove prints that a criterion was replaced and by which plan, at its place in the order of the plan`
- `pinned line: a checkpoint that changes a pinned line of another plan fails its proof with a line that names that plan and criterion, and passes once the older plan names it under Replaced`
- `pinned scope: only the files of the chosen checkpoints are checked, and a plan is not checked against itself`

### t3

`src/run.ts` changes in `proveStep` and nowhere else, and `test/run.test.ts` gets one test at its end. Of the pinned lines of `src/run.ts`, `const bin = BIN;` stands in `proveStep`: it stays.

- The proof of a checkpoint has passed only when no criterion of the checkpoint is left with another status than `passed`, as today, and `selfwind prove` also exited with the code 0. (`proof exit`)
- When every criterion of the checkpoint is `passed` and the exit code is not 0, `st.proof` is `failed`, `st.blamed` is the empty list, so every task of the checkpoint is built again one level up, and each task of the checkpoint gets the note `the proof failed`, a line break and the output of `prove`. (`proof exit`)
- When a criterion is not `passed`, everything is as today: the tasks of those criteria are blamed and get the note `not proved: <ids>` with the output. The tests that exist assert that and stay as they are.

The test `proof exit` uses the helpers of the file. `OLD` is `planFor({ cps: [{ id: 'k1', status: 'done' }], tasks: [{ id: 't1', cp: 'k1' }] })` with `"find": "return 1;"` replaced by `"find": "return 7;"`: a plan of another id whose criterion `t1-run` pins a line of `src/t1.js` that no build writes.

1. A repo with `plans/p1.md` as `planFor(TWO_TASKS)` and `plans/p0.md` as `OLD`, run with `fakeStart(calls, normal)` and `ladderCfg(TWO_LEVELS)`. The result has the state `parked`. Each of the tasks `t1` and `t2` has two builder sessions, read with `buildsOf`, and the second of each was on `sonnet`. The prompt of the second session of each of the two tasks holds `## Last attempt`, `the proof failed` and `PINNED p0 t1-run`: the broken line is in a file of `t1`, and `t2` gets the note too. No reviewer session ran.
2. The same repo, with `'\n## Replaced\n\n- t1-run, replaced by p1: the module returns one.\n'` at the end of `plans/p0.md`. The result is `{ state: 'done' }`, with one builder session for each of the two tasks and one reviewer session.

The test name: `proof exit: a checkpoint whose proof names a pinned line of another plan is built again with that line as its note, and is done once the older plan names the criterion under Replaced`

### t4

Two skills get one line each, `test/plan-skill.test.ts` changes in `AGREED` only, and `test/lead-limits.test.ts` gets one test at its end. Nothing else in the four files changes, and the pinned lines of both skills stay.

`skills/plan/SKILL.md`: in step 4, directly after the bullet `- A task section holds its signatures, its steps and the exact line a pin will change.`, this bullet stands, as one line. (`plan skill text`)

```text
- A plan that changes a line an older criterion pins names that criterion under Pinned lines. The task that changes the line owns the older plan file too and adds `- <criterion id>, replaced by <plan id>: <the new rule in one sentence>` to `## Replaced`, the last section of that file, so one commit holds both.
```

`test/plan-skill.test.ts`: `AGREED` gets the same line at the same place, with each of its backticks written as a backslash and a backtick, as the other lines of that text have them. The test `plan skill text: the file is the agreed text, line for line` is the test of this rule, and the other three tests of the file stay green: the file has 66 lines and its headings are the same.

`skills/lead/SKILL.md`: in the section `Plan rules`, this line stands as a paragraph of its own, with one empty line before and after it, between the paragraph that starts with `Plan the smallest change` and the one that starts with `On a re-plan`. (`lead replaced`)

```text
A plan that changes a line a criterion of an older plan pins names that criterion under Pinned lines in Read first. The task that changes the line owns the older plan file too and adds `- <criterion id>, replaced by <plan id>: <the new rule in one sentence>` to `## Replaced`, the last section of that file, so one commit holds both.
```

The new test in `test/lead-limits.test.ts` reads the skill as the test `lead smallest change` does. It asserts that the line above is a line of the file exactly once, that it stands between the heading `## Plan rules` and the next line that starts with `## `, after the line that starts with `Plan the smallest change` and before the line that starts with `On a re-plan`.

The test name: `lead replaced: the plan rules of the lead skill say that a plan which changes a pinned line names its criterion and adds the Replaced line to the older plan`

### t5

Plan files get a section Replaced at their end, and `test/plans-record.test.ts` is new. You own every plan file from 0001 to 0030, so that no case is out of reach. A file changes only when it has a case, and then only by the lines added at its end: no status, no evidence and no word of its text changes. `git diff --stat -- plans/` shows added lines only.

The cases. A case is a criterion that `brokenPins(<your working directory>, '', null)` gives: its line does not stand exactly once in its file any more. List them with a small script of your own in `.selfwind/` of your working directory, which is never promoted. It imports `brokenPins` from `../src/replaced.ts` and `loadPlan` from `../src/plan.ts` and prints, for each case, the plan, the criterion, the file and the `find` of the criterion. The list of that script decides, whatever plan files are in `plans/` when you build. Every case gets a line.

The plan that replaced a case, found with git. In the same script, for each case, run git with `spawnSync` and an argv array, so that no shell reads the text: `git log --format=%s -S <find> -- <file>`, with the `find` as one argument. It lists the subjects of the commits that changed how often the text stands in the file, newest first, and the first line is the commit after which it no longer stood exactly once:

- A subject `selfwind: <plan id> <task id>` names the plan: its second word is the plan id.
- A subject that starts with `Checkpoint ` and a number is a commit of plan 0001, which was led by hand: the plan id is `0001-the-loop`.
- Any other subject, or no commit at all: do not guess. Leave that case without a line and name it in `skipped`. The test below then fails, and that is right: only the owner can settle such a case.

The line. `- <criterion id>, replaced by <plan id>: <rule>`, where `<rule>` is one English sentence that says what holds now in place of the old claim, ends with a full stop and has no line break. Take it from the plan that replaced the criterion: its Goal, the task section that changes the line, or the note it wrote about the old criterion. When that plan names a criterion of its own that holds the new rule, the sentence names it. For a line that moved to another file the sentence says where it stands now.

What later plans wrote down about such cases, read on 2026-12-02. It helps with the sentences; the script and git decide, not this list:

- `plans/0006-cut-off-ship.md`, Read first and hand over: `ship-parked-release` of plan 0001. A merge that is in place ends the call only when the ledger says that the ship ran to its end; its criterion `ship-cut-off` holds that.
- `plans/0009-answers-on-disk.md`, hand over: `answer-gate` of plan 0001 is now `approvals-accepted` and `carry-gate-approved`; `answer-park-carried` of plan 0005 is now `carry-park-answer`; `answer-park-only` of plan 0005 is now `park-answers-only`.
- `plans/0018-read-once.md`, hand over: `planreview-still-failing` and `readme-plan-review` of plan 0016, whose lines went away with the second read of a plan.
- `plans/0023-readme-short.md`, hand over: twelve criteria whose line left `README.md` for `docs/commands.md`, where its criteria `commands-lines`, `commands-seats` and `commands-plan-line` hold the lines: `readme-start` and `readme-answer` of plan 0009, `readme-one-builder` of plan 0010, `readme-daemon` and `readme-repos` of plan 0011, `readme-signal` of plan 0012, `readme-status-all` of plan 0013, `readme-seats` of plan 0015, `readme-pins-line` of plan 0017, `readme-one-read` of plan 0018, `readme-session-room` and `readme-room` of plan 0021.
- `plans/0024-models-per-role.md`, hand over: `plan-session-model` of plan 0008; its criterion `plan-planner-pair` holds the new rule.

The section. In each plan file with at least one case, the end of the file becomes: the text it has, one empty line, the heading of the section as Read first shows it, one empty line, and the lines of its cases in the order of the criteria in its proof list, with one line break after the last. (`plans record`)

The test `plans record` reads the real plans of the repo, which it finds from its own place: `join(dirname(fileURLToPath(import.meta.url)), '..')`. It imports `replacedOf` and `brokenPins` from `../src/replaced.ts` and `loadPlan` from `../src/plan.ts`, starts no process and writes nothing. It asserts:

1. `brokenPins(<repo>, '', null)` is the empty list: every criterion whose line is gone has its line. (`plans record`)
2. For every file of `plans/` that ends in `.md` and has at least one record: each record names a criterion of that plan, no criterion twice, and a plan whose file `plans/<plan id>.md` is there; and a task of the plan it names owns the `mutation.file` of the replaced criterion, because a plan can only change a line of a file it owns. (`plans record`)
3. For every such file its text, with `\r\n` read as `\n`, ends with an empty line, the heading, an empty line, the lines `- <criterion>, replaced by <plan>: <rule>` of its records in their order and one line break: nothing follows the section, and no line of it is in another form. (`plans record`)
4. `plans/0001-the-loop.md` has a record with the criterion `ship-parked-release` and the plan `0006-cut-off-ship`. (`plans record`)

The test name: `plans record: every criterion whose line is gone is named under Replaced at the end of its plan, with a plan that owns the file`

## Checkpoints

```json
[
  {"id":"c1","title":"A replaced criterion is skipped, and a broken pin of another plan fails the proof","delivers":"selfwind prove does not run a criterion that its plan names in its last section, Replaced, does not count it, and prints by which plan it was replaced. It prints one PINNED line and exits with 1 when the line of a criterion of another plan no longer stands exactly once in a file the proved checkpoint owns and that plan does not name the criterion under Replaced. The driver counts such a proof as failed and builds the tasks again with that line as their note. The plan skill and the lead skill tell the planner the rule.","use":["node","--test","--test-name-pattern","pinned line","test/prove-replaced.test.ts"],"status":"done","commit":"6bca19be4233fcdd3998a3ec1268b6d6b00b2bcf","evidence":"2026-12-02T02:39:52.459Z: 10 of 10 criteria proved. Tokens 1733430, wall clock 485 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, t3 haiku/low, t4 haiku/low, reviewer sonnet/medium."},
  {"id":"c2","title":"The plans of this repo say which of their criteria were replaced","delivers":"Every criterion in plans/ whose line a later plan changed is named in the section Replaced at the end of its plan, with the plan that changed it and the new rule in one sentence. selfwind prove on checkpoint c7 of plan 0001 exits with 0 and says that ship-parked-release was replaced by 0006-cut-off-ship, and a test of the suite fails when a criterion loses its line without such a line.","use":["node","bin/selfwind.ts","prove","plans/0001-the-loop.md","c7"],"status":"done","commit":"ec42e210d20e6c697ec50f6b7d0d9d993245adf7","evidence":"2026-12-02T02:47:36.069Z: 1 of 1 criteria proved. Tokens 1964891, wall clock 463 s, human touches 0. Levels: t5 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. Two checkpoints. In c1, t1 and t4 are built side by side. t2 goes after t1, because it imports the two functions of t1. t3 goes after t2, because its test runs the real `prove` through the driver. c2 is the one task t5, and it is built on the tree of c1, so `src/replaced.ts` is there for its script and its test.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver proves this plan with the Selfwind that runs, which is main as it is before this plan. So the proof of c1 and c2 has no check of pinned lines yet: the tasks keep the pinned lines by the list in Read first, and the reviewer checks it.
4. The `use` command of c1 is the test `pinned line`: it starts `bin/selfwind.ts prove` as a process of its own in a throwaway directory with two plans. That is the third "works when" of the goal through the real entry point: the proof fails with a line that names the older plan and its criterion, and passes once that plan has the Replaced line.
5. The `use` command of c2 is the first "works when" of the goal, on the real plan: `selfwind prove plans/0001-the-loop.md c7` in the work tree, with the `prove` of c1. Checkpoint c7 has nine criteria. Later plans wrote down that two of them lost their line, `ship-parked-release` and `answer-gate`, and the lines of the other seven stand exactly once in their files (read on 2026-12-02). The command exits with 0 only when those seven still prove, the two are named under Replaced, and no pin of another plan in a file of c7, `README.md` among them, is left without its line. A run that passes leaves the plan file byte for byte the same.
6. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"replaced-lines","task":"t1","claim":"The section Replaced of a plan gives one record per line of the form, and a line outside the section or in another form gives none.","test":["node","--test","--test-name-pattern","replaced lines","test/replaced.test.ts"],"mutation":{"file":"src/replaced.ts","intent":"Count a record line that stands before the heading Replaced as a line of the section.","find":"if (line === '## Replaced') started = true;","replace":"if (line === '## Replaced') started = true; else if (RECORD.test(line)) out.push({ criterion: 'x', plan: 'x', rule: 'x' });"},"status":"passed","evidence":"2026-12-02T02:39:27.575Z test 123 ms, changed run exit 1"},
  {"id":"broken-pins","task":"t1","claim":"A criterion whose text does not stand exactly once in its file is reported, unless its plan names it under Replaced.","test":["node","--test","--test-name-pattern","broken pins","test/replaced.test.ts"],"mutation":{"file":"src/replaced.ts","intent":"Report a criterion also when its plan names it under Replaced.","find":"if (replaced.some((r) => r.criterion === criterion)) continue;","replace":"if (replaced.some((r) => r.criterion === criterion) && false) continue;"},"status":"passed","evidence":"2026-12-02T02:39:27.881Z test 164 ms, changed run exit 1"},
  {"id":"pins-scope","task":"t1","claim":"The plan named as own is left out of the check.","test":["node","--test","--test-name-pattern","pins scope","test/replaced.test.ts"],"mutation":{"file":"src/replaced.ts","intent":"Leave no plan out: check the plan named as own as well.","find":"if (id === own) continue;","replace":"if (id === own && false) continue;"},"status":"passed","evidence":"2026-12-02T02:39:28.147Z test 135 ms, changed run exit 1"},
  {"id":"prove-replaced-skip","task":"t2","claim":"prove does not run a criterion that its plan names under Replaced and does not count it as failed.","test":["node","--test","--test-name-pattern","replaced skipped","test/prove-replaced.test.ts"],"mutation":{"file":"src/cmd/prove.ts","intent":"Run a criterion that the plan names under Replaced like any other.","find":"    if (by !== undefined) {","replace":"    if (by !== undefined && by === '') {"},"status":"passed","evidence":"2026-12-02T02:39:29.594Z test 1036 ms, changed run exit 1"},
  {"id":"prove-replaced-named","task":"t2","claim":"prove prints that a criterion was replaced and by which plan.","test":["node","--test","--test-name-pattern","replaced named","test/prove-replaced.test.ts"],"mutation":{"file":"src/cmd/prove.ts","intent":"Print the line of a replaced criterion without the plan that replaced it.","find":"console.log(`REPLACED ${c.id} by ${by}`);","replace":"console.log(`REPLACED ${c.id}`);"},"status":"passed","evidence":"2026-12-02T02:39:30.868Z test 874 ms, changed run exit 1"},
  {"id":"prove-pinned-line","task":"t2","claim":"The proof of a checkpoint fails when the line of a criterion of another plan no longer stands exactly once in a file the checkpoint owns, and passes once that plan names the criterion under Replaced.","test":["node","--test","--test-name-pattern","pinned line","test/prove-replaced.test.ts"],"mutation":{"file":"src/cmd/prove.ts","intent":"Exit with 0 also when a pinned line of another plan is broken.","find":"if (broken.length > 0) return 1;","replace":"if (broken.length > 0) return 0;"},"status":"passed","evidence":"2026-12-02T02:39:32.256Z test 1012 ms, changed run exit 1"},
  {"id":"prove-pinned-scope","task":"t2","claim":"Only the files that the tasks of the chosen checkpoints own are checked for pinned lines of other plans.","test":["node","--test","--test-name-pattern","pinned scope","test/prove-replaced.test.ts"],"mutation":{"file":"src/cmd/prove.ts","intent":"Check the pinned lines of other plans in every file, not only in the files of the chosen checkpoints.","find":"const broken = brokenPins(process.cwd(), own, files);","replace":"const broken = brokenPins(process.cwd(), own, null);"},"status":"passed","evidence":"2026-12-02T02:39:33.842Z test 1208 ms, changed run exit 1"},
  {"id":"run-proof-exit","task":"t3","claim":"The driver counts the proof of a checkpoint as failed when selfwind prove exits with another code than 0, also when every criterion of the checkpoint passed.","test":["node","--test","--test-name-pattern","proof exit","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Count the proof as passed when every criterion passed, whatever the exit code of selfwind prove.","find":"if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }","replace":"if (failed.length === 0) { st.proof = 'passed'; return; }"},"status":"passed","evidence":"2026-12-02T02:39:40.698Z test 4759 ms, changed run exit 1"},
  {"id":"skill-plan-replaced","task":"t4","claim":"The plan skill says that a plan which changes a pinned line names its criterion under Pinned lines and that the task adds the Replaced line to the older plan.","test":["node","--test","--test-name-pattern","plan skill text","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Take the words replaced by out of the new bullet.","find":"criterion id>, replaced by <plan id>","replace":"criterion id>, by <plan id>"},"status":"passed","evidence":"2026-12-02T02:39:40.914Z test 104 ms, changed run exit 1"},
  {"id":"skill-lead-replaced","task":"t4","claim":"The plan rules of the lead skill say the same in a line of their own.","test":["node","--test","--test-name-pattern","lead replaced","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Say that the line goes to the first section of the older plan file instead of the last.","find":"to `## Replaced`, the last section of that file","replace":"to `## Replaced`, the first section of that file"},"status":"passed","evidence":"2026-12-02T02:39:41.144Z test 117 ms, changed run exit 1"},
  {"id":"plans-record","task":"t5","claim":"Every criterion in plans/ whose line is gone is named under Replaced at the end of its plan, and plan 0001 names ship-parked-release as replaced by 0006-cut-off-ship.","test":["node","--test","--test-name-pattern","plans record","test/plans-record.test.ts"],"mutation":{"file":"plans/0001-the-loop.md","intent":"Take the line of ship-parked-release out of the form of a record, so that the criterion counts as not replaced.","find":"- ship-parked-release, replaced by 0006-cut-off-ship:","replace":"* ship-parked-release, replaced by 0006-cut-off-ship:"},"status":"passed","evidence":"2026-12-02T02:47:16.020Z test 169 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer of c1 gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every text under "Pinned lines" still stand exactly once in its file, did `src/run.ts` change in `proveStep` only, did a test that exists change anywhere but in `AGREED`, does any test start `bin/selfwind.ts prove` in the repo itself, and does any test leave a directory behind.

The reviewer of c2 answers the first four of these, and: does the diff of each plan file only add lines at its end, is each named criterion one whose `find` no longer stands exactly once in its file, is each named plan the one that the notes of the later plans name for it, and is each rule one true sentence about what holds now.

Hand over: the plan file and git are the whole state. After the ship, `node bin/selfwind.ts prove plans/0001-the-loop.md c7` prints `REPLACED ship-parked-release by 0006-cut-off-ship` and exits with 0. To see every shipped plan, run `node bin/selfwind.ts prove <plan file> <checkpoint id>` for each checkpoint of each plan; without a checkpoint `prove` takes only open checkpoints. A run that fails writes the plan file, and `git checkout -- plans/` puts it back.

Left out on purpose, with the reason:

- A criterion of a shipped plan that fails for another reason than its line, because its test or its change no longer does what it did, gets no Replaced line here. The goal names the changed line, and finding the others means running all 381 criteria of the shipped plans twice each, which no builder session holds. None is known today; the owner's run above shows them.
- The proof checks the pins of other plans only in the files the checkpoint owns, because a checkpoint cannot change another file. The test `plans record` of the suite holds the whole repo.
- A pin of the proved plan's own earlier checkpoints is not checked this way. The goal names criteria of another plan.
- For a broken pin the driver sends every task of the checkpoint one level up, not only the task that owns the file. The exit code of `prove` is all it reads.
- `selfwind check` does not look at the section Replaced. A line in another form is simply no record, and the criterion then fails in `prove` as before.
- Only criteria are marked. The notes that plans 0006, 0009, 0018, 0023 and 0024 wrote about them stay as they are.
- `docs/commands.md` keeps its line about `selfwind prove`: nothing in it becomes untrue.
- A line that a commit by hand changed has no plan to name. The builder leaves such a case open and says so, and the plan parks for the owner.

Next plans, in order. Each is planned when its turn comes:

1. Criteria of shipped plans that fail for another reason than their line, once a run names one.

## Replaced

- skill-plan-replaced, replaced by 0032-intake-before-the-planner-issue-68-an: A plan session is the intake and writes no plan, so the rule about a changed pinned line stands in the lead skill alone, as skill-lead-replaced holds.
