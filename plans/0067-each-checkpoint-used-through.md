# Plan 0067-each-checkpoint-used-through: a use command runs the program, not its tests

## Goal

Each checkpoint must be used through the real program before it is committed, not through its own tests. Today most `use` commands in `plans/` run the test runner. That proves nothing beyond what the criteria already prove. After this change, `selfwind check` refuses an open checkpoint whose `use` runs the test runner, and so does the check a new plan goes through (`checkNewPlan`, used by `selfwind add`, the lead loop and the plan rewrite). Each refusal names the checkpoint and the reason.

This is how Selfwind tells a test run from a real run in any repo:
- A `use` may not equal or start with the `suite` command of `selfwind.config.json`.
- A `use` may not name a path under a `test`, `tests` or `__tests__` folder.
- There is one exception. If a checkpoint's tasks own only files under such a folder, its `use` may be exactly the suite command.

A done checkpoint is history and is not checked. The lead skill and the plan reviewer skill say that the use command runs the program the way a user does, in a temp folder with a home of its own. The suite, the criteria and how the use step runs stay as they are.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies. Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`. A test that needs files makes a fresh directory under `os.tmpdir()` and removes it.
- `src/plan.ts`: `Plan`, `Checkpoint`, `Task`, `loadPlan`. It does not change: old plans with test-runner uses still load, run and ship.
- `src/config.ts`: `readConfig(root)` gives `{ config, errors }`; `config.suite` is `string[] | null`.
- `src/align.ts`: `checkNewPlan(text)`. Its callers are `src/cmd/add.ts:37`, `src/cmd/start.ts:207` and `src/planreview.ts:106`.
- `src/cmd/check.ts`: the `check` command.
- `test/status.test.ts:334`: how a test runs the real entry point with a home of its own.

Pinned lines:
- `planreview-refused` (plans/0016-plan-review.md) pins `if (checkNewPlan(got.text).length > 0) continue;` in `src/planreview.ts`. Task t2 changes that line and adds the Replaced line to that plan.
- `start-rejected` (plans/0001-the-loop.md) pins `const errors = checkNewPlan(got.text);` in `src/cmd/start.ts`. Task t2 changes that line and adds the Replaced line to that plan.
- These pinned lines must stay exactly as they are:
  - `return [...errors, ...limitErrors];` and `const MAX_TASKS = 5;` in `src/align.ts`
  - the single `return 1;` in `src/cmd/check.ts`
  - `if (errors.length > 0) return { ok: false, errors };` in `src/cmd/add.ts`

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The use rule, in selfwind check and checkNewPlan","owns":["src/usecheck.ts","src/cmd/check.ts","src/align.ts","test/usecheck.test.ts","test/align.test.ts"],"waits":[],"why":"","rules":[{"rule":"An open checkpoint whose use names a path under a test, tests or __tests__ folder gives the error that names the checkpoint and that path.","test":"use check runner: a use that names a path under a test folder is refused with the checkpoint and the path"},{"rule":"underTestFolder splits a path at a backslash as well as at a slash.","test":"use check backslash: a path under a test folder written with backslashes is under a test folder"},{"rule":"A path whose only test-like part is its last part, or an argument such as test.ts or --test, is not under a test folder.","test":"use check not a folder: test.ts, --test and bin/selfwind.ts are not under a test folder"},{"rule":"An open checkpoint whose use equals the suite or starts with all of its arguments gives the suite error.","test":"use check suite: a use that equals or starts with the suite is refused"},{"rule":"A use that both starts with the suite and names a path under a test folder gives the suite error and no other error for that checkpoint.","test":"use check one error: a use that is the suite and names a test path gives only the suite error"},{"rule":"A checkpoint whose tasks own only files under a test folder may use exactly the suite command.","test":"use check tests only: the suite command is allowed in a checkpoint whose tasks own only test files"},{"rule":"A checkpoint with no task is not test-only, so its use of the suite command gives the suite error.","test":"use check no task: a checkpoint with no task may not use the suite command"},{"rule":"A done checkpoint gets no use error.","test":"use check done: a done checkpoint is not checked"},{"rule":"A use that runs the program, such as node bin/selfwind.ts check p.md, gives no error.","test":"use check program: a use that runs the program is accepted"},{"rule":"selfwind check exits 1 and prints the use error for a plan whose use is node --test test/x.test.ts, and exits 0 for one whose use is node bin/selfwind.ts check p.md.","test":"use check cli refuses: selfwind check refuses a test-runner use and accepts a program use"},{"rule":"selfwind check takes the suite from selfwind.config.json in the folder it runs in.","test":"use check cli config: selfwind check refuses a use that is the suite of the config in its folder"},{"rule":"selfwind check runs no use check on a plan that loadPlan gives errors for, and prints exactly those errors.","test":"use check cli broken: a plan with a checkpoint without use gets only the errors of loadPlan"},{"rule":"checkNewPlan adds the use errors for the suite it is given, and checks only the path rule when it is given none.","test":"new plan use: checkNewPlan refuses a use under a test folder, and a use that starts with the suite it is given"},{"rule":"checkNewPlan runs no use check on a plan that loadPlan gives errors for, and does not throw on it.","test":"new plan use broken: checkNewPlan gives the load errors for a checkpoint without use and does not throw"}]},
  {"id":"t2","checkpoint":"c1","title":"Add, the lead loop and the plan rewrite pass the suite of the config","owns":["src/cmd/add.ts","src/cmd/start.ts","src/planreview.ts","plans/0016-plan-review.md","plans/0001-the-loop.md","test/add.test.ts","test/start.test.ts","test/planreview.test.ts"],"waits":["t1"],"why":"It calls checkNewPlan with the second parameter that t1 adds.","rules":[{"rule":"selfwind add refuses a plan whose use is the suite command of selfwind.config.json in its root.","test":"add use suite: add refuses a plan whose use is the suite of the config"},{"rule":"The align loop sends a lead plan whose use is the suite command back to the lead with the use error.","test":"align use suite: a lead plan whose use is the suite goes back to the lead with the reason"},{"rule":"A plan rewrite whose use is the suite command is not taken.","test":"rewrite use suite: a rewrite whose use is the suite is not taken"}]},
  {"id":"t3","checkpoint":"c1","title":"The lead skill says how a use command runs","owns":["skills/lead/SKILL.md","test/lead-limits.test.ts"],"waits":[],"why":"","rules":[{"rule":"The lead skill says that use runs the program the way a user does, in a temp folder with a home of its own, and never the test runner, and names the check rule with its exception.","test":"lead use: the lead skill says the use command runs the program the way a user does and never the test runner"}]},
  {"id":"t4","checkpoint":"c1","title":"The plan reviewer skill fails a use that runs tests","owns":["skills/plan-reviewer/SKILL.md","test/plan-reviewer-skill.test.ts"],"waits":[],"why":"","rules":[{"rule":"The plan reviewer skill is the given text line for line, with the use line that names the temp folder, the own home and the test runner as a reason.","test":"plan reviewer skill: the file is this text, line for line"}]}
]
```

