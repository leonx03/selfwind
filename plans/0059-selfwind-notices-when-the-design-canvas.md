# Selfwind notices when the design canvas is behind design/ and asks the owner to publish it

## Goal

Selfwind tells the owner when the design canvas on claude.ai is behind `design/` in a repo, and lets them publish it without any agent getting access. For each repo on the list, the board works it out from git on every read. The last publish is the commit in `.selfwind/canvas.json`. When that file is missing, it is the commit that last changed `DESIGN.md`. If the repo's ship branch has commits after that one that change `design/`, the Needs answer lane shows one card: "The design canvas is N commits behind". Its note is the canvas link from `DESIGN.md`, and its question names the artboards under `design/project/` that changed. A repo gets at most one such card, however many commits or plans change `design/`. A repo with no `DESIGN.md`, or whose `DESIGN.md` has no `https://claude.ai/` link, never gets the card. The owner publishes with a new command, `selfwind canvas publish`. They start it in their own terminal, and it refuses to run under an agent or under Selfwind. It opens a Claude Code session on the owner's own login, the same way `selfwind plan` does. The session's first message says what to publish: the canvas link, each changed file of `design/project/`, the base and head commits, and the `git diff` that shows the change. When the session ends with code 0, or the owner answers Published on the card (or clicks Follow advice, whose advice is Published), Selfwind writes the head commit to `.selfwind/canvas.json`. The card is then gone on the next read. `selfwind canvas` with no argument prints the same state in a terminal. No agent session changes: no MCP server, connector or key is added, and `src/adapters/claude-code.ts` keeps `--strict-mcp-config`.

The code settles both open points:
- The board does not start the action itself. The board server is Selfwind, and a manual action is started by a human, never by Selfwind (charter rule 17, enforced by `agentMark` in `src/cmd/act.ts`). So the card names the command to run in a terminal, as manual actions do today.
- The publish session learns which files changed from its first message, which lists them with the base and head commits.

## Read first

