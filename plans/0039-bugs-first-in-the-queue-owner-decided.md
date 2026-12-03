# Plan 0039: bugs first in the queue

## Goal

A bug that stops the line is fixed before new features (owner decided 2026-12-03). A bug goal or bug plan with priority high is the next plan the queue carries, ahead of every feature in Ready. A build that is already running is not stopped: the queue picks the next plan only after the current carry ends. Among themselves, high bugs keep their order of arrival, which is the order of their ids, and so does everything else. `selfwind status` and the board show the bug mark and the priority on each card.

The goal left one point open: where the priority is kept so that it survives a re-plan and a revert. The code settles it. It cannot live in the goal file alone, because `accept` deletes that file when the plan is committed. It cannot live in the plan's title line, because a re-plan (`acceptReplan` in `src/replan.ts`) and a rewrite after plan review both write the whole plan file again, so the word could be lost. It cannot live in the questions file, because that file is a list of question records and `loadQuestions` refuses any other field. So the priority lives in a file of its own, `plans/<plan id>.priority`, holding `high`. No agent ever writes that file. It is set by the text of the goal: a bug goal that holds the sentence `Priority: high.` gets the file from `startGoal`. Every route goes through `startGoal`: `selfwind start`, the plan skill's intake, the board's intake and `act`. `accept` commits the file together with the plan in `selfwind: plan <id>`. After that, a re-plan or a rewrite never touches it. A red-main revert undoes only the ship merge, and the plan commit comes before that merge, so the file stays.

The queue order comes from `statusOf`, which now lists high plans first. The queue already takes the first Ready or Building plan from `statusOf` on every turn, so a bug started during a build is the next one. The Ready lane of the board and `selfwind status` show the same order. The bug mark itself stays as plan 0038 made it: `Bug: ` at the start of the goal, `# Bug: ` at the start of the plan's title line.

It works when:
- A queue with features and a high bug carries the bug first.
- A high bug started while a feature builds is carried right after that feature ships.
- `selfwind status` prints `[bug, high]` behind the id.
- A card on the board shows `bug, high`.
- The plan skill tells the intake when to write `Priority: high.`

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0039-bugs-first-in-the-queue-owner-decided`. It is no bug plan.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them correctly yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: use the helpers the file already has.
  - Each test of a criterion has a name that starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test named in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind daemon`, `selfwind run`, `selfwind plan` or `selfwind act`. A test starts `bin/selfwind.ts` only in a throwaway repo with a throwaway home, as `test/status.test.ts` does with `runSync`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
  - `selfwind.config.json` of this repo is the owner's. No task changes it.
  - A test that exists changes only where its task says so. No other test is renamed, removed or changed.
- Pinned lines. Criteria of earlier plans pin lines in the files this plan changes. This plan only adds lines next to them, and changes only the lines its tasks name. Each pinned line stays in its file exactly as it is, exactly once. Otherwise the test `plans record` of `test/plans-record.test.ts` fails. The pinned lines next to the changes are:
  - `src/cmd/start.ts`: ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);``, `const errors = checkNewPlan(got.text);`, `errors.push(...bugGoalErrors(goal, got.text));` and every other line of plans 0001, 0009, 0012, 0016, 0024, 0027, 0030 and 0038 in this file.
  - `src/status.ts`: `    state = 'Needs answer';`.
  - `src/cmd/status.ts`: `const lines = overviewLines(await gather());`.
  - `src/board.ts`: the lines of plans 0033 to 0037. Near the changes these are `const cards = chosen === undefined ? data.cards`, the `<span class="rec">` line of the questions, the ` tabindex="0"` open tag of the card and `:focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }`.
  - `skills/plan/SKILL.md`: `## 1. Intent`, `Then stop and wait. Go on only after the human says yes.`, the line that starts with `- Plan the smallest change` if it is there, `## 3. Start`, `- **Open points**: what you do not know.`, `What you do not know is an open point for the planner, never a question and never a guess.`, `and go on to step 2 without waiting for a yes.`, ``A bug goal is one goal. It starts with `Bug: `,`` and the `- **Ledger**:` line.
  - `src/cmd/queue.ts` does not change. Its pinned line `const next = statusOf(root).find((p) =>` stays, and so does the meaning of `queue-order` of plan 0007. With no priority file, `statusOf` still gives the id order.
