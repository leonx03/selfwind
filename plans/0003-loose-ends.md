# Plan 0003: loose ends

## Goal

Close the loose ends that the first real run on this repo showed, and add no feature. After this plan the suite gives the same answer under load as alone, so a ship is never stopped or reverted by a test that only lost a race. A finished ship leaves no worktree and no branch of its plan behind, on the machine or on the remote, and a plan that was tidied up still ships as "already". `selfwind run` treats a plan with an open question the way `selfwind start` does: it leaves the plan alone, and a park of its own is written down so `selfwind status` shows it.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell (`shell: false`, `windowsHide: true`).
  - No secret-shaped literal in the repo, tests included.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test files while you build. The driver runs the whole suite.
  - Every line under "Pinned lines" below stays in its file exactly as it is, exactly once. Earlier plans prove their claims by changing these lines, so a second copy or a reworded copy breaks their proof. Give a new call that would repeat such a line another variable name.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails. Check both before you reply.
- Pinned lines, by file:
  - `src/tree.ts`: `resetWork(work);`, `dropScratch(root, dir);`, `for (const p of paths) {`
  - `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });` and `config.gates.includes('merge') || shippedBefore`
  - `src/cmd/ship.ts`: `const s = await ship({ root, planFile, approved, log: out });` and `if (s.already && !approved.includes('release')) return 0;`
  - No test that exists today is renamed: earlier plans find their tests by name.
- Facts checked on 2026-11-30 (Windows 11, Node 24.19.0, git 2.55), with no system and no global git config, as the proof runs every test:
  - A fixture repo's first branch is `master` there and may be `main` elsewhere, so code and tests read the name and never write it. A commit in a fixture passes its own identity (`git -c user.name=test -c user.email=test@example.invalid commit`) or sets `user.name` and `user.email` in the fixture's config.
  - A test gets a remote that reads as GitHub and lands in a local bare repo with `git config url.<path of the bare repo>.insteadOf https://github.com/acme/demo` and `git remote add origin https://github.com/acme/demo`. `test/ship.test.ts` has this as `githubRemote`.
  - `git branch -D <branch>` exits 1 while a worktree has that branch checked out (`cannot delete branch ... used by worktree`). After `git worktree remove --force <dir>` it deletes the branch, and `git worktree list` prints one line.
  - `git merge-base --is-ancestor <branch> HEAD` exits 0 when HEAD holds the branch, 1 when it does not, and 128 when the branch does not exist.
  - `git log --first-parent --format=%H%x09%s <ref>` prints one line per commit, newest first: the full hash, a tab, the subject.
  - `git revert -m 1 --no-edit <merge>` makes a commit with the subject `Revert "<the merge's subject>"` and a message (`git log -1 --format=%B`) that holds `This reverts commit <the merge's full hash>`.
  - `git push origin --delete refs/heads/<branch>` deletes the branch on the remote and exits 0. With `git config receive.denyDeletes true` in the bare repo it exits 1 (`deletion prohibited`), the branch stays, and every other push still works.
  - `node bin/selfwind.ts demo --adapter fake --ship` exits 0 on main today, in a few seconds and with no real session.
