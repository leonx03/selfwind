# Bug: one red suite run reverts or stops a good plan, its output is lost, and a revert leaves nothing to plan again from

## Goal

A single red run of the suite is taken as proof that the code is broken, and nothing of that run survives. In `src/heal.ts` `heal()` runs the suite once on main, and the first red result goes straight to `const rv = revertShip(root, detail, now());`. `revertShip` cuts the output to 300 characters for the plan evidence. In `src/ship.ts` step 4, `if (suiteRun.code !== 0) return { state: 'red', output: suiteRun.output };` stops the plan on one red run. After a revert, `shipIt` in `src/cmd/start.ts` returns `stopped`. `queueAll` in `src/cmd/queue.ts` then parks a `stopped` question that holds 300 characters of the last log line. `accept` in `src/cmd/start.ts` deleted the goal file when the plan was accepted, so the goal cannot be planned again.

Plans 0035 and 0039 lost work this way on 2026-12-03 to tests that passed a few minutes later.

The fix:

- **Run twice.** Heal and the ship suite run the suite a second time on the same commit or work tree before they act on red.
- **Red then green.** The plan goes on. One line goes to the daemon log and one `flaky` line goes to the ledger, and both name the failing tests.
- **Red twice.** Heal reverts as it does today.
- **Kept log.** Heal writes the output of both runs to `.selfwind/heal-SHORTSHA.log`, and the file stays.
- **The goal comes back after a revert.** The reverted plan file is removed from main. Its goal comes back as `plans/ID.goal.txt` with what was learned added, and the plan is Ready again.
- **A second revert parks.** When the same goal is reverted a second time, it parks with one question for the human.

Decisions on the open points:

1. **One plan.** It fits in 2 checkpoints and 4 tasks:
   - c1 brings in the second run, the kept log and the flaky line, in heal and in ship.
   - c2 brings the goal back after a revert. It needs the log path and the failing test names that c1 adds to the `reverted` result of heal.
2. **How a second revert is recognised.** The requeued goal keeps its plan id. The check counts the first-parent commits on main whose subject is exactly `Revert "selfwind: ship <id>"`. Two or more means a second revert. Git history is shared and survives a lost `.selfwind` folder, which the ledger does not.
3. **No flaky list now.** The new flaky line names the tests, and fixing flaky tests is left alone. Two tests failed this way on 2026-12-03, for a later plan:
   - `test/add.test.ts` "selfwind with no arguments lists the summary of add"
   - `test/daemon-cmd.test.ts` "run abort: an abort ends the child and the child of the child"

Original goal text: `accept` copies the goal file to `.selfwind/goals/<id>.txt` before it deletes it. The goal file stays untracked, as every goal file is. When there is no copy, the requeue falls back to the `## Goal` section of the reverted plan.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- `src/heal.ts`: `HealResult`, `lastShip`, `revertShip`, `heal`.
- `src/ship.ts`: `ShipResult`, `ship` step 4.
- `src/ledger.ts`: `Entry`, `SCHEMA`, `valid`, `append`, `read`, `ledgerFile`.
- `src/proof.ts`: `run`, `Run`.
- `src/tree.ts`: `git`, `dropScratch`.
- `src/plan.ts`: `loadPlan`.
- `src/align.ts`: `goalFile`, `questionsFile`, `readQuestions`, `writeQuestions`, `addQuestions`, `openQuestions`.
- `src/cmd/ship.ts`: `shipSteps`.
- `src/cmd/start.ts`: `accept`, `shipIt`, `CarryResult`, `parkedState`.
- `src/cmd/queue.ts`: `queueAll`, `QueueLine`.
- `src/status.ts`: `statusOne`. A plan is Ready when it has no open question, is not Shipped and has no branch.
- Test patterns:
  - `test/heal.test.ts`: `makeRepo`, `ship`, `cfg`, `RED`, `ALWAYS_RED`, `outFile`.
  - `test/ship.test.ts`.
  - `test/queue.test.ts` and `test/start.test.ts`: a temp repo and a fake `start`.

### Pinned lines

This plan changes no line that a criterion of an older plan pins. Each of these lines must stay in its file, text for text:

