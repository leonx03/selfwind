# Bug: a plan has no budget of its own, so one plan that does not progress holds the line for hours

## Goal

Today a plan's run in the queue is bounded only by the step deadlines and the ladder. One checkpoint can climb the builder ladder, be re-planned, climb again, be re-planned once more and climb a third time. Plan 0063 held the line for 217 minutes and 10.66 million tokens, while ten plans waited and nothing shipped. Charter rule 7 says every state has a deadline and an automatic next move. This plan gives each run of a plan a budget of 150 minutes or 16 million tokens, whichever is spent first. The budget counts from the start of the run, that is the carry that follows its queue line, and covers the plan's sessions since then. A repo may set its own budget with two new keys in `selfwind.config.json`, `budget_ms` and `budget_tokens`. When either budget is spent, the run parks at the next step boundary. It never stops a running session. The queue then goes on with the next plan. The park question names which budget was spent, the minutes and tokens used, the tokens and sessions per role, and each failed step of the run with how often it failed. One lead session writes the recommendation from that evidence, so the owner can follow it with one click. When that lead fails, a fixed text that names the failed steps takes its place. The re-plan cap the goal asks for is already in `nextMove`: at most two re-plans of a checkpoint per run, then a park that goes to the owner. This plan keeps that cap as it is. Left alone: the step deadlines, the ladder, the ship, the heal and the re-plan cap.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0089-bug-plan-no-limit`.
- `src/run.ts`:
  - `RunOpts`, lines 49–53, and `RunResult`, lines 55–57.
  - The start of `runPlan`, lines 117–146: `now`, `sleep`, `log`, `ledger`.
  - `pick`, lines 151–157, and `record`, lines 159–170.
  - `notes`, lines 172–177, and `dropAllScratch`, lines 191–196.
  - `replan`, lines 468–516. Its seat wait is line 481. Line 475 builds `noteText`.
  - `carry`, lines 518–534. The `wait-until` case is line 532.
  - The loop over checkpoints and moves, lines 536–584. Each move is logged as `<checkpoint> <kind>` before it is carried. The `use` move comes right before the `commit` move, and a `commit` returns `restart`, so a run with no open checkpoint left returns `done` at line 539.
- `src/ledger.ts`: `Session` lines 4–22, `ReviewFailed` lines 46–52 (kind `review`, one line per failed review), `Step` line 103, `Entry` line 111, `summary` lines 286–305. The tokens of a session are `in + out + cache_read + cache_write`.
- `src/config.ts`: the whole file, 178 lines. `window_ms` is the pattern for a key in milliseconds. `MAX_MS` is 2147483647.
- `src/cmd/start.ts`: `resolveDeps`, lines 74–83, and `carry`, lines 306–380. The align seat wait is line 324, and the `runPlan` call is line 358. `carry` writes a parked run as the question `park-<checkpoint>`. The next run gets the owner's answer through `answered` and re-plans with it.
- `src/moves.ts` lines 38–51: the re-plan cap that already holds. A failed use step is re-planned while `replans` is 0, a failure at the top of the ladder is re-planned while `replans` is 0 or 1, and from 2 on the checkpoint parks. `replans` counts every re-plan of the checkpoint in this run, including a re-plan after an answer or a reply from the owner. The tests `re-plan then park: a failure at the top re-plans twice, then parks with a question and a recommendation` in `test/moves.test.ts`, and `use climbs run: ...` in `test/run.test.ts`, hold it. This plan changes neither file's rules.
- `src/principles.ts`: `withoutPrinciples(text)` removes the `principles` block from a reply. `src/brief.ts`: `fence(text)` fences data.
- `test/run.test.ts` is long. Read lines 1–165 for the helpers: `withRepo`, `planFor`, `ladderCfg`, `TWO_LEVELS`, `ONE_LEVEL`, `reply`, `normal`, `fakeStart`, `runOpts`, `ONE_CP`. A `reply` uses 18 tokens.
- `test/budget.test.ts` is a new file for the pure functions of `src/budget.ts`.
- `test/queue.test.ts`: helpers lines 89–167 (`settings`, `harness`, `depsOf`, `builderCalls`), `park and go on` lines 182–194, and `a goal without a plan is planned and carried` lines 302–313.
- `test/config.test.ts` lines 1–23 and 75–89.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - A new test name holds only letters, digits, spaces, commas, colons and hyphens.
  - An older test may fail because its fake clock passes 150 minutes outside a seat wait, or because its fake sessions pass 16 million tokens. If one does, give only that test's config a larger `budget_ms` or `budget_tokens`, change nothing else in it, and say so in your reply.

Pinned lines:

Criteria of older plans pin the texts below. This plan replaces none of them. Each must still stand exactly once in its file, byte for byte. Add lines next to them, and never repeat one of them in a new line.

- `src/run.ts`:
  - `append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) });` (0081)
  - `st.use === 'failed' ? lastUse : undefined` (0080)
  - `move.advice)) ?? 'continue';` (0087)
  - `if (isSuite) {`, `if (again.code === 0) {`, `append(ledger, { kind: 'flaky', at: now(), plan: planId, where: 'use', tests: names });`, `await flakyGoals(root, now(), log);` (0087)
  - `if (opts.answered !== undefined && !answerUsed) {` (0005)
  - `const [model, effort] = leads[picked.level];` (0040)
  - `restoreUnowned(work, base, keep);` (0077)
  - Every other line of the file that this plan does not name stays as it is.
- `src/config.ts`: ``errors.push(`unknown key ${key}`);`` (0001), `} else if (!isMs(d[name])) {` (0030), `  if ('suite' in raw) {` (0001).
- `src/cmd/start.ts`:
  - `log: d.log });` (0016). It stands in the `reviewPlan` call. No new line may end with that text.
  - `const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };` (0009)
  - `if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));` (0009)
  - `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);` (0001)
  - `if (opts.config === undefined) d.config = readCfg(root);` (0040)

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Give each run a budget in time and tokens, and park at the next step boundary when it is spent","owns":["src/run.ts","test/run.test.ts","src/budget.ts","test/budget.test.ts","src/config.ts","test/config.test.ts"],"waits":[],"why":"","rules":[{"rule":"A run that has used its token budget parks at the next step boundary, before any further session starts.","test":"budget tokens park: a run that has used its token budget parks at the next step boundary with one builder session"},{"rule":"A run past its time budget parks at the next step boundary, after the session that ran has ended.","test":"budget time park: a run past its time budget parks at the next step boundary after the running session ends"},{"rule":"The park question of a budget names the budget spent, the minutes and tokens against both budgets, the tokens and sessions per role and each failed step with its count, and the fixed recommendation names the failed steps.","test":"budget question: the park question names the budget, the use by role and each failed step with its count, and the fixed recommendation names the failed steps"},{"rule":"Time a run waits for a free seat before a move does not count against its time budget.","test":"budget waits: time waited for a free seat does not count against the time budget"},{"rule":"Time a re-plan waits for a free lead seat does not count against the time budget.","test":"budget replan waits: time a re-plan waits for a free seat does not count against the time budget"},{"rule":"A run under both budgets is carried as today, with no park.","test":"budget within: a run under both budgets is done as today with no park"},{"rule":"A budget spent during the commit move of the last checkpoint leaves the run done, because the check runs before each move and never after a commit.","test":"budget last commit: a budget spent during the commit of the last checkpoint leaves the run done"},{"rule":"A budget spent before the commit move parks that checkpoint before it commits.","test":"budget before commit: a budget spent before the commit move parks the checkpoint before it commits"},{"rule":"runSpend gives a failed builder session the label checkpoint build task, a failed lead session with a checkpoint the label checkpoint re-plan, a review line the label checkpoint review and a failed or timed out step line the label checkpoint step, counting outcomes error and timeout as failed, with one record per label in the order first seen and its count.","test":"budget labels: runSpend labels failed builders, re-plan leads, reviews and steps, counts error and timeout, and keeps the order first seen"},{"rule":"runSpend reads only the lines of its plan from since on, sums the tokens of their sessions per role, and counts as time the span from since to now less the time waited, never below zero.","test":"budget filter: runSpend reads only the lines of its plan from since on and leaves the time waited out"},{"rule":"failedText writes a step that failed once as 1 time and gives none with no failed step, and the park question writes no session for a run with no session.","test":"budget wording: one failure reads 1 time, no failed step reads none, and no session reads no session"},{"rule":"With no failed step the fixed recommendation says that the work is larger than the budget and names splitting the goal or raising budget_ms or budget_tokens.","test":"budget advice none: with no failed step the fixed recommendation says to split the goal or raise the budget"},{"rule":"spentBudget gives time when both budgets are spent, token when only the tokens are, and null when neither is.","test":"budget order: spentBudget names time when both budgets are spent, token when only tokens are, and null under both"},{"rule":"Without budget_ms and budget_tokens the config gives 9000000 and 16000000.","test":"budget defaults: without the two keys the config gives 9000000 ms and 16000000 tokens"},{"rule":"budget_ms and budget_tokens read from the config file, and a value that is not a whole number from 1 up to 2147483647 for budget_ms or up to 9007199254740991 for budget_tokens is refused with a line that names its key.","test":"budget keys: the two budget keys read from the file, and a value that is not a whole number from 1 up to its bound is refused"}]},
  {"id":"t2","checkpoint":"c1","title":"Count the budget from the start of the carry, and leave out the carry's seat waits","owns":["src/cmd/start.ts","test/queue.test.ts"],"waits":["t1"],"why":"Its queue test needs the budget park of t1 in runPlan and the since and waited options of RunOpts.","rules":[{"rule":"The budget of a run counts from the start of its carry, so the time the planner of a goal takes counts too, and the queue then carries the next plan.","test":"budget from the queue line: the time the planner takes counts against the time budget, the plan parks before its first build, and the next plan ships"},{"rule":"Time the carry waits for a free seat does not count against the time budget.","test":"budget carry waits: time the carry waits for a free seat before the plan is written does not count against the time budget"}]},
  {"id":"t3","checkpoint":"c2","title":"Let one lead session write the recommendation of a budget park","owns":["src/run.ts","test/run.test.ts","src/budget.ts","test/budget.test.ts"],"waits":[],"why":"","rules":[{"rule":"At a budget park one lead session gets the budget brief, and its reply, without its principles block and with every run of white space made one space, is the recommendation.","test":"budget lead: at a budget park one lead writes the recommendation from the question and the failed steps"},{"rule":"The budget brief holds the plan, the park question and the notes of what failed, each fenced as data under its own heading, and names the checkpoint in its closing instruction.","test":"budget brief: the brief holds the plan, the park question and the notes each fenced as data and names the checkpoint"},{"rule":"When that lead session ends not ok, limited or with an empty reply, the recommendation is the fixed text that names the failed steps, and no second lead session starts.","test":"budget lead fails: a lead that fails, is limited or replies empty leaves the fixed recommendation and is not started again"},{"rule":"When no seat is free for the lead, the park waits for none: no lead session starts and the recommendation is the fixed text.","test":"budget lead no seat: with no free seat the park starts no lead and does not wait"}]}
]
```

