# Plan 0036: the board, part 4 of 5: open a plan

## Goal

You can open a plan on the board that the daemon serves on 127.0.0.1. Click a card, or press Enter on a focused card, and the card gets a yellow ring (`--yellow`, #FFD166). A panel then shows that plan. The panel has the plan's title, its repo, its plan id and its lane. It has three numbers in IBM Plex Mono: tokens, wall clock and human touches, with the number of sessions next to them. The numbers come from `summary` in `src/ledger.ts`, run over `.selfwind/ledger.jsonl` of the plan's repo. Below the numbers come the plan's checkpoints with their state, and then the text of `plans/<plan id>.md`. While no plan is written yet, the panel shows the goal file instead. All of this text is escaped on the server, so it shows as text and never runs as HTML. The panel comes from one new read-only route, `GET /plan`. The page fetches it again on every push and every 10 s while a plan is open. The route refuses a repo that is not on the list, an id that is not valid, and a plan that is not on the board. A shipped plan is not on the board, so the panel never shows history. The ledger format, the commands and their output stay as they are. Nothing on the panel writes or edits anything.

The goal's open points are settled from the code:

- **Wall clock for a plan that is not shipped.** The board only shows plans that are not shipped, and only a `shipped` line carries a start, so there is no honest elapsed time to show. The panel shows `wall_ms` of `summary`: the wall time of the plan's sessions, added up. Its label is `wall clock in sessions`, and its `title` says: `The wall time of its sessions added up. Sessions that ran side by side each count.` It is written as `42s`, `3m 05s` or `1h 02m`.
- **When numbers show.** Planner sessions (`src/cmd/start.ts`) and plan reviews (`src/planreview.ts`) write session lines under the plan id, so even a goal can have spent tokens. The numbers show when the ledger has at least one session line or touch line for the plan. Otherwise the panel says `No numbers yet: the ledger has no line for this plan.` A goal with no session behind it shows the goal and no numbers.
- **How much of the plan to show, and how.** The panel shows the whole file, with no dependency:
  - **Checkpoints.** Their list comes first, read with `loadPlan`, so the state shows at a glance.
  - **Which copy.** The text is the copy on the plan's branch `selfwind/<id>` when there is one, because that is where checkpoints turn `done` (as in `progressOf`). Otherwise it is the copy in the root.
  - **Rendering.** A small renderer, `markdownHtml`, escapes every line first. Only then does it add a fixed set of tags: headings, paragraphs, flat lists, fenced blocks, code spans and bold. Fenced blocks such as the JSON of a plan sit in scroll boxes. Links stay text.
- **Where the panel sits.** On a wide window it is a sticky column to the right of the lanes. At 900 px wide or less it is a sheet fixed to the bottom of the window, at most 60% of the window high, that scrolls on its own. So a click shows the panel without any scrolling. The panel has a Close button.

Left alone:
- writing anything, and editing a plan;
- shipped plans and history;
- charts;
- the ledger format, every command and its output;
- the docs;
- a new goal from the page and the seats panel (parts 3 and 5).

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0036-board-part-4-of-5-open-a-plan-issue-57`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - The page's CSS and script are plain text inside `src/board.ts`. No `${` reaches a template literal unless you mean it. The script is classic browser JavaScript: no modules, no imports, no template literals, no arrow functions.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run` or `selfwind act`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`. It starts with a fresh home as `HOME` and `USERPROFILE`, with `SELFWIND_BOARD_PORT` set to `0` and only repos the test made, through the helpers `startDaemonCli` and `stopDaemon` that are already there.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts. Each stays in its file exactly as it is, exactly once. This plan changes none of them, so it adds no Replaced line.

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
<button type="button" class="follow" data-act="follow">Follow advice</button>
'X-Selfwind-Token': token
```

`src/boardserver.ts`:

```text
server.listen(opts.port, '127.0.0.1', () => {
if (text !== undefined) push(s, text);
if (streams.size > 0) changed(); }, tickMs);
if (watchers.has(dir) || !existsSync(dir)) continue;
const ended = [...streams].map((s) => new Promise<void>((r) => { s.res.end(() => r()); }));
const onError = (e: Error): void => reject(e);
          changed();
|| !timingSafeEqual(given, want)
if (!allowedHost(req.headers.host))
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
answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); })
```

- What exists, read on 2026-12-03 with main at commit d5f0cf3. Part 3 (plan 0035) was reverted, so `src/board.ts` is as plan 0034 left it.
  - **`src/board.ts`:**
    - It exports `escapeHtml`, `titleOf(root, id)` and `progressOf(root, id)`.
    - `titleOf` takes the plan's first `# ` line without a leading `Plan <x>: `, or else the goal's first sentence.
    - `progressOf` reads the plan from `git(root, ['show', `${branchName(id)}:plans/${id}.md`])`.
    - `cardHtml` ends a card's open tag with `data-state="<state>">`.
    - `pageHtml(token)` holds `<main id="board"><p class="empty">Loading the board…</p></main>` on a line of its own.
    - `CSS` is an array of strings, one rule per string, joined by `\n`. So each rule is one line of the page. Its `.card` line is today `.card { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 #0E0C24; }`. The mono stack is `'IBM Plex Mono', ui-monospace, Consolas, monospace`. CSS has no `@media` rule yet.
    - `SCRIPT` sets `board.innerHTML` in `events.onmessage` and in `showHeld`.
    - The click listener on `board` returns at once when `e.target.closest('button[data-act]')` is `null`.
  - **`test/board.test.ts`:**
    - `board lanes` asserts three card open tags that end in `data-state="…">`.
    - It has the helpers `git(cwd, args)`, `json(value)`, `makeRepo()` and `planOf(done)`. `planOf(done)` writes a valid plan with one checkpoint `c<n>` titled `Checkpoint c<n>` per entry. A `true` entry is `done` with the commit `abc1234` and a `passed` criterion with `find`, `replace` and `evidence`. A `false` entry is `open`. Its title line is `# Plan planof` and its goal line is `Test goal.`.
    - `fakeNode`, `fakeEvent`, `within` and `boardRig` fake the DOM for `board script`. `boardRig` builds the context `{ document, EventSource, location, JSON, fetch }`, and its `document.getElementById` knows `board`, `offline` and `said`. Its `fetch(url, init)` records `{ url, init }` in `posts` and gives `{ json: () => state.reply }`, or rejects when `state.reject` is set.
  - **`src/boardserver.ts`:**
    - Routes live in a `Map` keyed `'<METHOD> <pathname>'`.
    - `send(res, status, type, body)` sets no-store.
    - The host check runs before the route lookup.
    - A handler that throws gives 500 with its message.
    - `changed()` refreshes the open event streams after `debounceMs`, and each refresh calls `fragment`.
  - **`test/boardserver.test.ts`:** it has `openStream(url)`, whose `next(ms)` gives the next event or `null` on a timeout, plus `pause(ms)` and `raw(port, method, path, headers, body)`.
  - **`src/ledger.ts`:**
    - `read(file)` gives `[]` for a missing file and skips bad lines.
    - `summary(entries, plan)` gives `{ tokens, in, out, cache_read, cache_write, wall_ms, touches, sessions }`.
    - `append(file, entry)` writes one valid line.
  - **`src/overview.ts`:** `viewRepo(repo)` gives `{ repo, branch, error, plans }`, with only the plans that are not shipped. Each `PlanStatus` has an `id` and a `state` (the lane).
  - **`src/status.ts`:**
    - A plan is `Shipped` when its root plan file checks clean and every checkpoint is `done`, with its commit in the history of `HEAD`.
    - A plan id comes from any of `plans/<id>.questions.json`, `plans/<id>.goal.txt` and `plans/<id>.md`. So a plan with only a questions file is on the board, in `Needs answer` while one of its questions has `answer: null`.
  - **Small helpers:**
    - `src/repos.ts`: `readRepos(home)` throws when the list cannot be read, and `sameRepo(a, b)` compares paths.
    - `src/cmd/answer.ts`: `export const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/`.
    - `src/align.ts`: `goalFile(id)` is `plans/<id>.goal.txt`. A question is `{ id, question, recommendation, answer, asked_at, answered_at }`.
    - `src/plan.ts`: `loadPlan(text)` gives `{ plan, errors }`. `plan` is `null` when the sections or a JSON block cannot be read, and it is a plan, with `errors`, when only the checks fail. A checkpoint has `id`, `title` and `status`.
  - **`src/cmd/daemon.ts`:** `main` starts the board with one `startBoard({ … })` call on one line, which already holds `page: pageHtml`, the fragment, `watched` and `answer`.
  - **`test/daemon-cmd.test.ts`:**
    - It has `planFor(task)`, whose text holds the line `Test goal.`, plus `makeRepo(files)`, whose `.gitignore` ignores `.selfwind/`.
    - It also has `homeDir`, `cliEnv`, `removeDir`, `waitUntil`, `within`, `boardUrl(out)`, `startDaemonCli(home, port, timeoutMs = 60000)` and `stopDaemon(child)`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/board.ts: focusable cards, the yellow ring, the plan panel in the page and the script that opens it","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/boardserver.ts: a read-only GET /plan route","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"src/boardplan.ts: the plan panel from the ledger summary and the plan or goal file, escaped","owns":["src/boardplan.ts","test/boardplan.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The daemon serves the plan panel","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t2","t3"],"why":"The daemon passes planPanel from src/boardplan.ts (t3) as the plan option of startBoard (t2), and its test fetches GET /plan from the real daemon."}
]
```

### t1

`src/board.ts` changes in `cardHtml`, `pageHtml`, `CSS` and `SCRIPT`. Every pinned line stays exactly once.

Cards and page (`board panel`):
- A card's open tag ends in `data-state="<state>" tabindex="0">`, so every card can take the keyboard focus. Nothing else in the fragment changes.
- `pageHtml(token)` replaces the line of `<main …>` with these four lines, in this order, joined by `\n` like the other lines:

  ```text
  <div class="view">
  <main id="board"><p class="empty">Loading the board…</p></main>
  <aside id="plan" class="plan" aria-label="Plan" hidden><button type="button" class="reply" data-act="close">Close</button><div id="plan-body"></div></aside>
  </div>
  ```

- The `.card` line of `CSS` becomes the first line below. The other lines below are added to `CSS`, each as one string, so each is exactly one line of the page. The `@media` line stands after the `.plan` line. No rule adds an `http` address.

  ```text
  .card { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 #0E0C24; cursor: pointer; }
  .card[aria-current="true"] { outline: 4px solid var(--yellow); outline-offset: 3px; }
  .view { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; align-items: start; }
  .view:has(> .plan:not([hidden])) { grid-template-columns: minmax(0, 1fr) minmax(320px, 420px); }
  .plan { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 16px; box-shadow: 5px 5px 0 var(--yellow); display: flex; flex-direction: column; gap: 12px; position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow-y: auto; overflow-wrap: anywhere; }
  @media (max-width: 900px) { .view:has(> .plan:not([hidden])) { grid-template-columns: minmax(0, 1fr); } .plan { position: fixed; left: 0; right: 0; bottom: 0; top: auto; max-height: 60vh; border-radius: 10px 10px 0 0; z-index: 10; } }
  .plan-title { font-size: 20px; font-weight: 800; margin: 0; }
  .plan-meta { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); margin: 0; }
  .numbers { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
  .num dt { font-size: 12px; color: var(--muted); }
  .num dd { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 22px; font-weight: 600; color: var(--text); margin: 0; }
  .none, .from { color: var(--muted); font-size: 13px; margin: 0; }
  .checkpoints { margin: 0; padding-left: 20px; }
  .cp-state { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; }
  .checkpoints li[data-status="done"] .cp-state { color: var(--green); }
  .md { font-size: 14px; }
  .md code { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; }
  .md pre { background: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; max-height: 16em; }
  ```

Script (`board select`). It keeps everything it does today. It adds the DOM calls below to the ones that plan 0034 named, and only these:
- `document.getElementById('plan' | 'plan-body')`;
- `board.addEventListener('keydown', f)` and `panel.addEventListener('click', f)`;
- `e.key`;
- `el.setAttribute('aria-current', 'true')` and `el.removeAttribute('aria-current')`;
- `board.querySelectorAll('article.card')`, walked with an index loop;
- `fetch(url)` with one argument, and on its result `r.ok` and `r.text()`;
- `encodeURIComponent`;
- `setInterval(f, 10000)`.

Behaviour:
- **State.** The script holds `pick` (`{ repo, id }` or `null`) and `chosen` (the ringed element or `null`).
- **paint(html).** It sets `board.innerHTML = html` and then marks. `events.onmessage` and the held fragment both go through `paint` instead of setting `innerHTML` themselves.
- **Mark.** Nothing happens when `pick` is `null`: no card is ringed and nothing is fetched. Otherwise the script walks `board.querySelectorAll('article.card')`. The first card whose `data-repo` and `data-id` equal `pick` gets `aria-current="true"`, becomes `chosen`, and the panel loads. When no card matches (the plan shipped or left the list), the panel closes.
- **Select(card).** It removes `aria-current` from `chosen`, if there is one. It sets `aria-current="true"` on `card`, which becomes `chosen`. It sets `pick` from the card's `data-repo` and `data-id`, sets `panel.hidden = false` and `planBody.textContent = 'Loading the plan…'`, and loads the panel.
- **Load.** It keeps `asked = pick` and calls `fetch('/plan?repo=' + encodeURIComponent(asked.repo) + '&id=' + encodeURIComponent(asked.id))`, then `r.text()`.
  - When `pick !== asked` by the time the text arrives, nothing changes.
  - Otherwise, when `r.ok` it sets `planBody.innerHTML` to the text, and when not it sets `planBody.textContent` to the text.
  - A rejected fetch sets `planBody.textContent = 'The board cannot reach the daemon.'`, when `pick` is still `asked`.
- **Close.** It removes `aria-current` from `chosen`, sets `chosen` and `pick` to `null`, `panel.hidden = true` and `planBody.textContent = ''`.
- **A click on the board.** When `e.target.closest('button[data-act]')` gives a button, the answer controls work as today. Otherwise, when `e.target.closest('[data-question]')` is `null` and `e.target.closest('article.card')` gives a card, that card is selected.
- **A keydown on the board.** When `e.key === 'Enter'` and `e.target.closest('article.card') === e.target`, it calls `e.preventDefault()` and selects `e.target`. Any other key, or Enter on an element inside a card, does nothing.
- **A click on the panel.** When `e.target.closest('button[data-act="close"]')` gives an element, the panel closes.
- **The interval.** `setInterval(f, 10000)` runs once at start. `f` loads the panel when `pick` is not `null`, and does nothing otherwise.

Changes to `test/board.test.ts`, and only these:
- In `board lanes`, the three card open tags it asserts end in `data-state="…" tabindex="0">`.
- `fakeNode` gets `setAttribute(name, value)` and `removeAttribute(name)`, which change the attributes that `getAttribute` reads.
- `boardRig`:
  - its `getElementById` also knows `plan` (hidden at first, with an `addEventListener` that records its handlers) and `plan-body`;
  - `board` gets `querySelectorAll('article.card')`, giving a list that the test sets;
  - the context gets a fake `setInterval` that records its function and delay;
  - its `fetch(...args)` sends a url that starts with `/plan` to a second fake, and every other url to the fake of today, unchanged. The second fake records `{ url, count }` in a list `plans`, where `count` is the number of arguments. It answers from `state.plan`:
    - `{ ok, body }` gives `Promise.resolve({ ok, text: () => Promise.resolve(body) })`;
    - `'reject'` gives `Promise.reject(new Error('down'))`;
    - `'hold'` gives a promise whose resolve function it pushes onto a list `held`, so the test resolves it later with a reply of the same shape.

  `board script` passes unchanged.

Tests:
- `board panel`:
  - Every card of `boardHtml`, in each lane, holds `tabindex="0"` right before the `>` of its open tag.
  - `pageHtml('tok')` holds the four lines above, joined by `\n`.
  - Each of the 18 CSS lines above is exactly one line of `pageHtml('tok').split('\n')`, and the `@media` line comes after the `.plan {` line.
  - The test `board page` still passes.
- `board select`, through `boardRig` with fake cards A (`C:\r`, `0001-a`) and B (`C:\r`, `0002-b`), each with a `closest` that the test sets:
  - **No pick.** Before any card is selected, a push whose `querySelectorAll` gives A sets `board.innerHTML` to the pushed text, leaves A without `aria-current` and adds nothing to `plans`. The interval's function, called then, adds nothing to `plans` either.
  - **Click.** A click whose target finds only A as `article.card` sets A's `aria-current` to `true` and `plan.hidden` to false. It adds one entry to `plans`, with the url `/plan?repo=C%3A%5Cr&id=0001-a` and `count` 1. The reply `{ ok: true, body: '<h2>T</h2>' }` sets `plan-body.innerHTML` to `<h2>T</h2>`.
  - **Refusal.** A reply `{ ok: false, body: 'not on the board: 0001-a' }` sets `plan-body.textContent` to that text. `'reject'` sets it to `The board cannot reach the daemon.`
  - **No selection.** A click that finds a `button[data-act]` posts as before and adds nothing to `plans`. So does a click that finds a `[data-question]`.
  - **Keys.** Enter on target B, where B's `closest('article.card')` is B, calls `preventDefault` once, rings B and removes A's `aria-current`. The key `a`, and Enter on a target whose `closest('article.card')` is B but which is not B, add nothing to `plans`.
  - **Stale reply.** A fetch for A under `'hold'` is resolved with `{ ok: true, text: () => Promise.resolve('<p>old</p>') }` after B was selected. It does not change `plan-body`.
  - **Push.** With B selected, a push whose `querySelectorAll` gives a new fake B' with B's attributes rings B' and fetches `/plan` for `0002-b`. A push whose list is empty hides the panel and adds nothing to `plans`.
  - **Interval.** The delay is `10000`. Its function fetches `/plan` while a plan is selected.
  - **Close.** With B selected and `plan-body` showing a reply, a click on the panel whose target finds a `button[data-act="close"]` hides the panel, removes B's `aria-current` and sets `plan-body.textContent` to `''`. After it, the interval's function adds nothing to `plans`.

### t2

`src/boardserver.ts` changes. Every pinned line stays exactly once, and the new code calls no `changed()`.

```ts
export interface PlanReply { status: number; body: string }
export interface BoardOptions {
  // as today, with:
  plan?: (repo: string | null, id: string | null) => Promise<PlanReply>;
}
```

- `GET /plan` is in the route map only when `opts.plan` is given. Without it, `GET /plan` is 404.
- The route calls `await opts.plan(url.searchParams.get('repo'), url.searchParams.get('id'))` and sends `r.status` with `r.body`. The type is `text/html; charset=utf-8` when the status is 200 and `text/plain; charset=utf-8` otherwise, always with no-store.
- It reads no body, checks no token (it writes nothing, and the host check already keeps other host names out) and calls no `changed()`.
- Another method on `/plan` gives 405. A throw gives 500, as for every route.

Test `server plan`, with `debounceMs` 50, a `fragment` that counts its calls, and a handler that records its arguments and gives the reply that the test sets, or throws when the test says so:
- `GET /plan?repo=C%3A%5Cr&id=0001-a` hands `('C:\\r', '0001-a')` to the handler. A reply of 200 with `<p>x</p>` comes back with status 200, `text/html; charset=utf-8` and that body.
- `GET /plan` hands `(null, null)` to the handler.
- The reply `{ status: 404, body: 'not on the repo list: x' }` comes back as 404 with `text/plain; charset=utf-8` and that body.
- A handler that throws `new Error('plan failed')` gives 500 with `text/plain; charset=utf-8` and the body `plan failed`.
- `POST /plan` gives 405.
- A `GET /plan` sent through `node:http` with `Host: evil.example:<port>` gives 403, and the handler is not called.
- **No body read.** A `GET /plan` sent through `node:http` with the header `Content-Length: 10`, whose headers are flushed and whose body is never sent, gets its 200 within 3000 ms. The test then destroys that request.
- **No refresh.** With an event stream open through `openStream` and its first event read, a `GET /plan` that gives 200 is followed by `next(1000)` giving `null`, and the count of `fragment` calls is the same 600 ms after the reply as before the request.
- A server without `plan` gives 404 for `GET /plan`.
- Every answer above has `cache-control: no-store`.

### t3

`src/boardplan.ts` is new. It imports:
- `readRepos` and `sameRepo` from `src/repos.ts`;
- `viewRepo` from `src/overview.ts`;
- `PLAN_ID` from `src/cmd/answer.ts`;
- `read`, `ledgerFile` and `summary` from `src/ledger.ts`;
- `escapeHtml` and `titleOf` from `src/board.ts`;
- `goalFile` from `src/align.ts`;
- `git` and `branchName` from `src/tree.ts`;
- `loadPlan` from `src/plan.ts`.

It writes nothing and knocks no endpoint.

```ts
export interface PanelReply { status: number; body: string }
export function duration(ms: number): string
export function markdownHtml(text: string): string
export function planPanel(home: string, repo: string | null, id: string | null): PanelReply
```

`duration(ms)` rounds to whole seconds `s`. Below 60 it gives `<s>s`. Below 3600 it gives `<m>m <ss>s`, with the seconds padded to 2. Otherwise it gives `<h>h <mm>m`, with the minutes padded to 2. Examples: `0` gives `0s`, `59499` gives `59s`, `61000` gives `1m 01s`, `3600000` gives `1h 00m`, and `3661000` gives `1h 01m`. (`plan panel numbers`)

`markdownHtml(text)` splits on `/\r?\n/`. It escapes every piece of text with `escapeHtml` before it adds any tag, adds no other tag than these, and joins the blocks with no text between them (`plan panel text`):
- A line whose trimmed text starts with three backticks opens a fenced block, and the next such line closes it. The lines in between, blank ones too, are escaped, joined by `\n` and put in `<pre><code>…</code></pre>`. The info word is dropped. A fence that is never closed runs to the end.
- `# ` gives `<h3>`, `## ` gives `<h4>`, and `### ` up to `###### ` give `<h5>`.
- A fence line or a heading ends the open paragraph or list.
- A line matching `/^\s*[-*] /` is an item of a `<ul>`, and a line matching `/^\s*\d+\. /` is an item of an `<ol>`. Items next to each other of the same kind share one list. An item of the other kind ends the list and starts a new one.
- A line that starts with two or more spaces while a list is open joins the last item, after one space.
- A blank line ends the open paragraph or list. Other lines join one `<p>`, with one space between them.
- Inline, in the escaped text: `` `x` `` gives `<code>x</code>`, and `**x**` outside a code span gives `<strong>x</strong>`. Links stay text.
- Example 1: `# T`, ``, `One`, ``two **b** `c` ``, ``, `- a`, `  more`, `- b`, `1. x`, ``, a fence `json` with `{"a": "<"}`, joined by `\n`, gives exactly this:

  ```text
  <h3>T</h3><p>One two <strong>b</strong> <code>c</code></p><ul><li>a more</li><li>b</li></ul><ol><li>x</li></ol><pre><code>{&quot;a&quot;: &quot;&lt;&quot;}</code></pre>
  ```

- Example 2: `## Two`, `#### Four`, `###### Six`, `* a`, `* b`, `1. x`, `2. y`, ``, `First`, `second [a](http://x)`, a fence line `` ```ts ``, `<a>`, ``, `b`, a fence line `` ``` ``, a fence line `` ``` ``, `open`, `never`. Joined by `\r\n`, and joined by `\n`, both give exactly this, where each `\n` stands for one line break:

  ```text
  <h4>Two</h4><h5>Four</h5><h5>Six</h5><ul><li>a</li><li>b</li></ul><ol><li>x</li><li>y</li></ol><p>First second [a](http://x)</p><pre><code>&lt;a&gt;\n\nb</code></pre><pre><code>open\nnever</code></pre>
  ```

`planPanel(home, repo, id)` checks in this order. The first check that fails gives its reply, as plain text that is not escaped (`plan panel refuses`):
1. `repo` or `id` is `null`: 400 `the request names repo and id`.
2. `id` does not match `PLAN_ID`: 400 `invalid plan id: <id>`.
3. `readRepos(home)` throws: 404 `cannot read the repo list: <message>`.
4. No listed repo is `sameRepo` with `repo`: 404 `not on the repo list: <repo>`.
5. `viewRepo(listed)` gives an error: 404 `cannot read: <error>`.
6. No plan in its `plans` has the id: 404 `not on the board: <id>`. This covers shipped plans.

From here on, `root` is the listed repo's `path`, never the text that was sent. On success the reply is 200, with these parts in this order (`plan panel numbers`, `plan panel text`):
1. `<h2 class="plan-title"><escaped titleOf(root, id)></h2>`.
2. `<p class="plan-meta"><span class="repo"><escaped root></span> <span class="id"><escaped id></span> <span class="lane"><escaped lane></span></p>`, where the lane is the plan's `state`.
3. The numbers, from `s = summary(read(ledgerFile(root)), id)`.
   - When `s.sessions + s.touches > 0`, it is this text on one line:

     ```text
     <dl class="numbers"><div class="num"><dt>tokens</dt><dd data-num="tokens">TOKENS</dd></div><div class="num"><dt title="The wall time of its sessions added up. Sessions that ran side by side each count.">wall clock in sessions</dt><dd data-num="wall">WALL</dd></div><div class="num"><dt>human touches</dt><dd data-num="touches">TOUCHES</dd></div><div class="num"><dt>sessions</dt><dd data-num="sessions">SESSIONS</dd></div></dl>
     ```

     The placeholders are `TOKENS` = `s.tokens.toLocaleString('en-US')`, `WALL` = `duration(s.wall_ms)`, `TOUCHES` = `s.touches` and `SESSIONS` = `s.sessions`.
   - Otherwise it is `<p class="none">No numbers yet: the ledger has no line for this plan.</p>`.
4. The source and its text, in this order of trial:
   - The plan file on the branch, from `git(root, ['show', `${branchName(id)}:plans/${id}.md`])`: `<p class="from">plans/<id>.md on selfwind/<id></p>`.
   - Otherwise the root's `plans/<id>.md`: `<p class="from">plans/<id>.md</p>`.
   - Otherwise the root's `goalFile(id)`: `<p class="from">plans/<id>.goal.txt: no plan yet</p>`.
   - Otherwise `<p class="from">no plan and no goal file</p>`, and the reply ends there: parts 5 and 6 are left out.

   The id in these lines is escaped.
5. For a plan text, when `loadPlan` gives a plan that is not `null` and has at least one checkpoint, the checkpoints list. A plan with check errors still gives its list. A `null` plan, or a goal text, gives no list. The list is `<ol class="checkpoints">` holding one `<li data-status="<status>"><span class="id"><id></span> <title> <span class="cp-state"><status></span></li>` per checkpoint, each field turned into text with `String` and escaped.
6. `<div class="md">` holding `markdownHtml(text)` and then `</div>`.

Tests in `test/boardplan.test.ts`:
- **Fixtures.** The file copies `git`, `json`, `makeRepo` and `planOf` from `test/board.test.ts` (copied, not imported). The copy of `makeRepo` makes its directory with the prefix `selfwind-plan-a&b-`, so the repo path holds `&`. Each test has a fresh home, and the repo is listed with `writeRepos`. Ledger lines are written with `append(ledgerFile(root), …)`.
- `plan panel numbers`:
  - Plan `0001-a` has `planOf([false])` as its root plan file and these ledger lines:
    - a session with `in` 1000, `out` 200, `cache_read` 30000, `cache_write` 4 and `wall_ms` 61000;
    - a session with 5, 5, 0, 0 and 2000;
    - one touch;
    - a session and a touch of plan `0009-z`.
  - The panel shows the tokens, the sessions and the touches that `summary(read(ledgerFile(root)), '0001-a')` gives, as `TOKENS`, `SESSIONS` and `TOUCHES`. In literal form that is `data-num="tokens">31,214<`, `data-num="wall">1m 03s<`, `data-num="touches">1<` and `data-num="sessions">2<`. It also shows the label `wall clock in sessions` with its `title`, and `<h2 class="plan-title">Plan planof</h2>`.
  - It holds exactly `<p class="plan-meta"><span class="repo">` + `escapeHtml(root)` + `</span> <span class="id">0001-a</span> <span class="lane">Ready</span></p>`. That text holds `a&amp;b`, and the body holds no `a&b`.
  - Goal-only `0003-c`, with no ledger line, holds the `No numbers yet` line and no `data-num`.
  - Goal-only `0004-d`, with one touch and no session, shows tokens `0`, wall `0s`, touches `1` and sessions `0`.
  - Goal-only `0007-g`, with one session (`in` 10, the rest 0, `wall_ms` 5000) and no touch, shows tokens `10`, wall `5s`, touches `0` and sessions `1`.
  - The `duration` examples above.
- `plan panel text`:
  - `markdownHtml` of example 1 gives exactly its text. Example 2, joined by `\r\n` and joined by `\n`, gives exactly its text both times, and holds no `<a`.
  - The root plan of `0001-a` is `planOf([false])` with these changes:
    - its title line `# Plan planof` becomes `# Plan 0001: <b>a</b> & co`;
    - `Checkpoint c1` becomes `Check <i>c1</i> & co`;
    - its goal line `Test goal.` is replaced by these lines:
      - ``Ship <b>it</b> & `<u>` <script>alert(1)</script>``;
      - a list item `- <img src=x onerror=alert(1)>`;
      - a heading `### <i>H</i>`;
      - a fence holding `<script>`.

    The panel's body holds:
    - `<h2 class="plan-title">&lt;b&gt;a&lt;/b&gt; &amp; co</h2>`;
    - `<li data-status="open"><span class="id">c1</span> Check &lt;i&gt;c1&lt;/i&gt; &amp; co <span class="cp-state">open</span></li>`;
    - `Ship &lt;b&gt;it&lt;/b&gt; &amp; <code>&lt;u&gt;</code> &lt;script&gt;alert(1)&lt;/script&gt;`;
    - `<li>&lt;img src=x onerror=alert(1)&gt;</li>`;
    - `<h5>&lt;i&gt;H&lt;/i&gt;</h5>`;
    - `<pre><code>&lt;script&gt;</code></pre>`;
    - `<p class="from">plans/0001-a.md</p>`.

    It holds none of `<script`, `<img`, `<b>`, `<i>` or `<u>`.
  - Building `0002-b`: the root copy is `planOf([false])` (`c1` open), committed. The branch `selfwind/0002-b` has `planOf([true])` (`c1` done), made as `board progress` does it. The panel holds `plans/0002-b.md on selfwind/0002-b` and `<li data-status="done"><span class="id">c1</span> Checkpoint c1 <span class="cp-state">done</span></li>`.
  - Goal-only `0003-c` with `Make <b>it</b>.\n\nSecond line.` holds `<p class="from">plans/0003-c.goal.txt: no plan yet</p>` and `<div class="md"><p>Make &lt;b&gt;it&lt;/b&gt;.</p><p>Second line.</p></div>`. It has no `<ol class="checkpoints"`.
  - `0006-f` has only `plans/0006-f.questions.json`, holding one question `{ id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null }`. Its panel has status 200, the lane `Needs answer` and `<p class="from">no plan and no goal file</p>`, and holds no `<ol class="checkpoints"` and no `<div class="md">`.
  - `0008-h` has the root plan `planOf([false])` with `"checkpoint": "c1"` replaced by `"checkpoint": "c9"`, so its check fails but `loadPlan` gives a plan. Its panel holds `<li data-status="open"><span class="id">c1</span> Checkpoint c1 <span class="cp-state">open</span></li>`.
  - `0010-j` has the root plan `# Plan j\n\nNo sections.`, so `loadPlan` gives `null`. Its panel holds `<p class="from">plans/0010-j.md</p>` and `<p>No sections.</p>`, and no `<ol class="checkpoints"`.
- `plan panel refuses`. Each of these gives the status and the body named above:
  - `(root, null)`, and `(null, '0001-a')`, each with the listed root and a plan `0001-a` on the board;
  - the ids `../a` and `A1`;
  - an unlisted twin directory that holds the same plan;
  - a home whose `repos.json` holds `{` (the body starts with `cannot read the repo list: `);
  - a listed directory that is not a git repository;
  - the unknown id `0099-x`;
  - a shipped plan `0005-e`, whose root plan file is `planOf([true])` with `abc1234` replaced by the hash that `git(root, ['rev-parse', 'HEAD'])` gives, so `c1` is done with a real commit of the repo and `viewRepo` leaves it out.

  When the platform is `win32`, the listed path in upper case gives 200.

### t4

`src/cmd/daemon.ts` changes in `main` only, plus one import of `planPanel` from `src/boardplan.ts`. Every pinned line stays exactly once, and `--once` prints exactly what it printed before.

- The `startBoard({ … })` call also gets `plan: async (repo, id) => planPanel(home, repo, id)`. It is written on the same line, after `answer: …`. (`board plan entry`)

`test/daemon-cmd.test.ts` gets one new test at the end, and nothing else changes. The test `board plan entry` has the test timeout 120000:
- **Setup.**
  - a fresh home;
  - repo A from `makeRepo`, with `plans/0001-a.md` = `planFor('t1').replace('Test goal.', 'Ship <b>it</b> & more.')` and `plans/0002-b.goal.txt` = `Make <i>this</i>.`;
  - A is listed with the branch `other`, so the daemon skips it and starts no session;
  - `A/.selfwind/ledger.jsonl`, written with `append`, holds two session lines and one touch line for `0001-a`, plus one session line for `0009-z`.

  The daemon starts with `startDaemonCli(home, '0')`, and the test reads the url with `boardUrl`.
- **The plan.** `GET <url>plan?repo=<encodeURIComponent(A)>&id=0001-a` gives 200 with `text/html`. Its body holds:
  - `<h2 class="plan-title">Plan t1</h2>`;
  - the lane `Ready`;
  - `data-num="tokens">` + `s.tokens.toLocaleString('en-US')` + `<`, where `s = summary(read(ledgerFile(A)), '0001-a')`;
  - `data-num="sessions">` + `s.sessions` + `<`;
  - `data-num="touches">` + `s.touches` + `<`;
  - `<p>Ship &lt;b&gt;it&lt;/b&gt; &amp; more.</p>`, and no `<b>`.
- **The goal.** For `id=0002-b`, the body holds `Make &lt;i&gt;this&lt;/i&gt;.` and `No numbers yet`, and no `data-num`.
- **Refused.** A fresh unlisted directory as `repo` gives 404 with a body that starts with `not on the repo list: `. `id=..%2Fx` gives 400 `invalid plan id: ../x`.
- **Clean up.** `finally` stops the daemon with `stopDaemon` before it removes the home and A.

## Checkpoints

```json
[
  {"id":"c1","title":"Open a plan on the board","delivers":"A click or Enter on a card of the board rings it in yellow and opens a panel with the plan's title, repo, id and lane, its tokens, wall clock in sessions, human touches and sessions from the ledger summary, its checkpoints with their state and the text of its plan file or goal, all escaped. The panel follows the page and closes when the plan leaves the board. A repo off the list, a bad id or a plan that is not on the board is refused.","use":["node","--test","--test-name-pattern","board plan entry","test/daemon-cmd.test.ts"],"status":"done","commit":"d1c5bb1d4b6312920d53fa6182cd4d0f64adb308","evidence":"2026-12-03T00:15:53.088Z: 7 of 7 criteria proved. Tokens 4000247, wall clock 519 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/high, t4 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. There is one checkpoint with four tasks. t1, t2 and t3 are built side by side. t4 goes after t2 and t3: the daemon passes `planPanel` (t3) to `startBoard` (t2), and its test fetches `GET /plan` from the real daemon.
2. The driver does the rest in its fixed order: it builds each task in a scratch worktree, promotes the files the task owns, proves the criteria, has a fresh reviewer read the diff, runs the `use` command, and commits.
3. The `use` command is the test `board plan entry`. It starts the real `bin/selfwind.ts daemon` with a throwaway home and one throwaway repo listed with the branch `other`, so no queue and no session start. It then fetches the panel of a plan with ledger lines, the panel of a goal, and two refused requests.
4. No browser runs. The test `board select` runs the page's script against fakes of exactly the DOM calls that t1 names. The owner sees the look, the ring and the bottom sheet of a narrow window the first time they open the board.
5. t1 changes `test/board.test.ts` in three places only: the three card tags of `board lanes` get ` tabindex="0"`, `fakeNode` gets two methods, and `boardRig` gets the fakes for the panel, `querySelectorAll`, `setInterval` and the `/plan` fetch. `board script` itself stays as it is and passes.
6. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"board-panel","task":"t1","claim":"Every card can take the keyboard focus, and the page holds the plan panel beside the lanes, with a yellow ring for the chosen card and a bottom sheet in a narrow window.","test":["node","--test","--test-name-pattern","board panel","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave tabindex off the card's open tag, so a card cannot take the keyboard focus.","find":" tabindex=\"0\">${parts.join('')}","replace":">${parts.join('')}"},"status":"passed","evidence":"2026-12-03T00:15:20.346Z test 131 ms, changed run exit 1"},
  {"id":"board-select","task":"t1","claim":"A click or Enter on a card rings it, fetches its panel and shows the reply as HTML only when it is ok, and the panel follows each push, the interval and the close button.","test":["node","--test","--test-name-pattern","board select","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Select a focused card on any key instead of Enter only.","find":"if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {","replace":"if (e.target.closest('article.card') === e.target) {"},"status":"passed","evidence":"2026-12-03T00:15:20.617Z test 134 ms, changed run exit 1"},
  {"id":"server-plan","task":"t2","claim":"GET /plan hands repo and id to the plan handler and sends its status, with HTML only for 200 and plain text for a refusal.","test":["node","--test","--test-name-pattern","server plan","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Send every reply of GET /plan with status 200, a refusal too.","find":"send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);","replace":"send(res, 200, r.status === 200 ? HTML : TEXT, r.body);"},"status":"passed","evidence":"2026-12-03T00:15:23.964Z test 3179 ms, changed run exit 1"},
  {"id":"plan-panel-numbers","task":"t3","claim":"The panel shows the tokens, wall clock in sessions, human touches and sessions that the ledger summary gives for the plan, and no numbers while the ledger has no line for it.","test":["node","--test","--test-name-pattern","plan panel numbers","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Show the number of sessions in place of the human touches.","find":"<dd data-num=\"touches\">${s.touches}</dd>","replace":"<dd data-num=\"touches\">${s.sessions}</dd>"},"status":"passed","evidence":"2026-12-03T00:15:25.730Z test 1361 ms, changed run exit 1"},
  {"id":"plan-panel-text","task":"t3","claim":"The panel shows the plan file, from the plan's branch when it has one, or else the goal, with its checkpoints and their state, and every HTML tag in that text shows as text.","test":["node","--test","--test-name-pattern","plan panel text","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Put the lines of a paragraph into the panel without escaping them.","find":"para.push(line.trim());","replace":"para.push(raw.trim());"},"status":"passed","evidence":"2026-12-03T00:15:27.368Z test 1249 ms, changed run exit 1"},
  {"id":"plan-panel-refuses","task":"t3","claim":"A request without repo or id, with an invalid id, for a repo that is not on the list, or for a plan that is not on the board is refused with its reason.","test":["node","--test","--test-name-pattern","plan panel refuses","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Take a repo that is not on the list as if it were listed.","find":"const listed = repos.find((r) => sameRepo(r.path, repo));","replace":"const listed = repos.find((r) => sameRepo(r.path, repo)) ?? { path: repo, branch: 'main' };"},"status":"passed","evidence":"2026-12-03T00:15:28.686Z test 750 ms, changed run exit 1"},
  {"id":"board-plan-entry","task":"t4","claim":"Through the real daemon, GET /plan gives the ledger summary and the escaped plan text of a listed plan, the goal without numbers for a plan without a plan file, and refuses an unlisted repo and a bad id.","test":["node","--test","--test-name-pattern","board plan entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the plan handler, so GET /plan is not found.","find":", plan: async (repo, id) => planPanel(home, repo, id) });","replace":"});"},"status":"passed","evidence":"2026-12-03T00:15:29.904Z test 744 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Is every text from disk escaped on the server before it reaches the panel? Does the script set `innerHTML` only from an ok reply of `/plan` and from the pushed fragment, and use `textContent` for everything else?
- Does `markdownHtml` escape before it adds tags, and add no tag outside its list?
- Does `planPanel` use the listed repo's `path` as root, never the text that was sent? Does it read the ledger only through `read` and `summary`, and refuse every plan that `viewRepo` leaves out?
- Does `GET /plan` write nothing, call no `changed()`, and come only through the host check? Does any route or file write, knock an endpoint, or start a queue?
- Is the wall clock labelled as the sum of session time, with its `title`?
- Does every pinned text still stand exactly once? Did a test that exists change anywhere but in `board lanes`, `fakeNode` and `boardRig`?
- Does `--once` print exactly what it printed before? Does the new daemon test use a fresh home, `SELFWIND_BOARD_PORT=0` and a repo listed with `other`, and does it stop the daemon before it removes directories?
- Did anything change outside the owned files, and is anything in the diff secret-shaped?

Hand over: the plan file and git are the whole state. After the ship, the owner opens the board, clicks a card or tabs to it and presses Enter, and reads the plan's numbers and text in the panel.

Left out on purpose, with the reason:

- **No elapsed time since the start.** The ledger only has a start in the `shipped` line, and the board shows no shipped plans. The sum of session wall time is the honest number, and its label says what it is.
- **No token on `GET /plan`.** The route only reads. The same-origin policy keeps other sites from reading its answer, and the host check stops DNS rebinding, as on every route.
- **No watcher on the repos' `.selfwind` folders.** A ledger line does not change the fragment, so a watcher would push nothing. Instead the page fetches the open panel again on each push and every 10 s.
- **No markdown library and no links.** The goal wants no dependency, and a link would be one more way for a plan text to steer the page.
- **No change to the docs.** The goal names none. Parts 3 and 5 also change the board, and the docs line can follow once in a later plan.

Next plan: part 5 of the board (plan 0037), already started as a goal. Part 3 (plan 0035) was reverted and waits on its question.
