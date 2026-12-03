# Plan 0037: the board, part 5 of 5: the seats panel

## Goal

The board that the daemon serves on 127.0.0.1 gets a Seats panel above the lanes. It lists every seat in the user's seats file by name. For each seat it shows how full the login is this week: the used share of the weekly window as a percentage, a bar that is sky (#7FD8FF) and turns coral (#FF8A65) above 80 percent, when the window resets and how old the reading is. These are the numbers that `selfwind seats` prints, and they come from `src/readings.ts` and `src/seats.ts`. The five-hour window stands small next to the week. A limited seat shows until when it is limited. A window whose reset has passed shows `reset since`. A seat without a reading shows `not read yet` instead of 0 percent. The panel is part of the pushed fragment, so it refreshes with the page. The panel only reads. It never logs in, never adds or removes a seat and has no button. It never starts a session, so `selfwind seats --fresh` stays a terminal command. It shows only the seat's name and never reads anything inside the seat's directory. The way the line picks a seat does not change.

The open points of the goal are settled from the code:

- **Which reading counts when several repos use one seat.** The board takes the same rule as `selfwind seats` and applies it to every repo on the list. It joins the ledger lines of all listed repos and passes them to `seatUse`, which keeps the newest session line that carries a reading. That reading wins over the one kept in the home (`lastReading`) only when it is strictly newer, as in `src/cmd/seats.ts`. Run in a listed repo, `selfwind seats` shows the same numbers, unless another listed repo has a newer reading. In that case the board shows the newer one, which is the truer number. A limit counts the same way: the latest `limit` line that is still in the future, over all listed repos.
- **Tokens for a seat without a reading.** Yes, the panel shows them, in small text. `selfwind seats` already prints `N tokens in window` for such a seat, and `seatUse` sums them over the joined ledgers at no extra cost. The label reads `tokens by Selfwind in the last 5 h`, so nobody takes it for how full the login is.