### t1

Cause: the move loop in `runPlan` has no limit on time or tokens. A checkpoint may climb the ladder three times, with two re-plans between, and each build may take up to `deadlines.build`.

`src/config.ts`:

- `Config` gets `budget_ms: number` and `budget_tokens: number`. `defaults()` gives `budget_ms: 9000000` and `budget_tokens: 16000000`. `KEYS` gets both names.
- `budget_ms` is read like `window_ms`. When it is not `isMs`, the error is `` `budget_ms must be a whole number from 1 to ${MAX_MS}` ``.
- `budget_tokens` must be a whole number from 1 to `Number.MAX_SAFE_INTEGER`. When it is not, the error is `budget_tokens must be a whole number from 1 to 9007199254740991`.

New `src/budget.ts`. It is pure and imports only types from `./ledger.ts`:

- `export interface Spend { ms: number; tokens: number; roles: { role: string; tokens: number; sessions: number }[]; failed: { step: string; count: number }[] }`
- `export function runSpend(entries: Entry[], plan: string, since: number, now: number, waited: number): Spend`
  - It reads only the entries with `plan === plan` and `at >= since`.
  - `ms` is `Math.max(0, now - since - waited)`.
  - `tokens` is the sum of `in + out + cache_read + cache_write` over the session lines.
  - `roles` has one record per session role, in the order first seen.
  - `failed` has one record per label, in the order first seen, with how often each label came. The labels are:
    - A session of role `builder` with outcome `error` or `timeout` gives `<checkpoint> build <task>`.
    - A session of role `lead` with outcome `error` or `timeout` and a non-empty checkpoint gives `<checkpoint> re-plan`.
    - A `review` line gives `<checkpoint> review`.
    - A `step` line with outcome `failed` or `timeout` gives `<checkpoint> <step>`.
    - Empty parts are left out, and the rest are joined by one space.
