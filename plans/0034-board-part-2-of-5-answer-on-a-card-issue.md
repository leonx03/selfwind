# Plan 0034: the board, part 2 of 5: answer on a card

## Goal

Each open question on a Needs answer card of the board gets two controls in the Night shift look. **Follow advice** is a yellow button that takes the recommendation as the answer. **Answer** opens a text field with **Send** and **Cancel**. Both go through one new route, `POST /answer`, of the board server that the daemon runs on 127.0.0.1. The route calls the same `answer()` of `src/cmd/answer.ts` that `selfwind answer <plan> <question id> --accept` and `selfwind answer <plan> <question id> <text>` call, in the root of the listed repo of the card. So the questions file, the one human touch in `.selfwind/ledger.jsonl` and the actions file of a script answer come out as the command leaves them. When no question of the plan stays open, the daemon wakes at once. The board starts no build itself. The page shows in one short line what happened, plus the same lines the command prints for a manual action. The card leaves Needs answer through the push that the change brings, with no reload. A refused answer (an unknown question, a question that is already answered, a repo that is not on the list, a bad id) shows its reason on the card and changes nothing. This is the first route that writes, so it accepts only requests that prove they come from the board page.

The goal's open points are settled from the code:

- **Telling the board page from another web site, and another host name.** All three of these checks hold:
  - **A token in the page.** Each start of the board makes a random token (`randomBytes(32)`, hex). The page carries it in `<meta name="selfwind-token">`, and the post sends it back in the header `X-Selfwind-Token`. The same-origin policy keeps another site from reading the page, so it cannot know the token. A custom header also forces a CORS preflight, and the server answers no preflight with CORS headers.
  - **An origin check.** `Origin` must be there and must equal `http://` plus the request's own `Host`.
  - **A host check on every route.** `Host` must be `127.0.0.1:<port>` or `localhost:<port>`. A page under another host name that reaches 127.0.0.1 through DNS rebinding gets 403 on every route, so it can neither read the token from `GET /` nor post.
  - In addition, the body must be `application/json` and at most 64 KiB.
- **What the card shows after an answer to a manual action.** The status line at the top of the page shows the same lines that `selfwind answer` prints for the action. For a script answer these are `scripted <plan> <id>: plans/<plan>.actions.json` and `start it yourself: selfwind act <plan> <id>`. Otherwise they are `do it yourself, <plan> <id>:` and the numbered steps. To reuse them rather than copy them, the command and the board both take them from one new function, `actionLines` in `src/cmd/answer.ts`. The board never runs `selfwind act`. It only shows the command to copy.
- **How the daemon wakes after an answer that its own process wrote.** The route runs inside the daemon's process. It calls `daemon.wake()` directly, as `onKnock` does, and it does so only when no question of the plan stays open, as the command hands over only then. It does not knock its own endpoint through `src/signal.ts`. The server also calls its own `changed()` after an answer that went through, so the open pages get the new fragment at once.

