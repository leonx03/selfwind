# Plan 0047: question cards and the selected plan panel at a glance

## Goal

When a plan stops today, the board shows its question as one flat string. For a stopped plan that string is `Plan <id> stopped: ` plus the first 300 characters of the run's last logged line, cut in the middle of a word. For a red suite that cut text lists tests that passed and leaves out the test that failed. In plan 0044 the failing test was `board attach entry`, with EPERM on removing a temp folder at `test/daemon-cmd.test.ts:1161`, and the card never showed it. The selected plan panel shows the whole plan file as one long block.

This plan does three things, as the owner decided on 2026-12-03 (variant B of the prototype):

1. **Structured stop on the question.** A stopped plan's question gets an optional `stop` field next to its text. The field holds:
   - the kind of stop: suite red, review failed, limit, revert, merge, manual action, or plain stopped;
   - a one-line summary in plain words that never cuts a word and never lists passed tests;
   - for a red suite, each failing test with its error line and `file:line`.

   The queue also keeps the run's whole output in `.selfwind/stops/<plan>.log`, and the advice becomes one short line for each kind.
2. **Compact card.** A Needs answer card shows:
   - the repo chip, `#<number>` (for example `#44`) and a small badge with the kind (for example `suite red`);
   - the title;
   - one line of what happened (for example `1 test failed: board attach entry (file lock on Windows)`);
   - the advice, and the Follow advice and Answer buttons.

   An old question without the new field still shows, with its text cut at a word.
3. **Panel summary.** The selected plan panel shows, in this order:
   - `#<number>` and the title, and the state;
   - the steps as small chips (`c1 done`, `c2 done`, `suite red`, `merge pending`);
   - the failing tests in a box (name, error, `file:line`);
   - the four numbers;
   - the advice with the buttons;
   - a Full log toggle.

   The plan text sits behind a Show plan toggle that is closed by default. A refresh of the panel keeps the toggles the owner opened.