- `src/board.ts`: `Card`, `boardData` (async; plan 0045 made the board read git without blocking, so every new git read here uses `gitAsync`), `cardsOf`, `cardHtml` (shows `title`, `note` and each question through `questionHtml`; `whatLine` cuts a question at 160 characters, which is why the link goes in the note).
- `src/boardanswer.ts`: `boardAnswer(home, body, wake, now?)` checks the shape of the request, the plan and question ids and the repo list, then calls `answer()`. It calls `wake()` only when an answer leaves no question open.
- `src/cmd/answer.ts`: `PLAN_ID`.
- `src/cmd/plan.ts`: `planSession` and its `Open` type, which open a Claude Code session on the owner's login through `openSession` in `src/adapters/claude-code-open.ts`, with `modelsOf(config, 'intake')[0]`.
- `src/cmd/act.ts`: `agentMark(env)`, the check that a human started the command. It looks at `SELFWIND_FACTORY` and `CLAUDECODE`.
- `src/tree.ts`: `git(cwd, args)` and `gitAsync(cwd, args)`. Both throw an Error carrying git's stderr.
- `src/repos.ts`: `Repo` (`path`, `branch`), `readRepos`, `writeRepos`, `sameRepo`.
- `src/align.ts`: `Question`.
- `src/config.ts`: `readConfig` (a missing `selfwind.config.json` gives the defaults; a config `{"x":1,"y":2}` gives a null config with the errors `unknown key x` and `unknown key y`), `modelsOf`.
- `DESIGN.md`: the canvas link stands on its own line, `The canvas with every Selfwind screen and the brand guide: https://claude.ai/artifact/...`.
- `test/boardanswer.test.ts`: how a test builds a home with `writeRepos` and calls `boardAnswer`. `test/plan-cmd.test.ts`: how a test fakes the session opener and writes a config that `readConfig` accepts.
- `docs/commands.md` and `test/commands-doc.test.ts`: `DOC` holds the whole doc file line for line. `commands all:` checks that every listed command is named in the doc, and `bin/selfwind.ts` finds a command by its file name in `src/cmd/`.
- Everything written stays in English. There are no secret-shaped literals. Test git commits set their identity with `-c user.name=Test -c user.email=test@example.invalid`, and test repos start with `git init -b main`.
- Pinned lines. Criteria of older plans pin these texts, and each must still stand exactly once in its file. This plan replaces none of them:
  - `src/board.ts`: `seats: seatsData(home, repos.map((r) => r.path), now) };` (0037), `const cards = chosen === undefined ? data.cards` (0033), `const empty = lane === 'Needs answer' && shown.length === 0 ?` (0033), `export const LANES: readonly Lane[] = ['Needs answer', 'Ready', 'Building'];` (0033), `<button type="button" class="follow" data-act="follow">Follow advice</button>` (0034), `'X-Selfwind-Token': token` (0034).
  - `src/boardanswer.ts`: `text: 'accept' in body ? null : (body.text as string)`, `const listed = repos.find((r) => sameRepo(r.path, repo));` and `if (r.open.length === 0) {` (all 0034).

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Canvas state: the link, the last publish, how far behind, the record and the publish prompt","owns":["src/canvas.ts","test/canvas.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The board shows one canvas card per repo and records a Published answer","owns":["src/board.ts","src/boardanswer.ts","test/boardcanvas.test.ts"],"waits":["t1"],"why":"It imports canvasBehind, canvasTitle, canvasQuestion, recordPublish, CANVAS_PLAN and CANVAS_QUESTION from src/canvas.ts, which t1 writes."},
  {"id":"t3","checkpoint":"c1","title":"selfwind canvas [publish]: the state in a terminal, and a publish session the owner starts","owns":["src/cmd/canvas.ts","test/canvas-cmd.test.ts","docs/commands.md","test/commands-doc.test.ts"],"waits":["t1"],"why":"It imports canvasBehind, canvasTitle, publishPrompt and recordPublish from src/canvas.ts, which t1 writes."}
]
```

### t1

New file `src/canvas.ts`:

```
export const CANVAS_PLAN = 'canvas';
export const CANVAS_QUESTION = 'publish';
export interface Behind { link: string; base: string; head: string; commits: number; artboards: string[] }
export function canvasFile(root: string): string                 // join(root, '.selfwind', 'canvas.json')
export function canvasLink(designText: string): string | null
export async function canvasBehind(root: string, ref: string): Promise<Behind | null>
export function recordPublish(root: string, commit: string): void
export function canvasTitle(b: Behind): string
export function canvasQuestion(b: Behind): Question
export function publishPrompt(b: Behind): string
```

- `canvasLink`: the first `https://claude.ai/` address in the text, up to (not including) the first whitespace, `)`, `]`, `>` or backtick, or to the end of the text. Null when there is none.
- `canvasBehind` never throws: a file read that fails, or a git call that fails, gives null. Every git call goes through `gitAsync`. In this order:
  1. No `DESIGN.md` at the root, or `canvasLink` of its text is null: null.
  2. Base: the `commit` of `.selfwind/canvas.json` when the file reads as a JSON object whose `commit` is a string of 4 to 64 hex characters. Otherwise (missing, not JSON, wrong shape) the output of `git log -1 --format=%H <ref> -- DESIGN.md`, trimmed. An empty output gives null.
  3. `commits`: the number from `git rev-list --count <base>..<ref> -- design/`. Zero gives null.
  4. `head`: `git rev-parse <ref>`, trimmed.
  5. `artboards`: the lines of `git diff --name-only <base> <ref> -- design/project/`, empty lines dropped, each without its `design/project/` prefix, in the order git prints them (git names each file once, sorted by path).
- `recordPublish` writes exactly `JSON.stringify({ commit })` and one line break to `canvasFile(root)`. It creates `.selfwind/` when needed, and writes to a temp file next to it, then renames.
- `canvasTitle`: `The design canvas is 1 commit behind` for one commit, `The design canvas is N commits behind` otherwise.
- `canvasQuestion`: `{ id: CANVAS_QUESTION, question, recommendation: 'Published', answer: null, asked_at: 0, answered_at: null }`. The question is `Changed: <artboards joined by ", ">. Run selfwind canvas publish in this repo: it opens Claude Code on your own login to publish them to the canvas. Answer Published when the canvas shows them.` With no artboards, the `Changed:` part reads `Changed: files of design/ outside design/project/.`
- `publishPrompt`: these lines joined by `\n`:
  - `Publish the changed files of design/project/ to the design canvas at <link>.`
  - `These files changed since the last publish, commit <base>:`
  - one line `- design/project/<name>` per artboard
  - `See what changed with: git diff <base> <head> -- design/project/`
  - `Upload each file whole, as it stands at commit <head>. Change nothing in the repo.`
  - `When the canvas shows them, say so and end the session.`
