# Plan 0017: one command for all pins of a builder, and the turns in the ledger

## Goal

A builder tries all its pins with one command, and the ledger holds how many turns each session of a build took. Today a builder tries each pin by hand: it applies the one-line change, runs the test, sees it fail and puts the file back, three or more steps per pin, and at every step it reads its whole context again. On 2026-12-01 the two ledgers held 113 sessions that ended ok, 31,713,738 tokens together. Builders used 82% of them (72 sessions, 362,766 tokens on average), and 87% of a builder's tokens were cache reads: the context it reads again at each step. So fewer steps is where the saving is. This plan adds the command `selfwind pins <plan> <task> <pins file>`. It does for every pin of a task what the driver does later when it proves the plan, with the same `prove` of `src/proof.ts`, and prints one line per pin. The driver puts that command, ready to run, into the prompt of each builder, and the builder skill says to run it once and not to try a pin by hand. To make the effect readable, the adapter reads the number of turns the harness counts for a session, and the driver writes it into the ledger line of each session of a build. This is charter rule 12, code mode, in its smallest form: one command does many steps, and only its result enters the context.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code).
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it.
  - Cap every test run at 300 s (`timeout 300 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run` or `selfwind session`. The driver runs the `use` command of the checkpoint; you do not.
  - A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory.
  - Try your own pins the way your instructions say. The pins command of this plan is not part of the Selfwind that builds this plan.
  - No test that exists today is renamed or removed. Two lines of test files that exist change, both import lines: t1 names the one in `test/adapter.test.ts` and t4 the one in `test/run.test.ts`.
  - A new test name does not hold a pattern of an earlier plan. In `test/adapter.test.ts` they are `session env`, `session seat`, `read-only tools`, `prompt on stdin`, `session deadline`, `session limited`, `seat directory denied`, `stream flags`, `window reading`, `window half` and `quoted limit`. In `test/ledger.test.ts` they are `summary`, `torn line`, `released line: valid` and `released state: false when a shipped line follows`. In `test/run.test.ts` they are `resume`, `secret refused`, `done after proof`, `seat rotation`, `answer first`, `answer note` and `answer once`. In `test/readme.test.ts` they are `readme start line`, `readme answer line`, `readme one builder`, `readme daemon line`, `readme repos line`, `readme signal`, `readme status line`, `readme seats line` and `readme plan review`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file:
  - `src/adapters/claude-code.ts`: `const env = cleanEnv(`, `{ CLAUDE_CONFIG_DIR: opts.seat.dir }`, `'Read,Grep,Glob', '--permission-mode', 'dontAsk'`, `'--no-session-persistence',`, `Math.min(opts.deadlineMs, MAX_TIMER_MS)`, `const limited = o.is_error === true`, `if (seatDir) dirs.unshift(toRulePath(seatDir));`, `'--output-format', 'stream-json', '--verbose',`, `return { used, resetsAt: Math.round(at * 1000) };`, `if (five_hour === null && seven_day === null) return null;`, `const limited = LIMIT.test(plain);`
  - `src/ledger.ts`: `s.tokens = s.in + s.out + s.cache_read + s.cache_write;`, `try { parsed = JSON.parse(line); } catch { continue; }`, `checkpoint: 'str', reasons: 'str' }`, `&& kind !== 'released') return false;`, `&& e.plan === plan) last = e.kind;`
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`, `with every open question, its recommendation and the command that answers it.`, `asks each login first, with one short session per seat`, `a lead rewrites the plan once and it is read once more`
- What exists, read on 2026-12-01:
  - `startSession(opts)` in `src/adapters/claude-code.ts` runs the harness command, `opts.bin` or `['claude']`, and resolves with a `SessionResult`: `ok`, `text`, `timedOut`, `limited`, `resetAt`, `usage`, `limits` and `wallMs`. The harness prints one JSON object per line. `interpret` in that file takes the last line of the type `result` as the result line. A session that printed no result line, a session whose command cannot start and a session that is killed at its deadline each give a result that is not ok.
  - `test/fixtures/fake-harness.ts` plays the harness in tests. In its modes `ok`, `stream` and `error` it prints a result line that holds `num_turns: 1`; in the mode `error` that line is an error and the session is not ok. In the mode `garbage` it prints a text that is no JSON. In the mode `hang` it prints nothing and stays alive for eight seconds. The real harness prints `num_turns` in its result line as well: five real sessions on 2026-12-01 (harness 2.1.333) each had it, with the values 2 and 3. Nothing fails when the field is missing.
  - The ledger, `src/ledger.ts`: `valid(value)` says whether one line is valid, and ignores a field it does not know. `append(file, entry)` throws `ledger: entry is not valid` for a line that is not valid. `read(file)` gives the valid lines of a file.
  - `prove(criterion, opts)` in `src/proof.ts` takes `{ test, mutation: { file, find, replace } }` and `{ cwd, env }`. It runs the test, which must pass, checks that `find` stands exactly once in the file, writes the change, runs the test again, which must fail, and puts the file back. It resolves with `{ ok, step, detail, testMs, mutantCode }`. For a test that fails before the change the step is `test` and the detail is what the test printed. For a `find` that does not stand exactly once the step is `mutation` and the detail is `find does not occur exactly once in <file>`. For a change that leaves the test passing the step is `mutant` and the detail is `the test still passes with the change`.
  - `parsePins(text, ids)` in `src/verdict.ts` reads the reply of a builder: a JSON list of `{ id, find, replace }` records, bare or inside a fenced block of a longer text. It gives the pins whose `id` is one of `ids`, and an empty list for a text that holds no list.
  - `cleanEnv(process.env)` in `src/env.ts` gives the environment a test runs in. `loadPlan(text)` in `src/plan.ts` gives `{ plan, errors }`; for a text that is no plan, `plan` is null and the first error starts with `sections must be `.
  - `bin/selfwind.ts` finds a command by the name of its file in `src/cmd/`. With no arguments it prints `usage: selfwind <command> [args]` and the summary of every command on standard error, each after two spaces, and exits 2.
  - In `src/run.ts`: `SELFWIND` is the root directory of the Selfwind that runs. `startTasks` builds the prompt of a builder: the builder skill, an empty line and `builderBrief`, which ends with the closing line of a fenced block and one line break; when the task was tried before, an empty line, `## Last attempt` and a note follow. `record` writes the `session` line of every session of a build: of a builder, of the reviewer of a checkpoint and of the lead of a re-plan.
  - A builder works in a scratch directory that holds the repo as the branch of its plan has it, with the plan file `plans/<plan id>.md` in it. The directory `.selfwind/` is ignored by git there and is never promoted.
- The code and the tests of all five tasks were run on this PC on 2026-12-01, against the code that exists with plan 0016 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 821 tests, 819 passed, none failed, 2 skipped; the same 2 are skipped without this plan. The whole suite was also run once with a probe in the adapter, and no test reached the start of the real harness.
- Fixtures that exist:
  - `test/adapter.test.ts`: `inDir(fn)` runs an `async` body with a fresh directory and awaits it; `opts(dir, mode, role, extra)` gives the options of a session that runs the fake harness in that mode and records in `<dir>/out.json`; `recorded(dir)` reads that record, which holds `pid`, the process of the fake harness, and `child`, the process it started in the mode `hang`; `gone(pid)` resolves with `true` once that process has ended.
  - `test/ledger.test.ts`: `fixture()` gives a fresh directory; `session(over)` gives a valid `session` line with the fields of `over` over it; `append`, `ledgerFile`, `read` and `valid`, the type `Entry` and `rmSync` are imported there.
  - `test/run.test.ts`: `ROOT` is the root of the repo; `FENCE` is three backticks; `PLAN` is `plans/p1.md`; `ONE_CP` is a plan with the checkpoint `c1` and the task `t1`, and `planFor(ONE_CP)` its text, whose Goal is `Test goal.`; `withRepo(files, body)` awaits its body; `fakeStart(calls, behave)` gives a `Start` that records each call as a `Call` with `role`, `task`, `cwd`, `prompt` and `attempt`, the number of earlier calls for that role and task; `normal(c)` plays a builder that builds its task and pins it, a reviewer that passes and a lead that gives no plan; `reply(text, over)` gives a session result; `runOpts(root, start, config)` gives the options of `runPlan`; `ladderCfg(ladder)` gives a config with that ladder; `ONE_LEVEL` and `TWO_LEVELS` are ladders of one and two levels; `defaults`, `read`, `ledgerFile` and `join` are imported there. With a ladder of one level, a builder that is not ok leads to a re-plan by a lead.
  - `test/readme.test.ts` holds the lines of the README as the list `readme`.
  - `removeDir(dir)` in `test/fixtures/rm.ts` removes a directory and retries where Windows needs it.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The adapter reads the turns of a session","owns":["src/adapters/claude-code.ts","test/adapter.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The ledger takes the turns of a session","owns":["src/ledger.ts","test/ledger.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The pins command and its README line","owns":["src/cmd/pins.ts","test/pins-cmd.test.ts","README.md","test/readme.test.ts"],"waits":[],"why":""},
  {"id":"t4","checkpoint":"c1","title":"The driver tells a builder the pins command and writes the turns","owns":["src/run.ts","test/run.test.ts"],"waits":[],"why":""},
  {"id":"t5","checkpoint":"c1","title":"The builder skill: one command for all pins","owns":["skills/builder/SKILL.md","test/builder-skill.test.ts"],"waits":[],"why":""}
]
```

### t1

The adapter reads how many turns the harness counted for a session. Two files.

**`src/adapters/claude-code.ts`**: five changes. Nothing else in the file changes.

1. In the line that starts with `export interface SessionResult`, the field `turns?: number | null;` comes between `limits?: Limits | null;` and `wallMs: number`. The line becomes:

```ts
export interface SessionResult { ok: boolean; text: string; timedOut: boolean; limited: boolean; resetAt: number | null; usage: { in: number; out: number; cache_read: number; cache_write: number }; limits?: Limits | null; turns?: number | null; wallMs: number }
```

2. Directly after the closing brace of the function `usageOf` come one empty line and the block below. Copy it; change no line.

```ts
// The turns the harness counted for a session: `num_turns` of its result line, or null when that is no whole number of 0 or more.
export function turnsOf(result: Record<string, unknown>): number | null {
  const n = result.num_turns;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}
