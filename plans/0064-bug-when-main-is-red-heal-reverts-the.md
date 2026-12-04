# Bug: heal reverts the ship it tested, not the newest merge at the tip of main

## Goal

When the suite on main is red twice, heal should revert the ship merge it actually tested. Today it doesn't. `heal` in `src/heal.ts` notes the commit of main as `sha` and runs the suite on it twice. Then `revertShip` calls `lastShip(root)`, and `lastShip` takes the newest first-parent merge of `HEAD` (`src/heal.ts:55`), which is main as it is *now*. If someone merges into main while the suite runs, as with e057e08 on 2026-12-04, that newer merge is no ship. Heal then reports "no ship to revert" and the ship it found red (402c48c) stays on main.

The fix is to give `lastShip` the sha that heal tested and start the search there. It takes the newest first-parent merge of that sha, or the sha itself when it is a merge. If that merge is a ship that has not been reverted on main since, heal reverts it on the current main, even when other commits came after it. A revert that conflicts still aborts and returns the error, as today. The flaky ledger line also looks up the plan from the tested sha. `release` keeps searching from `HEAD`, because there is no tested sha in that path.

The rule "the newest merge must be a ship, otherwise nothing is reverted" stays as it is. A hand merge as the newest merge of the tested sha still gives "no ship to revert", so the test 'no ship: …' keeps passing. The EPERM failures in the two red runs are the flaky-test bug of plan 0062 and are not part of this plan.

## Read first

- `src/heal.ts`: `lastShip` (line 54), `revertShip` (line 74), and `heal`, which fixes `sha` at line 136 and uses `lastShip` / `revertShip` at lines 156 and 162.
- `test/heal.test.ts`: the helpers `makeRepo`, `ship`, `sh`, `head`, `scriptFile`, `outFile`, `cfg`, `read`, `ledgerFile`, and the existing heal, revert, flaky and lastShip tests. They must all still pass unchanged.
- `plans/0001-the-loop.md`: `revertShip` is specified at its line 873 and 893, and `heal` calls it at its line 907.
- Pinned lines:
  - `const rv = revertShip(root, detail, now());` in `src/heal.ts`, pinned by `heal-revert` of `0001-the-loop` (`plans/0001-the-loop.md`, criteria list). This plan changes that line to `const rv = revertShip(root, detail, now(), sha);`. The line must stand exactly once in `src/heal.ts`.
  - `plans/0041-bug-one-red-suite-run-reverts-or-stops-a.md` and `plans/0061-skip-the-second-suite-run-after-a-ship.md` quote the same line in their text. Their criteria are not known to pin it; the reviewer confirms that no criterion of theirs does.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"lastShip and revertShip search from the sha heal tested","owns":["src/heal.ts","test/heal.test.ts","plans/0001-the-loop.md"],"waits":[],"why":"The bug sits in one function and its two callers in heal; the tests that pin it live with the other heal tests. The pinned line of 0001 changes here, so its plan file is owned here too and gets its Replaced entry in the same commit."}
]
```

### t1

Signatures (both new parameters are optional, so `release` and the existing tests keep working):

- `export function lastShip(root: string, from = 'HEAD'): { merge: string; plan: string; planFile: string | null } | null`
- `export function revertShip(root: string, why: string, now: number, from = 'HEAD'): { merge: string; plan: string; pushed: boolean } | { error: string }`

Rules:

- `lastShip` runs `git rev-list --first-parent --merges -n 1 <from>` instead of `... HEAD`. If `from` is itself a merge, that merge is the result.
- Leave the subject check (`SHIP`) and the `Plan:` line parsing as they are. A newest merge that is no ship still returns null.
- The "reverted since" check still reads `${merge}..HEAD`, where HEAD is the current main. A revert that landed after the tested sha also counts.
- `revertShip` passes `from` to `lastShip`. Then it runs `git revert -m 1 --no-edit <merge>` on the current checked-out main, as today, even when commits came after the merge. When the revert fails, keep today's `revert --abort` and the `revert failed: …` error. Reopen, drop the worktree, delete the branch and push as today.
- In `heal`, the line is exactly `const rv = revertShip(root, detail, now(), sha);`, and the flaky ledger line calls `lastShip(root, sha)`. Do not add a local `revertShip` that shadows the export, and do not add an alias for `sha`. The old line `const rv = revertShip(root, detail, now());` must be gone from `src/heal.ts`.
- Don't change `release`. It calls `revertShip` without `from`.
- In `plans/0001-the-loop.md`, append to `## Replaced` (the last section of that file) this line: `- heal-revert, replaced by 0064: heal calls revertShip(root, detail, now(), sha) with the sha it ran the suite on, so the pinned line is const rv = revertShip(root, detail, now(), sha);`. Change nothing else in that file.

Add three tests to `test/heal.test.ts`. Keep every existing test unchanged and passing. Clean up repos, counter files and scripts in `finally`, as the other tests do.

**Test 1, the reproducing test.** Its name contains `lands on main during the suite run`. Suggested name: `revert: a merge that lands on main during the suite run does not hide the tested ship`.

1. Before heal runs, use `makeRepo()` and `ship(repo)` and record the ship merge sha.
2. Make a branch `side` from main that adds `other.txt` with one commit, then check main out again. Don't merge it yet.
3. Write a suite script with `scriptFile`. It gets the counter file and the repo root as arguments. On its first run (no counter file) it writes the counter file and runs `git merge --no-ff -q -m "Merge side by hand" side` in the root with `child_process.spawnSync('git', [...], { cwd: root })`. Every run exits 1. The suite runs in the detached heal worktree, so the merge lands on main in the root after heal has fixed `sha`.
4. `await heal({ root, config: cfg({ suite: [process.execPath, script, counter, root] }) })`.
5. Assert:
   - `res.state === 'reverted'` and `res.merge` is the ship sha.
   - `feature.txt` is gone from the root and `other.txt` is still there.
   - `git log --format=%s` on main contains `Merge side by hand` and `Revert "selfwind: ship p1"`.

