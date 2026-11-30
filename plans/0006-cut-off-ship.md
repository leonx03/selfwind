# Plan 0006: a cut-off ship finishes

## Goal

A ship that was cut off after its merge finishes on the next `selfwind ship`. Today that next call finds the merge in place and stops: main is never checked, the release never runs, and nothing records whether it did. After this plan the ledger gets a `released` line when a ship has run to its end: main was green and the release, if the repo has one, succeeded. A merged plan without that line still owes the check of main and the release, and the next call does them. A plan with that line owes nothing, so a second call releases nothing twice, also with `--approve release`. A merge that is found in place with no `shipped` line gets its line.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test files while you build. The driver runs the whole suite.
  - No test that exists today is renamed or removed: earlier plans find their tests by name.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once, with the one exception named there. Earlier plans prove their claims by changing these lines. Give a new expression that would repeat such a line another variable name.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails. Check both before you reply.
- Pinned lines, by file:
  - `src/ledger.ts`: `s.tokens = s.in + s.out + s.cache_read + s.cache_write;`, `try { parsed = JSON.parse(line); } catch { continue; }`, `checkpoint: 'str', reasons: 'str' }`
  - `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });`, `config.gates.includes('merge') || shippedBefore`, `gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);`, `if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };`, `if (after.includes(`This reverts commit ${hash}`)) return null;`
  - `src/cmd/ship.ts`: `const s = await ship({ root, planFile, approved, log: out });`, `if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));`
  - The one exception: `if (s.already && !approved.includes('release')) return 0;` in `src/cmd/ship.ts` changes in this plan, on purpose. A proof belongs to the commit of its checkpoint (the owner's decision of 2026-11-30): a later plan may change a pinned line when its goal needs that, and then carries a criterion for the new rule. From this plan on the criterion `ship-parked-release` of plan 0001 no longer proves on main. Its test stays and stays green.
- How it works today, read on 2026-11-30:
  - `shipSteps` in `src/cmd/ship.ts`: `ship`, then `heal` (the suite on main, and a revert when it is red), then `release`. It returns 0 after `no release` or `released`, and 1 for a park, a red suite, a revert or a rollback. `shipPlan` calls it and tidies up after a 0.
  - `ship` in `src/ship.ts`, step 3: when the plan's branch is in main already it pushes main to a plain remote and returns `shipped` with `already: true`. It writes no ledger line there. Step 7 writes the `shipped` line of a fresh merge, with `started_at` the earliest `at` of the plan's lines.
  - Step 5 of `ship` asks a human before it merges a plan a second time, and knows "a second time" from a `shipped` line of the plan in the ledger. A ship that was cut off between its merge and step 7 has no such line.
  - `release` in `src/heal.ts` returns `none` when the config has no `release` and no `health`, `parked` at the gate `release`, `released`, or `rolled-back`. `src/heal.ts` is not changed by this plan.
  - `src/ledger.ts`: a line kind is an interface, a member of the `Entry` union, a row in `SCHEMA` and a name in the kind check of `valid`. `append` throws on a line that is not valid. Plan 0004 added `review` in exactly these four places.
- Fixtures that exist, not exported: copy what you need.
  - `test/ship-cmd.test.ts`: `makeRepo(config, branchStatus)`, `withRepo`, `cli(root, args)`, `lineIndex`, and `shipByHand(root)`, which makes the merge as the ship command makes it and writes no ledger line. That is a ship that was cut off after its merge. Its test `ship command runs the parked release once its gate is approved` shows a `release` command that writes a file outside the repo.
  - `test/ship.test.ts`: `makeRepo`, `withRepo`, `makeBranch`, `opts`, `cfg`, `shippedLines`, `mainHead`, `SUBJECT`, `BODY`.
  - `test/ledger.test.ts`: the tests of the `review` line show how a line kind is tested.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Ledger: the released line","owns":["src/ledger.ts","test/ledger.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"Ship: finish what a cut-off ship owes","owns":["src/cmd/ship.ts","src/ship.ts","test/ship-cmd.test.ts","test/ship.test.ts","README.md"],"waits":["t1"],"why":"It writes and reads the ledger line that t1 adds."}
]
```

### t1

The ledger knows a `released` line, and can say whether a plan's newest ship ran to its end.

`src/ledger.ts`:

```ts
export interface Released { kind: 'released'; at: number; plan: string }
export type Entry = Session | Limit | Touch | Shipped | ReviewFailed | Released;