Left alone:
- `selfwind answer` and its output;
- `selfwind act`, which stays a terminal command that only a human starts;
- editing or removing plans or questions;
- a new goal, the plan detail and the seats panel (parts 3 to 5).

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0034-board-part-2-of-5-answer-on-a-card-issue`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - The page's CSS and script are plain text inside `src/board.ts`. No `${` reaches a template literal unless you mean it. The script is classic browser JavaScript: no modules, no imports, no template literals, no arrow functions.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it, unless the section says why no test can tell it apart.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included. A test token is a plain word like `tok`. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run` or `selfwind act`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`. It starts with a fresh home as `HOME` and `USERPROFILE`, `SELFWIND_BOARD_PORT` set to `0`, and only repos the test made. It goes through the helpers `startDaemonCli` and `stopDaemon` that are already there.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts. Each stays in its file exactly as it is, exactly once, except the three that this plan replaces (marked **replaced**).

`src/board.ts`:

```text
export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];
<span class="rec">Recommendation:</span> ${escapeHtml(q.recommendation)}
const cards = chosen === undefined ? data.cards
const empty = lane === 'Needs answer' && shown.length === 0 ?
if (existsSync(goalPath)) {
filter((c) => c.status === 'done')
:focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }
endpointName(home, 'worker')
```

`src/boardserver.ts`:

```text
server.listen(opts.port, '127.0.0.1', () => {
if (text !== undefined) push(s, text);
if (streams.size > 0) changed(); }, tickMs);
if (watchers.has(dir) || !existsSync(dir)) continue;
const ended = [...streams].map((s) => new Promise<void>((r) => { s.res.end(() => r()); }));
const onError = (e: Error): void => reject(e);
```

`src/cmd/daemon.ts`:

```text
if (held === null) return running(await knock(path));
appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });
const onAbort = (): void => { killTree(child); };
const outReader = lineReader((line) => { out.push(line); onLine(line); });
daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });
[process.execPath, BIN, 'queue', '--one']
if (/^\d+$/.test(text) && Number(text) <= 65535) return { port: Number(text) };
const dirs = [join(home, '.selfwind')];
return `board not started: ${problem.message}`;
boardHtml(await boardData(home), f)
watched: () => boardDirs(home)
log(notStarted(e as Error, chosen.port));
```

`src/cmd/answer.ts`:

```text
append(ledgerFile(root), {
writeQuestions(root, planId, r.questions);
log(`answered ${planId} ${questionId}`);
log(readyLine(planId, await handOver(process.cwd())));
if (action !== undefined && scripted) writeAction(root, planId, action);
log(`  ${line}`);                                                          (answer-lists of plan 0027: replaced)
log(`scripted ${planId} ${r.action.id}: plans/${planId}.actions.json`);    (action-flow of plan 0027: replaced)
```

`docs/commands.md`:

```text
# Commands
- `selfwind heal` runs
Only one daemon runs at a time.
The fuller of the two counts, and a window whose reset has passed counts as empty.
is what a plan session with a human follows.
starts on the first
runs one manual action of a plan
`--no-report` leaves this out.
It asks nothing else
on this PC only, at
```

`README.md`:
- `](docs/faq.md)`
- `srcset="docs/img/logo-dark.svg"`
- `srcset="docs/img/board-dark.svg"`
- `waits for your yes and starts it as one goal, or as several`
- `Its board only shows the work for now: you answer in the terminal.` (readme-board of plan 0033: replaced)

- What exists, read on 2026-12-02 with main at commit 2904a76:
  - `src/cmd/answer.ts`:
    - `answer({ root, planId, questionId, text, now })` reads the questions, answers through `answerQuestion` (`text: null` takes the recommendation), writes the action file for a script answer, writes the questions and appends `{ kind: 'touch', at, plan, what: 'answer <qid>' }` to `ledgerFile(root)`. It gives `{ state: 'answered', open, action? }` or `{ state: 'refused', detail }`, and throws on a questions file it cannot read.
    - `main` prints the answered line, the action lines, then the ready line (after `handOver`) or the open questions. `PLAN_ID` is a private const there.
    - `ActionResult` is `{ id, scripted, steps }`, where `steps` comes from `stepLines` in `src/actions.ts`.
  - `src/signal.ts`: `readyLine(planId, 'daemon')` gives `ready <plan>: the daemon carries it on`.
  - `src/repos.ts`: `readRepos(home)` throws when the list cannot be read. `sameRepo(a, b)` compares paths without case on Windows and exactly elsewhere, with no other normalising.
  - `src/align.ts`: `readQuestions`, `writeQuestions` and `Question`. `src/ledger.ts`: `ledgerFile(root)` is `<root>/.selfwind/ledger.jsonl`.
  - `src/boardserver.ts`:
    - `startBoard(opts)` has a route `Map` keyed `'<METHOD> <pathname>'`, with `GET /`, `GET /board` and `GET /events`, and `send(res, status, type, body)`. Every answer has `Cache-Control: no-store`. A path with a route under another method gives 405, and an unknown path gives 404.
    - `changed()` debounces a refresh that pushes a changed fragment to each open stream.
    - `opts.page` is `() => string` today.
  - `src/board.ts`:
    - `pageHtml()` builds the document with the five-line script.
    - `cardHtml` renders a Needs answer card's `<dl class="questions">`, with one `<dt>…</dt><dd>…</dd>` per open question.
    - `boardHtml` renders the fragment that the page puts in `<main id="board">`.
    - `test/board.test.ts` holds the script body exactly in its test `board page`.
  - `src/cmd/daemon.ts` `main`:
    - It starts the board after `daemon started` with `startBoard({ port, page: pageHtml, fragment, watched })`, all on one line.
    - `daemon` is assigned after the board starts. A closure that reads `daemon?.` at call time sees it.
  - `src/daemon.ts`: `wake()` sets `woken` and ends the wait of an idle daemon, so the next round starts at once.
  - `src/cmd/queue.ts`: `queue --one` carries only Ready and Building plans and prints `nothing to carry` otherwise, which the daemon does not log. A plan with an open question is Needs answer, so it is skipped. Once no question is open, the queue carries it and ships a plan that `shipOnBranch` made done.
  - `test/daemon-cmd.test.ts` has the helpers `makeRepo`, `settings`, `shipOnBranch`, `homeDir`, `cliEnv`, `runCli`, `removeDir`, `waitUntil`, `within`, `boardUrl(out)`, `startDaemonCli(home, port)` and `stopDaemon(child)`. `startDaemonCli` spawns the daemon with a fixed `timeout: 60000`, so the child is killed 60 s after its start.
  - `test/commands-doc.test.ts` holds `docs/commands.md` line for line in `DOC`. `test/readme-top.test.ts` holds `README.md` from line 22 on in `REST`.
  - `plans/0027-manual-actions-a-plan-can-name-steps.md` and `plans/0033-board-part-1-of-5-the-page-read-only.md` have no `## Replaced` section yet. A task that adds a Replaced line adds `## Replaced` as the last section of that file, after a blank line, in the form that `src/replaced.ts` reads.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/board.ts: answer controls on Needs answer cards, the token in the page and the script that posts","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/boardserver.ts: a host check on every route and a guarded POST /answer","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"src/boardanswer.ts: the board's answer through answer() of src/cmd/answer.ts, with actionLines shared by both","owns":["src/boardanswer.ts","test/boardanswer.test.ts","src/cmd/answer.ts","plans/0027-manual-actions-a-plan-can-name-steps.md"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The daemon wires the answer route and wakes itself","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t2","t3"],"why":"The daemon passes boardAnswer from src/boardanswer.ts (t3) as the answer option of startBoard (t2), and its end-to-end test reads the token from the page of src/board.ts (t1)."},
  {"id":"t5","checkpoint":"c1","title":"docs/commands.md and README.md say that you answer on the board","owns":["docs/commands.md","README.md","test/commands-doc.test.ts","test/readme-top.test.ts","plans/0033-board-part-1-of-5-the-page-read-only.md"],"waits":[],"why":""}
]
```

### t1

`src/board.ts` changes in `cardHtml`, `pageHtml`, `CSS` and `SCRIPT`. Every pinned line of this file stays exactly once.

```ts
export function pageHtml(token: string): string
```

Controls (`board controls`):
- In a Needs answer card, each question's `<dt>…</dt><dd>…</dd>` is followed by one `<dd class="answer">`. For the question id `q1` it is exactly this text, on one line, with no other whitespace than the spaces shown:

  ```text
  <dd class="answer" data-question="q1"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to q1"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>
  ```

  For another id, both places that hold `q1` hold `escapeHtml(q.id)` instead.
- A Ready or Building card holds no `<button`. A Needs answer card without questions (an unreadable questions file) holds no `<button` either.

Page (`board controls`):
- `pageHtml(token)` puts `<meta name="selfwind-token" content="<escapeHtml(token)>">` right after the viewport `<meta>`.
- Right after the `offline` paragraph it puts `<div id="said" class="said" role="status" hidden></div>`, outside `<main>`, so that a push does not wipe it.
- `test/board.test.ts` `board page` changes in two places only:
  - it calls `pageHtml('tok')`;
  - instead of the five fixed lines, it asserts that the script body holds `new EventSource('/events' + location.search)` and compiles with `new vm.Script(body)`.

  The rest of that test stays.

CSS, with every `box-shadow` offsets and `0` (`board controls` asserts each selector below is in the CSS):
- `.answer`: flex, wrap, gap 8px, `align-items: center`.
- `.answer form`: flex column, gap 8px, `width: 100%`.
- `.follow`: yellow background, ground text, a `3px solid var(--text)` border, radius 999px, padding 6px 14px, `font: inherit`, weight 800, `box-shadow: 3px 3px 0 #0E0C24`, cursor pointer.
- `.reply, .send`: transparent background, text colour, a `3px solid var(--text)` border, radius 999px, padding 6px 14px, `font: inherit`, weight 600, cursor pointer. `.send` has a sky background and ground text.
- `textarea`: `width: 100%`, `box-sizing: border-box`, ground background, text colour, a 3px solid text border, radius 10px, padding 8px, `font: inherit`.
- `button:disabled`: opacity 0.5, cursor default.
- `.refused`: coral, weight 600, margin 0.
- `.said`: card background, a `3px solid var(--green)` border, radius 10px, padding 12px 18px, the mono stack, `white-space: pre-line`, `box-shadow: 5px 5px 0 #0E0C24`, margin 0.

