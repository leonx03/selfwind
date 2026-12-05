# Bug: a flaky test goal that main already fixed cannot be closed without the owner

## Goal

Selfwind files a high-priority bug goal for a test that the ledger saw flaky twice. When a commit on main fixed that test before the planner looked, the planner has nothing to reproduce. Today its only way out is a question to the owner: `readReply` in `src/align.ts` takes a list of questions or a plan, and after an answer only a plan, and the lead skill tells the planner to ask. Goals 0083 and 0084 each cost the owner a touch this way.

This plan gives the planner a third reply, a close: `{"close": "<hash>"}`, which names the commit on main that fixed the test. The align loop checks that claim in code. It closes the goal only when all four points hold:

1. The goal comes from the flaky rule: the ledger has a `flaky-goal` line for this plan.
2. The commit is on main: it is an ancestor of HEAD in the main checkout.
3. The commit changed a file that holds the test name, or a file that such a file imports by a relative path.
4. No flaky line of that test in the ledger is newer than the commit. This counts every flaky line of the test, also one that came after the goal was filed.

A close that passes writes one `flaky-closed` ledger line with the plan, the test, the time of the newest flaky run, the commit and its time. It removes the goal file and commits a closed file. It asks no question, writes no plan and starts no build. A close that fails goes back to the planner with the reason, and the planner asks or plans as today.

Left alone: the count of two flaky runs that starts a goal, bug goals that do not come from the flaky rule (point 1 refuses them), and step 2 of the section A bug goal in the lead skill.

The two open points of the goal are settled like this:

- **Filing.** Plan `0085-bug-selfwind-filed-flaky` shipped the rule that stops filing a goal whose runs are all older than the last change to the test's file. This plan changes no line of that rule. In `src/flakygoal.ts` it puts the word `export` in front of `function trackedFiles` and adds one more cut: a flaky run that is no newer than the commit of a close of its test counts no more. Without that cut, a close by a commit to a source file would leave the flaky runs between the filing and the fix counted, and they would file the same goal again at once.
- **How a closed goal shows.** It shows as Shipped, with the note `closed: fixed by <commit>`, in `selfwind status` and on the board. There is no fifth state.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0086-bug-flaky-test-goal`.
- **Test names.** Each test gets as its name the whole `test` text of its rule in Tasks, from the first word to the end, colon included. The task sections call a test only by the part before the colon.
- The four tasks share these forms. Use them exactly as written.
  - **The close reply.** One JSON object with the one key `close`: `{"close": "0123abc"}`. The value is a commit hash of 7 to 40 hex characters. `readReply` gives it back as `{ kind: 'close'; commit: string }`.
  - **The check.** `src/flakyclose.ts` exports:
    - `type CloseCheck = { ok: true; test: string; newest: number; commit: string; commit_at: number } | { ok: false; reason: string }`
    - `function checkClose(root: string, planId: string, commit: string): CloseCheck`
    - In the `ok` form, `commit` is the full 40-character hash, `commit_at` is the commit time in milliseconds, and `newest` is the `at` of the newest flaky line of the test, or 0 when there is none.
  - **The ledger line.** `{ kind: 'flaky-closed', at, plan, test, newest, commit, commit_at }`. `plan`, `test` and `commit` are strings; `at`, `newest` and `commit_at` are numbers of 0 or more.
  - **The closed file.** `plans/<plan id>.closed.json` holds the same record without `kind`: `{ at, plan, test, newest, commit, commit_at }`, written with `JSON.stringify(record, null, 2)` and one line end.
- What is there already:
  - `git(cwd, args): string` from `src/tree.ts` throws when git fails.
  - Ledger times (`at`) are milliseconds since the epoch. The git format `%ct` prints seconds.
  - The align loop runs with `root` as the main checkout, so HEAD is main.
  - `src/planreview.ts` also calls `readReply` and skips every reply that is not a plan, so the new kind needs no change there.
- Work rules:
  - Cap every test run at 300 s.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
- Pinned lines. Criteria of older plans pin the texts below. This plan replaces none of them. Each must still stand exactly once in its file, byte for byte, so add lines next to them and never repeat one of them in a new line.
  - `src/align.ts` (t1):
    - `if (answered) return` (0001)
    - `const text = withoutPrinciples(reply.replace(/\r\n/g, '\n')).trim();` (0069)
    - `const ASKED_KEYS = ['id', 'question', 'recommendation'];` (0047)
  - `skills/lead/SKILL.md` (t1): `ask one question about it instead of a plan` (0038). The test `lead bug goal` of `test/lead-limits.test.ts` keeps passing unchanged: the section A bug goal still ends with its second numbered line.
  - `src/ledger.ts` (t2):
    - `&& kind !== 'released') return false;` (0006)
    - `&& kind !== 'flaky-goal'` (0065)
    - `if (kind === 'learn') return fieldsHold(rec, SCHEMA.learn)` (0070)
    - `checkpoint: 'str', reasons: 'str' }` (0004)
    - the `step` line (0081) and the `regrade` line (0082) of `valid`
  - `src/flakygoal.ts` (t2):
    - `cut = Math.max(cut, lastChange(root, test));` (0085)
    - `if (!spec.startsWith('./')) continue;` (0085)
    - `.filter((p) => p !== '' && !p.startsWith('plans/') && !p.endsWith('.md'));` (0065)
    - every other line of the file: t2 changes only the line that declares `trackedFiles`, and adds lines
  - `src/cmd/start.ts` (t3):
    - `const errors = checkNewPlan(got.text, d.config.suite);` (0067)
    - `errors.push(...bugGoalErrors(goal, got.text));` (0038)
    - `keepGoal(root, planId);` (0041)
    - `if (existsSync(join(root, priorityFile(planId))))` (0039)
    - `log: d.log });` (0016)
    - `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);` (0001)
    - `return { state: 'requeued' };` (0041)
  - `src/status.ts` (t4):
    - `state = 'Needs answer';` (0001)
    - `return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));` (0039)
    - `inHistory(facts, cp.commit)` (0045)
    - `return n === 1;` (0045)

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Read a close reply, and tell the lead when to send one","owns":["src/align.ts","test/align.test.ts","skills/lead/SKILL.md","test/lead-limits.test.ts"],"waits":[],"why":"The reader of the close reply and the skill text that teaches its form change in one task, so the two cannot drift.","rules":[{"rule":"A reply that is one JSON object with the one key close and a hash of 7 to 40 hex characters is read as a close with that commit, bare or in one fenced block.","test":"close reply read: an object with the hash of a commit is a close, bare and in a fence"},{"rule":"A close is read as a close when the one round of questions is used too.","test":"close reply answered: a close is read when the one round of questions is used"},{"rule":"An object with the key close whose value is no hash of 7 to 40 hex characters, or that has another key, is refused with the one close error.","test":"close reply bad: a close without a hash or with another field is refused with the one error"},{"rule":"A reply whose JSON value is no object with the key close is read as before the close existed.","test":"close reply other: a value that is no close is read as before"},{"rule":"The lead skill has the section Reply with a close, between Reply with questions and Reply with the plan, with its two paragraphs and its example line.","test":"lead close: the lead skill says when and how to reply with a close"}]},
  {"id":"t2","checkpoint":"c1","title":"Check a close against git and the ledger, give the ledger its flaky-closed line, and let the flaky rule skip runs a close covers","owns":["src/flakyclose.ts","test/flakyclose.test.ts","src/ledger.ts","src/flakygoal.ts","test/flakygoal.test.ts"],"waits":[],"why":"The check only reads git and the ledger, so it is one module that is tested without a planner; the flaky rule reads the same ledger line, so it changes in the same task.","rules":[{"rule":"A close passes when the plan has a flaky-goal line, the commit is on main and changed the file of the test, and no flaky line of the test is newer than the commit; the result holds the test, the time of the newest flaky line, the full hash and the commit time.","test":"close check passes: a commit on main that changed the test file after every flaky run passes with its full hash and its time"},{"rule":"A flaky line of the test that is newer than the commit refuses the close.","test":"close check newer: a flaky run newer than the commit refuses the close"},{"rule":"A flaky line of the test whose time equals the commit time does not refuse the close.","test":"close check equal: a flaky run at the time of the commit does not refuse the close"},{"rule":"With no flaky line of the test in the ledger, the close passes with newest 0.","test":"close check none: with no flaky run of the test the close passes with newest 0"},{"rule":"A commit that is not an ancestor of HEAD refuses the close.","test":"close check branch: a commit that is not on main refuses the close"},{"rule":"A commit that changed neither a file that holds the test name nor a file that such a file imports by a relative path refuses the close.","test":"close check file: a commit that changed no file of the test refuses the close"},{"rule":"A commit that changed only a file that the file of the test imports by a path starting with ./ or ../ passes, in each of the forms from '<p>', from \"<p>\", import '<p>' and import \"<p>\".","test":"close check import: a commit that changed only a file the test imports by a relative path passes, in each import form"},{"rule":"A merge commit is read against its first parent, so the merge of a branch that changed the file of the test passes.","test":"close check merge: the merge commit of a branch that changed the test file passes"},{"rule":"A commit without a parent changed no file, so it refuses the close, and checkClose does not throw.","test":"close check root: a commit without a parent refuses the close and does not throw"},{"rule":"A plan without a flaky-goal line of its own refuses the close, also when another plan has such a line for the same test.","test":"close check rule: a plan without a flaky-goal line of its own refuses the close"},{"rule":"A hash that no commit of the repo has refuses the close, and checkClose does not throw.","test":"close check unknown: a hash that no commit has refuses the close and does not throw"},{"rule":"The ledger takes a flaky-closed line with its plan, test, newest, commit and commit_at, and reads it back.","test":"flaky-closed line: the ledger reads back a flaky-closed line"},{"rule":"The flaky rule counts no flaky line of a test that is no newer than the commit time of the newest flaky-closed line of that test, and two flaky lines after it file a new goal.","test":"flaky closed cut: flaky runs no newer than the commit of a close start no goal, and two newer runs do"}]},
  {"id":"t3","checkpoint":"c1","title":"Close the goal in the align loop when the check passes","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t1","t2"],"why":"The loop reads the close kind that t1 adds to readReply, and calls checkClose and appends the flaky-closed line that t2 adds.","rules":[{"rule":"A close reply that passes the check closes the goal: the goal file is gone, the closed file holds the record, no question is asked, no plan is written, the carry ends as shipped, and the log has the line closed <plan>: <test>, fixed by <the first 7 characters of the commit>.","test":"close goal closed: a close that names the fixing commit closes the goal with no question and no plan"},{"rule":"The close appends exactly one flaky-closed ledger line with the plan, the test, the time of the newest flaky run, the full hash of the commit and the commit time.","test":"close goal ledger: the close writes one flaky-closed line with the plan, the test, the newest flaky run and the commit with its time"},{"rule":"The close commits the closed file, together with the questions, priority and replies files of the plan that exist, with the subject selfwind: close and the plan id.","test":"close goal commit: the closed file and the priority file are committed as selfwind: close and the plan id"},{"rule":"A close that the check refuses changes no file and no ledger line, and the next try of the lead gets the reason after the words the close is refused.","test":"close goal refused: a flaky run newer than the commit sends the reason to the lead and the goal ends in its question"}]},
  {"id":"t4","checkpoint":"c1","title":"Show a closed goal as Shipped with a note","owns":["src/status.ts","test/status.test.ts"],"waits":[],"why":"Status reads only the closed file, whose form Read first gives, so it needs no other task.","rules":[{"rule":"A plan id whose only file in plans is its closed file is on the list of statusOf.","test":"closed goal listed: a plan id whose only file is its closed file is on the list"},{"rule":"A closed goal with no open question has the state Shipped and the note closed: fixed by, followed by the first 7 characters of the commit in its closed file.","test":"closed goal shipped: a closed goal with an answered question is Shipped with a note that names the commit"},{"rule":"A closed goal with an open question has the state Needs answer.","test":"closed goal open: a closed goal with an open question needs an answer"},{"rule":"A closed file that does not read as a JSON object with a string commit gives the state Shipped and the note closed, and statusOf does not throw.","test":"closed goal broken: a closed file that does not read is Shipped with the note closed"}]}
]
```

