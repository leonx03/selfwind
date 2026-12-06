# Bug: brokenPins counts criteria that are not proved yet, so a find filled in for a later checkpoint blocks the earlier one

## Goal

`brokenPins` in `src/replaced.ts` reports every criterion with a non-empty `find` whose line does not stand exactly once in its file, whatever the status of the criterion. A plan may fill in the `find` of a criterion of a later checkpoint before that checkpoint writes the line. Such a criterion is still `failed` and its line is not there yet, so `test/plans-record.test.ts` (which calls `brokenPins(repo, '', null)`) turns red and the earlier checkpoint can never pass. That happened on 2026-12-05 to plan 0063 with `carry-main-park` and `carry-shipped-branch`. The expected behaviour is that a criterion pins its line only once it is proved. This plan makes `brokenPins` skip every criterion whose status is not `passed`; a passed criterion whose line is gone is reported as today. The Replaced checks of `test/plans-record.test.ts` and the call in `src/cmd/prove.ts` stay as they are.

## Read first

- `src/replaced.ts` lines 44–75: `brokenPins`. The loop over `plan.criteria` starts at line 61 and has no check of `c.status`. That is the cause.
- `test/replaced.test.ts`: the helpers `crit`, `planText`, `fixture`, `OPEN_CHECKPOINT` and `FIVE`, and the tests `broken pins` and `pins scope`. Today `b-none` of `0002-b` and every criterion that `pins scope` writes are `failed`.
- `src/cmd/prove.ts` line 80: the call `brokenPins(process.cwd(), own, files)`. It does not change.
- `test/plans-record.test.ts` line 14: the call `brokenPins(repo, '', null)`. This plan does not touch the file; goal 0078-bug-plans-record-test changes it.
- `test/prove-replaced.test.ts`: every criterion of another plan there (`LABEL`, `TIMES`, `OTHER`) is `passed`, so the file stays green and does not change.
- `src/plan.ts`, `loadPlan`: it gives a plan also when the plan has errors, for example `passed without proof` for a passed criterion with an empty `find`. `brokenPins` leaves out only a file for which `plan` is `null`.

Pinned lines:

- Three criteria of `plans/0031-make-the-plans-in-plans-a-decision.md` pin lines in `src/replaced.ts`:
  - `replaced-lines` pins `if (line === '## Replaced') started = true;`
  - `broken-pins` pins `if (replaced.some((r) => r.criterion === criterion)) continue;`
  - `pins-scope` pins `if (id === own) continue;`
- This plan changes none of them, and each still stands exactly once. No Replaced entry is needed, and the task owns no older plan file.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"brokenPins skips a criterion that is not passed","owns":["src/replaced.ts","test/replaced.test.ts"],"waits":[],"why":"","rules":[{"rule":"brokenPins leaves out every criterion whose status is not passed, also when its find stands nowhere in its file.","test":"pins proved: only a passed criterion pins its line"},{"rule":"A passed criterion whose find does not stand exactly once in its file is reported as before, also when its checkpoint is open.","test":"broken pins: a criterion whose text does not stand exactly once in its file is reported, unless its plan names it under Replaced"},{"rule":"A passed criterion is still left out when its plan is named as own, its file is not asked for, its find is empty or its mutation holds no text for file or find.","test":"pins scope: the plan named as own, a file that is not asked for, an empty find and a file that is no plan are left out"}]}
]
```

### t1

Cause: the loop in `brokenPins` (`src/replaced.ts` line 61) checks every criterion with a non-empty `find` and never looks at `c.status`. A `failed` criterion whose line a later checkpoint still has to write is reported as a broken pin.

The fix, in `src/replaced.ts`:

- The signature stays: `brokenPins(root: string, own: string, files: string[] | null): Broken[]`.
- Add one line as the first line of the loop over `plan.criteria`: `if (c.status !== 'passed') continue;`.
- Change the comment above the function so that it starts `// The passed criteria of the other plans whose find …`.
- Change nothing else:
  - Add no import. The test `broken pins` holds the four import lines.
  - Leave the three pinned lines of plan 0031 as they are, each exactly once.
  - The new line must itself stand exactly once in the file, because `reproduce` pins it.