Script (`board script`). It is classic JavaScript and uses only these DOM calls, with exactly these selectors, so that the test's fakes can stand in for the DOM:
- `document.getElementById('board' | 'offline' | 'said')`.
- `document.querySelector('meta[name="selfwind-token"]').getAttribute('content')`.
- `new EventSource('/events' + location.search)`.
- `board.addEventListener('click', f)` and `board.addEventListener('submit', f)`.
- `e.target.closest('button[data-act]')`, `el.closest('article.card')` and `el.closest('[data-question]')`.
- `el.getAttribute('data-act' | 'data-repo' | 'data-id' | 'data-question')`.
- `dd.querySelector('form' | 'textarea' | '.refused')` and `dd.querySelectorAll('button')`, walked with an index loop.
- `board.querySelector('form:not([hidden])')`.
- The properties `hidden`, `disabled`, `value`, `textContent` and `innerHTML`, `focus()`, `e.preventDefault()`, `fetch` and `JSON`.

Behaviour (`board script`):
- **A push.** `events.onmessage` sets `offline.hidden = true`. When `board.querySelector('form:not([hidden])')` gives an element, it keeps `e.data` as the held fragment. Otherwise it sets `board.innerHTML = e.data`. `events.onerror` sets `offline.hidden = false`.
- **Showing the held fragment.** "Show the held fragment" means: when one is held, set `board.innerHTML` to it and drop it.
- **A click on `data-act="follow"`.** It posts `{ repo, plan, question, accept: true }`. `repo` and `plan` are `data-repo` and `data-id` of the card, and `question` is `data-question` of the `dd`.
- **A click on `data-act="open"`.** It shows the `dd`'s form and calls `focus()` on its textarea.
- **A click on `data-act="cancel"`.** It hides the form, sets the textarea's `value` to `''` and shows the held fragment.
- **A submit.** It calls `e.preventDefault()` and posts `{ repo, plan, question, text: <textarea value> }`.
- **A post:**
  - It sets `disabled = true` on each button of the `dd`.
  - It calls `fetch('/answer', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Selfwind-Token': token }, body: JSON.stringify(body) })`, then `r.json()`.
  - On `ok: true`, it sets `said.textContent` to `[reply.said].concat(reply.steps).join('\n')` and `said.hidden = false`, hides the form, and shows the held fragment.
  - On `ok: false`, it sets the `dd`'s `.refused` `textContent` to `reply.reason` and `hidden = false`, and turns the buttons back on.
  - On a rejected promise, it does the same with `The board cannot reach the daemon.`

Tests in `test/board.test.ts`:
- `board controls`:
  - A Needs answer card with questions `q1` and `a<b`: right after the `<dt>…</dt><dd>…</dd>` of each, the card holds its `dd class="answer"` exactly as the text above. For `a<b` that is the text with `a&lt;b` in both places that hold `q1`. The test writes both expected texts out literally.
  - Ready and Building cards, and a Needs answer card without questions, hold no `<button`.
  - `pageHtml('t&k')` holds `<meta name="selfwind-token" content="t&amp;k">` and the `said` div after the `offline` paragraph and before `<main`.
  - Every CSS selector above is there.