### t1

New file `src/usecheck.ts`:

```ts
import type { Plan } from './plan.ts';
export const TEST_FOLDERS: readonly string[] = ['test', 'tests', '__tests__'];
export function underTestFolder(path: string): boolean;
export function useErrors(plan: Plan, suite: string[] | null): string[];
```

`underTestFolder(path)` splits `path` at both `/` and `\`. It is true when any part except the last is exactly one of `TEST_FOLDERS`. So `test/x.test.ts`, `./tests/a.py`, `src/__tests__/b.js` and `test\x.test.ts` are under a test folder. `test.ts`, `--test`, `test` and `bin/selfwind.ts` are not.

`useErrors(plan, suite)` expects a plan that `loadPlan` gave no errors for. It looks only at checkpoints whose `status` is `'open'`, in plan order, and gives at most one error for each. The steps below are tried in order, and the first that applies decides:

1. A checkpoint is test-only when it has at least one task and every file that its tasks own is `underTestFolder`. A checkpoint with no task is never test-only. If it is test-only, `suite` is not null and `use` equals `suite` element for element, it gets no error.
2. Otherwise, if `suite` is not null, `use.length >= suite.length` and `use` starts with every element of `suite`, the error is `` `${cp.id}: use runs the suite command; a use command runs the program the way a user does` ``. This error comes before the path check, so a use that is both gets only this error.
3. Otherwise, if any argument of `use` is `underTestFolder`, the error names the first such argument: `` `${cp.id}: use names ${arg} under a test folder; a use command runs the program the way a user does` ``.

`src/cmd/check.ts`: when `loadPlan` gives no plan or any errors, it reports those errors exactly as today and runs no use check, because a plan with errors can lack a `use` or `owns` field. Only when `loadPlan` gives a plan and no errors, the errors are `useErrors(plan, readConfig(process.cwd()).config?.suite ?? null)`. Any error goes to stderr one per line and exits 1 through the existing single `return 1;`. The `ok:` line and exit 0 stay as they are.

`src/align.ts`: the signature becomes `export function checkNewPlan(text: string, suite: string[] | null = null): string[]`. After the loop that asks each task for its rules, add the use errors only when `loadPlan` gave no errors: `if (loadErrors.length === 0) errors.push(...useErrors(plan, suite));`. Leave the line `return [...errors, ...limitErrors];` as it is, so the limit errors stay last.

Tests:
- The tests named `use check …` go in `test/usecheck.test.ts`. Build plans as `Plan` objects there, except in the `use check cli …` tests.
- `use check backslash` and `use check not a folder` call `underTestFolder` directly. `use check backslash` also checks that a plan whose use is `["node","--test","test\\x.test.ts"]` gets the path error that names `test\x.test.ts`.
- `use check one error`: suite `["node","--test"]` and use `["node","--test","test/x.test.ts"]` give exactly one error, the suite error for that checkpoint.
- `use check no task`: a plan with an open checkpoint that no task names, suite `["npm","test"]` and use `["npm","test"]`, gives the suite error.
- The three `use check cli …` tests write a plan file into a fresh temp folder and run `process.execPath` with the absolute path of `bin/selfwind.ts`, `check` and the file name. They run it with that folder as cwd and with `HOME` and `USERPROFILE` set to it (see `test/status.test.ts:334`). The plan text has the seven sections, built from records with `JSON.stringify` inside fenced `json` blocks.
- `use check cli config` writes `selfwind.config.json` with `{"suite":["npm","test"]}` and a plan whose use is `["npm","test"]`. It expects exit 1 and the suite error.
- `use check cli broken` writes a plan whose checkpoint record has no `use` field. It expects exit 1, and the stderr lines are exactly the error lines that `loadPlan` gives for that text, with no `TypeError` and no use error.
- The tests `new plan use: …` and `new plan use broken: …` go in `test/align.test.ts`. Reuse the `planText`, `TASK`, `CP` and `CRIT` fixtures there. `new plan use` covers three cases: a use of `["node","--test","test/x.test.ts"]` without a suite gives the path error; `["npm","test","--","x"]` with suite `["npm","test"]` gives the suite error; the same use without a suite gives `[]`. `new plan use broken` passes a plan whose checkpoint has no `use` field with suite `["npm","test"]`; `checkNewPlan` does not throw and gives the errors of `loadPlan` for that text, with no use error.

### t2

Each call to `checkNewPlan` passes the suite of the config:
- `src/cmd/add.ts`: `const errors = checkNewPlan(text, readConfig(root).config?.suite ?? null);` (import `readConfig` from `../config.ts`).
- `src/cmd/start.ts`, in `align`: `const errors = checkNewPlan(got.text, d.config.suite);`. This is the line that pins `start-rejected` in plans/0001-the-loop.md.
- `src/planreview.ts`, in `rewrite`: `if (checkNewPlan(got.text, o.config.suite).length > 0) continue;`.

Add these two lines to the end of `## Replaced`, the last section of their files:
- `plans/0016-plan-review.md`: `- planreview-refused, replaced by 0067-each-checkpoint-used-through: A rewrite that the plan check rejects, run with the suite of the config, is not taken.`
- `plans/0001-the-loop.md`: `- start-rejected, replaced by 0067-each-checkpoint-used-through: A plan that the check rejects, run with the suite of the config, is not run and goes back to the lead with the errors.`