The Board artboard and the Components artboard change in the same commits as the code, as `DESIGN.md` requires.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0047-question-cards-and-the-selected-plan`.

**Code rules for every task**

- TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
- Tests use `node:test` and `node:assert/strict`.
  - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it.
  - A fixture repo sets `user.name`, `user.email` and `core.autocrlf false` in its own git config.
  - A test file imports nothing from another test file.
- Each test of a criterion has a name that starts with the pattern of the criterion's `test` command. No other test name in that file contains that pattern.
- No secret-shaped literal anywhere, tests included. Everything is in English.

**Work rules for every task**

- Cap every test run at 300 s. Run your own test files in full before you reply; the driver runs the whole suite.
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
- Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
- A test that exists does not change, except where a task says so. New tests go at the end of their file.

**Pinned lines.** Criteria of earlier plans pin texts in files this plan owns. `plans record` in `test/plans-record.test.ts` checks that each one still stands in its file. Every pinned text below stays, exactly once, so no older plan gets a Replaced line.

- `src/cmd/queue.ts`:
  - `const next = statusOf(root).find((p) =>`
  - `lines.push({ plan: next.id, state: 'parked' });`
  - `writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));` (`queue-stop-written`, plan 0007). The variable `stop` stays the `Asked` question, so the new `Stop` record gets another name, for example `said`.
  - `seen.add(next.id);`
  - `if (opts.max !== undefined && lines.length >= opts.max) break;`
  - `if (held === null) return busy(await knock(path));`
  - ``process.stderr.write(`the line is busy${who ? `: ${who}` : ''}\n`);``
  - `await held?.close();`
  - ``return plan === '' ? `${root} pid ${pid}` : `${root} ${plan} pid ${pid}`;``
- `src/align.ts`: every pinned line of plans 0001, 0009, 0014, 0027 and 0038 stays. That includes:
  - `if (!nonBlank(item.recommendation)) errors.push(`
  - `if (a.action !== undefined) q.action = a.action;`
  - `const MAX_TASKS = 5;`
  - `return [...errors, ...limitErrors];`

  The line `const extra = Object.keys(item).filter(…)` may change. Its criterion `questions-used-field` of plan 0009 is already replaced by 0027, and no live criterion pins it.
- `src/board.ts`: every pinned text that stands today stays exactly once. The ones next to the change are:
  - `<span class="rec">Advice:</span> ${escapeHtml(q.recommendation)}` (0042)
  - `${markChip(card.mark)}</p>` (0042)
  - ` tabindex="0">${parts.join('')}` (0036)
  - `<button type="button" class="follow" data-act="follow">Follow advice</button>` (0034)
  - `'X-Selfwind-Token': token` (0034)
  - `planClose.hidden = true;` (0042)
  - `if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {` (0036)
  - `#plan-body { display: flex; flex-direction: column; gap: 12px; }` (0046)
  - `if (existsSync(goalPath)) {`
  - `let text = bugTitle(readFileSync`
  - `filter((c) => c.status === 'done')`
  - `? 'Building' : (p.state as Lane);`
  - `pillText.textContent = p.textContent;`
- `src/boardplan.ts`:
  - `<dd data-num="touches">${s.touches}</dd>`
  - `para.push(line.trim());`
  - `const listed = repos.find((r) => sameRepo(r.path, repo));`
  - `import { branchName, gitAsync } from './tree.ts';`

**What exists**, read on 2026-12-03 with main at b149d25:

- `src/cmd/queue.ts` `queueAll`:
  - It keeps every line `carry` logs for a plan in `logged`; one entry can hold several lines.
  - On a stop or a throw, `raw` is the thrown message or the last non-empty logged entry. It writes `{ id: 'stopped', question: `Plan ${id} stopped: ${reasonText(raw)}`, recommendation: RECOMMENDATION }`.
  - `reasonText` squeezes white space and cuts at 300 characters, or gives `no output`.
- `src/cmd/ship.ts` `shipSteps` logs these lines, each as one entry:
  - a red suite on the branch: `red <plan>: the suite fails on selfwind/<plan>`, then the whole output of both runs as the next entry;
  - a failed merge step: `failed <plan> <step>: <detail>`, where the step is `push`, `pull-request` or `pull`;
  - `not ready <plan>: <detail>`;
  - main red after a merge that heal could not fix: `red <main>: <detail>`.
- `src/failing.ts` `failingTests(output)` gives the failing test names from the TAP (`not ok N - name`) and spec (`✖ name (12ms)`) lines, without duplicates and without the `failing tests:` header.
- The suite of this repo is `node --test test/*.test.ts`. On Node 24 its reporter is spec. A failing test shows in two places, inline and again under `✖ failing tests:`:
  - an optional line `test at <path>:<line>:<col>`;
  - the line `✖ <name> (<ms>ms)`;
  - lines indented deeper than that line: first the error (for example `Error: EPERM: operation not permitted, rmdir '…'`), then stack frames `at … (<path>:<line>:<col>)`.

  The run happens in the work tree `<root>/.selfwind/work/<plan>`, so frame paths start with that folder. In TAP the block after `not ok` holds `location: '<path>:<line>:<col>'`, `error: '…'` and a `stack: |-` list of frames.
- `src/align.ts`:
  - `Question` has `id, question, recommendation, answer, asked_at, answered_at` and the optional `used_at`, `action`.
  - `loadQuestions` refuses unknown keys, and `addQuestions` copies an `Asked` into a `Question`.
  - `readReply(reply, answered)` reads a lead reply. For a list it calls `checkRound`, which refuses any key outside `ASKED_KEYS` with `<id>: unknown field <key>`.
  - Question ids written today: `stopped`/`stopped-2`… (queue), `park-<checkpoint>` (tasks failed at the top of the ladder), `ship-merge`/`ship-suite`/`ship-release` (ship gates), `reverted-twice` (requeue), `no-plan`, and action questions that carry `action`.
- `src/status.ts`: a plan is `Shipped` when it has no open question and every checkpoint of its plan is `done` with a commit that is in the history of main.
- `src/overview.ts`: `notShipped` drops Shipped plans, so the `/plan` route answers 404 for them today.
- `src/board.ts`:
  - `cardHtml` writes `<p class="meta">` with the repo chip, `<span class="id">` holding the full id, and `markChip`. It then writes `<h3 class="title">`, and for Needs answer a `<dl class="questions">` with, for each question, `<dt>` the question text, `<dd>` the advice, and `answerControls(id)`.
  - `SCRIPT`:
    - `load()` fetches `/plan?repo=&id=` and sets `planBody.innerHTML`. `select(card)` sets `Loading the plan…` and calls `load()`. `mark()` calls `load()` after each push, and an interval calls `load()` every 10 s.
    - The `board` click listener does `follow` (posts with `accept: true`), `open` (shows the form and focuses the textarea) and `cancel` (hides the form and empties the textarea). The `board` submit listener posts `{ text }`.
    - The `panel` click listener only handles `data-act="close"`.
    - `post(dd, card, extra)` reads `data-repo`/`data-id` from `card` and `data-question` from `dd`, and on an ok reply hides the form.
  - In `test/board.test.ts`, `boardRig()` runs `SCRIPT` against fake elements.
- `src/boardplan.ts` `planPanel(home, repo, id)` writes, in this order:
  - the title `<h2 class="plan-title">`;
  - `<p class="plan-meta">` with repo, id and lane;
  - the four numbers `<dl class="numbers">` (tokens, wall clock in sessions, human touches, sessions) or `No numbers yet…`;
  - `<p class="from">`;
  - `<ol class="checkpoints">` from the plan on the branch (else in `plans/`);
  - `<div class="md">` with the whole text.

  `view.plans` from `viewRepoAsync` gives each plan's `state` and its open `questions`. The test `plan panel numbers` asserts that the source of `src/boardplan.ts` holds none of `writeFileSync|appendFileSync|mkdirSync|renameSync|unlinkSync|rmSync|knock|endpoint`, comments included. The test `plan panel text` builds a plan with only a questions file (`0006-f`) and asserts `<p class="from">no plan and no goal file</p>`.

**Look values from the prototype** (variant B). The prototype file is not in the work trees; these are its values. Colors are the `DESIGN.md` tokens.

- Badge: IBM Plex Mono 11px 600, 2px solid coral border, coral text, round corners (999px), padding 1px 8px, `margin-left: auto`.
- Number `#44`: IBM Plex Mono 12px, dim.
- What line: Rubik 13px, dim, line-height 1.45. The failing test name is bold in paper.
- Card gap: 8px.
- Failing test box:
  - the box: night background, 2px solid coral border, radius 8px, padding 10px 12px, a column with gap 4px;
  - the name in bold, 13px;
  - error and `file:line` in IBM Plex Mono 12px, dim.
- Step chip: IBM Plex Mono 11px, radius 6px, padding 2px 7px, night background, 2px border. The border and text are mint for done (`#7BE495`), coral for red, and dim for open and pending.
- Advice in the panel: 4px solid yellow left border (`#FFD166`), padding 2px 0 2px 10px, 13px, line-height 1.45, dim. The word `Advice:` is yellow.
- Text link (for the Full log and Show plan toggles): no background, no border, sky, 600, underline, padding 8px 4px, cursor pointer.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/stop.ts: describe a stop in plain words, with the failing tests, the kind, and a cut that never splits a word","owns":["src/stop.ts","test/stop.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"A question holds the stop field, and the queue writes it with short advice and keeps the whole run in .selfwind/stops/<plan>.log","owns":["src/align.ts","src/cmd/queue.ts","test/align.test.ts","test/queue.test.ts"],"waits":["t1"],"why":"It imports describeStop, checkStop, stopLogFile and the Stop type from src/stop.ts, which t1 writes."},
  {"id":"t3","checkpoint":"c1","title":"The compact Needs answer card: #number, kind badge, what line, advice and buttons; old questions cut at a word","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html","design/project/Components.dc.html"],"waits":["t1"],"why":"It imports kindOf, whatLine, cutAtWord and KIND_LABEL from src/stop.ts, which t1 writes."},
  {"id":"t4","checkpoint":"c2","title":"The selected plan panel at a glance: steps, failing tests, numbers, advice with buttons, Full log, and the plan behind Show plan","owns":["src/boardplan.ts","test/boardplan.test.ts","src/board.ts","test/board.test.ts","src/overview.ts","design/project/Board.dc.html"],"waits":[],"why":""}
]
```

### t1

New module `src/stop.ts`. It only computes; it reads and writes no file. It imports `failingTests` from `src/failing.ts`, and `fileURLToPath` from `node:url` if it needs it.

**Exports:**

- `export type StopKind = 'suite-red' | 'review-failed' | 'limit' | 'revert' | 'merge' | 'manual-action' | 'stopped';`
- `export interface FailedTest { name: string; error: string; where: string }`
- `export interface Stop { kind: StopKind; summary: string; tests: FailedTest[] }`
- `export const KIND_LABEL: Record<StopKind, string>`: `suite red`, `review failed`, `limit`, `revert`, `merge`, `manual action`, `stopped`.
- `export const SUMMARY_MAX = 160;`
- `export function stopLogFile(plan: string): string` gives `.selfwind/stops/<plan>.log`.
- `export function cutAtWord(text: string, max: number): string`:
  - White space becomes single spaces, and the ends are trimmed.
  - Text of `max` characters or fewer comes back as it is.
  - Longer text is cut at the last space at or before index `max - 1`, its trailing space and punctuation `,;:` are dropped, and `…` is added.
  - When no space stands at or before index `max - 1` (the first word alone reaches the limit), the result is the first `max - 1` characters followed by `…`. This is the only case that ends inside a word.
  - The result is never longer than `max`.
- `export function glossOf(error: string, platform: NodeJS.Platform): string | null`. The first rule that matches wins:
  - `EPERM` or `EBUSY` as a word gives `file lock on Windows` when `platform` is `win32`, else `file in use`;
  - `ENOENT` gives `missing file`;
  - `ETIMEDOUT`, `timed out` or `timeout` (any case) gives `timed out`;
  - `AssertionError` gives `assertion failed`;
  - anything else gives `null`.
- `export function failedTests(output: string, bases: string[]): FailedTest[]`. There is one entry per name of `failingTests(output)`, in that order.
  - **Block.** The block of a name is found at the first marker line, either `✖ <name>` (with an optional ` (<ms>ms)`) or `not ok <n> - <name>`, that has a non-empty block. The block is the lines after the marker that are blank or indented deeper than it, up to the first non-blank line that is not.
  - **`error`:**
    - It is the first non-blank block line, trimmed, that is none of these: a stack frame (it starts with `at `), `---`, `...`, or a YAML key among `duration_ms:`, `type:`, `location:`, `failureType:`, `code:`, `stack:`.
    - A TAP line `error: <value>` gives `<value>` without the quotes around it. With `|-` or `>-`, the value is the next non-blank line.
    - The error passes through `cutAtWord(…, SUMMARY_MAX)`.
    - With none found it is `''`.
  - **`where`:**
    - It is taken from the first path in the block that ends in `.test.<js|ts|mjs|cjs|mts|cts>:<line>:<col>`, found on a stack frame line: a line starting with `at `, or a line holding `(<path>:<line>:<col>)`.
    - With none, it is taken from the `location:` value in the block, or else from a `test at <path>:<line>:<col>` line right before the marker.
    - The path drops a `file://` URL form (to a plain path) and turns `\` into `/`. When it starts with one of `bases` (also turned to `/`, compared without case, with a `/` after it), that prefix is dropped.
    - The result is `<path>:<line>`, without the column, or `''` when there is no path.
