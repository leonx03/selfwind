# Plan 0049: reply on a ticket from the board

## Goal

The owner wants to add information to a goal or a plan after it was written, the way you reply on a ticket. Today the only way in is to answer an open question, so nothing can be added to a goal in Ready. The owner decided this on 2026-12-03:

- The selected plan panel has a Reply box (a textarea and a Send button) for every card in every lane.
- A reply is kept next to the goal in `plans/<id>.replies.json`, each with its text and time. The panel lists the replies, newest last.
- What a reply does depends on where the plan is:
  - A goal with no plan yet is planned with its replies read as part of the goal.
  - A plan in Ready whose build has not begun is planned again with its replies.
  - A plan being built gets its unread replies at its next checkpoint, through the lead, the same way an answer reaches the lead today.
  - A reply on a Needs answer card never answers the question.
- A reply goes through the same guard as an answer (origin, token, JSON) on its own route `POST /reply`, and wakes the daemon.
- A reply counts as one human touch in the ledger, as an answer does.

The two open points, settled here:

- **A reply during a build does not restart the running checkpoint.** `runPlan` (`src/run.ts`) already takes an answer at the start of a checkpoint, before any build, through `replan`. Unread replies use that same spot.
  - They reach the lead at the start of the next open checkpoint of this run. If the plan stops and is carried again later, they reach the lead at the start of the first open checkpoint then.
  - A reply that arrives while the last checkpoint runs reaches no lead. The panel and `selfwind status` show it as not read.
- **`selfwind status` shows replies at the end of the plan's line**, for example `Ready        0049-x (no plan yet) · 2 replies, 1 not read yet`. A plan with no replies shows nothing extra.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0049-reply-on-a-ticket-from-the-board-the`.

**Code rules for every task**

- TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
- Tests use `node:test` and `node:assert/strict`.
  - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it.
  - A test file imports nothing from another test file.
- Each test of a criterion, and each test a checkpoint's `use` runs, has a name that starts with the pattern of its command. Every pattern of this plan starts with `ticket reply`. No other test name in that file contains that pattern.
- No secret-shaped literal anywhere, tests included. Everything is in English.

**Work rules for every task**

- Cap every test run at 300 s. Run your own test files in full before you reply; the driver runs the whole suite.
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon` yourself. Tests that start the CLI or the daemon in a temp home and a temp repo, as the existing tests do, are fine. A test that starts `selfwind queue` sets PATH so that no `claude` can be found, as `ticket reply carry entry` does.
- Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
- A test that exists does not change, except where a task says so. New tests go at the end of their file.

**Plans ahead in the queue.** Plans 0044 (attach a repo), 0047 (question cards and the panel) and 0048 (short plan names) are ahead of this one. They change `src/board.ts`, `src/boardplan.ts`, `src/boardserver.ts`, `src/cmd/daemon.ts` and `src/cmd/start.ts`. Read each file as it stands when you build and add to it; this plan describes only what it adds. What 0047 does, when it has shipped:

- It puts question forms into `#plan-body`.
- Its `load(force)` skips the 10 s refresh while a form in `#plan-body` is open.
- It adds a `submit` listener on the `#plan` aside.
- It puts the plan text behind a `Show plan` toggle (`<details class="plan-text" data-keep="plan">`).

**Pinned lines.** `plans record` in `test/plans-record.test.ts` checks that each pinned text still stands exactly once in its file. Every pinned text stays exactly once, and no new code writes one of them a second time. This plan replaces no criterion. The pinned texts next to the changes:

- `src/run.ts`:
  - `if (opts.answered !== undefined && !answerUsed) {` and `for (const t of tasks) addNote(t.id,` (0005). The new loop for reply notes must not start with that second text: name its variable `task`, not `t`.
  - `const cp = plan.checkpoints.find((c) => c.status === 'open');`
  - `const leads = modelsOf(config, 'lead');`
  - `const [model, effort] = leads[picked.level];`
- `src/replan.ts`: `${fence(notes)}` and `if (answered !== undefined) parts.push(`.
- `src/brief.ts`: `fence(goal)`.
- `src/cmd/start.ts`:
  - `log: d.log });` (0016). It ends the `reviewPlan` call; no new call may end that way.
  - `if (!buildBegun(root, planId)) await reviewPlan(` and `if (!buildBegun(root, planId)) await`. No new line may hold `if (!buildBegun(root, planId)) await`.
  - `keepGoal(root, planId);`
  - `const errors = checkNewPlan(got.text);`
  - `errors.push(...bugGoalErrors(goal, got.text));`
  - `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`
  - `if (openQuestions(readQuestions(root, planId)).length > 0) return parkedState(root, planId, d.log);`
  - `if (opts.config === undefined) d.config = readCfg(root);`
  - `for (let level = from.level; level < tries; level++) {`
  - `deadlineMs: d.config.deadlines.plan });`
  - `role: 'planner'`
  - The pins of 0009 around `answered` and `parks`.
- `src/requeue.ts`: `    git(root, ['rm', '-q', '--', planRel]);` and `  if (reverts(root, r.plan) >= 2) {`.
- `src/boardserver.ts`:
  - `          changed();` (ten spaces). Reuse `guarded`; do not write a second `changed();` at that depth.
  - `|| !timingSafeEqual(given, want)`
  - `if (!allowedHost(req.headers.host))`
  - `guarded((body) => intake(action, body), action !== 'list')`
  - `for (const action of actions) {`
  - `send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);`
- `src/cmd/daemon.ts`:
  - `answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })`
  - `, intake: intakes.handle,`
  - `, plan: async (repo, id) => planPanel(home, repo, id) });`
  - `watched: () => boardDirs(home)`
- `src/cmd/status.ts`: `${p.id}${mark}${note}`.
- `src/board.ts`:
  - `planClose.hidden = true;`
  - `'X-Selfwind-Token': token`. The reply post goes through `postJson` and does not write the header again.
  - `#plan-body { display: flex; flex-direction: column; gap: 12px; }`
  - `if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {`
  - `<label class="hint" for="intake-idea">`
