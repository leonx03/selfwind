# A failed use step goes to the lead first

## Goal

Today, when a checkpoint's use command fails, Selfwind moves every task of that checkpoint up to the next builder pair. On plans 0040 to 0067 every one of those rebuilds delivered the same files as the build before it, and the checkpoint was re-planned in the end anyway. After this change, a failed use command on a checkpoint that has not been re-planned yet goes straight to one lead re-plan session. That re-plan starts before any new builder session, and its brief holds the use command's output (the last 2000 characters that `runProcess` keeps), under its own heading. If the checkpoint was re-planned already (after a failed use, an owner's answer or owner replies), a failing use command climbs the builder ladder as it does today, and a failure at the top still parks the plan. If the lead gives no accepted plan, the checkpoint also climbs as today. This is the safety net for the short route, which has no plan review to catch a wrong use command.

## Read first

- `src/moves.ts`: `nextMove` decides step-up, re-plan or park from `state.use`, `state.replans` and the task levels.
- `src/replan.ts`: `replanBrief` builds the lead's re-plan brief. Its last line depends on why the re-plan happens.
- `src/run.ts`: `useStep` (around line 373), `replan` (around line 430), `carry` (around line 481) and the checkpoint loop (around line 498). `runProcess` output is already cut to its last 2000 characters (`src/proof.ts:41`).
- `test/moves.test.ts`, `test/replan.test.ts`, `test/run.test.ts`. In `test/run.test.ts`, look at `fakeStart` and `normal` (around line 139), `a use command that fails sends every task of the checkpoint back, then parks at the top` (line 396), `a re-plan that the lead gives is accepted, and the checkpoint starts again from it` (line 458) and `a re-plan the first lead does not accept goes up the ladder, and the next lead accepts` (line 785).

Pinned lines: this plan changes no pinned line. It must not add a second copy of a pinned text either, because `selfwind prove` refuses a `find` that shows up twice:
- In `src/moves.ts`, the text `if (state.replans === 0) return` must appear only once (pinned by 0001's moves-replan).
- In `src/replan.ts`, `${fence(notes)}` (0001's replan-brief) and `if (answered !== undefined) parts.push(` (0005) must each appear only once.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A failed use step before any re-plan moves to re-plan","owns":["src/moves.ts","test/moves.test.ts"],"waits":[],"why":"","rules":[{"rule":"A failed use step on a checkpoint with no re-plan yet gives a re-plan move with every failing task, whatever their level.","test":"use replan: a failed use before any re-plan re-plans every failing task, at any level"},{"rule":"A failed use step after a re-plan steps the failing tasks up one level below the top, and parks at the top.","test":"use climbs: a failed use after a re-plan steps the failing tasks up one level, and parks at the top"}]},
  {"id":"t2","checkpoint":"c1","title":"The re-plan after a failed use step gets the use output","owns":["src/replan.ts","test/replan.test.ts","src/run.ts","test/run.test.ts"],"waits":["t1"],"why":"Its run tests need the re-plan move for a failed use step that t1 adds to nextMove.","rules":[{"rule":"With the use output, the re-plan brief holds it in a fence under the heading `## The use command's output`, and its last line says that the use command of the checkpoint failed.","test":"use brief: with the use output the brief holds it in a fence under its own heading, and its last line names the failed use command"},{"rule":"Without the use output, the re-plan brief is exactly what it was before.","test":"use brief none: without the use output the brief is what it was"},{"rule":"A checkpoint whose use command fails before any re-plan gets one lead session and no builder session between the failed use and its next build, and that lead's prompt holds the use output under its heading.","test":"use replan run: a checkpoint whose use command fails gets one lead session and no builder session before its next build, and the lead's prompt holds the use output"},{"rule":"After a re-plan, a failing use command steps the task up the builder ladder and parks at the top with no second lead session.","test":"use climbs run: after a re-plan a failing use command steps the task up the builder ladder and parks at the top with no second lead session"}]}
]
```

### t1

In `nextMove` (`src/moves.ts`), inside `if (failing.length > 0)`, after `const ids = ...` and before the top-of-ladder check, add one line:

`if (state.use === 'failed' && state.replans === 0) return { kind: 're-plan', tasks: ids };`

- The use step only runs after the proof and the review have passed, so `state.use === 'failed'` means the use command was the step that failed.
- Do not write the text `if (state.replans === 0) return` a second time (see Pinned lines). The line above does not contain it.
- Change nothing else in `nextMove`.

Tests in `test/moves.test.ts`, using the `cfg` and `withTasks` that are already there (three builder levels, so level 2 is the top):

- `use replan: ...`: tasks `a` at level 0 and `b` at level 2, both `promoted`, with `proof: 'passed'`, `review: 'passed'`, `use: 'failed'`, `blamed: []` and `replans: 0`. This gives `{ kind: 're-plan', tasks: ['a', 'b'] }`. A single task at level 0 with the same state also gives a re-plan.
- `use climbs: ...`: the same state with `replans: 1` and one task at level 0 gives `{ kind: 'step-up', tasks: [{ id: 'a', level: 1 }] }`. With the task at level 2, it gives a `park` with tasks `['a']`.
- The existing test `step up: a failed review or a failed use steps the blamed task up too` checks a failed use with the default `replans: 0`. The goal changes that behaviour, so give the use state in that test `replans: 1`. It then checks the climb after a re-plan, and its step-up assertion stays as it is.

### t2

`src/replan.ts`: add a sixth optional parameter `use?: string` to `replanBrief`, after `replies`.

- When `use` is given, push `## The use command's output\n\n${fence(use)}` right after the `## What failed` part.
- Precedence of the last line: answered, then replies, then use, then the ladder line. With `use` given and no answer and no replies, the last line is: ``The use command of checkpoint ${checkpointId} failed; its output stands above. Correct the use command or the tasks of the open checkpoints, and reply with the whole corrected plan file.``
- Without `use`, the brief is byte for byte what it is today.
- Do not add a second `${fence(notes)}` or `if (answered !== undefined) parts.push(`.

`src/run.ts`:

- Add `let lastUse = '';` next to `let reviewLevel = 0;`.
- In `useStep`, after `st.use = 'failed';`, set `lastUse = r.output;`. Keep the per-task notes as they are: builders need them if the checkpoint climbs.
- Give `replan` a fifth optional parameter `use?: string`, after `replies`, and pass it as the sixth argument of `replanBrief`.
- In `carry`, the re-plan case becomes `case 're-plan': return (await replan(st, cp, undefined, [], st.use === 'failed' ? lastUse : undefined)) ?? 'continue';`.
- Nothing else changes. When the re-plan is accepted, the checkpoint starts again with `replansBy` at 1, so its next failing use climbs. When the re-plan is not accepted, `st.replans` becomes 1 and `nextMove` steps up or parks.

Tests in `test/replan.test.ts`:

- `use brief: ...`: call `replanBrief(plan, 'c2', notes, undefined, [], 'use-out-marker')`. The brief holds `## The use command's output`, followed by the marker inside a fence, and its last non-empty line starts with `The use command of checkpoint c2 failed`.
- `use brief none: ...`: `replanBrief(plan, 'c2', notes)` equals the same call with `undefined, [], undefined`, holds no `## The use command's output`, and still ends with the ladder line.

Tests in `test/run.test.ts`, using the helpers that are already there (`withRepo`, `planFor`, `Spec`, `fakeStart`, `normal`, `runOpts`, `ladderCfg`):

- `use replan run: ...`: one checkpoint, one task. Its use command prints a marker and exits 1, for example `['node', '-e', 'console.log("use-out-7"); process.exit(1)']`. Use a ladder of at least two builder levels, so a step-up would be possible. The fake lead answers with the same plan, except that the use command exits 0, as the accepted re-plan test at line 458 does.
  - Assert that the run ends `done`.
  - Assert that the session roles in order are builder, reviewer, lead, builder, …, with exactly one lead session and no builder session between the first reviewer and that lead.
  - Assert that the lead's prompt holds `## The use command's output` and `use-out-7` after it.
- `use climbs run: ...`: the same, but the lead's plan keeps a use command that exits 1, on a two-level builder ladder.
  - Assert that the run ends `parked` with tasks `['t1']`.
  - Assert exactly one lead session.
  - Assert that after the lead, the builder of `t1` runs on the first pair and then on the second pair.
- The existing test at line 396 (one level, use fails, parks) should still pass unchanged.

## Checkpoints

```json
[
  {"id":"c1","title":"A failed use step goes to the lead first","delivers":"When the use command of a checkpoint that has not been re-planned fails, Selfwind starts one lead re-plan session at once, with the use output under its own heading in the brief, and no new builder session first. After a re-plan, a failing use command climbs the builder ladder and parks at the top as before. A plan whose use command passes runs to done with no re-plan, as the fake demo shows.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:180000});fs.rmSync(dir,{recursive:true,force:true});const lines=String(r.stdout).split('\\n').map((l)=>l.trim());const want=['c1 use','c1 commit','done 0001-add'];const miss=want.filter((w)=>!lines.includes(w));const leads=lines.filter((l)=>l.startsWith('c1 re-plan'));console.log(lines.filter((l)=>want.includes(l)).join(' | '));if(r.status!==0||miss.length>0||leads.length>0){console.error('missing: '+miss.join(', '),'re-plans: '+leads.join(', '),r.status,r.stderr);process.exit(1);}"],"status":"done","commit":"ccecade7666cb0cb27a8aa527507259446eb4c0f","evidence":"2026-12-05T10:17:58.596Z: 4 of 4 criteria proved. Tokens 1158214, wall clock 494 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

One checkpoint. t1 changes the move. t2 waits for t1, because its run tests need that move, and then passes the use output from `src/run.ts` through `replan` into `replanBrief`. The use command runs the fake demo through `bin/selfwind.ts` in a temp folder with a home of its own. It checks that a checkpoint whose use command passes still logs `c1 use`, then `c1 commit`, ends `done 0001-add`, and has no re-plan. The new failure path itself is proved by the run tests of t2.

## The proof

```json
[
  {"id":"moves-use-replan","task":"t1","claim":"A failed use step before any re-plan re-plans every failing task, at any level.","test":["node","--test","--test-name-pattern","use replan","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Test state.use === 'passed' instead of 'failed' in the new re-plan line, so a failed use steps up at once.","find":"state.use === 'failed' && state.replans === 0","replace":"state.use === 'passed' && state.replans === 0"},"status":"passed","evidence":"2026-12-05T10:17:26.058Z test 135 ms, changed run exit 1"},
  {"id":"moves-use-climbs","task":"t1","claim":"A failed use step after a re-plan steps up below the top and parks at the top.","test":["node","--test","--test-name-pattern","use climbs","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Drop the state.replans === 0 part of the new line, so a failed use re-plans every time.","find":"state.use === 'failed' && state.replans === 0","replace":"state.use === 'failed'"},"status":"passed","evidence":"2026-12-05T10:17:26.818Z test 409 ms, changed run exit 1"},
  {"id":"replan-use-brief","task":"t2","claim":"The re-plan brief holds the use output in a fence under its own heading and names the failed use command in its last line.","test":["node","--test","--test-name-pattern","use brief","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Leave out the push of the use output section.","find":"if (use !== undefined) parts.push(","replace":"if (false) parts.push("},"status":"passed","evidence":"2026-12-05T10:17:27.298Z test 261 ms, changed run exit 1"},
  {"id":"run-use-replan","task":"t2","claim":"The lead of the re-plan after a failed use step gets the use output under its heading, before any new builder session.","test":["node","--test","--test-name-pattern","use replan run","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Pass undefined instead of lastUse from the re-plan case of carry to replan.","find":"st.use === 'failed' ? lastUse : undefined","replace":"undefined"},"status":"passed","evidence":"2026-12-05T10:17:39.094Z test 6206 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks four things:
- The only change in `nextMove` is the one new line, and `if (state.replans === 0) return` still appears once in `src/moves.ts`.
- Without `use`, `replanBrief` gives exactly today's text.
- `useStep` still writes the per-task notes.
- The existing run test for a failed use at one level still parks.

The evidence of `c1` names the levels that ran. The ledger of the next plans shows whether rounds after a failed use step now end after one lead session instead of rebuilding.
