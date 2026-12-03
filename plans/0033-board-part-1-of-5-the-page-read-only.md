# Plan 0033: the board, part 1 of 5: the page, read only

## Goal

While `selfwind daemon` runs, it also serves the board: one local web page that the owner can glance at instead of running `selfwind status --all` in a terminal (issue #57). The daemon listens with Node's built-in `http` module on 127.0.0.1 only, prints the address of the board when it starts, and closes the listener when it stops. The page shows every plan that is not shipped, from every repo on `~/.selfwind/repos.json`, in three lanes in this order: Needs answer, Ready, Building. It shows the same plans in the same states as `selfwind status --all`, because it reads them through the same `viewRepo`. A card shows the repo name, the plan id, a title and the note of its state. A Needs answer card also shows each open question with its recommendation, read only. A Building card shows how many checkpoints the plan's branch has done, and says when the plan is the one on the line now. A row of repo links shows one repo or all of them. The top of the page says that the daemon runs and what the builder does, and a banner says when the page can no longer reach the daemon. An empty Needs answer lane says that nothing waits.

The page refreshes by itself through a push from the daemon, a Server-Sent Events stream. The daemon pushes when one of these happens:
- one of its own log lines. `log` appends each line to `~/.selfwind/daemon.log`, and that folder is watched;
- a change in the `plans/` folder of a listed repo, or in `~/.selfwind`, seen through `fs.watch`;
- a safety tick every 30 s while a page is open.

The page only shows. Nothing on it writes anything. It is plain HTML, CSS and JavaScript, uses the Night shift theme, and needs no framework, build step or dependency.

The goal's open points are settled from the code as follows:

- **Port and where it is set.** The default port is 4747. The environment variable `SELFWIND_BOARD_PORT` sets another one: it belongs to the daemon's process, and so to the user, and `0` means any free port. A port that is taken or a bad value gets one line in the log, and the daemon carries plans on without the board. `selfwind daemon --once` starts no board.
- **Refresh.** Push over Server-Sent Events, as described above.
- **Fonts.** The page loads Rubik and IBM Plex Mono from Google Fonts and falls back to system fonts, so it stays usable offline. No font files are shipped.
- **Packages.** The page is text inside `src/board.ts`. `scripts/build.ts` already takes every `.ts` file under `src/`, and the wheel takes what `scripts/build.ts` writes, so `scripts/build.ts` and `scripts/wheel.py` do not change.
- **What a Building card shows.** The checkpoints that are done in the plan file on the plan's branch, and "on the line now" when the builder's endpoint names that plan. The ledger is not used, because it only gets a line after a session has ended.
- **Title of a card.** The `# ` line of the plan file. Without a plan file, the start of the goal. Without either, the id.
- **Proof without a browser.** Pure render functions and the real HTTP server, tested through `fetch`. The page's script is compiled with `node:vm` and never run.

Left alone: no Shipped lane, no writing from the page, no access from another device, no login, no change to any other command or its output, and `AGENTS.md`. The server has a route table, so parts 2 to 5 can each add one route and one piece of the page.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0033-board-part-1-of-5-the-page-read-only`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension, stand on one line each and use single quotes: `scripts/build.ts` rewrites such lines for the package. Type-only imports use `import type`.
  - The page's CSS and script are plain text inside a TypeScript file. Write them so that no `${` reaches a template literal unless you mean it. The script is classic browser JavaScript, without modules, without imports and without template literals.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it. A test file imports nothing from another test file.
  - Each criterion has exactly one test. Its name starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern. Every rule of a task section is asserted in the test that stands in brackets behind it.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s. A test that hangs is a finding.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session, and never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run` or `selfwind act`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`. It runs with a fresh home as `HOME` and `USERPROFILE`, `SELFWIND_BOARD_PORT` set to `0` or to a port the test holds, and only repos the test made. A board test that is not `board taken` lists its repos with the branch `other`, so the daemon skips them and starts no queue.
  - A test kills every daemon it started in `finally` and waits for it to exit before it removes a directory, as the test `knock` does.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
  - A test that exists changes only where its task says so.
- Pinned lines. Criteria of earlier plans hold these texts. Each stays in its file exactly as it is, exactly once. This plan changes none of them, so it adds no Replaced line.

`src/cmd/daemon.ts`:

```text
if (held === null) return running(await knock(path));
appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });
const onAbort = (): void => { killTree(child); };
const outReader = lineReader((line) => { out.push(line); onLine(line); });
daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });
[process.execPath, BIN, 'queue', '--one']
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
```

`README.md`: `](docs/faq.md)`, `srcset="docs/img/logo-dark.svg"`, `srcset="docs/img/board-dark.svg"` and `waits for your yes and starts it as one goal, or as several`.

- What exists, read on 2026-12-02 with main at commit e49f79e:
  - `src/status.ts`: `statusOf(root)` gives a `PlanStatus` (`id`, `state`, `note`, `questions`) for each plan id in `plans/`, sorted by id, and `[]` when `plans/` does not exist. An id counts as a plan when one of `<id>.md`, `<id>.goal.txt` or `<id>.questions.json` exists. A plan with an open question, or with a questions file that cannot be read, is `Needs answer`. A plan whose branch `selfwind/<id>` exists is `Building`. The note is `''`, `no plan yet`, `check fails: …` or `cannot read the questions: …`. `questions` holds the open questions only when the state is `Needs answer`.
  - `src/overview.ts`: `viewRepo(repo)` gives `{ repo, branch, error, plans }` with the plans that are not shipped. For a directory that is not a git repository, `error` is `not a git repository: <path>` (from `inspect` in `src/repos.ts`). `gather(home)` knocks the endpoint of the daemon and of the worker. A knock on the daemon's endpoint wakes the daemon (`onKnock` in `src/cmd/daemon.ts`), so the board must never call `gather` and never knock the daemon's endpoint: that would start a round on every refresh. `overviewLines` prints `daemon: running|not running`, `builder: idle|building|building, <line>`, then per repo `<path>  <branch>`, the lines `  cannot read: <error>` or `  on <branch>, ships to <branch>: the daemon skips this repo`, and one line per plan, `  <state padded to 12> <id>[ (<note>)]`.
  - `src/endpoint.ts`: `endpointName(home, name)`, `claim(path, { info, onKnock })` and `knock(path)`, which gives the holder's line, `''` or `null`. The queue holds the endpoint `worker` with the line `<root> <plan id> pid <pid>`, or `<root> pid <pid>` before it has a plan (`holderLine` in `src/cmd/queue.ts`).
  - `src/repos.ts`: `readRepos(home)` throws when `~/.selfwind/repos.json` cannot be read. `writeRepos(repos, home)` writes the list. `sameRepo(a, b)` compares paths without case on Windows.
  - `src/tree.ts`: `git(cwd, args)` gives stdout and throws on failure. `branchName(id)` is `selfwind/<id>`. `src/plan.ts`: `loadPlan(text)` gives `{ plan, errors }`, and a checkpoint has `status` `'open'` or `'done'`. Its check gives errors when a task names a checkpoint that does not exist, when a checkpoint has no task, or when a task has no criterion. `src/align.ts`: `writeQuestions(root, id, questions)`. A question is `{ id, question, recommendation, answer: null, asked_at: 0, answered_at: null }` while it is open.
  - `src/cmd/daemon.ts` `main`: it parses `--once` and defines `log` (stdout plus `~/.selfwind/daemon.log`). It claims the endpoint, logs `daemon started: pid <pid>`, starts the loop, waits for `daemon.done` and logs `daemon stopped`. It closes the endpoint in `finally`. Only a signal (`SIGINT`, `SIGTERM`, `SIGHUP`, `SIGBREAK`) ends a loop that runs without `--once`. `bin/selfwind.ts` sets `process.exitCode` and does not call `process.exit`, so a listener that stays open would keep the process alive after `daemon stopped`.
  - `test/daemon-cmd.test.ts` has the helpers `git` (argv through `spawnSync`), `json`, `planFor`, `makeRepo`, `withRepo`, `settings`, `cliEnv`, `spawnCli`, `runCli`, `homeDir`, `removeDir`, `shipOnBranch`, `pause`, `waitUntil`, `within` and `tempDir`, and the constants `CLI`, `FENCE` and `WHEN_IT_RUNS_LINE`. `makeRepo` sets up a repo with `git init -q`, `git config user.name test`, `git config user.email test@example.invalid` and `git config core.autocrlf false`, then commits. Its tests with `--once` assert stdout line for line, so `--once` must print nothing new.
  - `scripts/build.ts` puts every `.ts` file of `bin/` and `src/` in the package as `.js`. `scripts/wheel.py` wraps what `scripts/build.ts` writes. Neither changes.
  - `test/readme.test.ts` holds the daemon line of `docs/commands.md` exactly, and holds that the next line is the repos line. It also holds the status line exactly. That is why the board gets a line of its own after the status line, starting with `- The board:`, and the daemon line stays as it is.
  - `test/commands-doc.test.ts` holds `docs/commands.md` line for line in `DOC`. `test/readme-top.test.ts` holds `README.md` from line 22 on in `REST`, with step 3 and the Status paragraph among its entries.
- The look, taken from the owner's prototype (`.selfwind/drafts/board-prototype.html`, outside git). All of it is in t1.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"src/board.ts: the board's data, its HTML fragment and the page","owns":["src/board.ts","test/board.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"src/boardserver.ts: the local HTTP server with a route table and a push stream","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The daemon serves the board, prints its address and carries on when it cannot","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t2"],"why":"The daemon imports boardData, boardHtml and pageHtml from src/board.ts (t1) and startBoard from src/boardserver.ts (t2), and its tests fetch the real page."},
  {"id":"t4","checkpoint":"c1","title":"README.md and docs/commands.md say how to open the board","owns":["README.md","docs/commands.md","test/readme-top.test.ts","test/commands-doc.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/board.ts` is new. It imports `viewRepo` and `RepoView` from `src/overview.ts`, `readRepos`, `sameRepo` and `Repo` from `src/repos.ts`, `endpointName` and `knock` from `src/endpoint.ts`, `git` and `branchName` from `src/tree.ts`, `loadPlan` from `src/plan.ts`, and `Question` from `src/align.ts`. It changes no other file.