Tests:
- `add use suite`, in `test/add.test.ts`: a temp repo whose `selfwind.config.json` has `{"suite":["node","-e","process.exit(0)"]}`, and a plan whose use is that same command. `addPlan` gives `ok: false` with the suite error for `c1`.
- `align use suite`, in `test/start.test.ts`: follow the test near `test/start.test.ts:1377`. The fake lead first replies with a plan whose use equals the config's suite. The prompt of the second lead call holds the suite error.
- `rewrite use suite`, in `test/planreview.test.ts`: follow the existing `refused rewrite` test. The rewrite's use equals `o.config.suite`, and the plan file stays as it was.

### t3

In `skills/lead/SKILL.md`, replace the Checkpoint line with:

- Checkpoint: `id`, `title`, `delivers`, `use`, `status`, `commit`, `evidence`. Start it as `"open"`, `null`, `null` for status, commit and evidence. `delivers` says what works on its own once the checkpoint is done. `use` runs the program the way a user does, through its real entry point, in a temp folder with a home of its own; it never runs the test runner or a file under a test folder.

In "The rules the plan check holds you to", add this line right after the line about `test` and `use`:

- An open checkpoint's `use` neither equals nor starts with the `suite` command of `selfwind.config.json`, and names no path under a `test`, `tests` or `__tests__` folder. Only a checkpoint whose tasks own nothing but files under such a folder may use the `suite` command itself.

