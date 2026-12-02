# Plan 0009: answers on disk

## Goal

The daemon that will keep the line moving is to be the only thing that builds. This plan is the first of six parts towards it: the two commands a human types to move a plan on stop building. `selfwind answer` writes the answer down and returns. `selfwind start "<goal>"` writes the goal down and returns. `selfwind queue` is from now on the command that carries a plan on after a goal or an answer, and `selfwind start --plan` goes away, because the queue carries every plan that is ready. `selfwind run` and `selfwind ship` stay as they are: hand tools for one step. For this, what an answer means has to be on disk. Today the approval of a merge or a release, and the answer to a parked checkpoint, live only in the memory of the `answer` process, which then carries the plan itself. After this plan the queue reads them from the plan's questions file and marks each one used. So whoever carries the plan next gets the answer, and a carry that is cut off loses none.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`. Remove an import that nothing uses any more.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). Loading the file must do nothing but define things.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file while you build. The driver runs the whole suite. `test/start.test.ts` takes about 40 s as a whole (measured on 2026-11-30): run one test with `--test-name-pattern` while you build, and the whole file once at the end.
  - No test starts a real session of the harness. A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory: the harness has no login there, so a session that does start ends at once and costs nothing. Leaving `PATH` out of the child's environment does not hide the harness: on Windows the child gets the parent's `PATH` anyway (both tried on 2026-11-30).
  - No test that exists today is renamed or removed, except the two that t3 names.
  - A new test name does not hold a pattern of an earlier plan. In `test/align.test.ts` those are `recommendation`, `one round` and `new plan`. In `test/start.test.ts` they are `rejected plan`, `parks one`, `touch` and `gate answer`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", write that line exactly so: a pin will change it.
