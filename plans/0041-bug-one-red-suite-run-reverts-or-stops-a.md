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
- `src/failing.ts`, new in t1: `export function failingTests(output: string): string[]`. It gives the names of the failing tests in a suite output, in the order they first appear, once each, and `[]` when it finds none.
- `src/proof.ts`: `run`, `Run`.
- `src/tree.ts`: `git`, `dropScratch`.
- `src/plan.ts`: `loadPlan`.
- `src/align.ts`: `goalFile`, `questionsFile`, `readQuestions`, `writeQuestions`, `addQuestions`, `openQuestions`.
- `src/cmd/ship.ts`: `shipSteps`.
- `src/cmd/start.ts`: `accept`, `shipIt`, `CarryResult`, `parkedState`, `carry`, `startGoal`.
- `src/cmd/queue.ts`: `queueAll`, `QueueLine`.
- `src/status.ts`: `statusOf(root)` gives a `PlanStatus` for each plan id, and its `state` is one of `'Ready'`, `'Building'`, `'Needs answer'` and `'Shipped'`. A plan with an open question is `Needs answer`. A plan with no open question that is not Shipped and has no branch is `Ready`, and so is a goal file with no plan file.
- Test patterns:
  - `test/heal.test.ts`: `makeRepo`, `ship`, `cfg`, `RED`, `ALWAYS_RED`, `outFile`, `planOnMain`.
  - `test/ship.test.ts`.
  - `test/queue.test.ts`: `planFor`, `makeRepo`, `withRepo`, `settings`, `harness`, `buildOk`, `depsOf`. A lead reply in `harness([...])` is the plan text itself. The test "a goal without a plan is planned and carried" shows how a goal is planned and carried through `queueAll`.
  - `test/start.test.ts`: a temp repo and a fake `start`.

### Pinned lines

This plan changes no line that a criterion of an older plan pins. Each of these lines must stay in its file, text for text:

- `src/heal.ts`:
  - `const rv = revertShip(root, detail, now());` (0001 heal-revert)
  - `if (config.rollback !== null) {` (0001 heal-rollback)
- `src/ship.ts`:
  - `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });` (0001 ship-green)
  - `config.gates.includes('merge') || shippedBefore` (0001 ship-gate)
  - `lineFor(ledgerFile(root), planId, now());` (0006 ship-line-found)
  - ``if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };`` (0003 ship-no-branch)
  - ``if (after.includes(`This reverts commit ${hash}`)) return null;`` (0003 ship-reverted)
  - ``gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);`` (0003 tidy-remote)
- `src/ledger.ts`:
  - The text `&& kind !== 'released') return false;` (0006 ledger-released-line) stays exactly once. The new kind is inserted before `kind !== 'released'` on that line.
  - `&& e.plan === plan) last = e.kind;` (0006 ledger-released-newest)
  - `s.tokens = s.in + s.out + s.cache_read + s.cache_write;` (0001 ledger-sum)
  - `try { parsed = JSON.parse(line); } catch { continue; }` (0001 ledger-torn)
  - `checkpoint: 'str', reasons: 'str' }` (0004)
  - `if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;` (0017)
- `src/cmd/ship.ts`:
  - `const s = await ship({ root, planFile, approved, log: out });` (0001)
  - `if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));` (0003)
  - `if (s.already && released(read(ledgerFile(root)), id)) return 0;` (0006)
  - `append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });` (0006)
- `src/cmd/start.ts`. This list holds every `src/cmd/start.ts` line named in the Pinned lines of plan 0040:
  - `const errors = checkNewPlan(got.text);` (0001)
  - `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);` (0001)
  - `const approved = given.map((a) => a.gate);` (0009)
  - `const spent = seen.shipped ? given.map((a) => a.id) : [];` (0009)
  - `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));` (0009)
  - `const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };` (0009)
  - `if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));` (0009)
  - ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);`` (0009)
  - `log(readyLine(plan, await handOver(process.cwd())));` (0012)
  - `if (!buildBegun(root, planId)) await reviewPlan(` and `log: d.log });` (0016)
  - `const planners = modelsOf(d.config, 'planner');`, `const tries = Math.max(2, planners.length);` and `planners[Math.min(level, planners.length - 1)]` (0024)
  - `if (openQuestions(readQuestions(root, planId)).length > 0) return parkedState(root, planId, d.log);` and `if (waiting.length > 0) return parkedState(root, planId, d.log);` (0027)
  - `deadlineMs: d.config.deadlines.plan });`, `everyTimeout ? outOfTime(tries, d.config.deadlines.plan) : NO_PLAN` and `if (outcomeOf(r) !== 'timeout') everyTimeout = false;` (0030)
  - `errors.push(...bugGoalErrors(goal, got.text));` (0038)
  - `if (isHighGoal(goal))` and `if (existsSync(join(root, priorityFile(planId))))` (0039)
