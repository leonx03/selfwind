# Plan 0044: attach a repo from the board

## Goal

Today you put a repo on the daemon's list with `selfwind repos add <path>`, after you have written its `selfwind.config.json` (with a suite) and the `.selfwind/` line in its `.gitignore` by hand. This plan adds an "+ Add repo" chip next to the repo tabs on the board, as drawn on the Board artboard. It does the same setup in three steps. Step 1: the owner types the folder of a repo on this PC. Step 2: the board shows what it found and what it will add. That is whether the folder is a git repo, which branch is checked out, which remote it has, and which test command it found. The test command comes from an existing `selfwind.config.json` suite, or else from `scripts.test` in `package.json`, run as `cmd /c npm test` on Windows and `npm test` elsewhere. The board also lists the files it will write: `selfwind.config.json` with that suite, `.selfwind/` in `.gitignore`, and a short Selfwind section in `AGENTS.md`. The owner can change the suite in a field on that step. Step 3 says that the groom comes later. Its **Attach repo** button writes the files that are missing and commits them in one commit. It then puts the repo on the list with `addRepo`/`writeRepos` from `src/repos.ts`, the same functions `repos add` uses, and wakes the daemon. The board then opens the new repo's tab with an empty board. Some folders are refused with a line that says why and what to do: a folder that is not a git repo, one with no branch checked out, one already on the list, and one with no test command found and none typed. A commit that fails leaves the repo as it was. The README gets a short "Add a repo" part in "Use it on your repo" that shows both ways: the chip and `selfwind repos add <path>`. These stay out: the groom, removing a repo, cloning, and picking a repo from a GitHub login. The `AGENTS.md` line "Selfwind attaches to no repo until this exists" does not block this plan: the owner's goal puts the groom out on purpose, step 3 shows it as later, and `repos add` already attaches repos by hand. Selfwind's own `AGENTS.md` does not change. The change works when the owner attaches a fresh test repo from the board. Its tab appears, the daemon builds a plan in it, and the test repo has the three files in one commit.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0044-attach-a-repo-from-the-board-today-a`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Tests use `node:test` and `node:assert/strict`. A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it. A fixture repo sets `user.name`, `user.email` and `core.autocrlf false` in its own git config. A test file imports nothing from another test file: use the helpers the file already has.
  - Each test of a criterion has a name that starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern.
  - No secret-shaped literal in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan` or `selfwind act`.
  - `selfwind daemon` starts only inside a test of `test/daemon-cmd.test.ts`. It starts with a fresh home as `HOME` and `USERPROFILE`, `SELFWIND_BOARD_PORT` set to `0`, and only repos the test made, through the helpers `startDaemonCli` and `stopDaemon` that are already there.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory. Try your pins with the pins command.
  - `selfwind.config.json` and `AGENTS.md` of this repo stay as they are.
  - A test that exists does not change, except where a task says so. New tests go at the end of their file.
- Pinned lines. Criteria of earlier plans pin texts in files this plan owns. The test `plans record` of `test/plans-record.test.ts` checks that each one still stands in its file exactly once. This plan replaces none of them, so no older plan gets a Replaced line.
  - `src/cmd/daemon.ts`: `, intake: intakes.handle,` (`board-intake-entry`, plan 0035). The new option goes after the `plan:` option of the `startBoard` call, and this text stays as it is.
  - `src/board.ts` and `src/boardserver.ts`: every pinned line of plans 0033 to 0042 stays. These tasks only add lines. The one exception is the line in `boardHtml` that pushes `<nav class="repos" aria-label="Repos">…</nav>`, which no criterion pins.
  - `README.md`: `](docs/faq.md)` (`readme-short`, plan 0023), `waits for your yes and starts it as one goal, or as several` (`readme-intake-line`, plan 0032), `You answer its questions on the board or in the terminal, and a manual action still runs in the terminal.` (`readme-board-answers`, plan 0034), and the two `srcset="docs/img/…-dark.svg"` lines (plan 0022). Each stays exactly once.