- Pinned lines, by file:
  - `src/align.ts`: ``if (!nonBlank(item.recommendation)) errors.push(`${label}: a question``, `if (answered) return`, `if (cp.status !== 'open' || cp.commit !== null || cp.evidence !== null) {`
  - `src/cmd/start.ts`: `const errors = checkNewPlan(got.text);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`
  - `src/cmd/answer.ts`: `append(ledgerFile(root), {`
- What exists, read on 2026-11-30:
  - A plan's questions are one file, `plans/<plan id>.questions.json`: a JSON list of records with exactly the six fields `id`, `question`, `recommendation`, `answer`, `asked_at` and `answered_at`. `answer` and `answered_at` are `null` while the question is open. `src/align.ts` owns the file: `loadQuestions(text)` checks a text and refuses a record with a missing or an unknown field, `readQuestions(root, planId)` reads the file and throws `cannot read plans/<plan id>.questions.json: ...` when it is broken, `writeQuestions(root, planId, questions)` writes it, `openQuestions(questions)` gives the open ones, `addQuestions(questions, asked, now)` adds new ones (a taken id gets `-2`, then `-3`), and `answerQuestion(questions, id, text, now)` returns `{ questions }` with the answer filled in, or `{ error }`. With `text` `null` the answer is the question's `recommendation`: that is what `--accept` does.
  - Who asks what. A lead asks under its own ids, such as `q1`. `no-plan` is asked when no lead wrote a plan. `park-<checkpoint id>` is asked when a run parks on a checkpoint. `ship-suite`, `ship-merge` and `ship-release` are asked when the ship stops. `stopped` is asked by the queue. A second question of the same name is `ship-merge-2`, `park-c1-2` and so on.
  - `carry(opts)` in `src/cmd/start.ts` takes one plan as far as it goes: a plan with an open question stays parked, a goal without a plan file is planned by a lead, then `runPlan` builds the open checkpoints, then `shipIt` ships. `selfwind queue` (`queueAll` in `src/cmd/queue.ts`) calls `carry({ root, planId, ...deps })` for every plan that is Ready or Building. `src/cmd/queue.ts` is not changed.
  - `runPlan(opts)` in `src/run.ts` takes `answered?: { question: string; answer: string }`. With it, the run starts with a lead session that gets the question and the answer, before any build. Its prompt holds the heading `## The owner's answer`. `src/run.ts` is not changed.
  - `shipPlan({ root, planFile, approved, out })` in `src/cmd/ship.ts` merges, checks main and releases. `approved` lists the gates a human approved: `merge`, `release`, or both. It prints `shipped <plan id> ...` through `out` once the merge is on main, also when it was there already. It prints `parked <plan id>: <question>` when it stops on a gate or on a missing suite. It returns 0 only when the whole ship is done. It reads the gates, the suite and the release command from the file `selfwind.config.json` in the root, not from the `config` a test hands to `carry`. `src/cmd/ship.ts` is not changed.
  - `selfwind run` (`src/cmd/run.ts`) is a hand tool that builds the open checkpoints of a plan. It leaves a plan with an open question alone, and it calls `runPlan` without `answered`: an answered park question runs there without its answer, and nothing is marked used. `src/cmd/run.ts` is not changed.
  - `statusOf(root)` in `src/status.ts` gives every plan with its state. A plan with a committed plan file that passes the check, no open question and no branch `selfwind/<plan id>` is `Ready`.
  - The ledger is `<root>/.selfwind/ledger.jsonl`. `read(ledgerFile(root))` from `src/ledger.ts` gives its lines; a human touch is a line of kind `touch`, a session a line of kind `session`.
- Fixtures that exist, not exported: copy what you need.
  - `test/start.test.ts`: `git(cwd, args)`, `makeRepo(files)` and `withRepo(files, body)` make a git repo in a temp directory with a first commit; `withDir(body)` gives an empty temp directory; `planOne(done)` gives the text of a small plan with one checkpoint `c1` and one task `t1`; `settings(over, ladder)` gives a config and the same values as the repo's config file; `harness(leads, builder)` is a fake harness, and `depsOf(h, config, lines, extra)` the `Deps` that use it; `cliAt(cwd, home, args)` runs the real entry point with an isolated home, and `withHome(body)` gives that home.
  - `test/align.test.ts`: `asQ(over)` gives one open question record, and `withDir(fn)` an empty temp directory.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Questions: an answer can be marked used","owns":["src/align.ts","test/align.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The answer command writes down","owns":["src/cmd/answer.ts","test/answer.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"Carry reads the answers, start writes the goal down","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t1","t2"],"why":"It calls approvals, parkAnswers and markUsed, which t1 adds to src/align.ts, and its tests call the answer function that t2 rewrites."},
  {"id":"t4","checkpoint":"c1","title":"README: three lines","owns":["README.md","test/readme.test.ts"],"waits":[],"why":""}
]
```

### t1

The questions file can say that an answer was used. `src/align.ts` gets one optional field and three functions. Nothing that exists in the file changes its behaviour for a file without the new field.

The field:

- `Question` gets `used_at?: number`: the moment a run or a ship used the answer. A question without the field is not used.
- `loadQuestions` allows this one field beyond the six. The line that finds unknown fields becomes, on a line of its own: `const extra = Object.keys(item).filter((k) => !QUESTION_KEYS.includes(k) && k !== 'used_at');`
- Right after the check of `answered_at`, for a record that has the field:

```ts
    if ('used_at' in item) {
      if (!num0(item.used_at)) errors.push(`${label}: used_at must be a number of 0 or more`);
      else if (item.answer === null) errors.push(`${label}: used_at needs an answer`);
    }
```

- As with every error, one error makes `loadQuestions` return no questions.

The functions, next to `openQuestions`. Copy them:

```ts
export interface Approval { id: string; gate: string }

const GATE = /^ship-(merge|release)(-[0-9]+)?$/;

// An answer that no run and no ship has used yet.
function unused(q: Question): boolean {
  return q.answer !== null && q.used_at === undefined;
}

// The gates the owner approved: each unused answer to a gate question that is that question's recommendation.
export function approvals(questions: Question[]): Approval[] {
  const out: Approval[] = [];
  for (const q of questions) {
    const m = GATE.exec(q.id);
    if (m === null || !unused(q)) continue;
    if (q.answer !== q.recommendation) continue;
    out.push({ id: q.id, gate: m[1] });
  }
  return out;
}

// The unused answers to park questions, in the order of the file.
export function parkAnswers(questions: Question[]): Question[] {
  return questions.filter((q) => q.id.startsWith('park-') && unused(q));
}

// A copy in which each unused answer named in `ids` is used at `now`. The input is not changed.
export function markUsed(questions: Question[], ids: string[], now: number): Question[] {
  return questions.map((q) => (ids.includes(q.id) && unused(q) ? { ...q, used_at: now } : q));
}
```

The pins change these lines:

- `questions-used-field`: `const extra = Object.keys(item).filter((k) => !QUESTION_KEYS.includes(k) && k !== 'used_at');`
- `approvals-accepted`: `if (q.answer !== q.recommendation) continue;`
- `approvals-unused`: `if (m === null || !unused(q)) continue;`
- `park-answers-only`: `return questions.filter((q) => q.id.startsWith('park-') && unused(q));`
- `mark-used-named`: `return questions.map((q) => (ids.includes(q.id) && unused(q) ? { ...q, used_at: now } : q));`

Tests, added to `test/align.test.ts`. Each line is one test; its name starts with the words in quotes. The import from `../src/align.ts` at the top of the file gets `approvals`, `markUsed` and `parkAnswers`. An accepted answer is a record whose `answer` equals its `recommendation`.

- `used_at: a file with a used answer is read as it is`: a list with one answered record that has `used_at: 7` loads with no error and the record keeps the field.
- `used_at: a wrong value is refused`: each of `-1`, `'x'` and `null` as `used_at` on an answered record gives the one error `q1: used_at must be a number of 0 or more` and no questions.
- `used_at: an open question cannot be used`: an open record with `used_at: 3` gives the one error `q1: used_at needs an answer` and no questions.
- `used_at: another extra field is refused as before`: an answered record with `used_at: 7` and `extra: 1` gives the one error `q1: unknown field extra`.
- `used_at: written and read back`: `writeQuestions` and then `readQuestions` give the record back with `used_at: 7`.
- `approvals: an accepted gate answer approves its gate`: accepted `ship-merge` and accepted `ship-release-2` give `[{ id: 'ship-merge', gate: 'merge' }, { id: 'ship-release-2', gate: 'release' }]`, in the order of the list.
- `approvals: an answer in words approves nothing`: `ship-merge` with the answer `yes` and another text as its `recommendation` gives `[]`.
- `approvals: a used answer approves nothing`: an accepted `ship-merge` with `used_at: 5` gives `[]`.
- `approvals: only an answered gate question counts`: accepted answers to `ship-suite`, `park-c1`, `q1`, `stopped` and `ship-merge-x`, and an open `ship-merge`, give `[]`.
- `park answers: the unused answers to park questions, in file order`: for `park-c1` answered with `used_at: 2`, `park-c1-2` answered, `q1` answered, `park-c2` open and `park-c2-2` answered, the ids are `['park-c1-2', 'park-c2-2']`.
- `mark used: the named unused answers get used_at, and nothing else changes`: marking `['a', 'b', 'c', 'zz']` at `9` over `a` (answered), `b` (answered, `used_at: 3`), `c` (open) and `d` (answered) gives `a` the field `used_at: 9`, leaves `b` at `3`, leaves `c` and `d` without the field, and ignores `zz`. The list that went in and its records are as they were.

### t2

`selfwind answer` writes the answer down and starts nothing. `src/cmd/answer.ts` is rewritten; it no longer imports anything from `./start.ts`.

```ts
export const summary = 'answer <plan> <question id> <text> | --accept: write an answer down for the queue';

export type Answered = { state: 'answered'; open: Question[] } | { state: 'refused'; detail: string };

// Writes the answer down and logs one human touch. Starts nothing: the queue carries the plan on.
export function answer(opts: { root: string; planId: string; questionId: string; text: string | null; now?: () => number }): Answered;

export async function main(args: string[]): Promise<number>;
```

Steps of `answer`. It is not `async` any more:

1. `now` defaults to `() => Date.now()`.
2. `const r = answerQuestion(readQuestions(root, planId), questionId, text, now());`. When `r` holds an `error`, return `{ state: 'refused', detail: r.error }`: nothing is written and no touch is logged.
3. On a line of its own: `writeQuestions(root, planId, r.questions);`
4. The line that logs the touch stays exactly as it is today: ``append(ledgerFile(root), { kind: 'touch', at: now(), plan: planId, what: `answer ${questionId}` });``
5. Return `{ state: 'answered', open: openQuestions(r.questions) }`.

`answer` starts no session, makes no branch and reads no seat file and no config. A questions file that cannot be read makes `readQuestions` throw, and `answer` lets that error through.

`main(args)`:

- The arguments are read as today, and that part of `main` stays as it is: fewer than three arguments, a plan id or a question id that does not match `^[a-z0-9][a-z0-9.-]*$`, or `--accept` together with anything else, give `usage: selfwind answer <plan> <question id> <text> | --accept` on standard error and exit 2. The plan may be given as a path to its plan file, with either kind of slash: `plans\p1.md` means `p1`. The words after the question id, joined with one space, are the text; `--accept` alone means `text` is `null`.
- It calls `answer` with the working directory as the root.
- A refusal writes its `detail` and a line break to standard error and gives 1. An error that is thrown writes its message and a line break to standard error and gives 1.
- Otherwise it prints lines to standard output and gives 0. First, on a line of its own in the code: ``log(`answered ${planId} ${questionId}`);``. Then, when no question of the plan is open: `ready <plan id>: selfwind queue carries it on`. Otherwise, for each open question in the order of the file, the two lines `parked <plan id> <question id>: <question>` and `recommendation: <recommendation>`, and after the last of them one line, with the words in angle brackets as they stand here: `answer: selfwind answer <plan id> <question id> <text> | --accept`, where only `<plan id>` is filled in.

The pin of `answer-writes` changes the line `writeQuestions(root, planId, r.questions);`. The pin of `answer-command-says` changes the line ``log(`answered ${planId} ${questionId}`);``.

Tests, in the new file `test/answer.test.ts`. Each line is one test; its name starts with the words in quotes. A repo is made as `makeRepo` makes one. An open question is `{ id, question: 'Q <id>?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null }`. A test of the command runs the real entry point with an isolated home, as `cliAt` does.

- `answer records: the answer is written, one human step is logged and nothing is carried`: the repo holds the committed plan `plans/p1.md` (the text of `planOne()`), a questions file with `q1` and `q2` open, and a `selfwind.config.json` with the text `{`, which shows that no config is read. `answer` for `q1` with the text `yes` and `now: () => 5` returns `{ state: 'answered', open }` where `open` holds `q2` only. The file has `q1` with the answer `yes` and `answered_at` 5. The ledger has one line of kind `touch`, with `what` equal to `answer q1`, and no line of kind `session`. No branch `selfwind/p1` exists, and `statusOf(root)` gives `p1` as `Needs answer`. After `answer` for `q2` the result has an empty `open` and `statusOf(root)` gives `p1` as `Ready`.
- `answer accept: a text of null takes the recommendation`: `answer` for `q1` with `text: null` stores `A` as the answer.
- `answer refuses: an unknown question, an answered question and no questions file change nothing`: the results are `{ state: 'refused', detail: 'unknown question nope' }`, `{ state: 'refused', detail: 'already answered: q1' }` and `{ state: 'refused', detail: 'unknown question q1' }`; the questions file is byte for byte as it was, or still missing, and the ledger has no touch.
- `answer throws on a questions file that cannot be read`: with `{}` as the file, the call throws an error whose message starts with `cannot read plans/p1.questions.json`.
- `the answer command prints answered and ready after the last open question`: with `q1` as the only open question, `answer p1 q1 yes` exits 0 and standard output is exactly `answered p1 q1\nready p1: selfwind queue carries it on\n`. The isolated home holds the file `.selfwind/seats.json` with the text `{`, which shows that no seat file is read.
- `the answer command lists what is still open`: with `q1`, `q2` and `q3` open, `answer p1 q1 two words` exits 0, standard output is exactly `answered p1 q1\nparked p1 q2: Q q2?\nrecommendation: A\nparked p1 q3: Q q3?\nrecommendation: A\nanswer: selfwind answer p1 <question id> <text> | --accept\n`, and the file has the answer `two words`.
- `the answer command takes --accept and a plan file path`: with `q1` and `q2` open, `answer plans\p1.md q1 --accept` exits 0 and the file has the answer `A` for `q1`; then `answer plans/p1.md q2 yes` exits 0 and the file has the answer `yes` for `q2`.
- `the answer command exits 1 on a refusal`: `answer p1 nope yes` exits 1, standard error holds `unknown question nope` and standard output is empty.
- `the answer command exits 1 on a questions file that cannot be read`: with `{}` as the file, exit 1 and standard error holds `cannot read plans/p1.questions.json`.
- `the answer command exits 2 with its usage`: for `answer p1 q1`, `answer p1 q1 --accept more`, `answer Bad_Id q1 yes` and `answer p1 Bad_Q yes`; standard error holds `usage: selfwind answer <plan> <question id> <text> | --accept`.
- `selfwind with no arguments lists the summary of answer`: it exits 2 and standard error holds the words `answer <plan> <question id> <text> | --accept: write an answer down for the queue`, written out in the test.

### t3

`carry` reads the approvals and the park answer from the questions file and marks them used. `selfwind start "<goal>"` writes the goal down and starts nothing. `selfwind start --plan` goes away. All of it is in `src/cmd/start.ts`.

The imports from `../align.ts` get `approvals`, `markUsed` and `parkAnswers`.

`shipIt`, three changes; the rest of the function stays as it is:

- It loses its last parameter, `approved: string[]`.
- Right after its line ``const planFile = `plans/${planId}.md`;`` come two lines, each on a line of its own: `const given = approvals(readQuestions(root, planId));` and `const approved = given.map((a) => a.gate);`
- Right after its line `const code = await shipPlan({ root, planFile, approved, out });` come two lines, each on a line of its own: `const spent = seen.shipped ? given.map((a) => a.id) : [];` and `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));`

What those lines mean:

- The ship gets the gates of the unused accepted answers in the plan's questions file, as the file is at that moment.
- Every approval the ship was given is marked used when the ship printed its `shipped` line: the merge is on main.
- Otherwise every approval stays unused. A ship that stops before the merge, on a red suite for one, keeps it for the next carry.
- A merge approval and a release approval are never unused at the same moment: the release question is asked only by a ship that printed its `shipped` line, and that ship marks the merge approval used.

`carry`, three changes; the rest of the function stays as it is:

- Its signature becomes `export async function carry(opts: { root: string; planId: string } & Deps): Promise<CarryResult>`.
- The line that starts with `const run = await runPlan(` is replaced by these five lines, each on a line of its own:

```ts
  const parks = parkAnswers(readQuestions(root, planId));
  const last = parks[parks.length - 1];
  const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };
  const run = await runPlan({ root, planFile, start: d.start, seats: d.seats, config: d.config, now: d.now, sleep: d.sleep, log: d.log, answered });
  if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));
```

- Its last line becomes `return shipIt(root, planId, d, ledger);`

What those lines mean:

- The run gets the last unused answer to a park question, with its question. With no such answer it gets none.
- When the run returns, done or parked, every unused answer to a park question is marked used. A used answer is never handed to a run again.
- A run that throws marks nothing: the answer is still there for the next carry.

`startGoal` writes the goal down and nothing more. It replaces the function of that name:

```ts
export async function startGoal(opts: { root: string; goal: string; log?: (line: string) => void }): Promise<{ plan: string }>;
```

1. `const goal = opts.goal.trim();`. An empty goal throws `a goal is needed`, and nothing is written.
2. `const planId = planIdFor(opts.root, goal);`
3. Make `<root>/plans` with its parents, then on a line of its own: ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);``
4. Call `log` with `plan <plan id>`; `log` defaults to a function that does nothing. Return `{ plan: planId }`.

`startGoal` reads no seat file and no config, and starts no session.

`printResult` is removed. The summary becomes `'start "<goal>": write a goal down for the queue'` and `USAGE` becomes `'usage: selfwind start "<goal>"'`.

`main(args)`:

- Exactly one argument that does not start with `--`. Anything else, `--plan <plan id>` too, gives the usage on standard error and exit 2.
- It calls `startGoal` with the working directory as the root and a `log` that writes the line and a line break to standard output. Then, on a line of its own: ``log(`ready ${plan}: selfwind queue carries it on`);``, and it gives 0.
- An error that is thrown, such as `a goal is needed` for a goal of spaces, writes its message and a line break to standard error and gives 1.

The pins change these lines:

- `carry-gate-approved`: `const approved = given.map((a) => a.gate);`
- `carry-approval-kept`: `const spent = seen.shipped ? given.map((a) => a.id) : [];`
- `carry-approval-used`: `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));`
- `carry-park-answer`: `const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };`
- `carry-park-used`: `if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));`
- `start-writes-goal`: ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);``

