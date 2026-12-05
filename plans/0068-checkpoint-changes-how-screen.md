# Plan 0068-checkpoint-changes-how-screen: a screen change is checked by eye against its artboard

## Goal

Today, a checkpoint that changes how a screen looks is committed after its `use` command exits 0, and nobody looks at the page. The board plans 0042 to 0058 shipped without anyone setting them next to their artboard. After this change, any checkpoint whose tasks own a file under `design/` or a source file of the board page gets one extra step after its use step: a look. Selfwind takes the pictures from the plan worktree:

- It starts the board there with a home of its own and demo data, through the new `selfwind board --demo <folder>`.
- It shoots that board at desktop width and at phone width (390 px). It uses Edge or Chrome, whichever is already on the machine, in headless mode.
- It shoots the artboard of that screen the same way. To make that picture, Selfwind turns the artboard into a plain page itself: a small stand-in for the canvas runtime fills the artboard's template with the first state of its own component script.

The pictures are kept in `.selfwind/looks/<plan id>/<checkpoint id>/` under the repo root, so the owner can open them. A fresh session with read-only tools (the reviewer role) gets the four pictures, the checkpoint's task sections and `DESIGN.md`. It answers with the same pass/fail record as the reviewer. A fail goes back to the tasks it names as a note and steps them up, like a failed review. Some cases are skipped with one log line, and the plan does not park:

- No Edge or Chrome is found.
- The browser makes no picture.
- The folder has no board screen.

A board that does not start counts as a fail of the checkpoint's tasks. A checkpoint that changes no screen gets no look at all. `selfwind look <folder>` takes the same four pictures by hand. The code reviewer, the use step and the files under `design/` stay as they are.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies. Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`. A test that needs files makes a fresh directory under `os.tmpdir()` and removes it (`rmSync` with `force`, `maxRetries: 5`, `retryDelay: 200` on Windows).
- `src/run.ts`: `runPlan`, with `reviewStep` (the model for the look step: seat pick, `start`, `record`, `parseVerdict`, blame by the id before the first colon), `useStep`, `stepUp`, `carry` and the checkpoint loop that calls `initialState`. `reviewStep` and `useStep` do not change.
- `src/moves.ts`: `State`, `Move`, `initialState`, `nextMove`.
- `src/board.ts`: `boardData(home)` gives `{ repos, cards, seats? }` with `Card = { repo, id, state, title, … }`, `boardHtml(data, filter)`, `pageHtml(token, language)`. `src/boardserver.ts`: `startBoard(opts)` resolves to `{ url, token, changed, close }`, and `port: 0` takes a free port. `src/cmd/daemon.ts:211` shows how the daemon starts the board. `src/boardwords.ts`: `boardLanguage(home)`, `languageMark(language)`. `src/boardplan.ts`: `planPanel(home, repo, id)`.
- How a plan gets its lane: `src/status.ts:78-119`. A plan with open questions is in Needs answer. A plan with a branch named by `branchName(id)` from `src/tree.ts` is in Building. Any other plan that is not shipped is in Ready. `src/repos.ts`: `writeRepos(repos, home)` with `Repo = { path, branch }`. `src/align.ts`: `writeQuestions`, `addQuestions`, `goalFile`, `questionsFile`. `src/seats.ts`: `seatFile(home)`.
- `design/project/Board.dc.html`: the board artboard. Its template sits inside `<x-dc>` and uses only these parts:
  - `<helmet>` for the head.
  - `{{ path }}` in text and attributes.
  - `<sc-for list="{{ x }}" as="item" hint-…>` and `<sc-if value="{{ x }}" hint-…>`.
  - `onClick="{{ fn }}"`.

  After `</x-dc>` comes `<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1280,"height":1400}}'>`, which holds `class Component extends DCLogic` with a `constructor(props)` that sets `this.state` and a `renderVals()`. Its `support.js` is not in the repo.
