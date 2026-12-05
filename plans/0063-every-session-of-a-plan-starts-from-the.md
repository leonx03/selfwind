# Every session of a plan starts from the newest main

## Goal

Today a plan branch is made from main once and then reused as it stands, so later checkpoints, a plan that comes back after an answer, and the ship all run on a branch that falls further behind main. After this change the factory merges the newest main into the plan branch each time it prepares the plan's worktree: at the start of every checkpoint (this also covers a plan that comes back after an answer, since `runPlan` starts again there), and before the factory's ship of the plan. The factory does the merge; no agent does. A clean merge becomes one `--no-ff` merge commit and one log line. A branch that is already up to date gets no commit. If the merge has conflicts, it is aborted and the conflict becomes one builder session. That session resolves the conflicting files in the plan's worktree, and the factory commits the merge and proves it with the suite. The plan parks only when that session fails, and its question names the conflicting files. Scratch worktrees still branch from the plan branch, so they get the new main too. Main's own changes stay out of the review diff of a later checkpoint. Done when: a branch behind main gets main merged in before its next checkpoint and before its ship; a conflict becomes a resolve session instead of a park; an up-to-date branch gets no empty merge commit; and `npm test` passes with tests for all of these.

## Read first

- `src/tree.ts`: `ensureWork` (makes or reuses `.selfwind/work/<plan id>` on `selfwind/<plan id>`, from the root's `HEAD`), `resetWork`, `makeScratch` (detached scratch at the head of the plan branch), `git`, `succeeds`.
- `src/run.ts`: `runPlan`. Its outer `for (;;)` loop picks the first open checkpoint, and it also runs again after each checkpoint commit and each re-plan. `record` writes session lines. `reviewStep` builds the review diff from `base = prev?.commit ?? merge-base(HEAD, root HEAD)`.
- `src/catchup.ts` (new, t2): `catchUp`, `resolveBrief`.
- `src/own.ts` (new, t3a): `ownDiff`.
- `src/cmd/start.ts`: `carry` runs `runPlan`, then `shipIt`. A park becomes a question through `addQuestions`, and `parkAnswers` takes the unused answers whose ids start with `park-`.
- `src/ship.ts`: not changed by this plan. Its suite runs on the plan's worktree as it stands.
- `src/seats.ts` (`pickModel`, `limitLine`, `readingFields`), `src/config.ts` (`modelsOf`, `deadlines.build`, `deadlines.suite`, `suite`), `src/proof.ts` (`run`), `src/env.ts` (`cleanEnv`), `src/ledger.ts` (`append`, `read`, `ledgerFile`).
- Pinned lines. No task changes these lines, and no task adds a second line that contains any of these texts in the same file, so every older mutation still finds exactly one match:
  - `src/tree.ts`: `resetWork(work);`, `dropScratch(root, dir);`, `for (const p of paths) {`, `if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;`
  - `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });`, `if (suiteRun.code !== 0) {`, `config.gates.includes('merge') || shippedBefore`, `lineFor(ledgerFile(root), planId, now());`, `already: false, pushed, tested };`, `already: true, pushed };`, the `push --delete` line, the `shipOn` not-ready line, the `This reverts commit` line.
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`, `${reviewerBrief(planText(), cp.id, diff, said)}`, the `prompt:` line of the reviewer, `const shown = filesSection(`, `reviewLevel = picked.level;`, `const [model, effort] = leads[picked.level];`, `...readingFields(r.limits),`, `...(typeof r.turns === 'number'`, `read: folder,`, `const bin = BIN;`, `const builders = modelsOf(config, 'builder');`, `const reviewers = modelsOf(config, 'reviewer');`, `const leads = modelsOf(config, 'lead');`, `if (r.limited) append(ledger, limitLine(seat.name, model, r, now()));`, `const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number];`, `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }`, `const waiting = unusedReplies(all);`, `markRepliesUsed(readReplies(root, planId), all.length, now())`.
  - `src/cmd/start.ts`: `log: d.log });`, `if (!buildBegun(root, planId)) await`, `if (waiting.length > 0) return parkedState(root, planId, d.log);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`, `role: 'planner'`, `if (parks.length > 0) writeQuestions(`, `const answered = last === undefined`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Tree: merge the newest main into the plan branch","owns":["src/tree.ts","test/tree.test.ts"],"waits":[],"why":"","rules":[
    {"rule":"mergeMain merges main with --no-ff, so a diverged branch gets one merge commit whose second parent is main.","test":"main merged in: a branch behind main gets one merge commit with main as second parent"},
    {"rule":"A branch already up to date gets the state current and no commit.","test":"no empty merge: a branch already up to date gets no commit"},
    {"rule":"A conflict is aborted, leaves the work tree clean and names the conflicting files.","test":"main conflict: a conflict is aborted and names the files"},
    {"rule":"A merge that git refuses without a conflict throws git's message and leaves no merge in progress.","test":"merge refused: a merge git refuses without a conflict throws git's message"}
  ]},
  {"id":"t2","checkpoint":"c1","title":"Catch-up: merge main, or resolve a conflict with one builder session proved by the suite","owns":["src/catchup.ts","test/catchup.test.ts"],"waits":["t1"],"why":"It calls mergeMain, which t1 adds to src/tree.ts.","rules":[
    {"rule":"An up-to-date branch gets no commit, no session and no log line.","test":"catch up current: an up-to-date branch gets no commit, no session and no log line"},
    {"rule":"A clean merge of main is one commit and one log line.","test":"catch up merged: a clean merge is one commit and one log line"},
    {"rule":"A conflict runs one builder session in the plan worktree and lands the merge when the suite is green.","test":"resolve task: a conflict runs one builder session in the plan worktree and lands the merge when the suite is green"},
    {"rule":"A resolve whose suite is red parks with the files named and the branch back at its HEAD.","test":"resolve fails: a red suite parks with the files named and the branch back where it was"},
    {"rule":"A resolve session that is not ok parks and runs no suite.","test":"session fails: a resolve session that is not ok parks and runs no suite"},
    {"rule":"A resolve that leaves conflict markers parks and runs no suite.","test":"markers left: a resolve that leaves conflict markers parks and runs no suite"},
    {"rule":"A conflict with no suite declared parks without starting a session.","test":"no suite: a conflict with no suite parks without a session"},
    {"rule":"A resolve waits for a free seat and then runs.","test":"seat wait: a resolve waits for a free seat and then runs"},
    {"rule":"A limited resolve session writes a limit line and runs again.","test":"limited resolve: a limited session writes a limit line and the session runs again"},
    {"rule":"The resolve brief names the conflicting files and its three rules.","test":"resolve brief: the brief names the files and its rules"}
  ]},
  {"id":"t3a","checkpoint":"c1","title":"Own diff: the review names only the files the checkpoint's own commits touch","owns":["src/own.ts","test/own.test.ts"],"waits":[],"why":"","rules":[
    {"rule":"ownDiff names each own file once, never the plan file or main's files, and gives an empty diff and no names when nothing else changed.","test":"own paths: ownDiff names each own file once, never the plan file or main's files, and is empty when nothing else changed"}
  ]},
  {"id":"t3b","checkpoint":"c1","title":"Run: catch up at the start of every checkpoint, and review only the plan's own changes","owns":["src/run.ts","test/run.test.ts"],"waits":["t2","t3a"],"why":"It imports catchUp from src/catchup.ts (t2) and ownDiff from src/own.ts (t3a).","rules":[
    {"rule":"runPlan catches up on main before the first task of every checkpoint.","test":"behind main: main is merged into the plan branch before the next checkpoint"},
    {"rule":"The reviewer of a checkpoint sees only the plan's own files, never the files a catch-up brought from main.","test":"own changes: the review of a checkpoint after a catch-up shows only the plan's own files"},
    {"rule":"A conflict the resolve cannot fix parks the checkpoint before any of its tasks runs.","test":"catch up parks: a conflict the resolve cannot fix parks the checkpoint before any task"},
    {"rule":"A plan that comes back after an answer is re-planned on the newest main.","test":"answer from main: a plan that comes back after an answer is re-planned on the newest main"}
  ]},
  {"id":"t4","checkpoint":"c2","title":"Carry: catch up before the ship, unless main already holds the branch","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":[],"why":"","rules":[
    {"rule":"carry merges main into the plan branch before the ship, and a conflict becomes a resolve session rather than a park.","test":"resolve before ship: a conflict with main becomes a resolve session before the ship, not a park"},
    {"rule":"A resolve that fails before the ship parks the plan on the question park-main and does not ship.","test":"main park: a resolve that fails before the ship asks park-main and does not ship"},
    {"rule":"carry merges nothing into a branch that main already holds.","test":"shipped branch: carry merges nothing into a branch that main already holds"}
  ]}
]
```

### t1

Add to `src/tree.ts`:

- `export type MainMerge = { state: 'current' } | { state: 'merged'; commit: string } | { state: 'conflict'; files: string[] };`
- `export function mergeMain(root: string, planId: string, opts?: { keep?: boolean }): MainMerge`
- The work tree is `resolve(root, '.selfwind', 'work', planId)`, the same path `ensureWork` uses. The caller has run `ensureWork` already.
- Main is `git(root, ['rev-parse', 'HEAD']).trim()`, the same commit `ensureWork` branches from.
- When `merge-base --is-ancestor <main> HEAD` succeeds in the work tree, return `{ state: 'current' }` and make no commit.
- Otherwise run `git merge --no-ff -m "selfwind: <plan id> merge main" <main>` in the work tree, through `spawnSync` so that the exit code and git's output are kept (the same way `succeeds` does it). Always use `--no-ff`: the first-parent history of the branch must hold only the plan's own commits and merge commits.
- Exit 0: return `{ state: 'merged', commit: <the full HEAD hash of the work tree> }`.
- Non-zero: `files` is `git diff --name-only --diff-filter=U -z`, split on NUL, empty strings dropped, sorted. When `files` is empty (git refused the merge without a conflict), run `git merge --abort` (ignore its failure) and throw an `Error` whose message holds git's output. When `files` is not empty: unless `opts.keep` is true, run `git merge --abort`. Return `{ state: 'conflict', files }`. With `keep: true` the merge stays in progress with its conflict markers and `MERGE_MSG`.
- Do not change `ensureWork`, `resetWork` or `makeScratch`. Do not write the text `resetWork(work);` inside `mergeMain`.

Tests in `test/tree.test.ts`, each in a fresh repo like the existing ones. Make the plan branch with `ensureWork`, then commit to main in the root:
- `main merged in: a branch behind main gets one merge commit with main as second parent`. After `mergeMain`, the state is `merged`, `commit` equals `git rev-parse HEAD` in the work tree, `HEAD^2` is the root's HEAD, and main's file is in the work tree.
- `no empty merge: a branch already up to date gets no commit`. The state is `current` and HEAD is unchanged. Do this both right after `ensureWork` and right after a first `mergeMain`.
- `main conflict: a conflict is aborted and names the files`. Both sides change `shared.txt` and `also.txt` in different ways. The state is `conflict`, `files` equals `['also.txt', 'shared.txt']`, `git status --porcelain` in the work tree is empty, and no `MERGE_HEAD` is left. With `keep: true`, `MERGE_HEAD` exists and `shared.txt` holds `<<<<<<<`.
- `merge refused: a merge git refuses without a conflict throws git's message`. Main adds `new.txt`, and the work tree has an untracked `new.txt` with other content. `mergeMain` throws an error whose message contains `new.txt`, no `MERGE_HEAD` is left, and HEAD of the work tree is unchanged.

### t2

New file `src/catchup.ts`:

- `export interface CatchUpOpts { root: string; planId: string; checkpoint: string; start: Start; seats: Seat[]; config: Config; now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void; }`
- `export type CatchUpResult = { state: 'current' } | { state: 'merged'; commit: string } | { state: 'resolved'; commit: string } | { state: 'parked'; files: string[]; question: string; recommendation: string };`
- `export function resolveBrief(planId: string, files: string[]): string`
- `export async function catchUp(opts: CatchUpOpts): Promise<CatchUpResult>`

`import type { Start } from './run.ts'`, and import `skillBody` from `./run.ts`. Call it only inside `catchUp`, never when the module loads: `run.ts` imports this file. `<short>` is always the first 7 characters of a commit hash.

`catchUp`:
1. `ensureWork(root, planId)`. Note `before` = `git rev-parse HEAD` of the work tree. Run `mergeMain(root, planId, { keep: true })`. On `current`, return it and log nothing. On `merged`, log exactly one line, `merged main into selfwind/<plan id> at <short>`, and return it.
2. On `conflict`, log `main conflicts with selfwind/<plan id>: <files joined by ", ">`. When `config.suite` is null, park (step 5) with the reason `no suite is declared`, and start no session: nothing can prove a resolve.
3. Run one builder session at builder level 0: `builders = modelsOf(config, 'builder')` and `pickModel(seats, read(ledgerFile(root)), now(), config.window_ms, builders, 0)`; the model and effort are `builders[picked.level]`. When no seat is free, `await sleep(Math.max(0, waitUntil - now()))` and pick again. Start it with `cwd` the plan's work tree, `role: 'builder'`, `deadlineMs: config.deadlines.build` and the prompt `skillBody('builder')`, an empty line, then `resolveBrief(planId, files)`. Append a `session` line the same shape as `record` in `src/run.ts`: plan, `checkpoint: opts.checkpoint`, `task: 'merge-main'`, role `builder`, seat, model, effort, usage, `wall_ms`, outcome, `readingFields(r.limits)`. When `r.limited`, also append `limitLine(seat.name, model, r, now())` and pick again.
4. When the outcome is not `ok`, park with the reason `the session ended with <outcome>`. When a conflicting file holds a line that starts with `<<<<<<< ` or `>>>>>>> `, park with the reason `conflict markers are left in <file>`, and run no suite. Otherwise: `git add -- <files>`, then `git commit --no-edit` (the message stays `selfwind: <plan id> merge main`). Throw away every other change the session made: `git reset --hard HEAD` and `git clean -fd`. Run `config.suite` once in the work tree with `cleanEnv(process.env)` and `timeoutMs: config.deadlines.suite`. Exit 0: log `resolved main into selfwind/<plan id> at <short>` and return `{ state: 'resolved', commit: <HEAD> }`. Non-zero: park with the reason `the suite failed`.
5. A park: `git merge --abort` (ignore its failure), then `git reset --hard <before>` and `git clean -fd`. Return `parked` with the files and:
   - question: `Main conflicts with the branch of plan <plan id> in <files joined by ", ">, and the resolve task failed: <reason>. How should these files be merged?`
   - recommendation: `Merge main into selfwind/<plan id> in .selfwind/work/<plan id> by hand, resolve <files joined by ", ">, commit, and answer this question; the plan then goes on from main.`

`resolveBrief` returns a short Markdown brief that starts with the line `## Resolve the merge of main`. It says the newest main is being merged into the branch of plan `<plan id>`, lists each conflicting file on its own line as `` - `<file>` ``, and holds these three sentences word for word: `Change only these files.`, `Remove every conflict marker and keep what both sides meant.`, `Run no git command.` It says there is no plan task and there are no pins.

Tests in `test/catchup.test.ts`. Use a temp repo like the one in `test/tree.test.ts`, a fake `start` that records its calls, one seat, a recording `log`, a fake `now`, a `sleep` that moves the fake clock on and records its argument, and `defaults()` config with `suite` set to a node command that exits 0:
- `catch up current: an up-to-date branch gets no commit, no session and no log line`.
- `catch up merged: a clean merge is one commit and one log line`. The log holds exactly one line, `merged main into selfwind/p1 at <first 7 of the work tree HEAD>`, and `HEAD^2` is main.
- `resolve task: a conflict runs one builder session in the plan worktree and lands the merge when the suite is green`. The fake builder writes resolved content into `shared.txt`, also writes an untracked `stray.txt` and changes the tracked `other.txt`; its `cwd` is the work tree. The result is `resolved`, `HEAD^2` is main, `shared.txt` holds the resolved content, `stray.txt` is gone, `other.txt` is as committed, the status is clean, the log holds `main conflicts with selfwind/p1: shared.txt` and `resolved main into selfwind/p1 at <short>`, and the ledger has one session line with task `merge-main`.
- `resolve fails: a red suite parks with the files named and the branch back where it was`. The suite is `process.exit(1)`. The result is `parked`, the question contains `shared.txt` and `the suite failed`, and HEAD equals the HEAD before the call with a clean status and no `MERGE_HEAD`.
- `session fails: a resolve session that is not ok parks and runs no suite`. The fake builder returns not ok. The suite writes a file when it runs. The result is `parked`, the question contains `the session ended with error`, the suite's file does not exist, and HEAD is back where it was with a clean status.
- `markers left: a resolve that leaves conflict markers parks and runs no suite`. The fake builder returns ok and leaves the file as git wrote it. The result is `parked`, the question contains `conflict markers are left in shared.txt`, the suite's file does not exist, and HEAD is back with a clean status.
- `no suite: a conflict with no suite parks without a session`. `suite` is null. The log holds `main conflicts with selfwind/p1: shared.txt`, the result is `parked` with `no suite is declared` in the question, and `start` was not called.
- `seat wait: a resolve waits for a free seat and then runs`. The ledger holds a limit line for the one seat until a time after `now`. `sleep` is called once with that time minus `now`, then the one session runs and the result is `resolved`.
- `limited resolve: a limited session writes a limit line and the session runs again`. The first call returns `limited: true` with a `resetAt`; the second resolves. There are two `start` calls, the ledger has one `limit` line and two session lines with task `merge-main`, and the result is `resolved`.
- `resolve brief: the brief names the files and its rules`. `resolveBrief('p1', ['a.txt', 'b.txt'])` starts with `## Resolve the merge of main` and contains `` - `a.txt` ``, `` - `b.txt` ``, `Change only these files.`, `Remove every conflict marker and keep what both sides meant.` and `Run no git command.`

### t3a

New file `src/own.ts`:

- `export function ownDiff(work: string, base: string, planFile: string): { diff: string; names: string[] }`
- Its paths are the files the checkpoint's own commits touch: `git log --first-parent --no-merges --name-only --format= <base>..HEAD` in `work`, split on line breaks, empty lines dropped, `planFile` dropped, duplicates removed. Use `git` from `./tree.ts`.
- The early return is this exact line: `if (paths.length === 0) return { diff: '', names: [] };`. When the list is empty, run no diff: an empty pathspec would diff the whole repo.
- Otherwise `diff` is the `git diff` call `reviewStep` in `src/run.ts` makes today, with `--` and exactly these paths in place of `-- . :(exclude)<planFile>`. `names` is the same call with `--name-only --no-renames -z`, split on NUL with empties dropped.
- Do not import from `src/run.ts`. `run.ts` imports this file.

Tests in `test/own.test.ts`:
- `own paths: ownDiff names each own file once, never the plan file or main's files, and is empty when nothing else changed`. In a temp repo: from a base commit, commit `a.txt` with the plan file, commit `a.txt` again, and merge a side commit that adds `m.txt` with `--no-ff`. `ownDiff(dir, base, planFile)` gives `names` equal to `['a.txt']` and a diff that holds `a.txt` and neither `m.txt` nor the plan file. From a base whose only later commit changes the plan file, it gives `{ diff: '', names: [] }`.

### t3b

In `runPlan` (`src/run.ts`):

1. Import `catchUp` from `./catchup.ts`. In the outer loop, right after `currentCp = cp.id;` and before the checkpoint's tasks are read, call `await catchUp({ root, planId, checkpoint: cp.id, start, seats, config, now, sleep, log });`. On `parked`, call `dropAllScratch()` and return `{ state: 'parked', checkpoint: cp.id, tasks: [], question, recommendation }`, and start no task. Otherwise go on. This runs before the re-plan for an answer or replies, so a plan that comes back after an answer is re-planned on the newest main.
2. Import `ownDiff` from `./own.ts`.
3. In `reviewStep`, keep `base` as it is and take `diff` and the names from `ownDiff(work, base, planFile)`. Main's changes brought in by a catch-up merge then never reach the reviewer.

Do not change or repeat any pinned line.

Tests in `test/run.test.ts`:
- `behind main: main is merged into the plan branch before the next checkpoint`. Use a plan with two open checkpoints. The fake builder of the c1 task commits `main.txt` to main in the root (with the test's `git`) while it builds. The c2 builder's `cwd` holds `main.txt`, and the branch has a commit `selfwind: p1 merge main`.
- `own changes: the review of a checkpoint after a catch-up shows only the plan's own files`. In the same setup, the c2 reviewer prompt does not contain `main.txt` and does contain c2's own file.
- `catch up parks: a conflict the resolve cannot fix parks the checkpoint before any task`. Use a plan with two open checkpoints and a suite in the config. The c1 builder changes `shared.txt` in its cwd and commits another change of `shared.txt` to main in the root. The fake builder called with a prompt that holds `## Resolve the merge of main` returns not ok. The result is `parked` with checkpoint `c2`, `tasks` `[]` and a question that holds `shared.txt`, there is one resolve call, and no c2 task builder ran.
- `answer from main: a plan that comes back after an answer is re-planned on the newest main`. Make the branch with one commit of the plan, then commit `main.txt` to main in the root, and call `runPlan` with `answered` set. The `cwd` of the first lead session holds `main.txt`, and the branch has a commit `selfwind: p1 merge main` made before that session.

### t4

`src/ship.ts` is not changed. In `carry` (`src/cmd/start.ts`), just before `return shipIt(root, planId, d, ledger);`:

- Skip the catch-up when main already holds the branch or there is no branch: `refs/heads/selfwind/<plan id>` does not exist in the root (`git rev-parse --verify --quiet` throws), or `git merge-base --is-ancestor refs/heads/selfwind/<plan id> HEAD` succeeds in the root. Use `git` from `../tree.ts` inside a small local helper with `try`/`catch`. A plan that shipped and waits for its release then reaches `shipIt` unchanged, and ship's merged-already step still finds the branch in main.
- Otherwise call `catchUp({ root, planId, checkpoint: '', start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log })`. Write the object so that the call holds no `log: d.log });` text: that text is pinned and must stay unique. On `parked`, add the question `{ id: 'park-main', question, recommendation }` with `addQuestions` and `writeQuestions`, and return `parkedState(root, planId, d.log)`. Otherwise ship.

Because `carry` runs this before `shipIt`, the factory's ship suite runs on the branch with main merged in. A bare `selfwind ship` command keeps its current behavior: it does not merge main. This keeps the ship and queue tests that depend on it unchanged.

Do not change any pinned line.

Tests in `test/start.test.ts`, with the harness and a plan of one checkpoint, so that `runPlan` runs no catch-up after the build and only carry's call can merge main:
- `resolve before ship: a conflict with main becomes a resolve session before the ship, not a park`. The builder build changes `shared.txt` in its cwd and commits another change of `shared.txt` to main in the root. The fake builder called with a prompt holding `## Resolve the merge of main` writes the resolved file. The result is `shipped`, there is exactly one builder call with that prompt, and main holds a commit `selfwind: <plan> merge main` that is reachable from the ship merge.
- `main park: a resolve that fails before the ship asks park-main and does not ship`. The same setup, but the resolve call returns not ok. The result is `parked`, its questions hold one with id `park-main` whose question names `shared.txt`, and main has no commit `selfwind: ship <plan>`.
- `shipped branch: carry merges nothing into a branch that main already holds`. Set up like `release approval`: the first carry ships and parks on the release. Then commit a file to main in the root, accept the release and carry again. The result is `shipped`, and `git log selfwind/<plan>` holds no commit `selfwind: <plan> merge main`.
- `release approval: ...` and `other answers: an accepted gate starts no re-plan` stay green unchanged.

## Checkpoints

```json
[
  {"id":"c1","title":"Main merges into a plan branch, a conflict gets one resolve session, and every checkpoint starts from the newest main","delivers":"mergeMain merges the newest main into a plan branch, or does nothing when the branch is up to date; catchUp turns a conflict into one builder session proved by the suite; runPlan catches up before every checkpoint and before the re-plan for an answer, and the reviewer sees only the plan's own changes.","use":["node","bin/selfwind.ts"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"Every ship starts from the newest main","delivers":"carry catches up before the ship unless main already holds the branch, so a conflict with main becomes a resolve session instead of a park, and the whole suite passes.","use":["node","bin/selfwind.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

Within c1, t1 and t3a start side by side. t2 goes after t1, since it imports t1's `mergeMain`. t3b goes after t2 and t3a, since it imports `catchUp` and `ownDiff`. In c2, t4 runs alone and uses `catchUp` from c1. No step needs a human.

## The proof

```json
[
  {"id":"tree-main-merged","task":"t1","claim":"A plan branch behind main gets main merged in as one merge commit whose second parent is main.","test":["node","--test","--test-name-pattern","main merged in","test/tree.test.ts"],"mutation":{"file":"src/tree.ts","intent":"Run the merge with --ff-only instead of --no-ff, so a diverged branch does not get main.","find":"'merge', '--no-ff', '-m'","replace":"'merge', '--ff-only', '-m'"},"status":"failed","evidence":null},
  {"id":"tree-no-empty-merge","task":"t1","claim":"A branch already up to date gets no merge commit and the state current.","test":["node","--test","--test-name-pattern","no empty merge","test/tree.test.ts"],"mutation":{"file":"src/tree.ts","intent":"Drop the is-ancestor check, so an up-to-date branch is reported as merged.","find":"if (succeeds(work, ['merge-base', '--is-ancestor', main, 'HEAD'])) return { state: 'current' };","replace":"if (succeeds(work, ['merge-base', '--is-ancestor', main, 'HEAD']) && false) return { state: 'current' };"},"status":"failed","evidence":null},
  {"id":"tree-main-conflict","task":"t1","claim":"A conflict is aborted, names the conflicting files and leaves the work tree clean.","test":["node","--test","--test-name-pattern","main conflict","test/tree.test.ts"],"mutation":{"file":"src/tree.ts","intent":"Leave out the merge --abort after a conflict when keep is not set.","find":"if (!opts.keep) runGit(work, ['merge', '--abort']);","replace":"if (opts.keep) runGit(work, ['merge', '--abort']);"},"status":"failed","evidence":null},
  {"id":"tree-merge-refused","task":"t1","claim":"A merge git refuses without a conflict throws with git's message and leaves no merge in progress.","test":["node","--test","--test-name-pattern","merge refused","test/tree.test.ts"],"mutation":{"file":"src/tree.ts","intent":"Return the conflict state with no files instead of throwing when no file is unmerged.","find":"throw new Error(output || 'git merge failed');","replace":"return { state: 'conflict', files };"},"status":"failed","evidence":null},
  {"id":"catchup-resolve","task":"t2","claim":"A conflict runs one builder session in the plan worktree, and the merge lands when the suite is green.","test":["node","--test","--test-name-pattern","resolve task","test/catchup.test.ts"],"mutation":{"file":"src/catchup.ts","intent":"Call mergeMain without keep, so the conflict is aborted and there is no merge to commit.","find":"mergeMain(root, planId, { keep: true })","replace":"mergeMain(root, planId, {})"},"status":"failed","evidence":null},
  {"id":"catchup-park","task":"t2","claim":"A resolve the suite fails parks with the files named and puts the branch back where it was.","test":["node","--test","--test-name-pattern","resolve fails","test/catchup.test.ts"],"mutation":{"file":"src/catchup.ts","intent":"Treat a red suite run after the resolve as green.","find":"if (suite.code !== 0)","replace":"if (suite.code < 0)"},"status":"failed","evidence":null},
  {"id":"catchup-markers","task":"t2","claim":"A resolve that leaves conflict markers parks without a suite run.","test":["node","--test","--test-name-pattern","markers left","test/catchup.test.ts"],"mutation":{"file":"src/catchup.ts","intent":"Skip the conflict marker check after the session.","find":"if (marked !== undefined)","replace":"if (marked !== undefined && false)"},"status":"failed","evidence":null},
  {"id":"catchup-merged","task":"t2","claim":"A clean merge of main is committed and logged in one line.","test":["node","--test","--test-name-pattern","catch up merged","test/catchup.test.ts"],"mutation":{"file":"src/catchup.ts","intent":"Leave out the log line of a clean merge.","find":"log(`merged main","replace":"void (`merged main"},"status":"failed","evidence":null},
  {"id":"run-behind-main","task":"t3b","claim":"Main is merged into the plan branch before the first task of the next checkpoint.","test":["node","--test","--test-name-pattern","behind main","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the catchUp call at the start of a checkpoint.","find":"await catchUp({ root, planId, checkpoint: cp.id, start, seats, config, now, sleep, log });","replace":"void 0;"},"status":"failed","evidence":null},
  {"id":"run-own-changes","task":"t3a","claim":"The review diff of a checkpoint after a catch-up holds only the plan's own files.","test":["node","--test","--test-name-pattern","own changes","test/run.test.ts"],"mutation":{"file":"src/own.ts","intent":"Collect the checkpoint's paths from merge commits too, so main's files reach the review.","find":"--no-merges","replace":"--merges"},"status":"failed","evidence":null},
  {"id":"run-own-paths","task":"t3a","claim":"ownDiff gives an empty diff and no names when the checkpoint's commits touch only the plan file.","test":["node","--test","--test-name-pattern","own paths","test/own.test.ts"],"mutation":{"file":"src/own.ts","intent":"Drop the early return for an empty path list, so an empty pathspec diffs the whole repo.","find":"if (paths.length === 0) return { diff: '', names: [] };","replace":"if (paths.length === -1) return { diff: '', names: [] };"},"status":"failed","evidence":null},
  {"id":"run-catchup-parks","task":"t3b","claim":"A conflict the resolve cannot fix parks the checkpoint before any of its tasks runs.","test":["node","--test","--test-name-pattern","catch up parks","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Go on with the checkpoint when catchUp returns parked instead of returning the park.","find":"return { state: 'parked', checkpoint: cp.id, tasks: [], question, recommendation };","replace":"if (false) return { state: 'parked', checkpoint: cp.id, tasks: [], question, recommendation };"},"status":"failed","evidence":null},
  {"id":"run-answer-from-main","task":"t3b","claim":"A plan that comes back after an answer is re-planned on a branch with the newest main merged in.","test":["node","--test","--test-name-pattern","answer from main","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the catchUp call at the start of a checkpoint, so a re-plan after an answer runs on the old branch.","find":"await catchUp({ root, planId, checkpoint: cp.id, start, seats, config, now, sleep, log });","replace":"void 0;"},"status":"failed","evidence":null},
  {"id":"carry-resolve-before-ship","task":"t4","claim":"A conflict with main before the ship becomes one resolve session and the plan ships.","test":["node","--test","--test-name-pattern","resolve before ship","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out the catchUp call before shipIt.","find":"return shipIt(root, planId, d, ledger);","replace":"return parkedState(root, planId, d.log);"},"status":"failed","evidence":null},
  {"id":"carry-main-park","task":"t4","claim":"A failed resolve before the ship parks the plan on the question park-main.","test":["node","--test","--test-name-pattern","main park","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Give the main park question a different id, so parkAnswers never finds it.","find":"'park-main'","replace":"'park-mian'"},"status":"failed","evidence":null},
  {"id":"carry-shipped-branch","task":"t4","claim":"carry merges nothing into a branch that main already holds.","test":["node","--test","--test-name-pattern","shipped branch","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Break the is-ancestor check, so carry calls catchUp on a branch that main holds.","find":"--is-ancestor","replace":"--is-ancestor-x"},"status":"failed","evidence":null}
]
```

## Review and hand over

- Check that only the factory merges main, in `mergeMain` and `catchUp`. No brief tells an agent to run git, and the resolve brief says not to.
- Check that the merge is always `--no-ff`, that an up-to-date branch gets no commit, and that a clean merge writes exactly one log line.
- Check that a conflict parks only after the resolve session, its marker check or its suite fails, or when there is no suite, and that the branch is then back at its HEAD from before the merge with a clean work tree.
- Check that the reviewer never sees files that only main changed, and that an empty path list never diffs the whole repo.
- Check that carry skips the catch-up for a branch that main already holds, so a plan waiting for its release still ships as already merged.
- Check that `src/ship.ts` and every pinned line are unchanged and still occur once in their files.
- Hand over: `npm test` green. In the summary, name the new log lines (`merged main into ...`, `main conflicts with ...`, `resolved main into ...`) and the new question id `park-main`. Say plainly that the bare `selfwind ship` command does not merge main; only the factory's carry path does.