- What exists, read on 2026-12-03 with main at commit 41d718d:
  - `src/align.ts` exports `isBugGoal(goal)` (the goal, with the white space at its start trimmed, starts with `Bug: `), `isBugPlan(text)` (the first line that starts with `# ` starts with `# Bug: `) and `goalFile(planId)` (`plans/<id>.goal.txt`, which throws on an invalid id).
  - `src/status.ts`: `planIds(root)` gives the sorted ids of `plans/*.md`, `*.goal.txt` and `*.questions.json`. `statusOf(root)` is `planIds(root).map((id) => statusOne(root, id))`. `PlanStatus` is `{ id, state, note, questions }`. Tests compare these records with `deepEqual`, so `PlanStatus` gets no new field.
  - `src/cmd/queue.ts`: `queueAll` takes, on every turn, the first plan of `statusOf(root)` that is Ready or Building and not yet seen, and carries it to its end. `selfwind daemon` runs `selfwind queue --one` per repo and round, so it uses the same order.
  - `src/cmd/start.ts`: `startGoal` trims the goal, picks the id and writes the goal file. `accept` writes the plan, removes the goal file, and commits the plan file and the questions file, when there is one, as `selfwind: plan <id>`. `acceptReplan` (`src/replan.ts`) and `rewrite` (`src/planreview.ts`) write only `plans/<id>.md`. `revertShip` (`src/heal.ts`) reverts only the ship merge and then commits the plan file as `selfwind: reopen <id>`.
  - `src/cmd/status.ts` prints one line per plan: `` `${p.state.padEnd(12)} ${p.id}${note}` ``, where `note` is `` ` (${p.note})` `` or `''`.
  - `src/board.ts`: `Card` is `{ repo, id, state, title, note, questions, progress, now }`. `cardsOf(view, builder)` builds the cards in the order of `view.plans`. `cardHtml` pushes the meta line and then `<h3 class="title">`. `CSS` is a list with one rule per line. The helper `card()` in `test/board.test.ts` builds a `Card` without any new field.
  - `test/queue.test.ts` has `planFor(task)`, whose title is `# Plan <task>` and whose criterion has the id `<task>-run`. It also has `makeRepo`, `withRepo`, `settings`, `reply`, `json`, `writeBuild`, `moduleSource`, `buildOk`, `harness(leads, builder)`, `depsOf(h, config, lines)` and `builderCalls`. Its reviewers pass, and its plan review calls no lead.
  - `test/start.test.ts` has `planOne()` (title `# Plan p1`, criterion `"id": "t1-run"`), `settings()`, `withRepo`, `harness`, `depsOf`, `startAndCarry` (which gives `{ plan, result }`), `writeBuild`, `moduleSource`, `reply`, `json` and `git`.
  - `test/status.test.ts` has `makeRepo()`, `scratch(prefix)`, `drop(dir)` and `runSync(args, cwd, home)`. `runSync` starts `bin/selfwind.ts` with a home of its own.
  - `skills/plan/SKILL.md` has 64 lines, and `test/plan-skill.test.ts` holds it line for line in `AGREED`, with each backtick written as a backslash and a backtick.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A priority module: the high mark of a goal, the priority file, the mark of a plan and the order bugs first","owns":["src/priority.ts","test/priority.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"startGoal writes the priority file of a high bug goal, and accept commits it with the plan","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t1"],"why":"src/cmd/start.ts imports isHighGoal and priorityFile from src/priority.ts, which only t1 writes. Before t1 the import fails and every test of test/start.test.ts fails with it."},
  {"id":"t3","checkpoint":"c1","title":"statusOf lists high plans first, so the queue takes them next, and selfwind status prints the mark","owns":["src/status.ts","src/cmd/status.ts","test/queue.test.ts","test/status.test.ts"],"waits":["t1","t2"],"why":"src/status.ts and src/cmd/status.ts import from src/priority.ts (t1). The tests start goals through startGoal and selfwind start, which write the priority file only after t2."},
  {"id":"t4","checkpoint":"c1","title":"The board shows the mark on the card","owns":["src/board.ts","test/board.test.ts"],"waits":["t1"],"why":"src/board.ts imports markOf and markText from src/priority.ts, which only t1 writes."},
  {"id":"t5","checkpoint":"c1","title":"The plan skill tells the intake when a bug goal gets Priority: high.","owns":["skills/plan/SKILL.md","test/plan-skill.test.ts"],"waits":[],"why":""}
]
```

### t1

A new module, `src/priority.ts`. It imports `goalFile`, `isBugGoal` and `isBugPlan` from `./align.ts`.

```ts
export interface Mark { bug: boolean; high: boolean }
export function priorityFile(planId: string): string
export function isHighGoal(goal: string): boolean
export function markOf(root: string, planId: string): Mark
export function markText(mark: Mark): string
export function bugsFirst<T extends { id: string }>(root: string, plans: T[]): T[]
```

- `priorityFile(id)` is `plans/<id>.priority`. It throws, as `goalFile` does, for an id that does not match `^[a-z0-9][a-z0-9.-]*$`. (`priority marks`)
- `isHighGoal(goal)` is true when `isBugGoal(goal)` is true and the goal holds `Priority: high.` with the start of the text or white space before it and the end of the text or white space after it. (`priority marks`)
- `markOf(root, id)` never throws for a valid id, and a file it cannot read counts as missing. (`priority mark of`)
  - `bug`: when `plans/<id>.md` exists and can be read, it is `isBugPlan` of that file. Otherwise, when the goal file exists and can be read, it is `isBugGoal` of the goal. Otherwise it is false.
  - `high`: true when `plans/<id>.priority` exists, can be read, and its text, trimmed, is exactly `high`. A text that only starts with `high` or only contains it is not high. It does not depend on `bug`.
- `markText` gives `'bug, high'`, `'bug'`, `'high'` or `''` for `{bug, high}` of true/true, true/false, false/true and false/false. (`priority mark of`)
- `bugsFirst(root, plans)` gives a new array: first the plans whose `markOf(root, p.id).high` is true, then the others, each group in the order given. It does not change the input array, and it keeps the same objects. (`priority order`)

The tests, in `test/priority.test.ts`:

- `priority marks`:
  - `isHighGoal` is true for `Bug: run fails. Priority: high.`, for `Bug: run fails. Priority: high. Log: x.` and for `  Bug: x Priority: high.`.
  - It is false for `Bug: run fails.`, `Add x. Priority: high.`, `Bug: run fails. Priority: high`, `Bug: run fails. Priority: highest.`, `Bug: run fails. priority: high.` and `Bug: run fails.Priority: high.`.
  - `priorityFile('0001-a')` is `plans/0001-a.priority`, and `priorityFile('Bad/id')` throws.
- `priority mark of`: in a temporary directory with `plans/`, with no git needed:
  - goal `a` is `Bug: x.`, which gives `{bug: true, high: false}`.
  - goal `b` is `Bug: x. Priority: high.` with the priority file `high\n`, which gives `{true, true}`.
  - plan `c` is the text `# Bug: c\n` with the priority file `high\r\n`, which gives `{true, true}`.
  - plan `d` is `# Plan d\n` next to goal `d` `Bug: x.`. The plan wins: `{false, false}`.
  - goal `e` is `Bug: x.` with the priority file `low\n`, which gives `{true, false}`.
  - `f` has no files, which gives `{false, false}`.
  - plan `g` is `# Plan g\n` with the priority file `high\n`, which gives `{false, true}`.
  - goal `h` is `Bug: x.`, and `plans/h.md` and `plans/h.priority` are directories, not files, so they exist but cannot be read as files. `markOf(root, 'h')` does not throw and gives `{true, false}`: the plan path counts as missing, so the goal decides `bug`, and the priority path counts as missing.
  - goal `i` is `Bug: x.` with the priority file `highest\n`, which gives `{true, false}`.
  - goal `j` is `Bug: x.` with the priority file `not high\n`, which gives `{true, false}`.
  - goal `k` is `Bug: x.` with the priority file `high priority\n`, which gives `{true, false}`.
  - goal `l` is `Bug: x.` with the priority file `  high  \n`, which gives `{true, true}`.
  - The four `markText` values above.