- `export function spentBudget(spend: Spend, limits: { budget_ms: number; budget_tokens: number }): 'time' | 'token' | null`. It gives `'time'` when `ms >= budget_ms`, else `'token'` when `tokens >= budget_tokens`, else `null`.
- `export function failedText(spend: Spend): string`. Each record becomes `<step> <n> times`, or `<step> 1 time` when its count is 1. The records are joined by `, `. With no record the text is `none`.
- Minutes are `Math.round(ms / 6000) / 10`.
- `export function budgetQuestion(plan: string, checkpoint: string, spend: Spend, limits, which: 'time' | 'token'): string` gives exactly:
  `Plan <plan> used its <which> budget at checkpoint <checkpoint>: <minutes of ms> of <minutes of budget_ms> minutes and <tokens> of <budget_tokens> tokens since its queue line. Used by: <roles>. Failed steps: <failedText>. What should change?`
  - `<roles>` is `<role> <tokens> tokens in <n> sessions` per record, joined by `, `, or `no session` when there is none.
- `export function fixedAdvice(checkpoint: string, spend: Spend): string`:
  - With failed steps: `Re-plan checkpoint <checkpoint> so that these steps pass: <failedText>. Or split the goal into smaller plans.`
  - With none: `No step failed, so the work is larger than the budget: split the goal into smaller plans, or raise budget_ms or budget_tokens in selfwind.config.json.`

`src/run.ts`:

- `RunOpts` gets `since?: number` and `waited?: number`. After `now`, set `const since = opts.since ?? now();` and `let waited = opts.waited ?? 0;`.
- Add `const wait = async (ms: number): Promise<void> => { const t = now(); await sleep(ms); waited += now() - t; };`. The `waited +=` part stands on that line. The criterion `budget-waits` changes it.
  - The `wait-until` case of `carry` and the seat wait in `replan` call `wait(...)` instead of `sleep(...)`, with the same argument.