- `board script`:
  - Setup: the script body is taken from `pageHtml('tok')` and run with `vm.runInNewContext`. The context holds fakes for `document`, `EventSource` (which records its instance), `location` (`{ search: '' }`), `JSON` and `fetch`. The fake `fetch` records its calls. It resolves with `{ json: () => Promise.resolve(reply) }` for the reply that the test sets, or rejects when the test sets it to reject. The test lets pending promises settle (for example with `await new Promise((r) => setImmediate(r))`) before it asserts on a reply.
  - The fake card has `data-repo` `C:\r` and `data-id` `0001-a`. The fake `dd` has `data-question` `q1`, a form (hidden at first), a textarea that counts its `focus()` calls, a `.refused` and three buttons. The fake `board.querySelector('form:not([hidden])')` gives the form when its `hidden` is false and `null` otherwise. Each fake event's `preventDefault` counts its calls.
  - Push:
    - `events.onerror()` sets `offline.hidden` to false.
    - `events.onmessage({ data: 'P' })` with the form hidden sets `offline.hidden` to true and `board.innerHTML` to `P`.
  - Follow advice:
    - A click whose target's `closest('button[data-act]')` gives the follow button calls `fetch` once with `'/answer'`, method `POST`, `Content-Type` `application/json` and `X-Selfwind-Token` `tok`. The parsed body is `{ repo: 'C:\\r', plan: '0001-a', question: 'q1', accept: true }`.
    - Each button is disabled. After the reply `{ ok: true, said: 'answered 0001-a q1', steps: ['scripted x', 'start it yourself: selfwind act 0001-a x'] }`, `said.textContent` is those three lines joined by `\n`, and `said.hidden` is false.
  - Answer:
    - A click on `open` sets the form's `hidden` to false and calls the textarea's `focus()` once.
    - A push of `X` while the form is open leaves `board.innerHTML` as `P`.
    - A submit with the textarea value `no, later` calls `preventDefault` once and posts a body with `text: 'no, later'` and no `accept`.
    - The reply `{ ok: false, reason: 'already answered: q1' }` sets `.refused` to that text, visible, and turns the buttons back on.
    - A second submit with `fetch` set to reject sets `.refused` to `The board cannot reach the daemon.`, visible, and turns the buttons back on.
    - A click on `cancel` hides the form, sets the textarea's `value` to `''`, and `board.innerHTML` becomes `X`.
  - Answer that goes through:
    - A click on `open`, then a push of `Y`, leaves `board.innerHTML` as `X`.
    - A submit with the reply `{ ok: true, said: 'answered 0001-a q1', steps: [] }` hides the form, sets `board.innerHTML` to `Y` and `said.textContent` to `answered 0001-a q1`.

### t2

`src/boardserver.ts` changes. Every pinned line of this file stays exactly once. It may also import `randomBytes` and `timingSafeEqual` from `node:crypto`.

```ts
export interface AnswerReply { ok: boolean }
export interface BoardOptions {
  // as today, with:
  page: (token: string) => string;
  answer?: (body: unknown) => Promise<AnswerReply>;
}
export interface BoardServer { url: string; token: string; changed(): void; close(): Promise<void> }
export const TOKEN_HEADER = 'x-selfwind-token';
export const MAX_BODY = 65536;
```

- **The token.** `token` is `randomBytes(32).toString('hex')`, made once per `startBoard`. `GET /` gives `opts.page(token)`. (`server answer`)
- **The host check, on every route.** It runs before the route lookup, so it also covers `/events`, a path with no route and a path under another method. The lower-cased `Host` header must be `127.0.0.1:<port>` or `localhost:<port>`, where `<port>` is the listening port. Otherwise the answer is 403 `forbidden: unknown host`, `text/plain`, with no-store. (`server host`)
- **`POST /answer`** is in the route map only when `opts.answer` is given. Without it, `POST /answer` is 404. Each of its answers is `application/json; charset=utf-8` with no-store and no `Access-Control-*` header (`server answer` and `server guard` assert this on each answer they get). The checks run in this order (`server guard`):
  1. `Origin` must equal `http://` plus the request's own `Host` header, whichever of the two allowed names it holds. Otherwise: 403 `{ ok: false, reason: 'forbidden: the request does not come from the board page' }`.
  2. `X-Selfwind-Token` must have the token's length and match it under `timingSafeEqual`. Otherwise, also for a token of another length: the same 403.
  3. The media type of `Content-Type`, before any `;`, trimmed and lower-cased, must be `application/json`. Otherwise: 415 `{ ok: false, reason: 'a request must be JSON' }`.
  4. A body over `MAX_BODY` bytes gives 413 `{ ok: false, reason: 'the request is too large' }`. A body that does not parse as JSON gives 400 `{ ok: false, reason: 'the request is not JSON' }`.
  5. `const reply = await opts.answer(body)`. The answer is 200 with the reply when `reply.ok === true`, and 409 with the reply otherwise. After 200 the server calls `changed()`. (`server answer`)
- No request that fails a check reaches `opts.answer`. `OPTIONS /answer` gives 405 with no `Access-Control-*` header. (`server guard`)
- Nothing else changes. The tests of part 1 stay as they are: their `page: () => …` still works.

Tests in `test/boardserver.test.ts`. A request with a `Host` other than the one `fetch` sets goes through `node:http` `request`, because `fetch` sets `Host` itself. "No `Access-Control-*` header" means that no response header name starts with `access-control-`.
- `server answer`:
  - Setup: `debounceMs` 50, a page that echoes its token, a fragment whose text the test sets, and an `answer` that records each body and gives the reply that the test sets.
  - `GET /` holds `board.token`, which matches `/^[0-9a-f]{64}$/`. A second server has another token.
  - A stream is open with its first event read. The text changes, and a post with the right `Origin`, the token and JSON gives 200 with the reply `{ ok: true, said: 's', steps: [] }`. The handler got the parsed body. An event with the new text comes within 3 s without a call of `changed()` by the test.
  - A post with `Content-Type: Application/JSON; charset=utf-8`, all else right, gives 200 and reaches the handler.
  - A post through `node:http` with `Host: localhost:<port>`, `Origin: http://localhost:<port>`, the token and JSON gives 200 and reaches the handler.
  - A reply `{ ok: false, reason: 'r' }` gives 409 with that JSON.
  - Each answer of `POST /answer` above has `content-type` `application/json; charset=utf-8`, `cache-control` `no-store` and no `Access-Control-*` header.
  - A server without `answer` gives 404 for `POST /answer`.