### t1

Change `src/align.ts`. Add lines only; change no line that is there.

- The type `Reply` gets one more line, before its `refused` line: `| { kind: 'close'; commit: string }`.
- Add the constant `CLOSE_ERROR`: `a close is {"close": "<hash>"} with the hash of the commit on main that fixed the test: 7 to 40 hex characters and no other field`.
- Add `function parseClose(text: string): Reply | null`:
  - It takes the JSON value of the text. When the text itself does not parse, and the text is one fenced block by the same two fence checks as `parseList`, it takes the JSON value of the lines between the fences.
  - It returns `null` when there is no JSON value, when the value is no object (an array, a string, a number, `null`), or when the object has no key `close`. `readReply` then goes on as it does today.
  - For an object with the key `close`: when `close` is its only key and its value is a string that matches `/^[0-9a-f]{7,40}$/i`, it returns `{ kind: 'close', commit: <that string> }`. Otherwise it returns `{ kind: 'refused', errors: [CLOSE_ERROR] }`.
- In `readReply`, right after the pinned line that sets `text`, add two lines: `const close = parseClose(text);` and `if (close !== null) return close;`.
  - Keep that `if` on one line of its own. The criteria `reproduce` and `close-reply-answered` change that one line.
  - `answered` plays no part for a close.

Add four tests at the end of `test/align.test.ts`:

- `close reply read`: `readReply` with `answered` false gives `{ kind: 'close', commit: '0123abc' }` for the bare object, for the object in a fence with the word `json`, and for the object in a fence with no word. A 40-character hash gives a close with that hash.
- `close reply answered`: the bare object with `answered` true gives the same close.
- `close reply bad`: each of these gives `{ kind: 'refused', errors: [<the text of CLOSE_ERROR>] }`: the values `"main"`, `7`, `"012345"`, `"0123abg"` and a 41-character hash (`"0123abc"` followed by 34 zeros) for `close`, and the object `{"close": "0123abc", "why": "x"}`.
- `close reply other`: with `answered` false, `{"why": "x"}`, `"0123abc"` (a JSON string) and `null` each give `{ kind: 'refused', errors: ['neither questions nor a plan'] }`, and a bare list of one valid question gives the kind `questions` with that question.

Change `skills/lead/SKILL.md`. Add one section and change no existing line. The new section stands after the fenced block that ends the section Reply with questions, and before the heading `## Reply with the plan`. It has these lines, with one empty line between each two parts and one empty line before the next heading:

- The heading line: `## Reply with a close`
- The first paragraph, on one line: `Selfwind files a goal that starts with "Bug: flaky test" from flaky runs in its ledger. When you cannot make such a bug show in a test because a commit on main already fixed it, reply with a close instead of a question, also when your one round of questions is used. The reply is one object and nothing else. It names the commit that brought the fix to main: the merge commit of the ship when a plan shipped the fix.`
- A fenced block of three lines: an opening fence of three backticks with the word `json`, the line `{"close": "0123abc"}`, and a closing fence of three backticks.
- The second paragraph, on one line: `Selfwind closes the goal only when that commit is on main, changed the file of the test or a file that it imports by a relative path, and no flaky run of the test in the ledger is newer than it. When it refuses the close, the reason comes back to you: then ask your one question, or reply with the plan when the round is used.`

Add one test at the end of `test/lead-limits.test.ts`, `lead close`. It reads the skill as the other tests of that file do and asserts:

- The heading line, each of the two paragraph lines and the line `{"close": "0123abc"}` each stand in the file exactly once, on a line of their own.
- The heading stands after `## Reply with questions`.
- The next line that starts with `## ` after the heading is `## Reply with the plan`.
- The two paragraphs and the example line stand between those two headings, in the order above.

### t2

New file `src/flakyclose.ts` with `CloseCheck` and `checkClose` exactly as Read first gives them. `checkClose` only reads. It never throws: a git call that fails gives the refusal of its step. The steps, in this order, each with its reason:

1. **The goal.** Take the newest `flaky-goal` ledger line whose `plan` equals `planId`. Its `test` is the test. Without such a line: `a close is only for a goal that Selfwind filed for a flaky test`.
2. **The commit.** `git show -s '--format=%H %ct' <commit>^{commit}` (the format is one argument) prints the full hash and the commit time in seconds. `commit_at` is that time times 1000. When the call fails: `commit <commit> is not in this repo`. No later step calls git for the hash or the time again.
3. **On main.** `git merge-base --is-ancestor <hash> HEAD`. When it fails: `commit <commit> is not on main`.
4. **The file.**
   - The files of the test are `trackedFiles(root, test)` of `src/flakygoal.ts`, plus every file that one of them imports by a relative path.
   - A relative import is the path of a match of `/\b(?:from|import)\s+(['"])([^'"\n]+)\1/g`, the pattern of `fixturesOf` in `src/flakygoal.ts`, that starts with `./` or `../`. So `from '<p>'`, `from "<p>"`, `import '<p>'` and `import "<p>"` all count. Resolve it with `posix.join(posix.dirname(file), path)`, so it is repo-relative with forward slashes.
   - The files of the commit are the lines of `git diff --name-only <hash>^1 <hash>`, so a merge commit is read against its first parent. When that call fails, as it does for a commit without a parent, the commit has no files.
   - When no file of the commit is a file of the test: `commit <commit> changed neither the file of the test nor a file that it imports by a relative path`.
5. **The time.** `newest` is the highest `at` of the `flaky` lines whose `tests.split('; ')` includes the test, or 0 when there is none. When `newest > commit_at`: `a flaky run of <newest as ISO time> is newer than commit <commit> of <commit_at as ISO time>`. A flaky line whose time equals the commit time does not refuse.
6. Otherwise return the `ok` form.

In each reason, `<commit>` is the text the caller gave. Keep the refusing `if` of steps 1, 3, 4 and 5 each on one line of its own. The criteria change those lines.

Change `src/flakygoal.ts`. Add lines, and change only the line that declares `trackedFiles`.

- Put `export` in front of `function trackedFiles`.
- Add `function closedAt(entries: Entry[], test: string): number`: the highest `commit_at` of the `flaky-closed` lines whose `test` equals `test`, or 0.
- In `flakyGoals`, right after the pinned line `cut = Math.max(cut, lastChange(root, test));`, add `cut = Math.max(cut, closedAt(entries, test));` on a line of its own. The criterion `flaky-closed-cut` changes it.

Change `src/ledger.ts`. Add lines; leave every pinned text as it is.

- Add the interface `FlakyClosed` with the fields of Read first.
- Add it to the `Entry` union.
- Add its `SCHEMA` line: `at`, `newest` and `commit_at` are `num`; `plan`, `test` and `commit` are `str`.
- In `valid`, give the kind a line of its own before the long kind check, as `short-stop` has one.

New file `test/flakyclose.test.ts`. Copy the helpers of `test/flakygoal.test.ts` that set commit times: `git`, `write`, `commit`, `inRepo`, `flaky` and `put`. Commit times are seconds, ledger times are milliseconds. In every test the first commit is at 0 s and holds `test/x.test.ts` with the test name `the flaky one`, and the plan id is `0001-bug-flaky-one`. Unless a test says otherwise, the ledger holds flaky lines at 5000 and 6000 and the line `{ kind: 'flaky-goal', at: 7000, plan: '0001-bug-flaky-one', test: 'the flaky one' }`, and a second commit at 10 s changes `test/x.test.ts`. The tests:

- `close check passes`: call `checkClose` with the first 7 characters of the second commit's hash. The result equals `{ ok: true, test: 'the flaky one', newest: 6000, commit: <the full hash>, commit_at: 10000 }`.
- `close check newer`: the flaky lines are at 5000 and 11000. The result is not ok and its reason contains `is newer than commit`.
- `close check equal`: the flaky lines are at 5000 and 10000. The result is ok and its `newest` is 10000.
- `close check none`: the ledger holds only the `flaky-goal` line. The result is ok and its `newest` is 0.
- `close check branch`: make the second commit on a new branch `side`, then check out the first branch again. The reason is `commit <hash> is not on main`.
- `close check file`: the second commit changes only `notes.txt`. The reason contains `changed neither`.
- `close check import`: the first commit also holds `src/a.ts`, `test/b.ts`, `src/c.ts` and `test/d.ts`, and `test/x.test.ts` holds the four lines `import { a } from '../src/a.ts';`, `import { b } from "./b.ts";`, `import '../src/c.ts';` and `import "./d.ts";`. For each of the four files, in a fresh repo, the second commit changes only that file, and the result is ok.
- `close check merge`: the second commit at 10 s is on a new branch `side` and changes `test/x.test.ts`. Back on the first branch, a commit at 11 s changes only `notes.txt`. Then `git merge --no-ff -q -m merge side` at 12 s, with the commit time set as the helper `commit` sets it. `checkClose` with the hash of the merge commit gives ok with that full hash and `commit_at` 12000.
- `close check root`: call `checkClose` with the hash of the first commit. The result is not ok, its reason contains `changed neither`, and nothing throws.
- `close check rule`: the `flaky-goal` line names the plan `0002-other` instead. The reason is `a close is only for a goal that Selfwind filed for a flaky test`.
- `close check unknown`: the commit is a hash of 40 zeros. The result is not ok, its reason is `commit <the 40 zeros> is not in this repo`, and nothing throws.
- `flaky-closed line`: `append` a `flaky-closed` line and `read` it back; the two are deep-equal.

Add one test at the end of `test/flakygoal.test.ts`, `flaky closed cut`, with the helpers of that file:

- The first commit at 0 s holds `test/x.test.ts` with the test name `the flaky one` and the line `import { a } from '../src/a.ts';`, and holds `src/a.ts`.
- The ledger holds flaky lines of the test at 5000 and 6000, `{ kind: 'flaky-goal', at: 7000, plan: '0001-bug-flaky-one', test: 'the flaky one' }`, and flaky lines at 8000 and 9000. No goal file and no plan file of that plan exist.
- A second commit at 10 s changes only `src/a.ts`. The ledger gets `{ kind: 'flaky-closed', at: 11000, plan: '0001-bug-flaky-one', test: 'the flaky one', newest: 9000, commit: <its full hash>, commit_at: 10000 }`.
- `flakyGoals` starts no goal.
- After flaky lines at 12000 and 13000 are appended, `flakyGoals` starts exactly one goal.

### t3

Change `src/cmd/start.ts`. Add lines, and change only the line of `type AlignState`, which gets the member `'closed'`. No new line may hold one of the pinned texts of Read first.

- Import `checkClose` and the type `CloseCheck` from `../flakyclose.ts`. The import cycle with `src/flakygoal.ts` is fine: none of these modules calls another while it loads.
- In `align`, after the branch for `got.kind === 'refused'` and before the pinned `checkNewPlan` line, add the branch for `got.kind === 'close'`:
  - `const check = checkClose(root, planId, got.commit);`
  - `if (!check.ok) {` on one line of its own. Inside it: set `note` to `the close is refused: ` followed by `check.reason`, then `continue`. The criteria `close-goal-closed` and `close-goal-refused` change that `if` line.
  - Otherwise call the new `closeGoal` and return `'closed'`.
- New function `closeGoal(root, planId, check, now, ledger, log)`, next to `accept`. It does these steps in this order:
  1. Build the record `{ at: now, plan: planId, test, newest, commit, commit_at }` from the check.
  2. Append the ledger line `{ kind: 'flaky-closed', ...record }`. Keep this `append` call on one line of its own. The criterion `close-goal-ledger` changes it.
  3. Write `plans/<plan id>.closed.json` in the form of Read first.
  4. Remove the goal file, with `force`.
  5. Commit. The paths are the closed file, plus each of `questionsFile(planId)`, `priorityFile(planId)` and `repliesFile(planId)` that exists. Build that list with one `filter` over the three names, not with three `if` lines. Run `git add -- <paths>` and `git commit -q -m "selfwind: close <plan id>" -- <paths>`, as `accept` does for a plan.
  6. Log `closed <plan id>: <test>, fixed by <first 7 characters of the commit>`.
- In `carry`, right after the line `if (got === 'parked') return parkedState(root, planId, d.log);` inside the first `if` of the loop, add `if (got === 'closed') return { state: 'shipped' };`. The queue then counts the goal as shipped and does not stop on it.

Add four tests at the end of `test/start.test.ts`. The file is long: read its first 215 lines for the helpers, and one test that uses them, such as `bug goal plan`. Use `withRepo`, `settings`, `harness`, `depsOf`, `leadCalls`, `builderCalls`, `head`, `subject`, `git`, `json` and `questionJson`. Each test sets up the same repo:

- `withRepo` with the files of `settings()` and `test/x.test.ts` holding `test('the flaky one', () => {});`.
- Change `test/x.test.ts`, commit it, and take `fix = head(root)`.
- `startGoal` with a goal of three lines: `Bug: flaky test the flaky one.`, `Test: the flaky one`, `Priority: high.`. It gives the plan id.
- Append to the ledger: flaky lines for `the flaky one` at 5000 and 6000, and `{ kind: 'flaky-goal', at: 7000, plan, test: 'the flaky one' }`.
- The lead replies `json({ close: fix })`. Run `carry` with `depsOf`.

What each test asserts:

- `close goal closed`:
  - The result state is `shipped`.
  - The goal file and `plans/<plan>.md` do not exist.
  - The closed file parses, and its `commit` is `fix` and its `test` is `the flaky one`.
  - `readQuestions(root, plan)` is empty.
  - There is one lead call and no builder call.
  - One logged line equals `closed <plan>: the flaky one, fixed by <the first 7 characters of fix>`.
- `close goal ledger`: the ledger has exactly one `flaky-closed` line. Its `plan` is the plan, `test` is `the flaky one`, `newest` is 6000, `commit` is `fix`, and `commit_at` is 1000 times the number that `git show -s --format=%ct <fix>` prints.
- `close goal commit`: `subject(root)` is `selfwind: close <plan>`, and `git show --name-only --format= HEAD` lists `plans/<plan>.closed.json` and `plans/<plan>.priority`.
- `close goal refused`: the second flaky line is at `Date.now() + 3600000` instead of 6000, and the lead replies first `json({ close: fix })` and then `questionJson('q1')`.
  - The result state is `parked`.
  - The goal file still exists, and there is no closed file and no `flaky-closed` line.
  - There are two lead calls. The prompt of the second holds `the close is refused: ` and `is newer than commit`.
  - The one open question is `q1`.

### t4

Change `src/status.ts`. Leave the pinned texts of Read first as they are.

- `ENDINGS` gets `'.closed.json'`, so a plan id with only a closed file is listed.
- In `statusWith`, a plan is closed when `plans/<id>.closed.json` exists.
  - Its closed note is `closed: fixed by ` plus the first 7 characters of `commit`, when the file parses as a JSON object with a string `commit`.
  - Otherwise its closed note is `closed`. A file that does not parse never throws.
- The note: when the questions read without errors and the plan is closed, the note is the closed note. Every other note stays as it is.
- The state: add one branch right after the `Needs answer` branch: `} else if (closed) {` with `state = 'Shipped';` inside. Keep that `else if` on one line. The criterion `closed-goal-shipped` changes it. An open question still comes first.

Add four tests at the end of `test/status.test.ts`. Use `withRepo`, `writePlans`, `stateOf` and `questionsText`. The closed file of the tests is `JSON.stringify({ at: 3, plan: 'g', test: 't', newest: 1, commit: <a hash of 40 hex characters that starts with 0123abc>, commit_at: 2 })`.

- `closed goal listed`: with only `g.closed.json` in `plans`, the ids of `statusOf(dir)` are `['g']`.
- `closed goal shipped`: with `g.closed.json` and `g.questions.json` as `questionsText(true)`, the state of `g` is `Shipped`, its note is `closed: fixed by 0123abc`, and its questions are empty.
- `closed goal open`: with `g.closed.json` and `g.questions.json` as `questionsText(false)`, the state of `g` is `Needs answer`.
- `closed goal broken`: with `g.closed.json` holding `not json`, the state of `g` is `Shipped` and its note is `closed`.

## Checkpoints

