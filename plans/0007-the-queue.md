# Plan 0007: the queue

## Goal

`selfwind queue` carries every plan that is ready, one after the other, and a plan that cannot go on never holds up the next one. A plan that needs an answer keeps its question and the queue starts the next plan: a question parks one plan, never the line. A plan that stops for another reason, a red suite on its branch, a ship step that fails or an error, gets that reason written down as a question too, so `selfwind status` shows every plan that waits for the owner and why. The queue ends when no plan is left to carry. Today a human starts each plan by hand with `selfwind start --plan`, and a stop without a question is written nowhere.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). `bin/selfwind.ts` finds it by its file name. Adding a command touches no shared file.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file while you build. The driver runs the whole suite.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails. Check both before you reply.
  - A changed line must make a test fail at once; it must never make a test go round. Where a loop could go round, the fake in the test throws on the state that must not happen.
- What exists, read on 2026-11-30. None of it changes in this plan:
  - `statusOf(root)` in `src/status.ts` gives every plan of `plans/` in the order of its id, each with a `state`: `Ready`, `Building`, `Needs answer` or `Shipped`. A plan with an open question is `Needs answer`. A plan whose commits are in the checked-out branch is `Shipped`. A plan with a branch `selfwind/<plan id>` is `Building`. Every other plan is `Ready`, also one that has a goal file and no plan file yet.
  - `carry(opts)` in `src/cmd/start.ts` takes one plan as far as it goes: it plans when there is only a goal, runs the checkpoints and ships. It returns `{ state: 'shipped' }`, `{ state: 'parked', questions }` after it wrote the question into the questions file and logged it, or `{ state: 'stopped' }` when the ship did not end and asked nothing: a red suite on the plan's branch, a ship step that failed, a ship that was reverted or rolled back. It throws for a plan that cannot be read or is not committed. Its options are `{ root, planId } & Deps`, and `Deps` is `{ start?, seats?, config?, now?, sleep?, log? }`: a test gives a fake `start`.
  - A ship that turns main red is reverted, and its plan is `Ready` again afterwards, with its branch gone.
  - `readQuestions(root, planId)`, `addQuestions(questions, asked, now)` and `writeQuestions(root, planId, questions)` in `src/align.ts` read, extend and write a plan's questions file. `addQuestions` gives a second question with the same id the id with `-2` behind it.
  - `selfwind answer <plan> <question id> --accept` answers a question and calls `carry` again. For a question whose id is neither a gate nor a park, that is simply: try the plan again.
- Fixtures that exist in `test/start.test.ts`, not exported: copy what you need. `makeRepo(files)`, `withRepo`, `settings(over, ladder)` (a config and its file), `planOne(done)`, `harness(leads, builder)` (a fake `start` that records its calls), `depsOf(h, config, lines)`, `builderCalls`, `leadCalls`, `OK_SUITE`. Its test `a park of the loop: a builder that is not ok parks the plan on park-c1` shows a plan that parks, and `no suite parks the plan on ship-suite and main stays where it was` shows a plan that parks at the ship.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The queue command","owns":["src/cmd/queue.ts","test/queue.test.ts","README.md"],"waits":[],"why":""}
]
```

### t1

`src/cmd/queue.ts`, new:

```ts
import type { Deps } from './start.ts';

export const summary = 'queue: carry every ready plan, one after the other';

export interface QueueLine { plan: string; state: 'shipped' | 'parked' | 'stopped' }

// Carries every plan that is Ready or Building, in the order of its id, one at a time.
export async function queueAll(opts: { root: string } & Deps): Promise<QueueLine[]>;

