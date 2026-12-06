# Record where the time of a plan goes

## Goal

Today the ledger only shows a plan's time inside its sessions. A session line has its start time in `at` and its wall clock in `wall_ms`. The steps that run outside the sessions only show up in the daemon log: the proof, the use command, the suite at the ship, the merge and the heal. And nothing splits a session into model time and tool time. This plan makes the ledger cover both. Each of those steps writes a step line with its plan, its checkpoint, the step, its start time `at`, its wall clock `wall_ms` and its outcome. Each session line also keeps the model time that the harness reports in its result line (`duration_api_ms` for Claude Code) as `api_ms`, so tool time is `wall_ms` minus `api_ms`. When the harness reports no model time, the line leaves the field out. `docs/commands.md` says that `at` is the start time of a line. It works when a test runs the fake demo through `bin/selfwind.ts` all the way through the ship, and three things hold. First, its ledger has step lines for prove, use, suite and merge. Second, the session and step wall clocks add up to the plan's wall clock (`at` minus `started_at` of its shipped line) within ten seconds. Third, the builder line holds `api_ms` and the reviewer line, whose harness gave none, does not.

## Read first

- `src/ledger.ts`: the `Session` interface, `SCHEMA`, `valid` (the optional `turns` check at line 160 and the `route` line at 157 are the patterns to copy), `append`, `read`.
- `src/adapters/claude-code.ts`: `SessionResult` (line 11), `turnsOf` (line 88), `interpret` (line 211), `failed` in `startSession` (line 273).
- `src/run.ts`: `record` (line 156), `proveStep` (line 281), `useStep` (line 375). `now` is the injected clock.
- `src/rules.ts`: `checkOne` (line 37) runs one rule's test by name in the file the task owns that holds it; `selfwind prove` never calls `checkRules`.
- `src/ship.ts`: step 4, the suite (lines 152 to 163); step 6, the merge (lines 191 to 222); step 7, the shipped line, whose `started_at` is the smallest `at` among the plan's lines. `ShipOpts.now` is the injected clock.
- `src/heal.ts`: `heal` (line 129), `runAt` (line 114), `lastShip` (line 55).
- `src/proof.ts:7`: `Run` is `{ code, timedOut, ms, output }`.
- `src/cmd/demo.ts`: `session`, `fakeStart`, and `main` with `--ship --keep`.
- Session line sites outside `run.ts`: `src/cmd/start.ts:188`, `src/planreview.ts:83`, `src/shipfix.ts:111`, `src/learn.ts:222`, `src/misses.ts:49`, `src/intake.ts:275`, `src/cmd/session.ts:93`.
- Tests to copy from: `test/run.test.ts` (`sessionsOf`, and `turns recorded:` at line 1084), `test/ledger.test.ts` (`turns kept:` at 233, `turns refused:` at 251), `test/adapter.test.ts` (`session turns:` at 411, `turn shapes:` at 435), `test/fixtures/fake-harness.ts:44` (the result line), `test/demo.test.ts` (the `demo` helper and the `kept` dir clean-up), `test/commands-doc.test.ts` (it pins `docs/commands.md` word for word in `DOC`).