In `test/lead-limits.test.ts`, the `lead use` test checks that each of the two lines stands in the file exactly once. It also checks that the rules line comes right after the line that starts with ``- `test` and `use` are non-empty lists``.

### t4

In `skills/plan-reviewer/SKILL.md`, the checkpoint line under "For each checkpoint:" becomes:

- Its `use` command runs the program the way a user does, through the real entry point, in a temp folder with a home of its own, with every argument it needs, and can exit 0 once the checkpoint is built. A command that can never exit 0, or that runs the test runner or a file under a test folder, is a reason; only a checkpoint whose tasks change nothing but tests may run the suite command.

In the `SKILL` array of `test/plan-reviewer-skill.test.ts`, change that line to match. Every other line stays as it is.

## Checkpoints

```json
[
  {"id":"c1","title":"A use command runs the program","delivers":"selfwind check, selfwind add, the lead loop and the plan rewrite refuse an open checkpoint whose use runs the suite or a file under a test folder, naming the checkpoint and the reason, and both skills say a use runs the program the way a user does.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const f=String.fromCharCode(96).repeat(3);const nl=String.fromCharCode(10);const block=(v)=>[f+'json',JSON.stringify([v]),f].join(nl);const plan=(use)=>['# Plan p','## Goal','g','## Read first','r','## Tasks',block({id:'t1',checkpoint:'c1',title:'T',owns:['src/a.ts'],waits:[],why:'',rules:[{rule:'r',test:'t'}]}),'## Checkpoints',block({id:'c1',title:'C',delivers:'d',use:use,status:'open',commit:null,evidence:null}),'## How it runs','h','## The proof',block({id:'k1',task:'t1',claim:'c',test:['node','a.mjs'],mutation:{file:'src/a.ts',intent:'i',find:'',replace:''},status:'failed',evidence:null}),'## Review and hand over','x',''].join(nl);const env={...process.env,HOME:dir,USERPROFILE:dir};const check=(name,use)=>{fs.writeFileSync(path.join(dir,name),plan(use));return cp.spawnSync(process.execPath,[bin,'check',name],{cwd:dir,env:env,encoding:'utf8'});};const bad=check('bad.md',['node','--test','test/x.test.ts']);const good=check('good.md',['node','bin/selfwind.ts','check','good.md']);fs.rmSync(dir,{recursive:true,force:true});if(bad.status!==1||!bad.stderr.includes('c1: use names test/x.test.ts')){console.error('not refused',bad.status,bad.stderr);process.exit(1);}if(good.status!==0){console.error('not accepted',good.status,good.stderr);process.exit(1);}console.log(bad.stderr.trim());console.log(good.stdout.trim());"],"status":"done","commit":"db9688084eef712461806615516d5ac8c1fd5e1c","evidence":"2026-12-04T23:08:47.371Z: 11 of 11 criteria proved. Tokens 5975218, wall clock 4795 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 sonnet/high, t4 haiku/high, reviewer opus/high."}
]
```