The tests, in `test/replaced.test.ts`:

1. Add a test with exactly this name: `pins proved: only a passed criterion pins its line`.
   - Build a temp folder the way `fixture()` does and remove it in `finally`.
   - `repo/a.txt` holds `one\n`.
   - `repo/plans/0001-a.md` is `planText([crit('unproved', 'a.txt', 'three', 'failed'), crit('proved', 'a.txt', 'four')], [TASK], [OPEN_CHECKPOINT])`.
   - Assert `assert.deepEqual(brokenPins(repo, '', null), [{ plan: '0001-a', criterion: 'proved', file: 'a.txt' }])`.
   - Assert the same list for `brokenPins(repo, '', ['a.txt'])`, the form in which `prove` calls it.
   - On today's main this test fails, because `unproved` comes back too.
2. In `fixture()`, make `b-none` of `0002-b` a passed criterion: `crit('b-none', 'a.txt', 'five')`. Its checkpoint stays `OPEN_CHECKPOINT`. `FIVE` and every assertion of the test `broken pins` stay as they are.
3. In the test `pins scope`, make every criterion it writes `passed`, so that each one is left out for the reason the test names and not for its status:
   - `c-empty` becomes `crit('c-empty', 'a.txt', '')`.
   - `d-bare` gets `status: 'passed'` and `evidence: 'ok'`.
   - `d-file` and `d-find` are built from `crit(…)` without the `'failed'` argument; their broken `mutation` objects stay.
   - `e-none` becomes `crit('e-none', 'a.txt', 'six', 'passed', 'no-such')`.
   - Every assertion of the test stays as it is, also `parsed.plan !== null` and `parsed.errors.length >= 1`. `loadPlan` gives a plan for each of these files; their errors do not matter to `brokenPins`.

Do not delete or loosen an assertion of the two existing tests. Only the status of their fixture criteria changes.

## Checkpoints