Changes to the tests that exist in `test/start.test.ts`. Every test not named here keeps its name and its assertions.

- The imports at the top of the file: the one from `../src/align.ts` gets `approvals` and `parkAnswers`, and the type import from `../src/cmd/start.ts` gets `CarryResult` next to `Deps`.

- Two helpers, after `depsOf`. They do what `startGoal` and `answer` did before this plan, so the tests that exist keep their meaning:

```ts
// Writes the goal down and carries the plan, as the queue does.
async function startAndCarry(opts: { root: string; goal: string } & Deps): Promise<{ plan: string; result: CarryResult }> {
  const { goal, ...rest } = opts;
  const { plan } = await startGoal({ root: opts.root, goal, log: opts.log });
  return { plan, result: await carry({ ...rest, planId: plan }) };
}

// Writes the answer down and carries the plan, as the queue does. A refusal comes back as it is.
async function answerAndCarry(opts: { root: string; planId: string; questionId: string; text: string | null } & Deps): Promise<CarryResult | { state: 'refused'; detail: string }> {
  const { questionId, text, ...rest } = opts;
  const r = answer({ root: opts.root, planId: opts.planId, questionId, text, now: opts.now });
  if (r.state === 'refused') return r;
  return carry(rest);
}
```

- Every `await startGoal(` becomes `await startAndCarry(`, except in the test `startGoal refuses a goal of spaces`, which stays as it is.
- Every `await answer(` becomes `await answerAndCarry(`, except in the test whose name starts with `answer refused`, which stays as it is.
- `carry hands its answer to the run` gets a new body, because `carry` takes no `answered` any more. The repo holds `plans/p1.md` and a questions file for `p1` with one record: `{ id: 'park-c1', question: 'Which?', recommendation: 'A', answer: 'split t1', asked_at: 1, answered_at: 2 }`. After `carry({ root, planId: 'p1', ...deps })` the first call of the harness is a lead whose prompt holds `## The owner's answer` and `split t1`.
- `the usage of start and answer exits 2 through the real entry point`: `startUsage` becomes `usage: selfwind start "<goal>"`, and the list of start arguments gets `['start', '--plan', 'p1']`.
- `the answer command through the real entry point parks, writes, and refuses`: the exit code of the first call is 0, not 1, and the first line of its standard output is `answered p1 q1`. The other assertions stay.
- `answer --accept through the entry point takes the recommendation and keeps the open question parked`: both exit codes are 0, not 1. The other assertions stay.
- Two tests are removed, because the command form they test is gone: `start --plan exits 0 and prints shipped for a plan whose branch holds it done` and `start --plan of a plan with no plan file and no goal exits 1 with its error`.