- `export function describeStop(input: { plan: string; root: string; logged: string[]; thrown: string | null; platform?: NodeJS.Platform }): { stop: Stop; recommendation: string }`.
  - `platform` defaults to `process.platform`. `bases` is `[<root>/.selfwind/work/<plan>, <root>]`.
  - The first rule that matches wins:
    1. `thrown !== null`: the text is the thrown message. The kind is `limit` when the text matches `/\blimit/i`, else `stopped`. The summary is `cutAtWord(text, SUMMARY_MAX)`, or `no output` for an empty text.
    2. **Red suite.** Some entry is exactly `red <plan>: the suite fails on selfwind/<plan>`. The kind is `suite-red`, the output is every entry after the last such entry, joined with `\n`, and `tests = failedTests(output, bases)`. The summary is:
       - with `n ≥ 1` tests: `<n> test failed: <first name>` (or `tests` for `n > 1`), then ` (<gloss>)` when `glossOf(first error)` gives one, then ` and <n-1> more` when `n > 1`;
       - with no test: `The suite fails on selfwind/<plan>, and its output names no failing test.`
    3. **Failed merge.** The last entry that starts with `failed <plan> ` has the form `failed <plan> <step>: <detail>`. The kind is `merge` and the summary is `The merge stopped at <step>: <first non-blank line of detail>`.
    4. **Not ready.** The last entry that starts with `not ready <plan>: ` gives kind `stopped` and the summary `The plan is not ready to ship: <detail>`.
    5. **Main red.** The last entry that matches `/^red \S+: /` and is not the line of rule 2 gives kind `revert` and the summary `Main is red after the merge: <detail>`.
    6. **Otherwise.** The last non-blank entry is the text. The kind is `limit` when it matches `/\blimit/i`, else `stopped`. The summary is `cutAtWord(text, SUMMARY_MAX)`, or `no output` when there is none.
  - Every summary passes through `cutAtWord(…, SUMMARY_MAX)`, except the literal `no output`. `tests` is `[]` for every kind except `suite-red`.
  - `recommendation`, one of these exact lines:
    - `suite-red` where `n ≥ 1` and every test's gloss is `file lock on Windows`: `Probably a file lock, not a fault in the plan: run the suite again.`
    - any other `suite-red`: `Fix the failing test on the plan's branch, then run the suite again.`
    - `merge` whose detail matches `/conflict/i`: `Merge main into the plan's branch and fix the conflicts, then try the merge again.`
    - any other `merge`: `Fix the cause on the plan's branch, then try the merge again.`
    - `revert`: `Find why main went red and fix it, then carry the plan on.`
    - `limit`: `Wait until the seat's limit resets, then carry the plan on.`
    - `stopped`: `Read the full log, fix the cause, then carry the plan on.`
- `export function checkStop(v: unknown): string | null` gives `null` for a valid stop, else one reason. A valid stop is:
  - an object with exactly the keys `kind`, `summary` and `tests`;
  - `kind` is one of the seven kinds;
  - `summary` is a non-blank string;
  - `tests` is an array of objects with exactly `name` (non-blank), `error` (string) and `where` (string).
- `export function kindOf(q: { id: string; action?: unknown; stop?: Stop }): StopKind | null`. The first rule that matches wins:
  - `q.stop.kind` when there is a stop;
  - `manual-action` when `action` is there;
  - `review-failed` for an id starting with `park-`;
  - `merge` for an id starting with `ship-`;
  - `revert` for an id starting with `reverted-twice`;
  - `stopped` for an id matching `/^stopped(-\d+)?$/`;
  - else `null`.
- `export function whatLine(q: { question: string; stop?: Stop }): string` gives `q.stop.summary` when there is a stop, else `cutAtWord(q.question, SUMMARY_MAX)`.

**Tests in the new `test/stop.test.ts`:**

- `stop tests: spec output gives each failing test with its error and file:line`.
  - The fixture is a temp folder with `test/x.test.ts`. It holds one passing test, plus one test that throws an `Error` whose message is `EPERM: operation not permitted, rmdir 'tmp'` from a line the test knows.
  - The test runs `node --test --test-reporter=spec test/x.test.ts` there with `spawnSync` (timeout 60 s).
  - With bases `[<that folder>]`, `failedTests` gives exactly one entry. Its name is the failing name, its `error` starts with `Error: EPERM`, and its `where` is `test/x.test.ts:<that line>`.
  - The same holds for `--test-reporter=tap`. The passing test's name is in no entry.
- `stop where: the fallbacks when no frame names a test file`. The output is written by hand; `base` is a fresh folder under `os.tmpdir()`.
  - A TAP block `not ok 1 - lost file` with no stack and `location: '<pathToFileURL(join(base, 'test', 'y.test.ts')).href>:7:3'`, then `error: |-` and on the next line `ENOENT: no such file`. With bases `[base]` it gives `{ name: 'lost file', error: 'ENOENT: no such file', where: 'test/y.test.ts:7' }`.
  - A spec block with the line `test at C:\w\test\z.test.ts:9:1`, then `✖ broke (3ms)`, then `  Error: boom` and no frame. With bases `['c:\\W']` it gives `{ name: 'broke', error: 'Error: boom', where: 'test/z.test.ts:9' }`.
  - A spec block `✖ lone (1ms)` with only `  TypeError: x` and no path anywhere gives `where` `''`.
  - A spec block `✖ framed (1ms)` holding only the frame `    at f (/elsewhere/test/q.test.ts:4:2)` gives `error` `''` and `where` `/elsewhere/test/q.test.ts:4`, because no base matches.
- `stop gloss: each error gets its rule`:
  - `Error: EPERM: x` gives `file lock on Windows` on `win32` and `file in use` on `linux`;
  - `EBUSY: resource busy` gives `file lock on Windows` on `win32` and `file in use` on `darwin`;
  - `ENOENT: no such file` gives `missing file`;
  - `ETIMEDOUT`, `the request Timed Out` and `Timeout of 2000ms` each give `timed out`;
  - `AssertionError [ERR_ASSERTION]: x` gives `assertion failed`;
  - `EPERM and AssertionError` gives `file in use` on `linux`, because the first rule wins;
  - `TypeError: x` and `SUPEREPERMX` give `null`.
- `stop summary: a red suite names the failing test with its gloss and no passed test`.
  - The logged entries are the red line, then a spec output with one `✔ passed one (1ms)` and one failing test with an EPERM error. `platform` is `win32`.
  - The summary is `1 test failed: <name> (file lock on Windows)`, and the recommendation is the file lock line.
  - The same output with `platform` `linux` gives `1 test failed: <name> (file in use)` and the fix-the-test line.
  - A failing test whose error is `TypeError: x is not a function` gives exactly `1 test failed: <name>`, with no parentheses, and the fix-the-test line.
  - Two failing tests with EPERM errors give `2 tests failed: <first> (file lock on Windows) and 1 more` and the file lock line. When the second error is `TypeError: x` instead, the summary is the same and the recommendation is the fix-the-test line.
  - With no failing name it is the no-name line.
  - `failed p pull-request: GraphQL: Pull Request has merge conflicts (mergePullRequest)` gives kind `merge`, the summary `The merge stopped at pull-request: GraphQL: Pull Request has merge conflicts (mergePullRequest)` and the conflicts advice.
  - A thrown `''` gives the summary `no output`.
- `stop rules: thrown, merge, not ready, main red and otherwise`. The plan is `p`. Each case asserts the kind, the exact summary, the exact recommendation line of t1, and `tests` `[]`:
  - thrown `You have hit your usage limit` gives `limit`, that summary, and the limit line;
  - thrown `git failed` gives `stopped`, `git failed`, and the stopped line;
  - the entry `failed p push: rejected\nmore` gives `merge`, `The merge stopped at push: rejected`, and the fix-the-cause line;
  - the entry `not ready p: c2 is open` gives `stopped` and `The plan is not ready to ship: c2 is open`;
  - the entry `red main: test x fails` gives `revert`, `Main is red after the merge: test x fails`, and the revert line;
  - the entries `working`, `session limit reached` and `  ` give `limit` and `session limit reached`;
  - the entries `working` and `no session` give `stopped` and `no session`;
  - no entries give `stopped` and `no output`;
  - the entry `not ready p: ` plus `'word '.repeat(60)` gives a summary of at most 160 characters that ends in `word…`.
- `stop cut: at a word, never inside one`.
  - The text `'word '.repeat(100)` cut at 30 ends in `word…` and is at most 30 characters long.
  - `'abc def'` cut at 6 is `abc…`.
  - `'one two, three'`, `'one two; three'` and `'one two: three'` cut at 10 are each `one two…`.
  - A single word of 50 characters cut at 20 is its first 19 characters followed by `…`, 20 characters long.
  - Short text comes back as it is, with its white space squeezed.
- `stop kind: a question without a stop field gets its kind from its id or action`. It covers each rule of `kindOf` without a stop, including `no-plan` giving `null`, and `checkStop` refusing an unknown kind and an extra key.
- `stop check: a valid stop passes and each bad shape is refused`. A valid stop gives `null`. Each of these gives a non-empty string:
  - `null` and `'x'`;
  - a stop without `tests`;
  - the kind `odd`;
  - the summary `'  '`;
  - a tests entry with the name `''`;
  - a tests entry with an extra key;
  - a stop with an extra key.