// True when the newest line of the plan among `shipped` and `released` is a `released` line.
export function released(entries: Entry[], plan: string): boolean;
```

- `SCHEMA` gets `released: { at: 'num', plan: 'str' }`, and the kind check of `valid` takes `released`.
- `released`: go through `entries` in their order with `let last = '';`, and on a line of its own: `if ((e.kind === 'shipped' || e.kind === 'released') && e.plan === plan) last = e.kind;`. Return `last === 'released'`.
- `summary` does not change: a `released` line adds nothing to it.

Tests, in `test/ledger.test.ts`. Each line is one test; its name starts with the words in quotes.

- `released line: valid with at and plan, and it reads back`: `append` then `read` gives the line.
- `released line: without plan or without at it is not valid`, and `append` throws on it.
- `released state: true when the released line is the newest of the plan`: a `shipped` line and then a `released` line.
- `released state: false when a shipped line follows the released line`: a plan that shipped, was released, and shipped again.
- `released state: false with no line, and the lines of another plan do not count`.
- `summary is the same with a released line in the ledger`.

### t2

`selfwind ship` finishes a ship that was cut off after its merge, and never runs a release twice for a ship that ran to its end.

`src/cmd/ship.ts`, in `shipSteps`, two changes:

- The line `if (s.already && !approved.includes('release')) return 0;` becomes: `if (s.already && released(read(ledgerFile(root)), id)) return 0;`. A merge that is in place stops the call only when the ledger says the ship ran to its end. Otherwise the call goes on to `heal` and `release`, as a fresh ship does.
- Right before the last `return 0;` of `shipSteps`, on a line of its own: `append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });`. That place is reached after `no release` and after `released`, and after nothing else.

`src/ship.ts`, one change, in step 3 (the plan's branch is in main already). Before that step returns, the ledger gets the `shipped` line when it has none of the plan:

```ts
// Writes the shipped line of a merge that was found in place, when the ledger has none of the plan.
function lineFor(ledgerPath: string, planId: string, at: number): void {
  const entries = read(ledgerPath);
  if (entries.some((e) => e.kind === 'shipped' && e.plan === planId)) return;
  const mine = entries.filter((e) => 'plan' in e && e.plan === planId).map((e) => e.at);
  append(ledgerPath, { kind: 'shipped', at, plan: planId, started_at: mine.length > 0 ? Math.min(...mine) : at });
}
```

It is called in step 3 on a line of its own, `lineFor(ledgerFile(root), planId, now());`, after the push to a plain remote and before the `return`. A push that fails still returns `failed` before it. Step 1, the plan with no branch, calls nothing: a plan loses its branch only after a ship that ran to its end.

`README.md`: the item of `selfwind ship` gets one more sentence: `A ship that was cut off after its merge finishes on the next call: main is checked and the release runs then, so a release command must be safe to run twice.`

What follows from it:

- A fresh ship that runs to its end writes `shipped` and then `released`, also when the repo has no release.
- A ship that parks at the gate `release`, is reverted, or is rolled back writes no `released` line.
- `ship --approve release` after a park at that gate: the merge is in place, the ledger has no `released` line, so main is checked, the release runs and the line is written. This is what the test `ship command runs the parked release once its gate is approved` holds, and it stays green without a change, its last part too: a third call releases nothing.
- A plain `ship` after a park at the gate `release` no longer exits 0 in silence: it checks main and parks at the gate again, with exit code 1.
- A plan that shipped before this plan has a `shipped` line and no `released` line. Its next `selfwind ship` checks main once more, releases if the repo has a release, and writes the line.

Tests. Each line is one test; its name starts with the words in quotes.

`test/ship-cmd.test.ts`. A release that leaves a trace is `['node', '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", <a file in a temp directory outside the repo>]`: the length of the file is the number of releases.

- `cut off: a merge in place with no ledger line is checked, released and written down`: `shipByHand(root)` on a repo with that release. `ship` exits 0 and prints `shipped p1 ... (already)`, then `green <main>`, then `released`. The trace file has one `x`. The ledger has one `shipped` and one `released` line of `p1`, in that order.
- `cut off: a red main after the cut-off merge is reverted`: `shipByHand` on a repo whose suite is red on main. `ship` exits 1 and prints `reverted p1`; the ledger has no `released` line.
- `released once: a second call with the gate approved releases nothing again`: a repo with that release and no gate. `ship` exits 0; `ship --approve release` exits 0, prints `shipped p1 ... (already)` and no `released` line; the trace file still has one `x`; the ledger has one `released` line.
- `released once: a ship that parks at the release gate writes no released line`, and after `--approve release` it has exactly one.
- `released once: a rollback writes no released line`: the fixture of `ship command rolls back a release whose health check fails`.
- `a plain call at the release gate parks again`: a repo with the gate `release`. The first `ship` exits 1; a second plain `ship` exits 1 and prints the parked question again; the trace file does not exist.
- `a repo with no release writes the released line after no release`.

`test/ship.test.ts`:

- `found in place: a merge with no shipped line gets its line once`: `makeBranch`, then the merge by hand in the root (`git merge --no-ff -m SUBJECT -m BODY selfwind/p1`), then `ship`. The result is `shipped` with `already: true`, and `shippedLines` has one line of `p1` whose `started_at` is its `at`. A second `ship` adds no line.
- `found in place: started_at is the earliest line of the plan`: a `session` line of `p1` in the ledger before the call.
- The test `shipped already: a second call says already and writes no line` stays as it is and stays green.
- If a test that exists today expects no ledger line after a merge that was found in place, it changes with this rule: change that one assertion and name the test in your reply.

## Checkpoints

```json
[
  {"id":"c1","title":"A ship that finishes","delivers":"A ship that was cut off after its merge is finished by the next call: main is checked, the release runs, and the ledger says when a ship ran to its end, so no release runs twice for it.","use":["node","bin/selfwind.ts","demo","--adapter","fake","--ship"],"status":"done","commit":"c710f67f317284b0a8c098ab1cdaf5311c1697a0","evidence":"2026-11-30T14:14:23.036Z: 5 of 5 criteria proved. Tokens 1720820, wall clock 502 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1 first; t2 waits for it, because it writes and reads the line that t1 adds.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. `node bin/selfwind.ts start --plan 0006-cut-off-ship` carries the plan and ships it.

## The proof

```json
[
  {"id":"ledger-released-line","task":"t1","claim":"The ledger takes a `released` line with its time and its plan.","test":["node","--test","--test-name-pattern","released line: valid","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Refuse a released line.","find":"&& kind !== 'released') return false;","replace":") return false;"},"status":"passed","evidence":"2026-11-30T14:14:03.026Z test 118 ms, changed run exit 1"},
  {"id":"ledger-released-newest","task":"t1","claim":"A plan counts as released only when its newest line among shipped and released is a released line.","test":["node","--test","--test-name-pattern","released state: false when a shipped line follows","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Let a shipped line that follows a released line change nothing.","find":"&& e.plan === plan) last = e.kind;","replace":"&& e.plan === plan && last !== 'released') last = e.kind;"},"status":"passed","evidence":"2026-11-30T14:14:03.258Z test 120 ms, changed run exit 1"},
  {"id":"ship-cut-off","task":"t2","claim":"A merge that is in place with no released line in the ledger gets main checked and the release run on the next call.","test":["node","--test","--test-name-pattern","cut off: a merge in place","test/ship-cmd.test.ts"],"mutation":{"file":"src/cmd/ship.ts","intent":"Stop at a merge that is in place, whatever the ledger says.","find":"if (s.already && released(read(ledgerFile(root)), id)) return 0;","replace":"if (s.already) return 0;"},"status":"passed","evidence":"2026-11-30T14:14:04.936Z test 933 ms, changed run exit 1"},
  {"id":"ship-released-once","task":"t2","claim":"A ship that ran to its end is written down, so a later call releases nothing again.","test":["node","--test","--test-name-pattern","released once: a second call","test/ship-cmd.test.ts"],"mutation":{"file":"src/cmd/ship.ts","intent":"Write no released line when a ship has run to its end.","find":"append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });","replace":"void id;"},"status":"passed","evidence":"2026-11-30T14:14:07.502Z test 1188 ms, changed run exit 1"},
  {"id":"ship-line-found","task":"t2","claim":"A merge that is found in place with no shipped line of its plan gets that line.","test":["node","--test","--test-name-pattern","found in place: a merge with no shipped line","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Write no shipped line for a merge that was found in place.","find":"lineFor(ledgerFile(root), planId, now());","replace":"void planId;"},"status":"passed","evidence":"2026-11-30T14:14:08.872Z test 748 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, and does every line under "Pinned lines" still stand exactly once in its file, the one named exception aside.

Hand over: the plan file and git are the whole state. From this plan on `node bin/selfwind.ts prove plans/0001-the-loop.md c7` fails on `ship-parked-release`, and on that one only: its pinned line is the one this plan changes.

Left out on purpose, with the reason:

- A release that was running when the ship was killed runs again on the next call. Whether it had finished cannot be known afterwards, so a release command has to be safe to run twice. The README says so.
- The `shipped` line of a merge that was found in place carries the time of the call that found it, not the time of the merge.
- A plan that shipped before this plan gets its `released` line on its next `selfwind ship`, after one more check of main.
- `selfwind heal` on its own writes no `released` line: only `selfwind ship` knows that a ship ran to its end.
- The wall clock from Ready to Released still comes from the `shipped` line.