- `src/env.ts`: `cleanEnv(parent, extra)`. It keeps `ProgramFiles`, `LOCALAPPDATA`, `SystemDrive` and `HOME`/`USERPROFILE`. It drops `ProgramFiles(x86)` and `SELFWIND_BROWSER`.
- `src/proof.ts`: `run(argv, { cwd, env, timeoutMs })` gives `{ code, timedOut, ms, output }` and kills the process at the timeout.
- `src/verdict.ts`: `parseVerdict(text)` gives `{ pass, reasons }`.
- `test/run.test.ts`: `makeRepo`, `planFor`, `fakeStart`, `runOpts`, `verdict`, which show how to drive `runPlan` with a fake session. Its tests `a limited review runs again on another seat, and the task is built once` and `a review with every seat limited sleeps until the reset and reviews again` show how to fake a limited session and a clock. `test/status.test.ts:334`: how a test runs the real entry point with a home of its own.
- Pinned lines: none of the lines this plan changes is pinned by a criterion of an older plan. The plan only adds lines next to the pinned ones in `src/run.ts` and `src/moves.ts`, such as `if (verdict.pass) { st.review = 'passed'; return; }`, `  if (state.review === 'todo') {` and `Math.min(cfg.reviewer.length - 1, highest)`, and those must stay exactly as they are.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"selfwind board --demo serves the board with demo data from a home of its own","owns":["src/cmd/board.ts","src/boarddemo.ts","test/board-cmd.test.ts"],"waits":[],"why":"","rules":[{"rule":"makeDemoHome fills an empty home with two repos on the list whose plans give boardData at least one card in each of Needs answer, Ready and Building.","test":"board demo lanes: the demo home gives a card in each of the three lanes"},{"rule":"makeDemoHome gives a Ready card for a plan whose goal file starts with Bug: , a Ready card from the infrastructure repo, and a seats file at seatFile(home) that names the seats leon and agents.","test":"board demo content: a bug card, an infrastructure card and two seats"},{"rule":"selfwind board --demo <folder> prints one line board: http://127.0.0.1:<port>/ and serves the board page and a fragment that holds the demo plan ids.","test":"board cmd serves: board --demo prints its url and serves the demo cards"},{"rule":"main returns 0 once its stop promise resolves, with the server closed and the folder and its demo home left in place.","test":"board cmd stop: main closes the board, returns 0 and leaves the folder when stop resolves"},{"rule":"selfwind board --demo with a folder that exists and is not empty exits 1 with one line on stderr and leaves the folder as it was.","test":"board cmd refuses: board --demo refuses a folder that is not empty and leaves it as it was"},{"rule":"selfwind board with any arguments other than --demo and one folder prints the usage line on stderr and exits 2.","test":"board cmd usage: board without --demo and one folder prints the usage line and exits 2"}]},
  {"id":"t2","checkpoint":"c1","title":"Pictures of the board as built and of its artboard, and selfwind look","owns":["src/look.ts","src/cmd/look.ts","test/look.test.ts"],"waits":[],"why":"","rules":[{"rule":"needsLook is true when one of the files is under design/ or is one of BOARD_SOURCES, and false otherwise.","test":"look needs: a file under design/ or a board source needs a look, src/run.ts does not"},{"rule":"On win32 findBrowser gives the first existing path of the Program Files candidates in the order of the task section, Edge before Chrome, and null when none exists.","test":"look browser: Edge is found before Chrome, and nothing found gives null"},{"rule":"findBrowser gives null when SELFWIND_BROWSER is none, and gives the SELFWIND_BROWSER path before any candidate when that path exists.","test":"look browser env: SELFWIND_BROWSER none gives null and an existing path is taken first"},{"rule":"On win32 a missing ProgramFiles(x86) or ProgramFiles variable falls back to that folder on the SystemDrive drive.","test":"look browser fallback: without the ProgramFiles variables Edge is found under the system drive"},{"rule":"On win32 a missing SystemDrive variable falls back to the drive C:.","test":"look browser drive: without SystemDrive the Program Files folders are looked for on C:"},{"rule":"findBrowser gives the LOCALAPPDATA Chrome on win32 when no Program Files candidate exists, the Edge app before the Chrome app on darwin, and elsewhere the first of microsoft-edge, google-chrome, chromium and chromium-browser found in a PATH folder.","test":"look browser platforms: LOCALAPPDATA Chrome, the darwin apps and the PATH names are found in order"},{"rule":"fillTemplate fills {{ path }} in text and attributes from the values and the as names of enclosing sc-for, gives an empty string for a missing value or a function, repeats an sc-for once per item, keeps an sc-if only when its value is truthy, works nested, and leaves no sc- tag in its output.","test":"look template: paths, sc-for, sc-if and nesting are filled"},{"rule":"fillTemplate HTML-escapes each value it fills, in text and in attributes.","test":"look template escape: values are HTML-escaped in text and attributes"},{"rule":"fillTemplate drops every attribute whose name starts with on, in any case, or with hint-.","test":"look template attributes: on and hint- attributes are dropped"},{"rule":"artboardPage takes width and height from $preview in data-props, 1280 by 1400 when it has none, and gives a page that loads no support.js, holds no text/x-dc script and whose inline script compiles.","test":"look artboard page: the size comes from $preview and the page loads no support.js"},{"rule":"artboardPage puts the inner HTML of helmet into head right after the meta charset line and leaves the helmet out of the template.","test":"look artboard head: the helmet goes into head and not into the body"},{"rule":"The inline script of artboardPage holds no </ and, run against a stand-in document, sets the innerHTML of dc-root to the template filled from the component state merged with renderVals.","test":"look artboard script: the script fills dc-root from state and renderVals and holds no </"},{"rule":"takePictures with no browser gives the skip no Edge or Chrome found and starts no board.","test":"look skip: no browser gives one skip reason and starts no board"},{"rule":"takePictures gives the skip no board screen in this folder when the folder has no design/project/Board.dc.html or no src/cmd/board.ts.","test":"look no screen: a folder without the artboard or the board command gives a skip"},{"rule":"takePictures writes board-desktop.png, board-phone.png, artboard-desktop.png and artboard-phone.png into the out folder, at the artboard width and at 390 px, each with a deadline of 60000 ms, the board ones from the board url and the artboard ones from a file url, and stops the board before it returns.","test":"look pictures: four pictures at desktop and phone width, and the board is stopped"},{"rule":"A board that exits before it prints its url line gives a failed result whose reason starts with the board did not start.","test":"look board fails: a board that does not start gives a failed result"},{"rule":"A board that prints no url line within startMs, 30000 ms by default, gives a failed result whose reason starts with the board did not start, and the board is killed.","test":"look board slow: a board without a url line in time gives a failed result and is killed"},{"rule":"A picture that the shoot does not make gives a skip that names that picture, and the board is stopped.","test":"look shot fails: a picture the browser does not make gives a skip"},{"rule":"The shoot of makeShoot runs the browser with --headless=new, --window-size=<width>,<height>, --screenshot=<file> and the url last, with the deadline as its timeout, and removes its profile folder afterwards.","test":"look shoot args: the browser gets the headless flags, the size, the file and the deadline"},{"rule":"The shoot of makeShoot gives true only when the browser exits 0 and the file exists and is not empty.","test":"look shoot result: a picture counts only after exit 0 with a file that is not empty"},{"rule":"selfwind look <folder> with SELFWIND_BROWSER=none prints look skipped: no Edge or Chrome found on stdout and exits 0.","test":"look cmd: selfwind look with no browser prints one skip line and exits 0"},{"rule":"selfwind look prints one line picture: <file> per picture and exits 0, and for a failed result prints look failed: <reason> on stderr and exits 1.","test":"look cmd lines: picture lines exit 0 and a failed look exits 1"},{"rule":"selfwind look without exactly one argument prints the usage line on stderr and exits 2.","test":"look cmd usage: selfwind look without one folder exits 2"}]},
  {"id":"t3","checkpoint":"c2","title":"The look move after the use step","owns":["src/moves.ts","test/moves.test.ts"],"waits":[],"why":"","rules":[{"rule":"initialState sets look to todo when its third argument is true and to passed when it is false or left out.","test":"moves look state: initialState sets look to todo only when the checkpoint needs a look"},{"rule":"With use passed and look todo, nextMove gives a look at the review level with the review deadline, and with look passed it gives the commit.","test":"moves look: after the use step a look comes before the commit"},{"rule":"A failed look steps up the tasks it blames, or every task when it blames none.","test":"moves look failed: a failed look steps up the tasks it blames"},{"rule":"A look waits until seatsFreeAt when that time lies ahead.","test":"moves look wait: a look waits until a seat is free"}]},
  {"id":"t4","checkpoint":"c2","title":"The look step in the loop and its brief","owns":["src/run.ts","src/brief.ts","test/look-run.test.ts"],"waits":["t3"],"why":"It carries the look move and sets State.look, which t3 adds to src/moves.ts.","rules":[{"rule":"A checkpoint whose tasks own a board source takes pictures after its use step and starts one look session before its commit, and commits when that session passes.","test":"run look pass: a board change gets pictures and a look session before its commit"},{"rule":"A fail verdict of the look adds its reasons as a note to each task a reason names, or to every task of the checkpoint when none is named, and steps those tasks up one level.","test":"run look fail: a failed look sends the task back with its reasons and one level up"},{"rule":"After a failed look and the step up, the rebuilt checkpoint takes pictures and starts a new look session before its commit.","test":"run look again: after a failed look the rebuilt checkpoint is looked at again"},{"rule":"A checkpoint whose tasks own no file under design/ and no board source takes no pictures, starts no look session and logs no look line.","test":"run look none: a checkpoint that changes no screen takes no pictures"},{"rule":"A skip logs one line <checkpoint id> look skipped: <reason>, starts no look session and lets the checkpoint commit.","test":"run look skipped: no browser logs one line and the checkpoint commits"},{"rule":"The pictures go to .selfwind/looks/<plan id>/<checkpoint id> under the repo root, and the look session starts with the reviewer role, the worktree as cwd and that folder among the folders it may read.","test":"run look folder: the pictures are kept under .selfwind/looks and the session may read them"},{"rule":"The look move logs the line <checkpoint id> look, and its session goes into the ledger as a session of the plan and checkpoint with the role reviewer and an empty task.","test":"run look ledger: the look move is logged and its session is in the ledger"},{"rule":"A failed picture result adds the note the look failed: <reason> to every task of the checkpoint and steps them up without a look session.","test":"run look board fails: a board that does not start sends every task back"},{"rule":"A look session that ends with a timeout or an error counts as a fail with the reason the look session ended with <outcome>.","test":"run look error: a look session that ends with an error fails the look"},{"rule":"A look session that ends limited leaves the look todo, so the look runs again on another seat and no task is built again.","test":"run look limited: a limited look runs again on another seat and the task is built once"},{"rule":"When no reviewer seat is free, the look sets seatsFreeAt to the time a seat is free again, so the run sleeps until then and starts the look session after it.","test":"run look wait: with every seat limited the look sleeps until the reset and runs again"},{"rule":"lookBrief holds the checkpoint's Goal and task sections, DESIGN.md inside a data fence, the name and path of each picture, and the verdict record it asks for.","test":"look brief: the brief names each picture, the task sections and DESIGN.md"}]}
]
```

### t1

New files.

```ts
// src/boarddemo.ts
export function makeDemoHome(home: string): void;
// src/cmd/board.ts
export const summary = 'board --demo <folder>: serve the board with demo data from a new home in <folder>, until stopped';
export async function main(args: string[], stop?: Promise<unknown>): Promise<number>;
```

`makeDemoHome(home)` writes demo data into `home`. The board then reads `home` as its home.

- Two git repos: `<home>/repos/selfwind` and `<home>/repos/infrastructure`.
  - Run each git call with `spawnSync('git', …)` and `-c user.name=selfwind-demo -c user.email=demo@example.invalid -c core.autocrlf=false`.
  - `git init -q -b main`. Write all files of a repo first, then `git add -A` and one commit.
- Both repos go on the list with `writeRepos([{ path, branch: 'main' }, …], home)`.
- The plans give boardData at least one card in each lane (see `src/status.ts:78-119` for the lanes):
  - Needs answer: a goal file and a questions file with one open question that has a recommendation, written with `writeQuestions`/`addQuestions`.
  - Ready: two plans, one in `selfwind` whose goal file starts with `Bug: `, and one in `infrastructure`.
  - Building: one plan in `selfwind`, with a branch `branchName(id)` made by one `git branch` call after the commit. This is the line the criterion `board-demo-lanes` mutates.
  - Use ids that start with four digits, such as `0001-attach-from-board`.
- Where the files go, inside each repo:
  - The goal file goes to `goalFile(id)` (`plans/<id>.goal.txt`) and the questions file to `questionsFile(id)` (`plans/<id>.questions.json`).
  - A Ready or Building plan also gets a plan file at `plans/<id>.md`.
- What a plan file holds, so that it passes `loadPlan` from `src/plan.ts`:
  - A `# ` title line, then the seven `## ` sections of `SECTIONS`, in this order: Goal, Read first, Tasks, Checkpoints, How it runs, The proof, Review and hand over.
  - One fenced `json` block in each of Tasks, Checkpoints and The proof. Build each block with `JSON.stringify` from a list of records with exactly the fields that `check` in `src/plan.ts` names.
  - Use one open checkpoint, one task that owns one file and has one rule, and one criterion for that task.
