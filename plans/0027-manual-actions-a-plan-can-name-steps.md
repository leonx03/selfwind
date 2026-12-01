# Plan 0027: manual actions that only a human starts

## Goal

Some steps of a change can only be done by a human: creating an account, logging in, a first publish by hand, a setting on a web page. With this plan Selfwind handles them in one way. A plan names such a manual action in a block of its own, or a builder names one in its reply when it finds one during the build. Selfwind turns each action into one question in `plans/<plan id>.questions.json`: what the action is, why only a human can do it, and "script it or do it yourself", with the recommendation `script it`. The question is asked as soon as the plan is written, it parks only its own plan, and the queue goes on with the next plan. An answer that starts with `script` writes the action to `plans/<plan id>.actions.json` next to the plan. Any other answer prints the steps as a numbered list to do by hand. A scripted action is a list of steps of three kinds: `run` starts a command, `open` shows a web address with the exact values to fill in and waits for Enter, `ask` asks for a value that later steps use and that is never written to a file or a log. The new command `selfwind act <plan> <action>` runs such an action on the machine where Selfwind runs, also over ssh, because it only reads standard input and prints lines. A rerun goes on at the step that failed, `--dry-run` prints the steps and runs nothing, and a step marked destructive asks `y/N` first. An action that logs in logs out again: as its last step when it succeeds, and at once when a step fails, so the rerun logs in again before it goes on. Only a human starts an action: `selfwind act` refuses inside an agent session and inside any process the factory started (charter rule 17). It works when a demo plan with one step of each kind runs through `selfwind act` with its input on stdin, and a rerun after a failed step starts at that step.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: copy the helpers you need.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test file in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session` or `selfwind plan`. A run step in a test is `process.execPath` with `-e` and a short script, never a real tool.
  - A test that starts `selfwind act` as a process gives it an environment of its own: `process.env` without `NODE_TEST_CONTEXT`, `SELFWIND_FACTORY` and `CLAUDECODE`. A builder session carries `CLAUDECODE`, and the driver's tests will carry `SELFWIND_FACTORY`, so without this the command refuses.
  - Change no test that exists today, except the two test files this plan names as owned: `test/commands-doc.test.ts` and `test/builder-skill.test.ts`.
- The shapes every task shares. `src/actions.ts` (t1) exports them, and the later tasks import them:
  - `interface Fill { field: string; value: string }`
  - `type Step = { kind: 'run'; command: string[]; destructive?: true; login?: true; logout?: true } | { kind: 'open'; url: string; fill: Fill[] } | { kind: 'ask'; name: string; prompt: string }`
  - `interface Action { id: string; what: string; why: string; steps: Step[] }`
  - `checkActions(data: unknown): string[]`, `loadActions(text: string): { actions: Action[]; errors: string[] }`, `actionsFile(planId: string): string`, `readActions(root: string, planId: string): Action[]`, `writeAction(root: string, planId: string, action: Action): void`, `stepLines(action: Action): string[]`, `planActions(planText: string): { actions: Action[]; errors: string[] }`, `actionQuestion(action: Action): { id: string; question: string; recommendation: string; action: Action }`, `SCRIPT_IT = 'script it'`.
  - A value an `ask` step named `otp` got is written `{otp}` in a later step: in an argument of a run command, in the `url` of an open step or in a `value` of its `fill`.
- The shapes of the runner. `src/act.ts` (t2) exports them, and t3 imports them:
  - `interface Io { say(line: string): void; ask(): string | null; run(command: string[]): number | null }`. `say` shows one line to the human. `ask` gives the next line of input without its line end, or null at the end of input. `run` starts a command, waits, and gives its exit code, or null when it did not start.
  - `interface Outcome { ok: boolean; failedAt: number | null }` and `runAction(action: Action, io: Io, startAt?: number): Outcome`. Steps are numbered from 1. Everything is synchronous.
- What exists, read on 2026-12-01 with plan 0026 as the last plan on main:
  - `bin/selfwind.ts` runs `main(args)` of `src/cmd/<name>.ts` and lists the `summary` of every file in `src/cmd/` when it gets no command. `test/commands-doc.test.ts` holds `docs/commands.md` line for line in its list `DOC`, and its test `commands all` fails for a command that the file does not name as `` `selfwind <name> `` followed by a space or a backtick.
  - `src/align.ts`: a question is `{ id, question, recommendation, answer, asked_at, answered_at }` with an optional `used_at`. `loadQuestions` refuses every other field with `<id>: unknown field <name>`. `addQuestions(questions, asked, now)` adds `{ id, question, recommendation }` records and gives a taken id a suffix. `checkNewPlan(text)` returns the errors of a new plan and ends with `return [...errors, ...limitErrors];`. `questionsFile(planId)` throws `invalid plan id: <id>` for an id that does not match `^[a-z0-9][a-z0-9.-]*$`.
  - `src/cmd/answer.ts`: `answer(opts)` writes the answer with `answerQuestion` and `writeQuestions`, appends one `touch` line to the ledger and returns `{ state: 'answered', open }` or `{ state: 'refused', detail }`. `main` prints `answered <plan> <question id>` and then the ready line or the open questions.
  - `src/cmd/start.ts`: `carry(opts)` returns the parked state when the plan has an open question, plans a goal with `align` when there is no plan file, calls `reviewPlan` when the build has not begun, calls `runPlan`, writes a `park-<checkpoint>` question when the run parks, and otherwise calls `shipIt`. `parkedState(root, planId, log)` logs each open question and returns `{ state: 'parked', questions }`.
  - `src/run.ts`: `runPlan` builds each task in a scratch worktree. `promoteTask` reads the reply of the builder with `parsePins` and `parseSkipped` of `src/verdict.ts` and commits the task in the work tree of the plan, `<root>/.selfwind/work/<plan id>`. The plan file of the build is `<root>/.selfwind/work/<plan id>/plans/<plan id>.md`. A run whose checkpoints are all done returns exactly `{ state: 'done' }`, and tests compare that record whole.
  - `src/verdict.ts`: `builderReply(text)` finds the reply record of a builder, the last fenced block that reads as one or else the whole text, and `asReply` keeps its `pins` and `skipped`.
  - `src/env.ts`: `cleanEnv(parent, extra)` gives the environment of every session, proof test and `use` command: the allowlisted names of the parent, then the fixed values of `FIXED`, then the extras.
  - `test/start.test.ts`, `test/run.test.ts` and `test/queue.test.ts` show how a test builds a throwaway repo, a plan text and sessions that are played by a function.
  - `test/skills.test.ts` holds each role skill to 80 lines and reads the first `json` block of the builder skill as a record with exactly the fields `pins` and `skipped`. `test/builder-skill.test.ts` holds the builder skill line for line in its list `SKILL`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The form of an action: its check, its file, its lines, its block in a plan and its question","owns":["src/actions.ts","test/actions.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The runner: steps in order, a stop at the failed step, the logout and the rerun","owns":["src/act.ts","test/act.test.ts"],"waits":["t1"],"why":"The runner imports the shapes and stepLines of src/actions.ts, which t1 writes."},
  {"id":"t3","checkpoint":"c1","title":"The command selfwind act, the mark of the factory and the line in the commands doc","owns":["src/cmd/act.ts","src/env.ts","docs/commands.md","test/act-cmd.test.ts","test/commands-doc.test.ts"],"waits":["t1","t2"],"why":"The command reads the file with src/actions.ts of t1 and runs the action with runAction of t2."},
  {"id":"t4","checkpoint":"c2","title":"A question holds its action, is asked when the plan is written, and its answer scripts it or lists it","owns":["src/align.ts","src/cmd/answer.ts","src/cmd/start.ts","test/action-question.test.ts"],"waits":[],"why":""},
  {"id":"t5","checkpoint":"c2","title":"A builder names an action in its reply, and the skills say how","owns":["src/verdict.ts","src/run.ts","skills/builder/SKILL.md","skills/lead/SKILL.md","test/builder-skill.test.ts","test/action-found.test.ts"],"waits":["t4"],"why":"The run writes questions that hold an action, and the code that keeps that field and holds the ship while a question is open is t4's."}
]
```

### t1

`src/actions.ts` is new and has no runtime import from `src/align.ts`. `test/actions.test.ts` is new. The exports are the ones Read first lists.

`checkActions(data)` returns one line per fault, and an empty list for a good list of actions. A line starts with the id of the action, or with `action <n>` (counted from 1) when it has no valid id, then `: `. A fault of a step names it as `step <n>`.

- A value that is no list gives the one line `the actions are not a list`. (`actions check`)
- An action is an object with exactly the fields `id`, `what`, `why` and `steps`. `id` matches `^[a-z0-9][a-z0-9.-]*$` and stands once in the list. `what` and `why` are strings that hold text and no line break. `steps` is a list with at least one step. Each breach gives a line. (`actions check`)
- A step is an object whose `kind` is `run`, `open` or `ask`; another kind gives a line. A `run` step has `command`, a list of at least one string that are all non-empty, and may carry the marks `destructive`, `login` and `logout`; a mark that is present is `true`. An `open` step has exactly `url`, a string that starts with `https://` or `http://`, and `fill`, a list that may be empty of records with exactly `field` and `value`, both strings that hold text. An `ask` step has exactly `name`, which matches `^[a-z][a-z0-9_]*$`, and `prompt`, a string that holds text. A missing field, a field too many or a wrong type gives a line. (`actions check`)
- A text `{name}`, where the name matches `[a-z][a-z0-9_]*`, in an argument of a run command, in a `url` or in a `value` of `fill` needs an `ask` step with that name earlier in the same action. Otherwise the line is `<id>: step <n> uses {<name>}, and no earlier step asks for it`. Two `ask` steps of one action with the same name give a line. (`asked values`)
- When a step is marked `login`, the last step of the action must be marked `logout`. A step marked `logout` is the last step, comes after a step marked `login`, carries no other mark and uses no `{name}`. Each breach gives a line. An action without these two marks passes. (`login rule`)

