# Plan 0014: refuse a big new plan

## Goal

A new plan may have at most 2 checkpoints and at most 5 tasks. `checkNewPlan` in `src/align.ts` refuses a plan over either limit. `selfwind add` and the queue both call it, so both refuse. The message names the count and the limit. `selfwind check` uses `loadPlan` and not `checkNewPlan`, so it is not affected, and neither are the plans already in `plans/`. `skills/lead/SKILL.md` states the two numbers so a lead plans within them.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- TypeScript that Node 24 runs directly. No build step, no dependencies. Erasable syntax only. Imports carry the `.ts` extension.
- Tests use `node:test` and `node:assert/strict`. Cap a test run at 120 s (`timeout 120 node --test ...`).
- The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
- No secret-shaped text. Everything is in English.
- Read `checkNewPlan` in `src/align.ts` and the `new plan:` tests with `planText` in `test/align.test.ts`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Limit the size of a new plan in checkNewPlan","owns":["src/align.ts","test/align.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"State the two limits in the lead skill","owns":["skills/lead/SKILL.md","test/lead-limits.test.ts"],"waits":[],"why":""}
]
```

### t1

- In `checkNewPlan(text: string): string[]`, after the `loadPlan` call has given a plan, collect the limit errors in `const limitErrors: string[] = []`:
  - `a new plan has ${n} checkpoints; the limit is 2` when `plan.checkpoints.length > 2`.
  - `a new plan has ${n} tasks; the limit is 5` when `plan.tasks.length > 5`.
- Append them after every existing check, so they come last. The function ends with the line `return [...errors, ...limitErrors];`, where `errors` is the list the existing checks fill. Do not push limit errors before the existing loops.
- Name the limits as two constants (`MAX_CHECKPOINTS = 2`, `MAX_TASKS = 5`) and use them in the message.
- Exactly 2 checkpoints and exactly 5 tasks are allowed. Text that is no plan still gives only the errors of `loadPlan`. `loadPlan` and `selfwind check` do not change.
- In `test/align.test.ts` add tests whose names start with `plan limit:`. Build plans with `planText`, giving each task its own file, and one criterion per task so that no other rule fails. Cases:
  - 2 checkpoints and 5 tasks give `[]`.
  - 3 checkpoints give exactly the checkpoint error.
  - 6 tasks give exactly the task error.
  - `loadPlan` on the 3-checkpoint text still has no errors.
- Add one test named `checkNewPlan puts limit errors last`. Its plan has 3 checkpoints and one open checkpoint. The open-checkpoint error comes first and the checkpoint limit error comes last. Its name does not start with `plan limit`, so the `plan limit` pattern still matches only the cases above.

### t2

- In `skills/lead/SKILL.md`, in "Plan rules", add one sentence: a new plan has at most 2 checkpoints and at most 5 tasks, and `selfwind add` refuses one with more.
- Add `test/lead-limits.test.ts`. It reads `skills/lead/SKILL.md` relative to the repo root, from `import.meta.url`. The test name starts with `lead limit:`. It asserts that the text holds `at most 2 checkpoints` and `at most 5 tasks`.

## Checkpoints

```json
[
  {"id":"c1","title":"A new plan is held to 2 checkpoints and 5 tasks","delivers":"selfwind add and the queue refuse a new plan over the limits with a message naming count and limit, with the limit errors last; the lead skill states the limits; check and old plans are unchanged.","use":["node","bin/selfwind.ts","check","plans/0014-refuse-a-new-plan-with-more-than-2.md"],"status":"done","commit":"e5e95bec50532e1844fcb5896f53fc237d143478","evidence":"2026-12-01T08:27:16.832Z: 3 of 3 criteria proved. Tokens 1387806, wall clock 241 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

Both tasks run side by side: they own different files. Each builder runs its own test file while it builds. The driver runs the whole suite and the git steps.

## The proof

```json
[
  {"id":"c1-limit","task":"t1","claim":"checkNewPlan refuses a plan with more than 2 checkpoints or more than 5 tasks, naming the count and the limit, and accepts 2 and 5.","test":["node","--test","--test-name-pattern","plan limit","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Change the task limit from 5 to 50.","find":"const MAX_TASKS = 5;","replace":"const MAX_TASKS = 50;"},"status":"passed","evidence":"2026-12-01T08:25:39.458Z test 154 ms, changed run exit 1"},
  {"id":"c1-order","task":"t1","claim":"checkNewPlan returns the limit errors after the existing check errors, so a plan with an open checkpoint and 3 checkpoints lists the open-checkpoint error first.","test":["node","--test","--test-name-pattern","limit errors last","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Return the limit errors before the existing check errors.","find":"return [...errors, ...limitErrors];","replace":"return [...limitErrors, ...errors];"},"status":"passed","evidence":"2026-12-01T08:26:51.331Z test 126 ms, changed run exit 1"},
  {"id":"c1-skill","task":"t2","claim":"The lead skill names the limits of 2 checkpoints and 5 tasks.","test":["node","--test","--test-name-pattern","lead limit","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Change the number of checkpoints in the sentence from 2 to 3.","find":"A new plan has at most 2 checkpoints","replace":"A new plan has at most 3 checkpoints"},"status":"passed","evidence":"2026-12-01T08:25:39.669Z test 101 ms, changed run exit 1"}
]
```

## Review and hand over

Check that `selfwind check` on a plan with more than 2 checkpoints still passes, and that the plans in `plans/` still load. Hand over with the diff of `src/align.ts` and `skills/lead/SKILL.md`.
