# Plan 0032: the intake before the planner

## Goal

An idea no longer reaches the planner as it is: an intake stands before it (issue #68). The goal left one point open, whether `selfwind plan` becomes this intake or goes away, and the code settles it: `selfwind plan` becomes the intake, keeps its name, and no new command comes. Until now it opens a session in which a human and an agent write a whole plan, with a round of questions, a yes on the intent, a yes on a split and a yes on the plan. From this plan on the session only takes the idea in: it restates the intent as a direction, waits for one yes or one correction, writes one goal or splits an idea that is too big into several, starts each goal with `selfwind start`, and stops. It asks nothing beyond that yes, and what it does not know goes into the goal as an open point for the planner. It starts on the first pair of a new list in the config, `models.intake`, and without that list on the first pair of the planner as today, which is a strong model by default. The planner stays what `selfwind queue` already runs: it reads the code and asks at most one round of questions, each with a recommendation, and a question parks only its own plan. The lead skill, which the planner reads, gets one line: an open point is settled from the code, and asked about only when the code does not answer it and only the human can decide it. `docs/commands.md` and `README.md` say what the command now does. The measure is autonomy: at most two human touches from idea to plan (the direction and one round), no question the code already answers, at most one park per goal. It works when `selfwind plan --print "<idea>"` prints the intake steps and a brief whose only command is the start command; when a config with `models.intake` starts the session on its first pair, and a config without it on the first pair of the planner; when the lead skill says what to do with an open point; and when the commands doc and the README describe the session as the intake.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0032-intake-before-the-planner-issue-68-an`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`. An import that nothing uses any more goes.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: use the helpers the file already has.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run` or `selfwind act`. `selfwind plan` starts only inside a test and only in the ways the tests of `test/plan-cmd.test.ts` start it today: with `--print`, or with arguments or a config that end it before a session opens. `planSession` is called only inside a test, with a played `open` or with `print: true`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory: it writes the plan file when a criterion fails. Try your pins with the pins command.
  - `selfwind.config.json` of this repo is the owner's. No task changes it.
  - A test that exists changes only where its task says so. No other test is renamed, removed or changed.
  - An older plan file that a task owns changes only by lines added at its end. No status, no evidence and no word of its text changes.
- The section Replaced of a plan file. It is the last section of the file: one empty line, the heading `## Replaced`, one empty line, then one line per replaced criterion, one line break after the last, and nothing after it. A line has the form `- <criterion id>, replaced by <plan id>: <the new rule in one sentence>`. The test `plans record` of `test/plans-record.test.ts` reads the real plans of the directory it stands in. It fails when the pinned line of a criterion of any plan no longer stands exactly once in its file and the plan of that criterion does not name it under Replaced. It also fails when a Replaced section is not the end of its file in exactly this form, or when its lines are not in the order of the criteria in the proof list of that plan.
- Pinned lines. Criteria of earlier plans hold these texts with their pins. Each stays in its file exactly as it is, exactly once:

`src/config.ts`:

```text
['haiku','low'],['haiku','high'],
errors.push(`unknown key ${key}`);
  if ('suite' in raw) {
v.every((g) => typeof g === 'string' && GATES.includes(g));
plan: ['claude-fable-5-2', 'xhigh'],
if (isPair(value('plan'))) config.plan = value('plan') as [string, string];
if (role === 'planner') return [config.plan];
if (role === 'reviewer' && config.ladder.length > 1) return config.ladder.slice(1);
if (own !== undefined) return own;
} else if (!isLadder(list)) {
plan: 1800000
} else if (!isMs(d[name])) {
```

`src/cmd/plan.ts`:

```text
const ideaLines = ['## Idea', '', idea, ''];
if (opts.print) { out(text); return 0; }
const bin = BIN;
```

`skills/plan/SKILL.md`: the heading `## 1. Intent` and the line `Then stop and wait. Go on only after the human says yes.`

`skills/lead/SKILL.md`: `name: lead`, `A new plan has at most 2 checkpoints`, the line that starts with `Plan the smallest change that reaches the goal.`, the fence line that opens the `actions` block, and the line that starts with `A plan that changes a line a criterion of an older plan pins`.

`docs/commands.md`:

```text
# Commands
- `selfwind heal` runs
Only one daemon runs at a time.
The fuller of the two counts, and a window whose reset has passed counts as empty.
is what a plan session with a human follows.
starts on the first
runs one manual action of a plan
`--no-report` leaves this out.
```

`README.md`: `](docs/faq.md)`, `srcset="docs/img/logo-dark.svg"` and `srcset="docs/img/board-dark.svg"`.

- Pinned lines that this plan changes. Each gets its Replaced line in the older plan, added by the task that changes the line:
  - `plan-planner-pair` of `plans/0024-models-per-role.md` pins `const [model, effort] = modelsOf(config, 'planner')[0];` in `src/cmd/plan.ts`. t2 changes that line.
  - `skill-plan-smallest` of `plans/0019-least-new-code.md` pins the bullet of `skills/plan/SKILL.md` that starts with `- Plan the smallest change that reaches the goal:`. t3 takes it out.
  - `skill-plan-replaced` of `plans/0031-make-the-plans-in-plans-a-decision.md` pins the words `criterion id>, replaced by <plan id>` in `skills/plan/SKILL.md`. t3 takes them out.
- What exists, read on 2026-12-02 with main at commit a2a41e7:
  - `src/config.ts`: `Config['models']` holds up to four lists of `[model, effort]` pairs, under `planner`, `lead`, `builder` and `reviewer`. `ModelRole` is those four names, and so is `ROLE_KEYS`. `modelsOf(config, role)` gives the list of the role under `models` when there is one. Without one the planner gets the pair of `plan` as a list of one, the reviewer gets the ladder without its first pair when the ladder has more than one, and every other role gets the ladder. `loadConfig` refuses a name under `models` that is not in `ROLE_KEYS` with `unknown key models.<name>`, and a value that is no non-empty list of pairs with `models.<name> must be a non-empty list of [model, effort] pairs`. With any error `config` is null. The default pair of `plan` is `claude-fable-5-2` at `xhigh`.
  - `test/config.test.ts` imports `loadConfig` and `modelsOf` and has the constant `DEFAULT_LADDER`. Its last test starts with `role list refused`.
  - `src/cmd/plan.ts`: `summary` is `plan "<idea>" [--print]: open a plan session for an idea`. `bodyOf(text)` gives a skill text without its front matter, and `src/planreview.ts` imports it. `numbersIn` and `nextNumber` give the next free plan number, and only `opening` and two tests use them. `opening(root, idea)` is the body of `skills/plan/SKILL.md`, an empty line, and the session brief. The brief has the heading `# Session brief`, the section `## Idea` with the idea, and the section `## This repo` with seven lines: the root, the next plan number, the draft file, the short name, the plan form file, the check command and the add command. `planSession` trims the idea and refuses an empty one with `an idea is needed`. With `print` it gives the opening to `out` and returns 0 before anything else. It refuses an opening of more than 30000 characters, throws the errors of a config that does not read, makes the directory `.selfwind/drafts` in the root, and opens the session on `modelsOf(config, 'planner')[0]`.
  - `test/plan-cmd.test.ts` has the helpers `tempDir()`, `writeTree(root, files)` and `fakeOpen(result)`, and the constants `SELFWIND`, the root of this repo, and `BIN`, its `bin/selfwind.ts`. It imports `realpathSync` and `spawnSync` already. Its test `planner pair` starts a session with a config that names a `plan` pair and a planner list and expects the first pair of the planner list.
  - `test/build.test.ts` builds the package once and has the test `brief entry`, which loads `opening` from the package and asserts the lines of the check command and the add command.
  - `skills/plan/SKILL.md` has 66 lines and six steps. `test/plan-skill.test.ts` holds it line for line in the template text `AGREED`, with each backtick written as a backslash and a backtick, and has four tests: `plan skill shape`, `plan skill steps`, `plan skill intent` and `plan skill text`. `plan skill shape` asks for a front matter of exactly the two lines `name: plan` and `description: ...`, and for at most 80 lines.
  - `skills/lead/SKILL.md` has 67 lines. Its section `## Start` is a list of three numbered lines, and the third starts with `3. Ask a question only when`. `test/skills.test.ts` holds the file to 80 lines. `test/lead-limits.test.ts` has three tests, and `lead smallest change` shows how a sentence is held to a line of its own in a section.
  - `docs/commands.md`: line 9 is the line about `selfwind plan`. `test/commands-doc.test.ts` holds the whole file line for line in the list `DOC`. `test/readme.test.ts` and the test `readme: the plan and add commands and the plan skill are named` of `test/plan-cmd.test.ts` hold the start of that line, "- `selfwind plan "<idea>" [--print]`", and the line about the skills, which stays as it is.
  - `README.md`: line 40 is step 4, `**Give it work.**`, and line 57 is the table row of `selfwind plan`. `test/readme-top.test.ts` holds both in the list `REST`.
  - `selfwind start "<goal>"` takes exactly one argument, writes it to `plans/<plan id>.goal.txt` and prints `plan <plan id>`. `selfwind queue` carries the plans in the order of their ids. For a goal without a plan, `align` in `src/cmd/start.ts` gives the planner the lead skill and the goal. A reply that is a list of questions is written to `plans/<plan id>.questions.json` and parks only that plan, and after the answers a second list is refused. No task of this plan changes any of this.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"models.intake: the config knows the list of the intake","owns":["src/config.ts","test/config.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"selfwind plan opens the intake: the brief names the start command, and the session starts on the intake list","owns":["src/cmd/plan.ts","test/plan-cmd.test.ts","test/build.test.ts","plans/0024-models-per-role.md"],"waits":["t1"],"why":"planSession asks modelsOf(config, 'intake'), and only the config of t1 gives the intake the list of the planner. Before t1 that call gives the ladder, and the tests of the plan session that name no models.intake fail."},
  {"id":"t3","checkpoint":"c1","title":"The plan skill is the intake, and the lead skill says what to do with an open point","owns":["skills/plan/SKILL.md","test/plan-skill.test.ts","skills/lead/SKILL.md","test/lead-limits.test.ts","plans/0019-least-new-code.md","plans/0031-make-the-plans-in-plans-a-decision.md"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The commands doc and the README say that selfwind plan is the intake","owns":["docs/commands.md","test/commands-doc.test.ts","README.md","test/readme-top.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/config.ts` changes in four small places, and `test/config.test.ts` gets two tests at its end. No test that exists changes.

- `Config['models']` gets a fifth optional name, `intake`, a list of `[model, effort]` pairs like the other four. `ModelRole` and `ROLE_KEYS` know `intake`.
- `modelsOf(config, 'intake')` gives the list under `models.intake` when the config has one. (`intake list`)
- Without that list it gives what `modelsOf(config, 'planner')` gives: the list under `models.planner`, or else the pair of `plan` as a list of one. (`intake list`)
- A list under `models.intake` changes the list of no other role: the planner, the lead, the builder and the reviewer get what they get today. (`intake list`)
- `models.intake` follows the rule of the other names under `models`: a non-empty list of `[model, effort]` pairs. Any other value refuses the config: `config` is null and the one error is `models.intake must be a non-empty list of [model, effort] pairs`. (`intake refused`)
- Every text under Pinned lines of `src/config.ts` stays exactly once. The new rule of `modelsOf` is a line of its own, after the line `if (own !== undefined) return own;`.

The test `intake list` asserts, each time with no error:

1. `loadConfig(null)`: `modelsOf(config, 'intake')` is `[['claude-fable-5-2', 'xhigh']]`.
2. `{"plan":["p","medium"]}`: the intake gets `[['p', 'medium']]`.
3. `{"plan":["p","medium"],"models":{"planner":[["m2","max"],["m3","low"]]}}`: the intake gets `[['m2', 'max'], ['m3', 'low']]`.
4. `{"plan":["p","medium"],"models":{"planner":[["m2","max"]],"intake":[["i1","high"],["i2","low"]]}}`: the intake gets `[['i1', 'high'], ['i2', 'low']]`, the planner gets `[['m2', 'max']]`, and `config.models` is exactly `{ planner: [['m2', 'max']], intake: [['i1', 'high'], ['i2', 'low']] }`.
5. `{"models":{"intake":[["i1","high"]]}}`: the planner gets `[['claude-fable-5-2', 'xhigh']]`, the lead and the builder get `DEFAULT_LADDER`, and the reviewer gets `DEFAULT_LADDER.slice(1)`.

The test `intake refused` asserts, for each of the values `[]`, `{}`, `[["m1"]]`, `[["m1","extreme"]]`, `"m1"` and `null` as `models.intake`: `config` is null and `errors` is exactly `['models.intake must be a non-empty list of [model, effort] pairs']`.

The test names in `test/config.test.ts`:

- `intake list: without a list of its own the intake gets the list of the planner, and a list under models.intake is its own`
- `intake refused: models.intake that is no list of pairs is refused with a line that names it`

### t2

`src/cmd/plan.ts` changes in `opening` and in `planSession`, and loses `numbersIn` and `nextNumber`. `test/plan-cmd.test.ts` and `test/build.test.ts` change where this section says. `plans/0024-models-per-role.md` gets a section Replaced at its end. `summary`, the usage line, `bodyOf`, `main` and `src/adapters/claude-code-open.ts` stay as they are, and so do the three texts under Pinned lines of `src/cmd/plan.ts`.

The brief, in `opening(root, idea)`:

- The opening stays the body of `skills/plan/SKILL.md`, one empty line, the brief and one line break. The brief is exactly these lines, with the idea, the root and `BIN` of `src/self.ts` in the three places. (`opening: the brief holds`)

```text
# Session brief

## Idea

<idea>

## This repo

- Root: <root>
- Start command: node <BIN> start "<goal>"
```

- The lines of the next plan number, the draft file, the short name, the plan form file, the check command and the add command are gone, and `numbersIn` and `nextNumber` go with them: the text of `src/cmd/plan.ts` holds neither name any more. (`opening: the brief holds`)
- Through the real entry point, `selfwind plan --print "<idea>"` prints exactly that opening: the skill body first, then the brief. (`intake entry`)

The session, in `planSession`:

- It opens the session on `modelsOf(config, 'intake')[0]`: the first pair of `models.intake`. (`intake pair`)
- Without `models.intake` that is the first pair of the planner list, or the pair of `plan`. The tests `planner pair`, `plan session: opens the harness` and `plan session: without a config` assert that as they stand and do not change.
- It makes no directory: `.selfwind/drafts` is no longer made, and nothing is written before the harness opens. (`plan session: nothing is written`)
- The steps before the session stay as they are. The idea is trimmed and an empty one is refused. With `print` the opening is printed before its length is checked and before the config is read. A config that does not read is an error, and no session opens. The tests `plan session: the idea is trimmed`, `print: prints the opening`, `too long` and `plan session: a config that does not read` assert that as they stand and do not change.
- The length is checked before the config is read: an idea that is too long is refused with the line about its length also in a root whose config does not read, and no session opens. (`session order`)

`test/plan-cmd.test.ts`:

- `nextNumber` leaves the import line, and the two tests whose names start with `next number` are removed.
- In `opening: the skill comes first, without its front matter`, the assertion about `## 6. Hand in` becomes one about `## 1. Intent`. The other two assertions stay.
- `opening: the brief holds the idea, the root, the number and the commands` becomes `opening: the brief holds the idea, the root and the start command`. Its root keeps the file `plans/0003-a.md`. It asserts that the opening ends with two line breaks and then the brief above for the idea `Add a thing`, with `join(SELFWIND, 'bin', 'selfwind.ts')` as `<BIN>` and one line break at its end. It asserts that no line of the opening starts with `- Next plan number:`, `- Draft file:`, `- Short name:`, `- Plan form file:`, `- Check command:` or `- Add command:`, and that two calls give the same text. It reads the text of `src/cmd/plan.ts` of this repo, as `join(SELFWIND, 'src', 'cmd', 'plan.ts')`, and asserts that it holds neither `numbersIn` nor `nextNumber`.
- `plan session: the drafts directory is there when the harness opens` becomes `plan session: nothing is written before the harness opens`. Its played `open` reads whether `.selfwind` exists in the root. The test asserts that it did not exist at that moment and does not exist after the call.
- New, at the end of the file: `intake pair`. The config is `{"plan":["m1","high"],"models":{"planner":[["m2","max"],["m3","low"]],"intake":[["m4","xhigh"],["m5","low"]]}}`. One session opens, on the model `m4` and the effort `xhigh`.
- New, at the end of the file: `intake entry`. In a fresh directory it starts `process.execPath` with `[BIN, 'plan', '--print', 'my idea']` and a timeout of 120000, as the test `the plan command prints the opening with --print before or after the idea` does. The exit code is 0. With `skill` as `bodyOf` of the text of `skills/plan/SKILL.md` of this repo, stdout starts with `skill`, two line breaks, and the brief above up to and including `- Root: `, with `my idea` as the idea. What follows is exactly two lines and a line break. The first is a path for which `realpathSync` gives what it gives for the fresh directory. The second is `- Start command: node <path> start "<goal>"`, with a path for which `realpathSync` gives what it gives for `BIN`. Afterwards `.selfwind` does not exist in the fresh directory.
- New, at the end of the file: `session order`. The root holds a `selfwind.config.json` with the text `{`, as the test `print: prints the opening` writes it, and the idea is `'a'.repeat(31000)`. `planSession` with a played `open` and without `print` rejects with the message `the idea is too long for one command line: put it in a file and name the file in the idea`. No session opened, and `.selfwind` does not exist in the root.
- Every other test of the file stays as it is.

`test/build.test.ts`: the test `brief entry: the check and add commands of a plan session of the package start bin/selfwind.js` becomes `brief entry: the start command of a plan session of the package starts bin/selfwind.js`. Its two assertions become one: the opening holds a line break, `- Start command: node <entry> start "<goal>"` and a line break, with `entry` as the test has it. Nothing else in the file changes.

`plans/0024-models-per-role.md` has no section Replaced. Its end becomes: the text it has, one empty line, the heading, one empty line, the line below and one line break. (`plans record`)

```text
- plan-planner-pair, replaced by 0032-intake-before-the-planner-issue-68-an: A plan session starts on the first pair of the intake list, which is the planner list when the config names no models.intake, as intake-pair holds.
```

The new test names in `test/plan-cmd.test.ts`:

- `intake pair: the plan session starts on the first pair of models.intake, also when the config names a planner list and a plan pair`
- `intake entry: selfwind plan --print prints the plan skill and then a brief that ends with the start command`
- `session order: the length of the idea is checked before the config is read`

### t3

`skills/plan/SKILL.md` becomes the text below, line for line. `test/plan-skill.test.ts` changes in `AGREED` and in two tests. `skills/lead/SKILL.md` gets one line and `test/lead-limits.test.ts` one test at its end. Two older plan files get a Replaced line.

`skills/plan/SKILL.md` is exactly this text, 50 lines, with one line break after the last. (`plan skill text`)

```text
---
name: plan
description: Takes an idea in together with the human who has it, before the planner plans it. Restates the intent, waits for one yes or one correction, writes one goal or splits an idea that is too big into several, and starts each goal for the queue. Use when a session takes an idea in with a human present. Never writes a plan or code.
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

## 2. Goals

Write one goal for the direction, or one for each part. A goal is one paragraph of plain text without a line break, a quote mark or a backtick, so that it reaches the start command as one argument. It says:

- what changes and why, in words a planner who saw nothing of this session can plan from;
- what it leaves alone;
- how to tell that it works;
- each open point, as `Open point for the planner: <the point>.`;
- for a later part, which earlier part it builds on.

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
- `plan skill steps: the six steps and the rules stand in order` becomes `plan skill steps: the three steps and the rules stand in order`. The headings of the file are exactly `## 1. Intent`, `## 2. Goals`, `## 3. Start` and `## Rules`, in that order. (`plan skill steps`)
- `plan skill intent: the reply has five parts and the session waits for a yes` becomes `plan skill intent: the direction has six parts and no questions, and the session waits for a yes`. Its section runs from `## 1. Intent` to `## 2. Goals`. In it `**Goal**`, `**In**`, `**Out**`, `**Works when**`, `**Parts**` and `**Open points**` stand in that order, the wait line follows them and stands on a line of its own, as the test asserts today, and the section does not hold `**Questions**`. (`plan skill intent`)
- `plan skill shape` and `plan skill text` keep their code and their names.

`skills/lead/SKILL.md`: in the section `## Start`, directly after the line that starts with `3. Ask a question only when`, this line stands, as the fourth of the list. Nothing else in the file changes, and it then has 68 lines. (`lead open point`)

```text
4. An open point that the goal names is yours to settle. Read the code first, and ask about it only when the code does not answer it and only the human can decide it. Never ask what the code answers.
```

The new test in `test/lead-limits.test.ts` reads the skill as `lead smallest change` does. It asserts that the line above is a line of the file exactly once, that it stands after the heading `## Start` and before the next line that starts with `## `, and that the line before it starts with `3. Ask a question only when`.

The older plans:

- `plans/0019-least-new-code.md` has a section Replaced with one line. The line below becomes its last line, with one line break after it. (`plans record`)

```text
- skill-plan-smallest, replaced by 0032-intake-before-the-planner-issue-68-an: A plan session is the intake and writes no plan, so the rule to plan the smallest change stands in the lead skill alone, as skill-lead-smallest holds.
```

- `plans/0031-make-the-plans-in-plans-a-decision.md` has no section Replaced: the heading inside the fenced block of its Read first is no section. Its end becomes: the text it has, one empty line, the heading, one empty line, the line below and one line break. (`plans record`)

```text
- skill-plan-replaced, replaced by 0032-intake-before-the-planner-issue-68-an: A plan session is the intake and writes no plan, so the rule about a changed pinned line stands in the lead skill alone, as skill-lead-replaced holds.
```

The new test name in `test/lead-limits.test.ts`: `lead open point: the lead skill says that an open point of the goal is settled from the code and asked about only when the code does not answer it`

### t4

One line of `docs/commands.md` and two lines of `README.md` change, and the two tests that hold these files line for line change with them. Every text under Pinned lines of both files stays exactly once, and `starts on the first` stands in the new line of the doc exactly once.

`docs/commands.md`: the line that starts with "- `selfwind plan "<idea>" [--print]`" becomes this one line. (`commands doc`)

```text
- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It is the intake before the planner: it restates the idea as a direction, waits for your yes or your correction, writes the goal, splits an idea that is too big into several goals, and starts each with `selfwind start`. It asks nothing else and writes no plan: what it does not know goes into the goal as an open point for the planner, who reads the code and asks at most one round of questions. It starts on the first `[model, effort]` pair of `models.intake` in `selfwind.config.json`, without that list on that of `models.planner`, and without both on the pair of `plan`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session's first message and starts nothing.
```

`test/commands-doc.test.ts`: the entry of `DOC` for that line becomes the new line, written as the other entries are: in single quotes, with a backslash before the apostrophe. Nothing else in the file changes.

`README.md`: step 4 of "Use it on your repo" becomes this one line. (`short readme`)

```text
4. **Give it work.** `selfwind plan "<idea>"` opens a session that restates your idea, waits for your yes and starts it as one goal, or as several when it is too big for one plan. `selfwind start "<goal>"` takes a goal you wrote yourself. Either way Selfwind writes the plan itself. `selfwind add <plan file>` puts a plan you wrote in the queue. A plan is a file in the folder `plans/` of your repo.
```

The table row of `selfwind plan` becomes this one line. (`short readme`)

```text
| `selfwind plan "<idea>"` | Opens a session that restates your idea, waits for your yes and starts it as one goal or several. |
```

`test/readme-top.test.ts`: the two entries of `REST` for these lines become the new lines. Nothing else in the file changes.

`test/readme.test.ts` and `test/plan-cmd.test.ts` hold the start of the doc line and the line about the skills. Both stay true and neither file is yours.

## Checkpoints

```json
[
  {"id":"c1","title":"selfwind plan is the intake before the planner","delivers":"selfwind plan opens a session that restates an idea as a direction, waits for one yes or one correction, writes one goal or several and starts each with selfwind start. It asks nothing else, and what it does not know goes into the goal as an open point for the planner. Its brief names the start command and no draft, check or add. It starts on the first pair of models.intake, and without that list on the first pair of the planner. The lead skill tells the planner to settle an open point from the code and to ask only what the code does not answer. The commands doc and the README say so.","use":["node","--test","--test-name-pattern","intake entry","test/plan-cmd.test.ts"],"status":"done","commit":"727a0a05ba4a8d5355e2c6822015b0be67cfed8c","evidence":"2026-12-02T11:00:34.965Z: 14 of 14 criteria proved. Tokens 2169504, wall clock 310 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint with four tasks. t1, t3 and t4 are built side by side. t2 goes after t1, because the plan session asks the config for the list of the intake.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the test `intake entry`. It starts `bin/selfwind.ts plan --print` as a process of its own in a throwaway directory and reads what it prints: the plan skill as t3 wrote it, then the brief with the start command. That is the first "works when" of the goal through the real entry point.
4. No test starts a real session. That `selfwind plan "<idea>"` opens the intake in a terminal, and that the session keeps to its one yes, is what the owner sees the first time they use it.
5. The proof checks the pinned lines of other plans in the files this checkpoint owns. Three criteria of older plans lose their line here, and each gets its Replaced line from the task that changes the line, so one commit holds both.
6. This plan names no manual action: nothing in it needs a human. No task changes `selfwind.config.json`, so the intake of this repo starts on the pair of the planner until the owner names `models.intake` there.

## The proof

```json
[
  {"id":"intake-list","task":"t1","claim":"Without a list of its own the intake gets the list of the planner, and a list under models.intake is the list of the intake and of no other role.","test":["node","--test","--test-name-pattern","intake list","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Give the intake the ladder instead of the list of the planner when it has no list of its own.","find":"if (role === 'intake') return modelsOf(config, 'planner');","replace":"if (role === 'intake') return config.ladder;"},"status":"passed","evidence":"2026-12-02T10:58:15.064Z test 115 ms, changed run exit 1"},
  {"id":"intake-refused","task":"t1","claim":"A config whose models.intake is no non-empty list of pairs is refused with a line that names models.intake.","test":["node","--test","--test-name-pattern","intake refused","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Take any value as models.intake, without the check for a list of pairs.","find":"} else if (!isLadder(list)) {","replace":"} else if (name === 'intake' ? false : !isLadder(list)) {"},"status":"passed","evidence":"2026-12-02T10:58:15.296Z test 113 ms, changed run exit 1"},
  {"id":"intake-pair","task":"t2","claim":"The plan session starts on the first pair of models.intake.","test":["node","--test","--test-name-pattern","intake pair","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Start the plan session on the first pair of the planner list instead of the intake list.","find":"modelsOf(config, 'intake')[0]","replace":"modelsOf(config, 'planner')[0]"},"status":"passed","evidence":"2026-12-02T10:58:15.537Z test 118 ms, changed run exit 1"},
  {"id":"intake-brief","task":"t2","claim":"The session brief holds the idea, the root and the start command, and no line about a plan number, a draft, a check or an add.","test":["node","--test","--test-name-pattern","opening: the brief holds","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Name the add command in the brief instead of the start command.","find":"- Start command: node ${bin}","replace":"- Add command: node ${bin}"},"status":"passed","evidence":"2026-12-02T10:58:15.780Z test 119 ms, changed run exit 1"},
  {"id":"intake-entry","task":"t2","claim":"Through the real entry point, selfwind plan --print prints the plan skill and then the brief that ends with the start command.","test":["node","--test","--test-name-pattern","intake entry","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Print the brief without the skill in front of it.","find":"${bodyOf(skill)}","replace":"${''}"},"status":"passed","evidence":"2026-12-02T10:58:16.146Z test 187 ms, changed run exit 1"},
  {"id":"replaced-planner-pair","task":"t2","claim":"Plan 0024 names plan-planner-pair under Replaced, replaced by this plan.","test":["node","--test","--test-name-pattern","plans record","test/plans-record.test.ts"],"mutation":{"file":"plans/0024-models-per-role.md","intent":"Take the line of plan-planner-pair out of the form of a record, so that the criterion counts as not replaced.","find":"- plan-planner-pair, replaced by","replace":"- plan-planner-pair replaced by"},"status":"passed","evidence":"2026-12-02T10:58:16.668Z test 272 ms, changed run exit 1"},
  {"id":"skill-intake-steps","task":"t3","claim":"The plan skill has three steps and its rules, in the order intent, goals, start.","test":["node","--test","--test-name-pattern","plan skill steps","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Give the last step another heading than Start.","find":"## 3. Start","replace":"## 3. Begin"},"status":"passed","evidence":"2026-12-02T10:58:16.933Z test 107 ms, changed run exit 1"},
  {"id":"skill-intake-direction","task":"t3","claim":"The direction of a plan session has six parts that end with the open points, and no part for questions.","test":["node","--test","--test-name-pattern","plan skill intent","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Call the part for what the session does not know Questions instead of Open points.","find":"- **Open points**: what you do not know.","replace":"- **Questions**: what you do not know."},"status":"passed","evidence":"2026-12-02T10:58:17.145Z test 104 ms, changed run exit 1"},
  {"id":"skill-intake-text","task":"t3","claim":"The plan skill is the intake text of this plan, line for line.","test":["node","--test","--test-name-pattern","plan skill text","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let the session ask the human about what it does not know, in the first line of the rules.","find":"What you do not know is an open point for the planner, never a question and never a guess.","replace":"What you do not know is a question for the human, never a guess."},"status":"passed","evidence":"2026-12-02T10:58:17.373Z test 112 ms, changed run exit 1"},
  {"id":"skill-lead-open-point","task":"t3","claim":"The lead skill says that an open point of the goal is settled from the code and asked about only when the code does not answer it and only the human can decide it.","test":["node","--test","--test-name-pattern","lead open point","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Let the lead ask about an open point without reading the code first.","find":"Read the code first, and ask about it only when","replace":"Ask about it at once, and ask about it only when"},"status":"passed","evidence":"2026-12-02T10:58:17.584Z test 104 ms, changed run exit 1"},
  {"id":"replaced-plan-smallest","task":"t3","claim":"Plan 0019 names skill-plan-smallest under Replaced, replaced by this plan.","test":["node","--test","--test-name-pattern","plans record","test/plans-record.test.ts"],"mutation":{"file":"plans/0019-least-new-code.md","intent":"Take the line of skill-plan-smallest out of the form of a record, so that the criterion counts as not replaced.","find":"- skill-plan-smallest, replaced by 0032","replace":"skill-plan-smallest, replaced by 0032"},"status":"passed","evidence":"2026-12-02T10:58:18.117Z test 287 ms, changed run exit 1"},
  {"id":"replaced-plan-replaced","task":"t3","claim":"Plan 0031 names skill-plan-replaced under Replaced, replaced by this plan.","test":["node","--test","--test-name-pattern","plans record","test/plans-record.test.ts"],"mutation":{"file":"plans/0031-make-the-plans-in-plans-a-decision.md","intent":"Take the line of skill-plan-replaced out of the form of a record, so that the criterion counts as not replaced.","find":"- skill-plan-replaced, replaced by 0032","replace":"skill-plan-replaced, replaced by 0032"},"status":"passed","evidence":"2026-12-02T10:58:18.639Z test 274 ms, changed run exit 1"},
  {"id":"doc-intake-line","task":"t4","claim":"The line of docs/commands.md about selfwind plan says that the session is the intake, word for word.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say that the session asks its own questions, instead of asking nothing else.","find":"It asks nothing else","replace":"It asks its own questions"},"status":"passed","evidence":"2026-12-02T10:58:18.903Z test 149 ms, changed run exit 1"},
  {"id":"readme-intake-line","task":"t4","claim":"The README says that selfwind plan opens a session that restates the idea, waits for the yes and starts it as one goal or several.","test":["node","--test","--test-name-pattern","short readme","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Say in step 4 that the session writes a plan with you, instead of starting the idea as goals.","find":"waits for your yes and starts it as one goal, or as several","replace":"waits for your yes and writes one small plan with you"},"status":"passed","evidence":"2026-12-02T10:58:19.135Z test 104 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Did anything change outside the owned files, and is anything secret-shaped in the diff?
- Does every text under "Pinned lines" still stand exactly once in its file?
- Is `skills/plan/SKILL.md` the text of this plan, line for line?
- Did `skills/lead/SKILL.md` change by its one line only?
- Does the diff of each of the three older plan files only add lines at its end?
- Did a test that exists change anywhere but in the places its task names?
- Does any test start a real session, or start `selfwind plan` in a way that could open one?
- Does any test leave a directory behind?
- Is `selfwind.config.json` untouched?

Hand over: the plan file and git are the whole state. After the ship, `selfwind plan "<idea>"` in a repo opens the intake. To give it a model of its own, the owner adds `"models": { "intake": [["<model>", "<effort>"]] }` to `selfwind.config.json`. Without it the intake starts on the pair of the planner, `claude-fable-5-2` at `xhigh` by default.

Left out on purpose, with the reason:

- The command keeps its name and the skill its place, `skills/plan/SKILL.md` with the name `plan`. This is how the open point of the goal was settled, from the code: the plan session already is a session with a human whose first step is the intent and the yes, and twelve criteria of older plans and five test files hold the command, its file and its skill. A command of another name would move all of them and delete two files to say the same.
- The session in which a human and an agent write a plan together is gone, with its draft file, its plan number and its check and add lines. `selfwind add <plan file>` and `selfwind check` stay for a plan written by hand. A directory `.selfwind/drafts` that a clone has stays where it is, because `.selfwind/` is not in git.
- The code of the planner does not change. `align` already takes one round of questions with a recommendation each, refuses a second round, and parks only the plan that asked. The one line in the lead skill is all the planner needed.
- At most one park per goal holds for the round of questions. A goal for which no plan passes the check parks once more on `no-plan`. That is the failure path of plans 0024 and 0030, and it stays.
- Nothing stops a session from asking more than its one yes: the skill is an instruction, not a check. The owner sees it in the session.
- A correction is not confirmed a second time. The goal asks for one yes or one correction, and a second wait would be a third human touch.
- The goals of a split are all started at once. The queue plans a later goal when its turn comes, and that is before the earlier one shipped when the earlier one parked. The goal of a later part therefore names the part it builds on.
- A goal with a line break or a quote mark cannot be started: `selfwind start` takes one argument, and nobody asked for a goal from a file.
- Nothing counts the human touches of a plan session: an interactive session writes no ledger line, as since plan 0008.
- `AGENTS.md` does not change. Its rules 2 and 6 do not name the intake, and a change to the charter goes through a pull request of the owner.
- `selfwind.config.json` of this repo gets no `models.intake`. It is the owner's file.

Next plans, in order. Each is planned when its turn comes:

1. The human touches from idea to plan in the ledger, so that the measure of this plan can be read instead of counted by hand.
2. The command and the skill under the name `intake`, if the owner wants the name.

## Replaced

- skill-lead-open-point, replaced by 0069-selfwind-gets-own-set: Step 4 of the lead skill says only that an open point of the goal is for the lead to settle, and never asking what the code answers stands in the principle never-block-on-the-human, as lead-open-point-settle holds.