Before the fix, this test gets `state: 'red'` with detail `no ship to revert`.

**Test 2, the flaky ledger reads the tested sha.** Its name contains `ledger names the tested ship`. Don't put the words `lands on main during the suite run` in this name. Suggested name: `flaky: the ledger names the tested ship when a hand merge comes in during the run`.

1. Use `makeRepo()`, `ship(repo)`, and a `side` branch with `other.txt`, as in test 1.
2. The suite script gets the counter file and the root as arguments. On its first run (no counter file) it writes the counter file, runs `git merge --no-ff -q -m "Merge side by hand" side` in the root, prints `not ok 1 - the flaky one` and exits 1. On any later run it exits 0.
3. `await heal({ root, config: cfg({ suite: [process.execPath, script, counter, root] }), now: () => 1000 })`.
4. Assert:
   - `res` deep-equals `{ state: 'green', main }`.
   - `git log --format=%s` on main contains `Merge side by hand`, so the hand merge is the newest merge of HEAD.
   - The flaky entries of `read(ledgerFile(root))` deep-equal `[{ kind: 'flaky', at: 1000, plan: 'p1', where: 'heal', tests: 'the flaky one' }]`.

When the ledger line looks up the plan from HEAD, the plan is `''`, because the newest merge of HEAD is the hand merge.

**Test 3, a revert after the tested sha still counts.** Its name contains `reverted on main after the tested sha`. Suggested name: `lastShip: a ship reverted on main after the tested sha is not given again`.

1. Use `makeRepo()` and `const merge = ship(repo)`.
2. `revertShip(root, 'why', Date.now())`. This puts a revert commit (and a reopen commit) on main after `merge`.
3. Assert `lastShip(root, merge)` is `null`, and `lastShip(root, 'HEAD')` is `null` too.

When the "reverted since" check reads `${merge}..${from}` instead of `${merge}..HEAD`, the range is empty for `from = merge`, and `lastShip(root, merge)` returns the ship again.

## Checkpoints

```json
[
  {"id":"c1","title":"heal reverts the ship it tested","delivers":"A red main whose tested commit is a ship gets that ship reverted, even when an unrelated merge landed on main during the suite run; that unrelated merge stays on main, and a flaky run names the tested ship in the ledger.","use":["node","--test","test/heal.test.ts"],"status":"done","commit":"105caaf38f67aa467abcd49d51dc88fdf08919cf","evidence":"2026-12-04T15:28:05.258Z: 3 of 3 criteria proved. Tokens 1261587, wall clock 991 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."}
]
```

## How it runs

One checkpoint with one task. t1 changes `src/heal.ts`, adds the three tests to `test/heal.test.ts`, and appends the Replaced line to `plans/0001-the-loop.md`, all in the same commit. The driver runs each criterion, applies its mutation to confirm its test turns red, and then runs `npm test` before it ships. Nothing here needs the human.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"When a merge lands on main while heal runs the suite, heal still reverts the ship it tested and keeps the unrelated merge.","test":["node","--test","--test-name-pattern","lands on main during the suite run","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"lastShip passes 'HEAD' instead of from to git rev-list, so it looks for the newest merge at the tip of main again.","find":"'-n', '1', from])","replace":"'-n', '1', 'HEAD'])"},"status":"passed","evidence":"2026-12-04T15:25:48.454Z test 4503 ms, changed run exit 1"},
  {"id":"flaky-ledger","task":"t1","claim":"A flaky heal run records the plan of the tested ship in the ledger, even when a hand merge landed on main during the run.","test":["node","--test","--test-name-pattern","ledger names the tested ship","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"The flaky ledger line in heal calls lastShip(root) instead of lastShip(root, sha), so it looks up the plan from HEAD.","find":"plan: lastShip(root, sha)?.plan","replace":"plan: lastShip(root)?.plan"},"status":"passed","evidence":"2026-12-04T15:25:55.055Z test 3221 ms, changed run exit 1"},
  {"id":"reverted-since","task":"t1","claim":"lastShip gives no ship when the merge of the tested sha was reverted on main after that sha.","test":["node","--test","--test-name-pattern","reverted on main after the tested sha","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"The reverted-since log in lastShip reads ${merge}..${from} instead of ${merge}..HEAD, so a revert after the tested sha is not seen.","find":"${merge}..HEAD","replace":"${merge}..${from}"},"status":"passed","evidence":"2026-12-04T15:26:00.007Z test 2573 ms, changed run exit 1"}
]
```

## Review and hand over

- Check that the reviewer sees `lastShip` start its search from the tested sha, while the "reverted since" check still reads up to the current `HEAD`.
- Check that `heal` calls `revertShip(root, detail, now(), sha)` exactly, with no shadowing local function and no alias, and that `lastShip(root, sha)` is used in the flaky ledger line.
- Check that `plans/0001-the-loop.md` gained only the Replaced line for `heal-revert`, and that the pinned line `const rv = revertShip(root, detail, now());` no longer stands in `src/heal.ts`.
- Check that `release` still calls `revertShip` without `from`, and that every existing test in `test/heal.test.ts` passes unchanged.
- Check that no criterion of `0041` or `0061` pins the old heal line. Both plans quote it, and this plan did not read their criteria in full.
- `npm test` passes. A red run caused by EPERM on a temp folder belongs to plan 0062 and is no reason to change this plan.
- In the hand-over, record that a hand merge as the newest merge of the tested sha still gives "no ship to revert" by design.
