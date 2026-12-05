# Record where the time of a plan goes

## Goal

Today the ledger only shows a plan's time inside its sessions. A session line has its start time in `at` and its wall clock in `wall_ms`. The steps that run outside the sessions only show up in the daemon log: the proof, the use command, the suite at the ship, the merge and the heal. And nothing splits a session into model time and tool time. This plan makes the ledger cover both. Each of those steps writes a step line with its plan, its checkpoint, the step, its start time `at`, its wall clock `wall_ms` and its outcome. Each session line also keeps the model time that the harness reports in its result line (`duration_api_ms` for Claude Code) as `api_ms`, so tool time is `wall_ms` minus `api_ms`. When the harness reports no model time, the line leaves the field out. `docs/commands.md` says that `at` is the start time of a line. It works when a test runs the fake demo through `bin/selfwind.ts` all the way through the ship, and three things hold. First, its ledger has step lines for prove, use, suite and merge. Second, the session and step wall clocks add up to the plan's wall clock (`at` minus `started_at` of its shipped line) within ten seconds. Third, the builder line holds `api_ms` and the reviewer line, whose harness gave none, does not.

## Read first

- `src/ledger.ts`: the `Session` interface, `SCHEMA`, `valid` (the optional `turns` check at line 160 and the `route` line at 157 are the patterns to copy), `append`, `read`.
- `src/adapters/claude-code.ts`: `SessionResult` (line 11), `turnsOf` (line 88), `interpret` (line 211), `failed` in `startSession` (line 273).
- `src/run.ts`: `record` (line 156), `proveStep` (line 281), `useStep` (line 375). `now` is the injected clock.
- `src/ship.ts`: step 4, the suite (lines 152 to 163); step 6, the merge (lines 191 to 222); step 7, the shipped line, whose `started_at` is the smallest `at` among the plan's lines.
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
  {"id": "t1", "checkpoint": "c1", "title": "Model time and step lines in the ledger and the adapter", "owns": ["src/ledger.ts", "test/ledger.test.ts", "src/adapters/claude-code.ts", "test/adapter.test.ts", "test/fixtures/fake-harness.ts", "docs/commands.md", "test/commands-doc.test.ts"], "waits": [], "why": "Every other task writes the fields this task defines.", "rules": [
    {"rule": "A session gives duration_api_ms of its harness result line as apiMs, and null when it has no result line.", "test": "model time: a session gives duration_api_ms of its result line as apiMs, and null when it has no result line"},
    {"rule": "apiMsOf takes a finite number of 0 or more and gives null for anything else.", "test": "model time shapes: apiMsOf takes a number of 0 or more and gives null for anything else"},
    {"rule": "A session line may hold api_ms, and a line without it stays valid.", "test": "model time kept: a session line with api_ms is valid and reads back with it, and one without stays valid"},
    {"rule": "A session line whose api_ms is no finite number of 0 or more is not valid, and append throws on it.", "test": "model time refused: a session line whose api_ms is no number of 0 or more is not valid, and append throws"},
    {"rule": "modelTime gives api_ms for a finite number of 0 or more and no field for anything else.", "test": "model time fields: modelTime gives api_ms for a number of 0 or more and no field for null, undefined or anything else"},
    {"rule": "A step line of each of prove, use, suite, merge and heal is valid and reads back as written.", "test": "step line: a step line of each of prove, use, suite, merge and heal is valid and reads back"},
    {"rule": "A step line with an unknown step, an unknown outcome or a wall clock below 0 is not valid.", "test": "step refused: a step line with an unknown step or outcome, or a wall clock below 0, is not valid"},
    {"rule": "stepOutcome gives timeout for a run that timed out, ok for exit code 0 and failed otherwise.", "test": "step outcome: stepOutcome gives timeout for a timed out run, ok for exit code 0 and failed otherwise"}
  ]},
  {"id": "t2", "checkpoint": "c1", "title": "Run writes model time and the prove and use step lines", "owns": ["src/run.ts", "test/run.test.ts"], "waits": ["t1"], "why": "It writes the api_ms field and the step kind that t1 makes valid, with modelTime and stepOutcome from t1.", "rules": [
    {"rule": "A run session line holds api_ms when the session gives its model time and no such field when it gives none.", "test": "model time recorded: a session that gives its model time has api_ms in its ledger line, and one that gives none has no such field"},
    {"rule": "A checkpoint that passes writes a prove step line and a use step line with its plan, its checkpoint, the start time, the wall clock and outcome ok.", "test": "step lines: a checkpoint that passes writes a prove step line and a use step line with its plan, its checkpoint, a start time, a wall clock and outcome ok"},
    {"rule": "A use command that fails writes a use step line with outcome failed.", "test": "step lines failed: a use command that fails writes a use step line with outcome failed"},
    {"rule": "A proof that fails writes a prove step line with outcome failed.", "test": "step lines prove failed: a proof that fails writes a prove step line with outcome failed"}
  ]},
  {"id": "t3", "checkpoint": "c1", "title": "Ship and heal write the suite, merge and heal step lines", "owns": ["src/ship.ts", "test/ship.test.ts", "src/heal.ts", "test/heal.test.ts"], "waits": ["t1"], "why": "It writes the step kind that t1 makes valid, with stepOutcome from t1.", "rules": [
    {"rule": "A ship writes a suite step line and then a merge step line, both of the plan with an empty checkpoint and outcome ok, before its shipped line.", "test": "ship steps: a ship writes a suite step line and then a merge step line, both of the plan with an empty checkpoint and outcome ok, before its shipped line"},
    {"rule": "A suite that is red twice writes two suite step lines with outcome failed and no merge step line.", "test": "ship steps red: a suite that is red twice writes two suite step lines with outcome failed and no merge step line"},
    {"rule": "A merge that fails writes a merge step line with outcome failed.", "test": "ship steps merge failed: a merge that conflicts writes a merge step line with outcome failed"},
    {"rule": "A heal that runs the suite writes one heal step line per suite run, with the plan of the last ship and an empty checkpoint.", "test": "heal step: a heal that runs the suite writes one heal step line per run, with the plan of the last ship and an empty checkpoint"}
  ]},
  {"id": "t4", "checkpoint": "c1", "title": "Every other session line keeps the model time", "owns": ["src/cmd/start.ts", "test/start.test.ts", "src/planreview.ts", "test/planreview.test.ts", "src/shipfix.ts", "src/learn.ts", "src/misses.ts", "src/intake.ts", "src/cmd/session.ts"], "waits": ["t1"], "why": "It spreads modelTime from t1 into each session line.", "rules": [
    {"rule": "The planner session line holds api_ms when the session gives its model time and no such field when it gives none.", "test": "planner model time: the planner session line holds api_ms when the session gives its model time, and no such field when it gives none"},
    {"rule": "The plan review session line holds api_ms when the session gives its model time and no such field when it gives none.", "test": "plan review model time: the plan review session line holds api_ms when the session gives its model time, and no such field when it gives none"}
  ]},
  {"id": "t5", "checkpoint": "c1", "title": "The shipped demo shows where the time of its plan went", "owns": ["src/cmd/demo.ts", "test/demo.test.ts"], "waits": ["t2", "t3"], "why": "Its tests read the step lines that t2 and t3 write.", "rules": [
    {"rule": "The fake demo, shipped, leaves step lines for prove, use, suite and merge, and its session and step wall clocks add up to the plan's wall clock within ten seconds.", "test": "plan time: the fake demo shipped leaves step lines for prove, use, suite and merge, and its session and step wall clocks add up to the wall clock of the plan within ten seconds"},
    {"rule": "In the fake demo, the builder session line holds the api_ms its harness gave and the reviewer line, whose harness gave none, has no api_ms.", "test": "plan model time: in the fake demo shipped, the builder session line holds the api_ms its harness gave and the reviewer line, whose harness gave none, has no api_ms"}
  ]}
]
```

### t1

`src/adapters/claude-code.ts`:
- `SessionResult` gets `apiMs?: number | null`.
- Add `export function apiMsOf(result: Record<string, unknown>): number | null`. It returns `duration_api_ms` of the result line when that is a finite number of 0 or more, else null. Put it next to `turnsOf`.
- In `interpret`, the result path sets `apiMs: apiMsOf(o)` and the path with no result line sets `apiMs: null`. `failed` in `startSession` sets `apiMs: null`.

`test/fixtures/fake-harness.ts`: add `duration_api_ms: 3` to `base` on line 44. The adapter test checks that `startSession` gives `apiMs` 3 for each mode that prints a result line, and null for `garbage`, as `session turns:` does.

`src/ledger.ts`:
- `Session` gets `api_ms?: number`. In `valid`, add one new line after the `turns` check: a session line whose `api_ms` is there but is no finite number of 0 or more is not valid.
- Add `export function modelTime(r: { apiMs?: number | null }): { api_ms?: number }`. It returns `{ api_ms: r.apiMs }` when `r.apiMs` is a finite number of 0 or more, else `{}`. Every session site spreads it next to its `turns` spread.
- Add `export interface Step { kind: 'step'; at: number; plan: string; checkpoint: string; step: 'prove' | 'use' | 'suite' | 'merge' | 'heal'; wall_ms: number; outcome: 'ok' | 'failed' | 'timeout' }` and add it to `Entry`.
- Add `SCHEMA.step = { at: 'num', plan: 'str', checkpoint: 'str', step: 'str', wall_ms: 'num', outcome: 'str' }`. In `valid`, add a line of its own like the `route` line: `if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && <step in STEPS> && <outcome in STEP_OUTCOMES>;`. Do not edit line 158.
- `at` is the time the step started, and `wall_ms` is its length.
- Add `export function stepOutcome(r: { code: number | null; timedOut: boolean }): Step['outcome']`: `timeout` when `timedOut`, `ok` when `code === 0`, else `failed`.

`docs/commands.md`: after the last line of the section Seats, add one empty line, then these lines word for word, each paragraph on one line with an empty line between:

```
## The ledger

