# Give a small plan a short route

## Goal

Small plans should take a shorter, cheaper path to a ship. Today every plan gets a plan review and maybe a plan fix, and its builders start on the first builder pair. On plans 0040 to 0067, a plan of one or two tasks spent a median of 3.7 minutes on those two steps and 4.9 minutes on a second build round. The plan review also did not lower the share of first reviews that fail. After a plan passes its check, Selfwind sets its route by a fixed rule with no model call. A plan of at most two tasks takes the short route and every other plan takes the normal route. Selfwind writes a route line to the ledger with the plan, the route and the number of tasks. A short-route plan gets no plan review and no plan fix. Instead, Selfwind runs the use command of each open checkpoint once on the plan branch, with a deadline of one minute. A use command still running at that deadline sends the plan back to the planner with that fact, before any builder starts. The builders of a short-route plan start on the second pair of the builder list, or on its only pair, so its first review runs on the second pair of the reviewer list. When a step of a short-route checkpoint fails, the plan goes on as a normal plan, the ladder climbs as today, and the ledger gets a route line `short to normal`. The proof is the same on both routes. It works when four things hold:
- A plan of one or two tasks ships with no plan-reviewer session and no plan fix, and its first builder runs on the second builder pair.
- A plan of three or more tasks runs as today.
- A short-route plan whose first review fails climbs on as a normal plan, with a route line that says so.
- A short-route plan whose use command never ends goes back to the planner before any builder starts.

## Read first

- `src/cmd/start.ts`: `carry` (the line `if (!buildBegun(root, planId)) await reviewPlan(...)`), `align` (its `from.note` reaches the planner as `## Last attempt`), `accept`, the `Deps` interface, and the replies re-plan in `carry` that writes the goal file back with `originalGoal`.
- `src/planreview.ts`: `buildBegun` (true when the branch `selfwind/<plan>` exists or a `park-` question exists) and `reviewPlan`.
- `src/run.ts`: `runPlan`, the checkpoint loop at its end (`initialState`, `nextMove`, `carry`), and `useStep`.
- `src/moves.ts`: `initialState` and `nextMove`. A review runs on `Math.min(cfg.reviewer.length - 1, highest)`, so builders on level 1 give a first review on reviewer level 1 with no change here.
- `src/ledger.ts`: `Entry`, `SCHEMA`, `valid`, `append` (it throws `ledger: entry is not valid` on an entry that `valid` refuses), `read`.
- `src/tree.ts`: `ensureWork` (it makes the plan branch from HEAD), `dropWork` (it removes the worktree, and the branch when HEAD holds it).
- `src/proof.ts`: `run(argv, { cwd, env, timeoutMs })` gives `{ code, timedOut, ms, output }` and kills the process tree at the deadline.
- `src/env.ts`: `cleanEnv`. `src/requeue.ts`: `originalGoal`. `src/config.ts`: `modelsOf` (by default the reviewer list is `ladder.slice(1)`).
- `src/cmd/demo.ts`: the fake demo runs `runPlan` on a throwaway repo with a one-task plan.

### Pinned lines

t3 changes one line that two passed criteria of `plans/0016-plan-review.md` pin:

- `carry-review-first`: find `if (!buildBegun(root, planId)) await reviewPlan(`.
- `carry-review-skipped`: find `if (!buildBegun(root, planId)) await`.

t3 owns `plans/0016-plan-review.md` and adds both to its `## Replaced` section. The criteria below pin lines that stay word for word. No task changes them:

- `plans/0001-the-loop.md`: in `src/run.ts`, `const cp = plan.checkpoints.find((c) => c.status === 'open');`. In `src/moves.ts`, `level: t.level + 1 })) };`, `if (state.replans === 0) return` and `tasks: startable.map((t) => ({ id: t.id, level: t.level })),`. In `src/cmd/demo.ts`, `const r = await runPlan({ root: dir, planFile: PLAN, log, ...extra });`.
- `plans/0024-models-per-role.md`: `Math.min(cfg.reviewer.length - 1, highest)` and `const top = cfg.builder.length - 1;` in `src/moves.ts`, and `const builders = modelsOf(config, 'builder');`, `const reviewers = modelsOf(config, 'reviewer');` and `const leads = modelsOf(config, 'lead');` in `src/run.ts`.
- `plans/0005-answer-reaches-the-lead.md` and `plans/0049-reply-on-a-ticket-from-the-board-the.md`: `if (opts.answered !== undefined && !answerUsed) {`, `const waiting = unusedReplies(all);` in `src/run.ts`, and `!buildBegun(root, planId) && unusedReplies(readReplies` in `src/cmd/start.ts`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The route of a plan: the rule, the ledger line, the use check on the plan branch, and the demo","owns":["src/route.ts","src/ledger.ts","src/cmd/demo.ts","test/route.test.ts","test/demo.test.ts"],"waits":[],"why":"","rules":[{"rule":"A plan of one or two tasks takes the short route and a plan of three or more tasks takes the normal route, by its number of tasks alone.","test":"route rule: a plan of one or two tasks takes the short route and a plan of three tasks the normal route"},{"rule":"Setting the route appends one route line to the ledger with the plan, the route and the number of tasks, and read gives that line back.","test":"route line: setting the route appends one route line with the plan, the route and the number of tasks"},{"rule":"The ledger refuses a route line whose route is not short, normal or short to normal.","test":"route line refused: the ledger refuses a route line whose route is not short, normal or short to normal"},{"rule":"Setting the route of a plan whose file does not read throws and appends no route line.","test":"route refuses: setting the route of a plan whose file does not read throws and appends no route line"},{"rule":"The newest route line of a plan decides its current route, and a line short to normal or no line at all reads as the normal route.","test":"route current: the newest route line of a plan decides, and short to normal or no line reads as normal"},{"rule":"On the short route a use command still running at the deadline gives the hang fact with its checkpoint, the deadline in seconds and the command, logs use check <plan>: <checkpoint> still running after <s> s, and leaves no plan branch.","test":"use check hang: a use command still running at the deadline gives the hang fact and its log line and leaves no plan branch"},{"rule":"The use check stops at the first use command still running at the deadline, so the use command of a later open checkpoint does not run.","test":"use check stops: after a use command that hangs, the use command of a later open checkpoint does not run"},{"rule":"On the short route a use command that ends within the deadline passes the use check whatever its exit code, and the plan branch stays.","test":"use check ends: a use command that ends, even with a failing exit code, passes and leaves the plan branch"},{"rule":"On the normal route no use command runs and no plan branch is made.","test":"use check normal: a plan of three tasks runs no use command and gets no plan branch"},{"rule":"The fake demo sets the route of its one-task plan before its first move and prints its route line and the end of its use check.","test":"demo route: the fake demo prints the short route of its one-task plan and the end of its use check before its first move"}]},
  {"id":"t2","checkpoint":"c1","title":"The build of a short-route plan starts on the second builder pair and turns normal on a failed step","owns":["src/run.ts","src/moves.ts","test/run.test.ts"],"waits":["t1"],"why":"runPlan reads the route with currentRoute from src/route.ts and appends a route line, which the ledger accepts only after t1.","rules":[{"rule":"While the newest route line of the plan says short, the builders of a checkpoint start on the second builder pair, the first review runs on the second reviewer pair, and the run logs short route <checkpoint>: builders start on level 1.","test":"short route start: a short-route plan starts its builders on the second builder pair and its first review on the second reviewer pair"},{"rule":"With a builder list of one pair, the builders of a short-route plan start on that pair.","test":"short route one pair: with one builder pair a short-route plan starts its builders on that pair"},{"rule":"When a step of a short-route checkpoint fails, the run appends one route line short to normal with the number of tasks of the plan, logs route <plan>: short to normal at <checkpoint>, and the ladder climbs from where the builders stand as today.","test":"short route fail: a short-route checkpoint whose first review fails writes a route line short to normal with the number of tasks, logs it, and its builders climb to the third pair"},{"rule":"After a route line short to normal, the next checkpoint of the plan starts its builders on the first pair.","test":"short route later checkpoint: after short to normal the next checkpoint starts its builders on the first pair"},{"rule":"A plan whose newest route line says normal, or that has no route line, starts its builders on the first pair as today.","test":"normal route start: a plan whose newest route line says normal, or with no route line, starts its builders on the first pair"}]},
  {"id":"t3","checkpoint":"c1","title":"carry routes a new plan: no plan review on the short route, and a hanging use command goes back to the planner","owns":["src/cmd/start.ts","plans/0016-plan-review.md","test/start.test.ts","test/config-reread.test.ts","test/limit-model.test.ts","test/action-question.test.ts","test/action-found.test.ts"],"waits":["t1","t2"],"why":"carry calls setRoute from src/route.ts (t1), and its tests check the builder pair that runPlan picks on the short route (t2).","rules":[{"rule":"A plan of one task ships with no plan-reviewer session and no plan fix in the ledger, a route line short with 1 task, and its first builder on the second builder pair.","test":"short route carry: a plan of one task ships with a route line short with 1 task, no plan-reviewer session and no plan fix, its first builder on the second builder pair"},{"rule":"A plan of three tasks gets a route line normal and is read by the plan review before its first builder, which runs on the first builder pair.","test":"normal route carry: a plan of three tasks is read by the plan review before its first builder, which runs on the first builder pair"},{"rule":"A short-route plan whose first review fails ships as a normal plan, and the ledger holds the route lines short and then short to normal for it.","test":"short route climbs: a short-route plan whose first review fails ships as a normal plan, with route lines short and short to normal"},{"rule":"A short-route plan whose use command never ends logs replan <plan>: use command still running and goes back to the planner with the hang fact in its prompt before any builder starts.","test":"use hang carry: a short-route plan whose use command never ends logs the replan and goes back to the planner with that fact before any builder starts"},{"rule":"When the new plan of a goal that went back for a hanging use command hangs again in the same carry, the goal parks with the question use-hangs and no builder starts.","test":"use hang twice: a new plan whose use command never ends either parks the goal with the question use-hangs and starts no builder"}]}
]
```

### t1

New file `src/route.ts`.

- `export type Route = 'short' | 'normal';`
- `export const SHORT_TASKS = 2;` and `export const USE_CHECK_MS = 60000;`. The minute is fixed, so there is no config key.
- `export function routeOf(plan: Plan): Route`: short when `plan.tasks.length <= SHORT_TASKS`.
- `export function currentRoute(entries: Entry[], planId: string): Route`: it looks at the newest `route` line of `planId`. `'short'` gives short, and `'normal'`, `'short to normal'` or no line give normal.
- `export interface RouteOpts { root: string; planId: string; ledger: string; now: () => number; log: (line: string) => void; useCheckMs?: number }`. The options hold no adapter.
- `export async function setRoute(o: RouteOpts): Promise<{ route: Route; hung: string | null }>` works in these steps:
  1. It reads `plans/<planId>.md` in `root` with `loadPlan`, and throws when the plan does not read, before it appends anything.
  2. It appends `{ kind: 'route', at: o.now(), plan: o.planId, route, tasks: plan.tasks.length }` and logs `route <planId>: <route>, <n> tasks`.
  3. On the normal route it returns `{ route: 'normal', hung: null }` and does nothing else.
  4. On the short route it calls `ensureWork(root, planId)`. Then, for each checkpoint with status `open` in plan order, it runs `run(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: o.useCheckMs ?? USE_CHECK_MS })` from `src/proof.ts`. Only `timedOut` counts: before the build a use command is expected to fail, and an exit code is no fault here.
  5. At the first timed-out command it stops: no later use command runs. It calls `dropWork(root, planId)`, so `buildBegun` is false again. It logs `use check <planId>: <checkpoint> still running after <s> s` and returns the hang fact: `The use command of checkpoint <checkpoint> was still running after <s> s on the plan branch, before any build: <JSON.stringify(cp.use)>. A use command must end on its own; give each checkpoint one that does.` Here `<s>` is the deadline in seconds.
  6. When every use command ends, it logs `use check <planId>: every use command ended` and returns `hung: null`. The plan branch stays, and `runPlan` reuses it through `ensureWork`.

Changes to `src/ledger.ts`:
- Add `export interface RouteLine { kind: 'route'; at: number; plan: string; route: 'short' | 'normal' | 'short to normal'; tasks: number }`.
- Add it to `Entry`, and add `route: { at: 'num', plan: 'str', route: 'str', tasks: 'num' }` to `SCHEMA`.
- `valid` accepts kind `route` only when `route` is one of the three values, so `append` throws on any other.

Changes to `src/cmd/demo.ts`:
- Right before the line `const r = await runPlan({ root: dir, planFile: PLAN, log, ...extra });`, which stays word for word, call `await setRoute({ root: dir, planId: PLAN_ID, ledger: ledgerFile(dir), now: () => Date.now(), log })`.
- The demo's plan is fixed and its use command `node --test test/add.test.ts` ends at once before the build, because its file is not there yet. So the demo has no hang path and does not look at `hung`.
- The new lines do not start with `c1 `, so the existing demo test that collects the `c1` moves still holds.

Tests in the new `test/route.test.ts`:
- Use a temp git repo: `git init`, `user.name`, `user.email`, `core.autocrlf false`, and a `.gitignore` with `.selfwind/`. Commit a plan file under `plans/` that `loadPlan` reads.
- Pass `useCheckMs: 500`. A hanging use command is `[process.execPath, '-e', 'setInterval(() => {}, 1000)']`, and an ending one with a failing code is `[process.execPath, '-e', 'process.exit(3)']`.
- Check for the plan branch with `git rev-parse --verify --quiet refs/heads/selfwind/<id>`.
- `route line refused`: `append` of a route line with route `long` throws, and `read` gives no route line afterwards.
- `route refuses`: `setRoute` on a plan id with no plan file, or with a plan file that `loadPlan` rejects, rejects its promise, and the ledger holds no route line.
- `use check hang`: collect the log lines. Assert that the hang fact holds the checkpoint id, `0.5 s` and `JSON.stringify` of the use command, that a log line `use check <id>: c1 still running after 0.5 s` stands, and that the plan branch is gone.
- `use check stops`: a plan of two tasks in two open checkpoints. The first use command hangs, and the second writes a marker file at an absolute temp path. Assert the hang names `c1` and the marker is not there.
- For the normal case, the use command writes a marker file at an absolute temp path. Assert that the marker is not there.
- Name each test exactly as its rule names it.

In `test/demo.test.ts`, add the `demo route` test. It runs `demo --adapter fake` the way the file's other tests do. It asserts that the lines `route 0001-add: short, 1 tasks` and `use check 0001-add: every use command ended` stand before the first line that starts with `c1 `.

### t2

- In `src/moves.ts`, change the signature to `initialState(tasks, replans = 0, level = 0)`. Every task starts at `level`. `nextMove` is unchanged.
- In `src/run.ts`, at the start of each checkpoint, after `currentCp = cp.id;`, the run works out the route:
  - `let short = currentRoute(read(ledger), planId) === 'short';`
  - `const first = short ? Math.min(1, builders.length - 1) : 0;`
  - When `short`, it logs `short route <cp.id>: builders start on level <first>`.
  - It passes `first` as the third argument of `initialState`.
- In the move loop, right after `nextMove`: when `short` and the move is `step-up`, `re-plan` or `park`, the run does three things:
  1. It appends `{ kind: 'route', at: now(), plan: planId, route: 'short to normal', tasks: <tasks of the whole plan> }`.
  2. It logs `route <planId>: short to normal at <cp.id>`.
  3. It sets `short = false`.

  The move itself runs as today. A later checkpoint reads the newest route line, so it starts on the first pair.
- A builder session that ends limited is no failed step, and `nextMove` already treats it so.
- Tests go in `test/run.test.ts`. Seed the ledger before `runPlan` with `append(ledgerFile(root), { kind: 'route', at: 1, plan: '<planId>', route: 'short', tasks: <tasks of the plan> })`. Use the file's existing fake-start helpers.
  - `short route start` and `short route fail` use a ladder of three pairs, so the reviewer list is pairs 2 and 3.
  - For `short route fail`, use a plan of one task, and the reviewer fails its first verdict and passes the next. Assert the builder models in order (ladder pair 2, then pair 3), the route lines of the plan in order (`short`, then `short to normal` with `tasks: 1`), and the log line `route <planId>: short to normal at c1`.
  - `short route later checkpoint` uses a plan of two tasks in two checkpoints c1 and c2, a ladder of three pairs, and a reviewer that fails its first verdict on c1 and passes every later one. Assert that the first builder of c2 runs on ladder pair 1 and that no line `short route c2:` is logged.
  - `short route one pair` uses `models.builder` with one pair.
  - `normal route start` runs once with a `normal` line and once with no line.
- Name each test exactly as its rule names it.

### t3

In `src/cmd/start.ts`:

- Add `useCheckMs?: number` to `Deps` and pass it on to `setRoute`. It is a seam for the tests, so they need not wait a minute.
- Replace the line `if (!buildBegun(root, planId)) await reviewPlan({...});` with a loop around the align part of `carry` and this step. Each pass:
  1. Runs the align as today. It starts from `{ level: 0, note, everyTimeout: true }`, where `note` is `null` at first.
  2. Calls `askPlanActions` and parks on open questions, as today.
  3. If `!buildBegun(root, planId)`, calls `setRoute({ root, planId, ledger, now: d.now, log: d.log, useCheckMs: opts.useCheckMs })`.
     - With no hang: on the normal route it calls `reviewPlan` exactly as today. On the short route it calls neither `reviewPlan` nor the plan fix. Then the loop ends.
     - With a hang: it writes the goal file back as `${originalGoal(root, planId, <plan text>)}\n`, the same way the replies re-plan does.
       - If this carry already sent the plan back once, it adds the question `{ id: 'use-hangs', question: '<the hang fact> The planner had this fact once and its new plan has the same fault. What should change?', recommendation: 'Give each checkpoint a use command that ends on its own within a minute, for example with a timeout of its own, and answer this question: the planner then tries again.' }` and returns `parkedState`.
       - Otherwise it logs `replan <planId>: use command still running`, sets `note` to the hang fact, and goes round again, so the planner gets the fact under `## Last attempt`.