- Found on 2026-11-30: in 1 of 5 runs of the whole suite the test `session deadline: a session past its deadline is killed and reported as timed out` in `test/adapter.test.ts` failed after 2151 ms. Run alone it passed 8 of 8 times. The cause, found the same day: no assertion fails. The test's own cleanup, `rmSync` of its temp directory right after the session was killed, throws `EPERM`, because on Windows a killed process reads as gone a moment before it lets go of its working directory. Run in a loop beside suite runs the test failed 12 of 340 times this way, and two tests of `test/proof.test.ts` failed the same way once each in 22 suite runs.
  - `rmSync` with `maxRetries: 5, retryDelay: 200` does not help on this Node: with a live process in the directory it throws `EPERM` after 1 ms.
  - A loop that calls `rmSync(dir, { recursive: true, force: true })` again every 50 ms removed the directory as soon as the process had ended (1237 ms, 21 tries), and gave up with `EPERM` after 309 ms when it was allowed 300 ms.
  - `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)` waits 50 ms without a promise, so it works inside a `finally`.
  - `rmSync` on a path that holds a null character throws at once with the code `ERR_INVALID_ARG_VALUE`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Cleanup that waits for a killed process","owns":["test/fixtures/rm.ts","test/rm.test.ts","test/adapter.test.ts","test/proof.test.ts","test/session.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c2","title":"Tidy up after a finished ship","owns":["src/tree.ts","src/ship.ts","src/cmd/ship.ts","test/tree.test.ts","test/ship.test.ts","test/ship-cmd.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c2","title":"Run and the open questions","owns":["src/cmd/run.ts","test/run-cmd.test.ts"],"waits":[],"why":""}
]
```

### t1

A test that kills a process tree cleans up through one helper, which waits for the dying process to let go of its directory. No source file changes, and no test is renamed: earlier plans find their tests by name.

`test/fixtures/rm.ts`, new:

```ts
// Removes a directory tree. On Windows a process that was just killed can hold its working directory for a moment.
export function removeDir(dir: string, waitMs: number = 5000): void;
```

1. `const started = Date.now();` and then a loop. In its `try`: `rmSync(dir, { recursive: true, force: true });` and `return`.
2. In its `catch`, with `code` the `code` of the error when that is a string and `''` otherwise, on a line of its own: `if (!RETRY.includes(code) || Date.now() - started >= waitMs) throw e;`. `const RETRY = ['EPERM', 'EBUSY', 'ENOTEMPTY'];` stands at the top of the file.
3. Then wait 50 ms with the `Atomics.wait` line from Read first, and go round again.
4. A directory that is not there is no error. The `maxRetries` option of `rmSync` is not used.

The three test files. Every removal of a temp directory in them goes through `removeDir`:

- `test/adapter.test.ts`: the `rmSync` in `inDir`.
- `test/proof.test.ts`: every `rmSync` that removes a temp directory, so the file has one way to clean up.
- `test/session.test.ts`: the cleanup helper near the top of the file.

Nothing else in these three files changes: no test name, no deadline, no assertion.

Tests, in the new file `test/rm.test.ts`. Each line is one test; its name starts with the words in quotes. A child that holds a directory is `spawn(process.execPath, ['-e', "require('node:fs').writeFileSync('ready', '1'); setTimeout(() => {}, <ms>)"], { cwd: dir, stdio: 'ignore', windowsHide: true })`, and the test waits until the file `ready` exists before it goes on.

- `held directory: removed once the process ends`: a child that holds the directory for 1200 ms. `removeDir(dir)` returns, the directory is gone, and at least 500 ms have passed.
- `held directory: gives up after the wait with the error`: a child that holds it for 3000 ms. `removeDir(dir, 300)` throws an error whose `code` is `EPERM` or `EBUSY`, not before 300 ms and within 1500 ms. The test then kills the child and cleans up with `removeDir(dir)`.
- `a tree with files and directories is removed`.
- `a directory that is not there is no error`.
- `another error is thrown at once`: a path that holds a null character throws `ERR_INVALID_ARG_VALUE` in less than 50 ms.

The two `held directory` tests run on Windows only (`{ skip: process.platform !== 'win32' }`): elsewhere a directory that a process works in can be removed, so there is nothing to wait for.

### t2

After a ship that is finished, nothing of the plan stays behind: not its worktree, not its branch, not the branch on GitHub. A plan whose branch is gone still ships as "already".

`src/tree.ts`, one new function:

```ts
// Removes the plan's worktree, and its branch when the branch checked out in the root holds it. Never throws.
export function dropWork(root: string, planId: string): void;
```

1. `const work = resolve(root, '.selfwind', 'work', planId);` and `dropScratch(root, work);`. The variable is named `work`, so the pinned line `dropScratch(root, dir);` stays the only one of its kind.
2. `const branch = branchName(planId);` and then, on a line of its own: `if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;`
3. `git branch -D <branch>` in the root, inside a `try` whose `catch` does nothing.
4. Nothing in it throws: not for a missing worktree, not for a missing branch, not for a branch a worktree still holds.

`src/ship.ts`, two changes to `ship`:

- Step 1, no branch. Today it returns `not-ready`. New: when main holds the plan's ship, return `{ state: 'shipped', main, commit: <the hash of mainRef>, already: true, pushed: false }`. Otherwise `not-ready` with `no branch <branch>`, as today. This is decided before `ensureWork`, so no worktree and no branch are made.
  - Main holds the plan's ship when this is true: of the lines of `git log --first-parent --format=%H%x09%s <mainRef>`, the first whose subject equals `selfwind: ship <plan id>` names a commit, and the messages of the newer commits on that first-parent line (`git log --first-parent --format=%B <that hash>..<mainRef>`, read as one text) do not hold `This reverts commit <that hash>`. `lastShip` in `src/heal.ts` reads a revert the same way.
  - Write it as `function shipOn(root: string, mainRef: string, subject: string): string | null`, which gives the hash or `null`, and the step as: `if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };`
  - Inside `shipOn`, the revert check is a line of its own: `if (after.includes(`This reverts commit ${hash}`)) return null;`
- Step 6, the GitHub path. After the pull has brought the merge in and before `pushed = true`, delete the branch on the remote: `gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);`. Its result is not read: a remote that refuses, or one that already deleted the branch, changes nothing. It logs no line.
- The plain-remote path and the no-remote path never pushed the branch, and delete nothing.

`src/cmd/ship.ts`, one change:

- Today's body of `shipPlan` moves, unchanged, into `async function shipSteps(opts: { root: string; planFile: string; approved?: string[]; out: (line: string) => void }): Promise<number>`.
- The new `shipPlan` has the same signature and is exactly:

```ts
export async function shipPlan(opts: { root: string; planFile: string; approved?: string[]; out: (line: string) => void }): Promise<number> {
  const code = await shipSteps(opts);
  if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));
  return code;
}
```

- The tidy prints nothing. Every other exit code keeps the worktree and the branch: parked at a gate, red, failed, not ready, reverted, rolled back.

Not yours: `src/heal.ts`. `revertShip` there already copes with a worktree and a branch that are gone.

Tests. Each line is one test; its name starts with the words in quotes.

`test/tree.test.ts`:

- `drop work: the merged branch and its worktree are gone`: `ensureWork`, a commit in the work, `git merge --no-ff` of the branch in the root, `dropWork`. The directory is gone, `worktreeCount(root)` is 1, the branch does not exist.
- `drop work: a branch that main does not hold stays`: `ensureWork`, a commit in the work, no merge, `dropWork`. The directory is gone and the branch still exists, at the commit it had.
- `drop work: nothing to drop does not throw`: a repo with no worktree and no branch of the plan.
- `drop work: a second call does not throw`.

`test/ship.test.ts`:

- `remote branch: GitHub loses the plan branch after the pull`: the fixture of the test `GitHub: pr create, then pr merge, then the pull; pushed is true`. After the ship the bare repo has no `refs/heads/selfwind/p1`. That older test asserts today that the bare repo still has the branch: turn that one assertion around.
- `remote branch: a remote that refuses the delete still ships`: `git config receive.denyDeletes true` in the bare repo before the ship. The result is `shipped` with `pushed: true`, and the bare repo still has the branch.
- `remote branch: a plain remote is asked for no delete`: the fixture of `a plain remote gets main pushed and pushed is true` with `receive.denyDeletes true`; the bare repo never had the branch and the ship is `shipped`.
- `no branch: main holds the ship, so it is shipped already`: ship once with no remote, `git branch -D selfwind/p1` after removing its worktree, ship again. The result is `shipped` with `already: true` and `pushed: false`, `commit` is the head of main, the ledger still has one `shipped` line, and `.selfwind/work/p1` does not exist.
- `no branch: a reverted ship is not ready`: ship once, `git revert -m 1 --no-edit <the merge>`, remove the worktree and the branch, ship again. The result is `not-ready` with `no branch selfwind/p1`.
- `no branch: a ship of another plan does not count`: main holds a merge with the subject `selfwind: ship p2` and no branch `selfwind/p1`. The result is `not-ready`.
- The test `no branch: not-ready with its name` stays as it is and stays green.

`test/ship-cmd.test.ts`:

- `tidy: a finished ship leaves no worktree and no branch`: `ship` exits 0. `.selfwind/work/p1` does not exist, `git branch --list selfwind/p1` prints nothing, `git worktree list` prints one line.
- `tidy: a ship parked at its release gate keeps the branch`: a config with a `release` command and the gate `release`. `ship` exits 1 and the branch exists. `ship --approve release` exits 0 and the branch is gone.
- `tidy: a red suite keeps the branch and the worktree`: the fixture of `ship command stops on a red suite on the plan branch`.
- These stay as they are and stay green: `ship command merges a green plan once, and a second run says it already did` (its second run now goes through the step with no branch) and `ship command runs the parked release once its gate is approved`.

### t3

`selfwind run` leaves a plan with an open question alone, and writes down a park of its own, as `selfwind start` does.

`src/cmd/run.ts`:

```ts
import type { Config } from '../config.ts';
import type { Start } from '../run.ts';
import type { Seat } from '../seats.ts';