- What exists, read on 2026-12-03 with main at commit 554db02:
  - `src/repos.ts`: `inspect(dir)` returns `{ root, branch }`, or `{ error: 'not a git repository: <dir>' }`, or `{ error: 'no branch is checked out in <root>' }`. A detached HEAD gives the second error. Other exports: `reposFile(home)` (`<home>/.selfwind/repos.json`), `readRepos(home)` (throws `cannot read <file>: …` when the file does not parse), `writeRepos(repos, home)` (writes `<file>.<pid>.tmp` and then renames it), `addRepo(list, repo)` (gives `{ error: 'already on the list: <path> ships to <branch>' }` for a repo already on the list), and `sameRepo(a, b)`.
  - `src/cmd/repos.ts`: `repos add [<path>...]` puts repos on the list with these functions and then calls `tellDaemon(os.homedir())`. It does not change.
  - `src/config.ts`: `CONFIG_FILE` is `selfwind.config.json`. `loadConfig(text)` returns `{ config, errors }`, and `suite` is `null` or a non-empty list of non-empty strings.
  - `src/tree.ts`: `git(cwd, args)` runs git without a shell. It throws an `Error` with git's stderr.
  - `src/boardserver.ts`: `startBoard(opts)`. A POST route goes through `guarded(handle, refresh)`, which checks the origin, the token, the JSON type, the body size and the parse. It sends 200 with the reply when `ok` is true and 409 otherwise, and on 200 it refreshes the open pages when `refresh` is true. The intake routes are registered the same way, from `opts.intake`.
  - `src/cmd/daemon.ts` line 207 starts the board with `answer`, `intake` and `plan` handlers. `daemon?.wake()` makes the daemon look at once. Each round reads the list again with `readRepos(home)`. An idle daemon waits `ROUND_MS` (300000 ms, `src/daemon.ts`) before its next round unless it is woken.
  - `src/ship.ts` ships a done plan branch into the main branch with `git merge --no-ff`, so a main branch that moved on with other files still ships.
  - `src/board.ts`: `boardHtml` pushes the repo tabs as one `<nav class="repos" …>` line. `pageHtml(token)` holds the header, the `#intake` section, the `.view` with `#board` and `#plan`, and `SCRIPT`. The `#board` click handler reads `button[data-act]`. In `test/board.test.ts`, `boardRig()` runs `SCRIPT` against fake elements, and `getElementById` gives `null` for an id it does not know. The rig's `document.createElement` gives a fake node. The existing test `board controls` asserts that `boardHtml` of a board without questions holds no `<button`.
  - `test/readme-top.test.ts`: the test `short readme` holds everything in `README.md` after line 21, line for line, in `REST`.
  - `test/daemon-cmd.test.ts` has the helpers `makeRepo`, `homeDir`, `tempDir`, `removeDir`, `shipOnBranch`, `waitUntil`, `startDaemonCli`, `stopDaemon`, `boardUrl`, `tokenOf` and `unescapeHtml`, and the constant `OK_SUITE`. `shipOnBranch(root, id, task)` commits a plan on the checked-out branch, makes the done branch `selfwind/<id>` and checks the first branch out again.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Check a folder and attach it: the found facts, the three files in one commit, the list","owns":["src/attach.ts","test/attach.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The board server takes POST /attach/check and POST /attach/add through the page guard","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The daemon's board answers the attach routes, and an attached repo is built","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t2"],"why":"It imports checkRepo, attachRepo and suiteText from src/attach.ts (t1) and passes the attach option that t2 adds to startBoard."},
  {"id":"t4","checkpoint":"c2","title":"The + Add repo chip next to the repo tabs and its three steps on the page","owns":["src/board.ts","test/board.test.ts","design/project/Board.dc.html"],"waits":[],"why":""},
  {"id":"t5","checkpoint":"c2","title":"README: an Add a repo part that shows the chip and selfwind repos add <path>","owns":["README.md","test/readme-top.test.ts"],"waits":[],"why":""}
]
```

### t1

New module `src/attach.ts`. It reuses `inspect`, `readRepos`, `writeRepos` and `addRepo` from `src/repos.ts`, `loadConfig` and `CONFIG_FILE` from `src/config.ts`, and `git` from `src/tree.ts`.

Signatures:

- `export const ADDS = ['selfwind.config.json', '.gitignore', 'AGENTS.md'] as const;`
- `export const AGENTS_SECTION: string`: exactly these three lines and a final line break:
  - `## Selfwind`
  - (empty line)
  - ``Selfwind builds the goals of this repo. Its plans are in `plans/`, and `selfwind.config.json` names the suite that proves each change. The folder `.selfwind/` holds its work trees and its ledger and is not committed.``
- `export function npmTest(platform: string = process.platform): string[]`: `['cmd', '/c', 'npm', 'test']` on `win32`, `['npm', 'test']` elsewhere.
- `export function suiteWords(text: string): string[]`: splits on runs of white space. A word in double quotes keeps its spaces and loses the quotes. There are no escapes. Blank text gives `[]`.
- `export function suiteText(argv: string[]): string`: joins with one space and puts double quotes around a word that holds white space. `suiteWords(suiteText(x))` deep-equals `x` for words without a double quote.
- `export type CheckReply = { ok: true; root: string; branch: string; remote: string | null; suite: string[] | null; suiteText: string; suiteFrom: 'selfwind.config.json' | 'package.json' | null; adds: string[] } | { ok: false; reason: string }`
- `export type AttachReply = { ok: true; root: string; branch: string; commit: string | null; said: string } | { ok: false; reason: string }`
- `export function checkRepo(home: string, body: unknown, platform?: string): CheckReply`: body `{ path: string }`. It reads only and writes nothing.
- `export function attachRepo(home: string, body: unknown, wake: () => void, platform?: string): AttachReply`: body `{ path: string, suite?: string }`.

Rules of `checkRepo`. It stops at the first refusal, in this order, and each reason says what to do:

1. The body is not an object with a non-empty string `path`, or (for attach) `suite` is there but not a string: `the request names path, and suite as text`.
2. The path is not absolute: `type the full path of the folder, like C:/src/my-repo`.
3. No directory at the path: `no folder at <path>: type the full path of a folder on this PC`.
4. `inspect` gives an error. The reason for "not a git repository" is that error, then `. Run git init in it first, or type the folder of a repo.` The reason for no branch is that error, then `: check out the branch your changes land on, then try again.`
5. `readRepos(home)` throws: `cannot read the repo list: <message>`. `addRepo` gives an error: that error, then `: it has its own tab on the board`.
6. `selfwind.config.json` is in the root and `loadConfig` gives errors: `selfwind.config.json in <root> does not read: <errors joined by '; '>. Fix it or remove it, then try again.`

Then the found facts:

- `remote`: the URL of `origin` when there is one, or else of the first name `git remote` prints. It is `null` when there is no remote.
- `suite` and `suiteFrom`, in this order:
  - the `suite` of an existing config when it is not null (`selfwind.config.json`);
  - else `npmTest(platform)` when `package.json` parses and `scripts.test` is a non-empty string that does not contain `no test specified` (`package.json`);
  - else `null` and `null`.
  - A `package.json` that does not parse counts as none.
- `suiteText`: `suiteText(suite)`, or `''` when it is null.
- `adds`: the entries of `ADDS`, in that order, that the attach would change:
  - the config when it is missing or its suite is null;
  - `.gitignore` when it is missing or no trimmed line is `.selfwind/`, `.selfwind`, `/.selfwind/` or `/.selfwind`;
  - `AGENTS.md` when it is missing or has no line that is exactly `## Selfwind`.

Rules of `attachRepo`:

1. Run `checkRepo`. A refusal is the reply.
2. The suite is `suiteWords(body.suite)` when it is a non-blank string, or else the found suite. When that is null or empty, refuse with `no test command: <root> has no scripts.test in package.json and none was typed. Type the command that runs your whole test suite, like node --test.` Nothing is written.
3. Write each file whose text changes, and remember its old text (or that it was missing):
   - The config: a missing one becomes `JSON.stringify({ suite }, null, 2) + '\n'`. An existing one keeps its other keys, gets `suite` set, and is written as `JSON.stringify(raw, null, 2) + '\n'`, but only when the suite differs.
   - `.gitignore`: append `.selfwind/\n`. A non-empty file without a final line break first gets one.
   - `AGENTS.md`: a missing file becomes `AGENTS_SECTION`. An existing one gets one empty line and then `AGENTS_SECTION` at its end, after a line break if it had none.
4. When at least one file changed:
   - Run `git add -- <changed>`, then `git commit -q -m "selfwind: attach" -- <changed>`.
   - `commit` is `git rev-parse HEAD`.
   - When either git call throws, put every changed file back (its old text, or remove a new one) and run `git reset -q -- <changed>`, ignoring an error. Then refuse with `the commit failed and nothing was changed: <git message>`.
   - When no file changed, `commit` is `null`.
5. Read the list again, `addRepo` and `writeRepos`.
   - If that throws, refuse with `the files are committed in <commit>, but the repo list was not written: <message>. Run selfwind repos add <root>.`
6. Call `wake()` once. `said` is `attached <root>: ships to <branch>`, then `, committed <first 7 of commit>` or `, nothing to commit`.

`wake` is never called on a refusal, and a refusal leaves the list and the repo as they were.

Tests in the new file `test/attach.test.ts`. A `wake` in a test is a counter.

- `attach check found`: a repo with an `origin` remote and `package.json` `{"scripts":{"test":"node --test"}}`.
  - With `win32`, the suite is `['cmd','/c','npm','test']`, `suiteText` is `cmd /c npm test` and `suiteFrom` is `package.json`. With `linux`, the suite is `['npm','test']`.
  - `remote` is the remote's URL, `branch` is the branch, and `adds` is all three.
  - The default `no test specified` script gives a `null` suite.
- `attach check refused`. Each case gives `ok: false` with the reason of the rules above:
  - the bodies `null`, `{}`, `{ path: '' }` and `{ path: 3 }` to `checkRepo`, and `{ path: <repo>, suite: 3 }` to `attachRepo`: `the request names path, and suite as text`;
  - a relative path, and a path that does not exist;
  - a plain folder: the reason starts with `not a git repository: ` and contains `git init`. `attachRepo` on the same folder gives the same reason, and `wake` was not called;
  - a repo with a detached HEAD (`git checkout -q --detach`): the reason is `no branch is checked out in <root>: check out the branch your changes land on, then try again.`;
  - a home whose `.selfwind/repos.json` is `{`: the reason starts with `cannot read the repo list: cannot read `;
  - a repo already on the list, and a repo whose config is `{`.
  - Nothing is written to the folders, the repos or the home: each fixture's files and `git status --porcelain` are as before, and the broken `repos.json` still reads `{`.
- `attach check kept`: a config with a suite, an `AGENTS.md` with `## Selfwind`, and a `.gitignore` that holds the line, tried once for each of `.selfwind/`, `.selfwind`, `/.selfwind/` and `  /.selfwind  `.
  - The suite comes from the config, `suiteFrom` is `selfwind.config.json`, and `adds` is `[]` each time.
  - A `.gitignore` whose only line is `.selfwind/x` gives `adds` `['.gitignore']`.
- `attach check remote`:
  - A repo with no remote gives `remote` `null`.
  - A repo whose only remote is `upstream` gives that remote's URL.
  - A repo with the remotes `aaa` and `origin` gives the URL of `origin`.
- `attach check fallback`, with `linux`:
  - A config `{"suite":null}` and `package.json` with `scripts.test` give `['npm','test']` from `package.json`, and `adds` holds `selfwind.config.json`.
  - A `package.json` that is `{`, and one whose `scripts.test` is `""`, each give `suite` `null`, `suiteFrom` `null` and `suiteText` `''`.
- `attach suite words`:
  - `suiteWords('')` and `suiteWords('  \t ')` give `[]`.
  - `suiteWords('a  "b c"  d')` gives `['a','b c','d']`, and `suiteText(['a','b c','d'])` gives `a "b c" d`.
- `attach add commit`: a repo with `README.md`, a `.gitignore` of `node_modules` (no final line break) and an `AGENTS.md` of `# Repo` (no final line break).
  - After `attachRepo`, HEAD is one commit past the old HEAD. `git show --name-only --format= HEAD` lists exactly the three files, and `git status --porcelain` is empty.
  - The config parses to `{ suite }`. `.gitignore` is `node_modules\n.selfwind/\n`, and `AGENTS.md` is `# Repo\n\n` followed by `AGENTS_SECTION`.
  - `readRepos(home)` holds the root with its branch, and `wake` was called once.
  - `commit` is HEAD, and `said` is `attached <root>: ships to <branch>, committed <first 7 of HEAD>`.
- `attach add typed suite`:
  - The suite `"C:/Program Files/node.exe" -e 0` is written as `["C:/Program Files/node.exe","-e","0"]`. `suiteText` of that list gives the typed text back.
  - In a second repo whose `package.json` has `scripts.test`, the typed suite `'   '` falls back to the found suite: the config's suite is `npmTest()`.
- `attach add no suite`: a repo with no `package.json` and no suite typed.
  - The reason starts with `no test command: `. No file and no commit change, the list stays empty, and `wake` was not called.
- `attach add failed commit`: a `pre-commit` hook in `.git/hooks` that exits 1.
  - The reason starts with `the commit failed and nothing was changed: `. `AGENTS.md` and the config are absent again, `.gitignore` has its old text, `git status --porcelain` is empty, the list is empty, and `wake` was not called.
- `attach add files`: a repo with a config `{"suite":null,"keep":1}`, no `AGENTS.md`, and `package.json` with `scripts.test`.
  - After `attachRepo` with the suite `node --test`, the config parses to `{ suite: ['node','--test'], keep: 1 }`.
  - `AGENTS.md` is exactly `AGENTS_SECTION`.