- `src/boardplan.ts`: `<dd data-num="touches">${s.touches}</dd>`, `para.push(line.trim());`, `const listed = repos.find((r) => sameRepo(r.path, repo));` and `import { branchName, gitAsync } from './tree.ts';`. The test `plan panel numbers` forbids the words `writeFileSync|appendFileSync|mkdirSync|renameSync|unlinkSync|rmSync|knock|endpoint` in the source of `src/boardplan.ts`, comments included.

**What exists**, read on 2026-12-03 with main at 0364a74:

- **Answers on disk (`src/align.ts`).**
  - `questionsFile(id)` is `plans/<id>.questions.json`. `readQuestions` returns `[]` without a file and throws `cannot read <rel>: …` on a bad one.
  - `writeQuestions` writes a tmp file and renames it.
  - `markUsed` sets `used_at` on answers.
- **`answer()` in `src/cmd/answer.ts`** appends the ledger line `{ kind: 'touch', at, plan, what }` through `append(ledgerFile(root), …)`.
- **`boardAnswer(home, body, wake, now?)` in `src/boardanswer.ts`** checks the exact shape, `PLAN_ID`, and the repo list (`readRepos`, `sameRepo`, using the listed path as root). It returns `BoardReply = { ok: true; said; steps } | { ok: false; reason }`.
- **`src/boardserver.ts`.** `guarded(handle, refresh)` holds the guard. `opts.answer` gives `POST /answer`.
- **`src/cmd/daemon.ts`** starts the board with `answer`, `intake` and `plan` in one `startBoard({...})` call.
- **`src/cmd/start.ts`.**
  - `align(root, planId, d, ledger, from)` reads the goal file and the answers, then builds `leadBrief(goal, answers)`.
  - On a plan it calls `accept`. `accept` writes the plan, `keepGoal` (a copy at `.selfwind/goals/<id>.txt`), removes the goal file, and commits the plan, the questions file and the priority file.
  - `carry` works through these steps in order:
    1. Return parked when there is an open question.
    2. Run `align` when `plans/<id>.md` is missing.
    3. `askPlanActions`.
    4. `reviewPlan` unless `buildBegun`.
    5. `runPlan` with the last unused park answer.
  - Without `d.seats`, the seats come from `~/.selfwind/seats.json`, or one `default` seat when that file is missing. Without `d.start`, a session runs `claude` from PATH.
- **`src/cmd/queue.ts`.** `selfwind queue --one` carries the first Ready or Building plan of the repo in the working directory through `carry`, prints each logged line, and writes a `stopped` question when the plan stops. `test/queue.test.ts` already starts this command in a temp home and a temp repo (`the queue command exits 1 and counts a plan that stopped`).
- **`src/status.ts`.** A plan is `Building` when the branch `selfwind/<id>` exists, and not shipped or parked.
- **`src/requeue.ts`.** The private `originalGoal(root, planId, planText)` returns the kept goal, else the `## Goal` section of the plan, else a fixed line.
- **`src/run.ts`.**
  - At the start of each open checkpoint, when `opts.answered` is set and not used, it logs `<cp> re-plan answer` and calls `replan(st, cp, opts.answered)`.
  - On `'restart'` it continues. Otherwise every task gets the note `the owner answered: …`.
  - `replan` passes `answered` to `replanBrief`.
- **The board page (`src/board.ts`).**
  - The `#plan` aside holds `#plan-close` and `#plan-body`.
  - `select(card)` sets `pick` and calls `load()`. `closePanel()` clears it.
  - `postJson(path, body)` posts with the token header. `said` is the status line.
  - `boardRig()` in `test/board.test.ts` runs `SCRIPT` in a VM with fake elements from `getElementById`; an unknown id gives `null`.