- `server guard`: each of these leaves the handler uncalled:
  - no token, a wrong token of the right length, the token `tok`, or the token with one more `0` at its end: 403 with the reason above;
  - no `Origin`, or `Origin` `http://evil.example`: 403;
  - through `node:http`, `Host: localhost:<port>` with `Origin: http://127.0.0.1:<port>`: 403;
  - `Content-Type` `text/plain`: 415;
  - a body of `MAX_BODY + 1` bytes: 413;
  - `{` as body: 400;
  - each of the answers above has `content-type` `application/json; charset=utf-8`, `cache-control` `no-store` and no `Access-Control-*` header;
  - `OPTIONS /answer`: 405 with no `Access-Control-*` header.
- `server host`:
  - Each of `GET /`, `GET /board`, `GET /events`, `GET /nope`, `POST /` and a `POST /answer` that is right in all else, sent with `Host: evil.example:<port>`, gives 403 `forbidden: unknown host` with `content-type` `text/plain` and ends its body. `GET /` with `Host: 127.0.0.1:<port + 1>` gives the same 403. The body of `GET /` does not hold the token, and the handler was not called.
  - `GET /` with `Host: localhost:<port>` gives 200.

### t3

`src/boardanswer.ts` is new. It imports `answer`, `actionLines` and `PLAN_ID` from `src/cmd/answer.ts`, `readyLine` from `src/signal.ts`, and `readRepos` and `sameRepo` from `src/repos.ts`.

```ts
export type BoardReply = { ok: true; said: string; steps: string[] } | { ok: false; reason: string };
export function boardAnswer(home: string, body: unknown, wake: () => void, now?: () => number): BoardReply
```

`src/cmd/answer.ts` changes:
- `PLAN_ID` becomes `export const PLAN_ID`.
- A new function gives the action lines that `main` printed, word for word:

  ```ts
  export function actionLines(planId: string, action: ActionResult): string[]
  ```

  - A scripted action gives `scripted <plan> <id>: plans/<plan>.actions.json` and `start it yourself: selfwind act <plan> <id>`.
  - Otherwise it gives `do it yourself, <plan> <id>:`, then each step line with two spaces in front.
- `main` prints `for (const line of actionLines(planId, r.action)) log(line);` in place of its two branches. Its output and `answer()` stay as they are, and `test/answer.test.ts` and `test/action-question.test.ts` stay as they are and pass.
- t3 adds `## Replaced` as the last section of `plans/0027-manual-actions-a-plan-can-name-steps.md`, with these two lines:
  - `- answer-lists, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: actionLines in src/cmd/answer.ts gives each step of a do it yourself answer with two spaces in front, and selfwind answer prints those lines.`
  - `- action-flow, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: actionLines in src/cmd/answer.ts gives the line that starts with scripted and names plans/<plan>.actions.json, and selfwind answer prints it.`

`boardAnswer` checks in this order. The first that fails gives `{ ok: false, reason }`, writes nothing and does not call `wake` (`board answer refuses`):
1. `body` is an object whose keys are exactly `repo`, `plan` and `question` (all strings) plus either `accept`, which is `true`, or `text`, which is a string. Otherwise the reason is `the request names repo, plan, question and either accept or text`.
2. `plan` matches `PLAN_ID`, else `invalid plan id: <plan>`. `question` matches `PLAN_ID`, else `invalid question id: <question>`.
3. When `readRepos(home)` throws, the reason is `cannot read the repo list: <message>`. When no listed repo is `sameRepo` with `repo`, it is `not on the repo list: <repo>`.
4. `answer({ root, planId: plan, questionId: question, text: accept ? null : text, now })`. A refusal gives its `detail` as the reason, and a throw gives its message.

The root in step 4 is the listed repo's `path`, not the posted text. No test can tell the two apart: `sameRepo` matches only a text that differs from the listed path in letter case on Windows, where both name the same directory, so both write the same files. The reviewer checks this rule in the code.

On `answered` (`board answer same`, `board answer wakes`, `board answer action`):
- `steps` is `actionLines(plan, r.action)` when there is an action, and `[]` when there is none.
- When `r.open` is empty, it calls `wake()` once, and `said` is `answered <plan> <question>; ` followed by `readyLine(plan, 'daemon')`.
- Otherwise it does not call `wake`, and `said` is `answered <plan> <question>; still open: ` followed by the open ids joined by `, `.

Tests in `test/boardanswer.test.ts`. Each one has:
- a fresh home;
- repo X, a fresh directory listed with `writeRepos`;
- twin Y, a fresh directory that is not listed;
- the same `plans/a.questions.json` in both, written with `writeQuestions`.

The command runs as `node bin/selfwind.ts answer …` with `cwd` Y and `HOME`/`USERPROFILE` set to the fresh home (no daemon runs there). Questions are compared with `answered_at` set to 0, and ledger lines with `at` set to 0.
- `board answer same`:
  - With one open question `q1` (recommendation `yes`), `boardAnswer` with `accept: true` on X and the command `answer a q1 --accept` on Y leave equal questions files and equal ledgers. The ledger has one line, `kind` `touch` and `what` `answer q1`. The reply's `steps` equals `[]`.
  - With fresh twins, `text: 'no, later'` and the command `answer a q1 no, later` leave them equal too, with the answer `no, later`. The reply's `steps` equals `[]`.
