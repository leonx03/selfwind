# Bug: a human touch teaches Selfwind nothing, so the same kind of touch comes back

## Goal

Selfwind logs every human touch, but nothing ever reads those log lines. Today `selfwind answer`, an approved gate and a reply each append a `touch` line to `.selfwind/ledger.jsonl`, and no code reads them. On 2026-12-04 the ledger held 25 touches over 63 ships, and someone had to find the cause of each avoidable one by hand, hours later.

After this change, each queue run that the daemon starts (`selfwind queue --one`) first learns every touch line that has no learn line yet. For each such touch it runs one fresh read-only session on the planner's model. The prompt holds:
- the question, its recommendation and the answer
- the plan's stop log, when there is one
- the plan file
- the goal texts of the open goals in the queue
- the learn lines of the last 30 days

The session replies with a verdict:
- `needed`: only the owner could decide it (taste, money, an account, or the scope of a goal).
- `avoidable`: with the cause in one sentence and the change to Selfwind that would have prevented it.

Selfwind appends the verdict to the ledger as a `learn` line. An avoidable touch whose cause no open goal covers starts one bug goal through `startGoal`, the way `selfwind start` does. That goal names the touch, the evidence and the prevention, ends with `Priority: high.`, and is started without asking the owner. The session says a cause is already covered by naming the id of the open goal that covers it. A second touch with the same cause therefore names the goal the first touch started, and starts nothing. `selfwind status` shows the touches of the last seven days with their verdicts, for the repo it runs in and, with `--all`, for each repo on the list.

These stay as they are:
- how questions are asked and answered
- the flaky goals of plan 0065

## Read first

- TypeScript that Node 24 runs directly: no build step, no dependencies. Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`. A test that needs files makes a fresh directory under `os.tmpdir()` and removes it.
- `src/ledger.ts`: `Touch`, `Entry`, `SCHEMA`, `valid`, `append`, `read`, `ledgerFile`.
- The writers of touch lines, which stay unchanged:
  - `src/cmd/answer.ts:37` writes `answer <question id>`.
  - `src/cmd/ship.ts:121` writes `approve <gate>`.
  - `src/replies.ts:82` writes `reply`, with the same `at` as the reply it logs.
- `src/flakygoal.ts`: the pattern to follow for a goal that Selfwind starts itself and for code that never throws.
- `src/planreview.ts`: the functions `session`/`attempt` show the pattern for one session. It picks a seat with `pickModel`, sleeps while no seat is free, writes a session line, and on a limit writes `limitLine` and picks again.
- `src/cmd/start.ts`: `Deps`, `startGoal`, and the private `readSeats`/`readCfg`/`resolveDeps`. Also `src/align.ts` (`readQuestions`, `goalFile`), `src/requeue.ts` (`originalGoal`), `src/stop.ts` (`stopLogFile`), `src/status.ts` (`statusOf`), `src/brief.ts` (`fence`), `src/config.ts` (`modelsOf`, `readConfig`), `src/seats.ts` (`pickModel`, `limitLine`, `loadSeats`, `seatFile`).
- `src/adapters/claude-code.ts`: any role other than `builder` gets only `Read,Grep,Glob`. `SessionResult` is the reply shape.
- `test/queue.test.ts`: how a test drives `queueAll` with a fake `start`, one seat and a config.
- `test/status.test.ts:334`: how a test runs the real entry point with a home of its own (`HOME` and `USERPROFILE`).

Pinned lines. No line below may change; this plan replaces no older criterion:
- In `src/ledger.ts`, the kind check `if (kind !== 'session' && … && kind !== 'flaky-goal' && kind !== 'released') return false;` (pinned by 0006 and 0065). Let a learn line through with a new line *before* it. Also keep `s.tokens = s.in + s.out + s.cache_read + s.cache_write;`, `try { parsed = JSON.parse(line); } catch { continue; }`, `checkpoint: 'str', reasons: 'str' }`, `&& e.plan === plan) last = e.kind;`, the turns line and `(typeof model !== 'string' || model === '')`.
- In `src/cmd/queue.ts`:
  - `const next = statusOf(root).find((p) =>`
  - `lines.push({ plan: next.id, state: 'parked' });`
  - the `writeQuestions(root, next.id, …[stop]…)` line
  - `seen.add(next.id);`
  - `if (opts.max !== undefined && lines.length >= opts.max) break;`
  - `if (held === null) return busy(await knock(path));`
  - the busy `process.stderr.write` line, `await held?.close();` and the `holderLine` return
  - `recommendation, stop: said };`
  - `writeFileSync(logFile, logText);`
  - `// A log that cannot be written never stops the question.`