`.selfwind/ledger.jsonl` holds one JSON line per event. The field `at` of every line is its start time, in milliseconds since 1970: when its session or step started, or the moment of an event that takes no time.

A session line holds its wall clock in `wall_ms` and, when the harness reports it, its model time in `api_ms`; for Claude Code that is `duration_api_ms` of its result line. The tool time of a session is `wall_ms` minus `api_ms`.

A step line holds a step outside the sessions: `prove`, `use`, `suite`, `merge` or `heal`, with its plan, its checkpoint, its wall clock in `wall_ms` and its outcome, `ok`, `failed` or `timeout`. The suite and the merge of a ship have an empty checkpoint, and a heal step names the plan of the last ship.
```

`test/commands-doc.test.ts`: add those lines to `DOC` in their place. Rename the test `commands doc: the file is its title, what selfwind stands for, the list about the commands and the section Seats` to `commands doc: the file is its title, what selfwind stands for, the list about the commands, the section Seats and the section The ledger`.

### t2

`src/run.ts`, using `modelTime` and `stepOutcome` from `src/ledger.ts`:
- In `record`, add `...modelTime(r),` on a new line after the `turns` spread.
- `proveStep`:
  - Take `const at = now();` before `runProcess`.
  - On every exit (all four ends), append one step line `{ kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'prove', wall_ms: now() - at, outcome }`. That time covers both the prove run and `checkRules`.
  - `outcome` is `ok` when `st.proof` is `passed`, `timeout` when the prove run timed out, else `failed`.
  - A small inner function or a `try`/`finally` is fine.
- `useStep`: take `at` before `runProcess`, then append `{ kind: 'step', at, plan: planId, checkpoint: cp.id, step: 'use', wall_ms: now() - at, outcome: stepOutcome(r) }` before the pass or fail branch.

In `test/run.test.ts`, copy `turns recorded:` for `model time recorded:`, with fake results that give `apiMs: 4200` and `apiMs: null`. The step tests read the step lines from the ledger. For `step lines prove failed:`, a builder that writes code whose test fails is enough.

### t3

`src/ship.ts`, using `stepOutcome`:
- Step 4:
  - Take `at` with `now()` before each of the two suite runs.
  - After each run, append `{ kind: 'step', at, plan: planId, checkpoint: '', step: 'suite', wall_ms: now() - at, outcome: stepOutcome(<that run>) }`.
  - Keep the `suiteRun` and `again` lines as they are.
- Step 6:
  - Take `at` with `now()` right after `log(`ship ${planId} merge`)`.
  - Write one `merge` step line when step 6 ends: outcome `ok` when step 6 ends well, written before the step 7 shipped line, and `failed` on each `return { state: 'failed', ... }` inside step 6.
  - Its time covers the push, the pull request and the pull, as well as the local merge.
- Steps 1 to 3 and step 5 write no step line.

`src/heal.ts`:
- After the skip check, before the first suite run, find the plan once with `lastShip(root)?.plan ?? ''`.
- Around each `runAt` call in `heal`, take `at` with `now()`, then append `{ kind: 'step', at, plan, checkpoint: '', step: 'heal', wall_ms: now() - at, outcome: stepOutcome(<that run>) }` right after the call.
- A skipped heal and a heal with no suite write none.

Tests: `test/ship.test.ts` and `test/heal.test.ts` already build repos with a suite. Read the ledger of the root after the call.

### t4

Add `...modelTime(r)` (or `...modelTime(result)`) to the session line in each of these, using `modelTime` from `src/ledger.ts`:
- `src/cmd/start.ts:188` (planner)
- `src/planreview.ts:83`
- `src/shipfix.ts:111`
- `src/learn.ts:222`
- `src/misses.ts:49`
- `src/intake.ts:275`
- `src/cmd/session.ts:93` (`sessionLine`)

Where a `turns` spread stands, put the new spread on its own line right after it. In `test/start.test.ts` and `test/planreview.test.ts`, the fake start gives `apiMs: 4200` in one run and no `apiMs` in another. The test reads the session line of the role `planner` (or the plan review role) from the ledger.

### t5

`src/cmd/demo.ts`:
- `session(text, ok)` gets a third optional parameter `apiMs?: number`. When given, it is set on the result.
- The fake builder returns `session(..., true, 60)`. The fake reviewer and the fake lead give no `apiMs`.
- The fake `wallMs` stays 100.

`test/demo.test.ts`: both tests run `demo(['--adapter', 'fake', '--ship', '--keep'])` and expect exit 0. They take the kept dir from the last line, read `ledgerFile(dir)`, keep the lines whose `plan` is `0001-add`, and in `finally` remove `dir` and `${dir}-remote.git`.
- `plan time:` finds step lines with `step` `prove` and `use` (checkpoint `c1`), and `suite` and `merge` (checkpoint `''`), all with outcome `ok`. It finds the shipped line. It checks that the sum of `wall_ms` over the session and step lines differs from `at - started_at` of the shipped line by at most 10000 ms.
- `plan model time:` checks that the builder session line has `api_ms` 60 and that the reviewer session line has no `api_ms` key.

## Checkpoints

```json
[
  {"id": "c1", "title": "The ledger shows where the time of a plan goes", "delivers": "The ledger now has the time of a plan's steps outside its sessions. The proof, the use command, the suite at the ship, the merge and the heal each write a step line with the plan, the checkpoint, the step, the start time, the wall clock and the outcome. Every session line keeps the model time the harness reports as api_ms, and leaves it out when there is none. docs/commands.md says that at is the start time of a line. Run through the ship, the fake demo's step and session wall clocks add up to the plan's wall clock within ten seconds.", "use": ["node", "-e", "const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const home=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake','--ship','--keep'],{cwd:home,env:env,encoding:'utf8',timeout:300000});const nl=String.fromCharCode(10);const out=String(r.stdout).split(nl).map((l)=>l.trim()).filter((l)=>l!=='');const last=out.length>0?out[out.length-1]:'';const kept=last.startsWith('kept ')?last.slice(5):'';let e=[];if(kept!==''){const f=path.join(kept,'.selfwind','ledger.jsonl');if(fs.existsSync(f))e=fs.readFileSync(f,'utf8').split(nl).filter((l)=>l.trim()!=='').map((l)=>JSON.parse(l)).filter((x)=>x.plan==='0001-add');fs.rmSync(kept,{recursive:true,force:true});fs.rmSync(kept+'-remote.git',{recursive:true,force:true});}fs.rmSync(home,{recursive:true,force:true});const names=e.filter((x)=>x.kind==='step').map((x)=>x.step);const miss=['prove','use','suite','merge'].filter((s)=>!names.includes(s));const sh=e.find((x)=>x.kind==='shipped');const sum=e.filter((x)=>x.kind==='session'||x.kind==='step').reduce((a,x)=>a+x.wall_ms,0);const wall=sh?sh.at-sh.started_at:-1;const b=e.find((x)=>x.kind==='session'&&x.role==='builder');console.log('steps '+names.join(' ')+' | sessions and steps '+sum+' ms | plan '+wall+' ms | builder api_ms '+(b&&typeof b.api_ms==='number'?b.api_ms:'none'));if(r.status!==0||miss.length>0||!sh||Math.abs(wall-sum)>10000||!b||typeof b.api_ms!=='number'){console.error('missing: '+miss.join(', '),r.status,r.stderr);process.exit(1);}"], "status": "open", "commit": null, "evidence": null}
]
```

## How it runs

The plan has one checkpoint:
- t1 goes first. It defines `api_ms`, the step kind, `modelTime`, `stepOutcome` and the doc section.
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
  {"id": "adapter-model-time", "task": "t1", "claim": "A session gives duration_api_ms of its result line as apiMs.", "test": ["node", "--test", "--test-name-pattern", "model time:", "test/adapter.test.ts"], "mutation": {"file": "src/adapters/claude-code.ts", "intent": "In interpret, give apiMs: null instead of apiMsOf(o) on the result path.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "ledger-step-kind", "task": "t1", "claim": "A step line of each step is valid and reads back.", "test": ["node", "--test", "--test-name-pattern", "step line:", "test/ledger.test.ts"], "mutation": {"file": "src/ledger.ts", "intent": "Make the step line in valid return false.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "ledger-doc-at", "task": "t1", "claim": "docs/commands.md names at as the start time of a ledger line.", "test": ["node", "--test", "--test-name-pattern", "commands doc: the file is", "test/commands-doc.test.ts"], "mutation": {"file": "docs/commands.md", "intent": "Write `end time` instead of `start time` in the sentence on `at`.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-step-lines", "task": "t2", "claim": "A checkpoint that passes writes a prove and a use step line with outcome ok.", "test": ["node", "--test", "--test-name-pattern", "step lines:", "test/run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Leave out the append of the use step line in useStep.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "run-model-time", "task": "t2", "claim": "A run session line holds api_ms when the session gives its model time.", "test": ["node", "--test", "--test-name-pattern", "model time recorded:", "test/run.test.ts"], "mutation": {"file": "src/run.ts", "intent": "Leave the modelTime spread out of record.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "ship-step-lines", "task": "t3", "claim": "A ship writes a suite step line and a merge step line before its shipped line.", "test": ["node", "--test", "--test-name-pattern", "ship steps:", "test/ship.test.ts"], "mutation": {"file": "src/ship.ts", "intent": "Leave out the append of the merge step line when step 6 ends well.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "heal-step-line", "task": "t3", "claim": "A heal that runs the suite writes a heal step line with the plan of the last ship.", "test": ["node", "--test", "--test-name-pattern", "heal step:", "test/heal.test.ts"], "mutation": {"file": "src/heal.ts", "intent": "Leave out the append of the heal step line after the first suite run.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "planner-model-time", "task": "t4", "claim": "The planner session line holds api_ms when the session gives its model time.", "test": ["node", "--test", "--test-name-pattern", "planner model time:", "test/start.test.ts"], "mutation": {"file": "src/cmd/start.ts", "intent": "Leave the modelTime spread out of the planner session line.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "plan-time-sum", "task": "t5", "claim": "In the shipped fake demo, the session and step wall clocks add up to the plan's wall clock within ten seconds.", "test": ["node", "--test", "--test-name-pattern", "plan time:", "test/demo.test.ts"], "mutation": {"file": "src/cmd/demo.ts", "intent": "Make the fake session report a wallMs of 20000 instead of 100.", "find": "", "replace": ""}, "status": "failed", "evidence": null},
  {"id": "plan-time-model", "task": "t5", "claim": "In the shipped fake demo, the builder line holds api_ms and the reviewer line has none.", "test": ["node", "--test", "--test-name-pattern", "plan model time:", "test/demo.test.ts"], "mutation": {"file": "src/cmd/demo.ts", "intent": "Let the fake builder return its session without apiMs.", "find": "", "replace": ""}, "status": "failed", "evidence": null}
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