```json
[
  {"id":"c1","title":"The planner closes a flaky goal that main already fixed","delivers":"A planner reply that names the fixing commit closes a flaky-test goal whose flaky runs are all older than that commit, with one ledger line, no question and no plan, and selfwind status shows the closed goal as Shipped with the commit in its note.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-closed-'));const home=path.join(tmp,'home');const repo=path.join(tmp,'repo');fs.mkdirSync(home);fs.mkdirSync(path.join(repo,'plans'),{recursive:true});const env={...process.env,HOME:home,USERPROFILE:home};const g=(a)=>cp.spawnSync('git',a,{cwd:repo,env:env,timeout:20000});g(['init','-q','-b','main']);g(['config','user.email','use@example.com']);g(['config','user.name','use']);const id='0001-bug-flaky-one';const hash='0123abc'.padEnd(40,'0');fs.writeFileSync(path.join(repo,'plans',id+'.closed.json'),JSON.stringify({at:3000,plan:id,test:'the flaky one',newest:2000,commit:hash,commit_at:2500}));fs.writeFileSync(path.join(repo,'plans',id+'.questions.json'),JSON.stringify([{id:'q1',question:'Close it?',recommendation:'Close it.',answer:'Close it.',asked_at:1,answered_at:2}]));g(['add','-A']);g(['commit','-q','-m','first']);const r=cp.spawnSync(process.execPath,[bin,'status'],{cwd:repo,env:env,encoding:'utf8',timeout:30000});const out=String(r.stdout).trim();console.log(out);fs.rmSync(tmp,{recursive:true,force:true,maxRetries:10,retryDelay:200});const want='Shipped'.padEnd(12)+' '+id+' (closed: fixed by 0123abc)';if(r.status!==0||out!==want){console.error(r.status,r.error?String(r.error):'',r.stderr);process.exit(1);}"],"status":"done","commit":"71d9e96f43c9c136f1e688e3b0d1f91241945053","evidence":"2026-12-05T20:35:03.789Z: 13 of 13 criteria proved. Tokens 3517327, wall clock 1849 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, t3 haiku/high, t4 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

Tasks t1, t2 and t4 run side by side. Task t3 waits for t1 and t2, because it reads the reply kind of t1 and calls the check of t2. No step needs the human. The driver runs the proof, then the use command, then the suite.

The use command of c1 runs `selfwind status` through `bin/selfwind.ts` in a fresh git repo with a home of its own.

- The repo holds one closed goal: its closed file and a questions file whose one question is answered.
- It expects exit code 0 and the one line `Shipped      0001-bug-flaky-one (closed: fixed by 0123abc)`.
- Today's main prints `Ready` with the note `no plan yet` for this repo, and the queue would then carry the goal and stop on it.
- Each child process has a time limit, so the command ends on its own within a minute.
- The CLI cannot show the close itself without a real planner session, so the tests of t3 prove it through `carry` with a planner that replies from a list.

Decisions:

- **What the commit must have changed.** A file that holds the test name, or a file that such a file imports by a relative path, `./` or `../`. This is wider than the filing rule of plan 0085, which looks only at the test's own folder. That is safe here: the planner read the failure and names one commit, and the time check still holds every flaky run against it. A fix in the source under test can then be closed without a touch too.
- **Which runs count.** Every flaky line of the test in the ledger, also one from after the goal was filed. A run newer than the commit means the fix did not hold, so the close is refused.
- **Merge commits.** The files of a commit are read against its first parent, so the planner can name the merge commit of a ship. Its time is the moment the fix reached main, which is the time the flaky runs are held against.
- **One git call for the commit.** `git show -s` with the hash and the time in one format both verifies the commit and gives its time, so no later git call can fail on its own and need a reason of its own.
- **A closed goal is Shipped.** `carry` returns `shipped` and status says `Shipped` with the note. A state of its own would change the board, the queue and the design for a case that the note already explains. The closed file keeps the plan number taken, so a later goal never gets the same id.
- **The close is committed**, as a plan is when it is accepted, so the record does not sit untracked in the main checkout.
- **The flaky rule after a close.** `src/flakygoal.ts` counts only the flaky lines of a test that are newer than its newest `flaky-goal` line, the last change of its file and `./` fixtures, and now also the commit time of its newest `flaky-closed` line. So runs from before the fix never file the goal again, also when the fix was in a source file that the test imports by `../`. Two runs after the fixing commit mean the fix did not hold, and they file a new goal.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"readReply reads a reply that is one object with the key close and the hash of a commit as a close.","test":["node","--test","--test-name-pattern","close reply read","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Make readReply skip a close it has read, so that the reply is neither questions nor a plan again.","find":"if (close !== null) return close;","replace":"if (close !== null) void close;"},"status":"passed","evidence":"2026-12-05T20:34:19.994Z test 149 ms, changed run exit 1"},
  {"id":"close-reply-answered","task":"t1","claim":"A close is read as a close after the one round of questions is used.","test":["node","--test","--test-name-pattern","close reply answered","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Return the close only when no question is answered yet.","find":"if (close !== null) return close;","replace":"if (close !== null && !answered) return close;"},"status":"passed","evidence":"2026-12-05T20:34:20.449Z test 291 ms, changed run exit 1"},
  {"id":"lead-close","task":"t1","claim":"The lead skill has the section Reply with a close with its text.","test":["node","--test","--test-name-pattern","lead close","test/lead-limits.test.ts"],"mutation":{"file":"skills/lead/SKILL.md","intent":"Rename the heading of the section Reply with a close.","find":"## Reply with a close","replace":"## Reply with a closure"},"status":"passed","evidence":"2026-12-05T20:34:20.681Z test 115 ms, changed run exit 1"},
  {"id":"close-check-newer","task":"t2","claim":"A flaky line of the test that is newer than the commit refuses the close.","test":["node","--test","--test-name-pattern","close check newer","test/flakyclose.test.ts"],"mutation":{"file":"src/flakyclose.ts","intent":"Never refuse a close because of a newer flaky line.","find":"if (newest > commitAt)","replace":"if (false)"},"status":"passed","evidence":"2026-12-05T20:34:22.077Z test 694 ms, changed run exit 1"},
  {"id":"close-check-main","task":"t2","claim":"A commit that is not an ancestor of HEAD refuses the close.","test":["node","--test","--test-name-pattern","close check branch","test/flakyclose.test.ts"],"mutation":{"file":"src/flakyclose.ts","intent":"Skip the check that the commit is an ancestor of HEAD.","find":"const onMain = gitOk(root, ['merge-base', '--is-ancestor', hash, 'HEAD']);","replace":"const onMain = true;"},"status":"passed","evidence":"2026-12-05T20:34:23.486Z test 621 ms, changed run exit 1"},
  {"id":"close-check-file","task":"t2","claim":"A commit that changed no file of the test refuses the close.","test":["node","--test","--test-name-pattern","close check file","test/flakyclose.test.ts"],"mutation":{"file":"src/flakyclose.ts","intent":"Skip the check that the commit changed a file of the test.","find":"const touches = changedFiles(root, hash).some((p) => testFiles.includes(p));","replace":"const touches = true;"},"status":"passed","evidence":"2026-12-05T20:34:24.746Z test 705 ms, changed run exit 1"},
  {"id":"close-check-rule","task":"t2","claim":"A plan without a flaky-goal line of its own cannot be closed.","test":["node","--test","--test-name-pattern","close check rule","test/flakyclose.test.ts"],"mutation":{"file":"src/flakyclose.ts","intent":"Take the flaky-goal line of any plan instead of the line of this plan.","find":"e.plan === planId &&","replace":"true &&"},"status":"passed","evidence":"2026-12-05T20:34:25.916Z test 590 ms, changed run exit 1"},
  {"id":"flaky-closed-cut","task":"t2","claim":"The flaky rule counts no flaky run of a test that is no newer than the commit of a close of that test.","test":["node","--test","--test-name-pattern","flaky closed cut","test/flakygoal.test.ts"],"mutation":{"file":"src/flakygoal.ts","intent":"Leave out the cut at the commit time of the newest close of the test.","find":"cut = Math.max(cut, closedAt(entries, test));","replace":"cut = Math.max(cut, 0);"},"status":"passed","evidence":"2026-12-05T20:34:27.207Z test 729 ms, changed run exit 1"},
  {"id":"close-goal-closed","task":"t3","claim":"A close reply that passes the check closes the goal with no question and no plan.","test":["node","--test","--test-name-pattern","close goal closed","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Send a close that passes the check back to the lead as refused.","find":"return 'closed';","replace":"continue;"},"status":"passed","evidence":"2026-12-05T20:34:28.913Z test 847 ms, changed run exit 1"},
  {"id":"close-goal-ledger","task":"t3","claim":"The close appends one flaky-closed ledger line with the plan, the test, the newest flaky run and the commit with its time.","test":["node","--test","--test-name-pattern","close goal ledger","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out the append of the flaky-closed line.","find":"append(ledger, { kind: 'flaky-closed', ...record });","replace":"void ledger;"},"status":"passed","evidence":"2026-12-05T20:34:30.562Z test 916 ms, changed run exit 1"},
  {"id":"close-goal-refused","task":"t3","claim":"A close that the check refuses closes nothing, and its reason reaches the lead.","test":["node","--test","--test-name-pattern","close goal refused","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Close the goal also when the check refuses the close.","find":"if (!check.ok) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-05T20:34:31.969Z test 761 ms, changed run exit 1"},
  {"id":"closed-goal-shipped","task":"t4","claim":"A closed goal with no open question is Shipped with a note that names the commit.","test":["node","--test","--test-name-pattern","closed goal shipped","test/status.test.ts"],"mutation":{"file":"src/status.ts","intent":"Drop the branch that gives a closed goal the state Shipped.","find":"} else if (closed) {","replace":"} else if (!closed) {"},"status":"passed","evidence":"2026-12-05T20:34:32.809Z test 483 ms, changed run exit 1"},
  {"id":"closed-goal-listed","task":"t4","claim":"A plan id whose only file is its closed file is on the list.","test":["node","--test","--test-name-pattern","closed goal listed","test/status.test.ts"],"mutation":{"file":"src/status.ts","intent":"Take the closed ending out of the list of endings.","find":", '.closed.json'];","replace":"];"},"status":"passed","evidence":"2026-12-05T20:34:33.633Z test 353 ms, changed run exit 1"}
]
```