- Tests in `test/canvas.test.ts`. The git tests each use their own temp git repo:
  - `canvas behind:` A first commit holds `DESIGN.md` (with a `https://claude.ai/artifact/...` link) and `design/project/Board.dc.html`. A second commit changes `Board.dc.html`. `canvasBehind(root, 'HEAD')` deep-equals `{ link, base: <first commit>, head: <second commit>, commits: 1, artboards: ['Board.dc.html'] }`. The same result comes back when `.selfwind/canvas.json` holds `not json`, then `{"commit":5}`, then `{"commit":"xyz"}`: each falls back to the commit that last changed `DESIGN.md`. After a third commit that adds `design/project/Main.dc.html` (with no canvas.json), the result has `commits: 2` and `artboards: ['Board.dc.html', 'Main.dc.html']`.
  - `canvas quiet:` Each case gives null: a later commit that changes only `src/x.ts`; a repo without `DESIGN.md`; a `DESIGN.md` without a claude.ai link; a repo whose `DESIGN.md` (with a link) is in the working tree but in no commit, so `git log` prints nothing; the ref `nosuch`, so git fails; a repo where `DESIGN.md` is a directory, so the read throws; and a repo with a design change after `recordPublish(root, head)`. Also, after `recordPublish`, the file text is `{"commit":"<head>"}\n`.
  - `canvas link:` `canvasLink` of `a https://claude.ai/artifact/abc b`, `(https://claude.ai/artifact/abc)`, `[https://claude.ai/artifact/abc]`, `<https://claude.ai/artifact/abc>`, ``​`https://claude.ai/artifact/abc`​`` and `https://claude.ai/artifact/abc` each give `https://claude.ai/artifact/abc`. A text with `https://claude.ai/artifact/one` before `https://claude.ai/artifact/two` gives the first. A text with only `https://example.com/x` gives null.
  - `canvas text:` On built `Behind` values, with no git: `canvasTitle` gives `The design canvas is 1 commit behind` for `commits: 1` and `The design canvas is 3 commits behind` for `commits: 3`. `canvasQuestion` for `artboards: ['Board.dc.html', 'Main.dc.html']` deep-equals the whole record above, with `recommendation: 'Published'` and the question starting `Changed: Board.dc.html, Main.dc.html. Run selfwind canvas publish`. For `artboards: []` the question starts `Changed: files of design/ outside design/project/. Run`. `publishPrompt` for link L, base B, head H and the two artboards equals the six-part text above line for line, so it holds `- design/project/Main.dc.html`, `See what changed with: git diff B H -- design/project/` and `as it stands at commit H`.

### t2

- `src/board.ts`, `boardData`: after the progress step, for each view with `error === null` and `branch === repo.branch`, call `canvasBehind(v.repo.path, v.repo.branch)` for all repos at once, through `Promise.all`. `canvasBehind` never throws (t1). Each non-null result adds one card to `cards`: `{ repo: v.repo.path, id: CANVAS_PLAN, state: 'Needs answer', title: canvasTitle(b), note: b.link, questions: [canvasQuestion(b)], progress: null, now: false }`. Since the card is computed per repo, a repo never has more than one.
- The canvas card is an ordinary Needs answer card: no new markup, class or style. So the look of the board does not change, and no artboard changes. Clicking it shows the panel's existing `not on the board: canvas` line. That is acceptable, and the plan panel and the reply path stay as they are.
- `src/boardanswer.ts`, `boardAnswer`: right after the `listed === undefined` refusal, and before `answer()`, branch when `plan === CANVAS_PLAN`:
  - The question is not `CANVAS_QUESTION`: refuse with `unknown question: <question>`.
  - The answer counts as given for `accept: true`, or for a text that is `published` after trimming and lower-casing. Any other text is refused with `answer Published once the canvas shows design/` and writes nothing.
  - Otherwise `head = git(listed.path, ['rev-parse', listed.branch]).trim()`. When git throws, refuse with its message and write nothing. Then `recordPublish(listed.path, head)` and return `{ ok: true, said: \`recorded the canvas publish at ${head.slice(0, 7)}\`, steps: [] }`. The canvas branch never calls `wake`.