- Add `const budgetPark = async (cp: Checkpoint, taskIds: string[], spend: Spend, which: 'time' | 'token'): Promise<RunResult>`. It returns `{ state: 'parked', checkpoint: cp.id, tasks: taskIds, question: budgetQuestion(planId, cp.id, spend, config, which), recommendation: fixedAdvice(cp.id, spend) }`. It is `async` because c2 adds a lead session to it.
- In the inner `while (step === 'continue')` loop, before `nextMove`:
  - Compute `const spend = runSpend(read(ledger), planId, since, now(), waited);` and `const over = spentBudget(spend, config);`.
  - Then `if (over !== null) {` on a line of its own. The criterion `reproduce` changes that line. Inside it:
    - `log(`${cp.id} park budget ${over}`)`
    - `dropAllScratch()`
    - `step = await budgetPark(cp, tasks.map((t) => t.id), spend, over);`
    - `break;`
  - The existing `if (step !== 'restart') return step;` then returns the park.
- The check runs before each move and never after one. A `commit` move returns `restart`, so when it was the last open checkpoint the run returns `done` with no check in between: a budget spent during that commit leaves the run `done`. A budget spent at any point before the `commit` move, the `use` move included, is seen by the check before `commit`, so that checkpoint parks, uncommitted, like any other park.

Tests in `test/budget.test.ts`, a new file, with the exact names from `rules`. They call the functions of `src/budget.ts` on entry lists built in the test, typed as `Entry` from `../src/ledger.ts`. Sessions of a test use `in: 10, out: 5, cache_read: 2, cache_write: 1`, so each counts 18 tokens.

- `budget labels`: plan `p`, `since` 0. The entries, in this order:
  - a builder session of `c1` task `t1` with outcome `error`, and one with outcome `timeout`;
  - a lead session of `c1` with outcome `error`, and a lead session with checkpoint `''` and outcome `error`;
  - a `review` line of `c1`;
  - a `step` line of `c1` step `use` with outcome `failed`, one of step `prove` with outcome `timeout`, and one of step `use` with outcome `ok`;
  - a reviewer session of `c1` with outcome `ok`.
  - `failed` is exactly `[{ step: 'c1 build t1', count: 2 }, { step: 'c1 re-plan', count: 1 }, { step: 'c1 review', count: 1 }, { step: 'c1 use', count: 1 }, { step: 'c1 prove', count: 1 }]`.
  - `roles` is exactly `[{ role: 'builder', tokens: 36, sessions: 2 }, { role: 'lead', tokens: 36, sessions: 2 }, { role: 'reviewer', tokens: 18, sessions: 1 }]`, and `tokens` is 90.
- `budget filter`: plan `p`, `since` 1000. A builder session of plan `p` at 999, one of plan `q` at 2000, and one of plan `p` at 1000, each with outcome `error`.
  - With `now` 5000 and `waited` 1000, `ms` is 3000, `tokens` is 18, and `failed` has one record with count 1.
  - With `now` 1500 and `waited` 1000, `ms` is 0.
- `budget wording`:
  - `failedText` of a spend with one record `{ step: 'c1 use', count: 1 }` is `c1 use 1 time`, and with no record it is `none`.
  - `budgetQuestion('p', 'c1', spend, { budget_ms: 60000, budget_tokens: 10 }, 'time')` of a spend with `ms` 60000, `tokens` 0, no role and no failed step is exactly `Plan p used its time budget at checkpoint c1: 1 of 1 minutes and 0 of 10 tokens since its queue line. Used by: no session. Failed steps: none. What should change?`.
- `budget advice none`: `fixedAdvice('c1', spend)` of a spend with no failed step is exactly the `No step failed, ...` text above.
- `budget order`: with limits `{ budget_ms: 100, budget_tokens: 10 }`:
  - `ms` 100 and `tokens` 10 give `'time'`;
  - `ms` 99 and `tokens` 10 give `'token'`;
  - `ms` 99 and `tokens` 9 give `null`.

Tests at the end of `test/run.test.ts`, with the exact names from `rules`. In every one of them the fake `start` answers a lead with `reply('lead down', { ok: false })`, so that they still hold after c2.

- `budget tokens park`: `ONE_CP`, config `{ ...ladderCfg(TWO_LEVELS), budget_tokens: 18 }`, and a builder that always returns `reply('boom', { ok: false })`.
  - The result is `parked` with checkpoint `c1` and tasks `['t1']`.
  - There is exactly one builder call.
  - The question holds `token budget`.
  - On today's main this test fails: the run steps up and builds again.
- `budget time park`: a fake clock `let clock = 1000000`, with `now: () => clock` in the options, and config `{ ...ladderCfg(TWO_LEVELS), budget_ms: 1800000 }`. The builder adds 3600000 to `clock` and returns `reply('boom', { ok: false })`.
  - The result is `parked`, and there is one builder call.
  - The ledger has exactly one builder session line.
  - The question holds `time budget` and `60 of 30 minutes`.
