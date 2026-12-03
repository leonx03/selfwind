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
   3. When neither decides: the reading of the same session. At least one window reads, and every window that reads has `used < 1` and has not reset: the login has room, so the wall is the model's. This is what happened on 2026-12-02 (1 % and 71 %).
   4. Otherwise it is a seat limit, as today.
2. **A move on a limit is its own move, not a step up.** Rule 6 keeps a failed proof as the only reason to step up. A move on a limit changes the model of that one session only. The task's level, the planner's try count and the reviewer's level stay as they are, and the next session starts again from the role's own model. When the role has no next model with a free seat, it waits until the first limit among its own model and the models after it ends, as today.
3. **The role of align.** align writes `role: 'planner'` to the ledger, because it runs on `models.planner` (rule 6 names the planner role). The harness role stays `lead`, because the prompt is the lead skill with read-only tools. Intake keeps `intake`, and the plan fix keeps `lead`.
4. **What is read again.** The whole config, through the existing `readConfig`. It is one small file, and reading only the models part would need new code. The config is read again only when the carry was not given a config (the queue and the daemon never give one, tests do).

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- `src/seats.ts`: `SeatEvent`, `seatUse`, `pickSeat`.
- `src/adapters/claude-code.ts`: `SessionResult`, `sift`, `interpret`, `limitsOf`, `LIMIT`.
- `src/ledger.ts`: `Limit`, `SCHEMA`, `valid`.
- `src/cmd/start.ts`: `align`, `carry`, `resolveDeps`.
- `src/run.ts`: `pick`, `record`, `startTasks`, `reviewStep`, `replan`.
- `src/intake.ts`: `runSession`. `src/planreview.ts`: `session`, `rewrite`, `reviewPlan`. `src/cmd/session.ts`: `main`.
- `src/config.ts`: `modelsOf`, `readConfig`.
- Test patterns: `test/start.test.ts` (temp repo, `harness`, `depsOf`, the tests named "a limited lead ..."), `test/run.test.ts`, `test/intake.test.ts`, `test/planreview.test.ts`, `test/session.test.ts`, `test/fixtures/fake-harness.ts`.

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
  {"id": "t1", "checkpoint": "c1", "title": "Model limits in the adapter, the ledger and the seat picker; align moves to the next planner model", "owns": ["src/adapters/claude-code.ts", "src/seats.ts", "src/ledger.ts", "src/cmd/start.ts", "test/limit-model.test.ts"], "waits": [], "why": ""},
  {"id": "t2", "checkpoint": "c1", "title": "The run picks seats per model and moves to the next model on a limit", "owns": ["src/run.ts", "test/limit-run.test.ts"], "waits": ["t1"], "why": "It calls pickModel and limitLine from src/seats.ts and reads limitModel of SessionResult, which t1 adds."},
  {"id": "t3", "checkpoint": "c1", "title": "Intake, plan review and selfwind session write model limits and move on", "owns": ["src/intake.ts", "src/planreview.ts", "src/cmd/session.ts", "test/fixtures/fake-harness.ts", "test/limit-sites.test.ts"], "waits": ["t1"], "why": "It calls pickModel, pickSeat with a model and limitLine from src/seats.ts, which t1 adds."},
  {"id": "t4", "checkpoint": "c2", "title": "A waiting planner reads the config again, and align records the role planner", "owns": ["src/cmd/start.ts", "test/start.test.ts", "test/config-reread.test.ts"], "waits": [], "why": ""}
]
```

### t1

`src/adapters/claude-code.ts`:
- `SessionResult` gets `limitModel?: boolean`. It is `true` only when `limited` is true and the limit is the model's. Otherwise it is `false` or absent.
- `sift` also keeps the last record whose `type` is `rate_limit_event`, as `event: Record<string, unknown> | null`, next to `limits`.
- `export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean` applies the four steps of decision 1, in that order. `text` is the text `resetAt` is read from: `result ?? tail` in the branch with a result, and `plain` in the branch without one. For an event that is not a record, or a `rejected` status with another `rateLimitType`, step 1 does not decide.
- `interpret` sets `limitModel: limited ? modelLimit(...) : false` in both branches. `failed()` sets `limitModel: false`.

`src/ledger.ts`: `Limit` gets `model?: string`. `valid` refuses a `limit` line whose `model` is there and is not a non-empty string. A line without `model` stays valid.

`src/seats.ts`:
- `SeatEvent` gets `model?: string`.
- `seatUse(seats, events, now, windowMs, model?: string)`. A limit line without `model` counts for every model. A limit line with `model` counts only when `model` is given and is equal to it. Every caller without a model keeps its result, except that model limit lines no longer show in it.
- `pickSeat(seats, events, now, windowMs, model?: string)` passes `model` to `seatUse`. Nothing else changes, and the seat order stays.
- `export function pickModel(seats, events, now, windowMs, models: [string, string][], from: number): { seat: Seat; level: number } | { waitUntil: number }`. It tries `level = from .. models.length - 1` with `pickSeat(..., models[level][0])` and gives the first seat it finds with its level. When no level has a seat, it gives the smallest `waitUntil`. It throws when `models` is empty or `from` is outside `0 .. models.length - 1`.
- `export function limitLine(seat: string, model: string, r: { limitModel?: boolean; resetAt: number | null }, now: number)` gives `{ kind: 'limit', at: now, seat, until: r.resetAt ?? now + 3600000 }`, plus `model` when `r.limitModel === true`.

`src/cmd/start.ts` `align`:
- For a try at `level`, its own index is `i = Math.min(level, planners.length - 1)`, which is the pinned line.
- It picks with `pickModel(d.seats, read(ledger), d.now(), d.config.window_ms, planners, i)`. On a wait it sleeps and picks again, as today. With a seat and level `j`, it runs `planners[j]`.
- When `j !== i`, it logs `align limit <planners[i][0]>: next model <planners[j][0]>`.
- After a limited session it appends `limitLine(seat.name, model, r, d.now())`. A limited session does not use up a try, as today.

`test/limit-model.test.ts`:
- **"limit model planner"**: the reproduce test. A temp git repo with a goal file, as in `test/start.test.ts`. Config `models.planner` is `[['claude-fable-5-2','xhigh'],['claude-opus-5-5','high']]`, the seats are `a` and `b`, and `now` stays fixed. The `sleep` stub throws, so a wait fails the test at once. A fake Start answers `claude-fable-5-2` with `limited: true, limitModel: true, resetAt: null`, and answers `claude-opus-5-5` with a questions reply, so the carry parks. Assert:
  - the lead calls are fable@a, fable@b, opus@a;
  - the result is `parked`;
  - both limit lines hold `model: 'claude-fable-5-2'`;
  - `pickSeat` over the ledger for `claude-opus-5-5` gives a seat.
- **"limit scope"**: `modelLimit` cases:
  - a rejected `seven_day_opus` event gives true;
  - a rejected `five_hour` event gives false;
  - "You've hit your Fable limit · resets 3:45pm" gives true;
  - "You've hit your session limit" with a full `five_hour` window gives false;
  - "You've hit your limit" with windows at 0.01 and 0.71 gives true;
  - "You've hit your limit" with no reading gives false.
- **"pick model"**: `pickModel` skips a level whose model is limited on every seat and gives the next level. It gives the smallest wait when every level is limited.
- **"seat-wide limit"**: a limit line without `model` blocks the seat in `pickSeat` for any model and with no model.

### t2

`src/run.ts`:
- `pick` becomes `pick(models: [string, string][], from: number)`. It calls `pickModel` over `[...read(ledger), ...pending]` and gives `{ seat, level } | { waitUntil }`. It pushes the pending line on a seat, as today.
- `startTasks`: each task picks with `(builders, t.level)` and launches with `builders[got.level]`. `task.level` does not change.
- `reviewStep`: picks with `(reviewers, level)`, runs `reviewers[got.level]` and sets `reviewLevel = got.level`, so the evidence names the model that ran.
- `replan`: picks with `(leads, level)`. On a wait it sleeps and goes on, as today. It runs `leads[got.level]`.
- When a pick moves, it logs `<checkpoint> limit <own model>: next model <model>`.
- `record` appends `limitLine(seat.name, model, r, now())` in place of today's limit line.

`test/limit-run.test.ts`, built after the helpers in `test/run.test.ts`:
- **"limit run builder"**: with one seat and `models.builder` `[['haiku','low'],['sonnet','high']]`, the first build session on haiku answers `limited, limitModel: true`. The next build session of that task runs at once on sonnet, the `sleep` stub is never called, and the limit line holds `model: 'haiku'`.
- **"limit run seat"**: a limited session with `limitModel` absent writes a limit line without `model`, as today.

### t3

- `src/intake.ts` `runSession`: the list is `modelsOf(config, 'intake')`, and it picks with `pickModel(..., list, 0)`. The abort-aware wait stays. The session line names the model that ran, and the limit line comes from `limitLine`.
- `src/planreview.ts` `session(o, as, prompt, model, effort, pairs: [string, string][])`. `from` is the index of the first pair in `pairs` that equals `[model, effort]`, and `[[model, effort]]` with `from` 0 is used when there is no such pair. It picks with `pickModel` and runs the pair it gets. `reviewPlan` passes `modelsOf(o.config, 'reviewer')`, and `rewrite` passes `planners`. The limit line comes from `limitLine`.
- `src/cmd/session.ts`: `pickSeat(seats, read(ledger), Date.now(), WINDOW_MS, o.model)`. The limit line comes from `limitLine(seat.name, o.model, result, Date.now())`. There is no next model on the command line, so it does not move.
- `test/fixtures/fake-harness.ts`: a new mode `limit-model` answers like `limit`, with the result text `You've hit your Opus limit · resets 3:45pm`.