## How it runs

There is one checkpoint with four tasks. t1 builds the rule in `src/usecheck.ts`, puts it into `selfwind check` and gives `checkNewPlan` its `suite` parameter. t2 waits for t1, then passes the config's suite at the three callers of `checkNewPlan` and adds the Replaced lines to the two older plans. t3 and t4 change the two skills and run alongside t1.

The use command runs the real `bin/selfwind.ts check` in a temp folder with a home of its own. It shows a plan with `node --test test/x.test.ts` as its use being refused and naming `c1`, and a plan whose use runs `node bin/selfwind.ts` being accepted. `npm test` must pass after the checkpoint. `loadPlan`, the run of the use step and `src/cmd/demo.ts` stay as they are.

## The proof

```json
[
  {"id":"use-test-folder","task":"t1","claim":"An open checkpoint whose use names a path under a test folder is refused with the checkpoint and the path.","test":["node","--test","--test-name-pattern","use check runner","test/usecheck.test.ts"],"mutation":{"file":"src/usecheck.ts","intent":"Make underTestFolder return false for every path.","find":"return parts.slice(0, -1).some((p) => TEST_FOLDERS.includes(p));","replace":"return false;"},"status":"passed","evidence":"2026-12-04T22:33:48.122Z test 123 ms, changed run exit 1"},
  {"id":"use-suite","task":"t1","claim":"A use that starts with all arguments of the suite is refused.","test":["node","--test","--test-name-pattern","use check suite","test/usecheck.test.ts"],"mutation":{"file":"src/usecheck.ts","intent":"Refuse a use only when its length equals the length of the suite, so a longer use that starts with the suite passes.","find":"use.length >= prefix.length","replace":"use.length === prefix.length"},"status":"passed","evidence":"2026-12-04T22:33:48.470Z test 120 ms, changed run exit 1"},
  {"id":"use-tests-only","task":"t1","claim":"A checkpoint whose tasks own only test files may use exactly the suite command.","test":["node","--test","--test-name-pattern","use check tests only","test/usecheck.test.ts"],"mutation":{"file":"src/usecheck.ts","intent":"Treat no checkpoint as test-only, so the suite is refused there too.","find":"const testOnly = owned.length > 0 && owned.every(underTestFolder);","replace":"const testOnly = false;"},"status":"passed","evidence":"2026-12-04T22:33:48.719Z test 121 ms, changed run exit 1"},
  {"id":"check-cli-refuses","task":"t1","claim":"selfwind check exits 1 with the use error for a node --test test/x.test.ts use.","test":["node","--test","--test-name-pattern","use check cli refuses","test/usecheck.test.ts"],"mutation":{"file":"src/cmd/check.ts","intent":"Leave the errors of useErrors out of what check reports.","find":"? useErrors(plan, readConfig(process.cwd()).config?.suite ?? null)","replace":"? []"},"status":"passed","evidence":"2026-12-04T22:33:49.198Z test 268 ms, changed run exit 1"},
  {"id":"check-cli-config","task":"t1","claim":"selfwind check refuses a use that is the suite of selfwind.config.json in its folder.","test":["node","--test","--test-name-pattern","use check cli config","test/usecheck.test.ts"],"mutation":{"file":"src/cmd/check.ts","intent":"Pass null as the suite instead of the suite of the config.","find":"readConfig(process.cwd()).config?.suite ?? null","replace":"null"},"status":"passed","evidence":"2026-12-04T22:33:49.589Z test 200 ms, changed run exit 1"},
  {"id":"new-plan-use","task":"t1","claim":"checkNewPlan refuses a use under a test folder and a use that starts with the suite it is given.","test":["node","--test","--test-name-pattern","new plan use:","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Leave the errors of useErrors out of checkNewPlan.","find":"errors.push(...useErrors(plan, suite));","replace":"errors.push(...[]);"},"status":"passed","evidence":"2026-12-04T22:33:49.953Z test 137 ms, changed run exit 1"},
  {"id":"add-use-suite","task":"t2","claim":"selfwind add refuses a plan whose use is the suite of the config in its root.","test":["node","--test","--test-name-pattern","add use suite","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Call checkNewPlan without the suite of the config.","find":"const errors = checkNewPlan(text, readConfig(root).config?.suite ?? null);","replace":"const errors = checkNewPlan(text);"},"status":"passed","evidence":"2026-12-04T22:33:51.202Z test 580 ms, changed run exit 1"},
  {"id":"align-use-suite","task":"t2","claim":"The align loop sends a lead plan whose use is the suite back to the lead with the reason.","test":["node","--test","--test-name-pattern","align use suite","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Call checkNewPlan in align without d.config.suite.","find":"const errors = checkNewPlan(got.text, d.config.suite);","replace":"const errors = checkNewPlan(got.text);"},"status":"passed","evidence":"2026-12-04T22:33:58.891Z test 3765 ms, changed run exit 1"},
  {"id":"rewrite-use-suite","task":"t2","claim":"A plan rewrite whose use is the suite is not taken.","test":["node","--test","--test-name-pattern","rewrite use suite","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Call checkNewPlan in rewrite without o.config.suite.","find":"if (checkNewPlan(got.text, o.config.suite).length > 0) continue;","replace":"if (checkNewPlan(got.text).length > 0) continue;"},"status":"passed","evidence":"2026-12-04T22:34:00.635Z test 857 ms, changed run exit 1"},
  {"id":"lead-use","task":"t3","claim":"The lead skill says the use command runs the program the way a user does and never the test runner, and names the check rule.","test":["node","--test","--test-name-pattern","lead use:","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Drop 'in a temp folder with a home of its own' from the Checkpoint line.","find":"in a temp folder with a home of its own; it never","replace":"it never"},"status":"passed","evidence":"2026-12-04T22:34:00.954Z test 114 ms, changed run exit 1"},
  {"id":"reviewer-use","task":"t4","claim":"The plan reviewer skill counts a use that runs the test runner as a reason.","test":["node","--test","--test-name-pattern","plan reviewer skill:","test/plan-reviewer-skill.test.ts"],"mutation":{"file":"skills/plan-reviewer/SKILL.md","intent":"Drop ', or that runs the test runner or a file under a test folder,' from the use line.","find":", or that runs the test runner or a file under a test folder,","replace":","},"status":"passed","evidence":"2026-12-04T22:34:01.177Z test 109 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against each task section. They check these points:
- `loadPlan`, the use step in `src/run.ts`, the suite and `src/cmd/demo.ts` are unchanged.
- The pinned lines named in Read first still stand, or are replaced by the Replaced lines of their plans.
- `plans/0016-plan-review.md` and `plans/0001-the-loop.md` each gain exactly the one Replaced line.

The driver runs the checkpoint's use command, then `npm test`. The hand-over tells the owner:
- How a use command now counts as a test run: it equals or starts with the suite, or names a path under a `test`, `tests` or `__tests__` folder.
- A checkpoint that only changes tests may use the suite command.
- Old plans in `plans/` keep their uses. `selfwind check` now refuses an open checkpoint among them that runs tests, but their runs are unaffected.