```

3. In `interpret`, the `return` for a session that printed no result line gets `turns: null`. The line becomes:

```ts
    return { ok: false, text: tail, timedOut: false, limited, resetAt: limited ? resetFrom(plain, now) : null, usage: { ...NO_USAGE }, limits, turns: null };
```

4. In `interpret`, in the object of the last `return`, this line comes directly after the line `    limits,`:

```ts
    turns: turnsOf(o),
```

5. In `startSession`, the line that starts with `const failed = ` gets `turns: null`. It becomes:

```ts
    const failed = (text: string): Outcome => ({ ok: false, text, timedOut: false, limited: false, resetAt: null, usage: { ...NO_USAGE }, limits: null, turns: null });
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- `turnsOf(result)` gives `result.num_turns` when that is a whole number of 0 or more, 0 included. For anything else it gives `null`: a number that is not whole, a negative number, `NaN`, infinity, a string, `null`, a list, and a result with no `num_turns`. (`turn shapes`)
- A session that printed a result line gives `turns`, the `turnsOf` of that line. That holds for a session that is ok, in the modes `ok` and `stream`, and for one whose result line is an error, in the mode `error`. (`session turns`)
- A session that printed no result line gives `turns: null`. So do a session whose command cannot start and a session that is killed at its deadline. (`session turns`)

The pins change these lines:

- `adapter-turns`: Give null for the turns of every session.

```ts
turns: turnsOf(o),
```

- `adapter-turn-shapes`: Take a number of turns that is not whole.

```ts
return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
```

**`test/adapter.test.ts`**: one line changes and a block is added. No other line changes.

- The line that imports from `../src/adapters/claude-code.ts` becomes `import { limitsOf, startSession, parseReset, turnsOf } from '../src/adapters/claude-code.ts';`
- At the end of the file, after one empty line, comes the block below. Copy it; change no line.

```ts
test('session turns: a session gives the turns of its result line, and null when it has no result line', async () => {
  for (const mode of ['ok', 'stream', 'error'] as const) {
    await inDir(async (dir) => {
      assert.equal((await startSession(opts(dir, mode))).turns, 1, mode);
    });
  }
  await inDir(async (dir) => {
    assert.equal((await startSession(opts(dir, 'garbage'))).turns, null);
  });
  await inDir(async (dir) => {
    const r = await startSession({ ...opts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.ok, false);
    assert.equal(r.turns, null);
  });
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 2000 }));
    assert.equal(r.timedOut, true);
    assert.equal(r.turns, null);
    const rec = recorded(dir);
    assert.equal(await gone(rec.pid), true, 'the session is still alive');
    assert.equal(await gone(rec.child as number), true, 'the session child is still alive');
  });
});

test('turn shapes: turnsOf takes a whole number of 0 or more and gives null for anything else', () => {
  assert.equal(turnsOf({ num_turns: 0 }), 0);
  assert.equal(turnsOf({ num_turns: 7 }), 7);
  for (const bad of [1.5, -1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined, [2]]) {
    assert.equal(turnsOf({ num_turns: bad }), null, String(bad));
  }
  assert.equal(turnsOf({}), null);
});
```

