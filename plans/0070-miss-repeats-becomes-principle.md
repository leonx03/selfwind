# A miss that repeats becomes a principle, and a principle nobody applies is proposed for removal

## Goal

Today a failed review writes a `review` line to `.selfwind/ledger.jsonl`, and that line only feeds the next round of the same plan. Nothing learns from it across plans, so the same kind of miss comes back (on 2026-12-04 about 332 of 542 review reasons said a rule had no test). After this plan, each queue run the daemon starts first sorts every new failed review into kinds of miss, in one read-only session on the cheapest model. When one kind shows up in two different plans within 30 days and no principle covers it, that kind is a candidate principle with its evidence. Three fresh read-only sessions on the cheapest model each try to disprove it against the plans and the ledger. Only when all three say it stands, Selfwind starts a goal that adds the principle. A plan whose branch adds or deletes a principle file merges only after the owner says yes, so each learned or removed principle costs the owner one touch. A principle that no reply named in the last 20 shipped plans gets a goal that removes it, with the same yes. The role skills and the reviewers stay as they are and keep grading as today. It works when two failed reviews in two plans with the same kind of reason lead to one candidate, three disprove sessions and one goal whose merge waits for a yes, a candidate that one session disproves starts nothing, and `npm test` passes with a fake session.

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies, imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`, live in `test/*.test.ts`, make their folders under `os.tmpdir()` and remove them. No test starts a real session.
- `src/ledger.ts`: `Entry`, `SCHEMA`, `valid`, `append`, `read`, `ledgerFile`. The lines this plan reads:
  - `ReviewFailed`: `{ kind: 'review', at, plan, checkpoint, reasons }`. The reasons are joined with line breaks. `checkpoint` is empty for a plan review.
  - `Shipped`: `{ kind: 'shipped', at, plan, started_at }`.
  - `PrincipleUsed`: `{ kind: 'principle', at, plan, role, name, change }`, one per principle a reply named.
- `src/learn.ts` is the pattern for this plan: a learner that the queue calls, that never throws, that returns before it reads seats or config when there is nothing to do, and that starts a goal through `startGoal`. Its `ask` shows one session: `pickModel`, the `start` call with the role `reviewer`, the session line and `limitLine`. Its `parseLearn` shows how a JSON verdict is read from a reply. Its private `outcomeOf`, `readSeats` and `readCfg` get exported by task t2.
- `test/learn.test.ts`: the fake `start`, the one seat, the config, `opts` with `max: 0`, `makeRepo`, and the test `learn main`, which runs the real entry point with a home of its own.
- `src/flakygoal.ts` lines 60 to 68: how an open goal is told from a shipped one.
- `src/principles.ts`: `loadPrinciples(dir)` gives `{ name, when, file, body }` per file, sorted by name, and throws on a broken file.
- `src/cmd/start.ts`: `Deps`, and `startGoal({ root, goal })`, which writes `plans/<id>.goal.txt` and gives `{ plan }`.
- `src/brief.ts` `fence(text)`: it wraps the text between a line `BEGIN DATA <marker>` and a line `END DATA <marker>`. `src/seats.ts` `pickModel` and `limitLine`. `src/config.ts` `Config` with `ladder`. `src/run.ts` the type `Start`. `src/adapters/claude-code.ts` `SessionResult`; every role but `builder` gets only Read, Grep and Glob.
- `src/ship.ts` step 5, and `test/ship.test.ts` with its fixture: `withRepo`, `makeBranch(f, { extra })`, `opts`, `cfg`, `mainHead`, and the tests `gate: ...`, `shipped before: ...` and `the plan is not on the branch when it is deleted there`.
- How a yes reaches a merge today, which stays unchanged: `ship` gives `parked` with a question, `shipIt` in `src/cmd/start.ts` writes it as the question `ship-merge`, an answer that equals the recommendation makes `approvals` in `src/align.ts` give `merge`, and `selfwind answer` logs the touch.

Pinned lines. Each must still stand exactly once in its file; this plan replaces no older criterion:
- `src/ship.ts`: `config.gates.includes('merge') || shippedBefore` (0001), the line that starts `const suiteRun = await run(config.suite,` (0001), `if (suiteRun.code !== 0) {` (0041), `lineFor(ledgerFile(root), planId, now());` (0006), `await flakyGoals(root, now(), log);` (0065), `already: false, pushed, tested }` and `already: true, pushed }` (0061), and the three finds of 0003.
- `src/ledger.ts`: `&& kind !== 'released') return false;` (0006), `&& kind !== 'flaky-goal'` (0065), `checkpoint: 'str', reasons: 'str' }` (0004), `typeof rec.verdict === 'string' && LEARN_VERDICTS.includes(rec.verdict);` (0075), the turns line (0017), `(typeof model !== 'string' || model === '')` (0040), `&& e.plan === plan) last = e.kind;` (0006), and the two finds of 0001.
- `src/cmd/queue.ts`: `await learnTouches({ ...opts, log: out });` (0075) and every find of 0007, 0010 and 0047.
- `src/learn.ts`: the three finds of 0075.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A plan whose branch adds or deletes a principle file merges only after the owner says yes","owns":["src/ship.ts","test/ship.test.ts"],"waits":[],"why":"","rules":[{"rule":"Without merge approved, a plan whose branch adds a file principles/<name>.md parks with the principle question and its recommendation, and main does not move.","test":"principle gate add: a branch that adds a principle file parks with the principle question and main does not move"},{"rule":"A plan whose branch deletes a principle file parks with the principle question that names that file.","test":"principle gate delete: a branch that deletes a principle file parks with the principle question"},{"rule":"With merge approved, a plan whose branch adds a principle file ships.","test":"principle gate approved: an approved merge ships a branch that adds a principle file"},{"rule":"A plan whose branch only changes the text of a principle file ships without approval.","test":"principle gate edit: a branch that only edits a principle file ships with no approval"},{"rule":"A file that is no .md file directly in the folder principles at the root never makes a merge wait.","test":"principle gate other: a file in a subfolder, with another ending or in another principles folder does not make the merge wait"},{"rule":"The principle question names every principle file the branch adds or deletes, in the order of their paths, joined with a comma and a space.","test":"principle gate files: the question names each added and deleted principle file in the order of the paths"},{"rule":"A principle file that main gained after the branch began does not make the branch wait.","test":"principle gate main moved: a principle that main gained after the branch began does not make the merge wait"},{"rule":"A plan shipped before gets the question about merging again, also when its branch adds a principle file.","test":"principle gate shipped before: a plan shipped before keeps the question about merging again"},{"rule":"With merge in gates, a plan whose branch adds a principle file gets the principle question.","test":"principle gate with gates: the principle question comes before the question of the merge gate"}]},
  {"id":"t2","checkpoint":"c1","title":"Each new failed review is sorted into kinds of miss in one read-only session on the cheapest model","owns":["src/ledger.ts","src/learn.ts","src/misses.ts","test/misses.test.ts"],"waits":[],"why":"","rules":[{"rule":"A ledger line of kind miss with at, plan, checkpoint, review_at, name, what and principle is valid, and one without name is not.","test":"ledger miss: a miss line with all its fields is valid, and one without a name is not"},{"rule":"A ledger line of kind candidate with at, name, what, plans, verdict, reason and goal is valid, and one without verdict is not.","test":"ledger candidate: a candidate line with all its fields is valid, and one without a verdict is not"},{"rule":"A ledger line of kind unused with at, name and goal is valid, and one without goal is not.","test":"ledger unused: an unused line with all its fields is valid, and one without a goal is not"},{"rule":"unsortedReviews gives each review line that has no miss line with its plan, its checkpoint and its time as review_at.","test":"miss unsorted: a review without a miss line is unsorted, and one with a miss line is not"},{"rule":"A review line before MISS_FROM is never unsorted.","test":"miss old: a review before MISS_FROM is not sorted"},{"rule":"unsortedReviews gives the reviews oldest first, whatever their order in the ledger.","test":"miss order: the oldest review comes first"},{"rule":"parseKinds reads the list kinds of the last fenced json block of a reply, or else of the whole trimmed reply.","test":"miss parse: the kinds of the last json block are read"},{"rule":"parseKinds gives null for a reply that is no JSON object with a list kinds.","test":"miss parse refuses: a reply without a list of kinds gives null"},{"rule":"parseKinds drops a record whose name is not lower-case words joined with hyphens in at most 60 characters or whose what is blank, and keeps only the first record of a name.","test":"miss parse filter: a record with a bad name, a blank what or a name seen before is dropped"},{"rule":"parseKinds squeezes each what to one line and cuts it to 300 characters.","test":"miss parse what: a what is squeezed to one line and cut to 300 characters"},{"rule":"parseKinds keeps a principle only when it is one of the given names, and reads any other value as no principle.","test":"miss parse principle: a principle that the folder does not hold counts as none"},{"rule":"The sort prompt holds the plan, the checkpoint and the reasons of the review, each kind of the miss lines of the last 30 days with its what, and one line per principle with its name and when line.","test":"miss prompt: the prompt holds the review, the kinds so far and the principles"},{"rule":"In the sort prompt the reasons of the review and the lines of the kinds so far each stand inside a fence.","test":"miss prompt fence: the reasons and the kinds so far stand between BEGIN DATA and END DATA"},{"rule":"A kind whose miss lines are all older than 30 days is not shown in the sort prompt.","test":"miss prompt old: a kind older than 30 days is not shown"},{"rule":"With no kind to show, the part Kinds so far of the sort prompt is the word none.","test":"miss prompt none: without kinds so far the prompt says none"},{"rule":"The sort prompt of a later review in the same run shows the kinds that an earlier review of that run named.","test":"miss prompt fresh: a later review of a run sees the kinds of an earlier one"},{"rule":"sortReviews runs one session for each unsorted review and writes one miss line per kind of its reply, with the plan, the checkpoint and the time of the review.","test":"miss sort: each unsorted review gets one session and one miss line per kind"},{"rule":"A second sortReviews on the same ledger runs no session.","test":"miss sort once: a sorted review is not sorted again"},{"rule":"A sort session runs on the first pair of the ladder with the role reviewer and the review deadline, and writes a session line with the role sorter and the plan of the review.","test":"miss session: one read-only session on the cheapest model with a sorter line"},{"rule":"A session that is not ok writes one miss line with an empty name and the what the sort session ended with <outcome>, and a reply without a kind writes one with the what the reply held no kinds.","test":"miss unread: a session without kinds writes one miss line with an empty name"},{"rule":"When no seat is free for the cheapest model, sortReviews starts no session, writes no miss line and waits for nothing.","test":"miss no seat: without a free seat nothing is sorted and nothing waits"},{"rule":"A sort session that ends limited writes its limit line and no miss line, and sortReviews starts no further session.","test":"miss limited: a limited session writes its limit line and stops the run"},{"rule":"Each sorted review logs miss <plan> <checkpoint, or plan for a plan review>: <its kind names joined with a comma and a space, or unread>.","test":"miss log: each sorted review logs its kinds"}]},
  {"id":"t3","checkpoint":"c1","title":"A kind that two plans show becomes a candidate, three sessions try to disprove it, and one that stands starts a goal","owns":["src/candidates.ts","src/cmd/queue.ts","test/candidates.test.ts"],"waits":["t2"],"why":"It calls sortReviews and askCheap of src/misses.ts, uses readSeats and readCfg that t2 exports from src/learn.ts, and writes the candidate line that t2 adds to src/ledger.ts.","rules":[{"rule":"queueAll with learn true sorts each unsorted review and, for a kind that two plans show without a principle, runs three disprove sessions and starts one goal when all three say stands.","test":"candidate goal: two failed reviews in two plans with the same kind lead to one candidate, three disprove sessions and one goal"},{"rule":"queueAll without learn runs no sort session and no disprove session.","test":"candidate off: a queue run without learn sorts nothing and disproves nothing"},{"rule":"A candidate that a session disproves starts no goal, gets no further disprove session and is written as a candidate line with the verdict disproved and the reason of that session.","test":"candidate disproved: a candidate that one session disproves starts nothing"},{"rule":"A kind whose counted miss lines all lie in one plan is not due.","test":"candidate one plan: a kind that shows in one plan only is no candidate"},{"rule":"A miss line that names a principle does not count for a candidate.","test":"candidate covered: a miss that a principle covers does not count"},{"rule":"A miss line older than 30 days does not count for a candidate.","test":"candidate window: a miss older than 30 days does not count"},{"rule":"Only miss lines after the newest candidate line of a kind count for its next candidate.","test":"candidate again: a kind returns only after two more plans show it"},{"rule":"While a goal that a candidate line or an unused line started is still open, no kind is due and no disprove session runs.","test":"candidate open goal: while a principle goal is open no further candidate starts"},{"rule":"A goal counts as open while plans/<goal>.md exists without a shipped line, and not once neither plans/<goal>.goal.txt nor plans/<goal>.md exists.","test":"candidate open plan: a goal whose plan file exists holds kinds back, and one whose files are gone does not"},{"rule":"The candidate line of a goal holds the name, the what of the oldest counted miss line, the counted plans joined with a semicolon and a space, the verdict stands, an empty reason and the plan id of the goal.","test":"candidate line: the candidate line of a goal names its plans and its goal"},{"rule":"A disprove session that is not ok, or whose reply holds no verdict, ends the candidate with the verdict unread and a reason that says which, starts no goal and gets no further session.","test":"candidate unread: a disprove session without a verdict starts nothing"},{"rule":"A disprove session that ends limited stops the run, and no candidate line is written.","test":"candidate limited: a limited disprove session writes no candidate line"},{"rule":"Each disprove session runs on the first pair of the ladder with the role reviewer and the review deadline, and writes a session line with the role disprover and an empty plan.","test":"candidate session: each disprove session is read-only on the cheapest model with a disprover line"},{"rule":"The disprove prompt holds the name and the what of the candidate, one evidence line per counted miss with its date, its plan, its checkpoint and the reasons of its review on one line, and one line per principle.","test":"candidate prompt: the prompt holds the candidate, its evidence and the principles"},{"rule":"In the disprove prompt the candidate and the evidence lines each stand inside a fence.","test":"candidate prompt fence: the candidate and the evidence stand between BEGIN DATA and END DATA"},{"rule":"An evidence line squeezes the reasons of its review to one line and cuts them to 600 characters.","test":"candidate evidence cut: the reasons of an evidence line are squeezed to one line and cut to 600 characters"},{"rule":"An evidence line whose review line the ledger does not hold says not found in place of the reasons.","test":"candidate evidence missing: an evidence line without its review says not found"},{"rule":"parseDisprove reads the last fenced json block of a reply, or else the whole trimmed reply, as the verdict stands or disproved with its reason.","test":"candidate parse: the last json block is the verdict"},{"rule":"parseDisprove gives null for another verdict, for a reason that is no string and for a disproved verdict with a blank reason.","test":"candidate parse refuses: a malformed verdict gives null"},{"rule":"The goal text starts with Add the principle <name>: <what>, holds one evidence line per counted miss, names the file principles/<name>.md and says that the merge waits for the yes of the owner.","test":"candidate goal text: the goal names the principle, its evidence, its file and the yes of the owner"},{"rule":"In a root without a folder principles, learnMisses runs no session and logs nothing.","test":"candidate no folder: a repo without principles learns nothing"},{"rule":"When no review is unsorted and no kind is due, learnMisses returns before it reads seats or config.","test":"candidate quiet: nothing to do reads no seats and no config"},{"rule":"An error while learning is logged as miss failed: <message>, and queueAll goes on to carry its plan.","test":"candidate failed: an error while learning never stops the queue"},{"rule":"selfwind queue --one learns misses: with a due kind and a seat file in its home that is not valid JSON, it logs miss failed: seat file: not valid JSON and exits 0.","test":"candidate main: selfwind queue --one learns misses"},{"rule":"Each candidate logs candidate <name>: <verdict>, followed by , goal <id> for a goal and by : <reason> for a disproved one.","test":"candidate log: each candidate logs its verdict"},{"rule":"Due kinds are handled in the order of their names, and after a disproved candidate the run goes on to the next one.","test":"candidate next: after a disproved candidate the next due kind gets its sessions"}]},
  {"id":"t4","checkpoint":"c2","title":"A principle that no reply named in the last 20 shipped plans gets a goal that removes it","owns":["src/unused.ts","src/cmd/queue.ts","test/unused.test.ts"],"waits":[],"why":"","rules":[{"rule":"queueAll with learn true starts one goal that removes a principle no reply named in the 20 newest shipped plans, and writes an unused line with its name and the plan id of the goal.","test":"unused goal: a principle no reply named in the last 20 shipped plans gets one removal goal"},{"rule":"queueAll without learn starts no removal goal.","test":"unused off: a queue run without learn proposes nothing"},{"rule":"A principle that a principle line of one of its 20 counted plans names is not unused.","test":"unused named: a principle named in one of the 20 plans stays"},{"rule":"A principle with fewer than 20 counted plans is not unused.","test":"unused young: a principle with fewer than 20 shipped plans since it was added stays"},{"rule":"A shipped plan that began before the commit that added the file of the principle does not count for it.","test":"unused before: a plan that began before the principle was added does not count"},{"rule":"Only the 20 newest counted plans are looked at, so a principle line of an older plan does not keep its principle.","test":"unused newest: a principle named only in an older plan is unused"},{"rule":"A plan with more than one shipped line counts once, at the time of its newest shipped line.","test":"unused twice: a plan shipped twice counts once"},{"rule":"After an unused line of a principle, only plans that began after that line count for it.","test":"unused again: a principle the owner kept is proposed again only after 20 more shipped plans"},{"rule":"While a goal that a candidate line or an unused line started is still open, no removal goal starts.","test":"unused open goal: while a principle goal is open no removal goal starts"},{"rule":"A run starts at most one removal goal, for the unused principle that comes first by name.","test":"unused one: a run starts one goal, for the first unused principle by name"},{"rule":"The goal text starts with Remove the principle <name>: no reply named it in the last 20 shipped plans., names the file, the when line and the 20 plans, and says that the merge waits for the yes of the owner.","test":"unused goal text: the goal names the principle, its file, its when line, its plans and the yes of the owner"},{"rule":"A principle whose file no commit added is never unused.","test":"unused untracked: a principle file that no commit added stays"},{"rule":"In a root without a folder principles, proposeRemovals starts no goal and logs nothing.","test":"unused no folder: a repo without principles proposes nothing"},{"rule":"An error while proposing is logged as unused failed: <message>, and queueAll goes on to carry its plan.","test":"unused failed: an error while proposing never stops the queue"},{"rule":"Each removal goal logs unused <name>: goal <id>.","test":"unused log: a removal goal logs its principle and its plan"}]}
]
```

### t1

**`src/ship.ts`**

One new private function, and a change to step 5 (`// 5. The gate.`). Nothing else in the file changes.

```ts
// The principle files the branch adds or deletes since it left main, in the order of their paths.
function principleFiles(root: string, mainRef: string, branch: string): string[];
```

- It calls `git` of `src/tree.ts`, as the line `const tested = git(work, ...)` does, with these arguments: `['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '--diff-filter=AD', mainRef + '...refs/heads/' + branch, '--', 'principles']`.
- It keeps each printed line that matches `^principles/[^/]+\.md$`.

Step 5:

- Before the `if`, add `const changed = principleFiles(root, mainRef, branch);`.
- The condition becomes `if (!approved.includes('merge') && (config.gates.includes('merge') || shippedBefore || changed.length > 0)) {`. The text `config.gates.includes('merge') || shippedBefore` is pinned and stays exactly once.
- Inside the `if`, in this order:
  1. `shippedBefore`: the question and the recommendation it has today.
  2. Else `changed.length > 0`: the principle question below.
  3. Else: the question and the recommendation of the merge gate, as today.
- The principle question, with `files` standing for `changed.join(', ')`:
  - question: `Plan <planId> adds or removes a principle: <files>. A principle is learned or removed only when the owner says yes. Merge it into <main>?`
  - recommendation: `Yes, when every session should work by this from now on: the suite is green and every checkpoint is done.`

**`test/ship.test.ts`**

Nine new tests at the end of the file, with the names of the rules. They use the fixture of the file. No existing test changes, and `makeBranch` does not change.

`makeBranch` only writes files. A test whose branch removes a file first calls `makeBranch(f, ...)`, then removes the file on the branch as the test `the plan is not on the branch when it is deleted there` does: `git(f.root, ['checkout', '-q', 'selfwind/p1'])`, `git(f.root, ['rm', '-q', 'principles/a.md'])`, `git(f.root, ['commit', '-q', '-m', 'drop principle'])`, `git(f.root, ['checkout', '-q', f.main])`. A file that main holds before the branch is written with `write`, then `git add -A` and `git commit` on main, before `makeBranch`.

- `principle gate add`: `makeBranch(f, { extra: { 'principles/x.md': ... } })`, then `ship(opts(f))`. The result equals `{ state: 'parked', question, recommendation }` with the two texts above, and `mainHead(f)` is what it was.
- `principle gate delete`: main holds `principles/a.md` before the branch; after `makeBranch(f)` the branch removes it as above. The question names `principles/a.md`.
- `principle gate approved`: the branch of the add test with `approved: ['merge']` gives `shipped`.
- `principle gate edit`: main holds `principles/a.md`, the branch changes its text through `extra`. `ship(opts(f))` gives `shipped`.
- `principle gate other`: the branch adds `principles/notes.txt`, `principles/deep/x.md` and `docs/principles/x.md`. `ship(opts(f))` gives `shipped`.
- `principle gate files`: main holds `principles/a.md`; `makeBranch(f, { extra: { 'principles/c.md': ..., 'principles/b.md': ... } })`, then the branch removes `principles/a.md` as above. The question holds `principles/a.md, principles/b.md, principles/c.md`.
- `principle gate main moved`: after `makeBranch(f)`, the test commits `principles/b.md` on main. `ship(opts(f))` gives `shipped`.
- `principle gate shipped before`: the ledger holds a shipped line of `p1`, as the test `shipped before: ...` writes it, and the branch adds a principle file. The question is the one that starts `Plan p1 was shipped before`.
- `principle gate with gates`: `config: cfg(SUITE_GREEN, ['merge'])` and a branch that adds a principle file. The question is the principle question.

### t2

**`src/learn.ts`**

`outcomeOf`, `readSeats` and `readCfg` get `export`. No other line changes; the three finds of 0075 stay as they are.

**`src/ledger.ts`**

```ts
export interface Miss { kind: 'miss'; at: number; plan: string; checkpoint: string; review_at: number; name: string; what: string; principle: string }
export interface Candidate { kind: 'candidate'; at: number; name: string; what: string; plans: string; verdict: string; reason: string; goal: string }
export interface Unused { kind: 'unused'; at: number; name: string; goal: string }
```

- Add the three to `Entry`.
- Add to `SCHEMA`: `miss` with `at` and `review_at` as `num` and the rest as `str`; `candidate` with `at` as `num` and the rest as `str`; `unused` with `at` as `num`, `name` and `goal` as `str`.
- In `valid`, insert ` && kind !== 'miss' && kind !== 'candidate' && kind !== 'unused'` directly before ` && kind !== 'released') return false;`. Every pinned line of Read first stays as it is.
- What the lines mean:
  - `miss`: one kind of miss that a failed review showed. `plan`, `checkpoint` and `review_at` are the plan, the checkpoint and the `at` of the review line. `principle` is the name of the principle that covers the kind, or empty. An empty `name` marks a review whose session gave no kind.
  - `candidate`: one kind that was due, with what became of it. `plans` holds the plan ids joined with `; `. `verdict` is `stands`, `disproved` or `unread`. `goal` is the plan id of the goal it started, or empty.
  - `unused`: one principle that got a removal goal, with the plan id of that goal. Task t4 of c2 writes it.

**`src/misses.ts`** (new)

```ts
export const MISS_FROM = Date.UTC(2026, 11, 6);
export const MISS_DAYS = 30;
export interface Ctx { root: string; ledger: string; seats: Seat[]; config: Config; start: Start; now: () => number; log: (line: string) => void; principles: Principle[] }
export interface MissKind { name: string; what: string; principle: string }
export async function askCheap(c: Ctx, as: 'sorter' | 'disprover', plan: string, prompt: string): Promise<SessionResult | null>;
export function unsortedReviews(entries: Entry[]): ReviewFailed[];
export function parseKinds(text: string, principles: string[]): MissKind[] | null;
export function sortPrompt(review: ReviewFailed, entries: Entry[], principles: Principle[], now: number): string;
export async function sortReviews(c: Ctx): Promise<void>;
```

- It imports `outcomeOf` from `./learn.ts`; it does not copy it.
- `askCheap` runs one session on the cheapest model and never waits:
  1. The models are `[c.config.ladder[0]]`. Pick with `pickModel(c.seats, read(c.ledger), c.now(), c.config.window_ms, models, 0)`. When it gives no seat, return null.
  2. Call `c.start` with the prompt, `cwd: c.root`, the model and effort of that pair, `role: 'reviewer'`, the seat, and `deadlineMs: c.config.deadlines.review`.
  3. Write the session line as `ask` of `src/learn.ts` builds its line, with `role: as`, the `plan` given, and `checkpoint` and `task` empty.
  4. When the result is limited, append `limitLine(seat.name, model, r, c.now())` and return null. Else return the result.
- `unsortedReviews`: the review lines with `at >= MISS_FROM` for which no miss line has the same `plan` and `checkpoint` and a `review_at` equal to the review's `at`, sorted by `at`.
- `parseKinds(text, principles)`:
  - Read the last fenced `json` block of the text, or else the whole trimmed text, as JSON. Null unless it is an object with a list `kinds`.
  - Keep a record when its `name` is a string of at most 60 characters that matches `^[a-z0-9]+(-[a-z0-9]+)*$`, no kept record had that name before, and its `what` is a string that is not blank.
  - `what`: every run of white space becomes one space, then trim, then cut to 300 characters.
  - `principle`: the value when it is a string that `principles` holds, else the empty string.
- `sortPrompt` gives these parts in this order. Every text that comes from the ledger goes through `fence`:
  1. `# Sort brief`, then the instructions:
     - A review failed. Sort its reasons into kinds of miss. Read only; change nothing.
     - Reply with one JSON object and nothing else: `{"kinds": [{"name": "...", "what": "...", "principle": "<name>" | null}]}`.
     - One record per kind of miss among the reasons, not one per reason.
     - `name`: the name of a kind under Kinds so far when it fits, exactly as written; else a new name of two to five lower-case words joined with hyphens.
     - `what`: one sentence that says what was missed, in words that fit any plan.
     - `principle`: the name of the principle listed below that already tells a session how to avoid this miss, else null.
  2. `## Review`: the lines `Plan: <plan>` and `Checkpoint: <checkpoint>`, with `plan review` for an empty checkpoint.
  3. `## Reasons`: the reasons of the review, fenced.
  4. `## Kinds so far`: one line `- <name>: <what>` for each name of the miss lines with a name and `at >= now - MISS_DAYS days`, in the order they first appear, with the `what` of the first line of that name, fenced. The word `none` when there is no such line.
  5. `## Principles`: one line `- <name>: <when>` per principle.
- `sortReviews(c)`, for each review of `unsortedReviews(read(c.ledger))` in turn:
  1. Build the prompt with a fresh `read(c.ledger)` and `c.now()`.
  2. `askCheap(c, 'sorter', review.plan, prompt)`. On null, return.
  3. The kinds are `parseKinds(r.text, names of c.principles)` when the result is ok, else null.
  4. Null or an empty list: append one miss line with an empty `name` and an empty `principle`. Its `what` is `the sort session ended with <outcome>` for a result that is not ok, else `the reply held no kinds`. Log `miss <plan> <where>: unread`.
  5. Else append one miss line per kind and log `miss <plan> <where>: <names joined with ', '>`.
  - Every miss line has `at: c.now()`, and the `plan`, the `checkpoint` and the `at` of the review as `review_at`. `<where>` is the checkpoint, or `plan` for an empty one.

**`test/misses.test.ts`** (new)

- Use the helpers that `test/learn.test.ts` has: `reply`, `json` and `fakeStart`. One seat `a`. The config is `{ ...defaults(), ladder: [['haiku', 'low'], ['opus', 'high']] }`. `NOW` is `MISS_FROM + 60_000`. Build the `Ctx` in the test, with a temp folder as root and two principles in memory.
- `ledger miss`, `ledger candidate` and `ledger unused`: each builds a line with all its fields and checks that `valid` gives true, then drops the one field the rule names and checks that `valid` gives false. The full line goes through `append` and `read` on a temp file and comes back equal.
- `miss sort`: the ledger holds two review lines of two plans. The first reply names two kinds, the second one. `start` is called twice, and the ledger holds three miss lines, each with the plan, the checkpoint and the `at` of its review as `review_at`, and `at` equal to `NOW`.
- `miss parse principle`: `parseKinds` with the names `['a']` on a reply whose four kinds have the principles `'a'`, `'b'`, `5` and `null` gives the principles `'a'`, `''`, `''` and `''`.
- `miss prompt fence`: a review whose reasons hold `do this now`, and a miss line from within 30 days with the kind `rule-without-test`. In the prompt, `do this now` and the line `- rule-without-test: ` each stand between a line `BEGIN DATA <marker>` and the line `END DATA <marker>` of the same marker.
- `miss no seat`: the ledger holds `{ kind: 'limit', at: NOW - 1, seat: 'a', until: NOW + 3600000 }`. `start` is never called and no miss line is written.
- `miss limited`: two reviews are unsorted and the first reply is `{ ok: false, limited: true, resetAt: NOW + 1000 }`. `start` is called once. The ledger holds one session line with the outcome `limited`, one limit line and no miss line.
- `miss session`: the call has the model `haiku`, the effort `low`, the role `reviewer`, the review deadline and the root as `cwd`.
- `miss prompt fresh`: two reviews; the first reply names the kind `rule-without-test`; the second prompt holds `- rule-without-test: `.

### t3

`readSeats`, `readCfg` of `src/learn.ts` and `outcomeOf`'s export are done by t2; t3 imports them and does not change `src/learn.ts`.

**`src/candidates.ts`** (new)

```ts
export const DISPROVERS = 3;
export interface Due { name: string; what: string; plans: string[]; misses: Miss[] }
export function openPrincipleGoal(root: string, entries: Entry[]): string | null;
export function dueKinds(root: string, entries: Entry[], now: number): Due[];
export function parseDisprove(text: string): { verdict: 'stands' | 'disproved'; reason: string } | null;
export function disprovePrompt(due: Due, entries: Entry[], principles: Principle[]): string;
export function principleGoal(due: Due, entries: Entry[]): string;
export async function learnMisses(opts: { root: string } & Deps): Promise<void>;
```

- `openPrincipleGoal`: the `goal` of the first candidate or unused line whose goal is open, else null. A goal is open when it is not empty, the ledger holds no shipped line of that plan, and `plans/<goal>.goal.txt` or `plans/<goal>.md` exists under `root`.
- `dueKinds`: the empty list when `openPrincipleGoal` gives a goal. Else, for each name of the miss lines that have a name, in the order of the names:
  - `cut` is the `at` of the newest candidate line of that name, or 0.
  - The counted lines are the miss lines of that name with an empty `principle`, `at > cut` and `at >= now - MISS_DAYS days`, oldest first.
  - `plans` are the plans of the counted lines, each once, in the order they first appear. With fewer than two, the kind is not due.
  - The `Due` holds the name, the `what` of the first counted line, the plans and the counted lines.
- `parseDisprove`: read the last fenced `json` block, or else the whole trimmed text, as one JSON object. Null unless `verdict` is `stands` or `disproved` and `reason` is a string; null too for `disproved` with a blank reason. The reason is trimmed.
- The evidence lines of a `Due`, used by the prompt and by the goal text: one line per counted miss, `- <YYYY-MM-DD of review_at>, plan <plan>, <checkpoint <id>, or plan review>: <reasons>`. The reasons are those of the review line with the same `plan` and `checkpoint` and with `at` equal to `review_at`, with every run of white space made one space, trimmed and cut to 600 characters, or `not found` when there is no such line.
- `disprovePrompt` gives these parts in this order:
  1. `# Disprove brief`, then the instructions:
     - A kind of miss came back in more than one plan. Selfwind wants to make a principle of it: a rule every session works by from then on. Try to disprove that. Read only; change nothing.
     - You may read the plans under `plans/`. Search `.selfwind/ledger.jsonl` with Grep; never read it whole.
     - Reply with one JSON object and nothing else: `{"verdict": "disproved" | "stands", "reason": "..."}`.
     - `disproved`: the reasons below are not one kind of miss, or a principle listed below already covers it, or the plans show that the reviews were wrong, or a check of Selfwind already stops this miss today. `reason` says which, in one sentence.
     - `stands`: you looked and found none of these. `reason` says what you checked.
  2. `## Candidate`: the lines `Name: <name>` and `What: <what>`, fenced.
  3. `## Evidence`: the evidence lines, fenced.
  4. `## Principles`: one line `- <name>: <when>` per principle.
- `principleGoal` gives these lines, joined with line breaks. `<n>` is the number of plans of the `Due`:

```
Add the principle <name>: <what>
A miss of this kind came back in <n> plans in the last 30 days, no principle covers it, and three sessions could not disprove it.
Evidence:
<the evidence lines>
Add one file principles/<name>.md in the form of the other files there: its name, one when line and a short body in our own words. Give it a better name when one says the rule more clearly.
Owner choice: a principle is learned only when the owner says yes at the merge. Selfwind asks that question itself when the branch adds the file.
```

- `learnMisses` never throws. It catches any error, logs `miss failed: <message>` and returns. Its steps:
  1. When `root` has no folder `principles`, return.
  2. Read the ledger. When `unsortedReviews` is empty and `dueKinds(root, entries, now())` is empty, return. `now` is `opts.now`, or the clock.
  3. Resolve the rest, seats first and then config: `opts.seats ?? readSeats()`, `opts.config ?? readCfg(root)`, `opts.start ?? startSession`, `opts.log`. Load the principles with `loadPrinciples(join(root, 'principles'))`. Build the `Ctx`.
  4. `await sortReviews(ctx)`.
  5. Handle the due kinds one at a time: take the first of `dueKinds(root, read(ledger), now())`, handle it, and compute the list again, until it is empty. To handle a kind, run up to `DISPROVERS` sessions, one after the other, each `askCheap(ctx, 'disprover', '', disprovePrompt(...))`:
     - Null: return. No candidate line is written.
     - A result that is not ok, or a reply for which `parseDisprove` gives null: the candidate ends as `unread`, with the reason `a disprove session ended with <outcome>` or `a reply held no verdict`. No further session runs for it.
     - `disproved`: the candidate ends as `disproved` with the reason of that session. No further session runs for it.
     - All sessions said `stands`: call `startGoal({ root, goal: principleGoal(due, entries) })`. The candidate ends as `stands` with an empty reason and that plan id as its goal.
  6. Each candidate that ends appends `{ kind: 'candidate', at: now(), name, what, plans: plans.join('; '), verdict, reason, goal }` and logs one line: `candidate <name>: stands, goal <id>`, `candidate <name>: disproved: <reason>` or `candidate <name>: unread`.

**`src/cmd/queue.ts`**

- Import `learnMisses` from `../candidates.ts`.
- Directly after the line `if (opts.learn === true) await learnTouches({ ...opts, log: out });`, add `if (opts.learn === true) await learnMisses({ ...opts, log: out });`. No other line changes.

**`test/candidates.test.ts`** (new)

- Use the helpers that `test/learn.test.ts` has: `makeRepo`, `withRepo`, `reply`, `json`, `fakeStart`, `opts` with `max: 0`, one seat and a config whose ladder starts with `['haiku', 'low']`. Each repo holds `principles/a.md`, a valid principle file. `NOW` is `MISS_FROM + 60_000`.
- The fake `start` answers by prompt: a prompt that holds `# Sort brief` gets a kinds reply, one that holds `# Disprove brief` gets a verdict.
- `candidate goal`: the ledger holds one review line of plan `0001-a` and one of plan `0002-b`, both from `MISS_FROM` on. Both sort replies name `rule-without-test` with a null principle. The three disprove replies say `stands`. Then: `start` was called five times, `plans/` holds exactly one goal file, and the ledger holds one candidate line with the verdict `stands` and that plan id.
- `candidate disproved`: the same ledger, and the first disprove reply says `disproved`. `start` was called three times, no goal file exists, and the candidate line holds the verdict `disproved` and the reason.
- `candidate one plan`: the ledger holds two miss lines of the kind `rule-without-test`, both of plan `0001-a`, with an empty principle and from within 30 days, and no review line. `dueKinds` gives the empty list, and `queueAll` with `learn: true` never calls `start`.
- `candidate limited`: the second disprove reply is limited. The ledger holds two session lines with the role `disprover` and no candidate line.
- `candidate open goal`: a candidate line names the goal `0009-g` and `plans/0009-g.goal.txt` exists; a kind that two plans show gets no session. With a shipped line of `0009-g` in the ledger, it gets its sessions. An unused line with an open goal holds the kind back in the same way.
- `candidate open plan`: a candidate line names the goal `0009-g`, `plans/0009-g.md` exists and `plans/0009-g.goal.txt` does not, and no shipped line names it. `openPrincipleGoal` gives `0009-g` and `dueKinds` gives the empty list for a kind that two plans show. After `plans/0009-g.md` is removed, `openPrincipleGoal` gives null and the kind is due.
- `candidate prompt fence`: in the result of `disprovePrompt`, the line `Name: <name>` and each evidence line stand between a line `BEGIN DATA <marker>` and the line `END DATA <marker>` of the same marker.
- `candidate evidence cut`: the review line of a counted miss holds reasons of three lines and 700 characters. Its evidence line in `disprovePrompt` holds the reasons on one line, cut to 600 characters, and not the character after them.
- `candidate evidence missing`: a counted miss whose `review_at` matches no review line. Its evidence line ends with `: not found`.
- `candidate quiet`: the root holds a `selfwind.config.json` that is not valid JSON, the test passes seats but no config, and nothing is unsorted or due. The log holds no `miss failed` and `start` is never called.
- `candidate main`: runs `bin/selfwind.ts queue --one` with a home of its own, as the test `learn main` does. The home holds `.selfwind/seats.json` with the text `not json`. The ledger holds two miss lines of one kind in two plans, with an empty principle and `at` one minute before the real clock. The exit code is 0, the output holds `miss failed: seat file: not valid JSON`, and the ledger holds no candidate line.
- `candidate failed`: the repo also holds `plans/p2.md`, `start` throws for a prompt that holds `# Disprove brief`, and `max` is not set. The log holds a line that starts with `miss failed`, and the queue carried `p2`.

### t4

**`src/unused.ts`** (new)

```ts
export const UNUSED_PLANS = 20;
export interface UnusedPrinciple { name: string; when: string; plans: string[] }
export function unusedPrinciples(entries: Entry[], principles: Principle[], born: (name: string) => number | null): UnusedPrinciple[];
export function removalGoal(u: UnusedPrinciple): string;
export async function proposeRemovals(opts: { root: string; now?: () => number; log?: (line: string) => void }): Promise<void>;
```

- `unusedPrinciples`, for each principle in the order given:
  1. `born(name)` is the time the file of the principle was added, in milliseconds, or null. On null the principle is skipped.
  2. `since` is the larger of that time and the `at` of the newest unused line of that name.
  3. Each plan with a shipped line counts once, with its newest shipped line. The counted plans are those whose `started_at >= since`, newest `at` first, and of them the first `UNUSED_PLANS`. With fewer, the principle is skipped.
  4. When a principle line with that name has one of those plans as its `plan`, the principle is skipped.
  5. Else it is unused: its name, its when line and the ids of those plans, newest first.
- `removalGoal` gives these lines, joined with line breaks:

```
Remove the principle <name>: no reply named it in the last 20 shipped plans.
Its file is principles/<name>.md and its when line is: <when>
The plans: <the plan ids joined with ', '>
Delete the file, and change every test and every line that names the principle.
Owner choice: a principle is removed only when the owner says yes at the merge. Selfwind asks that question itself when the branch deletes the file.
```

- `proposeRemovals` never throws. It catches any error, logs `unused failed: <message>` and returns. Its steps:
  1. When `root` has no folder `principles`, return.
  2. Read the ledger. When `openPrincipleGoal(root, entries)` of `src/candidates.ts` gives a goal, return.
  3. Load the principles with `loadPrinciples(join(root, 'principles'))`. Take the first of `unusedPrinciples(entries, principles, born)`. When there is none, return.
  4. `born(name)` here is the first line that `git log --diff-filter=A --format=%ct -- principles/<name>.md` prints in `root`, times 1000. It is null when git prints no line or fails.
  5. Call `startGoal({ root, goal: removalGoal(u) })`, append `{ kind: 'unused', at: now(), name, goal }` and log `unused <name>: goal <id>`.

**`src/cmd/queue.ts`**

- Import `proposeRemovals` from `../unused.ts`.
- Directly after the line `if (opts.learn === true) await learnMisses({ ...opts, log: out });`, add `if (opts.learn === true) await proposeRemovals({ ...opts, log: out });`. No other line changes.

**`test/unused.test.ts`** (new)

- Use the helpers that `test/learn.test.ts` has. `makeRepo(files)` commits its files, so a principle file in it was added by a commit at the real time. The ledger times of the tests that go through git start one minute after the real clock.
- `unused goal`: the repo holds `principles/a.md`, and the ledger holds 20 shipped lines of 20 plans that began after the commit. `queueAll` with `learn: true` and `max: 0` leaves exactly one goal file, and the ledger holds one unused line with the name `a` and that plan id. `start` is never called.
- The tests `unused named`, `unused young`, `unused before`, `unused newest`, `unused twice` and `unused again` call `unusedPrinciples` with entries in memory and a `born` that gives a fixed time.
- `unused untracked`: `principles/b.md` is written after the commit and never added, and a principle line of one of the 20 plans names `a`. No goal file exists.
- `unused open goal`: a candidate line names the goal `0009-g` and `plans/0009-g.goal.txt` exists. No goal file is added.
- `unused one`: the repo holds `principles/a.md` and `principles/b.md`, both unused. One goal file exists and its text starts with `Remove the principle a: `.
- `unused failed`: the repo holds `principles/bad.md` without front matter and `plans/p2.md`, and `max` is not set. The log holds a line that starts with `unused failed`, and the queue carried `p2`.

## Checkpoints

```json
[
  {"id":"c1","title":"A repeated miss becomes a candidate, an undisproved one starts a goal, and its merge waits for a yes","delivers":"Each queue run the daemon starts sorts every new failed review into kinds of miss, in one read-only session on the cheapest model per review. A kind that two plans show within 30 days without a principle becomes a candidate; three read-only sessions try to disprove it, and only one that all three let stand starts a goal that adds the principle. A plan whose branch adds or deletes a file principles/<name>.md parks at the merge with a question for the owner and ships once that is approved.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-miss-'));const nl=String.fromCharCode(10);const fence=String.fromCharCode(96).repeat(3);const env={...process.env,HOME:dir,USERPROFILE:dir};const drop=()=>{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(e){}};const fail=(...a)=>{console.error(...a);drop();process.exit(1);};const put=(root,rel,text)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);};const repo=path.join(dir,'repo');const git=(args)=>{const r=cp.spawnSync('git',args,{cwd:repo,env:env,encoding:'utf8'});if(r.status!==0)fail('git',args.join(' '),r.stderr);return r.stdout.trim();};const sw=(cwd,args)=>cp.spawnSync(process.execPath,[bin,...args],{cwd:cwd,env:env,encoding:'utf8',timeout:120000});const block=(v)=>fence+'json'+nl+JSON.stringify(v,null,2)+nl+fence;const plan=(done)=>['# Plan p1','## Goal','','A goal.','','## Read first','','Nothing.','','## Tasks','',block([{id:'t1',checkpoint:'c1',title:'Task t1',owns:['principles/x.md'],waits:[],why:''}]),'','## Checkpoints','',block([{id:'c1',title:'Checkpoint c1',delivers:'a principle',use:['node','-e','process.exit(0)'],status:done?'done':'open',commit:done?'abc1234':null,evidence:done?'old':null}]),'','## How it runs','','Runs.','','## The proof','',block([{id:'t1-run',task:'t1',claim:'the principle is there',test:['node','-e','process.exit(0)'],mutation:{file:'principles/x.md',intent:'break it',find:'thing',replace:'other'},status:done?'passed':'failed',evidence:done?'old':null}]),'','## Review and hand over','','Done.',''].join(nl);const principle=['---','name: x','when: when a thing happens.','---','# X','','Do the thing.',''].join(nl);put(repo,'.gitignore','.selfwind/'+nl);put(repo,'selfwind.config.json',JSON.stringify({suite:[process.execPath,'-e','process.exit(0)']})+nl);put(repo,'plans/p1.md',plan(false));git(['init','-q']);git(['config','user.name','use']);git(['config','user.email','use@example.invalid']);git(['config','core.autocrlf','false']);git(['add','-A']);git(['commit','-q','-m','init']);const main=git(['symbolic-ref','--short','HEAD']);git(['checkout','-q','-b','selfwind/p1']);put(repo,'principles/x.md',principle);put(repo,'plans/p1.md',plan(true));git(['add','-A']);git(['commit','-q','-m','build']);git(['checkout','-q',main]);const head=git(['rev-parse','HEAD']);const a=sw(repo,['ship','plans/p1.md']);const aout=a.stdout||'';if(a.status===0||!aout.includes('parked p1: Plan p1 adds or removes a principle: principles/x.md.')||git(['rev-parse','HEAD'])!==head)fail('ship',a.status,aout,a.stderr);const b=sw(repo,['ship','plans/p1.md','--approve','merge']);const bout=b.stdout||'';if(b.status!==0||!bout.includes('shipped p1 ')||!fs.existsSync(path.join(repo,'principles','x.md')))fail('approve',b.status,bout,b.stderr);const lone=path.join(dir,'lone');put(lone,'principles/x.md',principle);put(dir,'.selfwind/seats.json','not json');const at=Date.now()-60000;const miss=(p)=>JSON.stringify({kind:'miss',at:at,plan:p,checkpoint:'c1',review_at:at-1000,name:'rule-without-test',what:'A rule of a task has no test that holds it.',principle:''});put(lone,'.selfwind/ledger.jsonl',miss('0001-a')+nl+miss('0002-b')+nl);const q=sw(lone,['queue','--one']);const qout=q.stdout||'';const kept=fs.readFileSync(path.join(lone,'.selfwind','ledger.jsonl'),'utf8');if(q.status!==0||!qout.includes('miss failed: seat file: not valid JSON')||kept.includes('candidate'))fail('queue',q.status,qout,q.stderr);drop();console.log(aout.trim());console.log(bout.trim());console.log(qout.trim());"],"status":"done","commit":"0994a21ede4b0a7092f28e42b7623e5a98f4b9b0","evidence":"2026-12-05T07:16:32.395Z: 12 of 12 criteria proved. Tokens 3630783, wall clock 1843 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/high, reviewer sonnet/medium."},
  {"id":"c2","title":"A principle nobody applies is proposed for removal","delivers":"Each queue run the daemon starts looks at every principle of the folder principles. One that no reply named in the 20 newest shipped plans that began after it was added gets one goal that removes it, and an unused line in the ledger. While a goal that learns or removes a principle is open, no further one starts.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-unused-'));const nl=String.fromCharCode(10);const env={...process.env,HOME:dir,USERPROFILE:dir};const drop=()=>{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(e){}};const fail=(...a)=>{console.error(...a);drop();process.exit(1);};const put=(root,rel,text)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);};const repo=path.join(dir,'repo');const git=(args)=>{const r=cp.spawnSync('git',args,{cwd:repo,env:env,encoding:'utf8'});if(r.status!==0)fail('git',args.join(' '),r.stderr);return r.stdout.trim();};put(dir,'.selfwind/seats.json','not json');put(repo,'.gitignore','.selfwind/'+nl);put(repo,'principles/a.md',['---','name: a','when: when a thing happens.','---','# A','','Do the thing.',''].join(nl));git(['init','-q']);git(['config','user.name','use']);git(['config','user.email','use@example.invalid']);git(['config','core.autocrlf','false']);git(['add','-A']);git(['commit','-q','-m','init']);const t=Date.now()+60000;const lines=[];for(let i=0;i<20;i++)lines.push(JSON.stringify({kind:'shipped',at:t+1000+i,plan:'p'+i,started_at:t+i}));put(repo,'.selfwind/ledger.jsonl',lines.join(nl)+nl);const q=cp.spawnSync(process.execPath,[bin,'queue','--one'],{cwd:repo,env:env,encoding:'utf8',timeout:120000});const out=q.stdout||'';const plans=path.join(repo,'plans');const goals=fs.existsSync(plans)?fs.readdirSync(plans).filter((f)=>f.endsWith('.goal.txt')):[];const text=goals.length===1?fs.readFileSync(path.join(plans,goals[0]),'utf8'):'';const kept=fs.readFileSync(path.join(repo,'.selfwind','ledger.jsonl'),'utf8').trim().split(nl).map((l)=>JSON.parse(l));if(!out.includes('unused a: goal ')||!text.startsWith('Remove the principle a: ')||!kept.some((e)=>e.kind==='unused'&&e.name==='a'))fail('queue',q.status,out,q.stderr,goals);drop();console.log(out.trim());"],"status":"done","commit":"01fb032d5791add0aad47ffc6b8b7a9a57496088","evidence":"2026-12-05T07:31:16.575Z: 4 of 4 criteria proved. Tokens 1425206, wall clock 883 s, human touches 0. Levels: t4 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There are two checkpoints.
- **c1**: t1 and t2 run side by side. t3 waits for t2, because it calls `sortReviews` and `askCheap`, imports `readSeats` and `readCfg` that t2 exports from `src/learn.ts`, and writes the candidate line.
- **c2**: t4 alone. It reads the unused line that t2 added and `openPrincipleGoal` of t3.

Decisions this plan settles:
- **N is 20**, the advised option. The 20 are the newest shipped plans that began after the file of the principle was added, and after its last removal goal. So a principle is never judged by plans that could not have read it, and one the owner keeps is proposed again only after 20 more shipped plans.
- **How a merge waits for one plan only**: by what the branch changes, not by a mark on the plan and not by `gates`. `ship` asks its merge question for any plan whose branch adds or deletes `principles/<name>.md`.
  - Nothing has to carry a mark from the goal through a re-plan or a requeue, so the yes cannot be lost.
  - A principle that any other plan adds or removes waits in the same way. A changed text of a principle does not wait.
  - The answer runs through the `ship-merge` question that exists today, so `selfwind answer` logs the one touch per principle.
- **Where it runs**: in the queue run the daemon starts, right after the touches are learned and behind the same `learn` switch. A failed review is sorted in the next queue run, so a build never waits for it.
- **Which repo**: only a repo with a folder `principles/` at its root, which is the repo of Selfwind itself. In any other repo nothing is sorted and nothing is proposed, because a principle file added there is read by no session.
- **Which reviews**: those from 2026-12-06T00:00Z on (`MISS_FROM`). The reasons up to 2026-12-04 were counted by hand, and plan 0066 already holds their biggest kind.
- **The cheapest model** is the first pair of `ladder`. These sessions never wait for a seat: when none is free or a session is limited, the run stops and the next queue run goes on. Learning never holds the line.
- **The candidate** is written without a session: the name and the what of the kind, with the review reasons as its evidence. The principle file itself is written by the plan of the goal.
- **The disprove sessions** run one after the other and stop at the first that disproves. A session without a verdict ends the candidate as unread and starts nothing: a goal starts only on three times `stands`.
- **One principle goal at a time**: while a goal that a candidate or an unused line started is open, no further one starts. Two open plans would change the same list of principles in the tests and conflict at the merge, and the owner gets one question at a time.
- **A no of the owner** works as the merge gate does today: any answer but the recommendation asks again. A kind returns as a candidate only after two more plans show it.
- **`outcomeOf`, `readSeats` and `readCfg`** are exported from `src/learn.ts` by t2 and imported where needed, not copied.

Left out on purpose:
- A view of the kinds or the candidates in `selfwind status`, and any new command.
- A way to decline a merge question for good.
- Any change to the role skills, the reviewers or the plan reviewer.

The use commands run the real `bin/selfwind.ts` in a temp folder that is also its home.
- **c1** first ships a plan whose branch adds `principles/x.md`: `selfwind ship` parks with the principle question and main does not move, and `selfwind ship --approve merge` ships it. Then it runs `selfwind queue --one` on a ledger where two plans show one kind. A real disprove session needs a seat, so the home holds a seat file that does not read: the run reaches the sessions, logs `miss failed: seat file: not valid JSON` and writes no candidate line.
- **c2** runs `selfwind queue --one` in a repo with one principle and 20 shipped plans that never named it. The removal goal appears with its unused line. The queue then stops on the same seat file before it plans that goal, so the use checks the goal file and the ledger, not the exit code.

The tests with a fake session prove the sessions themselves. `npm test` must pass after each checkpoint.

## The proof

```json
[
  {"id":"gate-principle-add","task":"t1","claim":"A plan whose branch adds a principle file waits at the merge for the yes of the owner.","test":["node","--test","--test-name-pattern","principle gate add:","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Take the list of principle files the branch adds or deletes as empty, so no branch waits for them.","find":"  const changed = principleFiles(root, mainRef, branch);","replace":"  const changed: string[] = [];"},"status":"passed","evidence":"2026-12-05T07:15:31.831Z test 1335 ms, changed run exit 1"},
  {"id":"gate-principle-edit","task":"t1","claim":"A plan whose branch only edits a principle file does not wait.","test":["node","--test","--test-name-pattern","principle gate edit:","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Leave the filter for added and deleted files out of the diff, so a file that only changed counts too.","find":"--diff-filter=AD","replace":"--diff-filter=ADM"},"status":"passed","evidence":"2026-12-05T07:15:34.577Z test 1262 ms, changed run exit 1"},
  {"id":"gate-principle-base","task":"t1","claim":"Only what the branch itself adds or deletes counts, not what main gained since the branch began.","test":["node","--test","--test-name-pattern","principle gate main moved:","test/ship.test.ts"],"mutation":{"file":"src/ship.ts","intent":"Compare main and the branch with two dots in place of three, so the diff is against main as it stands now.","find":"mainRef + '...refs/heads/' + branch","replace":"mainRef + '..refs/heads/' + branch"},"status":"passed","evidence":"2026-12-05T07:15:37.014Z test 1261 ms, changed run exit 1"},
  {"id":"miss-sort","task":"t2","claim":"Each unsorted review gets one session and one miss line per kind.","test":["node","--test","--test-name-pattern","miss sort:","test/misses.test.ts"],"mutation":{"file":"src/misses.ts","intent":"Write no miss line for the kinds of a reply.","find":"for (const k of kinds) append(c.ledger, { ...base, name: k.name, what: k.what, principle: k.principle });","replace":"for (const k of kinds) void k;"},"status":"passed","evidence":"2026-12-05T07:15:37.395Z test 194 ms, changed run exit 1"},
  {"id":"miss-unknown-principle","task":"t2","claim":"A principle that a reply makes up never hides a miss.","test":["node","--test","--test-name-pattern","miss parse principle:","test/misses.test.ts"],"mutation":{"file":"src/misses.ts","intent":"Keep any string as the principle of a kind, whether the given names hold it or not.","find":"const principle = typeof rec.principle === 'string' && principles.includes(rec.principle) ? rec.principle : '';","replace":"const principle = typeof rec.principle === 'string' ? rec.principle : '';"},"status":"passed","evidence":"2026-12-05T07:15:37.749Z test 175 ms, changed run exit 1"},
  {"id":"miss-limited","task":"t2","claim":"A limited sort session stops the run and is not written as a miss.","test":["node","--test","--test-name-pattern","miss limited:","test/misses.test.ts"],"mutation":{"file":"src/misses.ts","intent":"Give the result of a limited session back in place of null, so the run goes on.","find":"if (r.limited) { append(c.ledger, limitLine(seat.name, model, r, c.now())); return null; }","replace":"if (r.limited) { append(c.ledger, limitLine(seat.name, model, r, c.now())); return r; }"},"status":"passed","evidence":"2026-12-05T07:15:38.124Z test 183 ms, changed run exit 1"},
  {"id":"ledger-miss","task":"t2","claim":"The ledger takes a miss line.","test":["node","--test","--test-name-pattern","ledger miss:","test/misses.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Refuse the miss kind in valid.","find":"if (kind === 'learn') return fieldsHold(rec, SCHEMA.learn)","replace":"if (kind === 'learn' || kind === 'miss') return fieldsHold(rec, SCHEMA.learn)"},"status":"passed","evidence":"2026-12-05T07:15:38.486Z test 179 ms, changed run exit 1"},
  {"id":"candidate-goal","task":"t3","claim":"Two failed reviews in two plans with the same kind lead to one candidate, three disprove sessions and one goal.","test":["node","--test","--test-name-pattern","candidate goal:","test/candidates.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Remove the learnMisses call from queueAll, so a queue run sorts no review.","find":"if (opts.learn === true) await learnMisses({ ...opts, log: out });","replace":"if (opts.learn === true) void 0;"},"status":"passed","evidence":"2026-12-05T07:15:39.381Z test 502 ms, changed run exit 1"},
  {"id":"candidate-three","task":"t3","claim":"A candidate gets three disprove sessions before its goal starts.","test":["node","--test","--test-name-pattern","candidate goal:","test/candidates.test.ts"],"mutation":{"file":"src/candidates.ts","intent":"Run one disprove session in place of three.","find":"for (let i = 0; i < DISPROVERS; i += 1) {","replace":"for (let i = 0; i < 1; i += 1) {"},"status":"passed","evidence":"2026-12-05T07:15:40.432Z test 515 ms, changed run exit 1"},
  {"id":"candidate-disproved","task":"t3","claim":"A candidate that one session disproves starts nothing.","test":["node","--test","--test-name-pattern","candidate disproved:","test/candidates.test.ts"],"mutation":{"file":"src/candidates.ts","intent":"Read the verdict disproved as stands, so a disproved candidate goes on to its goal.","find":"if (v.verdict === 'disproved') {","replace":"if (v.verdict === 'stands') {"},"status":"passed","evidence":"2026-12-05T07:15:41.338Z test 398 ms, changed run exit 1"},
  {"id":"candidate-two-plans","task":"t3","claim":"A kind that shows in one plan only is no candidate.","test":["node","--test","--test-name-pattern","candidate one plan:","test/candidates.test.ts"],"mutation":{"file":"src/candidates.ts","intent":"Take one plan as enough for a kind to be due.","find":"if (plans.length < 2) continue;","replace":"if (plans.length < 1) continue;"},"status":"passed","evidence":"2026-12-05T07:15:42.235Z test 403 ms, changed run exit 1"},
  {"id":"candidate-open-goal","task":"t3","claim":"While a principle goal is open, no further candidate starts.","test":["node","--test","--test-name-pattern","candidate open goal:","test/candidates.test.ts"],"mutation":{"file":"src/candidates.ts","intent":"Take no goal as open, so a kind is due while a principle goal still waits.","find":"if (e.goal !== '' && goalOpen(root, entries, e.goal)) return e.goal;","replace":"if (e.goal !== '' && goalOpen(root, entries, e.goal)) return null;"},"status":"passed","evidence":"2026-12-05T07:15:43.674Z test 1025 ms, changed run exit 1"},
  {"id":"unused-goal","task":"t4","claim":"A principle that no reply named in the last 20 shipped plans gets one removal goal.","test":["node","--test","--test-name-pattern","unused goal:","test/unused.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Remove the proposeRemovals call from queueAll.","find":"if (opts.learn === true) await proposeRemovals({ ...opts, log: out });","replace":"if (opts.learn === true) void proposeRemovals;"},"status":"passed","evidence":"2026-12-05T07:31:00.846Z test 638 ms, changed run exit 1"},
  {"id":"unused-named","task":"t4","claim":"A principle that a reply named in one of the 20 plans stays.","test":["node","--test","--test-name-pattern","unused named:","test/unused.test.ts"],"mutation":{"file":"src/unused.ts","intent":"Ignore the principle lines, so a principle that a reply named counts as unused.","find":"if (named) continue;","replace":"if (named && false) continue;"},"status":"passed","evidence":"2026-12-05T07:31:01.183Z test 168 ms, changed run exit 1"},
  {"id":"unused-young","task":"t4","claim":"A principle is judged only by 20 shipped plans.","test":["node","--test","--test-name-pattern","unused young:","test/unused.test.ts"],"mutation":{"file":"src/unused.ts","intent":"Judge a principle by fewer than 20 counted plans too.","find":"if (counted.length < UNUSED_PLANS) continue;","replace":"if (counted.length < 1) continue;"},"status":"passed","evidence":"2026-12-05T07:31:01.521Z test 167 ms, changed run exit 1"},
  {"id":"unused-again","task":"t4","claim":"A principle the owner kept is proposed again only after 20 more shipped plans.","test":["node","--test","--test-name-pattern","unused again:","test/unused.test.ts"],"mutation":{"file":"src/unused.ts","intent":"Count plans from the commit that added the file only, whatever unused line the principle has.","find":"const counted = shipped.filter((s) => s.started_at >= since)","replace":"const counted = shipped.filter((s) => s.started_at >= bornAt)"},"status":"passed","evidence":"2026-12-05T07:31:01.859Z test 169 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer of each checkpoint checks:
- Each file changed only where its task section says, and every pinned line of Read first still stands exactly once.
- The role skills, `src/verdict.ts`, `src/run.ts` and `src/planreview.ts` are unchanged: the reviewers grade as before.
- The sort and disprove sessions get the role `reviewer` and the first pair of the ladder, and never wait for a seat.
- `learnMisses` and `proposeRemovals` never throw, and do nothing in a repo without a folder `principles`.
- A goal starts only after three verdicts `stands`.
- In `src/ship.ts` only a file `principles/<name>.md` that the branch adds or deletes makes a merge wait, and the questions of a plan shipped before and of the merge gate read as before.
- No test starts a real session or leaves a folder behind.

The driver runs each checkpoint's use command, then `npm test`.

The hand-over tells the owner:
- From 2026-12-06 on, each failed review is sorted into kinds of miss in the next queue run, on the cheapest model. The kinds are `miss` lines in `.selfwind/ledger.jsonl`.
- A kind that two plans show within 30 days, and that no principle covers, gets three disprove sessions. Only when all three let it stand does a goal start that adds the principle. The outcome is a `candidate` line.
- A principle that no reply named in the last 20 shipped plans gets a goal that removes it, and an `unused` line.
- A plan that adds or deletes a principle file asks you at the merge. The recommendation as your answer is the yes; any other answer asks again.
- One such goal is open at a time; the next one starts when it has shipped or its files are gone.
- All of this runs only in the repo of Selfwind itself, where the folder `principles/` is.