`loadActions(text)` parses the text. A text that is no JSON gives `{ actions: [], errors: ['the actions file is not JSON'] }`. Otherwise the errors are those of `checkActions`, and `actions` is the list only when there is no error. (`actions file`)

- `actionsFile(planId)` gives `plans/<plan id>.actions.json` and throws `invalid plan id: <id>` for an id that does not match `^[a-z0-9][a-z0-9.-]*$`. (`actions file`)
- `readActions(root, planId)` gives `[]` when the file is not there, the actions when it reads, and throws `cannot read plans/<plan id>.actions.json: <the errors joined by "; ">` otherwise. (`actions file`)
- `writeAction(root, planId, action)` reads the file with `readActions`, replaces the action with the same id at its place or appends a new one, and writes the list as JSON with two spaces of indent and a line break at its end, through a temporary file in `plans/` that it renames, so a cut-off write leaves the old file. It makes `plans/` when that is not there, and it lets the throw of a broken file pass and writes nothing then. (`actions file`)

`stepLines(action)` gives one line per step, numbered from 1, and never a value: a `{name}` stays as it is written. (`step lines`)

- A run step: `<n>. run: <the command joined by one space>`, then ` (logs in)` when marked `login`, ` (logs out)` when marked `logout`, ` (destructive: asks y/N first)` when marked `destructive`.
- An open step: `<n>. open: <url>`, and when `fill` is not empty ` and fill in: <field> = <value>` for each record, joined by `; `.
- An ask step: `<n>. ask: <prompt> (used later as {<name>})`.