New tests in `test/start.test.ts`. Each line is one test; its name starts with the words in quotes. "Accept" means `answer` with `text: null`. A red suite is the repo's config file written again with `suite` set to a command that exits 1; writing the first text back makes it green again.

- `approval kept: a ship that stops before the merge keeps the approval, and the next carry ships with it`: with the gate `merge`, `startAndCarry` parks on `ship-merge`. Accept it with `answer`, make the suite red and call `carry`: the result is `{ state: 'stopped' }`, the question has no `used_at`, and the newest commit is still `selfwind: plan <plan id>`. Make the suite green and call `carry` again: the result is `{ state: 'shipped' }` and the question has a `used_at` that is a number.
- `approval used: after the ship the accepted answer is used and approves nothing more`: with the gate `merge`, park, then `answerAndCarry` with accept ships. The `ship-merge` question has a `used_at` that is a number, and `approvals(readQuestions(root, id))` is `[]`.
- `release approval: the merge approval is used while the release waits, and the release approval once it ran`: with the gates `merge` and `release` and a release command that writes a file, accept `ship-merge` and carry: the plan parks on `ship-release`, `ship-merge` has a `used_at`, `ship-release` is open and the file is not there. Accept `ship-release` and carry: the plan is shipped, `ship-release` has a `used_at` and the file is there.
- `park answer used: after the run the answer is marked used`: set up as the test `park answer: the answer to a park question reaches the lead before any build`. After `answerAndCarry` for `park-c1`, the question has a `used_at` that is a number and `parkAnswers(readQuestions(root, id))` is `[]`.
- `park again: an answer handed to a run that parks again is used too`: as the test before, with a builder that is never ok. `answerAndCarry` for `park-c1` parks again; `park-c1` has a `used_at` that is a number, and the one open question is `park-c1-2`.
- `park answer spent: a used answer starts no re-plan`: as the new body of `carry hands its answer to the run`, with `used_at: 3` on the record. No call of the harness has a prompt that holds `## The owner's answer`.
- `park answers, two unused: the run gets the last one and both are marked used`: as the new body of `carry hands its answer to the run`, with two answered records and no `used_at`: `park-c1` with the answer `take the first`, then `park-c1-2` with the answer `take the second`. The first call of the harness is a lead whose prompt holds `take the second` and does not hold `take the first`. After the carry both records have a `used_at` that is a number.
- `park answer kept: a run that throws leaves the answer unused`: the plan file `plans/p1.md` is written and not committed, and the questions file holds the answered `park-c1` record. `carry` rejects with `the plan is not committed`, and the record has no `used_at`.
- `start records: the goal is written down, the plan id is logged and nothing else happens`: in an empty directory whose `selfwind.config.json` holds `{`, `startGoal` with the goal `  Add a thing  ` returns `{ plan: '0001-add-a-thing' }`, the file `plans/0001-add-a-thing.goal.txt` holds `Add a thing\n`, `log` got exactly the one line `plan 0001-add-a-thing`, `plans` holds no other file and `.selfwind` does not exist.
- `the start command writes the goal down, prints two lines and exits 0`: through the real entry point in an empty directory, `start "Add a thing"` exits 0, standard output is exactly `plan 0001-add-a-thing\nready 0001-add-a-thing: selfwind queue carries it on\n`, the goal file is there and `.selfwind` does not exist. The isolated home holds the file `.selfwind/seats.json` with the text `{`, which shows that no seat file is read.
- `the start command exits 1 for a goal of spaces`: `start "   "` exits 1, standard error holds `a goal is needed` and no `plans` directory is made.
- `selfwind with no arguments lists the new summary of start`: it exits 2 and standard error holds the words `start "<goal>": write a goal down for the queue`, written out in the test.