- `attach add unchanged`: a repo with a config with a suite, a `.gitignore` with `.selfwind/` and an `AGENTS.md` with `## Selfwind`, all committed.
  - `attachRepo` gives `ok: true` with `commit` `null`, HEAD is as before, and `said` ends with `, nothing to commit`.
  - `readRepos(home)` holds the root, and `wake` was called once.
- `attach add list fails`: a fresh repo with `package.json` with `scripts.test`, and a home where a directory stands at `reposFile(home) + '.' + process.pid + '.tmp'`, so that `writeRepos` throws and `readRepos` does not.
  - The reason starts with `the files are committed in <HEAD>, but the repo list was not written: ` and ends with `. Run selfwind repos add <root>.`
  - HEAD is one commit past the old HEAD, and `wake` was not called.

### t2

`src/boardserver.ts` gets `export type AttachRoute = 'check' | 'add';` and the option `attach?: (action: AttachRoute, body: unknown) => Promise<AnswerReply>` in `BoardOptions`.

When the option is given, `POST /attach/check` and `POST /attach/add` are registered through `guarded`. The check does not refresh, and the add refreshes the open pages on success. Without the option, both paths give 404. A GET on them gives 405, by the rule that already exists.

The task only adds lines.

Tests at the end of `test/boardserver.test.ts`, with the helpers already there (`postTo`, `good`, `openStream`):

- `server attach routes`:
  - A good post to each route reaches the handler with its action and the parsed body, and is sent back as 200 JSON.
  - A reply with `ok: false` is sent as 409.
  - An open stream gets a new fragment after a good `add`, and none after a `check`.
- `server attach guard`:
  - A post without the token, with another origin, or with a body that is not JSON never reaches the handler (403, 403, 415/400).
  - GET `/attach/check` gives 405.
  - A board started without `attach` gives 404 on both paths.

### t3

`src/cmd/daemon.ts` imports `checkRepo` and `attachRepo` from `../attach.ts`. The `startBoard` call gets one more option after `plan: …`:

- `attach: async (action, body) => …`
- It calls `checkRepo(home, body)` for `check`, and `attachRepo(home, body, () => { daemon?.wake(); })` for `add`.

The text `, intake: intakes.handle,` stays as it is.

One test at the end of `test/daemon-cmd.test.ts`: `board attach entry: through the real daemon, a plain folder is refused, a fresh repo is checked and attached in one commit, its tab appears and the wake makes the daemon ship a plan in it`. Give it `{ timeout: 120000 }`. Steps:

1. Make a fresh home and a `plain` folder. Make a repo with `makeRepo({ '.gitignore': 'node_modules/\n', 'package.json': '{"type":"module","scripts":{"test":"node --test"}}\n' })`. `root` is `inspect(repo).root`.
2. `startDaemonCli(home, '0')`, then `boardUrl` and `tokenOf`. Post as the page does, with its origin and token.
3. Post `/attach/check` with `{ path: plain }`: 409, and the reason starts with `not a git repository: `.
4. Post `/attach/check` with `{ path: repo }`: 200.
   - `branch` is the repo's branch.
   - `suite` is `['cmd','/c','npm','test']` on win32 and `['npm','test']` elsewhere.
   - `adds` deep-equals `['selfwind.config.json','.gitignore','AGENTS.md']`.
5. `shipOnBranch(repo, 'a', 'a1')` while the repo is not yet on the list, then note the old head with `git rev-parse HEAD`.
6. Post `/attach/add` with `{ path: repo, suite: suiteText(OK_SUITE) }`: 200. Read the attach commit from the reply's `commit`, never from HEAD, because the daemon may merge on top of it at once.
   - `git rev-list --count <old head>..<commit>` is `1`.
   - The sorted names of `git show --name-only --format= <commit>` are `.gitignore`, `AGENTS.md` and `selfwind.config.json`.
   - The suite in `git show <commit>:selfwind.config.json` deep-equals `OK_SUITE`.
   - `readRepos(home)` holds one repo, and `sameRepo` matches it to `root`.
7. Within 10 s, GET `/board` holds a tab whose `title` is that path, after `unescapeHtml`.
8. Do not call `tellDaemon`. Within 60 s, the daemon's stdout holds a line that starts with `<listed path>: shipped a `. Only the attach's wake can make that happen in time, because the idle daemon's next round is `ROUND_MS` (300 s) away.
9. Stop the daemon and remove the home, the repo and the folder in `finally`.

### t4

Read first: `DESIGN.md`, `design/project/Board.dc.html`.

The chip. In `boardHtml`, the line that pushes the nav becomes one line that pushes `<div class="tabs">`, the same `<nav class="repos" aria-label="Repos">…</nav>`, then `<a href="#attach" class="add-repo" role="button" data-act="attach">+ Add repo</a>`, then `</div>`. The chip is an `<a>`, not a `<button>`, because the existing test `board controls` asserts that a board without questions holds no `<button`. It shows in every view, also when the list is empty or cannot be read. The nav text inside stays exactly as it is today.

The panel. `pageHtml` gets `<section id="attach" class="attach" aria-label="Add a repo" hidden>` directly after the `#intake` section. It holds the title `Add a repo` (`panel-title`) and `<span id="attach-step" class="plan-label">step 1 of 3</span>`, then three steps:

- `#attach-1`:
  - the label `The folder of the repo on this PC` for `<input id="attach-path">`;
  - the buttons `Check the repo` (`send`) and `Cancel` (`reply`);
  - a `p.refused` with `role="alert"`, hidden.
- `#attach-2`, hidden:
  - `What Selfwind found in <root>, and what it will add:`;
  - a list `#attach-found` of rows, each a tag (`span.tag tag-found`, `tag-adds` or `tag-none`) and a text;
  - the label `The test command, run as the suite` for `<input id="attach-suite">`;
  - the buttons `Next: read the board` (`send`) and `Back` (`reply`);
  - a hidden `p.refused`.