`planActions(planText)` reads the manual actions a plan names. Line ends `\r\n` read as `\n`. A fenced block opens with a line that starts with three backticks and closes with a line that is exactly three backticks; a heading inside a fenced block is no heading. (`plan block`)

- The block is the fenced block whose opening line is three backticks directly followed by `actions`, inside the section `## How it runs`. A plan without such a block gives `{ actions: [], errors: [] }`. A block with that word in another section is not read.
- Two such blocks in How it runs give the one error `more than one actions block in How it runs`.
- A block that is no JSON gives the one error `the actions block is not JSON`. Otherwise the errors are those of `checkActions`, and `actions` is the list only when there is no error.

`actionQuestion(action)` gives the question of an action: its `id` is `action-<action id>`, its `question` is `Manual action <id>: <what> Only a human can do it: <why> Script it or do it yourself?`, its `recommendation` is `SCRIPT_IT`, the text `script it`, and its `action` is the action. (`question text`)

The test names:

- `actions check: a list of actions with the three kinds of step passes, and each broken shape gets one error`
- `asked values: a value in braces needs an earlier ask step with that name, and a name is asked once`
- `login rule: an action that logs in ends with its logout, and a logout stands last, alone and after a login`
- `actions file: plans/<id>.actions.json is read, refused when broken, and written one action at a time`
- `step lines: each step is one numbered line, with its marks and never a value`
- `plan block: the actions of a plan stand in one fenced block of How it runs`
- `question text: an action becomes one question that says what, why and script it or do it yourself`

### t2

`src/act.ts` is new and exports `Io`, `Outcome` and `runAction` as Read first gives them. `test/act.test.ts` is new. Its tests play `Io` with a function that records every line said and every command run, and that answers `ask` from a list. No test starts a process.

`runAction(action, io, startAt = 1)`. A `startAt` below 1 or above the number of steps counts as 1.

- With `startAt` 1 every step runs in its order. Before a step runs, its line of `stepLines` is said. (`runs in order`)
- An `ask` step calls `io.ask()` once and keeps the line, trimmed, as the value of its name. A later run step gets its command with every `{name}` replaced by the value, in every argument. An open step says its `url` and its `fill` values through its line of `stepLines` only, then says `press Enter when it is done` and calls `io.ask()` once; any line goes on. (`runs in order`)
- No line that is said holds a value of an `ask` step: the lines hold `{name}`. (`runs in order`)
- After the last step it says `done <action id>` and returns `{ ok: true, failedAt: null }`. (`runs in order`)
- A run step whose command gives another exit code than 0 fails: it says `step <n> failed: exit code <code>`, no later step runs, and the return is `{ ok: false, failedAt: <n> }`. A command that gives null says `step <n> failed: the command did not start`. (`stops at`)
- An `ask` step that gets null or a line of only spaces fails with `step <n> failed: no value`. An open step that gets null fails with `step <n> failed: the input ended`. (`stops at`)
- A run step marked `destructive` first says `step <n> is marked destructive. Go on? y/N` and calls `io.ask()`. Only the answer `y` or `Y`, trimmed, runs the command. Every other answer and null fail the step with `step <n> failed: not confirmed`, and its command does not run. (`destructive step`)
- When a step fails after a step marked `login` ran with exit code 0 in this call, and the step marked `logout` has not run in this call, it says `logging out` and runs the command of the logout step once, before it returns. A logout that fails then says `the logout failed`, and the return still names the step that failed first. (`logs out`)
- No logout runs when no login step ran with exit code 0 in this call, and none when the step that fails is the logout step itself. On success the logout step runs once, as the last step. (`logs out`)
- With `startAt` k above 1 it first says `going on at step <k>`. Of the steps before k, a run step marked `login` runs again, and an `ask` step asks again when a step that runs in this call uses its value: a step from k on, or a login step before k. Every other step before k is skipped: it says nothing and runs nothing. (`goes on at`)
- A step before k that fails in such a call returns `{ ok: false, failedAt: k }`: the failed step stays where it was. (`goes on at`)

The test names:

- `runs in order: every step runs in its order, an asked value reaches the later steps and no line says it`
- `stops at: a command that fails, an ask without a value and an open without Enter end the action at their step`
- `destructive step: a step marked destructive runs only after y`
- `logs out: after a failed step the logout runs at once, and after the last step once`
- `goes on at: a rerun skips the steps before the failed one, logs in again and asks again for a value it needs`

### t3

`src/cmd/act.ts` and `test/act-cmd.test.ts` are new. `src/env.ts`, `docs/commands.md` and `test/commands-doc.test.ts` each get one addition.