- Append to the `## Replaced` section at the end of `plans/0016-plan-review.md`:
  - `- carry-review-first, replaced by 0079-give-small-plan-short: A new plan of three or more tasks is read by the plan review before its first builder, and a plan of one or two tasks is not, as normal-route-carry and short-route-carry hold.`
  - `- carry-review-skipped, replaced by 0079-give-small-plan-short: A plan whose build has begun gets no new route, no use check and no plan review, as the test plan review skipped still checks.`

Tests:
- All five new tests go in `test/start.test.ts` and use its helpers `planOne`, `settings`, `harness`, `depsOf`, `inOrder` and `buildOk`. A `planThree` helper gives three tasks t1, t2 and t3 in c1, each with its own `src/<id>.js`, `test/<id>.test.js` and criterion `<id>-run`, so `buildOk` builds each.
- `short route carry` carries `planOne()` with a ladder of three pairs. Assert that the result is shipped, that the ledger holds one route line for the plan with `route: 'short'` and `tasks: 1`, that it holds no `plan-reviewer` session and no plan-fix session, and that the first builder call runs on ladder pair 2.
- `normal route carry` carries `planThree()` with a ladder of three pairs. Assert that the ledger holds one route line for the plan with `route: 'normal'` and `tasks: 3`, that with `inOrder` the `plan-reviewer` session comes before the first builder call, and that the first builder call runs on ladder pair 1.
- `short route climbs` uses a ladder of three pairs, and a reviewer that fails its first verdict and passes the next.
- The hang tests use `useCheckMs: 300` and the use command `[process.execPath, '-e', 'setInterval(() => {}, 1000)']`.
  - In `use hang carry`, the lead replies with the hanging plan first and `planOne()` second. Assert that the log holds `replan <planId>: use command still running`, that the second planner prompt holds `still running` and `c1`, that no builder call comes before it, and that the result is shipped.
  - In `use hang twice`, the second hanging plan must differ from the first, for example in its title line, because `accept` commits the plan text.

