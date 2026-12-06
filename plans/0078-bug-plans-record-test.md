# Bug: the plans record test stops ships on how a Replaced entry is written

## Goal

`test/plans-record.test.ts` stops ships over the way a `## Replaced` entry is written, even when the code is fine. There are three causes. First, line 33 looks for the replacing plan only at `plans/<id>.md`, so a short id such as `0064` names no file. Second, lines 44–47 require the entries to follow the order of the proof list. Third, a criterion that a later plan replaces again cannot be recorded: line 29 rejects a second entry, and the lead skill does not say what to do instead.

This plan moves the record check into a test helper and fixes it in two checkpoints. In c1, a plan id that names a file exactly, or a short id that starts exactly one file in `plans/`, counts as the replacing plan, the check no longer cares about order, and the check also reports a short id that matches no plan file or two, a replacing plan that does not read, and a replacing plan with no owner of the criterion's mutation file. In c2, each of those errors gets its own message, a criterion named twice still fails, and the lead skill's rule line shows the full plan id and says how to record a second replacement. A criterion that is replaced again keeps one entry, which names the newest plan. `npm test` passes at the end of c1.

## Read first

- `test/plans-record.test.ts`: the whole file. Line 29 rejects a second entry for a criterion, line 33 builds `join(plansDir, r.plan + '.md')`, and lines 44–47 check the proof order. The test title `plans record: every criterion whose line is gone is named under Replaced at the end of its plan, with a plan that owns the file` stays as it is, because criterion `plans-record` of `plans/0031-make-the-plans-in-plans-a-decision.md` runs it with the pattern `plans record`.
- `src/replaced.ts`: `replacedOf(text)` gives the entries in line order, and it still reads the entries when another `## ` section follows the section Replaced. `brokenPins(root, own, files)` reports pins whose line is gone. Neither changes.
- `test/replaced.test.ts` lines 14–45: the fixture helpers `TASK`, `crit`, `planText` and `block`, which build a plan text that `loadPlan` reads.
- `skills/lead/SKILL.md` line 70: the rule line that starts `A plan that changes a line a criterion of an older plan pins`. `test/lead-limits.test.ts`, test `lead replaced`, pins this line exactly, and test `lead design` checks that it starts with those words.
- `plans/0035-board-part-3-of-5-new-goal-from-the-page.md` line 517 and `plans/0054-remove-repo-dropdown-new.md` line 61: the case of a second replacement.

Pinned lines:

- `skill-lead-replaced` of `plans/0031-make-the-plans-in-plans-a-decision.md` pins the text ``to `## Replaced`, the last section of that file`` in `skills/lead/SKILL.md`. The new line keeps that text exactly once, so the criterion keeps holding and no Replaced entry is needed.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Find the replacing plan by a short id, ignore the order of the entries, and check the replacing plan","owns":["test/plans-record-check.ts","test/plans-record.test.ts","test/plans-record-rules.test.ts"],"waits":[],"why":"","rules":[{"rule":"A short plan id that starts exactly one plan file in plans/ gives that file as the replacing plan.","test":"record check short id"},{"rule":"A plan id that names a plan file exactly gives that file, even when another plan file starts with that id and a dash.","test":"record check exact id"},{"rule":"Entries that are not in the order of the proof list give no error.","test":"record check order"},{"rule":"A criterion with one entry that names the newest of two plans owning its file gives no error.","test":"record check second replacement"},{"rule":"An entry whose criterion is not a criterion of its plan gives an error that names the plan file and the criterion.","test":"record check unknown criterion"},{"rule":"A short plan id that starts no plan file gives an error that names the plan file and the criterion.","test":"record check short id matches none"},{"rule":"A short plan id that starts two plan files gives an error that names the plan file and the criterion.","test":"record check short id matches two"},{"rule":"An entry whose replacing plan does not read gives an error that names the plan file and the criterion.","test":"record check replacer unreadable"},{"rule":"An entry whose replacing plan has no task that owns the criterion's mutation file gives an error that names the plan file and the criterion.","test":"record check replacer owner"},{"rule":"A plan file with Replaced entries that does not read as a plan gives one error that names the file, and recordErrors does not throw.","test":"record check unreadable plan"},{"rule":"A plan file whose section Replaced is not the end of the file in the form of its entries gives one error that names the file.","test":"record check not at end"},{"rule":"A plan file with no Replaced entries gives no error, even when it does not read as a plan.","test":"record check no entries"}]},
  {"id":"t2","checkpoint":"c2","title":"Name the no-plan, two-plan, named-twice and owner errors, each with its own message","owns":["test/plans-record-check.ts","test/plans-record-errors.test.ts"],"waits":[],"why":"","rules":[{"rule":"An entry whose short plan id matches no plan file gives an error that names the plan file and the criterion, and says the id names no plan file.","test":"record check no plan"},{"rule":"An entry whose short plan id starts two plan files gives an error that names the plan file and the criterion, and says the id names more than one plan file.","test":"record check two plans"},{"rule":"A criterion named in two entries gives an error that says it is named twice.","test":"record check named twice"},{"rule":"An entry whose replacing plan file does not read as a plan gives one error that names the plan file and the criterion, and says the plan cannot be read.","test":"record check unreadable replacer"},{"rule":"An entry whose replacing plan has no task that owns the criterion's mutation file gives one error that names the plan file and the criterion, and says no task of that plan owns the file.","test":"record check owner"}]},
  {"id":"t3","checkpoint":"c2","title":"Show the full plan id in the lead's Replaced rule and say how to record a second replacement","owns":["skills/lead/SKILL.md","test/lead-limits.test.ts"],"waits":[],"why":"","rules":[{"rule":"The Replaced rule line in Plan rules shows the entry with <full plan id> and says that a criterion replaced again keeps one line, which names the new plan.","test":"lead replaced"}]}
]
```

### t1

Cause: `test/plans-record.test.ts:33` looks for the replacing plan only at `<id>.md`. Lines 44–47 fail entries that are out of proof order. Fix both in a helper, and make the suite test call that helper. The helper also checks the replacing plan, so the rules for a short id that matches none or two, an unreadable replacer and a replacer without an owner each hold in c1.

New file `test/plans-record-check.ts` (a helper, not a `.test.ts` file, so the suite does not run it on its own):

- `export function planFileOf(plansDir: string, id: string): string | null`
  - Return `<id>.md` when that file is in `plansDir`, even when other files start with `<id>-`.
  - Otherwise, return the one `.md` file whose name starts with `<id>-`.
  - Return `null` when no file matches or more than one does.
- `export function recordErrors(root: string): string[]`
  - Go through every `.md` file in `<root>/plans`, sorted, and skip a file whose `replacedOf(text)` is empty. Do not call `loadPlan` on a skipped file.
  - When the file's own plan does not read (`loadPlan` gives `null`), give one error `<name>: the plan cannot be read` and go on to the next file.
  - For each entry, give one error string when the criterion is not a criterion of this plan (`<name>: <criterion> is not a criterion of this plan`), when `planFileOf` returns `null` (`<name>: <criterion> is replaced by <plan>, which names no plan file`; t2 splits this message), when the replacing plan does not read, or when no task of the replacing plan owns `criterion.mutation.file`.
  - Keep the last check of today's test: the section Replaced must be the end of the file, in the form of its entries (the `endsWith(expected)` check, with `\r\n` turned into `\n`). A file that fails it gives one error, `<name>: the section Replaced is not the end of the file in the form of its records`.
  - Do not check the order of the entries, and do not reject a second entry for a criterion.
  - Return `[]` when everything holds.
- Import `loadPlan` from `../src/plan.ts` and `replacedOf` from `../src/replaced.ts`.

`test/plans-record.test.ts`: keep the test title exactly. The body is:

- `assert.deepEqual(brokenPins(repo, '', null), [])`;
- `assert.deepEqual(recordErrors(repo), [])`;
- the check that plan 0001 names `ship-parked-release` as replaced by `0006-cut-off-ship`, unchanged.

New file `test/plans-record-rules.test.ts`: one test per rule, with the exact names from `rules`.

- Each test builds a temp folder with `plans/` and removes it afterwards. Copy the `planText`/`crit`/`block` helpers from `test/replaced.test.ts` into this file.
- Fixture:
  - `plans/0001-old.md` has the criteria `a` and then `b`, both with mutation file `a.txt`.
  - `plans/0002-new.md` has a task that owns `a.txt`.
  - `plans/0003-newer.md` has a task that owns `a.txt`.
  - Each test that needs entries writes the `## Replaced` section of `0001-old.md` as the last section, unless the test says otherwise.