### t2

A `session` line of the ledger may hold the turns of its session. Two files.

**`src/ledger.ts`**: two changes. Nothing else in the file changes.

1. In `interface Session`, this line comes directly after the line `  outcome: 'ok' | 'error' | 'timeout' | 'limited';`:

```ts
  turns?: number;
```

2. In `valid`, the three lines below come directly before its last line, `  return true;`. Copy them; change no line.

```ts
  // A session line may hold the turns the harness counted. When it does, they are a number of 0 or more.
  const turns = rec.turns;
  if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- A `session` line whose `turns` is a number of 0 or more is valid, `turns: 0` included. `append` writes it, and `read` gives it back with its turns. (`turns kept`)
- A `session` line without `turns` is valid, as before, and reads back without that field. (`turns kept`)
- A `session` line whose `turns` is a negative number, `NaN`, infinity, a string, `null` or a list is not valid. `append` throws `ledger: entry is not valid` for it and writes nothing. (`turns refused`)

The pins change this line, each in its own way:

- `ledger-turns-kept`: Refuse a session line that holds no turns.
- `ledger-turns-refused`: Take any value as the turns of a session line.

```ts
if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;
```

**`test/ledger.test.ts`**: the block below comes at the end of the file, after one empty line. Copy it; change no line. No other line of the file changes.

```ts
test('turns kept: a session line with its turns is valid and reads back with them, and one without stays valid', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const counted = session({ turns: 12 });
    assert.equal(valid(counted), true);
    assert.equal(valid(session({ turns: 0 })), true);
    assert.equal(valid(session()), true);
    append(file, counted);
    append(file, session());
    const back = read(file);
    assert.deepEqual(back, [counted, session()]);
    assert.equal('turns' in back[1], false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('turns refused: a session line whose turns are no number of 0 or more is not valid, and append throws', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, [1]]) {
      const line = { ...session(), turns: bad } as unknown as Entry;
      assert.equal(valid(line), false, String(bad));
      assert.throws(() => append(file, line), /ledger: entry is not valid/);
    }
    assert.deepEqual(read(file), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
```

### t3

The command `selfwind pins`, its tests, and its line in the README. Four files.

**`src/cmd/pins.ts`**, new. The file is exactly the code below. Copy it; change no line.

```ts
import { readFileSync } from 'node:fs';
import { cleanEnv } from '../env.ts';
import { loadPlan } from '../plan.ts';
import { prove } from '../proof.ts';
import { parsePins } from '../verdict.ts';

export const summary = 'pins <plan> <task> <pins file>: try the pins of a task, one line per pin';

const USAGE = 'usage: selfwind pins <plan> <task> <pins file>';
const DETAIL_MAX = 300;

// What went wrong with a pin, on one line and no longer than a builder needs.
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX);
}

function refuse(message: string, code: number): number {
  process.stderr.write(`${message}\n`);
  return code;
}

// Tries the pins of one task in the directory it is run in. It writes neither the plan nor the pins file.
export async function main(args: string[]): Promise<number> {
  if (args.length !== 3) return refuse(USAGE, 2);
  const [file, taskId, pinsFile] = args;
  const texts: string[] = [];
  for (const name of [file, pinsFile]) {
    try {
      texts.push(readFileSync(name, 'utf8'));
    } catch {
      return refuse(`cannot read ${name}`, 2);
    }
  }
  const loaded = loadPlan(texts[0]);
  if (!loaded.plan || loaded.errors.length > 0) {
    return refuse((loaded.errors.length > 0 ? loaded.errors : ['the plan structure cannot be read']).join('\n'), 1);
  }
  const plan = loaded.plan;
  if (!plan.tasks.some((t) => t.id === taskId)) return refuse(`unknown task ${taskId}`, 2);

  const criteria = plan.criteria.filter((c) => c.task === taskId);
  const pins = parsePins(texts[1], criteria.map((c) => c.id));
  let held = 0;
  for (const c of criteria) {
    const pin = pins.find((p) => p.id === c.id);
    if (pin === undefined) {
      console.log(`FAIL ${c.id} pin: no pin for this criterion`);
      continue;
    }
    const mutation = { file: c.mutation.file, find: pin.find, replace: pin.replace };
    const r = await prove({ test: c.test, mutation }, { cwd: process.cwd(), env: cleanEnv(process.env) });
    if (r.ok) {
      held++;
      console.log(`PASS ${c.id}`);
    } else {
      console.log(`FAIL ${c.id} ${r.step}: ${oneLine(r.detail)}`);
    }
  }
  console.log(`${held} of ${criteria.length} pins hold`);
  return held === criteria.length ? 0 : 1;
}
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- `summary` is `pins <plan> <task> <pins file>: try the pins of a task, one line per pin`, and `selfwind` with no arguments lists it. (`pins summary`)
- With any number of arguments but three, the command prints `usage: selfwind pins <plan> <task> <pins file>` on standard error, prints nothing on standard output and exits 2. (`pins usage`)
- A plan file or a pins file that cannot be read gives `cannot read <file>` on standard error and exit 2. (`pins usage`)
- A plan that does not load gives its errors on standard error and exit 1. (`pins usage`)
- A task that the plan does not have gives `unknown task <id>` on standard error and exit 2. (`pins usage`)
- The pins are read from the pins file with `parsePins`, so the file holds what the reply of a builder holds: a bare list, or a text with the list in a fenced block. A pin for a criterion of another task is not tried. (`pins hold` reads a reply with text around the list and with a pin of the other task in it; `pin fails` reads a bare list)
- For each criterion of the task that is named, in the order of the plan and not of the pins file, the command calls `prove` with the `test` of the criterion, the `mutation.file` of the plan and the `find` and `replace` of the pin, in the directory it is run in. A pin that holds prints `PASS <id>`. (`pins hold`)
- A pin that does not hold prints `FAIL <id> <step>: <detail>`, with the step and the detail of `prove`. (`pin fails`, for the steps `mutant` and `mutation`)
- A criterion that has no pin in the file prints `FAIL <id> pin: no pin for this criterion` and is not tried. A pins file that holds no list gives that line for every criterion. (`missing pin`)
- The detail is printed on one line, with every run of white space as one space, and cut to its first 300 characters. (`one line`)
- The last line is `<n> of <m> pins hold`: `m` is the number of criteria of the task that is named, and `n` the number of pins that hold. The command exits 0 when `n` is `m`, and 1 otherwise. (`pins hold`, `pin fails`, `missing pin`)
- The criteria of another task are not tried and not counted. (`pins hold` for `t1`, `one line` for `t2`)
- The command changes no file: a file that a pin changes is as it was afterwards, also when the pin does not hold, and the plan file and the pins file are not written. (`pins hold`, `pin fails`)

