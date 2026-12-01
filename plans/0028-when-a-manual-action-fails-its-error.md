# Plan 0028: a failed manual action comes back to Selfwind as a new plan

## Goal

When a command of a manual action fails, `selfwind act` hands the error back to Selfwind by itself, so the owner no longer copies an error into a session by hand. An action often runs after its plan has shipped, so there is no next round of that plan to give the error to, and a shipped plan stays closed; the error becomes the goal of a new plan instead. With this plan `selfwind act` keeps the last 20 lines that a run step writes on standard error, while it still shows them live and leaves standard input and standard output with the terminal, so a command such as `npm login` prompts as it does today. When the command exits with another code than 0 or does not start, `selfwind act` builds a failure text: the plan, the action, what the action does, the line of the failed step as `stepLines` gives it (a `{name}` stays and no asked value shows), the exit code or `did not start`, and the kept lines. In those lines every value an `ask` step got is replaced by its `{name}`, and when `scan` of `src/scan.ts` still finds a secret in them, they are left out and the text says so. It then writes that text down as a new goal through `startGoal`, the path of `selfwind start`, tells the daemon as `selfwind start` does, and prints the id of the new plan. The goal asks to find the cause and fix it in the repo, or, when only the owner can fix it, to say exactly what to change; after that the owner reruns `selfwind act <plan> <action>`, which goes on at the failed step. `--no-report` leaves all of this out and gives the command the standard error of the terminal as before, and `--dry-run` never reports. What a lead or a builder of a plan that is not shipped gets under "Last attempt" does not change. It works when a demo action whose run step prints a line on standard error and exits with 1 makes `selfwind act` print the id of a new plan whose goal holds that line, the step line and the exit code; when an asked value that the command prints on standard error stands in that goal only as `{name}`; and when a secret-shaped line on standard error leaves the goal without the kept lines.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: copy the helpers you need.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. A test that needs a secret-shaped text puts it together from parts when it runs, as `test/scan.test.ts` does (`'ghp_' + 'a1B2'.repeat(9)`), also inside the script of a run step. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session` or `selfwind plan`. A run step in a test is `process.execPath` with `-e` and a short script, never a real tool.
  - Never start `selfwind act` by hand. After this plan a failed step writes a goal into `plans/` of the directory it runs in and knocks on the daemon of the home, and with the home of the owner that starts a round on the owner's real repos. Only a test starts it: in a directory of its own under `os.tmpdir()`, with a home of its own (`HOME` and `USERPROFILE` both set to a fresh directory that the test removes), and with an environment without `NODE_TEST_CONTEXT`, `SELFWIND_FACTORY` and `CLAUDECODE`, as `withDirs`, `childEnv` and `act` of `test/act-cmd.test.ts` do it.
  - Tests that exist change only in three places: the five tests of `test/act.test.ts` get `async` and `await` (t1), the test `act refuses` of `test/act-cmd.test.ts` gets the new usage text and three more assertions (t3), and the list `DOC` of `test/commands-doc.test.ts` gets the new line (t3).
- The shapes of the runner. `src/act.ts` (t1) exports them, and t3 imports them:
  - `interface Failed { step: number; code: number | null; asked: [string, string][] }`. `step` is the number of the run step whose command failed, from 1. `code` is its exit code, or null when the command did not start. `asked` holds one pair of name and value for each `ask` step that got a value in this call, in the order of the steps.
  - `interface Io { say(line: string): void; ask(): string | null; run(command: string[]): number | null | Promise<number | null>; failed?(f: Failed): void }`.
  - `interface Outcome { ok: boolean; failedAt: number | null }`, as today, and `runAction(action: Action, io: Io, startAt?: number): Promise<Outcome>`.
- The shapes of the failure text. `src/failure.ts` (t2) exports them, and t3 imports them:
  - `KEPT_LINES = 20`, `LINE_CUT = 300`, `TAIL_BYTES = 65536`.
  - `errTail(limit?: number): { add(chunk: Uint8Array): void; text(): string; held(): number }`.
  - `interface Failure { plan: string; action: Action; step: number; code: number | null; stderr: string; asked: [string, string][] }` and `failureGoal(f: Failure): string`.
- The failure text, which is the goal of the new plan. It is these lines joined by `\n`, with no line break at its end. Line 2 is empty. `<step line>` is `stepLines(action)[step - 1]`.

```text
Manual action <action id> of plan <plan id> failed at step <step>. Its steps stand in plans/<plan id>.actions.json. Find the cause and fix it in the repo, or, when only the owner can fix it, say exactly what the owner has to change. Then the owner reruns `selfwind act <plan id> <action id>`, which goes on at the failed step.