- `board answer refuses`:
  - X also holds `plans/b.questions.json` with the text `{`.
  - Each of these gives `ok: false`, with the reason named above or `answer()`'s detail:
    - a body that is not an object;
    - a body with both `accept` and `text`;
    - a body with an extra key `x: 1` beside a good answer;
    - a body without `question`;
    - a body with `repo: 1`;
    - a body with `text: 5`;
    - `accept: false`;
    - the plan `../a`;
    - the question `Q 1`;
    - an unlisted repo (Y);
    - a home whose `repos.json` holds `{`;
    - the unknown question `q9`;
    - the plan `b`, whose questions file cannot be read: the reason equals the message of the error that `answer({ root: X, planId: 'b', questionId: 'q1', text: null })` throws, caught by the test;
    - an answer to `q1` after it was answered (reason `already answered: q1`);
    - `text: '  '`.
  - After each, the questions files of X keep their bytes from before that call. Before the one good answer there is no ledger, and the wake count stays 0.
  - The listed path written with other letter case passes on Windows only. The test asserts it only when `process.platform === 'win32'`.
- `board answer wakes`:
  - Two open questions `q1` and `q2`. Answering `q1` gives `said` `answered a q1; still open: q2` and `steps` `[]`, and `wake` is not called.
  - Answering `q2` gives `answered a q2; ready a: the daemon carries it on` and `steps` `[]`, and `wake` is called once.
- `board answer action`:
  - A question `action-deploy` with an action `deploy` (steps: a run of `echo hi`, then an open of `https://example.invalid/x` with no fill).
  - The board answer `text: 'script it'` writes `plans/a.actions.json` equal to the twin's after `answer a action-deploy script it`. `steps` equals `['scripted a deploy: plans/a.actions.json', 'start it yourself: selfwind act a deploy']`, written out literally.
  - With fresh twins, `text: 'myself'` writes no actions file. `steps` equals `['do it yourself, a deploy:', '  1. run: echo hi', '  2. open: https://example.invalid/x']`, literally.
  - In both cases, the command's stdout on Y holds the same lines in the same order.

### t4

`src/cmd/daemon.ts` changes in `main` only. Every pinned line stays exactly once, and `--once` prints exactly what it printed before.

- `startBoard` also gets `answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })`, written on the line that holds `watched: () => boardDirs(home)`. That line keeps `page: pageHtml`, the fragment and `watched`. (`board answer entry`)
- It imports `boardAnswer` from `src/boardanswer.ts`.

`test/daemon-cmd.test.ts` changes in two places only:
- The helper `startDaemonCli` gets an optional third parameter, `timeoutMs = 60000`, which it passes as the spawn `timeout` in place of the fixed `60000`. Its existing calls stay as they are, so no test that exists changes.
- A new test at the end of the file.

The new test `board answer entry` has the test timeout 230000:
  - Setup:
    - a fresh home;
    - repo R from `makeRepo(settings().files)` with `shipOnBranch(R, 'a', 'a1')`, then `writeQuestions(R, 'a', [{ id: 'q1', question: 'Ship it?', recommendation: 'yes', answer: null, asked_at: 0, answered_at: null }])`, left uncommitted;
    - repo S from `makeRepo({ 'README.md': 'x\n' })`;
    - the list `[{ path: R, branch: <R's branch> }, { path: S, branch: 'other' }]`.

    The daemon starts with `startDaemonCli(home, '0', 200000)`. Its kill timeout of 200 s outlasts every wait of the test together (60 s for the lines, 10 s for the event, up to 30 s for `status --all`, 60 s for the ship).
  - The test waits for the lines `board: http://127.0.0.1:<n>/` and `skipped <S>: on <S's branch>, ships to other`, within 60 s. The second line comes after R's first queue run of the round, so the daemon is idle for 300 s from then on.
  - It reads the token from `GET <url>` with `/<meta name="selfwind-token" content="([0-9a-f]{64})">/`. It opens `<url>events` and reads the first event, which holds `data-id="a" data-state="Needs answer"`.
  - A post to `<url>answer` with the right `Origin` and JSON but no token gives 403. The questions file of R keeps its bytes, and `R/.selfwind/ledger.jsonl` does not exist.
  - A post with `Origin` (the url without its last `/`), `X-Selfwind-Token`, `Content-Type: application/json` and `{ repo: R, plan: 'a', question: 'q1', accept: true }` gives 200, with `ok` true and a `said` that starts with `answered a q1; ready a`.
  - `readQuestions(R, 'a')` gives `q1` the answer `yes` and a number as `answered_at`. The ledger of R holds exactly one line with `kind` `touch`, `plan` `a` and `what` `answer q1`.
  - Within 10 s an event comes in which no card has `data-id="a" data-state="Needs answer"`. `selfwind status --all` run with the same home has no line with `Needs answer` and `a`.
  - Within 60 s stdout holds a line that starts with `<R>: shipped a `. No round would come for 300 s without the wake, so this line is the proof of it. The daemon is still alive while the test waits for it: the test asserts that its `exitCode` and `signalCode` are both `null` right before this wait starts.
  - `finally` stops the daemon with `stopDaemon` before it removes the home, R and S.

### t5

Doc lines change, and the tests that hold them change with them. Every pinned text of both files that this plan does not replace stays exactly once.

`docs/commands.md`: the line that starts with `- The board:` becomes this line (`commands doc`):

