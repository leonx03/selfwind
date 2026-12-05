# Plan 0038: bug plans

## Goal

A bug gets its own route from report to fix (owner decided 2026-12-03). The goal left two points open, and the code settles both. First, how a goal is marked as a bug: by its text. A bug goal starts with `Bug: `. The plan of a bug goal is a bug plan, and its title line starts with `# Bug: `. A file name cannot carry the mark, because an ordinary goal whose first word is "bug" already gets an id that starts with `bug-`, as this goal's own id shows. A field cannot carry it either: the goal file is plain text, and a plan has no place for a field outside its three record lists. Second, whether the bug intake is a mode or a skill of its own: it is a mode of the plan skill. `selfwind plan "bug #57"` already opens that skill with the idea in its brief, and a skill of its own would need code that picks a skill from the words of the idea. In the intake, a report that reads `bug #<number>` or describes a failure gathers evidence instead of a direction: what happened, what was expected, the log lines, the commit and the ledger lines. When the evidence shows a fault, the intake writes one `Bug: ` goal holding that evidence and starts it without waiting for a yes. Only a report that is really a wish takes the normal route with a direction and a yes. For the planner, the lead skill gets a section for a bug goal. The lead finds the cause first. The first task of the first checkpoint adds a test that fails on the current main because of the bug, and makes the smallest fix. Its criterion is `reproduce`: the test passes with the fix, and the one-line mutation undoes the fix so the test fails again. When the lead cannot make the bug show in a test, it asks one question. The diagnosis needs no new code: `align` already tries the planner's pairs in turn, and this repo's config names `claude-opus-5-5` at `high` and then `claude-fable-5-2` at `xhigh`. The plan check refuses a bug plan without a valid `reproduce` criterion. `align` refuses an unmarked plan for a bug goal and sends it back to the lead with the error. A rewrite after a failed plan review cannot drop the mark. The fix is built on the normal builder ladder. The measures are usage (no rebuild of a wrong fix), autonomy (no yes when the evidence is clear) and time. It works when `selfwind add` refuses a `# Bug: ` plan without `reproduce` and takes one with it, when a bug goal planned without the mark goes back to the lead, when the lead skill holds the bug section, and when the plan skill holds the bug intake.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0038-bug-plans-owner-decided-2026-12-03-a-bug`: the name of its file in `plans/` without `.md`. This plan is no bug plan: its title does not start with `# Bug: `.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them correctly yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: use the helpers the file already has.
  - Each test of a criterion has a name that starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind plan` or `selfwind act`. A test starts `bin/selfwind.ts add` only in a throwaway repo, as `test/add.test.ts` does today.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
  - `selfwind.config.json` of this repo is the owner's. No task changes it.
  - A test that exists changes only where its task says so. No other test is renamed, removed or changed.
- Pinned lines. Criteria of earlier plans pin lines in the files this plan changes. This plan only adds lines next to them and changes no line that exists, apart from the import lines and the front matter description that a task names. Each pinned line stays in its file exactly as it is, exactly once. The test `plans record` of `test/plans-record.test.ts` fails otherwise. These are the lines next to the changes:
  - `src/align.ts`: `for (const e of planActions(text).errors) errors.push(\`actions: ${e}\`);`, `const MAX_TASKS = 5;` and `return [...errors, ...limitErrors];`.
  - `src/cmd/start.ts`: `const errors = checkNewPlan(got.text);` and `const planners = modelsOf(d.config, 'planner');`.
  - `src/planreview.ts`: `if (checkNewPlan(got.text).length > 0) continue;` and `writeFileSync(join(o.root, planFile), got.text);`.
  - `skills/lead/SKILL.md`: `name: lead`, `A new plan has at most 2 checkpoints`, the line that starts with `Plan the smallest change that reaches the goal.`, the fence line that opens the `actions` block, the line that starts with `A plan that changes a line a criterion of an older plan pins`, and `Read the code first, and ask about it only when`.
  - `skills/plan/SKILL.md`: `## 1. Intent`, `Then stop and wait. Go on only after the human says yes.`, `## 3. Start`, `- **Open points**: what you do not know.` and `What you do not know is an open point for the planner, never a question and never a guess.`
- What exists, read on 2026-12-03 with main at commit 6f72c19:
  - `src/align.ts`: `checkNewPlan(text)` gives the errors of `loadPlan` when the plan does not read (`loadPlan` gives `plan: null`, as for sections in the wrong order). Otherwise it gives the load errors, the errors of a checkpoint that is not open and a criterion that is not failed, the errors of the actions block, and last the limit errors of 2 checkpoints and 5 tasks. A plan that reads can still have load errors, such as `<criterion id>: names unknown task <task id>`. `goalFile(planId)` is `plans/<plan id>.goal.txt`. `readReply` takes a plan from its first line that starts with `# `.
  - `src/cmd/start.ts`: `startGoal` writes the trimmed goal to the goal file. `align(root, planId, d, ledger)` reads the goal with `.trim()`, gives the planner the lead skill and the goal, and tries the planner's pairs in turn, at least twice. A reply that is a plan is checked with `const errors = checkNewPlan(got.text);`. A plan with errors goes to the next try with the errors under `## Last attempt`. A plan without errors is accepted and committed as `selfwind: plan <id>`. `src/cmd/add.ts` and `src/planreview.ts` check with `checkNewPlan` too. `src/replan.ts` does not use it.
  - `src/planreview.ts`: `rewrite(o, planFile, text, reasons)` gives a lead the plan and the reasons, on each pair of the planner in turn. It skips a reply that is no plan, that equals `text` or that fails `checkNewPlan`, and commits the first other reply as `selfwind: plan <id> after review`. When no reply is taken it logs `plan review: no rewrite, building as it is`.
  - `test/align.test.ts` has the helper `planText(tasks, cps, crits)`, whose title line is `# Test plan`, and the constants `TASK`, `CP` and `CRIT`. Its import from `../src/align.ts` spans lines 6 to 9 today, and it imports `loadPlan` from `../src/plan.ts`.
  - `test/add.test.ts` has `planOne()` with the title `# Plan p1`, the criterion `"id": "t1-run"` (as `JSON.stringify(value, null, 2)` writes it), task `t1` owning `src/t1.js` and `test/t1.test.js`, test `['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js']` and mutation file `src/t1.js`. It also has the constant `DRAFT` (`.selfwind/drafts/0001-a.md`) and the helpers `inRepo`, `draft` and `cli`.
  - `test/start.test.ts` has `planOne()` like that of `test/add.test.ts`, `settings()` (planner list of two pairs), `withRepo`, `harness(leads, builder)`, `depsOf`, `startAndCarry`, `failingPlanReview`, `leadCalls`, `builderCalls`, `inOrder`, `writeBuild`, `moduleSource`, `reply`, `json` and `git`. The default builder pins the criterion `<task>-run`. The prompt of a builder holds the text of the plan file as it is on disk.
  - `skills/lead/SKILL.md` has 68 lines. Its section `## Start` ends with item 4, then one empty line and `## Reply with questions`. `test/skills.test.ts` holds it to 80 lines.
  - `skills/plan/SKILL.md` has 50 lines. `test/plan-skill.test.ts` holds it line for line in `AGREED`, with each backtick written as a backslash and a backtick. `plan skill steps` asks for exactly the `## ` headings `## 1. Intent`, `## 2. Goals`, `## 3. Start` and `## Rules`. `plan skill intent` reads the text from `## 1. Intent` to `## 2. Goals`. `plan skill shape` holds the file to 80 lines and a front matter of two lines.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The plan check knows a bug goal and a bug plan, and refuses a bug plan without the criterion reproduce","owns":["src/align.ts","test/align.test.ts","test/add.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The planner sends an unmarked plan of a bug goal back, and a rewrite after review keeps the bug mark","owns":["src/cmd/start.ts","src/planreview.ts","test/start.test.ts"],"waits":["t1"],"why":"Both files import isBugPlan and bugGoalErrors from src/align.ts, which only t1 writes. Before t1 the imports fail and every test of test/start.test.ts fails with them."},
  {"id":"t3","checkpoint":"c1","title":"The lead skill says how a bug goal is planned","owns":["skills/lead/SKILL.md","test/lead-limits.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The plan skill takes a bug report in: evidence instead of a direction, and no yes when the evidence is clear","owns":["skills/plan/SKILL.md","test/plan-skill.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/align.ts` gets three exported functions and lines in `checkNewPlan`. No line of `src/align.ts` that exists changes. `test/align.test.ts` gets the three new names on its import from `../src/align.ts` and five tests at its end. That import keeps its several lines: one new line `  bugGoalErrors, isBugGoal, isBugPlan,` goes directly before `} from '../src/align.ts';`, and no other line of it changes. `scripts/build.ts` rewrites only the files of `bin/` and `src/`, so the one-line rule for imports does not reach a test file. `test/add.test.ts` gets one test at its end.

```ts
export function isBugGoal(goal: string): boolean
export function isBugPlan(text: string): boolean
export function bugGoalErrors(goal: string, text: string): string[]
```

- `isBugGoal(goal)` is true when the goal, with the white space at its start trimmed, starts with `Bug: ` (capital B, a colon, a space). (`bug marks`)
- `isBugPlan(text)` reads `\r\n` as `\n`. It is true when the first line that starts with `# ` starts with `# Bug: `. A text without such a line is no bug plan. (`bug marks`)
- `bugGoalErrors(goal, text)` is exactly `['a bug goal needs a bug plan: its title line starts with # Bug:']` when `isBugGoal(goal)` is true and `isBugPlan(text)` is false. Otherwise it is `[]`. (`bug goal errors`)
- `checkNewPlan(text)` adds the rules of a bug plan only when the plan reads (`loadPlan` gives a plan that is not `null`) and `isBugPlan(text)` is true. A bug plan that does not read gets exactly the errors of `loadPlan`, as today. It adds their errors to `errors` after the errors of the actions block, so the limit errors stay last. A plan that is no bug plan gets exactly the errors it gets today. (`bug plan reproduce`)
- The rules of a bug plan, with their errors word for word:
  1. A criterion with the id `reproduce` exists. Without it, the one bug error is `a bug plan needs the criterion reproduce: a test that fails on main because of the bug`, and rules 2 to 4 are not checked. (`bug plan reproduce`)
  2. The task of `reproduce` is the first task of the first checkpoint: the first record of the Tasks list whose `checkpoint` is the id of the first record of the Checkpoints list. Otherwise: `reproduce: the bug is reproduced in the first task of the first checkpoint`. (`bug plan first task`)
  3. Its `test` list holds a string that is one of the `owns` of its task. Otherwise, and also when its task is not found: `reproduce: its test names no file that its task owns`. (`bug plan fix`)
  4. Its `test` list does not hold its `mutation.file`. Otherwise: `reproduce: its mutation changes a file its test names, not the fix`. (`bug plan fix`)
  The errors of rules 2, 3 and 4 come in that order when more than one applies. (`bug plan fix`)

The tests in `test/align.test.ts` build their plans with `planText`. The good bug plan is `planText([{ ...TASK, owns: ['src/a.ts', 'test/a.test.ts'] }], [CP], [{ ...CRIT, id: 'reproduce', test: ['node', '--test', 'test/a.test.ts'] }])` with its title `# Test plan` replaced by `# Bug: test plan`. Below, `R1`, `R2`, `R3` and `R4` are the errors of rules 1 to 4.

- `bug marks`: `isBugGoal` is true for `Bug: run fails` and `  Bug: run fails`. It is false for `Bug plans (owner decided)`, `bug: run fails`, `Bug:run fails` and `A Bug: run fails`. `isBugPlan` is true for the good bug plan, for the same text with `\r\n` line ends, and for `words\n# Bug: x\n`. It is false for `planText` as it is, for `# Plan 1: Bug: x\n`, for `## Bug: x\n# Plan\n`, for `# Plan\n# Bug: x\n`, and for the texts without a line that starts with `# `: `''` and `words\n## Bug: x\n`.
- `bug goal errors`: `bugGoalErrors('Bug: x', planText([TASK], [CP], [CRIT]))` is the one error above. `bugGoalErrors('Bug: x', <the good bug plan>)` and `bugGoalErrors('Add x', planText([TASK], [CP], [CRIT]))` are `[]`.
- `bug plan reproduce`:
  - `checkNewPlan` of the good bug plan is `[]`. With the criterion id `c1-a` in place of `reproduce` it is exactly `[R1]`. That same text with the title `# Test plan` is `[]`.
  - Not read: that text with the criterion id `c1-a` and its line `## Tasks` removed is a bug plan that does not read. `checkNewPlan` of it deep-equals `loadPlan` of it `.errors`, which has one error, and does not hold `R1`.
  - Limits last: three checkpoints `c1`, `c2` and `c3` (`CP` with each id), the tasks `t1` of `c1` owning `src/a.ts` and `test/a.test.ts`, `t2` of `c2` owning `src/b.ts` and `t3` of `c3` owning `src/c.ts`, and the criteria `c1-a` of `t1` (as `CRIT`), `c2-a` of `t2` with the mutation file `src/b.ts` and `c3-a` of `t3` with the mutation file `src/c.ts`, titled `# Bug: test plan`. `checkNewPlan` of it is exactly `[R1, 'a new plan has 3 checkpoints; the limit is 2']`.
- `bug plan first task`:
  - One checkpoint `c1` with two tasks: `t1` owning `src/b.ts`, with the criterion `c1-b` of `t1` (test `['node', '--test']`, mutation file `src/b.ts`), then `t2` owning `src/a.ts` and `test/a.test.ts`, with `reproduce` of `t2` (test `['node', '--test', 'test/a.test.ts']`, mutation file `src/a.ts`). This gives exactly `[R2]`.
  - The checkpoints `c1` and `c2`: the task `t1` of `c1` owning `src/b.ts`, with the criterion `c1-b` of `t1` (test `['node', '--test']`, mutation file `src/b.ts`), and the task `t2` of `c2` owning `src/a.ts` and `test/a.test.ts`, with `reproduce` of `t2` (test `['node', '--test', 'test/a.test.ts']`, mutation file `src/a.ts`). This gives exactly `[R2]` too.
- `bug plan fix`, each on the good bug plan with the changes named:
  - `reproduce` with the test `['node', '--test']` gives exactly `[R3]`.
  - `reproduce` with the mutation file `test/a.test.ts` gives exactly `[R4]`.
  - Task not found and the order: `reproduce` of the task `t9`, with the test `['node', '--test', 'src/a.ts']` and the mutation file `src/a.ts`. The plan reads with load errors. `checkNewPlan` of it deep-equals `[...loadPlan(text).errors, R2, R3, R4]`.
  - Order of 2 and 3: the plan of the first case of `bug plan first task`, with the test of `reproduce` set to `['node', '--test']`, gives exactly `[R2, R3]`.

The test in `test/add.test.ts` (`bug add`, the `use` command of c1):

- `bad` is `planOne()` with `# Plan p1` replaced by `# Bug: p1`. `checkNewPlan(bad)` is exactly the rule 1 error. In a repo from `inRepo({}, ...)`, `draft(root, DRAFT, bad)` and then `cli(root, ['add', DRAFT])` exit 1. Its stderr is that error and one line break, and `plans/0001-a.md` does not exist.
- `good` is `bad` with `"id": "t1-run"` replaced by `"id": "reproduce"`. Written over the draft, `cli(root, ['add', DRAFT])` exits 0, its stdout starts with `added 0001-a: 1 checkpoints, 1 tasks, 1 criteria`, and `plans/0001-a.md` exists.

The new test names:

- `bug marks: a goal that starts with Bug: is a bug goal, and a plan whose title line starts with # Bug: is a bug plan` (`test/align.test.ts`)
- `bug goal errors: the plan of a bug goal must be a bug plan` (`test/align.test.ts`)
- `bug plan reproduce: a bug plan without the criterion reproduce is refused, and a plan that is no bug plan needs none` (`test/align.test.ts`)
- `bug plan first task: the criterion reproduce belongs to the first task of the first checkpoint` (`test/align.test.ts`)
- `bug plan fix: the test of reproduce names a file its task owns, and its mutation changes another file` (`test/align.test.ts`)
- `bug add: the add command refuses a bug plan without the criterion reproduce and adds one with it` (`test/add.test.ts`)

### t2

`src/cmd/start.ts` and `src/planreview.ts` each get one new line and one name or two on their import from the align module. Nothing else in them changes. `test/start.test.ts` gets `bugGoalErrors` on its import from `../src/align.ts` and two tests at its end.

- In `align` of `src/cmd/start.ts`, the line directly after `const errors = checkNewPlan(got.text);` adds `bugGoalErrors(goal, got.text)` to `errors`. An unmarked plan of a bug goal is not accepted: it goes to the next try with the error under `## Last attempt`, as any plan the check rejects does. The plan of a goal that is no bug goal is checked as today. (`bug goal plan`)
- In `rewrite` of `src/planreview.ts`, the line directly after `if (checkNewPlan(got.text).length > 0) continue;` skips a reply when `isBugPlan(text)` is true and `isBugPlan(got.text)` is false. A rewrite of a bug plan that loses the mark is never written to the plan file and never committed. (`bug rewrite`)

Both tests use `bugOne`: `planOne()` with `# Plan p1` replaced by `# Bug: p1` and `"id": "t1-run"` replaced by `"id": "reproduce"`. They also use a builder written in the test that calls `writeBuild(c.cwd, c.task, moduleSource(1))` and replies with the pins `json([{ id: 'reproduce', find: 'return 1;', replace: 'return 2;' }])`.

- `bug goal plan`: with `settings()`, the leads reply `planOne()` and then `bugOne`. `startAndCarry` with the goal `Bug: run returns two` ends `shipped`. Two lead sessions ran. `checkNewPlan(planOne())` is `[]`. The prompt of the second lead holds `## Last attempt` and `bugGoalErrors('Bug: x', planOne()).join('\n')`. The first line of `git show HEAD:plans/<id>.md` is `# Bug: p1`.
- `bug rewrite`: with `settings()` and a repo whose `plans/0001-bug.md` is `bugOne`, the harness is `failingPlanReview(harness([r, r], <the builder>), ['t1: a rule has no test.'])`. Here `r` is `bugOne` with `# Bug: p1` replaced by `# Plan p1` and `Test goal.` replaced by `Rewritten goal.`. `carry` of `0001-bug` ends `shipped`. The log lines hold `plan fix level 0`, `plan fix level 1` and `plan review: no rewrite, building as it is`, in that order. No commit subject is `selfwind: plan 0001-bug after review`. The first line of `git show HEAD:plans/0001-bug.md` is `# Bug: p1`. The rewrite was never written either: the prompt of the first builder call does not hold `Rewritten goal.`, the file `plans/0001-bug.md` in the working tree starts with `# Bug: p1` and does not hold `Rewritten goal.`, and `git log --all -p` does not hold `Rewritten goal.`.

The new test names in `test/start.test.ts`:

- `bug goal plan: the plan of a bug goal without the bug mark goes back to the lead with the error, and a bug plan with reproduce ships`
- `bug rewrite: a rewrite after a failed review that drops the bug mark is not taken`

### t3

`skills/lead/SKILL.md` gets eight lines between the empty line after item 4 of `## Start` and the heading `## Reply with questions`. The new lines, in this order, are: the heading, an empty line, the intro line, an empty line, the three numbered lines and an empty line. Nothing else in the file changes, and it then has 76 lines. (`lead bug goal`)

```text
## A bug goal

A goal that starts with `Bug: ` is a bug goal. Its plan is a bug plan: the title line starts with `# Bug: `, and the plan check holds it to the criterion `reproduce`.

1. Find the cause first. Read the evidence in the goal and the code it leads to, until you can name the line that goes wrong and why.
2. The first task of the first checkpoint adds a test that fails on the current main because of the bug, and makes the smallest fix. Its criterion `reproduce` runs that test, which is a file the task owns, and its mutation undoes the fix in another file, so that the test is red again.
3. When you cannot make the bug show in a test, ask one question about it instead of a plan, with your recommendation.
```

`test/lead-limits.test.ts` gets one test at its end, which reads the skill as `lead smallest change` does. It asserts that each of the four text lines above stands in the file exactly once. It asserts that the heading `## A bug goal` stands once and is the first `## ` heading after the line `## Start`. It also asserts that the next `## ` heading after `## A bug goal` is `## Reply with questions`. The intro line and the three numbered lines stand between those two headings in the order above. The line before `## Reply with questions` is empty, and the line before that is the third numbered line.

The new test name: `lead bug goal: the lead skill says that a bug goal is planned from its cause, with a reproducing test in the first task, or asked about`

### t4

`skills/plan/SKILL.md` becomes the text below, line for line, with one line break after the last line: 64 lines. Compared with today, the description of the front matter changes, the subsection `### A bug` is added at the end of `## 1. Intent`, and one paragraph is added at the end of `## 2. Goals`. Every other line stays as it is. (`plan skill text`)

```text
---
name: plan
description: Takes an idea in together with the human who has it, before the planner plans it. Restates the intent, waits for one yes or one correction, writes one goal or splits an idea that is too big into several, and starts each goal for the queue. Takes a bug report in too, gathers its evidence and starts one bug goal, without a yes when the evidence is clear. Use when a session takes an idea or a bug in with a human present. Never writes a plan or code.
---
# Plan session

You are the intake before the planner. Together with the human you turn one idea into a direction, and the direction into one goal or several. You write no plan and no code, and you start no build. The queue plans and builds every goal you start.

Work through the three steps in order. Write to the human in their language. A goal is in English.

The session brief below this skill names the idea, the repo and the start command. Without one, run `selfwind plan --print "<idea>"` in the repo and read the brief at its end.

## 1. Intent

Read the repo's `AGENTS.md` or `CLAUDE.md` and its `README.md`. Read code only as far as the direction and its size need it: the planner reads the code.

Reply with the direction and nothing else yet:

- **Goal**: the idea in your own words, in one paragraph.
- **In**: what the change covers.
- **Out**: what it leaves alone, with the reason.
- **Works when**: what the human runs or sees when it is done.
- **Parts**: only for an idea that is too big for one plan of at most 2 checkpoints and 5 tasks: the goals it becomes, one line each, in build order. Each part ships on its own and is worth having without the later ones.
- **Open points**: what you do not know. They are not questions to the human: each goes into its goal, and the planner settles it.

Then stop and wait. Go on only after the human says yes.

A correction is a yes to the corrected direction: change the direction by it and go on. A no ends the session with nothing started. Ask the human nothing else, in this step or a later one.

### A bug

The idea is a bug report when it reads `bug #<number>`, or when it tells of something that went wrong: a command that failed, a wrong result, a crash. Then gather the evidence in place of a direction, and change nothing:

- **Happened**: what happened, from the report, and for `bug #<number>` from `gh issue view <number>`.
- **Expected**: what should have happened.
- **Log**: the lines of the output or the log that show it.
- **Commit**: the commit it happened on, or `git rev-parse --short HEAD` when the report names none.
- **Ledger**: the lines of `.selfwind/ledger.jsonl` about the plan or the time the report names, when there are any.

When the evidence shows a fault, show it to the human and go on to step 2 without waiting for a yes. When the report is really a wish, something that works as it was built but should work otherwise, reply with a direction as above instead, and wait for the yes.

## 2. Goals

Write one goal for the direction, or one for each part. A goal is one paragraph of plain text without a line break, a quote mark or a backtick, so that it reaches the start command as one argument. It says:

- what changes and why, in words a planner who saw nothing of this session can plan from;
- what it leaves alone;
- how to tell that it works;
- each open point, as `Open point for the planner: <the point>.`;
- for a later part, which earlier part it builds on.

A bug goal is one goal. It starts with `Bug: `, says in one sentence what goes wrong, and then gives each part of the evidence as `<part>: <what you found>.`, in your own words and without the quote marks of a log line.

## 3. Start

Run the start command of the session brief once for each goal, in build order, with the goal as its one argument. Each run prints the id of a plan, and the queue takes the goals in that order.

Then tell the human the plan ids, and that the planner may ask one round of questions, which `selfwind status --all` shows. Stop there: write no plan and start no build.

## Rules

- The yes on the direction is the only thing you ask of the human. What you do not know is an open point for the planner, never a question and never a guess.
- No secret-shaped text and no customer data in a goal.
- When the human is not there to answer, stop and start nothing.
```

`test/plan-skill.test.ts`:

- `AGREED` becomes the same text, with each of its backticks written as a backslash and a backtick, as the text has them today.
- `plan skill shape`, `plan skill steps`, `plan skill intent` and `plan skill text` keep their code and their names. They hold as they stand: `### A bug` is no `## ` heading, and it holds no `**Questions**`.
- New, at the end: `plan skill bug`. On the lines of the file, it asserts that `### A bug` stands once, after the wait line and before `## 2. Goals`. It asserts that the lines between `### A bug` and `## 2. Goals` hold lines that start with `- **Happened**:`, `- **Expected**:`, `- **Log**:`, `- **Commit**:` and `- **Ledger**:`, in that order. It asserts that the line that starts with `When the evidence shows a fault` stands there exactly as in the text above. It asserts that a line between `## 2. Goals` and `## 3. Start` starts with ``A bug goal is one goal. It starts with `Bug: `,``.

The new test name: `plan skill bug: a bug report gathers five parts of evidence, goes on without a yes when the evidence shows a fault, and becomes one goal that starts with Bug:`

## Checkpoints

```json
[
  {"id":"c1","title":"Bug plans: a bug goal, a reproducing criterion and the bug intake","delivers":"A goal that starts with Bug: is a bug goal, and its plan must be a bug plan with the title line # Bug:. The plan check, in selfwind add, in the planner and in the rewrite after a plan review, refuses a bug plan without the criterion reproduce in the first task of the first checkpoint, whose test names a file the task owns and whose mutation undoes the fix in another file. An unmarked plan of a bug goal goes back to the lead with the error, and a rewrite cannot drop the mark. The lead skill tells the planner to find the cause first, to reproduce the bug in a test with the smallest fix, and to ask one question when the bug does not show. The plan skill takes a bug report in: it gathers the evidence, starts one Bug: goal without a yes when the evidence shows a fault, and takes a wish the normal way.","use":["node","--test","--test-name-pattern","bug add","test/add.test.ts"],"status":"done","commit":"4a054bedb119e14b8ab2bbeef2344385f47d2199","evidence":"2026-12-03T09:49:22.027Z: 14 of 14 criteria proved. Tokens 2336929, wall clock 440 s, human touches 0. Levels: t1 haiku/high, t2 haiku/low, t3 haiku/low, t4 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint with four tasks. t1, t3 and t4 are built side by side. t2 goes after t1, because the planner and the plan review import the bug functions of `src/align.ts`.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the test `bug add`. It starts `bin/selfwind.ts add` as a process of its own in a throwaway repo. A `# Bug: ` plan without `reproduce` is refused with the rule 1 error, and the same plan with `reproduce` is added. That is the plan check of a bug plan through the real entry point.
4. No test starts a real session. The owner sees that `selfwind plan "bug #<number>"` gathers evidence and starts a `Bug: ` goal without a yes the first time they use it. The bug planner runs on the planner list of `selfwind.config.json`, which already names `claude-opus-5-5` at `high` and then `claude-fable-5-2` at `xhigh`.
5. The proof checks the pinned lines of older plans in the files this checkpoint owns. This plan only adds lines next to them, so no older plan gets a Replaced line.
6. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"bug-marks","task":"t1","claim":"A goal is a bug goal only when it starts with Bug: and a space, and a plan is a bug plan only when its first title line starts with # Bug: and a space.","test":["node","--test","--test-name-pattern","bug marks","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Take a goal as a bug goal when it starts with Bug, also without the colon.","find":"return goal.trimStart().startsWith('Bug: ');","replace":"return goal.trimStart().startsWith('Bug');"},"status":"passed","evidence":"2026-12-03T09:48:59.647Z test 121 ms, changed run exit 1"},
  {"id":"bug-goal-errors","task":"t1","claim":"The plan of a bug goal that is no bug plan gets the one error that asks for the bug mark, and every other pair gets none.","test":["node","--test","--test-name-pattern","bug goal errors","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Give no error for a bug goal whose plan has no bug mark.","find":"return isBugGoal(goal) && !isBugPlan(text) ? [BUG_TITLE_ERROR] : [];","replace":"return [];"},"status":"passed","evidence":"2026-12-03T09:48:59.886Z test 117 ms, changed run exit 1"},
  {"id":"bug-plan-reproduce","task":"t1","claim":"The plan check refuses a bug plan without the criterion reproduce, and asks nothing new of a plan that is no bug plan.","test":["node","--test","--test-name-pattern","bug plan reproduce","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Leave the rules of a bug plan out of checkNewPlan.","find":"  if (isBugPlan(text)) errors.push(...bugPlanErrors(plan));","replace":"  if (false && isBugPlan(text)) errors.push(...bugPlanErrors(plan));"},"status":"passed","evidence":"2026-12-03T09:49:00.128Z test 121 ms, changed run exit 1"},
  {"id":"bug-plan-first-task","task":"t1","claim":"The plan check refuses a bug plan whose criterion reproduce is not on the first task of the first checkpoint.","test":["node","--test","--test-name-pattern","bug plan first task","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Accept the criterion reproduce on any task.","find":"  if (first === undefined || crit.task !== first.id) errors.push(REPRODUCE_FIRST_ERROR);","replace":"  if (first === undefined) errors.push(REPRODUCE_FIRST_ERROR);"},"status":"passed","evidence":"2026-12-03T09:49:00.366Z test 118 ms, changed run exit 1"},
  {"id":"bug-plan-fix","task":"t1","claim":"The plan check refuses a criterion reproduce whose mutation changes a file its test names instead of the fix.","test":["node","--test","--test-name-pattern","bug plan fix","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Accept a mutation of reproduce in a file that its test names.","find":"  if (crit.test.includes(crit.mutation.file)) errors.push(REPRODUCE_MUTATION_ERROR);","replace":"  if (false) errors.push(REPRODUCE_MUTATION_ERROR);"},"status":"passed","evidence":"2026-12-03T09:49:00.605Z test 118 ms, changed run exit 1"},
  {"id":"bug-add","task":"t1","claim":"Through the real entry point, selfwind add refuses a bug plan without the criterion reproduce and adds one with it.","test":["node","--test","--test-name-pattern","bug add","test/add.test.ts"],"mutation":{"file":"src/align.ts","intent":"Read a plan as a bug plan only when its title line starts with # BUG: in capitals.","find":"return line !== undefined && line.startsWith('# Bug: ');","replace":"return line !== undefined && line.startsWith('# BUG: ');"},"status":"passed","evidence":"2026-12-03T09:49:01.258Z test 526 ms, changed run exit 1"},
  {"id":"bug-goal-plan","task":"t2","claim":"The planner does not accept a plan without the bug mark for a bug goal, and sends it back to the lead with the error.","test":["node","--test","--test-name-pattern","bug goal plan","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Check the plan of a bug goal without the errors of bugGoalErrors.","find":"errors.push(...bugGoalErrors(goal, got.text));","replace":"errors.push(...bugGoalErrors(goal, got.text).slice(1));"},"status":"passed","evidence":"2026-12-03T09:49:04.597Z test 1958 ms, changed run exit 1"},
  {"id":"bug-rewrite","task":"t2","claim":"A rewrite after a failed plan review that drops the bug mark of a bug plan is not taken.","test":["node","--test","--test-name-pattern","bug rewrite","test/start.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Take a rewrite of a bug plan that lost the bug mark.","find":"if (isBugPlan(text) && !isBugPlan(got.text)) continue;","replace":"if (isBugPlan(text) && isBugPlan(got.text)) continue;"},"status":"passed","evidence":"2026-12-03T09:49:08.502Z test 1953 ms, changed run exit 1"},
  {"id":"lead-bug-cause","task":"t3","claim":"The lead skill says that the lead of a bug goal finds the cause first.","test":["node","--test","--test-name-pattern","lead bug goal","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Let the lead plan the fix before it finds the cause.","find":"1. Find the cause first.","replace":"1. Plan the fix first."},"status":"passed","evidence":"2026-12-03T09:49:08.717Z test 102 ms, changed run exit 1"},
  {"id":"lead-bug-reproduce","task":"t3","claim":"The lead skill says that the first task of the first checkpoint reproduces the bug in a test and makes the smallest fix, proved by the criterion reproduce.","test":["node","--test","--test-name-pattern","lead bug goal","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Put the reproducing test in the last task instead of the first.","find":"The first task of the first checkpoint adds a test","replace":"The last task of the first checkpoint adds a test"},"status":"passed","evidence":"2026-12-03T09:49:08.922Z test 100 ms, changed run exit 1"},
  {"id":"lead-bug-question","task":"t3","claim":"The lead skill says that a lead who cannot make the bug show in a test asks one question instead of planning.","test":["node","--test","--test-name-pattern","lead bug goal","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Let the lead guess a plan when the bug does not show in a test, instead of asking.","find":"ask one question about it instead of a plan","replace":"guess a plan instead of asking one question"},"status":"passed","evidence":"2026-12-03T09:49:09.128Z test 101 ms, changed run exit 1"},
  {"id":"intake-bug-no-yes","task":"t4","claim":"The bug intake goes on to the goal without waiting for a yes when the evidence shows a fault.","test":["node","--test","--test-name-pattern","plan skill bug","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let the intake wait for a yes also when the evidence shows a fault.","find":"and go on to step 2 without waiting for a yes.","replace":"and go on to step 2 after waiting for a yes."},"status":"passed","evidence":"2026-12-03T09:49:09.336Z test 102 ms, changed run exit 1"},
  {"id":"intake-bug-goal-mark","task":"t4","claim":"The bug intake writes one goal that starts with Bug: and holds the evidence.","test":["node","--test","--test-name-pattern","plan skill bug","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let a bug goal start with Issue: instead of Bug:.","find":"A bug goal is one goal. It starts with `Bug: `,","replace":"A bug goal is one goal. It starts with `Issue: `,"},"status":"passed","evidence":"2026-12-03T09:49:09.562Z test 113 ms, changed run exit 1"},
  {"id":"intake-bug-text","task":"t4","claim":"The plan skill is the text of this plan, line for line.","test":["node","--test","--test-name-pattern","plan skill text","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Leave the ledger lines out of the evidence of a bug.","find":"- **Ledger**: the lines of `.selfwind/ledger.jsonl` about the plan or the time the report names, when there are any.","replace":"- **Ledger**: none."},"status":"passed","evidence":"2026-12-03T09:49:09.782Z test 103 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Did anything change outside the owned files, and is anything secret-shaped in the diff?
- Does every pinned line of an older plan still stand exactly once in its file, and did no line of `src/align.ts`, `src/cmd/start.ts` or `src/planreview.ts` change beyond the import lines?
- Does `checkNewPlan` give a plan that is no bug plan exactly the errors it gave before, with the limit errors still last?
- Are the four error texts of the bug rules and the error of `bugGoalErrors` word for word those of t1?
- Is `skills/plan/SKILL.md` the text of this plan, line for line, and did `skills/lead/SKILL.md` change by its eight lines only?
- Did a test that exists change anywhere but in the import lines and `AGREED`?
- Does any test start a real session, or leave a directory behind?
- Is `selfwind.config.json` untouched?

Hand over: the plan file and git are the whole state. After the ship, `selfwind plan "bug #<number>"` or a bug described in words opens the intake, which gathers the evidence and starts a `Bug: ` goal. `selfwind start "Bug: <what goes wrong, with the evidence>"` starts one by hand. The planner plans it as a bug plan with the criterion `reproduce`, and `selfwind add` takes a hand-written bug plan only with that criterion.

Left out on purpose, with the reason:

- How a goal is marked was settled from the code. The mark is the text: `Bug: ` at the start of the goal and `# Bug: ` at the start of the plan's title line. The title line is what `readReply`, the board and `selfwind add` already read first, and it outlives the goal file, which `accept` removes. A file name cannot carry the mark, because ordinary goals already get ids that start with `bug-`. A field would change `loadPlan` and every record.
- The bug intake is a mode of the plan skill, not a skill of its own, for the reason given in the Goal. `src/cmd/plan.ts` and its brief do not change.
- The diagnosis has no code of its own. The planner already runs on the planner list in turn, and the order Opus high then Fable xhigh is the owner's config, which no task changes.
- Nothing runs the new test on main before the build. That it fails on main is shown by the mutation that undoes the fix, and the reviewer reads whether the test shows the reported bug. The plan check holds the shape of `reproduce`, not its meaning.
- One plan fixes one bug: the id `reproduce` is unique in a plan.
- A re-plan after a park does not go through `checkNewPlan` today, and this plan does not change that. A re-plan keeps a done checkpoint and a passed `reproduce` as they are.
- When the round of questions is already used, a lead that cannot reproduce the bug ends the way every plan without a plan does: the goal parks on `no-plan`.
- `docs/commands.md` and `README.md` do not name the bug intake yet. Both are held line for line by tests, and the goal did not ask for them.

Next plans, in order. Each is planned when its turn comes:

1. Bugs first in the queue (goal 0039). It reads the mark with `isBugGoal` and `isBugPlan`.
2. The commands doc and the README name `selfwind plan "bug #<number>"`.

## Replaced

- lead-bug-cause, replaced by 0069-selfwind-gets-own-set: Finding the cause first stands in the principle fix-root-causes, not in the lead skill, as principles-moved holds.