- Keep every pinned line of Read first exactly once.
- Tests in `test/boardcanvas.test.ts`. Each uses a home listing one temp repo on `main` (`writeRepos([{ path, branch: 'main' }], home)`), a first commit with `DESIGN.md` (link) and `design/project/Board.dc.html`, and `boardData(home)`:
  - `board canvas card:` After a commit that changes `design/project/Board.dc.html`, exactly one card has id `canvas`. Its state is `Needs answer`, its title `The design canvas is 1 commit behind`, its note the link, and its question names `Board.dc.html`. `boardHtml(data, null)` holds the link and `Board.dc.html`. After a second commit that changes `design/project/Main.dc.html`, there is still exactly one canvas card, titled `The design canvas is 2 commits behind`. Before any design commit there is none.
  - `board canvas published:` Every call passes a `wake` that counts its calls. With the repo behind: question `other` with text `Published` gives `{ ok: false, reason: 'unknown question: other' }`; the text `later` gives `{ ok: false, reason: 'answer Published once the canvas shows design/' }`; neither writes `.selfwind/canvas.json`. Then the text `Published` gives `ok: true` with `said` equal to `recorded the canvas publish at <first 7 of git rev-parse main>` and `steps: []`, the file's `commit` equals `git rev-parse main`, and the next `boardData` has no canvas card. In a second repo, `accept: true` records the same way. In a third repo listed with branch `gone`, which does not exist, `Published` gives `ok: false` with a reason that holds `gone`, and writes no `.selfwind/canvas.json`. After all these calls, `wake` was called 0 times.

### t3

New file `src/cmd/canvas.ts`:

```
export const summary = 'canvas [publish]: show how far the design canvas is behind design/, or publish it yourself in a Claude Code session on your own login';
export type Open = (opts: { prompt: string; cwd: string; model: string; effort: string }) => Promise<number>;
export async function publishSession(opts: { root: string; open?: Open; log?: (line: string) => void }): Promise<number>
export async function main(args: string[]): Promise<number>
```

- `main([])`: `canvasBehind(process.cwd(), 'HEAD')`.
  - Null: print `the design canvas is current, or DESIGN.md names no canvas` on stdout and exit 0.
  - Otherwise print on stdout, one per line, `canvasTitle(b)`, `canvas: <link>`, `changed: <artboards joined by ", ">` and `publish it yourself: selfwind canvas publish`, and exit 0.
  - This form runs for anyone, so the checkpoint's `use` works under the driver.
- `main(['publish'])`: when `agentMark(process.env) !== null`, write `selfwind canvas publish is started by a human, never by an agent or by Selfwind itself` to stderr and exit 1, before anything else. Otherwise return `publishSession({ root: process.cwd() })`. When it throws, write its message to stderr and exit 1.
- Any other arguments: `usage: selfwind canvas [publish]` on stderr, exit 2.
- `publishSession`, with `log` defaulting to a line on stdout:
  - `b = await canvasBehind(root, 'HEAD')`. Null: log `nothing to publish: the design canvas is current` and return 0, without reading the config or opening anything.
  - `readConfig(root)`: a null config throws an Error whose message is its errors joined by `; `. Take `[model, effort] = modelsOf(config, 'intake')[0]`.
  - `code = await (opts.open ?? openSession)({ prompt: publishPrompt(b), cwd: root, model, effort })`.
  - Code 0: `recordPublish(root, b.head)`, log `recorded the canvas publish at <head first 7>`, return 0.
  - Any other code: log `the session ended with code <code>; nothing is recorded` and return that code.