What the action does: <what>
The step that failed: <step line>
How it ended: exit code <code>
The last lines it wrote on standard error, with each value the owner typed shown as its {name}:
<kept line>
<kept line>
```

  - When the command did not start, line 5 is `How it ended: did not start`.
  - When there is no kept line, the text ends after line 5 with the one line `It wrote nothing on standard error.`
  - When the kept lines read as a secret, the text ends after line 5 with the one line `The lines it wrote on standard error are left out: they hold what reads as a secret.`
- What exists, read on 2026-12-02 with plan 0027 as the last plan on main:
  - `src/actions.ts` exports `Action` (`{ id, what, why, steps }`), `Step` and `stepLines(action)`, which gives one line per step, numbered from 1, such as `2. run: tool publish --otp {otp}`, and never a value.
  - `src/act.ts`: `runAction(action, io, startAt = 1)` is synchronous and returns the `Outcome`. Its inner function `once(i)` runs one step and gives the reason it failed or null; for a run step it calls `io.run(fill(s.command))`, and null gives `step <n> failed: the command did not start`, another number than 0 gives `step <n> failed: exit code <code>`. The values of the `ask` steps stand in the map `values`. After a failed step it says the reason and then, after a login of this call, says `logging out` and runs the logout command with `io.run`; another result than 0 says `the logout failed`.
  - `test/act.test.ts` has five tests that call `runAction` without waiting and compare its result whole with `assert.deepEqual`: `runs in order`, `stops at`, `destructive step`, `logs out` and `goes on at`. Their helper `playIo` plays an `Io` without `failed`.
  - `src/cmd/act.ts`: `summary` is `act <plan> <action> [--dry-run]: run a manual action of a plan yourself, step by step` and `USAGE` is `usage: selfwind act <plan> <action> [--dry-run]`. `main` takes `--dry-run` out of the arguments and refuses with the usage and 2 when it stands twice or the rest is not a plan and an action. `run` of its `Io` starts the command with `spawnSync` in the way `startOf` gives, with `cwd: root`, `env: process.env`, `stdio: 'inherit'`, `windowsVerbatimArguments: start.verbatim` and `windowsHide: true`, and gives null for `r.error` and else `r.status ?? 1`. After `runAction` a success removes `.selfwind/act/<plan id>/<action id>.json` and returns 0, and a failure writes `{"step": <failedAt>, "of": <hash>}` there and returns 1.
  - `test/act-cmd.test.ts` has the helpers `withDirs`, `childEnv`, `act`, `writeActions` and `hashOf`. Its test `act refuses` compares stderr with `usage: selfwind act <plan> <action> [--dry-run]\n` at two places. Its tests `act demo`, `human environment` and `changed action` let a run step fail, each in a directory and with a home of its own.
  - `src/cmd/start.ts`: `startGoal({ root, goal, log })` trims the goal, writes it with a line break to `plans/<new id>.goal.txt`, calls `log` with `plan <new id>` and resolves with `{ plan: <new id> }`. The id is the highest four-digit number that starts a name in `plans/`, plus 1 and padded to four digits, then `-` and the first words of the goal in lower case joined by `-`, as many as fit in 40 characters. With `plans/0001-demo.actions.json` as the only file and the failure text of the action `demo` of plan `0001-demo`, the id is `0002-manual-action-demo-of-plan-0001-demo`. `main` of that file then prints `readyLine(plan, await handOver(process.cwd()))`.
  - `src/signal.ts`: `handOver(root, home = os.homedir())` knocks on the daemon of that home, and `readyLine(planId, how)` gives `ready <plan id>: selfwind queue carries it on` when no daemon answers.
  - `src/scan.ts`: `scan(text, file = '')` gives one finding per secret shape it sees in a line, and an empty list for a text without one.
  - `docs/commands.md` has one line that starts with `` - `selfwind act ``, and `test/commands-doc.test.ts` holds the file line for line in its list `DOC`.
  - `bin/selfwind.ts` runs `main(args)` of `src/cmd/<name>.ts` and sets the exit code to what it resolves with.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The runner waits for a command and tells its caller which command failed","owns":["src/act.ts","test/act.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The failure text: the kept lines of standard error, asked values as names, and no lines that read as a secret","owns":["src/failure.ts","test/failure.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"selfwind act keeps standard error, starts a plan for a failed command, and has --no-report","owns":["src/cmd/act.ts","docs/commands.md","test/act-cmd.test.ts","test/act-report.test.ts","test/commands-doc.test.ts"],"waits":["t1","t2"],"why":"The command awaits runAction and fills the failed record of src/act.ts, which t1 writes, and it builds the goal with errTail and failureGoal of src/failure.ts, which t2 writes."}
]
```

### t1

`src/act.ts` and `test/act.test.ts` change, and nothing else. `src/cmd/act.ts` still calls `runAction` without waiting until t3 changes it, so `test/act-cmd.test.ts` fails in your tree: that file is t3's, leave it.

`src/act.ts` exports `Failed`, `Io`, `Outcome` and `runAction` as Read first gives them.

- `runAction` returns a promise of the `Outcome` and waits for each result of `io.run` before anything else happens. The next step starts after the command of this step has ended. The result a promise gives counts as a plain result counts today: 0 goes on, another number fails the step with `step <n> failed: exit code <code>`, and null fails it with `step <n> failed: the command did not start`. (`waits for run`)
- The logout after a failed step is waited for as well: `the logout failed` is said when its promise gives another result than 0 and is not said when it gives 0, and the promise of `runAction` settles only after the logout command has ended. (`waits for run`)
- A `run` that gives a plain number or null works as today, and so does everything else of the runner. The five tests that exist assert that: each becomes an `async` function and gets `await` before each call of `runAction`, and nothing else in them changes. (`runs in order`, `stops at`, `destructive step`, `logs out`, `goes on at`)
- When the `Io` has a `failed`, `runAction` calls it once for a run step of its loop whose command gave another exit code than 0 or null. The record holds `step`, the number of that step itself; `code`, the exit code or null; and `asked`, one pair `[name, value]` for each `ask` step that got a value in this call, in the order of the steps, with the value as a command gets it, trimmed. (`failed hook`)
- `failed` is called directly after that `run` gave its result: before the line `step <n> failed: ...` is said and before the logout command runs. (`failed hook`)
- A login step before `startAt` that fails on a rerun gives `failed` its own step number, while `failedAt` of the outcome stays `startAt`. (`failed hook`)
- `failed` is not called for an `ask` step without a value, for an open step whose input ended, for a destructive step that is not confirmed, for an action that succeeds, and not a second time for a logout that fails after a failed step. (`failed hook`)

The test `waits for run` plays `run` with a function that gives a promise which settles on a later turn of the event loop, and that records the start and the end of each command in one list. With three run steps whose second gives 3, the list is start and end of the first, start and end of the second and nothing of the third, the line `step 2 failed: exit code 3` is said and the outcome is `{ ok: false, failedAt: 2 }`. A promise of null says `step 1 failed: the command did not start`. With a login, a failing step and a logout, the end of the logout stands in the list when the promise of `runAction` settles, `the logout failed` is said for a logout whose promise gives 1 and is not said for one that gives 0.

The test `failed hook` plays an `Io` with a `failed` that records into the same list as `run` and `say`. Its action is an `ask` named `otp`, a login step whose command holds `{otp}`, a step that fails and a logout step. With the answer `  zq-probe-11 ` and the exit code 7 for the third step, `failed` got exactly `{ step: 3, code: 7, asked: [['otp', 'zq-probe-11']] }`, once, and the order in the list is: the failing command, `failed`, the line `step 3 failed: exit code 7`, the line `logging out`, the logout command. The same run with a logout that exits 1 still calls `failed` once. A command that gives null hands over `code: null`. A rerun with `startAt` 4 whose login step gives 1 hands over `step: 2`, and the outcome is `{ ok: false, failedAt: 4 }`. Then the cases in which `failed` is never called, each with an `Io` that has one: an `ask` that gets null, an open step that gets null, a destructive step answered `n`, and an action that succeeds.

The test names, both new in `test/act.test.ts`:

- `waits for run: a command whose result is a promise ends before the next step starts, and its exit code counts`
- `failed hook: a run step that fails hands its number, its exit code and the asked values to the Io before the logout, and no other failure does`

### t2

`src/failure.ts` and `test/failure.test.ts` are new. `src/failure.ts` imports `scan` from `./scan.ts`, `stepLines` from `./actions.ts` and the type `Action` from `./actions.ts`, and nothing else of the repo. Its exports are the ones Read first lists. No test here starts a process.

`errTail(limit = TAIL_BYTES)` gives a keeper for what one command writes on standard error. `add(chunk)` takes the next bytes, `text()` gives the kept bytes read as UTF-8, and `held()` gives the number of bytes it holds.

- While at most `limit` bytes were added in all, `text()` is all of them in their order. A character whose bytes arrive in two chunks reads as that character. (`err tail`)
- It never holds more than `limit` bytes: after every `add`, `held()` is at most `limit`, and what it holds are the last bytes that were added. (`err tail`)
- Once bytes were dropped, `text()` leaves out the first line of what it holds, up to and including its first `\n`: that line may be cut in the middle, and an asked value with it. With no `\n` in what it holds, `text()` is then the empty text. (`err tail`)
- Without an argument the limit is `TAIL_BYTES`: after 70000 bytes were added, `held()` is 65536. (`err tail`)

The test `err tail` uses a limit of 16 in every case but its last. The bytes of `first line\nsecond\nthird\n`, added in two chunks, give `held()` 16 and the text `second\nthird\n`. Twenty bytes without a line break give the empty text. Ten bytes give themselves back whole. The two bytes of `é`, added one by one, give `é`. The last case makes a keeper with `errTail()`, without an argument, and adds seven chunks of 10000 bytes to it: `held()` is then 65536, and `TAIL_BYTES` is that number.

`failureGoal(f)` gives the failure text of Read first, with `<action id>` and `<what>` from `f.action`, `<plan id>` from `f.plan`, `<step>` from `f.step`, the step line `stepLines(f.action)[f.step - 1]`, and line 5 from `f.code`: `How it ended: exit code <code>`, or `How it ended: did not start` for null. (`failure goal`)

The kept lines come from `f.stderr` in these five steps, in this order:

1. Every occurrence of a value of `f.asked` becomes `{<its name>}`. This is one pass over the text: where two values start at the same place the longer one counts, and what a replacement put in is not searched again. A value is taken letter for letter, not as a pattern. A pair whose value is the empty text replaces nothing. (`asked hidden`)
2. The text is split at `\n`. Each line loses the white space at its end, a `\r` included, and then everything up to and including its last `\r`, as a terminal shows a line that was written over. A line that is empty then is left out. (`failure goal`)
3. The last `KEPT_LINES` of these lines are the kept lines. (`failure goal`)
4. When `scan` finds anything in the kept lines joined by `\n`, they are left out and the text ends with the line about a secret. The scan reads the lines after step 1 and before step 5. (`secret left out`)
5. Each kept line longer than `LINE_CUT` characters is cut to its first `LINE_CUT`. (`failure goal`)

- With kept lines the text ends with the line `The last lines it wrote on standard error, with each value the owner typed shown as its {name}:` and then the kept lines, one per line. Without one it ends with `It wrote nothing on standard error.` The text never ends with a line break. (`failure goal`)
- Only the kept lines get values replaced: the line about what the action does and the step line stand as the action has them. (`asked hidden`)
- An asked value that reads as a secret is replaced before the scan, so it does not leave the lines out. A secret that step 5 would cut in two still leaves them out. A secret in a line that is not among the kept lines changes nothing. (`secret left out`)

The test `failure goal` calls `failureGoal` for the plan `0001-demo` and an action `demo` with the `what` `Demo action.`, an `ask` step named `word` and a run step with the command `tool`, `publish`, `--otp`, `{word}`, with `step` 2 and `code` 1. Its standard error holds 25 numbered lines that end in `\r\n`, an empty line, a line with spaces at its end, the line `10%\r50%\rdone` and a line of 400 characters as its last. The test compares the whole text with the lines it expects, written out in the test: line 1 with `demo`, `0001-demo` and step 2, the empty line, `What the action does: Demo action.`, `The step that failed: 2. run: tool publish --otp {word}`, `How it ended: exit code 1`, the line that introduces the kept lines, and exactly the last 20 lines, with `done` for the line that was written over and 300 characters for the last. With `code` null line 5 is `How it ended: did not start`. With a standard error that is empty, and with one of only spaces and line breaks, the text ends with `It wrote nothing on standard error.`

The test `asked hidden` calls `failureGoal` for the plan and the action of the test `failure goal`, with `step` 2 and `code` 1, and hands over values that the standard error holds: a value that stands twice in one line and once in another is `{word}` at all three places and the text does not hold it; of the values `abc` and `abcd` the text `abcd` becomes the name of the longer; with the pairs `['a', 'x1']` and `['b', 'a']` the line `x1 a` becomes `{a} {b}`; the value `a.b*c(` is replaced where it stands and the line `axb` stays; a pair with the empty value changes nothing; with the pair `['word', 'Demo']` and the standard error `Demo down` the kept line is `{word} down` and the text still has the line `What the action does: Demo action.`; and with the pair `['word', 'publish']` and the standard error `cannot publish` the kept line is `cannot {word}` and the text still has the line `The step that failed: 2. run: tool publish --otp {word}`.

The test `secret left out` puts its secret-shaped texts together from parts. A standard error with a plain line and a secret-shaped line gives a text that ends with `The lines it wrote on standard error are left out: they hold what reads as a secret.`, that does not hold the plain line as a line, and in which `scan` finds nothing. A line of 290 letters, one space and then a secret-shaped text leaves the lines out as well; the space has to be there, because `scan` finds such a shape only where a word starts, and with it the cut of step 5 falls inside the secret-shaped text. An asked value that is secret-shaped and stands in a line gives the line with `{<name>}` and keeps the lines. Twenty-five lines whose first is secret-shaped give the last 20 lines, kept.

The test names in `test/failure.test.ts`:

- `err tail: the bytes a command wrote read back whole, and past the limit only the last ones without their first, cut line`
- `failure goal: the text names the plan, the action, what it does, the step line and how it ended, and holds the last 20 lines`
- `asked hidden: every value an ask step got stands in the kept lines only as its name in braces`
- `secret left out: kept lines in which scan finds a secret are left out, and the text says so`

### t3

`test/act-report.test.ts` is new. `src/cmd/act.ts` changes as below. `test/act-cmd.test.ts`, `docs/commands.md` and `test/commands-doc.test.ts` each change in one place. `src/cmd/act.ts` imports `errTail` and `failureGoal` from `../failure.ts`, `startGoal` from `./start.ts`, and `handOver` and `readyLine` from `../signal.ts`.

The flag:

- `summary` is `act <plan> <action> [--dry-run] [--no-report]: run a manual action of a plan yourself, step by step`, and the usage line is `usage: selfwind act <plan> <action> [--dry-run] [--no-report]`. (`act refuses`)
- The arguments are a plan, an action id, at most one `--dry-run` and at most one `--no-report`, in any place. `--no-report` twice prints the usage on stderr and returns 2, as `--dry-run` twice does. (`act refuses`)
- With `--dry-run` it prints the step lines and returns 0 as today, with and without `--no-report`, and starts no plan. (`no report`)

`run` of the `Io`, without `--no-report`:

- It starts the command with `spawn` of `node:child_process` in the way `startOf` gives, with the directory, the environment, `windowsVerbatimArguments` and `windowsHide` as today. (`human environment` and `cmd file`, the tests of those names in `test/act-cmd.test.ts`, which stay as they are)
- Standard input and standard output of the command are those of `selfwind act`, and its standard error is a pipe. (`live stderr` for the input, `report demo` for the output, `no report` for the pipe)
- Every chunk that arrives on the pipe is written to the standard error of `selfwind act` at once, as the bytes it is, with no wait for a line end or for the end of the command. (`live stderr`)
- Every chunk is also added to an `errTail()` that `run` makes for this command and keeps as the current one. (`report demo`)
- It gives its result when the command has ended and the pipe is closed, so a line the command wrote directly before it ended is kept. (`report demo`)
- The result is the exit code, or 1 when a signal ended the command. A command that did not start gives null: Node reports it with an `error` event and after that a `close` with a negative code, and the first of the two decides. (`how it ended`)

`failed` of the `Io`, without `--no-report`: it keeps the record it gets and `text()` of the current tail at that moment. The logout command that runs after it gets a tail of its own and changes neither. (`after logout`)

After `runAction`:

- A failed outcome writes the kept step as today and returns 1, with or without a report. (`report demo`, `no report`)
- When `failed` was called, `main` then builds the goal with `failureGoal({ plan: <plan id>, action, step, code, stderr: <the kept text>, asked })`, calls `startGoal({ root, goal, log: say })`, which prints `plan <new plan id>`, and then says `readyLine(<new plan id>, await handOver(root))`. (`report demo`)
- The asked values reach `failureGoal` and nothing else: no line `selfwind act` prints and no file it writes holds one. (`asked value`)
- A command that did not start is reported with `code: null`. (`how it ended`)
- When `failed` was not called, no plan is started: an `ask` without a value and a destructive step that is not confirmed write the kept step, return 1, print nothing on stderr and leave `plans/` as it was. (`stopped by hand`)

With `--no-report`: `run` starts the command with all three of its streams those of `selfwind act`, as today, the `Io` has no `failed`, and a failed step starts no plan. (`no report`)

`test/act-cmd.test.ts`: in the test `act refuses` the usage text becomes the new one at its two places, and the test gets three more assertions: `act 0001-demo demo --no-report --no-report` gives the exit code 2, its stderr is the new usage line with a line break at its end, and `summary` of `src/cmd/act.ts` is the new text. Nothing else in the file changes.

In `docs/commands.md` the line that starts with `` - `selfwind act `` is replaced by the line below, and the entry of that line in the list `DOC` of `test/commands-doc.test.ts` by the same line. Nothing else in the two files changes. (`commands doc`, the test of that name in `test/commands-doc.test.ts`)

```text
- `selfwind act <plan> <action> [--dry-run] [--no-report]` runs one manual action of a plan: steps only a human can do, such as a login or a first publish. A plan names such an action, or a builder finds one, and Selfwind asks one question about it: the answer `script it` writes its steps to `plans/<plan id>.actions.json`, and any other answer prints them as a list to do by hand. A step runs a command, shows a web address with the values to fill in and waits for Enter, or asks for a value that later steps use and that is never written down. A rerun goes on at the step that failed, `--dry-run` prints the steps and runs nothing, a step marked destructive asks `y/N` first, and an action that logs in logs out again, also when a step fails. When a command fails or does not start, the error goes back to Selfwind as a new goal, written down as `selfwind start` writes one: the step, how it ended and the last 20 lines the command wrote on standard error, with every value you typed shown as its `{name}` and without those lines when they read as a secret. It prints the id of the new plan, `selfwind queue` plans the fix, and after the fix you run the action again. `--no-report` leaves this out. Only a human starts it: inside an agent session it refuses.
```

The tests of `test/act-report.test.ts` start `bin/selfwind.ts` as a process. The file begins with its own copies of `withDirs`, `childEnv`, `act`, `writeActions` and `hashOf` of `test/act-cmd.test.ts`. Each test writes `plans/0001-demo.actions.json` in its directory, and every run step is `process.execPath` with `-e` and a script. A script puts the line it prints together from parts, so the step line, which shows the script, does not hold that line.

- `report demo`: the action `demo` has the `what` `Demo action.` and one run step whose script writes the line `on stdout` on standard output, writes the line `the registry said no` on standard error directly before it ends, and exits with 1. `act 0001-demo demo` exits with 1. Its stderr holds `the registry said no`. Its stdout holds `on stdout` and `step 1 failed: exit code 1`, and its last two lines are `plan 0002-manual-action-demo-of-plan-0001-demo` and `ready 0002-manual-action-demo-of-plan-0001-demo: selfwind queue carries it on`. The file `plans/0002-manual-action-demo-of-plan-0001-demo.goal.txt` is there: its first line starts with `Manual action demo of plan 0001-demo failed at step 1.` and holds `` `selfwind act 0001-demo demo` ``, and its lines include `What the action does: Demo action.`, `The step that failed: ` followed by the first line of `stepLines` for that action, `How it ended: exit code 1` and `the registry said no`. No line of it is `on stdout`. The kept step `.selfwind/act/0001-demo/demo.json` is `{ step: 1, of: <the hash> }`.
- `asked value`: the action `ask` has an `ask` step named `word` and a run step with the argument `{word}` whose script writes `saw ` and that argument on standard error and exits with 1. With the input `swordfish-42` and a line break, the goal file of the new plan has the line `saw {word}`, its step line holds `{word}`, and neither the goal file, nor stdout, nor the kept step holds `swordfish-42`.
- `secret lines`: the script of the action `leak` writes the line `before` and then a secret-shaped line on standard error, put together from parts inside the script, and exits with 1. The goal file of the new plan has the line `The lines it wrote on standard error are left out: they hold what reads as a secret.`, no line of it is `before`, and `scan` of `src/scan.ts` finds nothing in it.
- `how it ended`: the action `missing` names a command that no directory holds. Its run says `step 1 failed: the command did not start`, and `plans/0002-manual-action-missing-of-plan-0001-demo.goal.txt` has the lines `How it ended: did not start` and `It wrote nothing on standard error.` The script of the action `killed` ends its own process with `process.kill(process.pid)` and waits. Its run says `step 1 failed: exit code 1`, and `plans/0003-manual-action-killed-of-plan-0001-demo.goal.txt` has the line `How it ended: exit code 1`.
- `after logout`: the action `pub` has a login step that exits with 0, a step that writes `publish failed here` on standard error and exits with 1, and a logout step that writes `logout noise` on standard error and exits with 0. The run says `step 2 failed: exit code 1` and `logging out`. The goal file of the new plan has the line `publish failed here`, its first line holds `failed at step 2`, and no line of it is `logout noise`.
- `no report`: the script of the action `fail` writes what it reads from its standard input, up to the end of that input, into `in.txt`, writes the line `on stdout` on standard output, writes into `kind.txt` whether its standard error is a file, `file` when `fstatSync(2).isFile()` is true and `other` otherwise, also when `fstatSync` throws, and exits with 1. First `act 0001-demo fail --dry-run` and `act --no-report 0001-demo fail --dry-run` each exit with 0, print the step lines and leave no `kind.txt`, no `.selfwind` and no new file in `plans/`. Then the test starts `selfwind act` with its standard error on a file that the test opened in its directory and closes afterwards, with `from the test` and a line break as its input, and with its standard output read by the test. `act --no-report 0001-demo fail` exits with 1. `in.txt` holds `from the test` and the line break, so the command read the standard input of `selfwind act`. A line of stdout is `on stdout`, so the command wrote on the standard output of `selfwind act`. `kind.txt` holds `file`, `plans/` holds only `0001-demo.actions.json`, no line of stdout starts with `plan `, and the kept step is there. The same call without `--no-report`, with the same input, exits with 1, `kind.txt` holds `other`, and `plans/` holds a file that ends in `.goal.txt`.
- `live stderr`: the script of the action `live` writes `code> ` without a line break on standard error and exits with 0 when a line arrives on its standard input. The test starts `selfwind act` with `spawn` and three pipes, in a directory and with a home of its own that it removes. It writes `go` and a line break to the input, and ends it, only after `code> ` arrived on the stderr of `selfwind act`. The process then exits with 0 and its stdout holds `done live`. When `code> ` has not arrived after 20 s, the test ends the process and fails.
- `stopped by hand`: the action `ask` is one `ask` step and gets an empty input; the action `wipe` is one destructive run step that would write `ran.txt` and gets the input `n`. The runs say `step 1 failed: no value` and `step 1 failed: not confirmed`. Each exits with 1 and has an empty stderr, the kept step of each is there, `ran.txt` is not, and `plans/` holds only `0001-demo.actions.json`.

The test names in `test/act-report.test.ts`:

- `report demo: a run step that prints a line on standard error and exits with 1 makes selfwind act print the id of a new plan whose goal holds that line, the step line and the exit code`
- `asked value: a value an ask step got that the command prints on standard error stands in the goal only as its name in braces`
- `secret lines: a secret-shaped line on standard error leaves the goal without the kept lines`
- `how it ended: a command that does not start is reported as did not start, and one that a signal ended as exit code 1`
- `after logout: the goal holds what the failed command wrote, not what the logout after it wrote`
- `no report: with --no-report a failed step starts no plan and its command gets the standard error of selfwind act itself, and a dry run starts none`
- `live stderr: what a command writes on standard error arrives while the command still runs, also without a line break`
- `stopped by hand: an ask without a value and a destructive step that is not confirmed start no plan`

## Checkpoints

```json
[
  {"id":"c1","title":"A failed command of a manual action becomes the goal of a new plan","delivers":"selfwind act keeps the last 20 lines a command writes on standard error while it shows them live. A command that fails or does not start is written down as a new goal, as selfwind start writes one: the plan, the action, the step line, how it ended and those lines, with asked values as {name} and without the lines when they read as a secret. It prints the id of the new plan. --no-report and --dry-run report nothing.","use":["node","--test","--test-name-pattern","report demo","test/act-report.test.ts"],"status":"done","commit":"a969063581350a0ec15ab63a4998b6442d7c64d1","evidence":"2026-12-01T23:58:23.034Z: 16 of 16 criteria proved. Tokens 4435414, wall clock 1262 s, human touches 0. Levels: t1 haiku/high, t2 haiku/low, t3 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1 and t2 are built side by side: neither reads what the other writes. t3 goes after both, because it awaits the runner of t1 and builds the goal with the functions of t2.
2. While t1 stands alone, `src/cmd/act.ts` still calls `runAction` without waiting, so `test/act-cmd.test.ts` fails in the tree of t1. t3 closes that gap, and the tree the proof runs on has all three tasks.
3. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
4. The `use` command is one test that starts `bin/selfwind.ts` as a process of its own in a throwaway directory. `selfwind act` refuses with the mark of the factory in its environment and knocks on the daemon of its home when it reports, and the driver gives a `use` command neither a clean environment nor a home of its own, so the test hands both to the real entry point. It is the first "works when" of the goal: a run step that prints a line on standard error and exits with 1, the id of the new plan on stdout, and the goal file with that line, the step line and the exit code.
5. This plan names no manual action of its own: nothing in it needs a human.

## The proof

```json
[
  {"id":"run-awaited","task":"t1","claim":"A command whose result is a promise ends before the next step starts, and the exit code it gives counts.","test":["node","--test","--test-name-pattern","waits for run","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Take the result of run as it is, without waiting for a promise.","find":"const code = await io.run(fill(s.command));","replace":"const code = io.run(fill(s.command)) as number | null;"},"status":"passed","evidence":"2026-12-01T23:57:22.947Z test 242 ms, changed run exit 1"},
  {"id":"failed-hook","task":"t1","claim":"A run step whose command fails hands its number, its exit code and the asked values to the Io before the logout runs.","test":["node","--test","--test-name-pattern","failed hook","test/act.test.ts"],"mutation":{"file":"src/act.ts","intent":"Never call failed of the Io.","find":"if (code !== 0) io.failed?.({ step: n, code, asked: asked() });","replace":"if (code !== 0) void 0;"},"status":"passed","evidence":"2026-12-01T23:57:23.210Z test 129 ms, changed run exit 1"},
  {"id":"err-tail","task":"t2","claim":"Past its limit the keeper holds only the last bytes and gives them without their first line, which may be cut.","test":["node","--test","--test-name-pattern","err tail","test/failure.test.ts"],"mutation":{"file":"src/failure.ts","intent":"Keep the first line of the held bytes also when bytes were dropped.","find":"if (dropped) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-01T23:57:23.465Z test 122 ms, changed run exit 1"},
  {"id":"failure-goal","task":"t2","claim":"The failure text names the plan, the action, what it does, the step line and how it ended, and holds the last 20 lines of standard error.","test":["node","--test","--test-name-pattern","failure goal","test/failure.test.ts"],"mutation":{"file":"src/failure.ts","intent":"Keep the last 19 lines instead of the last 20.","find":"lines.slice(-KEPT_LINES)","replace":"lines.slice(-(KEPT_LINES - 1))"},"status":"passed","evidence":"2026-12-01T23:57:23.721Z test 120 ms, changed run exit 1"},
  {"id":"asked-hidden","task":"t2","claim":"Every value an ask step got stands in the kept lines only as its name in braces.","test":["node","--test","--test-name-pattern","asked hidden","test/failure.test.ts"],"mutation":{"file":"src/failure.ts","intent":"Leave the asked values in the kept lines as they are.","find":"if (names.size > 0) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-01T23:57:23.969Z test 123 ms, changed run exit 1"},
  {"id":"secret-left-out","task":"t2","claim":"Kept lines in which scan finds a secret are left out of the failure text, and the text says so.","test":["node","--test","--test-name-pattern","secret left out","test/failure.test.ts"],"mutation":{"file":"src/failure.ts","intent":"Keep the lines also when scan finds a secret in them.","find":"length > 0) {","replace":"length > 1) {"},"status":"passed","evidence":"2026-12-01T23:57:24.221Z test 122 ms, changed run exit 1"},
  {"id":"report-demo","task":"t3","claim":"A run step that prints a line on standard error and exits with 1 makes selfwind act print the id of a new plan whose goal holds that line, the step line and the exit code.","test":["node","--test","--test-name-pattern","report demo","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Write no goal after a failed command.","find":"if (f !== null) {","replace":"if (f === null) {"},"status":"passed","evidence":"2026-12-01T23:57:24.814Z test 319 ms, changed run exit 1"},
  {"id":"report-asked","task":"t3","claim":"An asked value that the command prints on standard error stands in the goal only as its name in braces.","test":["node","--test","--test-name-pattern","asked value","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Hand the failure text no asked value.","find":"asked: f.asked });","replace":"asked: [] });"},"status":"passed","evidence":"2026-12-01T23:57:25.370Z test 277 ms, changed run exit 1"},
  {"id":"report-secret","task":"t3","claim":"A secret-shaped line on standard error leaves the goal without the kept lines, and the goal says so.","test":["node","--test","--test-name-pattern","secret lines","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Hand the failure text nothing of what the command wrote on standard error.","find":"tail.add(chunk);","replace":"tail.add(new Uint8Array(0));"},"status":"passed","evidence":"2026-12-01T23:57:25.942Z test 291 ms, changed run exit 1"},
  {"id":"report-ended","task":"t3","claim":"A command that does not start is reported with did not start instead of an exit code.","test":["node","--test","--test-name-pattern","how it ended","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Report a command that did not start as exit code 1.","find":"child.on('error', () => done(null));","replace":"child.on('error', () => done(1));"},"status":"passed","evidence":"2026-12-01T23:57:26.594Z test 399 ms, changed run exit 1"},
  {"id":"report-logout","task":"t3","claim":"The goal holds what the failed command wrote on standard error, not what the logout after it wrote.","test":["node","--test","--test-name-pattern","after logout","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Take the text of the current tail when the goal is built instead of when the step failed.","find":"stderr: f.stderr,","replace":"stderr: tail === null ? '' : tail.text(),"},"status":"passed","evidence":"2026-12-01T23:57:27.332Z test 378 ms, changed run exit 1"},
  {"id":"report-off","task":"t3","claim":"With --no-report a failed step starts no plan.","test":["node","--test","--test-name-pattern","no report","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Report a failed command also with --no-report.","find":"const report = offs.length === 0;","replace":"const report = true;"},"status":"passed","evidence":"2026-12-01T23:57:28.491Z test 667 ms, changed run exit 1"},
  {"id":"report-live","task":"t3","claim":"What a command writes on standard error reaches the standard error of selfwind act while the command still runs.","test":["node","--test","--test-name-pattern","live stderr","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Pass nothing of what a command writes on standard error on to the standard error of selfwind act.","find":"process.stderr.write(chunk);","replace":"void chunk;"},"status":"passed","evidence":"2026-12-01T23:58:09.051Z test 20328 ms, changed run exit 1"},
  {"id":"report-by-hand","task":"t3","claim":"A step that fails without a failed command starts no plan.","test":["node","--test","--test-name-pattern","stopped by hand","test/act-report.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Start a plan for a failed step also when no command failed.","find":"const f = seen.failed;","replace":"const f = seen.failed ?? { step: outcome.failedAt ?? 1, code: null, asked: [], stderr: '' };"},"status":"passed","evidence":"2026-12-01T23:58:09.759Z test 350 ms, changed run exit 1"},
  {"id":"act-usage","task":"t3","claim":"The usage of selfwind act names --no-report.","test":["node","--test","--test-name-pattern","act refuses","test/act-cmd.test.ts"],"mutation":{"file":"src/cmd/act.ts","intent":"Print the usage without --no-report.","find":"const USAGE = 'usage: selfwind act <plan> <action> [--dry-run] [--no-report]';","replace":"const USAGE = 'usage: selfwind act <plan> <action> [--dry-run]';"},"status":"passed","evidence":"2026-12-01T23:58:11.620Z test 1558 ms, changed run exit 1"},
  {"id":"report-doc","task":"t3","claim":"The commands doc holds the new line about selfwind act, word for word.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Change one word in the sentence about --no-report.","find":"`--no-report` leaves this out.","replace":"`--no-report` keeps this out."},"status":"passed","evidence":"2026-12-01T23:58:11.876Z test 121 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does any test start a real session, `npm` or a network command, does any test start `bin/selfwind.ts` in the repo itself or with the home of the owner, does any test leave a directory behind, does any line that `selfwind act` prints or any file it writes hold a value of an `ask` step, and do standard input and standard output of a command still go straight to the terminal.

Hand over: the plan file and git are the whole state. To see it yourself after the ship, take a throwaway repo, write a `plans/<plan id>.actions.json` by hand with one run step that prints a line on standard error and exits with 1, and run `selfwind act <plan id> <action id>` in a terminal of your own. It prints `plan <new id>`, and `plans/<new id>.goal.txt` holds the failure text. The queue plans every goal file, so remove that file when it was only a try.

Left out on purpose, with the reason:

- Only a command that fails or does not start is reported. An `ask` without a value, an open step whose input ended and a destructive step that is not confirmed are the human stopping, and there is no error to fix.
- Every failed run writes a new goal, also a rerun that fails the same way while the first fix is still open. `--no-report` is for that rerun.
- Standard error of a command is a pipe now, not a terminal. A tool may leave out colours or a progress bar there, and what it writes may reach the screen a moment after its standard output. For a tool that needs the terminal on standard error there is `--no-report`.
- Standard output is not kept. It stays the terminal's, so a prompt works as before, and the goal holds only what came on standard error.
- A secret that a command reads itself and prints on standard error is found only when `scan` knows its shape. Only values of `ask` steps are replaced by name.
- The line `selfwind act` says when it refuses an argument for a `.cmd` file is not in the goal. The goal says `did not start` and shows the step line.
- A command that leaves a child of its own behind, with standard error still open, keeps its step waiting until that child ends.
- A goal that cannot be written, because the disk refuses it, ends the command with the error of Node and the exit code 1. The kept step is written by then.
- Ctrl+C while a step runs: as before this plan, nothing is promised.
- What a lead or a builder of a plan that is not shipped gets under "Last attempt" does not change.

Next plans, in order. Each is planned when its turn comes:

1. Ctrl+C during a step: end the step, log out, keep the step for the rerun.
2. One report per failure: no second goal for the same step while the plan of the first is still open.
