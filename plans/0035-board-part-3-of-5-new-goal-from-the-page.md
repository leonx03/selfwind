# Plan 0035: the board, part 3 of 5: a new goal from the page

## Goal

The board gets a yellow **+ New goal** button at the top. It opens a panel where the owner picks a listed repo and types an idea. **Show the direction** runs the intake of `selfwind plan` for that idea in that repo, with no terminal. The daemon runs it in the background, as a one-shot session with tools that only read. The panel shows the direction that comes back as readable text, with three choices: **Yes, start it**, **Correct it** (a text field) and **Cancel**. A correction is a yes to the corrected direction. On the yes, a second one-shot session gets the first exchange and the human's answer, and replies with the goals in build order. The daemon writes each goal down with `startGoal` of `src/cmd/start.ts`, names the plan ids on the board and wakes itself, and the new cards appear in Ready. Cancel starts nothing. A direction that is running or waiting is kept on disk under the home. So it is still on the board after the page is closed or the daemon restarts. The intake never stops the line and never waits behind a parked plan.

The goal's open points, settled from the code:

- **How the intake runs without a terminal.** It uses two one-shot sessions through the `Start` type of `src/run.ts`, which is `startSession` of `src/adapters/claude-code.ts` by default. Neither session uses the interactive `openSession`.
  - The first gets the plan skill plus a board brief, and replies with the direction.
  - The second gets the skill, the idea, the direction it gave, and the yes or the correction. It replies with the goals as one fenced `json` list of strings.
- **Who writes the goals down.** The daemon does, from the reply of the second session, with `startGoal` in the order of the list. Both sessions run with the role `lead`, so they get the tools `Read,Grep,Glob` under `dontAsk`: they can write nothing.
- **Where a direction is kept, and where it shows.**
  - It is kept in `<home>/.selfwind/intake.json`: one list of records over all repos, each record holding its repo.
  - The board already watches `<home>/.selfwind`, so each change of the file is pushed to the open pages.
  - It shows in the new-goal section of the board, not as a card in Needs answer. A Needs answer card needs a plan id, and a direction has none yet.
- **Seat, model, logging and running beside a build.**
  - **Model.** The first `[model, effort]` pair of `models.intake` in the config of the chosen repo, as `selfwind plan` uses.
  - **Seat.** Picked with `pickSeat` over the seats of the home and the ledger of that repo, as the planner picks one.
  - **Deadline.** `deadlines.plan` of that repo.
  - **Logging.** Each session appends a `session` line to `<repo>/.selfwind/ledger.jsonl` with `plan: ''`, `task: <intake id>` and `role: 'intake'`, so its tokens and wall clock are kept before a plan id exists. The daemon log names each step of the intake.
  - **Running beside a build.** It runs beside a build session. It is no builder, so it takes no worker endpoint. Only builds are one at a time.
- **What the session is told instead of the start command.** A new board brief in `src/boardintake.ts` says three things:
  - the human answers on the board;
  - there is no start command;
  - the session does one step and replies in a fixed shape.

  `skills/plan/SKILL.md` and `src/cmd/plan.ts` do not change, so a terminal session is told exactly what it is told today.
- **A human touch.** The yes on a direction is not a human touch of the plans it starts. It is the intake, the same step that `selfwind plan` in a terminal takes, and that writes no touch either. The touches of a plan stay the answers to its own questions.
- **One plan or two.** It fits one plan of one checkpoint and five tasks.

Left alone:

- `selfwind plan` in a terminal and `skills/plan/SKILL.md`;
- the rules of the intake: no plan, no code, nothing asked but the yes;
- the planner and the queue;
- the answer route of part 2;
- the plan detail and the seats panel (parts 4 and 5).

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0035-board-part-3-of-5-new-goal-from-the-page`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes. Type-only imports use `import type`.
  - The page's CSS and script are plain text inside `src/board.ts`. The script is classic browser JavaScript: no modules, no template literals, no arrow functions.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test named in brackets behind it.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal anywhere, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply.
  - **Never start a real session.** Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run` or `selfwind act`.
    - Every test of `src/boardintake.ts` passes a fake `start`.
    - No test posts to `/intake` of a real daemon for a listed repo, because that would start `claude`.
  - `selfwind daemon` starts only inside `test/daemon-cmd.test.ts`. It starts with a fresh home as `HOME` and `USERPROFILE`, `SELFWIND_BOARD_PORT=0`, and only repos the test made. It goes through the helpers `startDaemonCli` and `stopDaemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json`, `AGENTS.md`, `skills/plan/SKILL.md` and `src/cmd/plan.ts` stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts. Each stays in its file exactly as it is, with its leading spaces, exactly once. This plan replaces none of them.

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

`src/boardserver.ts` (the fourth line is `changed();` with exactly ten spaces in front):

```text
server.listen(opts.port, '127.0.0.1', () => {
if (text !== undefined) push(s, text);
if (streams.size > 0) changed(); }, tickMs);
          changed();
if (watchers.has(dir) || !existsSync(dir)) continue;
const ended = [...streams].map((s) => new Promise<void>((r) => { s.res.end(() => r()); }));
const onError = (e: Error): void => reject(e);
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
It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more.
```