- **The plan panel (`src/boardplan.ts`).** A plan with neither `plans/<id>.md` nor a goal file, such as one known only by its questions file, gets `<p class="from">no plan and no goal file</p>` and the body ends there.
- **`selfwind status` (`src/cmd/status.ts`)** prints `${p.state.padEnd(12)} ${p.id}${mark}${note}` for each plan.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Replies on disk, the guarded POST /reply route, and the replies in selfwind status","owns":["src/replies.ts","test/replies.test.ts","src/boardreply.ts","test/boardreply.test.ts","src/boardserver.ts","test/boardserver.test.ts","src/cmd/status.ts","test/status.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The Reply box and the list of replies in the selected plan panel, wired into the daemon","owns":["src/board.ts","test/board.test.ts","src/boardplan.ts","test/boardplan.test.ts","src/cmd/daemon.ts","test/daemon-cmd.test.ts","design/project/Board.dc.html","design/project/Components.dc.html"],"waits":["t1"],"why":"It imports readReplies and boardReply from the files of t1, and its entry test posts to the POST /reply route that t1 adds."},
  {"id":"t3","checkpoint":"c2","title":"A goal is planned with its replies, and a Ready plan whose build has not begun is planned again when it has unread replies","owns":["src/cmd/start.ts","src/brief.ts","src/requeue.ts","test/start.test.ts","test/brief.test.ts","test/queue.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c2","title":"A plan being built gets its unread replies at the start of the next checkpoint, through the lead","owns":["src/run.ts","src/replan.ts","test/run.test.ts","test/replan.test.ts"],"waits":[],"why":""}
]
```

### t1

**`src/replies.ts`** (new):

- `export interface Reply { text: string; at: number; used_at?: number }`
- `export function repliesFile(planId: string): string` returns `plans/<id>.replies.json`. It throws `invalid plan id: <id>` for an id that does not match `^[a-z0-9][a-z0-9.-]*$`.
- `export function loadReplies(text: string | null): { replies: Reply[]; errors: string[] }`
  - `null` gives no replies and no errors.
  - Otherwise the text must be a JSON array of objects with exactly `text` (a non-blank string), `at` (a finite number of 0 or more) and an optional `used_at` (the same kind of number).
  - Any error gives `replies: []` and the errors, as `loadQuestions` does.
- `export function readReplies(root: string, planId: string): Reply[]`. It returns `[]` without a file, and throws `cannot read <rel>: <errors joined by '; '>` on a bad file.
- `export function writeReplies(root: string, planId: string, replies: Reply[]): void`. It makes `plans/` when needed, writes a tmp file next to the target, and renames it, as `writeQuestions` does. JSON is indented by 2 and ends with a line break.
- `export function addReply(root: string, planId: string, text: string, now: number): Reply[]`
  - It trims the text and throws `a reply needs a text` when nothing is left.
  - It reads the list, appends `{ text, at: now }` at the end, writes the list and returns it.
  - It appends the ledger line `{ kind: 'touch', at: now, plan: planId, what: 'reply' }`.
- `export function unusedReplies(replies: Reply[]): Reply[]` returns the replies without `used_at`, in file order.
- `export function markRepliesUsed(replies: Reply[], count: number, now: number): Reply[]` returns a copy. In it, each reply among the first `count` that has no `used_at` gets `used_at: now`. The input does not change.
- `export function repliesNote(replies: Reply[]): string`
  - `''` for none.
  - `1 reply` or `<n> replies`, followed by `, <m> not read yet` when `m` unused replies exist.

**`src/boardreply.ts`** (new): `export async function boardReply(home: string, body: unknown, wake: () => void, now?: () => number): Promise<BoardReply>`, with `BoardReply` imported as a type from `./boardanswer.ts`.

- **Shape.** Exactly the keys `repo`, `plan` and `text`, all strings, else the reason `the request names repo, plan and text`.
- **Checks.**
  - The `PLAN_ID` check gives `invalid plan id: <plan>`.
  - The repo list is read as in `boardAnswer`: `cannot read the repo list: …`, `not on the repo list: <repo>`. The root is the listed path.
- **The plan.** `statusOfAsync(root)` must hold the plan, else `not on the board: <plan>`. A `Shipped` plan gives `<plan> has shipped: a reply reaches no lead`.
- **Keep it.** `addReply(root, plan, text, now())`. Its throw becomes the reason, so a blank text gives `a reply needs a text`. Then `wake()` once.
- **Reply.** `{ ok: true, said, steps: [] }`, where `said` is `replied on <plan>; ` plus:
  - Needs answer: `the open question still waits for its answer`.
  - Building: `the lead gets it at the next checkpoint`.
  - Ready with `plans/<plan>.md`: `the lead plans it again with your reply`.
  - Ready without it: `the lead reads it when it plans the goal`.
- **No questions.** It never reads or writes the questions file.

**`src/boardserver.ts`:**

- Add `reply?: (body: unknown) => Promise<AnswerReply>` to `BoardOptions`.
- After the answer route, add `const reply = opts.reply;` and `if (reply) routes.set('POST /reply', guarded(reply, true));`.

**`src/cmd/status.ts`:**

- For each plan, `said` is `''` when `repliesNote(readReplies(root, p.id))` is empty, else ` · <note>`.
- A throw gives ` · replies do not read: <message>`.
- The line becomes `` `${p.state.padEnd(12)} ${p.id}${mark}${note}${said}` ``.

**Tests:**

- `test/replies.test.ts`:
  - `ticket reply kept: a reply is kept trimmed with its time, newest last, as one human touch, and a blank one is refused`. Two `addReply` calls in a temp root give the file in that order with the trimmed texts and times. The ledger holds two `touch` lines with `what: 'reply'`. `'   '` throws `a reply needs a text` and changes neither the file nor the ledger.
  - `ticket reply used: only the first count of replies is marked, the input stays, and the note counts what is not read`. Among other cases, `repliesNote` gives `2 replies, 1 not read yet`, `1 reply` and `''`.
  - `ticket reply file: the file name, the rules of a replies file, reading and writing`:
    - `repliesFile('0001-a')` is `plans/0001-a.replies.json`. `repliesFile('Bad')` and `repliesFile('../x')` throw `invalid plan id: Bad` and `invalid plan id: ../x`.
    - `loadReplies(null)` gives no replies and no errors. A valid list with and without `used_at` loads as it stands.
    - Each of these gives `replies: []` and at least one error: text that is not JSON; a JSON object instead of a list; a blank `text`; a missing `at`; a negative `at`; a string `at`; a negative `used_at`; a string `used_at`; an extra key.
    - `readReplies` in a root without the file gives `[]`. On a file with an extra key it throws a message that starts with `cannot read plans/0001-a.replies.json: `.
    - `writeReplies` in a root without `plans/` makes it. The file text equals `JSON.stringify(list, null, 2) + '\n'`, and after the write `plans/` holds no file but the replies file.
- `test/boardreply.test.ts`, with a temp home, the repo on the list, and plan files written by the test:
  - `ticket reply board: a reply on a Ready goal is kept and wakes the daemon once, the status line says what happens next in each lane, and a reply on a Needs answer plan leaves its question open`. The repo is a git repo.
    - A goal file only: `said` is `replied on <id>; the lead reads it when it plans the goal`. The reply is in the file and `wake` ran once.
    - A committed `plans/<id>.md` with no branch: `said` is `replied on <id>; the lead plans it again with your reply`.
    - The same plan with the branch `selfwind/<id>`: `said` is `replied on <id>; the lead gets it at the next checkpoint`.
    - A plan with an open question: `said` is `replied on <id>; the open question still waits for its answer`, and the questions file is the same bytes before and after.
  - `ticket reply refused: a wrong shape, a bad id, an unreadable repo list, an unlisted repo, an unknown plan, a blank text and a Shipped plan are refused, nothing is written and nothing wakes`. Each case checks `ok: false` and its reason:
    - an extra key, or a `text` that is a number: `the request names repo, plan and text`;
    - the plan `Bad`: `invalid plan id: Bad`;
    - a repo list file that is not JSON: a reason that starts with `cannot read the repo list: `;
    - a repo not on the list: `not on the repo list: <repo>`;
    - an id the board does not hold: `not on the board: <id>`;
    - the text `'  '`: `a reply needs a text`;
    - a git repo whose plan has every checkpoint done with a commit of HEAD: `<id> has shipped: a reply reaches no lead`.

    No case writes a replies file or a ledger line, or calls `wake`.
- `test/boardserver.test.ts`: `ticket reply route: POST /reply runs the reply handler behind the guard of the board page`, built like the existing answer route tests.
  - With the page token, the origin and JSON, the handler gets the body and the reply is 200.
  - Without the token it is 403 and the handler is not called.
  - `GET /reply` is 405.
- `test/status.test.ts`: `ticket reply status: a plan with replies ends its line with the count and the replies not read yet, and a broken replies file says so`.
  - A goal with two replies, one with `used_at`, prints `… · 2 replies, 1 not read yet`.
  - A plan without replies prints its line as before.
  - A plan whose replies file is not JSON prints its line ending with ` · replies do not read: cannot read plans/<id>.replies.json: …`, and the command still lists the other plans.

### t2

Read first: `DESIGN.md`, `design/project/Board.dc.html`, `design/project/Components.dc.html`.

**`src/boardplan.ts` `planPanel`:**

- **Placement.** The replies come last in a 200 body: after the `<div class="md">`, or after 0047's `Show plan` toggle when that is there. They also come after the `from` line in the `no plan and no goal file` case.
- **With replies.** Read them with `readReplies(root, id)` and write `<section class="replies" aria-label="Replies"><h3 class="replies-title">Replies</h3><ol class="reply-list">…</ol></section>`. Each reply, in file order, is `<li class="reply-item" data-read="yes|no"><p class="reply-meta"><time> · <state></p><p class="reply-text"><escaped text></p></li>`.
  - `<time>` is `YYYY-MM-DD HH:MM UTC` from `at`.
  - `<state>` is `read by the lead` when `used_at` is set, else `waiting for the lead`.
- **No replies** give no section.
- **A file that does not read** gives `<p class="none">The replies do not read: <escaped message></p>`.

**`src/board.ts`:**

- **The page.** In the `#plan` aside, after `#plan-body`, add `<form id="reply-form" class="reply-box" hidden>`, holding:
  - `<label class="hint" for="reply-text">Add to this goal or plan, like a reply on a ticket.</label>`;
  - `<textarea id="reply-text" name="text" rows="3"></textarea>`;
  - `<button type="submit" class="send">Send</button>`;
  - `<p class="refused" role="alert" hidden></p>`.

  The form sits outside `#plan-body`, so the 10 s refresh never wipes it, and 0047's open-form check in `#plan-body` never sees it.