```ts
export type Lane = 'Needs answer' | 'Ready' | 'Building';
export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];
export interface Progress { done: number; total: number }
export interface Card { repo: string; id: string; state: Lane; title: string; note: string; questions: Question[]; progress: Progress | null; now: boolean }
export interface BoardRepo { path: string; name: string; problem: string | null }
export interface BoardData { builder: string | null; listError: string | null; repos: BoardRepo[]; cards: Card[] }
export function escapeHtml(text: string): string
export function titleOf(root: string, id: string): string
export function progressOf(root: string, id: string): Progress | null
export function cardsOf(view: RepoView, builder: string | null): Card[]
export async function boardData(home?: string): Promise<BoardData>
export function boardHtml(data: BoardData, filter: string | null): string
export function pageHtml(): string
```

Data:

- `escapeHtml` replaces `&`, `<`, `>`, `"` and `'` with their entities. Every text from disk or from an endpoint goes through it, and so does every attribute value. (`board questions`)
- `titleOf` (`board title`):
  - When `plans/<id>.md` exists and has a line that starts with `# `, the title is that line without `# ` and without a leading `Plan <non-space>: `. For example, `# Plan 0007: the queue` gives `the queue`.
  - Otherwise, when `plans/<id>.goal.txt` exists, the title is its text with whitespace runs collapsed to one space and trimmed, cut before the first `: ` or `. `, whichever comes first. A text longer than 80 characters becomes its first 79 characters and `…`.
  - Otherwise the title is the id.
- `progressOf` reads `plans/<id>.md` from the plan's branch with `git(root, ['show', `${branchName(id)}:plans/${id}.md`])`. It gives `{ done, total }`: the checkpoints whose status is `done`, and all checkpoints. It never reads the root's copy. It gives `null` when git fails, or when `loadPlan` gives no plan or gives errors. (`board progress`)
- `cardsOf` gives one card per plan of `view.plans`, in that order. `repo` is `view.repo.path`, and `id`, `state`, `note` and `questions` come from the `PlanStatus`. `progress` is `progressOf` for a Building plan and `null` for the others. `now` is true only when `builder` matches `/^(.+) (\S+) pid \d+$/`, its path is `sameRepo` with `view.repo.path`, and its plan id is the card's id. (`board progress`)
- `boardData(home)` (`board quiet`):
  - It calls `readRepos(home)`. When that throws, the result is `listError` set to the message, with no repos and no cards.
  - Otherwise it calls `viewRepo` per repo, in the order of the list. `name` is `basename(path)`. `problem` is `cannot read: <error>`, or `on <branch>, ships to <branch>: the daemon skips this repo` when the branches differ, or `null`.
  - `builder` is `await knock(endpointName(home, 'worker'))`.
  - It never knocks the endpoint `daemon`.

`boardHtml(data, filter)` gives the HTML fragment that the page puts in its `<main>`, top to bottom:

1. `<header class="top">` with a `<span class="dot"></span>`, the text `daemon: running` and the text `builder: idle`, `builder: building` or `builder: building, <line>`. These are the words of `status --all`. (`board lanes`)
2. `<nav class="repos" aria-label="Repos">`: a link `<a href="/">All repos</a>`, then one `<a href="/?repo=<encodeURIComponent(path)>" title="<path>">` per repo with its name. Only the link of the current choice carries `aria-current="page"`. (`board filter`)
3. One `<p class="problem">` per repo with a problem: `<name>: <problem>`. With `listError`, one `<p class="problem">cannot read the repo list: <message></p>`. With no repos and no list error, `<p class="problem">no repos on the list: add one with selfwind repos add</p>`. (`board lanes`)
4. `<div class="lanes">` with the three lanes in the order of `LANES`. Each lane is `<section class="lane" data-lane="<lane>">` with `<h2 class="head head-needs|head-ready|head-building"><span><lane></span> <span class="count"><n></span></h2>`, where `<n>` counts the cards shown. Then the lane's cards, in the order of `data.cards`. (`board lanes`)
5. A card is `<article class="card" data-repo="<path>" data-id="<id>" data-state="<state>">`, with the attributes in that order, holding these in this order: (`board lanes`)
   - `<p class="meta"><span class="chip chip-<k>"><name></span> <span class="id"><id></span></p>`, where `<k>` is the repo's index on the list, modulo 5;
   - `<h3 class="title"><title></h3>`;
   - `<p class="note"><note></p>` when the note is not empty;
   - for a Needs answer card, a `<dl class="questions">` with one `<dt><q.id>: <q.question></dt><dd><span class="rec">Recommendation:</span> <q.recommendation></dd>` per question (`board questions`);
   - for a Building card with progress, `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="<total>" aria-valuenow="<done>"><span style="width: <round(done/total*100)>%"></span></div><p class="progress"><done> of <total> checkpoints done</p>` (`board progress`);
   - for a card with `now`, `<p class="progress">on the line now</p>` (`board progress`).
6. An empty Needs answer lane holds `<p class="empty">Nothing waits for you. The line runs.</p>`. An empty Ready or Building lane holds its `<h2>` and nothing else. (`board empty`)

The filter (`board filter`):
- A `filter` that equals the path of a repo in `data.repos` shows only that repo's cards and problems, and the counts count only those cards.
- A `null` filter, or one that names no repo on the list, shows everything, and `All repos` is current.

`pageHtml()` gives one whole document (`board page`):

- It starts `<!doctype html>`, then `<html lang="en">`, `<meta charset="utf-8">`, `<meta name="viewport" content="width=device-width, initial-scale=1">` and `<title>Selfwind board</title>`.
- It has one `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap">`. That is the only `http` address in the page, so offline only the fonts fall back.
- It has one `<style>`, then the body:
  - `<div class="wrap">` with `<h1 class="brand">selfwind</h1>`;
  - `<p id="offline" class="offline" role="alert" hidden>The board cannot reach the daemon. It shows what it last got and comes back by itself when the daemon runs again.</p>`;
  - `<main id="board"><p class="empty">Loading the board…</p></main>`.
- It has one inline `<script>` without `src`, whose body is exactly these five lines:

```text
var board = document.getElementById('board');
var offline = document.getElementById('offline');
var events = new EventSource('/events' + location.search);
events.onmessage = function (e) { board.innerHTML = e.data; offline.hidden = true; };
events.onerror = function () { offline.hidden = false; };
```

- The CSS (values from the prototype):
  - `:root` sets `--ground: #1D1A3A; --card: #2C2856; --text: #FFF8EE; --muted: #CFC8E8; --coral: #FF8A65; --sky: #7FD8FF; --yellow: #FFD166; --green: #7BE495`.
  - `body`: margin 0, ground background, text colour, `font-family: 'Rubik', system-ui, sans-serif`, padding `28px max(16px, 3vw) 48px`.
  - `.wrap`: max-width 1320px, centred, a flex column with gap 24px.
  - `.brand`: 38px, weight 800, letter-spacing -0.02em, margin 0.
  - The mono stack is `'IBM Plex Mono', ui-monospace, Consolas, monospace`. It is used for `.top`, `.repos a`, `.count`, `.chip`, `.id` and `.progress`.
  - `.top`: card background, `3px solid var(--text)` border, 10px radius, padding 8px 12px, 12px, flex with gap 8px. `.dot` is a 10px green circle.
  - `.repos a`: 13px, weight 600, text colour, transparent background, a 3px solid text border, radius 999px, padding 7px 14px, no underline. `.repos a[aria-current="page"]` has a yellow background and ground text.
  - `.problem`: muted, 14px.
  - `.lanes`: grid with `repeat(auto-fit, minmax(280px, 1fr))`, gap 22px, `align-items: start`. `.lane`: a flex column with gap 16px and `min-width: 0`.
  - `.head`: flex, space-between, a 3px solid text border, 10px radius, padding 10px 14px, margin 0, 15px, weight 800, uppercase, letter-spacing 0.06em. `.head-needs` has a coral background and ground text, `.head-ready` a card background, and `.head-building` a sky background with ground text. `.count` is 14px with weight 600.
  - `.card`: card background, a 3px solid text border, 10px radius, padding 14px, a flex column with gap 8px. Its shadow is `5px 5px 0 #0E0C24` for Ready, `5px 5px 0 var(--coral)` for `[data-state="Needs answer"]` and `5px 5px 0 var(--sky)` for `[data-state="Building"]`. Every `box-shadow` of the page is offsets and `0`, with no blur.
  - `.chip`: 11px, weight 600, ground text, 6px radius, padding 2px 7px. The backgrounds of `.chip-0` to `.chip-4` are `#FFD166`, `#B9A8FF`, `#7BE495`, `#7FD8FF` and `#FF8A65`. `.id` is 11px and muted.
  - `.title`: 16px, weight 800, line-height 1.2, margin 0. `.note`, `dd` and `.problem` are muted. `dt` is 14px. `dd` is 13px with margin 0. `.rec` is yellow with weight 600.
  - `.bar`: height 12px, a 3px solid text border, radius 999px, ground background, `overflow: hidden`. `.bar span` is a block of full height with a sky background. `.progress` is 12px.
  - `.empty`: a `3px dashed var(--muted)` border, 10px radius, padding 18px, muted, 14px.
  - `.offline`: coral background, ground text, a 3px solid text border, 10px radius, padding 12px 18px, weight 800, `box-shadow: 5px 5px 0 #0E0C24`. Also add `[hidden] { display: none !important; }`.
  - `a` has the sky colour. `:focus-visible` has `outline: 3px solid var(--yellow); outline-offset: 2px`.

Helpers of `test/board.test.ts`, copied rather than imported:

- `git(cwd, args)`, `json(value)` and `FENCE`, as in `test/daemon-cmd.test.ts`.
- `makeRepo()`: a fresh directory under `os.tmpdir()`, set up as `makeRepo` in `test/daemon-cmd.test.ts` does: `git init -q`, `user.name test`, `user.email test@example.invalid`, `core.autocrlf false`, a `.gitignore` and a first commit.
- `planOf(done: boolean[])`: a plan text in the shape `planFor` of `test/daemon-cmd.test.ts` writes, but with one checkpoint per entry. For entry n (from 1), there is a checkpoint `c<n>`, a task `t<n>` of checkpoint `c<n>` that owns `src/t<n>.js`, and a criterion `t<n>-run` of task `t<n>`. The checkpoint's mutation file is `src/t<n>.js`, its test names the pattern `t<n> returns`, and its `why` is `test`. A `true` entry makes the checkpoint `done` with commit `abc1234` and evidence `old`, and its criterion `passed` with evidence `old`, find `return 1;` and replace `return 2;`. A `false` entry leaves them `open`/`null` and `failed`/`null`/`''`/`''`. `loadPlan(planOf(...))` must give a plan without errors, and the test asserts that.