`test/limit-sites.test.ts`:
- **"limit intake model"**: with intake models `[['a-model','low'],['b-model','low']]` and one seat, a model limit on `a-model` makes the next intake session run at once on `b-model`.
- **"limit plan review"**: the plan-review session limited for its model moves at once to the next reviewer pair.
- **"limit session cli"**: `selfwind session` through its `main`, with `--bin` set to the fake harness in mode `limit-model`, writes a limit line with `model` set to the `--model` it was given. Use the home and cwd setup of `test/session.test.ts`.

### t4

`src/cmd/start.ts`:
- `align(root, planId, d, ledger, from: { level: number; note: string | null; everyTimeout: boolean })` returns `'planned' | 'parked' | { wait: number; from: ... }`.
  - It reads `planners` and `tries` fresh on each call, through the pinned lines, and starts its loop at `from.level`.
  - When `pickModel` gives a wait, it returns `{ wait: waitUntil, from: { level, note, everyTimeout } }` in place of sleeping.
- `carry` loops: while align gives a wait, it does `await d.sleep(Math.max(0, wait - d.now()))`. It then sets `d.config = readCfg(root)` when `opts.config` was undefined, and calls align again with `from`. It keeps the config as given when `opts.config` was set.
- `reviewPlan` and `runPlan` get the `d.config` that holds after the last wait.
- The align session line has `role: 'planner'`. The harness role stays `'lead'`.