- **`SCRIPT`.**
  - `select(card)` shows the form, empties the textarea and hides its refused line.
  - `closePanel()` hides the form and empties it. `planClose.hidden = true;` stays once.
  - A `submit` listener on the form itself:
    1. Call `e.preventDefault()` and `e.stopPropagation()`, so 0047's panel `submit` listener never sees it.
    2. Return when `pick` is `null`. Otherwise keep `asked = pick`, disable Send, and call `postJson('/reply', { repo: asked.repo, plan: asked.id, text: <textarea value> })`.
    3. **Ok:** `said` shows `reply.said`, the textarea empties, and Send is enabled again. When `pick === asked`, call `load(true)`.
    4. **Refused:** the refused line shows `reply.reason` as text, and Send is enabled again.
    5. **Network error:** the refused line shows `The board cannot reach the daemon.`, and Send is enabled again.
- **CSS**, from the tokens of `DESIGN.md`:
  - `.reply-box` is a column with gap 8px, a 3px paper top border and padding-top 12px.
  - `.replies-title` is Rubik 800, 15px, upper case, 0.06em, margin 0.
  - `.reply-list` has no list style, no margin or padding, and is a column with gap 8px.
  - `.reply-item` has a 3px paper border, radius 10px and padding 10px. `.reply-item[data-read="no"]` has a dashed border.
  - `.reply-meta` is mono, 11px, dim, margin 0.
  - `.reply-text` has `white-space: pre-wrap`, 14px, margin `4px 0 0`.
- **Artboards.**
  - `Board.dc.html`'s Selected plan panel ends with a Replies list and a Reply box:
    - the list has one read reply and one waiting reply (dashed), wrapped in an element with `data-part="replies"`;
    - the box has a textarea and the yellow `Send` button, in an element with `data-part="reply-box"`.
  - `Components.dc.html` gets the reply item, read and waiting, next to the cards: two elements with `class="reply-item"`, one with `data-read="yes"` and one with `data-read="no"`.

**`src/cmd/daemon.ts`:** in the `startBoard({...})` call, between `intake: intakes.handle,` and ` plan:`, add `reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }),`.

**Tests:**

- `boardRig()` in `test/board.test.ts` grows the elements the new script needs: `reply-form` with its `querySelector` for `.refused`, `reply-text`, and the form's `submit` handler. A fake submit event records whether `preventDefault` and `stopPropagation` were called. The existing tests still pass unchanged.
- `test/boardplan.test.ts`: `ticket reply panel: the replies stand last, oldest first, with their time, state and read mark, escaped, also after the from line of a plan with no plan and no goal file, and none means no section`.
  - Two replies: `at = Date.UTC(2026, 11, 3, 10, 0)` with `used_at`, then `<b>x</b> & y` without it.
  - The body has `2026-12-03 10:00 UTC · read by the lead` before `waiting for the lead`, and `&lt;b&gt;x&lt;/b&gt; &amp; y`, but no `<b>x</b>`.
  - The first `class="reply-item"` has `data-read="yes"`, the second `data-read="no"`.
  - The `class="replies"` section stands after the `<div class="md">`, and the body ends with it.
  - A plan known only by its questions file and its replies file has `no plan and no goal file`, and the `class="replies"` section stands after it.
  - A plan without a replies file has no `class="replies"`.
  - A broken file shows `The replies do not read:`.
- `test/board.test.ts`:
  - `ticket reply box: selecting a card shows the box, Send posts repo, plan and text to /reply with the token and stops the event, an ok reply empties the box and reloads the panel, a refusal shows its reason, a network failure says the daemon cannot be reached, a submit with no card posts nothing, and closing hides the box`.
    - After a submit with a card selected, the fake event saw both `preventDefault` and `stopPropagation`.
    - A fetch that rejects puts `The board cannot reach the daemon.` in the refused line, and Send is enabled again.
    - After `closePanel()`, a submit calls no fetch.
  - `ticket reply design: the Selected plan panel of the artboard has the replies list and the Reply box, and the Components artboard has the reply item read and waiting`.
    - `Board.dc.html` holds `data-part="replies"`, and a `data-part="reply-box"` element that holds a `<textarea` and `Send`.
    - `Components.dc.html` holds a `class="reply-item"` element with `data-read="yes"` and one with `data-read="no"`.