- In `src/cmd/status.ts`: `const lines = overviewLines(await gather());`, `${p.id}${mark}${note}` and `${note}${said}`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"Each new touch is learned in one read-only session, and an avoidable one starts a bug goal","owns":["src/learn.ts","src/ledger.ts","src/cmd/queue.ts","test/learn.test.ts"],"waits":[],"why":"The bug is that no code reads a touch line; the fix, its ledger line and its wiring into the queue are one change.","rules":[{"rule":"queueAll with learn true runs exactly one learn session for each touch line at or after LEARN_FROM that has no learn line, before it carries a plan, and a second run runs none.","test":"learn one session: a queue run learns a new touch once and the next run learns nothing"},{"rule":"queueAll without learn runs no learn session and writes no learn line.","test":"learn off: a queue run without learn leaves touch lines alone"},{"rule":"A touch line before LEARN_FROM gets no session and no learn line.","test":"learn old: a touch before LEARN_FROM is not learned"},{"rule":"Touches are learned oldest first, whatever their order in the ledger.","test":"learn order: the oldest touch is learned first"},{"rule":"An avoidable verdict whose covered is null starts one goal through startGoal that starts with Bug:, names the touch, the evidence and the prevention, and ends with Priority: high., and its learn line holds that plan id in goal.","test":"learn avoidable: an uncovered avoidable touch starts one high priority bug goal"},{"rule":"The goal text holds the Question, Recommendation and Answer lines of the touch, each squeezed to one line.","test":"learn goal text: the goal names the question, recommendation and answer on one line each"},{"rule":"An avoidable verdict whose covered names an open goal shown in its prompt starts no goal, and its learn line holds that id in covered.","test":"learn covered: a second touch with the same cause starts no goal"},{"rule":"An avoidable verdict whose covered names no open goal shown in its prompt starts a goal as if covered were null.","test":"learn covered unknown: an id that is no open goal starts a goal"},{"rule":"A needed verdict starts no goal and writes a learn line with verdict needed, its cause and prevention, and empty covered and goal.","test":"learn needed: a needed verdict is written and starts nothing"},{"rule":"A session that is not ok writes an unread learn line with cause the learn session ended with <outcome>, a reply without a valid verdict writes one with cause the reply held no verdict, and both have empty prevention, covered and goal and start no goal.","test":"learn unread: a session without a verdict writes unread and starts nothing"},{"rule":"parseLearn reads the last fenced json block of the reply, else the whole trimmed reply, and gives null covered when covered is missing.","test":"learn parse block: the last json block is the verdict"},{"rule":"parseLearn gives null for a verdict other than needed or avoidable, a blank cause, a prevention that is not a string or is blank for avoidable, and a covered that is neither null nor a string.","test":"learn parse refuses: a malformed verdict gives null"},{"rule":"The prompt holds the question, its recommendation, the answer, the stop log, the plan file, the goal text of each open goal and the learn lines of the last 30 days, and no older learn line.","test":"learn prompt: the prompt holds the evidence of the touch"},{"rule":"For an approve touch the prompt's question, recommendation and answer are approve the <gate> gate, none and approved.","test":"learn prompt approve: a gate touch shows the gate"},{"rule":"For a reply touch the prompt's question is none: a reply on the plan, its recommendation none, and its answer the text of the reply whose at equals the touch's at, else the last reply, else not found.","test":"learn prompt reply: a reply touch shows the reply it logged"},{"rule":"An answer touch whose question cannot be read or found shows not found as its question, recommendation and answer.","test":"learn prompt not found: a missing question shows not found"},{"rule":"The stop log part of the prompt holds only the last 8000 characters of the stop log.","test":"learn prompt stop log: only the tail of a long stop log is shown"},{"rule":"The learn session runs on the first planner model with role reviewer and the review deadline, and writes a session line with role learner and the plan of the touch.","test":"learn session: one read-only session on the planner model with a learner line"},{"rule":"Each learned touch logs learn <plan> <what>: <verdict>, followed by , goal <id> or , covered by <id> when there is one.","test":"learn log: each learned touch logs its verdict"},{"rule":"When no touch needs learning, learnTouches returns before it reads seats or config, so a config that does not load logs nothing.","test":"learn quiet: no new touch reads no seats and no config"},{"rule":"Without a config dep, learnTouches reads selfwind.config.json of the root, and a config that does not load is logged as learn failed and writes no learn line.","test":"learn config: a bad config is logged as learn failed"},{"rule":"selfwind queue --one learns: with a new touch and a seat file in its home that is not valid JSON, it logs learn failed: seat file: not valid JSON and exits 0.","test":"learn main: selfwind queue --one learns new touches"},{"rule":"An error while learning is logged as learn failed and queueAll goes on to carry its plan.","test":"learn failed: an error while learning never stops the queue"},{"rule":"valid refuses a learn line whose verdict is not needed, avoidable or unread.","test":"learn ledger: a learn line with an unknown verdict is refused"},{"rule":"read keeps a valid learn line with each of the verdicts needed, avoidable and unread.","test":"learn ledger keeps: read keeps a valid learn line"},{"rule":"learnOf gives the newest learn line with the plan, what and at of the touch, and null when there is none.","test":"learn of: the learn line of a touch is found by plan, what and time"}]},
  {"id":"t2","checkpoint":"c1","title":"selfwind status shows the touches of the last seven days with their verdicts","owns":["src/touches.ts","src/cmd/status.ts","test/touches.test.ts"],"waits":["t1"],"why":"It reads the learn lines, LEARN_FROM and learnOf that t1 adds to src/ledger.ts.","rules":[{"rule":"touchLines gives no line when no touch line lies in the last seven days.","test":"touches none: no touch in seven days gives no line"},{"rule":"touchLines gives the header line and one line for each touch of the last seven days, oldest first, with its date, plan, what, verdict, cause and goal or covered id.","test":"touches list: each touch of the last seven days shows its verdict"},{"rule":"A needed touch whose cause is empty shows needed and nothing after it.","test":"touches needed: a needed touch without a cause shows needed"},{"rule":"A touch without a learn line shows not learned yet, and a touch before LEARN_FROM shows before learning began.","test":"touches unlearned: a touch without a learn line says so"},{"rule":"selfwind status prints a blank line and the touch lines after the plans, and after no plans when there are none.","test":"touches status: selfwind status prints the touches of the repo"},{"rule":"With no touch in the last seven days, selfwind status in a repo without plans prints exactly no plans and a line break.","test":"touches status quiet: no recent touch leaves status as it was"},{"rule":"selfwind status --all prints, after the overview, the path and the indented touch lines of each repo on the list that has touches.","test":"touches status all: each repo on the list shows its touches"},{"rule":"Under the path of a repo whose ledger does not read, selfwind status --all prints touches do not read: <message>.","test":"touches unreadable: a ledger that does not read is named under its repo"}]}
]
```

### t1

This task adds the test that fails on the current main and makes the fix. On main, `queueAll` ignores `learn` and no code reads a touch line, so `learn one session` is red.

**`src/ledger.ts`**

```ts
export const LEARN_FROM = Date.UTC(2026, 11, 5);
export interface Learn {
  kind: 'learn'; at: number; plan: string; what: string; touch_at: number;
  verdict: 'needed' | 'avoidable' | 'unread';
  cause: string; prevention: string; covered: string; goal: string;
}
export type Entry = Session | Limit | Touch | Shipped | ReviewFailed | Released | Flaky | FlakyGoal | Learn;
export function learnOf(entries: Entry[], touch: Touch): Learn | null;
```

- `LEARN_FROM` is the first moment a touch is learned. The 25 touches up to 2026-12-04 were read by hand, so they get no session.
- Add `learn` to `SCHEMA`: `at`, `touch_at` as `num`, and the rest as `str`.
- In `valid`, add a line before the pinned kind check. For `kind === 'learn'`, it returns whether every `SCHEMA.learn` field holds its type and `verdict` is one of `needed`, `avoidable`, `unread`. Leave the pinned kind line exactly as it is.
- `learnOf` gives the newest `learn` entry whose `plan`, `what` and `touch_at` equal the touch's `plan`, `what` and `at`.

**`src/learn.ts`** (new)

```ts
export const LEARN_DAYS = 30;
export interface LearnVerdict { verdict: 'needed' | 'avoidable'; cause: string; prevention: string; covered: string | null }
export function parseLearn(text: string): LearnVerdict | null;
export function learnPrompt(root: string, touch: Touch, entries: Entry[], now: number): string;
export async function learnTouches(opts: { root: string } & Deps): Promise<void>;
```

`parseLearn` reads the last fenced `json` block of the reply, or else the whole trimmed reply, as one JSON object. It gives null when any of these is true:
- `verdict` is not `needed` or `avoidable`.
- `cause` is not a non-blank string.
- `prevention` is not a string, or is blank for `avoidable`.
- `covered` is present and is neither null nor a string.

A missing `covered` is null.

`learnPrompt` builds the prompt from these parts, in this order. Every text that comes from a file or the ledger goes through `fence` from `src/brief.ts`:

1. A `# Learn brief` part with the instructions:
   - A human touched a plan. Decide whether Selfwind could have gone on without that touch. Read only; change nothing.
   - Reply with one JSON object and nothing else: `{"verdict": "needed" | "avoidable", "cause": "...", "prevention": "...", "covered": "<open goal id>" | null}`.
   - `needed`: only the owner could decide it (taste, money, an account or the scope of a goal). `cause` says why in one sentence, and `prevention` is `""`.
   - `avoidable`: `cause` says in one sentence why Selfwind needed the human, and `prevention` names the change to Selfwind that would have prevented it.
   - `covered`: the id of the open goal listed below whose text already covers this cause, else null.
