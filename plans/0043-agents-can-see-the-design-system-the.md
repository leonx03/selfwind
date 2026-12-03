# Plan 0043: the planner names the design for a screen task only

## Goal

Agents only need the design choices when their work changes a screen, and today no planner or builder knows those choices exist. The repo keeps them in `DESIGN.md` at the root: the brand tokens (colors, type, shape, words) and a list of artboards in `design/project/`, one per screen. Today that is the board, `design/project/Board.dc.html`. `AGENTS.md` points to `DESIGN.md`, but Selfwind sessions start with `--setting-sources ''` and load neither `AGENTS.md` nor `CLAUDE.md`. This change tells the planner, through the lead skill. When the repo has a `DESIGN.md`, a task that changes how a screen looks names `DESIGN.md` and that screen's artboard in a `Read first: ` line at the top of its own `### <task id>` section. The task also owns that artboard, so the design and the code change in one commit. The plan's own Read first section never names `DESIGN.md`, because every builder and reviewer brief carries that section. A task that touches no screen gets nothing extra. The builder brief needs no new code: `builderBrief` in `src/brief.ts` already carries a task's own section into that task's brief and into no other brief. A test shows that this holds for a design `Read first: ` line. Two things stay out. `DESIGN.md` and `AGENTS.md` are not added to every session, because that costs tokens in every brief. Publishing `design/` to the canvas on claude.ai stays a human step, because agents hold no access. The change works when the brief of a board task in a plan names `DESIGN.md` and the board artboard, and the brief of a task in the same plan that touches no screen names neither.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0043-agents-can-see-the-design-system-the`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Tests use `node:test` and `node:assert/strict`. A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: use the helpers the file already has.
  - Each test of a criterion has a name that starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind plan` or `selfwind act`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
  - `selfwind.config.json` of this repo is the owner's. No task changes it.
  - A test that exists does not change. New tests go at the end of their file.
- Pinned lines. Criteria of earlier plans pin lines in the files this plan owns. This plan only adds lines and changes no line that exists, so each pinned line stays in its file exactly as it is, exactly once. Otherwise the test `plans record` of `test/plans-record.test.ts` fails.
  - `skills/lead/SKILL.md`: `name: lead`, `A new plan has at most 2 checkpoints`, the line that starts with `Plan the smallest change that reaches the goal.`, the fence line that opens the `actions` block, the line that starts with `A plan that changes a line a criterion of an older plan pins`, `Read the code first, and ask about it only when`, `1. Find the cause first.`, `The first task of the first checkpoint adds a test` and `ask one question about it instead of a plan`.
  - `src/brief.ts`: `(lines[i].startsWith('### ') || lines[i].startsWith('## '))`, `while (body.includes(marker))`, `fence(diff)`, `fence(goal)`, `const SHOWN = ['Goal', 'Read first', 'How it runs'];`, `fence(reasons.join('\n'))`, `fence(said` and `said.length > 0 ?`. The test `design read first` passes with `src/brief.ts` as it stands on main.
- What exists, read on 2026-12-03 with main at commit 4317b44:
  - `src/brief.ts`: `builderBrief(planText, taskId)` returns these parts in order: `# Builder brief: <id> <title>`, the plan's `## Goal`, `## Read first` and `## How it runs` sections, then `## Your task` with the task's own `### <task id>` section (only when it has one), then `## Records`. A task's section ends at the next `### ` or `## ` line outside a fenced block.
  - `skills/lead/SKILL.md` has 76 lines. Its section `## Plan rules` holds four paragraphs in this order. The first starts with `Never write code.`, the second with `Plan the smallest change`, the third with `A plan that changes a line a criterion of an older plan pins`, and the fourth with `On a re-plan`. One empty line stands between each two of them. `test/skills.test.ts` holds the file to 80 lines.
  - `test/lead-limits.test.ts` reads the skill into `skill` and has the tests `lead limit`, `lead smallest change`, `lead replaced`, `lead open point` and `lead bug goal`. `lead replaced` shows how a line is held to its place in `## Plan rules`.
  - `test/brief.test.ts` has the fixture helper `planText(parts)`, whose part `tasksBody` replaces the lines under `## Tasks` after the json block (default `TASKS_BODY`: `### t13` with `Task thirteen body.` and `### t14` with `Task fourteen body.`), and the helper `withPlan(text, run)`. The plan-wide Read first of the fixture is `Read this.`.
  - `DESIGN.md` lists the artboards in a table: `design/project/Main.dc.html`, `design/project/Components.dc.html`, `design/project/Board.dc.html` and `design/project/canvas.json`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The lead skill names DESIGN.md and the artboard only in the section of a task that changes a screen, and a test shows the brief carries it to that task alone","owns":["skills/lead/SKILL.md","test/lead-limits.test.ts","test/brief.test.ts","src/brief.ts"],"waits":[],"why":""}
]
```

### t1

`skills/lead/SKILL.md` gets two lines. Directly after the line that starts with `A plan that changes a line a criterion of an older plan pins` come one empty line and this line, exactly as it stands below. The empty line that already stands before `On a re-plan` stays. (`lead design`)

```text
When the repo has a `DESIGN.md` at its root, a task that changes how a screen looks names `DESIGN.md` and the artboard that `DESIGN.md` lists for that screen in a line `Read first: ` at the top of its `### <task id>` section, and owns that artboard too, so the design and the code change in one commit. Only such a task names them: the plan's Read first reaches every brief, so `DESIGN.md` never stands there.
```

`test/lead-limits.test.ts` gets one test at its end, named `lead design: the plan rules of the lead skill say that only a task that changes a screen names DESIGN.md and its artboard, in its own section, and owns the artboard`. It asserts the following. (`lead design`)

- The line above stands in the file exactly once.
- It stands in `## Plan rules`, which means after the line `## Plan rules` and before the next `## ` line.
- The line before it is empty, and the line two before it starts with `A plan that changes a line a criterion of an older plan pins`.
- The line after it is empty, and the line two after it starts with `On a re-plan`.