- `#attach-3`, hidden:
  - the line `Before the first goal, Selfwind reads the repo's open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.`;
  - three dashed boxes `Open issues`, `Duplicates` and `Unclear`, each with the value `later`;
  - the buttons `Attach repo` (`send`) and `Back` (`reply`);
  - a hidden `p.refused`.

The rows of step 2, from the check reply:

- `found`: `A git repository on branch <branch>, with the remote <remote>`, or `A git repository on branch <branch>, with no remote` when `remote` is null.
- `found`: `Test command from <suiteFrom>: <suiteText>, used as the suite`. When the suite is null, the tag is `none` and the text is `No test command found: type the one that runs your whole suite`.
- `adds`, one per entry of `adds`:
  - `selfwind.config.json` gives `selfwind.config.json with that suite`;
  - `.gitignore` gives `.selfwind/ as a line in .gitignore`;
  - `AGENTS.md` gives `A Selfwind section in AGENTS.md`.
- When `adds` is empty, one `found` row: `Everything Selfwind needs is already there: nothing to commit`.

All text is set with `textContent`. The rows are made with `document.createElement`, and no attach element is ever given `innerHTML`.

The script:

- A click on `a[data-act="attach"]` in `#board` (checked before the `button[data-act]` handler, with `preventDefault()`):
  - hides the intake form (and runs `showSection()`);
  - shows `#attach` at step 1 with the refused lines hidden.
- `+ New goal` hides `#attach`. `Cancel` hides it and clears the path.
- `Check the repo` posts `/attach/check` with `{ path }`, using `postJson`.
  - A refusal shows its reason in the step 1 refused line.
  - On ok, it fills step 2 and sets the suite field to `suiteText`.
- `Next: read the board` shows step 3, and `Back` goes back one step.
- `Attach repo` posts `/attach/add` with `{ path, suite: <suite field> }`.
  - A refusal shows its reason in the step 3 refused line.
  - On ok, it sets `location.href` to `/?repo=` plus `encodeURIComponent(root)`.
- A post that does not reach the daemon shows `The board cannot reach the daemon.` in that step's refused line.
- `#attach-step` always says the step that is shown.

CSS, with the tokens of `DESIGN.md`:

- `.tabs`: flex, wrap, 8 px gap.
- `.add-repo`: mono 13 px 600, transparent, yellow text, no underline, a 3 px dashed yellow border, round.
- `.attach`: like `.intake`, with a sky shadow, 6 px.
- `.attach input`: mono 14 px on night, a 3 px paper border, 10 px corners, max 520 px.
- `.tag`: mono 12 px 600, night text, 6 px corners. Then `.tag-found` mint, `.tag-adds` yellow, `.tag-none` coral.
- `.later`: a 3 px dashed dim border, 10 px corners.

`design/project/Board.dc.html`:

- Step 2 gets the suite field (label and input, the style of `#repo-path`) after the checks.
- The `shares` row about seats leaves the `checks` list, because the board does not check seats.
- Step 1 gets a refused line (`#FF8A65`, 600) under its buttons.
- Step 3's boxes show `later` in place of `[later]`.

Tests: `boardRig()` gains the attach elements (`attach`, `attach-1`, `attach-2`, `attach-3`, `attach-step`, `attach-path`, `attach-suite`, `attach-found`, the buttons and the refused lines) and a fake `fetch` for `/attach/`, recorded like the intake posts, that a test can also make reject. No test body that exists changes. New tests at the end of `test/board.test.ts`:

- `board attach chip`:
  - `boardHtml` holds the `.tabs` div with the `+ Add repo` link right after `</nav>`, in the all view, in a filtered view, with an empty list, and with a list that cannot be read (`listError` set).
  - The nav string that the test `board lanes` checks still stands, and a board without questions still holds no `<button`.
- `board attach page`: `pageHtml` holds the section, hidden, the three steps with their texts and buttons, and `step 1 of 3`.
- `board attach script`:
  - The chip click shows step 1 and hides the intake form.
  - A refused check shows its reason.
  - An ok check posts `{ path }` with the token, shows step 2 with its rows (a `none` row for a null suite) and the suite field filled.
  - Next shows step 3, and `#attach-step` says `step 3 of 3`.
  - Attach posts `{ path, suite }` with the typed suite. A refusal shows its reason, and an ok sets `location.href` to `/?repo=` plus the encoded root.
- `board attach steps`:
  - With `#attach` shown, a click on `+ New goal` hides it.
  - `Cancel` hides `#attach` and clears `#attach-path`.
  - From step 3, `Back` shows step 2 and `#attach-step` says `step 2 of 3`. `Back` again shows step 1 and `step 1 of 3`.
  - A check whose fetch rejects shows `The board cannot reach the daemon.` in the step 1 refused line. An attach whose fetch rejects shows it in the step 3 refused line.
- `board attach rows`:
  - A check reply with `remote: null` gives the row `A git repository on branch <branch>, with no remote`.
  - A check reply with `adds: []` gives exactly one row after the suite row: the tag `found` and `Everything Selfwind needs is already there: nothing to commit`.
- `board attach text`:
  - A refusal whose reason is `<b>x</b>`, and a check reply whose branch and `suiteText` hold `<i>y</i>`, show those texts unchanged in `textContent`.
  - The `innerHTML` of every attach element and of every row node stays `''`.

### t5

In `README.md`, everything from the line `## Use it on your repo` up to the line before `## Commands` becomes these lines, in this order:

1. `## Use it on your repo`
2. (empty)
3. ``Selfwind has run on Windows only. You need Node 24 or newer, git, and [Claude Code](https://claude.com/claude-code) logged in. For a repo on GitHub you also need the `gh` command logged in, because Selfwind merges there through a pull request. Below, `selfwind` stands for `node <path to your clone of Selfwind>/bin/selfwind.ts`.``
4. (empty)
5. The line that starts with `3. **Start the daemon.**`, with `3.` changed to `1.` and nothing else changed.
6. `2. **Add your repo.** Check out the branch your changes land on, then add the repo in one of the two ways under "Add a repo" below.`
7. The line that starts with `4. **Give it work.**`, with `4.` changed to `3.` and nothing else changed.
8. The line that starts with `5. **Answer when it asks.**`, with `5.` changed to `4.` and nothing else changed.
9. (empty)
10. `Know this before you start it on a repo you care about:` and the empty line and the two bullets that follow it today, unchanged.
11. (empty)
12. `### Add a repo`
13. (empty)
14. ``**On the board.** Click **+ Add repo** next to the repo tabs and type the folder of the repo on this PC. The board shows what it found: the branch, the remote and the test command, taken from `scripts.test` in `package.json` and run as `cmd /c npm test` on Windows. Change the command there if it is not the one that runs your whole suite. **Attach repo** writes `selfwind.config.json` with that command as the suite, the line `.selfwind/` in `.gitignore` and a short Selfwind section in `AGENTS.md`, commits the three files in one commit and puts the repo on the list. Its tab appears with an empty board.``
15. (empty)
16. ``**By hand.** In the root of your repo, commit a file `selfwind.config.json` that names the command of your whole test suite, for example `{ "suite": ["node", "--test"] }`. Selfwind starts it without a shell, so name the program itself: `npm` does not start that way on Windows, so write `["cmd", "/c", "npm", "test"]` there. Add the line `.selfwind/` to your `.gitignore`: that folder holds Selfwind's work trees and its ledger. Then run `selfwind repos add <path>`, or `selfwind repos add` inside the repo.``
17. (empty)

Nothing else in the README changes. `REST` in `test/readme-top.test.ts` changes to the new lines, line for line. That is the only change to an existing test.

One new test at the end of `test/readme-top.test.ts`: `readme add repo: the part Add a repo stands in Use it on your repo and shows the chip and selfwind repos add <path>`. It asserts the following:

- The line `### Add a repo` stands exactly once, after `## Use it on your repo` and before `## Commands`.
- Between it and `## Commands`, one line starts with `**On the board.**` and contains `**+ Add repo**`, and one line starts with `**By hand.**` and contains `` `selfwind repos add <path>` ``.
- A line starts with `2. **Add your repo.**`, and no line contains `There is no attach command yet`.

## Checkpoints

```json
[
  {"id":"c1","title":"Attach a repo through the daemon's board routes","delivers":"POST /attach/check on the daemon's board says what a folder is and what attaching it adds, or refuses it with why and what to do. POST /attach/add writes selfwind.config.json, the .selfwind/ line and the AGENTS.md section in one commit, puts the repo on the list and wakes the daemon, which then builds in that repo.","use":["node","--test","--test-name-pattern","board attach entry","test/daemon-cmd.test.ts"],"status":"done","commit":"9af772fe24fa9aebe3926f3fd07ad8ad2d6664cd","evidence":"2026-12-03T15:52:13.979Z: 17 of 17 criteria proved. Tokens 3782230, wall clock 1183 s, human touches 0. Levels: t1 sonnet/high, t2 haiku/high, t3 haiku/high, reviewer opus/high."},
  {"id":"c2","title":"The + Add repo chip and its three steps on the board, and the README part","delivers":"The board shows + Add repo next to the repo tabs. Its three steps check the folder, show what was found with the suite to change, and attach the repo, after which the page opens the repo's tab. The README shows both ways to add a repo.","use":["node","--test","--test-name-pattern","board attach","test/board.test.ts"],"status":"done","commit":"c0aae427ad22fb1090d92b6ea3a03876b2bf75d5","evidence":"2026-12-03T15:58:20.927Z: 7 of 7 criteria proved. Tokens 2360584, wall clock 366 s, human touches 0. Levels: t4 haiku/low, t5 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. c1 has three tasks. t1 and t2 run side by side. t3 waits for both, because it wires `checkRepo`/`attachRepo` into the new `attach` option of `startBoard`.
2. c2 has two tasks, side by side. t4 talks to the routes of c1 only through their paths and replies, and t5 is text.
3. For each checkpoint the driver does the rest in its fixed order: build the tasks in scratch worktrees, promote the files they own, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, then commit.
4. The `use` of c1 runs the real `selfwind daemon` and its board on a fresh home and a fresh repo. It refuses a plain folder, attaches the repo in one commit, finds its tab on `/board` and sees the daemon, woken by the attach alone, ship a plan there. The `use` of c2 runs the page script that the browser runs, against the rig of `test/board.test.ts`.
5. This plan names no manual action. The owner's check named in the goal is below, under hand over. Publishing the changed artboard to the canvas stays the human step that `DESIGN.md` describes.

## The proof

```json
[
  {"id":"attach-npm-windows","task":"t1","claim":"On Windows the test command found in package.json is run as cmd /c npm test, and as npm test elsewhere.","test":["node","--test","--test-name-pattern","attach check found","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Use npm test without cmd /c on Windows too.","find":"return platform === 'win32' ? ['cmd', '/c', 'npm', 'test'] : ['npm', 'test'];","replace":"return ['npm', 'test'];"},"status":"passed","evidence":"2026-12-03T15:49:59.104Z test 898 ms, changed run exit 1"},
  {"id":"attach-refuses-plain","task":"t1","claim":"A folder that is not a git repo is refused with a reason that says to run git init or pick a repo.","test":["node","--test","--test-name-pattern","attach check refused","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Drop the hint about git init from the reason for a folder that is no git repo.","find":"${found.error}. Run git init in it first, or type the folder of a repo.","replace":"${found.error}."},"status":"passed","evidence":"2026-12-03T15:50:02.372Z test 1666 ms, changed run exit 1"},
  {"id":"attach-kept","task":"t1","claim":"An existing suite, .selfwind/ line and Selfwind section are found and not added again.","test":["node","--test","--test-name-pattern","attach check kept","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Ignore the suite of an existing selfwind.config.json.","find":"const cfgSuite = loaded.config?.suite ?? null;","replace":"const cfgSuite = null;"},"status":"passed","evidence":"2026-12-03T15:50:04.686Z test 1595 ms, changed run exit 1"},
  {"id":"attach-remote","task":"t1","claim":"The remote is the URL of origin, else of the first remote, else null.","test":["node","--test","--test-name-pattern","attach check remote","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Give null as the remote when there is no remote named origin.","find":"const name = names.includes('origin') ? 'origin' : names[0];","replace":"const name = names.includes('origin') ? 'origin' : 'none';"},"status":"passed","evidence":"2026-12-03T15:50:06.475Z test 1042 ms, changed run exit 1"},
  {"id":"attach-fallback","task":"t1","claim":"A config with a null suite falls back to scripts.test, and a package.json that does not parse or has an empty scripts.test gives no suite.","test":["node","--test","--test-name-pattern","attach check fallback","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Count an empty scripts.test as a test command.","find":"return typeof test === 'string' && test !== '' && !test.includes('no test specified');","replace":"return typeof test === 'string' && !test.includes('no test specified');"},"status":"passed","evidence":"2026-12-03T15:50:08.448Z test 1018 ms, changed run exit 1"},
  {"id":"attach-suite-words","task":"t1","claim":"suiteWords gives no words for blank text and keeps a quoted word whole, and suiteText quotes it again.","test":["node","--test","--test-name-pattern","attach suite words","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Give one empty word for blank text.","find":"  let word: string | null = null;","replace":"  let word: string | null = '';"},"status":"passed","evidence":"2026-12-03T15:50:08.704Z test 127 ms, changed run exit 1"},
  {"id":"attach-one-commit","task":"t1","claim":"Attaching writes the three files in one commit and puts the repo on the list.","test":["node","--test","--test-name-pattern","attach add commit","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Commit only selfwind.config.json and leave the other two files uncommitted.","find":"git(root, ['commit', '-q', '-m', 'selfwind: attach', '--', ...names]);","replace":"git(root, ['commit', '-q', '-m', 'selfwind: attach', '--', CONFIG_FILE]);"},"status":"passed","evidence":"2026-12-03T15:50:10.038Z test 664 ms, changed run exit 1"},
  {"id":"attach-typed-suite","task":"t1","claim":"A typed suite with a quoted path that holds a space is written as its words.","test":["node","--test","--test-name-pattern","attach add typed suite","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Split the typed suite on every space, quotes or not.","find":"? suiteWords(o.suite) :","replace":"? o.suite.split(' ') :"},"status":"passed","evidence":"2026-12-03T15:50:11.485Z test 919 ms, changed run exit 1"},
  {"id":"attach-no-suite","task":"t1","claim":"A repo with no test command found and none typed is refused, and nothing is written.","test":["node","--test","--test-name-pattern","attach add no suite","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Write the config with an empty suite when none is found or typed.","find":"if (words.length === 0) {","replace":"if (words.length < 0) {"},"status":"passed","evidence":"2026-12-03T15:50:12.491Z test 436 ms, changed run exit 1"},
  {"id":"attach-restores","task":"t1","claim":"A commit that fails leaves the repo and the list as they were.","test":["node","--test","--test-name-pattern","attach add failed commit","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Leave the written files in place when the commit fails.","find":"for (const c of changes) restore(c);","replace":"void changes;"},"status":"passed","evidence":"2026-12-03T15:50:13.611Z test 569 ms, changed run exit 1"},
  {"id":"attach-files","task":"t1","claim":"An existing config keeps its other keys when its suite is set.","test":["node","--test","--test-name-pattern","attach add files","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Write an existing config as the suite alone, dropping its other keys.","find":"next: `${JSON.stringify(raw, null, 2)}","replace":"next: `${JSON.stringify({ suite: words }, null, 2)}"},"status":"passed","evidence":"2026-12-03T15:50:14.776Z test 592 ms, changed run exit 1"},
  {"id":"attach-unchanged","task":"t1","claim":"A repo that already has all three needs no commit and is still put on the list.","test":["node","--test","--test-name-pattern","attach add unchanged","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Set commit to git rev-parse HEAD also when no file changed.","find":"  let commit: string | null = null;","replace":"  let commit: string | null = git(root, ['rev-parse', 'HEAD']).trim();"},"status":"passed","evidence":"2026-12-03T15:50:15.681Z test 452 ms, changed run exit 1"},
  {"id":"attach-list-fails","task":"t1","claim":"When the list cannot be written after the commit, the reply names the commit and says to run selfwind repos add.","test":["node","--test","--test-name-pattern","attach add list fails","test/attach.test.ts"],"mutation":{"file":"src/attach.ts","intent":"Drop the hint to run selfwind repos add from the reason when the list was not written.","find":". Run selfwind repos add ${root}.","replace":"."},"status":"passed","evidence":"2026-12-03T15:50:16.926Z test 617 ms, changed run exit 1"},
  {"id":"server-attach-routes","task":"t2","claim":"The board server hands each attach route its own action and refreshes the pages after an add only.","test":["node","--test","--test-name-pattern","server attach routes","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Hand POST /attach/add to the handler as a check.","find":"guarded((body) => attach(action, body), action === 'add')","replace":"guarded((body) => attach('check', body), action === 'add')"},"status":"passed","evidence":"2026-12-03T15:50:19.332Z test 1232 ms, changed run exit 1"},
  {"id":"server-attach-guard","task":"t2","claim":"A post to an attach route that does not come from the board page never reaches the handler.","test":["node","--test","--test-name-pattern","server attach guard","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Register POST /attach/add without the guard of the board page.","find":"guarded((body) => attach(action, body), action === 'add')","replace":"(async (_req, res) => { await attach(action, {}); res.end(); })"},"status":"passed","evidence":"2026-12-03T15:50:19.646Z test 161 ms, changed run exit 1"},
  {"id":"daemon-attach-entry","task":"t3","claim":"Through the real daemon a fresh repo is attached from the board in one commit, its tab appears and the daemon ships a plan in it.","test":["node","--test","--test-name-pattern","board attach entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Start the board without the attach handler.","find":"attach: async (action, body) =>","replace":"attachOff: async (action, body) =>"},"status":"passed","evidence":"2026-12-03T15:50:22.282Z test 1965 ms, changed run exit 1"},
  {"id":"daemon-attach-wake","task":"t3","claim":"An attach through the daemon's board wakes the daemon, so it builds in the new repo at once.","test":["node","--test","--test-name-pattern","board attach entry","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Pass attachRepo a wake that does nothing.","find":"attachRepo(home, body, () => { daemon?.wake(); })","replace":"attachRepo(home, body, () => {})"},"status":"passed","evidence":"2026-12-03T15:51:25.809Z test 1994 ms, changed run exit 1"},
  {"id":"board-attach-chip","task":"t4","claim":"The board shows a + Add repo chip right after the repo tabs in every view.","test":["node","--test","--test-name-pattern","board attach chip","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the + Add repo chip out of the tabs.","find":"<a href=\"#attach\" class=\"add-repo\" role=\"button\" data-act=\"attach\">+ Add repo</a>","replace":"<span class=\"add-repo\"></span>"},"status":"passed","evidence":"2026-12-03T15:56:27.436Z test 162 ms, changed run exit 1"},
  {"id":"board-attach-page","task":"t4","claim":"The page holds the hidden Add a repo panel with its three steps and their buttons.","test":["node","--test","--test-name-pattern","board attach page","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Call the step 3 button Done instead of Attach repo.","find":">Attach repo</button>","replace":">Done</button>"},"status":"passed","evidence":"2026-12-03T15:56:27.775Z test 172 ms, changed run exit 1"},
  {"id":"board-attach-script","task":"t4","claim":"The page script checks the folder, shows what was found, posts the typed suite on Attach and opens the repo's tab.","test":["node","--test","--test-name-pattern","board attach script","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the typed suite out of the attach post.","find":"suite: attachSuite.value }","replace":"suite: '' }"},"status":"passed","evidence":"2026-12-03T15:56:28.093Z test 156 ms, changed run exit 1"},
  {"id":"board-attach-steps","task":"t4","claim":"Back, Cancel and + New goal move the panel as the steps say, and the step label always names the step shown.","test":["node","--test","--test-name-pattern","board attach steps","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the text of #attach-step as it was when Back is clicked.","find":"attachStep.textContent = 'step ' + n + ' of 3';","replace":"attachStep.textContent = attachStep.textContent;"},"status":"passed","evidence":"2026-12-03T15:56:28.415Z test 157 ms, changed run exit 1"},
  {"id":"board-attach-rows","task":"t4","claim":"Step 2 says when a repo has nothing to add.","test":["node","--test","--test-name-pattern","board attach rows","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave out the row for an empty adds list.","find":"if (reply.adds.length === 0) rows.push(","replace":"if (false) rows.push("},"status":"passed","evidence":"2026-12-03T15:56:28.734Z test 158 ms, changed run exit 1"},
  {"id":"board-attach-text","task":"t4","claim":"Text from the daemon's replies is shown as text, never as HTML.","test":["node","--test","--test-name-pattern","board attach text","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Set the reason in the step 1 refused line with innerHTML.","find":"attachRefused1.textContent = reply.reason;","replace":"attachRefused1.innerHTML = reply.reason;"},"status":"passed","evidence":"2026-12-03T15:56:29.078Z test 172 ms, changed run exit 1"},
  {"id":"readme-add-repo","task":"t5","claim":"The README has an Add a repo part in Use it on your repo that shows the chip and selfwind repos add <path>.","test":["node","--test","--test-name-pattern","readme add repo","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Drop selfwind repos add <path> from the By hand line.","find":"Then run `selfwind repos add <path>`, or","replace":"Then run `selfwind repos add`, or"},"status":"passed","evidence":"2026-12-03T15:56:29.330Z test 124 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder chooses the one line that carries out each intent, tries its pins with the pins command and hands them in with its reply.

## Review and hand over

The reviewer gets each checkpoint's records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- Do the check and attach refuse with a reason that says why and what to do, in the order of t1? Does a refusal write nothing, leave the list as it was and never wake the daemon? Does a failed commit put the files back?
- Is the attach commit one commit holding only the files that changed, made with `--` pathspecs so that other staged work of the owner stays out of it?
- Do the attach routes go through the page guard, with a refresh only after an add?
- Does `src/repos.ts` stay unchanged, with the attach reusing `inspect`, `addRepo`, `readRepos` and `writeRepos`? Does `selfwind repos add` behave as before?
- Does every pinned text of an older plan still stand exactly once, `, intake: intakes.handle,` included? Did any existing test change other than `boardRig()` and `REST`? Does `board controls` still pass unchanged?
- Does the page set all reply text with `textContent`? Do the chip, the panel and `Board.dc.html` match each other and the tokens of `DESIGN.md`?
- Is the README the lines of t5, with nothing else changed? Is anything secret-shaped in the diff?

Hand over: the plan file and git are the whole state.

The owner's check, from the goal: with `selfwind daemon` running, open the board, click **+ Add repo**, type the folder of a fresh test repo with `scripts.test` in its `package.json`, check it, keep or change the suite, and click **Attach repo**. The page opens the repo's tab with an empty board. `git log -1 --name-only` in the test repo shows one commit with `selfwind.config.json`, `.gitignore` and `AGENTS.md`. A goal started in it with `selfwind start` or **+ New goal** is picked up by the daemon. After that, publish the changed `design/project/Board.dc.html` to the canvas, as `DESIGN.md` says.

Left out on purpose:

- The groom (reading and sorting the repo's open issues): it is only shown on step 3 as later.
- Removing a repo from the board, cloning a repo that is not on this PC, and picking a repo from a GitHub login.
- Selfwind's own `AGENTS.md` does not change. Its "Attach as a groom" line under Later stays true, because this plan attaches without a groom. Changing the charter goes through its own pull request.
- `selfwind repos add` does not write the three files. It stays the by-hand way, as the README now says.
- The artboard's row about shared seats: the check does not read seats.