- Every check on a message names the criterion with its prefix and separator, for example `includes('0001-old.md: a is ')`, never a bare letter.
- The tests:
  - `record check short id`: the entry `- a, replaced by 0002: …` gives `[]`.
  - `record check exact id`: add `plans/0002-new-more.md`, a plan that reads and owns only `c.txt`. Then `- a, replaced by 0002-new: …` gives `[]`.
  - `record check order`: the entries for `b`, then for `a` (both naming `0002-new`) give `[]`.
  - `record check second replacement`: one entry `- a, replaced by 0003-newer: …`, with `0002-new` also present, gives `[]`.
  - `record check unknown criterion`: `- z, replaced by 0002-new: …` gives one error that contains `0001-old.md: z is not a criterion of this plan`.
  - `record check short id matches none`: `- a, replaced by 0009: …` gives one error that contains `0001-old.md: a is `.
  - `record check short id matches two`: add `plans/0002-other.md`, a plan that reads and owns `a.txt`. Then `- a, replaced by 0002: …` gives one error that contains `0001-old.md: a is `.
  - `record check replacer unreadable`: add `plans/0006-bad.md` with the text `# not a plan`. Then `- a, replaced by 0006-bad: …` gives one error that contains `0001-old.md: a is `.
  - `record check replacer owner`: add `plans/0004-other.md`, a plan whose one task owns only `b.txt`. Then `- a, replaced by 0004-other: …` gives one error that contains `0001-old.md: a is `.
  - `record check unreadable plan`: add `plans/0005-broken.md` with the text `# broken`, a blank line, `## Replaced`, a blank line and `- a, replaced by 0002-new: x`. `recordErrors` does not throw (`assert.doesNotThrow`) and gives one error that contains `0005-broken.md`.
  - `record check not at end`: the entry `- a, replaced by 0002-new: …` followed by a section `## Notes` with one line gives one error that contains `0001-old.md`.
  - `record check no entries`: `0001-old.md` has no section Replaced, and `plans/0007-loose.md` holds the text `# loose`. The result is `[]`.

On today's main, `test/plans-record-rules.test.ts` fails, because there is no helper that accepts a short id.

### t2

Owned in c2, so this task edits `test/plans-record-check.ts` after t1 has finished it.

- Add `export function plansStarting(plansDir: string, id: string): string[]`, which returns the `.md` files named `<id>.md` or starting with `<id>-`. `planFileOf` keeps its t1 behaviour.
- In `recordErrors`, when the list has two or more files, give `<name>: <criterion> is replaced by <plan>, which names more than one plan file`. When it has none, give the t1 no-plan message, now with the rule's wording `which names no plan file`.
- Split the t1 replacer messages to the wording the rules give: `<name>: <criterion> is replaced by <plan>, which cannot be read`, and `<name>: <criterion> is replaced by <plan>, and no task of that plan owns <file>`.
- Add to `recordErrors` the named-twice error, `<name>: <criterion> is named twice`, for a criterion that appears in two entries of one plan file.

New file `test/plans-record-errors.test.ts`, with the helpers copied from `test/replaced.test.ts`. The fixture is the same as in t1's rules file. Each test checks the message with its criterion prefix.