The pins change these lines:

- `pins-hold`: Leave a pin that holds out of the count.

```ts
held++;
```

- `pins-fail`: Exit 0 whatever the pins did.

```ts
return held === criteria.length ? 0 : 1;
```

- `pins-missing`: Say PASS for a criterion that has no pin.

```ts
console.log(`FAIL ${c.id} pin: no pin for this criterion`);
```

- `pins-one-line`: Print what a failing test printed as it is.

```ts
return text.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX);
```

- `pins-usage`: Take fewer than three arguments.

```ts
if (args.length !== 3) return refuse(USAGE, 2);
```

**`test/pins-cmd.test.ts`**, new. The file is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeDir } from './fixtures/rm.ts';

const CLI = fileURLToPath(new URL('../bin/selfwind.ts', import.meta.url));
const FENCE = '```';
const USAGE = 'usage: selfwind pins <plan> <task> <pins file>\n';
const PLAN = 'plans/p1.md';

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan with the task t1, whose two criteria check src/a.js and src/b.js, and the task t2, whose one test always fails loudly.
function planText(): string {
  const tasks = [
    { id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/a.js', 'src/b.js'], waits: [], why: '' },
    { id: 't2', checkpoint: 'c1', title: 'Task t2', owns: ['src/c.js'], waits: [], why: '' },
  ];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criterion = (id: string, task: string, testArgv: string[], file: string) => ({
    id, task, claim: 'holds', test: testArgv, mutation: { file, intent: 'change the value', find: '', replace: '' }, status: 'failed', evidence: null,
  });
  const criteria = [
    criterion('a-one', 't1', ['node', 'check.js', 'a', '1'], 'src/a.js'),
    criterion('b-two', 't1', ['node', 'check.js', 'b', '2'], 'src/b.js'),
    criterion('c-loud', 't2', ['node', 'loud.js'], 'src/c.js'),
  ];
  return [
    '# Plan p1', '', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '', '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '', '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

const FILES: Record<string, string> = {
  'package.json': '{"type":"module"}\n',
  'src/a.js': 'export function a() {\n  return 1;\n}\n',
  'src/b.js': 'export function b() {\n  return 2;\n}\n',
  'src/c.js': 'export const c = 3;\n',
  // check.js <name> <value>: exits 0 when the function <name> of src/<name>.js returns <value>.
  'check.js': "const [name, want] = process.argv.slice(2);\nconst mod = await import(`./src/${name}.js`);\nprocess.exit(mod[name]() === Number(want) ? 0 : 1);\n",
  'loud.js': "for (let i = 0; i < 40; i++) console.log(`line ${i} of the failing test`);\nprocess.exit(1);\n",
  [PLAN]: planText(),
};

const PIN_A = { id: 'a-one', find: 'return 1;', replace: 'return 5;' };
const PIN_B = { id: 'b-two', find: 'return 2;', replace: 'return 6;' };
const PIN_C = { id: 'c-loud', find: 'export const c = 3;', replace: 'export const c = 4;' };

interface Ran { status: number | null; stdout: string; stderr: string }

// Runs the body with a fresh directory that holds FILES and with `pins(args)`, which runs the real entry point there with a home of its own.
async function withDir(body: (dir: string, pins: (args: string[]) => Ran, text: (rel: string) => string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-pins-'));
  try {
    const home = join(dir, 'home');
    mkdirSync(home);
    for (const [rel, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    const pins = (args: string[]): Ran => {
      const r = spawnSync(process.execPath, [CLI, 'pins', ...args], {
        cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, HOME: home, USERPROFILE: home },
      });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr };
    };
    await body(dir, pins, (rel) => readFileSync(join(dir, rel), 'utf8'));
  } finally {
    removeDir(dir);
  }
}

test('pins hold: every pin of the task is tried in the order of the plan, and no file is changed', async () => {
  await withDir(async (dir, pins, text) => {
    const reply = `Here are my pins.\n\n${json([PIN_B, PIN_C, PIN_A])}\n`;
    writeFileSync(join(dir, 'pins.json'), reply);
    const r = pins([PLAN, 't1', 'pins.json']);
    assert.equal(r.stdout, 'PASS a-one\nPASS b-two\n2 of 2 pins hold\n');
    assert.equal(r.stderr, '');
    assert.equal(r.status, 0);
    for (const rel of ['src/a.js', 'src/b.js', 'src/c.js', PLAN]) assert.equal(text(rel), FILES[rel], rel);
    assert.equal(text('pins.json'), reply);
  });
});

test('pin fails: a change that leaves the test passing and a line that is not there are FAIL lines, and the command exits 1', async () => {
  await withDir(async (dir, pins, text) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([{ ...PIN_A, replace: 'return 1; // the same value' }, PIN_B]));
    const kept = pins([PLAN, 't1', 'pins.json']);
    assert.equal(kept.stdout, 'FAIL a-one mutant: the test still passes with the change\nPASS b-two\n1 of 2 pins hold\n');
    assert.equal(kept.status, 1);
    assert.equal(text('src/a.js'), FILES['src/a.js']);

    writeFileSync(join(dir, 'pins.json'), JSON.stringify([{ ...PIN_A, find: 'return 9;' }, PIN_B]));
    const absent = pins([PLAN, 't1', 'pins.json']);
    assert.equal(absent.stdout, 'FAIL a-one mutation: find does not occur exactly once in src/a.js\nPASS b-two\n1 of 2 pins hold\n');
    assert.equal(absent.status, 1);
  });
});

test('missing pin: a criterion without a pin is a FAIL line of its own', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A]));
    const one = pins([PLAN, 't1', 'pins.json']);
    assert.equal(one.stdout, 'PASS a-one\nFAIL b-two pin: no pin for this criterion\n1 of 2 pins hold\n');
    assert.equal(one.status, 1);

    writeFileSync(join(dir, 'pins.json'), 'I have no pins yet.\n');
    const none = pins([PLAN, 't1', 'pins.json']);
    assert.equal(none.stdout, 'FAIL a-one pin: no pin for this criterion\nFAIL b-two pin: no pin for this criterion\n0 of 2 pins hold\n');
    assert.equal(none.status, 1);
  });
});

