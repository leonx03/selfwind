# Check the short route on a sample

## Goal

Find out whether the fast reviewer of the short route is right or only mild. Plan 0079 starts the builders and the reviewer of a short-route plan one step up. On plans 0040 to 0067 that reviewer passed 21 of 32 checkpoints in a median of 10 seconds. The first pair passed 9 of 37 in 85 seconds. After a short-route plan ships, Selfwind grades again each checkpoint whose passing review ran on the short route. It uses one review session on the last pair of the reviewer list. That session gets the brief and the diff the first reviewer saw, rebuilt from git. The regrade only observes. It does not stop, revert or delay the ship, it asks the owner nothing, and it never touches main. Each regrade writes one regrade line to the ledger with the plan, the checkpoint, the pair that passed it, the pair that graded it again, the verdict and the reasons. When more than 2 of the last 10 regrade lines fail, Selfwind writes a short-stop line. From then on, a short-route plan starts its builders, and so its reviewer, on the first pair again. `selfwind status` shows how many regrades passed and failed. A plan on the normal route gets no regrade.

## Read first

- `src/route.ts`: `currentRoute` (the newest route line of a plan decides; `short` is short, anything else is normal) and `setRoute`.
- `src/run.ts`: `reviewStep` builds the reviewer prompt as `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`. Its diff is `git diff base HEAD -- . :(exclude)<planFile>`, and `shown` is `filesSection(readFiles(work, names), ...)`. `baseOf` gives the base: the commit of the checkpoint before, or else the fork point. `record` shows how a session line is written. `commitCheckpoint` sets `cp.commit` to HEAD after the last task commit, then commits the plan file as `selfwind: <plan> <cp> done`. The loop at the end holds `const first = short ? Math.min(1, builders.length - 1) : 0;`.
- `src/moves.ts`: a review runs on `Math.min(cfg.reviewer.length - 1, highest)`. So with builders on level 0, the first review runs on reviewer level 0.
- `src/ledger.ts`: `Entry`, `SCHEMA`, `valid`, `append`, `read`, `RouteLine`.
- `src/brief.ts`: `reviewerBrief(planText, checkpointId, diff, skipped = [])`. `src/planreview.ts`: `readFiles`, `filesSection`. `src/plan.ts`: `loadPlan`, `writePlan` (it rewrites the three json blocks one record per line, so it gives the same text for the same records).
- `src/ship.ts`: the merge is `git merge --no-ff` or `gh pr merge --merge` with the subject `selfwind: ship <plan>`, so the commits of the branch keep their hashes on main and the merge's second parent is the branch head. `shipOn` finds that merge on the first-parent log.
- `src/cmd/start.ts`: `carry` ends with `return shipIt(root, planId, d, ledger);`, and `shipIt` returns `{ state: 'shipped' }` on a ship.
- `src/seats.ts`: `pickModel(seats, events, now, windowMs, models, from)`, `limitLine`, `readingFields`. `src/verdict.ts`: `parseVerdict`. `src/attachments.ts`: `attachmentsDir`. `src/config.ts`: `modelsOf` (by default the reviewer list is `ladder.slice(1)`).
- `src/cmd/status.ts`: `main`.

### Pinned lines

No task changes a pinned line. These lines stay word for word:

- `plans/0079-give-small-plan-short.md`: in `src/run.ts`, `const first = short ? Math.min(1, builders.length - 1) : 0;` and `append(ledger, { kind: 'route', at: now(), plan: planId, route: 'short to normal', tasks: plan.tasks.length });`. In `src/cmd/start.ts`, `if (set.route === 'normal') await reviewPlan(` and `if (set.hung === null) {`.
- `plans/0075-bug-human-touch-teaches.md`: in `src/cmd/status.ts`, `const touches = touchLines(read(ledgerFile(process.cwd())), Date.now());`.
- `plans/0001-the-loop.md`, `plans/0024-models-per-role.md`, `plans/0005-answer-reaches-the-lead.md` and `plans/0049-reply-on-a-ticket-from-the-board-the.md`: their lines in `src/run.ts` and `src/cmd/start.ts`, as plan 0079 lists them under its Pinned lines.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The regrade and short-stop lines of the ledger, their tally, and the regrade count in selfwind status","owns":["src/ledger.ts","src/cmd/status.ts","test/regrade-ledger.test.ts"],"waits":[],"why":"","rules":[{"rule":"The ledger keeps a regrade line with plan, checkpoint, passed_by, graded_by, verdict and reasons and a short-stop line with failed and of, and refuses a regrade line whose verdict is not pass or fail.","test":"regrade line: the ledger keeps a regrade line and a short-stop line and refuses a regrade verdict other than pass or fail"},{"rule":"regradeTally counts the passed and failed regrade lines of the whole ledger, the failed ones among the last 10 regrade lines, and says stopped when the ledger holds a short-stop line.","test":"regrade tally: counts passed and failed over all regrade lines, the failures among the last 10, and stopped from a short-stop line"},{"rule":"selfwind status prints regrades: <p> passed, <f> failed when the ledger holds a regrade line, adds , short route step up stopped when it holds a short-stop line, and prints no regrade line when the ledger holds none.","test":"status regrades: selfwind status prints the regrade count, the stop when there is one, and nothing without regrade lines"}]},
  {"id":"t2","checkpoint":"c1","title":"regradePlan grades each short-route checkpoint of a shipped plan again on the last reviewer pair","owns":["src/regrade.ts","test/regrade.test.ts"],"waits":["t1"],"why":"regradePlan appends regrade and short-stop lines and reads regradeTally, which the ledger has only after t1.","rules":[{"rule":"For each done checkpoint whose passing review ran on the short route below the last reviewer pair, regradePlan runs one reviewer session on the last reviewer pair, writes its session line with task regrade, appends one regrade line with the plan, the checkpoint, the passing pair, the last pair, the verdict and the reasons, and logs regrade <plan> <cp>: <verdict>, passed by <passed_by>, graded by <graded_by>.","test":"regrade runs: a short-route checkpoint passed below the last pair gets one reviewer session on the last pair, one regrade line with both pairs, the verdict and the reasons, and one verdict log line"},{"rule":"The regrade prompt holds the reviewer brief of the checkpoint built from the plan text the first reviewer saw and the diff from the checkpoint's base to its commit, both taken from git.","test":"regrade brief: the regrade prompt holds the reviewer brief of the plan text the first reviewer saw and the diff of the checkpoint from git"},{"rule":"The regrade prompt holds the files section of the files the diff names as they stand at the checkpoint's commit, not as main holds them now, with a file the diff deletes under Not there any more.","test":"regrade files: the regrade prompt shows the files as they stand at the checkpoint's commit and a deleted file under Not there any more"},{"rule":"A regrade whose verdict fails leaves main's HEAD, its branches, its work tree and its worktree list as they were and writes no questions file.","test":"regrade leaves repo: a failing regrade leaves HEAD, branches, the work tree and the worktree list as they were and writes no questions"},{"rule":"No session starts for a checkpoint whose passing review ran on the normal route, after short to normal or with no route line, for a checkpoint passed on the last reviewer pair, for a checkpoint that already has a regrade line, or while the ledger holds a short-stop line.","test":"regrade skips: normal route, after short to normal, passed on the last pair, regraded before, or stopped starts no session and writes no regrade line"},{"rule":"When main's first-parent log holds no ship merge of the plan, no seat for the last reviewer pair is free now, or the regrade session ends limited, with a timeout or with an error, no regrade line is written and the run logs regrade <plan> <checkpoint>: no grade, <reason>.","test":"regrade no grade: no ship merge, no free seat or a session that does not end ok writes no regrade line and logs no grade"},{"rule":"A regrade session that ends limited appends a limit line for its seat, as record in src/run.ts does.","test":"regrade limit: a regrade session that ends limited appends a limit line for its seat and no regrade line"},{"rule":"The regrade line that makes more than 2 of the last 10 regrade lines fail is followed by one short-stop line and the log line short route: step up stopped, <f> of the last <n> regrades failed, and no second short-stop line is ever written.","test":"regrade stop: the third failure among the last 10 regrades appends one short-stop line and logs it, and a later failure appends no second"}]},
  {"id":"t3","checkpoint":"c1","title":"A short-route plan starts on the first pair once the step up is stopped","owns":["src/run.ts","test/run.test.ts"],"waits":["t1"],"why":"runPlan reads regradeTally from src/ledger.ts, which t1 adds.","rules":[{"rule":"While the ledger holds a short-stop line, a short-route checkpoint starts its builders on the first builder pair and its first review on the first reviewer pair, and logs short route <checkpoint>: builders start on level 0.","test":"short route stopped: with a short-stop line a short-route plan starts its builders on the first pair, its first review on the first reviewer pair, and logs level 0"},{"rule":"Regrade lines without a short-stop line, even failing ones, leave a short-route checkpoint starting its builders on the second builder pair.","test":"short route not stopped: failed regrade lines without a short-stop line still start a short-route plan on the second builder pair"}]},
  {"id":"t4","checkpoint":"c1","title":"carry grades a shipped plan again and keeps the ship whatever the regrade says","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t2","t3"],"why":"carry calls regradePlan from src/regrade.ts (t2), and its stop test needs runPlan to read the short-stop line (t3).","rules":[{"rule":"A plan of one task carried with a ladder of four pairs ships and leaves one regrade line for c1, passed by ladder pair 3 and graded by ladder pair 4, from a reviewer session with task regrade on ladder pair 4.","test":"regrade after ship: a one-task plan on four pairs ships and leaves one regrade line passed by pair 3 and graded by pair 4 from a reviewer session on pair 4"},{"rule":"The prompt of the regrade session equals the prompt of the review that passed the checkpoint.","test":"regrade same brief: the regrade prompt equals the prompt of the review that passed c1"},{"rule":"A regrade that fails leaves the result shipped, main on the ship merge of the plan with a clean work tree, and no open question.","test":"regrade fail after ship: a failing regrade leaves the result shipped, main on the ship merge, and no open question"},{"rule":"A plan of three tasks ships with no regrade session and no regrade line.","test":"regrade normal route: a plan of three tasks ships with no regrade session and no regrade line"},{"rule":"A short-route plan on four pairs whose carry ends without a ship runs no regrade session and writes no regrade line.","test":"regrade no ship: a one-task plan on four pairs whose carry does not ship starts no regrade session and writes no regrade line"},{"rule":"When the regrade session throws, carry logs regrade <plan>: <message> and still returns shipped.","test":"regrade error after ship: a regrade that throws is logged and the result stays shipped"},{"rule":"With 2 failed regrade lines among the last 9, a short-route plan whose regrade fails leaves a short-stop line, and the next short-route plan starts its first builder on ladder pair 1.","test":"regrade stops the step up: the third failed regrade among the last 10 leaves a short-stop line and the next short-route plan starts its first builder on pair 1"}]}
]
```

### t1

Changes to `src/ledger.ts`:
- Add `export interface Regrade { kind: 'regrade'; at: number; plan: string; checkpoint: string; passed_by: string; graded_by: string; verdict: 'pass' | 'fail'; reasons: string }`. `passed_by` and `graded_by` are `<model>/<effort>`. `reasons` is the reasons joined with `\n`, and it may be empty.
- Add `export interface ShortStop { kind: 'short-stop'; at: number; failed: number; of: number }`. `failed` is the number of failed lines among the last regrade lines, and `of` is how many lines that window held.
- Add both to `Entry` and to `SCHEMA`.
- In `valid`, add two lines before the long line of kinds, which stays word for word:
  - `regrade` is valid when its fields hold and `verdict` is `pass` or `fail`.
  - `short-stop` is valid when its fields hold.
- Add `export const REGRADE_WINDOW = 10;`.
- Add `export function regradeTally(entries: Entry[]): { passed: number; failed: number; recent: number; recentFailed: number; stopped: boolean }`.
  - `passed` and `failed` count every regrade line.
  - `recent` is the number of the last `REGRADE_WINDOW` regrade lines in ledger order, and `recentFailed` is the failed ones among them.
  - `stopped` is true when any short-stop line exists.

Changes to `src/cmd/status.ts`:
- The pinned line `const touches = touchLines(read(ledgerFile(process.cwd())), Date.now());` stays. Right after it, take the tally of `read(ledgerFile(process.cwd()))`.
- When `passed + failed > 0`, push `''` and `regrades: <passed> passed, <failed> failed`. When `stopped`, add `, short route step up stopped` to the end of that line.

Tests go in the new `test/regrade-ledger.test.ts`:
- `status regrades` runs `bin/selfwind.ts status` with `process.execPath` in a temp git repo with one empty commit, the way `test/status.test.ts` runs the CLI. Seed `.selfwind/ledger.jsonl` by hand.
- Name each test exactly as its rule names it.

### t2

New file `src/regrade.ts`:
- `export const REGRADE_FAILS = 2;`. The step up stops when more than this many of the last `REGRADE_WINDOW` regrade lines fail.
- `export interface RegradeOpts { root: string; planId: string; start: Start; seats: Seat[]; config: Config; now: () => number; log: (line: string) => void }`. `Start` is the type from `src/run.ts`.
- `export async function regradePlan(o: RegradeOpts): Promise<void>`. It works in these steps:
  1. `ledger = ledgerFile(root)`, `entries = read(ledger)`. If `regradeTally(entries).stopped`, it returns and logs nothing.
  2. It reads `plans/<planId>.md` from the root's work tree, which is main after the ship, with `loadPlan`.
  3. `reviewers = modelsOf(config, 'reviewer')` and `const last = reviewers.length - 1;`.
  4. For each checkpoint with status `done` and a commit, in plan order, it looks for `rev`: the newest session line of the plan and checkpoint with role `reviewer`, task `''` and outcome `ok`. That is the review that passed.
  5. It skips the checkpoint, silently and with no session, when any of these holds:
     - there is no `rev`;
     - a regrade line for the plan and checkpoint exists;
     - `currentRoute(entries.filter((e) => e.at <= rev.at), planId)` is not `short`;
     - `rev.model` and `rev.effort` equal `reviewers[last]`.
  6. It rebuilds the brief from git:
     - `M` is the newest commit on `git log --first-parent --format=%H%x09%s HEAD` whose subject is `selfwind: ship <planId>`. When there is none, it logs `regrade <plan> <cp>: no grade, no ship merge` and skips.
     - The done commit is the commit in `<cp.commit>..<M>^2` whose subject is `selfwind: <planId> <cp> done`. Its plan file holds the criteria as the prove step left them.
     - The first reviewer's plan text is that file, with the checkpoint's `status`, `commit` and `evidence` set back to `"open"`, `null` and `null` through `loadPlan` and `writePlan`.
     - `base` is the commit of the checkpoint before, or for the first checkpoint `git merge-base <cp.commit> <M>^1`.
     - The diff and the names come from the same git commands as `reviewStep`, with `base` and `cp.commit` in place of `base` and `HEAD`.
  7. It adds a detached worktree at `cp.commit` in a new `mkdtemp` folder under the OS temp folder, and writes the rebuilt plan text into the worktree's plan file.
     - `shown = filesSection(readFiles(dir, names), 'The files the diff names, as they stand after the build.', 'Not there any more')`.
     - The prompt is `${skillBody('reviewer')}\n\n${reviewerBrief(text, cp.id, diff)}\n${shown}`. The builders' skipped lines are not in git, so the brief has no skipped section.
     - In a `finally`, it runs `git worktree remove --force` and removes the temp folder.
  8. `pickModel(seats, read(ledger), now(), config.window_ms, reviewers, last)`. When that gives no seat, it logs `regrade <plan> <cp>: no grade, no free seat for <model>` and skips. It does not wait.
  9. It starts the session:
     - `start({ prompt, cwd: dir, model, effort, role: 'reviewer', seat, deadlineMs: config.deadlines.review, read })`. `read` is the attachments folder of the plan when it exists.
     - It appends the session line as `record` in `src/run.ts` does, with `task: 'regrade'`, and a limit line when the session is limited.
     - When the outcome is not `ok`, it logs `regrade <plan> <cp>: no grade, the session ended with <outcome>` and writes no regrade line.
  10. It runs `parseVerdict(r.text)` and appends the regrade line, with `graded_by` as `reviewers[last]` joined by `/`. It logs `regrade <plan> <cp>: <verdict>, passed by <passed_by>, graded by <graded_by>`.
  11. After each regrade line, it takes `regradeTally(read(ledger))`. When it is not `stopped` and `recentFailed > REGRADE_FAILS`, it appends `{ kind: 'short-stop', at: now(), failed: recentFailed, of: recent }` and logs `short route: step up stopped, <recentFailed> of the last <recent> regrades failed`.
- `regradePlan` never commits, resets, checks out, merges or writes a question.

Tests go in the new `test/regrade.test.ts`:
- Build the repo by hand: `git init`, `user.name`, `user.email`, `core.autocrlf false`, a `.gitignore` with `.selfwind/`, and a first commit on main that also holds `src/old.js`. Then make the branch `selfwind/<id>` with these commits:
  1. The plan file with c1 open and its criteria failed, plus `src/a.js`, with `src/old.js` deleted. That commit is `cp.commit`.
  2. The plan text `A`, written with `writePlan` so that the criteria are passed and c1 is open. Then the same text with c1 done and `commit` set to commit 1, under the subject `selfwind: <id> c1 done`.
- Merge the branch into main with `git merge --no-ff -m "selfwind: ship <id>"`. For `regrade files`, add one more commit on main after the merge that changes `src/a.js`, and assert that the prompt holds the text of `src/a.js` at commit 1, not the new text, and names `src/old.js` under `Not there any more`.
- For the no ship merge case of `regrade no grade`, merge with another subject.
- Seed the ledger:
  - a route line `short` at time 1;
  - a reviewer session at time 2 with task `''`, outcome `ok`, and the model of reviewer level 1;
  - a config whose ladder has four pairs, so the reviewer list has three.
- Use a fake `start` that records its options and replies with a pass or fail verdict as `parseVerdict` reads it. For `regrade limit`, it replies with a limited session.
- `regrade brief` asserts that the prompt holds `reviewerBrief(A, 'c1', <git diff of base..commit 1 excluding the plan file>)`, with `A` as the test wrote it.
- `regrade leaves repo` compares `git rev-parse HEAD`, `git branch --list`, `git status --porcelain` and `git worktree list --porcelain` before and after.
- `regrade stop` seeds 9 regrade lines with 2 failures before a failing regrade, then runs a second failing regrade of another plan.
- Name each test exactly as its rule names it.

### t3

In `src/run.ts`, in the checkpoint loop:
- The pinned line `const first = short ? Math.min(1, builders.length - 1) : 0;` stays. Right after it, add `const from = first > 0 && regradeTally(read(ledger)).stopped ? 0 : first;`.
- The log line `short route <cp.id>: builders start on level <...>` and the third argument of `initialState` use `from` in place of `first`.
- Import `regradeTally` from `src/ledger.ts`.
- Nothing else changes.

Tests go in `test/run.test.ts`. Use its fake-start helpers and a ladder of three pairs. Seed a route line `short`, and for `short route stopped` also a `short-stop` line. For `short route not stopped`, seed three failed regrade lines and no short-stop line. Name each test exactly as its rule names it.

### t4

In `src/cmd/start.ts`, replace `return shipIt(root, planId, d, ledger);` with:
- `const shipped = await shipIt(root, planId, d, ledger);`
- When `shipped.state === 'shipped'`, call `await regradePlan({ root, planId, start: d.start, seats: d.seats, config: d.config, now: d.now, log: d.log })` in a `try`. Its `catch (e)` logs `regrade ${planId}: ${(e as Error).message}`, on one line.
- Then `return shipped;`.

Tests go in `test/start.test.ts` and use its helpers `planOne`, `planThree`, `settings`, `harness`, `depsOf`, `inOrder` and `buildOk`:
- Use a ladder of four pairs. The short route builds on ladder pair 2, the first review runs on ladder pair 3, and the last reviewer pair is ladder pair 4.
- The fake reviewer tells the regrade apart by its model, ladder pair 4.
- In `regrade same brief`, compare the reviewer prompt on pair 3 with the prompt on pair 4. The fake builder reply names no skipped lines, so the two must be equal.
- In `regrade no ship`, stop the ship before the merge with `gates: ['merge']` and no approval, as the existing approval tests do, and assert that no session runs on pair 4.
- In `regrade error after ship`, the fake `start` rejects for the model of pair 4.
- In `regrade stops the step up`, seed 9 regrade lines with 2 failures. Carry one plan of one task whose regrade fails, then carry a second plan of one task. Assert the short-stop line, and that the first builder of the second plan runs on ladder pair 1.

No existing test changes. Every existing test in `test/start.test.ts` that ships uses `ONE_LEVEL`, `TWO_LEVELS` or `THREE_LEVELS`, where the short route's review already runs on the last reviewer pair, so no regrade runs. The other test files that call `carry` with the default ladder of five pairs park or throw before a ship.

## Checkpoints

```json
[
  {"id":"c1","title":"The short route is checked on a sample","delivers":"After a short-route plan ships, each checkpoint whose passing review ran on the short route below the last reviewer pair is graded again by one review session on the last reviewer pair. That session gets the brief and the diff rebuilt from git. It writes one regrade line and changes nothing on main. When more than 2 of the last 10 regrade lines fail, a short-stop line is written, and short-route plans start their builders and reviewer on the first pair from then on. selfwind status shows the regrade count and the stop.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-regrade-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const g=(a)=>cp.spawnSync('git',a,{cwd:dir,env:env,encoding:'utf8'});g(['init','-q']);g(['-c','user.name=use','-c','user.email=use@example.invalid','commit','-q','--allow-empty','-m','init']);fs.mkdirSync(path.join(dir,'.selfwind'));const rows=[];for(let i=0;i<10;i++)rows.push(JSON.stringify({kind:'regrade',at:1000+i,plan:'p'+i,checkpoint:'c1',passed_by:'small/low',graded_by:'large/high',verdict:i<3?'fail':'pass',reasons:i<3?'too mild':''}));rows.push(JSON.stringify({kind:'short-stop',at:2000,failed:3,of:10}));fs.writeFileSync(path.join(dir,'.selfwind','ledger.jsonl'),rows.join('\\n')+'\\n');const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:dir,env:env,encoding:'utf8',timeout:60000});fs.rmSync(dir,{recursive:true,force:true});const want='regrades: 7 passed, 3 failed, short route step up stopped';const out=String(r.stdout).split('\\n').map((l)=>l.trim());console.log(out.filter((l)=>l!=='').join(' | '));if(r.status!==0||!out.includes(want)){console.error('missing: '+want,r.status,r.stderr);process.exit(1);}"],"status":"done","commit":"c401f2e1dea36747ce319a1e497ff3136ed158ff","evidence":"2026-12-05T12:06:27.646Z: 8 of 8 criteria proved. Tokens 4560203, wall clock 1842 s, human touches 0. Levels: t1 haiku/high, t2 sonnet/medium, t3 haiku/high, t4 haiku/high, reviewer sonnet/high."}
]
```

## How it runs

There is one checkpoint with four tasks:
- t1 adds the two ledger lines, their tally and the status line.
- t2 and t3 then run side by side. t2 writes `regradePlan`, and t3 makes `runPlan` start on the first pair once the step up is stopped.
- t4 calls `regradePlan` from `carry` after a ship and proves the whole path with fake sessions.

Decisions this plan settles:
- **Which checkpoints get a regrade.** A done checkpoint whose passing review ran while the plan's newest route line said `short`, judged by the route lines up to that review's time. A plan on the normal route, or a checkpoint passed after `short to normal`, gets none.
- **Same pair.** A checkpoint passed on the last reviewer pair gets no regrade: grading again on the same pair proves nothing. With a ladder of three pairs or fewer, the short route already reviews on the last pair. Selfwind's own ladder has five pairs.
- **The brief from git.** The commits keep their hashes through the ship merge. The plan text comes from the `done` commit with the checkpoint set back to open, which is what the reviewer saw after the prove step. The diff runs from the checkpoint's base to its commit, and the files come from a temp worktree at that commit. The builders' skipped lines live in no file, so the regrade brief has no skipped section. t4's test shows the two prompts are equal when there are no skipped lines.
- **No grade.** A regrade that finds no ship merge or no free seat, or whose session does not end ok, writes no regrade line and does not wait. Only a real verdict counts toward the stop.
- **The stop holds.** Regrades after the stop would grade the first pair, not the pair that was in doubt, so they cannot lift it. So the short-stop line is permanent, and once it stands no more regrades run. The short route still skips the plan review and runs its use check.
- **The use command.** It runs the real `bin/selfwind.ts status` in a temp git repo that is also its home. The ledger is seeded with the lines Selfwind writes. A real regrade needs a seat no agent holds, so the tests with fake sessions prove the regrade itself.

## The proof

```json
[
  {"id":"regrade-line","task":"t1","claim":"The ledger refuses a regrade line whose verdict is not pass or fail.","test":["node","--test","--test-name-pattern","regrade line","test/regrade-ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Accept a regrade line whatever its verdict, as long as its fields hold.","find":"&& (rec.verdict === 'pass' || rec.verdict === 'fail');","replace":";"},"status":"passed","evidence":"2026-12-05T12:04:45.217Z test 1195 ms, changed run exit 1"},
  {"id":"status-regrades","task":"t1","claim":"selfwind status prints how many regrades passed and failed.","test":["node","--test","--test-name-pattern","status regrades","test/regrade-ledger.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave out the push of the regrade line.","find":"if (tally.passed + tally.failed > 0) {","replace":"if (tally.passed + tally.failed < 0) {"},"status":"passed","evidence":"2026-12-05T12:04:46.484Z test 837 ms, changed run exit 1"},
  {"id":"regrade-last-pair","task":"t2","claim":"A short-route checkpoint is graded again on the last reviewer pair.","test":["node","--test","--test-name-pattern","regrade runs","test/regrade.test.ts"],"mutation":{"file":"src/regrade.ts","intent":"Grade again on the first reviewer pair instead of the last.","find":"const [model, effort] = reviewers[last];","replace":"const [model, effort] = reviewers[0];"},"status":"passed","evidence":"2026-12-05T12:04:49.114Z test 1257 ms, changed run exit 1"},
  {"id":"regrade-leaves-repo","task":"t2","claim":"A failing regrade leaves the repo as it was.","test":["node","--test","--test-name-pattern","regrade leaves repo","test/regrade.test.ts"],"mutation":{"file":"src/regrade.ts","intent":"Leave out the removal of the regrade worktree.","find":"    dropScratch(root, dir);","replace":"    void dir;"},"status":"passed","evidence":"2026-12-05T12:04:52.430Z test 1775 ms, changed run exit 1"},
  {"id":"regrade-stop","task":"t2","claim":"The third failure among the last 10 regrades writes a short-stop line.","test":["node","--test","--test-name-pattern","regrade stop","test/regrade.test.ts"],"mutation":{"file":"src/regrade.ts","intent":"Raise the fail limit from 2 to 3.","find":"export const REGRADE_FAILS = 2;","replace":"export const REGRADE_FAILS = 3;"},"status":"passed","evidence":"2026-12-05T12:04:55.255Z test 1460 ms, changed run exit 1"},
  {"id":"stopped-first-pair","task":"t3","claim":"With a short-stop line a short-route plan starts its builders on the first pair.","test":["node","--test","--test-name-pattern","short route stopped","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Ignore the short-stop line, so the builders start where first says.","find":"const from = first > 0 && regradeTally(read(ledger)).stopped ? 0 : first;","replace":"const from = first;"},"status":"passed","evidence":"2026-12-05T12:04:59.130Z test 1932 ms, changed run exit 1"},
  {"id":"regrade-after-ship","task":"t4","claim":"A shipped short-route plan leaves one regrade line per checkpoint from a review on the last reviewer pair.","test":["node","--test","--test-name-pattern","regrade after ship","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out the call of regradePlan after a shipped result.","find":"await regradePlan({","replace":"void 0 && regradePlan({"},"status":"passed","evidence":"2026-12-05T12:05:05.878Z test 3549 ms, changed run exit 1"},
  {"id":"regrade-keeps-ship","task":"t4","claim":"A regrade that throws leaves the result shipped.","test":["node","--test","--test-name-pattern","regrade error after ship","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Rethrow the error of regradePlan in its catch instead of logging it.","find":"      d.log(`regrade ${planId}: ${(e as Error).message}`);","replace":"      throw e;"},"status":"passed","evidence":"2026-12-05T12:05:13.581Z test 3771 ms, changed run exit 1"}
]
```

## Review and hand over

- Check that `regradePlan` never commits, resets, checks out, merges or writes a question, and that its worktree is removed on every path.
- Check that the regrade prompt is built from git: the plan text of the `done` commit with the checkpoint set back to open, the diff from the base to `cp.commit`, and the files from a worktree at `cp.commit`.
- Check that `carry` returns the result of `shipIt` unchanged, and that an error of the regrade is logged and never escapes.
- Check that only a session that ends ok writes a regrade line, that the short-stop line is written once, and that `runPlan` reads only the short-stop line to drop the step up.
- Check that every pinned line listed in Read first is still there word for word.
- Check that no existing test changed.
- Run the full suite. Hand over with one commit per task. The ship message says that short-route checkpoints are now graded again on the last reviewer pair after the ship, and that three failures among the last ten regrades stop the step up.