- What exists, read on 2026-12-03 with main at commit d1c553f:
  - `src/cmd/start.ts`:
    - `startGoal({ root, goal, log? })` trims the goal, picks `planIdFor(root, goal)` (the highest number in `plans/` plus one), writes `plans/<id>.goal.txt` and gives `{ plan }`. It writes no ledger line.
    - `carry`'s `align` shows how the planner picks a seat. It loops `pickSeat(seats, read(ledger), now, config.window_ms)`. It appends one `session` line per session. On `r.limited` it appends a `limit` line `{ kind: 'limit', at, seat, until: r.resetAt ?? now + 3600000 }` and picks again.
    - `outcomeOf(r)` gives `limited`, `timeout`, `ok` or `error`, in that order of checks. It is private, so copy its four lines.
  - `src/cmd/plan.ts`: `bodyOf(text)` is exported and gives the body of a skill text. `opening(root, idea)` builds the terminal prompt and stays unchanged.
  - `src/run.ts`:
    - It finds the Selfwind root as `resolve(dirname(fileURLToPath(import.meta.url)), '..')`. `src/boardintake.ts` finds `skills/plan/SKILL.md` from there in the same way.
    - `Start` is `(opts: { prompt, cwd, model, effort, role, seat: { name, dir }, deadlineMs }) => Promise<SessionResult>`.
  - `src/adapters/claude-code.ts`: role `lead` gets `--tools Read,Grep,Glob --permission-mode dontAsk`. `SessionResult` has `ok`, `text`, `timedOut`, `limited`, `resetAt`, `usage` and `wallMs`.
  - `src/config.ts`: `readConfig(root)` gives `{ config, errors }`, with defaults when there is no config file. `modelsOf(config, 'intake')` falls back to the planner's pairs. `config.deadlines.plan` and `config.window_ms` exist.
  - `src/seats.ts`: `seatFile(home)`, `loadSeats(text | null)` (one `default` seat for `null`) and `pickSeat(...)` give `{ seat }` or `{ waitUntil }`.
  - `src/ledger.ts`: a `session` line needs every field of `SCHEMA.session`. `plan: ''` and any role text are valid.
  - `src/brief.ts`: `fence(text)` wraps outside text in `BEGIN DATA <marker>` / `END DATA <marker>` lines.
  - `src/repos.ts`: `readRepos(home)` throws when the list cannot be read. `sameRepo(a, b)` compares paths.
  - `src/boardserver.ts`:
    - `POST /answer` sits behind a guard, in order: Origin, token, JSON media type, then `MAX_BODY` and JSON parse. It answers 200 with the reply and calls `changed()` when `reply.ok === true`, and 409 otherwise.
    - All answers are `application/json; charset=utf-8` with no-store.
  - `src/board.ts`:
    - `boardHtml(data, filter)` renders, in this order: the `header.top`, the `nav.repos`, the problems, then `div.lanes`.
    - The script holds a push while `board.querySelector('form:not([hidden])')` gives a form, and `showHeld()` shows it later.
    - `post(dd, card, extra)` fetches `/answer`.
  - `test/board.test.ts` `board controls` asserts that two whole fragments, one with only Ready and Building cards and one with a bare Needs answer card, hold no `<button`. `board script` drives the script through fakes of the DOM calls of part 2.
  - `src/cmd/daemon.ts` `main` starts the board on one line, `startBoard({ port, page: pageHtml, fragment, watched, answer })`, inside `if (!once)`. `daemon` is assigned after the board starts, and a closure reads `daemon?.` when it is called.
  - `test/daemon-cmd.test.ts` has the helpers `makeRepo`, `homeDir`, `cliEnv`, `removeDir`, `waitUntil`, `within`, `boardUrl(out)`, `startDaemonCli(home, port, timeoutMs = 60000)` and `stopDaemon(child)`.
  - `test/commands-doc.test.ts` holds `docs/commands.md` line for line in `DOC`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/boardintake.ts: the intake without a terminal, its two sessions, its store on disk and the goals it writes","owns":["src/boardintake.ts","test/boardintake.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/boardserver.ts: extra JSON post routes behind the guard of POST /answer","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"src/board.ts: the + New goal panel, the directions in the fragment and the script that posts them","owns":["src/board.ts","test/board.test.ts"],"waits":["t1"],"why":"boardData reads the store through readIntakes, and the fragment renders the Intake records that src/boardintake.ts (t1) defines."},
  {"id":"t4","checkpoint":"c1","title":"The daemon runs the intake desk, recovers it at start and gives the board its routes","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t2","t3"],"why":"The daemon makes the desk of src/boardintake.ts (t1), passes its routes as posts of startBoard (t2), and its end-to-end test reads the directions from the fragment of src/board.ts (t3)."},
  {"id":"t5","checkpoint":"c1","title":"docs/commands.md says that a new goal can start from the board","owns":["docs/commands.md","test/commands-doc.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/boardintake.ts` is new. It imports:

- `bodyOf` from `src/cmd/plan.ts`;
- `startGoal` from `src/cmd/start.ts`;
- `startSession` from `src/adapters/claude-code.ts`;
- `fence` from `src/brief.ts`;
- `modelsOf` and `readConfig` from `src/config.ts`;
- `append`, `ledgerFile` and `read` from `src/ledger.ts`;
- `readRepos` and `sameRepo` from `src/repos.ts`;
- `loadSeats`, `pickSeat` and `seatFile` from `src/seats.ts`;
- the types `Start` from `src/run.ts` and `Seat` from `src/seats.ts`.

```ts
export type IntakeState = 'reading' | 'waiting' | 'writing' | 'started' | 'failed';
export interface Intake { id: string; repo: string; idea: string; state: IntakeState; direction: string | null; correction: string | null; plans: string[]; reason: string | null; at: number }
export type IntakeReply = { ok: true; said: string; id: string } | { ok: false; reason: string };
export const IDEA_MAX = 20000;
export const MAX_GOALS = 10;
export function intakeFile(home: string): string;            // <home>/.selfwind/intake.json
export function readIntakes(home: string): Intake[];
export function writeIntakes(home: string, list: Intake[]): void;
export function directionPrompt(root: string, idea: string): string;
export function goalsPrompt(root: string, idea: string, direction: string, correction: string | null): string;
export function parseGoals(text: string): { goals: string[] } | { error: string };
export interface IntakeDeps { home: string; wake: () => void; log?: (line: string) => void; start?: Start; seats?: Seat[]; now?: () => number; newId?: () => string }
export interface IntakeDesk { begin(body: unknown): IntakeReply; reply(body: unknown): IntakeReply; cancel(body: unknown): IntakeReply; recover(): void; idle(): Promise<void> }
export function intakeDesk(deps: IntakeDeps): IntakeDesk;
```

**Store** (`intake recover`):
- `readIntakes` gives `[]` for a missing file, and throws `intake.json is not a list` for a file that is not a JSON list. It skips an entry that does not have the shape of `Intake`.
- `writeIntakes` creates the folder, writes `intake.json.tmp` (JSON with two-space indent and a final newline) and renames it over `intake.json`.
- Every change of the list is one synchronous read, change and write, with no `await` in between.
- An id is `newId()`, by default `randomBytes(6).toString('hex')`. An id in a request must match `/^[0-9a-f]{12}$/`.

**Prompts** (`intake direction`, `intake correction`):
- Both start with `bodyOf(<the text of skills/plan/SKILL.md>)`, then a blank line and a `# Session brief`.
- **The brief of the first session.** It has `## Idea` with `fence(idea)` and `## This repo` with `- Root: <root>`. Then comes `## On the board` with this text:

  ```text
  The human is not in a terminal: they read your reply on the board of Selfwind and answer there. There is no start command in this session.

  Do step 1 now and nothing more: reply with the direction alone, under the six headings of step 1, as plain text. Selfwind shows it to the human as it is and waits for their yes or their correction. Your tools only read: run no command and write no file.
  ```

- **The brief of the second session.** It has the same Idea and This repo, then `## The direction you gave` with `fence(direction)`. Then comes `## The answer of the human`, which holds either `Yes to this direction.` or `A correction, which is a yes to the corrected direction:` followed by `fence(correction)`. Then `## On the board` with this text:

  ```text
  The human said yes on the board of Selfwind. Do step 2 now. Step 3 is not yours: there is no start command in this session, and Selfwind writes each goal down as selfwind start does, in the order you give. Reply with one fenced block with the info word json and nothing else: a list of strings, one goal per string, in build order.
  ```

- Neither prompt holds `Start command:`. `opening()` of `src/cmd/plan.ts` gives what it gave before.

**`parseGoals`** (`intake goals`). Checks in order:
1. It takes the first block that opens with a line `` ```json `` and closes with a line `` ``` ``. When there is none, it gives `no json block`.
2. A block that does not parse gives `the json block does not parse`.
3. Anything but a list of 1 to `MAX_GOALS` strings gives `the goals must be a list of 1 to 10 texts`.
4. A string that is blank after trim gives `goal <n> is empty`, where n counts from 1.
5. A string that holds `\n` or `\r` gives `goal <n> holds a line break`.

Otherwise it gives the trimmed goals.

**One session**, the same for both turns:
- It reads `readConfig(root)`. A `null` config or any error ends the turn with the reason `the config of <root> cannot be read: <errors joined by '; '>`.
- `[model, effort]` is `modelsOf(config, 'intake')[0]`.
- Seats are `deps.seats`, or else `loadSeats` of `seatFile(home)` when it exists and `null` otherwise. Errors give `the seats cannot be read: <errors>`.
- It loops `pickSeat(seats, read(ledgerFile(root)), now(), config.window_ms)`. `{ waitUntil }` ends the turn with `every seat is at its limit until <ISO time>`.
- It calls `start({ prompt, cwd: root, model, effort, role: 'lead', seat: { name, dir }, deadlineMs: config.deadlines.plan })`.
- It appends `{ kind: 'session', at, plan: '', checkpoint: '', task: <id>, role: 'intake', seat, model, effort, in, out, cache_read, cache_write, wall_ms: r.wallMs, outcome }` to `ledgerFile(root)`.
- When `r.limited`, it appends the `limit` line as `align` does and picks again. A throw of `start` ends the turn with its message.

**`begin(body)`**. These checks run in order. The first that fails gives `{ ok: false, reason }`, writes nothing and starts no session (`intake refuses`):
1. The keys are exactly `repo` and `idea`, both strings. Otherwise the reason is `the request names repo and idea`.
2. The trimmed idea is not empty, else `an idea is needed`. It is at most `IDEA_MAX` characters, else `the idea is longer than 20000 characters`.
3. When `readRepos(home)` throws, the reason is `cannot read the repo list: <message>`. When no listed repo is `sameRepo`, it is `not on the repo list: <repo>`. The root is the listed path, never the posted text.
4. When `readIntakes` throws, the reason is `cannot read the directions: <message>`.

Then it appends `{ id, repo: <root>, idea: <trimmed>, state: 'reading', direction: null, correction: null, plans: [], reason: null, at: now() }` and logs `intake <id> in <root>: reading`. It starts the first session in the background and keeps its promise for `idle()`. It gives `{ ok: true, said: 'reading <basename of root> for the direction of <id>', id }`.

After the first session (`intake direction`, `intake cancel`):
- **A record that is gone.** It was cancelled, so nothing is written. The log says `intake <id>: cancelled while it read`.
- **A good reply.** `r.ok` with a non-empty trimmed `r.text` makes the record `waiting`, with `direction` the trimmed text and `reason: null`. The log says `intake <id>: waiting for a yes`.
- **Anything else.** The record becomes `failed`. The reason is `the intake session ended with <outcome>`, or `the intake session gave no direction` for an empty text, or the reason that ended the turn. The log says `intake <id>: failed: <reason>`.

**`reply(body)`** (`intake refuses` covers its checks). Checks in order:
1. The keys are exactly `id` plus either `yes: true` or `correction` (a string). Otherwise the reason is `the request names id and either yes or correction`.
2. The id matches the id rule, else `invalid id: <id>`.
3. A correction is non-blank, else `a correction needs a text`, and at most `IDEA_MAX` characters long.
4. When `readIntakes` throws, it gives the reason above. When there is no record, it gives `no direction <id>`. A state other than `waiting` gives `<id> is <state>, not waiting for a yes`.

Then the record becomes `writing`, with `correction` (trimmed, or `null` for a yes) and `reason: null`. The log says `intake <id>: writing the goals`. The second session starts in the background with `goalsPrompt(record.repo, record.idea, record.direction, correction)`. It gives `{ ok: true, said: 'writing the goals of <id>', id }`.

After the second session (`intake yes`, `intake goals`):
- **A good reply.** On `r.ok`, when `parseGoals(r.text)` gives goals, it awaits `startGoal({ root: record.repo, goal })` for each goal in list order. The record becomes `started`, with `plans` the plan ids in that order. The log says `intake <id>: started <ids joined by ', '>`, and `wake()` is called exactly once.
- **Anything else.** No goal file is written. The record goes back to `waiting`, with its direction kept and the reason `the goals did not come back: <the parse error, or the session ended with <outcome>, or the reason that ended the turn>`. The log says `intake <id>: <that reason>`.

**`cancel(body)`** (`intake cancel`):
1. The keys are exactly `id`, and the id matches the id rule. Otherwise the reason is `the request names id` or `invalid id: <id>`.
2. A missing record gives `no direction <id>`. A record in `writing` gives `<id> is writing its goals; wait until they are written`.
3. It removes the record. `said` is `closed <id>` for a `started` record and `cancelled <id>: nothing started` otherwise. Plans that were already started stay.

**`recover()`** (`intake recover`):
- A `reading` record becomes `failed`, with the reason `the daemon stopped while it read the repo: bring the idea in again`.
- A `writing` record becomes `waiting`, with the reason `the daemon stopped before the goals were written: say yes again`.
- Other records stay byte for byte.
- It writes only when something changed. When the store cannot be read, it logs `intake: cannot read the directions: <message>`.

**`idle()`** resolves once no background turn of the desk is running.

Tests in `test/boardintake.test.ts`. Each test has:

- a fresh home;
- a listed repo X (`writeRepos`) with `selfwind.config.json` `{"models":{"intake":[["claude-sonnet-5-5","high"]]}}`;
- an unlisted twin Y;
- seats `[{ name: 's1', harness: 'claude-code', dir: null }]`;
- a fake `start` that records each call and gives the `SessionResult` the test sets, with usage `{ in: 1, out: 2, cache_read: 0, cache_write: 0 }` and `wallMs: 5`;
- `newId` giving `aaaaaaaaaaaa`, then `bbbbbbbbbbbb`;
- a wake counter.

The tests:

- `intake direction`:
  - `begin({ repo: X, idea: ' dark mode ' })` gives `ok`, the said text and the id. Right after the call, the store holds the record in `reading`.
  - After `idle()`, the fake reply `Goal: dark mode` gives the record `waiting` with that direction.
  - The one call has `cwd` X, `role: 'lead'`, model `claude-sonnet-5-5`, effort `high`, seat `s1`, and `deadlineMs` equal to the default `deadlines.plan`.
  - Its prompt starts with the body of the plan skill, holds `dark mode`, `- Root: <X>` and `Do step 1 now and nothing more`, and holds no `Start command:`.
  - X's ledger holds one session line with `role: 'intake'`, `plan: ''` and `task: 'aaaaaaaaaaaa'`.
  - A failing reply gives a second idea the state `failed` with the reason `the intake session ended with error`.
  - `opening(X, 'dark mode')` of `src/cmd/plan.ts` still holds `- Start command: `.
- `intake yes`:
  - From a `waiting` record, `reply({ id, yes: true })` gives `ok` and leaves the record in `writing` right after the call.
  - The second prompt holds the direction, `Yes to this direction.` and `Do step 2 now`.
  - The fake reply is a json block with the goals `First part`, then `Second part`. After `idle()`:
    - X/plans holds `0001-first-part.goal.txt` and `0002-second-part.goal.txt`, with the texts `First part\n` and `Second part\n`;
    - the record is `started` with `plans` equal to `['0001-first-part', '0002-second-part']`;
    - the wake count is 1.
  - The ledger holds no `touch` line.
- `intake correction`:
  - `reply({ id, correction: 'only the settings page' })` reaches a fake `start` that asserts, while it runs, that X/plans holds no `.goal.txt`.
  - The prompt holds `A correction, which is a yes to the corrected direction:` and `only the settings page`.
  - After `idle()`, the one goal is written.
- `intake cancel`:
  - **A waiting record.** Cancel gives `cancelled <id>: nothing started`, and the store loses the record. X has no `plans` folder or no `.goal.txt`, and no session started.
  - **A record that is reading.** The fake `start` stays pending until the test resolves it. Cancel gives ok. After the test resolves it and calls `idle()`, the store holds no record with that id.
  - **A record that is writing.** Cancel is refused with `<id> is writing its goals; wait until they are written`.
  - **A started record.** Cancel gives `closed <id>`, and its goal files stay.
- `intake refuses`. Each of these gives `ok: false` with its reason, starts no session, and leaves `intake.json` with the bytes it had (or absent) and the wake count at 0:
  - a body that is not an object, a missing `idea`, an extra key, `repo: 1`;
  - a blank idea, an idea of `IDEA_MAX + 1` characters;
  - the unlisted Y, and a home whose `repos.json` holds `{`;
  - a `reply` with both `yes` and `correction`, `yes: false`, the id `../x`, the unknown id `cccccccccccc`, a blank correction, and a reply to a `reading` record;
  - a `cancel` of an unknown id.
- `intake recover`:
  - `writeIntakes` stores four records: `reading`, `writing` (with a direction), `waiting` and `started`.
  - A fresh desk's `recover()` turns the first into `failed` and the second into `waiting`, each with its reason above. The `waiting` and `started` records come back deep-equal.
  - `readIntakes` of a file that holds `{` throws `intake.json is not a list`, and `recover()` then logs the line above and does not throw.
- `intake goals`:
  - `parseGoals` gives each of the five errors above for these texts: no block, a block with `{`, `[]`, a list of 11 strings, `["a", " "]`, and `["a\nb"]`.
  - It gives `['a', 'b']` for a block with `[" a ", "b"]` that stands between other text.
  - A second session whose reply holds `["a\nb"]` leaves X/plans without a `.goal.txt`. The record goes back to `waiting` with the reason `the goals did not come back: goal 1 holds a line break` and its direction kept. The wake count stays 0.

### t2

`src/boardserver.ts` changes. Every pinned line of this file stays exactly as it is, with its leading spaces, exactly once. A shape that keeps the ten spaces in front of `changed();` is one guard factory, used by both `POST /answer` and the extra routes:

```ts
const guarded = (handle) => {
  return async (req, res) => {
    // ...
    if (reply.ok === true) {
      // ...
      changed();
```

The levels of this shape sit at 4, 6, 8 and 10 spaces.

```ts
export type Post = (body: unknown) => Promise<AnswerReply>;
export interface BoardOptions {
  // as today, with:
  posts?: Record<string, Post>;
}
```

- Each key of `opts.posts`, a pathname such as `/intake`, becomes the route `POST <key>`. It has exactly the guard and the answers of `POST /answer`: the same checks in the same order, the same statuses and reasons, JSON with no-store and no `Access-Control-*` header, 200 plus `changed()` when `reply.ok === true`, and 409 otherwise. (`server posts`)
- `GET` of such a path gives 405. A path that is not a key gives 404. `POST /answer` works as before when `answer` and `posts` are both given. (`server posts`)
- Nothing else changes, and every test of `test/boardserver.test.ts` that exists stays as it is.

Test `server posts` in `test/boardserver.test.ts`:

- Setup: `debounceMs` 50, a page that echoes its token, and a fragment whose text the test sets. `answer` records its bodies, and `posts` is `{ '/intake': h1, '/intake/reply': h2 }`, where each records its bodies and gives the reply the test sets.
- With a stream open and its first event read, the text changes. A right post to `/intake` gives 200 with `{ ok: true, said: 's', id: 'aaaaaaaaaaaa' }`, and h1 got the parsed body. An event with the new text comes within 3 s.
- A reply `{ ok: false, reason: 'r' }` from h2 gives 409 with that JSON.
- `/intake` without a token, with `Origin: http://evil.example`, or with `Content-Type: text/plain` gives 403, 403 and 415. None of them reaches h1.
- `GET /intake` gives 405. A right post to `/answer` still reaches `answer`.
- Every answer of a post route above has `content-type: application/json; charset=utf-8`, `cache-control: no-store`, and no header whose name starts with `access-control-`.
- A server without `posts` gives 404 for `POST /intake`.

### t3

`src/board.ts` changes. Every pinned line stays exactly once. It imports `readIntakes` and the type `Intake` from `src/boardintake.ts`.

- `BoardData` gets two optional fields, `intakes?: Intake[]` and `intakeError?: string | null`.
  - `boardData(home)` fills them from `readIntakes(home)`: `intakes` is `[]` and `intakeError` is the message when it throws. It also fills them when the repo list cannot be read.
  - `boardHtml` takes a missing `intakes` as `[]`.
- **The section.** `boardHtml` puts the section right before `<div class="lanes">`. Its new-goal part is exactly this text, on one line (`board intake panel`):

  ```text
  <section class="intake" aria-label="New goal"><div class="new-goal" data-box><button type="button" class="new" data-act="new-goal">+ New goal</button><form class="goal-form" hidden><select name="repo" aria-label="Repo">OPTIONS</select><textarea name="idea" rows="4" aria-label="Your idea"></textarea><button type="submit" class="send">Show the direction</button> <button type="button" class="reply" data-act="new-cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></div>DIRECTIONS</section>
  ```

  - `OPTIONS` holds one `<option value="<escapeHtml(path)>">` per repo of `data.repos`, in list order, with the text `escapeHtml(name)`. The option of the chosen filter repo gets ` selected` right after its value attribute.
  - `DIRECTIONS` holds one article per record. When a filter chooses a repo, only the records whose `repo` is that path are shown.
  - When `intakeError` is set, `<p class="problem">cannot read the directions: <escaped message></p>` comes right after the new-goal div.
- **One direction**, with every text from the record put through `escapeHtml` (`board intake panel`):

  ```text
  <article class="direction" data-box data-intake="ID" data-state="STATE"><p class="meta"><span class="chip chip-N">REPO NAME</span> <span class="id">ID</span></p><p class="idea">IDEA</p>BODY<p class="refused" role="alert" hidden></p></article>
  ```

  `N` is the index of the repo in `data.repos` modulo 5, or 0 when it is not there. `BODY` is:
  - `reading`: `<p class="progress">Reading the repo for the direction. This takes minutes, and you can close the page.</p><button type="button" class="reply" data-act="drop">Cancel</button>`
  - `waiting`: `<div class="direction-text">DIRECTION</div>`, then `<p class="note">REASON</p>` only when `reason` is set. Then:

    ```text
    <div class="actions"><button type="button" class="new" data-act="yes">Yes, start it</button> <button type="button" class="reply" data-act="correct">Correct it</button> <button type="button" class="reply" data-act="drop">Cancel</button></div><form class="correct-form" hidden><textarea name="correction" rows="3" aria-label="Your correction"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="correct-cancel">Cancel</button></form>
    ```

  - `writing`: `<p class="progress">Writing the goals.</p>`
  - `started`: `<p class="progress">Started: IDS. They wait in Ready.</p><button type="button" class="reply" data-act="drop">Close</button>`, where IDS are the plan ids joined by `, `.
  - `failed`: `<p class="note">REASON</p><button type="button" class="reply" data-act="drop">Close</button>`
- **CSS.** It adds the following, each with `box-shadow` offsets and `0` (`board intake panel` asserts each selector):
  - `.intake`: flex column, gap 16px.
  - `.new`: the look of `.follow` (yellow, ground text, a 3px solid text border, radius 999px, padding 6px 14px, `font: inherit`, weight 800, `box-shadow: 3px 3px 0 #0E0C24`, cursor pointer).
  - `.goal-form, .correct-form`: flex column, gap 8px.
  - `select`: the look of `textarea`.
  - `.direction`: the look of `.card` with `box-shadow: 5px 5px 0 var(--yellow)`.
  - `.direction-text`: `white-space: pre-line`, text colour.
  - `.actions`: flex, wrap, gap 8px.
- **Script.** The answer flows of part 2 keep their DOM calls, and `board script` passes unchanged.
  - **One fetch.** One function holds the only fetch: `function send(path, body)` returns `fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Selfwind-Token': token }, body: JSON.stringify(body) }).then(function (r) { return r.json(); })`. `post` calls `send('/answer', body)`.
  - **Clicks.** The click handler checks the acts of part 2 first, with the same calls as before. Only the new acts call `e.target.closest('[data-box]')`:
    - `new-goal` and `correct` show `box.querySelector('form')` and call `focus()` on `box.querySelector('textarea')`.
    - `new-cancel` and `correct-cancel` hide the form, set the textarea's `value` to `''` and show the held fragment.
    - `yes` posts `{ id, yes: true }` to `/intake/reply`.
    - `drop` posts `{ id }` to `/intake/cancel`.
    - `id` is `box.getAttribute('data-intake')`.
  - **Submits.** The submit handler calls `e.preventDefault()`. When `e.target.closest('[data-question]')` gives an element, it does what it did before. Otherwise it takes `box = e.target.closest('[data-box]')`:
    - When `box.getAttribute('data-intake')` is not `null`, it posts `{ id, correction: <textarea value> }` to `/intake/reply`.
    - Otherwise it posts `{ repo: box.querySelector('select').value, idea: <textarea value> }` to `/intake`.
  - **A box post.**
    - It hides `box.querySelector('.refused')` and disables every button of `box.querySelectorAll('button')`, walked with an index loop. Then it calls `send`.
    - On `ok: true`, it sets `said.textContent = reply.said` and `said.hidden = false`, hides the box's form when it has one, and shows the held fragment.
    - On `ok: false`, it shows `reply.reason` in `.refused` and turns the buttons back on.
    - On a rejected promise, it does the same with `The board cannot reach the daemon.`
- `test/board.test.ts` `board controls` changes only in its two `<button` asserts. They now assert that each `<article class="card"…</article>` of those fragments holds no `<button`.

Tests in `test/board.test.ts`:

- `board intake panel`:
  - Data with the repos `/r/alpha` and `/r/b"eta`, and one record in each of the five states. The waiting record's direction is `a <b> & c`, with the reason `r1`. The started record has the plans `0007-x` and `0008-y`.
  - `boardHtml(data, null)` holds the new-goal part with both options, the second as `value="/r/b&quot;eta"`, right before `<div class="lanes">`. It holds each direction article with its body exactly as above, and `a &lt;b&gt; &amp; c` inside `<div class="direction-text">`.
  - With the filter `/r/alpha`, the alpha option holds ` selected`, and only alpha's records are shown.
  - Data without `intakes` gives the section with no `<article class="direction"`. `intakeError: 'x<y'` gives `cannot read the directions: x&lt;y`.
  - `boardData(home)` gives the records written with `writeIntakes`. With `intake.json` holding `{`, it gives `intakes: []` and an `intakeError`, and still reads its cards.
  - Every new CSS selector is in the page.
- `board intake script`:
  - Setup: the script runs from `pageHtml('tok')` with `vm.runInNewContext`, with fakes as in `board script`, plus two boxes:
    - a new-goal box (`data-intake` gives `null`) with a select whose `value` is `C:\r`;
    - a direction box with `data-intake` `aaaaaaaaaaaa`.

    Each box has a form, a textarea, a `.refused` and buttons. `e.target.closest('[data-question]')` gives `null` for both, and `closest('[data-box]')` gives the box.
  - A click on `new-goal` shows the form and focuses the textarea. A push of `X` while it is open is held.
  - A submit with the idea `dark mode` calls `fetch` once, with `/intake`, `POST`, `Content-Type: application/json`, `X-Selfwind-Token: tok` and the body `{ repo: 'C:\\r', idea: 'dark mode' }`. Every button of the box is then disabled.
  - The reply `{ ok: true, said: 'reading r for the direction of aaaaaaaaaaaa', id: 'aaaaaaaaaaaa' }` sets `said.textContent` to that text and shows it. It hides the form and sets `board.innerHTML` to `X`.
  - A click on `yes` posts `{ id: 'aaaaaaaaaaaa', yes: true }` to `/intake/reply`.
  - `correct`, then a submit with `smaller`, posts `{ id: 'aaaaaaaaaaaa', correction: 'smaller' }` to `/intake/reply`.
  - `drop` posts `{ id: 'aaaaaaaaaaaa' }` to `/intake/cancel`.
  - The reply `{ ok: false, reason: 'no direction aaaaaaaaaaaa' }` shows that text in the box's `.refused` and turns its buttons back on. A rejected fetch shows `The board cannot reach the daemon.`
  - `new-cancel` hides the form, clears the textarea and shows the held fragment.

### t4

`src/cmd/daemon.ts` changes in `main` only. Every pinned line stays exactly once, and `--once` prints exactly what it printed before and makes no desk.

- Inside `if (!once)`, before the board starts, it makes `const intake = intakeDesk({ home, wake: () => { daemon?.wake(); }, log })` and calls `intake.recover();` on a line of its own. (`board intake entry`)
- `startBoard` also gets `posts: { '/intake': async (b) => intake.begin(b), '/intake/reply': async (b) => intake.reply(b), '/intake/cancel': async (b) => intake.cancel(b) }`. The pinned texts of that call stay as they are.
- It imports `intakeDesk` from `src/boardintake.ts`.

`test/daemon-cmd.test.ts` gets one new test at the end, and nothing else changes.

The test `board intake entry` has the test timeout 90000. **It never posts to `/intake` for a listed repo.**

- **Setup.**
  - A fresh home and a repo R from `makeRepo({ 'README.md': 'x\n' })`, listed with its checked-out branch.
  - An unlisted fresh directory U.
  - `writeIntakes(home, …)` stores two records:
    - W: id `aaaaaaaaaaaa`, repo R, the idea `Add a dark mode`, state `waiting`, the direction `Goal: a <dark> mode`;
    - S: id `bbbbbbbbbbbb`, repo R, state `reading`.
  - The daemon starts with `startDaemonCli(home, '0')`, and the url comes from `boardUrl`.
- **After the start.** `GET <url>board` holds:
  - `data-intake="aaaaaaaaaaaa" data-state="waiting"`, `Goal: a &lt;dark&gt; mode` and `Yes, start it`;
  - `data-intake="bbbbbbbbbbbb" data-state="failed"`.

  In `readIntakes(home)`, S is `failed`, with a reason that starts with `the daemon stopped while it read the repo`.
- **The token.** It is read from `GET <url>` with `/<meta name="selfwind-token" content="([0-9a-f]{64})">/`.
- **No token.** A post to `<url>intake/cancel` with the right `Origin` and JSON but no token gives 403, and the store still holds W.
- **An unlisted repo.** A post to `<url>intake` with the token and `{ repo: U, idea: 'x' }` gives 409 with the reason `not on the repo list: <U>`. The store still holds two records.
- **A cancel.** A post to `<url>intake/cancel` with the token and `{ id: 'aaaaaaaaaaaa' }` gives 200 with `said` `cancelled aaaaaaaaaaaa: nothing started`. The store no longer holds W, and R holds no `.goal.txt`. A fresh `GET <url>board` holds no `data-intake="aaaaaaaaaaaa"`.
- **Cleanup.** `finally` stops the daemon with `stopDaemon` before it removes the home, R and U.

### t5

`docs/commands.md`: the line that starts with `- The board:` gets one new passage. It goes right after the sentence that ends with `with \`selfwind act\`.` Every pinned text stays exactly once. The whole line becomes (`commands doc`):

```text
- The board: while `selfwind daemon` runs without `--once`, it serves a page on this PC only, at `http://127.0.0.1:4747/`, and prints that address when it starts. Open it in a browser. It shows the plans that `selfwind status --all` shows, in three lanes, Needs answer, Ready and Building, with each open question and its recommendation, and a row of links shows one repo or all. It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more. On a Needs answer card, Follow advice takes the recommendation and Answer sends your own text, as `selfwind answer` does; only the page itself can send an answer, and a manual action still runs in the terminal with `selfwind act`. + New goal brings an idea in for a listed repo without a terminal: the daemon runs the intake of `selfwind plan` on `models.intake`, with tools that only read, and the page shows the direction it gives. Yes, start it, or a correction, writes the goals down as `selfwind start` does, in build order, and their cards appear in Ready; Cancel starts nothing. A direction that waits for its yes stays on the board, also after you close the page or the daemon restarts. `SELFWIND_BOARD_PORT` sets another port, and `0` takes a free one. When the port is taken, the daemon says so and builds on without the board.
```

`test/commands-doc.test.ts`: the entry of that line in `DOC` becomes this text. Nothing else changes.

## Checkpoints

```json
[
  {"id":"c1","title":"A new goal from the board","delivers":"The board has + New goal: a listed repo and an idea run the intake in the daemon with two one-shot read-only sessions, the direction shows on the page, a yes or a correction writes the goals with startGoal in build order and wakes the daemon, Cancel writes nothing, and a running or waiting direction is kept in ~/.selfwind/intake.json and shown again after a restart. Only a request from the board page itself reaches the new routes. The commands doc says so.","use":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. There is one checkpoint with five tasks.
   - t1, t2 and t5 are built side by side.
   - t3 goes after t1: the board reads and renders the records of `src/boardintake.ts`.
   - t4 goes after t1, t2 and t3: it wires the desk into the daemon and the board, and its test reads the fragment.
2. The driver does the rest in its fixed order: it builds each task in a scratch worktree, promotes the files the task owns, proves the criteria, has a fresh reviewer read the diff, runs the `use` command, and commits.
3. The `use` command is `board intake entry`. It starts the real daemon with a throwaway home that already holds a waiting direction and a stale running one. Then it checks four things:
   - the page shows both after the start, the stale one as failed;
   - the guard refuses a post without the token;
   - an unlisted repo is refused;
   - a cancel removes the direction and writes no goal.

   It starts no session.
4. The fake harness is the injected `start` of `intakeDesk`. The tests of t1 drive the whole intake through it: direction, yes, correction, cancel, bad goals and recovery. No test runs `claude`.
5. No browser runs. `board intake script` runs the page's script against fakes of the DOM calls named in t3.
6. This plan names no manual action. The real try-out below is a look after the ship, not a step of the build.

## The proof

```json
[
  {"id":"intake-direction","task":"t1","claim":"An idea posted for a listed repo runs one read-only session in that repo on the first intake pair, with the plan skill and the board brief, logs it to the repo's ledger, and stores the reply as a direction that waits.","test":["node","--test","--test-name-pattern","intake direction","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Run the intake session with the role builder, and so with tools that write, instead of the role lead.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-yes","task":"t1","claim":"A yes on a waiting direction writes one goal file per goal the session gave, as startGoal writes it, in build order, records the plan ids and wakes the daemon once.","test":["node","--test","--test-name-pattern","intake yes","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Write the goals in the reverse of the order the session gave them.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-correction","task":"t1","claim":"A correction reaches the second session in its prompt before any goal file is written.","test":["node","--test","--test-name-pattern","intake correction","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Leave the correction out of the prompt of the second session.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-cancel","task":"t1","claim":"Cancel removes a direction and writes no goal, also while its session still runs, and is refused while the goals are being written.","test":["node","--test","--test-name-pattern","intake cancel","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Store the reply of a first session whose record was cancelled while it ran.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-refuses","task":"t1","claim":"A request with a bad shape, a blank or too long idea, an unlisted repo, an unknown id or a direction that does not wait gets its reason, writes nothing and starts no session.","test":["node","--test","--test-name-pattern","intake refuses","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Take the posted repo without checking that it is on the list.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-recover","task":"t1","claim":"Directions on disk survive a new desk: a running one becomes failed or waiting again with its reason, and a waiting or started one stays as it was.","test":["node","--test","--test-name-pattern","intake recover","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Turn a waiting direction into a failed one on recovery.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"intake-goals","task":"t1","claim":"Only one fenced json list of 1 to 10 one-line goals is taken as the goals; any other reply writes nothing and leaves the direction waiting with the reason.","test":["node","--test","--test-name-pattern","intake goals","test/boardintake.test.ts"],"mutation":{"file":"src/boardintake.ts","intent":"Accept a goal that holds a line break.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"server-posts","task":"t2","claim":"Each extra post route of the board answers only POST, behind the same guard and with the same answers as POST /answer, and refreshes the open pages after a reply that went through.","test":["node","--test","--test-name-pattern","server posts","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register each extra post route under GET instead of POST.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-panel","task":"t3","claim":"The fragment holds the + New goal panel with the listed repos and each direction in its state with its controls, every text from disk escaped, and boardData reads the directions from the home.","test":["node","--test","--test-name-pattern","board intake panel","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Show the direction text without escaping it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-script","task":"t3","claim":"The page's script posts an idea, a yes, a correction and a cancel to their routes with the page's token, shows the reply or the reason, and holds a push while a form is open.","test":["node","--test","--test-name-pattern","board intake script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Post the yes to /intake/cancel instead of /intake/reply.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-intake-entry","task":"t4","claim":"Through the real daemon, a waiting direction on disk shows on the board after the start, a stale running one shows as failed, the guard and the repo list hold, and a cancel removes the direction and writes no goal.","test":["node","--test","--test-name-pattern","board intake entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Skip the recovery of the directions when the daemon starts.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"doc-board-new-goal","task":"t5","claim":"docs/commands.md says that + New goal runs the intake from the board, that a yes writes the goals as selfwind start does, and that Cancel starts nothing.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say that Cancel starts the goals too.","find":"","replace":""},"status":"failed","evidence":null}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Do both intake sessions run with the role `lead` (tools `Read,Grep,Glob`), and is the daemon the only writer of goal files, always through `startGoal`?
- Is the root of every session and every goal the listed path, never the posted text?
- Do `skills/plan/SKILL.md`, `src/cmd/plan.ts` and the output of `selfwind plan --print` stay exactly as they were?
- Does any new route skip a check of the guard of `POST /answer`, or carry an `Access-Control-*` header?
- Is every change of `intake.json` one synchronous read, change and write?
- Is every text from disk or from a reply put in the page through `escapeHtml` or `textContent`?
- Does the intake write a `touch` line, take the worker endpoint, or block the daemon's round? It must do none of them.
- Does any test start a real session, or post to `/intake` of a real daemon for a listed repo?
- Does every pinned text still stand exactly once, with its leading spaces?
- Did a test that exists change anywhere but in the two `<button` asserts of `board controls` and the `DOC` entry?
- Did anything change outside the owned files, and is anything in the diff secret-shaped?

Hand over: the plan file and git are the whole state. After the ship, the owner restarts the daemon and opens the board. They click **+ New goal**, pick a repo, type a small idea and click **Show the direction**. They wait for the direction (they may close the page in between), click **Yes, start it**, and see the plan id named and a new card in Ready. This is the "used for real" check of the goal. It costs one real intake on a seat, so only the owner starts it.

Left out on purpose, with the reason:

- **No interactive session.** The sessions of the line are one-shot. The second one gets the first exchange in its prompt, so no session has to stay alive while the owner thinks.
- **No card in Needs answer for a direction.** A card needs a plan id, which a direction does not have yet. The direction shows in its own section of the board.
- **No kill of a running intake session when the daemon stops.** The session ends at its own deadline. `recover()` marks its direction at the next start, so the owner can bring the idea in again or say yes again.
- **No human touch for the yes.** The intake in a terminal writes none either, and the touches of a plan stay the answers to its own questions.
- **No change to the README.** Its Status still holds. Part 2 already states that the board answers questions.

Next plans, in order: parts 4 and 5 of the board (plans 0036 and 0037), each already started as a goal.