test('one line: what a failing test printed comes out on one line of at most 300 characters', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A, PIN_B, PIN_C]));
    const r = pins([PLAN, 't2', 'pins.json']);
    assert.equal(r.status, 1);
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 3, r.stdout);
    assert.deepEqual(lines.slice(1), ['0 of 1 pins hold', '']);
    const head = 'FAIL c-loud test: line 0 of the failing test line 1 of the failing test ';
    assert.ok(lines[0].startsWith(head), lines[0]);
    assert.equal(lines[0].length, 'FAIL c-loud test: '.length + 300);
  });
});

test('pins usage: wrong arguments, a file that cannot be read, a plan that does not load and an unknown task', async () => {
  await withDir(async (dir, pins) => {
    writeFileSync(join(dir, 'pins.json'), JSON.stringify([PIN_A, PIN_B]));
    for (const args of [[], [PLAN, 't1'], [PLAN, 't1', 'pins.json', 'more']]) {
      assert.deepEqual(pins(args), { status: 2, stdout: '', stderr: USAGE }, args.join(' '));
    }
    assert.deepEqual(pins(['plans/none.md', 't1', 'pins.json']), { status: 2, stdout: '', stderr: 'cannot read plans/none.md\n' });
    assert.deepEqual(pins([PLAN, 't1', 'none.json']), { status: 2, stdout: '', stderr: 'cannot read none.json\n' });
    assert.deepEqual(pins([PLAN, 't9', 'pins.json']), { status: 2, stdout: '', stderr: 'unknown task t9\n' });
    writeFileSync(join(dir, 'bad.md'), 'not a plan\n');
    const bad = pins(['bad.md', 't1', 'pins.json']);
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.ok(bad.stderr.startsWith('sections must be '), bad.stderr);
  });
});

test('pins summary: selfwind with no arguments lists the pins command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-pins-'));
  try {
    const r = spawnSync(process.execPath, [CLI], { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, HOME: dir, USERPROFILE: dir } });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('\n  pins <plan> <task> <pins file>: try the pins of a task, one line per pin\n'), r.stderr);
  } finally {
    removeDir(dir);
  }
});
```

**`README.md`**: one line is added, the line of the block below, exactly as it stands there. It comes directly after the line that starts with `` - `selfwind prove <plan> [checkpoint]` ``. No other line changes.

```text
- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.
```

The pin of `readme-pins-line` changes the words `and it prints one line per pin: ` in that line.

**`test/readme.test.ts`**: the block below comes at the end of the file, after one empty line. Copy it; change no line. No other line of the file changes. Its test holds that the README has exactly one line that starts with `` - `selfwind pins <plan> <task> <pins file>` ``, that it is this line, and that the line before it starts with `` - `selfwind prove <plan> [checkpoint]` ``. (`readme pins line`)

```ts
const PINS = '- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.';

test('readme pins line: pins tries the pins of one task and prints one line per pin', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind pins <plan> <task> <pins file>`'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], PINS);
  assert.ok(readme[readme.indexOf(hits[0]) - 1].startsWith('- `selfwind prove <plan> [checkpoint]`'));
});
```

### t4

The driver tells each builder the pins command, and writes the turns of a session into its ledger line. Two files.

`r.turns` below is the field that t1 adds to `SessionResult`. This task does not wait for t1 or t2: its tests hand in session results that carry `turns` themselves, `valid` in the ledger ignores a field it does not know, and nothing checks the types.

The test of the pins command gives the builder a run of its own: a plan file `plans/p7.md` whose one task is `t7`. A prompt that names `plans/p1.md` or `t1` by hand fails it, and so does a section that names the wrong file or task.

**`src/run.ts`**: three changes. Nothing else in the file changes.

1. Directly after the closing brace of the function `skillBody` come one empty line and the block below. Copy it; change no line.

```ts
// What a builder is told about the pins command: the command of the Selfwind that runs, for its plan file and its task.
export function pinsSection(planFile: string, taskId: string): string {
  const bin = join(SELFWIND, 'bin', 'selfwind.ts').replace(/\\/g, '/');
  return [
    '## Pins command',
    '',
    'Write your pins to `.selfwind/pins.json` and run this once, from your working directory:',
    '',
    '```',
    `node "${bin}" pins ${planFile} ${taskId} .selfwind/pins.json`,
    '```',
    '',
  ].join('\n');
}
```

2. In `startTasks`, the line that starts with `const prompt = ` becomes the line below. The line after it, which adds `## Last attempt`, stays as it is.

```ts
      const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}`
```

3. In `record`, in the object of the `session` line, this line comes directly after the line that ends with `outcome: outcomeOf(r),`:

```ts
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- `pinsSection(planFile, taskId)` gives these lines, each ended by one line break: `## Pins command`, an empty line, the sentence that says to write the pins to `.selfwind/pins.json` and to run the command once, an empty line, a line of three backticks, the command `node "<bin>" pins <plan file> <task id> .selfwind/pins.json`, and a line of three backticks. `<bin>` is the absolute path of `bin/selfwind.ts` of the Selfwind that runs, with forward slashes on every system. (`pins command`)
- The prompt of a builder holds that section for the plan file of the run and for the task it builds, after the builder brief and one empty line. In a first attempt the prompt ends with the section. In a later attempt an empty line and `## Last attempt` follow it. (`pins command`)
- The reviewer of a checkpoint does not get the section. (`pins command`)
- `record` writes `turns` into the `session` line of a session whose result holds a number as its turns, 0 included. That holds for a builder, for a reviewer and for the lead of a re-plan. A session whose result holds `turns: null`, or no `turns` at all, gets a line without that field. (`turns recorded`)

The pins change these lines:

- `run-pins-command`: Leave the pins command out of the prompt of a builder.