- `record check no plan`: `- a, replaced by 0009: …` gives one error that contains `0001-old.md: a is replaced by 0009, which names no plan file`.
- `record check two plans`: add `plans/0002-other.md`, a plan that reads and owns `a.txt`. Then `- a, replaced by 0002: …` gives one error that contains `0001-old.md: a is replaced by 0002, which names more than one plan file`.
- `record check named twice`: two entries for `a` (naming `0002-new` and `0003-newer`) give one error that contains `0001-old.md: a is named twice`.
- `record check unreadable replacer`: add `plans/0006-bad.md` with the text `# not a plan`. Then `- a, replaced by 0006-bad: …` gives one error that contains `0001-old.md: a is replaced by 0006-bad, which cannot be read`.
- `record check owner`: add `plans/0004-other.md`, a plan whose one task owns only `b.txt`. Then `- a, replaced by 0004-other: …` gives one error that contains `0001-old.md: a is replaced by 0004-other, and no task of that plan owns a.txt`.

### t3

Replace line 70 of `skills/lead/SKILL.md` with this one line. It must stay on one line, in the same place:

```text
A plan that changes a line a criterion of an older plan pins names that criterion under Pinned lines in Read first. The task that changes the line owns the older plan file too and adds `- <criterion id>, replaced by <full plan id>: <the new rule in one sentence>` to `## Replaced`, the last section of that file, so one commit holds both. When that criterion already has a line there, the task changes that line to name the new plan and its new rule, so each criterion keeps one line.
```

In `test/lead-limits.test.ts`, test `lead replaced`: set `rule` to that exact line. Keep its other checks and its name. The text ``to `## Replaced`, the last section of that file`` must still stand exactly once in the skill.

## Checkpoints