- `stop what: a stop gives its own kind and summary`.
  - `kindOf({ id: 'park-c1', stop })` with stop kind `merge` gives `merge`.
  - `kindOf({ id: 'no-plan', action: {}, stop })` with stop kind `limit` gives `limit`.
  - `whatLine` with a stop gives its summary.
  - `whatLine` without a stop of a question of 400 characters gives `cutAtWord(question, 160)`, and of a short question gives it unchanged.

### t2

**`src/align.ts`:**

- `Question` and `Asked` get `stop?: Stop`; the type is imported from `src/stop.ts`.
- `loadQuestions` accepts the key `stop`. When `stop` is there, `checkStop` must give `null`. Otherwise the error is `${label}: stop is not valid: <reason>`.
- `addQuestions` copies `a.stop` onto the question when it is defined. This is a new line next to the pinned `action` line, which stays as it is.
- Nothing else changes. Lead replies (`checkRound`) still refuse a `stop` key: `ASKED_KEYS` stays as it is.

**`src/cmd/queue.ts`:**

- On a stop or a throw, it calls `describeStop({ plan: next.id, root, logged, thrown })`. `thrown` is the message of the throw, or `null` when `carry` returned `stopped`.
- The question is `const stop: Asked = { id: 'stopped', question: `Plan ${next.id} stopped: ${said.summary}`, recommendation, stop: said };`, and the pinned `writeQuestions(…[stop]…)` line writes it.
- Before that line, it writes `<root>/<stopLogFile(next.id)>`:
  - every logged entry, joined with `\n`, then `error: <message>` as the last line for a throw;
  - with `mkdirSync(…, { recursive: true })`;
  - it overwrites an older log;
  - it stands in a `try` whose `catch` goes on: a log that cannot be written never stops the question.
- `REASON_MAX`, `reasonText`, `NO_OUTPUT` and `RECOMMENDATION` go, because nothing uses them any more.

**Tests**, the only changes to existing tests:

- In `stop written: a red suite`, the assertion that the question holds `red a: the suite fails on selfwind/a` becomes: it holds `The suite fails on selfwind/a`.
- The test `a long reason is cut to 300 characters and its white space is single spaces` is replaced by `a long reason is cut at a word and its white space is single spaces`.
  - It does not use a red suite: with an always-red suite the summary would be the no-name line.
  - Its plan throws the old fixture's text as an `Error` message, `${'word  '.repeat(100)}\n\n   tail\tend`, the way `an empty reason is written as no output` throws: a goal file and a `start` that throws.
  - The reason after `Plan a stopped: ` is at most 160 characters long, starts with `word word word`, ends in `word…`, and holds no two spaces in a row and no other white space.
- `an empty reason is written as no output` stays as it is and passes.

**New tests:**

- In `test/queue.test.ts`, `stop fields: a red suite gives kind suite-red, the failing test with its error and file:line, and a summary without passed tests`.
  - The suite is `node -e` code. It writes `✔ passing one (1ms)`, then `✖ board attach entry (2ms)`, then `  Error: EPERM: operation not permitted, rmdir 'x'`, then `      at TestContext.<anonymous> (` + `path.join(process.cwd(), 'test', 'x.test.ts')` + `:12:5)`, and exits 1.
  - The question `stopped` has `stop.kind` `suite-red`, and `stop.tests` is `[{ name: 'board attach entry', error: "Error: EPERM: operation not permitted, rmdir 'x'", where: 'test/x.test.ts:12' }]`.
  - The summary starts with `1 test failed: board attach entry`, and neither the summary nor the question holds `passing one`.
  - The recommendation is exactly `Probably a file lock, not a fault in the plan: run the suite again.` when `process.platform` is `win32`, and exactly `Fix the failing test on the plan's branch, then run the suite again.` otherwise.
- In `test/queue.test.ts`, `stop log: the whole run is kept in .selfwind/stops/<plan>.log`.
  - With the same kind of suite, and `.selfwind/stops/a.log` written beforehand with `old run`, the file exists afterwards, holds both `passing one` and `board attach entry`, and does not hold `old run`.
  - A plan that throws `boom` (a goal file and a `start` that throws) gets a log whose last line is `error: boom`.
  - A plan that throws, run with `<root>/.selfwind/stops` made beforehand as a file so the log cannot be written: the result is `stopped`, and the question `stopped` is written with its stop field.
- In `test/align.test.ts`, `questions stop field: a valid stop reads and is kept by addQuestions, a bad one is refused`. It checks five things:
  - a file whose question has a valid stop reads, with the stop as given;
  - `addQuestions` with an `Asked` holding a stop gives a question with that stop;
  - a stop with kind `odd` is refused with `stop is not valid`;
  - a question without a stop still reads;
  - `readReply` of a lead reply list whose question `q1` holds a `stop` key is `refused`, with the error `q1: unknown field stop`.

### t3

Read first: `DESIGN.md`, `design/project/Board.dc.html`, `design/project/Components.dc.html`.

**`src/board.ts`, the cards:**

- `export function numberOf(id: string): string | null` gives `#<n>` from a leading `<digits>-`, without leading zeros (`0044-x` gives `#44`), else `null`.
- `export function questionHtml(q: Question): string` gives `<dt>…</dt><dd><span class="rec">Advice:</span> ${escapeHtml(q.recommendation)}</dd>${answerControls(q.id)}`. The `<dt>` part works like this:
  - It holds the escaped `whatLine(q)`.
  - When `q.stop` has a first test whose escaped name stands in the escaped summary, the first such place is wrapped in `<b>…</b>`.
  - The `<dt>` gets `title="<escaped q.question>"` only when there is no stop and the cut text differs from the question with its white space squeezed. Otherwise it is a plain `<dt>`.
  - The pinned advice text stands only here.
- `answerControls` is exported and stays as it is.
- `cardHtml`:
  - The meta line is `<p class="meta"><span class="chip chip-N">repo</span> <span class="id" title="<escaped id>">${numberOf(id) ?? id}</span>${badge}${markChip(card.mark)}</p>`. `badge` is ` <span class="badge">${KIND_LABEL[kind]}</span>` for the first open question whose `kindOf` is not `null`, else `''`. The pinned `${markChip(card.mark)}</p>` stays contiguous.
  - The questions are `<dl class="questions">${card.questions.map(questionHtml).join('')}</dl>`.
- CSS:
  - `.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }`
  - `.badge` from the prototype values;
  - `.meta .id` 12px;
  - `.questions dt { font-size: 13px; line-height: 1.45; color: var(--muted); }`
  - `.questions dt b { color: var(--text); font-weight: 600; }`
  - The other rules stay.

**Artboards:**

- `design/project/Components.dc.html` gets these new parts in its parts sections: the kind badge, the step chip in its three looks (done mint, red coral, open or pending dim), the failing test box, and the text link. It also gets a compact Needs answer card in Cards.
- `design/project/Board.dc.html` gets the compact Needs answer card: chip, `#44`, badge `suite red`, title, the what line with the bold test name, the advice and the two buttons. Its example data gets a stopped plan, for example `1 test failed: board attach entry (file lock on Windows)` with the advice `Probably a file lock, not a fault in the plan: run the suite again.`

**Tests:**

- Existing tests in `test/board.test.ts` that assert the id text in the meta line may change to the new meta line; nothing else in them changes. `board questions` passes unchanged.
- New: `compact card: a red suite shows #number, the badge, the summary with the test in bold, the advice and the buttons`.
  - The card is `0044-a` in Needs answer, with one question whose stop has kind `suite-red`, the summary `1 test failed: board attach entry (file lock on Windows)` and one test.
  - The HTML holds `>#44</span>`, `<span class="badge">suite red</span>`, `<b>board attach entry</b>`, the advice and `data-act="follow"`.
  - It does not hold the question text `Plan 0044-a stopped:`, and it does not hold `<dt title`.
- New: `compact card: an old question is cut at a word and keeps its whole text in the title`. A question of 400 characters without a stop gives a `<dt title="…">` whose text ends in `…`, is at most 160 characters long, and ends on a whole word.
- New: `compact card: the meta row shows the number with the id in its title, and a badge only for a known kind`.
  - `numberOf('0044-x')` is `#44`, `numberOf('0-x')` is `#0`, and `numberOf('x-1')` and `numberOf('44')` are `null`.
  - The card `0044-a` holds `<span class="id" title="0044-a">#44</span>`.
  - The card `plain` holds `<span class="id" title="plain">plain</span>`.
  - A Needs answer card whose only question has the id `no-plan` and no stop holds no `class="badge"`.
  - A card whose question has the id `park-c1` holds `<span class="badge">review failed</span>`.