`test/start.test.ts`: the asserts that look for the align session line with `e.role === 'lead'` (now near lines 234, 240, 434, 505 and 1302) look for `'planner'`. Nothing else changes.

`test/config-reread.test.ts`:
- **"config reread"**: a temp repo whose `selfwind.config.json` has `models.planner` `[['claude-fable-5-2','xhigh']]`, one seat, and no `config` in the deps. The fake answers fable with `limited, limitModel: true, resetAt: now + 5000`. The `sleep` stub adds the time to the clock and writes the config again with `models.planner` `[['claude-sonnet-5-5','high']]`. The next lead call runs on `claude-sonnet-5-5`; let it answer with questions so the carry parks.
- **"planner role"**: the ledger line of an align session has `role: 'planner'` and the planner's model.

## Checkpoints

```json
[
  {"id": "c1", "title": "A model limit blocks only its model, and every role moves to its next model", "delivers": "A session limited for one model writes a limit line with that model. Every seat stays free for the other models, and align, the run, the intake and the plan review go at once to the next model in their list. A limit line without a model still blocks the whole seat.", "use": ["node", "--test", "test/limit-model.test.ts", "test/limit-run.test.ts", "test/limit-sites.test.ts"], "status": "open", "commit": null, "evidence": null},
  {"id": "c2", "title": "A waiting planner reads the config again", "delivers": "A planner that waits for a seat reads selfwind.config.json again before its next try, so a change to models.planner reaches it without a new process. The ledger names align sessions as role planner.", "use": ["node", "--test", "test/config-reread.test.ts", "test/start.test.ts"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

- c1: t1 runs first. t2 and t3 wait for it and then run side by side, because they share no file.
- c2: t4 runs alone. It changes `src/cmd/start.ts` again, after c1 has committed it.
- Every limit line from before this plan has no `model`, so it stays seat-wide. The lines of 2026-12-02 have run out anyway.
- No step needs a human.

## The proof

```json
[
  {"id": "reproduce", "task": "t1", "claim": "When the harness answers limited for the planner's first model only, align runs that model on the other seat and then at once on the next planner model, with no wait, and no limit line blocks a seat for other models.", "test": ["node", "--test", "--test-name-pattern", "limit model planner", "test/limit-model.test.ts"], "mutation": {"file": "src/seats.ts", "intent": "Count a limit line that names a model as a limit of the seat for every model.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "limit-scope", "task": "t1", "claim": "The adapter calls a limit the model's from a rejected seven_day_<model> event, from a limit message that names a model, or from a reading with room, and calls it the seat's otherwise.", "test": ["node", "--test", "--test-name-pattern", "limit scope", "test/limit-model.test.ts"], "mutation": {"file": "src/adapters/claude-code.ts", "intent": "Make modelLimit return false whatever the result text says.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "pick-model", "task": "t1", "claim": "pickModel skips a model that is limited on every seat and gives the next level with a free seat.", "test": ["node", "--test", "--test-name-pattern", "pick model", "test/limit-model.test.ts"], "mutation": {"file": "src/seats.ts", "intent": "Give the wait of the first level without trying the levels after it.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "seat-wide-limit", "task": "t1", "claim": "A limit line without a model blocks the seat for every model.", "test": ["node", "--test", "--test-name-pattern", "seat-wide limit", "test/limit-model.test.ts"], "mutation": {"file": "src/seats.ts", "intent": "Skip a limit line without a model when a model is asked for.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-limit-move", "task": "t2", "claim": "A build limited for its model runs again at once on the next builder model, with no wait, and its task keeps its level.", "test": ["node", "--test", "--test-name-pattern", "limit run builder", "test/limit-run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Pick the seat of a task for its own builder model only, without the models after it.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-limit-seat", "task": "t2", "claim": "A limited session that the adapter does not call a model limit writes a limit line without a model.", "test": ["node", "--test", "--test-name-pattern", "limit run seat", "test/limit-run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Write the model into every limit line of the run.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "intake-limit-move", "task": "t3", "claim": "An intake session limited for its model runs again at once on the next intake model.", "test": ["node", "--test", "--test-name-pattern", "limit intake model", "test/limit-sites.test.ts"], "mutation": {"file": "src/intake.ts", "intent": "Pick the intake seat for the first intake model only.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "planreview-limit-move", "task": "t3", "claim": "A plan-review session limited for its model runs again at once on the next reviewer model.", "test": ["node", "--test", "--test-name-pattern", "limit plan review", "test/limit-sites.test.ts"], "mutation": {"file": "src/planreview.ts", "intent": "Pick the seat of a plan-review session for its given model only.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "session-limit-model", "task": "t3", "claim": "selfwind session with a fake harness that hits an Opus limit writes a limit line that names the model it ran.", "test": ["node", "--test", "--test-name-pattern", "limit session cli", "test/limit-sites.test.ts"], "mutation": {"file": "src/cmd/session.ts", "intent": "Write the limit line without the model of the session.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "config-reread", "task": "t4", "claim": "A planner that waits for a seat reads selfwind.config.json again and runs its next try on the model the new config names.", "test": ["node", "--test", "--test-name-pattern", "config reread", "test/config-reread.test.ts"], "mutation": {"file": "src/cmd/start.ts", "intent": "Keep the config read at the start of the carry after a wait.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "planner-role", "task": "t4", "claim": "The ledger line of an align session has the role planner.", "test": ["node", "--test", "--test-name-pattern", "planner role", "test/config-reread.test.ts"], "mutation": {"file": "src/cmd/start.ts", "intent": "Write the align session line with the role lead.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
]
```

## Review and hand over

- The reviewer checks that every pinned line under Read first is still in its file, text for text.
- The reviewer checks that a limit line without `model` blocks the seat for every model at all five places.
- The reviewer checks that a move on a limit never changes a task's level, the planner's try count or `st.replans`.
- Skipped, on purpose:
  - `runPlan` still reads its config once at its start, so a change during a build reaches it only at the next carry.
  - `selfwind seats` and the board's seats panel show only seat-wide limits.
  - The plan fix in `src/planreview.ts` keeps the ledger role `lead`.
- Hand over: plan 0033 and any plan that waits on a Fable limit move on to the next planner model, or to the model a changed config names, without a new queue process. Issue #76 can close after c2 ships.