2. `## Touch`: the plan, the `what` and the ISO time of the touch.
3. `## Question`, `## Recommendation`, `## Answer`, filled by the kind of touch:
   - `answer <id>`: from the question with that id in `readQuestions(root, plan)`. A read that fails or finds no such question gives `not found` for all three.
   - `approve <gate>`: `approve the <gate> gate`, `none`, `approved`.
   - `reply`: `none: a reply on the plan`, `none`, and the text of the reply whose `at` equals the touch's `at`, else the last reply, else `not found`.
4. `## Stop log`: the last 8000 characters of `stopLogFile(plan)` under `root`, or `none`.
5. `## Plan`: `plans/<plan>.md`, else the goal file, else `none`.
6. `## Open goals`: for each plan of `statusOf(root)` whose state is not `Shipped`, a `### <id>` heading and its goal text. The goal text is the goal file when it exists, else `originalGoal(root, id, planText)`.
7. `## Learned, last 30 days`: one line for each learn entry with `at >= now - LEARN_DAYS days`, giving date, plan, what, verdict, cause, prevention, goal and covered, or `none`.

`learnTouches` never throws. It catches any error, logs `learn failed: <message>` and returns. Its steps:

1. Read the ledger. Take the touches with `at >= LEARN_FROM` and no `learnOf`, oldest first by `at`. If there are none, return before it reads seats or config.
2. Resolve the deps the way `resolveDeps` in `src/cmd/start.ts` does, seats first and then config: `start`, `now`, `sleep` and `log` default as there; `seats` defaults to `loadSeats` of `seatFile()` and throws on its errors; `config` defaults to `readConfig(root)` and throws on its errors.
3. For each touch in turn, build the prompt with a fresh read of the ledger and `statusOf`, so a goal started for an earlier touch is an open goal for the next one. Then run one session as `planreview.ts` does:
   - Models are `modelsOf(config, 'planner')`, from level 0.
   - `role: 'reviewer'`, `deadlineMs: config.deadlines.review`, `cwd: root`.
   - Write a session line with `role: 'learner'`, `plan` set to the touch's plan, and `checkpoint` and `task` set to `''`.
   - On a limit, write `limitLine` and pick again.