### t4

Read first: `DESIGN.md`, `design/project/Board.dc.html`, and `src/overview.ts` for `notShipped`.

**`src/overview.ts`:** the `/plan` lookup finds a Shipped plan. Only the lookup the `/plan` route uses changes. The list the board shows keeps dropping Shipped plans, as it does today, and the existing overview tests stay passing as they are. The builder picks the smallest change that does this, and it adds nothing else to the file.

**`src/boardplan.ts` `planPanel`** keeps its checks and its refusals. A 200 body has these parts, in this order:

1. `<h2 class="plan-title">${numberOf(id) ? `${numberOf(id)} ` : ''}${escaped title}</h2>`.
2. The `plan-meta` line, as today: repo, id, lane.
3. **Steps.** `<p class="steps">` with one `<span class="step" data-step="<done|open>"><cp id> <status></span>` per checkpoint of the plan text (branch first, then `plans/`). Then:
   - when the first open question with a stop exists, `<span class="step" data-step="red">${KIND_LABEL[kind]}</span>`;
   - when there is at least one checkpoint, every checkpoint is done and the state is not `Shipped`, `<span class="step" data-step="pending">merge pending</span>`.

   The whole `<p>` is left out when it would be empty.
4. **Failing tests.** When that stop has tests: `<div class="fails">` with one `<div class="fail"><b>name</b><span>error</span><span>where</span></div>` per test. An empty span is left out, and everything is escaped.
5. The numbers, exactly as today.
6. **Questions.** When there are open questions: `<dl class="questions" data-repo="<escaped root>" data-id="<escaped id>">${open.map(questionHtml).join('')}</dl>`.
7. **Full log.** When the plan has an open question with a stop, or with an id matching `/^stopped(-\d+)?$/`, and `<root>/<stopLogFile(id)>` exists:
   - `<details class="log" data-keep="log"><summary>Full log</summary><p class="from">.selfwind/stops/<id>.log</p><pre class="log-text">…</pre></details>`;
   - the `pre` holds the last 65536 characters, escaped;
   - when the log was cut, it starts at the first line break of that part, with the line `(the start of the log is cut)` before it.
8. **Show plan.** `<details class="plan-text" data-keep="plan"><summary>Show plan</summary>` holds the `<p class="from">` line, the `<ol class="checkpoints">` and the `<div class="md">` exactly as today, then `</details>`. It has no `open` attribute. The case `no plan and no goal file` keeps its `<p class="from">` line and has no toggle.

The panel still writes nothing. Its source stays free of the words in the regex of `plan panel numbers`, comments included. It imports `numberOf` and `questionHtml` from `src/board.ts`, and `KIND_LABEL` and `stopLogFile` from `src/stop.ts`.

**`src/board.ts`:**

- CSS from the prototype values: `.steps` (flex, wrap, gap 6px, margin 0), `.step` and its `data-step` looks, `.fails` (column, gap 8px), `.fail` and its children, `details > summary` as the text link (with `list-style: none`), and `.log-text` like `.md pre` with a `max-height` of 24em.
- `SCRIPT`:
  - **Keep the toggles.** `load(force)`:
    - Without `force`, it returns at once when `planBody` holds a form that is not hidden. `select` calls `load(true)`.
    - Before it sets `planBody.innerHTML` from an ok reply, it notes the `data-keep` values of the `details[data-keep]` that are open. After it sets the reply, it opens the `details` with those values again.
  - **Answer from the panel.** The `panel` click listener still closes on `data-act="close"`. For `follow`, `open` and `cancel`, it does what the board listener does, with the `[data-question]` element and the closest `[data-repo]` element. A `submit` listener on `panel` posts the text. After an ok reply from the panel, the panel loads again with `load(true)`.
  - Every pinned text stays exactly once; shared logic goes into a function both listeners call.
- **Artboard.** `design/project/Board.dc.html` gets the Selected plan panel, in this order:
  - `#44` and the title, and the state;
  - the step chips, each its own chip: `c1 done`, `c2 done`, `suite red` and `merge pending`;
  - the failing test box;
  - four numbers (Tokens, Time, Touches, Sessions);
  - the what line, the advice and the two buttons;
  - the `Full log` and `Show plan` text links. Show plan opens a closed block that holds the plan text, and Full log opens a closed block with the log text. Both are wired to click, and both are closed at first.

  Its colors are the `DESIGN.md` tokens only: mint `#7BE495` and yellow `#FFD166`, with no other hex value that is not in `DESIGN.md`.

**Tests:**

- In `test/boardplan.test.ts`, the two title assertions change: `<h2 class="plan-title">Plan planof</h2>` becomes `<h2 class="plan-title">#1 Plan planof</h2>`, and `&lt;b&gt;a&lt;/b&gt; &amp; co` gets `#1 ` before it. Nothing else in the existing tests changes.
- In `test/board.test.ts`, `boardRig()` may grow what the new script needs: `querySelector`/`querySelectorAll` on `planBody`, and a `submit` handler on the panel. The existing tests still pass unchanged.
- New, in `test/boardplan.test.ts`:
  - `glance panel: a red suite shows the steps, the failing tests, the numbers, the advice and the buttons`.
    - The plan `0044-a` has two checkpoints, both done on `selfwind/0044-a`.
    - Its questions file has an open `stopped` question with a `suite-red` stop and the test `board attach entry`, error `EPERM: operation not permitted`, where `test/daemon-cmd.test.ts:1161`. The ledger has lines.
    - The body holds `#44`, `c1 done`, `c2 done`, `data-step="red">suite red<`, `merge pending`, the `<div class="fail">` with the three values, `data-num="touches"`, `<span class="rec">Advice:</span>` and `data-act="follow"`.
  - `glance panel: steps follow the checkpoints and the state`.
    - The plan `0045-b` has `c1` done and `c2` open on `selfwind/0045-b`, and no question. The body holds `<span class="step" data-step="done">c1 done</span>` and `<span class="step" data-step="open">c2 open</span>`, and neither `merge pending` nor `data-step="red"`.
    - The plan `0046-c` is in `plans/` on main, its one checkpoint done with the commit of a main commit, and no question, so its state is `Shipped`. The test fetches it through the `/plan` route, which must answer 200 for it. The body holds `c1 done` and not `merge pending`. The test does not skip this case and does not assert a 404 for it.
    - The plan `0047-d` with only a goal file has no `<p class="steps">`.
  - `glance panel: failing tests box escapes its text and leaves out empty parts`.
    - The stop has the tests `{ name: '<b>x</b> & y', error: '', where: 'test/a.test.ts:3' }` and `{ name: 'z', error: 'Error: <i>', where: '' }`.
    - The body holds `<div class="fail"><b>&lt;b&gt;x&lt;/b&gt; &amp; y</b><span>test/a.test.ts:3</span></div>` and `<div class="fail"><b>z</b><span>Error: &lt;i&gt;</span></div>`.
    - It holds neither `<span></span>` nor `<b>x</b>`.
  - `glance panel: show plan holds the plan text in a closed toggle`. The `<div class="md">` stands after `<summary>Show plan</summary>`, the `details` has no `open`, and nothing of the plan text stands before the toggle.
  - `glance panel: no plan and no goal file keeps its from line and has no toggle`. A plan with only a questions file has `<p class="from">no plan and no goal file</p>`, and neither `<summary>Show plan</summary>` nor `<details class="plan-text"`.
  - `glance panel: full log shows the stop log in a toggle`.
    - With `.selfwind/stops/0044-a.log` written by the test with a line holding `<x>`, the body has `<summary>Full log</summary>`, `<p class="from">.selfwind/stops/0044-a.log</p>`, and the escaped log text with `&lt;x&gt;`.
    - Without the file, or with only a question `q1` without a stop, there is no Full log.
    - A plan whose only open question is `stopped-2` without a stop field, and that has a log, shows the Full log.
    - A log of 70000 characters, made of lines `line <n>`, is shown cut. The `pre` text starts with `(the start of the log is cut)` and a line break, followed by a whole `line <n>` line. It holds the last line and not `line 1` followed by a line break.