- The session gets no extra flags: no MCP config, no connector, no key. It runs in the owner's own environment.
- `docs/commands.md`: add one line right after the line about `selfwind act`, and change no other line: ``- `selfwind canvas [publish]` shows how far the design canvas named in `DESIGN.md` is behind `design/`. `publish` opens a Claude Code session on your own login that publishes the changed files of `design/project/` to the canvas, and writes the head commit to `.selfwind/canvas.json` when the session ends well. Only a human starts it. The board's canvas card goes away then, or when you answer Published.`` `test/commands-doc.test.ts`: add the same line at the same place in `DOC`.
- Tests in `test/canvas-cmd.test.ts`, each in a temp git repo that is behind (as in t1: base and head are the first and second commits, the artboard `Board.dc.html`) unless it says otherwise. A spawned command is `node <absolute path of bin/selfwind.ts> canvas ...` with the temp repo as its cwd. A spawn "without marks" deletes `SELFWIND_FACTORY` and `CLAUDECODE` from a copy of `process.env`. Never spawn `canvas publish` without marks in a repo that is behind with a config `readConfig` accepts: that would open a real session.
  - `canvas publish session:` Config `{"plan":["m1","high"],"models":{"intake":[["m4","xhigh"],["m5","low"]]}}`. A fake `open` that records its options and returns 0. The prompt holds the link, `design/project/Board.dc.html`, the base commit and the head commit; `cwd` is the root; `model` is `m4` and `effort` is `xhigh`. `.selfwind/canvas.json` holds the head commit. A second `publishSession` returns 0 without calling `open`.
  - `canvas publish failed:` A fake `open` returning 1 makes `publishSession` return 1, and one returning 3 makes it return 3. No `.selfwind/canvas.json` exists after either.
  - `canvas publish config:` Config `{"x":1,"y":2}`. `publishSession` with a fake `open` rejects with an Error whose message is `unknown key x; unknown key y`, and `open` is never called. A spawned `canvas publish` without marks exits 1 with `unknown key x; unknown key y` on stderr. No `.selfwind/canvas.json` exists.
  - `canvas publish current:` In a repo with no commit after the first, a spawned `canvas publish` without marks exits 0 with `nothing to publish: the design canvas is current` on stdout, and no `.selfwind/canvas.json` exists.
  - `canvas publish agent:` A spawned `canvas publish` with `CLAUDECODE=1` in its env exits 1 with `never by an agent` on stderr. No `.selfwind/canvas.json` exists.
  - `canvas show:` A spawned `canvas` in the behind repo exits 0, and its stdout lines are exactly `The design canvas is 1 commit behind`, `canvas: <link>`, `changed: Board.dc.html` and `publish it yourself: selfwind canvas publish`. In a repo with no `DESIGN.md`, it exits 0 with stdout `the design canvas is current, or DESIGN.md names no canvas`.
  - `canvas usage:` A spawned `canvas nope` exits 2 with `usage: selfwind canvas [publish]` on stderr.

## Checkpoints