- A seats file at `seatFile(home)` with two seats, `leon` and `agents`, in the shape `src/seats.ts` reads.
- No secret-shaped text, no real names other than these.

`main(args, stop)`:

- Arguments: `args` must be exactly `['--demo', folder]`. Otherwise it writes `usage: selfwind board --demo <folder>` to stderr and returns 2.
- Folder check: `folder` is resolved to an absolute path. When it exists and is not empty, it writes `board: <folder> is not empty` to stderr, returns 1 and touches nothing.
- Start: otherwise it creates the folder, calls `makeDemoHome(folder)` and starts the board with `startBoard({ port: 0, page: (token) => pageHtml(token, boardLanguage(folder)), fragment: async (f) => boardHtml(await boardData(folder), f) + languageMark(boardLanguage(folder)), plan: async (repo, id) => planPanel(folder, repo, id) })`.
- Running: it writes `board: ${server.url}` and a newline to stdout. It awaits `stop`, closes the server and returns 0. It leaves the folder in place; the caller removes it.
- `stop` defaults to a promise that resolves on the first of SIGINT, SIGTERM and SIGBREAK (`process.once` for each). It is made only when no `stop` is passed.

Tests, in `test/board-cmd.test.ts`:

- `board demo lanes` calls `makeDemoHome` on a fresh temp folder, then `boardData(folder)`. The card states include each of `Needs answer`, `Ready` and `Building`.
- `board demo content` does the same. It checks these:
  - A card in state `Ready` whose plan's goal file, read from its repo, starts with `Bug: `.
  - A card in state `Ready` whose `repo` ends with `infrastructure`.
  - `JSON.parse` of the file at `seatFile(folder)` holds the names `leon` and `agents`.