- New, in `test/board.test.ts`:
  - `glance script: a refresh keeps the toggles the owner opened`. After the panel shows a body whose `details[data-keep="plan"]` was opened, an interval load with a new body opens the `plan` toggle again. Selecting another card shows it closed.
  - `glance script: an answer from the panel posts with the plan's repo and id`.
    - Follow advice in the panel posts `{ repo, plan, question, accept: true }` with the token header.
    - While a panel form is open, the interval does not fetch the plan.
  - `glance script: the panel form opens, cancels, sends text and reloads the panel`.
    - Answer in the panel shows that question's form.
    - Cancel hides it again and empties its textarea.
    - A submit in the panel with the text `Use left` posts `{ repo, plan, question, text: 'Use left' }` with the token header.
    - After its ok reply the panel fetches `/plan?repo=…&id=…` again.

## Checkpoints

```json
[
  {"id":"c1","title":"A stop says what happened, and the card shows it at a glance","delivers":"A plan that stops gets a question with a stop field: the kind, a one-line summary that never cuts a word, and for a red suite the failing tests with error and file:line; the advice is one short line and the whole run is kept in .selfwind/stops/<plan>.log. The Needs answer card shows #number, the kind badge, the summary, the advice and the buttons; old questions show their text cut at a word. The Board and Components artboards show the compact card.","use":["node","--test","--test-name-pattern","stop fields","test/queue.test.ts"],"status":"done","commit":"7b8772e42313b91629df305051fcc2a82aa6b4ed","evidence":"2026-12-03T17:48:50.300Z: 28 of 28 criteria proved. Tokens 5989777, wall clock 1025 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"The selected plan panel at a glance","delivers":"The panel shows #number and title, the state, the steps as chips, the failing tests box, the four numbers, the advice with the buttons, a Full log toggle and the plan text behind a Show plan toggle that is closed by default; a refresh keeps the toggles the owner opened. The Board artboard shows the panel.","use":["node","--test","--test-name-pattern","glance panel","test/boardplan.test.ts"],"status":"done","commit":"3e3ab20d4e7fbec9d1f0e245dd35eefa74e8eedb","evidence":"2026-12-03T18:15:13.134Z: 13 of 13 criteria proved. Tokens 11617624, wall clock 1582 s, human touches 0. Levels: t4 sonnet/medium, reviewer sonnet/high."}
]
```

## How it runs

1. **c1** has three tasks. t1 runs first. t2 and t3 then run side by side, because both import `src/stop.ts` and own no file in common.
2. **c2** has one task. It builds on the card helpers of t3 (`numberOf`, `questionHtml`) and the stop fields of t2.
3. For each checkpoint the driver does the rest in its fixed order:
   - build the tasks in scratch worktrees and promote the files they own;
   - prove the criteria;
   - have a fresh reviewer with no write tools read the diff;
   - run the `use` command, then commit.
4. The `use` of c1 runs the real queue on a fixture repo whose suite fails. The `use` of c2 runs the real panel on a fixture repo with a stopped plan.
5. This plan names no manual action. Publishing the changed artboards to the canvas stays the human step that `DESIGN.md` describes.

## The proof