- `src/heal.ts`:
  - `const rv = revertShip(root, detail, now());` (0001 heal-revert)
  - `if (config.rollback !== null) {` (0001 heal-rollback)
- `src/ship.ts`:
  - `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });` (0001 ship-green)
  - `config.gates.includes('merge') || shippedBefore` (0001 ship-gate)
  - `lineFor(ledgerFile(root), planId, now());` (0006 ship-line-found)
  - the `shipOn` lines of 0003 ship-no-branch and ship-reverted
  - the remote delete line of 0003 tidy-remote
- `src/ledger.ts`:
  - The text `&& kind !== 'released') return false;` (0006 ledger-released-line) stays exactly once. The new kind is inserted before `kind !== 'released'` on that line.
  - `&& e.plan === plan) last = e.kind;` (0006 ledger-released-newest)
  - the tokens, JSON.parse, review schema and turns lines of 0001, 0004 and 0017
- `src/cmd/ship.ts`:
  - `const s = await ship({ root, planFile, approved, log: out });`
  - `if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));`
  - `if (s.already && released(read(ledgerFile(root)), id)) return 0;`
  - `append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });`
- `src/cmd/start.ts`:
  - `const approved = given.map((a) => a.gate);`
  - `const spent = seen.shipped ? given.map((a) => a.id) : [];`
  - `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));`
  - every other line named in the Pinned lines of plan 0040
- `src/cmd/queue.ts`:
  - `lines.push({ plan: next.id, state: 'parked' });`
  - `writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));`
  - `seen.add(next.id);`
  - `const next = statusOf(root).find((p) =>`
  - `if (opts.max !== undefined && lines.length >= opts.max) break;`

The criterion heal-revert of 0001 runs every test in `test/heal.test.ts` whose name holds "revert". Its test "log: a heal that reverts logs its two lines in order" therefore still expects exactly `heal <main> suite` and `heal <main> revert` on a red-twice heal. Heal logs no other line on that path. It logs no line for the second run either.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Heal runs a red suite twice, keeps both outputs in a log file, and names flaky tests","owns":["src/heal.ts","src/ledger.ts","src/failing.ts","test/heal.test.ts","test/failing.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The ship suite runs a red suite twice before it stops the plan","owns":["src/ship.ts","test/ship.test.ts"],"waits":["t1"],"why":"It calls failingTests from src/failing.ts and writes the flaky ledger line, which t1 adds."},
  {"id":"t3","checkpoint":"c2","title":"Requeue: a reverted plan's goal comes back with what was learned, and a second revert parks","owns":["src/requeue.ts","test/requeue.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c2","title":"Ship, carry and queue requeue a reverted plan instead of stopping it, and accept keeps the goal","owns":["src/cmd/ship.ts","src/cmd/start.ts","src/cmd/queue.ts","test/requeue-carry.test.ts"],"waits":["t3"],"why":"It calls requeue and keepGoal from src/requeue.ts, which t3 adds."}
]
```

### t1

`src/failing.ts`:

- `export function failingTests(output: string): string[]`
- Gives the names of failing tests in the order they first appear, with no duplicates. It reads both reporters of `node --test`:
  - TAP lines `not ok <n> - <name>`
  - spec lines `✖ <name>`, without the trailing ` (<time>ms)` and without the summary header `failing tests:`
- Leading spaces are ignored. Output with no such line gives `[]`.

`src/ledger.ts`:

- A new entry kind `flaky`: `{ kind: 'flaky'; at: number; plan: string; where: string; tests: string }`.
  - `where` is `heal` or `ship`.
  - `tests` is the names joined by `; `, or `''` when no name was found.
- Add it to `Entry` and to `SCHEMA`.
- In `valid`, insert `&& kind !== 'flaky'` before `&& kind !== 'released'`, so the pinned text stays as it is.

`src/heal.ts`, `heal()`:

1. Resolve the commit of main once: `sha = rev-parse <main>`, `short = sha.slice(0, 7)`.
2. Run 1 is as today, in a detached worktree at `sha`.
3. Green: return `{ state: 'green', main }` exactly as today. No file is written.
4. Red:
   - Run the suite once more in a fresh detached worktree of the same `sha`, with the same dir, env and deadline. Use `dropScratch` before and after the run.
   - Write `.selfwind/heal-<short>.log` with `# run 1 exit <code>`, then the output of run 1, then `# run 2 exit <code>`, then the output of run 2. Overwrite an older file of the same name. The file is never deleted.
   - `tests = failingTests(run 1 output)`, with any new names from run 2 added after them.