## Review and hand over

- The reviewer checks these points:
  - Each pinned text under Read first still stands exactly once in its file.
  - `src/flakygoal.ts` differs from main only by the word `export` in front of `function trackedFiles`, the function `closedAt`, and the one `cut` line that calls it.
  - `skills/lead/SKILL.md` differs from main only by the new section, and the older tests of `test/lead-limits.test.ts` are unchanged.
  - `checkClose` writes nothing and never throws.
  - A close that is refused leaves the goal file, the ledger and git as they were.
  - The older tests of the five changed test files assert what they asserted before.
- The hand over says plainly:
  - The planner can now reply `{"close": "<hash>"}` for a goal of the flaky rule, and what the code checks before it closes.
  - A closed goal counts as shipped in the queue and shows as Shipped with the note `closed: fixed by <commit>`.
  - The flaky rule no longer counts runs from before the commit of a close, so a closed goal is not filed again from old runs.
  - What the use command printed.
  - `plans/0083-bug-flaky-test-board.goal.txt` is still on disk and its question `no-plan` is still open. After the owner answers it, the planner can close that goal with the ship commit of plan 0062.
  - The brief of an answered round still ends with the words Reply with the plan. The skill section says that a close is allowed then too. Nobody has seen a planner miss it, so the brief is not changed.