### t4

`README.md`: three lines are yours to change.

The three lines of the block below take the place of the three lines of the README that start with `` - `selfwind start "<goal>"` ``, with `` - `selfwind queue` `` and with `` - `selfwind answer <plan> ``. Each stands where its old line stood: the start line right before the queue line, and the answer line right after the line that starts with `` - `selfwind add <plan file>` ``. Each is one line of the file, exactly as it stands in the block, starting with its `- `.

```text
- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.
- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.
- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.
```

The pin of `readme-start` changes the line of `selfwind start`. The pin of `readme-answer` changes the line of `selfwind answer`.

Tests, in the new file `test/readme.test.ts`. Each line is one test; its name starts with the words in quotes. The tests read the real `README.md`, one directory up from the test file, after turning `\r\n` into `\n`. Each test holds its whole line as a constant.

- `readme start line: start writes a goal down and the queue builds it`: exactly one line starts with `` - `selfwind start "<goal>"` ``, it equals the first line of the block, and the line after it is the queue line.
- `readme answer line: answer writes down and the queue carries the plan on`: exactly one line starts with `` - `selfwind answer <plan> ``, it equals the third line of the block, and the line before it starts with `` - `selfwind add <plan file>` ``.
- `readme queue line: the queue carries every ready plan and plans a goal`: exactly one line starts with `` - `selfwind queue` ``, it equals the second line of the block, and the line after it starts with `` - `selfwind plan "<idea>" [--print]` ``.
- `readme: start --plan is named nowhere`: no line of the file holds `start --plan`.