- `test/daemon-cmd.test.ts`: `ticket reply entry: through the real daemon, a reply posted as the board page posts it is kept in the replies file and listed in the panel, and a post without the token is refused`, with `{ timeout: 120000 }`, built like `board plan entry`. The token is taken from the page like `board answer entry` does.
  - **Setup.** The repo holds `plans/0001-a.goal.txt` and is listed with branch `other`.
  - **Refused.** A post without the token is 403 and writes no file.
  - **Kept.** A post with the token gives 200 and `ok: true`. `plans/0001-a.replies.json` holds the text, and `/plan?repo=…&id=0001-a` holds it in `class="replies"`.

### t3

**`src/brief.ts`:** `leadBrief(goal, answers = [], replies: { text: string; at: number }[] = [])`.

- With replies, a `## Replies` section stands after `## Goal` and before `## Answers`. It holds this line:

  `The owner added these replies after the goal was written, oldest first. They are part of the goal; where a reply and the goal differ, the reply wins.`

  Then the fence of `JSON.stringify(replies.map((r) => ({ at: new Date(r.at).toISOString(), text: r.text })), null, 2)`.
- Without replies the brief is what it was.

**`src/requeue.ts`:** `originalGoal` becomes exported, unchanged otherwise.

**`src/cmd/start.ts`:**

- **`align`.** It reads `const replies = readReplies(root, planId)` and passes them to `leadBrief`. Every reply is passed, read ones too: they are part of the goal.
- **On accept.** When the reply is a plan that passes, it marks the replies:
  1. Write `markRepliesUsed(readReplies(root, planId), replies.length, d.now())`, reading the file again.
  2. Add `repliesFile(planId)` to the paths that `accept` commits when the file exists.
- **`carry`, after the parked check, before the align.**
  - One `if` line tests all four of these, and writes its build check as `!buildBegun(root, planId) &&`:
    - `plans/<id>.md` exists;
    - the goal file does not;
    - `!buildBegun(root, planId)`;
    - `unusedReplies(readReplies(root, planId)).length > 0`.
  - When it holds, write the goal file again with `` `${originalGoal(root, planId, <plan text>)}\n` `` and log `replan <id>: replies`.
  - The align runs when `plans/<id>.md` is missing, or when the goal file exists and the build has not begun. `accept` then overwrites the plan, keeps the goal, removes the goal file and commits.
  - When that align parks on questions, the plan and the goal file stay. The carry after the answer plans again.
- **What stays.** A Needs answer plan is still returned parked before any of this, so a reply never unparks a plan. A plan whose build has begun is never planned again here.

**Tests**, built like the existing carry tests in `test/start.test.ts` with a fake `start`:

- `test/brief.test.ts`: `ticket reply brief: the replies stand after the goal inside a fence with their sentence, oldest first, and without replies the brief is unchanged`.
  - The brief holds the exact sentence of the `## Replies` section, after `## Goal` and before `## Answers`.
  - A reply holding a fence line stays inside its fence.
  - Without replies, the brief equals `leadBrief(goal, answers)` as it was.
- `test/start.test.ts`:
  - `ticket reply goal: a goal is planned with all its replies, read ones too, and the accepted plan commits the replies marked read`.
    - The goal has two replies: the first with `used_at`, the second without it.
    - The first lead prompt holds both reply texts.
    - The commit `selfwind: plan <id>` holds `plans/<id>.replies.json` with `used_at` set on both, and the first keeps its old `used_at`.
  - `ticket reply ready: a Ready plan whose build has not begun is planned again from its kept goal and its unread replies`.
    - The fixture plan is committed, `.selfwind/goals/<id>.txt` holds the goal, and one reply is unread.
    - The planner prompt holds the kept goal and the reply. The new plan is committed, the goal file is gone, and the reply has `used_at`.
    - Without a kept goal, the planner prompt holds the `## Goal` section of the plan.
  - `ticket reply built: a plan whose build has begun is not planned again, and its goal file is not written`. The branch `selfwind/<id>` exists. No session line has the role `planner`.
  - `ticket reply parks: when the planning again parks on questions, the plan and the goal file stay, the reply stays unread, and the carry after the answer plans again`.
    - The lead replies with questions. `carry` returns parked, `plans/<id>.md` is the same bytes, `plans/<id>.goal.txt` holds the kept goal, and the reply has no `used_at`.
    - After the questions are answered, the next `carry` plans again: the planner prompt holds the reply and the answer, and the reply gets `used_at`.
  - `ticket reply needs answer: a reply never unparks a plan with an open question`. The plan has an open question and an unread reply. `carry` returns parked, starts no session, writes no goal file, and the reply has no `used_at`.
  - `ticket reply none: a Ready plan without unread replies is not planned again, and a goal file that stands is not written over`.
    - A committed plan whose only reply has `used_at`: no goal file is written, no session line has the role `planner`, and no line `replan <id>: replies` is logged.
    - A committed plan with an unread reply whose goal file already holds another text: the goal file is not written over, no line `replan <id>: replies` is logged, and the planner prompt holds that other text.
- `test/queue.test.ts`: `ticket reply carry entry: through the real queue command, a Ready plan with an unread reply gets its goal file back for the lead, and with no lead to reach the reply stays unread`, with `{ timeout: 120000 }`, built like `the queue command exits 1 and counts a plan that stopped`.
  - **Setup.** A temp home, and a temp git repo with the settings files. `plans/a.md` is committed, `.selfwind/goals/a.txt` holds `Kept goal of a.`, and `plans/a.replies.json` holds one unread reply.
  - **No real session.** The test finds the directory of `git` among the entries of PATH. It skips when a `claude`, `claude.exe`, `claude.cmd` or `claude.bat` stands in that directory. It starts `selfwind queue --one` with PATH set to that directory only, and with no `CLAUDE_CONFIG_DIR`, so the lead session cannot start.
  - **Checks.** The stdout has the line `replan a: replies`. `plans/a.goal.txt` holds `Kept goal of a.`. The reply has no `used_at`. `plans/a.md` is the same bytes as before.