- `priority order`: in that directory, high files for `c` and `e` only. `bugsFirst` of the records `a` to `e` with an extra field `n` gives the ids `c, e, a, b, d`. The input still has the order `a` to `e`, and the first output item is the same object as the input `c`. `bugsFirst(root, [])` is `[]`.

The test names:

- `priority marks: a bug goal with the sentence Priority: high. is a high goal, and the priority file is plans/<id>.priority`
- `priority mark of: the bug mark comes from the plan title or else the goal, and high comes from the priority file`
- `priority order: high plans come first, and each group keeps its order`

### t2

`src/cmd/start.ts` gets one new import line, ``import { isHighGoal, priorityFile } from '../priority.ts';``, and two new lines. No line that exists changes.

- In `startGoal`, the line directly after the goal-file write writes `high\n` to `plans/<id>.priority` when `isHighGoal(goal)` is true, with `goal` trimmed as today. Any other goal gets no priority file. (`priority start`)
- In `accept`, the line directly after the questions-file line adds `priorityFile(planId)` to `paths` when that file exists. The file is committed in `selfwind: plan <id>`, together with the plan. (`priority kept`)

`test/start.test.ts` gets two tests at its end. They use `bugOne`: `planOne()` with `# Plan p1` replaced by `# Bug: p1` and `"id": "t1-run"` replaced by `"id": "reproduce"`. They also use a builder that calls `writeBuild(c.cwd, c.task, moduleSource(1))` and replies `json([{ id: 'reproduce', find: 'return 1;', replace: 'return 2;' }])`.