4. Write the verdict:
   - **No verdict**: the result is not ok, or `parseLearn` gives null. Append a learn line with verdict `unread`. Its cause is `the learn session ended with <outcome>` for a result that is not ok, or `the reply held no verdict`; `prevention`, `covered` and `goal` are `''`.
   - **`needed`**: append the learn line with its cause and its prevention, and `covered` and `goal` set to `''`.
   - **`avoidable`, covered**: when `covered` is the id of an open goal that the prompt showed, start nothing and append the learn line with `covered` set to that id.
   - **`avoidable`, not covered**: otherwise, call `startGoal({ root, goal })` and append the learn line with `goal` set to the new plan id and `covered` set to `''`.
5. Log the result: `learn <plan> <what>: <verdict>`, adding `, goal <id>` or `, covered by <id>` when there is one.

The goal text has these lines, each squeezed to one line (every run of white space becomes one space):

```
Bug: <cause>
A human touch was avoidable: <what> on plan <plan> at <ISO time>.
Question: <question>
Recommendation: <recommendation>
Answer: <answer>
Evidence: <the stop log path when it exists, else the plan file path, else "none">
Prevention: <prevention>
Priority: high.
```

**`src/cmd/queue.ts`**

- `queueAll` takes `opts: { root: string; max?: number; learn?: boolean } & Deps`.
- Its first statement before `for (;;)` is `if (opts.learn === true) await learnTouches({ ...opts, log: out });`.
- `main` passes `learn: true` to `queueAll`. That is the command the daemon runs, so the daemon learns each new touch line in its next round. Tests of `queueAll` that pass no `learn` stay unchanged.

