# Plan 0035: the board, part 3 of 5: a new goal from the page

## Goal

The owner can bring in an idea from the board page, with no terminal. A yellow **+ New goal** button at the top of the page opens a New goal panel. In the panel the owner picks a listed repo, types an idea and presses **Show the direction**. The daemon then runs the intake that `selfwind plan` runs today, with the same skill (`skills/plan/SKILL.md`). The intake runs as one-shot sessions instead of an interactive one. It reads the repo and replies with the direction: goal, in, out, works when, parts and open points. The panel shows that direction as plain text and offers three answers:
- **Yes, start it**.
- **Correct it**, with a text field. A correction counts as a yes to the corrected direction.
- **Cancel**, which starts nothing.

On a yes, a second session gets the first exchange and replies with the goals in build order. The daemon writes each one down as `startGoal` in `src/cmd/start.ts` does, wakes the line at once, and the panel names the new plan ids. The new cards appear in Ready.

An intake takes minutes, so the panel shows when one is running, and the owner can close the page. Every intake is kept in `<home>/.selfwind/intake.json`. So a direction that waits for its yes is still there after the page is closed or the daemon restarts, and the page shows it again. A new goal never stops the line and never waits behind a parked plan.

The new routes accept a request only from the board page itself. They use the same guard as the answer route of part 2.

Left alone:
- `selfwind plan` in a terminal: `src/cmd/plan.ts`, `src/adapters/claude-code-open.ts` and `skills/plan/SKILL.md` stay as they are.
- The rules of the intake: it writes no plan and no code, it asks for nothing but the yes, and what it does not know becomes an open point in the goal.
- The planner and the queue.
- The docs.

The goal's open points are settled from the code:

- **How the intake runs without a terminal.** It runs as two one-shot sessions through `startSession` in `src/adapters/claude-code.ts`, with the read-only role `lead` (Read, Grep and Glob).
  - **First session.** Its prompt is the body of the plan skill plus a board brief. The brief names the idea and the root and says: do step 1, reply with the direction only, run no command.
  - **Second session.** It runs on the yes or the correction. Its prompt is the skill, the idea, the direction the first session gave, and the owner's answer. It is told to do step 2 and reply with the goals as one fenced `json` list of strings, in build order.
  - **Untrusted text.** The idea, the direction and the correction are wrapped with `fence()` from `src/brief.ts`.
- **Who writes the goals down.** The daemon does, from the reply of the second session, with `startGoal`, one goal after another in the order of the list. No session gets a tool that writes or runs.
- **Where a waiting direction is kept, and where it shows.** It is kept in `<home>/.selfwind/intake.json`, one JSON list of records. The board already watches that folder. A direction is not a plan and has no plan id, so it shows in the New goal panel and not as a card. On start, the daemon settles what the last daemon left behind:
  - a waiting record stays as it is;
  - a running record turns failed;
  - a writing record turns waiting again, with a note to give the yes again.
- **Seat, model, ledger and the builder.**
  - **Seat and model.** The intake runs on the first pair of `models.intake` from the config of the chosen repo. That falls back to `planner` as `modelsOf` already does. Its deadline is `deadlines.plan`, and it takes the seat that `pickSeat` gives, as `carry` does.
  - **Ledger.** Each session writes one session line to `.selfwind/ledger.jsonl` of that repo, with `plan: ""`, `checkpoint: ""`, `task: <intake id>` and `role: "intake"`. So its tokens and wall clock count toward the seat's use but toward no plan.
  - **Runs beside a build.** It runs inside the daemon process, next to a build that may be running. It is a read-only session that never takes the worker endpoint, so it neither stops the line nor waits for it.
- **What the session is told instead of the start command.** The board brief replaces step 3 and the rule about a human who is not there: it says there is no start command, no command is run, and the owner answers on the board. The terminal's `opening()` in `src/cmd/plan.ts` does not change.
- **Human touch.** The yes on a direction is not a human touch of the plans it starts. It writes no `touch` line. That matches `selfwind plan` in a terminal, whose yes writes none either.
- **Size.** The work fits one plan:
  - checkpoint c1 is the intake without a terminal, behind guarded routes of the real daemon;
  - checkpoint c2 is the panel on the page.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0035-board-part-3-of-5-new-goal-from-the-page`: the name of its file in `plans/` without `.md`. It was built once and reverted. The code is as plans 0036 and 0037 left it, and nothing of the first build is in it.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes. Type-only imports use `import type`.
  - The page's CSS and script are plain text inside `src/board.ts`. The script is classic browser JavaScript: no modules, no template literals, no arrow functions.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind plan`, `selfwind run` or `selfwind act`. Tests of the intake hand it a fake `start`. The test of the defaults only compares the default `start` with `startSession` and never calls it.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`, under these conditions:
    - a fresh home as `HOME` and `USERPROFILE`;
    - `SELFWIND_BOARD_PORT` set to `0`, so a test never takes port 4747 of a daemon that runs on this PC;
    - only repos the test made, each on the list with the branch `other`, so the daemon skips them;
    - through the helpers `startDaemonCli` and `stopDaemon`.

    No daemon test posts `/intake/new` or `/intake/yes` for a listed repo, because that would start a real session. Only the in-process test `daemon intake stop` calls `new`, and only through `intakeServer` with a fake `start`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json`, `AGENTS.md`, `skills/` and the docs stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts. Each stays in its file byte for byte, exactly once. This plan changes none of them, so it adds no Replaced line. Text may be added next to a pinned text on the same line, or the pinned text may move into a helper, as long as it still stands exactly once.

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
 tabindex="0">${parts.join('')}
if (e.key === 'Enter' && e.target.closest('article.card') === e.target) {
const fill = p > 80 ? 'fill-coral' : 'fill-sky';
seats: seatsData(home, repos.map((r) => r.path), now) };
if (data.seats !== undefined) out.push(seatsHtml(data.seats));
```

`src/boardserver.ts`. The fourth line from the end is ten spaces and `changed();`:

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
send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);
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
, plan: async (repo, id) => planPanel(home, repo, id) });
```

`src/adapters/claude-code.ts`. The fifth line from the end starts with four spaces, and the last line with six:

```text
const env = cleanEnv(
{ CLAUDE_CONFIG_DIR: opts.seat.dir }
'Read,Grep,Glob', '--permission-mode', 'dontAsk'
'--no-session-persistence',
Math.min(opts.deadlineMs, MAX_TIMER_MS)
const limited = o.is_error === true
if (seatDir) dirs.unshift(toRulePath(seatDir));
'--output-format', 'stream-json', '--verbose',
return { used, resetsAt: Math.round(at * 1000) };
if (five_hour === null && seven_day === null) return null;
const limited = LIMIT.test(plain);
turns: turnsOf(o),
return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
    total.in += u.in;
      finish({ ...failed((out + err).slice(-TAIL) || 'timed out'), timedOut: true, usage: usageSoFar(out) });
```

- What exists, read on 2026-12-03 with main at commit a133054:
  - **`src/cmd/plan.ts`:**
    - `bodyOf(text)` gives the body of a skill text without its front matter.
    - `opening(root, idea)` reads `skills/plan/SKILL.md` of this Selfwind checkout. That is two folders up from `src/cmd/`, so one folder up from `src/`. It adds a brief with `## Idea`, `## This repo`, `- Root:` and `- Start command:`.
  - **`src/cmd/start.ts`:**
    - `startGoal({ root, goal, log })` trims the goal and refuses an empty one. It takes the id from `planIdFor`, which is the highest four-digit prefix in `plans/` plus one, and the slug. It writes `plans/<id>.goal.txt` and returns `{ plan }`. It commits nothing, as `selfwind start` commits nothing. It throws when `plans` is a file and not a folder.
    - `carry` shows how a session is started: `pickSeat(seats, read(ledgerFile(root)), now(), config.window_ms)`, then `sleep(Math.max(0, waitUntil - now()))` and a new pick while the pick is `{ waitUntil }`, then `start({ prompt, cwd, model, effort, role, seat: { name, dir }, deadlineMs })`, then `append` of a session line, then a `limit` line (`until: r.resetAt ?? now() + one hour`) and a new pick when the result is `limited`. `outcomeOf(r)` gives `ok`, `error`, `timeout` or `limited`.
  - **`src/run.ts`:** `export type Start = (opts: { prompt; cwd; model; effort; role; seat: { name; dir }; deadlineMs }) => Promise<SessionResult>`.
  - **`src/adapters/claude-code.ts`:**
    - `startSession(opts)` spawns the harness with the prompt on stdin, kills the tree with `kill(child)` at the deadline and resolves once through `finish`. It takes `bin?: string[]`, which the adapter tests set to the fake harness `test/fixtures/fake-harness.ts`. Its mode `hang` prints nothing and sleeps.
    - The roles `lead` and `reviewer` get `Read,Grep,Glob` with `dontAsk`.
  - **`src/config.ts`:**
    - `readConfig(root)` gives `{ config, errors }`.
    - `modelsOf(config, 'intake')` gives a list of `[model, effort]` pairs.
    - `config.deadlines.plan` is a number of milliseconds, and `config.window_ms` is the seat window.
  - **`src/seats.ts`:**
    - `seatFile(home)` is `<home>/.selfwind/seats.json`.
    - `loadSeats(text: string | null)` gives `{ seats: Seat[]; errors: string[] }`. `null` gives the one seat `{ name: 'default', harness: 'claude-code', dir: null }`. A text that does not read gives `seats: []` and the errors, for example `seat file: must be a JSON array of at least one seat` for `[]`.
    - `pickSeat(seats: Seat[], events: SeatEvent[], now, windowMs)` gives `{ seat }` or `{ waitUntil }`, and throws on an empty list. A `limit` line of a seat whose `until` lies ahead makes that seat not free.
  - **`src/ledger.ts`:** `append(file, entry)` checks the entry. A session line needs string `plan`, `checkpoint`, `task`, `role`, `seat`, `model` and `effort`, and the empty string is allowed. `read(file)` gives the entries, which `pickSeat` takes as they are.
  - **`src/repos.ts`:** `readRepos(home)` throws when the list cannot be read. `sameRepo(a, b)` compares paths. `writeRepos(list, home)` writes the list.
  - **`src/brief.ts`:** `fence(text)` wraps text as data that is not instructions.
  - **`src/boardserver.ts`:**
    - `export interface AnswerReply { ok: boolean }`, and `BoardOptions.answer?: (body: unknown) => Promise<AnswerReply>`.
    - The route `POST /answer` holds the guard: host, origin, token, JSON media type, at most `MAX_BODY` bytes, and a body that parses. After the handler it sends 200 and calls `changed()` on `ok: true`, and 409 otherwise.
    - Routes live in a `Map` keyed `'<METHOD> <pathname>'`. A known path with another method gives 405.
  - **`src/board.ts`:**
    - `pageHtml(token)` holds the brand `<h1>`, `#offline`, `#said`, then `.view` with `#board` and the plan `<aside id="plan">`.
    - In `SCRIPT`, `post(dd, card, extra)` fetches `/answer` with the token header on one line. The plan panel polls through `setInterval` every 10 s.
    - The `.follow` class is the yellow button.
  - **`test/board.test.ts`:** `boardRig` fakes the DOM for `board script` and `board select`. Its `document.getElementById` knows the ids of the page. Its `fetch` records a `/plan` request in `plans` and every other request as `{ url, init }` in `posts`, and its `setInterval` records `{ f, ms }` in `timers`. `board script` asserts `posts.length` 1 and `posts[0].url` `/answer`, and `board select` asserts `timers.length` 1 and `timers[0].ms` 10000.
  - **`test/boardserver.test.ts`:** it has `openStream`, `pause` and `raw(port, method, path, headers, body)`.
  - **`test/daemon-cmd.test.ts`:** it has `homeDir`, `makeRepo(files)`, `settings()`, `removeDir`, `waitUntil`, `within`, `boardUrl(out)`, `startDaemonCli(home, port, timeoutMs)` and `stopDaemon(child)`. `stopDaemon` ends the daemon with `child.kill()`, which on Windows ends the process at once and runs no `finally`. The test `board answer entry` shows how to read the token from the page and post with `Origin` and `X-Selfwind-Token`.
  - **`src/cmd/daemon.ts`:** `main` declares `daemon`, `held` and `board` before its `try`, starts the board inside the `try` in the branch `if (!once)`, and closes the board and the claim in `finally`.
  - **`bin/selfwind.ts`:** it sets `process.exitCode` and never calls `process.exit`. So a child process or a timer that still runs keeps the daemon process alive after its loop has stopped.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/intake.ts: the intake without a terminal, kept on disk in the home","owns":["src/intake.ts","test/intake.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/adapters/claude-code.ts: a session that ends when its signal aborts","owns":["src/adapters/claude-code.ts","test/adapter.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"src/boardserver.ts: the guard of the board page as one helper, and the four intake routes behind it","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The daemon serves the intake, settles the records at start and ends the intake sessions at stop","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t3"],"why":"intakeServer in src/cmd/daemon.ts calls boardIntake, recoverIntakes and intakesIdle from src/intake.ts (t1) and fills the intake option of startBoard (t3), and its tests post to those routes on the real daemon."},
  {"id":"t5","checkpoint":"c2","title":"src/board.ts: the + New goal button, the New goal panel and its script","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/intake.ts` is new.

```ts
export type IntakeAction = 'list' | 'new' | 'yes' | 'cancel';
export type IntakeState = 'running' | 'waiting' | 'writing' | 'started' | 'failed';
export interface Intake { id: string; repo: string; idea: string; state: IntakeState; direction: string | null; answer: string | null; plans: string[]; error: string | null; at: number }
export interface IntakeRepo { path: string; name: string }
export type IntakeReply =
  | { ok: true; repos: IntakeRepo[]; intakes: Intake[] }
  | { ok: true; intake: Intake }
  | { ok: true; removed: string }
  | { ok: false; reason: string };
export type IntakeStart = (opts: Parameters<Start>[0] & { signal?: AbortSignal }) => Promise<SessionResult>;
export interface IntakeDeps { wake: () => void; start?: IntakeStart; seats?: Seat[]; now?: () => number; sleep?: (ms: number) => Promise<void>; signal?: AbortSignal; log?: (line: string) => void }
export interface IntakeResolved { wake: () => void; start: IntakeStart; seats: Seat[]; now: () => number; sleep: (ms: number) => Promise<void>; signal: AbortSignal | undefined; log: (line: string) => void }
export const MAX_IDEA = 8000;
export function intakeFile(home: string): string;            // <home>/.selfwind/intake.json
export function readIntakes(home: string): Intake[];
export function intakeDeps(home: string, deps: IntakeDeps): IntakeResolved;
export function boardOpening(root: string, idea: string): string;
export function goalsPrompt(root: string, idea: string, direction: string, answer: string | null): string;
export function goalsOf(text: string): { goals: string[] } | { error: string };
export function recoverIntakes(home: string): void;
export function boardIntake(home: string, action: IntakeAction, body: unknown, deps: IntakeDeps): Promise<IntakeReply>;
export function intakesIdle(): Promise<void>;
```

The defaults (`intake defaults`). `intakeDeps(home, deps)` keeps every field that `deps` gives and fills in the rest:
- `start` is `startSession` itself;
- `seats` is the `seats` of `loadSeats` over the text of `seatFile(home)`, or over `null` when that file is missing. When `loadSeats` gives errors, `intakeDeps` throws an `Error` whose message is the errors joined by `; `;
- `now` is `Date.now` itself;
- `sleep(ms)` is a `setTimeout` of `ms` that resolves;
- `log` does nothing.

`new` and `yes` call `intakeDeps` before they write anything. A throw makes the request a refusal whose reason is the message. The test compares the default `start` with the imported `startSession` and never calls it. It asserts that `sleep(30)` takes at least 25 ms, that a missing seat file gives the one `default` seat, and that a seat file holding `[]` refuses a `new` with `seat file: must be a JSON array of at least one seat`.

The file (`intake file`):
- `intake.json` is a JSON list of records. It is written as `JSON.stringify(list, null, 2)` plus a newline, to `intake.json.tmp` first and then renamed. No `intake.json.tmp` is left behind.
- `readIntakes` gives `[]` for a missing file and leaves out a record that does not have the shape of `Intake`. It throws when the file is not a JSON list, and so does `recoverIntakes`.
- Every change reads the file again just before it writes. A record that another writer added or removed while a session ran stays added or removed. The test adds a record by hand while a held direction session runs, and both records are in the file once the session ends.

The prompts (`intake brief`):
- `boardOpening` is `bodyOf` of `skills/plan/SKILL.md`, a blank line, then this brief:
  - `# Session brief`;
  - `## Idea` with `fence(idea)`;
  - `## This repo` with `- Root: <root>`;
  - `## On the board` with the board text.

  The board text says:
  - the session runs for the board, not in a terminal;
  - this replaces step 3 and the rule about a human who is not there: there is no start command, and no command is run;
  - do step 1 only, and reply with the direction under its six heads and nothing else;
  - the owner answers with a yes, a correction or a cancel, and a later session gets that answer.

  The brief has no `Start command` line.
- `goalsPrompt` starts the same way, then adds:
  - `## Your direction` with `fence(direction)`;
  - `## The owner's answer`, with `Yes.` when `answer` is `null`, else `A correction, which is a yes to the corrected direction:` and `fence(answer)`;
  - `## On the board`, which says: step 1 is done; change the direction by the correction when there is one; do step 2; reply with one fenced block with the info word `json` that holds the goals as a list of strings, in build order, and nothing else; run no command, because Selfwind writes each goal down.

The goals reply (`intake goals reply`). `goalsOf` reads the last fenced block with the info word `json`. That block must be a list of 1 to 9 strings. Each string, trimmed, is not empty and holds no line break. The goals come back trimmed, in their order. Anything else gives `{ error }` with the reason: no `json` block, a block that does not parse, not a list, an empty list, more than 9, a string that is not a string, blank or holds a line break.

The requests (`intake refuses`). `boardIntake` checks the exact shape of each body. A refusal is `{ ok: false, reason }` and changes no file.
- `list` takes `{}`. It replies with the repos of the list, as `{ path, name: basename(path) }`, and with the records in the order they were made.
- `new` takes `{ repo: string, idea: string }`:
  - the root is the listed path, matched with `sameRepo`, never the posted text;
  - the trimmed idea is not empty and holds at most `MAX_IDEA` characters;
  - the config of the repo reads with no errors.
- `yes` takes `{ id: string }` or `{ id: string, correction: string }`. The id is a record. The record is `waiting`. A correction, trimmed, is not empty and holds at most `MAX_IDEA` characters.
- `cancel` takes `{ id: string }`. It removes the record in any state and replies `{ ok: true, removed: id }`. It is also the Dismiss of a started or a failed record.
- An unknown key, a wrong type, an unreadable repo list or an unreadable `intake.json` is refused with a reason that names it.

The runs. A request never waits for a session. `new` and `yes` write the record and reply at once, and the session runs in the background. `intakesIdle()` resolves when every background run has settled.

A session is started this way, as `carry` does (`intake seat limit`):
- `pickSeat(seats, read(ledgerFile(root)), now(), config.window_ms)`;
- while the pick is `{ waitUntil }`, a wait of `Math.max(0, waitUntil - now())` through `sleep`, then a new pick;
- then `start({ prompt, cwd: root, model, effort, role: 'lead', seat: { name, dir }, deadlineMs: config.deadlines.plan, signal })`, with the first pair of `modelsOf(config, 'intake')`;
- then the session line in the ledger;
- when the result is `limited`, a `limit` line `{ kind: 'limit', at: now(), seat, until: resetAt ?? now() + 3600000 }` and a new pick.

The test uses two seats. A limited first session writes the limit line, and the second session runs on the other seat. With every seat limited, `sleep` gets `waitUntil - now()`.

The abort (`intake abort`):
- A wait for a seat races the `sleep` against the abort of `deps.signal`. When the signal aborts, the wait ends at once, no session starts, and the record is not touched.
- When `deps.signal` has aborted by the time a session ends, the record is not touched, no goal is written and nothing is logged. Recovery settles the record at the next start.

`new` writes a record with these fields:
- `id`: 12 lower-case hex characters, random;
- `state`: `running`;
- `direction`, `answer` and `error`: `null`;
- `plans`: `[]`;
- `at`: `now()`.

Then the direction session runs with the prompt `boardOpening(root, idea)` (`intake direction`). On `ok` with a text that is not blank, the record turns `waiting`, with the trimmed text as `direction`.

`yes` sets `state: 'writing'` and `answer` to the trimmed correction, or `null`, before it replies. Then the goals session runs with `goalsPrompt(root, idea, direction, answer)` (`intake yes`, `intake correction`). When it is ok and `goalsOf` gives goals, each goal is written with `startGoal({ root, goal })`, one after another, in the order of the list. The record turns `started`, with the plan ids in `plans` in that order, and with `error` set to `null`. Then `deps.wake()` is called once.

The failures (`intake failures`):
- **Direction session not ok.** The record turns `failed`, with `error` set to `the intake session ended with <outcome>`.
- **Direction blank.** An ok session with a blank text turns the record `failed`, with `error` set to `the intake session gave no direction`.
- **Goals session not ok.** The record turns `waiting`, with its direction unchanged and `error` set to `the goals session ended with <outcome>; give the yes again`. No goal is written.
- **`goalsOf` gives `{ error }`.** The record turns `waiting`, with that error. No goal is written.
- **`startGoal` throws.** The record turns `failed`, with the error's message and the ids written so far. No later goal is written. The test makes `plans` a file in the repo, so the first `startGoal` throws.

When the record is gone from the file after a session, the result is dropped, and no goal is written (`intake cancel`).

Each session writes one line to `ledgerFile(root)` (`intake ledger`):
- `kind: 'session'`, `at`, `plan: ''`, `checkpoint: ''`, `task: <id>` and `role: 'intake'`;
- `seat`, `model` and `effort`;
- the usage, `wall_ms` and `outcome` as in `carry`.

It writes no `touch` line.

`deps.log` gets one line each time a record changes state, with `<repo>` as the root (`intake log`):
- `intake <id> <repo>: waiting for the yes` when it turns waiting with no error, and `intake <id> <repo>: waiting for the yes: <error>` when it has one;
- `intake <id> <repo>: started <ids joined by ", ">`;
- `intake <id> <repo>: failed: <error>`;
- `intake <id> <repo>: dropped, the record is gone`.

Recovery (`intake recover`). `recoverIntakes(home)`:
- turns each `running` record `failed`, with `error` set to `the daemon stopped while the intake ran`;
- turns each `writing` record `waiting`, with `error` set to `the daemon stopped before the goals were written; give the yes again`;
- leaves `waiting`, `started` and `failed` records as they are;
- writes nothing when nothing changes.

The tests:
- They build a temp home with `writeRepos`, and a temp git-less repo folder with a `selfwind.config.json` that sets `models.intake`.
- Except in `intake defaults`, they pass `seats`, `now`, `sleep` and a fake `start` that records each call and gives a scripted `SessionResult`, or holds it until the test lets it go.
- They await `intakesIdle()` before they read the file.

### t2

`startSession` takes `signal?: AbortSignal` (`session abort`):
- when the signal aborts while the session runs, or has already aborted at the start, the session calls `kill(child)` and resolves at once through `finish`;
- the result is `ok: false`, `text: 'aborted'`, `timedOut: false`, `limited: false`, `resetAt: null`, and the usage from `usageSoFar(out)`.

The test uses the fake harness in mode `hang`, with a deadline of 20 s. It asserts each field of the result, a usage of zeros for its empty output, that the session resolves within 6 s, and that the harness and its child are gone. It runs once with an abort 500 ms after the start and once with a signal that has already aborted.

The listener (`session signal listener`): the session adds one `abort` listener with `signal.addEventListener` and removes that same listener with `signal.removeEventListener` when the session ends any other way. The test wraps both methods of a real `AbortController`'s signal, runs an `ok` session and a session past its deadline, and asserts one removal for each addition.

Nothing else changes, and every pinned line stays once.

### t3

`src/boardserver.ts`:

```ts
export type IntakeRoute = 'list' | 'new' | 'yes' | 'cancel';
// BoardOptions gains:
intake?: (action: IntakeRoute, body: unknown) => Promise<AnswerReply>;
```

- **The shared guard.** The guard of `POST /answer` moves into one helper inside `startBoard`, `guarded(handle, refresh)`, which returns a `Handler`. The helper checks:
  - the origin and the token, with `timingSafeEqual`;
  - the JSON media type;
  - `MAX_BODY`;
  - that the body parses.

  Then it calls `handle(body)` and sends the reply as JSON: 200 on `ok: true`, 409 otherwise. On `ok: true` with `refresh` set, it calls `changed()`.
- **The answer route.** `POST /answer` is `guarded(answer, true)` and behaves exactly as before. `server answer` and `server guard` stay green unchanged.
- **The pinned `changed()` call.** It stands on a line of its own, at least ten spaces in, exactly once in the file. That is the line in the guard helper.
- **The intake routes.** When `opts.intake` is given, `POST /intake/list`, `POST /intake/new`, `POST /intake/yes` and `POST /intake/cancel` are each `guarded((body) => intake(<action>, body), <action> !== 'list')` (`server intake routes`). A list never refreshes the open pages.
- **What the guard refuses.** A post to an intake route never reaches `intake` when it has no token or a wrong one, has no origin or a wrong one, has another media type, has a body over `MAX_BODY`, or has a body that is not JSON. Each case gets the status that `POST /answer` gives (`server intake guard`).
- **Other methods.** A GET on each of the four intake paths gives 405 and never reaches `intake` (`server intake method`).

### t4

`src/cmd/daemon.ts`:

```ts
export interface IntakeServer { handle: (action: IntakeAction, body: unknown) => Promise<IntakeReply>; stop: () => Promise<void> }
export function intakeServer(home: string, opts: { wake: () => void; log: (line: string) => void; start?: IntakeStart }): IntakeServer;
```

- **The helper.** `intakeServer`:
  - makes one `AbortController`;
  - runs `recoverIntakes(home)` in its own `try`, and a throw logs `intake records not read: <message>`;
  - gives `handle`, which calls `boardIntake(home, action, body, { wake, log, signal })`, plus `start` only when `opts.start` is given;
  - gives `stop`, which aborts the controller and then awaits `intakesIdle()`.
- **The wiring in `main`.**
  - `let stopIntakes = async (): Promise<void> => {};` stands before the `try`, next to `board`.
  - In the branch where the board starts, inside the `try` around `startBoard` and before it, `const intakes = intakeServer(home, { wake: () => { daemon?.wake(); }, log });` and `stopIntakes = intakes.stop;`.
  - `startBoard` gets `, intake: intakes.handle`, inserted on the existing call line between the answer option and `, plan: …`. Both pinned texts of that line stay byte for byte.
  - The `finally` calls `await stopIntakes();` before `await board?.close();`. So a daemon that stops kills the intake sessions, ends their seat waits, and its process exits.

The tests in `test/daemon-cmd.test.ts`:
- **`board intake entry`.** A fresh home. One repo, listed with branch `other`. An `intake.json` written by the test with one `waiting` record for that repo.

  The test starts the daemon and reads the token from the page. Then it asserts:
  1. `POST /intake/list` without the token gives 403.
  2. With the token and the origin, the list gives 200, with the repo and the waiting record and its direction.
  3. `POST /intake/new` for a folder that is not on the list gives 409, and the reason names the list.
  4. `POST /intake/cancel` for the record gives 200. The next list holds no record, and the repo's `plans/` holds no new file.
- **`board intake restart`.** An `intake.json` with a `running`, a `writing` and a `waiting` record.

  The test starts the daemon and asserts that the list gives `failed`, `waiting` with the note, and `waiting` with its direction unchanged. Then it stops the daemon and starts a second one on the same home. The list of the second daemon still holds the waiting direction.
- **`board intake unreadable`.** An `intake.json` that holds `{`. The daemon prints a line that starts with `intake records not read: ` and still prints its board line. A list posted as the board page gives 409, with a reason that names `intake.json`.
- **`daemon intake stop`.** In process, with no daemon. A temp home with one listed repo (branch `other`) whose config sets `models.intake`, and no seat file. `intakeServer(home, { wake, log, start })` gets a fake `start` that resolves only when the `signal` it was given aborts, and records that abort. `handle('new', { repo, idea })` replies with a `running` record. Once the fake has been called, `stop()` resolves within 2 s, the fake saw the abort, and `intake.json` still holds the record as `running`.

### t5

`src/board.ts`, in `pageHtml`, `CSS` and `SCRIPT` only. The fragment does not change.

The page (`board new goal`):
- **The button.** Right after the brand line comes `<p class="actions"><button type="button" id="new-goal" class="follow">+ New goal</button></p>`. It is yellow through `.follow`.
- **The panel.** Between `#said` and `.view` comes `<section id="intake" class="intake" aria-label="New goal" hidden>`. It holds:
  - a form `#intake-form`, hidden, with a `<select name="repo" aria-label="Repo">`, a `<textarea name="idea" aria-label="Your idea">`, a submit button `Show the direction`, a button `Cancel` and a `p.refused` with `role="alert"`, hidden;
  - a `<div id="intake-list">`.
- **The CSS.** It gets one line each for `.actions`, `.intake` (the card look of `.plan`) and `.direction` (`white-space: pre-wrap` in the mono stack). No rule adds an `http` address.

The script (`board intake script`, `board intake text`):
- **One post helper.** `postJson(path, body)` sends `method: 'POST'` with `Content-Type: application/json` and the token header, and gives the parsed reply. The pinned `'X-Selfwind-Token': token` stands only in it. `post` of the answers calls it, and the request it sends is the one it sent before, so `board script` stays green.
- **The list.** `intakes()` posts `/intake/list`:
  - While the New goal form is hidden, it fills the select with the repos: the value is the path, the text is the name.
  - It draws the records into `#intake-list`, unless a correction form in the list is open. Then it keeps the newest reply and draws it when that form closes.
  - The section shows while the form is open or a record exists.
- **The records.** Each one is drawn with `createElement` and `textContent` only, as an element with `data-intake="<id>"` and the repo's name:
  - `running`: `The intake reads the repo. This takes minutes; you can close the page and come back.`
  - `waiting`: the direction in a `pre.direction`, the `error` when there is one, and three buttons:
    - `Yes, start it` posts `/intake/yes` with `{ id }`;
    - `Correct it` opens a textarea with `Send`, and Send posts `{ id, correction }`;
    - `Cancel` posts `/intake/cancel`.
  - `writing`: `Writing the goals…`.
  - `started`: `Started <ids joined by ", ">: the new cards are in Ready.` and a `Dismiss` button that posts `/intake/cancel`.
  - `failed`: the error and a `Dismiss` button.
- **The New goal form.**
  - `+ New goal` shows the form and the section.
  - The form's `Cancel` hides the form, clears the idea and posts nothing.
  - Submit posts `/intake/new` with `{ repo, idea }`. On `ok` it hides and clears the form and calls `intakes()`. On a refusal it shows the reason in the form's `p.refused`.
- **Refusals in the list.** A refused or failed post in the list shows the reason in a `p.refused` of that record.
- **No HTML from the daemon.** No text from a reply reaches `innerHTML`.

The poll (`board intake poll`):
- `intakes()` runs once at load.
- When its reply or its failure comes back, it schedules the next run with `setTimeout(intakes, 5000)`. It never uses `setInterval`, so the 10 s interval of the plan panel stays the only interval of the script.

The tests:
- `boardRig` gains:
  - the new ids, a fake `createElement` and a fake `setTimeout` that records `{ f, ms }` in a new `timeouts` list;
  - a new `intakePosts` list, with a reply per URL. Its `fetch` records every request whose URL starts with `/intake/` in that list and never in `posts`. The default reply to `/intake/list` is `{ ok: true, repos: [], intakes: [] }`.
- So the load post and the poll leave `posts` and `timers` as they were. `board script` and `board select` stay as they are, and their assertions on `posts.length`, `posts[0].url`, `timers.length` and `timers[0].ms` hold unchanged.
- The `board intake poll` test asserts:
  - one `/intake/list` in `intakePosts` at load;
  - after the reply settles, one entry in `timeouts` with `ms` 5000, and running its `f` posts a second list;
  - `timers.length` still 1.

## Checkpoints

```json
[
  {"id":"c1","title":"The intake without a terminal, behind guarded routes of the daemon","delivers":"The real daemon takes an idea for a listed repo through POST /intake/new from the board page, runs the plan skill's intake as read-only one-shot sessions, keeps the direction in the home until a yes, a correction or a cancel, survives a restart, writes the goals in build order on the yes as selfwind start does, and wakes the line.","use":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"status":"done","commit":"0bf8ef98f2ca8fb8150beb47e61b3125e9e19687","evidence":"2026-12-03T09:15:04.289Z: 24 of 24 criteria proved. Tokens 15106570, wall clock 35018 s, human touches 2. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/low, t4 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"The New goal panel on the page","delivers":"The page that the daemon serves has a yellow + New goal button and a panel that picks a repo, posts the idea, shows a running intake and a waiting direction as text, takes Yes, start it, Correct it and Cancel, and names the plan ids it started.","use":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"status":"done","commit":"de94a293afc4d5a735719c85d23ecc5428dc62eb","evidence":"2026-12-03T09:22:03.560Z: 4 of 4 criteria proved. Tokens 2363040, wall clock 418 s, human touches 2. Levels: t5 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

- **c1.** t1, t2 and t3 run side by side. t4 waits for t1 and t3. t2 is not a dependency of t4: the abort reaches the session once t2 is in, and the test of t4 hands `intakeServer` a fake `start`.
- **c2.** t5 runs alone, after c1, against the routes c1 delivers.
- **Tests.** Every new test uses a fake `start` or port 0, so a daemon that runs on this PC next to the suite does not get in the way.
- **The stop of the real daemon.** On Windows a test can end the daemon only with `child.kill()`, which runs no `finally`. So `daemon intake stop` proves `intakeServer(...).stop` in process. The one line `await stopIntakes();` in the `finally` of `main` is checked by the reviewer, as Review and hand over says.
- **No manual action.** Nothing in this plan needs a human, so it has no `actions` block.
- **A real try after the ship.** After the ship, the owner opens the board, presses + New goal, picks a repo, types a small idea, waits for the direction and presses Yes, start it. A new card then shows in Ready. That runs a real session, so no agent does it.

## The proof

```json
[
  {"id":"intake-brief","task":"t1","claim":"The board's first prompt holds the plan skill, the idea and the root, and tells the session to reply with the direction only and to run no start command.","test":["node","--test","--test-name-pattern","intake brief","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Put a Start command line into the board's brief.","find":"'## On the board', '', ...BOARD_FIRST]","replace":"'## On the board', '', '- Start command: node start', ...BOARD_FIRST]"},"status":"passed","evidence":"2026-12-03T09:13:00.709Z test 151 ms, changed run exit 1"},
  {"id":"intake-goals-reply","task":"t1","claim":"goalsOf takes the goals from the last json block of a reply only when it is a list of 1 to 9 single-line strings that are not blank, and gives the reason otherwise.","test":["node","--test","--test-name-pattern","intake goals reply","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Read the first json block of the reply instead of the last.","find":"body = lines.slice(i + 1, end)","replace":"body = body ?? lines.slice(i + 1, end)"},"status":"passed","evidence":"2026-12-03T09:13:01.009Z test 147 ms, changed run exit 1"},
  {"id":"intake-file","task":"t1","claim":"intake.json is written whole through a tmp file as indented JSON with a newline, read again before each write, and read as a list that leaves out a malformed record and throws for a file that is not a list.","test":["node","--test","--test-name-pattern","intake file","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Keep a record that does not have the shape of Intake in the list readIntakes gives.","find":"return readRaw(home).filter(isIntake);","replace":"return readRaw(home) as Intake[];"},"status":"passed","evidence":"2026-12-03T09:13:01.331Z test 166 ms, changed run exit 1"},
  {"id":"intake-defaults","task":"t1","claim":"Without injected deps the intake uses startSession, Date.now, a real timer and the seats read from the home, where a seat file that does not read refuses the request.","test":["node","--test","--test-name-pattern","intake defaults","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Read the seats with loadSeats(null) even when the seat file exists.","find":"deps.seats ?? seatsOf(home)","replace":"deps.seats ?? loadSeats(null).seats"},"status":"passed","evidence":"2026-12-03T09:13:09.630Z test 184 ms, changed run exit 1"},
  {"id":"intake-direction","task":"t1","claim":"An idea for a listed repo is answered at once with a running record, and one read-only session on the first intake model pair turns it into a waiting record that holds the reply as its direction.","test":["node","--test","--test-name-pattern","intake direction","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Start the direction session with the builder role instead of the read-only lead role.","find":"role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs","replace":"role: 'builder', seat: { name: seat.name, dir: seat.dir }, deadlineMs"},"status":"passed","evidence":"2026-12-03T09:13:09.981Z test 172 ms, changed run exit 1"},
  {"id":"intake-yes","task":"t1","claim":"A yes is answered at once with a writing record, and then a goals session whose prompt holds the direction leads to each goal of the reply written with startGoal in the order of the reply, one wake of the daemon, and a started record with the plan ids.","test":["node","--test","--test-name-pattern","intake yes","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Write the goals of the reply in reverse order.","find":"for (const goal of got.goals) {","replace":"for (const goal of [...got.goals].reverse()) {"},"status":"passed","evidence":"2026-12-03T09:13:10.310Z test 163 ms, changed run exit 1"},
  {"id":"intake-correction","task":"t1","claim":"A correction reaches the prompt of the goals session before any goal is written.","test":["node","--test","--test-name-pattern","intake correction","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave the correction out of the prompt of the goals session.","find":"const owner = answer === null ? 'Yes.' :","replace":"const owner = answer === null || true ? 'Yes.' :"},"status":"passed","evidence":"2026-12-03T09:13:10.633Z test 162 ms, changed run exit 1"},
  {"id":"intake-failures","task":"t1","claim":"A direction session that fails or gives no direction leaves a failed record, a goals session that fails or gives no goals leaves a waiting record with its reason and no goal, and a startGoal that throws leaves a failed record with the ids written so far.","test":["node","--test","--test-name-pattern","intake failures","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Turn the record failed instead of waiting when the goals session is not ok.","find":"{ state: 'waiting', error: `the goals session ended","replace":"{ state: 'failed', error: `the goals session ended"},"status":"passed","evidence":"2026-12-03T09:13:11.006Z test 199 ms, changed run exit 1"},
  {"id":"intake-cancel","task":"t1","claim":"A cancel removes the record and writes no goal, also when the session of that record ends after the cancel.","test":["node","--test","--test-name-pattern","intake cancel","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Go on with the result of a session whose record is gone from the file.","find":"if (readIntakes(home).every((x) => x.id !== rec.id)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-03T09:13:11.343Z test 166 ms, changed run exit 1"},
  {"id":"intake-abort","task":"t1","claim":"When the signal aborts, a wait for a seat ends at once and the result of a session leaves its record untouched.","test":["node","--test","--test-name-pattern","intake abort","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave the abort of deps.signal out of the wait for a seat.","find":"signal?.addEventListener('abort', done, { once: true });","replace":"void signal;"},"status":"passed","evidence":"2026-12-03T09:13:13.669Z test 162 ms, changed run exit 1"},
  {"id":"intake-seat-limit","task":"t1","claim":"An intake session that hits a usage limit writes a limit line and runs again on a free seat, and with no free seat it sleeps until the first seat frees.","test":["node","--test","--test-name-pattern","intake seat limit","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave out the limit line after a limited session.","find":"if (!r.limited) return r;","replace":"if (!r.limited || true) return r;"},"status":"passed","evidence":"2026-12-03T09:13:14.018Z test 179 ms, changed run exit 1"},
  {"id":"intake-recover","task":"t1","claim":"On recovery a waiting record stays as it is, a running one turns failed and a writing one turns waiting again.","test":["node","--test","--test-name-pattern","intake recover","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Turn a writing record failed instead of waiting on recovery.","find":"else if (x.state === 'writing') list[i] = { ...x, state: 'waiting',","replace":"else if (x.state === 'writing') list[i] = { ...x, state: 'failed',"},"status":"passed","evidence":"2026-12-03T09:13:14.330Z test 153 ms, changed run exit 1"},
  {"id":"intake-refuses","task":"t1","claim":"A bad shape, an unlisted repo, an empty or too long idea, an unknown id and a yes on a record that does not wait are refused with their reason and change no file.","test":["node","--test","--test-name-pattern","intake refuses","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Take a repo that is not on the list as if it were listed.","find":"const listed = readRepos(home).find((r) => sameRepo(r.path, f.repo));","replace":"const listed = readRepos(home).find((r) => sameRepo(r.path, f.repo)) ?? { path: f.repo, name: f.repo };"},"status":"passed","evidence":"2026-12-03T09:13:14.653Z test 160 ms, changed run exit 1"},
  {"id":"intake-ledger","task":"t1","claim":"Each intake session writes one session line to the ledger of its repo, with role intake, an empty plan and the intake id as task.","test":["node","--test","--test-name-pattern","intake ledger","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Write the session line with role lead instead of intake.","find":"role: 'intake', seat: seat.name","replace":"role: 'lead', seat: seat.name"},"status":"passed","evidence":"2026-12-03T09:13:14.970Z test 156 ms, changed run exit 1"},
  {"id":"intake-log","task":"t1","claim":"Each time a record turns waiting, started or failed, or is dropped, the intake logs one line that names its id, its repo and the new state.","test":["node","--test","--test-name-pattern","intake log","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave out the log line of a started record.","find":"else if (next.state === 'started') d.log(","replace":"else if (next.state === 'started' && false) d.log("},"status":"passed","evidence":"2026-12-03T09:13:15.335Z test 178 ms, changed run exit 1"},
  {"id":"session-abort","task":"t2","claim":"A session whose signal aborts, while it runs or before it starts, ends at once, well before its deadline, as an aborted result that is not ok, not timed out and not limited, with no reset and the usage so far, and its child is gone.","test":["node","--test","--test-name-pattern","session abort","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave the child running when the signal aborts.","find":"if (child !== undefined) kill(child);","replace":"if (child !== undefined) void child;"},"status":"passed","evidence":"2026-12-03T09:13:24.315Z test 727 ms, changed run exit 1"},
  {"id":"session-signal-listener","task":"t2","claim":"A session that ends without an abort removes the abort listener it added to its signal.","test":["node","--test","--test-name-pattern","session signal listener","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave out the removal of the abort listener when the session ends.","find":"opts.signal?.removeEventListener('abort', onAbort);","replace":"void opts.signal;"},"status":"passed","evidence":"2026-12-03T09:13:26.766Z test 2261 ms, changed run exit 1"},
  {"id":"server-intake-routes","task":"t3","claim":"A post from the board page to each intake route reaches the intake handler with that route's action and its body, gets 200 or 409 after the reply, and refreshes the open pages on new, yes and cancel but not on list.","test":["node","--test","--test-name-pattern","server intake routes","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Hand the intake handler the action list for every route.","find":"intake(action, body)","replace":"intake('list', body)"},"status":"passed","evidence":"2026-12-03T09:13:30.300Z test 2354 ms, changed run exit 1"},
  {"id":"server-intake-guard","task":"t3","claim":"A post to an intake route without the page's token or the board's origin, or with a body that is not small JSON, never reaches the intake handler.","test":["node","--test","--test-name-pattern","server intake guard","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register the intake routes without the guard of the board page.","find":"guarded((body) => intake(action, body), action !== 'list')","replace":"(async (_req, res) => { await intake(action, {}); res.end(); })"},"status":"passed","evidence":"2026-12-03T09:13:30.613Z test 162 ms, changed run exit 1"},
  {"id":"server-intake-method","task":"t3","claim":"A GET on an intake path gives 405 and never reaches the intake handler.","test":["node","--test","--test-name-pattern","server intake method","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register the intake routes for GET as well as POST.","find":"for (const action of actions) {","replace":"for (const action of actions) { routes.set(`GET /intake/${action}`, guarded((body) => intake(action, body), false));"},"status":"passed","evidence":"2026-12-03T09:13:30.886Z test 135 ms, changed run exit 1"},
  {"id":"board-intake-entry","task":"t4","claim":"Through the real daemon the intake routes refuse a post without the page's token and an unlisted repo, list a waiting direction, and a cancel posted as the board page removes it and writes no goal.","test":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the intake option, so the intake routes are not found.","find":", intake: intakes.handle,","replace":","},"status":"passed","evidence":"2026-12-03T09:13:31.995Z test 556 ms, changed run exit 1"},
  {"id":"board-intake-restart","task":"t4","claim":"A daemon that starts settles the records the last one left, and a waiting direction is still listed after a second daemon starts on the same home.","test":["node","--test","--test-name-pattern","board intake restart","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave out the call of recoverIntakes at start.","find":"recoverIntakes(home);","replace":"void home;"},"status":"passed","evidence":"2026-12-03T09:13:33.282Z test 740 ms, changed run exit 1"},
  {"id":"board-intake-unreadable","task":"t4","claim":"A daemon whose intake.json does not read logs that the intake records were not read and still starts its board.","test":["node","--test","--test-name-pattern","board intake unreadable","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Let a throw of recoverIntakes escape from intakeServer.","find":"opts.log(`intake records not read: ${(e as Error).message}`);","replace":"throw e;"},"status":"passed","evidence":"2026-12-03T09:14:34.227Z test 554 ms, changed run exit 1"},
  {"id":"daemon-intake-stop","task":"t4","claim":"Stopping the daemon's intake server aborts the running intake sessions and waits until they have settled, leaving their records for recovery.","test":["node","--test","--test-name-pattern","daemon intake stop","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave out the abort of the controller in stop of intakeServer.","find":"ctl.abort();","replace":"void ctl;"},"status":"passed","evidence":"2026-12-03T09:14:37.452Z test 853 ms, changed run exit 1"},
  {"id":"board-new-goal","task":"t5","claim":"The page has a yellow + New goal button at the top and a hidden New goal panel with a repo picker, an idea field, Show the direction and Cancel.","test":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the + New goal button out of the page.","find":"<p class=\"actions\"><button type=\"button\" id=\"new-goal\" class=\"follow\">+ New goal</button></p>","replace":"<p class=\"actions\"></p>"},"status":"passed","evidence":"2026-12-03T09:21:53.709Z test 136 ms, changed run exit 1"},
  {"id":"board-intake-script","task":"t5","claim":"The script posts a new idea with the page's token, shows a running intake as running and a waiting direction with Yes, start it, Correct it and Cancel, posts a correction with its text, and names the plan ids of a started intake.","test":["node","--test","--test-name-pattern","board intake script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post a correction as a plain yes, without its text.","find":"{ id: rec.id, correction: area.value }","replace":"{ id: rec.id }"},"status":"passed","evidence":"2026-12-03T09:21:53.999Z test 146 ms, changed run exit 1"},
  {"id":"board-intake-poll","task":"t5","claim":"The script posts the intake list at load and again 5 s after each reply, through setTimeout and apart from the answer posts and the plan interval.","test":["node","--test","--test-name-pattern","board intake poll","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Schedule the next list post after 50 s instead of 5 s.","find":"setTimeout(intakes, 5000)","replace":"setTimeout(intakes, 50000)"},"status":"passed","evidence":"2026-12-03T09:21:54.268Z test 133 ms, changed run exit 1"},
  {"id":"board-intake-text","task":"t5","claim":"No text from the daemon reaches the New goal panel as HTML.","test":["node","--test","--test-name-pattern","board intake text","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Show the direction with innerHTML instead of textContent.","find":"pre.textContent = plain(rec.direction);","replace":"pre.innerHTML = plain(rec.direction);"},"status":"passed","evidence":"2026-12-03T09:21:54.536Z test 131 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Can any request reach `opts.intake` without the right `Host`, the right `Origin`, the page's token and a small JSON body? Does any answer carry an `Access-Control-*` header?
- Do the intake sessions get only Read, Grep and Glob? Is every goal written by the daemon through `startGoal`, in the order of the reply, and never by a session?
- Is the root always the listed path and never the posted text? Can a cancelled record still lead to a goal file?
- Do `opening()` in `src/cmd/plan.ts` and `skills/plan/SKILL.md` stay byte for byte, so a terminal session is told what it was told before?
- Does the `finally` of `main` in `src/cmd/daemon.ts` call `await stopIntakes();` before `await board?.close();`, so a stopping daemon ends its intake sessions and its seat waits, and its process exits? No test can reach that `finally` on Windows.
- Does every pinned line stay exactly once in its file?
- Does any reply text reach `innerHTML` on the page?

The driver runs the proof and the whole suite, and ships. After the ship, the owner tries it once for real, as How it runs says.

## Replaced

- board-new-goal, replaced by 0042-bug-the-board-page-does-not-follow-the: The + New goal button sits in the header row after the daemon pill, as <button type="button" id="new-goal" class="new-goal">+ New goal</button>, yellow with a coral shadow.
- intake-yes, replaced by 0060-board-intake-list-keeps: After the last goal of a yes is written, the record leaves intake.json instead of turning started, with one wake.
- intake-log, replaced by 0060-board-intake-list-keeps: The started line is logged by goals when it removes the record, with the same text, and settle no longer logs a started state.
