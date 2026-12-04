# The board follows the Board artboard: Board and Intake tabs

## Goal

The board page gets two tabs under its header, Board and Intake, laid out as the approved Board artboard (`design/project/Board.dc.html`, note `intakeRules` in `design/project/canvas.json`) shows them. Today every intake record, including started and failed ones, stands as a full-width card above the lanes, and each has a Dismiss button. After this change the page opens on Board, which shows only the repo row, the lanes, the selected plan and the seats. The Intake tab holds a count of the open and failed intakes, plus a yellow "waits for your yes" label when the current intake waits for the owner. Under it are two panels that stack on a phone. **Intake now** shows the oldest open intake. **Intake waiting** lists the other open intakes in order, then the failed ones, each with Retry and Remove. A started intake is no longer drawn at all. The chosen tab stays when the daemon pushes a new fragment, and + New goal opens its form without switching the tab. The open point is settled from the code. The daemon has no route that retries a failed intake (its actions are `list`, `new`, `yes` and `cancel`), so this plan adds `POST /intake/retry`, which runs the direction session again for a failed record. Nothing under `design/` changes.

## Read first

- `src/intake.ts`: `IntakeAction`, `Intake`, `boardIntake`, `direction`, `patchRecord`, `configOf`, `intakeDeps`, `background`.
- `src/boardserver.ts`: `IntakeRoute` and the loop that registers `POST /intake/<action>` behind `guarded(..., action !== 'list')`.
- `src/board.ts`: `pageHtml`, `boardHtml` (the fragment pushed into `main#board`: the hidden pill line, `div.tabs` with the repo row, problems, `div.lanes`, `section.seats`), `CSS`, and in `SCRIPT`: `showSection`, `intakeAct`, `viewOf`, `drawView`, `ideaParts`, `recordOf`, `drawIntakes`, `listIntakes`, the `newGoal` handler and the push handler.
- `test/board.test.ts`: `boardRig` (the fake DOM, `elements` map by id, `state.intake` replies, `intakePosts`), `intakeRec`, `drawList`, and the tests `board new goal`, `board intake script`, `board intake text`, `board intake idea breaks`, `board intake idea images`, `short names intake` and every `glance direction ...` test that reads `r.intakeList`.
- `test/intake.test.ts` (`scripted`, `rig`, `record`, `intake refuses`) and `test/boardserver.test.ts` (`INTAKE_ROUTES`, `server intake routes`, `server intake guard`, `server intake method`).
- What the code settles:
  - **Order.** The daemon runs intakes side by side and does not queue them. The board only shows them as a line: open records (`running`, `waiting`, `writing`) are sorted by `at`, oldest first. The first is Intake now and the rest are Intake waiting. This plan adds no queue in the daemon.
  - **"Waits for your yes".** In this code a bug's direction waits for the yes like a feature's does, because there is no skip path. So the label shows when the current record's `state` is `waiting`.
  - **Bug or feature.** An intake is a bug when its direction parses (`viewOf`) with `labels.bug === true`, or when its idea starts with `Bug:`. Otherwise it is a feature.
  - **The third button.** The artboard's button row reads `Yes, start it`, `Correct it`, `Cancel`, and the code already has those labels. The artboard is the source, so the labels stay as they are.
  - **Tab position.** The repo row is part of the pushed fragment. The artboard puts the view tabs directly under the header and the repo row under them, on both tabs.