- `priority start`: in a repo from `withRepo`:
  - `startGoal` with `  Bug: run returns two. Priority: high.` writes the goal file and `plans/<id>.priority` holding exactly `high\n`.
  - `Bug: run returns two.` and `Add x. Priority: high.` write no priority file.
- `priority kept`: with `settings()`, the lead replies `bugOne`. `startAndCarry` with the goal `Bug: run returns two. Priority: high.` ends `shipped`. Then:
  - `git log --format=%H%x09%s` has one commit with the subject `selfwind: plan <id>`. `git show --name-only --format= <that hash>` lists `plans/<id>.md` and `plans/<id>.priority`.
  - `git show HEAD:plans/<id>.priority` is `high\n`.
  - `revertShip(root, 'test', 0)` from `../src/heal.ts` gives no `error`. Afterwards `plans/<id>.priority` still reads `high\n`, and `markOf(root, id)` deep-equals `{ bug: true, high: true }`.

The test names:

- `priority start: a bug goal with Priority: high. gets the priority file, and no other goal does`
- `priority kept: the priority file is committed with the plan and outlives a revert of the ship`

### t3

`src/status.ts` gets one import line, ``import { bugsFirst } from './priority.ts';``. `statusOf` returns `bugsFirst(root, planIds(root).map((id) => statusOne(root, id)))`. `PlanStatus` and `statusOne` do not change. (`priority queue first`, `priority queue next`)

`src/cmd/status.ts` gets one import line, ``import { markOf, markText } from '../priority.ts';``. The plan line becomes `` `${p.state.padEnd(12)} ${p.id}${mark}${note}` ``, where `mark` is `` ` [${t}]` `` for `t = markText(markOf(process.cwd(), p.id))` when `t` is not empty, and `''` otherwise. A plan without a mark prints exactly as today. (`priority status`)

`test/queue.test.ts` gets the import of `startGoal` from `../src/cmd/start.ts` and two tests at its end. `bug(task)` there is `planFor(task)` with `# Plan <task>` replaced by `# Bug: <task>`.

- `priority queue first`: the committed plans are:
  - `plans/0001-a.md` = `planFor('a1')`
  - `plans/0002-b.md` = `bug('b1')`, with no priority file
  - `plans/0003-c.md` = `bug('c1')`, with `plans/0003-c.priority` = `high\n`
  - `plans/0004-d.md` = `bug('d1')`, with `plans/0004-d.priority` = `high\n`

  `statusOf(root)` gives the ids `0003-c, 0004-d, 0001-a, 0002-b`. `queueAll` gives those four as `shipped` in that order. The builder calls run `c1`, `d1`, `a1`, `b1`, in that order.
- `priority queue next`:
  - The committed plans are `plans/0001-a.md` = `planFor('a1')` and `plans/0002-b.md` = `planFor('b1')`.
  - The lead replies `bugC`: `planFor('c1')` with `# Plan c1` replaced by `# Bug: c1` and `"id": "c1-run"` replaced by `"id": "reproduce"`.
  - The builder of `c1` writes the build and pins `reproduce`. The others use `buildOk`.
  - The `start` of the harness is wrapped: on the first builder call for `a1`, before it hands on, it runs `await startGoal({ root, goal: 'Bug: c1 returns two. Priority: high.' })` and keeps the id.

  `queueAll` gives `[0001-a shipped, <id> shipped, 0002-b shipped]`. The last builder call for `a1` comes before the first for `c1`, and the last for `c1` comes before the first for `b1`. The build that was running was not stopped, and the bug went before the waiting feature.