### t4

**`src/replan.ts`:** `replanBrief(planText, checkpointId, notes, answered?, replies: { text: string; at: number }[] = [])`.

- **The section.** With replies, `## The owner's replies` stands after the answer section, or after `## What failed` without an answer. It holds the fence of the same JSON list as the lead brief: ISO `at` and `text`, oldest first.
- **The last line.**
  - With an answer, it stays as it is.
  - With replies and no answer: `The owner added replies to this plan before checkpoint <id> starts. Change what they ask for in the open checkpoints, and reply with the whole corrected plan file.`
- **Without replies** the brief is what it was.

**`src/run.ts`:**

- **At the start of each open checkpoint**, before the answer block: `const all = readReplies(root, planId)` and `const waiting = unusedReplies(all)`.
- **When the answer block runs**, it passes `waiting` to `replan` as well.
- **Otherwise, when `waiting` is not empty:**
  1. Log `<cp> re-plan replies` and call `replan(st, cp, undefined, waiting)`.
  2. Whatever it returns, write `markRepliesUsed(readReplies(root, planId), all.length, now())` before acting on it.
  3. On `'restart'`, `continue`.
  4. Otherwise give each task of the checkpoint one note `the owner replied: <text>` per reply, with a loop whose variable is `task`.
- **Answer and replies together.** When the answer block took the replies, it marks them the same way, so one checkpoint never gets two re-plans for the same replies.
- **`replan`** takes `replies` as an optional fourth parameter and passes it to `replanBrief`.
- **Not restarted.** The running checkpoint is never stopped for a reply. Replies are read only at the start of a checkpoint.

**Tests:**

- `test/replan.test.ts`:
  - `ticket reply replan brief: the replies stand inside a fence with their last line, and without replies the brief is unchanged`.
  - `ticket reply replan answer: with an answer and replies, the replies stand after the answer section and the last line is that of the answer`. `## What failed` comes before the answer section, and that comes before `## The owner's replies`. The last line equals the last line of the brief with the same answer and no replies.
- `test/run.test.ts`, built like `answer first` and `answer once`, with the replies file written into the root:
  - `ticket reply checkpoint: an unread reply sends the checkpoint to the lead before any build, with the reply in its prompt, and marks the reply read`.
  - `ticket reply once: a reply that was read gives the next checkpoint no re-plan`.
  - `ticket reply note: with no accepted re-plan the builders get the reply as a note`.
  - `ticket reply restart: with an accepted re-plan the checkpoint starts again from the new plan, the replies are read once, and no builder gets them as a note`. The lead returns a corrected plan that passes. Exactly one lead session runs. The checkpoint builds from the new plan, no builder prompt holds `the owner replied:`, and the reply has `used_at`.
  - `ticket reply with answer: an answer and an unread reply at the same checkpoint give one re-plan that holds both, and mark the reply read`. Exactly one lead session runs before the first build. Its prompt holds the answer and the reply, the log has `<cp> re-plan answer` and no `<cp> re-plan replies`, and the reply has `used_at`.
  - `ticket reply running: a reply written while a checkpoint builds does not stop it, and reaches the lead at the start of the next checkpoint`.
    - The plan has two open checkpoints. The fake start writes one unread reply into the root during the first builder session of c1.
    - c1 builds and commits with no lead session before its commit. The first lead session starts after that commit, before any builder of c2, and its prompt holds the reply.
    - With a one-checkpoint plan, the same reply written during its build gives no lead session, and the reply stays without `used_at`.

## Checkpoints