- `board cmd stop` calls `main(['--demo', folder], stop)` in-process. It replaces `process.stdout.write` for that call to catch the url line, fetches the url once (status 200) and then resolves `stop`. It checks these:
  - `main` returns 0.
  - A fetch to the url fails afterwards.
  - `folder` still holds `repos`.
- The `board cmd serves`, `board cmd refuses` and `board cmd usage` tests spawn `process.execPath` with the absolute `bin/selfwind.ts`, with `HOME`/`USERPROFILE` set to a temp folder.
- `board cmd serves` reads stdout until the first line, which must match `^board: http://127\.0\.0\.1:\d+/$`. It fetches the url (status 200, holds `Selfwind board`) and `<url>board` (holds each demo plan id). Then it kills the child.
- `board cmd refuses` puts one file in the folder first and checks that the folder holds only that file afterwards.

### t2

New file `src/look.ts`:

```ts
export const PHONE_WIDTH = 390;
export const BOARD_START_MS = 30000;
export const SHOT_MS = 60000;
export const BOARD_ARTBOARD = 'design/project/Board.dc.html';
export const BOARD_SOURCES: readonly string[] = ['src/board.ts', 'src/boardplan.ts', 'src/boardwords.ts'];
export function needsLook(owned: string[]): boolean;
export function findBrowser(env: Record<string, string | undefined>, platform: NodeJS.Platform, exists: (path: string) => boolean): string | null;
export function fillTemplate(template: string, vals: Record<string, unknown>): string;
export function artboardPage(dcHtml: string): { html: string; width: number; height: number };
export interface Picture { name: string; file: string }
export type Shoot = (o: { browser: string; url: string; width: number; height: number; file: string; deadlineMs: number }) => Promise<boolean>;
export type Runner = (argv: string[], opts: { cwd: string; env?: Record<string, string>; timeoutMs?: number }) => Promise<{ code: number | null }>;
export function makeShoot(runner?: Runner): Shoot;
export type LookResult = { pictures: Picture[] } | { skipped: string } | { failed: string };
export interface LookDeps { browser?: string | null; shoot?: Shoot; boardCommand?: string[]; startMs?: number }
export async function takePictures(work: string, outDir: string, deps?: LookDeps): Promise<LookResult>;
```

`needsLook(owned)`: true when a path starts with `design/` or equals an entry of `BOARD_SOURCES`.

`findBrowser(env, platform, exists)` checks these, in this order:

1. `SELFWIND_BROWSER`: `none` gives null at once. A path that `exists` gives that path.
2. On `win32`, with `pf86 = env['ProgramFiles(x86)'] ?? join(drive, 'Program Files (x86)')`, `pf = env.ProgramFiles ?? join(drive, 'Program Files')` and `drive = (env.SystemDrive ?? 'C:') + '\\'`:
   - `pf86\Microsoft\Edge\Application\msedge.exe`
   - `pf\Microsoft\Edge\Application\msedge.exe`
   - `pf\Google\Chrome\Application\chrome.exe`
   - `pf86\Google\Chrome\Application\chrome.exe`
   - `LOCALAPPDATA\Google\Chrome\Application\chrome.exe` when `LOCALAPPDATA` is set.

   Use `path.win32.join` for these paths. The fallback is needed because `cleanEnv` drops `ProgramFiles(x86)`.
3. On `darwin`: `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`, then `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
4. Elsewhere: for each folder of `PATH` (split on `:`), the names `microsoft-edge`, `google-chrome`, `chromium`, `chromium-browser`, joined with `path.posix.join`.

The first path that `exists` wins; when none does, it gives null.

`fillTemplate(template, vals)` must be one self-contained `function fillTemplate(template, vals) { … }`. It uses nothing outside its own body, because `artboardPage` puts its source into the page with `fillTemplate.toString()`. Its source holds no `</`; write `<\/` in its regexes and strings.

- `{{ a.b }}` looks the dotted path up in the current scope: `vals`, plus the `as` names of the enclosing `sc-for`s. A missing value or a function gives `''`. Values are HTML-escaped (`&`, `<`, `>`, `"`, `'`) in text and in attributes.
- `<sc-for list="{{ x }}" as="item" …>…</sc-for>` repeats its inner part once per item of the list.
- `<sc-if value="{{ x }}" …>…</sc-if>` keeps its inner part only when the value is truthy.
- Nested `sc-for`/`sc-if` of the same name are matched with a stack.
- Attributes whose name starts with `on` (any case) or `hint-` are dropped.
- The `sc-…` tags themselves do not appear in the output.

`artboardPage(dcHtml)`:

- `helmet`: the inner HTML of `<helmet>…</helmet>` goes into `<head>` right after `<meta charset="utf-8">`.
- Template: the inner HTML of `<x-dc>…</x-dc>` without the helmet.
- Component script: the text of the `<script type="text/x-dc" data-dc-script …>`.
- Size: `width` and `height` come from `$preview` in its `data-props` JSON, and are 1280 and 1400 when absent.
- The page body is one `<div id="dc-root"></div>` and one inline `<script>`. That script holds:
  - a minimal `class DCLogic { constructor(props) { this.props = props || {}; this.state = {}; } setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); } }`;
  - the component script;
  - `const fillTemplate = <source>;`;
  - `const c = new Component({}); const vals = Object.assign({}, c.state, typeof c.renderVals === 'function' ? c.renderVals() : {});`;
  - finally, `document.getElementById('dc-root').innerHTML = fillTemplate(<template as a JSON string with every '</' written as '<\/'>, vals);`.
- The page has no `support.js` and no `text/x-dc` script.

`makeShoot(runner = run)`, with `run` from `./proof.ts`, gives the shoot that `takePictures` uses by default. It does these steps:

1. Make a new temp profile folder.
2. Call `runner` with `[browser, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--user-data-dir=<profile>', '--window-size=<width>,<height>', '--virtual-time-budget=5000', '--screenshot=<file>', url]`, `cwd` the profile folder, `env` `cleanEnv(process.env)` and `timeoutMs` `deadlineMs`.
3. Give true only when `code` is 0 and `file` exists and is not empty.
4. In a `finally`, remove the profile folder.

The board page keeps an event stream open. Run `selfwind look <temp folder>` by hand in this repo to check that the board pictures still come out within the deadline. If they do not, replace `--virtual-time-budget=5000` with `--timeout=5000`.

`takePictures(work, outDir, deps)`:

1. `browser = deps.browser !== undefined ? deps.browser : findBrowser(process.env, process.platform, existsSync)`. When it is null, return `{ skipped: 'no Edge or Chrome found' }` before anything starts.
2. When `work` has no `design/project/Board.dc.html` or no `src/cmd/board.ts`, return `{ skipped: 'no board screen in this folder' }`.
3. Make a temp folder `tmp`.
4. Start the board:
   - Spawn `command[0]` with `[...command.slice(1), join(tmp, 'home')]`. `command` is `deps.boardCommand ?? [process.execPath, join(work, 'bin', 'selfwind.ts'), 'board', '--demo']`.
   - Run it with cwd `work` and env `cleanEnv(process.env, { HOME: tmp, USERPROFILE: tmp })`.
   - Wait at most `deps.startMs ?? BOARD_START_MS` for a stdout line `board: http://127.0.0.1:<port>/`.
   - If the process exits first, or the time runs out, return `{ failed: 'the board did not start: ' + <the last stderr lines> }`. The `finally` of step 7 kills it.
5. Write `artboardPage(<artboard text>).html` to `join(tmp, 'artboard.html')`. Its file url comes from `pathToFileURL`.
6. `mkdirSync(outDir, { recursive: true })`. Then call `shoot` (`deps.shoot ?? makeShoot()`) four times, each with `deadlineMs: SHOT_MS` and the artboard height:

   | Picture | url | Width |
   | --- | --- | --- |
   | `board-desktop` | board url | artboard width |
   | `board-phone` | board url | `PHONE_WIDTH` |
   | `artboard-desktop` | artboard file url | artboard width |
   | `artboard-phone` | artboard file url | `PHONE_WIDTH` |

   Each writes `join(outDir, name + '.png')`. The first one that gives false returns `{ skipped: 'the browser made no picture of ' + name }`.
7. In a `finally`, kill the board process, wait for it to exit and remove `tmp`.
8. Return `{ pictures }` in the order of the table.

New file `src/cmd/look.ts`:

```ts
export const summary = 'look <folder>: take pictures of the board as built and of its artboard, from the current folder, into <folder>';
export async function main(args: string[], take: (work: string, outDir: string) => Promise<LookResult> = takePictures): Promise<number>;
```

- Without exactly one argument: `usage: selfwind look <folder>` on stderr, return 2.
- Otherwise it calls `take(process.cwd(), resolve(args[0]))`:
  - Pictures: one `picture: <file>` line per picture on stdout, return 0.
  - Skip: `look skipped: <reason>` on stdout, return 0.
  - Failed: `look failed: <reason>` on stderr, return 1.

Tests, in `test/look.test.ts`:

- `findBrowser` gets a fake `exists` over a set of paths:
  - `look browser fallback` passes `SystemDrive: 'D:'` and no ProgramFiles variables, and expects `D:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`.
  - `look browser drive` passes no SystemDrive, and expects the same path on `C:`.
  - `look browser platforms` covers three cases:
    - on `win32`, only the LOCALAPPDATA Chrome exists;
    - on `darwin`, both apps exist and Edge wins;
    - on `linux`, `PATH` is `/a:/b`, and only `/b/google-chrome` and `/b/chromium` exist, so `/b/google-chrome` wins.
- `look template escape` fills `<p title="{{ t }}">{{ t }}</p>` with `t` = `<a "b" & 'c'>`.
- `look template attributes` checks that `onClick`, `onchange` and `hint-placeholder` are gone and that `class` stays.
- The `look artboard …` tests use a small artboard with a helmet holding `<title>X</title>`. Its component state is `{ title: 'A' }`, its `renderVals()` gives `{ count: 2 }`, and its template is `<b>{{ title }} {{ count }}</b>`.
  - `look artboard page` compiles the inline script with `new vm.Script(...)`, without running it.
  - `look artboard head` checks that `<title>X</title>` comes after the meta charset inside `<head>` and does not appear in the body.
  - `look artboard script` takes the text between the inline `<script>` and its `</script>` and asserts it holds no `</`. It runs that text with `vm.runInNewContext` and a stand-in `document` whose `getElementById('dc-root')` gives a plain object, and asserts that the object's `innerHTML` is `<b>A 2</b>`.
- `look pictures`, `look board fails`, `look board slow` and `look shot fails` share this setup:
  - A temp `work` folder holds a small `design/project/Board.dc.html` with `$preview` 1000 by 700, and an empty `src/cmd/board.ts`.
  - `boardCommand` is `[process.execPath, '-e', <script>]`. The script starts an `http` server on 127.0.0.1 port 0 and prints `board: http://127.0.0.1:<port>/`. For `look board fails`, the script exits 1 at once. For `look board slow`, the script prints its pid and stays alive without the url line, and `startMs` is 500.
  - `browser` is `'fake'`. The fake `shoot` records its calls and writes a few bytes to `file`; for `look shot fails` it gives false for `board-phone`.
- `look pictures` asserts these:
  - the literal widths 1000 and 390, the height 700 and `deadlineMs` 60000;
  - `file:` urls for the artboard and the board url for the board;
  - a fetch to the board url fails after `takePictures` returns.
- `look board slow` checks these:
  - `BOARD_START_MS` is 30000;
  - the result is failed, with a reason that starts with `the board did not start`;
  - the printed pid no longer runs (`process.kill(pid, 0)` throws).
- `look shoot args` and `look shoot result` call `makeShoot(fakeRunner)`. The fake runner records `argv` and `opts`.
  - `look shoot args` checks the flags, the url as the last element and `timeoutMs` equal to `deadlineMs`. It also checks that the folder named by `--user-data-dir=` no longer exists after the shoot.
  - `look shoot result` covers three cases: code 0 with a file of a few bytes gives true; code 0 with an empty file gives false; code 1 with a file gives false.
