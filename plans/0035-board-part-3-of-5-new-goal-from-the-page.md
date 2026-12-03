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
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind plan`, `selfwind run` or `selfwind act`. Tests of the intake hand it a fake `start`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`, under these conditions:
    - a fresh home as `HOME` and `USERPROFILE`;
    - `SELFWIND_BOARD_PORT` set to `0`, so a test never takes port 4747 of a daemon that runs on this PC;
    - only repos the test made, each on the list with the branch `other`, so the daemon skips them;
    - through the helpers `startDaemonCli` and `stopDaemon`.

    No daemon test posts `/intake/new` or `/intake/yes` for a listed repo, because that would start a real session.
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
    - `startGoal({ root, goal, log })` trims the goal and refuses an empty one. It takes the id from `planIdFor`, which is the highest four-digit prefix in `plans/` plus one, and the slug. It writes `plans/<id>.goal.txt` and returns `{ plan }`. It commits nothing, as `selfwind start` commits nothing.
    - `carry` shows how a session is started: `pickSeat` over `read(ledgerFile(root))`, a wait until `waitUntil` while no seat is free, then `start({ prompt, cwd, model, effort, role, seat: { name, dir }, deadlineMs })`, then `append` of a session line, then a `limit` line and a new pick when the result is `limited`.
  - **`src/run.ts`:** `export type Start = (opts: { prompt; cwd; model; effort; role; seat: { name; dir }; deadlineMs }) => Promise<SessionResult>`.
  - **`src/adapters/claude-code.ts`:**
    - `startSession(opts)` spawns the harness with the prompt on stdin, kills the tree with `kill(child)` at the deadline and resolves once through `finish`.
    - The roles `lead` and `reviewer` get `Read,Grep,Glob` with `dontAsk`.
  - **`src/config.ts`:**
    - `readConfig(root)` gives `{ config, errors }`.
    - `modelsOf(config, 'intake')` gives a list of `[model, effort]` pairs.
    - `config.deadlines.plan` is a number of milliseconds, and `config.window_ms` is the seat window.
  - **`src/seats.ts`:** `seatFile(home)`, `loadSeats(text | null)` (`null` gives one default seat) and `pickSeat(seats, events, now, windowMs)`.
  - **`src/ledger.ts`:** `append(file, entry)` checks the entry. A session line needs string `plan`, `checkpoint`, `task`, `role`, `seat`, `model` and `effort`, and the empty string is allowed.
  - **`src/repos.ts`:** `readRepos(home)` throws when the list cannot be read. `sameRepo(a, b)` compares paths. `writeRepos(list, home)` writes the list.
  - **`src/brief.ts`:** `fence(text)` wraps text as data that is not instructions.
  - **`src/boardserver.ts`:**
    - The route `POST /answer` holds the guard: host, origin, token, JSON media type, at most `MAX_BODY` bytes, and a body that parses. After the handler it sends 200 and calls `changed()` on `ok: true`, and 409 otherwise.
    - Routes live in a `Map` keyed `'<METHOD> <pathname>'`. A known path with another method gives 405.
  - **`src/board.ts`:**
    - `pageHtml(token)` holds the brand `<h1>`, `#offline`, `#said`, then `.view` with `#board` and the plan `<aside id="plan">`.
    - In `SCRIPT`, `post(dd, card, extra)` fetches `/answer` with the token header on one line.
    - The `.follow` class is the yellow button.
  - **`test/board.test.ts`:** `boardRig` fakes the DOM for `board script` and `board select`. Its `document.getElementById` knows the ids of the page, and its `fetch` records `{ url, init }` in `posts`.
  - **`test/boardserver.test.ts`:** it has `openStream`, `pause` and `raw(port, method, path, headers, body)`.
  - **`test/daemon-cmd.test.ts`:** it has `homeDir`, `makeRepo(files)`, `removeDir`, `waitUntil`, `within`, `boardUrl(out)`, `startDaemonCli(home, port, timeoutMs)` and `stopDaemon(child)`. The test `board answer entry` shows how to read the token from the page and post with `Origin` and `X-Selfwind-Token`.
  - **`bin/selfwind.ts`:** it sets `process.exitCode` and never calls `process.exit`. So a child process that still runs keeps the daemon process alive after its loop has stopped.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/intake.ts: the intake without a terminal, kept on disk in the home","owns":["src/intake.ts","test/intake.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/adapters/claude-code.ts: a session that ends when its signal aborts","owns":["src/adapters/claude-code.ts","test/adapter.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"src/boardserver.ts: the guard of the board page as one helper, and the four intake routes behind it","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The daemon serves the intake, settles the records at start and ends the intake sessions at stop","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t3"],"why":"The daemon passes boardIntake and recoverIntakes from src/intake.ts (t1) to the intake option of startBoard (t3), and its tests post to those routes on the real daemon."},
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
export const MAX_IDEA = 8000;
export function intakeFile(home: string): string;            // <home>/.selfwind/intake.json
export function readIntakes(home: string): Intake[];
export function boardOpening(root: string, idea: string): string;
export function goalsPrompt(root: string, idea: string, direction: string, answer: string | null): string;
export function goalsOf(text: string): { goals: string[] } | { error: string };
export function recoverIntakes(home: string): void;
export function boardIntake(home: string, action: IntakeAction, body: unknown, deps: IntakeDeps): Promise<IntakeReply>;
export function intakesIdle(): Promise<void>;
```

The defaults:
- `start` is `startSession`;
- `seats` come from `loadSeats` over `seatFile(home)`, or `null` when that file is missing;
- `now` is `Date.now`;
- `sleep` is a timer.

The file:
- `intake.json` is a JSON list of records. It is written as `JSON.stringify(list, null, 2)` plus a newline, to `intake.json.tmp` first and then renamed.
- `readIntakes` gives `[]` for a missing file, leaves out a record that does not have the shape of `Intake`, and throws when the file is not a JSON list.
- Every change reads the file again just before it writes, so a record that is gone stays gone.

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
- `goalsOf` reads the last fenced block with the info word `json`. That block must be a list of 1 to 9 strings. Each string, trimmed, is not empty and holds no line break. Anything else gives `{ error }` with the reason.

The requests (`intake refuses`). `boardIntake` checks the exact shape of each body. A refusal is `{ ok: false, reason }` and changes no file.
- `list` takes `{}`. It replies with the repos of the list, as `{ path, name: basename(path) }`, and with the records in the order they were made.
- `new` takes `{ repo: string, idea: string }`:
  - the root is the listed path, matched with `sameRepo`, never the posted text;
  - the trimmed idea is not empty and holds at most `MAX_IDEA` characters;
  - the config of the repo reads with no errors, and the seats read.
- `yes` takes `{ id: string }` or `{ id: string, correction: string }`. The id is a record. The record is `waiting`. A correction, trimmed, is not empty and holds at most `MAX_IDEA` characters.
- `cancel` takes `{ id: string }`. It removes the record in any state and replies `{ ok: true, removed: id }`. It is also the Dismiss of a started or a failed record.
- An unknown key, a wrong type, an unreadable repo list or an unreadable `intake.json` is refused with a reason that names it.

The runs. A request never waits for a session. `new` and `yes` write the record and reply at once, and the session runs in the background. `intakesIdle()` resolves when every background run has settled.
- `new` writes a record with these fields:
  - `id`: 12 lower-case hex characters, random;
  - `state`: `running`;
  - `direction`, `answer` and `error`: `null`;
  - `plans`: `[]`;
  - `at`: `now()`.

  Then the direction session runs (`intake direction`):
  - prompt `boardOpening(root, idea)`, `cwd` the root, and the first pair of `modelsOf(config, 'intake')`;
  - `role: 'lead'`, `deadlineMs: config.deadlines.plan`, and `signal: deps.signal`;
  - the seat comes from `pickSeat` as in `carry`, including the wait and the `limit` line with a new pick.

  Afterwards:
  - on `ok` with a text that is not blank, the record turns `waiting`, with the trimmed text as `direction`;
  - otherwise it turns `failed`, with `error` set to `the intake session ended with <outcome>`.
- `yes` sets `state: 'writing'` and `answer` to the trimmed correction, or `null`, before it replies. Then the goals session runs with `goalsPrompt(root, idea, direction, answer)` and otherwise the same options (`intake yes`, `intake correction`):
  - **Session not ok.** The record turns `waiting`, with `error` set to `the goals session ended with <outcome>; give the yes again`.
  - **`goalsOf` gives `{ error }`.** The record turns `waiting`, with that error.
  - **Otherwise.** Each goal is written with `startGoal({ root, goal })`, one after another, in the order of the list. The record turns `started`, with the plan ids in `plans` in that order. Then `deps.wake()` is called once.
  - **`startGoal` throws.** The record turns `failed`, with the error and the ids written so far.
- After each session, before anything else (`intake cancel`):
  - when the record is gone from the file, the result is dropped, and no goal is written;
  - when `deps.signal` has aborted, the record is not touched, and recovery settles it at the next start.

  A wait for a seat ends at once when `deps.signal` aborts, so a stopping daemon never waits on a timer.
- Each session writes one line to `ledgerFile(root)` (`intake ledger`):
  - `kind: 'session'`, `at`, `plan: ''`, `checkpoint: ''`, `task: <id>` and `role: 'intake'`;
  - `seat`, `model` and `effort`;
  - the usage, `wall_ms` and `outcome` as in `carry`.

  It writes no `touch` line.
- `deps.log` gets lines of the form `intake <id> <repo>: …` when a record turns waiting, started or failed, or is dropped.

Recovery (`intake recover`). `recoverIntakes(home)`:
- turns each `running` record `failed`, with `error` set to `the daemon stopped while the intake ran`;
- turns each `writing` record `waiting`, with `error` set to `the daemon stopped before the goals were written; give the yes again`;
- leaves `waiting`, `started` and `failed` records as they are;
- writes nothing when nothing changes, and throws when the file is not a JSON list.

The tests:
- They build a temp home with `writeRepos`, and a temp git-less repo folder with a `selfwind.config.json` that sets `models.intake`.
- They pass `seats` and a fake `start` that records each call and gives a scripted `SessionResult`.
- They await `intakesIdle()` before they read the file.

### t2

`startSession` takes `signal?: AbortSignal` (`session abort`):
- when the signal aborts while the session runs, or has already aborted at the start, the session calls `kill(child)` and resolves at once through `finish`;
- the result is `ok: false`, `text: 'aborted'`, `timedOut: false`, `limited: false`, `resetAt: null`, and the usage from `usageSoFar(out)`;
- the abort listener is removed when the session ends any other way.

Nothing else changes, and every pinned line stays once. The test uses the fake harness of the existing adapter tests, a node script that sleeps. It asserts that the session resolves well before its deadline and that the child process is gone.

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
- **Other methods.** A GET on an intake path gives 405.

### t4

`src/cmd/daemon.ts`, in `main` only, in the branch where the board starts:

- **The controller.** `const intakeStop = new AbortController();` stands before the `try`. The `finally` calls `intakeStop.abort()` before `await board?.close()`. So a daemon that stops kills the intake sessions, and its process exits.
- **Recovery.** Before `startBoard`, `recoverIntakes(home)` runs in its own `try`. A throw logs `intake records not read: <message>`, and the board still starts.
- **The intake option.** `startBoard` gets `intake: async (action, body) => boardIntake(home, action, body, { wake: () => { daemon?.wake(); }, signal: intakeStop.signal, log })`. It is inserted on the existing call line, between the answer option and `, plan: …`. Both pinned texts of that line stay byte for byte.

The tests in `test/daemon-cmd.test.ts`:
- **`board intake entry`.** A fresh home. One repo, listed with branch `other`. An `intake.json` written by the test with one `waiting` record for that repo.

  The test starts the daemon and reads the token from the page. Then it asserts:
  1. `POST /intake/list` without the token gives 403.
  2. With the token and the origin, the list gives 200, with the repo and the waiting record and its direction.
  3. `POST /intake/new` for a folder that is not on the list gives 409, and the reason names the list.
  4. `POST /intake/cancel` for the record gives 200. The next list holds no record, and the repo's `plans/` holds no new file.
- **`board intake restart`.** An `intake.json` with a `running`, a `writing` and a `waiting` record.

  The test starts the daemon and asserts that the list gives `failed`, `waiting` with the note, and `waiting` with its direction unchanged. Then it stops the daemon and starts a second one on the same home. The list of the second daemon still holds the waiting direction.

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
- **The list.** `intakes()` posts `/intake/list` at load and every 5 s.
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

The tests:
- `boardRig` gains the new ids, a fake `createElement`, and replies per URL.
- The assertions that exist stay as they are.

## Checkpoints

```json
[
  {"id":"c1","title":"The intake without a terminal, behind guarded routes of the daemon","delivers":"The real daemon takes an idea for a listed repo through POST /intake/new from the board page, runs the plan skill's intake as read-only one-shot sessions, keeps the direction in the home until a yes, a correction or a cancel, survives a restart, writes the goals in build order on the yes as selfwind start does, and wakes the line.","use":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"status":"open","commit":null,"evidence":null},
  {"id":"c2","title":"The New goal panel on the page","delivers":"The page that the daemon serves has a yellow + New goal button and a panel that picks a repo, posts the idea, shows a running intake and a waiting direction as text, takes Yes, start it, Correct it and Cancel, and names the plan ids it started.","use":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

- **c1.** t1, t2 and t3 run side by side. t4 waits for t1 and t3. t2 is not a dependency of t4: the abort reaches the session once t2 is in, and no test of t4 starts a session.
- **c2.** t5 runs alone, after c1, against the routes c1 delivers.
- **Tests.** Every new test uses a fake `start` or port 0, so a daemon that runs on this PC next to the suite does not get in the way.
- **No manual action.** Nothing in this plan needs a human, so it has no `actions` block.
- **A real try after the ship.** After the ship, the owner opens the board, presses + New goal, picks a repo, types a small idea, waits for the direction and presses Yes, start it. A new card then shows in Ready. That runs a real session, so no agent does it.

## The proof

```json
[
  {"id":"intake-brief","task":"t1","claim":"The board's first prompt holds the plan skill, the idea and the root, and tells the session to reply with the direction only and to run no start command.","test":["node","--test","--test-name-pattern","intake brief","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Put a Start command line into the board's brief.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-direction","task":"t1","claim":"An idea for a listed repo is answered at once with a running record, and one read-only session on the first intake model pair turns it into a waiting record that holds the reply as its direction.","test":["node","--test","--test-name-pattern","intake direction","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Start the direction session with the builder role instead of the read-only lead role.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-yes","task":"t1","claim":"A yes runs a goals session whose prompt holds the direction, writes each goal of the reply with startGoal in the order of the reply, wakes the daemon once and keeps the plan ids in a started record.","test":["node","--test","--test-name-pattern","intake yes","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Write the goals of the reply in reverse order.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-correction","task":"t1","claim":"A correction reaches the prompt of the goals session before any goal is written.","test":["node","--test","--test-name-pattern","intake correction","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Leave the correction out of the prompt of the goals session.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-cancel","task":"t1","claim":"A cancel removes the record and writes no goal, also when the session of that record ends after the cancel.","test":["node","--test","--test-name-pattern","intake cancel","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Go on with the result of a session whose record is gone from the file.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-recover","task":"t1","claim":"On recovery a waiting record stays as it is, a running one turns failed and a writing one turns waiting again.","test":["node","--test","--test-name-pattern","intake recover","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Turn a writing record failed instead of waiting on recovery.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-refuses","task":"t1","claim":"A bad shape, an unlisted repo, an empty or too long idea, an unknown id and a yes on a record that does not wait are refused with their reason and change no file.","test":["node","--test","--test-name-pattern","intake refuses","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Take a repo that is not on the list as if it were listed.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-ledger","task":"t1","claim":"Each intake session writes one session line to the ledger of its repo, with role intake, an empty plan and the intake id as task.","test":["node","--test","--test-name-pattern","intake ledger","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Write the session line with role lead instead of intake.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"session-abort","task":"t2","claim":"A session whose signal aborts ends at once, well before its deadline, as not ok, and its child is gone.","test":["node","--test","--test-name-pattern","session abort","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Leave the child running when the signal aborts.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"server-intake-routes","task":"t3","claim":"A post from the board page to each intake route reaches the intake handler with that route's action and its body, gets 200 or 409 after the reply, and refreshes the open pages on new, yes and cancel but not on list.","test":["node","--test","--test-name-pattern","server intake routes","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Hand the intake handler the action list for every route.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"server-intake-guard","task":"t3","claim":"A post to an intake route without the page's token or the board's origin, or with a body that is not small JSON, never reaches the intake handler.","test":["node","--test","--test-name-pattern","server intake guard","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register the intake routes without the guard of the board page.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-entry","task":"t4","claim":"Through the real daemon the intake routes refuse a post without the page's token and an unlisted repo, list a waiting direction, and a cancel posted as the board page removes it and writes no goal.","test":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the intake option, so the intake routes are not found.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-restart","task":"t4","claim":"A daemon that starts settles the records the last one left, and a waiting direction is still listed after a second daemon starts on the same home.","test":["node","--test","--test-name-pattern","board intake restart","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave out the call of recoverIntakes at start.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-new-goal","task":"t5","claim":"The page has a yellow + New goal button at the top and a hidden New goal panel with a repo picker, an idea field, Show the direction and Cancel.","test":["node","--test","--test-name-pattern","board new goal","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the + New goal button out of the page.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-script","task":"t5","claim":"The script posts a new idea with the page's token, shows a running intake as running and a waiting direction with Yes, start it, Correct it and Cancel, posts a correction with its text, and names the plan ids of a started intake.","test":["node","--test","--test-name-pattern","board intake script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post a correction as a plain yes, without its text.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-text","task":"t5","claim":"No text from the daemon reaches the New goal panel as HTML.","test":["node","--test","--test-name-pattern","board intake text","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Show the direction with innerHTML instead of textContent.","find":"","replace":""},"status":"failed","evidence":null}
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
- Does a stopping daemon end its intake sessions and its seat waits, so its process exits?
- Does every pinned line stay exactly once in its file?
- Does any reply text reach `innerHTML` on the page?

The driver runs the proof and the whole suite, and ships. After the ship, the owner tries it once for real, as How it runs says.