The tests in `test/board.test.ts`:

- `board lanes`:
  - Setup: `boardHtml` of hand-made data with two repos, one card per lane and the builder line `C:\r b0001 pid 9`.
  - Order and content: the three lane sections stand in the order Needs answer, Ready, Building. Their `<h2>` carry `head head-needs`, `head head-ready` and `head head-building`. Each card stands in its own lane with its attributes in order, a `chip chip-0` or `chip chip-1` that follows its repo's index, and its id, title and note. The counts are right.
  - The top: it holds `daemon: running` and `builder: building, C:\r b0001 pid 9`. With builder `null` it holds `builder: idle`. With builder `''` it holds `builder: building` and no `builder: building,`.
  - Problems: a repo with a problem gets its `<name>: <problem>` line. Data with no repos gets the no-repos line, and data with `listError` gets its line.
  - Six repos, with one card from the sixth: that card's chip is `chip chip-0`.
- `board questions`: a Needs answer card with two questions shows each `<id>: <question>` and `Recommendation: <recommendation>`, with `<b>&"'` in a question arriving escaped. A Ready card has no `<dl`.
- `board filter`:
  - Setup: two repos that each have a problem.
  - With the path of the second repo, only its cards are shown, the counts follow, and only its problem line is shown. Its link has `aria-current="page"` and `All repos` does not.
  - With `null`, and with a path that is not on the list, all cards and both problem lines are shown, and `All repos` is current.
  - Each repo link has `href` set to `/?repo=` plus `encodeURIComponent(path)`, escaped, and `title` set to the escaped path.
- `board empty`: data without Needs answer cards gives the empty text exactly once, inside the Needs answer lane. Data with one Needs answer card and no other card gives no empty text, and its Ready and Building sections each hold their `<h2 …>…</h2>` and nothing else: no `<article` and no `<p`.
- `board title`:
  - Setup: a fresh directory.
  - A plan file `# Plan 0001: the queue` gives `the queue`.
  - A goal `Board part 1 of 5, the page (issue #57): the owner wants more. Next.` gives `Board part 1 of 5, the page (issue #57)`.
  - A goal `Fix  the\n  page. Then: more` gives `Fix the page`, which cuts at `. ` and collapses the whitespace.
  - A goal of 200 characters without `: ` or `. ` gives 80 characters ending in `…`.
  - Without either file the title is the id.
- `board progress`:
  - Setup: a repo from `makeRepo()`. The root holds `plans/0001-a.md` as `planOf([false, false, false])`, committed. The branch `selfwind/0001-a`, made from that commit, holds `planOf([true, false, false])`, committed, and the first branch is checked out again, as `shipOnBranch` does. The branch `selfwind/0002-b` holds `plans/0002-b.md` as `planOf([false])` with its first `"checkpoint": "c1"` replaced by `"checkpoint": "c9"`, so that `loadPlan` gives errors.
  - `progressOf(root, '0001-a')` gives `{ done: 1, total: 3 }`. `progressOf(root, '0002-b')` gives `null`. An id without a branch gives `null`.
  - `cardsOf` with the builder line `<root> 0001-a pid 5` marks the Building card `0001-a` `now`, and with the line of another id it does not.
  - `boardHtml` shows `role="progressbar" aria-valuemin="0" aria-valuemax="3" aria-valuenow="1"`, `width: 33%`, `1 of 3 checkpoints done` and `on the line now`.
- `board page`:
  - The head: `pageHtml()` starts with `<!doctype html>`, and holds `<html lang="en">`, both `<meta>` tags exactly, `<title>Selfwind board</title>` and the fonts `<link>` exactly.
  - Colours: all eight colours of `:root` and the five chip colours appear. The `:focus-visible` rule holds a 3px outline.
  - Rules: it holds `repeat(auto-fit, minmax(280px, 1fr))` and `[hidden] { display: none !important; }`.
  - Shadows: every `box-shadow` value matches `/^\d+px \d+px 0 /`. `5px 5px 0 var(--coral)` and `5px 5px 0 var(--sky)` each stand in a rule whose selector holds the `data-state` of their state.
  - Font stacks: `'Rubik'` stands in a stack that ends in `sans-serif`, and `'IBM Plex Mono'` in one that ends in `monospace`.
  - The script: there is exactly one `<script>` and it has no `src`. Its body equals the five lines above, and it compiles with `new vm.Script(body)` without being run.
  - The offline paragraph is there with `hidden`. The only match of `/https?:\/\//` is the fonts link.
- `board quiet`:
  - Setup: a fresh home. Repo R1 from `makeRepo()` is listed with its own branch, read with `git symbolic-ref --short HEAD`. Repo R2 from `makeRepo()` is listed with `other`. R3 is an empty directory under `os.tmpdir()` that is not a git repository. All three are written with `writeRepos`. The test claims the endpoint `daemon` with an `onKnock` that counts, and the endpoint `worker` with the line `x 0001-a pid 1`.
  - `boardData(home)` gives that line as `builder`, and the count stays 0.
  - `repos` holds the three repos in list order, each `name` the `basename` of its path. Their problems are `null`, `on <R2's branch>, ships to other: the daemon skips this repo` and `cannot read: not a git repository: <R3>`.
  - A home whose `repos.json` holds `{` gives a `listError` that starts with `cannot read`, with no repos and no cards.

### t2

`src/boardserver.ts` is new. It uses only `node:http`, `node:fs` and `node:url`.

```ts
export interface Watcher { on(event: 'error', listener: (e: Error) => void): unknown; close(): void }
export interface BoardOptions {
  port: number;
  page: () => string;
  fragment: (filter: string | null) => Promise<string>;
  watched?: () => string[];
  watch?: (dir: string, onChange: () => void) => Watcher;
  debounceMs?: number;
  tickMs?: number;
}
export interface BoardServer { url: string; changed(): void; close(): Promise<void> }
export function startBoard(opts: BoardOptions): Promise<BoardServer>
```

- It listens on host `127.0.0.1` and `opts.port`. It resolves once it is listening, with `url` built from `server.address()`: `http://<address>:<port>/`. When `listen` fails it rejects with that error and keeps its `code`, which is `EADDRINUSE` for a taken port. (`server routes`, `server taken`)
- Routes live in one `Map` keyed by `'<METHOD> <pathname>'`. A later part adds one entry. (`server routes`)
  - A path with no route under any method gives 404 `not found`.
  - A path that has a route, asked with another method, gives 405 `method not allowed`. Both answers are `text/plain; charset=utf-8`.
  - Every answer has `Cache-Control: no-store`.
  - `GET /` gives `opts.page()` as `text/html; charset=utf-8`.
  - `GET /board` gives `await opts.fragment(repo)` as `text/html; charset=utf-8`. `repo` is `searchParams.get('repo')`, which is `null` when the parameter is missing. A fragment that throws gives 500 with its message as the body.
  - `GET /events` is the push stream (`server push`). It answers 200 with `text/event-stream; charset=utf-8`, writes `retry: 3000` and an empty line, and then sends the current fragment for the stream's `repo` at once.