```json
[
  {"id":"c1","title":"Only a proved criterion pins its line","delivers":"selfwind prove and the plans record test no longer fail on a criterion of another plan that is not proved yet. A passed criterion whose line is gone is reported as before.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-pins-'));const nl=String.fromCharCode(10),q=String.fromCharCode(39),f=String.fromCharCode(96).repeat(3);const env={...process.env,HOME:dir,USERPROFILE:dir};delete env.NODE_TEST_CONTEXT;const text=(t,k,c)=>['# Plan 0001: fixture','','## Goal','','Fixture.','','## Read first','','Nothing else.','','## Tasks','',f+'json',JSON.stringify([t]),f,'','## Checkpoints','',f+'json',JSON.stringify([k]),f,'','## How it runs','','Run it.','','## The proof','',f+'json',JSON.stringify([c]),f,'','## Review and hand over','','Hand over.',''].join(nl);const point=(id)=>({id:id,title:'Fixture',delivers:'fixture',use:['node','check.mjs'],status:'open',commit:null,evidence:null});const old=(status)=>text({id:'o1',checkpoint:'k1',title:'Later',owns:['thing.mjs'],waits:[],why:''},point('k1'),{id:'later-line',task:'o1',claim:'A later line.',test:['node','check.mjs'],mutation:{file:'thing.mjs',intent:'Subtract.',find:'return a * b;',replace:'return a - b;'},status:status,evidence:status==='passed'?'an old proof':null});const own=text({id:'t1',checkpoint:'c1',title:'Add',owns:['thing.mjs','check.mjs'],waits:[],why:''},point('c1'),{id:'add-sum',task:'t1',claim:'add sums two numbers.',test:['node','check.mjs'],mutation:{file:'thing.mjs',intent:'Subtract instead of add.',find:'return a + b;',replace:'return a - b;'},status:'failed',evidence:null});const run=()=>cp.spawnSync(process.execPath,[bin,'prove','plans/0002-new.md','c1'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});let bad='';try{fs.mkdirSync(path.join(dir,'plans'));fs.writeFileSync(path.join(dir,'thing.mjs'),['export function add(a, b) {','  return a + b;','}',''].join(nl));fs.writeFileSync(path.join(dir,'check.mjs'),['import { add } from '+q+'./thing.mjs'+q+';','if (add(2, 3) !== 5) process.exit(1);',''].join(nl));fs.writeFileSync(path.join(dir,'plans','0002-new.md'),own);fs.writeFileSync(path.join(dir,'plans','0001-old.md'),old('failed'));const a=run();if(a.status!==0||!a.stdout.includes('PASS add-sum')||a.stdout.includes('PINNED'))bad='an unproved criterion of another plan stopped the proof: '+a.status+' '+a.stdout+a.stderr;fs.writeFileSync(path.join(dir,'plans','0001-old.md'),old('passed'));const b=run();if(bad===''&&(b.status!==1||!b.stdout.includes('PINNED 0001-old later-line')))bad='a proved criterion whose line is gone was not reported: '+b.status+' '+b.stdout+b.stderr;}finally{fs.rmSync(dir,{recursive:true,force:true});}if(bad!==''){console.error(bad);process.exit(1);}console.log('prove passes over an unproved criterion of another plan and still reports a proved one whose line is gone');"],"status":"done","commit":"24c1b1bc7b0a2814eb54ca09d5627e838f8a76fd","evidence":"2026-12-06T05:27:09.066Z: 1 of 1 criteria proved. Tokens 320307, wall clock 63 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. c1 has one task, t1. It adds the test `pins proved`, which fails on today's main, and adds the one line to `brokenPins` that makes it pass. It also turns the fixture criteria of the tests `broken pins` and `pins scope` to `passed`, so both tests keep all their assertions.
2. The `use` of c1 runs Selfwind through its real entry point, `bin/selfwind.ts prove`, in a temp folder with a home of its own.
   - The folder holds `thing.mjs`, `check.mjs`, the plan `plans/0002-new.md` with one open criterion, and the plan `plans/0001-old.md` with one criterion whose line stands nowhere in `thing.mjs`.
   - First run: the criterion of `0001-old` is `failed`. `prove plans/0002-new.md c1` must exit 0, print `PASS add-sum` and print no `PINNED` line. On today's main it exits 1 with a `PINNED` line.
   - Second run: the criterion of `0001-old` is `passed`. The same command must exit 1 and print `PINNED 0001-old later-line`.
   - The script removes the temp folder at the end.
3. `src/cmd/prove.ts`, `test/plans-record.test.ts` and `test/prove-replaced.test.ts` do not change. The plans record test gets the new behaviour through `brokenPins` itself.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"Of two criteria whose find stands nowhere in their file, one failed and one passed, brokenPins gives back only the passed one.","test":["node","--test","--test-name-pattern","pins proved","test/replaced.test.ts"],"mutation":{"file":"src/replaced.ts","intent":"Remove the status check, so that a criterion that is not passed is checked too.","find":"if (c.status !== 'passed') continue;","replace":"if (false) continue;"},"status":"passed","evidence":"2026-12-06T05:27:02.706Z test 124 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder picks the one line that carries out the intent, tries the pin with the pins command, and hands it in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does the test `pins proved` fail on main before the fix, and fail again when the status check is removed?
- Is the fix one added line in the loop of `brokenPins`, plus the comment, with no new import and no other change in `src/replaced.ts`?
- Do the three pinned lines of plan 0031 in `src/replaced.ts` still stand exactly once each?
- Do the tests `broken pins` and `pins scope` keep every assertion, with only the status of their fixture criteria changed?
- Are `src/cmd/prove.ts`, `test/plans-record.test.ts` and `test/prove-replaced.test.ts` unchanged?
- Does the new test leave no temp folder behind, and does `npm test` pass?

Hand over: once this ships, a plan may fill in the `find` of a criterion of a later checkpoint without turning the plans record test or `selfwind prove` red. A criterion pins its line from the moment it is `passed`. Plan 0063, which the owner finished by hand, needs nothing more.
