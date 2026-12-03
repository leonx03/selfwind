# Bug: the board is slow

## Goal

The board runs inside the daemon's one Node process. A reload at `http://127.0.0.1:4747/` takes seconds, and so does a click on a card, because the board's reads run git synchronously, once per plan. While they run, the event loop is blocked and every request waits, even `GET /` for the fixed page. Here is where the time goes in the code at commit 1a5defb:

- `statusOne` in `src/status.ts` starts one `git merge-base --is-ancestor` for each done checkpoint and one `git rev-parse --verify` for each plan that is not shipped. For the 44 plans here that is about 90 `spawnSync` calls, which is the 2.2 s of `statusOf`. Shipped plans cost the most, although the board never shows them.
- `boardData` (`src/board.ts`) also does these synchronous steps:
  - `inspect` with two git calls per repo.
  - `statusOf` for the second repo.
  - One `git show` per Building card in `progressOf`.
- `boardData` starts with `knock` on the worker endpoint, which has a 1000 ms timeout. The builder is the `queue --one` process. It runs its proof and its ship through `spawnSync` (`src/proof.ts`, `src/ship.ts`), so while it builds it cannot answer, and each board read waits the full second. These synchronous steps and the knock together explain the other 3.5 s.
- `planPanel` (`src/boardplan.ts`) runs `viewRepo` over all plans of the repo to find the state of one plan, and then a synchronous `git show`.
- In `src/boardserver.ts`, a change that comes while a refresh runs starts a second refresh next to the first, and each `GET /board` computes its own fragment.

The fix has four parts:

1. `statusOf` reads its git facts with two calls per repo, whatever the number of plans: the `selfwind/` branches and the commits of HEAD. So a shipped plan costs no git call.
2. The board and the plan panel read through async twins (`gitAsync`, `inspectAsync`, `statusOfAsync`, `viewRepoAsync`), so no git process blocks the event loop.
3. The board's knock has a 300 ms timeout and runs alongside the repo reads. When the builder is busy and gives no line, the board keeps the last line that builder gave.
4. The board server runs at most one refresh at a time and marks one more for after it. Requests for the same filter share the fragment that is already being computed.

Expected afterwards: `GET /` answers in under 100 ms at any time, and `GET /board` and `GET /plan` answer in under 500 ms with 50 plans.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- The id of this plan is `0045-bug-the-board-is-slow-priority-high`: the name of its file in `plans/` without `.md`.
- Code rules for every task:
  - Write TypeScript that Node 24 runs directly. There is no build step, no dependency and nothing to install.
  - Tests use `node:test` and `node:assert/strict`.
    - A test that builds fixtures builds them in a fresh directory under `os.tmpdir()` and removes it afterwards.
    - A fixture repo sets `user.name`, `user.email` and `core.autocrlf false` in its own git config.
    - A test file imports nothing from another test file. Use the helpers the file already has, and add new helpers at the end of the file.
  - The name of each criterion's test starts with the pattern of the criterion's `test` command, and no other test name in that file contains that pattern.
  - Some tests count synchronous child processes. They do it like this:
    - `import childProcess from 'node:child_process'`, `import { syncBuiltinESMExports } from 'node:module'` and `mock` from `node:test`.
    - `const spy = mock.method(childProcess, 'spawnSync')`, with no implementation, so the real one still runs. Then call `syncBuiltinESMExports()` so that the named imports in `src/` see the spy.
    - Read `spy.mock.callCount()` right before and right after the call under test.
    - In `finally`, call `spy.mock.restore()` and then `syncBuiltinESMExports()` again.
  - A shipped plan in a fixture is a file `plans/<id>.md` that passes the plan check, written after the repo's first commit, with three checkpoints that are all `done` and whose `commit` is the full hash of HEAD.
  - No secret-shaped literal goes in the repo, tests included. Everything is in English.
- Work rules for every task:
  - Cap every test run at 300 s.
  - Run your own test files in full before you reply. The driver runs the whole suite.
  - Never start a real session. Never run `claude`, `npm`, `selfwind queue`, `selfwind start`, `selfwind run`, `selfwind plan`, `selfwind act` or `selfwind daemon`.
  - Never run `selfwind prove` on a plan file under `plans/` of your working directory.
  - `selfwind.config.json` and `AGENTS.md` stay as they are.
  - An existing test does not change, except where a task says so. New tests go at the end of their file.