```json
[
  {"id":"c1","title":"The canvas card, the Published answer and selfwind canvas publish","delivers":"A repo whose ship branch changed design/ after the last canvas publish shows one Needs answer card with the canvas link and the changed artboards. Answering Published, or a selfwind canvas publish session that ends well, records the head commit in .selfwind/canvas.json and the card goes away. selfwind canvas prints the same state in a terminal.","use":["node","bin/selfwind.ts","canvas"],"status":"done","commit":"af6d0500445a2d9775763d6ee93a48fff8e7f529","evidence":"2026-12-04T19:39:31.860Z: 10 of 10 criteria proved. Tokens 3245786, wall clock 443 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

t1 goes first: it writes `src/canvas.ts`, which both other tasks import. Then t2 and t3 run side by side, since they share no file. No step needs a human while the plan is built. At run time, publishing to the canvas is the owner's own step: they start `selfwind canvas publish` in their terminal, and no agent or Selfwind process ever starts it.

## The proof

```json
[
  {"id":"canvas-behind","task":"t1","claim":"A commit after the last publish that changes design/project/Board.dc.html makes canvasBehind give one commit, the DESIGN.md link and the artboard Board.dc.html.","test":["node","--test","--test-name-pattern","canvas behind:","test/canvas.test.ts"],"mutation":{"file":"src/canvas.ts","intent":"Keep the design/project/ prefix on each artboard name, so Board.dc.html reads design/project/Board.dc.html.","find":".map((l) => l.replace(/^design\\/project\\//, ''));","replace":".map((l) => l);"},"status":"passed","evidence":"2026-12-04T19:39:08.206Z test 1875 ms, changed run exit 1"},
  {"id":"canvas-quiet","task":"t1","claim":"A commit that touches no design/ file gives no canvas state.","test":["node","--test","--test-name-pattern","canvas quiet:","test/canvas.test.ts"],"mutation":{"file":"src/canvas.ts","intent":"Drop the design/ path limit from the rev-list count, so any commit after the base counts.","find":", '--', 'design/'])).trim());","replace":"])).trim());"},"status":"passed","evidence":"2026-12-04T19:39:10.288Z test 1547 ms, changed run exit 1"},
  {"id":"canvas-link","task":"t1","claim":"canvasLink ends the claude.ai address before a closing parenthesis.","test":["node","--test","--test-name-pattern","canvas link:","test/canvas.test.ts"],"mutation":{"file":"src/canvas.ts","intent":"Drop the closing parenthesis from the characters that end the link.","find":"\\s)\\]>","replace":"\\s\\]>"},"status":"passed","evidence":"2026-12-04T19:39:10.548Z test 135 ms, changed run exit 1"},
  {"id":"canvas-text","task":"t1","claim":"canvasTitle says 1 commit for one commit and N commits for more.","test":["node","--test","--test-name-pattern","canvas text:","test/canvas.test.ts"],"mutation":{"file":"src/canvas.ts","intent":"Make canvasTitle always say commits, also for one commit.","find":"? 'The design canvas is 1 commit behind'","replace":"? 'The design canvas is 1 commits behind'"},"status":"passed","evidence":"2026-12-04T19:39:10.783Z test 116 ms, changed run exit 1"},
  {"id":"board-canvas-card","task":"t2","claim":"A repo whose main changed design/project/Board.dc.html after the last publish shows exactly one Needs answer canvas card with the link and Board.dc.html, also after a second design commit.","test":["node","--test","--test-name-pattern","board canvas card:","test/boardcanvas.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave the canvas cards out of the cards that boardData returns.","find":"const b = behind[i];","replace":"const b = null;"},"status":"passed","evidence":"2026-12-04T19:39:13.115Z test 1341 ms, changed run exit 1"},
  {"id":"board-canvas-published","task":"t2","claim":"Answering Published on the canvas card writes the head commit into .selfwind/canvas.json and the card is gone on the next read.","test":["node","--test","--test-name-pattern","board canvas published:","test/boardcanvas.test.ts"],"mutation":{"file":"src/boardanswer.ts","intent":"Leave out the recordPublish call, so a Published answer writes nothing.","find":"recordPublish(listed.path, head);","replace":"void head;"},"status":"passed","evidence":"2026-12-04T19:39:15.478Z test 1383 ms, changed run exit 1"},
  {"id":"canvas-publish-session","task":"t3","claim":"A publish session that ends with code 0 was told the link, the changed files and the base commit, and records the head commit.","test":["node","--test","--test-name-pattern","canvas publish session:","test/canvas-cmd.test.ts"],"mutation":{"file":"src/cmd/canvas.ts","intent":"Leave out the recordPublish call after a session that ends with code 0.","find":"recordPublish(opts.root, b.head);","replace":"void b.head;"},"status":"passed","evidence":"2026-12-04T19:39:17.276Z test 913 ms, changed run exit 1"},
  {"id":"canvas-publish-failed","task":"t3","claim":"A publish session that ends with another code records nothing.","test":["node","--test","--test-name-pattern","canvas publish failed:","test/canvas-cmd.test.ts"],"mutation":{"file":"src/cmd/canvas.ts","intent":"Record the publish whatever code the session ends with.","find":"if (code === 0) {","replace":"if (true) {"},"status":"passed","evidence":"2026-12-04T19:39:18.791Z test 884 ms, changed run exit 1"},
  {"id":"canvas-publish-agent","task":"t3","claim":"selfwind canvas publish refuses to run when an agent mark is set.","test":["node","--test","--test-name-pattern","canvas publish agent:","test/canvas-cmd.test.ts"],"mutation":{"file":"src/cmd/canvas.ts","intent":"Leave out the agentMark check before publish.","find":"if (agentMark(process.env) !== null) {","replace":"if (agentMark(process.env) !== null && false) {"},"status":"passed","evidence":"2026-12-04T19:39:20.101Z test 503 ms, changed run exit 1"},
  {"id":"canvas-show","task":"t3","claim":"selfwind canvas with no argument prints the title, the link, the changed artboards and the publish command.","test":["node","--test","--test-name-pattern","canvas show:","test/canvas-cmd.test.ts"],"mutation":{"file":"src/cmd/canvas.ts","intent":"Leave out the changed line that main prints for a canvas that is behind.","find":"process.stdout.write(`changed:","replace":"void (`changed:"},"status":"passed","evidence":"2026-12-04T19:39:21.609Z test 822 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks four things:
- `boardData` still reads git only through `gitAsync`.
- Every pinned line of Read first stands exactly once.
- No agent session's flags changed: `--strict-mcp-config` is still in `src/adapters/claude-code.ts`.
- `selfwind canvas publish` refuses under an agent mark, while `selfwind canvas` with no argument does not.

`npm test` passes as a whole, `commands doc:` and `commands all:` included. Hand over with this:
- The owner sees the card on the board the next time the ship branch changes `design/` after the last publish.
- On this repo, with no `.selfwind/canvas.json` yet, the card counts from the last commit that changed `DESIGN.md`.
- The owner clears it with `selfwind canvas publish` in a terminal, or by answering Published once the canvas is current.
