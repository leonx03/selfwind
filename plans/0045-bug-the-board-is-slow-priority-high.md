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
    - `statusOf(root)` gives a `PlanStatus` for each id in `plans/`, ordered by `bugsFirst`.
    - `statusOne` decides the state:
      - Needs answer: the questions file has errors or open questions.
      - Shipped: every checkpoint is done and its commit passes `inHistory`, which runs `merge-base --is-ancestor`.
      - Building: the branch `refs/heads/selfwind/<id>` exists.
      - Ready: everything else.
    - `HASH` accepts 4 to 64 hex characters.
  - `src/overview.ts`: `viewRepo(repo)` runs `inspect`, then `statusOf`, and filters out Shipped. `src/repos.ts`: `inspect(dir)` runs `rev-parse --show-toplevel` and `symbolic-ref --quiet --short HEAD`.
  - `src/board.ts`:
    - `boardData(home)` first runs `knock(endpointName(home, 'worker'))` with the default 1000 ms, then `repos.map(viewRepo)` and `cardsOf`.
    - `cardsOf(view, builder)` calls `titleOf`, `progressOf` (a synchronous `git show selfwind/<id>:plans/<id>.md`) and `markOf`.
  - `src/endpoint.ts`: `knock(path, timeoutMs = 1000)` resolves `null` when nobody holds the endpoint, and `''` when the holder gave no line in time.
  - `src/boardplan.ts`: `planPanel(home, repo, id)` is synchronous. `src/cmd/daemon.ts` line 207 wraps it as `plan: async (repo, id) => planPanel(home, repo, id)` and the fragment as `fragment: async (f) => boardHtml(await boardData(home), f)`. Both keep working when `planPanel` returns a promise, so `src/cmd/daemon.ts` does not change.
  - `src/boardserver.ts`:
    - `changed()` sets one debounce timer (default 300 ms) that runs `refresh()`.
    - `refresh()` awaits `opts.fragment` once per filter for the open streams. Nothing stops a second `refresh()` while one runs.
    - `GET /board` and the first push of `GET /events` each call `opts.fragment` themselves.
  - In `test/board.test.ts`, the helpers include `git`, `makeRepo` and `planOf(done)`. `planOf` writes the commit `abc1234` for done checkpoints. The tests `board quiet` and `board seats data` call `boardData(home)` with a home made by `writeRepos`. In `test/status.test.ts`, the helpers include `makeRepo`, `writePlans`, `planText` and `planCheckpoints(specs)` with `{ done, commit }`. `test/boardplan.test.ts` calls `planPanel` synchronously in the tests `plan panel numbers`, `plan panel text` and `plan panel refuses`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The board reads its repos with two git calls per repo, none of them synchronous, and a busy builder costs no second","owns":["src/tree.ts","src/repos.ts","src/status.ts","src/overview.ts","src/board.ts","test/board.test.ts","test/status.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The plan panel reads through the async twins","owns":["src/boardplan.ts","test/boardplan.test.ts"],"waits":["t1"],"why":"planPanel uses viewRepoAsync from src/overview.ts and gitAsync from src/tree.ts, which t1 adds."},
  {"id":"t3","checkpoint":"c1","title":"The board server runs one refresh at a time and shares the fragment in flight","owns":["src/boardserver.ts","test/boardserver.test.ts"],"waits":[],"why":""}
]
```

### t1

Signatures:

- `src/tree.ts`: `export function gitAsync(cwd: string, args: string[]): Promise<string>`.
  - It runs git through `execFile` from `node:child_process`, with the same options as `git` (no shell, `windowsHide`, `utf8`, the same `MAX_BUFFER`, `env: process.env`).
  - It rejects with the same `Error` text as `git` on a non-zero exit or a spawn error.
- `src/repos.ts`: `export async function inspectAsync(dir: string): Promise<{ root: string; branch: string } | { error: string }>`.
  - It gives the same result as `inspect` for every case, through `gitAsync`.
  - Both functions build their result through one private helper, so each error text stands once in the file.
- `src/status.ts`:
  - `export interface GitFacts { branches: Set<string>; history: Set<string> }`
    - `branches`: the full ref names that `git for-each-ref --format=%(refname) refs/heads/selfwind/` prints.
    - `history`: the lower-case hashes that `git rev-list HEAD` prints.
    - When a call fails (no repo, no commit yet), its part is an empty set.
  - `export function factsOf(root: string): GitFacts`. It makes the two calls with `git`.
  - `export async function factsOfAsync(root: string): Promise<GitFacts>`. It makes the same two calls with `gitAsync`, side by side.
  - `statusOne(root, id, facts)` starts no git process.
    - Building: `facts.branches.has('refs/heads/' + branchName(id))`.
    - `inHistory(facts, commit)` keeps the `HASH` test. A 40 or 64 character hash counts when `history` holds it in lower case. A shorter hash counts when exactly one hash in `history` starts with it in lower case.
  - `export function statusOf(root: string, facts: GitFacts = factsOf(root)): PlanStatus[]`.
    - Its body defines a local `const statusOne = (r: string, id: string): PlanStatus => …` that hands `facts` to the module function, renamed `statusWith`.
    - This keeps the pinned `return bugsFirst(…statusOne(root, id)…)` line as it is.
  - `export async function statusOfAsync(root: string): Promise<PlanStatus[]>` is `statusOf(root, await factsOfAsync(root))`.
- `src/overview.ts`: `export async function viewRepoAsync(repo: Repo): Promise<RepoView>`.
  - It does what `viewRepo` does, with `inspectAsync` and `statusOfAsync`, and gives the same `error` texts.
  - The Shipped filter moves into one private helper that both functions use.
- `src/board.ts`:
  - `export function progressFrom(text: string): Progress | null` holds the `loadPlan` part and the pinned filter.
  - `progressOf(root, id)` stays synchronous and uses `progressFrom`.
  - `export async function progressOfAsync(root: string, id: string): Promise<Progress | null>` uses `gitAsync` and `progressFrom`.
  - `cardsOf(view, builder, withProgress = true)`: when `withProgress` is false, each card has `progress: null`.
  - `boardData(home)`:
    - It starts the knock first, with `BOARD_KNOCK_MS = 300`, and awaits it together with `Promise.all(repos.map(viewRepoAsync))`.
    - It builds the cards with `cardsOf(v, builder, false)`, then fills `progress` for the Building cards with `progressOfAsync`, side by side. The order of repos and cards stays as today.
    - The last builder line, per home, is kept in a module `Map<string, string>`.
      - A knock that gives a non-empty line stores it.
      - A knock that gives `''` uses the stored line, or `''` when there is none.
      - A knock that gives `null` deletes the stored line.
    - The doc line `It never knocks the daemon.` stays true.

Tests:

- `test/board.test.ts`, new test `board slow`.
  - Fixture: a repo with 60 plans.
    - 50 shipped plans, each with three done checkpoints whose commit is the full hash of HEAD. Add a helper for this, like `planOf` but with the commit given.
    - 10 plans with a goal file only.
  - A home lists that repo.
  - While `await boardData(home)` runs:
    - A 5 ms `setInterval` records the longest gap between ticks, the last gap up to the end included. It must be under 250 ms.
    - The spy counts zero calls of `spawnSync`.
  - The 10 goal-only plans are cards in Ready, and no shipped plan is a card.
- `test/board.test.ts`, new test `board busy builder`.
  - A worker holder made with `claim` answers `x 0001-a pid 1`, and `boardData` gives that line.
  - The holder is then closed. A `net.createServer` takes the same endpoint, accepts connections and never writes.
  - `boardData` must then resolve within 800 ms with `builder` still `x 0001-a pid 1`.
  - After that server closes, `builder` is `null`.
- `test/status.test.ts`, new test `status few git`. It uses a repo with 60 plans:
  - 50 shipped, as above.
  - 1 shipped through the 7-character prefix of HEAD.
  - 5 plans with an open checkpoint and a branch `selfwind/<id>` made with `git branch`.
  - 4 with an open checkpoint and no branch.

  One `statusOf(root)` makes at most 2 `spawnSync` calls. The states are 51 Shipped, 5 Building and 4 Ready.

### t2

`export async function planPanel(home: string, repo: string | null, id: string | null): Promise<PanelReply>`.

- It uses `await viewRepoAsync(listed)` in place of `viewRepo(listed)`, and `await gitAsync(root, ['show', …])` for the text on the branch.
- Every refusal, every text and the order of the parts stay as they are.
- The existing tests `plan panel numbers`, `plan panel text` and `plan panel refuses` become `async` and `await` each `planPanel` call. They change nothing else.

New test `plan panel quick`:

- A repo with 60 plans: 50 shipped as in t1, and the asked plan, which has a plan file committed on its branch `selfwind/<id>`.
- `await planPanel(home, root, id)` makes zero `spawnSync` calls (spy as in Read first).
- It answers 200 with the from-line `plans/<id>.md on selfwind/<id>`.

### t3

All in `startBoard`:

- **One refresh at a time.** A `running` flag and an `again` flag.
  - `changed()` while a refresh runs sets `again` and starts no timer.
  - When the refresh ends and `again` is set, it clears `again` and calls `changed()` once. That call is written so that no line holds `changed();` after ten or more spaces.
  - `close()` stops this too.
- **Shared fragments.** A private `fragmentOf(filter)` keeps a `Map<string | null, Promise<string>>` of the calls of `opts.fragment` in flight.
  - A request for a filter whose call is in flight gets that same promise. An entry is deleted when its promise settles.
  - `changed()` clears the map, so a request after a change never gets a fragment that was started before it. The calls already started still finish for the requests that await them.
  - `GET /board`, the first push of `GET /events` and `refresh()` all use `fragmentOf`.
- A failing fragment still behaves as today: `GET /board` answers 500, and a refresh skips the push.

New tests:

- `server one refresh`:
  - The fragment waits 300 ms and records the most calls that run at once.
  - Steps: open a stream and read its first push. Call `changed()` every 50 ms for one second, with `debounceMs: 50`, changing the text each time. Then wait 1500 ms.
  - Expected: at most one call ran at a time, and the last text reached the stream.
- `server shared fragment`:
  - The fragment waits 300 ms and counts its calls.
  - Two `GET /board?repo=a` at once give one call and the same body.
  - Then `GET /board?repo=a` and `GET /board?repo=b` at once give two more calls.

## Checkpoints

```json
[
  {"id":"c1","title":"The board's reads leave the daemon free","delivers":"selfwind status reads each repo with two git calls. The board and the plan panel run git without blocking the daemon. The board server runs one refresh at a time and shares a fragment that is already being computed, so the page answers at once while the board data is read.","use":["node","bin/selfwind.ts","status"],"status":"open","commit":null,"evidence":null}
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
  {"id":"reproduce","task":"t1","claim":"boardData reads a repo with 60 plans without a synchronous child process and never holds the event loop for 250 ms.","test":["node","--test","--test-name-pattern","board slow","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Read each repo with the synchronous viewRepo in boardData again.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"board-busy-builder","task":"t1","claim":"A builder that gives no line in time keeps its last line on the board, and boardData does not wait a second for it.","test":["node","--test","--test-name-pattern","board busy builder","test/board.test.ts"],"mutation":{"file":"src/board.ts","intent":"Give back the empty line of a holder that answered nothing in time instead of its last line.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"status-few-git","task":"t1","claim":"statusOf of a repo with 60 plans starts at most two git processes and still tells Shipped, Building and Ready apart, a short commit hash included.","test":["node","--test","--test-name-pattern","status few git","test/status.test.ts"],"mutation":{"file":"src/status.ts","intent":"Check each done commit with its own git merge-base call again.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"plan-panel-quick","task":"t2","claim":"planPanel of a plan in a repo with 60 plans starts no synchronous child process and shows the plan text from its branch.","test":["node","--test","--test-name-pattern","plan panel quick","test/boardplan.test.ts"],"mutation":{"file":"src/boardplan.ts","intent":"Read the plan text on the plan's branch with the synchronous git again.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"server-one-refresh","task":"t3","claim":"Changes during a refresh never start a second refresh beside it, and the last change still reaches the open page.","test":["node","--test","--test-name-pattern","server one refresh","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Start a refresh while one runs instead of marking one more for after it.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"server-shared-fragment","task":"t3","claim":"Two board requests for the same filter at once share one fragment call, and different filters each get their own.","test":["node","--test","--test-name-pattern","server shared fragment","test/boardserver.test.ts"],"mutation":{"file":"src/boardserver.ts","intent":"Call opts.fragment for every request instead of sharing the call in flight for the same filter.","find":"","replace":""},"status":"failed","evidence":null}
]
```

## Review and hand over

The reviewer checks four things:

- Every pinned line named in Read first still stands exactly once in its file, and `test/plans-record.test.ts` passes.
- No path through `boardData` or `planPanel` calls `git`, `inspect`, `statusOf` without facts, `viewRepo` or `progressOf`. Only the async twins run there.
- `statusOf` keeps its signature for its callers (`queue`, `status`, `answer`, tests) and still orders the plans with `bugsFirst`.
- A board request that comes after a change never gets a fragment computed before that change.

Hand over:

- The running daemon keeps the old code until the owner restarts it.
- After the restart, the owner repeats the measurement from the goal with curl against `http://127.0.0.1:4747/`. `GET /` should answer in under 100 ms, also while a refresh runs, and `GET /board` and `GET /plan` in under 500 ms.
- This plan leaves alone the `selfwind status --all` path (`gather`, which still uses the synchronous `viewRepo`, now with two git calls per repo) and the synchronous steps of the builder process itself.