Existing tests that carry a plan of one or two tasks now take the short route: one fewer session, no plan-reviewer, the builder on pair 2. Fix them like this:
- Where a test's point is the plan review or the plan fix, as in `plan review first`, `plan review rewrite`, `plan review is no gate` and the plan-fix tests, give its plan three tasks, so it still covers the normal route.
- Elsewhere, change only the expectations that the short route changes: session counts, `plan-reviewer` entries and builder models.
- Remove no assertion of anything else. The same holds in `test/config-reread.test.ts`, `test/limit-model.test.ts`, `test/action-question.test.ts` and `test/action-found.test.ts`.

## Checkpoints

```json
[
  {"id":"c1","title":"A small plan takes the short route","delivers":"After a plan passes its check, Selfwind sets its route by its number of tasks and writes a route line to the ledger. A plan of one or two tasks gets no plan review and no plan fix. Its use commands run once on the plan branch with a one-minute deadline, and a hanging one sends the plan back to the planner, or parks it on a second hang. Its builders start on the second builder pair, and its first review on the second reviewer pair. A failed step turns it into a normal plan, with a route line short to normal. A plan of three or more tasks runs as before. The fake demo shows the short route.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-route-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:180000});fs.rmSync(dir,{recursive:true,force:true});const lines=String(r.stdout).split('\\n').map((l)=>l.trim());const want=['route 0001-add: short, 1 tasks','use check 0001-add: every use command ended','short route c1: builders start on level 1','done 0001-add'];const miss=want.filter((w)=>!lines.includes(w));console.log(lines.filter((l)=>want.includes(l)).join(' | '));if(r.status!==0||miss.length>0){console.error('missing: '+miss.join(', '),r.status,r.stderr);process.exit(1);}"],"status":"done","commit":"a73d45ac8869c5a6eb7d8ca583bf2c2d3f2fdb0b","evidence":"2026-12-05T09:38:40.739Z: 7 of 7 criteria proved. Tokens 9461749, wall clock 5448 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 sonnet/high, reviewer opus/high."}
]
```