## Checkpoints

```json
[
  {"id":"c1","title":"Answers on disk","delivers":"`selfwind answer` and `selfwind start` write down and return, and `selfwind queue` carries the plan on with the approval or the answer it reads from the questions file.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),repo=path.join(dir,'repo');fs.mkdirSync(home);fs.mkdirSync(repo);const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'start','Add a thing'],{cwd:repo,env,encoding:'utf8'});const ok=r.status===0&&fs.existsSync(path.join(repo,'plans','0001-add-a-thing.goal.txt'))&&!fs.existsSync(path.join(repo,'.selfwind'));process.stdout.write(r.stdout+r.stderr);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"cd645fcc96bcade7647cae944ff5d944292d2516","evidence":"2026-11-30T21:25:44.573Z: 15 of 15 criteria proved. Tokens 3373817, wall clock 560 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1, t2 and t4 run side by side. t3 waits for t1 and t2: it calls the functions t1 adds, and its tests call the `answer` that t2 rewrites.
2. While t2 builds, the tests of `test/start.test.ts` do not fit the new `answer` yet. That is expected: t2 runs `test/answer.test.ts` only, and t3 brings `test/start.test.ts` in line.
3. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
4. The `use` command runs `selfwind start "Add a thing"` through the real entry point in an empty temp directory, with the home directory pointed at another empty one. It passes when the command exits 0, the goal file is there and no `.selfwind` directory was made, which shows that nothing was carried. On the code of before this plan the same command exits 1 (tried on 2026-11-30).
5. `node bin/selfwind.ts queue` carries the plan and ships it. That queue runs the code of before this plan until it ends.

## The proof

```json
[
  {"id":"questions-used-field","task":"t1","claim":"A questions file may hold used_at on an answered question, and is read as it is.","test":["node","--test","--test-name-pattern","used_at: a file with a used answer","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Refuse used_at as an unknown field.","find":"const extra = Object.keys(item).filter((k) => !QUESTION_KEYS.includes(k) && k !== 'used_at');","replace":"const extra = Object.keys(item).filter((k) => !QUESTION_KEYS.includes(k));"},"status":"passed","evidence":"2026-11-30T21:22:01.814Z test 137 ms, changed run exit 1"},
  {"id":"approvals-accepted","task":"t1","claim":"Only an answer that is the question's recommendation approves a gate.","test":["node","--test","--test-name-pattern","approvals: an answer in words","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Let any answer to a gate question approve its gate.","find":"if (q.answer !== q.recommendation) continue;","replace":"if (q.answer === null) continue;"},"status":"passed","evidence":"2026-11-30T21:22:02.051Z test 116 ms, changed run exit 1"},
  {"id":"approvals-unused","task":"t1","claim":"An approval that was used approves nothing.","test":["node","--test","--test-name-pattern","approvals: a used answer","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Let a used answer approve its gate again.","find":"if (m === null || !unused(q)) continue;","replace":"if (m === null || q.answer === null) continue;"},"status":"passed","evidence":"2026-11-30T21:22:02.285Z test 117 ms, changed run exit 1"},
  {"id":"park-answers-only","task":"t1","claim":"Only an unused answer to a park question is a park answer.","test":["node","--test","--test-name-pattern","park answers: the unused answers","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Take the answer to any question as a park answer.","find":"return questions.filter((q) => q.id.startsWith('park-') && unused(q));","replace":"return questions.filter((q) => unused(q));"},"status":"passed","evidence":"2026-11-30T21:22:02.523Z test 116 ms, changed run exit 1"},
  {"id":"mark-used-named","task":"t1","claim":"Marking gives the named unused answers a used_at and changes nothing else.","test":["node","--test","--test-name-pattern","mark used: the named unused answers","test/align.test.ts"],"mutation":{"file":"src/align.ts","intent":"Mark no answer used.","find":"return questions.map((q) => (ids.includes(q.id) && unused(q) ? { ...q, used_at: now } : q));","replace":"return questions.map((q) => q);"},"status":"passed","evidence":"2026-11-30T21:22:02.759Z test 117 ms, changed run exit 1"},
  {"id":"answer-writes","task":"t2","claim":"The answer function writes the answer to the questions file and carries nothing.","test":["node","--test","--test-name-pattern","answer records","test/answer.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Write no answer to the questions file.","find":"writeQuestions(root, planId, r.questions);","replace":"writeQuestions(root, planId, readQuestions(root, planId));"},"status":"passed","evidence":"2026-11-30T21:22:03.453Z test 355 ms, changed run exit 1"},
  {"id":"answer-command-says","task":"t2","claim":"The answer command says that the answer is written and that the queue carries the plan on.","test":["node","--test","--test-name-pattern","the answer command prints answered and ready","test/answer.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Do not print the answered line.","find":"log(`answered ${planId} ${questionId}`);","replace":"void 0;"},"status":"passed","evidence":"2026-11-30T21:22:04.249Z test 385 ms, changed run exit 1"},
  {"id":"carry-gate-approved","task":"t3","claim":"A gate the owner accepted is approved for the carry that comes next, whoever starts it.","test":["node","--test","--test-name-pattern","gate answer","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Approve no gate, whatever the questions file holds.","find":"const approved = given.map((a) => a.gate);","replace":"const approved = [] as string[];"},"status":"passed","evidence":"2026-11-30T21:22:08.177Z test 2107 ms, changed run exit 1"},
  {"id":"carry-approval-kept","task":"t3","claim":"An approval stays unused while the ship stops before the merge.","test":["node","--test","--test-name-pattern","approval kept","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Mark an approval used although the ship printed no shipped line.","find":"const spent = seen.shipped ? given.map((a) => a.id) : [];","replace":"const spent = given.map((a) => a.id);"},"status":"passed","evidence":"2026-11-30T21:22:11.779Z test 2048 ms, changed run exit 1"},
  {"id":"carry-approval-used","task":"t3","claim":"An approval whose step is done is marked used in the questions file.","test":["node","--test","--test-name-pattern","approval used","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Write no used approval to the questions file.","find":"if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));","replace":"if (spent.length < 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));"},"status":"passed","evidence":"2026-11-30T21:22:15.549Z test 1814 ms, changed run exit 1"},
  {"id":"carry-park-answer","task":"t3","claim":"The answer to a park question reaches the lead on the carry that comes next.","test":["node","--test","--test-name-pattern","park answer: the answer to a park question","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Hand no answer to the run.","find":"const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };","replace":"const answered = undefined;"},"status":"passed","evidence":"2026-11-30T21:22:19.223Z test 1901 ms, changed run exit 1"},
  {"id":"carry-park-used","task":"t3","claim":"A park answer is marked used once the run returned.","test":["node","--test","--test-name-pattern","park answer used","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Leave a park answer unmarked after the run.","find":"if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));","replace":"if (parks.length < 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));"},"status":"passed","evidence":"2026-11-30T21:22:23.036Z test 1906 ms, changed run exit 1"},
  {"id":"start-writes-goal","task":"t3","claim":"The start function writes the goal file and starts nothing.","test":["node","--test","--test-name-pattern","start records","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Write no goal file.","find":"writeFileSync(join(opts.root, goalFile(planId)), `${goal}\\n`);","replace":"void goalFile(planId);"},"status":"passed","evidence":"2026-11-30T21:22:23.339Z test 147 ms, changed run exit 1"},
  {"id":"readme-start","task":"t4","claim":"The README says that start writes a goal down and the queue builds it.","test":["node","--test","--test-name-pattern","readme start line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Say again that start takes a goal to a shipped change.","find":"writes a goal down for the queue and starts nothing itself","replace":"takes a goal to a shipped change: it plans, builds, merges and releases"},"status":"passed","evidence":"2026-11-30T21:22:23.551Z test 106 ms, changed run exit 1"},
  {"id":"readme-answer","task":"t4","claim":"The README says that answer writes down and the queue carries the plan on.","test":["node","--test","--test-name-pattern","readme answer line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Say again that answer carries the plan on itself.","find":"writes the answer to a parked question down and starts nothing itself","replace":"answers a parked question and carries the plan on"},"status":"passed","evidence":"2026-11-30T21:22:23.772Z test 103 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, does the diff of `README.md` show exactly three changed lines, and does any test reach the harness without an isolated home.

Hand over: the plan file and git are the whole state.

Three criteria of earlier plans stop proving, because their pinned lines leave `src/cmd/answer.ts`. This plan carries a criterion for the rule that takes the place of each:

- Plan 0001, `answer-gate` (`const m = text === null ? GATE.exec(questionId) : null;`): now `approvals-accepted` and `carry-gate-approved`.
- Plan 0005, `answer-park-carried` (`return carry({ ...deps, root, planId, approved, answered });`): now `carry-park-answer`.
- Plan 0005, `answer-park-only` (the line that starts with `const answered = questionId.startsWith('park-')`): now `park-answers-only`.

Left out on purpose, with the reason:

- Nothing picks an answered plan up by itself yet. After an answer the owner types `selfwind queue`, as the `ready` line says. The daemon and its signal are later parts, and they change that line.
- `selfwind run` and `selfwind ship` are not changed. They are hand tools for one step. `selfwind run` hands no park answer to the run and marks none used, so the answer is still there for the queue. `selfwind ship` reads no approval from the questions file; `selfwind ship --approve <gate>` stays the way to approve a gate by hand.
- An accepted answer is known by its text: it equals the recommendation. An owner who types the recommendation word for word accepts it. A separate field would be a second truth for the same thing.
- An approval is marked used as soon as the ship printed its `shipped` line, also when main then turned out red and the release never ran. The owner is then asked again. Asking once too often is the safe side.
- `used_at` is set on answers to park questions and to gate questions only. The answers to a lead's own questions are read by every lead that plans the goal, so they are never used up.
- A questions file is written in the root's working tree and committed only together with a plan a lead wrote, as today. Nothing commits an answer or a `used_at`.
- An accepted gate answer from before this plan has no `used_at` and would count as an approval. On 2026-11-30 the files that hold one belong to shipped plans, 0002 and 0003 in this repo, and the queue never carries a shipped plan.
- No test starts a real session, so nothing proves `selfwind queue` with the real harness after an answer. The owner sees it the first time a real plan parks.

Next plans, in order. Each is planned when its turn comes:

1. One builder at a time on this PC: `selfwind queue` refuses while another one runs, in whatever repo, and `selfwind queue --one` carries one plan and stops.
2. The daemon: the list of repos (`selfwind repos`), each with the branch it ships to, and `selfwind daemon`. It looks at every repo when it starts and every five minutes, takes the repos in turn, skips a repo whose root is on another branch and says so, writes a log, and stops cleanly on Ctrl+C.
3. The signal: `selfwind add`, `answer`, `start` and `repos add` tell the daemon at once, so it starts within seconds.
4. One overview over all repos: `selfwind status --all`.
5. Selfwind builds in a folder of its own on the branch the repo ships to, so the folder the owner works in is left alone. The skip of part 2 stays as a safeguard.

## Replaced

- questions-used-field, replaced by 0027-manual-actions-a-plan-can-name-steps: A questions file may hold used_at and action on a question, and is read as it is.
- readme-start, replaced by 0023-readme-short: The line that start writes a goal down and the queue builds it now stands in docs/commands.md, which commands-lines holds.
- readme-answer, replaced by 0023-readme-short: The line that answer writes the answer down and the queue carries the plan on now stands in docs/commands.md, which commands-lines holds.