export async function main(args: string[]): Promise<number>;
```

Steps of `queueAll`:

1. `const seen = new Set<string>();` and `const lines: QueueLine[] = [];`. Then a loop.
2. Each round reads the plans again and takes the first that can be carried, on a line of its own: `const next = statusOf(root).find((p) => (p.state === 'Ready' || p.state === 'Building') && !seen.has(p.id));`. With none the loop ends.
3. `seen.add(next.id);` on a line of its own, then log `queue <plan id>`.
4. Call `carry` with the plan and the same `Deps`, but with a `log` that keeps every line of this plan in a list and hands it on to `opts.log`. The call stands in a `try`.
5. `shipped`: push `{ plan, state: 'shipped' }`.
6. `parked`: push `{ plan, state: 'parked' }`. `carry` wrote the question already.
7. `stopped`, or a throw: write the stop down, on a line of its own, `writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], (opts.now ?? Date.now)()));`, and push `{ plan, state: 'stopped' }`. `stop` is `{ id: 'stopped', question: `Plan ${next.id} stopped: ${reason}`, recommendation: 'Read the output of the run, fix the cause, and answer this question to carry the plan on.' }`. `reason` is the last line the plan logged, or the message of the error for a throw, or `no output` when there is neither; white space in it becomes single spaces and it is cut to 300 characters.
8. The loop goes round. It returns `lines` when no plan is left.

What follows from it:

- A plan is carried at most once in one queue: `seen` holds it. A plan that is `Ready` again after its ship was reverted waits for the next queue.
- A plan that is `Needs answer` or `Shipped` when its turn comes is not carried.
- The plans are read again each round, so a plan whose state changed while an earlier one ran is seen as it is then.
- A stop is a question from then on: `selfwind status` shows the plan as `Needs answer` with the reason, and the next queue leaves it alone until it is answered.

`main`:

- Any argument: `usage: selfwind queue` on stderr, exit 2.
- It calls `queueAll` with the working directory as the root and a `log` that prints each line.
- Then one line: `nothing to carry` when no plan was carried, otherwise `queue: <n> shipped, <n> parked, <n> stopped`.
- Exit code 0 when every carried plan shipped, also when there was none; 1 otherwise. An error of `queueAll` itself is printed on stderr and gives 1.

`README.md`: one more item in the list of what works, after the item of `selfwind start`: `` `selfwind queue` carries every plan that is ready, one after the other. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question. ``

Tests, in the new file `test/queue.test.ts`. Each line is one test; its name starts with the words in quotes. Every fake `start` counts the builds per plan and throws on a second build of a task it built before, unless the test says otherwise: a queue that goes round fails at once.

- `in order: two ready plans ship one after the other`: plans `a` and `b`, both ready. Both ship; every session of `a` comes before the first session of `b`; the result is the two lines in that order.
- `park and go on: a plan that parks keeps its question and the next plan ships`: `a` parks on `park-c1` (a builder that is not ok, as the test `a park of the loop` shows), `b` ships. The result is `a` parked and `b` shipped; the questions file of `a` has its open question; `b` has no questions file.
- `stop written: a red suite on the branch of a plan becomes its question, and the next plan ships`: a suite that is red when a file that only `a` builds is there. `a` is `stopped` and its questions file has one open question with the id `stopped`, whose text starts with `Plan a stopped: ` and holds the last line of its run. `b` ships. `statusOf` shows `a` as `Needs answer`.
- `stop written: a plan that throws becomes a question with the message`: the plan file of `a` is written and not committed. Its question holds `the plan is not committed`. `b` ships.
- `once: a plan whose ship is reverted is not carried a second time`: a suite that is green on the branch and red on main, so the ship of `a` is reverted and `a` is `Ready` again. The queue ends, `a` was built once, and the result has one line for `a`, `stopped`.
- `left alone: a shipped plan and a plan that needs an answer are not carried`: no session starts for either.
- `a goal without a plan is planned and carried`: a goal file and a fake lead that replies with a plan.
- `nothing to carry: an empty result and no session`.
- `the queue command prints its last line and its exit code`: through `main` with a fake is not possible, so through the real entry point where no session starts: in a repo with no plans `selfwind queue` prints `nothing to carry` and exits 0; `selfwind queue x` exits 2 with the usage on stderr; `selfwind` with no arguments lists the summary of `queue`.
- `a long reason is cut to 300 characters and its white space is single spaces`.

## Checkpoints

```json
[
  {"id":"c1","title":"A line that keeps moving","delivers":"`selfwind queue` carries every ready plan in turn; a plan that parks or stops is written down as a question and the next plan starts.","use":["node","bin/selfwind.ts","demo","--adapter","fake"],"status":"done","commit":"6d36a44b6ca9c94cdba8822a1648450acf1facda","evidence":"2026-11-30T18:23:51.642Z: 4 of 4 criteria proved. Tokens 3202196, wall clock 1218 s, human touches 0. Levels: t1 opus/high, reviewer opus/high."}
]
```

## How it runs

1. One checkpoint with one task.
2. The driver does the rest in its fixed order: build the task in a scratch worktree, promote the files it owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command is the demo, not the queue: inside the worktree of this plan the queue would find this very plan as `Building` and carry it again.
4. `node bin/selfwind.ts start --plan 0007-the-queue` carries the plan and ships it.

## The proof

```json
[
  {"id":"queue-order","task":"t1","claim":"The queue carries the ready plans one at a time, in the order of their ids.","test":["node","--test","--test-name-pattern","in order: two ready plans","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Take the last plan that can be carried instead of the first.","find":"const next = statusOf(root).find((p) =>","replace":"const next = statusOf(root).reverse().find((p) =>"},"status":"passed","evidence":"2026-11-30T18:23:02.364Z test 3713 ms, changed run exit 1"},
  {"id":"queue-park-next","task":"t1","claim":"A plan that parks keeps its question, and the queue goes on with the next plan.","test":["node","--test","--test-name-pattern","park and go on","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"End the queue at the first plan that does not ship.","find":"lines.push({ plan: next.id, state: 'parked' });","replace":"lines.push({ plan: next.id, state: 'parked' }); break;"},"status":"passed","evidence":"2026-11-30T18:23:05.224Z test 2224 ms, changed run exit 1"},
  {"id":"queue-stop-written","task":"t1","claim":"A plan that stops without a question gets its reason written down as a question.","test":["node","--test","--test-name-pattern","stop written: a red suite","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Write nothing down for a plan that stopped.","find":"writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));","replace":"void [root, stop];"},"status":"passed","evidence":"2026-11-30T18:23:11.727Z test 3190 ms, changed run exit 1"},
  {"id":"queue-once","task":"t1","claim":"A plan is carried at most once in one queue.","test":["node","--test","--test-name-pattern","once: a plan whose ship is reverted","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Forget which plans this queue carried already.","find":"seen.add(next.id);","replace":"seen.delete(next.id);"},"status":"passed","evidence":"2026-11-30T18:23:20.961Z test 4615 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, and can any changed line make the queue go round without end.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- Nothing keeps two queues, or a queue and a `selfwind start`, from carrying the same plan at the same moment. One queue per repo is the caller's job until the daemon of the board holds the line.
- A main that is red and could not be reverted does not end the queue. Each later plan then stops at its own ship and gets its question.
- The queue runs the plans of one repo. Several repos are several queues.
- A plan that is `Ready` again after a revert waits for the next queue and is then built again at full price.
- Nothing starts the queue by itself: a human or a scheduler does. Picking up ready work at once is the daemon's part.