5. Red then green:
   - Log `heal <main> flaky: <tests joined by '; ' or 'no test named'>`.
   - Append a `flaky` ledger line with `plan = lastShip(root)?.plan ?? ''` and `where: 'heal'`.
   - Return `{ state: 'green', main }`.
6. Red twice:
   - `detail` becomes `the suite is red twice on <main>, output in .selfwind/heal-<short>.log: <run 2 output>`.
   - Keep `log(\`heal ${main} revert\`)` and the pinned `const rv = revertShip(root, detail, now());` exactly as they are.
   - The `reverted` result gains `log: string` (the repo-relative path with forward slashes) and `tests: string[]`. The `red` result gains the same two fields.
7. `revertShip` and `release` stay as they are.

`test/heal.test.ts`:

- Add "flaky: a main suite red once then green is not reverted".
  - The suite is a `node -e` script. When a counter file in tmpdir, passed as an argument, is missing, it creates the file, prints `not ok 1 - the flaky one` and exits 1. Otherwise it exits 0.
  - Assert:
    - the state is `green`
    - HEAD is the merge, with no revert commit
    - the log lines include `heal <main> flaky: the flaky one`
    - the ledger has a `flaky` line with `tests: 'the flaky one'`, `where: 'heal'` and `plan: 'p1'`
    - `.selfwind/heal-<short>.log` holds both runs
- Add "red twice: the heal log file holds the output of both runs".
  - The suite prints `run-<n>` from a counter and always exits 1.
  - Assert that the state is `reverted`, that `res.log` names the file, and that the file holds `run-1` and `run-2`.
- Existing tests keep passing as written.

`test/failing.test.ts` holds "failing names: TAP and spec output give the failing test names".

### t2

`src/ship.ts`, step 4:

- Keep the pinned run line. When `suiteRun.code !== 0`, run the suite once more with the same arguments in the same `work`.
- Green the second time:
  - Log `ship <planId> flaky: <names joined by '; ' or 'no test named'>`, with the names from `failingTests` on the first output.
  - Append a `flaky` ledger line with `plan: planId` and `where: 'ship'`.
  - Go on to step 5 as if the suite was green.
- Red twice: return `{ state: 'red', output: <first output> + '\n' + <second output> }`.
- Nothing else in `ship` changes, so the gate on a plan shipped before still parks the merge.

`test/ship.test.ts` gets "flaky: a ship suite red once then green merges".

- Use a counter suite as in t1.
- Assert:
  - the state is `shipped`
  - the log has the flaky line
  - the ledger has the `flaky` line with `where: 'ship'`
- An always-red suite still gives `red`, and its output holds both runs.

### t3

`src/requeue.ts`:

- `export function keptGoalFile(root: string, planId: string): string` gives `join(root, '.selfwind', 'goals', \`${planId}.txt\`)`.
- `export function keepGoal(root: string, planId: string): void` copies `plans/<id>.goal.txt` to the kept goal file when the goal file exists. It creates the folder.
- `export function reverts(root: string, planId: string): number` counts the first-parent commits of HEAD whose subject is exactly `Revert "selfwind: ship <planId>"`.
- `export function requeue(root: string, r: { plan: string; merge: string; log: string; tests: string[]; now: number }): { state: 'requeued'; pushed: boolean } | { state: 'parked'; question: string; pushed: boolean }`

What `requeue` does:

1. Original goal: the kept goal file, else the `## Goal` section of `plans/<plan>.md`, else the line `The original goal text was not found.`
2. Summary of the reverted plan:
   - the title line of `plans/<plan>.md` and each checkpoint as `<id> <title>`, read with `loadPlan`
   - the files it changed, from `git diff --name-only <merge>^1 <merge>`
