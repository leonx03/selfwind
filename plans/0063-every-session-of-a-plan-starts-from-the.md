# Every session of a plan starts from the newest main

## Goal

Today a plan branch is made from main once and then reused as it stands, so later checkpoints, a plan that comes back after an answer, and the ship all run on a branch that falls further behind main. After this change the factory merges the newest main into the plan branch each time it prepares the plan's worktree: at the start of every checkpoint (this also covers a plan that comes back after an answer, since `runPlan` starts again there), and before the ship suite. The factory does the merge; no agent does. A clean merge becomes one `--no-ff` merge commit and one log line. A branch that is already up to date gets no commit. If the merge has conflicts, it is aborted and the conflict becomes one builder session. That session resolves the conflicting files in the plan's worktree, and the factory commits the merge and proves it with the suite. The plan parks only when that session fails, and its question names the conflicting files. Scratch worktrees still branch from the plan branch, so they get the new main too. Main's own changes must stay out of the review diff of a later checkpoint. Done when: a branch behind main gets main merged in before its next checkpoint and before its ship suite; a conflict becomes a resolve session instead of a park; an up-to-date branch gets no empty merge commit; and `npm test` passes with tests for all of these.

## Read first

- `src/tree.ts`: `ensureWork` (makes or reuses `.selfwind/work/<plan id>` on `selfwind/<plan id>`, from the root's `HEAD`), `resetWork`, `makeScratch` (detached scratch at the head of the plan branch), `git`, `succeeds`.
- `src/run.ts`: `runPlan`. Its outer `for (;;)` loop picks the first open checkpoint, and it also runs again after each checkpoint commit and each re-plan. `record` writes session lines. `reviewStep` builds the review diff from `base = prev?.commit ?? merge-base(HEAD, root HEAD)`.
- `src/ship.ts`: `ship`. Step 3 covers a branch already in main and step 4 runs the suite on the plan's worktree. `tested` is the tree the suite passed on.
- `src/cmd/start.ts`: `carry` runs `runPlan`, then `shipIt`. A park becomes a question through `addQuestions`, and `parkAnswers` takes the unused answers whose ids start with `park-`.
- `src/seats.ts` (`pickModel`, `limitLine`, `readingFields`), `src/config.ts` (`modelsOf`, `deadlines.build`, `deadlines.suite`, `suite`), `src/proof.ts` (`run`), `src/env.ts` (`cleanEnv`), `src/ledger.ts` (`append`, `read`, `ledgerFile`).
- Pinned lines. No task changes these lines, and no task adds a second line that contains any of these texts in the same file, so every older mutation still finds exactly one match:
  - `src/tree.ts`: `resetWork(work);`, `dropScratch(root, dir);`, `for (const p of paths) {`, `if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;`
  - `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });`, `if (suiteRun.code !== 0) {`, `config.gates.includes('merge') || shippedBefore`, `lineFor(ledgerFile(root), planId, now());`, `already: false, pushed, tested };`, `already: true, pushed };`, the `push --delete` line, the `shipOn` not-ready line, the `This reverts commit` line.
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`, `${reviewerBrief(planText(), cp.id, diff, said)}`, the `prompt:` line of the reviewer, `const shown = filesSection(`, `reviewLevel = picked.level;`, `const [model, effort] = leads[picked.level];`, `...readingFields(r.limits),`, `...(typeof r.turns === 'number'`, `read: folder,`, `const bin = BIN;`, `const builders = modelsOf(config, 'builder');`, `const reviewers = modelsOf(config, 'reviewer');`, `const leads = modelsOf(config, 'lead');`, `if (r.limited) append(ledger, limitLine(seat.name, model, r, now()));`, `const task = st.tasks.find((x) => x.id === l.id) as State['tasks'][number];`, `if (failed.length === 0 && r.code === 0) { st.proof = 'passed'; return; }`, `const waiting = unusedReplies(all);`, `markRepliesUsed(readReplies(root, planId), all.length, now())`.
  - `src/cmd/start.ts`: `log: d.log });`, `if (!buildBegun(root, planId)) await`, `if (waiting.length > 0) return parkedState(root, planId, d.log);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`, `role: 'planner'`, `if (parks.length > 0) writeQuestions(`, `const answered = last === undefined`.

## Tasks

```json
[
  {"id": "t1", "checkpoint": "c1", "title": "Tree: merge the newest main into the plan branch", "owns": ["src/tree.ts", "test/tree.test.ts"], "waits": [], "why": ""},
  {"id": "t2", "checkpoint": "c1", "title": "Catch-up: merge main, or resolve a conflict with one builder session proved by the suite", "owns": ["src/catchup.ts", "test/catchup.test.ts"], "waits": ["t1"], "why": "It calls mergeMain, which t1 adds to src/tree.ts."},
  {"id": "t3", "checkpoint": "c1", "title": "Ship: merge main into the branch before the suite", "owns": ["src/ship.ts", "test/ship.test.ts"], "waits": ["t1"], "why": "It calls mergeMain, which t1 adds to src/tree.ts."},
  {"id": "t4", "checkpoint": "c2", "title": "Run: catch up at the start of every checkpoint, and review only the plan's own changes", "owns": ["src/run.ts", "test/run.test.ts"], "waits": [], "why": ""},
  {"id": "t5", "checkpoint": "c2", "title": "Carry: catch up before the ship", "owns": ["src/cmd/start.ts", "test/start.test.ts"], "waits": [], "why": ""}
]
```

### t1

Add to `src/tree.ts`:

```
export type MainMerge = { state: 'current' } | { state: 'merged'; commit: string } | { state: 'conflict'; files: string[] };
export function mergeMain(root: string, planId: string, opts?: { keep?: boolean }): MainMerge
```

- The work tree is `resolve(root, '.selfwind', 'work', planId)`, the same path `ensureWork` uses. The caller has run `ensureWork` already.
- Main is `git(root, ['rev-parse', 'HEAD']).trim()`, the same commit `ensureWork` branches from.
- When `merge-base --is-ancestor <main> HEAD` succeeds in the work tree, return `{ state: 'current' }` and make no commit.
- Otherwise run `git merge --no-ff -m "selfwind: <plan id> merge main" <main>` in the work tree, through `spawnSync` so that the exit code is kept (the same way `succeeds` does it). Always use `--no-ff`: the first-parent history of the branch must hold only the plan's own commits and merge commits.
- Exit 0: return `{ state: 'merged', commit: <HEAD hash> }`.
- Non-zero: `files` is `git diff --name-only --diff-filter=U -z`, split on NUL, empty strings dropped, sorted. When `files` is empty (not a conflict), run `git merge --abort` (ignore its failure) and throw with git's message. When `files` is not empty: unless `opts.keep` is true, run `git merge --abort`. Return `{ state: 'conflict', files }`. With `keep: true` the merge stays in progress with its conflict markers and `MERGE_MSG`.
- Do not change `ensureWork`, `resetWork` or `makeScratch`. Do not write the text `resetWork(work);` inside `mergeMain` (see Pinned lines).

Tests in `test/tree.test.ts`, each in a fresh repo like the existing ones. Make the plan branch with `ensureWork`, then commit to main in the root:
- `main merged in: a branch behind main gets one merge commit with main as second parent`. After `mergeMain`, the state is `merged`, `HEAD^2` is the root's HEAD, and main's file is in the work tree.
- `no empty merge: a branch already up to date gets no commit`. The state is `current` and HEAD is unchanged. Do this both right after `ensureWork` and right after a first `mergeMain`.
- `main conflict: a conflict is aborted and names the files`. The same file is changed on both sides. The state is `conflict`, `files` equals `['shared.txt']`, `git status --porcelain` in the work tree is empty, and no `MERGE_HEAD` is left. With `keep: true`, `MERGE_HEAD` exists and the file holds `<<<<<<<`.

### t2

New file `src/catchup.ts`:

```
export interface CatchUpOpts {
  root: string; planId: string; checkpoint: string;
  start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}
export type CatchUpResult =
  | { state: 'current' } | { state: 'merged'; commit: string } | { state: 'resolved'; commit: string }
  | { state: 'parked'; files: string[]; question: string; recommendation: string };
export function resolveBrief(planId: string, files: string[]): string
export async function catchUp(opts: CatchUpOpts): Promise<CatchUpResult>
```

`import type { Start } from './run.ts'`, and import `skillBody` from `./run.ts`. Call it only inside `catchUp`, never when the module loads: `run.ts` will import this file.

`catchUp`:
1. `ensureWork(root, planId)`, then `mergeMain(root, planId)`. On `current`, return it with no log line. On `merged`, log exactly one line, `merged main into selfwind/<plan id> at <first 7 of commit>`, and return it.
2. On `conflict`, log `main conflicts with selfwind/<plan id>: <files joined by ", ">`. When `config.suite` is null, park (step 6): nothing can prove a resolve.
3. Note `before = HEAD` of the work tree. Run `mergeMain(root, planId, { keep: true })`. If that does not give `conflict` (main moved meanwhile), return what it gives.
4. Run one builder session at builder level 0: `modelsOf(config, 'builder')` and `pickModel(seats, read(ledgerFile(root)), now(), config.window_ms, builders, 0)`. When no seat is free, `sleep` until `waitUntil` and pick again. Start it with `cwd` the plan's work tree, `role: 'builder'`, `deadlineMs: config.deadlines.build` and the prompt `skillBody('builder')`, an empty line, then `resolveBrief(planId, files)`. Append a `session` line the same shape as `record` in `src/run.ts`: plan, `checkpoint: opts.checkpoint`, `task: 'merge-main'`, role `builder`, usage, `wall_ms`, outcome, `readingFields(r.limits)`. When `r.limited`, also append `limitLine(...)` and pick again.
5. When the outcome is `ok` and no conflicting file holds a line that starts with `<<<<<<< ` or `>>>>>>> `: `git add -- <files>`, check that `git diff --name-only --diff-filter=U` is empty, then `git commit --no-edit` (the message stays `selfwind: <plan id> merge main`). Throw away any other change the session made: `git reset --hard HEAD` and `git clean -fd`. Run `config.suite` once in the work tree with `cleanEnv(process.env)` and `timeoutMs: config.deadlines.suite`. Exit 0: log `resolved main into selfwind/<plan id> at <short>` and return `resolved`.
6. Any failure (session not ok, markers left, commit failed, suite red, no suite): `git merge --abort` (ignore its failure), then `git reset --hard <before>` and `git clean -fd`. Return `parked`:
   - question: `Main conflicts with the branch of plan <plan id> in <files>, and the resolve task failed: <reason>. How should these files be merged?`
   - recommendation: `Merge main into selfwind/<plan id> in .selfwind/work/<plan id> by hand, resolve <files>, commit, and answer this question; the plan then goes on from main.`

`resolveBrief` returns a short Markdown brief under `## Resolve the merge of main`. It says the newest main is being merged into the plan branch, lists the conflicting files, and gives these rules. Change only these files. Remove every conflict marker. Keep what both sides meant. Run no git command. There is no plan task and no pins.

Tests in `test/catchup.test.ts`. Use a temp repo like the one in `test/tree.test.ts`, a fake `start` that records its calls, one seat, `defaults()` config with `suite` set:
- `catch up current: an up-to-date branch gets no commit and no session`.
- `catch up merged: a clean merge is one commit and one log line`.
- `resolve task: a conflict runs one builder session in the plan worktree and lands the merge when the suite is green`. The fake builder writes resolved content into the file; its `cwd` is the work tree. The result is `resolved`, `HEAD^2` is main, and the ledger has one session line with task `merge-main`.
- `resolve fails: a red suite parks with the files named and the branch back where it was`. The suite is `process.exit(1)`. The result is `parked`, the question contains `shared.txt`, and HEAD equals the HEAD before the call with a clean status.

### t3

In `ship` (`src/ship.ts`), in step 4, after the `config.suite === null` park and before `const tested = ...`, call `mergeMain(root, planId)`:
- On `merged`, log `ship <plan id> merged main <short>`.
- On `conflict`, return `{ state: 'parked', question: 'Main conflicts with the branch of plan <plan id> in <files>. Merge main into selfwind/<plan id> first?', recommendation: 'Run the plan again: the factory merges main and resolves the conflict before the ship.' }` and run no suite.
- On `current`, go on.

`tested` is then the tree of the merged branch. Leave every pinned line untouched.

Tests in `test/ship.test.ts`:
- Replace `a conflict fails at merge, leaves the tree clean and main where it was` with `conflict parks: main that conflicts with the branch parks before the suite`. The state is `parked`, the question names `shared.txt`, main is unmoved, the root status is clean, and the suite did not run.
- Add `behind main: the suite runs on the branch with main merged in`. Commit a file to main after `makeBranch`. Use a suite that exits 0 only when that file exists in its cwd. The ship is `shipped`, and `tested` equals the tree of the new main.
- Keep every other test green.

### t4

In `runPlan` (`src/run.ts`):

1. Import `catchUp` from `./catchup.ts`. In the outer loop, right after `currentCp = cp.id;` and before the checkpoint's tasks are read, call `await catchUp({ root, planId, checkpoint: cp.id, start, seats, config, now, sleep, log })`. On `parked`, call `dropAllScratch()` and return `{ state: 'parked', checkpoint: cp.id, tasks: [], question, recommendation }`. Otherwise go on. This runs before the re-plan for an answer or replies, so a plan that comes back after an answer starts from the newest main.
2. In `reviewStep`, keep `base` as it is. Compute the paths the checkpoint's own commits touch: `git log --first-parent --no-merges --name-only --format= <base>..HEAD` in the work tree. Split on line breaks, drop empty lines and `planFile`, remove duplicates. Use exactly these paths as the pathspec of both the `diff` and the `--name-only` call, in place of `-- . :(exclude)<planFile>`. When the list is empty, the diff is `''` and no file is shown. Main's changes brought in by a catch-up merge then never reach the reviewer.

Do not change or repeat any pinned line.

Tests in `test/run.test.ts`:
- `behind main: main is merged into the plan branch before the next checkpoint`. Use a plan with two open checkpoints. The fake builder of the c1 task commits `main.txt` to main in the root (with the test's `git`) while it builds. The c2 builder's `cwd` holds `main.txt`, and the branch has a commit `selfwind: p1 merge main`.
- `own changes: the review of a checkpoint after a catch-up shows only the plan's own files`. In the same setup, the c2 reviewer prompt does not contain `main.txt` and does contain c2's own file.

### t5

In `carry` (`src/cmd/start.ts`), just before `return shipIt(root, planId, d, ledger);`, call `catchUp({ root, planId, checkpoint: '', start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log })`. Write the object so that the call holds no `log: d.log });` text: that text is pinned and must stay unique. On `parked`, add the question `{ id: 'park-main', question, recommendation }` with `addQuestions` and return `parkedState(root, planId, d.log)`. Otherwise ship. Do not change any pinned line.

Tests in `test/start.test.ts`:
- `before the ship: carry merges main into the branch before the ship`. Use the harness, with the fake builder committing a file to main in the root during the build. The plan ships, and main holds a commit `selfwind: <plan> merge main` that is reachable from the ship merge.
- `before the ship conflict: a conflict with main becomes a resolve session, not a park`. The builder build and main both change `shared.txt`. The fake builder called with a prompt holding `## Resolve the merge of main` writes the resolved file. The result is `shipped`, and there is one builder call with that prompt.

## Checkpoints

```json
[
  {"id": "c1", "title": "Main merges into a plan branch, and a conflict gets one resolve session", "delivers": "mergeMain merges the newest main into a plan branch, or does nothing when the branch is up to date; catchUp turns a conflict into one builder session proved by the suite; selfwind ship runs its suite on the branch with main merged in and parks on a conflict instead of failing at the merge.", "use": ["node", "--test", "test/tree.test.ts", "test/catchup.test.ts", "test/ship.test.ts"], "status": "open", "commit": null, "evidence": null},
  {"id": "c2", "title": "Every checkpoint and every ship starts from the newest main", "delivers": "runPlan catches up before every checkpoint and after an answer, the reviewer sees only the plan's own changes, and carry catches up before the ship, so a conflict becomes a resolve session instead of a park.", "use": ["node", "--test", "test/*.test.ts"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

Within c1, t1 goes first, then t2 and t3 run side by side. In c2, t4 and t5 run side by side: they own different files, and both use `catchUp` from c1. No step needs a human.

## The proof

```json
[
  {"id": "tree-main-merged", "task": "t1", "claim": "A plan branch behind main gets main merged in as one merge commit whose second parent is main.", "test": ["node", "--test", "--test-name-pattern", "main merged in", "test/tree.test.ts"], "mutation": {"file": "src/tree.ts", "intent": "Run the merge with --ff-only instead of --no-ff, so a diverged branch does not get main.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "tree-no-empty-merge", "task": "t1", "claim": "A branch already up to date gets no merge commit and the state current.", "test": ["node", "--test", "--test-name-pattern", "no empty merge", "test/tree.test.ts"], "mutation": {"file": "src/tree.ts", "intent": "Drop the is-ancestor check, so an up-to-date branch is reported as merged.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "tree-main-conflict", "task": "t1", "claim": "A conflict is aborted, names the conflicting files and leaves the work tree clean.", "test": ["node", "--test", "--test-name-pattern", "main conflict", "test/tree.test.ts"], "mutation": {"file": "src/tree.ts", "intent": "Leave out the merge --abort after a conflict when keep is not set.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "catchup-resolve", "task": "t2", "claim": "A conflict runs one builder session in the plan worktree, and the merge lands when the suite is green.", "test": ["node", "--test", "--test-name-pattern", "resolve task", "test/catchup.test.ts"], "mutation": {"file": "src/catchup.ts", "intent": "Call mergeMain without keep before the session, so the conflict is aborted and there is no merge to commit.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "catchup-park", "task": "t2", "claim": "A resolve the suite fails parks with the files named and puts the branch back where it was.", "test": ["node", "--test", "--test-name-pattern", "resolve fails", "test/catchup.test.ts"], "mutation": {"file": "src/catchup.ts", "intent": "Treat a red suite run after the resolve as green.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "catchup-merged", "task": "t2", "claim": "A clean merge of main is committed and logged in one line.", "test": ["node", "--test", "--test-name-pattern", "catch up merged", "test/catchup.test.ts"], "mutation": {"file": "src/catchup.ts", "intent": "Leave out the log line of a clean merge.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "ship-behind-main", "task": "t3", "claim": "The ship suite runs on the plan branch with the newest main merged in.", "test": ["node", "--test", "--test-name-pattern", "behind main", "test/ship.test.ts"], "mutation": {"file": "src/ship.ts", "intent": "Leave out the mergeMain call before the suite.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "ship-conflict-park", "task": "t3", "claim": "Main that conflicts with the branch parks the ship before the suite, naming the files.", "test": ["node", "--test", "--test-name-pattern", "conflict parks", "test/ship.test.ts"], "mutation": {"file": "src/ship.ts", "intent": "Go on to the suite after a conflict instead of returning parked.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-behind-main", "task": "t4", "claim": "Main is merged into the plan branch before the first task of the next checkpoint.", "test": ["node", "--test", "--test-name-pattern", "behind main", "test/run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Leave out the catchUp call at the start of a checkpoint.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-own-changes", "task": "t4", "claim": "The review diff of a checkpoint after a catch-up holds only the plan's own files.", "test": ["node", "--test", "--test-name-pattern", "own changes", "test/run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Drop --no-merges from the git log that collects the checkpoint's paths.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "carry-before-ship", "task": "t5", "claim": "carry merges main into the plan branch before the ship, and a conflict becomes a resolve session instead of a park.", "test": ["node", "--test", "--test-name-pattern", "before the ship", "test/start.test.ts"], "mutation": {"file": "src/cmd/start.ts", "intent": "Leave out the catchUp call before shipIt.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
]
```

## Review and hand over

- Check that only the factory merges main, in `mergeMain` and `catchUp`. No brief tells an agent to run git, and the resolve brief says not to.
- Check that the merge is always `--no-ff`, that an up-to-date branch gets no commit, and that a clean merge writes exactly one log line.
- Check that a conflict parks only after the resolve session or its suite fails, and that the branch is then back at its HEAD from before the merge with a clean work tree.
- Check that the reviewer never sees files that only main changed.
- Check that every pinned line is unchanged and still occurs once in its file.
- Hand over: `npm test` green. In the summary, name the new log lines (`merged main into ...`, `main conflicts with ...`, `resolved main into ...`) and the new question id `park-main`.