```json
[
  {"id":"c1","title":"A reply is kept and shown","delivers":"The selected plan panel of every card has a Reply box. Send posts through the guarded POST /reply route, keeps the reply in plans/<id>.replies.json as one human touch, wakes the daemon, and the panel lists the replies oldest first with their time and whether a lead read them. A reply on a Needs answer card leaves the question open. selfwind status ends a plan's line with its replies and how many are not read yet.","use":["node","--test","--test-name-pattern","ticket reply entry","test/daemon-cmd.test.ts"],"status":"done","commit":"f9976c605bbe96aa779cfe896974e5bab4840bc3","evidence":"2026-12-03T19:17:49.759Z: 14 of 14 criteria proved. Tokens 6160411, wall clock 920 s, human touches 0. Levels: t1 haiku/high, t2 sonnet/medium, reviewer sonnet/high."},
  {"id":"c2","title":"A reply reaches the lead","delivers":"A goal is planned with its replies as part of the goal. A Ready plan whose build has not begun is planned again from its goal and replies. A plan being built gets its unread replies through the lead at the start of its next checkpoint, without a restart of the running one.","use":["node","--test","--test-name-pattern","ticket reply carry entry","test/queue.test.ts"],"status":"done","commit":"756b228fc528c4cb17a4ac656a479f762bac8cbe","evidence":"2026-12-03T19:35:25.724Z: 9 of 9 criteria proved. Tokens 4974627, wall clock 1055 s, human touches 0. Levels: t3 haiku/high, t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. **c1.** t1 starts first. t2 waits for it, because it imports `readReplies` and `boardReply` and its entry test posts to `POST /reply`. The `use` of c1 starts the real daemon in a temp home and posts a reply as the board page does.
2. **c2.** t3 and t4 run side by side and share no file. Both read the replies through `src/replies.ts` from c1. The `use` of c2 starts the real `selfwind queue --one` in a temp home and a temp repo, on a Ready plan with an unread reply. Its PATH holds only the directory of `git`, so no `claude` can start. The output shows the plan going back to the lead with its kept goal.
3. The driver runs the proof and the whole suite after each checkpoint, including `plans record` for the pins.
4. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"ticket-reply-kept","task":"t1","claim":"A reply is kept trimmed with its time at the end of plans/<id>.replies.json and logged as one human touch.","test":["node","--test","--test-name-pattern","ticket reply kept","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Put the new reply first in the list instead of last.","find":"[...readReplies(root, planId), { text: trimmed, at: now }]","replace":"[{ text: trimmed, at: now }, ...readReplies(root, planId)]"},"status":"passed","evidence":"2026-12-03T19:17:13.099Z test 124 ms, changed run exit 1"},
  {"id":"ticket-reply-blank","task":"t1","claim":"A reply of only white space is refused and writes nothing.","test":["node","--test","--test-name-pattern","ticket reply kept","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Let a reply of only white space through.","find":"if (trimmed === '') throw","replace":"if (false) throw"},"status":"passed","evidence":"2026-12-03T19:17:13.349Z test 122 ms, changed run exit 1"},
  {"id":"ticket-reply-used","task":"t1","claim":"Only the first count of replies is marked read, and the note counts the replies not read yet.","test":["node","--test","--test-name-pattern","ticket reply used","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Mark every unused reply used instead of only those among the first count.","find":"i < count && r.used_at === undefined","replace":"r.used_at === undefined"},"status":"passed","evidence":"2026-12-03T19:17:13.585Z test 114 ms, changed run exit 1"},
  {"id":"ticket-reply-file","task":"t1","claim":"A replies file with a key other than text, at and used_at does not load.","test":["node","--test","--test-name-pattern","ticket reply file","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Accept a reply object that has a key other than text, at and used_at.","find":"const extra = Object.keys(item).filter((k) => !KEYS.includes(k));","replace":"const extra: string[] = [];"},"status":"passed","evidence":"2026-12-03T19:17:13.839Z test 119 ms, changed run exit 1"},
  {"id":"ticket-reply-board","task":"t1","claim":"A reply from the board is kept and wakes the daemon once, and a reply on a Needs answer plan leaves its question open.","test":["node","--test","--test-name-pattern","ticket reply board","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Leave out the wake call after the reply is kept.","find":"  wake();","replace":"  void wake;"},"status":"passed","evidence":"2026-12-03T19:17:14.743Z test 583 ms, changed run exit 1"},
  {"id":"ticket-reply-refused","task":"t1","claim":"A reply on a Shipped plan, an unknown plan, an unlisted repo, a wrong shape or a blank text is refused and writes nothing.","test":["node","--test","--test-name-pattern","ticket reply refused","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Accept a reply on a plan whose state is Shipped.","find":"if (status.state === 'Shipped') return","replace":"if (false) return"},"status":"passed","evidence":"2026-12-03T19:17:15.753Z test 498 ms, changed run exit 1"},
  {"id":"ticket-reply-route","task":"t1","claim":"POST /reply runs the reply handler behind the guard of the board page.","test":["node","--test","--test-name-pattern","ticket reply route","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register the reply route as GET /reply instead of POST /reply.","find":"routes.set('POST /reply'","replace":"routes.set('GET /reply'"},"status":"passed","evidence":"2026-12-03T19:17:16.040Z test 141 ms, changed run exit 1"},
  {"id":"ticket-reply-status","task":"t1","claim":"selfwind status ends the line of a plan with replies with their count and how many are not read yet.","test":["node","--test","--test-name-pattern","ticket reply status","test/status.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave the replies part out of the status line.","find":"${note}${said}","replace":"${note}"},"status":"passed","evidence":"2026-12-03T19:17:16.843Z test 390 ms, changed run exit 1"},
  {"id":"ticket-reply-panel","task":"t2","claim":"The panel lists the replies last, oldest first, each with its time and whether a lead read it.","test":["node","--test","--test-name-pattern","ticket reply panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"List the replies newest first.","find":"const items = replies.map((r) => {","replace":"const items = [...replies].reverse().map((r) => {"},"status":"passed","evidence":"2026-12-03T19:17:18.025Z test 734 ms, changed run exit 1"},
  {"id":"ticket-reply-panel-escape","task":"t2","claim":"The text of a reply is escaped in the panel.","test":["node","--test","--test-name-pattern","ticket reply panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Write the text of a reply into the panel without escaping it.","find":"${escapeHtml(r.text)}</p></li>","replace":"${r.text}</p></li>"},"status":"passed","evidence":"2026-12-03T19:17:19.211Z test 737 ms, changed run exit 1"},
  {"id":"ticket-reply-box","task":"t2","claim":"The Reply box of the selected plan posts repo, plan and text to /reply with the page token and reloads the panel after an ok reply.","test":["node","--test","--test-name-pattern","ticket reply box","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the reply to /answer instead of /reply.","find":"postJson('/reply', {","replace":"postJson('/answer', {"},"status":"passed","evidence":"2026-12-03T19:17:19.504Z test 142 ms, changed run exit 1"},
  {"id":"ticket-reply-box-stop","task":"t2","claim":"The submit of the Reply box stops at the form, so the answer listener of the panel never sees it.","test":["node","--test","--test-name-pattern","ticket reply box","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Remove the e.stopPropagation() call from the submit listener of the reply form.","find":"e.stopPropagation();","replace":"void e;"},"status":"passed","evidence":"2026-12-03T19:17:19.798Z test 142 ms, changed run exit 1"},
  {"id":"ticket-reply-design","task":"t2","claim":"The Selected plan panel of the Board artboard has the replies list and the Reply box with its textarea.","test":["node","--test","--test-name-pattern","ticket reply design","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Drop the textarea from the Reply box of the Selected plan panel.","find":"<textarea rows=\"3\" placeholder=\"Add to this goal or plan, like a reply on a ticket.\" style=\"font-family: 'Rubik', system-ui, sans-serif; font-size: 14px; background: #1D1A3A; color: #FFF8EE; border: 3px solid #FFF8EE; border-radius: 10px; padding: 8px; resize: vertical\"></textarea>","replace":"<p>Drop the textarea.</p>"},"status":"passed","evidence":"2026-12-03T19:17:20.088Z test 147 ms, changed run exit 1"},
  {"id":"ticket-reply-entry","task":"t2","claim":"Through the real daemon a reply posted as the board page posts it is kept and listed in the panel.","test":["node","--test","--test-name-pattern","ticket reply entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the reply option, so POST /reply is not found.","find":"reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }),","replace":"reply: undefined,"},"status":"passed","evidence":"2026-12-03T19:17:21.480Z test 787 ms, changed run exit 1"},
  {"id":"ticket-reply-brief","task":"t3","claim":"The lead brief holds the replies after the goal inside a data fence.","test":["node","--test","--test-name-pattern","ticket reply brief","test/brief.test.ts"],"mutation":{"file":"src/brief.ts","intent":"Put the replies into the lead brief without a fence.","find":"`## Replies\\n\\n${REPLIES_LINE}\\n\\n${fence(JSON.stringify(list, null, 2))}`","replace":"`## Replies\\n\\n${REPLIES_LINE}\\n\\n${JSON.stringify(list, null, 2)}`"},"status":"passed","evidence":"2026-12-03T19:34:44.417Z test 131 ms, changed run exit 1"},
  {"id":"ticket-reply-goal","task":"t3","claim":"A goal is planned with its replies, and the accepted plan commits the replies marked read.","test":["node","--test","--test-name-pattern","ticket reply goal","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Hand the lead brief of a goal no replies.","find":"leadBrief(goal, answers, replies)","replace":"leadBrief(goal, answers)"},"status":"passed","evidence":"2026-12-03T19:34:48.972Z test 2356 ms, changed run exit 1"},
  {"id":"ticket-reply-ready","task":"t3","claim":"A Ready plan whose build has not begun is planned again from its goal and its unread replies.","test":["node","--test","--test-name-pattern","ticket reply ready","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out writing the goal file back for a Ready plan with unread replies.","find":"if (existsSync(join(root, planFile)) && !existsSync(join(root, goalFile(planId)))","replace":"if (false && existsSync(join(root, planFile)) && !existsSync(join(root, goalFile(planId)))"},"status":"passed","evidence":"2026-12-03T19:34:55.365Z test 4285 ms, changed run exit 1"},
  {"id":"ticket-reply-built","task":"t3","claim":"A plan whose build has begun is not planned again for a reply.","test":["node","--test","--test-name-pattern","ticket reply built","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Delete '!buildBegun(root, planId) && ' from the if line in carry that writes the goal file back.","find":"!buildBegun(root, planId) && unusedReplies(readReplies","replace":"unusedReplies(readReplies"},"status":"passed","evidence":"2026-12-03T19:34:59.582Z test 2111 ms, changed run exit 1"},
  {"id":"ticket-reply-carry-entry","task":"t3","claim":"Through the real queue command a Ready plan with one unread reply gets its kept goal written back as its goal file for the lead.","test":["node","--test","--test-name-pattern","ticket reply carry entry","test/queue.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Change '.length > 0' to '.length > 1' in the if line in carry that writes the goal file back.","find":"unusedReplies(readReplies(root, planId)).length > 0) {","replace":"unusedReplies(readReplies(root, planId)).length > 1) {"},"status":"passed","evidence":"2026-12-03T19:35:01.406Z test 677 ms, changed run exit 1"},
  {"id":"ticket-reply-checkpoint","task":"t4","claim":"An unread reply sends the next checkpoint to the lead before any build, with the reply in its prompt.","test":["node","--test","--test-name-pattern","ticket reply checkpoint","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Read no replies at the start of a checkpoint.","find":"const waiting = unusedReplies(all);","replace":"const waiting = all.slice(0, 0);"},"status":"passed","evidence":"2026-12-03T19:35:04.577Z test 1638 ms, changed run exit 1"},
  {"id":"ticket-reply-once","task":"t4","claim":"A reply that reached the lead is marked read and gives no later checkpoint a re-plan.","test":["node","--test","--test-name-pattern","ticket reply once","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the replies unmarked after their re-plan.","find":"markRepliesUsed(readReplies(root, planId), all.length, now())","replace":"readReplies(root, planId)"},"status":"passed","evidence":"2026-12-03T19:35:09.577Z test 2498 ms, changed run exit 1"},
  {"id":"ticket-reply-note","task":"t4","claim":"With no accepted re-plan the builders of the checkpoint get each reply as a note.","test":["node","--test","--test-name-pattern","ticket reply note","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Give the builders no note of the owner's replies.","find":"for (const task of tasks) for (const r of list) addNote(task.id, `the owner replied: ${r.text}`);","replace":"for (const task of tasks) for (const r of list.slice(0, 0)) addNote(task.id, `the owner replied: ${r.text}`);"},"status":"passed","evidence":"2026-12-03T19:35:12.536Z test 1416 ms, changed run exit 1"},
  {"id":"ticket-reply-replan-brief","task":"t4","claim":"The re-plan brief holds the replies inside a data fence and says the owner added them.","test":["node","--test","--test-name-pattern","ticket reply replan brief","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Put the replies into the re-plan brief without a fence.","find":"const data = JSON.stringify(replies.map((r) => ({ at: new Date(r.at).toISOString(), text: r.text })), null, 2);","replace":"const data = JSON.stringify(replies, null, 2);"},"status":"passed","evidence":"2026-12-03T19:35:12.799Z test 133 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks these things:

- `POST /reply` uses `guarded` like `POST /answer`: host, origin, token, JSON type, size.
- `boardReply` never touches the questions file, and a Needs answer plan stays parked.
- Every reply text is escaped in the panel and set as text in the page. The reply form sits outside `#plan-body`, and its submit never reaches the answer listener of the panel.
- The source of `src/boardplan.ts` holds none of the words of `plan panel numbers`.
- `carry` plans again only a plan whose build has not begun and that has unread replies. The running checkpoint is never stopped for a reply.
- `leadBrief` and `replanBrief` without replies give exactly the text of before. Replies are fenced as data in both.
- Every pinned text under Read first still stands exactly once. In particular `for (const t of tasks) addNote(t.id,`, `log: d.log });`, `          changed();` and `'X-Selfwind-Token': token`.
- The Board and Components artboards show the Replies list and the Reply box as the code does.
- `ticket reply carry entry` starts no real session: its PATH holds only the directory of `git`.

Hand over:

- Select any card, type in the Reply box, and Send. The status line says what happens next, and the reply shows at the end of the panel as `waiting for the lead` until a lead reads it.
- `selfwind status` shows ` · <n> replies, <m> not read yet` for a plan with replies.
- A reply that arrives while the last checkpoint of a plan runs reaches no lead. It stays `waiting for the lead`, and the plan ships without it.