- `look cmd` and `look cmd usage` spawn the real `bin/selfwind.ts look` in a temp folder with `HOME`/`USERPROFILE` set to it, and `SELFWIND_BROWSER=none` for `look cmd`.
- `look cmd lines` calls `main` with a fake `take`.

### t3

`src/moves.ts`:

- `State` gets `look: Step`.
- `Move` gets `| { kind: 'look'; level: number; deadlineMs: number }`.
- `initialState(tasks, replans = 0, look = false)` sets `look: look ? 'todo' : 'passed'`. Every existing caller and test keeps its behaviour, because the default is false.
- `stepFailed` also holds `state.look === 'failed'`.
- Right after the line that returns the `use` move, and before the commit, add: when `state.look === 'todo'`:
  - if `seatsFreeAt` lies after `now`, return `{ kind: 'wait-until', at }`;
  - otherwise return `{ kind: 'look', level: Math.min(cfg.reviewer.length - 1, highest), deadlineMs: cfg.deadlines.review }`, with `highest` the highest task level, as for the review.

The existing walk test in `test/moves.test.ts` stays as it is. Add the four `moves look …` tests there.

### t4

`src/run.ts`:

- `RunOpts` gets `look?: (work: string, outDir: string) => Promise<LookResult>`, which defaults to `(w, o) => takePictures(w, o)` from `./look.ts`.
- Declare `let lookNeeded = false;` next to `let currentCp = '';` in `runPlan`, so that `stepUp`, which is defined before the loop, can read it.
- At the start of each checkpoint, next to `currentCp = cp.id`:
  - `lookNeeded = needsLook(tasks.flatMap((t) => t.owns))`;
  - `initialState(…, replansBy.get(cp.id) ?? 0, lookNeeded)`.
- `stepUp` also sets `st.look = lookNeeded ? 'todo' : 'passed'`.
- `carry` gets `case 'look': await lookStep(move.level, move.deadlineMs, st, cp); return 'continue';`.
- `detailOf` stays as it is, so the loop's log line of the move is `<cp> look`.

`lookStep(level, deadlineMs, st, cp)`:

1. `st.seatsFreeAt = null`, then `dir = join(root, '.selfwind', 'looks', planId, cp.id)` and `shot = await look(work, dir)`.
2. Skip: `log(`${cp.id} look skipped: ${shot.skipped}`)`, `st.look = 'passed'`, return.
3. Failed: `st.look = 'failed'`, `st.blamed = []`, `addNote(id, `the look failed: ${shot.failed}`)` for every task of the checkpoint, return.
4. Pictures: `picked = pick(reviewers, level)`. Without a seat, set `st.seatsFreeAt = picked.waitUntil` and return with `st.look` still `todo`; the next move waits until then and the look runs again.
5. Start the session:
   - `design` is `DESIGN.md` of `work` when it exists, else null.
   - `start({ prompt: lookBrief(planText(), cp.id, design, shot.pictures), cwd: work, model, effort, role: 'reviewer', seat, deadlineMs, read: [dir, ...(attachmentsRead(root, planId) ?? [])] })`.
   - Then `pending = []` and `record(cp.id, '', 'reviewer', picked.seat, model, effort, at, r)`, which writes the ledger session.
6. Read the outcome:
   - `limited`: return with `st.look` still `todo`, so the look runs again.
   - Not ok: the verdict is a fail with the reason `the look session ended with ${outcome}`.
   - Ok: `parseVerdict(r.text)`.
   - Pass: `st.look = 'passed'`.
7. On a fail, blame as `reviewStep` does: the text before the first `:` of a reason names a task id; when no reason names one, blame every task of the checkpoint. Then `st.look = 'failed'`, `st.blamed = blamed`, and `addNote(id, `the look failed:\n${reasons.join('\n')}`)` for each blamed task.

`src/brief.ts` gets `export function lookBrief(planText: string, checkpointId: string, design: string | null, pictures: { name: string; file: string }[]): string`. It is the whole prompt; there is no skill. Its parts, joined by blank lines:

- `# Look brief: <cp id> <cp title>`
- `## Your job`, with these lines:
  - `You check one checkpoint by eye. You are a fresh session with read-only tools: you read and change nothing.`
  - `Open each picture under ## Pictures with Read. The board pictures show the screen as built, with demo data. The artboard pictures show the design of that screen, with example data.`
  - `Compare layout, colors, type, shapes and parts, at desktop and at phone width, against the artboard and DESIGN.md, where the tasks below change the screen. Different data is no reason.`
  - `pass only when the screen as built follows the artboard where the tasks change it. Each reason starts with the id of the task it is about, then a colon.`
  - `Reply with the verdict record and nothing else, as one json block: {"verdict": "fail", "reasons": ["t1: the cards have no 3 px border."]}`
- The Goal section of the plan.
- `## Tasks` with each `### <task id>` section of the checkpoint.
- `## DESIGN.md` with `fence(design)`, or the line `No DESIGN.md.`
- `## Pictures` with one line `- <name>: <file>` per picture.

Tests, in `test/look-run.test.ts`:

- General setup:
  - Follow `test/run.test.ts`. A fake `look` writes the four files into `outDir` and returns them, or returns a skip or a failed result.
  - The fake `start` tells the look session apart by `prompt.startsWith('# Look brief:')`.
  - The plan of every screen test has one task that owns `src/board.ts` and its test file.
- `run look pass` checks that the plan is done after one look session.
- `run look fail` makes the first look session fail with `t1: …`. It checks that the next build prompt of `t1` holds the reason under `## Last attempt`, and that `t1`'s next build runs one level up.
- `run look again` uses the same fail. It checks that the fake `look` is called twice, that two look sessions start (the second after the rebuild of `t1`), and that the plan ends done.
- `run look none` uses a plan that owns `src/add.ts`. It asserts that the fake `look` was never called and that no log line equals `c1 look`.
- `run look ledger` checks these:
  - the log holds the line `c1 look`;
  - the ledger at `ledgerFile(root)` holds one session with `plan` the plan id, `checkpoint` `c1`, `role` `reviewer` and `task` `''`, whose `at` is after the use step's;
  - that session is besides the code review's session: two reviewer sessions of `c1` in all.
