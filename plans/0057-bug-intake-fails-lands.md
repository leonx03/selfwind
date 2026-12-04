# Bug: an intake whose direction breaks a limit fails instead of being repaired

## Goal

When the intake agent writes a direction that breaks a limit of the direction check, such as a title of more than 8 words or a summary of more than 400 characters, the intake should repair it without the owner and reach `waiting` for the yes. Today it ends as a failed card on the board.

The cause sits in two places:

- `src/intake.ts:302`. The retry prompt is the opening plus `It did not pass the check: <errors>`. The retry is a new session, so it never sees the reply it has to repair. It writes a whole new direction and can break the same limits again, and line 310 then settles the intake as failed. The screenshot shows this: the shape already names the 8 words of a title, and the second reply still broke them.
- `src/direction.ts:18-32`. `DIRECTION_SHAPE` leaves out limits that `checkDirection` enforces:
  - the 80 characters of a title (line 79);
  - the 400 characters of a summary (line 85);
  - the 60 characters of an option (line 146);
  - the 300 characters of every other text (line 50);
  - the ranges of a card's progress (lines 101-104).

The fix has three parts, one per task:

1. The retry prompt of the direction step carries the rejected reply next to the check errors and asks the session to fix only what failed.
2. `DIRECTION_SHAPE` names every limit the check enforces, and one test keeps the shape and the check in step.
3. `selfwind plan --show` asks a terminal session for the same repair when its direction file fails the check. The terminal brief gets the new shape lines with no change, because `opening` in `src/cmd/plan.ts` spreads `DIRECTION_SHAPE`.

The code settles both open points of the goal as advised:

- **A repaired reply that still fails.** The intake stays failed after one retry, as today. There is no third try and the factory trims nothing. The failed card already has a Retry button next to Remove: `failedRow` in `src/board.ts` got it with plan 0058, after commit 5b6401d of the report. The `retry` action of `boardIntake` runs the direction step again. Nothing on the board changes.
- **How the retry starts.** It is a new session with the last reply in its prompt. `runSession` only starts new sessions, and the intake has no resume.

Left alone: the limits themselves, the goals step and its check, the board card and its layout, and `skills/plan/SKILL.md`.

Done when `npm test` passes, including:

- a test where a first reply with a too long summary and a fixed second reply end in state `waiting`;
- a test that the retry prompt holds the rejected reply and the errors;
- a test that fails when the check holds a limit the shape does not name.

## Read first

- `src/intake.ts`:
  - `direction` (lines 291-315): the first session, the check with `directionOf`, the one retry on line 302, and the failed settle on line 310.
  - `boardOpening` (line 160) and `goalsPrompt` (line 164), which wraps the direction in `fence`.
- `src/brief.ts`: `fence` (line 82) gives four lines: one sentence, `BEGIN DATA <marker>`, the text, `END DATA <marker>`. The marker is random on each call. A blank text gives an empty line between the `BEGIN DATA` and `END DATA` lines.
- `src/direction.ts`:
  - `DIRECTION_SHAPE` (lines 18-32).
  - The limits of the check: `str` with its default of 300 (line 50), `title` (78-82), `summary` (84-88), `progress` (98-107), the card text of 40 (line 112), the option of 60 (line 146), and the list sizes in `CHECKS` (152-164).
  - The check words a broken limit in five ways after the path: `is longer than N characters`, `has more than N words`, `has more than N sentences`, `must have A to B items` and `must be an integer from A to B`. For a card's `done` the last one reads `must be an integer from 0 to total`.