**`test/learn.test.ts`**

- Use a fake `start` that records each call and replies with a scripted text. Pass one seat and a config whose `models.planner` is `[['opus','high'],['fable','xhigh']]`. Touch times are `LEARN_FROM + n`, with a fixed `now`.
- `learn one session` and the covered tests go through `queueAll({ root, learn: true, ... })`.
- `learn covered` runs two touches. The first reply is avoidable with `covered: null` and starts goal G. The second reply is avoidable with `covered: G`. Exactly one goal file exists, and the second prompt holds G's goal text.
- `learn order` writes the newer touch line first in the ledger and checks that the first prompt names the older touch.
- `learn quiet` puts a `selfwind.config.json` that is not valid JSON in the root, passes seats but no config, and has only learned touches: the log holds no `learn failed` and `start` is never called. `learn config` uses the same root with one new touch: the log holds `learn failed` and the ledger holds no learn line.
- `learn main` runs `bin/selfwind.ts queue --one` with a home of its own, as `test/status.test.ts:334` does. The home holds `.selfwind/seats.json` with the text `not json`; the repo's ledger holds one touch at `LEARN_FROM + 1`. The exit code is 0, the output holds `learn failed: seat file: not valid JSON`, and the ledger holds no learn line.
- `learn failed` uses a `start` that throws. `queueAll` resolves, and the log holds `learn failed`.

### t2

**`src/touches.ts`** (new)

```ts
export const TOUCH_DAYS = 7;
export function touchLines(entries: Entry[], now: number): string[];
```

- It returns `[]` when no touch has `at >= now - 7 days`.
- Otherwise it returns `touches, last 7 days: <n>`, then for each such touch, oldest first, the line `  <YYYY-MM-DD> <plan> <what>: <state>`. The state comes from `learnOf`:
  - avoidable: `avoidable: <cause>`, then ` (goal <goal>)` when `goal` is not empty, else ` (covered by <covered>)` when `covered` is not empty.
  - needed: `needed: <cause>`, or `needed` when the cause is empty.
  - unread: `unread: <cause>`.
  - no learn line: `before learning began` when `at < LEARN_FROM`, else `not learned yet`.

**`src/cmd/status.ts`**

- Plain `status`: after the plan lines, or after `no plans`, when `touchLines(read(ledgerFile(cwd)), Date.now())` is not empty, print a blank line and those lines. When it is empty, print exactly what is printed today.
- `--all`: keep `const lines = overviewLines(await gather());` as it is. Then, for each repo of `readRepos(os.homedir())` whose touch lines are not empty, push `''`, the repo path, and each touch line prefixed with two spaces. A ledger that does not read gives `''`, the repo path and `  touches do not read: <message>`.

**`test/touches.test.ts`**

- Build ledger entries in memory for the `touchLines` tests.
- The `touches status`, `touches status quiet`, `touches status all` and `touches unreadable` tests run `bin/selfwind.ts` with a home of their own, as `test/status.test.ts:334` does.
- `touches status quiet` uses a repo without plans whose ledger holds one touch eight days old; stdout is exactly `no plans\n`.
- For `--all`, write the repo list with `writeRepos` from `src/repos.ts`. `touches unreadable` makes `.selfwind/ledger.jsonl` of a listed repo a directory, so reading it throws.

## Checkpoints