```ts
const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}`
```

- `run-turns`: Leave the turns out of every session line.

```ts
...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
```

**`test/run.test.ts`**: one line changes and a block is added. No other line changes.

- The line that imports from `../src/run.ts` without `type` becomes `import { pinsSection, runPlan, skillBody } from '../src/run.ts';`
- At the end of the file, after one empty line, comes the block below. The run of the test has the plan file `plans/p7.md` and its one task `t7`: the builder reads the plan file and the task that its run gives, as `withRepo` and `runOpts` set them. Check that `withRepo` and `runOpts` take a plan file path from the test, and build the plan from `planFor(ONE_CP)` with `t1` replaced by `t7`. Copy the rest as it stands.

```ts
test('pins command: a builder is told the pins command of the Selfwind that runs, for the plan file and the task of its run', async () => {
  const bin = join(ROOT, 'bin', 'selfwind.ts').replace(/\\/g, '/');
  const sectionFor = (file: string, id: string) => [
    '## Pins command', '',
    'Write your pins to `.selfwind/pins.json` and run this once, from your working directory:', '',
    FENCE, `node "${bin}" pins ${file} ${id} .selfwind/pins.json`, FENCE, '',
  ].join('\n');
  assert.equal(pinsSection(PLAN, 't1'), sectionFor(PLAN, 't1'));
  assert.equal(pinsSection('plans/p7.md', 't7'), sectionFor('plans/p7.md', 't7'));
  assert.equal(bin.includes('\\'), false);
  const PLAN7 = 'plans/p7.md';
  const ONE_T7 = planFor(ONE_CP).replaceAll('t1', 't7');
  await withRepo({ [PLAN7]: ONE_T7 }, async (root) => {
    const calls: Call[] = [];
    const start = fakeStart(calls, (c) => (c.role === 'builder' && c.attempt === 0 ? reply('boom', { ok: false }) : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(TWO_LEVELS))), { state: 'done' });
    const section = sectionFor(PLAN7, 't7');
    const builds = calls.filter((c) => c.role === 'builder');
    assert.equal(builds.length, 2);
    assert.ok(builds[0].prompt.endsWith(`\n${FENCE}\n\n${section}`), builds[0].prompt.slice(-400));
    assert.ok(builds[1].prompt.includes(`\n${FENCE}\n\n${section}\n## Last attempt\n\n`), builds[1].prompt.slice(-600));
    const others = calls.filter((c) => c.role !== 'builder');
    assert.ok(others.length > 0);
    assert.equal(others.some((c) => c.prompt.includes('## Pins command')), false);
  });
});

test('turns recorded: a session that gives its turns has them in its ledger line, and one that gives none has no such field', async () => {
  const sessionsOf = (root: string) => read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const newPlan = planFor(ONE_CP).replace('Test goal.', 'Test goal, re-planned.');
    const start = fakeStart([], (c) => {
      if (c.role === 'builder' && c.attempt === 0) return reply('boom', { ok: false, turns: null });
      if (c.role === 'lead') return reply(newPlan, { turns: 3 });
      if (c.role === 'builder') return { ...normal(c), turns: 7 };
      return { ...normal(c), turns: 0 };
    });
    assert.deepEqual(await runPlan(runOpts(root, start, ladderCfg(ONE_LEVEL))), { state: 'done' });
    assert.deepEqual(sessionsOf(root).map((e) => `${e.role} ${'turns' in e ? e.turns : 'none'}`), ['builder none', 'lead 3', 'builder 7', 'reviewer 0']);
  });
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    assert.deepEqual(await runPlan(runOpts(root, fakeStart([], normal), defaults())), { state: 'done' });
    assert.deepEqual(sessionsOf(root).map((e) => `${e.role} ${'turns' in e ? e.turns : 'none'}`), ['builder none', 'reviewer none']);
  });
});
```

### t5

The builder skill tells a builder to try all its pins with the one command. Two files.

**`skills/builder/SKILL.md`**: one line becomes two. In the section `## Pins`, the third line of the list, which is this one:

```text
- Apply it, run the criterion's `test` command, and see it exit non-zero. Then put the file back exactly as it was.
```

is replaced by the two lines below, exactly as they stand here. No other line of the file changes.

```text
- Do not try a pin by hand. Write all your pins to `.selfwind/pins.json`, as the list of your reply, and run the command under `## Pins command` once. For each pin it runs the test, applies the change, sees the test fail and puts the file back, and it prints one line per pin.
- Fix what a `FAIL` line names and run the command again, until every line says `PASS`.
```

**`test/builder-skill.test.ts`**, new. The file is exactly the code below. Copy it; change no line. Its test holds the whole skill: each entry of the list `SKILL` is one line of `skills/builder/SKILL.md`, in the order of the file, and the file ends with one line break. (`builder skill`)

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The whole skill, line by line.
const SKILL = [
  '---',
  'name: builder',
  'description: Builds one task of a plan in its own scratch directory and pins each acceptance criterion with one one-line change that must make its test fail. Use when a session is given a task brief to build. Changes only the files the task owns.',
  '---',
  '# Builder',
  '',
  'You build one task. The brief is your whole instruction: its Goal, Read first, the section of the plan that applies, and its records. Read source only where the brief points.',
  '',
  '## Rules',
  '',
  '- Touch only the files the task owns. Anything else is dropped when the work is promoted.',
  '- No commit, no push, nothing outside the working directory, no secret-shaped text (keys, tokens, passwords, private addresses).',
  "- Make each criterion's test pass. The test's name contains the pattern of the criterion's `test` command. Run that command and read its result.",
  '- Never weaken a test: no skip, no loosened or deleted assertion, no special case for the test in the code.',
  "- Every rule in the task's section gets a test, and that test's name carries the pattern of its criterion.",
  '',
  '## Pins',
  '',
  'For each criterion, choose the one-line change in `mutation.file` that matches `mutation.intent`:',
  '',
  '- `find` occurs exactly once in that file. `find` and `replace` are each on one line, not empty, and differ.',
  '- The change alters behaviour and does not break the syntax.',
  '- Do not try a pin by hand. Write all your pins to `.selfwind/pins.json`, as the list of your reply, and run the command under `## Pins command` once. For each pin it runs the test, applies the change, sees the test fail and puts the file back, and it prints one line per pin.',
  '- Fix what a `FAIL` line names and run the command again, until every line says `PASS`.',
  '',
  '## Reply',
  '',
  'Reply with the pins and nothing else: one record per criterion, as one `json` block.',
  '',
  '```json',
  '[{"id": "add-sum", "find": "return a + b;", "replace": "return a - b;"}]',
  '```',
  '',
  'Each record has exactly the fields `id`, `find` and `replace`. Each value is a non-empty string on one line.',
];