`src/cmd/act.ts` exports `summary`, the text `act <plan> <action> [--dry-run]: run a manual action of a plan yourself, step by step`, and `main(args: string[]): Promise<number>`, and the two helpers below. The command works in the directory it is started in.

- `agentMark(env: Record<string, string | undefined>): string | null` gives `SELFWIND_FACTORY` or `CLAUDECODE`, the first of the two that is set to a non-empty text, or null. (`agent refused`)
- With a mark, `main` prints `selfwind act is started by a human, never by an agent or by Selfwind itself (charter rule 17)` on stderr, returns 1, reads no file and starts nothing, also with `--dry-run`. This is checked before the arguments. (`agent refused`)
- The arguments are a plan, an action id and at most one `--dry-run`, in any place. The plan may be a path: what follows its last `/` or `\`, without `.md`, is the plan id. Anything else, or an id that does not match `^[a-z0-9][a-z0-9.-]*$`, prints `usage: selfwind act <plan> <action> [--dry-run]` on stderr and returns 2. (`act refuses`)
- No file `plans/<plan id>.actions.json` prints `no actions for <plan id>: plans/<plan id>.actions.json is not there` on stderr and returns 1. A file that does not read prints the message of `readActions` and returns 1. An action id the file does not hold prints `unknown action <id>: plans/<plan id>.actions.json has <the ids joined by ", ">` and returns 1. (`act refuses`)
- With `--dry-run` it prints the lines of `stepLines` on stdout and returns 0. It reads no input, starts no command and writes no file. (`dry run`)
- Otherwise it runs the action with `runAction`. `say` writes the line to stdout. `ask` reads one line from file descriptor 0 with a synchronous read of one byte at a time, up to the line break, and never touches `process.stdin`, so nothing is read ahead. A `\r` before the line break is dropped. The end of input gives null, however the platform reports it: a read of zero bytes, or the error that Windows throws on a closed pipe. (`act demo`)
- `run` starts the command with `spawnSync`, with the environment of the human as it is, the directory of the command and `stdio: 'inherit'`, in the way `startOf` gives, and returns its exit code, or null when it did not start. A command of a run step that reads standard input itself gets the input that follows the lines `selfwind act` read. (`rest of stdin`)
- The step that failed is kept in `.selfwind/act/<plan id>/<action id>.json` as `{"step": <n>, "of": "<the sha256 of JSON.stringify(action), in hex>"}`. A failed run writes it and returns 1. The next call reads it and hands its `step` to `runAction` as `startAt`. A run that succeeds removes it and returns 0. The file never holds a value of an `ask` step, and neither does stdout or stderr of the command. (`act demo`)
- A kept step whose `of` is not the sha256 of the action as the file has it now, or a file that is no such record, is not used: the action starts at step 1. (`changed action`)

`startOf(command: string[], env: Record<string, string | undefined>, platform: string): { file: string; args: string[]; verbatim: boolean } | { error: string }` says how a command starts. `run` gives a step whose `startOf` is an error the line of that error through `say` and the result null. (`cmd file`)

- On a platform other than `win32` it gives `{ file: command[0], args: the rest, verbatim: false }`.
- On `win32` a first word that holds `/`, `\` or `:` is taken as the file as it is. Any other first word is looked for in each directory of `PATH`, in order, with each ending of `PATHEXT` in order, or as it is when it already ends in one of them without regard to case. Both variable names are matched without regard to case, their parts are split on `;`, an empty part is skipped, and without `PATHEXT` the endings are `.COM;.EXE;.BAT;.CMD`. The first file that exists is the file. When none exists the result is as on another platform.
- A file that ends in `.cmd` or `.bat`, without regard to case, starts through the command processor: `file` is the value of `ComSpec`, matched without regard to case, or `cmd.exe`; `args` is `/d`, `/s`, `/c` and one line; `verbatim` is true and is passed on as `windowsVerbatimArguments`. The line is a double quote, then the file and each argument, each inside double quotes with a run of backslashes at its end doubled, joined by one space, then a double quote.
- For such a file, an argument that holds `"`, `%`, `!`, `^`, `&`, `|`, `<`, `>` or a line break gives `{ error: 'argument <n> of <first word> holds a character that cmd.exe reads as its own, and it is a .cmd file: do this step by hand' }`, with the arguments counted from 1 and checked after the values are put in.
- The test calls `startOf` with the platform `win32` and a `PATH` of its own on every system. On Windows it also starts a `.cmd` file of its own through `selfwind act` and sees an argument with a space arrive whole.

`src/env.ts`: `FIXED` gets the name `SELFWIND_FACTORY` with the value `1`, so every process the factory starts carries it. (`factory mark`)