```json
[
  {"id":"c1","title":"A human touch is learned, and status shows the verdicts","delivers":"Each queue run the daemon starts learns every new touch line in one read-only session on the planner model and writes the verdict to the ledger as a learn line. An avoidable touch that no open goal covers starts one high priority bug goal; a covered or needed one starts nothing. selfwind status shows the touches of the last seven days with their verdicts.","use":["node","-e","const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');const bin=path.resolve('bin/selfwind.ts');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-learn-'));const nl=String.fromCharCode(10);const at=Date.now()-60000;const touch={kind:'touch',at:at,plan:'0001-x',what:'answer stopped'};const learn={kind:'learn',at:at+1000,plan:'0001-x',what:'answer stopped',touch_at:at,verdict:'avoidable',cause:'The ship stopped on a file lock.',prevention:'Run the suite once more on a file lock.',covered:'',goal:'0002-bug-lock'};const ledger=path.join(dir,'.selfwind','ledger.jsonl');fs.mkdirSync(path.dirname(ledger),{recursive:true});fs.writeFileSync(ledger,JSON.stringify(touch)+nl+JSON.stringify(learn)+nl);const env={...process.env,HOME:dir,USERPROFILE:dir};const run=(args)=>cp.spawnSync(process.execPath,[bin,...args],{cwd:dir,env:env,encoding:'utf8',timeout:60000});const q=run(['queue','--one']);const s=run(['status']);const kept=fs.readFileSync(ledger,'utf8');fs.rmSync(dir,{recursive:true,force:true});if(q.status!==0||(q.stdout+q.stderr).includes('learn')){console.error('queue',q.status,q.stdout,q.stderr);process.exit(1);}if(kept.trim().split(nl).length!==2){console.error('the ledger changed',kept);process.exit(1);}if(s.status!==0||!s.stdout.includes('0001-x answer stopped: avoidable: The ship stopped on a file lock. (goal 0002-bug-lock)')){console.error('status',s.status,s.stdout,s.stderr);process.exit(1);}console.log(q.stdout.trim());console.log(s.stdout.trim());"],"status":"done","commit":"f9ddc3002571cf234a95cee9b6267567c70f24da","evidence":"2026-12-05T02:25:32.554Z: 8 of 8 criteria proved. Tokens 4809428, wall clock 2874 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, reviewer sonnet/medium."}
]
```

## How it runs

There is one checkpoint with two tasks. t1 is the bug fix:
- its reproducing test, `learn one session`
- the `learn` ledger line, `LEARN_FROM` and `learnOf` in `src/ledger.ts`
- the learn session and the bug goal in `src/learn.ts`
- the call in `queueAll`, which the daemon's `selfwind queue --one` turns on

t2 waits for t1 because it reads the learn lines that t1 adds. It adds `touchLines` and prints it from `selfwind status` and `selfwind status --all`.

Decisions this plan settles:
- **How a session says a cause is covered.** The session names the id of the open goal that covers it, the advised option. Selfwind takes that id only when it is one of the open goals the prompt showed. An unknown id starts a goal, so an avoidable cause is never dropped silently.
- **Which touches are learned.** Touches from `LEARN_FROM` (2026-12-05T00:00:00Z) on. The 25 touches up to 2026-12-04 were read by hand, and their goals (0075 to 0082) are already in the queue.
- **One session per touch.** A touch whose session gives no verdict gets an `unread` learn line and is not tried again.
- **Where the goal starts.** The bug goal starts in the repo of the touch, the way `selfwind start` does in its folder.

The use command runs the real `bin/selfwind.ts` in a temp folder that is also its home. A real learn session needs a seat that no agent holds, so the use runs on a ledger whose touch is already learned. `queue --one` passes over it without a session and leaves the ledger as it was. Then `status` shows the touch with its verdict, cause and goal. The tests with a fake session prove the session itself: one session per new touch, an avoidable verdict starting one high priority bug goal, a second touch with the same cause starting none, and a needed verdict being written and starting nothing. `npm test` must pass after the checkpoint.

## The proof