test('builder skill: the file is this text, line for line', () => {
  const text = readFileSync(new URL('../skills/builder/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(text, SKILL.join('\n') + '\n');
});
```

The pin changes the first of the two new lines of the skill:

- `skill-builder-pins`: Let a builder try each pin by hand again.

```text
- Do not try a pin by hand. Write all your pins to `.selfwind/pins.json`, as the list of your reply, and run the command under `## Pins command` once. For each pin it runs the test, applies the change, sees the test fail and puts the file back, and it prints one line per pin.
```

## Checkpoints

```json
[
  {"id":"c1","title":"One command for all pins of a builder, and the turns in the ledger","delivers":"`selfwind pins <plan> <task> <pins file>` tries every pin of a task and prints one line per pin. A builder is told that command in its prompt and by its skill, and the ledger line of every session of a build holds the number of turns the harness counted.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),work=path.join(dir,'work');fs.mkdirSync(home);for(const d of ['src','test','plans'])fs.mkdirSync(path.join(work,d),{recursive:true});const env={...process.env,HOME:home,USERPROFILE:home};const tick=String.fromCharCode(96).repeat(3);const block=(v)=>tick+'json\\n'+JSON.stringify(v)+'\\n'+tick;const tasks=[{id:'t1',checkpoint:'c1',title:'One file',owns:['src/a.js','test/a.test.js'],waits:[],why:''}];const cps=[{id:'c1',title:'One file',delivers:'a',use:['node','-e','process.exit(0)'],status:'open',commit:null,evidence:null}];const crits=[{id:'a-one',task:'t1',claim:'a gives one',test:['node','--test','--test-name-pattern','a gives one','test/a.test.js'],mutation:{file:'src/a.js',intent:'Give two.',find:'',replace:''},status:'failed',evidence:null}];const plan=['# Plan','','## Goal','','One file.','','## Read first','','Nothing.','','## Tasks','',block(tasks),'','### t1','','Write src/a.js.','','## Checkpoints','',block(cps),'','## How it runs','','One task.','','## The proof','',block(crits),'','## Review and hand over','','None.',''].join('\\n');const source='export function a() {\\n  return 1;\\n}\\n';const files={'package.json':'{\"type\":\"module\"}\\n','src/a.js':source,'test/a.test.js':\"import { test } from 'node:test';\\nimport assert from 'node:assert/strict';\\nimport { a } from '../src/a.js';\\n\\ntest('a gives one', () => {\\n  assert.equal(a(), 1);\\n});\\n\",'plans/0001-one-file.md':plan};for(const [rel,text] of Object.entries(files))fs.writeFileSync(path.join(work,rel),text);const run=(pins)=>{fs.writeFileSync(path.join(work,'pins.json'),JSON.stringify(pins));return cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'pins','plans/0001-one-file.md','t1','pins.json'],{cwd:work,env,encoding:'utf8',timeout:120000});};const good=run([{id:'a-one',find:'return 1;',replace:'return 2;'}]);const bad=run([{id:'a-one',find:'return 1;',replace:'return 1; // the same value'}]);const same=fs.readFileSync(path.join(work,'src','a.js'),'utf8')===source;const ok=good.status===0&&good.stdout==='PASS a-one\\n1 of 1 pins hold\\n'&&bad.status===1&&String(bad.stdout)==='FAIL a-one mutant: the test still passes with the change\\n0 of 1 pins hold\\n'&&same;process.stdout.write(String(good.stdout)+String(good.stderr)+String(bad.stdout)+String(bad.stderr));fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"e72566f7f9213fed10e05ada157fac8881377123","evidence":"2026-12-01T11:16:49.607Z: 13 of 13 criteria proved. Tokens 1934364, wall clock 442 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, t5 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. The five tasks run side by side: no task needs the code of another while it is built. t4 says in its section why it does not wait for t1 and t2.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The builders of this plan try their pins the way their own instructions say, by hand: the Selfwind that builds this plan does not have the pins command yet. The plan after this one is the first whose builders get it.
4. The driver runs the `use` command in the root of the plan's work tree, so `bin/selfwind.ts` is the code this plan builds. The command makes a temp directory with a home of its own and a tiny project in it: `src/a.js`, `test/a.test.js`, a plan with one task and one criterion, and a pins file. There it runs `node bin/selfwind.ts pins plans/0001-one-file.md t1 pins.json` twice, through the real entry point. The first time the pin holds: it expects exit 0 and the lines `PASS a-one` and `1 of 1 pins hold`. The second time the change leaves the test passing: it expects exit 1 and the lines `FAIL a-one mutant: the test still passes with the change` and `0 of 1 pins hold`. Then it checks that `src/a.js` is as it was, and removes the directory. It starts no session and needs no git. On the code of before this plan it exits 1, because there is no `pins` command. It takes about one second.
5. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"adapter-turns","task":"t1","claim":"A session gives the turns of its result line.","test":["node","--test","--test-name-pattern","session turns","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Give null for the turns of every session.","find":"turns: turnsOf(o),","replace":"turns: null,"},"status":"passed","evidence":"2026-12-01T11:14:43.912Z test 2562 ms, changed run exit 1"},
  {"id":"adapter-turn-shapes","task":"t1","claim":"Only a whole number of 0 or more counts as the turns of a session.","test":["node","--test","--test-name-pattern","turn shapes","test/adapter.test.ts"],"mutation":{"file":"src/adapters/claude-code.ts","intent":"Take a number of turns that is not whole.","find":"return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;","replace":"return typeof n === 'number' && n >= 0 ? n : null;"},"status":"passed","evidence":"2026-12-01T11:14:44.180Z test 130 ms, changed run exit 1"},
  {"id":"ledger-turns-kept","task":"t2","claim":"A session line is valid with its turns and without them.","test":["node","--test","--test-name-pattern","turns kept","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Refuse a session line that holds no turns.","find":"if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;","replace":"if (kind === 'session' && (turns === undefined || typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;"},"status":"passed","evidence":"2026-12-01T11:14:44.463Z test 151 ms, changed run exit 1"},
  {"id":"ledger-turns-refused","task":"t2","claim":"A session line whose turns are no number of 0 or more is not valid.","test":["node","--test","--test-name-pattern","turns refused","test/ledger.test.ts"],"mutation":{"file":"src/ledger.ts","intent":"Take any value as the turns of a session line.","find":"if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;","replace":"if (false) return false;"},"status":"passed","evidence":"2026-12-01T11:14:44.723Z test 127 ms, changed run exit 1"},
  {"id":"pins-hold","task":"t3","claim":"Every pin of a task that holds is counted, and the command exits 0 when all of them hold.","test":["node","--test","--test-name-pattern","pins hold","test/pins-cmd.test.ts"],"mutation":{"file":"src/cmd/pins.ts","intent":"Leave a pin that holds out of the count.","find":"held++;","replace":"held += 0;"},"status":"passed","evidence":"2026-12-01T11:14:45.582Z test 403 ms, changed run exit 1"},
  {"id":"pins-fail","task":"t3","claim":"The command exits 1 when a pin does not hold.","test":["node","--test","--test-name-pattern","pin fails","test/pins-cmd.test.ts"],"mutation":{"file":"src/cmd/pins.ts","intent":"Exit 0 whatever the pins did.","find":"return held === criteria.length ? 0 : 1;","replace":"return 0;"},"status":"passed","evidence":"2026-12-01T11:14:46.561Z test 600 ms, changed run exit 1"},
  {"id":"pins-missing","task":"t3","claim":"A criterion without a pin is a FAIL line.","test":["node","--test","--test-name-pattern","missing pin","test/pins-cmd.test.ts"],"mutation":{"file":"src/cmd/pins.ts","intent":"Say PASS for a criterion that has no pin.","find":"console.log(`FAIL ${c.id} pin: no pin for this criterion`);","replace":"console.log(`PASS ${c.id}`);"},"status":"passed","evidence":"2026-12-01T11:14:47.242Z test 386 ms, changed run exit 1"},
  {"id":"pins-one-line","task":"t3","claim":"What went wrong with a pin is printed on one line of at most 300 characters.","test":["node","--test","--test-name-pattern","one line","test/pins-cmd.test.ts"],"mutation":{"file":"src/cmd/pins.ts","intent":"Print what a failing test printed as it is.","find":"return text.replace(/\\s+/g, ' ').trim().slice(0, DETAIL_MAX);","replace":"return text.slice(0, DETAIL_MAX);"},"status":"passed","evidence":"2026-12-01T11:14:47.755Z test 261 ms, changed run exit 1"},
  {"id":"pins-usage","task":"t3","claim":"Any number of arguments but three prints the usage and exits 2.","test":["node","--test","--test-name-pattern","pins usage","test/pins-cmd.test.ts"],"mutation":{"file":"src/cmd/pins.ts","intent":"Take fewer than three arguments.","find":"if (args.length !== 3) return refuse(USAGE, 2);","replace":"if (args.length < 3) return refuse(USAGE, 2);"},"status":"passed","evidence":"2026-12-01T11:14:49.013Z test 692 ms, changed run exit 1"},
  {"id":"readme-pins-line","task":"t3","claim":"The README says what the pins command does.","test":["node","--test","--test-name-pattern","readme pins line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out that it prints one line per pin.","find":"and it prints one line per pin: `PASS`","replace":"and it prints one line per pin `PASS`"},"status":"passed","evidence":"2026-12-01T11:14:49.255Z test 117 ms, changed run exit 1"},
  {"id":"run-pins-command","task":"t4","claim":"The prompt of a builder holds the pins command for the plan file and the task of its run.","test":["node","--test","--test-name-pattern","pins command","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the pins command out of the prompt of a builder.","find":"const prompt = `${skillBody('builder')}\\n\\n${builderBrief(text, t.id)}\\n${pinsSection(planFile, t.id)}`","replace":"const prompt = `${skillBody('builder')}\\n\\n${builderBrief(text, t.id)}`"},"status":"passed","evidence":"2026-12-01T11:14:53.138Z test 1830 ms, changed run exit 1"},
  {"id":"run-turns","task":"t4","claim":"A session of a build that gives its turns has them in its ledger line.","test":["node","--test","--test-name-pattern","turns recorded","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Leave the turns out of every session line.","find":"...(typeof r.turns === 'number' ? { turns: r.turns } : {}),","replace":"...{},"},"status":"passed","evidence":"2026-12-01T11:14:59.206Z test 3943 ms, changed run exit 1"},
  {"id":"skill-builder-pins","task":"t5","claim":"The builder skill tells a builder to run the pins command once and not to try a pin by hand.","test":["node","--test","--test-name-pattern","builder skill","test/builder-skill.test.ts"],"mutation":{"file":"skills/builder/SKILL.md","intent":"Let a builder try each pin by hand again.","find":"- Do not try a pin by hand. Write all your pins to `.selfwind/pins.json`, as the list of your reply, and run the command under `## Pins command` once. For each pin it runs the test, applies the change, sees the test fail and puts the file back, and it prints one line per pin.","replace":"- Try each pin by hand: apply the change, run the criterion's `test` command, and see it exit non-zero. Then put the file back exactly as it was."},"status":"passed","evidence":"2026-12-01T11:14:59.523Z test 165 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, are `src/cmd/pins.ts`, `test/pins-cmd.test.ts` and `test/builder-skill.test.ts` the code of this plan line for line, did `src/adapters/claude-code.ts`, `src/ledger.ts` and `src/run.ts` change in the places their task names and nowhere else, did `test/adapter.test.ts`, `test/ledger.test.ts`, `test/run.test.ts` and `test/readme.test.ts` get their block at the end and, next to it, only the line their task names, does the diff of `README.md` show exactly one added line, does the diff of `skills/builder/SKILL.md` show one line that became two, does the pins-command test of `test/run.test.ts` use a plan file other than `plans/p1.md` and a task other than `t1`, does any test start a real session or run the real entry point without a home of its own, and does any test leave a directory behind.

Hand over: the plan file and git are the whole state. What to read after this plan: the `turns` of the builder sessions in `.selfwind/ledger.jsonl` of the plans that follow, next to their tokens. Before this plan a builder session used 362,766 tokens on average, and its turns were not written down.

The field `num_turns` was seen in the result line of five real sessions on 2026-12-01 (harness 2.1.333). The tests read it as the fake harness prints it. When a later harness prints no such field, every `turns` is null, no ledger line gets the field, and nothing else changes.

Left out on purpose, with the reason:

- The turns of the sessions that plan a goal, that review a plan and that `selfwind session` starts. Those write their ledger lines in other files, `src/cmd/start.ts`, `src/planreview.ts` and `src/cmd/session.ts`. Builders, reviewers and re-plan leads are where the tokens go.
- A typed API for the board and for git, the rest of charter rule 12. It waits for the board.
- Turns in `selfwind status` or in the evidence of a checkpoint. The ledger holds them, and a script reads them.
- `selfwind pins` does not write the pins into the plan. The driver still takes the pins from the reply of the builder and proves each one itself.
- `selfwind brief` prints the builder brief without the pins section. The driver adds the section when it starts a builder.
- More than 300 characters of what a failing test printed. A builder that needs more runs that test itself.
- Nothing was run on Linux.

Next plans, in order. Each is planned when its turn comes:

1. Ponytail in our own words: the rules about the least new code in the builder skill, a list `skipped` in the builder's reply, and the reviewer sees it.
2. The model of `plan` in the config plans a bare goal and splits a goal that is too big into goals of their own. The rewrite after a failed plan review moves to that model with it.
3. The seat picker takes the seat with the most room.
4. A pass over the README: diagrams, a logo, how to use it.

## Replaced

- readme-pins-line, replaced by 0023-readme-short: The line about the pins command now stands in docs/commands.md, which commands-lines holds.