- Pinned lines. Criteria of earlier plans pin texts in files this plan owns. The test `plans record` of `test/plans-record.test.ts` checks that each one still stands in its file exactly once. This plan replaces none of them, so no older plan gets a Replaced line. Keep each of these as it is, exactly once in its file:
  - `src/status.ts`:
    - `    state = 'Needs answer';` (plan 0001).
    - `return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));` (`priority-queue-first` and `priority-queue-next`, plan 0039).
  - `src/overview.ts`:
    - `.filter((p) => p.state !== 'Shipped')` and `const builder = await knock(endpointName(home, 'worker'));` (plan 0013). `gather` keeps that knock.
  - `src/repos.ts`:
    - ``return { error: `no branch is checked out in ${root}` };`` (plan 0011).
  - `src/board.ts`, from plans 0033, 0037 and 0042:
    - `endpointName(home, 'worker')`
    - `filter((c) => c.status === 'done')`
    - `seats: seatsData(home, repos.map((r) => r.path), now) };`
    - `? 'Building' : (p.state as Lane);`
    - `let text = bugTitle(readFileSync`
    - The other pinned lines of the page, CSS and script, which this plan does not touch.
  - `src/boardserver.ts`, from plans 0033 to 0036:
    - `if (text !== undefined) push(s, text);`
    - `if (streams.size > 0) changed(); }, tickMs);`
    - `server.listen(opts.port, '127.0.0.1', () => {`
    - `send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);`
    - The text `changed();` after ten spaces, which today stands only in `guarded`. No new line of this file may hold `changed();` after ten or more spaces.
  - `src/boardplan.ts`:
    - `const listed = repos.find((r) => sameRepo(r.path, repo));` and `para.push(line.trim());` (plan 0036).
  - `src/tree.ts`:
    - Its lines pinned by plans 0001 and 0003 stay. This plan only adds a function.