- `budget question`: `ONE_CP`, config `{ ...ladderCfg(TWO_LEVELS), budget_tokens: 36 }`, and a builder that always fails as above.
  - The result is `parked` after two builder calls.
  - The question holds `36 of 36 tokens`, `builder 36 tokens in 2 sessions` and `Failed steps: c1 build t1 2 times`.
  - The recommendation is `Re-plan checkpoint c1 so that these steps pass: c1 build t1 2 times. Or split the goal into smaller plans.`
- `budget waits`: `ONE_CP`, `ONE_LEVEL`, every session `normal`, and a fake clock as above with `sleep: async (ms) => { clock += ms; }`. Config `{ ...ladderCfg(ONE_LEVEL), budget_ms: 1800000 }`.
  - Before the run, append `{ kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 }` to `ledgerFile(root)`.
  - The result is `{ state: 'done' }`, and `clock` moved on by at least 3600000.
- `budget replan waits`: `ONE_CP`, config `{ ...ladderCfg(ONE_LEVEL), budget_ms: 1800000 }`, and a fake clock with `now` and `sleep` as in `budget waits`.
  - The builder's first call appends `{ kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 }` to `ledgerFile(root)` and returns `reply('boom', { ok: false })`. Every later builder call returns `reply('boom', { ok: false })`.
  - The failure at the top of the ladder starts a re-plan, whose lead seat is at its limit, so the wait happens in `replan`. The lead that follows fails, and a second re-plan comes, then the park of the re-plan cap.
  - The result is `parked`, its question does not hold `budget`, there are exactly two lead calls, and `clock` moved on by at least 3600000.
  - When the seat wait of `replan` counted, the check before the second re-plan would park with a question that holds `time budget`.
- `budget within`: `ONE_CP`, every session `normal`, config `{ ...ladderCfg(TWO_LEVELS), budget_tokens: 100000, budget_ms: 3600000 }`, and a `log` that collects its lines. The result is `{ state: 'done' }`, and no log line holds `budget`.
- `budget last commit`: `ONE_CP`, every session `normal`, config `{ ...ladderCfg(TWO_LEVELS), budget_ms: 1800000 }`, a fake clock with `now: () => clock`, and a `log` that collects its lines and adds 3600000 to `clock` on the line that starts with `c1 commit`.
  - The result is `{ state: 'done' }`, and no log line holds `budget`.
- `budget before commit`: the same, but the `log` adds 3600000 to `clock` on the line that starts with `c1 use`.
  - The result is `parked` with checkpoint `c1`, its question holds `time budget`, and no log line starts with `c1 commit`.

Tests in `test/config.test.ts`, with the exact names from `rules`:

- `budget defaults`: `loadConfig(null)` and `loadConfig('{}')` give `budget_ms` 9000000 and `budget_tokens` 16000000.
- `budget keys`:
  - `{"budget_ms": 60000, "budget_tokens": 5}` gives those values and no error.
  - `0`, `1.5` and `"x"` for each key give a null config and an error that starts with the key's name.
  - `2147483648` for `budget_ms` and `9007199254740992` for `budget_tokens` each give a null config and an error that starts with the key's name.

Change no other test, except as the work rules above allow.

### t2

Cause: a run's budget must count from its queue line. The queue calls `carry` right after it writes that line, so `carry` is where the count starts. `runPlan` alone would miss the planner's time.

`src/cmd/start.ts`, in `carry`:

- Right after `const d = resolveDeps(root, opts);`, add `const since = d.now();` and `let waited = 0;`.
- Then wrap `d.sleep`: `const plain = d.sleep;` and `d.sleep = async (ms) => { const t = d.now(); await plain(ms); waited += d.now() - t; };`. The `waited +=` part stands on that one line. The criterion `carry-waits` changes it. Every seat wait of the carry then counts: align, the plan review, and the waits of the run itself.
- The `runPlan` call gets `since, waited` after `answered`, on its one line. The line must not end with `log: d.log });`. The criterion `carry-since` changes that line.

Tests at the end of `test/queue.test.ts`, with the exact names from `rules`:

- `budget from the queue line`:
  - `settings({ budget_ms: 60000 })`.
  - The repo has the goal file of `a` (`writeFileSync(join(root, goalFile('a')), 'Add a thing\n')` after `mkdirSync` of `plans`) and `plans/b.md` with `planFor('b1')`.
  - `const h = harness([planFor('a1'), 'Split the goal into smaller plans.'])`. The second reply is for the lead that c2 adds at the park. In c1 nothing reads it.
  - A fake clock `let clock = 1700000000000`.
  - A `start` that calls `h.start(o)`, and adds 120000 to `clock` when `o.role` is `lead`.
  - `depsOf(h, s.config, lines, { start, now: () => clock })`.
  - The result is `[{ plan: 'a', state: 'parked' }, { plan: 'b', state: 'shipped' }]`.
  - No builder call has task `a1`.
  - The one open question of `a` has id `park-c1`, and its question holds `time budget`.