3. Write `plans/<plan>.goal.txt` with:
   - the original goal, trimmed
   - an empty line
   - `What was learned when plan <plan> was reverted on <ISO date>:`
   - one line each for:
     - the plan and its checkpoints
     - the files it changed
     - `Reverted commit: <merge 7 chars>, the suite was red twice on main`
     - `Failing tests: <names joined by '; '>`
     - `Red output, the end of <log>:`, followed by the last 60 lines of the log file, at most 4000 characters, each indented by two spaces
   - When `tests` is empty, a last line: `Question for the planner: the output names no failing test; find the cause in <log> before you plan.`
4. When `plans/<plan>.md` is tracked:
   - `git rm -q -- plans/<plan>.md`
   - commit `-q -m "selfwind: requeue <plan>" -- plans/<plan>.md`
   - when `remote.origin.url` is set, push main to origin as `revertShip` does. A failed push gives `pushed: false` and keeps the commit.
5. When `reverts(root, plan) >= 2`:
   - Add one open question with id `reverted-twice` to the questions file through `addQuestions`. The question is `Plan <plan> was reverted a second time (<merge 7 chars>). Failing tests: <names or 'none named'>. Plan the goal again?`. The recommendation is `Read <log>; fix or name the failing tests first, then answer to plan the goal again with what was learned.`
   - Return `parked` with that question.
   - Otherwise return `requeued`.
6. The goal file stays untracked, as every goal file is. The questions and priority files are not touched otherwise.

`test/requeue.test.ts`:

- "requeue: a reverted plan comes back as a Ready goal with what was learned"
  - Use a temp repo with a ship merge reverted by `revertShip`, a log file and a kept goal.
  - Assert:
    - the goal file holds the original goal, the checkpoint titles, a changed file, the failing names and the 7-char merge
    - the plan file is gone from HEAD
    - `statusOf` gives `Ready`
- "requeue: a second revert of the same goal parks with a question"
  - Two `Revert "selfwind: ship p1"` commits on main.
  - Assert the state `parked`, one open `reverted-twice` question and the status `Needs answer`.

### t4

`src/cmd/start.ts`:

- `accept` calls `keepGoal(root, planId)` before it deletes the goal file.
- `CarryResult` gains `{ state: 'requeued' }`.
- In `shipIt`, `out` also sets `seen.requeued` on a line that starts with `requeued <planId>: `.
- After the `code === 0` branch and before the `seen.question` branch:
  - with `seen.requeued` and an open question in the questions file, return `parkedState(...)`
  - with `seen.requeued` and no open question, return `{ state: 'requeued' }`

`src/cmd/ship.ts`, `shipSteps`:

- On `h.state === 'reverted'`, keep the existing `reverted ...` line, then call `requeue(root, { plan: h.plan, merge: h.merge, log: h.log, tests: h.tests, now: Date.now() })`.
- Out-lines:
  - `requeued <h.plan>: failing <names joined by '; ' or 'no test named'>; output in <h.log>` when requeued
  - `requeued <h.plan>: reverted twice, a question waits` when parked
- Return 1.
- A throw from `requeue` gives `requeue failed <h.plan>: <message>` and returns 1, as today.
- Never print `parked <id>: ` here, because `shipIt` reads that prefix as a gate question.

`src/cmd/queue.ts`:

- `QueueLine.state` gains `'requeued'`.
- A `requeued` carry result pushes `{ plan, state: 'requeued' }` and continues, with no stopped question.
- The count line and the exit code stay as they are.

`test/requeue-carry.test.ts`:

- "requeued: a ship reverted on main brings the goal back as Ready with no stopped question"
  - Drive `queueAll` or `carry` with a fake `start`, following the patterns of `test/queue.test.ts`.
  - The plan's checkpoints are done on its branch. The suite is green in `.selfwind/work` and red in `.selfwind/heal`, for example a `node -e` script that exits 1 when the cwd holds `heal`.
  - Assert:
    - the carry result is `requeued`
    - the goal file holds the learned block
    - the plan file is gone
    - there is no `stopped` question
    - the status is `Ready`
- "kept goal: an accepted plan leaves a copy of its goal in .selfwind/goals"

## Checkpoints