```json
[
  {"id":"stop-tests-spec","task":"t1","claim":"From node --test output each failing test comes with its error line and the file:line of its first frame in a test file, relative to the work tree.","test":["node","--test","--test-name-pattern","stop tests: spec output","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Take the file:line from the test at line before the stack frames instead of from the first frame in a test file.","find":"const m = FRAME.exec(l.trim());","replace":"const m = null;"},"status":"passed","evidence":"2026-12-03T17:47:54.076Z test 332 ms, changed run exit 1"},
  {"id":"stop-where-location","task":"t1","claim":"Without a frame in a test file, the file:line comes from the location value or the test at line, and is empty when there is no path.","test":["node","--test","--test-name-pattern","stop where: the fallbacks","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Skip the location: value when no frame names a test file.","find":"const m = /^location:\\s*(.+)$/.exec(l.trim());","replace":"const m = null;"},"status":"passed","evidence":"2026-12-03T17:47:54.323Z test 122 ms, changed run exit 1"},
  {"id":"stop-where-base","task":"t1","claim":"A base prefix is dropped from the path with backslashes turned to slashes and without regard to case.","test":["node","--test","--test-name-pattern","stop where: the fallbacks","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Compare the path with the base prefix with regard to case.","find":"s.toLowerCase().startsWith(","replace":"s.startsWith("},"status":"passed","evidence":"2026-12-03T17:47:54.569Z test 119 ms, changed run exit 1"},
  {"id":"stop-gloss-rules","task":"t1","claim":"glossOf gives each error class its gloss, depends on the platform only for EPERM and EBUSY, and gives null for anything else.","test":["node","--test","--test-name-pattern","stop gloss: each error","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give EBUSY no gloss.","find":"if (/\\b(EPERM|EBUSY)\\b/.test(error)) {","replace":"if (/\\b(EPERM)\\b/.test(error)) {"},"status":"passed","evidence":"2026-12-03T17:47:54.830Z test 124 ms, changed run exit 1"},
  {"id":"stop-gloss-platform","task":"t1","claim":"EPERM is a file lock on Windows only and a file in use elsewhere.","test":["node","--test","--test-name-pattern","stop gloss: each error","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give EPERM the Windows gloss on every platform.","find":"return platform === 'win32' ? 'file lock on Windows' : 'file in use';","replace":"return 'file lock on Windows';"},"status":"passed","evidence":"2026-12-03T17:47:55.095Z test 135 ms, changed run exit 1"},
  {"id":"stop-summary-red","task":"t1","claim":"The summary of a red suite counts the failing tests, names the first with the gloss of its error, and names no passed test.","test":["node","--test","--test-name-pattern","stop summary: a red suite","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Leave the gloss in parentheses out of the summary of a red suite.","find":"if (gloss !== null) summary += ` (${gloss})`;","replace":"if (gloss !== null) summary += '';"},"status":"passed","evidence":"2026-12-03T17:47:55.347Z test 126 ms, changed run exit 1"},
  {"id":"stop-advice-lock","task":"t1","claim":"A red suite gets the file lock advice only when every failing test is a file lock on Windows.","test":["node","--test","--test-name-pattern","stop summary: a red suite","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give the file lock advice when some test is a file lock instead of every test.","find":"const allLock = tests.every(","replace":"const allLock = tests.some("},"status":"passed","evidence":"2026-12-03T17:47:55.595Z test 122 ms, changed run exit 1"},
  {"id":"stop-rules-kind","task":"t1","claim":"Thrown, merge, not ready, main red and other stops each get their kind and summary.","test":["node","--test","--test-name-pattern","stop rules: thrown","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give a main red entry kind stopped instead of revert.","find":"return done('revert', ","replace":"return done('stopped', "},"status":"passed","evidence":"2026-12-03T17:47:55.844Z test 122 ms, changed run exit 1"},
  {"id":"stop-rules-advice","task":"t1","claim":"Each kind gets its exact advice line.","test":["node","--test","--test-name-pattern","stop rules: thrown","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give a limit stop the stopped advice.","find":"limit: 'Wait until the seat\\'s limit resets, then carry the plan on.',","replace":"limit: 'Read the full log, fix the cause, then carry the plan on.',"},"status":"passed","evidence":"2026-12-03T17:47:56.092Z test 119 ms, changed run exit 1"},
  {"id":"stop-cut-word","task":"t1","claim":"cutAtWord never ends inside a word and stays within its limit.","test":["node","--test","--test-name-pattern","stop cut: at a word","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Cut at the limit itself instead of at the last space before it.","find":"const at = t.slice(0, max).lastIndexOf(' ');","replace":"const at = max;"},"status":"passed","evidence":"2026-12-03T17:47:56.343Z test 120 ms, changed run exit 1"},
  {"id":"stop-cut-punct","task":"t1","claim":"cutAtWord drops a trailing comma, semicolon or colon before the ellipsis.","test":["node","--test","--test-name-pattern","stop cut: at a word","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Keep a trailing comma, semicolon or colon before the ellipsis.","find":"/[,;:]+$/","replace":"/[%]+$/"},"status":"passed","evidence":"2026-12-03T17:47:56.586Z test 116 ms, changed run exit 1"},
  {"id":"stop-cut-long-word","task":"t1","claim":"A first word longer than the limit is cut to max - 1 characters with the ellipsis.","test":["node","--test","--test-name-pattern","stop cut: at a word","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give a first word longer than the limit back whole with the ellipsis.","find":"return `${t.slice(0, max - 1)}…`;","replace":"return `${t}…`;"},"status":"passed","evidence":"2026-12-03T17:47:56.850Z test 125 ms, changed run exit 1"},
  {"id":"stop-kind-old","task":"t1","claim":"A question without a stop field gets its kind from its id or action.","test":["node","--test","--test-name-pattern","stop kind: a question without a stop field","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Give a park- question no kind instead of review-failed.","find":"if (q.id.startsWith('park-')) return 'review-failed';","replace":"if (q.id.startsWith('park-')) return null;"},"status":"passed","evidence":"2026-12-03T17:47:57.101Z test 121 ms, changed run exit 1"},
  {"id":"stop-check-shape","task":"t1","claim":"checkStop refuses every stop that is not exactly kind, summary and tests of the right shape.","test":["node","--test","--test-name-pattern","stop check: a valid stop","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Accept a tests entry with an extra key.","find":"if (keys !== null) return keys;","replace":"if (keys !== null && !keys.startsWith('unknown')) return keys;"},"status":"passed","evidence":"2026-12-03T17:47:57.342Z test 116 ms, changed run exit 1"},
  {"id":"stop-what-stop","task":"t1","claim":"A question with a stop gets the stop's kind and summary, whatever its id or action.","test":["node","--test","--test-name-pattern","stop what: a stop gives","test/stop.test.ts"],"mutation":{"file":"src/stop.ts","intent":"Let kindOf look at the id before the stop field.","find":"if (q.stop !== undefined) return q.stop.kind;","replace":"if (q.stop !== undefined && !q.id.startsWith('park-')) return q.stop.kind;"},"status":"passed","evidence":"2026-12-03T17:47:57.574Z test 114 ms, changed run exit 1"},
  {"id":"queue-stop-fields","task":"t2","claim":"A plan whose suite is red on its branch stops with a question whose stop field holds kind suite-red, the failing test with error and file:line, and a summary without passed tests.","test":["node","--test","--test-name-pattern","stop fields: a red suite","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Write the stop question without its stop field.","find":"recommendation, stop: said };","replace":"recommendation };"},"status":"passed","evidence":"2026-12-03T17:48:01.206Z test 1831 ms, changed run exit 1"},
  {"id":"queue-stop-log","task":"t2","claim":"The whole output of a stopped run is kept in .selfwind/stops/<plan>.log.","test":["node","--test","--test-name-pattern","stop log: the whole run","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Write only the last logged entry to the stop log.","find":"writeFileSync(logFile, logText);","replace":"writeFileSync(logFile, logged.at(-1) ?? '');"},"status":"passed","evidence":"2026-12-03T17:48:09.149Z test 3906 ms, changed run exit 1"},
  {"id":"queue-stop-log-overwrite","task":"t2","claim":"A new stop log replaces an older one.","test":["node","--test","--test-name-pattern","stop log: the whole run","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Append to an older stop log instead of overwriting it.","find":"writeFileSync(logFile, logText);","replace":"writeFileSync(logFile, logText, { flag: 'a' });"},"status":"passed","evidence":"2026-12-03T17:48:17.133Z test 3924 ms, changed run exit 1"},
  {"id":"queue-stop-log-safe","task":"t2","claim":"A stop log that cannot be written leaves the question written.","test":["node","--test","--test-name-pattern","stop log: the whole run","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Let the catch around the stop log write throw the error again.","find":"// A log that cannot be written never stops the question.","replace":"throw new Error('stop log');"},"status":"passed","evidence":"2026-12-03T17:48:24.954Z test 3909 ms, changed run exit 1"},
  {"id":"questions-stop-read","task":"t2","claim":"A questions file with a valid stop field reads, and a stop of an unknown kind is refused.","test":["node","--test","--test-name-pattern","questions stop field","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Leave the check of the stop field out of loadQuestions.","find":"if (bad !== null) errors.push(`${label}: stop is not valid: ${bad}`);","replace":"if (false) errors.push(`${label}: stop is not valid: ${bad}`);"},"status":"passed","evidence":"2026-12-03T17:48:25.216Z test 132 ms, changed run exit 1"},
  {"id":"questions-stop-kept","task":"t2","claim":"addQuestions keeps the stop field of an asked question.","test":["node","--test","--test-name-pattern","questions stop field","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Drop the stop field when a question is added.","find":"if (a.stop !== undefined) q.stop = a.stop;","replace":"if (false) q.stop = a.stop;"},"status":"passed","evidence":"2026-12-03T17:48:25.484Z test 141 ms, changed run exit 1"},
  {"id":"questions-round-no-stop","task":"t2","claim":"A lead reply whose question holds a stop key is refused.","test":["node","--test","--test-name-pattern","questions stop field","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Add stop to the keys a lead reply may use.","find":"const ASKED_KEYS = ['id', 'question', 'recommendation'];","replace":"const ASKED_KEYS = ['id', 'question', 'recommendation', 'stop'];"},"status":"passed","evidence":"2026-12-03T17:48:25.734Z test 124 ms, changed run exit 1"},
  {"id":"card-compact-red","task":"t3","claim":"A Needs answer card with a red-suite stop shows the summary with the failing test in bold instead of the question text, with the advice and the buttons.","test":["node","--test","--test-name-pattern","compact card: a red suite","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Show the question text instead of the stop summary in the dt of a question.","find":"let line = escapeHtml(whatLine(q));","replace":"let line = escapeHtml(q.question);"},"status":"passed","evidence":"2026-12-03T17:48:26.023Z test 142 ms, changed run exit 1"},
  {"id":"card-compact-badge","task":"t3","claim":"The meta row of the card shows #number and the badge of the kind of stop.","test":["node","--test","--test-name-pattern","compact card: a red suite","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the badge out of the meta row.","find":"${badge}${markChip(card.mark)}</p>","replace":"${markChip(card.mark)}</p>"},"status":"passed","evidence":"2026-12-03T17:48:26.310Z test 140 ms, changed run exit 1"},
  {"id":"card-stop-no-title","task":"t3","claim":"The dt of a question with a stop has no title attribute.","test":["node","--test","--test-name-pattern","compact card: a red suite","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give the dt a title attribute also when the question has a stop.","find":"const title = q.stop === undefined && whatLine(q) !== squeezed ?","replace":"const title = whatLine(q) !== squeezed ?"},"status":"passed","evidence":"2026-12-03T17:48:26.598Z test 141 ms, changed run exit 1"},
  {"id":"card-old-question","task":"t3","claim":"A question without a stop field shows its text cut at a word, with the whole text in its title.","test":["node","--test","--test-name-pattern","compact card: an old question","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the title attribute off the dt of a cut question.","find":"<dt${title}>","replace":"<dt>"},"status":"passed","evidence":"2026-12-03T17:48:26.904Z test 141 ms, changed run exit 1"},
  {"id":"card-meta-number","task":"t3","claim":"numberOf gives #n without leading zeros for a leading number and null otherwise, and the id stands in the title of the number.","test":["node","--test","--test-name-pattern","compact card: the meta row","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the title attribute off span.id.","find":"<span class=\"id\" title=\"${escapeHtml(card.id)}\">","replace":"<span class=\"id\">"},"status":"passed","evidence":"2026-12-03T17:48:27.191Z test 140 ms, changed run exit 1"},
  {"id":"card-meta-no-badge","task":"t3","claim":"A card without an open question of a known kind shows no badge.","test":["node","--test","--test-name-pattern","compact card: the meta row","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Write a badge span with the stopped label when no open question has a kind.","find":"const badge = card.state === 'Needs answer' ? badgeHtml(card) : '';","replace":"const badge = card.state === 'Needs answer' ? (badgeHtml(card) || ' <span class=\"badge\">stopped</span>') : '';"},"status":"passed","evidence":"2026-12-03T17:48:27.478Z test 141 ms, changed run exit 1"},
  {"id":"panel-glance-red","task":"t4","claim":"The panel of a plan stopped on a red suite shows the step chips, the failing tests box, the numbers, the advice and the buttons.","test":["node","--test","--test-name-pattern","glance panel: a red suite","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Leave the box of failing tests out of the panel.","find":"if (tests.length > 0) {","replace":"if (tests.length < 0) {"},"status":"passed","evidence":"2026-12-03T18:04:19.514Z test 776 ms, changed run exit 1"},
  {"id":"panel-steps-shipped","task":"t4","claim":"Merge pending shows only when every checkpoint is done and the plan is not Shipped; a Shipped plan's panel holds c1 done and not merge pending, and open checkpoints show as open steps.","test":["node","--test","--test-name-pattern","glance panel: steps","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Show merge pending also for a Shipped plan.","find":"state !== 'Shipped'","replace":"true"},"status":"passed","evidence":"2026-12-03T18:14:28.590Z test 951 ms, changed run exit 1"},
  {"id":"panel-steps-empty","task":"t4","claim":"A panel without checkpoints and without a stop has no steps paragraph.","test":["node","--test","--test-name-pattern","glance panel: steps","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Write the steps paragraph also when it would be empty.","find":"if (steps.length > 0) parts.push(","replace":"parts.push("},"status":"passed","evidence":"2026-12-03T18:04:23.254Z test 955 ms, changed run exit 1"},
  {"id":"panel-fails-escape","task":"t4","claim":"The failing tests box escapes the name, error and where, and leaves out an empty part.","test":["node","--test","--test-name-pattern","glance panel: failing tests box","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Write the test name in the box without escaping it.","find":"<b>${escapeHtml(t.name)}</b>","replace":"<b>${t.name}</b>"},"status":"passed","evidence":"2026-12-03T18:04:24.148Z test 446 ms, changed run exit 1"},
  {"id":"panel-plan-closed","task":"t4","claim":"The plan text sits in a Show plan toggle that is closed by default.","test":["node","--test","--test-name-pattern","glance panel: show plan","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Give the Show plan details the open attribute.","find":"<details class=\"plan-text\" data-keep=\"plan\"><summary>","replace":"<details class=\"plan-text\" data-keep=\"plan\" open><summary>"},"status":"passed","evidence":"2026-12-03T18:04:25.025Z test 432 ms, changed run exit 1"},
  {"id":"panel-no-plan","task":"t4","claim":"A plan with no plan and no goal file keeps its from line and has no Show plan toggle.","test":["node","--test","--test-name-pattern","glance panel: no plan and no goal file","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Write the Show plan toggle also when there is no plan and no goal file.","find":"parts.push('<p class=\"from\">no plan and no goal file</p>');","replace":"parts.push('<p class=\"from\">no plan and no goal file</p><details class=\"plan-text\" data-keep=\"plan\"><summary>Show plan</summary></details>');"},"status":"passed","evidence":"2026-12-03T18:04:25.908Z test 440 ms, changed run exit 1"},
  {"id":"panel-full-log","task":"t4","claim":"The panel shows the stop log behind a Full log toggle when the plan has a stop and the log exists.","test":["node","--test","--test-name-pattern","glance panel: full log","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Leave the Full log toggle out even when the stop log exists.","find":"if (stopped && existsSync(logPath)) {","replace":"if (false && existsSync(logPath)) {"},"status":"passed","evidence":"2026-12-03T18:04:27.211Z test 852 ms, changed run exit 1"},
  {"id":"panel-full-log-stopped-id","task":"t4","claim":"A stopped question without a stop field also gets the Full log.","test":["node","--test","--test-name-pattern","glance panel: full log","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Show the Full log only for a question with a stop field.","find":"q.stop !== undefined || /^stopped","replace":"q.stop !== undefined && /^stopped"},"status":"passed","evidence":"2026-12-03T18:04:28.836Z test 870 ms, changed run exit 1"},
  {"id":"panel-full-log-cut","task":"t4","claim":"A cut log starts at a whole line after the line that says the start is cut.","test":["node","--test","--test-name-pattern","glance panel: full log","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Start a cut log at the cut itself instead of at its first line break.","find":"const whole = at >= 0 ? tail.slice(at + 1) : tail;","replace":"const whole = tail;"},"status":"passed","evidence":"2026-12-03T18:04:30.550Z test 842 ms, changed run exit 1"},
  {"id":"panel-script-keep","task":"t4","claim":"A refresh of the panel keeps the toggles the owner opened.","test":["node","--test","--test-name-pattern","glance script: a refresh keeps","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Open no toggle again after the panel body is replaced.","find":"restoreKeep(keep);","replace":"restoreKeep([]);"},"status":"passed","evidence":"2026-12-03T18:04:30.837Z test 142 ms, changed run exit 1"},
  {"id":"panel-script-answer","task":"t4","claim":"Follow advice in the panel posts the answer with the plan's repo and id.","test":["node","--test","--test-name-pattern","glance script: an answer from the panel","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Let the panel click listener handle only the close button again.","find":"else answerClick(e, true);","replace":"else if (false) answerClick(e, true);"},"status":"passed","evidence":"2026-12-03T18:04:31.154Z test 143 ms, changed run exit 1"},
  {"id":"panel-script-form","task":"t4","claim":"The panel form opens, cancels and sends its text with the plan's repo and id.","test":["node","--test","--test-name-pattern","glance script: the panel form","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Remove the submit listener on the panel.","find":"panel.addEventListener('submit', function (e) { answerSubmit(e, true); });","replace":"void 0;"},"status":"passed","evidence":"2026-12-03T18:04:31.455Z test 157 ms, changed run exit 1"},
  {"id":"panel-script-reload","task":"t4","claim":"After an ok reply from the panel the panel loads again.","test":["node","--test","--test-name-pattern","glance script: the panel form","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave out the load(true) after an ok reply from the panel.","find":"if (fromPanel === true) load(true);","replace":"if (fromPanel === true) void 0;"},"status":"passed","evidence":"2026-12-03T18:04:31.739Z test 139 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder chooses the one line that carries out each intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets each checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- **Summary text.** Does every summary and every cut text end on a whole word, except a first word longer than the limit? Does no summary of a red suite name a passed test? Is the advice for each kind exactly the line of t1?
- **Paths.** Are the `file:line` values relative to the work tree, with forward slashes, on Windows too?
- **Queue.** Does the queue still write the stop question with the pinned line? Does a stop log that cannot be written leave the question written?
- **Questions file.** Does `loadQuestions` accept a stop field only when it is valid, while old questions files still read, and do lead replies still refuse it?
- **Escaping.** Is all text from questions, tests and the log escaped before it reaches HTML?
- **Panel.** Does the panel still write nothing, with no forbidden word in its source? Is Show plan closed by default? Does a refresh keep the toggles the owner opened, and leave an open panel form alone? Does the Shipped case of `glance panel: steps` run through the `/plan` route and not assert a 404?
- **Pins.** Does every pinned text of an older plan still stand exactly once?
- **Look.** Do the card, the panel, `Board.dc.html` and `Components.dc.html` match each other, the prototype values in Read first, and the tokens of `DESIGN.md`? Is every chip its own element? Is anything secret-shaped in the diff?

Hand over: the plan file and git are the whole state.

**The owner's check.**

1. With `selfwind daemon` running, open the board. A plan stopped on a red suite after this ships shows a compact card: `#<n>`, the `suite red` badge, one line naming the failing test, the short advice and the two buttons.
2. Select the card. The panel shows the step chips, the failing test with its error and `file:line`, the numbers, the advice with the buttons, and `Full log`. The plan text opens only on `Show plan`, and stays open across the 10 s refresh.
3. The old questions of 0044 still show, with their text cut at a word.
4. After that, publish the changed `design/project/Board.dc.html` and `design/project/Components.dc.html` to the canvas, as `DESIGN.md` says.

**Left out on purpose:**

- `selfwind status` in the terminal keeps showing the question text. It shows the new summary through the question text itself.
- Questions written by `carry`, `ship`, `requeue` and the actions get no stop field. The board gives them a kind from their id or action.
- Removing the plan id from the cards is plan 0048's. This plan shows `#<number>` with the id in the tooltip.

## Replaced

- card-meta-number, replaced by 0048-short-plan-names-today-a-plan-id-is-the: numberOf gives #n without leading zeros, and the number stands at the start of the card's title line; the card shows no id.
