# Bug: flaky test board attach entry, closed as fixed by plan 0062

## Goal

The test `board attach entry` of `test/daemon-cmd.test.ts` went red on one suite run and green on the next, three times. All three red runs came before plan `0062-bug-tests-that-pass-alone-fail-when-the` shipped at 2026-12-04T11:13:33Z: the runs for 0052 (09:15Z), 0058 (10:03Z) and 0061 (red at 10:58Z, logged at 11:26Z with its green rerun). Each had the same cause: `EPERM` while the test removed its temp repo, which a process of the just-killed daemon still held. Plan 0062 fixed that cause: the test now removes its folders through `removeDir` of `test/fixtures/rm.ts`, which retries `EPERM`, `EBUSY` and `ENOTEMPTY` for up to 30 s, and the ledger has no flaky line for this test in the ships after it, up to 0070. The owner answered: close the goal as fixed by 0062 and add no hardening step. Selfwind has no reply that closes a goal, so this plan is the close. It changes no file. Its proof shows on today's main that the fix holds: the test that plan 0062 added for this cause is green, and it is red again when the fix is undone.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0084-bug-flaky-test-board`: the name of its file in `plans/` without `.md`.
- No file changes in this plan. Task `t1` owns its two files only so that the proof can run its test and apply its mutation. Both stay byte for byte as they are.
- What is there already, from plan 0062:
  - `test/fixtures/rm.ts`: `export function removeDir(dir: string, waitMs: number = 30000): void`.
  - `test/daemon-cmd.test.ts` imports `removeDir` from `./fixtures/rm.ts`. Its last test is `remove dir held: a repo folder that a process holds for 8 s is removed once the process ends`, with `{ skip: process.platform !== 'win32' }`.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
- Pinned lines. Criteria of earlier plans pin texts in `test/fixtures/rm.ts`. This plan changes neither, so it replaces none:
  - `if (!RETRY.includes(code) || Date.now() - started >= waitMs) throw e;` (plan 0003).
  - `waitMs: number = 30000` (plan 0062, criterion `reproduce`).

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Pin the proof that removeDir outlasts a process that holds the repo folder","owns":["test/daemon-cmd.test.ts","test/fixtures/rm.ts"],"waits":[],"why":"The three red runs of board attach entry were EPERM on a held temp repo; plan 0062 shipped the fix and its test, so this task writes nothing and only pins the proof on today's main.","rules":[{"rule":"removeDir removes a folder that a running process holds as its working directory for 8 s once that process ends.","test":"remove dir held: a repo folder that a process holds for 8 s is removed once the process ends"}]}
]
```

### t1

- This task writes no code and no test.
- The test of its one rule stands already as the last test of `test/daemon-cmd.test.ts`, under exactly the name the rule gives, once.
- That test is skipped off Windows. The proof of this plan runs on Windows.
- The pin of `reproduce` is the one-line change in `test/fixtures/rm.ts` that sets the default of `waitMs` from `30000` to `5000`. The child of the test holds the folder for 8 s.
- Run the command of `reproduce` once, write the pin to `.selfwind/pins.json`, run the Pins command and reply.

## Checkpoints

```json
[
  {"id":"c1","title":"The fix of plan 0062 holds on today's main","delivers":"A proof on today's main that a temp repo folder a process still holds is removed once that process ends, which closes this goal with no file changed; the real CLI still starts and reports an empty repo.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-close-'));const env={...process.env,HOME:dir,USERPROFILE:dir};cp.spawnSync('git',['init','-q'],{cwd:dir,env:env,timeout:20000});const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:dir,env:env,encoding:'utf8',timeout:30000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});const out=String(r.stdout).trim();console.log(out);if(r.status!==0||out!=='no plans'){console.error(r.status,r.error?String(r.error):'',r.stderr);process.exit(1);}"],"status":"done","commit":"3f83f1dd632133520ba75671adc1ab4613094496","evidence":"2026-12-05T19:06:25.969Z: 1 of 1 criteria proved. Tokens 100965, wall clock 65 s, human touches 1. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

One task, and nothing to build. The builder runs the one test, pins the one-line change and replies. The driver runs the proof and then the suite. No step needs the human.

The use command of c1 runs `selfwind status` through `bin/selfwind.ts` in a fresh git repo with a home of its own. It expects the one line `no plans` and exit code 0. Each child process it starts has a time limit, so it ends on its own within a minute. Because the plan changes no file, this command only shows that the real entry point still starts.

Decisions:

- **No hardening step.** A wait for the daemon's child processes before the remove would guard against a failure nobody has seen. The owner's answer rules it out.
- **The proof reuses what plan 0062 shipped.** The test and the fix are there. A second test of the same cause would add nothing, so the criterion runs the existing test and its mutation is the same one-line change that 0062 proved.
- **The use command is not the suite.** The last attempt used the suite as the use command, and it ran for more than 60 s. The suite still runs after the proof, as the driver's step.
- **Not in this plan.** Why Selfwind filed this goal from flaky lines older than the fix, and a reply that closes such a goal, are goals `0085-bug-selfwind-filed-flaky` and `0086-bug-flaky-test-goal`.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"removeDir removes a repo folder that a process holds for 8 s once that process ends.","test":["node","--test","--test-name-pattern","remove dir held","test/daemon-cmd.test.ts"],"mutation":{"file":"test/fixtures/rm.ts","intent":"Set the default wait of removeDir back to 5000 ms.","find":"waitMs: number = 30000","replace":"waitMs: number = 5000"},"status":"passed","evidence":"2026-12-05T19:06:09.562Z test 8316 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks these points:
  - The diff changes no file but the plan file.
  - The pin is the change of the default wait to 5000 ms, and nothing else.
- The hand over says plainly:
  - The goal is closed as fixed by plan 0062, and no file changed.
  - What the proof showed: the time of the test and the exit code of the changed run.
  - No hardening step was added, by the owner's answer. When this test goes flaky again, a new goal brings the new failure output.
- The hand over also names one thing seen while reading, not changed and not seen failing: `startDaemonCli` in `test/daemon-cmd.test.ts` spawns the daemon with `timeout: 60000` by default, while `board attach entry` waits up to 60000 ms three times in a row, for the board line, the tab and the ship.