```json
[
  {"id":"reproduce","task":"t1","claim":"A new touch line makes a queue run with learn hold exactly one learn session, and the next run none.","test":["node","--test","--test-name-pattern","learn one session","test/learn.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Remove the learnTouches call at the top of queueAll, so a queue run reads no touch line.","find":"await learnTouches({ ...opts, log: out });","replace":"void 0;"},"status":"passed","evidence":"2026-12-05T02:25:00.391Z test 930 ms, changed run exit 1"},
  {"id":"learn-avoidable","task":"t1","claim":"An uncovered avoidable verdict starts one high priority bug goal and names it in the learn line.","test":["node","--test","--test-name-pattern","learn avoidable","test/learn.test.ts"],"mutation":{"file":"src/learn.ts","intent":"Skip the startGoal call for an uncovered avoidable verdict.","find":"await startGoal({ root, goal: goalText(root, touch, v.cause, v.prevention) });","replace":"({ plan: '' });"},"status":"passed","evidence":"2026-12-05T02:25:01.592Z test 597 ms, changed run exit 1"},
  {"id":"learn-covered","task":"t1","claim":"A second touch whose verdict names the open goal of the first starts no goal.","test":["node","--test","--test-name-pattern","learn covered:","test/learn.test.ts"],"mutation":{"file":"src/learn.ts","intent":"Ignore the covered id, so every avoidable verdict starts a goal.","find":"if (v.covered !== null && shown.includes(v.covered)) {","replace":"if (false) {"},"status":"passed","evidence":"2026-12-05T02:25:02.993Z test 695 ms, changed run exit 1"},
  {"id":"learn-needed","task":"t1","claim":"A needed verdict is written to the ledger and starts no goal.","test":["node","--test","--test-name-pattern","learn needed","test/learn.test.ts"],"mutation":{"file":"src/learn.ts","intent":"Start a goal for a needed verdict too, by changing the avoidable check to true.","find":"if (v.verdict === 'needed') {","replace":"if (v.verdict === 'avoidable') {"},"status":"passed","evidence":"2026-12-05T02:25:04.177Z test 582 ms, changed run exit 1"},
  {"id":"learn-ledger","task":"t1","claim":"The ledger refuses a learn line with an unknown verdict.","test":["node","--test","--test-name-pattern","learn ledger","test/learn.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Accept any verdict string in a learn line.","find":"typeof rec.verdict === 'string' && LEARN_VERDICTS.includes(rec.verdict);","replace":"typeof rec.verdict === 'string';"},"status":"passed","evidence":"2026-12-05T02:25:04.545Z test 190 ms, changed run exit 1"},
  {"id":"touches-list","task":"t2","claim":"touchLines shows each touch of the last seven days with its verdict.","test":["node","--test","--test-name-pattern","touches list","test/touches.test.ts"],"mutation":{"file":"src/touches.ts","intent":"Show every touch as not learned yet, whatever its learn line.","find":"const learn = learnOf(entries, t);","replace":"const learn = null;"},"status":"passed","evidence":"2026-12-05T02:25:04.804Z test 133 ms, changed run exit 1"},
  {"id":"touches-status","task":"t2","claim":"selfwind status prints the touches of the repo it runs in.","test":["node","--test","--test-name-pattern","touches status:","test/touches.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave the touch lines out of what plain status prints.","find":"const touches = touchLines(read(ledgerFile(process.cwd())), Date.now());","replace":"const touches: string[] = [];"},"status":"passed","evidence":"2026-12-05T02:25:05.429Z test 266 ms, changed run exit 1"},
  {"id":"touches-status-all","task":"t2","claim":"selfwind status --all prints the touches of each repo on the list.","test":["node","--test","--test-name-pattern","touches status all","test/touches.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Leave the touch lines out of what status --all prints.","find":"const got = repoTouches(repo.path);","replace":"const got: string[] = [];"},"status":"passed","evidence":"2026-12-05T02:25:05.957Z test 262 ms, changed run exit 1"}
]
```

## Review and hand over

A reviewer reads the diff against each task section and checks these points:
- The writers of touch lines (`src/cmd/answer.ts`, `src/cmd/ship.ts`, `src/replies.ts`), how questions are asked and answered, and `src/flakygoal.ts` are unchanged.
- Every pinned line in Read first stands exactly as it was.
- The learn session gets a read-only role and the planner's model. `learnTouches` never throws. A queue run with no new touch reads no seats and no config.
- `queueAll` learns only with `learn: true`, and `main` of `src/cmd/queue.ts` passes it.
- With no touch line, `selfwind status` prints exactly what it printed before.

The driver runs the checkpoint's use command, then `npm test`. The hand-over tells the owner:
- From 2026-12-05 on, each new touch gets one learn session in the next queue run. The verdict is a `learn` line in `.selfwind/ledger.jsonl`.
- An avoidable touch that no open goal covers starts a high priority bug goal by itself.
- `selfwind status` and `selfwind status --all` show the touches of the last seven days with their verdicts.
- The touches up to 2026-12-04 are not learned. Status shows them as `before learning began` until they are older than seven days.