```text
- The board: while `selfwind daemon` runs without `--once`, it serves a page on this PC only, at `http://127.0.0.1:4747/`, and prints that address when it starts. Open it in a browser. It shows the plans that `selfwind status --all` shows, in three lanes, Needs answer, Ready and Building, with each open question and its recommendation, and a row of links shows one repo or all. It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more. On a Needs answer card, Follow advice takes the recommendation and Answer sends your own text, as `selfwind answer` does; only the page itself can send an answer, and a manual action still runs in the terminal with `selfwind act`. `SELFWIND_BOARD_PORT` sets another port, and `0` takes a free one. When the port is taken, the daemon says so and builds on without the board.
```

`test/commands-doc.test.ts`: the entry of that line in `DOC` becomes this text. Nothing else changes.

`README.md`: the Status paragraph becomes this line (`short readme`):

```text
Early. The loop works, and Selfwind uses it to build itself: the newest plans in [`plans/`](plans/) were built, proved and merged by the daemon without a human touch. It has run on Windows only, with Claude Code as the harness. You answer its questions on the board or in the terminal, and a manual action still runs in the terminal.
```

`test/readme-top.test.ts`: that entry of `REST` becomes this line. Nothing else changes.

`plans/0033-board-part-1-of-5-the-page-read-only.md`: t5 adds `## Replaced` as its last section, with this line:
- `- readme-board, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: The Status paragraph of the README says that you answer on the board or in the terminal, and that a manual action still runs in the terminal.`

## Checkpoints

```json
[
  {"id":"c1","title":"Answer on a card of the board","delivers":"Each open question on a Needs answer card has Follow advice and Answer. Both write the questions file and the ledger of the card's repo as selfwind answer does, show the command's own lines for a manual action, wake the daemon when no question stays open, and move the card out of Needs answer through the push. Only a request from the board page itself, under its own host, with the page's token, can answer. The commands doc and the README say so.","use":["node","--test","--test-name-pattern","board answer entry","test/daemon-cmd.test.ts"],"status":"done","commit":"53bf61c3d49577e71444bb3db5f0090a9d657606","evidence":"2026-12-02T23:11:00.184Z: 12 of 12 criteria proved. Tokens 5168037, wall clock 1184 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/high, t4 sonnet/high, t5 sonnet/medium, reviewer opus/high."}
]
```

## How it runs