`test/status.test.ts` gets one test at its end, `priority status`, which is the `use` command:
- It uses `dir = makeRepo()` and `home = scratch('selfwind-priority-home-')`.
- `runSync(['start', g], dir, home)` runs for `Add a feature.`, `Bug: run returns two. Priority: high.` and `Bug: run prints nothing.`, in that order. Each exits 0, and its first stdout line is `plan <id>`.
- `runSync(['status'], dir, home)` exits 0. Its stdout is exactly three lines and a line break:
  - `` `${'Ready'.padEnd(12)} ${high} [bug, high] (no plan yet)` ``
  - `` `${'Ready'.padEnd(12)} ${feature} (no plan yet)` ``
  - `` `${'Ready'.padEnd(12)} ${bug} [bug] (no plan yet)` ``
- `plans/<high>.priority` holds `high\n`.
- Both directories are dropped.

The test names:

- `priority queue first: high bugs go before every feature, and each group keeps its order` (`test/queue.test.ts`)
- `priority queue next: a high bug started during a build is carried right after it, before the waiting feature` (`test/queue.test.ts`)
- `priority status: selfwind status lists the high bug first and prints the bug mark and the priority` (`test/status.test.ts`)

### t4

`src/board.ts` gets one import line, ``import { markOf, markText } from './priority.ts';``, and these changes:

- `Card` gets the optional field `mark?: string`. `cardsOf` sets `mark: markText(markOf(repo, p.id))`. (`priority board`)
- In `cardHtml`, the line directly after the push of `<h3 class="title">` pushes `` `<p class="mark">${escapeHtml(card.mark)}</p>` `` when `card.mark` is a non-empty string. A card without a mark renders exactly as today: the mark adds that one paragraph and changes nothing else. (`priority board`)
- `CSS` gets one rule directly after the `.title` rule: `.mark { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 800; color: var(--coral); margin: 0; }`. (`priority board`)

`test/board.test.ts` gets one test at its end, `priority board`, in a repo from `makeRepo()`:
- `plans/0001-a.md` = `planOf([false])` with `# Plan planof` replaced by `# Bug: a`, plus `plans/0001-a.priority` = `high\n`. `plans/0002-b.md` = `planOf([false])`.
- `cardsOf` of a view with both as `Ready` gives the marks `'bug, high'` and `''`.
- In `boardHtml` of those cards, the card `0001-a` holds `<h3 class="title">` directly followed by `<p class="mark">bug, high</p>`, and the card `0002-b` holds no `class="mark"`.
- `card()` with `{ mark: '<b>' }` renders `<p class="mark">&lt;b&gt;</p>`.
- A card without a mark renders as today:
  - `boardHtml([card()])`, whose card has no `mark` field, holds no `class="mark"`.
  - `boardHtml([card({ mark: '' })])` is exactly `boardHtml([card()])`.
  - `boardHtml([card({ mark: 'bug' })])` with its one `<p class="mark">bug</p>` removed is exactly `boardHtml([card()])`, so the mark adds that paragraph and nothing else.
  - The card `0002-b` of `cardsOf`, rendered by `boardHtml`, is exactly the same card with its `mark` field deleted, rendered by `boardHtml`.
- `pageHtml('tok').split('\n')` holds the `.mark` rule above.

The test name: `priority board: a card shows the bug mark and the priority`

### t5

`skills/plan/SKILL.md` gets two lines directly after the line that starts with ``A bug goal is one goal. It starts with `Bug: `,``: one empty line, then this line. Nothing else changes, and the file then has 66 lines. (`plan skill priority`)

```text
When the bug stops the line, so that no plan can ship until it is fixed, end its goal with the sentence `Priority: high.` The queue then takes it before every feature.
```

`test/plan-skill.test.ts`:

- `AGREED` gets the same two lines in the same place, with each backtick written as a backslash and a backtick.
- The tests that exist keep their code and their names.
- New, at the end: `plan skill priority`. On the lines of the file, it asserts that the line above stands exactly once, between `## 2. Goals` and `## 3. Start`, after the line that starts with ``A bug goal is one goal.``. The line before it is empty.