- `budget carry waits`:
  - `settings({ budget_ms: 60000 })`, the goal file of `a` only, and `harness([planFor('a1')])`.
  - A fake clock as above, with `now: () => clock` and `sleep: async (ms) => { clock += ms; }`.
  - Before the queue, append `{ kind: 'limit', at: clock, seat: 'a', until: clock + 3600000 }` to `ledgerFile(root)`. Import `append` and `ledgerFile` from `../src/ledger.ts`.
  - The result is `[{ plan: 'a', state: 'shipped' }]`, and `clock` moved on by at least 3600000.

Change no other test, except as the work rules above allow.

### t3

Cause: after c1, a budget park carries a fixed recommendation. The goal asks for one lead session to write it from the evidence, so that the owner can follow it with one click.

`src/budget.ts` gets `export function budgetBrief(planText: string, question: string, notes: string, checkpoint: string): string`. It imports `fence` from `./brief.ts`. The text is these parts, joined by blank lines, with one line break at the end:

- `# Budget brief`
- `## Plan`, then `fence(planText)`
- `## The park question`, then `fence(question)`
- `## What failed`, then `fence(notes)`
- `The run of this plan used its budget and parks at checkpoint <checkpoint>. The owner reads the question above with your recommendation and can follow it with one click: their answer is then your recommendation, and a lead re-plans checkpoint <checkpoint> with it. Write that recommendation from the failed steps and what failed: what to change so that the plan ships, in at most three sentences. Reply with the recommendation only: no plan, no code, no questions.`

`src/run.ts`, the body of `budgetPark`:

- `const fixed = fixedAdvice(cp.id, spend);`.
- `const picked = pick(leads, 0);`. When it has no `seat`, return the park with `fixed`. Do not wait and do not sleep.
- Otherwise start one session, with:
  - `prompt: budgetBrief(planText(), question, noteText, cp.id)`, with no skill body. `noteText` is built from `notes` as `replan` builds it.
  - `cwd: work`, the model and effort of `leads[picked.level]`, `role: 'lead'`, the picked seat.
  - `deadlineMs: config.deadlines.review` and `read: attachmentsRead(root, planId)`.
- Then `pending = []`, and `record(cp.id, '', 'lead', ...)`.
- When the outcome is `ok`, `const text = withoutPrinciples(r.text).replace(/\s+/g, ' ').trim();`. Import `withoutPrinciples` from `./principles.ts`. The recommendation is `text` when it is not empty. The criteria `budget-lead` and `budget-lead-fails` change that choice.
- In every other case the recommendation is `fixed`. No second lead session starts, also after `limited`.

Test at the end of `test/budget.test.ts`, with the exact name from `rules`:

- `budget brief`: `budgetBrief('PLAN TEXT', 'THE QUESTION', 't1:\nTHE NOTE', 'c7')`, with `fence` imported from `../src/brief.ts`.
  - It starts with `# Budget brief\n\n` and ends with exactly one line break.
  - It holds `## Plan\n\n${fence('PLAN TEXT')}`, `## The park question\n\n${fence('THE QUESTION')}` and `## What failed\n\n${fence('t1:\nTHE NOTE')}`, in that order.
  - It holds `parks at checkpoint c7` and `re-plans checkpoint c7`.

Tests at the end of `test/run.test.ts`, with the exact names from `rules`. Use the setup of `budget question` from t1: `ONE_CP`, `budget_tokens: 36`, and a builder that always fails.

- `budget lead`:
  - The lead replies `reply('Split t1\ninto   two\ttasks.\n\n```principles\n[{"name":"prove-it-works","change":"x"}]\n```')`. Build the fence from `FENCE`.
  - The result is `parked`, and its recommendation is exactly `Split t1 into two tasks.`.
  - There is one lead call. Its prompt holds `# Budget brief` and `c1 build t1 2 times`, and does not start with the lead skill's text.
- `budget lead fails`: three runs, one each with a lead that returns `reply('', { ok: false })`, `reply('', { limited: true })` and `reply('   ')`. In each:
  - The result is `parked`.
  - There is one lead call.
  - The recommendation is the fixed text of `budget question`.
- `budget lead no seat`:
  - `ONE_CP`, `budget_tokens: 18`, and a `sleep` that counts its calls.
  - The builder's first call appends `{ kind: 'limit', at: Date.now(), seat: 'a', until: Date.now() + 3600000 }` to `ledgerFile(root)` and returns `reply('boom', { ok: false })`.
  - The result is `parked`, there is no lead call and no `sleep` call, and the recommendation starts with `Re-plan checkpoint c1 so that these steps pass:`.

Leave the tests that t1 added unchanged, in `test/run.test.ts` and in `test/budget.test.ts`. Change no other test, except as the work rules above allow.

## Checkpoints