```json
[
  {"id":"c1","title":"The plans record check finds the replacing plan by short id, ignores order, and checks the replacer","delivers":"The plans record check accepts a short plan id that starts exactly one plan file, a plan id that names a file exactly, and entries in any order, and a criterion's one entry that names a newer plan. It reports a short id that matches no plan file or two, a replacing plan that does not read, and a replacing plan without an owner of the mutation file. npm test passes.","use":["npm","test"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"The record check names each error, and the lead brief shows the full plan id","delivers":"The plans record check gives its own message for a short id that matches no plan file, for two plan files, for a criterion named twice, for a replacing plan that does not read, and for a replacing plan without an owner of the mutation file. The lead skill that a plan session gets shows the Replaced entry with the full plan id and says that a criterion replaced again keeps one line that names the new plan.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-lead-'));const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'demo','--adapter','fake'],{cwd:dir,env:env,encoding:'utf8',timeout:120000});const skill=fs.readFileSync(path.join(path.dirname(bin),'..','skills','lead','SKILL.md'),'utf8');fs.rmSync(dir,{recursive:true,force:true});if(r.status!==0||!r.stdout.includes('done 0001-add')){console.error('demo',r.status,r.stdout,r.stderr);process.exit(1);}if(!skill.includes('replaced by <full plan id>: ')||!skill.includes('so each criterion keeps one line')){console.error('the lead skill that this selfwind loads lacks the new Replaced rule');process.exit(1);}console.log(r.stdout.trim());console.log('the lead skill shows the full plan id and one line per criterion');"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. c1 has one task, t1, which owns only files under `test/`. So c1 may use the suite command itself. Its `use` is `npm test`, which runs the new rules tests and the real `plans record` test over all of `plans/`. The helper in c1 already has the whole lookup, order and replacer behaviour, so the suite passes with the real plans. Before the plan is handed in, the c1 `use` command runs once on the plan branch.
2. c2 splits the error messages and the lead line into two tasks, t2 and t3. t2 owns the helper again in c2; file ownership is per checkpoint, so this is allowed. t2 and t3 share no file and run side by side.
3. c2's `use` runs Selfwind through its real entry point, `bin/selfwind.ts demo --adapter fake`, in a temp folder with a home of its own, and the loop must still finish with `done 0001-add`. It then reads `skills/lead/SKILL.md` next to the `bin` that ran, which is the file `skillBody('lead')` in `src/run.ts` puts at the top of every lead prompt. The `use` checks the new line and removes the temp folder. It does not run the test runner, because c2 owns files outside `test/`.
4. Neither checkpoint changes a line that a criterion of an older plan pins, so no older plan file needs a Replaced entry. `src/replaced.ts` and `src/cmd/prove.ts` do not change.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"An entry with a short plan id that starts exactly one plan file passes the record check.","test":["node","--test","--test-name-pattern","record check short id","test/plans-record-rules.test.ts"],"mutation":{"file":"test/plans-record-check.ts","intent":"Make planFileOf return null for every short id that is not an exact file name, so a short id that names one plan file gives no match.","find":"  return starts.length === 1 ? join(plansDir, starts[0]) : null;","replace":"  return null;"},"status":"failed","evidence":null},
  {"id":"record-order","task":"t1","claim":"Entries out of the order of the proof list pass the record check.","test":["node","--test","--test-name-pattern","record check order","test/plans-record-rules.test.ts"],"mutation":{"file":"test/plans-record-check.ts","intent":"Report an entry whose criterion comes earlier in the proof list than the entry before it, as `<name>: <criterion> is out of order`.","find":"    for (const e of entries) {","replace":"    for (const bad of entries.filter((x, i) => i > 0 && plan.criteria.findIndex((c) => c.id === x.criterion) < plan.criteria.findIndex((c) => c.id === entries[i - 1].criterion))) errors.push(`${name}: ${bad.criterion} is out of order`); for (const e of entries) {"},"status":"failed","evidence":null},
  {"id":"record-second-replacement","task":"t1","claim":"A criterion with one entry that names the newest of two plans owning its file passes the record check.","test":["node","--test","--test-name-pattern","record check second replacement","test/plans-record-rules.test.ts"],"mutation":{"file":"test/plans-record-check.ts","intent":"Report a criterion whose file has a second plan owner as `<name>: <criterion> has a newer owner`.","find":"  if (!replacing.tasks.some((t) => t.owns.includes(criterion.mutation.file))) return `${name}: ${e.criterion} is replaced by ${e.plan}, which owns no task for ${criterion.mutation.file}`;","replace":"  if (readdirSync(plansDir).filter((n) => n.endsWith('.md') && (loadPlan(readFileSync(join(plansDir, n), 'utf8')).plan?.tasks.some((t) => t.owns.includes(criterion.mutation.file)) ?? false)).length > 1) return `${name}: ${e.criterion} has a newer owner`;"},"status":"failed","evidence":null},
  {"id":"record-two-plans","task":"t2","claim":"An entry with a short plan id that starts two plan files fails the record check.","test":["node","--test","--test-name-pattern","record check two plans","test/plans-record-errors.test.ts"],"mutation":{"file":"test/plans-record-check.ts","intent":"Pick the first matching plan file when a short id starts two plan files, instead of giving the more-than-one-plan error.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"lead-replaced-full-id","task":"t3","claim":"The lead skill's Replaced rule shows the full plan id and says that a criterion replaced again keeps one line.","test":["node","--test","--test-name-pattern","lead replaced","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Write <plan id> instead of <full plan id> in the Replaced rule line.","find":"","replace":""},"status":"failed","evidence":null}
]
```

`find` and `replace` start empty. Each builder picks the one line that carries out each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does `test/plans-record.test.ts` keep its title, its `brokenPins` check and its plan 0001 check?
- Does `recordErrors` keep every check of the old test except the order check, each with a rule and a test in one of the two rules files?
- Does `planFileOf` take `<id>.md` first, and a short id only when it starts exactly one `.md` file?
- Do the rules tests check messages with the criterion prefix, and do the no-match and two-match messages differ?
- Do the tests leave no temp folder behind?
- Does the new skill line stand on one line in the same place, with ``to `## Replaced`, the last section of that file`` still exactly once in the file?
- Did anything change outside the owned files, and does `npm test` pass?

Hand over: once this ships, a Replaced entry may name a short plan id that starts exactly one plan file, and entries may stand in any order. A criterion that a later plan replaces again keeps one line, changed to name the newer plan, as plan 0054 needed for `board-new-goal` of plan 0035. Plans 0054, 0060 and 0064 can be run again.
