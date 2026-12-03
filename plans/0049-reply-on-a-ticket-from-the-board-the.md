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
- Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon` yourself. Tests that start the CLI or the daemon in a temp home and a temp repo, as the existing tests do, are fine.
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
- **`selfwind status` (`src/cmd/status.ts`)** prints `${p.state.padEnd(12)} ${p.id}${mark}${note}` for each plan.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Replies on disk, the guarded POST /reply route, and the replies in selfwind status","owns":["src/replies.ts","test/replies.test.ts","src/boardreply.ts","test/boardreply.test.ts","src/boardserver.ts","test/boardserver.test.ts","src/cmd/status.ts","test/status.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The Reply box and the list of replies in the selected plan panel, wired into the daemon","owns":["src/board.ts","test/board.test.ts","src/boardplan.ts","test/boardplan.test.ts","src/cmd/daemon.ts","test/daemon-cmd.test.ts","design/project/Board.dc.html","design/project/Components.dc.html"],"waits":["t1"],"why":"It imports readReplies and boardReply from the files of t1, and its entry test posts to the POST /reply route that t1 adds."},
  {"id":"t3","checkpoint":"c2","title":"A goal is planned with its replies, and a Ready plan whose build has not begun is planned again when it has unread replies","owns":["src/cmd/start.ts","src/brief.ts","src/requeue.ts","test/start.test.ts","test/brief.test.ts"],"waits":[],"why":""},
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
  - `ticket reply kept: a reply is kept trimmed with its time, newest last, as one human touch, and a blank one is refused`. Two `addReply` calls in a temp root give the file in that order with the trimmed texts and times. The ledger holds two `touch` lines with `what: 'reply'`. `'   '` throws and changes nothing.
  - `ticket reply used: only the first count of replies is marked, the input stays, and the note counts what is not read`. Among other cases, `repliesNote` gives `2 replies, 1 not read yet` and `1 reply`.
- `test/boardreply.test.ts`, with a temp home, the repo on the list, and plan files written by the test:
  - `ticket reply board: a reply on a Ready goal is kept and wakes the daemon once, and a reply on a Needs answer plan leaves its question open`. The second case checks that the questions file is the same bytes before and after, and that `said` holds `the open question still waits for its answer`.
  - `ticket reply refused: a wrong shape, a bad id, an unlisted repo, an unknown plan, a blank text and a Shipped plan are refused, nothing is written and nothing wakes`. The Shipped plan is a git repo whose plan has every checkpoint done with a commit of HEAD.
- `test/boardserver.test.ts`: `ticket reply route: POST /reply runs the reply handler behind the guard of the board page`, built like the existing answer route tests.
  - With the page token, the origin and JSON, the handler gets the body and the reply is 200.
  - Without the token it is 403 and the handler is not called.
  - `GET /reply` is 405.
- `test/status.test.ts`: `ticket reply status: a plan with replies ends its line with the count and the replies not read yet`.
  - A goal with two replies, one with `used_at`, prints `… · 2 replies, 1 not read yet`.
  - A plan without replies prints its line as before.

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
    5. **Network error:** the refused line shows `The board cannot reach the daemon.`.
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
  - `Components.dc.html` gets the reply item, read and waiting, next to the cards.

**`src/cmd/daemon.ts`:** in the `startBoard({...})` call, between `intake: intakes.handle,` and ` plan:`, add `reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }),`.

**Tests:**

- `boardRig()` in `test/board.test.ts` grows the elements the new script needs: `reply-form` with its `querySelector` for `.refused`, `reply-text`, and the form's `submit` handler. The existing tests still pass unchanged.
- `test/boardplan.test.ts`: `ticket reply panel: the replies stand last, oldest first, with their time and state, escaped, and none means no section`.
  - Two replies: `at = Date.UTC(2026, 11, 3, 10, 0)` with `used_at`, then `<b>x</b> & y` without it.
  - The body has `2026-12-03 10:00 UTC · read by the lead` before `waiting for the lead`, and `&lt;b&gt;x&lt;/b&gt; &amp; y`, but no `<b>x</b>`.
  - A plan without a replies file has no `class="replies"`.
  - A broken file shows `The replies do not read:`.
- `test/board.test.ts`:
  - `ticket reply box: selecting a card shows the box, Send posts repo, plan and text to /reply with the token, an ok reply empties the box and reloads the panel, a refusal shows its reason, and closing hides the box`.
  - `ticket reply design: the Selected plan panel of the artboard has the replies list and the Reply box`. `Board.dc.html` holds `data-part="replies"`, and a `data-part="reply-box"` element that holds a `<textarea` and `Send`.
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
  - When all of these hold, write the goal file again with `` `${originalGoal(root, planId, <plan text>)}\n` `` and log `replan <id>: replies`:
    - `plans/<id>.md` exists;
    - the goal file does not;
    - `!buildBegun(root, planId)`;
    - `unusedReplies(readReplies(root, planId)).length > 0`.
  - The align runs when `plans/<id>.md` is missing, or when the goal file exists and the build has not begun. `accept` then overwrites the plan, keeps the goal, removes the goal file and commits.
  - When that align parks on questions, the plan and the goal file stay. The carry after the answer plans again.
- **What stays.** A Needs answer plan is still returned parked before any of this, so a reply never unparks a plan. A plan whose build has begun is never planned again here.

**Tests**, built like the existing carry tests in `test/start.test.ts` with a fake `start`:

- `test/brief.test.ts`: `ticket reply brief: the replies stand after the goal inside a fence, oldest first, and without replies the brief is unchanged`. A reply holding a fence line stays inside its fence.
- `test/start.test.ts`:
  - `ticket reply goal: a goal is planned with its replies, and the accepted plan commits the replies marked read`. The first lead prompt holds the reply text. The commit `selfwind: plan <id>` holds `plans/<id>.replies.json` with `used_at` set.
  - `ticket reply ready: a Ready plan whose build has not begun is planned again from its kept goal and its unread replies`.
    - The fixture plan is committed, `.selfwind/goals/<id>.txt` holds the goal, and one reply is unread.
    - The planner prompt holds the kept goal and the reply. The new plan is committed, the goal file is gone, and the reply has `used_at`.
    - Without a kept goal, the planner prompt holds the `## Goal` section of the plan.
  - `ticket reply built: a plan whose build has begun is not planned again, and its goal file is not written`. The branch `selfwind/<id>` exists. No session line has the role `planner`.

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
- **Not restarted.** The running checkpoint is never stopped for a reply.