- `run look limited` follows `a limited review runs again on another seat, and the task is built once`:
  - It uses two seats, and the first look session is limited.
  - It checks that two look sessions run on different seats, that `t1` is built once and that the plan ends done.
- `run look wait` follows `a review with every seat limited sleeps until the reset and reviews again`:
  - The first look session is limited with `resetAt: clock + 5000`.
  - It checks that the run sleeps `[5000]`, that the second look session runs on the same seat and that the plan ends done.
- `look brief` calls `lookBrief` directly.

## Checkpoints

```json
[
  {"id":"c1","title":"Pictures of the board as built and of its artboard","delivers":"selfwind board --demo <folder> serves the board with demo data from a home of its own, and selfwind look <folder> run in this repo writes board-desktop, board-phone, artboard-desktop and artboard-phone as png files, or prints one skip line when no Edge or Chrome is found.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const out=path.join(dir,'pictures');const env={...process.env,HOME:dir,USERPROFILE:dir};const r=cp.spawnSync(process.execPath,[bin,'look',out],{cwd:process.cwd(),env:env,encoding:'utf8',timeout:240000});const png=(n)=>{try{return fs.readFileSync(path.join(out,n)).subarray(0,8).toString('hex')==='89504e470d0a1a0a';}catch{return false;}};const shot=['board-desktop.png','board-phone.png','artboard-desktop.png','artboard-phone.png'].every(png);const none=(r.stdout||'').includes('look skipped: no Edge or Chrome found');fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});if(r.status!==0||!(shot||none)){console.error('look did not work',r.status,r.stdout,r.stderr);process.exit(1);}console.log((r.stdout||'').trim());"],"status":"done","commit":"ab62cfe20fdf4959ccec1a02ff39015413c0acff","evidence":"2026-12-05T00:31:03.017Z: 8 of 8 criteria proved. Tokens 6880267, wall clock 3636 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"A screen change is looked at before its commit","delivers":"runPlan gives a checkpoint whose tasks own a file under design/ or a board source a look after its use step: pictures under .selfwind/looks, a read-only look session, and a fail that sends the named tasks back one level up; a checkpoint that changes no screen goes from use to commit as before.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'demo','--adapter','fake'],{cwd:dir,env:{...process.env,HOME:dir,USERPROFILE:dir},encoding:'utf8',timeout:240000});fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});const lines=(r.stdout||'').split(/\\r?\\n/);if(r.status!==0||!lines.includes('done 0001-add')||lines.some((l)=>/^\\S+ look/.test(l))){console.error('demo did not run as before',r.status,r.stdout,r.stderr);process.exit(1);}console.log(lines.filter((l)=>l!=='').join(String.fromCharCode(10)));"],"status":"done","commit":"67f51b0f9f5a7fb6a7857d123c3ff71fc8f8c502","evidence":"2026-12-05T01:13:33.194Z: 6 of 6 criteria proved. Tokens 3980875, wall clock 2549 s, human touches 0. Levels: t3 haiku/low, t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There are two checkpoints.

- **c1** builds the pictures. t1 adds `selfwind board --demo <folder>`. t2 adds `src/look.ts` and `selfwind look <folder>`. t2 starts the board through the command line `board --demo` and the line it prints, `board: http://127.0.0.1:<port>/`. Its tests use a stand-in board, so t1 and t2 run side by side. The use command runs the real `selfwind look` in this repo with a home of its own. On the owner's machine Edge is there, so it checks four real png files. On a machine without Edge or Chrome, it accepts the one skip line.
- **c2** puts the look into the loop. t3 adds the look move to `src/moves.ts`. t4 waits for t3, then carries that move in `src/run.ts` and adds `lookBrief` to `src/brief.ts`. A real look session needs a real login, so the criteria prove the screen case with a fake session and a fake look. The use command runs `selfwind demo --adapter fake` in a temp folder with a home of its own. It shows that a plan that changes no screen still runs from use straight to commit, with no look line.

Settled open points:

- The browser is Edge or Chrome as found on the machine. `SELFWIND_BROWSER` can name another one or switch the look off with `none`.
- When no browser is found, the look is skipped with one line in the log, and the plan is not parked.
- An artboard renders to one picture through a page that Selfwind builds itself. That page holds the artboard's helmet, its component script with a minimal `DCLogic`, and `fillTemplate`, which fills the `<x-dc>` template with the first state of the component. The page is shot at the artboard's `$preview` size and at 390 px wide.

`npm test` must pass after each checkpoint. The reviewer step, the use step, `src/cmd/demo.ts`, `selfwind.config.json` and the files under `design/` do not change.

## The proof