Left alone:
- logging in, and adding or removing seats;
- `selfwind seats` and its output;
- `src/seats.ts`, `src/readings.ts` and `src/cmd/seats.ts`;
- `src/cmd/daemon.ts` and the watched folders;
- seat picking;
- the docs.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0037-board-part-5-of-5-seats-panel-issue-57`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies. Nothing checks the types, so write them right yourself.
  - Use erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes. Type-only imports use `import type`.
  - The page's CSS is an array of strings inside `src/board.ts`, one rule per string.
  - Tests use `node:test` and `node:assert/strict`. Fixtures go in fresh directories under `os.tmpdir()`, and the test removes them. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell. No secret-shaped literal anywhere. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply.
  - Never start a real session. Never run `claude`, `npm`, `selfwind seats --fresh`, `selfwind queue`, `selfwind start`, `selfwind run` or `selfwind act`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`, through `startDaemonCli` and `stopDaemon`, with a fresh home and `SELFWIND_BOARD_PORT` `0`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts in `src/board.ts`. Each stays in the file exactly as it is, exactly once. This plan changes none of them, so it adds no Replaced line.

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
```

- What exists, read on 2026-12-03 with main at 5df18a9:
  - **`src/seats.ts`:**
    - `seatFile(home)` is `<home>/.selfwind/seats.json`.
    - `loadSeats(text | null)` gives `{ seats, errors }`. `null` gives the one seat `default`. A seat is `{ name, harness, dir }`, and names match `/^[a-z0-9][a-z0-9-]*$/`. Text that is not JSON gives the one error `seat file: not valid JSON`. An array whose items are not objects gives one error per item, such as `seat #1: must be an object`.
    - `seatUse(seats, events, now, WINDOW_MS)` gives per seat `{ seat, tokens, limitedUntil, reading, room }`:
      - `tokens` is the sum of `in`, `out`, `cache_read` and `cache_write` of the session lines after `now - windowMs`;
      - `limitedUntil` is the latest `until` of a `limit` line that is still in the future;
      - `reading` is `{ at, five_hour, seven_day }` of the newest session line that carries a window.
    - `WINDOW_MS` is five hours.
  - **`src/readings.ts`:**
    - `Reading` is `{ seat, at, five_hour, seven_day }`, and a `Window` is `{ used, resetsAt }`, where `used` 1 is the whole window.
    - `readingFile(seat, home)` is `<home>/.selfwind/readings/<seat>.json`.
    - `lastReading(seat, home)` gives that file's reading or `null`.
    - `keepReading(reading, home)` writes it.
    - `clock(ms, now)` gives `HH:MM`, or `Day HH:MM` on another day. `age(at, now)` gives `just now`, `5 min ago`, `3 h ago` or `2 d ago`.
    - Its private `windowText` prints `<label> -`, `<label> reset since` or `<label> <round(used*100)>% (resets <clock>)`.
  - **`src/cmd/seats.ts` `list()`:**
    - It runs `seatUse` over the ledger of the cwd and takes the ledger reading only when `u.reading.at > kept.at` (as `{ seat: name, ...u.reading }`), else `lastReading(name)`.
    - A seat without a reading prints `<tokens> tokens in window`.
    - A line looks like `alpha  5h reset since  week 42% (resets Thu 10:00)  read 5 min ago  free`.
  - **`src/ledger.ts`:** `ledgerFile(root)` is `<root>/.selfwind/ledger.jsonl`; `read(file)` gives `[]` for a missing file, throws when the path is a directory (its `readFileSync` fails), keeps valid lines whole (extra fields such as `five_hour` stay) and skips bad lines; `append(file, entry)` validates the known fields only.
  - **`src/board.ts`:**
    - `BoardData` is `{ builder, listError, repos, cards }`.
    - `boardData(home)` reads `readRepos(home)` and returns early with `listError` when that throws.
    - `boardHtml(data, filter)` pushes the header, the nav and the problem lines, then `<div class="lanes">…`.
    - `escapeHtml` is exported. It escapes `&`, `<`, `>`, `"` and `'`.
    - The `.head` CSS rule is a bordered flex heading. `.bar` and `.bar span` (sky) already exist.
  - **`test/board.test.ts`:** it has `data(repos, cards, builder, listError)`, which builds a `BoardData` without seats, plus `makeRepo()` and `git()`.
  - **`test/daemon-cmd.test.ts`:** it has `makeRepo(files)`, `homeDir`, `cliEnv(home)`, `runCli(args, cwd, home)` (which runs `bin/selfwind.ts` with that home), `removeDir`, `startDaemonCli(home, port)`, `stopDaemon(child)` and `boardUrl(out)`. The server also serves the fragment at `GET /board`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/boardseats.ts: the seats of the home with their newest reading over the home and every listed repo, read-only and never inside a seat's directory","owns":["src/boardseats.ts","test/boardseats.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/board.ts: the Seats panel in boardData and the fragment, its look, and the daemon test through the real entry point","owns":["src/board.ts","test/board.test.ts","test/daemon-cmd.test.ts"],"waits":["t1"],"why":"boardData calls seatsData from src/boardseats.ts (t1), and the tests of t2 read real seats through it."}
]
```

### t1

`src/boardseats.ts` is new. It imports:
- `loadSeats`, `seatFile`, `seatUse` and `WINDOW_MS` from `src/seats.ts`;
- `lastReading` and the type `Reading` from `src/readings.ts`;
- `read` and `ledgerFile` from `src/ledger.ts`;
- `existsSync` and `readFileSync` from `node:fs`.

It writes nothing, knocks no endpoint, starts nothing and never reads `seat.dir` or any path under it. (`seats view private`)

```ts
export interface SeatLine { name: string; reading: Reading | null; limitedUntil: number | null; tokens: number }
export interface SeatsView { now: number; error: string | null; seats: SeatLine[] }
export function seatsData(home: string, repos: string[], now: number): SeatsView
```

`seatsData(home, repos, now)`:
- **The seats.** `loadSeats(existsSync(seatFile(home)) ? readFileSync(seatFile(home), 'utf8') : null)`.
  - When the read throws, the result is `{ now, error: <its message>, seats: [] }`. (`seats view merge`)
  - When `errors` is not empty, the result is `{ now, error: errors.join('; '), seats: [] }`. (`seats view merge`)
- **The ledger lines.** `events` joins `read(ledgerFile(p))` for each `p` of `repos`, in order. A repo whose read throws adds nothing, and the others still count. (`seats view merge`)
- **Each seat.** `uses = seatUse(seats, events, now, WINDOW_MS)`. For each use, in seat order:
  - `kept = lastReading(u.seat.name, home)`;
  - `reading` is `{ seat: u.seat.name, ...u.reading }` when `u.reading !== null && (kept === null || u.reading.at > kept.at)`, else `kept`; on equal `at` the home's reading stays;
  - the line is exactly `{ name, reading, limitedUntil: u.limitedUntil, tokens: u.tokens }`, with these four keys in this order. (`seats view merge`, `seats view private`)

Tests in `test/boardseats.test.ts`. Ledger lines are written with `append(ledgerFile(repo), …)`. A session line holds every field that `append` asks for, plus `five_hour` and `seven_day` when it carries a reading. Repos are plain temp directories. `now` is `Date.now()`, taken once.

- `seats view merge`:
  - **Setup.**
    - `seats.json` lists `alpha`, `beta`, `gamma` and `delta`, each with a `dir` under the home.
    - Repos R1 and R2 are passed as `[R1, R2]`.
    - **alpha:** the home has a reading at `now - 600000` with week used `0.42`. R1 has a session at `now - 300000` with week `{ used: 0.55, resetsAt: now + 3 days }`. R2 has one at `now - 1200000` with week used `0.9`. The view gives week used `0.55`, `at` `now - 300000` and `seat` `alpha`.
    - **beta:** the home has a reading at `now - 60000` with week used `0.3`. R1 has a session reading at `now - 1800000`. The view gives the home's reading.
    - **delta (equal times):** the home has a reading at `now - 900000` with week used `0.2`. R1 has a session reading at exactly `now - 900000` with week used `0.7`. The view gives the home's reading, week used `0.2`.
    - **gamma:** it has no reading. R1 has a session with `in` 100 at `now - 60000`. R2 has a session with `out` 50 at `now - 120000`, and one with `in` 1000 at `now - 6 h`. The view gives `reading` `null` and `tokens` `150`.
    - **Limits:** R2 has a `limit` line for beta until `now + 3600000`, and R1 has one until `now + 7200000`. The view gives beta `limitedUntil` `now + 7200000`. A limit of gamma that has already passed gives `null`.
  - **Broken repos.**
    - A path in `repos` that does not exist adds nothing and does not throw.
    - Repo R3 has a directory created at `ledgerFile(R3)`, so its read throws. `seatsData(home, [R3, R1, R2], now)` does not throw and gives the same four lines as `[R1, R2]` (`assert.deepEqual`), so alpha still gets week used `0.55` and gamma `tokens` `150`.
  - **The seat file.**
    - A home without `seats.json` gives one seat `default`, with `reading` `null`.
    - `seats.json` holding `{` gives `error` `seat file: not valid JSON` and `seats` `[]`.
    - `seats.json` holding `[1, 2]` gives `error` `seat #1: must be an object; seat #2: must be an object` and `seats` `[]`. The test also asserts that `loadSeats('[1, 2]').errors` has length 2 and that `error` equals their `join('; ')`.
    - A home where `seatFile(home)` is a directory: the test catches the message of its own `readFileSync(seatFile(home), 'utf8')`. `seatsData` does not throw and gives `error` equal to that message (not empty) and `seats` `[]`.
- `seats view private`:
  - **Setup.** The setup of alpha above. Alpha's `dir` exists and holds `marker.txt` with the text `inside-the-seat`.
  - **The read spy.** The test wraps `readFileSync`, `existsSync`, `statSync`, `lstatSync`, `readdirSync`, `openSync`, `accessSync` and `realpathSync` on the default export of `node:fs`. Each wrapper records `String(args[0])` and calls the original.
  - **The side-effect spy.** In the same way the test wraps:
    - on the default export of `node:fs`: `writeFileSync`, `appendFileSync`, `mkdirSync`, `rmSync`, `unlinkSync`, `renameSync`, `copyFileSync` and `writeSync`;
    - on the default export of `node:child_process`: `spawn`, `spawnSync`, `exec`, `execSync`, `execFile`, `execFileSync` and `fork`;
    - on the default exports of `node:http` and `node:https`: `request` and `get`;
    - on the default export of `node:net`: `connect` and `createConnection`;
    - and `globalThis.fetch`.

    Each of these wrappers records its name and calls the original.
  - **The run.** The test calls `syncBuiltinESMExports()` from `node:module` and runs `seatsData`. It puts every original back in `finally` and calls `syncBuiltinESMExports()` again. Before and after the run it takes a snapshot of the home: every path under it, found recursively, with its size and `mtimeMs`.
  - **The asserts.**
    - The recorded paths include `readingFile('alpha', home)`.
    - None of them, after `path.resolve`, and in lower case on `win32`, equals alpha's dir or starts with it plus `path.sep`.
    - The side-effect spy recorded no call.
    - The two snapshots of the home are equal (`assert.deepEqual`).
    - `Object.keys` of each line is `['name', 'reading', 'limitedUntil', 'tokens']`.
    - `JSON.stringify` of the view holds neither the dir nor `inside-the-seat`.

### t2

`src/board.ts` changes. Every pinned line stays exactly once. Changes:
- Import `seatsData` and the type `SeatsView` from `src/boardseats.ts`, and `age` and `clock` from `src/readings.ts`.
- `BoardData` gets the optional field `seats?: SeatsView`.
- `boardData(home)` takes `now = Date.now()` once:
  - On a list error it returns `seats: seatsData(home, [], now)` along with what it returns today.
  - Otherwise it returns `seats: seatsData(home, repos.map((r) => r.path), now)`.

  (`board seats data`)
- `export function seatsHtml(view: SeatsView): string`. `boardHtml` pushes `seatsHtml(data.seats)` right before `<div class="lanes">` when `data.seats !== undefined`, with a filter and without one. When `seats` is `undefined`, the fragment has no seats section, so every test that exists passes unchanged. (`board seats rows`)

`seatsHtml(view)`. `N` is `view.seats.length`, and `now` is `view.now`. The seat name and the error text are escaped with `escapeHtml`. The other texts come from numbers, `clock` and `age`, which hold no character that HTML treats specially. (`board seats rows`)
- With `error` not `null`: `<section class="seats" aria-label="Seats"><h2 class="head head-seats"><span>Seats</span> <span class="count">0</span></h2><p class="problem">cannot read the seats: ERR</p></section>`.
- Otherwise: `<section class="seats" aria-label="Seats"><h2 class="head head-seats"><span>Seats</span> <span class="count">N</span></h2><div class="seat-list">ROWS</div></section>`.
- A row is `<div class="seat" data-seat="NAME"><p class="seat-name">NAME</p>BODY LIMIT</div>`, with no space between the parts.
- `BODY` for a line with a reading `r` is WEEK followed by `<p class="seat-meta"><span class="five">FIVE</span> <span class="age">read AGE</span></p>`.
  - **WEEK** comes from `w = r.seven_day`:
    - `null` gives `<p class="seat-week">week -</p>`;
    - `w.resetsAt <= now` gives `<p class="seat-week">week reset since</p>`;
    - otherwise `P = Math.round(w.used * 100)`, `W = Math.min(100, P)` and `FILL` is `fill-coral` when `P > 80`, else `fill-sky`. WEEK is then `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="P"><span class="FILL" style="width: W%"></span></div><p class="seat-week"><span class="pct">P%</span> of the week, resets CLOCK</p>`, with `CLOCK = clock(w.resetsAt, now)`.
  - **FIVE** comes from `r.five_hour` in the same three cases: `5h -` for `null`, `5h reset since` when `resetsAt <= now`, else `5h P% (resets CLOCK)`.
  - **AGE** is `age(r.at, now)`.
- `BODY` for a line without a reading is `<p class="seat-week none">not read yet</p><p class="seat-meta">T tokens by Selfwind in the last 5 h</p>`, where `T = tokens.toLocaleString('en-US')`.
- `LIMIT` is `<p class="seat-limited">limited until CLOCK</p>`, with `CLOCK = clock(limitedUntil, now)`, when `limitedUntil !== null`. Otherwise it is empty.
- These lines are added to `CSS`, one string each:

  ```text
  .seats { display: flex; flex-direction: column; gap: 12px; }
  .head-seats { background: var(--card); }
  .seat-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  .seat { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; box-shadow: 5px 5px 0 #0E0C24; }
  .seat-name { font-weight: 800; margin: 0; }
  .seat-week, .seat-meta { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 13px; margin: 0; }
  .seat-meta { font-size: 11px; color: var(--muted); }
  .pct { font-size: 22px; font-weight: 600; }
  .seat-limited { color: var(--coral); font-weight: 600; font-size: 13px; margin: 0; }
  .bar span.fill-sky { background: var(--sky); }
  .bar span.fill-coral { background: var(--coral); }
  ```

Changes to `test/board.test.ts`: two new tests at the end, and nothing else.
- `board seats rows`:
  - **Setup.** Hand-made `BoardData` from `data(...)` plus `seats`, with a fixed `now`. The view holds ten lines, in this order: `alpha`, `beta`, `gamma`, `delta`, `eps`, `zeta`, `kappa`, `eta`, `theta` and `x<y&z`. Only `theta` has a `limitedUntil`.
  - **Rows.** Expected texts are built with `clock` and `age` from `src/readings.ts`. Each row is asserted as an exact substring:
    - `alpha`: week `0.42`, resetting in 3 days; 5h `0.1`, resetting in 2 h; read 5 min ago. The test builds alpha's whole row by hand, from `<div class="seat" data-seat="alpha">` to its closing `</div>`, with `aria-valuenow="42"`, `fill-sky`, `width: 42%` and `5h 10% (resets …)`, and asserts that the fragment holds that row directly followed by `<div class="seat" data-seat="beta">`. So an unlimited row ends right after its meta line and holds no `limited until`.
    - `beta` at `0.81` shows `fill-coral`.
    - `gamma` at `0.8` shows `fill-sky`.
    - `delta` at `1.3` shows `130%` and `width: 100%`.
    - `eps`: both its week and its five-hour window have `resetsAt` exactly `now`. Its row shows `week reset since` and `5h reset since`, and has no `progressbar`.
    - `zeta` has `seven_day` `null` and `five_hour` `null`. Its row shows `week -` and `5h -`.
    - `kappa`: both its windows have `resetsAt` `now - 60000`. Its row shows `week reset since` and `5h reset since`, and has no `progressbar`.
    - `eta` has no reading and tokens `12345`. It shows `not read yet` and `12,345 tokens by Selfwind in the last 5 h`, and its row holds no `%`.
    - `theta` is limited and shows `limited until <clock>`. The fragment holds `limited until` exactly once.
    - `x<y&z` has no reading. Its row starts with `<div class="seat" data-seat="x&lt;y&amp;z"><p class="seat-name">x&lt;y&amp;z</p>`, and the fragment holds no `x<y`.
  - **Section.** The fragment holds `<section class="seats" aria-label="Seats"><h2 class="head head-seats"><span>Seats</span> <span class="count">10</span></h2><div class="seat-list"><div class="seat" data-seat="alpha">`, and the section ends with `</div></div></section>`.
  - **Placement.** The section stands before `<div class="lanes">`, both with filter `null` and with the filter of a listed repo.
  - **No seats.** Data without `seats` holds no `class="seats"`.
  - **Error.** An error `<x>` shows `cannot read the seats: &lt;x&gt;` and count `0`.
  - **CSS.** Each CSS line above is exactly one line of `pageHtml('tok').split('\n')`.
- `board seats data`:
  - **Setup.** A fresh home with `seats.json` listing `alpha` (dir under the home). A git repo R from `makeRepo()` is listed with `writeRepos`. R's ledger has a session for alpha at `Date.now() - 60000` with week `{ used: 0.6, resetsAt: Date.now() + 3 days }`. The home holds no reading file.
  - **Listed repo.** `boardData(home)` gives `seats.seats[0].reading.seven_day.used` `0.6`, and `boardHtml(d, null)` holds `<span class="pct">60%</span>`.
  - **Broken list.** After `repos.json` is set to `{`, `boardData(home).seats.seats` still lists alpha, with `reading` `null`.

Changes to `test/daemon-cmd.test.ts`: one new test at the end, `board seats entry`, with the test timeout 120000. Nothing else changes.
- **Setup.**
  - A fresh home. `seats.json` is written by hand with `alpha` and `beta`, whose dirs `<home>/.selfwind/seats/alpha` and `<home>/.selfwind/seats/beta` exist and each hold `marker.txt` with `inside-the-seat`.
  - `keepReading` (from `src/readings.ts`) keeps a reading for alpha at `Date.now() - 300000`, with `five_hour` `{ used: 0.3, resetsAt: Date.now() - 60000 }` and `seven_day` `{ used: 0.42, resetsAt: Date.now() + 3 days }`. Beta has no reading.
  - Repo A from `makeRepo` is listed with the branch `other`.
  - The daemon starts with `startDaemonCli(home, '0')`, and the test reads the url with `boardUrl`.
- **The CLI.** `runCli(['seats'], <fresh empty dir>, home)` exits 0. Its line that starts with `alpha ` matches `/week (\d+)% \(resets ([^)]+)\)/`, which gives `P` and `R`. Its line that starts with `beta ` holds `0 tokens in window`.
- **The board.** `GET <url>board` holds:
  - `<span class="pct">P%</span> of the week, resets R`;
  - `5h reset since`;
  - `data-seat="beta"`, followed in its row by `not read yet`, and that row has no `aria-valuenow`;
  - neither `inside-the-seat`, nor the escaped dir of either seat.
- **Clean up.** `finally` stops the daemon with `stopDaemon` before it removes the home, the empty dir and A.

## Checkpoints

```json
[
  {"id":"c1","title":"Seats panel on the board","delivers":"The board shows a Seats panel above the lanes with every seat of the home by name, the weekly share used as a percentage and a bar that turns coral above 80 percent, the reset and age of the reading, the five-hour window small beside it, the limit when there is one, reset since for a passed window and not read yet with Selfwind's tokens of the last five hours for a seat without a reading, the same numbers that selfwind seats prints, without reading inside any seat directory.","use":["node","--test","--test-name-pattern","board seats entry","test/daemon-cmd.test.ts"],"status":"done","commit":"caa730dbf040e5c7ef08ae3f3f5e65fedb52ee63","evidence":"2026-12-03T00:35:19.811Z: 5 of 5 criteria proved. Tokens 2311578, wall clock 411 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

1. There is one checkpoint with two tasks. t2 waits for t1, because `boardData` calls `seatsData`.
2. The driver does the rest in its fixed order: it builds each task in a scratch worktree, promotes the files the task owns, proves the criteria, has a fresh reviewer read the diff, runs the `use` command, and commits.
3. The `use` command is the test `board seats entry`:
   - It starts the real `bin/selfwind.ts daemon` with a throwaway home of two seats, one with a reading and one without.
   - The one repo is listed with the branch `other`, so no queue and no session start.
   - It compares the fragment with what the real `selfwind seats` prints for the same home.
4. The panel needs no new route, script or watcher. It is part of the fragment that every push and the 30 s tick already rebuild, so the reading's age and a new reading show without a reload.
5. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"seats-view-merge","task":"t1","claim":"Each seat gets the newest reading over the home and the ledgers of every listed repo, a ledger reading winning only when strictly newer, with the latest open limit and the tokens of the last five hours summed over the repos.","test":["node","--test","--test-name-pattern","seats view merge","test/boardseats.test.ts"],"mutation":{"file":"src/boardseats.ts","intent":"Keep the reading of the home even when a ledger reading is newer.","find":"(kept === null || u.reading.at > kept.at)","replace":"(kept === null)"},"status":"passed","evidence":"2026-12-03T00:35:03.526Z test 158 ms, changed run exit 1"},
  {"id":"seats-view-private","task":"t1","claim":"Building the seats view reads nothing inside the directory of a seat and carries no directory in its result.","test":["node","--test","--test-name-pattern","seats view private","test/boardseats.test.ts"],"mutation":{"file":"src/boardseats.ts","intent":"Look for a seat's reading under its own directory instead of the home.","find":"lastReading(u.seat.name, home)","replace":"lastReading(u.seat.name, u.seat.dir ?? home)"},"status":"passed","evidence":"2026-12-03T00:35:03.828Z test 152 ms, changed run exit 1"},
  {"id":"board-seats-rows","task":"t2","claim":"The Seats panel shows each seat's weekly percentage with a sky bar that turns coral above 80 percent, the reset and age, the five-hour window, reset since, not read yet with tokens, and the limit, before the lanes.","test":["node","--test","--test-name-pattern","board seats rows","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Turn the bar coral at 80 percent instead of above 80 percent.","find":"const fill = p > 80 ? 'fill-coral' : 'fill-sky';","replace":"const fill = p >= 80 ? 'fill-coral' : 'fill-sky';"},"status":"passed","evidence":"2026-12-03T00:35:04.116Z test 142 ms, changed run exit 1"},
  {"id":"board-seats-data","task":"t2","claim":"boardData reads the seats with the ledgers of the listed repos, and still lists the seats when the repo list cannot be read.","test":["node","--test","--test-name-pattern","board seats data","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Hand seatsData no repo paths, so ledger readings of the listed repos are lost.","find":"seats: seatsData(home, repos.map((r) => r.path), now) };","replace":"seats: seatsData(home, [], now) };"},"status":"passed","evidence":"2026-12-03T00:35:04.822Z test 350 ms, changed run exit 1"},
  {"id":"board-seats-entry","task":"t2","claim":"Through the real daemon, the board shows the weekly percentage and reset of a seat with a reading as selfwind seats prints them, marks a seat without one as not read yet, and shows nothing from inside a seat directory.","test":["node","--test","--test-name-pattern","board seats entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the seats panel out of the fragment.","find":"if (data.seats !== undefined) out.push(seatsHtml(data.seats));","replace":"if (false && data.seats !== undefined) out.push(seatsHtml(data.seats));"},"status":"passed","evidence":"2026-12-03T00:35:06.079Z test 640 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does `seatsData` read only `seats.json`, the reading files under `<home>/.selfwind/readings` and the ledgers of listed repos? Does it never touch `seat.dir`, start a session, knock an endpoint or write?
- Is the ledger reading taken only when strictly newer than the home's, as in `src/cmd/seats.ts`? Are the percentage, `clock`, `age` and `reset since` the same as `selfwind seats` prints?
- Does a seat without a reading say `not read yet` and never show `0%`? Does the bar turn coral only above 80?
- Is every seat name and error text escaped? Does the panel have no button, form or link?
- Do `src/seats.ts`, `src/readings.ts`, `src/cmd/seats.ts` and `src/cmd/daemon.ts` stay unchanged?
- Does every pinned line still stand exactly once? Did any test that exists change?
- Does the daemon test use a fresh home, port `0`, a repo listed with `other`, and stop the daemon before it removes directories?
- Is anything in the diff secret-shaped?

Hand over: the plan file and git are the whole state. After the ship, the owner opens the board and sees each seat's weekly fill above the lanes.

Left out on purpose, with the reason:
- **No fresh reading from the board.** A reading costs about 6,700 tokens per seat. `selfwind seats --fresh` stays in the terminal.
- **No new watcher.** The 30 s tick and every push rebuild the fragment, which is enough for a reading that ages in minutes.
- **No change to `selfwind seats`.** It keeps reading only the ledger of its cwd. The board looks wider because it already reads the whole list.
- **No docs change.** The goal names none.