- `src/cmd/queue.ts`:
  - `lines.push({ plan: next.id, state: 'parked' });`
  - `writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));`
  - `seen.add(next.id);`
  - `const next = statusOf(root).find((p) =>`
  - `if (opts.max !== undefined && lines.length >= opts.max) break;`

The criterion heal-revert of 0001 runs every test in `test/heal.test.ts` whose name holds "revert". Its test "log: a heal that reverts logs its two lines in order" therefore still expects exactly `heal <main> suite` and `heal <main> revert` on a red-twice heal. Heal logs no other line on that path. It logs no line for the second run either.

The criterion queue-once of 0007 runs the test "once: a plan whose ship is reverted is not carried a second time" in `test/queue.test.ts`. t4 keeps its name and its check that plan a is built once. Only the state it expects for plan a changes, from `stopped` to `requeued`, because a reverted ship is requeued now.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Heal runs a red suite twice, keeps both outputs in a log file, and names flaky tests","owns":["src/heal.ts","src/ledger.ts","src/failing.ts","test/heal.test.ts","test/failing.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The ship suite runs a red suite twice before it stops the plan","owns":["src/ship.ts","test/ship.test.ts"],"waits":["t1"],"why":"It calls failingTests from src/failing.ts and writes the flaky ledger line, which t1 adds."},
  {"id":"t3","checkpoint":"c2","title":"Requeue: a reverted plan's goal comes back with what was learned, and a second revert parks","owns":["src/requeue.ts","test/requeue.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c2","title":"Ship, carry and queue requeue a reverted plan instead of stopping it, and accept keeps the goal","owns":["src/cmd/ship.ts","src/cmd/start.ts","src/cmd/queue.ts","test/requeue-carry.test.ts","test/queue.test.ts"],"waits":["t3"],"why":"It calls requeue and keepGoal from src/requeue.ts, which t3 adds."}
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
3. Green: return `{ state: 'green', main }` exactly as today. The suite runs once and no file is written.
4. Red:
   - Run the suite once more in a fresh detached worktree of the same `sha`, in the same dir `.selfwind/heal`, with the same env and deadline. Use `dropScratch` before and after the run, so run 2 never sees a file that run 1 left and the dir is gone when heal returns.
   - Write `.selfwind/heal-<short>.log` with the line `# run 1 exit <code>`, then the output of run 1, then the line `# run 2 exit <code>`, then the output of run 2. Overwrite an older file of the same name. The file is never deleted.
   - `tests = failingTests(run 1 output)`, followed by each name of `failingTests(run 2 output)` that is not in it yet.
   - The choice between red then green and red twice is one `if` on the exit code of run 2.
5. Red then green:
   - Log `heal <main> flaky: <tests joined by '; ', or 'no test named' when tests is empty>`.
   - Append a `flaky` ledger line with `at: now()`, `plan: lastShip(root)?.plan ?? ''`, `where: 'heal'` and `tests` as the ledger rule says.
   - Return `{ state: 'green', main }`.
6. Red twice:
   - `detail` becomes `the suite is red twice on <main>, output in .selfwind/heal-<short>.log: <run 2 output>`.
   - Keep `log(\`heal ${main} revert\`)` and the pinned `const rv = revertShip(root, detail, now());` exactly as they are.
   - The `reverted` result gains `log: string`, the repo-relative path `.selfwind/heal-<short>.log` with forward slashes, and `tests: string[]`.
   - The `red` result stays as it is.
7. `revertShip` and `release` stay as they are.

`test/heal.test.ts`. Existing tests keep passing as written. New tests:

- "flaky: a main suite red once then green is not reverted".
  - The suite is a `node -e` script given a counter file path in tmpdir as its argument. When the file is missing, it creates the file, prints `not ok 1 - the flaky one` and exits 1. Otherwise it exits 0.
  - Assert:
    - the state is `green`
    - HEAD is the merge, with no revert commit
    - the log lines include `heal <main> flaky: the flaky one`
    - the ledger has a `flaky` line with `tests: 'the flaky one'`, `where: 'heal'` and `plan: 'p1'`
    - `.selfwind/heal-<short>.log` holds `# run 1 exit 1`, then `not ok 1 - the flaky one`, then `# run 2 exit 0`, in that order
    - `.selfwind/heal` does not exist
- "flaky unnamed: a main suite red once with no test name logs no test named".
  - The same counter suite, which prints nothing when it fails.
  - Assert that the state is `green`, that the log lines include `heal <main> flaky: no test named`, and that the ledger's `flaky` line has `tests: ''`.
- "green once: a green main runs the suite once and writes no heal log".
  - A suite that appends one `x` to a counter file and exits 0.
  - Assert that the state is `green`, that the counter file holds `x`, and that `.selfwind` holds no file whose name starts with `heal-`.
- "red twice: the heal log file holds the output of both runs".
  - Before heal, write `.selfwind/heal-<short>.log` with `old text`, with `short` from the merge.
  - The suite reads a number n from a counter file, adds one and writes it back. It prints `run-<n> marker <yes|no>`, where yes means a file `marker.txt` is in its cwd. It prints `not ok 1 - shared` and `not ok 2 - only-run-<n>`. It writes `marker.txt` in its cwd and exits 1.
  - Assert:
    - the state is `reverted`
    - `res.log` equals `.selfwind/heal-<short>.log`
    - `res.tests` deep-equals `['shared', 'only-run-1', 'only-run-2']`
    - the file holds `# run 1 exit 1`, `run-1 marker no`, `# run 2 exit 1` and `run-2 marker no`, in that order, and no `old text`
    - the file still exists after heal returns, and `.selfwind/heal` does not
    - the evidence of the reopened checkpoint in `planOnMain` holds `the suite is red twice on <main>, output in .selfwind/heal-<short>.log`

`test/failing.test.ts` holds "failing names: TAP and spec output give the failing test names". It asserts:

- TAP lines give their names, and leading spaces are ignored.
- Spec lines give their names without ` (<time>ms)`, and the header `failing tests:` is not a name.
- A name that fails in both forms, or twice, comes back once, at its first place.
- Output with no failing line gives `[]`.

### t2

`src/failing.ts` from t1: `export function failingTests(output: string): string[]` gives the failing test names in a suite output, in order, once each, and `[]` when there are none.

`src/ship.ts`, step 4:

- Keep the pinned run line. When `suiteRun.code !== 0`, run the suite once more with the same arguments in the same `work`.
- The choice between red then green and red twice is one `if` on the exit code of the second run.
- Green the second time:
  - `names = failingTests(<first output>)`.
  - Log `ship <planId> flaky: <names joined by '; ', or 'no test named' when names is empty>`.
  - Append a `flaky` ledger line `{ kind: 'flaky', at: now(), plan: planId, where: 'ship', tests: <names joined by '; ', or '' when names is empty> }`.
  - Go on to step 5 as if the suite was green.
- Red twice: return `{ state: 'red', output: <first output> + '\n' + <second output> }`.
- Nothing else in `ship` changes. The existing test "shipped before: a shipped line and no merge parks, and ships when approved" keeps passing as written.

The counter suite: a `node -e` script given a counter file path in tmpdir as its argument. When the file is missing, it creates the file, prints `not ok 1 - the flaky one` and exits 1. Otherwise it exits 0.

`test/ship.test.ts`. Existing tests keep passing as written. New tests:

- "flaky: a ship suite red once then green merges".
  - Use the counter suite.
  - Assert:
    - the state is `shipped`
    - the log has `ship <planId> flaky: the flaky one`
    - the ledger has a `flaky` line with `where: 'ship'`, `plan: <planId>` and `tests: 'the flaky one'`
- "red twice: a ship suite red twice is red with the output of both runs".
  - The suite reads a number n from a counter file, adds one, writes it back, prints `run-<n>` and exits 1.
  - Assert that the state is `red`, that the output holds `run-1` and then `run-2`, and that main does not move.

### t3

`src/requeue.ts`:

- `export function keptGoalFile(root: string, planId: string): string` gives `join(root, '.selfwind', 'goals', \`${planId}.txt\`)`.
- `export function keepGoal(root: string, planId: string): void` copies `plans/<id>.goal.txt` to the kept goal file when the goal file exists. It creates the folder.
- `export function reverts(root: string, planId: string): number` counts the first-parent commits of HEAD whose subject is exactly `Revert "selfwind: ship <planId>"`.
- `export function requeue(root: string, r: { plan: string; merge: string; log: string; tests: string[]; now: number }): { state: 'requeued'; pushed: boolean } | { state: 'parked'; question: string; pushed: boolean }`

What `requeue` does:

1. Original goal, in this order:
   - the kept goal file
   - else the text between the `## Goal` heading of `plans/<plan>.md` and its next `## ` heading
   - else the line `The original goal text was not found.`
2. Summary of the reverted plan:
   - the title line of `plans/<plan>.md` and each checkpoint as `<id> <title>`, read with `loadPlan`, or `the plan file is gone` when there is no plan file
   - the files it changed, from `git diff --name-only <merge>^1 <merge>`
3. Write `plans/<plan>.goal.txt` with:
   - the original goal, trimmed
   - an empty line
   - `What was learned when plan <plan> was reverted on <ISO date of now>:`
   - one line each for:
     - the plan and its checkpoints
     - the files it changed
     - `Reverted commit: <merge 7 chars>, the suite was red twice on main`
     - `Failing tests: <names joined by '; ', or 'none named' when tests is empty>`
     - `Red output, the end of <log>:`
   - then the block of red output. Take the last 60 lines of the log file, keep the last 4000 characters of them, and indent each resulting line by two spaces.
   - When `tests` is empty, a last line: `Question for the planner: the output names no failing test; find the cause in <log> before you plan.`
4. When `plans/<plan>.md` is tracked:
   - `git rm -q -- plans/<plan>.md`
   - commit `-q -m "selfwind: requeue <plan>" -- plans/<plan>.md`
   - when `remote.origin.url` is set, push main to origin as `revertShip` does. A failed push gives `pushed: false` and keeps the commit.
   - When the plan file is not tracked, nothing is committed or pushed and `pushed` is `false`.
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
    - `statusOf` gives `Ready` for the plan
- "requeue: a second revert of the same goal parks with a question"
  - Two `Revert "selfwind: ship p1"` commits on main.
  - Assert the state `parked`, one open `reverted-twice` question and the status `Needs answer`.
- "requeue fallback: no kept goal gives the Goal section, and no plan file gives the not-found line"
  - No kept goal, and `tests` is `[]`.
  - First call: the goal file starts with the trimmed `## Goal` text of the plan, holds `Failing tests: none named`, and ends with the `Question for the planner:` line.
  - Delete the goal file and call `requeue` again, now that the plan file is gone. The goal file starts with `The original goal text was not found.`, HEAD does not move, and `pushed` is `false`.
- "requeue push: a push to a missing origin gives pushed false and keeps the commit"
  - Set `remote.origin.url` to a path that does not exist.
  - Assert `pushed` is `false` and the subject of HEAD is `selfwind: requeue p1`.
- "requeue output cut: the goal holds the last 60 lines of the log, at most 4000 characters"
  - A log of 100 lines `line-1` to `line-100`: the goal file holds the lines `  line-41` to `  line-100` and no line `  line-40`.
  - A log of one line of 9000 `x`: the longest run of `x` in the goal file is 4000 long.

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
  - `requeued <h.plan>: failing <names joined by '; ', or 'no test named'>; output in <h.log>` when requeued
  - `requeued <h.plan>: reverted twice, a question waits` when parked
- Return 1.
- A throw from `requeue` is not caught here. It ends the carry as any throw does, and the queue writes its stopped question with the message.
- Never print `parked <id>: ` here, because `shipIt` reads that prefix as a gate question.

`src/cmd/queue.ts`:

- `QueueLine.state` gains `'requeued'`.
- A `requeued` carry result pushes `{ plan, state: 'requeued' }` and continues, with no stopped question.
- The count line and the exit code stay as they are.

`test/queue.test.ts`: in "once: a plan whose ship is reverted is not carried a second time", the expected result becomes `[{ plan: 'a', state: 'requeued' }, { plan: 'b', state: 'shipped' }]`. Update its comment to match. Its name, its `rounds` check, its check that `a1` is built once and its `Ready` check stay. No other test in the file changes.

`test/requeue-carry.test.ts` copies the helpers it needs from `test/queue.test.ts` (`planFor`, `makeRepo`, `withRepo`, `settings`, `harness`, `buildOk`, `depsOf`). Every test drives `queueAll`.

The heal-red suite: `node -e` with a script that prints `not ok 1 - heal only` and exits 1 when `require('node:path').basename(process.cwd()) === 'heal'`, and exits 0 otherwise. So it is green in `.selfwind/work/<id>` and red in `.selfwind/heal`, as in `test/ship-cmd.test.ts` "ship command reverts a ship that turns main red".

- "requeued: a ship reverted on main brings the goal back as Ready with no stopped question"
  - The heal-red suite, a repo with `plans/a.md` from `planFor('a1')`, and `harness([])`.
  - Assert:
    - the result is `[{ plan: 'a', state: 'requeued' }]`
    - a log line matches `^requeued a: failing heal only; output in \.selfwind/heal-[0-9a-f]{7}\.log$`
    - `plans/a.goal.txt` holds `What was learned when plan a was reverted`
    - `plans/a.md` is gone
    - there is no `stopped` question for `a`
    - `statusOf` gives `Ready` for `a`
- "requeued twice: a second revert through the queue parks with the reverted-twice question"
  - The same setup, plus one empty commit `Revert "selfwind: ship a"` on main before the queue runs.
  - Assert:
    - the result is `[{ plan: 'a', state: 'parked' }]`
    - a log line equals `requeued a: reverted twice, a question waits`
    - the questions of `a` hold one open `reverted-twice` question and no `stopped` question
    - `statusOf` gives `Needs answer` for `a`
- "kept goal: an accepted plan leaves a copy of its goal in .selfwind/goals"
  - A green suite (`settings()`), no plan file, `plans/a.goal.txt` holding `Add a thing\n`, and `harness([planFor('a1')])`, whose lead reply is the plan text.
  - Assert that the result is `[{ plan: 'a', state: 'shipped' }]`, that `.selfwind/goals/a.txt` holds `Add a thing\n`, and that `plans/a.goal.txt` is gone.

## Checkpoints

```json
[
  {"id":"c1","title":"A red suite runs twice; the output stays; flaky tests are named","delivers":"Heal reverts only on red twice and keeps both outputs in .selfwind/heal-SHORTSHA.log; heal and ship go on after red then green and write a flaky line naming the tests to the daemon log and the ledger.","use":["node","--test","test/heal.test.ts","test/failing.test.ts","test/ship.test.ts","test/ledger.test.ts"],"status":"done","commit":"adfdb4385c0a0bf76277dea813143bc6912e0bee","evidence":"2026-12-03T12:21:20.829Z: 4 of 4 criteria proved. Tokens 1841629, wall clock 608 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"A reverted plan's goal comes back with what was learned","delivers":"After a revert the plan file leaves main, its goal comes back with the summary, failing tests, red output and reverted commit, and the plan is Ready; a second revert of the same goal parks with one question.","use":["node","--test","test/requeue.test.ts","test/requeue-carry.test.ts","test/queue.test.ts","test/start.test.ts","test/ship-cmd.test.ts"],"status":"done","commit":"f8b326bedd87dfa20a4589ade864af7918e9b1b9","evidence":"2026-12-03T12:33:42.835Z: 4 of 4 criteria proved. Tokens 1996835, wall clock 741 s, human touches 0. Levels: t3 haiku/high, t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. c1 first. t1 builds alone. t2 waits for t1, because it uses `failingTests` and the `flaky` ledger kind.
2. c2 next. t3 builds alone. t4 waits for t3, because it uses `requeue` and `keepGoal`. t4 relies on the `reverted` result carrying `log` and `tests` from c1.
3. The driver does the rest in its fixed order: build, promote the owned files, prove the criteria, review, run `use`, commit. Then it ships.

Left alone on purpose:

- The suite itself and the fixing of flaky tests.
- The release flow.
- The ship gate that parks the merge of a plan shipped before. A requeued goal that is planned and built again still asks "Merge it again?" before its merge, as today.
- `selfwind heal` on its own still reverts without a requeue. Only the ship flow requeues.

Plan 0040 is reopened and also changes `src/ledger.ts` and `src/cmd/start.ts`. Every `src/cmd/start.ts` line in its Pinned lines is quoted under Pinned lines here.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A main suite that is red once and then green on the same commit is not reverted, and a flaky line names the failing test in the log and the ledger.","test":["node","--test","--test-name-pattern","flaky: a main suite red once","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Change the if on the exit code of the second run so that a green second run counts as red and heal reverts.","find":"if (second.code === 0) {","replace":"if (second.code !== 0) {"},"status":"passed","evidence":"2026-12-03T12:20:24.577Z test 1020 ms, changed run exit 1"},
  {"id":"heal-red-twice-log","task":"t1","claim":"A main suite red twice is reverted and the kept log file holds the output of both runs.","test":["node","--test","--test-name-pattern","red twice: the heal log file","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Write only the output of the second run to the log file.","find":"${whole(first.output)}","replace":"''"},"status":"passed","evidence":"2026-12-03T12:20:26.890Z test 1155 ms, changed run exit 1"},
  {"id":"failing-names","task":"t1","claim":"The names of failing tests are read from both TAP and spec output.","test":["node","--test","--test-name-pattern","failing names: TAP and spec","test/failing.test.ts"],"mutation":{"file":"src/failing.ts","intent":"Ignore TAP not ok lines.","find":"TAP.exec(line) ?? ","replace":"null ?? "},"status":"passed","evidence":"2026-12-03T12:20:27.106Z test 109 ms, changed run exit 1"},
  {"id":"ship-flaky","task":"t2","claim":"A ship suite red once then green merges the plan and writes a flaky line.","test":["node","--test","--test-name-pattern","flaky: a ship suite red once","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Return red on the first red run of the suite.","find":"if (suiteRun.code !== 0) {","replace":"if (suiteRun.code !== 0) { return { state: 'red', output: suiteRun.output };"},"status":"passed","evidence":"2026-12-03T12:20:28.766Z test 981 ms, changed run exit 1"},
  {"id":"requeue-ready","task":"t3","claim":"A reverted plan leaves main and its goal comes back with the summary, failing tests and reverted commit, so the plan is Ready.","test":["node","--test","--test-name-pattern","requeue: a reverted plan comes back","test/requeue.test.ts"],"mutation":{"file":"src/requeue.ts","intent":"Leave the plan file on main instead of removing it.","find":"    git(root, ['rm', '-q', '--', planRel]);","replace":"    git(root, ['status', '-q']);"},"status":"passed","evidence":"2026-12-03T12:31:51.285Z test 1085 ms, changed run exit 1"},
  {"id":"requeue-second","task":"t3","claim":"A second revert of the same goal parks it with one question.","test":["node","--test","--test-name-pattern","requeue: a second revert","test/requeue.test.ts"],"mutation":{"file":"src/requeue.ts","intent":"Park only from the third revert on.","find":"  if (reverts(root, r.plan) >= 2) {","replace":"  if (reverts(root, r.plan) >= 3) {"},"status":"passed","evidence":"2026-12-03T12:31:53.411Z test 1079 ms, changed run exit 1"},
  {"id":"carry-requeued","task":"t4","claim":"A plan whose ship is reverted on main goes back to Ready through the queue with no stopped question.","test":["node","--test","--test-name-pattern","requeued: a ship reverted on main","test/requeue-carry.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Return stopped instead of requeued after a requeue line.","find":"return { state: 'requeued' };","replace":"return { state: 'stopped' };"},"status":"passed","evidence":"2026-12-03T12:31:58.477Z test 2477 ms, changed run exit 1"},
  {"id":"goal-kept","task":"t4","claim":"Accepting a plan keeps a copy of its goal in .selfwind/goals.","test":["node","--test","--test-name-pattern","kept goal: an accepted plan","test/requeue-carry.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Drop the keepGoal call in accept.","find":"keepGoal(root, planId);","replace":"void root;"},"status":"passed","evidence":"2026-12-03T12:32:02.582Z test 2058 ms, changed run exit 1"}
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