- An event is the fragment split on `\n`, with each line written as `data: <line>\n`, and then one `\n`. The server keeps, per open stream, its filter and the last text it sent. A stream that closes leaves that set. (`server push`)
- `changed()` arms one timer of `debounceMs` (default 300). Calls that come before the timer runs join it. When the timer runs, the server does a refresh. (`server push`)
  - A refresh first syncs the watchers, then does nothing more when no stream is open.
  - Otherwise it calls `fragment` once per distinct filter of the open streams. It sends to a stream only when the text differs from what that stream last got.
  - A fragment that throws is skipped and the streams keep their last text.
- Watchers (`server watch`):
  - `opts.watch` defaults to `(dir, onChange) => fs.watch(dir, onChange)`.
  - At start and at every refresh, the server compares the directories of `opts.watched?.()` with those it watches.
  - It calls `watch(dir, () => changed())` for each newly named directory that exists, and adds an `error` listener to what it gets back.
  - It closes and forgets a watcher whose directory is no longer named.
  - On `error`, it closes that watcher and forgets it, so the next refresh starts it again while its directory is named and exists.
  - A throw from `watched()` leaves the watchers as they are. A throw from `watch` skips that directory. Neither stops the start or the refresh.
- A safety tick (`setInterval`, `tickMs`, default 30000, `unref()`) calls `changed()` when at least one stream is open. (`server tick`)
- `close()` (`server close`):
  - It clears the timers, closes the watchers, ends every open stream, calls `server.closeAllConnections()`, and resolves when `server.close` is done.
  - A second call gives the same promise object.
  - After it, the port is free.

The tests in `test/boardserver.test.ts` read streams with `fetch` and the body's reader, and parse events on the empty line. Each test closes every server it started in `finally`:

- `server routes`:
  - Setup: port 0, a fixed page, and a fragment that echoes its filter as `f:<filter>` and throws `Error('boom failed')` for the filter `boom`.
  - `url` matches `/^http:\/\/127\.0\.0\.1:\d+\/$/`, with a port above 0.
  - `GET /` gives the page and an HTML content type. `GET /board?repo=a%20b` gives `f:a b`, `GET /board` gives `f:null`, and `GET /board?repo=boom` gives 500 with the body `boom failed`.
  - `GET /nope` is 404, `POST /` is 405, and every answer has `cache-control: no-store`.
- `server push`:
  - Setup: `debounceMs` 50, and a fragment whose text the test sets and whose calls it counts.
  - Before any stream is open, `changed()` and a wait of 500 ms leave the count at 0.
  - `/events?repo=x` answers with `content-type` `text/event-stream; charset=utf-8`. The stream's text starts with `retry: 3000\n\n`, and its first event holds the fragment for `x` at once. A fragment of two lines comes back with its line break.
  - Changes: after the text changes and `changed()` is called, a new event comes within 3 s. After `changed()` with the same text, no event comes within 1 s. Three calls of `changed()` within 50 ms call `fragment` once.
  - Errors: after the fragment is made to throw and `changed()` is called, no event comes within 1 s. It then gives the last text sent again, and after `changed()` no event comes within 1 s either. Then it gives a new text, and after `changed()` an event with it comes within 3 s.
  - A closed stream: after the reader is cancelled and 300 ms have passed, a new text and `changed()` leave the count where it was for 600 ms.
- `server tick`: `debounceMs` 50 and `tickMs` 200. With no stream open, the fragment is not called within 600 ms. With one stream open and its first event read, a new text arrives as an event within 3 s without a call of `changed()`.
- `server watch`:
  - Real watcher: `debounceMs` 50, and `watched` gives a list that the test can change, at first one fresh directory D. `fragment` gives the file names of D joined by commas. With a stream open, writing `one.txt` into D brings an event that holds `one.txt` within 5 s, without a call of `changed()`. The list then becomes empty, `changed()` is called, and after 500 ms writing `two.txt` brings no event within 1 s.
  - Fake watcher: a second server, with `debounceMs` 50, `watched` naming two fresh directories E and F, and a `watch` that records its calls. For E it gives back an `EventEmitter` with a `close` that counts, and for F it throws. `startBoard` resolves. Emitting `error` on E's watcher calls its `close` once. After `changed()` and 300 ms, `watch` has been called for E a second time.
  - A third server, whose `watched` throws, resolves, and `GET /` answers 200.
- `server close`: with one stream open, `const a = board.close(); const b = board.close();` gives `a === b`. `a` resolves within 5 s. The stream's reader reaches `done`, and a new `net` server can listen on `127.0.0.1` at the same port.
- `server taken`: the test holds a port with a `net` server on `127.0.0.1`. `startBoard` with that port rejects with `code` `EADDRINUSE`.

### t3

`src/cmd/daemon.ts` changes in `main` and gets `BOARD_PORT`, `boardPort`, `boardDirs` and `notStarted`. `summary`, `USAGE`, `runQueue`, `branchOf`, `logFile`, `log`, every pinned line, and everything printed with `--once` stay as they are.

```ts
export const BOARD_PORT = 4747;
export function boardPort(env: NodeJS.ProcessEnv = process.env): { port: number } | { error: string }
export function boardDirs(home: string): string[]
export function notStarted(problem: { error: string } | Error, port: number): string
```

- `boardPort` reads `env.SELFWIND_BOARD_PORT` and trims it (`board port`):
  - missing, or empty after trimming, gives `{ port: 4747 }`;
  - after trimming, digits only with a value from 0 to 65535 give that number;
  - anything else gives `{ error: 'SELFWIND_BOARD_PORT must be a whole number from 0 to 65535' }`.
- `boardDirs(home)` gives `join(home, '.selfwind')`, then `join(path, 'plans')` for each repo of `readRepos(home)` in list order. When `readRepos` throws, it gives only the first. (`board dirs`)
- `notStarted` gives one log line (`board not started`):
  - `{ error }` gives `board not started: <error>`;
  - an `Error` whose `code` is `EADDRINUSE` gives `board not started: port <port> is taken; set SELFWIND_BOARD_PORT to another port`;
  - any other `Error` gives `board not started: <message>`.
- In `main`, `let board: BoardServer | null = null;` stands next to `let daemon` and `let held`.
- Right after the line `daemon started: pid <pid>`, and only when not `once`, the daemon opens the board (`board entry`):
  - `startBoard` gets `port` from `boardPort()`, `page: pageHtml`, `fragment: async (f) => boardHtml(await boardData(home), f)` and `watched: () => boardDirs(home)`.
  - On success the daemon logs `board: <url>`.
  - Because `boardDirs` names `~/.selfwind` and `log` appends to `~/.selfwind/daemon.log`, every log line reaches an open page. `log` itself does not change.