**Tests:**

- `test/replan.test.ts`: `ticket reply replan brief: the replies stand inside a fence with their last line, and without replies the brief is unchanged`.
- `test/run.test.ts`, built like `answer first` and `answer once`, with the replies file written into the root:
  - `ticket reply checkpoint: an unread reply sends the checkpoint to the lead before any build, with the reply in its prompt, and marks the reply read`.
  - `ticket reply once: a reply that was read gives the next checkpoint no re-plan`.
  - `ticket reply note: with no accepted re-plan the builders get the reply as a note`.

## Checkpoints

```json
[
  {"id":"c1","title":"A reply is kept and shown","delivers":"The selected plan panel of every card has a Reply box. Send posts through the guarded POST /reply route, keeps the reply in plans/<id>.replies.json as one human touch, wakes the daemon, and the panel lists the replies oldest first with their time and whether a lead read them. A reply on a Needs answer card leaves the question open. selfwind status ends a plan's line with its replies and how many are not read yet.","use":["node","--test","--test-name-pattern","ticket reply entry","test/daemon-cmd.test.ts"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"A reply reaches the lead","delivers":"A goal is planned with its replies as part of the goal. A Ready plan whose build has not begun is planned again from its goal and replies. A plan being built gets its unread replies through the lead at the start of its next checkpoint, without a restart of the running one.","use":["node","--test","--test-name-pattern","ticket reply ready","test/start.test.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. **c1.** t1 starts first. t2 waits for it, because it imports `readReplies` and `boardReply` and its entry test posts to `POST /reply`. The `use` of c1 starts the real daemon in a temp home and posts a reply as the board page does.
2. **c2.** t3 and t4 run side by side and share no file. Both read the replies through `src/replies.ts` from c1. The `use` of c2 carries a Ready plan with an unread reply, with a fake session starter.
3. The driver runs the proof and the whole suite after each checkpoint, including `plans record` for the pins.
4. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"ticket-reply-kept","task":"t1","claim":"A reply is kept trimmed with its time at the end of plans/<id>.replies.json and logged as one human touch.","test":["node","--test","--test-name-pattern","ticket reply kept","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Put the new reply first in the list instead of last.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-blank","task":"t1","claim":"A reply of only white space is refused and writes nothing.","test":["node","--test","--test-name-pattern","ticket reply kept","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Let a reply of only white space through.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-used","task":"t1","claim":"Only the first count of replies is marked read, and the note counts the replies not read yet.","test":["node","--test","--test-name-pattern","ticket reply used","test/replies.test.ts"],"mutation":{"file":"src/replies.ts","intent":"Mark every unused reply used instead of only those among the first count.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-board","task":"t1","claim":"A reply from the board is kept and wakes the daemon once, and a reply on a Needs answer plan leaves its question open.","test":["node","--test","--test-name-pattern","ticket reply board","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Leave out the wake call after the reply is kept.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-refused","task":"t1","claim":"A reply on a Shipped plan, an unknown plan, an unlisted repo, a wrong shape or a blank text is refused and writes nothing.","test":["node","--test","--test-name-pattern","ticket reply refused","test/boardreply.test.ts"],"mutation":{"file":"src/boardreply.ts","intent":"Accept a reply on a plan whose state is Shipped.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-route","task":"t1","claim":"POST /reply runs the reply handler behind the guard of the board page.","test":["node","--test","--test-name-pattern","ticket reply route","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register the reply route as GET /reply instead of POST /reply.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-status","task":"t1","claim":"selfwind status ends the line of a plan with replies with their count and how many are not read yet.","test":["node","--test","--test-name-pattern","ticket reply status","test/status.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave the replies part out of the status line.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-panel","task":"t2","claim":"The panel lists the replies last, oldest first, each with its time and whether a lead read it.","test":["node","--test","--test-name-pattern","ticket reply panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"List the replies newest first.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-panel-escape","task":"t2","claim":"The text of a reply is escaped in the panel.","test":["node","--test","--test-name-pattern","ticket reply panel","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Write the text of a reply into the panel without escaping it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-box","task":"t2","claim":"The Reply box of the selected plan posts repo, plan and text to /reply with the page token and reloads the panel after an ok reply.","test":["node","--test","--test-name-pattern","ticket reply box","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the reply to /answer instead of /reply.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-design","task":"t2","claim":"The Selected plan panel of the Board artboard has the replies list and the Reply box with its textarea.","test":["node","--test","--test-name-pattern","ticket reply design","test/board.test.ts"],"mutation":{"file":"design/project/Board.dc.html","intent":"Drop the textarea from the Reply box of the Selected plan panel.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-entry","task":"t2","claim":"Through the real daemon a reply posted as the board page posts it is kept and listed in the panel.","test":["node","--test","--test-name-pattern","ticket reply entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the reply option, so POST /reply is not found.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-brief","task":"t3","claim":"The lead brief holds the replies after the goal inside a data fence.","test":["node","--test","--test-name-pattern","ticket reply brief","test/brief.test.ts"],"mutation":{"file":"src/brief.ts","intent":"Put the replies into the lead brief without a fence.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-goal","task":"t3","claim":"A goal is planned with its replies, and the accepted plan commits the replies marked read.","test":["node","--test","--test-name-pattern","ticket reply goal","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Hand the lead brief of a goal no replies.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-ready","task":"t3","claim":"A Ready plan whose build has not begun is planned again from its goal and its unread replies.","test":["node","--test","--test-name-pattern","ticket reply ready","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave out writing the goal file back for a Ready plan with unread replies.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-built","task":"t3","claim":"A plan whose build has begun is not planned again for a reply.","test":["node","--test","--test-name-pattern","ticket reply built","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave the buildBegun check out of the test for planning a Ready plan again.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-checkpoint","task":"t4","claim":"An unread reply sends the next checkpoint to the lead before any build, with the reply in its prompt.","test":["node","--test","--test-name-pattern","ticket reply checkpoint","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Read no replies at the start of a checkpoint.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-once","task":"t4","claim":"A reply that reached the lead is marked read and gives no later checkpoint a re-plan.","test":["node","--test","--test-name-pattern","ticket reply once","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the replies unmarked after their re-plan.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-note","task":"t4","claim":"With no accepted re-plan the builders of the checkpoint get each reply as a note.","test":["node","--test","--test-name-pattern","ticket reply note","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Give the builders no note of the owner's replies.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"ticket-reply-replan-brief","task":"t4","claim":"The re-plan brief holds the replies inside a data fence and says the owner added them.","test":["node","--test","--test-name-pattern","ticket reply replan brief","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Put the replies into the re-plan brief without a fence.","find":"","replace":""},"status":"failed","evidence":null}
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

Hand over:

- Select any card, type in the Reply box, and Send. The status line says what happens next, and the reply shows at the end of the panel as `waiting for the lead` until a lead reads it.
- `selfwind status` shows ` · <n> replies, <m> not read yet` for a plan with replies.
- A reply that arrives while the last checkpoint of a plan runs reaches no lead. It stays `waiting for the lead`, and the plan ships without it.