1. There is one checkpoint with five tasks. t1, t2, t3 and t5 are built side by side. t4 goes after t1, t2 and t3: the daemon passes `boardAnswer` (t3) to `startBoard` (t2), and its test reads the token from the page (t1).
2. The driver does the rest in its fixed order: it builds each task in a scratch worktree, promotes the files the task owns, proves the criteria, has a fresh reviewer read the diff, runs the `use` command, and commits.
3. The `use` command is the test `board answer entry`. It starts the real `bin/selfwind.ts daemon` with a throwaway home and two throwaway repos. It posts once without the token and checks that nothing was written. Then it posts as the page does and checks the questions file, the ledger, the push, `selfwind status --all` and the ship that the wake starts. The ship goes through the same path as the existing test `board taken`, so no session starts. If that ship is blocked by the uncommitted questions file, that is a finding to report, not a reason to commit the file.
4. No browser runs. The test `board script` runs the page's script against fakes of exactly the DOM calls that t1 names. The owner sees the look the first time they open the board.
5. The daemon of `board answer entry` is spawned with a kill timeout of 200 s, so it outlives all the waits of the test (at most 160 s together). The mutated run of `board answer entry` (no wake) waits up to 60 s for a ship that never comes, with the daemon still alive. That is expected, and the whole run stays inside the test's own 230 s timeout and the 300 s cap.
6. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"board-controls","task":"t1","claim":"Each open question on a Needs answer card has a Follow advice button, an Answer button and a hidden form with Send and Cancel, and the page carries its token.","test":["node","--test","--test-name-pattern","board controls","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the Follow advice button out of the controls of a question.","find":"<button type=\"button\" class=\"follow\" data-act=\"follow\">Follow advice</button>","replace":"<span class=\"follow\" data-act=\"follow\"></span>"},"status":"passed","evidence":"2026-12-02T23:08:57.834Z test 145 ms, changed run exit 1"},
  {"id":"board-script","task":"t1","claim":"The page's script posts the card's repo, plan and question with the page's token, shows the reply's lines or the reason, and holds a push while a reply form is open.","test":["node","--test","--test-name-pattern","board script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Send the post without the X-Selfwind-Token header.","find":"'X-Selfwind-Token': token","replace":"'X-Selfwind-Other': token"},"status":"passed","evidence":"2026-12-02T23:08:58.090Z test 128 ms, changed run exit 1"},
  {"id":"server-answer","task":"t2","claim":"A post from the board page with its token reaches the answer handler, gets 200 or 409 after the reply, and refreshes the open pages at once.","test":["node","--test","--test-name-pattern","server answer","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave out the call of changed() after an answer that went through.","find":"          changed();","replace":"          void 0;"},"status":"passed","evidence":"2026-12-02T23:09:01.467Z test 215 ms, changed run exit 1"},
  {"id":"server-guard","task":"t2","claim":"A post without the page's token, without the board's origin, or with another body than small JSON never reaches the answer handler.","test":["node","--test","--test-name-pattern","server guard","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Accept a post whose token does not match.","find":"|| !timingSafeEqual(given, want)","replace":"|| false"},"status":"passed","evidence":"2026-12-02T23:09:01.765Z test 159 ms, changed run exit 1"},
  {"id":"server-host","task":"t2","claim":"A request under another host name than 127.0.0.1 or localhost with the board's port is refused on every route.","test":["node","--test","--test-name-pattern","server host","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Let a request with any Host header through.","find":"if (!allowedHost(req.headers.host))","replace":"if (false)"},"status":"passed","evidence":"2026-12-02T23:09:02.043Z test 138 ms, changed run exit 1"},
  {"id":"board-answer-same","task":"t3","claim":"An answer from the board leaves the questions file and the ledger as selfwind answer with --accept or with the same text leaves them.","test":["node","--test","--test-name-pattern","board answer same","test/boardanswer.test.ts"],"mutation":{"file":"src/boardanswer.ts","intent":"Take the recommendation even when the request carries a text.","find":"text: 'accept' in body ? null : (body.text as string)","replace":"text: null"},"status":"passed","evidence":"2026-12-02T23:09:02.643Z test 301 ms, changed run exit 1"},
  {"id":"board-answer-refuses","task":"t3","claim":"A request with a bad shape, a bad id, an unlisted repo or a refused answer gets its reason and writes nothing.","test":["node","--test","--test-name-pattern","board answer refuses","test/boardanswer.test.ts"],"mutation":{"file":"src/boardanswer.ts","intent":"Answer in the posted repo without checking that it is on the list.","find":"const listed = repos.find((r) => sameRepo(r.path, repo));","replace":"const listed = repos.find((r) => sameRepo(r.path, repo)) ?? { path: repo, branch: '' };"},"status":"passed","evidence":"2026-12-02T23:09:02.930Z test 148 ms, changed run exit 1"},
  {"id":"board-answer-wakes","task":"t3","claim":"The board wakes the daemon once when no question of the plan stays open, and not while one does.","test":["node","--test","--test-name-pattern","board answer wakes","test/boardanswer.test.ts"],"mutation":{"file":"src/boardanswer.ts","intent":"Wake the daemon after every answer, also while a question stays open.","find":"if (r.open.length === 0) {","replace":"if (r.open.length >= 0) {"},"status":"passed","evidence":"2026-12-02T23:09:03.200Z test 134 ms, changed run exit 1"},
  {"id":"board-answer-action","task":"t3","claim":"An answer to a manual action gives the same lines that selfwind answer prints: the act command for a script answer, and the indented steps otherwise.","test":["node","--test","--test-name-pattern","board answer action","test/boardanswer.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Give the steps of a do it yourself answer without the two spaces in front.","find":"...action.steps.map((s) => `  ${s}`)","replace":"...action.steps.map((s) => `${s}`)"},"status":"passed","evidence":"2026-12-02T23:09:03.815Z test 312 ms, changed run exit 1"},
  {"id":"board-answer-entry","task":"t4","claim":"Through the real daemon, an answer posted as the board page posts it writes the questions file and the ledger, moves the card out of Needs answer, and wakes the daemon to carry the plan on at once.","test":["node","--test","--test-name-pattern","board answer entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Give the answer route a wake that does nothing.","find":"answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })","replace":"answer: async (body) => boardAnswer(home, body, () => {})"},"status":"passed","evidence":"2026-12-02T23:10:07.675Z test 2486 ms, changed run exit 1"},
  {"id":"doc-board-answers","task":"t5","claim":"docs/commands.md says that the board answers as selfwind answer does and that a manual action still runs in the terminal.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say again that the board only shows and that you answer in the terminal.","find":"It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more.","replace":"It only shows: you answer in the terminal."},"status":"passed","evidence":"2026-12-02T23:10:07.901Z test 113 ms, changed run exit 1"},
  {"id":"readme-board-answers","task":"t5","claim":"The README's Status says that you answer on the board or in the terminal.","test":["node","--test","--test-name-pattern","short readme","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Say again in Status that the board only shows the work and that you answer in the terminal.","find":"You answer its questions on the board or in the terminal, and a manual action still runs in the terminal.","replace":"It only shows the work: you answer in the terminal."},"status":"passed","evidence":"2026-12-02T23:10:08.127Z test 108 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Can any request reach `opts.answer` without the right `Host`, the right `Origin`, the page's token and a small JSON body? Does any answer carry an `Access-Control-*` header?
- Does the board call `answer()` of `src/cmd/answer.ts` rather than copy it, with the listed repo's path as root, never the posted text? No test can tell these two apart, so this question is the check of that rule.
- Does `selfwind answer` print exactly what it printed before? Do `test/answer.test.ts` and `test/action-question.test.ts` pass unchanged?
- Does anything on the board run `selfwind act`, start a queue or a session, or knock the daemon's endpoint? Is the wake a direct `daemon?.wake()`, called only when no question stays open?
- Is every text from disk or from a reply put in the page through `escapeHtml` or `textContent`, never `innerHTML`, except the pushed fragment?
- Does every pinned text still stand exactly once? Do the three replaced ones have their lines under `## Replaced` in plans 0027 and 0033, in the same commit?
- Does `--once` print exactly what it printed before? Did a test that exists change anywhere but in `board page`, `DOC` and `REST`? Do the existing calls of `startDaemonCli` still pass two arguments and keep the 60 s timeout?
- Does any test start a daemon without a fresh home and `SELFWIND_BOARD_PORT=0`, or leave a process, server or directory behind?
- Did anything change outside the owned files, and is anything in the diff secret-shaped?

Hand over: the plan file and git are the whole state. After the ship, the owner opens the board, clicks Follow advice on a parked plan, and sees the card leave Needs answer and the line say what happened.

Left out on purpose, with the reason:

- **No knock on its own endpoint.** The route runs in the daemon's process, so `daemon.wake()` is direct. A knock would only add a round trip through a pipe.
- **No change to an answer once it is given, and no removal.** The goal leaves them out. `answerQuestion` already refuses a second answer.
- **No run of `selfwind act` from the page.** A manual action stays a terminal command that only a human starts. The page shows the command to copy.
- **No login.** The board listens on 127.0.0.1 only. The token, the origin check and the host check keep other web sites out.

Next plans, in order: parts 3 to 5 of the board (plans 0035 to 0037), each already started as a goal.