- Pinned lines. Older criteria pin these texts. Each stays in its file exactly once, unchanged, except the one marked replaced:
  - `src/board.ts`:
    - `pre.textContent = plain(rec.direction);`
    - `{ id: rec.id, correction: area.value }`
    - `el('p', 'intake-idea', idea.text)`
    - `line-height: 1.25; white-space: pre-line; margin: 0; }`
    - `function drawIntakes(list) {`
    - `if (pk[pi] === o) delete pk[pi];`
    - `if (Array.isArray(view.evidence)) {`
    - `: el('code', '', parts[i]));`
    - `@media (max-width: 640px) {`
    - `images: images.length > 0 ? images : undefined,`
    - `padding: 2px 7px; white-space: nowrap; }`
    - **Replaced:** `rec.plans.map(shortName).join(', ')`, held by criterion `intake-started-number` of plan 0048. This plan replaces it because started intakes are no longer drawn.
  - `src/intake.ts`: every `find` of the criteria of plans 0035, 0040, 0050 and 0051 on this file. Among them:
    - `return readRaw(home).filter(isIntake);`
    - `'## On the board', '', ...BOARD_FIRST]`
    - `role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs`
    - `else if (next.state === 'started') d.log(`
    - `direction: JSON.stringify(got.direction), error: null`
    - `const again = await runSession(root, id, `
    - `const idea = withImages(typed, paths);`
  - `src/boardserver.ts`:
    - `intake(action, body)`
    - `guarded((body) => intake(action, body), action !== 'list')`
    - `for (const action of actions) {`

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The daemon retries a failed intake through POST /intake/retry","owns":["src/intake.ts","src/boardserver.ts","test/intake.test.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The board page gets the Board and Intake tabs, Intake now, Intake waiting and the failed rows","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html","plans/0048-short-plan-names-today-a-plan-id-is-the.md"],"waits":[],"why":""}
]
```

### t1

- `src/intake.ts`:
  - `IntakeAction` becomes `'list' | 'new' | 'yes' | 'cancel' | 'retry'`.
  - In `boardIntake`, a new branch for `action === 'retry'` takes the body `{ id }`, checked with `strings(body, ['id'])`. It refuses, writing nothing and starting no session, in these cases:
    - the body has no `id`, a non-string `id` or an unknown key: the reason `strings` gives
    - no record with that id: `no intake <id>`
    - the record's state is not `failed`: `the intake <id> has not failed`
    - the record's `plans` is not empty: `the intake <id> already started <plans joined by ', '>`
    - the record's repo is no longer in `readRepos(home)` (use `sameRepo`): `not a listed repo: <repo>`
    - `configOf(repo)` throws: its reason.
  - Otherwise it patches the record with `patchRecord` to:
    - `state: 'running'`
    - `direction: null`, `answer: null`, `choices: []`, `error: null`
    - `at: d.now()`, so that it joins the end of the line.
  - It then starts `background(d, rec.repo, rec.id, () => direction(home, rec.repo, rec.id, rec.idea, d))` and returns `{ ok: true, intake: <the patched record> }`.
  - The idea is reused as stored, with its `Image:` lines. No other branch changes, and no pinned line changes.
- `src/boardserver.ts`:
  - `IntakeRoute` gets `'retry'`.
  - The `actions` list gets `'retry'`, so `POST /intake/retry` sits behind the same guard as the other routes and refreshes the open pages like `cancel` does.
  - `src/cmd/daemon.ts` already passes any action through to `boardIntake`, so it does not change.
- Tests:
  - `intake retry: ...` in `test/intake.test.ts`:
    - The failed record has a `direction`, an `answer`, a non-empty `choices` and an idea that ends with an `Image: ` line. It is retried with an injected `start` and `now`.
    - The reply is at once `running`, with `error`, `direction` and `answer` null, `choices` `[]` and the new `at`. `intake.json` holds the same.
    - After `intakesIdle()`, exactly one direction session has run, and its prompt (`s.calls[0].prompt`) holds the stored idea with its `Image: ` line, unchanged. The record is then `waiting`.
  - `intake retry refuses: ...` in `test/intake.test.ts`: each of these is refused with its reason and leaves `intake.json` byte for byte unchanged, with no session started (`s.calls.length === 0`):
    - a `waiting` record
    - a `running` record
    - a failed record with a plan in `plans`
    - an unknown id
    - a body with an unknown key
    - a body with no `id`
    - a body whose `id` is a number
    - a failed record whose repo is not in `repos.json`: `not a listed repo`
    - a failed record whose repo has a broken `selfwind.config.json` (`{`): `config is not valid JSON`, as in `intake refuses`
  - `test/boardserver.test.ts`:
    - `INTAKE_ROUTES` becomes `['list', 'new', 'yes', 'cancel', 'retry']`, so `server intake guard` and `server intake method` also hold `/intake/retry` to the guard and the 405.
    - New `server intake retry: ...`: a post to `/intake/retry` from the board page reaches the handler as `['retry', body]` and refreshes the open pages.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html` (lines 20–165: header, `view-tabs`, repos, New goal panel, the Intake panels `Intake now` / `Intake waiting` / `intake-failed`), and the `intakeRules` note in `design/project/canvas.json`. The artboard is already approved and is the source. Read it, and do not change it or anything else under `design/`.

**`pageHtml`:**
- `div.wrap` gets `id="page"` and `data-view="board"`.
- Directly after `</header>` comes `<div class="views" role="tablist" aria-label="Views">` with two buttons:
  - `#tab-board`: "Board", `aria-pressed="true"`.
  - `#tab-intake`: "Intake", followed by `<span id="intake-count" class="tab-count">0</span>` and `<span id="intake-yes" class="tab-yes" hidden>waits for your yes</span>`.
- `section#intake` keeps only the New goal form. `#intake-list` leaves it.
- After `div.view` comes a new `<section id="intake-view" class="intake-view" aria-label="Intake" hidden>` with two panels:
  - `div.intake-now`: head "Intake now" with the note "one at a time", then `<div id="intake-now">`.
  - `div.intake-wait`: head "Intake waiting" with `<span id="intake-waiting-count">`, then `<div id="intake-list">` for the waiting rows, then `<div id="intake-failed">` for the failed rows.

**`CSS`** (one rule per string):
- The view tabs follow the artboard: Rubik 800, upper case, 15 px; a 3 px paper border, radius 10 px; paper ground with night text when pressed.
- The count is a mono pill. "waits for your yes" is a yellow mono chip.
- `.wrap[data-view="intake"] #board > :not(.tabs)` and `.wrap[data-view="intake"] #plan` are not displayed. On Intake, only the repo row of the fragment shows.
- `.intake-view` is a wrapping flex row.
- `.intake-now` is `flex: 999 1 520px` with a lilac 6 px shadow, so the panels stack on a phone without a new media rule. Do not add a second `@media (max-width: 640px) {`.
- `.intake-wait` is `flex: 1 1 300px` with the shade shadow.
- Rows are separated by a 2 px `#4A4580` top border.
- The failed chip is coral. The idea and the reason of a failed row each stay on one line, with `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`. The reason is coral.
- The bug chip is coral (`chip-bug`) and the feature chip is lilac.

**`SCRIPT`:**
- `showView(name)` does three things:
  - sets `data-view` on `#page`
  - sets `aria-pressed` on both tab buttons
  - sets `intakeView.hidden = name !== 'intake'`
- Clicks on `#tab-board` and `#tab-intake` call `showView`. The page starts on `'board'`.
- The push handler and `listIntakes` never call `showView`, so the tab stays.
- `newGoal` opens the form and does not change the view.
- `showSection` becomes `intakeSection.hidden = intakeForm.hidden;`, and `shownCount` goes.
- `drawIntakes(list)` keeps its first line and the `correcting`/`heldIntakes` hold.
- It splits `list` into three groups:
  - open records (`running`, `waiting`, `writing`), stably sorted by `at`
  - failed records, stably sorted by `at`
  - started records, which are dropped
- `#intake-count` gets `String(open.length + failed.length)`. `#intake-yes` shows only when `open[0]` exists and its `state === 'waiting'`.
- `#intake-now` holds `recordOf(open[0])`, or when there is none, a dashed `p.empty` reading "No intake runs. Add a goal to start one.".
- In `recordOf`, the `started` and `failed` branches and their Dismiss buttons go. The `running`, `waiting` and `writing` branches stay as they are.
- `#intake-waiting-count` gets `String(open.length - 1)` when there is a current intake, and `0` otherwise.
- `#intake-list` holds one `div.wait-row` with `data-intake` = id per waiting record, in order:
  - the position, `1` and up
  - a kind chip: `bug` when `viewOf(rec.direction)` has `labels.bug === true` or the idea's text starts with `Bug:`, else `feature`
  - the repo name (`nameOf`)
  - `cutIdea` of `ideaParts(rec.idea).text`
  - a Remove button that posts `{ id }` to `/intake/cancel`, with a `p.refused` for a refusal
- When there are no waiting records, `#intake-list` holds "Nothing waits. A new goal starts at once."
- `#intake-failed` holds one `div.failed-row` with `data-intake` = id per failed record:
  - a `failed` chip and the repo name
  - the idea text in `p.failed-idea`
  - `rec.error` in `p.failed-reason`
  - Retry, which calls `intakeAct('/intake/retry', { id: rec.id }, refused, null)`
  - Remove, which posts `{ id }` to `/intake/cancel`
  - a `p.refused` for a refusal
- Every node is built with `el` and `textContent`, never `innerHTML`.
- `shortName` may go if nothing uses it any more.

**Tests** in `test/board.test.ts`:
- The rig's `elements` map gets every new id (`page`, `tab-board`, `tab-intake`, `intake-count`, `intake-yes`, `intake-view`, `intake-now`, `intake-waiting-count`, `intake-failed`). Its returned object exposes them as `page`, `tabBoard`, `tabIntake`, `intakeCount`, `intakeYes`, `intakeView`, `intakeNow`, `intakeWaitingCount` and `intakeFailed`.
- Add a helper `drawEach(r, recs)` next to `drawList`. It draws each record alone through `drawList(r, [rec])` and returns the list of `r.intakeNow.kids[0]`, one per record, in order.
- Update these existing tests. Keep their names and their claims, except where the line says otherwise:
  - `board new goal`: `<div id="intake-list"></div>` is still on the page, but after `<section id="intake-view"`, and no longer before the first `</section>`. The form parts stay inside `section#intake`.
  - `board intake script`:
    - Each read of a single record (`r.intakeList.kids[0]`, lines 1080–1167) reads `r.intakeNow.kids[0]`.
    - Delete the block "a started intake names its plans" with its `Started #40, #41` line and its Dismiss click (lines 1123–1133).
    - The last block now asserts that with the form shut, `section#intake` stays hidden while a `writing` record shows in `#intake-now`. With an empty list, `#intake-now` holds only the empty line.
  - `board intake text`:
    - Walk `#intake-now`, `#intake-list` and `#intake-failed`. None of them has `innerHTML`, and neither does any node under them.
    - The hostile direction and `<u>e</u>` are in the current record, and `<s>f</s>` is in the failed row.
    - Drop the `Started <em>p</em>` assertion. Instead, no node holds `d4`.
    - The head checks read `r.intakeNow.kids[0]`.
  - `board intake idea breaks`: read `r.intakeNow.kids[0]`.
  - `board intake idea images`, and the `glance direction` tests `view` (both), `edges` (all three), `code`, `pills` (both) and the record part of `css: a record with a direction view ...`: read each record through `drawEach` instead of `r.intakeList.kids[i]`. Each assertion stays as it is.
- Delete the test `short names intake`.
- New tests:
  - `tabs board: ...`:
    - at start `#tab-board` is pressed, `#page` has `data-view` `board` and `#intake-view` is hidden
    - a click on Intake shows `#intake-view` and sets `data-view` to `intake`
    - a fragment push keeps `intake`
    - a click on + New goal opens the form and keeps `intake`
    - a click on Board goes back
  - `tabs count: ...`:
    - a list with one `running`, one `waiting`, one `failed` and one `started` record gives the count `3`
    - no node holds the started record's id
    - `#intake-yes` is hidden while the oldest open record runs and shows when the oldest open record is `waiting`
    - with an empty list, the count is `0` and `#intake-yes` is hidden. `#intake-now` reads "No intake runs. Add a goal to start one.", `#intake-waiting-count` reads `0` and `#intake-list` reads "Nothing waits. A new goal starts at once."
    - with only a `failed` record, `#intake-yes` is hidden
  - `tabs failed row: ...`:
    - a failed record draws one `div.failed-row` with the chip `failed`, the repo name, the idea and the reason
    - two failed records given newest first are drawn oldest first
    - Retry posts `{ id }` to `/intake/retry`, and Remove posts `{ id }` to `/intake/cancel`
    - a refused Retry shows its reason in the row's `p.refused`, and so does a refused Remove
    - no button anywhere reads Dismiss
  - `tabs line: ...`:
    - three open records given out of `at` order: the oldest is in `#intake-now`, and the other two are `div.wait-row`s numbered 1 and 2 in `at` order. `#intake-waiting-count` reads `2`.
    - a record with the idea `Bug: x` gets the chip `bug`
    - a record whose direction is JSON with `labels: { bug: true }` and an idea without `Bug:` gets the chip `bug`
    - a record with neither gets `feature`
    - Remove posts its id to `/intake/cancel`, and a refused Remove shows its reason in the row's `p.refused`

**Plan 0048:** add this line at the end of its `## Replaced` section:

`- intake-started-number, replaced by 0058-the-board-follows-the-board-artboard-a: A started intake leaves the Intake tab at once and is not drawn; its plans show by #number on their own cards in Ready.`

## Checkpoints

```json
[
  {"id":"c1","title":"Board and Intake tabs, with Retry for a failed intake","delivers":"The board opens on Board with the lanes under the header and no intake card above them. The Intake tab shows the count, Intake now, the waiting line and the failed intakes with Retry and Remove, and a retried intake runs its direction again.","use":["node","--test","--test-name-pattern","tabs |intake retry","test/board.test.ts","test/intake.test.ts","test/boardserver.test.ts"],"status":"done","commit":"e1ea77d6e9be84181aa8f5c560139539f37a28a2","evidence":"2026-12-04T09:48:49.972Z: 7 of 7 criteria proved. Tokens 11265587, wall clock 1064 s, human touches 0. Levels: t1 haiku/low, t2 sonnet/medium, reviewer sonnet/high."}
]
```

## How it runs

There is one checkpoint with two tasks that run side by side.
- t1 adds the `retry` action in `src/intake.ts` and the `POST /intake/retry` route in `src/boardserver.ts`. The daemon in `src/cmd/daemon.ts` already passes any action through, so it does not change.
- t2 changes only the page in `src/board.ts` and its tests. Its tests answer `/intake/retry` through the rig's fake fetch, so it does not wait for t1.

The checkpoint's `use` runs the `tabs ` tests of the page together with the `intake retry` tests of the daemon and of the server route, so it exercises both tasks.

Nothing is stored differently. `intake.json` keeps its records, and the page decides what to show. A started record stays in the file as before but is not drawn. No human action is needed.

## The proof

```json
[
  {"id":"intake-retry-runs","task":"t1","claim":"A retry of a failed intake turns it running with no error and a new at, and one direction session then turns it waiting.","test":["node","--test","--test-name-pattern","intake retry:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Start no direction session for a retried record.","find":"background(d, listed.path, next.id, () => direction(home, listed.path, next.id, next.idea, d));","replace":"void next;"},"status":"passed","evidence":"2026-12-04T09:48:12.348Z test 208 ms, changed run exit 1"},
  {"id":"intake-retry-refuses","task":"t1","claim":"A retry of a record that has not failed, or that already started plans, is refused and leaves intake.json unchanged.","test":["node","--test","--test-name-pattern","intake retry refuses:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Drop the check that the record's state is failed.","find":"if (rec.state !== 'failed')","replace":"if (false)"},"status":"passed","evidence":"2026-12-04T09:48:12.706Z test 178 ms, changed run exit 1"},
  {"id":"server-intake-retry","task":"t1","claim":"POST /intake/retry from the board page reaches the intake handler with the action retry.","test":["node","--test","--test-name-pattern","server intake retry:","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave retry out of the list of intake actions.","find":"const actions: IntakeRoute[] = ['list', 'new', 'yes', 'cancel', 'retry'];","replace":"const actions: IntakeRoute[] = ['list', 'new', 'yes', 'cancel'];"},"status":"passed","evidence":"2026-12-04T09:48:13.078Z test 212 ms, changed run exit 1"},
  {"id":"tabs-board","task":"t2","claim":"The page opens on the Board tab with the intake view hidden, and the chosen tab stays through a fragment push and a click on New goal.","test":["node","--test","--test-name-pattern","tabs board:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Start the script on the Intake tab instead of Board.","find":"showView('board');\",","replace":"showView('intake');\","},"status":"passed","evidence":"2026-12-04T09:48:13.396Z test 154 ms, changed run exit 1"},
  {"id":"tabs-count","task":"t2","claim":"The Intake tab counts the open and failed intakes but not the started ones, and shows waits for your yes only when the current intake waits.","test":["node","--test","--test-name-pattern","tabs count:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Count the started records in the Intake tab number too.","find":"intakeCount.textContent = String(open.length + failed.length);","replace":"intakeCount.textContent = String(list.length);"},"status":"passed","evidence":"2026-12-04T09:48:13.711Z test 157 ms, changed run exit 1"},
  {"id":"tabs-failed-row","task":"t2","claim":"A failed intake stands as one row whose Retry posts its id to /intake/retry.","test":["node","--test","--test-name-pattern","tabs failed row:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post Retry to /intake/cancel instead of /intake/retry.","find":"intakeAct('/intake/retry', { id: rec.id }, refused, null);","replace":"intakeAct('/intake/cancel', { id: rec.id }, refused, null);"},"status":"passed","evidence":"2026-12-04T09:48:14.034Z test 165 ms, changed run exit 1"},
  {"id":"tabs-line","task":"t2","claim":"Intake now shows the oldest open intake, and Intake waiting lists the others numbered in at order.","test":["node","--test","--test-name-pattern","tabs line:","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Take the newest open record instead of the oldest as Intake now.","find":"open.sort(byAt);","replace":"open.sort(function (a, b) { return b.at - a.at; });"},"status":"passed","evidence":"2026-12-04T09:48:14.355Z test 163 ms, changed run exit 1"}
]
```

## Review and hand over

- Does the page open on Board with nothing of the intakes in `.view`, and does a fragment push keep the Intake tab?
- Does + New goal open the form without changing the tab, and does `section#intake` hide when the form closes?
- Does the Intake tab show only the repo row of the fragment, with lanes, seats, problems and `#plan` hidden?
- Do the panels stack on a narrow screen through `flex-wrap`, with `@media (max-width: 640px) {` still in `src/board.ts` exactly once?
- Is a started record drawn nowhere, and is there no Dismiss button left?
- Does a failed row keep the idea and the reason on one line each, and does Retry post to `/intake/retry`?
- Does `POST /intake/retry` refuse a record that is not failed, that already has plans, whose repo is no longer listed or whose config is broken, without writing the file?
- Is `retry` in `INTAKE_ROUTES`, so the guard and the 405 tests cover it?
- Do the updated `board intake ...` and `glance direction ...` tests keep their names and their claims?
- Is every pinned line still there exactly once, and is the Replaced line in plan 0048 in the same commit as the removed started line?
- Is nothing under `design/` changed?
- Is every intake node built with `el` and `textContent`, never `innerHTML`?
- Does `npm test` pass?