- When the board cannot start, the daemon logs `notStarted(<the boardPort error or the thrown error>, <port>)` and goes on: it starts the loop, carries plans, and returns what it returns today. (`board taken`)
- The `finally` of `main` calls `await board?.close()` before `await held?.close()`. Every way out of `main` passes through it, a clean stop included, so the process can end after `daemon stopped`. No test reaches it, because only a signal ends the loop. The reviewer reads this line (see How it runs, point 5).

New tests at the end of `test/daemon-cmd.test.ts`. No test that exists changes. Each daemon starts as the test `knock` starts one, with `{ ...cliEnv(home), SELFWIND_BOARD_PORT: <value> }` as its environment and a timeout of 60000:

- `board port`: `{}` gives 4747, `''` gives 4747, `'   '` gives 4747, `'0'` gives 0, `' 80 '` gives 80, and `'65535'` gives 65535. `'65536'`, `'-1'`, `'x'` and `'4.5'` give the error.
- `board dirs`:
  - A fresh home with repos A and B written by `writeRepos` gives `[join(home, '.selfwind'), join(A, 'plans'), join(B, 'plans')]`. A and B are fresh directories, which `readRepos` does not inspect.
  - A home whose `repos.json` holds `{` gives `[join(home, '.selfwind')]`.
- `board not started`:
  - `notStarted({ error: 'SELFWIND_BOARD_PORT must be a whole number from 0 to 65535' }, 4747)` gives `board not started: SELFWIND_BOARD_PORT must be a whole number from 0 to 65535`.
  - An `Error` with `code` `EADDRINUSE` and port 5123 gives `board not started: port 5123 is taken; set SELFWIND_BOARD_PORT to another port`.
  - `new Error('nope')` gives `board not started: nope`.
- `board entry`:
  - Setup: a fresh home, with port `0`. Repo A holds `plans/0001-a.goal.txt` with `Make a thing: more words`, and `plans/0002-b.goal.txt` with `plans/0002-b.questions.json`, written by `writeQuestions` with one open question. Repo B holds `plans/0001-c.goal.txt` and a branch `selfwind/0001-c` made from its HEAD. Both repos are listed with the branch `other`.
  - The test waits for a stdout line `board: http://127.0.0.1:<n>/`.
  - `GET <url>board`: the tuples `(data-repo, data-id, data-state)` of its `<article class="card"` elements, unescaped, equal as a sorted list the tuples of `selfwind status --all`, run with the same home. Those tuples are the repo header line's path, and the id and state of each plan line under it.
  - `GET <url>board?repo=<encodeURIComponent(A)>` holds only the cards of A.
  - `GET <url>` holds `new EventSource(`.
- `board live`: a fresh home, port `0`, and one repo listed with the branch `other` that holds `plans/0001-x.goal.txt`. The test opens `<url>events` and reads the first event, which has no card `0009-new`. It then writes `plans/0009-new.goal.txt`. Within 10 s an event holds `data-id="0009-new" data-state="Ready"`.
- `board taken`:
  - Setup: the test holds a port on `127.0.0.1` with a `net` server. A repo made with `settings()` gets `shipOnBranch(root, 'a', 'a1')` and is listed with its branch, as the test `the daemon ships a plan of a repo on its list` does. The daemon starts without `--once`, with that port.
  - Within 60 s stdout holds the line `board not started: port <port> is taken; set SELFWIND_BOARD_PORT to another port` and a line that starts with `<root>: shipped a `.
  - No line starts with `board: http`.

### t4

One new line in `docs/commands.md`, two changed lines in `README.md`, and the tests that hold these files line for line change with them. Every pinned text of both files stays exactly once.

`docs/commands.md`: directly after the line that starts with "- `selfwind status`", this line stands. (`commands doc`)