`docs/commands.md` gets the line below, directly after the line that starts with `` - `selfwind answer ``, and the list `DOC` of `test/commands-doc.test.ts` gets the same line at the same place. Nothing else in the two files changes. (`commands doc`, the test of that name in `test/commands-doc.test.ts`)

```text
- `selfwind act <plan> <action> [--dry-run]` runs one manual action of a plan: steps only a human can do, such as a login or a first publish. A plan names such an action, or a builder finds one, and Selfwind asks one question about it: the answer `script it` writes its steps to `plans/<plan id>.actions.json`, and any other answer prints them as a list to do by hand. A step runs a command, shows a web address with the values to fill in and waits for Enter, or asks for a value that later steps use and that is never written down. A rerun goes on at the step that failed, `--dry-run` prints the steps and runs nothing, a step marked destructive asks `y/N` first, and an action that logs in logs out again, also when a step fails. Only a human starts it: inside an agent session it refuses.
```

The test `act demo` plays the goal's "works when" through `bin/selfwind.ts`, in a directory of its own that holds `plans/0001-demo.actions.json` with one action `demo`: an `ask` step, an `open` step that uses the value, a run step that writes the value it gets as an argument to a file, and a run step that exits 1 until a file `ok` stands next to it. The first call gets a word and an empty line on stdin: it exits 1, says `step 4 failed: exit code 1`, the file of step 3 holds the word, the kept step is 4, and neither stdout, stderr nor the kept file holds the word. Then the test makes `ok` and removes the file of step 3. The second call gets no input: it exits 0, says `going on at step 4` and `done demo`, step 3 did not run again, and the kept file is gone.

The test names in `test/act-cmd.test.ts`:

- `act demo: a demo plan with one step of each kind runs with its input on stdin, and a rerun after a failed step starts at that step`
- `rest of stdin: the command of a run step reads the input that follows the lines selfwind act read`
- `dry run: --dry-run prints the steps, runs nothing, asks nothing and writes nothing`
- `agent refused: with the mark of the factory or of a harness in its environment selfwind act starts nothing`
- `factory mark: every process that starts from the clean environment carries SELFWIND_FACTORY`
- `cmd file: on Windows a .cmd or .bat is found through PATH and PATHEXT and started through cmd.exe, and an argument cmd.exe would read is refused`
- `act refuses: without a plan and an action it prints its usage, and it names a missing file and an unknown action`
- `changed action: a kept step of an action that changed since is not used`

### t4

`test/action-question.test.ts` is new. `src/align.ts`, `src/cmd/answer.ts` and `src/cmd/start.ts` change as below, and nothing else in them changes.

`src/align.ts`:

- `Question` and `Asked` get the optional field `action?: Action`. `loadQuestions` takes the field `action` the way it takes `used_at`. An `action` for which `checkActions([action])` gives a line is refused with `<id>: action is not a valid action: <the first line>`. (`question holds`)
- `addQuestions` gives the new question the `action` of the asked record when that has one. A question asked without one gets no key `action`. `writeQuestions` and `readQuestions` then keep it. (`question holds`)
- `checkNewPlan(text)` adds, for a text that reads as a plan, each error of `planActions(text)` as `actions: <error>`. They come after the errors it gives today and before the limit errors, which stay last. A plan with a good actions block, or with none, gets no new error. (`block checked`)

`src/cmd/start.ts`:

- New export `askPlanActions(root: string, planId: string, now: number): string[]`. It reads the plan as the build has it: `<root>/.selfwind/work/<plan id>/plans/<plan id>.md` when that file is there, or else `<root>/plans/<plan id>.md`. For each action of `planActions` whose question id `action-<action id>` is not in the questions file yet, it adds the question of `actionQuestion` with `addQuestions` and writes the file once. It returns the question ids it added. A plan whose block has an error throws `the actions of <plan id> do not read: <the first error>`. (`asked at once`)
- `carry` calls it once the plan file is there, after `align` and before `reviewPlan`. When the plan has an open question then, `carry` returns `parkedState` and no session reviews or builds the plan. A second `carry` after the answers asks nothing again and goes on to the build. (`asked at once`)
- After a run that did not park, `carry` calls `askPlanActions` again, so an action that a re-plan put into the plan is asked. Then, when the plan has an open question, it returns `parkedState` and does not call `shipIt`. After the answer the next `carry` ships the plan. (`ship waits`)
- The test for `ship waits` lets the played builder session add an actions block to the plan file of the work tree, which stands in for a re-plan, and sees: one question `action-<id>`, the state parked, main where it was, and after the answer the plan shipped.

`src/cmd/answer.ts`:

- When the question that is answered holds an action and the answer starts with `script`, without regard to case, `answer` first writes the action with `writeAction` and then writes the answer down. Its result gets `action: { id: <action id>, scripted: true, steps: stepLines(action) }`. `--accept` gives the answer `script it`. (`answer scripts`)
- When `writeAction` throws, the question stays open, no touch is logged, and `answer` lets the throw pass, so the command prints its message and exits 1. (`answer scripts`)
- Any other answer to such a question writes no actions file, and the result gets `action` with `scripted: false` and the same `steps`. A question without an action gives a result without the key `action`, as today. (`answer lists`)
- `main` prints, after `answered <plan> <question id>` and before the lines it prints today: for a scripted action `scripted <plan> <action id>: plans/<plan>.actions.json` and `start it yourself: selfwind act <plan> <action id>`; for the other answer `do it yourself, <plan> <action id>:` and then each step line with two spaces before it. (`answer lists` for the list, `action flow` for the scripted lines)
- The test `action flow` runs in a throwaway repo through `bin/selfwind.ts`: `answer 0001-demo action-first --accept` on a questions file whose question holds an action prints the two scripted lines and exits 0, `plans/0001-demo.actions.json` holds the action, and `act 0001-demo first --dry-run` then prints its step lines and exits 0.

The test names:

- `question holds: a question keeps a valid action through adding, writing and reading, and a broken one is refused`
- `block checked: a new plan with a broken actions block is refused, with the limit errors still last`
- `asked at once: a plan that names actions parks on one question each before any session reviews or builds it`
- `ship waits: a plan whose run is done does not ship while a question is open, and an action a re-plan named is asked then`
- `answer scripts: an answer that starts with script writes the action to plans/<id>.actions.json`
- `answer lists: any other answer writes no file and gives the steps as a list`
- `action flow: through the entry point an accepted action question becomes a file that selfwind act prints`

### t5

`test/action-found.test.ts` is new. `src/verdict.ts`, `src/run.ts`, the two skills and `test/builder-skill.test.ts` change as below.

`src/verdict.ts`: new export `parseActions(text: string): Action[]`. (`reply actions`)

- It reads the list `actions` of the reply record that `builderReply` finds; `asReply` keeps that field. A reply that is a bare list of pins, a record without `actions` and a text that is no reply give `[]`.
- An item is kept only when `checkActions([item])` gives no line. Of two items with the same id the first is kept. At most 5 are kept. It never throws, also for an input that is no string.
- `parsePins` and `parseSkipped` give what they give today for a reply with a field `actions`.

`src/run.ts`: in `promoteTask`, next to the line that keeps what a builder skipped, the actions of the reply are read with `parseActions`. (`builder finds`)

- For each action whose question id `action-<action id>` is not in `plans/<plan id>.questions.json` of the root yet, the run adds the question of `actionQuestion` with `addQuestions` and `writeQuestions`, and logs `<checkpoint id> action <action id>`.
- The build goes on: the task is promoted, the checkpoint is proved, reviewed and committed, and the run still returns exactly `{ state: 'done' }`.
- An action whose question is there already is not asked again, so a rebuild of the task asks nothing twice.
- A plan whose builder named an action parks when its run is done, before its ship: `carry` returns the parked state with the question `action-<id>`, main stays where it was, and `queueAll` goes on and carries the next plan. (`found parks`)

`skills/builder/SKILL.md` gets the lines below at its end, after one empty line, and the list `SKILL` of `test/builder-skill.test.ts` gets the same lines. `[fence]` stands for three backticks. The first `json` block of the skill stays as it is. (`builder skill`, the test of that name in `test/builder-skill.test.ts`)

```text
`actions` is a third field, and you add it only when your task needs a step that only a human can do (create an account, log in, a first publish by hand, a setting on a web page) and the brief does not name it. Never do such a step yourself and never ask for a key. Each record names the action, says why only a human can do it and gives its steps:

[fence]json
{"pins": [], "skipped": [], "actions": [{"id": "first-publish", "what": "Publish the package to npm for the first time.", "why": "Only the owner of the npm account can log in to it.", "steps": [{"kind": "run", "command": ["npm", "login"], "login": true}, {"kind": "run", "command": ["npm", "publish"], "destructive": true}, {"kind": "run", "command": ["npm", "logout"], "logout": true}]}]}
[fence]

A step is `run` (`command`, a list), `open` (`url`, and a list `fill` of `field` and `value`) or `ask` (`name` and `prompt`; later steps use the value as `{name}`). Selfwind asks the human one question about each action, and the human starts it.
```

`skills/lead/SKILL.md` gets the lines below directly before the line `## Plan rules`, with one empty line above and below them. `[fence]` stands for three backticks. Nothing else in the skill changes, and it stays under 80 lines. (`lead names`)

```text
A step that only a human can do (create an account, log in, a first publish by hand, a setting on a web page) is never a task. Name it in one fenced block with the info word `actions`, in the section How it runs. Selfwind asks the human one question about each action, and the human starts it, never an agent.

[fence]actions
[{"id": "first-publish", "what": "Publish the package to npm for the first time.", "why": "Only the owner of the npm account can log in to it.", "steps": [{"kind": "run", "command": ["npm", "login"], "login": true}, {"kind": "ask", "name": "otp", "prompt": "The six digits of your authenticator app"}, {"kind": "run", "command": ["npm", "publish", "--otp", "{otp}"], "destructive": true}, {"kind": "open", "url": "https://www.npmjs.com/package/selfwind", "fill": []}, {"kind": "run", "command": ["npm", "logout"], "logout": true}]}]
[fence]

A step is `run` (a command as a list), `open` (a web address and the values to fill in) or `ask` (a value the human gives, used later as `{name}`). Mark a run step that logs in with `"login": true` and end such an action with a run step marked `"logout": true`. Mark a run step that cannot be undone with `"destructive": true`. No plan holds a secret: an `ask` step asks for it when the action runs.
```

The test `lead names` reads the lead skill and asserts: the three paragraphs and the block stand before `## Plan rules`, the block opens with three backticks and `actions`, its one line passes `checkActions` with no line, and a plan text that carries that block in its section How it runs gives that action from `planActions`.

The test names in `test/action-found.test.ts`:

- `reply actions: the actions of a builder reply are read, and one that breaks a rule is dropped`
- `builder finds: an action a builder names becomes one question while the build goes on`
- `found parks: a plan whose builder named an action parks before its ship, and the queue carries the next plan`
- `lead names: the lead skill says how a plan names its manual actions`

## Checkpoints

