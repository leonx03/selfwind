# Bug: Selfwind files a flaky-test goal from flaky runs older than the fix

## Goal

Selfwind files a high-priority bug goal for a flaky test when the ledger has two flaky lines for it. `src/flakygoal.ts` counts every flaky line after the test's last flaky goal, or after that goal's ship. It does not look at fixes that other plans shipped. So goal 0083 was filed for `test/daemon-cmd.test.ts` even though all 9 of its flaky runs came before plan 0062 shipped the fix (`removeDir` from `test/fixtures/rm.ts`). The planner then had nothing to reproduce and had to ask the owner.

The fix: when Selfwind counts flaky lines for a test, it skips every line at or before the last commit on HEAD that changed one of these files:
- the test's own file, meaning the tracked code files that hold the test name
- a fixture of that file, meaning a file it imports by a relative path starting with `./`

If fewer than two lines are left, it files no goal. A change to a file the test imports from outside its own folder (such as `../src/...`) does not move the cut. Such a change happens all the time, and treating it as a fix would hide real flakes.

The goal also asks that the planner may close an already-fixed bug goal without asking. Goal `0086-bug-flaky-test-goal` covers that close reply, and it leaves the filing rule in `src/flakygoal.ts` to this plan. So this plan changes only the filing, and the two plans do not change the same lines.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0085-bug-selfwind-filed-flaky`.
- `src/flakygoal.ts`: today's code. `filesOf(root, test)` runs `git grep -l -F -e <test>` and keeps tracked paths not under `plans/` and not ending in `.md`. `flakyGoals(root, now, log)` builds a `cut` per test name, counts flaky lines with `f.at > cut`, and starts a goal at two counted lines. It is called from `src/heal.ts` and `src/ship.ts` with `root` as the main checkout, so HEAD is main.
- `git` from `src/tree.ts`: `git(cwd, args): string`. It throws when git fails.
- Ledger times (`at`) are milliseconds since the epoch. `git log --format=%ct` prints seconds.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
- Pinned lines. Criteria of plan `0065-test-ledger-records-flaky` pin these texts in `src/flakygoal.ts`. This plan replaces none of them: each must still stand exactly once, byte for byte:
  - `const COUNT_TO_START = 2;`
  - `if (counted.length < COUNT_TO_START) continue;`
  - `if (shippedAt === null && planOpen) continue;`
  - `cut = shippedAt === null ? goal.at : Math.max(goal.at, shippedAt);`
  - `f.at > cut`
  - `f.tests.split('; ').includes(test))`
  - `if (name !== '' && !names.includes(name)) names.push(name);`
  - `for (const test of names) {`
  - ``log(`flaky goal failed: ${(e as Error).message}`);``
  - `.filter((p) => p !== '' && !p.startsWith('plans/') && !p.endsWith('.md'));`
  - `return keep.length === 0 ? NOT_FOUND : keep.join(', ');`
  - `FIX,`
  - ``log(`flaky goal ${plan}: ${test}`);``
- The tests `flaky goal heal` (`test/heal.test.ts`) and `flaky goal ship` (`test/ship.test.ts`) keep passing unchanged. In their repos no tracked file holds `the flaky one`, so the new cut stays 0 there.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Count only flaky lines after the last change to the test's file or its own fixtures","owns":["src/flakygoal.ts","test/flakygoal.test.ts"],"waits":[],"why":"One change in one module and its test file.","rules":[{"rule":"Flaky lines at or before the last commit that changed the test's file do not count, so two such lines start no goal.","test":"flaky goal changed: lines before the last change to the test file start no goal"},{"rule":"Flaky lines at or before the last commit that changed a file the test file imports by a path starting with ./ do not count.","test":"flaky goal fixture: lines before the last change to a file the test imports from its folder start no goal"},{"rule":"A commit that changes only a file the test file imports by a path starting with ../ does not move the cut.","test":"flaky goal source: a change to a file the test imports from outside its folder does not move the cut"},{"rule":"A goal counts and lists only the flaky lines after the last change to the test's file.","test":"flaky goal after: only lines after the last change to the test file are counted and listed"}]}
]
```

### t1

Change `src/flakygoal.ts`:

- `function trackedFiles(root: string, test: string): string[]` holds today's `git grep` call and its pinned filter line. It returns `[]` when git throws. `filesOf` uses it and keeps its pinned `return keep.length === 0 ? NOT_FOUND : keep.join(', ');`. The File line of the goal stays as it is.
- `function fixturesOf(root: string, file: string): string[]` reads `join(root, file)`. It returns `[]` when the file cannot be read. It takes each import path written as `from '<p>'`, `from "<p>"`, `import '<p>'` or `import "<p>"`. It keeps the paths that start with `./` and drops every other path. It resolves each kept path against the folder of `file` with `path.posix`, so the result is repo-relative with forward slashes.
  - Keep the `./` check on one line of its own, for example `if (!spec.startsWith('./')) continue;`. The criterion `flaky-goal-source` changes that one line.
- `function lastChange(root: string, test: string): number`:
  - It builds `paths` from `trackedFiles`, plus `fixturesOf` of each of them, without repeats.
  - It returns 0 when `paths` is empty.
  - Otherwise it runs `git log -1 --format=%ct -- ...paths` and returns the number of seconds × 1000.
  - It returns 0 when git throws or prints nothing.
- In `flakyGoals`, add exactly one new line after the block that sets `cut` from the earlier goal, and before `const counted = ...`: `cut = Math.max(cut, lastChange(root, test));`. The criterion `reproduce` drops this line. Change nothing else in `flakyGoals`.

Change `test/flakygoal.test.ts`:

- Give the `git`/`commit` helpers an optional commit time in seconds. Pass it as `GIT_COMMITTER_DATE` and `GIT_AUTHOR_DATE`, in the form `@<seconds> +0000`, through the env of `spawnSync`, together with `process.env`.
- `inRepo`'s first commit and the helper's default use `@0 +0000`. That way every flaky line of the existing tests (100 ms to 1600 ms) comes after it, and their numbers and assertions stay as they are. If git refuses time 0, add a fixed offset in the helpers instead. Never change what an existing test asserts.
- New tests, named exactly as the rules say:
  - `changed`: commit a new text of `test/x.test.ts` (still holding `the flaky one`) at 10 s. Add flaky lines at 5000 and 6000. Expect `[]`, no goal file and no `flaky-goal` line.
  - `fixture`: at time 0, `test/x.test.ts` holds `import { f } from './fixtures/f.ts';` and the test name, and `test/fixtures/f.ts` exists. At 10 s, commit a change to `test/fixtures/f.ts` only. Add flaky lines at 5000 and 6000. Expect `[]`.
  - `source`: at time 0, `test/x.test.ts` imports `'../src/a.ts'` and `src/a.ts` exists. At 10 s, commit a change to `src/a.ts` only. Add flaky lines at 5000 and 6000. Expect one goal.
  - `after`: commit a change to `test/x.test.ts` at 10 s. Add flaky lines at 5000, 11000 and 12000. Expect one goal whose first line says `flaky 2 times`, that lists the lines at 11000 and 12000, and that does not list the line at 5000.

## Checkpoints

```json
[
  {"id":"c1","title":"Flaky runs older than the fix file no goal","delivers":"selfwind heal on a flaky main records the new flaky line, and files no bug goal when the test's other flaky lines are all older than the last commit that changed its file.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-flaky-'));const home=path.join(tmp,'home');const repo=path.join(tmp,'repo');fs.mkdirSync(home);fs.mkdirSync(path.join(repo,'spec'),{recursive:true});const env={...process.env,HOME:home,USERPROFILE:home};const g=(a)=>cp.spawnSync('git',a,{cwd:repo,env:env,timeout:20000});g(['init','-q','-b','main']);g(['config','user.email','use@example.com']);g(['config','user.name','use']);fs.writeFileSync(path.join(repo,'spec','x.test.ts'),`test('the flaky one', () => {});\\n`);const code=`const fs=require('fs');const c=process.argv[1];if(fs.existsSync(c))process.exit(0);fs.writeFileSync(c,'1');console.log('not ok 1 - the flaky one');process.exit(1)`;fs.writeFileSync(path.join(repo,'selfwind.config.json'),JSON.stringify({suite:[process.execPath,'-e',code,path.join(tmp,'counter.txt')]}));g(['add','-A']);g(['commit','-q','-m','first']);fs.mkdirSync(path.join(repo,'.selfwind'));fs.writeFileSync(path.join(repo,'.selfwind','ledger.jsonl'),[1000,2000].map((at)=>JSON.stringify({kind:'flaky',at:at,plan:'',where:'heal',tests:'the flaky one'})+'\\n').join(''));const r=cp.spawnSync(process.execPath,[bin,'heal'],{cwd:repo,env:env,encoding:'utf8',timeout:60000});const plans=path.join(repo,'plans');const goals=fs.existsSync(plans)?fs.readdirSync(plans).filter((n)=>n.endsWith('.goal.txt')):[];const out=String(r.stdout);console.log(out.trim());fs.rmSync(tmp,{recursive:true,force:true,maxRetries:10,retryDelay:200});if(r.status!==0||!out.includes('flaky: the flaky one')||out.includes('flaky goal ')||goals.length!==0){console.error(r.status,r.error?String(r.error):'',r.stderr,goals);process.exit(1);}"],"status":"done","commit":"01616a41d2a4a932c1f2c55bde8b56fedeb1125e","evidence":"2026-12-05T19:22:19.481Z: 3 of 3 criteria proved. Tokens 506066, wall clock 115 s, human touches 0. Levels: t1 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one task, and the builder needs no step from the human. The driver runs the proof, then the use command, then the suite.

The use command of c1 runs `selfwind heal` through `bin/selfwind.ts` in a fresh git repo with a home of its own:
- The repo holds `spec/x.test.ts`, which carries the test name, and a config whose suite fails on its first run and passes on its second.
- Its ledger holds two flaky lines from 1970, which are older than the repo's one commit.
- Heal adds a third flaky line, dated now.
- Only that one line counts, so the command expects exit 0, the line `flaky: the flaky one`, no `flaky goal ` line and no `.goal.txt` file. Today's main files a goal here.
- Each child process has a time limit, so the command ends on its own within a minute.

Decisions:

- **What counts as the fix.** The fix is the last commit on HEAD to the test's file or to a file it imports from its own folder (`./`), not a ship from the ledger. Both of 0062's changes count: one was to `test/daemon-cmd.test.ts` itself, the other to `test/fixtures/rm.ts`. Imports from outside the folder (`../src/...`) do not count, because they change with almost every plan and would hide real flakes.
- **The close reply is not in this plan.** It belongs to goal `0086-bug-flaky-test-goal`, which names this plan as the owner of the filing rule. This plan does not change `src/align.ts`, `src/cmd/start.ts` or `skills/lead/SKILL.md`.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"Two flaky lines older than the last commit that changed the test's file start no goal.","test":["node","--test","--test-name-pattern","flaky goal changed","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Drop the line that raises the cut to the last change of the test's files.","find":"cut = Math.max(cut, lastChange(root, test));","replace":"cut = Math.max(cut, 0);"},"status":"passed","evidence":"2026-12-05T19:22:05.627Z test 791 ms, changed run exit 1"},
  {"id":"flaky-goal-fixture","task":"t1","claim":"Two flaky lines older than the last commit that changed a file the test imports from its own folder start no goal.","test":["node","--test","--test-name-pattern","flaky goal fixture","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Make the ./ check in fixturesOf drop every import, so only the test file's own commits move the cut.","find":"if (!spec.startsWith('./')) continue;","replace":"if (true) continue;"},"status":"passed","evidence":"2026-12-05T19:22:06.950Z test 586 ms, changed run exit 1"},
  {"id":"flaky-goal-source","task":"t1","claim":"A commit to a file the test imports from outside its folder does not stop two later-counted flaky lines from starting a goal.","test":["node","--test","--test-name-pattern","flaky goal source","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Make the ./ check in fixturesOf keep imports that start with ../ as well.","find":"if (!spec.startsWith('./')) continue;","replace":"if (!spec.startsWith('./') && !spec.startsWith('../')) continue;"},"status":"passed","evidence":"2026-12-05T19:22:08.391Z test 742 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks these points:
  - Each pinned line under Read first still stands exactly once in `src/flakygoal.ts`.
  - The existing tests of `test/flakygoal.test.ts` assert what they asserted before. Only their commit times changed.
  - Nothing changed outside the two owned files.
- The hand over says plainly:
  - Flaky lines are now counted only after the last commit to the test's file or to a file it imports from its own folder.
  - What the use command printed.
  - The close reply for a bug goal that is already fixed is left to goal `0086-bug-flaky-test-goal`.
  - `plans/0083-bug-flaky-test-board.goal.txt` is still on disk, because no reply can close it yet.