Pinned lines: this plan changes no pinned line. Keep these lines exactly as they are, and add no second copy of any of them, because `selfwind prove` refuses a `find` that shows up twice:
- `src/ship.ts`: `const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });`, `if (suiteRun.code !== 0) {`, `await flakyGoals(root, now(), log);`, `lineFor(ledgerFile(root), planId, now());`, `already: false, pushed, tested };`, `gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);`.
- `src/heal.ts`: `if (first.code === 0) return { state: 'green', main };`, `if (second.code === 0) {`, `const rv = revertShip(root, detail, now());`, `await flakyGoals(root, now(), log);`, `if (config.suite === null) return { state: 'no-suite' };`.
- `src/ledger.ts`: line 158 with `&& kind !== 'flaky-goal'` and `&& kind !== 'released') return false;` (add the step kind on a line of its own, as `route` does), the `turns` check line, `if (kind === 'learn') return fieldsHold(rec, SCHEMA.learn)`, `checkpoint: 'str', reasons: 'str' }`.
- `src/run.ts`: `...(typeof r.turns === 'number' ? { turns: r.turns`, `if (r.ok) appendPrinciples(ledger`, `if (r.limited) append(ledger`.
- `src/adapters/claude-code.ts`: `const limited = o.is_error === true`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Model time and step lines in the ledger and the adapter","owns":["src/ledger.ts","test/ledger.test.ts","src/adapters/claude-code.ts","test/adapter.test.ts","test/fixtures/fake-harness.ts","docs/commands.md","test/commands-doc.test.ts"],"waits":[],"why":"Every other task writes the fields this task defines.","rules":[{"rule":"A session gives duration_api_ms of its harness result line as apiMs, and null when it has no result line.","test":"model time: a session gives duration_api_ms of its result line as apiMs, and null when it has no result line"},{"rule":"A session whose command cannot start or that times out gives apiMs null.","test":"model time failed: a session whose command cannot start or that times out gives apiMs null"},{"rule":"apiMsOf takes a finite number of 0 or more and gives null for anything else.","test":"model time shapes: apiMsOf takes a number of 0 or more and gives null for anything else"},{"rule":"A session line may hold api_ms, and a line without it stays valid.","test":"model time kept: a session line with api_ms is valid and reads back with it, and one without stays valid"},{"rule":"A session line whose api_ms is no finite number of 0 or more is not valid, and append throws on it.","test":"model time refused: a session line whose api_ms is no number of 0 or more is not valid, and append throws"},{"rule":"modelTime gives api_ms for a finite number of 0 or more and no field for anything else.","test":"model time fields: modelTime gives api_ms for a number of 0 or more and no field for null, undefined or anything else"},{"rule":"A step line of each of prove, use, suite, merge and heal is valid and reads back as written.","test":"step line: a step line of each of prove, use, suite, merge and heal is valid and reads back"},{"rule":"A step line with an unknown step, an unknown outcome or a wall clock below 0 is not valid.","test":"step refused: a step line with an unknown step or outcome, or a wall clock below 0, is not valid"},{"rule":"stepOutcome gives timeout for a run that timed out, ok for exit code 0 and failed otherwise.","test":"step outcome: stepOutcome gives timeout for a timed out run, ok for exit code 0 and failed otherwise"},{"rule":"proveOutcome gives ok for a passed proof, timeout for a prove run that timed out and failed otherwise.","test":"prove outcome: proveOutcome gives ok for a passed proof, timeout for a prove run that timed out and failed otherwise"}]},
  {"id":"t2","checkpoint":"c1","title":"Run writes model time and the prove and use step lines","owns":["src/run.ts","test/run.test.ts"],"waits":["t1"],"why":"It writes the api_ms field and the step kind that t1 makes valid, with modelTime, stepOutcome and proveOutcome from t1.","rules":[{"rule":"A run session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"model time recorded: a session that gives its model time has api_ms in its ledger line, and one that gives none has no such field"},{"rule":"A checkpoint that passes writes a prove step line and a use step line with its plan, its checkpoint, the start time, the wall clock and outcome ok.","test":"step lines: a checkpoint that passes writes a prove step line and a use step line with its plan, its checkpoint, a start time, a wall clock and outcome ok"},{"rule":"A use command that fails writes a use step line with outcome failed.","test":"step lines failed: a use command that fails writes a use step line with outcome failed"},{"rule":"A proof that fails writes a prove step line with outcome failed.","test":"step lines prove failed: a proof that fails writes a prove step line with outcome failed"},{"rule":"The wall clock of the prove step line covers the rule check as well as the prove run.","test":"step lines rule time: a rule test that waits 1500 ms gives the prove step line a wall clock of 1500 ms or more"}]},
  {"id":"t3","checkpoint":"c1","title":"Ship and heal write the suite, merge and heal step lines","owns":["src/ship.ts","test/ship.test.ts","src/heal.ts","test/heal.test.ts"],"waits":["t1"],"why":"It writes the step kind that t1 makes valid, with stepOutcome from t1.","rules":[{"rule":"A ship writes a suite step line and then a merge step line, both of the plan with an empty checkpoint and outcome ok, before its shipped line.","test":"ship steps: a ship writes a suite step line and then a merge step line, both of the plan with an empty checkpoint and outcome ok, before its shipped line"},{"rule":"A suite that is red twice writes two suite step lines with outcome failed and no merge step line.","test":"ship steps red: a suite that is red twice writes two suite step lines with outcome failed and no merge step line"},{"rule":"Each failed end of the merge writes one merge step line with outcome failed.","test":"ship steps merge failed: a merge conflict, a failed push to a plain remote, and a failed push, pr create, pr merge or pull on GitHub each write one merge step line with outcome failed"},{"rule":"The wall clock of the merge step line runs from the start of step 6 to its end, so it covers the push, the pull request and the pull.","test":"ship steps merge time: on GitHub, a pr merge during which the clock moves 5000 ms gives a merge step line with a wall clock of 5000 ms or more"},{"rule":"A ship that is not ready, already shipped or has no suite writes no step line, and a ship parked at the gate writes its suite step line and no merge step line.","test":"ship steps none: a ship that is not ready, already shipped or has no suite writes no step line, and one parked at the gate writes no merge step line"},{"rule":"A heal that runs the suite writes one heal step line per suite run, with the plan of the last ship and an empty checkpoint.","test":"heal step: a heal that runs the suite writes one heal step line per run, with the plan of the last ship and an empty checkpoint"},{"rule":"A heal that skips the suite or has no suite writes no step line.","test":"heal step none: a heal that skips the suite or has no suite writes no step line"}]},
  {"id":"t4","checkpoint":"c1","title":"Every other session line keeps the model time","owns":["src/cmd/start.ts","test/start.test.ts","src/planreview.ts","test/planreview.test.ts","src/shipfix.ts","src/learn.ts","test/learn.test.ts","src/misses.ts","test/misses.test.ts","src/intake.ts","test/intake.test.ts","src/cmd/session.ts","test/session.test.ts"],"waits":["t1"],"why":"It spreads modelTime from t1 into each session line, and its session command test reads the duration_api_ms that t1 adds to the fake harness.","rules":[{"rule":"The planner session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"planner model time: the planner session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"The plan review session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"plan review model time: the plan review session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"The ship fix session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"ship fix model time: the ship-fix session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"The learner session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"learner model time: the learner session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"The misses session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"misses model time: the misses session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"The intake session line holds api_ms when the session gives its model time and no such field when it gives none.","test":"intake model time: the intake session line holds api_ms when the session gives its model time, and no such field when it gives none"},{"rule":"selfwind session writes the duration_api_ms of its harness as api_ms, and no api_ms when the harness prints no result line.","test":"session model time: selfwind session writes api_ms from the result line of its harness, and no api_ms when the harness prints no result line"}]},
  {"id":"t5","checkpoint":"c1","title":"The shipped demo shows where the time of its plan went","owns":["src/cmd/demo.ts","test/demo.test.ts"],"waits":["t2","t3"],"why":"Its tests read the step lines that t2 and t3 write.","rules":[{"rule":"The fake demo, shipped, leaves step lines for prove, use, suite and merge, and its session and step wall clocks add up to the plan's wall clock within ten seconds.","test":"plan time: the fake demo shipped leaves step lines for prove, use, suite and merge, and its session and step wall clocks add up to the wall clock of the plan within ten seconds"},{"rule":"In the fake demo, the builder session line holds the api_ms its harness gave and the reviewer line, whose harness gave none, has no api_ms.","test":"plan model time: in the fake demo shipped, the builder session line holds the api_ms its harness gave and the reviewer line, whose harness gave none, has no api_ms"}]}
]
```

### t1

`src/adapters/claude-code.ts`:
- `SessionResult` gets `apiMs?: number | null`.
- Add `export function apiMsOf(result: Record<string, unknown>): number | null`. It returns `duration_api_ms` of the result line when that is a finite number of 0 or more, else null. Put it next to `turnsOf`.
- In `interpret`, the result path sets `apiMs: apiMsOf(o)` and the path with no result line sets `apiMs: null`.
- `failed` in `startSession` sets `apiMs: null`. That also covers the aborted and timed out ends, which spread `failed(...)`.

`test/fixtures/fake-harness.ts`: add `duration_api_ms: 3` to `base` on line 44.

The tests go in these files:
- `test/adapter.test.ts`:
  - `model time:` checks that `startSession` gives `apiMs` 3 for each mode that prints a result line (`ok`, `stream`, `error`), and null for `garbage`, as `session turns:` does.
  - `model time failed:` checks that `apiMs` is null for a `bin` that does not exist and for the `hang` mode with a deadline of 2000 ms, as the last two blocks of `session turns:` do.
  - `model time shapes:` copies `turn shapes:`.
- `test/ledger.test.ts`: `model time kept:`, `model time refused:`, `model time fields:`, `step line:`, `step refused:`, `step outcome:` and `prove outcome:`. Copy `turns kept:` and `turns refused:`.
- `test/commands-doc.test.ts`: the renamed doc test.

`src/ledger.ts`:
- `Session` gets `api_ms?: number`. In `valid`, add one new line after the `turns` check: a session line whose `api_ms` is there but is no finite number of 0 or more is not valid.
- Add `export function modelTime(r: { apiMs?: number | null }): { api_ms?: number }`. It returns `{ api_ms: r.apiMs }` when `r.apiMs` is a finite number of 0 or more, else `{}`. Every session site spreads it next to its `turns` spread.
- Add `export interface Step { kind: 'step'; at: number; plan: string; checkpoint: string; step: 'prove' | 'use' | 'suite' | 'merge' | 'heal'; wall_ms: number; outcome: 'ok' | 'failed' | 'timeout' }` and add it to `Entry`.
- Add `SCHEMA.step = { at: 'num', plan: 'str', checkpoint: 'str', step: 'str', wall_ms: 'num', outcome: 'str' }`. In `valid`, add a line of its own like the `route` line: `if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && <step in STEPS> && <outcome in STEP_OUTCOMES>;`. A `wall_ms` below 0 is not valid. Do not edit line 158.
- `at` is the time the step started, and `wall_ms` is its length.
- Add `export function stepOutcome(r: { code: number | null; timedOut: boolean }): Step['outcome']`: `timeout` when `timedOut`, `ok` when `code === 0`, else `failed`.
- Add `export function proveOutcome(passed: boolean, r: { timedOut: boolean }): Step['outcome']`: `ok` when `passed`, `timeout` when `r.timedOut`, else `failed`.

`docs/commands.md`: after the last line of the section Seats, add one empty line, then these lines word for word, each paragraph on one line with an empty line between:

```
## The ledger

`.selfwind/ledger.jsonl` holds one JSON line per event. The field `at` of every line is its start time, in milliseconds since 1970: when its session or step started, or the moment of an event that takes no time.

A session line holds its wall clock in `wall_ms` and, when the harness reports it, its model time in `api_ms`; for Claude Code that is `duration_api_ms` of its result line. The tool time of a session is `wall_ms` minus `api_ms`.

A step line holds a step outside the sessions: `prove`, `use`, `suite`, `merge` or `heal`, with its plan, its checkpoint, its wall clock in `wall_ms` and its outcome, `ok`, `failed` or `timeout`. The suite and the merge of a ship have an empty checkpoint, and a heal step names the plan of the last ship.
```

`test/commands-doc.test.ts`: add those lines to `DOC` in their place. Rename the test `commands doc: the file is its title, what selfwind stands for, the list about the commands and the section Seats` to `commands doc: the file is its title, what selfwind stands for, the list about the commands, the section Seats and the section The ledger`.

### t2

`src/run.ts`, using `modelTime`, `stepOutcome` and `proveOutcome` from `src/ledger.ts`:
- In `record`, add `...modelTime(r),` on a new line after the `turns` spread.
- `proveStep`:
  - Take `const at = now();` before `runProcess`.
  - On every exit (all four ends), append one step line `{ kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'prove', wall_ms: now() - at, outcome: proveOutcome(st.proof === 'passed', r) }`.
  - Take the end time after `checkRules`, so the time covers both the prove run and the rule check.
  - A small inner function or a `try`/`finally` is fine.
- `useStep`: take `at` before `runProcess`, then append `{ kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) }` before the pass or fail branch.

In `test/run.test.ts`:
- Copy `turns recorded:` for `model time recorded:`, with fake results that give `apiMs: 4200` and `apiMs: null`.
- The step tests read the step lines from the ledger.
- For `step lines prove failed:`, a builder that writes code whose test fails is enough.
- `step lines rule time:` uses the real clock. Its fixture task owns two test files: the criterion's test is in one, and a rule's test, which waits 1500 ms and then passes, is in the other. `selfwind prove` runs only the criterion's test, so the wait falls in the rule check alone. The test checks that the prove step line has outcome `ok` and `wall_ms` of 1500 or more.

The timeout outcome of a prove run comes from `proveOutcome`, which t1 tests. A prove run only times out after `PROVE_SLACK_MS` (60 s), so no run test forces it.

### t3

`src/ship.ts`, using `stepOutcome`:
- Step 4:
  - Take `at` with `now()` before each of the two suite runs.
  - After each run, append `{ kind: 'step', at, plan: planId, checkpoint: '', step: 'suite', wall_ms: now() - at, outcome: stepOutcome(<that run>) }`.
  - Keep the `suiteRun` and `again` lines as they are.
- Step 6:
  - Take `at` with `now()` right after `log(`ship ${planId} merge`)`.
  - Write one `merge` step line when step 6 ends. Its time covers the push, the pull request and the pull, as well as the local merge.
  - Outcome `ok` when step 6 ends well, written before the step 7 shipped line.
  - Outcome `failed` on each of the six `return { state: 'failed', ... }` inside step 6: GitHub push (line 197), pr create (200), pr merge (203), pull (206), local merge conflict (214), and the push to a plain remote (219).
- Steps 1 to 3 and step 5 write no step line.

`src/heal.ts`:
- After the skip check, before the first suite run, find the plan once with `lastShip(root)?.plan ?? ''`.
- Around each `runAt` call in `heal`, take `at` with `now()`, then append `{ kind: 'step', at, plan, checkpoint: '', step: 'heal', wall_ms: now() - at, outcome: stepOutcome(<that run>) }` right after the call.
- A skipped heal and a heal with no suite write none.

Tests: `test/ship.test.ts` and `test/heal.test.ts` already build repos with a suite. Read the ledger of the root after the call.
- `ship steps merge failed:` runs the six failing cases the file already has, each in its own repo. Copy the fixtures of `a conflict fails at merge` (line 295), `a push that fails leaves the merge` (277), `GitHub: a push that fails is failed at push` (556), `GitHub: pr create with any other output` (347), `GitHub: pr merge that fails` (363) and `GitHub: a pull that cannot fast-forward` (586). Each case has exactly one merge step line, with outcome `failed`.
- `ship steps merge time:` copies `GitHub: pr create, then pr merge, then the pull` (309). It passes `now` as a counter clock, and its `hub` adds 5000 to that clock when `args[1] === 'merge'`.
- `ship steps none:` uses the fixtures of `an open checkpoint is not ready` (154), `no suite parks` (210), `shipped already` (232) and `gates merge parks` (187). For shipped already, the second call adds no step line.
- `heal step none:` uses the fixtures of `skip: a main that is the ship merge with the tested tree` (710) and `no-suite` (246).

### t4

Add `...modelTime(r)` (or `...modelTime(result)`) to the session line in each of these, using `modelTime` from `src/ledger.ts`:
- `src/cmd/start.ts:188` (planner)
- `src/planreview.ts:83`
- `src/shipfix.ts:111`
- `src/learn.ts:222`
- `src/misses.ts:49`
- `src/intake.ts:275`
- `src/cmd/session.ts:93` (`sessionLine`)

Where a `turns` spread stands, put the new spread on its own line right after it.

Tests: each one runs its site twice, once with a fake start that gives `apiMs: 4200` and once with a fake start that gives none. It reads that site's session line from the ledger and checks `api_ms` 4200, then no `api_ms` key.
- `planner model time:` and `ship fix model time:` go in `test/start.test.ts`. The ship fix test copies the test that reads the session line of task `ship-fix` (line 1094).
- `plan review model time:` goes in `test/planreview.test.ts`.
- `learner model time:` goes in `test/learn.test.ts`, `misses model time:` in `test/misses.test.ts` and `intake model time:` in `test/intake.test.ts`, each copying a test of its file that reads the session line.
- `session model time:` goes in `test/session.test.ts`. It copies `session writes ledger line with seat, model, tokens and wall clock` (line 235). With the fake harness in mode `ok`, the line holds `api_ms` 3, the `duration_api_ms` t1 adds to the fixture. In mode `garbage`, the line has no `api_ms` key.

### t5

`src/cmd/demo.ts`:
- `session(text, ok)` gets a third optional parameter `apiMs?: number`. When given, it is set on the result.
- The fake builder returns `session(..., true, 60)`. The fake reviewer and the fake lead give no `apiMs`.
- The fake `wallMs` stays 100.

`test/demo.test.ts`: add two new tests, `plan time:` and `plan model time:`. The existing tests `demo --keep leaves a repo whose branch holds the built change and a done checkpoint` (line 45) and `demo principle: ...` (line 61) keep `--keep` without `--ship` and stay exactly as they are.

Each of the two new tests runs `demo(['--adapter', 'fake', '--ship', '--keep'])` and expects exit 0. It takes the kept dir from the last line, reads `ledgerFile(dir)` and keeps the lines whose `plan` is `0001-add`. In `finally` it removes `dir` and `${dir}-remote.git`.
- `plan time:` finds step lines with `step` `prove` and `use` (checkpoint `c1`), and `suite` and `merge` (checkpoint `''`), all with outcome `ok`. It finds the shipped line. It checks that the sum of `wall_ms` over the session and step lines differs from `at - started_at` of the shipped line by at most 10000 ms.
- `plan model time:` checks that the builder session line has `api_ms` 60 and that the reviewer session line has no `api_ms` key.

## Checkpoints

```json
[
  {"id":"c1","title":"The ledger shows where the time of a plan goes","delivers":"The ledger now has the time of a plan's steps outside its sessions. The proof, the use command, the suite at the ship, the merge and the heal each write a step line with the plan, the checkpoint, the step, the start time, the wall clock and the outcome. Every session line keeps the model time the harness reports as api_ms, and leaves it out when there is none. docs/commands.md says that at is the start time of a line. Run through the ship, the fake demo's step and session wall clocks add up to the plan's wall clock within ten seconds.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const home=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake','--ship','--keep'],{cwd:home,env:env,encoding:'utf8',timeout:300000});const nl=String.fromCharCode(10);const out=String(r.stdout).split(nl).map((l)=>l.trim()).filter((l)=>l!=='');const last=out.length>0?out[out.length-1]:'';const kept=last.startsWith('kept ')?last.slice(5):'';let e=[];if(kept!==''){const f=path.join(kept,'.selfwind','ledger.jsonl');if(fs.existsSync(f))e=fs.readFileSync(f,'utf8').split(nl).filter((l)=>l.trim()!=='').map((l)=>JSON.parse(l)).filter((x)=>x.plan==='0001-add');fs.rmSync(kept,{recursive:true,force:true});fs.rmSync(kept+'-remote.git',{recursive:true,force:true});}fs.rmSync(home,{recursive:true,force:true});const names=e.filter((x)=>x.kind==='step').map((x)=>x.step);const miss=['prove','use','suite','merge'].filter((s)=>!names.includes(s));const sh=e.find((x)=>x.kind==='shipped');const sum=e.filter((x)=>x.kind==='session'||x.kind==='step').reduce((a,x)=>a+x.wall_ms,0);const wall=sh?sh.at-sh.started_at:-1;const b=e.find((x)=>x.kind==='session'&&x.role==='builder');console.log('steps '+names.join(' ')+' | sessions and steps '+sum+' ms | plan '+wall+' ms | builder api_ms '+(b&&typeof b.api_ms==='number'?b.api_ms:'none'));if(r.status!==0||miss.length>0||!sh||Math.abs(wall-sum)>10000||!b||typeof b.api_ms!=='number'){console.error('missing: '+miss.join(', '),r.status,r.stderr);process.exit(1);}"],"status":"done","commit":"44e01367d60cb5340f524940d9b8707b58f96e63","evidence":"2026-12-05T11:16:02.553Z: 10 of 10 criteria proved. Tokens 3798287, wall clock 2296 s, human touches 0. Levels: t1 haiku/low, t2 sonnet/medium, t3 haiku/low, t4 haiku/low, t5 haiku/low, reviewer sonnet/high."}
]
```

## How it runs

The plan has one checkpoint:
- t1 goes first. It defines `api_ms`, the step kind, `modelTime`, `stepOutcome`, `proveOutcome`, the fake harness's `duration_api_ms` and the doc section.
- t2, t3 and t4 wait for t1 and then run side by side, on files no other task touches.
- t5 waits for t2 and t3, because its demo tests read their step lines.

The use command runs the fake demo through `bin/selfwind.ts` with `--ship --keep`, in a temp folder with a home of its own. It reads the kept ledger and prints the steps it found, the summed wall clock and the plan's wall clock. It fails unless prove, use, suite and merge are there, the two clocks are within ten seconds, and the builder line holds `api_ms`.

What stays outside on purpose:
- The use check of the route, at the start of a plan, writes no step line. Each of its use commands has a short timeout, and the goal does not name it.
- The heal runs after the shipped line, so its step lines are not part of the plan's wall clock.
- `summary` and the status screens read nothing new yet. Reading the new lines is a later goal.

## The proof

```json
[
  {"id":"adapter-model-time","task":"t1","claim":"A session gives duration_api_ms of its result line as apiMs.","test":["node","--test","--test-name-pattern","model time:","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"In interpret, give apiMs: null instead of apiMsOf(o) on the result path.","find":"    apiMs: apiMsOf(o),","replace":"    apiMs: null,"},"status":"passed","evidence":"2026-12-05T11:13:47.803Z test 573 ms, changed run exit 1"},
  {"id":"ledger-step-kind","task":"t1","claim":"A step line of each step is valid and reads back.","test":["node","--test","--test-name-pattern","step line:","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Make the step line in valid return false.","find":"  if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && STEPS.includes(rec.step as string) && STEP_OUTCOMES.includes(rec.outcome as string);","replace":"  if (kind === 'step') return false;"},"status":"passed","evidence":"2026-12-05T11:13:48.133Z test 207 ms, changed run exit 1"},
  {"id":"ledger-doc-at","task":"t1","claim":"docs/commands.md names at as the start time of a ledger line.","test":["node","--test","--test-name-pattern","commands doc: the file is","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Write `end time` instead of `start time` in the sentence on `at`.","find":"The field `at` of every line is its start time","replace":"The field `at` of every line is its end time"},"status":"passed","evidence":"2026-12-05T11:13:48.460Z test 110 ms, changed run exit 1"},
  {"id":"run-step-lines","task":"t2","claim":"A checkpoint that passes writes a prove and a use step line with outcome ok.","test":["node","--test","--test-name-pattern","step lines:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave out the append of the use step line in useStep.","find":"append(ledger, { kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) });","replace":"void at;"},"status":"passed","evidence":"2026-12-05T11:13:52.864Z test 2101 ms, changed run exit 1"},
  {"id":"run-model-time","task":"t2","claim":"A run session line holds api_ms when the session gives its model time.","test":["node","--test","--test-name-pattern","model time recorded:","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the modelTime spread out of record.","find":"...modelTime(r),","replace":"...{},"},"status":"passed","evidence":"2026-12-05T11:13:57.377Z test 2206 ms, changed run exit 1"},
  {"id":"ship-step-lines","task":"t3","claim":"A ship writes a suite step line and a merge step line before its shipped line.","test":["node","--test","--test-name-pattern","ship steps:","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Leave out the append of the merge step line when step 6 ends well.","find":"mergeStep('ok');","replace":"void 0;"},"status":"passed","evidence":"2026-12-05T11:14:00.465Z test 1543 ms, changed run exit 1"},
  {"id":"heal-step-line","task":"t3","claim":"A heal that runs the suite writes a heal step line with the plan of the last ship.","test":["node","--test","--test-name-pattern","heal step:","test/heal.test.ts"],"mutation":{"file":"src/heal.ts","intent":"Leave out the append of the heal step line after the first suite run.","find":"stepLine(firstAt, first);","replace":"void firstAt;"},"status":"passed","evidence":"2026-12-05T11:14:05.714Z test 2561 ms, changed run exit 1"},
  {"id":"planner-model-time","task":"t4","claim":"The planner session line holds api_ms when the session gives its model time.","test":["node","--test","--test-name-pattern","planner model time:","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave the modelTime spread out of the planner session line.","find":"...modelTime(r),","replace":"...modelTime({}),"},"status":"passed","evidence":"2026-12-05T11:14:15.359Z test 6914 ms, changed run exit 1"},
  {"id":"plan-time-sum","task":"t5","claim":"In the shipped fake demo, the session and step wall clocks add up to the plan's wall clock within ten seconds.","test":["node","--test","--test-name-pattern","plan time:","test/demo.test.ts"],"mutation":{"file":"src/cmd/demo.ts","intent":"Make the fake session report a wallMs of 20000 instead of 100.","find":"wallMs: 100","replace":"wallMs: 20000"},"status":"passed","evidence":"2026-12-05T11:14:22.213Z test 3497 ms, changed run exit 1"},
  {"id":"plan-time-model","task":"t5","claim":"In the shipped fake demo, the builder line holds api_ms and the reviewer line has none.","test":["node","--test","--test-name-pattern","plan model time:","test/demo.test.ts"],"mutation":{"file":"src/cmd/demo.ts","intent":"Let the fake builder return its session without apiMs.","find":", true, 60);","replace":", true);"},"status":"passed","evidence":"2026-12-05T11:14:28.979Z test 3401 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks these points:
- Every pinned line named in Read first is unchanged and is still there only once.
- `at` of each step line is taken before the step and `wall_ms` after it, with the injected clock.
- The merge step line is written on every end of step 6 and before the shipped line.
- No session site writes `api_ms` other than through `modelTime`.
- The docs section matches the text in t1 word for word.

The evidence of `c1` names the levels that ran. After the next small plans, the ledger shows how a plan's minutes split between model time, tool time and each step outside the sessions.

## Replaced

- run-step-lines, replaced by 0090-bug-failure-no-rebuild: The use step still writes one step line with its plan, checkpoint, start time, wall clock and outcome, and a failed one also carries its fingerprint, as use-print holds.