export interface RunDeps { start?: Start; seats?: Seat[]; config?: Config; now?: () => number; sleep?: (ms: number) => Promise<void> }

// Runs one plan and prints its end. Returns the exit code. A throw of runPlan passes through.
export async function runOne(opts: { root: string; planFile: string; prefix?: string } & RunDeps): Promise<number>;
```

`prefix` defaults to `''`. Output goes through the module's `out`, as today. Steps of `runOne`:

1. `const id = planIdOf(planFile);`
2. On a line of its own: `if (parkedPlans(root).includes(id)) return printParked(root, id, prefix);`. `runPlan` is not called.
3. `const r = await runPlan({ root, planFile, start, seats, config, now, sleep, log: (line) => out(`${prefix}${line}\n`) });` with the five values taken from `opts`, `undefined` where none was given.
4. `r.state === 'done'`: print `${prefix}done ${id}` and return 0.
5. Otherwise the run parked. Add the question and write the file, as one statement on a line of its own: `writeQuestions(root, id, addQuestions(readQuestions(root, id), [{ id: `park-${r.checkpoint}`, question: r.question, recommendation: r.recommendation }], (opts.now ?? Date.now)()));`. Then `return printParked(root, id, prefix);`

`function printParked(root: string, id: string, prefix: string): number` prints, for each open question of the plan in the order of the file, the two lines `${prefix}parked ${id} ${q.id}: ${q.question}` and `${prefix}recommendation: ${q.recommendation}`, and returns 1. `parkedPlans`, `readQuestions`, `writeQuestions`, `addQuestions` and `openQuestions` come from `src/align.ts`.

`main`:

- With a plan named: as today up to the check that the file can be read (exit 2 with `cannot read <file>`). Then `return await runOne({ root, planFile: file });` inside today's `try`, whose `catch` prints the message and returns 1.
- With no plan named: as today, with one more rule. `const parked = parkedPlans(root);` is read once before the loop, and after the check for an open checkpoint comes, on a line of its own: `if (parked.includes(planIdOf(file))) { err(`skip ${file}: needs answer\n`); continue; }`
- Each plan that is left runs through `runOne` with the prefix `${id} `, side by side as today. A throw is printed with the prefix and counts as exit code 1.
- Exit codes as today: 0 when every run returned 0, and for `nothing to run`; 1 otherwise.

Edge rules:

- A plan whose questions are all answered is not parked: it runs.
- A second park of the same checkpoint gets the id `park-<checkpoint>-2`: `addQuestions` does that.
- A plan with no open checkpoint is left out before the questions are looked at, with no `skip` line, as today.

Tests, in the new file `test/run-cmd.test.ts`. `test/run.test.ts` shows the fixtures (`planFor`, `makeRepo`, `fakeStart`, `ladderCfg`, `runOpts`), and its test `a task that fails at the top of the ladder is re-planned, and a lead with no plan parks the checkpoint` shows the shortest way to a park. They are not exported: copy what you need. The command line is spawned as `test/run.test.ts` does it, with `process.execPath` and `bin/selfwind.ts`.

- `skip parked: no plan named leaves out a plan with an open question`: a committed plan with an open checkpoint and a questions file with one open question. `selfwind run` exits 0, stdout is `nothing to run`, stderr holds `skip plans/p1.md: needs answer`, and no branch `selfwind/p1` exists.
- `named parked: a named plan with an open question is not run`: the same fixture. `selfwind run plans/p1.md` exits 1, stdout is the two lines of the question, and no branch `selfwind/p1` exists.
- `park written: a run that parks writes its question`: `runOne` with a fake `start` that leads to a park. It returns 1, the questions file has one open question with the id `park-c1` and the question and recommendation that `runPlan` gave, and `statusOf(root)` shows the plan as `Needs answer`.
- `park written: an answered question does not stop the run, and the next park is park-c1-2`: answer the first question in the file with `answerQuestion`, call `runOne` again with the same fake.
- `a run that ends done returns 0 and writes no questions file`: `runOne` with a fake `start` that builds what the plan asks.
- `a plan with no open checkpoint gets no skip line`: a second, finished plan beside the parked one. stderr holds the `skip` line of the parked plan only.
- `a plan that is not committed exits 1 with the message of runPlan`: `selfwind run plans/p1.md` on a plan file that is written and not committed.

## Checkpoints

```json
[
  {"id":"c1","title":"A suite that holds under load","delivers":"The suite gives the same result under load as alone: a test that killed a process waits for it to let go of its directory before it cleans up.","use":["node","--test","test/*.test.ts"],"status":"done","commit":"dfdf05737e9e30829642f206c2dd14da72d4142b","evidence":"2026-11-30T10:44:40.650Z: 1 of 1 criteria proved. Tokens 267178, wall clock 109 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."},
  {"id":"c2","title":"Nothing left behind","delivers":"A finished ship removes its worktree and its branches, a shipped plan without a branch ships as already, and `selfwind run` leaves a plan with an open question alone and writes down a park.","use":["node","bin/selfwind.ts","demo","--adapter","fake","--ship"],"status":"done","commit":"d6b460a68a2cd84eab1dd11543f90472fee2d4eb","evidence":"2026-11-30T10:56:48.089Z: 8 of 8 criteria proved. Tokens 3789166, wall clock 727 s, human touches 0. Levels: t2 haiku/high, t3 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. Checkpoint c1 has one task, t1. Checkpoint c2 has two, t2 and t3, side by side: they share no file.
2. The driver does the rest, in its fixed order for each checkpoint: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. `node bin/selfwind.ts start --plan 0003-loose-ends` carries the plan from where it stands and ships it. While the config holds the gate `merge` it parks at `ship-merge` for the owner.

## The proof

```json
[
  {"id":"rm-waits","task":"t1","claim":"The cleanup of a test waits for a process that still holds the directory, and removes it once the process has ended.","test":["node","--test","--test-name-pattern","held directory: removed once","test/rm.test.ts"],"mutation":{"file":"test/fixtures/rm.ts","intent":"Throw the first error instead of trying again.","find":"if (!RETRY.includes(code) || Date.now() - started >= waitMs) throw e;","replace":"throw e;"},"status":"passed","evidence":"2026-11-30T10:43:32.410Z test 1386 ms, changed run exit 1"},
  {"id":"tidy-finished","task":"t2","claim":"A ship that ends with exit code 0 leaves no worktree and no branch of its plan.","test":["node","--test","--test-name-pattern","tidy: a finished ship","test/ship-cmd.test.ts"],"mutation":{"file":"src/cmd/ship.ts","intent":"Do not tidy up after a ship that ended with exit code 0.","find":"if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));","replace":"if (code === 1) dropWork(opts.root, planIdOf(opts.planFile));"},"status":"passed","evidence":"2026-11-30T10:56:14.094Z test 1032 ms, changed run exit 1"},
  {"id":"tidy-held","task":"t2","claim":"The tidy deletes a plan's branch only when the branch checked out in the root holds it.","test":["node","--test","--test-name-pattern","drop work: a branch that main does not hold","test/tree.test.ts"],"mutation":{"file":"src/tree.ts","intent":"Delete the branch without asking whether the root's branch holds it.","find":"if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;","replace":"if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) void 0;"},"status":"passed","evidence":"2026-11-30T10:56:15.217Z test 580 ms, changed run exit 1"},
  {"id":"tidy-remote","task":"t2","claim":"On the GitHub path the plan's branch is deleted on the remote once the pull has brought the merge in.","test":["node","--test","--test-name-pattern","remote branch: GitHub loses","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Leave the merged branch on the remote.","find":"gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);","replace":"void branch;"},"status":"passed","evidence":"2026-11-30T10:56:18.140Z test 1509 ms, changed run exit 1"},
  {"id":"ship-no-branch","task":"t2","claim":"A plan with no branch whose ship is on main ships as already.","test":["node","--test","--test-name-pattern","no branch: main holds the ship","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Call every plan with no branch not ready, whatever main holds.","find":"if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };","replace":"if (true) return { state: 'not-ready', detail: `no branch ${branch}` };"},"status":"passed","evidence":"2026-11-30T10:56:19.799Z test 916 ms, changed run exit 1"},
  {"id":"ship-reverted","task":"t2","claim":"A ship that was reverted on main does not count as shipped.","test":["node","--test","--test-name-pattern","no branch: a reverted ship","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Count a ship as on main although a newer commit reverts it.","find":"if (after.includes(`This reverts commit ${hash}`)) return null;","replace":"if (false) return null;"},"status":"passed","evidence":"2026-11-30T10:56:21.425Z test 797 ms, changed run exit 1"},
  {"id":"run-skip-parked","task":"t3","claim":"`selfwind run` with no plan named leaves out a plan with an open question.","test":["node","--test","--test-name-pattern","skip parked","test/run-cmd.test.ts"],"mutation":{"file":"src/cmd/run.ts","intent":"With no plan named, run a plan although it has an open question.","find":"parked.includes(planIdOf(file))","replace":"parked.includes('none')"},"status":"passed","evidence":"2026-11-30T10:56:22.220Z test 407 ms, changed run exit 1"},
  {"id":"run-named-parked","task":"t3","claim":"`selfwind run <plan>` does not run a plan with an open question, and prints the question.","test":["node","--test","--test-name-pattern","named parked","test/run-cmd.test.ts"],"mutation":{"file":"src/cmd/run.ts","intent":"Run a named plan although it has an open question.","find":"if (parkedPlans(root).includes(id))","replace":"if (parkedPlans(root).includes('none'))"},"status":"passed","evidence":"2026-11-30T10:56:29.348Z test 406 ms, changed run exit 1"},
  {"id":"run-park-written","task":"t3","claim":"A run that parks writes its question into the plan's questions file.","test":["node","--test","--test-name-pattern","park written: a run that parks","test/run-cmd.test.ts"],"mutation":{"file":"src/cmd/run.ts","intent":"Print a park without writing its question.","find":"[{ id: `park-${r.checkpoint}`, question: r.question, recommendation: r.recommendation }]","replace":"[]"},"status":"passed","evidence":"2026-11-30T10:56:31.121Z test 920 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, and does every line under "Pinned lines" still stand exactly once in its file.

Hand over: the plan file and git are the whole state. After the plan has shipped, `node bin/selfwind.ts prove plans/0001-the-loop.md` on main shows that the earlier plan still proves, 90 of 90. The loop does not run that; the owner or a lead does, once.

Left out on purpose, with the reason:

- The questions file of a plan stays uncommitted when a question is asked after the plan was committed. A commit after the merge would be a push straight to main, and the board will hold the questions once it exists.
- The answer to a parked checkpoint still reaches no session. Feeding it into a re-plan changes `carry` and `runPlan`; that is a change of behaviour and gets a plan of its own.
- A killed `selfwind ship` that runs again still stops at the merge, and no line in the ledger says whether a release ran. This repo declares no release yet.
- The revert and the rollback have still run in tests only.
- A failed review still costs a rebuild one level up.
- A ship that was cut off after its merge leaves the branch on the remote: the delete runs only in the call that made the merge.
- The criterion `rm-waits` proves on Windows only: its test is skipped elsewhere, where a directory in use can be removed.
- The short deadlines of tests that start a fresh process stay as they are (1000 to 2000 ms in `test/proof.test.ts` and `test/adapter.test.ts`). With three suites side by side the fake harness had not written its record in time once in 289 runs.
- `dropScratch` in `src/tree.ts` and the cleanup of `selfwind demo` remove directories with the `maxRetries` option of `rmSync`, which does not try again on `EPERM` on this Node. The first sits in a `try`; neither was seen to fail.