```json
[
  {"id":"board-demo-lanes","task":"t1","claim":"The demo home gives boardData a card in each of Needs answer, Ready and Building.","test":["node","--test","--test-name-pattern","board demo lanes","test/board-cmd.test.ts"],"mutation":{"file":"src/boarddemo.ts","intent":"Leave out the git call that creates the branch of the building plan, so no card stands in Building.","find":"git(selfwind, ['branch', branchName(BUILDING), 'HEAD']);","replace":"void selfwind;"},"status":"passed","evidence":"2026-12-05T00:30:02.117Z test 1093 ms, changed run exit 1"},
  {"id":"board-cmd-serves","task":"t1","claim":"selfwind board --demo prints board: and its url, and serves the demo cards.","test":["node","--test","--test-name-pattern","board cmd serves","test/board-cmd.test.ts"],"mutation":{"file":"src/cmd/board.ts","intent":"Print the url without the board: prefix.","find":"board: ${server.url}","replace":"${server.url}"},"status":"passed","evidence":"2026-12-05T00:30:03.699Z test 882 ms, changed run exit 1"},
  {"id":"look-needs","task":"t2","claim":"A file under design/ needs a look.","test":["node","--test","--test-name-pattern","look needs","test/look.test.ts"],"mutation":{"file":"src/look.ts","intent":"Make needsLook give false for a file under design/.","find":"p.startsWith('design/')","replace":"p.startsWith('docs/')"},"status":"passed","evidence":"2026-12-05T00:30:03.960Z test 123 ms, changed run exit 1"},
  {"id":"look-browser-fallback","task":"t2","claim":"Without the ProgramFiles(x86) variable Edge is still found under the system drive.","test":["node","--test","--test-name-pattern","look browser fallback","test/look.test.ts"],"mutation":{"file":"src/look.ts","intent":"Drop the fallback to the system drive for Program Files (x86).","find":"win32.join(drive, 'Program Files (x86)')","replace":"'none'"},"status":"passed","evidence":"2026-12-05T00:30:04.240Z test 132 ms, changed run exit 1"},
  {"id":"look-template","task":"t2","claim":"An sc-if whose value is false leaves its content out of the artboard page.","test":["node","--test","--test-name-pattern","look template","test/look.test.ts"],"mutation":{"file":"src/look.ts","intent":"Keep the content of an sc-if whose value is false.","find":"resolve(exprOf(k.value), scopes) ? render(k.kids, scopes) : ''","replace":"render(k.kids, scopes)"},"status":"passed","evidence":"2026-12-05T00:30:04.589Z test 127 ms, changed run exit 1"},
  {"id":"look-skip","task":"t2","claim":"No browser gives a skip, not a failure.","test":["node","--test","--test-name-pattern","look skip","test/look.test.ts"],"mutation":{"file":"src/look.ts","intent":"Return a failed result instead of the skip when no browser is found.","find":"if (browser === null) return { skipped: 'no Edge or Chrome found' };","replace":"if (browser === null) return { failed: 'no Edge or Chrome found' };"},"status":"passed","evidence":"2026-12-05T00:30:04.866Z test 141 ms, changed run exit 1"},
  {"id":"look-pictures","task":"t2","claim":"The phone pictures are taken at 390 px wide.","test":["node","--test","--test-name-pattern","look pictures","test/look.test.ts"],"mutation":{"file":"src/look.ts","intent":"Set PHONE_WIDTH to 1280.","find":"export const PHONE_WIDTH = 390;","replace":"export const PHONE_WIDTH = 1280;"},"status":"passed","evidence":"2026-12-05T00:30:05.352Z test 201 ms, changed run exit 1"},
  {"id":"look-cmd","task":"t2","claim":"selfwind look exits 0 after a skip.","test":["node","--test","--test-name-pattern","look cmd:","test/look.test.ts"],"mutation":{"file":"src/cmd/look.ts","intent":"Exit 1 instead of 0 after a skip.","find":"if ('skipped' in result) {","replace":"if ('skipped' in result) { return 1;"},"status":"passed","evidence":"2026-12-05T00:30:05.767Z test 200 ms, changed run exit 1"},
  {"id":"moves-look","task":"t3","claim":"After the use step a look comes before the commit.","test":["node","--test","--test-name-pattern","moves look:","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Remove the return of the look move, so the commit follows the use step at once.","find":"return { kind: 'look', level: Math.min(highest, cfg.reviewer.length - 1), deadlineMs: cfg.deadlines.review };","replace":"return { kind: 'commit' };"},"status":"passed","evidence":"2026-12-05T01:12:16.501Z test 129 ms, changed run exit 1"},
  {"id":"moves-look-failed","task":"t3","claim":"A failed look steps up the tasks it blames.","test":["node","--test","--test-name-pattern","moves look failed","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Leave state.look out of stepFailed.","find":"|| state.look === 'failed';","replace":"|| false;"},"status":"passed","evidence":"2026-12-05T01:12:17.195Z test 279 ms, changed run exit 1"},
  {"id":"run-look-pass","task":"t4","claim":"A board change gets pictures and a look session before its commit.","test":["node","--test","--test-name-pattern","run look pass","test/look-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"In the look case of carry, set st.look to passed instead of running the look step.","find":"case 'look': await lookStep(move.level, move.deadlineMs, st, cp); return 'continue';","replace":"case 'look': st.look = 'passed'; return 'continue';"},"status":"passed","evidence":"2026-12-05T01:12:21.317Z test 1831 ms, changed run exit 1"},
  {"id":"run-look-fail","task":"t4","claim":"A fail verdict of the look sends the named task back one level up with its reasons.","test":["node","--test","--test-name-pattern","run look fail:","test/look-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Count a fail verdict of the look as passed.","find":"if (verdict.pass) { st.look = 'passed'; return; }","replace":"if (true) { st.look = 'passed'; return; }"},"status":"passed","evidence":"2026-12-05T01:12:36.692Z test 9280 ms, changed run exit 1"},
  {"id":"run-look-none","task":"t4","claim":"A checkpoint that changes no screen takes no pictures.","test":["node","--test","--test-name-pattern","run look none","test/look-run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Pass true to initialState for every checkpoint.","find":"replansBy.get(cp.id) ?? 0, lookNeeded);","replace":"replansBy.get(cp.id) ?? 0, true);"},"status":"passed","evidence":"2026-12-05T01:12:40.689Z test 2082 ms, changed run exit 1"},
  {"id":"look-brief","task":"t4","claim":"The look brief names each picture with its path.","test":["node","--test","--test-name-pattern","look brief","test/look-run.test.ts"],"mutation":{"file":"src/brief.ts","intent":"Leave the picture lines out of the look brief.","find":"const pictureLines = pictures.map((p) => `- ${p.name}: ${p.file}`).join('\\n');","replace":"const pictureLines = '';"},"status":"passed","evidence":"2026-12-05T01:12:41.105Z test 251 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against each task section and checks these points:

- `reviewStep`, `useStep` and `detailOf` in `src/run.ts` are unchanged, and so are `src/cmd/demo.ts`, `selfwind.config.json` and every file under `design/`.
- The pinned lines named in Read first still stand.
- `fillTemplate` uses nothing outside its own body.
- The board command and the browser start with `cleanEnv` and a home of their own.
- No picture and no demo file lands in the repo.

The driver runs each checkpoint's use command, then `npm test`. The hand-over tells the owner:

- A checkpoint whose tasks own a file under `design/`, `src/board.ts`, `src/boardplan.ts` or `src/boardwords.ts` gets a look after its use step.
- The four pictures of the last look are in `.selfwind/looks/<plan id>/<checkpoint id>/`.
- `selfwind look <folder>` takes the same pictures by hand, and `selfwind board --demo <folder>` shows the board with demo data.
- `SELFWIND_BROWSER` names a browser or switches the look off with `none`.
- No Edge or Chrome, or a browser that makes no picture, gives one `look skipped:` line in the log, and the plan goes on.