```json
[
  {"id":"c1","title":"selfwind act runs a scripted action, and only for a human","delivers":"A file plans/<plan id>.actions.json that someone wrote by hand runs with selfwind act: its run, open and ask steps in order, a rerun at the failed step, --dry-run, y/N before a destructive step, the logout also after a failed step, and a refusal inside an agent session or a process of the factory.","use":["node","--test","--test-name-pattern","act demo","test/act-cmd.test.ts"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"A manual action becomes one question, and its answer scripts it or lists it","delivers":"A plan that names manual actions, and a builder that finds one, give one question per action that parks only that plan. The answer script it writes plans/<plan id>.actions.json for selfwind act, and any other answer prints the steps as a list.","use":["node","--test","--test-name-pattern","action flow","test/action-question.test.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. Checkpoint c1 builds the command on its own. t1 goes first, then t2, then t3: each imports what the one before it wrote. After c1 a hand-written `plans/<plan id>.actions.json` runs with `selfwind act`.
2. Checkpoint c2 connects it to the plans. t4 goes first and t5 after it. The code of c1 is in the work tree by then, so both import `src/actions.ts`.
3. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
4. Both `use` commands are one test that starts `bin/selfwind.ts` as a process of its own in a throwaway directory. `selfwind act` needs its input on stdin and an environment without the mark of the factory, and the driver gives a `use` command neither, so the test hands them to the real entry point. The `use` of c1 is the goal's "works when": the demo with one step of each kind, its input on stdin, a failed step and the rerun that starts there. The `use` of c2 answers an action question with `selfwind answer --accept` and prints the scripted action with `selfwind act --dry-run`.
5. This plan names no manual action of its own: nothing in it needs a human.

## The proof

```json
[
  {"id":"actions-check","task":"t1","claim":"A list of actions with the three kinds of step passes the check, and each broken shape gets one error.","test":["node","--test","--test-name-pattern","actions check","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Accept a step of a kind that is not run, open or ask.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"actions-values","task":"t1","claim":"A value in braces needs an earlier ask step with that name.","test":["node","--test","--test-name-pattern","asked values","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Accept a value that no earlier step asks for.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"actions-login","task":"t1","claim":"An action that logs in ends with its logout.","test":["node","--test","--test-name-pattern","login rule","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Accept an action with a login step whose last step is not marked logout.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"actions-file","task":"t1","claim":"The actions file of a plan is read, refused when broken, and written one action at a time.","test":["node","--test","--test-name-pattern","actions file","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Append an action whose id is in the file already instead of replacing it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"step-lines","task":"t1","claim":"Each step of an action is one numbered line that never holds a value.","test":["node","--test","--test-name-pattern","step lines","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Number the steps from 0.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"plan-block","task":"t1","claim":"The actions of a plan are read from the one actions block of its section How it runs.","test":["node","--test","--test-name-pattern","plan block","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Give no error for an actions block that is not JSON.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"action-question","task":"t1","claim":"An action becomes one question that says what it is, why only a human can do it and script it or do it yourself, and recommends script it.","test":["node","--test","--test-name-pattern","question text","test/actions.test.ts"],"mutation":{"file":"src/actions.ts","intent":"Recommend do it yourself.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"run-order","task":"t2","claim":"Every step runs in its order, and an asked value reaches the later steps without being said.","test":["node","--test","--test-name-pattern","runs in order","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Hand the command to run with the name in braces instead of the value.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"run-stops","task":"t2","claim":"A step that fails ends the action at that step.","test":["node","--test","--test-name-pattern","stops at","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Go on after a command that exits with another code than 0.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"run-destructive","task":"t2","claim":"A step marked destructive runs only after the answer y.","test":["node","--test","--test-name-pattern","destructive step","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Take every answer as a yes.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"run-logout","task":"t2","claim":"After a failed step the logout runs at once, and after the last step once.","test":["node","--test","--test-name-pattern","logs out","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Return after a failed step without the logout.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"run-rerun","task":"t2","claim":"A rerun skips the steps before the failed one, logs in again and asks again for a value it needs.","test":["node","--test","--test-name-pattern","goes on at","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Start a rerun at the first step.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-demo","task":"t3","claim":"A demo plan with one step of each kind runs through selfwind act with its input on stdin, and a rerun after a failed step starts at that step.","test":["node","--test","--test-name-pattern","act demo","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Never keep the step that failed.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-stdin","task":"t3","claim":"The command of a run step reads the input that follows the lines selfwind act read.","test":["node","--test","--test-name-pattern","rest of stdin","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Read more than one byte of input at a time.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-dry-run","task":"t3","claim":"With --dry-run selfwind act prints the steps and runs nothing.","test":["node","--test","--test-name-pattern","dry run","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Run the action also with --dry-run.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-agent","task":"t3","claim":"With the mark of the factory or of a harness in its environment selfwind act starts nothing.","test":["node","--test","--test-name-pattern","agent refused","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Let a process that carries a mark start the action.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-factory-mark","task":"t3","claim":"Every process that starts from the clean environment carries SELFWIND_FACTORY.","test":["node","--test","--test-name-pattern","factory mark","test/act-cmd.test.ts"],"mutation":{"file":"src/env.ts","intent":"Give the mark of the factory another name.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-cmd-file","task":"t3","claim":"On Windows a .cmd or .bat file is found through PATH and PATHEXT and started through cmd.exe, and an argument cmd.exe would read is refused.","test":["node","--test","--test-name-pattern","cmd file","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Start a .cmd file directly instead of through cmd.exe.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-refuses","task":"t3","claim":"Without a plan and an action selfwind act prints its usage and exits 2, and it names a missing file and an unknown action and exits 1.","test":["node","--test","--test-name-pattern","act refuses","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Exit 0 after the usage.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-changed","task":"t3","claim":"A kept step of an action that changed since is not used.","test":["node","--test","--test-name-pattern","changed action","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Use the kept step also when the action changed.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"act-doc","task":"t3","claim":"The commands doc holds the line about selfwind act, word for word.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Change one word in the line about selfwind act.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"question-action","task":"t4","claim":"A question keeps a valid action through adding, writing and reading, and a broken one is refused.","test":["node","--test","--test-name-pattern","question holds","test/action-question.test.ts"],"mutation":{"file":"src/align.ts","intent":"Drop the action when a question is added.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"block-checked","task":"t4","claim":"A new plan with a broken actions block is refused.","test":["node","--test","--test-name-pattern","block checked","test/action-question.test.ts"],"mutation":{"file":"src/align.ts","intent":"Leave the errors of the actions block out of the check of a new plan.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"asked-at-once","task":"t4","claim":"A plan that names actions parks on one question each before any session reviews or builds it.","test":["node","--test","--test-name-pattern","asked at once","test/action-question.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Go on to the review and the build while a question about an action is open.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ship-waits","task":"t4","claim":"A plan whose run is done does not ship while a question is open.","test":["node","--test","--test-name-pattern","ship waits","test/action-question.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Ship a plan that has an open question after its run.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"answer-scripts","task":"t4","claim":"An answer that starts with script writes the action to the actions file of the plan.","test":["node","--test","--test-name-pattern","answer scripts","test/action-question.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Write no actions file for the answer script it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"answer-lists","task":"t4","claim":"Any other answer writes no file and gives the steps as a list.","test":["node","--test","--test-name-pattern","answer lists","test/action-question.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Print the steps of a do it yourself answer without the two spaces before each line.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"action-flow","task":"t4","claim":"Through the entry point an accepted action question becomes a file that selfwind act prints.","test":["node","--test","--test-name-pattern","action flow","test/action-question.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Name another file in the line that starts with scripted.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"reply-actions","task":"t5","claim":"The actions of a builder reply are read, and one that breaks a rule is dropped.","test":["node","--test","--test-name-pattern","reply actions","test/action-found.test.ts"],"mutation":{"file":"src/verdict.ts","intent":"Keep an action that breaks a rule of the actions check.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"builder-finds","task":"t5","claim":"An action a builder names becomes one question while the build goes on.","test":["node","--test","--test-name-pattern","builder finds","test/action-found.test.ts"],"mutation":{"file":"src/run.ts","intent":"Ask again about an action whose question is there already.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"found-parks","task":"t5","claim":"A plan whose builder named an action parks before its ship, and the queue carries the next plan.","test":["node","--test","--test-name-pattern","found parks","test/action-found.test.ts"],"mutation":{"file":"src/verdict.ts","intent":"Read the actions of a reply from another field than actions.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"builder-skill-actions","task":"t5","claim":"The builder skill says how a builder names a manual action, word for word.","test":["node","--test","--test-name-pattern","builder skill","test/builder-skill.test.ts"],"mutation":{"file":"skills/builder/SKILL.md","intent":"Change one word in the paragraph about the field actions.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"lead-skill-actions","task":"t5","claim":"The lead skill says how a plan names its manual actions, with a block that passes the check.","test":["node","--test","--test-name-pattern","lead names","test/action-found.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Name another info word than actions for the block.","find":"","replace":""},"status":"failed","evidence":null}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does any test start a real session, `npm` or a network command, does any test leave a directory behind, and does any line that `selfwind act` prints or writes hold a value of an `ask` step.

Hand over: the plan file and git are the whole state. To see it yourself after the ship, write a `plans/<plan id>.actions.json` by hand for any plan, with one `ask`, one `open` and one `run` step, and run `selfwind act <plan id> <action id> --dry-run`, then without `--dry-run`, in a terminal of your own. Inside an agent session it refuses.

Left out on purpose, with the reason:

- Selfwind never starts an action and never waits for one to be done. The answer to the question carries the plan on; the human runs the action when it suits. A build whose proof needs the action done is against charter rule 17 anyway.
- The actions file is not committed by Selfwind. It stands next to the plan, and the human commits it if they want it in the repo.
- A reviewer cannot name an action in its verdict, which stays two fields. Its reason goes to the lead on a re-plan, and an action the lead then puts into the plan is asked after that run.
- A builder at a higher level may name the same action under another id, and then it is asked twice. The same id is asked once.
- Ctrl+C while a step runs. No test here can send it on Windows, so nothing is promised: a login may stay behind, and the rerun logs in again and logs out as its last step.
- The `open` step prints the address and opens no browser, so it works over ssh.
- An argument with a character that cmd.exe reads as its own is refused for a `.cmd` file instead of escaped. The human does that step by hand.
- An answer of "do it yourself" cannot be turned into a script later. The steps were printed, and `selfwind status` no longer shows the question.
- Nothing was run on Linux or macOS. The lookup through `PATH` and `PATHEXT` is tested with the platform given as an argument, and the real start of a `.cmd` file only on Windows.
- `README.md` and `skills/plan/SKILL.md` stay as they are. A plan session reads the plan form in the lead skill, which now holds the actions block.

Next plans, in order. Each is planned when its turn comes:

1. Publishing from GitHub when the owner pushes a version tag, with the first publish by hand as a manual action of that plan.
2. Ctrl+C during a step: end the step, log out, keep the step for the rerun.