The test name: `plan skill priority: a bug that stops the line ends its goal with Priority: high.`

## Checkpoints

```json
[
  {"id":"c1","title":"Bugs first: a high bug is the next plan the queue carries, and status and the board show the mark","delivers":"A bug goal that holds the sentence Priority: high. gets the file plans/<id>.priority, which is committed with its plan and is never written by a re-plan, a rewrite or a revert of the ship. statusOf lists high plans first and each group in id order, so the queue and the daemon carry a high bug before every waiting feature, right after a build that already runs. selfwind status prints [bug, high] or [bug] behind the id, and a board card shows the same mark. The plan skill tells the intake to end the goal of a bug that stops the line with Priority: high.","use":["node","--test","--test-name-pattern","priority status","test/status.test.ts"],"status":"done","commit":"2e0f06cd1436e81958f6eddc4373c633f1973dcb","evidence":"2026-12-03T10:20:20.272Z: 10 of 10 criteria proved. Tokens 3029415, wall clock 635 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/high, t4 haiku/low, t5 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint with five tasks. t1 and t5 are built side by side. t2 and t4 go after t1. t3 goes after t1 and t2.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the test `priority status`. It starts `bin/selfwind.ts start` three times and `bin/selfwind.ts status` once, in a throwaway repo with a throwaway home: the real entry points, from the goal to the line on screen.
4. The queue and the daemon need no change: both take the first Ready or Building plan of `statusOf`, so the order of `statusOf` is the order of the line.
5. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"priority-marks","task":"t1","claim":"Only a bug goal that holds the sentence Priority: high. is a high goal.","test":["node","--test","--test-name-pattern","priority marks","test/priority.test.ts"],"mutation":{"file":"src/priority.ts","intent":"Take a goal with the sentence Priority: high. as high also when it is no bug goal.","find":"return isBugGoal(goal) && HIGH_SENTENCE.test(goal);","replace":"return HIGH_SENTENCE.test(goal);"},"status":"passed","evidence":"2026-12-03T10:19:44.128Z test 120 ms, changed run exit 1"},
  {"id":"priority-mark-of","task":"t1","claim":"A plan is high only when its priority file holds high, and its bug mark comes from the plan title or else the goal.","test":["node","--test","--test-name-pattern","priority mark of","test/priority.test.ts"],"mutation":{"file":"src/priority.ts","intent":"Take a priority file as high whatever text it holds.","find":"const high = priority !== null && priority.trim() === 'high';","replace":"const high = priority !== null;"},"status":"passed","evidence":"2026-12-03T10:19:44.386Z test 134 ms, changed run exit 1"},
  {"id":"priority-order","task":"t1","claim":"bugsFirst puts the high plans before the others and keeps the order within each group.","test":["node","--test","--test-name-pattern","priority order","test/priority.test.ts"],"mutation":{"file":"src/priority.ts","intent":"Put the high plans after the others instead of before them.","find":"return [...high, ...rest];","replace":"return [...rest, ...high];"},"status":"passed","evidence":"2026-12-03T10:19:44.639Z test 133 ms, changed run exit 1"},
  {"id":"priority-start","task":"t2","claim":"Starting a high bug goal writes its priority file, and no other goal gets one.","test":["node","--test","--test-name-pattern","priority start","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Write no priority file for a high bug goal.","find":"if (isHighGoal(goal))","replace":"if (isHighGoal(goal) && false)"},"status":"passed","evidence":"2026-12-03T10:19:45.290Z test 325 ms, changed run exit 1"},
  {"id":"priority-kept","task":"t2","claim":"The priority file is committed with the plan, so it outlives the goal file and a revert of the ship.","test":["node","--test","--test-name-pattern","priority kept","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave the priority file out of the plan commit.","find":"if (existsSync(join(root, priorityFile(planId))))","replace":"if (false)"},"status":"passed","evidence":"2026-12-03T10:19:49.568Z test 2284 ms, changed run exit 1"},
  {"id":"priority-queue-first","task":"t3","claim":"The queue carries high bugs before every feature, and each group in the order of arrival.","test":["node","--test","--test-name-pattern","priority queue first","test/queue.test.ts"],"mutation":{"file":"src/status.ts","intent":"Give the plans of statusOf in the order of their ids alone, without bugsFirst.","find":"return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));","replace":"return planIds(root).map((id) => statusOne(root, id));"},"status":"passed","evidence":"2026-12-03T10:19:57.087Z test 7078 ms, changed run exit 1"},
  {"id":"priority-queue-next","task":"t3","claim":"A high bug started during a build is carried right after that build, before a waiting feature.","test":["node","--test","--test-name-pattern","priority queue next","test/queue.test.ts"],"mutation":{"file":"src/status.ts","intent":"Leave bugsFirst out of statusOf, so that a bug started during a build waits behind the features.","find":"return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));","replace":"return planIds(root).map((id) => statusOne(root, id));"},"status":"passed","evidence":"2026-12-03T10:20:07.575Z test 5235 ms, changed run exit 1"},
  {"id":"priority-status","task":"t3","claim":"selfwind status prints the bug mark and the priority behind the id.","test":["node","--test","--test-name-pattern","priority status","test/status.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Print the status line without the mark.","find":"${p.id}${mark}${note}","replace":"${p.id}${note}"},"status":"passed","evidence":"2026-12-03T10:20:08.944Z test 686 ms, changed run exit 1"},
  {"id":"priority-board","task":"t4","claim":"A board card shows the bug mark and the priority.","test":["node","--test","--test-name-pattern","priority board","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the mark paragraph out of the card.","find":"if (card.mark !== undefined && card.mark !== '') parts.push(","replace":"if (false && card.mark !== undefined && card.mark !== '') parts.push("},"status":"passed","evidence":"2026-12-03T10:20:09.573Z test 313 ms, changed run exit 1"},
  {"id":"plan-skill-priority","task":"t5","claim":"The plan skill tells the intake to end the goal of a bug that stops the line with Priority: high.","test":["node","--test","--test-name-pattern","plan skill priority","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let the skill ask for the sentence Priority: urgent. instead of Priority: high.","find":"end its goal with the sentence `Priority: high.` The queue","replace":"end its goal with the sentence `Priority: urgent.` The queue"},"status":"passed","evidence":"2026-12-03T10:20:09.781Z test 101 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Did anything change outside the owned files, and is anything secret-shaped in the diff?
- Does every pinned line of an older plan still stand exactly once in its file? Did `src/cmd/start.ts` change only by its import line and its two added lines?
- With no priority file, do `statusOf`, `selfwind status` and the board give exactly what they gave before?
- Is `plans/<id>.priority` written only by `startGoal`, and only for a bug goal with `Priority: high.`? Does no agent-facing path (re-plan, rewrite, ship, revert) write or delete it?
- Is `skills/plan/SKILL.md` changed by its two lines only, and does `AGREED` match it?
- Does any test start a real session, or leave a directory behind? Is `selfwind.config.json` untouched?

Hand over: the plan files and git are the whole state. After the ship, a bug that stops the line is started as `selfwind start "Bug: <what goes wrong>. <evidence>. Priority: high."`, or through the intake, which ends such a goal with that sentence. It shows up first in Ready on `selfwind status` and on the board, and the queue carries it as soon as the current build ends.

Left out on purpose, with the reason:

- The priority lives in `plans/<id>.priority`, for the reasons in the Goal. A word in the plan title would need guards in the re-plan, the rewrite and the planner. A field in the questions file would break `loadQuestions`.
- Only `high` exists. The goal names no other level, and every other plan keeps its place in id order.
- A Building feature that is not running, such as a build that was killed, comes after a high bug like any feature. A build that runs is never stopped: the queue picks the next plan only between carries.
- A re-plan can still drop the `# Bug: ` title, a gap left from plan 0038. The priority survives it, so the order holds. The card would then show `high` without `bug`.
- `selfwind status --all` keeps its lines as they are. It already lists high plans first through `statusOf`, but it shows no mark. The goal named `selfwind status` and the board.
- The board's title of a bug goal without a plan is still cut at its first `: `. `titleOf` is pinned, and the goal did not ask about it.
- A priority cannot be set on a plan that already exists, or through `selfwind add`. The goal did not ask for that.

## Replaced

- priority-board, replaced by 0042-bug-the-board-page-does-not-follow-the: A board card shows the bug mark and the priority as a coral chip after the id in its meta row, with · in place of the comma.