## How it runs

There is one checkpoint with three tasks, built one after the other:
- t1 writes `src/route.ts`, the ledger's route line, and the demo's call to it.
- t2 makes `runPlan` start a short-route checkpoint on the second builder pair, and turn the plan normal on a failed step.
- t3 makes `carry` set the route of each new plan, skip the plan review on the short route, and send a plan with a hanging use command back to the planner.

Decisions this plan settles:
- **Where the route lives.** In the ledger, as route lines. `runPlan` reads the newest route line of its plan at the start of each checkpoint, so a killed run continues on the same route. A plan built before this change has no route line and runs as a normal plan.
- **What the use check counts.** Only a use command still running at one minute. Before the build a use command is expected to fail, so its exit code is no fault. The minute is a constant, not a config key.
- **A second hang.** A planner that writes a hanging use command again in the same carry parks the goal with the question `use-hangs`, so the line never loops on it.
- **After short to normal.** The failed checkpoint climbs from where its builders stand, and a later checkpoint starts on the first pair, as a normal plan does.
- **A builder list of two pairs.** A short-route plan starts at its top, so a failed step goes straight to the re-plan, as `nextMove` does at the top today. Selfwind's own builder list has five pairs.
- **The demo.** It calls `setRoute` before `runPlan`. That makes `selfwind demo --adapter fake` show the short route through the real entry point. Its fixed use command always ends, so it has no hang path.

