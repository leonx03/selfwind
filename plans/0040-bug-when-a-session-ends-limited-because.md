# Bug: a limit of one model blocks the whole seat for an hour, and a waiting planner never sees a config change

## Goal

When a harness session ends `limited` because one model hit its limit, Selfwind now writes a seat-wide limit line (`{kind: 'limit', seat, until: now + 1 h}`). It does this at five places: `src/cmd/start.ts` align, `src/intake.ts`, `src/planreview.ts`, `src/run.ts` and `src/cmd/session.ts`. `pickSeat` in `src/seats.ts` takes no model, so the seat counts as full for every model, and the role waits even though the seat still has room. After an hour it tries the same model on the same seat again. Plan 0033 stood still on 2026-12-02 from 16:09 to 21:44 UTC this way. Every hour, `claude-fable-5-2` was limited on seats `default` and `leon`. The `leon` login was at 1 % of its 5-hour window and 71 % of its week. The process also kept the config it had read at its start, so a change to `models.planner` never reached the waiting plan.

The fix has four parts:

- The adapter tells a model limit from a seat limit.
- A model limit line names its model, and `pickSeat` takes a model, so a seat limited for Fable is still free for any other model. A limit line without a model stays seat-wide.
- When every seat is limited for the model a role wants, the role moves at once to the next model in its list.
- A planner that has to wait reads `selfwind.config.json` again before its next try.

The align session line also gets the role `planner`, because it runs on the planner's models.

Decisions on the open points:

1. **Model limit or seat limit.** The adapter reads the signals below in this order, and the first one that decides wins:
   1. The last `rate_limit_event` of the session. Its `rate_limit_info.status` is `rejected` and its `rateLimitType` starts with `seven_day_` followed by a model name, such as `seven_day_opus`: a model limit. It is `five_hour` or `seven_day`: a seat limit.
   2. The result text, through `/hit your (.+?) limit/i`. The captured word is `session`, `weekly`, `usage` or `daily`: a seat limit. Any other word, such as `Opus` or `Fable`: a model limit. This follows the documented messages "You've hit your Opus limit · resets 3:45pm" and "You've hit your session limit".
   3. When neither decides: the reading of the same session. At least one window reads, and every window that reads has `used < 1` and `resetsAt > now`: the login has room, so the wall is the model's. This is what happened on 2026-12-02 (1 % and 71 %).
   4. Otherwise it is a seat limit, as today.
