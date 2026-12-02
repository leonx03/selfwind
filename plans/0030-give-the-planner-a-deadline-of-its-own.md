# Plan 0030: the planner gets a deadline of its own, a killed session keeps its usage, and a goal that ran out of time is told so

## Goal

The planner of a goal and the lead that rewrites a plan after a failed plan review run today with `deadlines.review`, the deadline of the reviewers. When the plan for 0027 did not fit in its 600 s, the owner raised that key to 30 minutes, and since then a stuck reviewer waits 30 minutes too (issue #61). With this plan `deadlines` gets a sixth name, `plan`, with the default 1800000 (30 minutes). The planner and the plan fix after a review run with it and nothing else does, and a config without it works as before. A session that is killed at its deadline no longer goes into the ledger with 0 tokens: its line has the outcome `timeout` and the tokens the harness had reported up to the kill, which for Claude Code is the usage of the messages already read from its output stream, and 0 when nothing was reported. When every try of the planner ended on a timeout, the `no-plan` question says that each try ran out of time and after how many minutes, and it recommends, in this order, raising `deadlines.plan` in `selfwind.config.json`, a lower effort for the planner, or splitting the goal into smaller plans that are each started on their own. When at least one try ended in another way, the question stays as it is today. The plan does not change `selfwind.config.json`: after the ship the owner sets `deadlines.review` back to 600000. It works when a played planner that runs past `deadlines.plan` is killed at that deadline and not at `deadlines.review`; when a played session that reported usage and is then killed leaves a ledger line with the outcome `timeout` and those tokens; when a goal whose tries all time out parks with a question that names the time and recommends `deadlines.plan`, a lower effort and a split; and when a config with `deadlines.plan` set to 0 or to a word is refused with a line that names `deadlines.plan`.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file: use the helpers the file already has, or copy what you need.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell with a joined string.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind plan` or `selfwind act`. `selfwind session` starts only inside a test, with `--bin` of the played harness and a home of its own, as `test/session.test.ts` does it. `startSession` is called only inside a test, with `bin` of the played harness, as `test/adapter.test.ts` does it.
  - `selfwind.config.json` of this repo is the owner's. No task changes it.
  - Tests that exist change only in the three places t1 names. No other test that exists changes.
- What exists, read on 2026-12-02 with plan 0028 as the last plan shipped on main:
  - `src/config.ts`: `Config['deadlines']` is `{ build, test, review, use, suite }`, all in milliseconds. `DEADLINE_KEYS` lists these five names. `defaults()` gives `build 1200000, test 120000, review 600000, use 300000, suite 600000`. `loadConfig` takes each name a file gives under `deadlines`: a name that is not known is the error `unknown key deadlines.<name>`, a value that is no whole number from 1 to 2147483647 is the error `deadlines.<name> must be a whole number from 1 to 2147483647`, and with any error `config` is null. The top-level key `plan` is something else: the `[model, effort]` pair of the planner.
  - `src/cmd/start.ts`: `align` plans a goal in `Math.max(2, planners.length)` tries. A try starts one lead session with `deadlineMs: d.config.deadlines.review` and writes it to the ledger. A limited session is asked again inside the same try. A try whose session is not ok, whose reply is refused or whose plan the check rejects leaves a note and the next try starts. After the last try `align` writes the question `NO_PLAN` and returns `parked`. `NO_PLAN` has the id `no-plan`, the question `No lead wrote a plan that passes the check for this goal. What should change about the goal?` and the recommendation `State the goal more narrowly: one change, and how to tell that it works.` `outcomeOf(r)` gives `limited`, `timeout`, `ok` or `error` for a session result. `Asked` (`{ id, question, recommendation }`) comes from `src/align.ts`.
  - `src/planreview.ts`: `session(o, as, prompt, model, effort)` starts the session that reads a plan (`as` is `plan-reviewer`) and the lead that rewrites it after a failed read (`as` is `lead`), both with `deadlineMs: o.config.deadlines.review`.
  - `src/run.ts` starts the lead that re-plans a checkpoint with `config.deadlines.review` too. This plan does not touch it.
  - `src/adapters/claude-code.ts`: `startSession` starts the harness with `--output-format stream-json --verbose` and adds what it prints to the text `out`. When the harness ends by itself, `interpret` reads the last line of the type `result`, and `usageOf` takes the four numbers of its `usage`: `input_tokens`, `output_tokens`, `cache_read_input_tokens` and `cache_creation_input_tokens`, each 0 when it is no finite number. When the deadline timer fires first, the session is killed and the result is `ok: false`, `timedOut: true`, `limited: false`, `resetAt: null`, `limits: null`, `turns: null`, a usage of four times 0, and as text the last 2000 characters of what it printed, its standard output followed by its standard error, or `timed out` when it printed nothing.
  - What the harness prints: one JSON object per line. The lines of the type `assistant` hold a message of the model, with `message.id` and `message.usage`: the usage of that one call to the model, with the same four names as above. One message can come as more than one `assistant` line, with the same `message.id`. Lines of the types `system`, `user` and `rate_limit_event` stand between them. The last line of a session that ends by itself has the type `result`, and its `usage` is the sum over the session. A session that is killed has usually printed no `result` line, and its last line may be cut off in the middle.
  - Four places write a session to the ledger: `src/cmd/start.ts`, `src/planreview.ts`, `src/run.ts` and `src/cmd/session.ts`. Each writes `usage` of the session result as it is, with the outcome `timeout` when `timedOut` is true. So a usage the adapter gives for a killed session reaches every ledger line with no change in these four.
  - `src/cmd/session.ts`: `selfwind session --role <role> --prompt <text> [--deadline <ms>] [--bin <json array>]` runs one session, writes its ledger line to `.selfwind/ledger.jsonl` of the directory it runs in, prints the reply and then one numbers line such as `seat default · haiku/low · in 11 out 22 cache read 33 cache write 44 · 12 ms · ok`, and exits with 1 when the outcome is not `ok`.
  - `test/fixtures/fake-harness.ts` plays the harness. It reads its standard input to the end, writes what it was given to the file `--out` names, and then does what `--mode` says. The mode `hang` starts a child process and waits 8 s. The constant `INIT` is the line `{"type":"system","subtype":"init"}`.
  - `test/session.test.ts` has the helpers `sandbox()`, `run(sb, args)`, `bin(out, mode)` and `ledgerRows(sb)`, and the constant `FAKE`, the path of the played harness. Until now it starts the entry point only and imports nothing from `src`.
  - `test/start.test.ts` has the helpers `settings(over, ladder)`, `harness(leads, builder)`, `reply(text, over)`, `depsOf`, `startAndCarry`, `leadCalls`, `builderCalls`, `planReviews`, `planOne`, and the lists `ONE_LEVEL` and `TWO_SEATS`. It imports `checkNewPlan` already. A played session gets its `deadlineMs` and the harness keeps it in `calls`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"deadlines.plan: the planner and the plan fix run with it, and a goal whose tries all ran out of time is told so","owns":["src/config.ts","src/cmd/start.ts","src/planreview.ts","test/config.test.ts","test/start.test.ts","test/planreview.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"A session that is killed at its deadline keeps the usage the harness had reported","owns":["src/adapters/claude-code.ts","test/fixtures/fake-harness.ts","test/adapter.test.ts","test/session.test.ts"],"waits":[],"why":""}
]
```

### t1

Three source files change, each in a small place, and their three test files. Nothing else.

The config, `src/config.ts`:

- `Config['deadlines']` gets a sixth name, `plan`: how long a session of the planner may run, in milliseconds. `defaults()` gives it 1800000, and `DEADLINE_KEYS` knows it. The other five names keep their defaults, `review` 600000 among them. (`plan deadline default`)
- A config with no `deadlines`, and one whose `deadlines` does not name `plan`, gives 1800000. A given `plan` replaces the default and changes no other name. (`plan deadline default`)
- The top-level key `plan`, the pair of the planner, stays what it is. Both may stand in one file. (`plan deadline default`)
- `deadlines.plan` follows the rule of the other names: a whole number from 1 to 2147483647. Any other value refuses the config: `config` is null and the one error is `deadlines.plan must be a whole number from 1 to 2147483647`. (`plan deadline refused`)
- The test `defaults: no config file gives the default ladder, deadlines and no gates` compares `deadlines` with an object of five names. That object gets `plan: 1800000`. Nothing else in the test changes.

The test `plan deadline default` compares the whole `deadlines` object each time, with `assert.deepEqual`, so that every name the file did not give is seen to keep its default. With `D` as `{ build: 1200000, test: 120000, review: 600000, use: 300000, suite: 600000, plan: 1800000 }`, it asserts:

1. `loadConfig(null)` gives `D`.
2. `{"deadlines":{"review":5}}` gives `D` with `review` 5.
3. `{"deadlines":{"plan":3600000}}` gives `D` with `plan` 3600000.
4. `{"plan":["m1","high"],"deadlines":{"plan":5}}` gives the pair `['m1', 'high']` and `D` with `plan` 5, with no error.

The test `plan deadline refused` asserts, for each of the values `0`, `"long"`, `-1`, `1.5`, `2147483648` and `null` as `deadlines.plan`: `config` is null and `errors` is exactly `['deadlines.plan must be a whole number from 1 to 2147483647']`.

The planner, `src/cmd/start.ts`:

- The lead session that `align` starts gets `deadlineMs: d.config.deadlines.plan`. (`planner deadline`)
- The test `a goal is carried from the lead to a shipped change` compares the deadline of the lead with `s.config.deadlines.review`. It compares with `s.config.deadlines.plan` instead. Nothing else in the test changes.

The test `planner deadline` plays a planner that needs 300000 ms. Write a helper beside `failingPlanReview`: it wraps a `Harness`, and a session with the role `lead` whose `deadlineMs` is below 300000 is added to `calls` and gets `reply('', { ok: false, timedOut: true })`; every other session goes on to the wrapped harness. Two cases, both with `ONE_LEVEL` and one queued lead reply, `planOne()`:

1. `deadlines` is `{ ...defaults().deadlines, plan: 120000, review: 600000 }`. The result is parked on `no-plan`, the lead sessions have the deadlines `[120000, 120000]`, no builder started, and the ledger has two lines of the role `lead` with the outcome `timeout`.
2. `deadlines` is `{ ...defaults().deadlines, plan: 600000, review: 120000 }`. The result is `shipped`, the one lead session has the deadline 600000, and the session that reads the plan (`planReviews(h)[0]`) has the deadline 120000.

The plan fix, `src/planreview.ts`:

- In `session`, a session started as `lead` gets `deadlineMs: o.config.deadlines.plan`. A session started as `plan-reviewer` keeps `o.config.deadlines.review`. (`plan fix deadline`)
- The test `review fail recorded` expects `CONFIG.deadlines.review` as the deadline of the lead. It expects `CONFIG.deadlines.plan` instead. Nothing else in the test changes.

The test `plan fix deadline` runs `reviewPlan` with the config `{ ...CONFIG, deadlines: { ...CONFIG.deadlines, plan: 7000, review: 3000 } }`, one review that fails with one reason, and two lead replies: `reply('', { ok: false, timedOut: true })` and `planOne('Second goal.')`. The result is `rewritten`, and the three sessions have the deadlines 3000, 7000 and 7000, in that order.

The question, `src/cmd/start.ts`:

- The file exports `outOfTime(tries: number, planMs: number): Asked`. It gives the id `no-plan` and the two texts below. (`out of time`)

```text
question:       No lead wrote a plan for this goal: each of its <tries> tries ran out of time after <time> (deadlines.plan is <planMs>). What should change?
recommendation: Raise deadlines.plan in selfwind.config.json, or give the planner a lower effort there (plan or models.planner), and answer this question: the planner then tries again. Or split the goal into smaller plans and start each on its own.
```

- `<time>` is the number of minutes and the word `minutes`. The number is `planMs / 60000`, rounded to one decimal, and a whole number has no decimal: 1800000 gives `30 minutes`, 90000 gives `1.5 minutes`. Exactly 1 gives `1 minute`. (`out of time`)
- A try ends with the session after which `align` stops asking: the one that is not limited. A limited session is asked again as today and ends no try. (`out of time`)
- When every try ended with the outcome `timeout`, `align` writes `outOfTime(<number of tries>, d.config.deadlines.plan)` instead of `NO_PLAN`. (`out of time`)
- When at least one try ended in another way, `align` writes `NO_PLAN` as today: a session that is not ok, a reply that is refused and a plan the check rejects are such ends. `NO_PLAN` stays word for word. (`not only time`)
- Nothing else of `align` changes: the number of tries, the note for the next try, the ledger lines and the seats stay as they are.

The test `out of time` uses `deadlines: { ...defaults().deadlines, plan: 120000 }`. Its cases:

1. `ONE_LEVEL` and two lead replies `reply('', { ok: false, timedOut: true })`. The result is parked with one question. Its id is `no-plan`, its question is the text above with `2 tries`, `2 minutes` and `120000`, and its recommendation is the text above. The logged lines hold `parked <plan id> no-plan: <question>` and `recommendation: <recommendation>`, and no plan file is there.
2. A planner of three pairs and three such replies: the question says `each of its 3 tries`.
3. `ONE_LEVEL`, `TWO_SEATS`, `now: () => 1000000`, and the replies `reply('', { ok: false, limited: true })`, then two that timed out: three lead sessions started, and the question says `each of its 2 tries`.
4. Called directly: the question of `outOfTime(2, 1800000)` holds `after 30 minutes (deadlines.plan is 1800000)`, that of `outOfTime(2, 90000)` holds `after 1.5 minutes (deadlines.plan is 90000)`, and that of `outOfTime(2, 60000)` holds `after 1 minute (deadlines.plan is 60000)`.

The test `not only time` uses `ONE_LEVEL` and three cases, one for each other end of a try:

1. A reply that is refused: a reply that timed out, and then `'I cannot plan this'`, which is neither a plan nor a list of questions.
2. A session that is not ok: `reply('', { ok: false })`, and then a reply that timed out.
3. A plan the check rejects: a reply that timed out, and then `planOne().replace('"task": "t1"', '"task": "t9"')`, a plan whose criterion names a task the plan does not have. The test asserts first that `checkNewPlan` of this text gives at least one error.

Each of the three parks on `no-plan` with exactly the question and the recommendation of `NO_PLAN` as Read first gives them.

The test names:

- In `test/config.test.ts`: `plan deadline default: without plan in its deadlines a config gives 1800000, and review keeps 600000` and `plan deadline refused: deadlines.plan that is 0 or a word is refused with a line that names it`
- In `test/start.test.ts`: `planner deadline: a planner that runs past deadlines.plan is killed at that deadline, and not at deadlines.review`, `out of time: a goal whose tries all end on a timeout parks on no-plan with the time and the three ways out` and `not only time: when one try ends otherwise, the no-plan question stays as it was`
- In `test/planreview.test.ts`: `plan fix deadline: the lead that rewrites a plan after a failed review runs with deadlines.plan, and the review session with deadlines.review`

### t2

`src/adapters/claude-code.ts` changes in two places. `test/fixtures/fake-harness.ts` gets one mode. `test/adapter.test.ts` and `test/session.test.ts` each get one test. `test/session.test.ts` also gets the import of `startSession` from `../src/adapters/claude-code.ts`, for the third case of its test. No test that exists changes.

`src/adapters/claude-code.ts` exports `usageSoFar(stdout: string): SessionResult['usage']`: the usage a harness has reported in what it printed so far.

- The text is read line by line, split at `\n`. A line that is no JSON object counts nothing, so a last line that the kill cut off counts nothing. An empty text gives four times 0. (`usage so far`)
- A line of the type `assistant` whose `message` is an object with a `usage` object is one reading of a message. Two readings belong to the same message when `message.id` of both is the same string and that string is not empty. Of the readings of one message the last one counts. (`usage so far`)
- A reading whose `message.id` is missing, is no string or is the empty string is a message of its own, also when another reading has the same value there. (`usage so far`)
- An `assistant` line without a `usage` object in its message is no reading: it counts nothing and leaves an earlier reading of the same id as it is. (`usage so far`)
- Lines of any other type count nothing, also when they hold a `usage`. (`usage so far`)
- The usage is the sum over the messages: `input_tokens` as `in`, `output_tokens` as `out`, `cache_read_input_tokens` as `cache_read` and `cache_creation_input_tokens` as `cache_write`. A field that is no finite number counts 0. (`usage so far`)
- When the text holds a line of the type `result`, the usage is that of the last such line, read as `usageOf` reads it today, and no message is added to it: it is the harness's own sum. (`usage so far`)

In `startSession`:

- When the deadline timer fires, the result is what it is today, with one difference: `usage` is `usageSoFar` of the standard output read up to that moment. The rest stays: `ok` is false, `timedOut` is true, `limited` is false, `resetAt`, `limits` and `turns` are null, and the text is the last 2000 characters of what the harness printed, its standard output followed by its standard error. (`killed session`)
- A harness that printed nothing gives four times 0, as today. (`killed session`)
- A session that ends by itself is read as today, by `interpret`. The tests of `test/adapter.test.ts` that exist assert that and stay as they are.

`test/fixtures/fake-harness.ts` gets the mode `stream-hang`. It prints the five lines below, each with a line break, then the sixth text without a line break, and then keeps running for 20 s. It starts no child process.

```text
{"type":"system","subtype":"init"}
{"type":"assistant","message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"one"}],"usage":{"input_tokens":100,"output_tokens":1,"cache_read_input_tokens":1000,"cache_creation_input_tokens":10}}}
{"type":"assistant","message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"two"}],"usage":{"input_tokens":100,"output_tokens":20,"cache_read_input_tokens":1000,"cache_creation_input_tokens":10}}}
{"type":"user","message":{"role":"user","content":[{"type":"text","text":"<filler>"}],"usage":{"input_tokens":5000,"output_tokens":5000,"cache_read_input_tokens":5000,"cache_creation_input_tokens":5000}}}
{"type":"assistant","message":{"id":"m2","role":"assistant","content":[{"type":"text","text":"three"}],"usage":{"input_tokens":200,"output_tokens":30,"cache_read_input_tokens":2000,"cache_creation_input_tokens":0}}}
{"type":"assistant","message":{"id":"m3","usage":{"input_tokens":7000
```

In the mode, `<filler>` is the letter `x` 2500 times. It makes the stream longer than 2000 characters, so that the cut of the text of a killed session shows. Where the test `usage so far` writes these lines itself, `<filler>` is `ok`.

The usage of this stream is `in` 300, `out` 50, `cache_read` 3000 and `cache_write` 10.

The test `usage so far` starts no process. It calls `usageSoFar` with texts it writes itself:

1. The empty text, and a text of the init line alone: four times 0.
2. The first five lines above: 300, 50, 3000 and 10.
3. All six, the last without a line break: the same four numbers.
4. Six `assistant` lines, each with a usage of its own: two without a `message.id`, two with the id `""`, the empty string, and two with the id `7`, a number. The usage is the sum of all six.
5. A reading of `m1`, then an `assistant` line of `m1` whose message has no `usage`: the usage of the first reading.
6. A usage with `input_tokens` as the text `'5'` and `output_tokens` 7: `in` 0 and `out` 7.
7. The five lines and then a `result` line with the usage 11, 22, 33 and 44: exactly 11, 22, 33 and 44.
8. The five lines, then a `result` line with the usage 11, 22, 33 and 44, then a second `result` line with the usage 1, 2, 3 and 4: exactly 1, 2, 3 and 4, those of the last one.

The test `killed session` has three cases. The first two start the real entry point as the other tests of `test/session.test.ts` do, with `sandbox`, `run` and `bin`. The third calls the adapter, because the entry point does not show every field of the result:

1. `session --role lead --prompt x --deadline 5000 --bin <stream-hang>` exits with 1. The ledger has one line: the kind `session`, the outcome `timeout`, `in` 300, `out` 50, `cache_read` 3000 and `cache_write` 10. The last line of stdout matches `seat default · haiku/low · in 300 out 50 cache read 3000 cache write 10 · <digits> ms · timeout`.
2. In a sandbox of its own, `session --role lead --prompt x --deadline 1500 --bin <hang>` exits with 1, and its ledger line has the outcome `timeout` and 0 for all four numbers.
3. In a sandbox of its own, `startSession` is called with `bin: [process.execPath, FAKE, '--out', <a file in the sandbox>, '--mode', 'stream-hang']`, `prompt: 'x'`, `cwd` the project directory of the sandbox, `model: 'haiku'`, `effort: 'low'`, `role: 'lead'`, `seat: { name: 'default', dir: null }` and `deadlineMs: 5000`. The result has `ok` false, `timedOut` true, `limited` false, `resetAt` null, `limits` null, `turns` null, and the usage 300, 50, 3000 and 10. Its `text` is exactly 2000 characters long, holds the sixth text of the stream, and does not hold `"subtype":"init"`: the stream is longer than 2000 characters, so its first line is cut away. The test does not compare the whole text, because Node may print a warning of its own on the standard error.

The test names:

- In `test/adapter.test.ts`: `usage so far: the usage of a stream without a result line is the sum over its messages, each counted once with its last usage`
- In `test/session.test.ts`: `killed session: a session that printed usage and is killed at its deadline leaves a ledger line with the outcome timeout and those tokens`

## Checkpoints

```json
[
  {"id":"c1","title":"The planner has a deadline of its own, a killed session keeps its usage, and a goal that ran out of time is told so","delivers":"deadlines.plan, default 1800000, is the deadline of the planner and of the lead that rewrites a plan after a failed plan review; deadlines.review keeps its default of 600000, and a config without plan works as before. A session that is killed at its deadline goes into the ledger with the outcome timeout and the tokens the harness had reported up to the kill. A goal whose tries all ended on a timeout parks on no-plan with the time each try had and recommends raising deadlines.plan, a lower effort for the planner, or a split of the goal; any other end leaves the question as it was.","use":["node","--test","--test-name-pattern","killed session","test/session.test.ts"],"status":"done","commit":"084ae00b0a88c8dc85cd05f3979461c0ffaefc44","evidence":"2026-12-02T10:06:02.365Z: 8 of 8 criteria proved. Tokens 1628527, wall clock 460 s, human touches 1. Levels: t1 haiku/low, t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint with two tasks, built side by side. Neither reads a file the other writes: t1 gives the planner its deadline and its question, t2 lets the adapter keep the usage of a killed session.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the test `killed session`. It starts `bin/selfwind.ts session` as a process of its own, in a throwaway directory with a home of its own, with the played harness behind `--bin`. That is the second "works when" of the goal, through the real entry point: a session that reported usage, the kill at its deadline, and the ledger line with `timeout` and those tokens. Its third case calls the adapter with the same played harness, for the fields of the result that the entry point does not show.
4. The other three "works when" have no way through the real entry point: `selfwind queue` always starts the real harness. The criteria of t1 show them with a played session, as every test of `test/start.test.ts` does.
5. No task changes `selfwind.config.json`. Until the owner changes it, `deadlines.review` stays at 1800000 there and `deadlines.plan` has its default, also 1800000.
6. The manual action below is the owner's. Selfwind asks one question about it as soon as this plan is written. The owner starts it after the ship and not before: until then the planner still runs with `deadlines.review`, and with 600000 there the next plan could run out of time again. Its first step shows the file as it stands on main; the owner changes the value in the file of the clone and presses Enter. Its second step commits that one file.

```actions
[{"id": "review-deadline-back", "what": "After plan 0030 has shipped: set deadlines.review in selfwind.config.json of this clone back to 600000 and commit that on main.", "why": "Runs cannot change selfwind.config.json, the config of the factory: it is a protected path, so only the owner edits it.", "steps": [{"kind": "open", "url": "https://github.com/leonx03/selfwind/blob/main/selfwind.config.json", "fill": [{"field": "deadlines.review, in the file selfwind.config.json of your clone on main", "value": "600000"}]}, {"kind": "run", "command": ["git", "commit", "-m", "config: deadlines.review back to 600000", "--", "selfwind.config.json"]}]}]
```

## The proof

```json
[
  {"id":"deadline-default","task":"t1","claim":"A config that does not name plan in its deadlines gives deadlines.plan 1800000 and keeps deadlines.review at 600000.","test":["node","--test","--test-name-pattern","plan deadline default","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Give deadlines.plan the default 600000 instead of 1800000.","find":"plan: 1800000","replace":"plan: 600000"},"status":"passed","evidence":"2026-12-02T10:03:47.808Z test 124 ms, changed run exit 1"},
  {"id":"deadline-refused","task":"t1","claim":"A config with deadlines.plan set to 0 or to a word is refused with a line that names deadlines.plan.","test":["node","--test","--test-name-pattern","plan deadline refused","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Take any value of deadlines.plan as it is, without the check for a whole number.","find":"} else if (!isMs(d[name])) {","replace":"} else if (name !== 'plan' && !isMs(d[name])) {"},"status":"passed","evidence":"2026-12-02T10:03:48.059Z test 125 ms, changed run exit 1"},
  {"id":"planner-deadline","task":"t1","claim":"A planner that runs past deadlines.plan is killed at that deadline and not at deadlines.review.","test":["node","--test","--test-name-pattern","planner deadline","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Start the planner with deadlines.review instead of deadlines.plan.","find":"deadlineMs: d.config.deadlines.plan });","replace":"deadlineMs: d.config.deadlines.review });"},"status":"passed","evidence":"2026-12-02T10:03:53.764Z test 2934 ms, changed run exit 1"},
  {"id":"plan-fix-deadline","task":"t1","claim":"The lead that rewrites a plan after a failed plan review runs with deadlines.plan, and the session that reads the plan with deadlines.review.","test":["node","--test","--test-name-pattern","plan fix deadline","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Start the lead that rewrites a plan with deadlines.review instead of deadlines.plan.","find":"as === 'lead' ? o.config.deadlines.plan","replace":"as === 'lead' ? o.config.deadlines.review"},"status":"passed","evidence":"2026-12-02T10:03:54.833Z test 491 ms, changed run exit 1"},
  {"id":"out-of-time","task":"t1","claim":"A goal whose tries all end on a timeout parks on no-plan with a question that names the time and recommends deadlines.plan, a lower effort and a split of the goal.","test":["node","--test","--test-name-pattern","out of time","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Park with the question about the goal also when every try ended on a timeout.","find":"everyTimeout ? outOfTime(tries, d.config.deadlines.plan) : NO_PLAN","replace":"NO_PLAN"},"status":"passed","evidence":"2026-12-02T10:03:56.330Z test 1113 ms, changed run exit 1"},
  {"id":"not-only-time","task":"t1","claim":"When at least one try of the planner ends in another way than a timeout, the no-plan question stays as it was.","test":["node","--test","--test-name-pattern","not only time","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Ask the question about time as soon as one try ended on a timeout.","find":"if (outcomeOf(r) !== 'timeout') everyTimeout = false;","replace":"if (outcomeOf(r) === 'timeout') everyTimeout = true;"},"status":"passed","evidence":"2026-12-02T10:03:57.595Z test 880 ms, changed run exit 1"},
  {"id":"usage-so-far","task":"t2","claim":"The usage of a stream without a result line is the sum over its messages, each counted once with its last usage.","test":["node","--test","--test-name-pattern","usage so far","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Count each line of a message on its own, instead of each message once with its last usage.","find":"    total.in += u.in;","replace":"    total.in += 0;"},"status":"passed","evidence":"2026-12-02T10:03:57.896Z test 175 ms, changed run exit 1"},
  {"id":"killed-ledger","task":"t2","claim":"A session that reported usage and is killed at its deadline leaves a ledger line with the outcome timeout and those tokens.","test":["node","--test","--test-name-pattern","killed session","test/session.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Give a session that is killed at its deadline no usage.","find":"      finish({ ...failed((out + err).slice(-TAIL) || 'timed out'), timedOut: true, usage: usageSoFar(out) });","replace":"      finish({ ...failed((out + err).slice(-TAIL) || 'timed out'), timedOut: true });"},"status":"passed","evidence":"2026-12-02T10:04:15.446Z test 12174 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is `selfwind.config.json` untouched, is anything secret-shaped in the diff, does any test start a real session, call `startSession` without `bin` of the played harness, or start `selfwind session` without `--bin` and a home of its own, does any test leave a directory or a process behind, is `NO_PLAN` still word for word what it was, and does any session but the planner and the plan fix run with `deadlines.plan`.

Hand over: the plan file and git are the whole state. After the ship the owner runs the action `review-deadline-back`, or does its two steps by hand. To see the numbers afterwards: the ledger line of a session that timed out has its tokens, so `tokens` in the last line of a ship no longer leaves those sessions out.

Left out on purpose, with the reason:

- The lead that re-plans a checkpoint (`src/run.ts`) keeps `deadlines.review`. The goal gives `deadlines.plan` to the planner and to the plan fix and to nothing else. So after this plan `deadlines.review` is the deadline of the plan review, of the review of a checkpoint and of that re-plan.
- The output tokens of a killed session are a lower bound. The harness prints the usage of a message as it knew it at that moment, and what the model wrote after the last line that was read is not counted.
- A session that ends by itself without a result line, a crash, still has 0 tokens. The goal is about the kill at the deadline.
- `limits` and `turns` of a killed session stay null.
- The time in the question is `deadlines.plan` as the config has it when the goal parks, not a clock reading.
- Nothing checks that the owner changed the config before the answer. An accepted recommendation starts the planner again with the config as it is then.
- `selfwind session` keeps its own default of 600000 for `--deadline`.
- No doc lists the names of `deadlines`, so no doc changes.

Next plans, in order. Each is planned when its turn comes:

1. The re-plan of a checkpoint on `deadlines.plan`, when its ledger lines show that it runs out of time.
2. The usage of a session that ends without a result line.