```json
[
  {"id":"c1","title":"A red suite runs twice; the output stays; flaky tests are named","delivers":"Heal reverts only on red twice and keeps both outputs in .selfwind/heal-SHORTSHA.log; heal and ship go on after red then green and write a flaky line naming the tests to the daemon log and the ledger.","use":["node","--test","test/heal.test.ts","test/failing.test.ts","test/ship.test.ts","test/ledger.test.ts"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"A reverted plan's goal comes back with what was learned","delivers":"After a revert the plan file leaves main, its goal comes back with the summary, failing tests, red output and reverted commit, and the plan is Ready; a second revert of the same goal parks with one question.","use":["node","--test","test/requeue.test.ts","test/requeue-carry.test.ts","test/queue.test.ts","test/start.test.ts","test/ship-cmd.test.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. c1 first. t1 builds alone. t2 waits for t1, because it uses `failingTests` and the `flaky` ledger kind.
2. c2 next. t3 builds alone. t4 waits for t3, because it uses `requeue` and `keepGoal`. t3 relies on the `reverted` result carrying `log` and `tests` from c1.
3. The driver does the rest in its fixed order: build, promote the owned files, prove the criteria, review, run `use`, commit. Then it ships.

Left alone on purpose:

- The suite itself and the fixing of flaky tests.
- The release flow.
- The ship gate that parks the merge of a plan shipped before. A requeued goal that is planned and built again still asks "Merge it again?" before its merge, as today.
- `selfwind heal` on its own still reverts without a requeue. Only the ship flow requeues.

Plan 0040 is reopened and also changes `src/ledger.ts` and `src/cmd/start.ts`. Its pinned lines are kept here as well.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A main suite that is red once and then green on the same commit is not reverted, and a flaky line names the failing test in the log and the ledger.","test":["node","--test","--test-name-pattern","flaky: a main suite red once","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Revert on the first red run, without running the suite a second time.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"heal-red-twice-log","task":"t1","claim":"A main suite red twice is reverted and the kept log file holds the output of both runs.","test":["node","--test","--test-name-pattern","red twice: the heal log file","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Write only the output of the second run to the log file.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"failing-names","task":"t1","claim":"The names of failing tests are read from both TAP and spec output.","test":["node","--test","--test-name-pattern","failing names: TAP and spec","test/failing.test.ts"],"mutation":{"file":"src/failing.ts","intent":"Ignore TAP not ok lines.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ship-flaky","task":"t2","claim":"A ship suite red once then green merges the plan and writes a flaky line.","test":["node","--test","--test-name-pattern","flaky: a ship suite red once","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Return red on the first red run of the suite.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"requeue-ready","task":"t3","claim":"A reverted plan leaves main and its goal comes back with the summary, failing tests and reverted commit, so the plan is Ready.","test":["node","--test","--test-name-pattern","requeue: a reverted plan comes back","test/requeue.test.ts"],"mutation":{"file":"src/requeue.ts","intent":"Leave the plan file on main instead of removing it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"requeue-second","task":"t3","claim":"A second revert of the same goal parks it with one question.","test":["node","--test","--test-name-pattern","requeue: a second revert","test/requeue.test.ts"],"mutation":{"file":"src/requeue.ts","intent":"Park only from the third revert on.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"carry-requeued","task":"t4","claim":"A plan whose ship is reverted on main goes back to Ready through the queue with no stopped question.","test":["node","--test","--test-name-pattern","requeued: a ship reverted on main","test/requeue-carry.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Return stopped instead of requeued after a requeue line.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"goal-kept","task":"t4","claim":"Accepting a plan keeps a copy of its goal in .selfwind/goals.","test":["node","--test","--test-name-pattern","kept goal: an accepted plan","test/requeue-carry.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Drop the keepGoal call in accept.","find":"","replace":""},"status":"failed","evidence":null}
]
```

## Review and hand over

The reviewer gets each checkpoint's records and its diff, and answers:

- Does each test really test its claim?
- Does each mutation match its intent and turn the test red?
- Did anything change outside the owned files?
- Is there anything secret-shaped in the diff?
- Does every line under Pinned lines still stand exactly once in its file?

Hand over: the plan file and git are the whole state. After c2, a revert no longer stops a plan with an unreadable question:

- The goal comes back carrying what was learned, and the full red output stays in `.selfwind/heal-SHORTSHA.log`.
- Flaky tests show up as `flaky` lines in the daemon log and the ledger. The two named in the Goal wait for a later plan.