The use command runs the real `bin/selfwind.ts demo --adapter fake` in a temp folder that is also its home. It checks four lines: the route line of the one-task demo plan, the end of its use check, the builders starting on level 1, and `done 0001-add`. A real carry needs a seat that no agent holds, so the tests with a fake session prove the carry.

## The proof

```json
[
  {"id":"route-rule","task":"t1","claim":"A plan of one or two tasks takes the short route and a plan of three tasks the normal route.","test":["node","--test","--test-name-pattern","route rule","test/route.test.ts"],"mutation":{"file":"src/route.ts","intent":"Set SHORT_TASKS to 3, so a plan of three tasks takes the short route.","find":"export const SHORT_TASKS = 2;","replace":"export const SHORT_TASKS = 3;"},"status":"passed","evidence":"2026-12-05T09:34:00.103Z test 1348 ms, changed run exit 1"},
  {"id":"use-check-hang","task":"t1","claim":"On the short route a use command still running at the deadline gives a hang fact naming its checkpoint and leaves no plan branch.","test":["node","--test","--test-name-pattern","use check hang","test/route.test.ts"],"mutation":{"file":"src/route.ts","intent":"Treat a use command that timed out as one that ended, so the check gives no hang.","find":"if (!r.timedOut) continue;","replace":"if (r.timedOut) continue;"},"status":"passed","evidence":"2026-12-05T09:34:02.379Z test 1247 ms, changed run exit 1"},
  {"id":"short-start","task":"t2","claim":"A short-route plan starts its builders on the second builder pair and its first review on the second reviewer pair.","test":["node","--test","--test-name-pattern","short route start","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Start the builders of a short-route checkpoint on level 0.","find":"const first = short ? Math.min(1, builders.length - 1) : 0;","replace":"const first = 0;"},"status":"passed","evidence":"2026-12-05T09:34:05.723Z test 1621 ms, changed run exit 1"},
  {"id":"short-to-normal","task":"t2","claim":"A failed step of a short-route checkpoint writes a route line short to normal.","test":["node","--test","--test-name-pattern","short route fail","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the append of the short to normal route line.","find":"append(ledger, { kind: 'route', at: now(), plan: planId, route: 'short to normal', tasks: plan.tasks.length });","replace":"void 0;"},"status":"passed","evidence":"2026-12-05T09:34:10.930Z test 2605 ms, changed run exit 1"},
  {"id":"short-route-carry","task":"t3","claim":"A plan of one task ships with no plan-reviewer session and no plan fix.","test":["node","--test","--test-name-pattern","short route carry","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Call reviewPlan on the short route too.","find":"if (set.route === 'normal') await reviewPlan(","replace":"if (set.route !== 'zzz') await reviewPlan("},"status":"passed","evidence":"2026-12-05T09:34:16.442Z test 2710 ms, changed run exit 1"},
  {"id":"normal-route-carry","task":"t3","claim":"A plan of three tasks is read by the plan review before its first builder.","test":["node","--test","--test-name-pattern","normal route carry","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Skip reviewPlan on the normal route as well.","find":"if (set.route === 'normal') await reviewPlan(","replace":"if (set.route === 'zzz') await reviewPlan("},"status":"passed","evidence":"2026-12-05T09:34:24.771Z test 4162 ms, changed run exit 1"},
  {"id":"use-hang-carry","task":"t3","claim":"A short-route plan whose use command never ends goes back to the planner before any builder starts.","test":["node","--test","--test-name-pattern","use hang carry","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Ignore the hang fact that setRoute gives, so the build starts on the plan as it is.","find":"if (set.hung === null) {","replace":"if (set.hung === null || set.hung !== null) {"},"status":"passed","evidence":"2026-12-05T09:36:28.410Z test 3548 ms, changed run exit timeout"}
]
```

## Review and hand over

- Check that the route is set by the number of tasks alone, with no model call, and that a route line holds the plan, the route and the number of tasks.
- Check that on the short route `carry` calls neither `reviewPlan` nor the plan fix, and that on the normal route it calls `reviewPlan` exactly as before.
- Check that only a use command that timed out sends a plan back, that the plan branch is gone after a hang, and that the planner's prompt holds the hang fact.
- Check that every pinned line listed in Read first is still there word for word, and that `plans/0016-plan-review.md` holds the two new `## Replaced` lines.
- Check that the existing tests changed only where the short route changes what they expect, and that the plan-review tests now use a plan of three tasks instead of losing their assertions.
- Run the full suite. Hand over: one commit per task. The ship message says that a plan of one or two tasks now skips the plan review and starts on the second builder pair.