2. **A move on a limit is its own move, not a step up.** Rule 6 keeps a failed proof as the only reason to step up. A move on a limit changes the model of that one session only. The task's level, the planner's try count and the reviewer's level stay as they are, and the next session starts again from the role's own model. When the role has no next model with a free seat, it waits until the first limit among its own model and the models after it ends, as today.
3. **The role of align.** align writes `role: 'planner'` to the ledger, because it runs on `models.planner` (rule 6 names the planner role). The harness role stays `lead`, because the prompt is the lead skill with read-only tools. Intake keeps `intake`, and the plan fix keeps `lead`.
4. **What is read again.** The whole config, through the existing `readConfig`. It is one small file, and reading only the models part would need new code. The config is read again only when the carry was not given a config (the queue and the daemon never give one, tests do).
5. **What the evidence names.** The `Levels` part of a checkpoint's evidence names the model that ran: for a task, the builder pair of its last build that ended ok; for the reviewer, the pair of the review that ran. A task with no such build keeps `builders[level]`, as today.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- `src/seats.ts`: `SeatEvent`, `seatUse`, `pickSeat`.
- `src/adapters/claude-code.ts`: `SessionResult`, `sift`, `interpret`, `failed`, `limitsOf`, `LIMIT`.
- `src/ledger.ts`: `Limit`, `SCHEMA`, `valid`.
- `src/cmd/start.ts`: `align`, `carry`, `resolveDeps`, `readCfg`.
- `src/run.ts`: `pick`, `record`, `startTasks`, `reviewStep`, `commitCheckpoint`, `replan`.
- `src/intake.ts`: `runSession`. `src/planreview.ts`: `session`, `rewrite`, `reviewPlan`. `src/cmd/session.ts`: `main`.
- `src/config.ts`: `modelsOf`, `readConfig`.
- Test patterns: `test/start.test.ts` (temp repo, `harness`, `depsOf`, the tests named "a limited lead ..."; its asserts on the align session line's role), `test/adapter.test.ts` (`opts`, the fake harness modes), `test/run.test.ts`, `test/replan.test.ts`, `test/intake.test.ts`, `test/planreview.test.ts`, `test/session.test.ts`, `test/ledger.test.ts`, `test/fixtures/fake-harness.ts`.

### Pinned lines

This plan changes no line that a criterion of an older plan pins. Each of these lines must stay in its file, text for text:

- `src/seats.ts`: `const free = uses.filter((u) => u.limitedUntil === null);`, `return { seat: free[0].seat };`, `b.room - a.room || a.tokens - b.tokens` (0001 seats-spread, seats-limit, seats-most-room in 0021).
- `src/adapters/claude-code.ts`: `const limited = o.is_error === true`, `const limited = LIMIT.test(plain);` (0001 adapter-limit, 0015 adapter-quoted-limit).
- `src/cmd/start.ts`: `const planners = modelsOf(d.config, 'planner');`, `const tries = Math.max(2, planners.length);`, `planners[Math.min(level, planners.length - 1)]`, `deadlineMs: d.config.deadlines.plan });`, `if (outcomeOf(r) !== 'timeout') everyTimeout = false;`, `everyTimeout ? outOfTime(tries, d.config.deadlines.plan) : NO_PLAN`, `const errors = checkNewPlan(got.text);`, `errors.push(...bugGoalErrors(goal, got.text));`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`.
- `src/run.ts`: `if (outcome === 'limited') {`, `const builders = modelsOf(config, 'builder');`, `const reviewers = modelsOf(config, 'reviewer');`, `const leads = modelsOf(config, 'lead');`, `...readingFields(r.limits),`, `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`.
- `src/intake.ts`: `if (!r.limited) return r;`, `signal?.addEventListener('abort', done, { once: true });`.
- `src/planreview.ts`: `if (!r.limited) return r;`, `const [model, effort] = modelsOf(o.config, 'reviewer')[0];`, `const planners = modelsOf(o.config, 'planner');`, `as === 'lead' ? o.config.deadlines.plan`.
- `src/cmd/session.ts`: `append(ledger, sessionLine);`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Model limits in the adapter, the ledger and the seat picker; align moves to the next planner model and records the role planner","owns":["src/adapters/claude-code.ts","src/seats.ts","src/ledger.ts","src/cmd/start.ts","test/start.test.ts","test/fixtures/fake-harness.ts","test/limit-model.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The run picks seats per model and moves to the next model on a limit","owns":["src/run.ts","test/limit-run.test.ts"],"waits":["t1"],"why":"It calls pickModel and limitLine from src/seats.ts and reads limitModel of SessionResult, which t1 adds."},
  {"id":"t3","checkpoint":"c1","title":"Intake, plan review and selfwind session write model limits and move on","owns":["src/intake.ts","src/planreview.ts","src/cmd/session.ts","test/limit-sites.test.ts"],"waits":["t1"],"why":"It calls pickModel, pickSeat with a model and limitLine from src/seats.ts, and uses the fake harness mode limit-model, which t1 adds."},
  {"id":"t4","checkpoint":"c2","title":"A waiting planner reads the config again","owns":["src/cmd/start.ts","test/start.test.ts","test/config-reread.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/adapters/claude-code.ts`:
- `SessionResult` gets `limitModel?: boolean`. It is `true` only when `limited` is true and the limit is the model's. Otherwise it is `false` or absent.
- `sift` also keeps the last record whose `type` is `rate_limit_event`, as `event: Record<string, unknown> | null`, next to `limits`.
- `export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean` applies the four steps of decision 1, in that order. `text` is the text `resetAt` is read from: `result ?? tail` in the branch with a result, and `plain` in the branch without one. Step 1 does not decide for an event that is not a record, for a status other than `rejected`, or for a `rejected` status with a `rateLimitType` that is neither `five_hour`, `seven_day` nor `seven_day_` with a name after it. In step 3 a window with `used >= 1` or `resetsAt <= now` makes step 3 not decide.
- `interpret` sets `limitModel: limited ? modelLimit(...) : false` in both branches. `failed()` sets `limitModel: false`.

`src/ledger.ts`: `Limit` gets `model?: string`. `valid` refuses a `limit` line whose `model` is there and is not a non-empty string. A line without `model` stays valid.

`src/seats.ts`:
- `SeatEvent` gets `model?: string`.
- `seatUse(seats, events, now, windowMs, model?: string)`. A limit line without `model` counts for every model and for a caller with no model. A limit line with `model` counts only when `model` is given and is equal to it; it never counts for a caller with no model.
- `pickSeat(seats, events, now, windowMs, model?: string)` passes `model` to `seatUse`. Nothing else changes, and the seat order stays.
- `export function pickModel(seats, events, now, windowMs, models: [string, string][], from: number): { seat: Seat; level: number } | { waitUntil: number }`. It tries `level = from .. models.length - 1` with `pickSeat(..., models[level][0])`, never a level below `from`, and gives the first seat it finds with its level. When no level has a seat, it gives the smallest `waitUntil` among those levels. It throws when `models` is empty or `from` is outside `0 .. models.length - 1`.
- `export function limitLine(seat: string, model: string, r: { limitModel?: boolean; resetAt: number | null }, now: number)` gives `{ kind: 'limit', at: now, seat, until: r.resetAt ?? now + 3600000 }`, plus `model` when `r.limitModel === true`.

`test/fixtures/fake-harness.ts`, three new modes:
- `limit-model`: answers like `limit`, with the result text `You've hit your Opus limit · resets 3:45pm`.
- `limit-event-model`: prints a `rate_limit_event` with `status: 'rejected'` and `rateLimitType: 'seven_day_opus'` before a result like `limit` with the text `You've hit your session limit · resets 3:45pm`.
- `limit-plain-model`: prints no result, only the plain line `You've hit your Fable limit`, the way `limit-plain` prints its line.

`src/cmd/start.ts` `align`:
- The pinned line `const [model, effort] = planners[Math.min(level, planners.length - 1)];` stays as it is and names the try's own pair. Next to it, `const own = Math.min(level, planners.length - 1);` gives its index.
- It picks with `pickModel(d.seats, read(ledger), d.now(), d.config.window_ms, planners, own)`. On a wait it sleeps and picks again, as today. With a seat and level `j`, it runs `planners[j]` under its own names (such as `runModel`, `runEffort`), and the session line names that pair.
- When `j !== own`, it logs `align limit <model>: next model <planners[j][0]>`.
- After a limited session it appends `limitLine(seat.name, runModel, r, d.now())`. A limited session does not use up a try, as today.
- The align session line gets `role: 'planner'`. The harness role stays `'lead'`.

`test/start.test.ts`: the asserts that look for the align session line with `e.role === 'lead'` (now near lines 234, 240, 434, 505 and 1302) look for `'planner'` instead. Nothing else in that file changes. This file is owned here, in c1, because the role change of align is made here.

`test/limit-model.test.ts`:
- **"limit model planner"**: the reproduce test. A temp git repo with a goal file, as in `test/start.test.ts`. Config `models.planner` is `[['claude-fable-5-2','xhigh'],['claude-opus-5-5','high']]`, the seats are `a` and `b`, and `now` stays fixed. The `sleep` stub throws, so a wait fails the test at once. A fake Start answers `claude-fable-5-2` with `limited: true, limitModel: true, resetAt: null`, and answers `claude-opus-5-5` with a questions reply, so the carry parks. Assert:
  - the lead calls are fable@a, fable@b, opus@a;
  - the log holds the line `align limit claude-fable-5-2: next model claude-opus-5-5`;
  - the result is `parked`;
  - both limit lines hold `model: 'claude-fable-5-2'`;
  - `pickSeat` over the ledger for `claude-opus-5-5` gives a seat.
- **"limit model role"**: a temp repo as above, with one seat and `models.planner` `[['p1','high']]`, and a fake Start that answers a questions reply. Assert the align session line in the ledger has `role: 'planner'` and the model `p1`, and the harness call has role `lead`.
- **"limit scope"**: `modelLimit` cases:
  - a rejected `seven_day_opus` event gives true, also with the text "You've hit your session limit";
  - a rejected `five_hour` event and a rejected `seven_day` event give false, also with the text "You've hit your Fable limit";
  - an `allowed` `seven_day_opus` event with "You've hit your session limit" gives false;
  - the event `'x'` with "You've hit your Fable limit" gives true;
  - "You've hit your Fable limit · resets 3:45pm" gives true;
  - "You've hit your session limit", "You've hit your weekly limit", "You've hit your usage limit" and "You've hit your daily limit", each with windows at 0.01 and 0.71 that have not reset, give false;
  - "You've hit your limit" with windows at 0.01 and 0.71 that have not reset gives true;
  - "You've hit your limit" with a window at 1 and the other at 0.01 gives false;
  - "You've hit your limit" with windows at 0.01 and 0.71 whose `resetsAt` is not after `now` gives false;
  - "You've hit your limit" with no reading gives false.
- **"limit interpret"**: `startSession` with the fake harness, as in `test/adapter.test.ts`:
  - mode `limit-model` gives `limited: true, limitModel: true`;
  - mode `limit-event-model` gives `limitModel: true`, so the last event is kept and step 1 wins over the session text;
  - mode `limit-plain-model` gives `limited: true, limitModel: true`;
  - mode `limit` gives `limitModel: false`;
  - mode `ok` gives `limitModel` false or absent;
  - `bin: ['selfwind-no-such-command']` gives `limitModel: false`.
- **"limit ledger"**: `valid` accepts a limit line without `model` and one with `model: 'x'`, and refuses one with `model: ''`, `model: 3` and `model: null`.
- **"pick model"**: `pickModel`:
  - skips a level whose model is limited on every seat and gives the next level;
  - gives the smallest wait when every level from `from` on is limited;
  - with `from` 1, never gives level 0 even when level 0 is free, and gives the wait of level 1 on when level 1 is limited;
  - throws for an empty list, for `from` -1 and for `from` equal to the length.
- **"seat-wide limit"**: a limit line without a model blocks the seat in `pickSeat` for any model and with no model.
- **"model line only"**: a limit line with `model: 'x'` on the only seat does not block `pickSeat` with no model or with model `y`, and blocks it with model `x`.

### t2

`src/run.ts`:
- `pick` becomes `pick(models: [string, string][], from: number)`. It calls `pickModel` over `[...read(ledger), ...pending]` and gives `{ seat, level } | { waitUntil }`. It pushes the pending line on a seat, as today.
- `startTasks`: each task picks with `(builders, t.level)` and launches with `builders[got.level]`. `task.level` does not change on a limit move.
- A map `builtWith` keeps, for each task, the builder pair of its last build that ended ok. `commitCheckpoint` names that pair in `Levels`, and `builders[level]` for a task without one (decision 5).
- `reviewStep`: picks with `(reviewers, level)`, runs `reviewers[got.level]` and sets `reviewLevel = got.level`, so the evidence names the reviewer model that ran.
- `replan`: its level loop stays. Each level picks with `(leads, level)`. On a wait it sleeps and goes on, as today. It runs `leads[got.level]`. A limited session goes on with the same level, as today.
- When a pick moves, it logs `<checkpoint> limit <own model>: next model <model>`.
- `record` appends `limitLine(seat.name, model, r, now())` in place of today's limit line.

`test/limit-run.test.ts`, built after the helpers in `test/run.test.ts` and, for the re-plan, `test/replan.test.ts`. In every test here the `sleep` stub throws unless the test says otherwise:
- **"limit run builder"**: with one seat and `models.builder` `[['haiku','low'],['sonnet','high']]`, the first build session of a task on haiku answers `limited, limitModel: true`. Assert:
  - the next build session of that task runs at once on sonnet, and the `sleep` stub is never called;
  - the limit line holds `model: 'haiku'`;
  - the log holds `<checkpoint> limit haiku: next model sonnet`;
  - the task's level in the run state is 0 after the move, read from the run state itself, so the build is not counted as a step up;
  - the evidence of the checkpoint, once it is committed, names `<task> sonnet/high` in `Levels`.
- **"limit run seat"**: a limited session with `limitModel` absent writes a limit line without `model`, as today.
- **"limit run reviewer"**: with one seat and `models.reviewer` `[['r1','low'],['r2','high']]`, the review session on r1 answers `limited, limitModel: true`. The review then runs at once on r2, and the evidence of the checkpoint names `reviewer r2/high`.
- **"limit run replan"**: with one seat and `models.lead` `[['l1','low'],['l2','high']]`, the re-plan session on l1 answers `limited, limitModel: true`. The re-plan session runs at once on l2. A second case lets l1 answer `limited` with `limitModel` absent and `resetAt` 5 s ahead, with a `sleep` stub that adds the time to the clock: the re-plan sleeps once and then runs l1 again.

### t3

- `src/intake.ts` `runSession`: the list is `modelsOf(config, 'intake')`, and it picks with `pickModel(..., list, 0)`. The abort-aware wait stays. The session line names the model that ran, and the limit line comes from `limitLine`.
- `src/planreview.ts`:
  - `session(o, as, prompt, pairs: [string, string][], from: number): Promise<{ r: SessionResult; level: number }>`. It picks with `pickModel(..., pairs, from)`, runs `pairs[level]` and gives the result with the level that ran. The limit line comes from `limitLine`, and a limited session picks again from `from`.
  - `reviewPlan` keeps the pinned line and calls `session` with `modelsOf(o.config, 'reviewer')` and `from` 0.
  - `rewrite` keeps its loop over `planners`, calls `session` with `planners` and its `level`, and goes on with the level after the one that ran, so no pair runs twice in one rewrite.
- `src/cmd/session.ts`: `pickSeat(seats, read(ledger), Date.now(), WINDOW_MS, o.model)`. The limit line comes from `limitLine(seat.name, o.model, result, Date.now())`. There is no next model on the command line, so it does not move.

`test/limit-sites.test.ts`. In every test here the `sleep` stub throws:
- **"limit intake model"**: with intake models `[['a-model','low'],['b-model','low']]` and one seat, a model limit on `a-model` makes the next intake session run at once on `b-model`. Assert the session lines name `a-model` then `b-model`, and the limit line holds `model: 'a-model'`.
- **"limit plan review"**: the plan-review session limited for its model moves at once to the next reviewer pair, and its session line names that pair.
- **"limit plan fix"**: with planners `[['p1','low'],['p2','high']]` and one seat, a review that fails with reasons starts the rewrite. p1 answers `limited, limitModel: true`, and p2 answers with an error. Assert the lead calls are p1 then p2 once, and the review gives what it gives today when no rewrite took.
- **"limit session cli"**: `selfwind session` through its `main`, with `--bin` set to the fake harness in mode `limit-model`, writes a limit line with `model` set to the `--model` it was given. Use the home and cwd setup of `test/session.test.ts`.
- **"limit session other"**: the ledger holds a limit line with `model: 'other'` on the only seat that has not run out. `selfwind session` with `--model mine` and the fake harness in mode `ok` runs on that seat and writes its session line.

### t4

`src/cmd/start.ts`:
- `align(root, planId, d, ledger, from: { level: number; note: string | null; everyTimeout: boolean })` returns `'planned' | 'parked' | { wait: number; from: ... }`.
  - It reads `planners` and `tries` fresh on each call, through the pinned lines, and starts its loop at `from.level` with `note` and `everyTimeout` from `from`. When `from.level` is not below `tries`, it runs no try and parks as after its last try today.
  - When `pickModel` gives a wait, it returns `{ wait: waitUntil, from: { level, note, everyTimeout } }` in place of sleeping.
- `carry` starts with `{ level: 0, note: null, everyTimeout: true }` and loops: while align gives a wait, it does `await d.sleep(Math.max(0, wait - d.now()))`. It then sets `d.config = readCfg(root)` when `opts.config` was undefined, and calls align again with `from`. It keeps the config as given when `opts.config` was set.
- `reviewPlan` and `runPlan` get the `d.config` that holds after the last wait.

`test/start.test.ts`: nothing further in this checkpoint; the role asserts were already changed by t1 in c1.

`test/config-reread.test.ts`:
- **"config reread"**: a temp repo whose `selfwind.config.json` has `models.planner` `[['claude-fable-5-2','xhigh']]`, one seat, and no `config` in the deps. The fake answers fable with `limited, limitModel: true, resetAt: now + 5000`. The `sleep` stub adds the time to the clock and writes the config again with `models.planner` `[['claude-sonnet-5-5','high']]`, `models.reviewer` `[['rev-new','low']]` and `models.builder` `[['b-new','low']]`. The fake answers sonnet with a plan that passes the check, answers the plan review with a pass, records each call, and throws at the first builder call. The test awaits the carry with `assert.rejects`. Assert the calls after the wait are sonnet (lead), then `rev-new` (reviewer), then `b-new` (builder).
- **"config given"**: as above, but the deps give a `config` whose `models.planner` is `[['m-given','high']]`, and the file names `[['m-file','high']]`. The first call on m-given answers `limited` with `limitModel` absent and `resetAt: now + 5000`. After the wait, the next lead call runs on `m-given` and answers questions, so the carry parks.
- **"wait keeps tries"**: one seat, given config, `models.planner` `[['p1','high']]`, so `tries` is 2. Case 1: try 0 answers a plan that fails the check, try 1 answers `limited` (seat-wide, `resetAt: now + 5000`) once and then questions. Assert there are three lead calls in all, the log holds `align level 1` after the wait and no `align level 0` after it, and the prompt of the last call holds `## Last attempt` with the check errors. Case 2: try 0 times out, try 1 answers `limited` (seat-wide) once and then times out. Assert the carry parks with the out-of-time question.
- **"planner role"**: the ledger line of an align session has `role: 'planner'` and the planner's model, and the harness call has role `lead`.

## Checkpoints

```json
[
  {"id":"c1","title":"A model limit blocks only its model, and every role moves to its next model","delivers":"A session limited for one model writes a limit line with that model. Every seat stays free for the other models, and align, the run, the intake and the plan review go at once to the next model in their list. A limit line without a model still blocks the whole seat. Align sessions are recorded with role planner.","use":["node","--test","test/limit-model.test.ts","test/limit-run.test.ts","test/limit-sites.test.ts","test/seats.test.ts","test/adapter.test.ts","test/ledger.test.ts","test/lead-limits.test.ts","test/align.test.ts","test/start.test.ts","test/run.test.ts","test/replan.test.ts","test/intake.test.ts","test/planreview.test.ts","test/session.test.ts"],"status":"done","commit":"9587c0eae3665bee104fcf36e18f79e06597b756","evidence":"2026-12-03T14:49:14.091Z: 17 of 17 criteria proved. Tokens 16917218, wall clock 13510 s, human touches 1. Levels: t1 haiku/high, t2 haiku/low, t3 haiku/low, reviewer sonnet/medium."},
  {"id":"c2","title":"A waiting planner reads the config again","delivers":"A planner that waits for a seat reads selfwind.config.json again before its next try, so a change to models.planner reaches it without a new process.","use":["node","--test","test/config-reread.test.ts","test/start.test.ts","test/lead-limits.test.ts","test/align.test.ts","test/limit-model.test.ts"],"status":"done","commit":"97226b43f7872670c08c5ca0e71fc2f887915662","evidence":"2026-12-03T15:06:37.957Z: 3 of 3 criteria proved. Tokens 3357407, wall clock 12440 s, human touches 1. Levels: t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

- c1: t1 runs first. t2 and t3 wait for it and then run side by side, because they share no file. t1 owns `test/start.test.ts` for the role change, so no other task in c1 touches it.
- c2: t4 runs alone. It changes `src/cmd/start.ts` again, after c1 has committed it.
- Every limit line from before this plan has no `model`, so it stays seat-wide. The lines of 2026-12-02 have run out anyway.
- No step needs a human.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"When the harness answers limited for the planner's first model only, align runs that model on the other seat and then at once on the next planner model, with no wait, and no limit line blocks a seat for other models.","test":["node","--test","--test-name-pattern","limit model planner","test/limit-model.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Count a limit line that names a model as a limit of the seat for every model.","find":"return e.model === undefined || (model !== undefined && e.model === model);","replace":"return e.model === undefined || model !== undefined || e.model === model;"},"status":"passed","evidence":"2026-12-03T14:23:42.627Z test 356 ms, changed run exit 1"},
  {"id":"align-planner-role","task":"t1","claim":"The ledger line of an align session has the role planner, and the harness call keeps the role lead.","test":["node","--test","--test-name-pattern","limit model role","test/limit-model.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Write the align session line with the role lead.","find":"role: 'planner'","replace":"role: 'lead'"},"status":"passed","evidence":"2026-12-03T14:45:07.285Z test 362 ms, changed run exit 1"},
  {"id":"limit-scope","task":"t1","claim":"The adapter calls a limit the model's from a rejected seven_day_<model> event, from a limit message that names a model, or from a reading with room, and calls it the seat's otherwise.","test":["node","--test","--test-name-pattern","limit scope","test/limit-model.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Make modelLimit return false whatever the result text says.","find":"export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean {","replace":"export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean { return false;"},"status":"passed","evidence":"2026-12-03T14:23:42.956Z test 160 ms, changed run exit 1"},
  {"id":"limit-interpret","task":"t1","claim":"A limited session that the harness reports as a model limit, in a result, in its last limit event or in plain text, ends with limitModel true, and every other session ends without it.","test":["node","--test","--test-name-pattern","limit interpret","test/limit-model.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Set limitModel to false in the branch of interpret that has a result.","find":"const limitModel = limited ? modelLimit(result ?? tail, seen.event, limits, now) : false;","replace":"const limitModel = false;"},"status":"passed","evidence":"2026-12-03T14:23:43.692Z test 488 ms, changed run exit 1"},
  {"id":"limit-ledger","task":"t1","claim":"The ledger refuses a limit line whose model is not a non-empty string and accepts one without a model.","test":["node","--test","--test-name-pattern","limit ledger","test/limit-model.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Accept a limit line whatever its model holds.","find":"(typeof model !== 'string' || model === '')","replace":"false"},"status":"passed","evidence":"2026-12-03T14:23:44.064Z test 196 ms, changed run exit 1"},
  {"id":"pick-model","task":"t1","claim":"pickModel skips a model that is limited on every seat and gives the next level with a free seat.","test":["node","--test","--test-name-pattern","pick model","test/limit-model.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Give the wait of the first level without trying the levels after it.","find":"    waitUntil = Math.min(waitUntil, picked.waitUntil);","replace":"    return { waitUntil: picked.waitUntil };"},"status":"passed","evidence":"2026-12-03T14:23:44.408Z test 180 ms, changed run exit 1"},
  {"id":"seat-wide-limit","task":"t1","claim":"A limit line without a model blocks the seat for every model.","test":["node","--test","--test-name-pattern","seat-wide limit","test/limit-model.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Skip a limit line without a model when a model is asked for.","find":"return e.model === undefined || (model !== undefined && e.model === model);","replace":"return e.model === undefined ? model === undefined : (model !== undefined && e.model === model);"},"status":"passed","evidence":"2026-12-03T14:23:44.744Z test 179 ms, changed run exit 1"},
  {"id":"model-line-only","task":"t1","claim":"A limit line with a model blocks the seat only for that model, never for a caller without a model.","test":["node","--test","--test-name-pattern","model line only","test/limit-model.test.ts"],"mutation":{"file":"src/seats.ts","intent":"Count a limit line with a model when the caller gives no model.","find":"return e.model === undefined || (model !== undefined && e.model === model);","replace":"return e.model === undefined || model === undefined || e.model === model;"},"status":"passed","evidence":"2026-12-03T14:23:45.053Z test 153 ms, changed run exit 1"},
  {"id":"run-limit-move","task":"t2","claim":"A build limited for its model runs again at once on the next builder model, with no wait, and the task keeps its level of 0 in the run state.","test":["node","--test","--test-name-pattern","limit run builder","test/limit-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Set the task's level in the run state to the level of the builder that ran.","find":"const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number];","replace":"const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number]; task.level = l.level;"},"status":"passed","evidence":"2026-12-03T14:45:12.511Z test 1498 ms, changed run exit 1"},
  {"id":"run-limit-seat","task":"t2","claim":"A limited session that the adapter does not call a model limit writes a limit line without a model.","test":["node","--test","--test-name-pattern","limit run seat","test/limit-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Write the model into every limit line of the run.","find":"if (r.limited) append(ledger, limitLine(seat.name, model, r, now()));","replace":"if (r.limited) append(ledger, { ...limitLine(seat.name, model, r, now()), model });"},"status":"passed","evidence":"2026-12-03T14:23:50.161Z test 1526 ms, changed run exit 1"},
  {"id":"run-limit-reviewer","task":"t2","claim":"A checkpoint review limited for its model runs at once on the next reviewer model, and the evidence names that model.","test":["node","--test","--test-name-pattern","limit run reviewer","test/limit-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Set reviewLevel to the level the review asked for instead of the level that ran.","find":"reviewLevel = picked.level;","replace":"reviewLevel = level;"},"status":"passed","evidence":"2026-12-03T14:23:53.936Z test 1482 ms, changed run exit 1"},
  {"id":"run-limit-replan","task":"t2","claim":"A re-plan session limited for its model runs at once on the next lead model, and a seat-wide limit still makes it wait.","test":["node","--test","--test-name-pattern","limit run replan","test/limit-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Run the lead pair of the re-plan's own level instead of the level the pick gave.","find":"const [model, effort] = leads[picked.level];","replace":"const [model, effort] = leads[level];"},"status":"passed","evidence":"2026-12-03T14:25:57.458Z test 3438 ms, changed run exit timeout"},
  {"id":"intake-limit-move","task":"t3","claim":"An intake session limited for its model runs again at once on the next intake model.","test":["node","--test","--test-name-pattern","limit intake model","test/limit-sites.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Pick the intake seat for the first intake model only.","find":"let picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models, 0);","replace":"let picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models.slice(0, 1), 0);"},"status":"passed","evidence":"2026-12-03T14:25:57.801Z test 176 ms, changed run exit 1"},
  {"id":"planreview-limit-move","task":"t3","claim":"A plan-review session limited for its model runs again at once on the next reviewer model.","test":["node","--test","--test-name-pattern","limit plan review","test/limit-sites.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Pick the seat of a plan-review session for its given model only.","find":"let picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, pairs, from);","replace":"let picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, pairs.slice(from, from + 1), from);"},"status":"passed","evidence":"2026-12-03T14:25:58.535Z test 367 ms, changed run exit 1"},
  {"id":"planfix-limit-move","task":"t3","claim":"A plan fix that moved past a limited planner model does not run the next planner model a second time.","test":["node","--test","--test-name-pattern","limit plan fix","test/limit-sites.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Go on in rewrite from the level after the one it asked for instead of the one that ran.","find":"level = ran.level + 1;","replace":"level = level + 1;"},"status":"passed","evidence":"2026-12-03T14:25:59.290Z test 378 ms, changed run exit 1"},
  {"id":"session-limit-model","task":"t3","claim":"selfwind session with a fake harness that hits an Opus limit writes a limit line that names the model it ran.","test":["node","--test","--test-name-pattern","limit session cli","test/limit-sites.test.ts"],"mutation":{"file":"src/cmd/session.ts","intent":"Write the limit line without the model of the session.","find":"limitLine(seat.name, o.model, result, Date.now())","replace":"limitLine(seat.name, o.model, { ...result, limitModel: false }, Date.now())"},"status":"passed","evidence":"2026-12-03T14:25:59.902Z test 316 ms, changed run exit 1"},
  {"id":"session-other-model","task":"t3","claim":"selfwind session runs on a seat that is limited only for another model.","test":["node","--test","--test-name-pattern","limit session other","test/limit-sites.test.ts"],"mutation":{"file":"src/cmd/session.ts","intent":"Pick the seat of selfwind session without its model.","find":"const picked = pickSeat(seats, read(ledger), Date.now(), WINDOW_MS, o.model);","replace":"const picked = pickSeat(seats, read(ledger), Date.now(), WINDOW_MS);"},"status":"passed","evidence":"2026-12-03T14:26:00.693Z test 364 ms, changed run exit 1"},
  {"id":"config-reread","task":"t4","claim":"A planner that waits for a seat reads selfwind.config.json again, and its next try, the plan review and the build run on the models the new config names.","test":["node","--test","--test-name-pattern","config reread","test/config-reread.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Keep the config read at the start of the carry after a wait.","find":"if (opts.config === undefined) d.config = readCfg(root);","replace":"if (false) d.config = readCfg(root);"},"status":"passed","evidence":"2026-12-03T15:05:02.001Z test 722 ms, changed run exit 1"},
  {"id":"config-given","task":"t4","claim":"A carry that was given a config keeps it after a wait and does not read the file.","test":["node","--test","--test-name-pattern","config given","test/config-reread.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Read the config file again after a wait even when the carry was given a config.","find":"if (opts.config === undefined) d.config = readCfg(root);","replace":"d.config = readCfg(root);"},"status":"passed","evidence":"2026-12-03T15:05:02.729Z test 364 ms, changed run exit 1"},
  {"id":"wait-keeps-tries","task":"t4","claim":"A wait between align tries keeps the try level, the note of the last attempt and whether every try timed out.","test":["node","--test","--test-name-pattern","wait keeps tries","test/config-reread.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Start the align loop at level 0 after a wait instead of at from.level.","find":"for (let level = from.level; level < tries; level++) {","replace":"for (let level = 0; level < tries; level++) {"},"status":"passed","evidence":"2026-12-03T15:05:03.944Z test 863 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks that every pinned line under Read first is still in its file, text for text.
- The reviewer checks that a limit line without `model` blocks the seat for every model at all five places.
- The reviewer checks that a move on a limit never changes a task's level, the planner's try count or `st.replans`.
- The reviewer checks that the align session line has role `planner` and the harness call has role `lead`.
- Skipped, on purpose:
  - `runPlan` still reads its config once at its start, so a change during a build reaches it only at the next carry.
  - `selfwind seats` and the board's seats panel show only seat-wide limits.
  - The plan fix in `src/planreview.ts` keeps the ledger role `lead`.
- Hand over: plan 0033 and any plan that waits on a Fable limit move on to the next planner model, or to the model a changed config names, without a new queue process. Issue #76 can close after c2 ships.