- What exists, read on 2026-12-03 with main at commit 1a5defb:
  - `src/tree.ts`: `git(cwd, args)` runs `spawnSync('git', …)` with no shell, `windowsHide`, `utf8`, `maxBuffer` 256 MiB and `env: process.env`. It throws an `Error` with git's trimmed stderr, or with `git <first arg> failed`. `branchName(id)` is `selfwind/<id>`.
  - `src/status.ts`:
    - `HASH` is `/^[0-9a-f]{4,64}$/i`.
    - `inHistory(root, commit)` and `statusOne(root, id)` are private module functions. `statusOf(root)` gives a `PlanStatus` for each id in `plans/`, ordered by `bugsFirst`.
    - `statusOne` decides the state:
      - Needs answer: the questions file has errors or open questions.
      - Shipped: every checkpoint is done and its commit passes `inHistory`, which runs `merge-base --is-ancestor`.
      - Building: the branch `refs/heads/selfwind/<id>` exists.
      - Ready: everything else.
  - `src/overview.ts`: `viewRepo(repo)` runs `inspect`, then `statusOf`, and filters out Shipped. `src/repos.ts`: `inspect(dir)` runs `rev-parse --show-toplevel` and `symbolic-ref --quiet --short HEAD`.
  - `src/board.ts`:
    - `BoardData` is `{ builder, listError, repos, cards, seats? }`. `cards` is one flat list, the cards of each repo in the order of the repo list.
    - `boardData(home)` first runs `knock(endpointName(home, 'worker'))` with the default 1000 ms, then `repos.map(viewRepo)` and `cardsOf`.
    - `cardsOf(view, builder)` calls `titleOf`, `progressOf` (a synchronous `git show selfwind/<id>:plans/<id>.md`) and `markOf`. `Progress` is `{ done, total }`.
  - `src/endpoint.ts`: `knock(path, timeoutMs = 1000)` resolves `null` when nobody holds the endpoint, and `''` when the holder gave no line in time.
  - `src/boardplan.ts`: `planPanel(home, repo, id)` is synchronous. `src/cmd/daemon.ts` line 207 wraps it as `plan: async (repo, id) => planPanel(home, repo, id)` and the fragment as `fragment: async (f) => boardHtml(await boardData(home), f)`. Both keep working when `planPanel` returns a promise, so `src/cmd/daemon.ts` does not change.
  - `src/boardserver.ts`:
    - `changed()` sets one debounce timer (default 300 ms) that runs `refresh()`.
    - `refresh()` awaits `opts.fragment` once per filter for the open streams. Nothing stops a second `refresh()` while one runs.
    - `GET /board` and the first push of `GET /events` each call `opts.fragment` themselves.
    - `close()` clears the timer and the tick, closes the watchers, ends and clears the streams, and closes the server. `changed()` does nothing once `closing` is set.
  - In `test/board.test.ts`, the helpers include `git`, `makeRepo` and `planOf(done)`. `planOf` writes the commit `abc1234` for done checkpoints. The tests `board quiet` and `board seats data` call `boardData(home)` with a home made by `writeRepos`. In `test/status.test.ts`, the helpers include `makeRepo`, `writePlans`, `planText` and `planCheckpoints(specs)` with `{ done, commit }`. `test/boardplan.test.ts` calls `planPanel` synchronously in the tests `plan panel numbers`, `plan panel text` and `plan panel refuses`. `test/tree.test.ts` has the test `git returns stdout and throws git stderr on failure` and a helper `repo(fn)`. `test/repos.test.ts` has the tests `inspect`, `inspect no branch` and `inspect no repo`. `test/boardserver.test.ts` has `server routes` (a failing fragment gives 500 on `GET /board`) and `server push` (a failing fragment skips the push).

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The board reads its repos with two git calls per repo, none of them synchronous, and a busy builder costs no second","owns":["src/tree.ts","src/repos.ts","src/status.ts","src/overview.ts","src/board.ts","test/tree.test.ts","test/repos.test.ts","test/board.test.ts","test/status.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The plan panel reads through the async twins","owns":["src/boardplan.ts","test/boardplan.test.ts"],"waits":["t1"],"why":"planPanel uses viewRepoAsync from src/overview.ts and gitAsync from src/tree.ts, which t1 adds."},
  {"id":"t3","checkpoint":"c1","title":"The board server runs one refresh at a time and shares the fragment in flight","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""}
]
```

### t1

Signatures:

- `src/tree.ts`: `export function gitAsync(cwd: string, args: string[]): Promise<string>`.
  - It runs git through `execFile` from `node:child_process`, with the same options as `git` (no shell, `windowsHide`, `utf8`, the same `MAX_BUFFER`, `env: process.env`).
  - It resolves with stdout as `git` returns it. It rejects with the same `Error` text as `git`, on a non-zero exit and on a spawn error alike: git's trimmed stderr, or `git <first arg> failed` when stderr is empty.
- `src/repos.ts`: `export async function inspectAsync(dir: string): Promise<{ root: string; branch: string } | { error: string }>`.
  - It gives the same result as `inspect` for every case, through `gitAsync`.
  - Both functions build their result through one private helper, so each error text stands once in the file.
- `src/status.ts`:
  - `export interface GitFacts { branches: Set<string>; history: Set<string> }`
    - `branches`: the full ref names that `git for-each-ref --format=%(refname) refs/heads/selfwind/` prints.
    - `history`: the lower-case hashes that `git rev-list HEAD` prints.
    - When a call fails (no repo, no commit yet), its part is an empty set. Neither function throws.
  - `export function factsOf(root: string): GitFacts`. It makes the two calls with `git`.
  - `export async function factsOfAsync(root: string): Promise<GitFacts>`. It makes the same two calls with `gitAsync`, side by side.
  - The private module function `statusOne(root, id)` is renamed `statusWith(root: string, id: string, facts: GitFacts): PlanStatus`. No module function keeps the name `statusOne`. `statusWith` starts no git process.
    - Building: `facts.branches.has('refs/heads/' + branchName(id))`.
  - `inHistory(facts: GitFacts, commit: string | null): boolean`, private.
    - It is false for `null` and for a commit that fails `HASH`.
    - Let `c` be the commit in lower case. It is true when `facts.history` holds `c`.
    - Otherwise it is true when exactly one hash in `facts.history` starts with `c`, and false when none or more than one does.
    - This one rule covers every length from 4 to 64. A hash of 41 to 63 characters, or a 64-character hash in a repo of 40-character hashes, is a prefix of no hash, so it is false.
  - `export function statusOf(root: string, facts: GitFacts = factsOf(root)): PlanStatus[]`.
    - Its body first defines a local `const statusOne = (r: string, id: string): PlanStatus => statusWith(r, id, facts);`.
    - Then the pinned line `return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));` stands as it is.
  - `export async function statusOfAsync(root: string): Promise<PlanStatus[]>` is `statusOf(root, await factsOfAsync(root))`.
- `src/overview.ts`: `export async function viewRepoAsync(repo: Repo): Promise<RepoView>`.
  - It does what `viewRepo` does, with `inspectAsync` and `statusOfAsync`, and gives the same `error` texts.
  - The Shipped filter moves into one private helper that both functions use.
- `src/board.ts`:
  - `export function progressFrom(text: string): Progress | null` holds the `loadPlan` part and the pinned filter.
  - `progressOf(root, id)` stays synchronous and uses `progressFrom`.
  - `export async function progressOfAsync(root: string, id: string): Promise<Progress | null>` uses `gitAsync` and `progressFrom`, and gives `null` where `progressOf` does.
  - `cardsOf(view, builder, withProgress = true)`: when `withProgress` is false, each card has `progress: null`, and every other field is what it would be with `true`.
  - `boardData(home)`:
    - It starts the knock first, with `BOARD_KNOCK_MS = 300`, and awaits it together with `Promise.all(repos.map(viewRepoAsync))`.
    - It builds the cards with `cardsOf(v, builder, false)`, then fills `progress` for the Building cards with `progressOfAsync`, side by side. The order of repos and cards stays as today.
    - The last builder line is kept in a module `Map<string, string>` keyed by `home`, so one home never sees the line of another.
      - A knock that gives a non-empty line stores it under `home` and gives it.
      - A knock that gives `''` gives the line stored under `home`, or `''` when there is none.
      - A knock that gives `null` deletes the line stored under `home` and gives `null`.
    - The doc line `It never knocks the daemon.` stays true.

Tests:

- `test/tree.test.ts`, new test `gitAsync: returns what git returns and rejects with the same message`.
  - In a fixture repo, `await gitAsync(root, ['rev-parse', 'HEAD'])` equals `git(root, ['rev-parse', 'HEAD'])`.
  - `gitAsync(root, ['rev-parse', '--verify', 'no-such-ref'])` rejects with an `Error` whose message equals the message `git` throws for the same call.
  - `gitAsync` in a directory that does not exist rejects with an `Error` whose message equals the message `git` throws there.
  - When the helper `repo(fn)` does not await `fn`, add an async helper at the end of the file.
- `test/repos.test.ts`, new test `inspect async: gives what inspect gives in every case`. For each of these, `await inspectAsync(d)` deep-equals `inspect(d)`:
  - the root of a repo and a directory inside it (a root and a branch);
  - a repo with a detached head, where both give exactly ``{ error: `no branch is checked out in ${root}` }`` with the root that `inspect` reports;
  - a directory that is no repo, and a path that does not exist (an error each).
- `test/status.test.ts`, new test `status few git`. It uses a repo with 60 plans:
  - 50 shipped, as Read first defines.
  - 1 shipped with the 7-character prefix of HEAD as the commit of each checkpoint.
  - 5 plans with an open checkpoint and a branch `selfwind/<id>` made with `git branch`.
  - 4 with an open checkpoint and no branch.

  One `statusOf(root)` makes at most 2 `spawnSync` calls. The states are 51 Shipped, 5 Building and 4 Ready.
- `test/status.test.ts`, new test `status short hash`. It calls `statusOf(root, facts)` with facts that the test builds itself: `branches` empty and `history` three 40-character hashes, two of which share their first 4 characters and differ in the 5th. Each plan has every checkpoint done with one commit:
  - the 5-character prefix of one of the two: Shipped;
  - their shared 4-character prefix: Ready;
  - a 6-character prefix no hash starts with: Ready;
  - one full hash with one more hex character, 41 characters: Ready;
  - the third full hash in upper case: Shipped.
- `test/status.test.ts`, new test `status facts empty`. Each case is checked with `factsOf` and with `await factsOfAsync`, and both give equal sets:
  - a directory that is no repo: both sets empty, and nothing throws;
  - a fresh `git init` repo with no commit: both sets empty;
  - a repo with one commit and a branch `selfwind/x`: `branches` is exactly `refs/heads/selfwind/x`, and `history` is exactly the full hash of HEAD.
- `test/board.test.ts`, new test `board slow`.
  - Fixture: a repo with 60 plans: 50 shipped, as Read first defines (add a helper like `planOf`, but with the commit given), and 10 plans with a goal file only.
  - A home lists that repo.
  - While `await boardData(home)` runs:
    - A 5 ms `setInterval` records the longest gap between ticks, the last gap up to the end included. It must be under 250 ms.
    - The spy counts zero calls of `spawnSync`.
  - The 10 goal-only plans are cards in Ready, and no shipped plan is a card.
- `test/board.test.ts`, new test `board busy builder`. In order:
  - A worker holder made with `claim` answers `x 0001-a pid 1`, and `boardData` gives that line.
  - The holder is closed. A `net.createServer` takes the same endpoint, accepts connections and never writes. `boardData` resolves within 800 ms with `builder` still `x 0001-a pid 1`.
  - That server closes. `builder` is `null`.
  - A new silent server takes the endpoint. `builder` is `''`, because the `null` deleted the stored line.
- `test/board.test.ts`, new test `board builder home`. Two homes, A and B, each made by `writeRepos` with no repos:
  - A's worker holder answers `x 0001-a pid 1`, and `boardData(A)` gives that line.
  - A silent server holds B's worker endpoint from the start. `boardData(B)` gives `''`: no line was ever stored for B, and A's line is not used.
  - A's holder closes and a silent server takes A's endpoint. `boardData(A)` still gives `x 0001-a pid 1`.
- `test/board.test.ts`, new test `board building progress`.
  - Two repos, listed in the order R2 then R1.
  - R1 has a Building plan whose branch `selfwind/<id>` holds a commit with `plans/<id>.md` with 1 of 2 checkpoints done, and a Ready plan with a goal file only.
  - R2 has a Building plan whose branch file has 2 of 3 checkpoints done.
  - `data.repos` lists R2, then R1.
  - `data.cards` deep-equals `[...cardsOf(viewRepo(R2), data.builder), ...cardsOf(viewRepo(R1), data.builder)]`.
  - The Building cards have the progress `{ done: 2, total: 3 }` and `{ done: 1, total: 2 }`, and the Ready card has `null`.
  - `cardsOf(viewRepo(R1), null, false)` gives every card `progress: null`, and deep-equals `cardsOf(viewRepo(R1), null)` once `progress` is set to `null` on each card there.

### t2

`export async function planPanel(home: string, repo: string | null, id: string | null): Promise<PanelReply>`.

- It uses `await viewRepoAsync(listed)` in place of `viewRepo(listed)`, and `await gitAsync(root, ['show', …])` for the text on the branch.
- Every refusal, every text and the order of the parts stay as they are.
- The existing tests `plan panel numbers`, `plan panel text` and `plan panel refuses` become `async` and `await` each `planPanel` call. They change nothing else.

New test `plan panel quick`:

- A repo with 51 plans, built with a new helper at the end of the file:
  - 50 shipped plans. Each is a file `plans/<id>.md` that passes the plan check, written after the repo's first commit, with three checkpoints that are all `done` and whose `commit` is the full hash of HEAD.
  - The asked plan, Building: its branch `selfwind/<id>` holds a commit with `plans/<id>.md` with one open checkpoint, set up as the Building plan of `plan panel text` is.
- A home lists that repo.
- `await planPanel(home, root, id)` makes zero `spawnSync` calls (spy as in Read first).
- It answers 200 with the from-line `plans/<id>.md on selfwind/<id>`.

### t3

All in `startBoard`:

- **One refresh at a time.** A `running` flag and an `again` flag.
  - `refresh()` sets `running` at its start and clears it in a `finally`.
  - `changed()` while a refresh runs sets `again` and starts no timer.
  - When the refresh ends and `again` is set, it clears `again` and calls `changed()` once. That call is written so that no line holds `changed();` after ten or more spaces.
  - `close()` also clears `again`. A refresh that runs when `close()` is called finishes its fragment calls, pushes nothing (the streams are already cleared) and starts no next refresh, because `again` is clear and `changed()` does nothing once `closing` is set. `running` is cleared by the `finally` as always.
- **Shared fragments.** A private `fragmentOf(filter)` keeps a `Map<string | null, Promise<string>>` of the calls of `opts.fragment` in flight.
  - A request for a filter whose call is in flight gets that same promise. An entry is deleted when its promise settles, and only when the map still holds that same promise.
  - `changed()` clears the map, so a request after a change never gets a fragment that was started before it. The calls already started still finish for the requests that await them.
  - `GET /board`, the first push of `GET /events` and `refresh()` all use `fragmentOf`.
- A failing fragment still behaves as today: `GET /board` answers 500, and a refresh skips the push. The existing tests `server routes` and `server push` cover this and must pass unchanged.

New tests:

- `server one refresh`:
  - The fragment waits 300 ms and records the most calls that run at once.
  - Steps: open a stream and read its first push. Call `changed()` every 50 ms for one second, with `debounceMs: 50`, changing the text each time. Then wait 1500 ms.
  - Expected: at most one call ran at a time, and the last text reached the stream.
- `server shared fragment`:
  - The fragment waits 300 ms and counts its calls.
  - Two `GET /board?repo=a` at once give one call and the same body.
  - Then `GET /board?repo=a` and `GET /board?repo=b` at once give two more calls.
- `server shared stream`:
  - The fragment waits 300 ms, counts its calls, and returns the current text with the filter.
  - Two `GET /events?repo=a` streams and one `GET /board?repo=a`, all started at once, give one call. Both first pushes and the body are the same text.
  - Then, with `debounceMs: 50`, the test changes the text and calls `changed()`. 150 ms later, while the refresh's call runs, a `GET /board?repo=a` answers with the new text. The count went up by exactly one, and both streams receive the new text.
- `server change fresh`:
  - The fragment waits 300 ms, counts its calls, and returns the current text. `debounceMs` is 10000, so no refresh runs.
  - Start `GET /board?repo=a` (A). 50 ms later, change the text, call `changed()` and start `GET /board?repo=a` (B).
  - A answers with the old text, B with the new one, and the fragment ran twice.
- `server close refresh`:
  - The fragment waits 300 ms and counts its calls. `debounceMs` is 50.
  - Open a stream and read its first push. Call `changed()`. 100 ms later, while the refresh's call runs, call `changed()` again and then `await close()`.
  - Wait 600 ms. The fragment ran exactly twice in total (the first push and the one refresh), so no refresh started after `close()`.

## Checkpoints

```json
[
  {"id":"c1","title":"The board's reads leave the daemon free","delivers":"selfwind status reads each repo with two git calls. The board and the plan panel run git without blocking the daemon. The board server runs one refresh at a time and shares a fragment that is already being computed, so the page answers at once while the board data is read.","use":["node","bin/selfwind.ts","status"],"status":"done","commit":"ad008e53b9574d6c98c7184ce80cedbea58b8e06","evidence":"2026-12-03T16:49:02.472Z: 10 of 10 criteria proved. Tokens 5808685, wall clock 970 s, human touches 0. Levels: t1 sonnet/medium, t2 haiku/high, t3 haiku/low, reviewer sonnet/high."}
]
```

## How it runs

1. There is one checkpoint with three tasks. t1 and t3 run side by side, and t2 starts once t1 is done.
2. The driver builds each task, proves its criteria, has a reviewer read the diff, runs the `use` command and commits.
3. The `use` command prints the plans of this repo through the real entry point. It shows that `statusOf` with its two git calls still gives every plan its state.
4. `src/cmd/daemon.ts` does not change. Its `fragment` and `plan` wrappers already await what they get.
5. This plan names no manual action. Nothing in it needs a human.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"boardData reads a repo with 60 plans without a synchronous child process and never holds the event loop for 250 ms.","test":["node","--test","--test-name-pattern","board slow","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Read each repo with the synchronous viewRepo in boardData again.","find":"Promise.all(repos.map((r) => viewRepoAsync(r)))","replace":"Promise.resolve(repos.map((r) => viewRepo(r)))"},"status":"passed","evidence":"2026-12-03T16:47:49.344Z test 738 ms, changed run exit 1"},
  {"id":"board-busy-builder","task":"t1","claim":"A builder that gives no line in time keeps its last line on the board, and boardData does not wait a second for it.","test":["node","--test","--test-name-pattern","board busy builder","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give back the empty line of a holder that answered nothing in time instead of its last line.","find":"return lastLines.get(home) ?? '';","replace":"return '';"},"status":"passed","evidence":"2026-12-03T16:47:50.594Z test 786 ms, changed run exit 1"},
  {"id":"board-building-progress","task":"t1","claim":"boardData fills the progress of each Building card from its branch and keeps the order of the repos and their cards.","test":["node","--test","--test-name-pattern","board building progress","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Leave progress null for the Building cards in boardData instead of filling it with progressOfAsync.","find":"c.progress = await progressOfAsync(c.repo, c.id);","replace":"c.progress = null;"},"status":"passed","evidence":"2026-12-03T16:47:53.728Z test 1738 ms, changed run exit 1"},
  {"id":"status-few-git","task":"t1","claim":"statusOf of a repo with 60 plans starts at most two git processes and still tells Shipped, Building and Ready apart, a short commit hash included.","test":["node","--test","--test-name-pattern","status few git","test/status.test.ts"],"mutation":{"file":"src/status.ts","intent":"Check each done commit with its own git merge-base call again.","find":"inHistory(facts, cp.commit)","replace":"(() => { try { git(root, ['merge-base', '--is-ancestor', cp.commit as string, 'HEAD']); return true; } catch { return false; } })()"},"status":"passed","evidence":"2026-12-03T16:47:55.958Z test 513 ms, changed run exit 1"},
  {"id":"status-short-hash","task":"t1","claim":"A short commit hash counts as in the history only when exactly one hash of HEAD's history starts with it.","test":["node","--test","--test-name-pattern","status short hash","test/status.test.ts"],"mutation":{"file":"src/status.ts","intent":"Count a short hash when at least one hash in history starts with it instead of exactly one.","find":"return n === 1;","replace":"return n >= 1;"},"status":"passed","evidence":"2026-12-03T16:47:56.261Z test 159 ms, changed run exit 1"},
  {"id":"plan-panel-quick","task":"t2","claim":"planPanel of a plan in a repo with 51 plans starts no synchronous child process and shows the plan text from its branch.","test":["node","--test","--test-name-pattern","plan panel quick","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Read the plan text on the plan's branch with the synchronous git again.","find":"import { branchName, gitAsync } from './tree.ts';","replace":"import { branchName, git as gitAsync } from './tree.ts';"},"status":"passed","evidence":"2026-12-03T16:47:57.802Z test 766 ms, changed run exit 1"},
  {"id":"server-one-refresh","task":"t3","claim":"Changes during a refresh never start a second refresh beside it, and the last change still reaches the open page.","test":["node","--test","--test-name-pattern","server one refresh","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Start a refresh while one runs instead of marking one more for after it.","find":"again = true; return;","replace":"void refresh(); return;"},"status":"passed","evidence":"2026-12-03T16:48:04.584Z test 3552 ms, changed run exit 1"},
  {"id":"server-shared-fragment","task":"t3","claim":"Two board requests for the same filter at once share one fragment call, and different filters each get their own.","test":["node","--test","--test-name-pattern","server shared fragment","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Call opts.fragment for every request instead of sharing the call in flight for the same filter.","find":"if (known) return known;","replace":"if (known) return opts.fragment(filter);"},"status":"passed","evidence":"2026-12-03T16:48:05.853Z test 790 ms, changed run exit 1"},
  {"id":"server-shared-stream","task":"t3","claim":"The first push of a stream and a refresh share the fragment call in flight for their filter with the board requests.","test":["node","--test","--test-name-pattern","server shared stream","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Call opts.fragment directly for the first push of GET /events instead of fragmentOf.","find":"push(s, await fragmentOf(s.filter));","replace":"push(s, await opts.fragment(s.filter));"},"status":"passed","evidence":"2026-12-03T16:48:07.169Z test 835 ms, changed run exit 1"},
  {"id":"server-change-fresh","task":"t3","claim":"A board request after a change never gets a fragment that was started before the change.","test":["node","--test","--test-name-pattern","server change fresh","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Leave the map of fragments in flight as it is when changed() runs.","find":"inflight.clear();","replace":"void inflight.size;"},"status":"passed","evidence":"2026-12-03T16:48:08.185Z test 534 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer checks four things:

- Every pinned line named in Read first still stands exactly once in its file, and `test/plans-record.test.ts` passes.
- No path through `boardData` or `planPanel` calls `git`, `inspect`, `statusOf` without facts, `viewRepo` or `progressOf`. Only the async twins run there.
- `statusOf` keeps its signature for its callers (`queue`, `status`, `answer`, tests) and still orders the plans with `bugsFirst`.
- A board request that comes after a change never gets a fragment computed before that change, and no refresh starts after `close()`.

Hand over:

- The running daemon keeps the old code until the owner restarts it.
- After the restart, the owner repeats the measurement from the goal with curl against `http://127.0.0.1:4747/`. `GET /` should answer in under 100 ms, also while a refresh runs, and `GET /board` and `GET /plan` in under 500 ms.
- This plan leaves alone the `selfwind status --all` path (`gather`, which still uses the synchronous `viewRepo`, now with two git calls per repo) and the synchronous steps of the builder process itself.