```json
[
  {"id":"c1","title":"A run past its budget parks at the next step boundary, and the queue goes on with the next plan","delivers":"Each run of a plan has a budget of budget_ms and budget_tokens from selfwind.config.json, by default 150 minutes and 16 million tokens. It counts from the start of the carry and leaves out seat waits. When the budget is spent, the run parks at the next step boundary with a question that names the budget, the use per role and each failed step with its count, and a fixed recommendation that names the failed steps. The queue then carries the next plan. A run within its budget is carried as today, so the demo plan is still done with no park.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c1-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('done 0001-add')||out.includes('budget')){console.error('demo',r.status,out,r.stderr);process.exit(1);}console.log(out);"],"status":"done","commit":"ca016a797ff5107b684990ef382b1480c23ed9e5","evidence":"2026-12-05T23:58:55.858Z: 7 of 7 criteria proved. Tokens 5161011, wall clock 3225 s, human touches 0. Levels: t1 sonnet/medium, t2 haiku/high, reviewer sonnet/high."},
  {"id":"c2","title":"A lead writes the recommendation of a budget park","delivers":"At a budget park one lead session reads the plan, the park question and the notes of what failed, and writes the recommendation the owner can follow with one click. When that lead fails, is limited, replies empty or finds no free seat, the fixed text that names the failed steps stands, and nothing waits. The demo plan is still done with no park.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-c2-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();if(r.status!==0||!out.includes('done 0001-add')||out.includes('budget')||out.includes('c1 park')){console.error('demo',r.status,out,r.stderr);process.exit(1);}console.log(out);"],"status":"done","commit":"74c979b7e9ee00a1360a9adbda234de73252ba48","evidence":"2026-12-06T00:35:33.436Z: 2 of 2 criteria proved. Tokens 2609632, wall clock 2196 s, human touches 0. Levels: t3 sonnet/medium, reviewer sonnet/high."}
]
```

## How it runs

1. c1 has two tasks:
   - t1 builds the budget: the config keys, `src/budget.ts` with its unit tests in `test/budget.test.ts`, and the check in `runPlan`.
   - t2 waits for t1, because its queue tests need the budget park and the `since` and `waited` options of `runPlan`. It starts the count in `carry`.
2. c2 has one task, t3, which runs after c1 is done. It owns `src/run.ts`, `test/run.test.ts`, `src/budget.ts` and `test/budget.test.ts` in its own checkpoint.
3. No step needs the human.

The use commands. `selfwind run` has no fake adapter, so the command line cannot show a budget park without real sessions. The tests show the park through `runPlan` and `queueAll`, with sessions that reply from a list. Each use command runs Selfwind through its real entry point, `bin/selfwind.ts demo --adapter fake`, in a temp folder with a home of its own. That shows that a run within its budget is carried as today. It expects exit code 0, the line `done 0001-add`, no line with `budget` and, in c2, no park. It removes the temp folder, and its child process has a time limit.

Decisions:

- **The keys.** `budget_ms` follows `window_ms` and the deadlines, which are all in milliseconds. `budget_tokens` counts tokens the way the ledger summary does: `in + out + cache_read + cache_write`. With the defaults, none of the 58 shipped runs of 2026-12-01 to 2026-12-05 would have been cut.
- **Where the count starts.** At the start of `carry`, which the queue calls right after its queue line. So `selfwind start` and every other caller of `carry` count the same way, and `runPlan` called alone counts from its own start.
- **Seat waits do not count.** Waiting for a seat at its limit is the same for every plan. Parking the plan frees nothing, and it asks the owner a question no answer fixes, against rule 18. The waits of the carry and the run are left out of the time. The tokens of every session still count.
- **The step boundary** is the point before each move of `runPlan`. A session, or a group of builders started together, always ends before the check. Align, the plan review and the ship are left alone. A budget spent before the commit move parks the checkpoint uncommitted. A budget spent during the commit of the last checkpoint leaves the run done, since no move follows it.
- **The park is a normal park.** It is a `park-<checkpoint>` question, which `carry` writes and the queue passes by. The owner's answer goes to the next run as a re-plan of that checkpoint, with a fresh budget. That is the one-click path.
- **The re-plan cap is already there.** `nextMove` gives a checkpoint at most two re-plans in one run: one after a failed use step or at the top of the ladder, and one more with the advice of plan 0087. The next failure parks to the owner. `replans` also counts a re-plan after an owner's answer or reply, so self re-plans are never more than two. No task changes it.
- **The cap park keeps its text.** Only the budget park gets the new question and the lead's recommendation.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A run that has used its token budget parks at the next step boundary with one builder session.","test":["node","--test","--test-name-pattern","budget tokens park:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Make the condition of the budget check at the step boundary always false, so a run past its budget goes on.","find":"if (over !== null) {","replace":"if (over !== null && false) {"},"status":"passed","evidence":"2026-12-05T23:57:26.950Z test 1059 ms, changed run exit 1"},
  {"id":"budget-time","task":"t1","claim":"A run past its time budget parks at the next step boundary.","test":["node","--test","--test-name-pattern","budget time park:","test/run.test.ts"],"mutation":{"file":"src/budget.ts","intent":"Leave the time budget out of spentBudget, so only the token budget can park a run.","find":"if (spend.ms >= limits.budget_ms) return 'time';","replace":"if (false) return 'time';"},"status":"passed","evidence":"2026-12-05T23:57:28.832Z test 814 ms, changed run exit 1"},
  {"id":"budget-question","task":"t1","claim":"The park question names each failed step with its count.","test":["node","--test","--test-name-pattern","budget question:","test/run.test.ts"],"mutation":{"file":"src/budget.ts","intent":"Leave the failed steps out of the park question.","find":"Failed steps: ${failedText(spend)}","replace":"Failed steps: none"},"status":"passed","evidence":"2026-12-05T23:57:31.017Z test 1154 ms, changed run exit 1"},
  {"id":"budget-waits","task":"t1","claim":"Time a run waits for a free seat does not count against its time budget.","test":["node","--test","--test-name-pattern","budget waits:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out adding the time of a seat wait to waited in runPlan.","find":"waited += now() - t;","replace":"waited += 0;"},"status":"passed","evidence":"2026-12-05T23:57:33.495Z test 1833 ms, changed run exit 1"},
  {"id":"budget-keys","task":"t1","claim":"budget_ms and budget_tokens read from the config file.","test":["node","--test","--test-name-pattern","budget keys:","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Ignore budget_ms in the config file, so its default stays.","find":"config.budget_ms = value('budget_ms') as number;","replace":"config.budget_ms = config.budget_ms;"},"status":"passed","evidence":"2026-12-05T23:57:33.753Z test 131 ms, changed run exit 1"},
  {"id":"carry-since","task":"t2","claim":"The time the planner of a goal takes counts against the time budget of its run.","test":["node","--test","--test-name-pattern","budget from the queue line:","test/queue.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Pass no since to runPlan, so the budget counts from the start of the build.","find":"answered, since, waited });","replace":"answered, waited });"},"status":"passed","evidence":"2026-12-05T23:57:43.189Z test 3576 ms, changed run exit 1"},
  {"id":"carry-waits","task":"t2","claim":"Time the carry waits for a free seat does not count against the time budget.","test":["node","--test","--test-name-pattern","budget carry waits:","test/queue.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out adding the time of a seat wait to waited in carry.","find":"waited += d.now() - t; };","replace":"};"},"status":"passed","evidence":"2026-12-05T23:57:52.833Z test 7602 ms, changed run exit 1"},
  {"id":"budget-lead","task":"t3","claim":"The reply of one lead session is the recommendation of a budget park.","test":["node","--test","--test-name-pattern","budget lead:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Take the fixed recommendation also when the lead replied.","find":"if (text !== '') return park(text);","replace":"if (text !== '') return park(fixed);"},"status":"passed","evidence":"2026-12-06T00:34:57.142Z test 1689 ms, changed run exit 1"},
  {"id":"budget-lead-fails","task":"t3","claim":"A lead that replies empty leaves the fixed recommendation.","test":["node","--test","--test-name-pattern","budget lead fails:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Take the reply of the lead as the recommendation also when it is empty.","find":"if (text !== '') return park(text);","replace":"return park(text);"},"status":"passed","evidence":"2026-12-06T00:35:05.370Z test 4155 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does each pinned text under Read first still stand exactly once in its file?
- Does `runPlan` check the budget before every move and never while a session runs? Does a budget spent during the commit of the last checkpoint still end `done`, and does one spent before the commit move park that checkpoint?
- Does `runSpend` read only the lines of this plan from `since` on, count tokens as `in + out + cache_read + cache_write`, and label each failed step as the task says?
- Are seat waits left out of the time, in `runPlan` (`wait-until` and the seat wait of `replan`) and in `carry` (through its wrapped `d.sleep`)?
- Does `carry` start the count right after `resolveDeps`, and pass `since` and `waited` to `runPlan`?
- Does the budget park start at most one lead session? Does it never wait for a seat, and fall back to the fixed text in every case but an ok, non-empty reply?
- Are `src/moves.ts` and the re-plan cap unchanged?
- Do the older tests that changed only get a larger budget, and say so? Do the new tests leave no temp folder behind?
- Did anything change outside the owned files, and does `npm test` pass?

The hand over says plainly:

- Each run of a plan now has a budget: `budget_ms` (default 9000000, 150 minutes) and `budget_tokens` (default 16000000) in `selfwind.config.json`. It counts from the start of the carry and leaves out seat waits.
- A run past either budget parks at the next step boundary with a `park-<checkpoint>` question. The question names the budget, the use per role and each failed step with its count, and the queue goes on with the next plan.
- One lead session writes the recommendation. When it cannot, a fixed text that names the failed steps stands.
- The re-plan cap of two per checkpoint and run was already in `nextMove`, and this plan did not change it. The cap park keeps its question.
- What the two use commands printed.