```text
- The board: while `selfwind daemon` runs without `--once`, it serves a page on this PC only, at `http://127.0.0.1:4747/`, and prints that address when it starts. Open it in a browser. It shows the plans that `selfwind status --all` shows, in three lanes, Needs answer, Ready and Building, with each open question and its recommendation, and a row of links shows one repo or all. It follows the daemon by itself, without a reload, and says so when it cannot reach the daemon any more. It only shows: you answer in the terminal. `SELFWIND_BOARD_PORT` sets another port, and `0` takes a free one. When the port is taken, the daemon says so and builds on without the board.
```

`test/commands-doc.test.ts`: `DOC` gets that line as a new entry after the entry of the status line, written as the other entries are. Nothing else changes.

`README.md`: step 3 becomes this line. (`short readme`)

```text
3. **Start the daemon.** Run `selfwind daemon` in a terminal of its own and leave it open. It builds what is ready in every repo on the list, and prints the address of the board, `http://127.0.0.1:4747/`: open it in a browser to see what waits for you, what is ready and what is being built.
```

The Status paragraph becomes this line. (`short readme`)

```text
Early. The loop works, and Selfwind uses it to build itself: the newest plans in [`plans/`](plans/) were built, proved and merged by the daemon without a human touch. It has run on Windows only, with Claude Code as the harness. Its board only shows the work for now: you answer in the terminal.
```

`test/readme-top.test.ts`: the two entries of `REST` become these lines. Nothing else changes. No line of `README.md` says any more that Selfwind has no board of its own.

## Checkpoints

```json
[
  {"id":"c1","title":"The daemon serves a read-only board","delivers":"selfwind daemon prints the address of a local page on 127.0.0.1 that shows the plans of every listed repo that are not shipped, in the lanes Needs answer, Ready and Building, with the states of selfwind status --all, open questions with their recommendations, checkpoint progress on Building cards, and a repo filter. The page follows the daemon by itself through a push stream and says so when the daemon is gone. A port that is taken costs the board, never the line. The README and the commands doc say how to open it.","use":["node","--test","--test-name-pattern","board entry","test/daemon-cmd.test.ts"],"status":"done","commit":"d4ef0ceed5526d5579c68d7f7ee1eb2322a9cccc","evidence":"2026-12-02T22:33:43.481Z: 22 of 22 criteria proved. Tokens 4886408, wall clock 2023 s, human touches 0. Levels: t1 sonnet/medium, t2 sonnet/medium, t3 haiku/low, t4 haiku/low, reviewer sonnet/high."}
]
```

## How it runs

1. There is one checkpoint with four tasks. t1, t2 and t4 are built side by side. t3 goes after t1 and t2, because the daemon imports both modules and its tests fetch the real page.
2. The driver does the rest in its fixed order: it builds each task in a scratch worktree, promotes the files the task owns, proves the criteria, has a fresh reviewer read the diff, runs the `use` command, and commits.
3. The `use` command is the test `board entry`. It starts the real `bin/selfwind.ts daemon` with a throwaway home and two throwaway repos, reads the printed address, fetches the board and compares it with what `selfwind status --all` prints for the same home. That is the main "works when" of the goal, run through the real entry point. The repos are listed with the branch `other`, so the daemon skips them and starts no session.
4. No browser runs. The page's script is five fixed lines that the test `board page` compiles without running. The owner sees the look and the live refresh the first time they open the address.
5. Only a signal ends a daemon that runs without `--once`, and on Windows a test can only kill a process outright. So no test reaches a clean stop. The board's close on the way out of `main` is one line in its `finally`, `await board?.close()` before `await held?.close()`, and the reviewer checks it by reading. The test `server close` proves what that close does: streams end, connections close, and the port is free.
6. The existing test `knock` starts a daemon without `--once` and without `SELFWIND_BOARD_PORT`. That daemon tries port 4747. When the owner's own daemon holds the port, it prints `board not started: …` and runs on. The test only waits for a line it already waits for, so it stays as it is.
7. This plan names no manual action: nothing in it needs a human.

## The proof

```json
[
  {"id":"board-lanes","task":"t1","claim":"The board fragment shows the three lanes in the order Needs answer, Ready, Building, with each card in the lane of its state carrying its repo, id, title and note.","test":["node","--test","--test-name-pattern","board lanes","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Put Ready before Needs answer in the order of the lanes.","find":"export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];","replace":"export const LANES: readonly Lane[] = ['Ready', 'Needs answer', 'Building'];"},"status":"passed","evidence":"2026-12-02T22:31:17.448Z test 126 ms, changed run exit 1"},
  {"id":"board-questions","task":"t1","claim":"A Needs answer card shows each open question with its recommendation, escaped.","test":["node","--test","--test-name-pattern","board questions","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the recommendation out of the line of a question.","find":"<span class=\"rec\">Recommendation:</span> ${escapeHtml(q.recommendation)}","replace":"<span class=\"rec\">Recommendation:</span> "},"status":"passed","evidence":"2026-12-02T22:31:17.703Z test 124 ms, changed run exit 1"},
  {"id":"board-filter","task":"t1","claim":"A filter that names a listed repo shows only the cards and problems of that repo, and any other filter shows all.","test":["node","--test","--test-name-pattern","board filter","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Ignore the filter and show the cards of every repo.","find":"const cards = chosen === undefined ? data.cards","replace":"const cards = true ? data.cards"},"status":"passed","evidence":"2026-12-02T22:31:17.956Z test 126 ms, changed run exit 1"},
  {"id":"board-empty","task":"t1","claim":"An empty Needs answer lane says that nothing waits, and an empty Ready or Building lane holds only its heading.","test":["node","--test","--test-name-pattern","board empty","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the empty Needs answer lane without its line.","find":"const empty = lane === 'Needs answer' && shown.length === 0 ?","replace":"const empty = false ?"},"status":"passed","evidence":"2026-12-02T22:31:18.216Z test 124 ms, changed run exit 1"},
  {"id":"board-title","task":"t1","claim":"The title of a card comes from the plan's title line, else from the start of its goal, else from its id.","test":["node","--test","--test-name-pattern","board title","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give a plan without a plan file its id as title instead of the start of its goal.","find":"if (existsSync(goalPath)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-02T22:31:18.479Z test 134 ms, changed run exit 1"},
  {"id":"board-progress","task":"t1","claim":"A Building card shows the done checkpoints of the plan file on its branch and says when it is the plan on the line now.","test":["node","--test","--test-name-pattern","board progress","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Count the open checkpoints instead of the done ones.","find":"filter((c) => c.status === 'done')","replace":"filter((c) => c.status === 'open')"},"status":"passed","evidence":"2026-12-02T22:31:19.886Z test 753 ms, changed run exit 1"},
  {"id":"board-page","task":"t1","claim":"The page is one document in the Night shift theme with a visible keyboard focus, no blurred shadow, one inline script that listens to /events, an offline banner, and no address but the fonts.","test":["node","--test","--test-name-pattern","board page","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Drop the outline of the visible keyboard focus.","find":":focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }","replace":":focus-visible { outline: 0; }"},"status":"passed","evidence":"2026-12-02T22:31:20.149Z test 132 ms, changed run exit 1"},
  {"id":"board-quiet","task":"t1","claim":"Reading the board's data asks the worker's endpoint, never knocks the daemon's, and names each repo with its problem.","test":["node","--test","--test-name-pattern","board quiet","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Ask the daemon's endpoint for the builder line instead of the worker's.","find":"endpointName(home, 'worker')","replace":"endpointName(home, 'daemon')"},"status":"passed","evidence":"2026-12-02T22:31:21.347Z test 598 ms, changed run exit 1"},
  {"id":"server-routes","task":"t2","claim":"The board server listens on 127.0.0.1 only and answers its routes, with 404 for an unknown path, 405 for another method and 500 for a fragment that throws.","test":["node","--test","--test-name-pattern","server routes","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Listen on every address instead of 127.0.0.1.","find":"server.listen(opts.port, '127.0.0.1', () => {","replace":"server.listen(opts.port, () => {"},"status":"passed","evidence":"2026-12-02T22:31:21.678Z test 202 ms, changed run exit 1"},
  {"id":"server-push","task":"t2","claim":"The event stream sends the fragment at once and again after changed() only when it differs.","test":["node","--test","--test-name-pattern","server push","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Send nothing to the open streams on a refresh.","find":"if (text !== undefined) push(s, text);","replace":"if (text !== undefined && false) push(s, text);"},"status":"passed","evidence":"2026-12-02T22:31:30.447Z test 5114 ms, changed run exit 1"},
  {"id":"server-tick","task":"t2","claim":"While a stream is open, the safety tick brings a changed fragment without a call of changed().","test":["node","--test","--test-name-pattern","server tick","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Call changed() on the tick only when no stream is open.","find":"if (streams.size > 0) changed(); }, tickMs);","replace":"if (streams.size === 0) changed(); }, tickMs);"},"status":"passed","evidence":"2026-12-02T22:31:35.348Z test 1012 ms, changed run exit 1"},
  {"id":"server-watch","task":"t2","claim":"A change in a watched directory brings a new event without a call of changed(), and watchers follow the list of directories and their errors.","test":["node","--test","--test-name-pattern","server watch","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Start no watcher for a named directory.","find":"if (watchers.has(dir) || !existsSync(dir)) continue;","replace":"continue;"},"status":"passed","evidence":"2026-12-02T22:31:42.548Z test 2053 ms, changed run exit 1"},
  {"id":"server-close","task":"t2","claim":"close() ends the open streams and frees the port.","test":["node","--test","--test-name-pattern","server close","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave the open streams and connections open on close.","find":"const ended = [...streams].map((s) => new Promise<void>((r) => { s.res.end(() => r()); }));","replace":"const ended: Promise<void>[] = [];"},"status":"passed","evidence":"2026-12-02T22:31:52.857Z test 5156 ms, changed run exit 1"},
  {"id":"server-taken","task":"t2","claim":"Starting the board on a taken port rejects with the code EADDRINUSE.","test":["node","--test","--test-name-pattern","server taken","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Resolve with a server that does not listen when listen fails.","find":"const onError = (e: Error): void => reject(e);","replace":"const onError = (e: Error): void => resolve({ url: '', changed: () => {}, close: async () => {} });"},"status":"passed","evidence":"2026-12-02T22:31:53.115Z test 127 ms, changed run exit 1"},
  {"id":"board-port","task":"t3","claim":"SELFWIND_BOARD_PORT gives the board's port: 4747 when unset or blank, a whole number from 0 to 65535 as given, and an error for anything else.","test":["node","--test","--test-name-pattern","board port","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Take a value above 65535 as a port.","find":"if (/^\\d+$/.test(text) && Number(text) <= 65535) return { port: Number(text) };","replace":"if (/^\\d+$/.test(text) && Number(text) <= 99999999) return { port: Number(text) };"},"status":"passed","evidence":"2026-12-02T22:31:53.403Z test 143 ms, changed run exit 1"},
  {"id":"board-dirs","task":"t3","claim":"The board watches the .selfwind folder of the home and the plans folder of each listed repo, and the .selfwind folder alone when the list cannot be read.","test":["node","--test","--test-name-pattern","board dirs","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave the .selfwind folder of the home out of the watched folders.","find":"const dirs = [join(home, '.selfwind')];","replace":"const dirs: string[] = [];"},"status":"passed","evidence":"2026-12-02T22:31:53.718Z test 144 ms, changed run exit 1"},
  {"id":"board-not-started","task":"t3","claim":"A board that cannot start gets one log line that names a bad port value, a taken port with what to set, or the error's message.","test":["node","--test","--test-name-pattern","board not started","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Give the line for any other error without the error's message.","find":"return `board not started: ${problem.message}`;","replace":"return 'board not started';"},"status":"passed","evidence":"2026-12-02T22:31:54.006Z test 140 ms, changed run exit 1"},
  {"id":"board-entry","task":"t3","claim":"Through the real entry point, the daemon prints the address of the board, and the board there shows the same plans in the same states as selfwind status --all for a home with two repos.","test":["node","--test","--test-name-pattern","board entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Read the board's data from the temp directory instead of the daemon's home.","find":"boardHtml(await boardData(home), f)","replace":"boardHtml(await boardData(os.tmpdir()), f)"},"status":"passed","evidence":"2026-12-02T22:31:56.092Z test 1208 ms, changed run exit 1"},
  {"id":"board-live","task":"t3","claim":"A goal file written into plans/ of a listed repo reaches an open page as a Ready card without a reload.","test":["node","--test","--test-name-pattern","board live","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Give the board no directory to watch.","find":"watched: () => boardDirs(home)","replace":"watched: () => []"},"status":"passed","evidence":"2026-12-02T22:32:07.452Z test 837 ms, changed run exit 1"},
  {"id":"board-taken","task":"t3","claim":"A daemon whose board port is taken says so and still ships a ready plan.","test":["node","--test","--test-name-pattern","board taken","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Return exit code 1 when the board cannot start.","find":"log(notStarted(e as Error, chosen.port));","replace":"log(notStarted(e as Error, chosen.port)); return 1;"},"status":"passed","evidence":"2026-12-02T22:33:09.312Z test 1263 ms, changed run exit 1"},
  {"id":"doc-board-line","task":"t4","claim":"docs/commands.md has the line about the board, word for word, after the status line.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say that the board serves every device instead of this PC only.","find":"on this PC only, at","replace":"on every device, at"},"status":"passed","evidence":"2026-12-02T22:33:09.527Z test 102 ms, changed run exit 1"},
  {"id":"readme-board","task":"t4","claim":"The README says that the daemon prints the address of the board and no longer says that Selfwind has no board of its own.","test":["node","--test","--test-name-pattern","short readme","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Say again in Status that Selfwind has no board of its own.","find":"Its board only shows the work for now: you answer in the terminal.","replace":"It has no board of its own yet, so the plan files are the board."},"status":"passed","evidence":"2026-12-02T22:33:09.738Z test 102 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. Each builder chooses the one line that carries out the intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Does anything in the board, the server or the daemon knock the daemon's own endpoint, or call `gather`?
- Does the server listen on anything but 127.0.0.1, and does any route write a file or run a command?
- Is the page free of every outside address except the fonts stylesheet, and does every text from disk pass through `escapeHtml`?
- Does the `finally` of `main` close the board before the endpoint, so that no test-free path leaves the listener open?
- Does `--once` print exactly what it printed before?
- Does every pinned text still stand exactly once in its file?
- Did a test that exists change anywhere but in `DOC` and `REST`?
- Does any test start a daemon without a fresh home and `SELFWIND_BOARD_PORT`, list a repo that the daemon would carry other than in `board taken`, or leave a process, server or directory behind?
- Did anything change outside the owned files, and is anything in the diff secret-shaped?

Hand over: the plan file and git are the whole state. After the ship, `selfwind daemon` prints `board: http://127.0.0.1:4747/`, and the owner opens it. To use another port, set `SELFWIND_BOARD_PORT` in the terminal that starts the daemon.

Left out on purpose, with the reason:

- **No Shipped lane, and nothing that writes.** Answering, a new goal, the plan detail and the seats panel are parts 2 to 5. Each adds one entry to the route map of `src/boardserver.ts` and one piece to `boardHtml` or `pageHtml`.
- **No board with `--once`.** One round is over before anyone could open the page, and the output of `--once` stays as it is.
- **No fallback to another port when 4747 is taken.** An address that changes by itself breaks a bookmark. The daemon says what to set instead.
- **No font files in the packages.** Shipping them would mean binary files, their license text and a change to `scripts/build.ts`. The page falls back to system fonts offline.
- **Nothing from the ledger.** It only gets a line after a session has ended, so it cannot say what runs now. The worker's endpoint can, and the card says "on the line now".
- **No call from `log` to the board.** `log` writes to `~/.selfwind/daemon.log`, which the board already watches, so a second path for the same push would add a rule that no test could tell apart.
- **No line in the README table and no change to the daemon line of the commands doc.** `test/readme.test.ts` holds the daemon line exactly, and the board gets its own line in the doc.
- **No change to `AGENTS.md`.** The owner changes the charter in a pull request of their own.

Next plans, in order: parts 2 to 5 of the board (plans 0034 to 0037), each already started as a goal.

## Replaced

- board-questions, replaced by 0042-bug-the-board-page-does-not-follow-the: A Needs answer card shows each open question without its id and its recommendation after a yellow Advice:, both escaped.
- readme-board, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: The Status paragraph of the README says that you answer on the board or in the terminal, and that a manual action still runs in the terminal.
