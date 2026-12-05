# Bug: a re-plan keeps the first round's changes on files that no task of the new plan owns

## Goal

When a lead's re-plan of a checkpoint is accepted, `replan` in `src/run.ts` calls `resetWork(work)`, which drops only uncommitted work. It then commits the new plan file on top of the branch. Tasks that were promoted in the first round have already been committed. So their changes stay on the plan branch, even on files that no task of the new plan owns. Every later review then sees an out-of-scope diff, and the suite stays red. Plan 0063 hit this on 2026-12-04 with `src/ship.ts` and `test/ship.test.ts`.

After this fix, the accepted re-plan finds every file the branch changed since the checkpoint started. The start is the commit of the checkpoint before it, or else the fork point from the root's HEAD, the same base the review diff uses. Each of those files that no task of the new plan owns goes back to its content at that start, in the same commit as the new plan. A file the checkpoint added is removed. A file that a task of the new plan owns keeps its change, and so does the plan file.

The fix is done when a test re-plans a checkpoint whose first round changed a file the new plan does not own, that file has its old content in the re-plan commit, an owned file keeps its change, and `npm test` passes.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies. Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`.
- `src/run.ts`:
  - `replan` (lines 421-467) is where the fix goes. The accepted branch is lines 451-459: `resetWork(work); saveText(accepted.text); stage(work, [planFile]); commit(...)`. The cause is that nothing there touches the commits that the first round made since the checkpoint started.
  - `reviewStep` line 319 computes the checkpoint's start: `prev?.commit ?? git(work, ['merge-base', 'HEAD', git(root, ['rev-parse', 'HEAD']).trim()]).trim()`, where `prev` is the checkpoint before `cp` in the plan.
- `src/tree.ts`: `git`, the private `succeeds`, `resetWork`, `stage`, `commit`.
- `src/replan.ts`: `acceptReplan` returns `{ text }` for an accepted plan. It already refuses a reply that changes the checkpoint ids or any done checkpoint. This file does not change.
- `src/plan.ts`: `loadPlan(text)` returns `{ plan, errors }`. Each `plan.tasks[i].owns` is a list of relative paths with forward slashes.
- `src/moves.ts`: a task that fails at the top of the ladder with `replans === 0` gives the `re-plan` move. With one ladder level, a failed review gives a re-plan at once.
- `test/run.test.ts`:
  - Helpers: `planFor`, `makeRepo`, `withRepo`, `ladderCfg`, `ONE_LEVEL`, `TWO_TASKS`, `reply`, `verdict`, `normal`, `fakeStart`, `runOpts`, `moduleSource`, `writeBuild`, `git`, `exists`.
  - `planFor` takes `{ cps, tasks }`, and each task `tN` owns `src/tN.js` and `test/tN.test.js`.
  - Patterns to follow: the tests `a re-plan that the lead gives is accepted, and the checkpoint starts again from it` and `an accepted re-plan leaves no scratch behind when the checkpoint starts again`.

Pinned lines. This plan replaces no older criterion. These `find` strings of older plans must each still stand exactly once in their file, so no new line may repeat them:
- In `src/tree.ts`: `resetWork(work);`, `dropScratch(root, dir);`, `for (const p of paths) {` (0001), and `if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;` (0003).
- In `src/run.ts`: `const [model, effort] = leads[picked.level];` (0040), `if (outcome === 'limited') {`, `if (findings.length > 0) {` and `if (verdict.pass) { st.review = 'passed'; return; }` (0001), and the other `src/run.ts` finds of plans 0004, 0005, 0017, 0019, 0020, 0021, 0024, 0025, 0027, 0031, 0040, 0049, 0050 and 0066. None of them sits in the lines this plan changes.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"An accepted re-plan puts every file that no task of the new plan owns back to its content at the checkpoint's start, in the re-plan commit","owns":["src/run.ts","src/tree.ts","test/run.test.ts"],"waits":[],"why":"The reproducing test, the restore helper and its call in replan are one change.","rules":[{"rule":"In the re-plan commit, every file that the branch changed since the checkpoint started and that no task of the new plan owns has its content from the checkpoint's start, and a file that the checkpoint added with no owner in the new plan is gone.","test":"re-plan restore: a file that the first round changed and no task of the new plan owns has its content from the checkpoint start in the re-plan commit"},{"rule":"In the re-plan commit, a file that the first round changed and that a task of the new plan owns keeps that change.","test":"re-plan keep: a file that the first round changed and a task of the new plan owns keeps its change in the re-plan commit"},{"rule":"In the re-plan commit, a file that the first round changed and that only a task of a later checkpoint of the new plan owns keeps that change.","test":"re-plan keep later: a file that the first round changed and a task of a later checkpoint of the new plan owns keeps its change in the re-plan commit"}]}
]
```

### t1

This task adds the test that fails on the current main and makes the smallest fix. On main, the re-plan commit still holds the first round's `src/t1.js` and `test/t1.test.js`, so `re-plan restore` is red.

**`src/tree.ts`**, one new export:

```ts
// Puts every file changed between base and HEAD that keep does not name back to its content at base, and stages it.
export function restoreUnowned(work: string, base: string, keep: string[]): void;
```

- The changed paths come from `git(work, ['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '-z', base, 'HEAD'])`. Its output ends each path with a `\0`.
- Skip each path that `keep` holds.
- For each remaining path:
  - When `base:<path>` exists (`succeeds(work, ['cat-file', '-e', `${base}:${path}`])`), run `git(work, ['checkout', base, '--', path])`. This sets the index and the work tree.
  - Otherwise, run `git(work, ['rm', '-q', '--', path])`.
- Name the loop variable something other than `p` over `paths`. No new line may repeat a pinned line of Read first.

**`src/run.ts`**:
- Add a closure `baseOf(plan: Plan, cpId: string): string` that holds the expression of line 319. Line 319 in `reviewStep` becomes `const base = baseOf(plan, cp.id);`.
- In `replan`, in the accepted branch, the order is:
  1. `const base = baseOf(loadCurrent(), cp.id);` before `saveText`.
  2. `resetWork(work);` and `saveText(accepted.text);`, as today.
  3. One line: `const keep = [planFile, ...(loadPlan(accepted.text).plan?.tasks ?? []).flatMap((t) => t.owns)];`. `keep` covers every task of the new plan, in any checkpoint.
  4. One line: `restoreUnowned(work, base, keep);`
  5. `stage(work, [planFile]);` and `commit(work, \`selfwind: ${planId} ${cp.id} re-plan\`);`, as today, so the restore and the new plan land in one commit.
- Import `restoreUnowned` from `./tree.ts`. Nothing else in `src/run.ts` changes.

**`test/run.test.ts`**, three new tests:

Scenario A, for `re-plan restore` and `re-plan keep`. Write it once as a helper that returns the root's re-plan commit, or run it in each test:
- **Repo**: `withRepo({ [PLAN]: planFor(TWO_TASKS), 'src/t1.js': moduleSource('t1', 0) }, ...)` with `ladderCfg(ONE_LEVEL)`. So `src/t1.js` exists before the checkpoint, and `test/t1.test.js` does not.
- **First round, before any lead call**:
  - Builders use `normal`, except that t2 writes `moduleSource('t2', 1, '// first round\n')` through `writeBuild`. So both tasks are promoted and committed.
  - The first review fails with `verdict(false, ['t1: wrong scope'])`. With one ladder level, that gives a re-plan.
- **The lead's reply**: `planFor({ cps: [{ id: 'c1' }], tasks: [{ id: 't2', cp: 'c1' }] })`, a plan in which no task owns `src/t1.js` or `test/t1.test.js`.
- **After the re-plan**: builders use `normal` and reviews pass, so the run ends with `{ state: 'done' }`.
- **Finding the commit**: the re-plan commit is the line of `git(root, ['log', '--format=%H %s', 'selfwind/p1'])` whose subject is `selfwind: p1 c1 re-plan`.
- **`re-plan restore: a file that the first round changed and no task of the new plan owns has its content from the checkpoint start in the re-plan commit`**:
  - `git show <sha>:src/t1.js` equals `moduleSource('t1', 0)`.
  - `exists(root, \`${sha}:test/t1.test.js\`)` is false.
- **`re-plan keep: a file that the first round changed and a task of the new plan owns keeps its change in the re-plan commit`**: `git show <sha>:src/t2.js` contains `// first round`.

Scenario B, for `re-plan keep later`:
- **Repo**: `withRepo({ [PLAN]: planFor({ cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't1', cp: 'c1' }, { id: 't2', cp: 'c1' }, { id: 't3', cp: 'c2' }] }), 'src/t1.js': moduleSource('t1', 0) }, ...)` with `ladderCfg(ONE_LEVEL)`.
- **First round**: builders use `normal`, except that t1 writes `moduleSource('t1', 1, '// first round\n')` through `writeBuild`. The first review of c1 fails with `verdict(false, ['t1: wrong scope'])`.
- **The lead's reply**: `planFor({ cps: [{ id: 'c1' }, { id: 'c2' }], tasks: [{ id: 't2', cp: 'c1' }, { id: 't1', cp: 'c2' }, { id: 't3', cp: 'c2' }] })`, so only a task of c2 owns `src/t1.js`.
- **After the re-plan**: builders use `normal` and reviews pass, so the run ends with `{ state: 'done' }`.
- **`re-plan keep later: a file that the first round changed and a task of a later checkpoint of the new plan owns keeps its change in the re-plan commit`**: in the commit with subject `selfwind: p1 c1 re-plan`, `git show <sha>:src/t1.js` contains `// first round`.

**Existing tests**: the re-plan tests in this file stay as they are and must still pass.

## Checkpoints

```json
[
  {"id":"c1","title":"A re-plan drops the first round's changes on files the new plan does not own","delivers":"When a re-plan is accepted, every file that the plan branch changed since the checkpoint started and that no task of the new plan owns goes back to its content at the checkpoint's start, in the re-plan commit. Files that the new plan owns keep their changes, so later reviews no longer see an out-of-scope diff left by the first round.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-replan-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'run'],{cwd:dir,env:env,encoding:'utf8',timeout:60000});fs.rmSync(dir,{recursive:true,force:true});if(r.status!==0||!r.stdout.includes('nothing to run')){console.error(r.status,r.stdout,r.stderr);process.exit(1);}console.log(r.stdout.trim());"],"status":"done","commit":"2922fb02d4b79bec484f6dd8346ecf0c6e7b0e05","evidence":"2026-12-05T03:25:57.978Z: 3 of 3 criteria proved. Tokens 417981, wall clock 496 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."}
]
```

## How it runs

There is one checkpoint with one task. t1 adds the reproducing test, the `restoreUnowned` helper in `src/tree.ts`, and its call in the accepted branch of `replan`.

Decisions this plan settles:
- **Where the checkpoint starts.** The same base the review diff uses: the commit of the checkpoint before it, or else the fork point from the root's HEAD. One closure now gives it to both, so the review and the restore can never disagree.
- **What counts as owned.** Every file that any task of the new plan owns, in any checkpoint, plus the plan file itself. The goal names the new plan's tasks, not only those of this checkpoint.
- **A file the checkpoint added.** It has no content at the start, so it is removed.
- **One commit.** The restore is staged before the existing `stage` and `commit` of the new plan, so both land in the `selfwind: <plan> <cp> re-plan` commit.

The use command runs the real `bin/selfwind.ts run` in a temp folder that is also its home. That loads `src/run.ts` and `src/tree.ts` through the real entry point and shows that `run` still works. A real re-plan needs a lead seat that no agent holds. The tests with a fake session prove the restore. `npm test` must pass after the checkpoint.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"After an accepted re-plan, a file that the first round changed and no task of the new plan owns has its content from the checkpoint's start in the re-plan commit.","test":["node","--test","--test-name-pattern","re-plan restore","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Delete the restoreUnowned call in the accepted branch of replan, so the re-plan commit keeps the first round's changes.","find":"restoreUnowned(work, base, keep);","replace":"void keep;"},"status":"passed","evidence":"2026-12-05T03:24:30.507Z test 3988 ms, changed run exit 1"},
  {"id":"replan-keep","task":"t1","claim":"After an accepted re-plan, a file that a task of the new plan owns keeps the first round's change.","test":["node","--test","--test-name-pattern","re-plan keep:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Make the keep list of the accepted re-plan hold only the plan file, so owned files go back too.","find":".plan?.tasks ?? []).flatMap((t) => t.owns)];","replace":".plan?.tasks ?? []).slice(0, 0).flatMap((t) => t.owns)];"},"status":"passed","evidence":"2026-12-05T03:24:38.097Z test 3737 ms, changed run exit 1"},
  {"id":"replan-keep-later","task":"t1","claim":"After an accepted re-plan, a file that only a task of a later checkpoint of the new plan owns keeps the first round's change.","test":["node","--test","--test-name-pattern","re-plan keep later","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Make the keep list of the accepted re-plan take only the tasks whose checkpoint is cp.id, so a file owned in a later checkpoint goes back.","find":".plan?.tasks ?? []).flatMap((t) => t.owns)];","replace":".plan?.tasks ?? []).filter((t) => t.checkpoint === cp.id).flatMap((t) => t.owns)];"},"status":"passed","evidence":"2026-12-05T03:24:48.875Z test 5330 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against the task section and checks these points:
- `src/replan.ts`, `src/moves.ts` and `src/promote.ts` are unchanged.
- In `src/run.ts`, only these lines change: the new `baseOf` closure, line 319 calling it, the accepted branch of `replan`, and the import.
- The restore runs after `resetWork` and before the one re-plan commit.
- Every pinned line in Read first still stands exactly once in its file.
- The plan file and every file that a task of the new plan owns, in any checkpoint, are never restored.

The driver runs the checkpoint's use command, then `npm test`. The hand-over tells the owner:
- An accepted re-plan now resets the files that the new plan gives no task to their content at the checkpoint's start, in the re-plan commit. A file the checkpoint added is removed.
- Files that the new plan owns, in any checkpoint, keep the first round's work.
- Plan 0063's kind of loop, a review that fails on an out-of-scope diff the new plan never asked for, no longer happens.