- `src/cmd/plan.ts`: `opening` (line 29) and `showDirection` (lines 67-82).
- `test/intake.test.ts`: the helpers `withHome`, `reply`, `scripted`, `rig`, `newIdea`, and the constants `EXAMPLE`, `EXAMPLE_JSON`, `VALID`. `VALID` pretty-prints the json with an indent of 2; `EXAMPLE_JSON` is compact. The three tests named `intake json retry:` stay unchanged and must still pass.
- `test/direction.test.ts`: `SHAPE`, `fresh`, and the test `direction idea shape:`.
- `test/plan-cmd.test.ts`: the tests named `show entry:`.
- Pinned lines: criteria of older plans pin texts in the three source files. `plans record` in `test/plans-record.test.ts` checks that each one still stands exactly once in its file. This plan replaces none of them, so no older plan gets a Replaced line. Keep each pinned text once and write none of them a second time. The ones next to the change:
  - `src/intake.ts`:
    - `const again = await runSession(root, id, ` (0051 intake-json-retry)
    - ``{ state: 'failed', error: `the direction does not pass the check: ${got.error}` }`` (0051 intake-json-retry-fail)
    - `direction: JSON.stringify(got.direction), error: null` (0051 intake-json-stored)
    - `...DIRECTION_SHAPE,` (0051 intake-json-brief)
    - Keep the variable names `first`, `again` and `got` in `direction`: the replace texts of these pins use them.
  - `src/direction.ts`:
    - `the idea in at most 8 words.` (0051 dir-shape)
    - `Every text except idea is one line and in English` (0053 shape-except-idea)
    - Every pin inside the check stays, because the check does not change.
  - `src/cmd/plan.ts`:
    - `if ('error' in got) {` (0051 show-entry-refuse)
    - `directionText(got.direction)` (0051 show-entry-text)

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The retry of a direction carries the rejected reply and asks to fix only what failed","owns":["src/intake.ts","test/intake.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"DIRECTION_SHAPE names every limit of the check, and one test keeps the two in step","owns":["src/direction.ts","test/direction.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"selfwind plan --show asks a terminal session to fix only what failed","owns":["src/cmd/plan.ts","test/plan-cmd.test.ts"],"waits":[],"why":""}
]
```

### t1

The screenshot of the failed card the owner saw, with the errors of the second reply:

Image: C:\src\selfwind\.selfwind\attachments\0057-bug-intake-fails-lands\goal-1.png

Signature, exported from `src/intake.ts`:

- `export function retryPrompt(prompt: string, reply: string, error: string): string`

It returns this text, which ends with one line break:

```text
<prompt>
## Your last reply

<fence(reply)>

It did not pass the check: <error>