`test/brief.test.ts` gets one test at its end, named `design read first: the builder brief of a task whose section names DESIGN.md carries it, and the brief of a task that touches no screen does not`. (`design read first`)

- It builds the fixture with `planText({ tasksBody: ['### t13', '', 'Read first: \`DESIGN.md\`, \`design/project/Board.dc.html\`', '', 'Task thirteen body.', '', '### t14', '', 'Task fourteen body.'] })` and reads it with `withPlan`.
- `builderBrief(text, 't13')` holds `## Your task\n\n### t13\n\nRead first: \`DESIGN.md\`, \`design/project/Board.dc.html\`\n\nTask thirteen body.`.
- `builderBrief(text, 't14')` holds neither `DESIGN.md` nor `Board.dc.html`.
- The `## Read first` section of both briefs is `## Read first\n\nRead this.`, without `DESIGN.md`.

The test `design read first` passes with `src/brief.ts` as it stands on main, because `builderBrief` already carries a task's own section into that task's brief alone. The task owns `src/brief.ts` so that the pin of `brief-design` can undo the line that carries the task's own section into the brief.

## Checkpoints

```json
[
  {"id":"c1","title":"The planner names the design for a screen task only","delivers":"The lead skill tells the planner that when a repo has a DESIGN.md, a task that changes how a screen looks names DESIGN.md and that screen's artboard in a Read first line of its own task section and owns the artboard, and that the plan's Read first never names DESIGN.md. A test shows that the builder brief of such a task carries the line and that the brief of a task touching no screen does not.","use":["node","--test","--test-name-pattern","design read first","test/brief.test.ts"],"status":"done","commit":"d46b9dc5591fdee9df16f5c068c4215f2e3474ea","evidence":"2026-12-03T15:14:06.722Z: 3 of 3 criteria proved. Tokens 272484, wall clock 58 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint with one task.
2. The driver does the rest in its fixed order: build the task in a scratch worktree, promote the files it owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, then commit.
3. The `use` command is the test `design read first`. It calls `builderBrief`, the same function that `selfwind brief <plan> <task>` and the run use to brief a builder, on a plan with one board task and one task that touches no screen.
4. The proof checks the pinned lines of older plans in the files this checkpoint owns. This plan only adds lines, so no older plan gets a Replaced line.
5. This plan names no manual action. Publishing a changed artboard to the canvas stays the human step that `DESIGN.md` already describes. It is out of scope for this goal and is not added to plans.

## The proof

```json
[
  {"id":"lead-design-own-section","task":"t1","claim":"The lead skill says that a task which changes how a screen looks names DESIGN.md and its artboard in a Read first line of its own task section.","test":["node","--test","--test-name-pattern","lead design","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Let the task name DESIGN.md in the plan's Read first instead of in its own section.","find":"at the top of its `### <task id>` section","replace":"at the top of the plan's Read first section"},"status":"passed","evidence":"2026-12-03T15:13:46.131Z test 373 ms, changed run exit 1"},
  {"id":"lead-design-owns-artboard","task":"t1","claim":"The lead skill says that such a task owns the screen's artboard, so the design and the code change in one commit.","test":["node","--test","--test-name-pattern","lead design","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Let the task leave the artboard alone instead of owning it.","find":"and owns that artboard too","replace":"and leaves that artboard alone"},"status":"passed","evidence":"2026-12-03T15:13:46.719Z test 292 ms, changed run exit 1"},
  {"id":"brief-design","task":"t1","claim":"The builder brief of a task whose section names DESIGN.md carries that line, and the brief of a task that touches no screen does not name DESIGN.md.","test":["node","--test","--test-name-pattern","design read first","test/brief.test.ts"],"mutation":{"file":"src/brief.ts","intent":"Leave the task's own section out of the builder brief.","find":"if (own !== null) parts.push(","replace":"if (false) parts.push("},"status":"passed","evidence":"2026-12-03T15:13:47.568Z test 383 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder chooses the one line that carries out each intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Did `skills/lead/SKILL.md` change by its two lines only, with the new line word for word that of t1, between the Replaced rule and the re-plan rule?
- Is `src/brief.ts` unchanged, and does every pinned line of an older plan still stand exactly once in its file?
- Did any test that exists change, or did anything change outside the owned files? Is anything secret-shaped in the diff?
- Does the skill still have at most 80 lines?

Hand over: the plan file and git are the whole state. From the next plan on, a lead that plans a screen change puts `Read first: DESIGN.md, design/project/<Screen>.dc.html` at the top of that task's section and gives the task the artboard to own. Only that builder reads the design. A task that changes no screen gets no extra tokens.

Left out on purpose, with the reason:

- No new code in `src/brief.ts`. The task's own section already reaches that task's brief alone, which the test `design read first` shows. A separate per-task Read first field would change `loadPlan` and every record, and the goal did not ask for it.
- The lead brief does not say whether `DESIGN.md` exists. The skill tells the lead to look, and the lead already reads the repo. Putting it in the brief would add text to every plan.
- `skills/builder/SKILL.md` does not change. It already tells the builder to read where the brief points, and the `Read first: ` line in its task section is such a pointer.
- Publishing `design/` to the canvas stays a human step, as the goal says. No plan adds it as an action.
