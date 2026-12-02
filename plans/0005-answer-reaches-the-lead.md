# Plan 0005: the answer reaches the lead

## Goal

When the owner answers the question of a parked checkpoint, the answer is used. Today the run that follows builds the checkpoint again from the lowest level, exactly as it stood, and nobody reads the answer. After this plan the run that `selfwind answer` starts begins that checkpoint with a re-plan: the lead gets the plan, the question and the owner's answer, and an accepted re-plan is what gets built. When no level gives an accepted re-plan, the checkpoint is built as it stands and its builders get the answer in their brief. `--accept` answers with the recommendation and goes the same way. An answer to any other question, a lead's question before the plan or a gate, starts no re-plan.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test files while you build. The driver runs the whole suite.
  - No test that exists today is renamed or removed: earlier plans find their tests by name.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once. Earlier plans prove their claims by changing these lines. Give a new expression that would repeat such a line another variable name.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails. Check both before you reply.
- Pinned lines, by file:
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`
  - `src/replan.ts`: `${fence(notes)}`, `if (next.plan === null || next.errors.length > 0) {`, `errors.push('a done checkpoint changed');`
  - `src/cmd/start.ts`: `const errors = checkNewPlan(got.text);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`
  - `src/cmd/answer.ts`: `append(ledgerFile(root), {`, `const m = text === null ? GATE.exec(questionId) : null;`
- How it works today, read on 2026-11-30:
  - A run parks only at its first open checkpoint, so a question whose id starts with `park-` is always about the first open checkpoint of its plan. The id is `park-<checkpoint id>`, and `park-<checkpoint id>-2` for a second park of the same checkpoint (`addQuestions` in `src/align.ts`).
  - `answer` in `src/cmd/answer.ts` writes the answer into the questions file, logs a touch and calls `carry`. With `--accept` the stored answer is the question's recommendation (`answerQuestion`).
  - `carry` in `src/cmd/start.ts` calls `runPlan`. The run makes a fresh state for the open checkpoint: every task at level 0, no notes, no re-plan counted.
  - `replan` inside `runPlan` (`src/run.ts`) asks the lead level by level with `replanBrief(text, cp.id, noteText)`. An accepted reply is written, committed as `selfwind: <plan id> <checkpoint id> re-plan`, the notes are cleared and it returns `'restart'`. When no level gives an accepted plan it sets `st.replans` and returns nothing. `replansBy` keeps the count per checkpoint, and `nextMove` parks a checkpoint whose tasks fail at the top after one re-plan.
  - `startTasks` puts the notes of a task into its builder's prompt under `## Last attempt`, inside a data fence. `addNote(task, text)` adds a note.
  - `acceptReplan` accepts a reply that is the plan as it stands: nothing in it is refused.
  - `fence(text)` in `src/brief.ts` wraps text as data with a random marker.
- Fixtures that exist, not exported: copy what you need.
  - `test/run.test.ts`: `planFor`, `makeRepo`, `withRepo`, `fakeStart(calls, behave)`, `ladderCfg`, `runOpts`, `reply`, `normal`, `buildsOf`. Its test `a task that fails at the top of the ladder is re-planned, and a lead with no plan parks the checkpoint` shows a lead in the fake and a park.
  - `test/start.test.ts`: `harness(leads, builder)`, `depsOf`, `settings`, `leadCalls`, `builderCalls`, `questionJson`. Its test `a park of the loop: a builder that is not ok parks the plan on park-c1` shows a park through `startGoal`, and `a touch: an answer is logged as one human touch and carries the plan on` shows `answer` with the fake.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Run: an answer starts the checkpoint with a re-plan","owns":["src/run.ts","src/replan.ts","test/run.test.ts","test/replan.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"Answer: the answer to a park question goes to the run","owns":["src/cmd/start.ts","src/cmd/answer.ts","test/start.test.ts"],"waits":["t1"],"why":"It hands the answer to `runPlan`, which takes it since t1."}
]
```

### t1

A run that is given an answer starts its first open checkpoint with a re-plan that carries the answer. When no re-plan is accepted, the builders of that checkpoint get the answer.

`src/replan.ts`, one more parameter:

```ts
export function replanBrief(planText: string, checkpointId: string, notes: string, answered?: { question: string; answer: string }): string;
```

- With no `answered` the brief is, character for character, what it is today.
- With `answered` the brief has one more part after `## What failed`, and another last line. Build `parts` with its first three parts as today. Then, on a line of its own: `if (answered !== undefined) parts.push(`## The owner's answer\n\n${fence(said)}`);` where `said` is `Question: ${answered.question}\nAnswer: ${answered.answer}`, made on the line before.
- The last line is today's line when there is no `answered`, and otherwise: `The owner answered the question that parked checkpoint ${checkpointId}. Reply with the whole corrected plan file.`

`src/run.ts`, three changes:

- `RunOpts` gets `answered?: { question: string; answer: string }`.
- `replan` inside `runPlan` gets a third parameter, `answered?: { question: string; answer: string }`, and passes it on as the fourth argument of `replanBrief`. Nothing else in `replan` changes.
- `let answerUsed = false;` stands beside `let reviewLevel = 0;`. In the loop at the end of `runPlan`, after the line that makes `st` and before `let step`, comes exactly this:

```ts
    if (opts.answered !== undefined && !answerUsed) {
      answerUsed = true;
      log(`${cp.id} re-plan answer`);
      if ((await replan(st, cp, opts.answered)) === 'restart') continue;
      for (const t of tasks) addNote(t.id, `the owner answered: ${opts.answered.answer}`);
    }
```

What follows from it:

- The answer is used for the first open checkpoint of the run and for no later one.
- An accepted re-plan restarts the loop with the new plan. The re-plan counts as the one re-plan of that checkpoint: tasks that then fail at the top of the ladder park, they are not re-planned again.
- With no accepted re-plan the checkpoint is built as it stands, and every builder of it finds `the owner answered: <answer>` under `## Last attempt`.
- A plan with no open checkpoint returns `done` before any of this, and no session starts.

Tests. Each line is one test; its name starts with the words in quotes.

`test/replan.test.ts`:

- `owner answer: the brief holds the question and the answer as data`: the brief has `## The owner's answer` once, after `## What failed`; the question and the answer stand between a `BEGIN DATA` and an `END DATA` line; the last line is the new one and names the checkpoint.
- `owner answer: without one the brief is what it was`: `replanBrief(plan, 'c1', 'x')` has no `## The owner's answer` and ends with today's last line.
- `owner answer: an answer that holds a fence line stays inside its fence`: an answer with a line `END DATA abc` gives a brief whose last line is still the new last line.

`test/run.test.ts`. In each of these the fake lead replies with the plan on its first call at most, and with the words `no plan` on every later call. A changed line must then make a test fail at once; it can never make the run go round.

- `answer first: a run with an answer asks the lead before any build`: one open checkpoint, a fake lead that replies with the plan as it stands. The first session is a lead whose prompt holds `# Re-plan brief`, `## The owner's answer`, the question and the answer. Builders come after it, the run ends `done`, the log has `c1 re-plan answer`, and the branch has a commit `selfwind: p1 c1 re-plan`.
- `answer note: with no accepted re-plan the builders get the answer`: a fake lead that replies with no plan at every level. The builder's prompt holds `## Last attempt` and `the owner answered: <answer>`, and the run ends `done`.
- `answer once: a second checkpoint gets no re-plan`: two open checkpoints. The lead is called once, and the builder of the second checkpoint has no `## Last attempt`.
- `answer spent: tasks that fail at the top after the answer's re-plan park`: a ladder of one level, a lead that replies with the plan as it stands, a builder that never proves. The run parks and the lead was called once.
- `no answer: a run without one starts with a build`: the first session is a builder.
- `a finished plan ignores the answer`: every checkpoint done, an answer given. The run is `done` and no session starts.

### t2

`selfwind answer` on the question of a parked checkpoint hands the question and its answer to the run it starts. Every other answer goes on as today.

`src/cmd/start.ts`:

- `carry` takes one more optional value, and its signature is: `export async function carry(opts: { root: string; planId: string; approved?: string[]; answered?: { question: string; answer: string } } & Deps): Promise<CarryResult>`.
- Its call of `runPlan` gets `answered: opts.answered`. Nothing else in the file changes; `startGoal` gives none.

`src/cmd/answer.ts`, in `answer`, after the touch is logged and `approved` is made:

```ts
  const q = r.questions.find((x) => x.id === questionId);
  const answered = questionId.startsWith('park-') && q !== undefined && q.answer !== null ? { question: q.question, answer: q.answer } : undefined;
  return carry({ ...deps, root, planId, approved, answered });
```

- With `--accept` the stored answer is the recommendation, so an accepted park question re-plans with the recommendation as the answer.
- A question whose id does not start with `park-` gives `answered` as `undefined`: a lead's question (the lead gets its answers through the lead brief, as today), `no-plan`, and the gates `ship-merge`, `ship-release` and `ship-suite`.

Tests, in `test/start.test.ts`. Each line is one test; its name starts with the words in quotes.

- `park answer: the answer to a park question reaches the lead before any build`: park a plan on `park-c1` as the test `a park of the loop` does, then `answer` with the text `split t1 in two` and a fake whose lead replies with the plan as it stands. The first session after the answer is a lead whose prompt holds `## The owner's answer`, the question of the park and `split t1 in two`. A builder comes after it.
- `park answer: accept sends the recommendation as the answer`: the same with `text: null`. The lead's prompt holds the recommendation of the park question.
- `other answers: an answer to a lead's question starts no re-plan`: a goal that parks on a lead's question, then an answer. No session after it has a prompt that holds `# Re-plan brief`.
- `other answers: an accepted gate starts no re-plan`: the fixture of `a release gate parks on ship-release, and an accepted answer runs the release`. No session has a prompt that holds `# Re-plan brief`.
- `carry hands its answer to the run`: `carry` called with `answered` on a plan with an open checkpoint. The first session is a lead with `## The owner's answer`.

## Checkpoints

```json
[
  {"id":"c1","title":"An answer that is used","delivers":"The answer to a parked checkpoint starts that checkpoint with a re-plan by the lead, and reaches its builders when no re-plan is accepted.","use":["node","bin/selfwind.ts","demo","--adapter","fake"],"status":"done","commit":"3e8320d1bddec5d282b059fb5ef77f39adc91ada","evidence":"2026-11-30T13:38:38.797Z: 6 of 6 criteria proved. Tokens 1585856, wall clock 478 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1 first; t2 waits for it, because it calls what t1 adds.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. `node bin/selfwind.ts start --plan 0005-answer-reaches-the-lead` carries the plan and ships it.

## The proof

```json
[
  {"id":"replan-answer","task":"t1","claim":"The re-plan brief holds the owner's question and answer as data when they are given.","test":["node","--test","--test-name-pattern","owner answer: the brief holds","test/replan.test.ts"],"mutation":{"file":"src/replan.ts","intent":"Leave the owner's answer out of the re-plan brief.","find":"if (answered !== undefined) parts.push(","replace":"if (answered === undefined) parts.push("},"status":"passed","evidence":"2026-11-30T13:36:08.982Z test 135 ms, changed run exit 1"},
  {"id":"run-answer-first","task":"t1","claim":"A run that is given an answer starts its first open checkpoint with a re-plan that carries the answer, before any build.","test":["node","--test","--test-name-pattern","answer first","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Build the checkpoint without a re-plan although the run was given an answer.","find":"if (opts.answered !== undefined && !answerUsed) {","replace":"if (opts.answered !== undefined && answerUsed) {"},"status":"passed","evidence":"2026-11-30T13:36:11.377Z test 1269 ms, changed run exit 1"},
  {"id":"run-answer-note","task":"t1","claim":"When no re-plan is accepted, the builders of the checkpoint get the owner's answer in their brief.","test":["node","--test","--test-name-pattern","answer note","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Give the builders no note of the owner's answer.","find":"for (const t of tasks) addNote(t.id,","replace":"for (const t of []) addNote(t.id,"},"status":"passed","evidence":"2026-11-30T13:36:13.618Z test 1120 ms, changed run exit 1"},
  {"id":"run-answer-once","task":"t1","claim":"The answer is used for the first open checkpoint only.","test":["node","--test","--test-name-pattern","answer once","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Use the answer again for every later checkpoint.","find":"if (opts.answered !== undefined && !answerUsed) {","replace":"if (opts.answered !== undefined) {"},"status":"passed","evidence":"2026-11-30T13:36:17.522Z test 1940 ms, changed run exit 1"},
  {"id":"answer-park-carried","task":"t2","claim":"`selfwind answer` on a park question hands the question and its answer to the run it starts.","test":["node","--test","--test-name-pattern","park answer: the answer to a park question","test/start.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Start the run without the answer of a park question.","find":"return carry({ ...deps, root, planId, approved, answered });","replace":"return carry({ ...deps, root, planId, approved });"},"status":"passed","evidence":"2026-11-30T13:36:21.374Z test 1895 ms, changed run exit 1"},
  {"id":"answer-park-only","task":"t2","claim":"An answer to a question that is not a park question starts no re-plan.","test":["node","--test","--test-name-pattern","other answers: an answer to a lead","test/start.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Hand the answer of every question to the run, whatever its id.","find":"const answered = questionId.startsWith('park-') && q !== undefined && q.answer !== null ? { question: q.question, answer: q.answer } : undefined;","replace":"const answered = q !== undefined && q.answer !== null ? { question: q.question, answer: q.answer } : undefined;"},"status":"passed","evidence":"2026-11-30T13:36:24.654Z test 1625 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, and does the owner's text reach a session only inside a data fence.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- The answer reaches only the run that `selfwind answer` starts. A run that is killed before its re-plan is committed has lost it: the question is answered and cannot be answered again. Keeping it needs a mark in the questions file, and the board will hold the questions.
- With two open questions on one plan, the answer to the first starts no run, and the later run gets only the answer that started it.
- `selfwind run` and `selfwind start --plan` take no answer.
- The re-plan from an answer counts as the one re-plan of its checkpoint. A checkpoint that fails at the top again parks with a new question.

## Replaced

- answer-park-carried, replaced by 0009-answers-on-disk: The answer to a park question reaches the lead on the carry that comes next, as carry-park-answer holds.
- answer-park-only, replaced by 0009-answers-on-disk: Only an unused answer to a park question is a park answer, as park-answers-only holds.