Fix only what failed and keep the rest as it is. Reply again with the whole direction in one fenced block with the info word json, and nothing else.
```

Rules:

- `direction` calls `retryPrompt(prompt, first.text, got.error)` for the one retry. The line still starts with `const again = await runSession(root, id, `.
- `prompt` is the same string the first session got. Plan 0055, which is not built yet, relies on that and on the heading of the retry part. Keep both.
- The reply goes in as it is, inside `fence`, as `goalsPrompt` does with the direction. A blank reply goes in blank. There is no cap on its length: the prompt reaches the session through stdin.
- Nothing else in `direction` changes:
  - There is exactly one retry.
  - A second reply that fails settles the record as failed with `the direction does not pass the check: <error>`.
  - A retry session that is not ok settles it with the session line of today.

Add two tests to `test/intake.test.ts`. Change no existing test.

**Test 1, the reproducing test.** Its name starts with `intake repair:`. Suggested name: `intake repair: a first reply with a too long summary and a fixed second reply leave a waiting record, and the retry prompt holds the rejected reply and its errors`.

1. `long` is `EXAMPLE` with a summary of 401 times `a`. `bad` is a fenced json block that holds the compact `JSON.stringify(long)`, with no indent: ``` `\`\`\`json\n${JSON.stringify(long)}\n\`\`\`` ```. Unlike `VALID`, it does not pretty-print, so the compact text stands in the reply as it is.
2. Script `reply(bad)` and then `reply(VALID)`, and run `newIdea`.
3. Assert:
   - `s.calls.length` is 2.
   - The record has state `waiting`, direction `EXAMPLE_JSON` and error `null`.
   - `s.calls[1].prompt` starts with `s.calls[0].prompt`.
   - The rest of the second prompt, after the first prompt, holds these in this order:
     1. the heading of the retry part;
     2. a line that starts with `BEGIN DATA `;
     3. `JSON.stringify(long)`;
     4. a line that starts with `END DATA `;
     5. `It did not pass the check: summary is longer than 400 characters`;
     6. `Fix only what failed and keep the rest as it is.`

On the current main this test fails, because the second prompt does not hold `JSON.stringify(long)`.

**Test 2.** Its name starts with `intake fix only:`. Suggested name: `intake fix only: retryPrompt puts the fenced reply, the errors and the fix line after the opening`.

- Split `retryPrompt('OPENING\n', 'my reply', 'title has more than 8 words')` on line breaks. It gives 13 lines:
  1. `OPENING`
  2. an empty line
  3. the heading of the retry part
  4. an empty line
  5. a line that starts with `The lines between BEGIN DATA `
  6. `BEGIN DATA <marker>`
  7. `my reply`
  8. `END DATA <marker>`, with the same marker as line 6
  9. an empty line
  10. `It did not pass the check: title has more than 8 words`
  11. an empty line
  12. the whole last line of the text above, from `Fix only` to `nothing else.`
  13. an empty line
- A reply of two lines gives 14 lines, with both lines of the reply between the `BEGIN DATA` and `END DATA` lines.

**Test 3, a blank reply.** Its name starts with `intake blank reply:`. Suggested name: `intake blank reply: retryPrompt puts a blank reply in blank between the data lines`.

- Split `retryPrompt('OPENING\n', '', 'the json does not parse')` on line breaks. It gives 13 lines, as in test 2, and line 7, between `BEGIN DATA <marker>` and `END DATA <marker>`, is an empty line.
- Line 10 is `It did not pass the check: the json does not parse`.

**Test 4, no cap.** Its name starts with `intake no cap:`. Suggested name: `intake no cap: retryPrompt keeps a reply of 100000 characters whole`.

- `big` is 100000 times `a`. Split `retryPrompt('OPENING\n', big, 'summary is longer than 400 characters')` on line breaks.
- The line right after the `BEGIN DATA <marker>` line equals `big`, and the line after it is `END DATA <marker>`.

### t2

Only the items of `DIRECTION_SHAPE` change in `src/direction.ts`. `checkDirection` and every limit stay as they are.

The shape becomes these 14 items, word for word. Items 2, 5, 6 and 10 change, and item 14 is new:

```text
The direction is one JSON object. Only title and summary are required; leave out a block you have nothing for. No other key is allowed.
- "title": the idea in at most 8 words. The whole title is at most 80 characters.
- "labels": {"bug": true or false, "plans": the number of plans it becomes, 1 to 9}.
- "idea": the owner's own words, as they wrote them, with their line breaks, at most 300 characters. Cut a longer idea at a word and end it with "…".
- "summary": what changes and why, in at most 2 sentences and at most 400 characters.
- "beforeAfter": {"before": picture, "after": picture}, the screen or the flow now and after. A picture is {"label": text, "lanes": 1 to 4 of {"name": text, "cards": 0 to 6 of {"text": at most 40 characters, "state": "idle", "run" or "wrong", "progress": {"done": 0 to total, "total": 1 to 9}, which is optional}}}.
- "in": what the change covers, 1 to 8 lines.
- "out": what it leaves alone, each with its reason, 1 to 8 lines.
- "doneWhen": what the owner runs or sees when it is done, 1 to 8 lines.
- "openPoints": what you do not know, 1 to 6 of {"question": text, "options": 2 to 4 short answers of at most 60 characters each, "recommended": the index from 0 of the option you advise}.
- "evidence": code refs such as src/status.ts:80 and commits such as commit 1a5defb, 1 to 12, each at most 80 characters.
- "parts": only for an idea too big for one plan: the goals it becomes, 2 to 9 lines, in build order.
Every text except idea is one line and in English, with code names in backticks.
A text is at most 300 characters, unless its own line names another limit.
```

Changes to the existing tests in `test/direction.test.ts`, and nothing else in them:

- The `SHAPE` list becomes the 14 items above.
- In `direction idea shape:` the length `13` becomes `14`.

Add one test. Its name starts with `shape in step:`. Suggested name: `shape in step: every limit the check reports stands in the shape line of its key`.

Terms of the test:

- `full` is `fresh()` plus `parts: ['a', 'b']`. The test first asserts that `checkDirection(full)` is empty.
- A path is written as `checkDirection` writes it: `in[0]`, `beforeAfter.after.lanes[0].cards[0].text`.
- The key of a path is the part before its first `.` or `[`.
- The line of a key is the one item of `DIRECTION_SHAPE` that starts with `- "<key>":`. The test asserts there is exactly one.
- A general line is an item of `DIRECTION_SHAPE` that does not start with `- "`.
- A probe is a deep copy of `full` with one value replaced at one path. The test runs `checkDirection` on it and looks at the errors that start with the path and a space.

The test walks `full` and runs these probes. Each probe must give its error, so a check that stops reporting a limit fails the test too.

| Probe | Error after the path | The shape must hold |
|---|---|---|
| Every text, except a card's `state`: 5000 times `a` | `is longer than N characters` | `at most N characters` in the line of its key or in a general line |
| `title`: 40 words `a` | `has more than N words` | `at most N words` in the title line |
| `summary`: 20 times `A.`, joined by a space | `has more than N sentences` | `at most N sentences` in the summary line |
| Every list that has an item: 100 copies of its first item | `must have A to B items` | `A to B` in the line of its key |
| Every number, except `recommended`: 1000 | `must be an integer from X` | `X` in the line of its key |

`N`, `A to B` and `X` are read from the error text. The test holds none of them as its own number.

On the current main this test fails at the title: the check reports 80 characters and no shape line names them.

### t3

`showDirection` in `src/cmd/plan.ts` writes two lines to stderr for a file that fails the check:

```text
the direction does not pass the check: <error>
Fix only what failed in the direction file, keep the rest as it is, and run the show command again.
```

Rules:

- The first line stays as it is today. Stdout stays empty and the exit code stays 1.
- A file that cannot be read keeps its own message alone, without the second line.
- A valid file prints as today.
- `opening` does not change. The terminal brief follows `DIRECTION_SHAPE` by itself, and `show brief:` already checks that.

In `test/plan-cmd.test.ts`, the test `show entry: a file that fails the check exits 1 with the reason on stderr and nothing on stdout` keeps its name. Its expected stderr becomes the two lines above with `the json does not parse` as the error, each ended by a line break.

Add one test. Its name starts with `show entry: a file that cannot be read`. Suggested name: `show entry: a file that cannot be read writes only its own message, without the fix line`.

- Run `plan --show` on a path that does not exist, as the test `show entry: a path that does not exist` does.
- Assert the exit code is 1 and stdout is empty.
- Assert stderr is one line: it is non-empty, ends with one line break, and holds no other line break.
- Assert stderr does not hold `Fix only what failed`.

Change no other test.

## Checkpoints

```json
[
  {"id":"c1","title":"A direction that breaks a limit is repaired without the owner","delivers":"A board intake whose first direction fails the check starts one more session that gets the rejected reply, the errors and the request to fix only what failed, and waits for the yes when the second reply passes. The shape in the board brief and in the terminal brief names every limit of the check, and selfwind plan --show asks a terminal session for the same repair.","use":["node","bin/selfwind.ts","plan","--print","an idea"],"status":"done","commit":"d004d1436ab6b913c3ffd4ce77961e6eb388b92c","evidence":"2026-12-04T19:18:28.359Z: 8 of 8 criteria proved. Tokens 2155999, wall clock 1751 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

One checkpoint with three tasks that run side by side. No task imports anything new from another task's file. The tests of t1 and t3 read `DIRECTION_SHAPE` as it is, whatever its lines are.

On the board, after the fix:

1. The first intake session replies with a direction. `directionOf` checks it.
2. When it fails, one more session starts. Its prompt is the first prompt followed by the rejected reply, the errors and the request to fix only what failed.
3. When the second reply passes, the record turns `waiting` and the card asks for the yes.
4. When it fails again, the record turns `failed` with the errors, as today. The card shows the error with Retry and Remove.

The `use` command prints the terminal brief through the real entry point. Its section on the direction shape shows the 14 lines with the limits.

This plan names no manual action.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A first reply that breaks a limit gets a retry whose prompt holds the rejected reply and its errors, and a fixed second reply leaves the intake waiting.","test":["node","--test","--test-name-pattern","intake repair:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"In direction, hand retryPrompt an empty text instead of first.text, so the retry prompt holds no rejected reply.","find":"retryPrompt(prompt, first.text, got.error)","replace":"retryPrompt(prompt, '', got.error)"},"status":"passed","evidence":"2026-12-04T19:18:15.912Z test 184 ms, changed run exit 1"},
  {"id":"repair-fix-only","task":"t1","claim":"The retry prompt asks the session to fix only what failed and keep the rest.","test":["node","--test","--test-name-pattern","intake fix only:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"Take the sentence that asks to fix only what failed and keep the rest out of the retry prompt.","find":"Fix only what failed and keep the rest as it is.","replace":"Reply freely."},"status":"passed","evidence":"2026-12-04T19:18:16.270Z test 171 ms, changed run exit 1"},
  {"id":"repair-blank","task":"t1","claim":"A blank reply goes into the retry prompt blank, between the data lines.","test":["node","--test","--test-name-pattern","intake blank reply:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"In retryPrompt, hand fence a placeholder text such as (empty) when the reply is blank.","find":"${fence(reply)}","replace":"${fence(reply.trim() || '(empty)')}"},"status":"passed","evidence":"2026-12-04T19:18:16.615Z test 169 ms, changed run exit 1"},
  {"id":"repair-no-cap","task":"t1","claim":"The retry prompt keeps a long rejected reply whole, with no cap on its length.","test":["node","--test","--test-name-pattern","intake no cap:","test/intake.test.ts"],"mutation":{"file":"src/intake.ts","intent":"In retryPrompt, hand fence only the first 2000 characters of the reply.","find":"${fence(reply)}","replace":"${fence(reply.slice(0, 2000))}"},"status":"passed","evidence":"2026-12-04T19:18:17.011Z test 210 ms, changed run exit 1"},
  {"id":"shape-in-step","task":"t2","claim":"A limit in the check that the shape does not name fails the test.","test":["node","--test","--test-name-pattern","shape in step:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Raise the cap of an open point option in the check from 60 to 61 characters, so the check holds a limit the shape does not name.","find":"str(y, r, g, 60)","replace":"str(y, r, g, 61)"},"status":"passed","evidence":"2026-12-04T19:18:17.271Z test 123 ms, changed run exit 1"},
  {"id":"shape-names-summary","task":"t2","claim":"The summary line of the shape names the 400 characters of the check.","test":["node","--test","--test-name-pattern","shape in step:","test/direction.test.ts"],"mutation":{"file":"src/direction.ts","intent":"Take the words and at most 400 characters out of the summary line of DIRECTION_SHAPE.","find":"- \"summary\": what changes and why, in at most 2 sentences and at most 400 characters.","replace":"- \"summary\": what changes and why."},"status":"passed","evidence":"2026-12-04T19:18:17.518Z test 123 ms, changed run exit 1"},
  {"id":"show-fix-only","task":"t3","claim":"selfwind plan --show writes the reason and then the line that asks to fix only what failed, for a file that fails the check.","test":["node","--test","--test-name-pattern","show entry: a file that fails the check","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Leave the fix line out of what showDirection writes for a file that fails the check.","find":"Fix only what failed in the direction file, keep the rest as it is, and run the show command again.","replace":"Fix the direction file."},"status":"passed","evidence":"2026-12-04T19:18:17.907Z test 191 ms, changed run exit 1"},
  {"id":"show-unread-alone","task":"t3","claim":"selfwind plan --show writes only the read error, without the fix line, for a file that cannot be read.","test":["node","--test","--test-name-pattern","show entry: a file that cannot be read","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"In the catch of showDirection, write the fix line after the read error too.","find":"    process.stderr.write(`${reason}\\n`);","replace":"    process.stderr.write(`${reason}\\n`); process.stderr.write('Fix only what failed in the direction file, keep the rest as it is, and run the show command again.');"},"status":"passed","evidence":"2026-12-04T19:18:18.305Z test 189 ms, changed run exit 1"}
]
```

`find` and `replace` start empty. The builder picks the one line that does each intent, tries its pins with the pins command, and hands them in with its reply.

## Review and hand over

The reviewer gets the records and the diff, and answers:

- Does each test really test its claim, and does each pin match its intent and change behaviour?
- **Retry.** Is there still exactly one retry and never a third session? Does the retry reuse the first prompt and put the rejected reply inside `fence`, blank when blank and whole however long? Do the three `intake json retry:` tests pass unchanged?
- **Shape.** Do the 14 items match the plan word for word? Is `checkDirection` unchanged, with every limit as it was?
- **In step.** Does the test read each number from the error text of the check, and hold none of its own?
- **Terminal.** Does `--show` still print nothing on stdout and exit 1 for a bad file? Does a file that cannot be read keep its own message alone?
- **Pins.** Does every pinned text of an older plan still stand exactly once, so that `test/plans-record.test.ts` passes?
- **Left alone.** Are the goals step, `src/board.ts`, the artboard and `skills/plan/SKILL.md` unchanged?
- Does `npm test` pass?

Hand over: the plan file and git are the whole state.

**The owner's check.** After the ship, type an idea on the board. When the first direction breaks a limit, the ledger shows two intake sessions for that idea and the card waits for the yes. When both replies fail, the card shows the error with Retry and Remove, as today.
