# Plan 0024: the models of each role are a setting

## Goal

Which models a role runs on becomes a setting of the repo. Today `selfwind.config.json` has two keys for it: `ladder`, one list of `[model, effort]` pairs that every builder, every reviewer and every lead climbs, and `plan`, the one pair a plan session starts on. A repo cannot give its builders other models than its leads. With this plan the config takes a key `models` that holds a list of pairs for each of four roles: `planner`, `lead`, `builder` and `reviewer`, for example `{"models": {"builder": [["haiku", "low"], ["sonnet", "high"]]}}`. A role starts on the first pair of its list and goes on to the next pair where it goes one level up today. A role without a list keeps what `ladder` and `plan` give it today, so a repo that sets nothing sees one change, the one the owner asked for on 2026-12-01: the lead that plans a goal of `selfwind start "<goal>"` and the lead that rewrites a plan after a failed read run on the pairs of the planner, by default `claude-fable-5-2` at `xhigh`, where they started on the cheapest pair of the ladder before. Because that default is one pair, a planner list of one pair plans a goal twice at most, the second time with the errors of the first plan, so a slip in the form of a plan does not park the goal at once. It works when a repo whose config names two pairs for `builder` builds its tasks on those two pairs while its reviewer and its lead keep theirs, when a config with a role that is not known or with an empty list is refused with a line that names the key, and when the next goal that the daemon plans shows a `lead` line with `claude-fable-5-2` in `.selfwind/ledger.jsonl`.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below", "becomes the line of the block below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it.
  - Where a task says that a line becomes another line, the line keeps the spaces in front of it. Every block shows its lines with their spaces.
  - Cap every test run at 300 s (`timeout 300 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test files in full before you reply, not only the tests your criteria name. `test/run.test.ts` and `test/start.test.ts` take about 100 seconds each, the other test files of this plan less than 10 seconds. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind plan`, `selfwind seats --fresh` or `selfwind demo`. The driver runs the `use` command of the checkpoint; you do not.
  - A test that exists today changes only where a task names its line. No other test is changed, renamed or removed.
  - A block that is added at the end of a test file holds no import line. Every name it uses is imported or defined in that file above it; the task says which.
  - The name of a new test does not hold a test pattern of an earlier plan for its file. In `test/config.test.ts` they are `defaults`, `unknown key`, `suite`, `unknown gate`, `plan pair: the default` and `plan pair: a wrong shape`. In `test/moves.test.ts` they are `order`, `step up`, `re-plan then park`, `deadline` and `parallel`. In `test/run.test.ts` they are `resume`, `secret refused`, `done after proof`, `seat rotation`, `answer first`, `answer note`, `answer once`, `pins command`, `turns recorded`, `skipped shown`, `skipped rebuilt`, `review files shown`, `review files gone`, `review files left`, `reading written` and `roomier seat`. In `test/planreview.test.ts` they are `uncommitted plan`, `review pass`, `no verdict`, `review fail recorded`, `plan rewrite`, `refused rewrite`, `still failing`, `limited review`, `build begun`, `one read`, `files shown`, `files new`, `files left out`, `files left all` and `review turns`. In `test/start.test.ts` they are `rejected plan`, `parks one`, `touch`, `gate answer`, `park answer: the answer to a park question`, `other answers: an answer to a lead`, `approval kept`, `approval used`, `park answer used`, `start records`, `start tells the daemon`, `plan review first`, `plan review skipped` and `plan review is no gate`. In `test/plan-cmd.test.ts` they are `opening: the brief holds`, `plan session: opens the harness`, `print: prints the opening`, `open session: a prompt with line breaks` and `readme: the plan and add commands`.
  - Each pin of your task stands in your task section with the find and the replace that were tried. Each makes its test fail and each find text stands in its file exactly once: hand the pins in as they stand.
  - Every text under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file. Criteria of earlier plans change these texts, so they stay:
  - `src/config.ts`: `['haiku','low'],['haiku','high'],`, `` errors.push(`unknown key ${key}`); ``, `  if ('suite' in raw) {`, `v.every((g) => typeof g === 'string' && GATES.includes(g));`, `plan: ['claude-fable-5-2', 'xhigh'],`, `if (isPair(value('plan'))) config.plan = value('plan') as [string, string];`
  - `src/moves.ts`: `  if (state.review === 'todo') {`, `level: t.level + 1 })) };`, `if (state.replans === 0) return`, `deadlineMs: cfg.deadlines.build,`, `tasks: startable.map((t) => ({ id: t.id, level: t.level })),`
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`, `` const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}` ``, `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`, `skipped.set(taskId, parseSkipped(replies.get(taskId) ?? ''));`, `` prompt: `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`, ``, `const shown = filesSection(files, 'The files the diff names, as they stand after the build.', 'Not there any more');`, `...readingFields(r.limits),`
  - `src/planreview.ts`: `if (!committed(o.root, planFile)) {`, `${skill}\n\n${planReviewBrief(text)}`, `if (reasons.length === 0) {`, `reasons: reasons.join('\n') });`, `writeFileSync(join(o.root, planFile), got.text);`, `if (checkNewPlan(got.text).length > 0) continue;`, `if (!r.limited) return r;`, `if (readQuestions(root, planId).some((q) => q.id.startsWith('park-'))) return true;`, `if (await rewrite(o, planFile, text, reasons)) return 'rewritten';`, `` parts.push(`### ${file}\n\n${fence(text)}`); ``, `((e as { code?: string }).code === 'ENOENT' ? owned.fresh : owned.left).push(file);`, `if (owned.left.length > 0) parts.push(`, `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`, `if (text.includes('\0') || text.length > room) { owned.left.push(file); continue; }`, `const shown = filesSection(owned, 'The files the tasks own, as they stand before the build.', 'Not there yet');`
  - `src/cmd/start.ts`: `const errors = checkNewPlan(got.text);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`, `const approved = given.map((a) => a.gate);`, `const spent = seen.shipped ? given.map((a) => a.id) : [];`, `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));`, `const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };`, `if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));`, `` writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`); ``, `log(readyLine(plan, await handOver(process.cwd())));`, `if (!buildBegun(root, planId)) await reviewPlan(`, `log: d.log });`
  - `src/cmd/plan.ts`: `const ideaLines = ['## Idea', '', idea, ''];`, `if (opts.print) { out(text); return 0; }`
  - `docs/commands.md`: `# Commands`, `` - `selfwind heal` runs ``, `Only one daemon runs at a time.`, `The fuller of the two counts, and a window whose reset has passed counts as empty.`, `is what a plan session with a human follows.`
- One pinned text of an earlier plan goes, because the goal needs it: `effort: config.plan[1] });` in `src/cmd/plan.ts`, the end of the line that task t5 replaces.
- What exists, read on 2026-12-01 with plan 0023 as the last plan on main:
  - `loadConfig(text)` in `src/config.ts` reads the text of `selfwind.config.json`. `Config` holds `ladder`, a list of `[model, effort]` pairs, and `plan`, one pair. `KEYS` names the keys the file may hold: another key is the error `unknown key <key>`. With any error `loadConfig` gives `config: null`. `isLadder(v)` is true for a list that is not empty and holds only lists of two strings, of which the first fits the pattern `MODEL` and the second is one of `EFFORTS`.
  - `ladder` is read in three files today, and `plan` in one. In `src/run.ts`: a builder in `startTasks`, the reviewer of a checkpoint in `reviewStep`, the two pairs of the evidence line in `commitCheckpoint` and the lead of a re-plan in `replan`. In `src/planreview.ts`: the reader of a new plan in `reviewPlan`, on the second pair of the ladder or on its only pair, and the lead that rewrites a plan in `rewrite`, from the first pair on. In `src/cmd/start.ts`: the lead that plans a goal in `align`, from the first pair on. `config.plan` is read in `planSession` of `src/cmd/plan.ts`.
  - `nextMove(state, now, cfg)` in `src/moves.ts` reads `cfg.ladder` only for its length. A task starts at level 0. A task that fails below the top gets a `step-up` move to the next level, and a task that fails at the top gets a `re-plan` move, or a `park` move after a re-plan. The `review` move carries the level of the review. `src/run.ts` hands its whole config to `nextMove`, and no other file calls it.
  - In `align` of `src/cmd/start.ts`, a session that is not ok, a reply that is refused and a plan that the check rejects each go on to the next level, with the reason under `## Last attempt` in the next prompt. After the last level the goal parks with the question `no-plan`. A reply with questions parks the goal at once.
  - A session that plans a goal, rewrites a plan or re-plans a checkpoint starts with the role `lead` and the lead skill, and its line in the ledger says `lead`. That stays so: the planner is a list of models, not another kind of session.
- The code and the tests of the five tasks were run on this PC on 2026-12-01, against the code that exists with plan 0023 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 874 tests, 872 passed, none failed, 2 skipped; the same 2 are skipped without this plan. The suite ran with a home directory of its own in which no harness is logged in.
- Fixtures that exist, by test file:
  - `test/config.test.ts`: `DEFAULT_LADDER` is the five pairs of the default ladder. `test`, `assert`, `defaults`, `GATES`, `loadConfig` and `readConfig` are imported there.
  - `test/moves.test.ts`: `cfg` is the `MoveCfg` every test hands to `nextMove`; `withTasks(tasks, over)` gives a state with those tasks. `test`, `assert`, `initialState`, `nextMove` and the types `MoveCfg`, `State` and `TaskState` are imported there.
  - `test/run.test.ts`: `PLAN` is `plans/p1.md`; `planFor(spec)` gives the text of a plan; `ONE_CP` is the spec of one checkpoint `c1` with one task `t1`; `withRepo(files, body)` makes a git repo with those files, awaits its body and removes the repo; `git(cwd, args)` runs git and gives what it printed; `fakeStart(calls, behave)` gives a `Start` that records each call as a `Call` with its `role`, `model` and `effort`, counts in `attempt` the earlier calls of the same role and task, and returns what `behave(call)` gives; `normal(call)` plays a builder that writes the files of its task and replies with its pins, a reviewer that passes and a lead that gives no plan; `reply(text, over)` gives the result of a session and `verdict(pass, reasons)` the text of a review; `runOpts(root, start, config)` gives the options of `runPlan` with the one seat `a`. `test`, `assert`, `defaults`, `loadPlan`, `runPlan`, `read` and `ledgerFile` are imported there, and so are the types `Config` and `Role`. The type `Call` is defined there.
  - `test/planreview.test.ts`: `LADDER` is four pairs, from `haiku` at `low` to `opus` at `max`, of which the second is `sonnet` at `high`; `CONFIG` is the config that `optsOf` uses; `withRepo(body)` makes a git repo that holds the committed plan `plans/p1.md` and removes it; `planOne(goal)` gives the text of that plan with another goal; `harness(reviews, leads)` gives a `Harness`: a session with the role `lead` gets the next entry of `leads`, every other session the next entry of `reviews`, and a session with no entry left throws; `verdict(pass, reasons)` gives the text of a review; `optsOf(root, h, lines, over)` gives the options of `reviewPlan`, with the log lines in `lines`. `test`, `assert`, `defaults`, `read`, `ledgerFile` and `reviewPlan` are imported there, and so is the type `Config`. The type `Harness` is defined there.
  - `test/start.test.ts`: `settings(over, ladder)` gives the config of a test and the files of its repo, with a ladder of the two pairs `haiku` at `low` and `sonnet` at `high` unless one is given; `withRepo(files, body)` makes a git repo with those files and removes it; `planOne()` gives the text of a plan with one task; `harness(leads)` gives a `Harness` whose lead sessions reply with the entries of `leads` in order and throw when none is left, whose builders build and whose reviewers pass; `startAndCarry(opts)` writes a goal down and carries its plan; `depsOf(h, config, lines)` gives the options of a carry, with the log lines in `lines`; `leadCalls(h)` gives the calls with the role `lead`; `inOrder(lines, wants)` checks that each wanted start of a line comes after the one before it. `test`, `assert`, `checkNewPlan`, `read` and `ledgerFile` are imported there. The type `Harness` is defined there.
  - `test/plan-cmd.test.ts`: `tempDir()` gives a fresh directory that is removed after the tests; `writeTree(root, files)` writes files into it; `fakeOpen()` gives an `open` that starts nothing and its `calls`, each with the `model` and the `effort` it was asked for. `test`, `assert` and `planSession` are imported there.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The config takes a list of models for each role","owns":["src/config.ts","test/config.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"A run builds, reviews and re-plans on the lists of the builder, the reviewer and the lead","owns":["src/moves.ts","test/moves.test.ts","src/run.ts","test/run.test.ts"],"waits":["t1"],"why":"src/run.ts imports modelsOf, which t1 adds to src/config.ts, and its tests give the config the key models."},
  {"id":"t3","checkpoint":"c1","title":"A new plan is read on the first pair of the reviewer and rewritten on the pairs of the planner","owns":["src/planreview.ts","test/planreview.test.ts"],"waits":["t1"],"why":"src/planreview.ts imports modelsOf, which t1 adds to src/config.ts, and its tests give the config the key models."},
  {"id":"t4","checkpoint":"c1","title":"A goal is planned on the pairs of the planner, and a list of one pair twice","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t1"],"why":"src/cmd/start.ts imports modelsOf, which t1 adds to src/config.ts, and its tests give the config the key models."},
  {"id":"t5","checkpoint":"c1","title":"The plan session starts on the first pair of the planner, and the commands page says so","owns":["src/cmd/plan.ts","test/plan-cmd.test.ts","docs/commands.md","test/commands-doc.test.ts"],"waits":["t1"],"why":"src/cmd/plan.ts imports modelsOf, which t1 adds to src/config.ts, and its test gives the config file the key models."}
]
```

### t1

The config takes the key `models`, and one function gives the list of a role. Two files.

**`src/config.ts`** becomes exactly the code below. Copy it; change no line. Against the file as it stands: `Config` gets the field `models`; the type `ModelRole` is new; `KEYS` gets `'models'` after `'plan'`; the list `ROLE_KEYS` is new; `defaults()` gives `models: {}`; the function `modelsOf` is new, directly before `loadConfig`; and `loadConfig` gets the part that reads `models`, directly before the part that reads `deadlines`. Nothing else changes.

```ts
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Config {
  ladder: [string, string][];
  plan: [string, string];
  models: { planner?: [string, string][]; lead?: [string, string][]; builder?: [string, string][]; reviewer?: [string, string][] };
  deadlines: { build: number; test: number; review: number; use: number; suite: number };
  window_ms: number;
  gates: string[];
  protected: string[];
  release: string[] | null;
  health: string[] | null;
  rollback: string[] | null;
  suite: string[] | null;
}

export type ModelRole = 'planner' | 'lead' | 'builder' | 'reviewer';

export const CONFIG_FILE = 'selfwind.config.json';
export const GATES: readonly string[] = ['merge', 'release'];

const KEYS = ['ladder', 'plan', 'models', 'deadlines', 'window_ms', 'gates', 'protected', 'release', 'health', 'rollback', 'suite'];
const DEADLINE_KEYS = ['build', 'test', 'review', 'use', 'suite'];
const ROLE_KEYS = ['planner', 'lead', 'builder', 'reviewer'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL = /^[A-Za-z0-9._[\]-]+$/;
const MAX_MS = 2147483647;

export function defaults(): Config {
  return {
    ladder: [['haiku','low'],['haiku','high'],['sonnet','medium'],['sonnet','high'],['opus','high']],
    plan: ['claude-fable-5-2', 'xhigh'],
    models: {},
    deadlines: { build: 1200000, test: 120000, review: 600000, use: 300000, suite: 600000 },
    window_ms: 18000000,
    gates: [],
    protected: ['.git/', '.selfwind/', '.claude/', 'selfwind.config.json'],
    release: null,
    health: null,
    rollback: null,
    suite: null,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isMs(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_MS;
}

function isStrings(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((s) => typeof s === 'string' && s.length > 0);
}

function isNonEmptyStrings(v: unknown): v is string[] {
  return isStrings(v) && v.length > 0;
}

function isGates(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((g) => typeof g === 'string' && GATES.includes(g));
}

function isLadder(v: unknown): v is [string, string][] {
  return Array.isArray(v) && v.length > 0 && v.every((p) =>
    Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string'
    && MODEL.test(p[0]) && EFFORTS.includes(p[1]));
}

function isPair(v: unknown): v is [string, string] {
  return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string'
    && MODEL.test(v[0]) && EFFORTS.includes(v[1]);
}

// The list of [model, effort] pairs of a role: its list under `models`, or else what `ladder` and `plan` give.
export function modelsOf(config: Config, role: ModelRole): [string, string][] {
  const own = config.models[role];
  if (own !== undefined) return own;
  if (role === 'planner') return [config.plan];
  if (role === 'reviewer' && config.ladder.length > 1) return config.ladder.slice(1);
  return config.ladder;
}

export function loadConfig(text: string | null): { config: Config | null; errors: string[] } {
  if (text === null) return { config: defaults(), errors: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { config: null, errors: ['config is not valid JSON'] };
  }
  if (!isObject(raw)) return { config: null, errors: ['config must be a JSON object'] };

  const config = defaults();
  const errors: string[] = [];
  for (const key of Object.keys(raw)) {
    if (!KEYS.includes(key)) errors.push(`unknown key ${key}`);
  }
  const value = (key: string): unknown => raw[key];

  if ('ladder' in raw) {
    if (isLadder(value('ladder'))) config.ladder = value('ladder') as [string, string][];
    else errors.push('ladder must be a non-empty list of [model, effort] pairs');
  }
  if ('plan' in raw) {
    if (isPair(value('plan'))) config.plan = value('plan') as [string, string];
    else errors.push('plan must be a [model, effort] pair');
  }
  if ('models' in raw) {
    const m = value('models');
    if (!isObject(m)) {
      errors.push('models must be an object');
    } else {
      for (const name of Object.keys(m)) {
        const list = m[name];
        if (!ROLE_KEYS.includes(name)) {
          errors.push(`unknown key models.${name}`);
        } else if (!isLadder(list)) {
          errors.push(`models.${name} must be a non-empty list of [model, effort] pairs`);
        } else {
          config.models[name as ModelRole] = list;
        }
      }
    }
  }
  if ('deadlines' in raw) {
    const d = value('deadlines');
    if (!isObject(d)) {
      errors.push('deadlines must be an object');
    } else {
      for (const name of Object.keys(d)) {
        if (!DEADLINE_KEYS.includes(name)) {
          errors.push(`unknown key deadlines.${name}`);
        } else if (!isMs(d[name])) {
          errors.push(`deadlines.${name} must be a whole number from 1 to ${MAX_MS}`);
        } else {
          config.deadlines[name as keyof Config['deadlines']] = d[name];
        }
      }
    }
  }
  if ('window_ms' in raw) {
    if (isMs(value('window_ms'))) config.window_ms = value('window_ms') as number;
    else errors.push(`window_ms must be a whole number from 1 to ${MAX_MS}`);
  }
  if ('gates' in raw) {
    if (isGates(value('gates'))) config.gates = value('gates') as string[];
    else errors.push('gates must be a list of "merge" or "release"');
  }
  if ('protected' in raw) {
    if (isStrings(value('protected'))) config.protected = value('protected') as string[];
    else errors.push('protected must be a list of non-empty strings');
  }
  for (const key of ['release', 'health', 'rollback'] as const) {
    if (key in raw) {
      const v = value(key);
      if (v === null || isNonEmptyStrings(v)) config[key] = v as string[] | null;
      else errors.push(`${key} must be null or a non-empty list of non-empty strings`);
    }
  }
  if ('suite' in raw) {
    const v = value('suite');
    if (v === null || isNonEmptyStrings(v)) config.suite = v as string[] | null;
    else errors.push('suite must be null or a non-empty list of non-empty strings');
  }

  if (errors.length > 0) return { config: null, errors };
  return { config, errors };
}

export function readConfig(root: string): { config: Config | null; errors: string[] } {
  const file = join(root, CONFIG_FILE);
  return loadConfig(existsSync(file) ? readFileSync(file, 'utf8') : null);
}
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/config.test.ts`.

- Without a config file, and with a file that does not hold `models`, `config.models` is an empty object. (`role lists`)
- `modelsOf(config, role)` gives the list a role has under `models`. Without such a list it gives the planner one pair, the pair of `plan`; it gives the lead and the builder the list of `ladder`; and it gives the reviewer the list of `ladder` without its first pair. That holds for the default ladder and plan pair and for a ladder and a plan pair that the file gives. (`role lists`)
- With one pair in the ladder, a reviewer without a list of its own gets that pair. (`short ladder`)
- A list under `models` for `planner`, `lead`, `builder` or `reviewer` is read into `config.models` under that name, and `modelsOf` gives it for that role while the other three roles keep what they had. `models` may be an empty object, and it may hold a list for all four roles. (`role list given`)
- `models` that is no object is the error `models must be an object`. (`role list refused`)
- A key of `models` that is none of the four roles is the error `unknown key models.<key>`. (`role list refused`)
- A list of a role that `isLadder` refuses is the error `models.<role> must be a non-empty list of [model, effort] pairs`: an empty list, a value that is no list, a pair that is not two strings, a model that does not fit the pattern and an effort that is not known. (`role list refused`)
- Each key of `models` that is wrong gets a line of its own, in the order of the file, and with such a line `config` is null. (`role list refused`)

**`test/config.test.ts`**: two changes. No other line that is there today changes.

1. The line `import { defaults, GATES, loadConfig, readConfig } from '../src/config.ts';` becomes the line of the block below.

```ts
import { defaults, GATES, loadConfig, modelsOf, readConfig } from '../src/config.ts';
```

2. At the end of the file, after one empty line, comes the block below. Copy it; change no line. It holds no import line: `modelsOf` comes from the import line above, and every other name it uses is imported or defined in the file above it.

```ts
const PAIRS = '[["m1","low"],["m2","high"]]';
const ROLES = ['planner', 'lead', 'builder', 'reviewer'] as const;

test('role lists: without a list of its own a role gets what ladder and plan give', () => {
  const none = loadConfig(null).config;
  assert.ok(none !== null);
  assert.deepEqual(none.models, {});
  assert.deepEqual(modelsOf(none, 'planner'), [['claude-fable-5-2', 'xhigh']]);
  assert.deepEqual(modelsOf(none, 'lead'), DEFAULT_LADDER);
  assert.deepEqual(modelsOf(none, 'builder'), DEFAULT_LADDER);
  assert.deepEqual(modelsOf(none, 'reviewer'), DEFAULT_LADDER.slice(1));
  // A ladder and a plan pair in the file are what the roles fall back on.
  const given = loadConfig('{"ladder":[["a","low"],["b","high"],["c","max"]],"plan":["p","medium"]}').config;
  assert.ok(given !== null);
  assert.deepEqual(given.models, {});
  assert.deepEqual(modelsOf(given, 'planner'), [['p', 'medium']]);
  assert.deepEqual(modelsOf(given, 'lead'), [['a', 'low'], ['b', 'high'], ['c', 'max']]);
  assert.deepEqual(modelsOf(given, 'builder'), [['a', 'low'], ['b', 'high'], ['c', 'max']]);
  assert.deepEqual(modelsOf(given, 'reviewer'), [['b', 'high'], ['c', 'max']]);
});

test('short ladder: with one pair in the ladder the reviewer gets that pair', () => {
  const { config } = loadConfig('{"ladder":[["a","low"]]}');
  assert.ok(config !== null);
  assert.deepEqual(modelsOf(config, 'reviewer'), [['a', 'low']]);
});

test('role list given: a list under models is the list of its role, and the other roles keep theirs', () => {
  const fallback = { planner: [['claude-fable-5-2', 'xhigh']], lead: DEFAULT_LADDER, builder: DEFAULT_LADDER, reviewer: DEFAULT_LADDER.slice(1) };
  for (const role of ROLES) {
    const { config, errors } = loadConfig(`{"models":{"${role}":${PAIRS}}}`);
    assert.deepEqual(errors, [], role);
    assert.ok(config !== null);
    assert.deepEqual(config.models, { [role]: [['m1', 'low'], ['m2', 'high']] }, role);
    for (const other of ROLES) {
      assert.deepEqual(modelsOf(config, other), other === role ? [['m1', 'low'], ['m2', 'high']] : fallback[other], `${role} ${other}`);
    }
  }
  // An empty object names no role, and the four lists may stand together.
  const empty = loadConfig('{"models":{}}');
  assert.deepEqual(empty.errors, []);
  assert.deepEqual(empty.config?.models, {});
  const all = loadConfig('{"models":{"planner":[["p","max"]],"lead":[["l","low"]],"builder":[["b","low"]],"reviewer":[["r","high"]]}}');
  assert.deepEqual(all.errors, []);
  assert.deepEqual(all.config?.models, { planner: [['p', 'max']], lead: [['l', 'low']], builder: [['b', 'low']], reviewer: [['r', 'high']] });
});

test('role list refused: models that is no object, a role that is not known and a list that is no list of pairs are errors', () => {
  for (const v of ['[]', '"haiku"', 'null', '3']) {
    const { config, errors } = loadConfig(`{"models":${v}}`);
    assert.equal(config, null, v);
    assert.deepEqual(errors, ['models must be an object'], v);
  }
  const strange = loadConfig(`{"models":{"coder":${PAIRS}}}`);
  assert.equal(strange.config, null);
  assert.deepEqual(strange.errors, ['unknown key models.coder']);
  for (const v of ['[]', '{}', '[["m1"]]', '[["m1","low","x"]]', '[["bad model!","low"]]', '[["m1","extreme"]]', '[[1,"low"]]', '["m1","low"]', '"m1"', 'null']) {
    const { config, errors } = loadConfig(`{"models":{"builder":${v}}}`);
    assert.equal(config, null, v);
    assert.deepEqual(errors, ['models.builder must be a non-empty list of [model, effort] pairs'], v);
  }
  // Each role that is wrong gets a line of its own, in the order of the file.
  const two = loadConfig('{"models":{"planner":[],"coder":1,"lead":[["m1","low"]]}}');
  assert.equal(two.config, null);
  assert.deepEqual(two.errors, ['models.planner must be a non-empty list of [model, effort] pairs', 'unknown key models.coder']);
});
```

The pins change these lines of `src/config.ts`. Each was tried as it is written here: hand them in as they stand.

- `config-role-fallback`: Give the planner the ladder when it has no list. The pin that was tried: find `if (role === 'planner') return [config.plan];`, replace `if (role === 'planner') return config.ladder;`.
- `config-reviewer-short`: Take the first pair away from a ladder of one pair too. The pin that was tried: find `if (role === 'reviewer' && config.ladder.length > 1) return config.ladder.slice(1);`, replace `if (role === 'reviewer') return config.ladder.slice(1);`.
- `config-role-given`: Ignore the list that `models` gives a role. The pin that was tried: find `if (own !== undefined) return own;`, replace `if (own === null) return own;`.
- `config-role-refused`: Take an empty list for a role. The pin that was tried: find `} else if (!isLadder(list)) {`, replace `} else if (!Array.isArray(list)) {`.

### t2

A run takes the pair of a builder from the list of the builder, the pair of a reviewer from the list of the reviewer and the pair of a lead from the list of the lead. Four files. This task waits for t1: `modelsOf` and the field `models` of the config come from `src/config.ts` as t1 writes it. `modelsOf(config, role)` gives the list of `[model, effort]` pairs of the role `'builder'`, `'reviewer'` or `'lead'`.

**`src/moves.ts`**: three lines change. No other line of the file changes.

1. The line that starts with `export interface MoveCfg ` becomes the line of the block below.

```ts
export interface MoveCfg { builder: readonly unknown[]; reviewer: readonly unknown[]; deadlines: { build: number; test: number; review: number; use: number } }
```

2. In `nextMove`, the line `  const top = cfg.ladder.length - 1;` becomes the line of the block below.

```ts
  const top = cfg.builder.length - 1;
```

3. In `nextMove`, the line that starts with `    return { kind: 'review', level: ` becomes the line of the block below.

```ts
    return { kind: 'review', level: Math.min(cfg.reviewer.length - 1, highest), deadlineMs: cfg.deadlines.review };
```

**`test/moves.test.ts`**: four changes. No other line that is there today changes.

1. In `cfg`, the line `  ladder: ['cheap', 'middle', 'top'],` becomes the two lines of the block below.

```ts
  builder: ['cheap', 'middle', 'top'],
  reviewer: ['first', 'last'],
```

2. In the first test of the file, the line `      assert.equal(m.level, 1);` becomes the line of the block below.

```ts
      assert.equal(m.level, 0);
```

3. The test whose first line starts with `test('order: review level is one above the highest task level` goes: that line and the six lines after it, through its closing line `});`. In its place come the eight lines of the block below.

```ts
test('review list: a checkpoint is reviewed at the level of its highest task, and at most at the last level of the reviewer list', () => {
  const mk = (levels: number[]): State =>
    withTasks(levels.map((l, i) => ({ id: `t${i}`, waits: [], level: l, phase: 'promoted' as const })), { proof: 'passed' });
  assert.deepEqual(nextMove(mk([0]), 0, cfg), { kind: 'review', level: 0, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([0, 1]), 0, cfg), { kind: 'review', level: 1, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([2]), 0, cfg), { kind: 'review', level: 1, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([2]), 0, { ...cfg, reviewer: ['only'] }), { kind: 'review', level: 0, deadlineMs: cfg.deadlines.review });
});
```

4. At the end of the file, after one empty line, comes the block below. Copy it; change no line. It holds no import line: every name it uses is imported or defined in the file above it.

```ts
test('builder list: the last level of the builder list is the top, whatever the length of the reviewer list', () => {
  const failed = (level: number): State => withTasks([{ id: 'a', waits: [], level, phase: 'failed' }]);
  // Three builder levels and two reviewer levels: level 1 is not the top, level 2 is.
  assert.deepEqual(nextMove(failed(1), 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 2 }] });
  assert.deepEqual(nextMove(failed(2), 0, cfg), { kind: 're-plan', tasks: ['a'] });
  // One builder level and two reviewer levels: level 0 is the top.
  assert.deepEqual(nextMove(failed(0), 0, { ...cfg, builder: ['only'] }), { kind: 're-plan', tasks: ['a'] });
});
```

**`src/run.ts`**: nine changes, all in the import lines and in `runPlan`. No other line of the file changes.

1. The line `import { readConfig } from './config.ts';` becomes the line of the block below.

```ts
import { modelsOf, readConfig } from './config.ts';
```

2. Directly after the line `  const config = opts.config ?? readCfg(root);` come the three lines of the block below.

```ts
  const builders = modelsOf(config, 'builder');
  const reviewers = modelsOf(config, 'reviewer');
  const leads = modelsOf(config, 'lead');
```

3. In `startTasks`, the line `      const [model, effort] = config.ladder[l.level];` becomes the line of the block below.

```ts
      const [model, effort] = builders[l.level];
```

4. In `reviewStep`, the line `    const [model, effort] = config.ladder[level];`, the one with four spaces in front of it, becomes the line of the block below.

```ts
    const [model, effort] = reviewers[level];
```

5. In `commitCheckpoint`, the line `      const [m, e] = config.ladder[level];` becomes the line of the block below.

```ts
      const [m, e] = builders[level];
```

6. In `commitCheckpoint`, the line `    const [rm, re] = config.ladder[reviewLevel];` becomes the line of the block below.

```ts
    const [rm, re] = reviewers[reviewLevel];
```

7. In `replan`, the line `    const top = config.ladder.length - 1;` becomes the line of the block below.

```ts
    const top = leads.length - 1;
```

8. In `replan`, the line `        const [model, effort] = config.ladder[level];`, the one with eight spaces in front of it, becomes the line of the block below.

```ts
        const [model, effort] = leads[level];
```

9. Near the end of `runPlan`, the line `      const move = nextMove(st, now(), config);` becomes the line of the block below.

```ts
      const move = nextMove(st, now(), { builder: builders, reviewer: reviewers, deadlines: config.deadlines });
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- In `nextMove`, the top is the last level of `cfg.builder`: a task that fails below it steps up one level, and a task that fails at it is re-planned, whatever the length of `cfg.reviewer`. (`builder list` in `test/moves.test.ts`)
- The `review` move carries the level of the highest task of the checkpoint, and at most the last level of `cfg.reviewer`. (`review list` in `test/moves.test.ts`)
- A builder runs on the pair of the builder list at the level of its task: the first pair first, and the next pair after a failed review. (`own list builder` in `test/run.test.ts`)
- The reviewer of a checkpoint runs on the pair of the reviewer list at the level of the `review` move, and its line in the ledger holds that pair. (`own list reviewer` in `test/run.test.ts`)
- The evidence of a checkpoint names the pair of each task from the builder list and the pair of the last review from the reviewer list. (`own list reviewer` in `test/run.test.ts`)
- When a task fails on the last pair of the builder list and no lead gives a plan, the lead of the re-plan has run once on each pair of the lead list, in the order of the list, and the checkpoint parks. (`own list lead` in `test/run.test.ts`)
- With a ladder of two pairs and no `models`, a task that is built twice runs on the first and then on the second pair of the ladder, and the evidence names the second pair for the task and for the reviewer. (the test `done after proof: a failed review sends the task back, and the checkpoint is done only after use` in `test/run.test.ts`, which exists)

**`test/run.test.ts`**: at the end of the file, after one empty line, comes the block below. Copy it; change no line. No line that is there today changes. The block holds no import line: every name it uses is imported or defined in the file above it.

```ts
// Every role of a run has a list of its own here, and the ladder holds one pair that no session may run on.
const OWN_LISTS: Config = {
  ...defaults(),
  ladder: [['ladder-model', 'max']],
  models: {
    builder: [['b0', 'low'], ['b1', 'high']],
    reviewer: [['r0', 'medium'], ['r1', 'max'], ['r2', 'xhigh']],
    lead: [['l0', 'low'], ['l1', 'xhigh']],
  },
};
// The pairs the sessions of one role ran on, in the order they started.
const pairsOf = (calls: Call[], role: Role): string[] => calls.filter((c) => c.role === role).map((c) => `${c.model}/${c.effort}`);

// A run in which the first review fails: the task is built at level 0 and at level 1, and reviewed after each build.
async function twoRounds(): Promise<{ calls: Call[]; evidence: string; sessions: string[] }> {
  const calls: Call[] = [];
  let evidence = '';
  let sessions: string[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => (c.role === 'reviewer' && c.attempt === 0 ? reply(verdict(false, ['t1: wrong'])) : normal(c)));
    assert.deepEqual(await runPlan(runOpts(root, start, OWN_LISTS)), { state: 'done' });
    evidence = loadPlan(git(root, ['show', `selfwind/p1:${PLAN}`])).plan?.checkpoints[0].evidence ?? '';
    sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [`${e.role} ${e.model}/${e.effort}`] : []));
  });
  return { calls, evidence, sessions };
}

test('own list builder: a task is built on the first pair of the builder list, and on the next pair after a failed review', async () => {
  const { calls } = await twoRounds();
  assert.deepEqual(pairsOf(calls, 'builder'), ['b0/low', 'b1/high']);
});

test('own list reviewer: a checkpoint is reviewed on the pair of the reviewer list at the level of its highest task, and its evidence names the pairs', async () => {
  const { calls, evidence, sessions } = await twoRounds();
  assert.deepEqual(pairsOf(calls, 'reviewer'), ['r0/medium', 'r1/max']);
  assert.match(evidence, / Levels: t1 b1\/high, reviewer r1\/max\.$/);
  assert.deepEqual(sessions, ['builder b0/low', 'reviewer r0/medium', 'builder b1/high', 'reviewer r1/max']);
});

test('own list lead: a task that fails on the last pair of the builder list is re-planned on each pair of the lead list', async () => {
  const calls: Call[] = [];
  await withRepo({ [PLAN]: planFor(ONE_CP) }, async (root) => {
    const start = fakeStart(calls, (c) => (c.role === 'builder' ? reply('boom', { ok: false }) : normal(c)));
    const r = await runPlan(runOpts(root, start, OWN_LISTS));
    assert.equal(r.state, 'parked');
  });
  assert.deepEqual(pairsOf(calls, 'builder'), ['b0/low', 'b1/high']);
  assert.deepEqual(pairsOf(calls, 'lead'), ['l0/low', 'l1/xhigh']);
  assert.deepEqual(pairsOf(calls, 'reviewer'), []);
});
```

The pins change these lines. Each was tried as it is written here: hand them in as they stand.

- `moves-review-list`, in `src/moves.ts`: Review one level above the highest task. The pin that was tried: find `Math.min(cfg.reviewer.length - 1, highest)`, replace `Math.min(cfg.reviewer.length - 1, highest + 1)`.
- `moves-builder-list`, in `src/moves.ts`: Take the top from the reviewer list. The pin that was tried: find `const top = cfg.builder.length - 1;`, replace `const top = cfg.reviewer.length - 1;`.
- `run-builder-list`, in `src/run.ts`: Build on the list of the lead. The pin that was tried: find `const builders = modelsOf(config, 'builder');`, replace `const builders = modelsOf(config, 'lead');`.
- `run-reviewer-list`, in `src/run.ts`: Review on the list of the builder. The pin that was tried: find `const reviewers = modelsOf(config, 'reviewer');`, replace `const reviewers = modelsOf(config, 'builder');`.
- `run-lead-list`, in `src/run.ts`: Re-plan on the list of the builder. The pin that was tried: find `const leads = modelsOf(config, 'lead');`, replace `const leads = modelsOf(config, 'builder');`.

### t3

The reader of a new plan runs on the first pair of the reviewer, and the lead that rewrites a plan after a failed read runs on the pairs of the planner. Two files. This task waits for t1: `modelsOf` and the field `models` of the config come from `src/config.ts` as t1 writes it. `modelsOf(config, role)` gives the list of `[model, effort]` pairs of the role `'reviewer'` or `'planner'`. Without a list of its own the reviewer has the ladder without its first pair, and the planner has one pair, the pair of `plan`.

Your test file is `test/planreview.test.ts`. `test/start.test.ts` belongs to t4: with your files and without those of t4, its test `plan review is no gate` fails, because it needs the line of `settings` that t4 changes. Do not run it and do not try to mend it.

**`src/planreview.ts`**: four changes. No other line of the file changes.

1. Directly before the line `import type { Config } from './config.ts';` comes the line of the block below.

```ts
import { modelsOf } from './config.ts';
```

2. Directly above `async function rewrite(`, the comment line that starts with `// A lead rewrites the plan with the reasons, from the lowest level up.` becomes the line of the block below. The comment line after it stays as it is.

```ts
// A lead rewrites the plan with the reasons, on each model of the planner in turn. True when one gave a plan that
```

3. In `rewrite`, the two lines `  for (let level = 0; level < o.config.ladder.length; level++) {` and `    const [model, effort] = o.config.ladder[level];` become the three lines of the block below.

```ts
  const planners = modelsOf(o.config, 'planner');
  for (let level = 0; level < planners.length; level++) {
    const [model, effort] = planners[level];
```

4. In `reviewPlan`, the line that starts with `  const [model, effort] = o.config.ladder[Math.min(1, ` becomes the line of the block below.

```ts
  const [model, effort] = modelsOf(o.config, 'reviewer')[0];
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/planreview.test.ts`.

- A new plan is read by one session on the first pair of the reviewer list. (`reader pair`)
- With a ladder and no list for the reviewer, a new plan is read on the second pair of the ladder, and on its only pair when it holds one. (the tests that exist: `review pass` and `review level: with a ladder of one level the plan is read at that level`)
- The lead that rewrites a plan after a failed read runs on the pairs of the planner in turn, from the first pair on: a pair that gives no plan is followed by the next pair, and a list of the lead is not used. Each of these sessions starts with the role `lead`, and its line in the ledger says `lead` and holds its pair. (`rewrite on the planner`)
- Without a list for the planner, that lead runs once, on the pair of `plan`: when it gives no plan, no second session starts, `reviewPlan` gives `failed` and the log says `plan review: no rewrite, building as it is`. (`rewrite on the planner`)

**`test/planreview.test.ts`**: two changes. No other line that is there today changes.

1. The line `const CONFIG: Config = { ...defaults(), ladder: LADDER };` becomes the line of the block below. It gives the planner of the tests that exist the four pairs of `LADDER`, so their leads rewrite on the pairs they name today.

```ts
const CONFIG: Config = { ...defaults(), ladder: LADDER, models: { planner: LADDER } };
```

2. At the end of the file, after one empty line, comes the block below. Copy it; change no line. It holds no import line: every name it uses is imported or defined in the file above it.

```ts
// The role and the pair of each session, in the order they started.
const ranOn = (h: Harness): string[] => h.calls.map((c) => `${c.role} ${c.model}/${c.effort}`);

test('reader pair: a new plan is read on the first pair of the reviewer list', async () => {
  await withRepo(async (root) => {
    const h = harness([verdict(true, [])]);
    const config: Config = { ...defaults(), ladder: LADDER, models: { reviewer: [['r0', 'medium'], ['r1', 'max']] } };
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'passed');
    assert.deepEqual(ranOn(h), ['reviewer r0/medium']);
  });
});

test('rewrite on the planner: the lead that rewrites a plan runs on each pair of the planner in turn', async () => {
  // Without a list of its own the planner is the one pair of `plan`: one lead session, and no second one when it gives no plan.
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.'])], ['I cannot fix this.']);
    const lines: string[] = [];
    const config: Config = { ...defaults(), ladder: LADDER, plan: ['p0', 'max'] };
    assert.equal(await reviewPlan(optsOf(root, h, lines, { config })), 'failed');
    assert.deepEqual(ranOn(h), ['reviewer sonnet/high', 'lead p0/max']);
    assert.deepEqual(lines.slice(2), ['plan fix level 0', 'plan review: no rewrite, building as it is']);
  });
  // A planner list of two pairs: the second pair rewrites after the first gave no plan. The list of the lead is not used.
  await withRepo(async (root) => {
    const h = harness([verdict(false, ['t1: a rule has no test.'])], ['I cannot fix this.', planOne('Second goal.')]);
    const config: Config = { ...defaults(), ladder: LADDER, models: { planner: [['p1', 'high'], ['p2', 'xhigh']], lead: [['l0', 'low']] } };
    assert.equal(await reviewPlan(optsOf(root, h, [], { config })), 'rewritten');
    assert.deepEqual(ranOn(h), ['reviewer sonnet/high', 'lead p1/high', 'lead p2/xhigh']);
    assert.deepEqual(read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [`${e.role} ${e.model}/${e.effort}`] : [])),
      ['plan-reviewer sonnet/high', 'lead p1/high', 'lead p2/xhigh']);
  });
});
```

The pins change these lines of `src/planreview.ts`. Each was tried as it is written here: hand them in as they stand.

- `planreview-reader-pair`: Read a new plan on the first pair of the builder. The pin that was tried: find `const [model, effort] = modelsOf(o.config, 'reviewer')[0];`, replace `const [model, effort] = modelsOf(o.config, 'builder')[0];`.
- `planreview-planner-rewrite`: Rewrite a plan on the list of the lead. The pin that was tried: find `const planners = modelsOf(o.config, 'planner');`, replace `const planners = modelsOf(o.config, 'lead');`.

### t4

The lead that plans a goal runs on the pairs of the planner, and a planner list of one pair is tried twice. Two files. This task waits for t1: `modelsOf` and the field `models` of the config come from `src/config.ts` as t1 writes it. `modelsOf(config, 'planner')` gives the list of `[model, effort]` pairs of the planner: its list under `models`, or else one pair, the pair of `plan`.

**`src/cmd/start.ts`**: two changes. No other line of the file changes.

1. The line `import { readConfig } from '../config.ts';` becomes the line of the block below.

```ts
import { modelsOf, readConfig } from '../config.ts';
```

2. In `align`, the two lines `  for (let level = 0; level < d.config.ladder.length; level++) {` and `    const [model, effort] = d.config.ladder[level];` become the four lines of the block below.

```ts
  const planners = modelsOf(d.config, 'planner');
  const tries = Math.max(2, planners.length);
  for (let level = 0; level < tries; level++) {
    const [model, effort] = planners[Math.min(level, planners.length - 1)];
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/start.test.ts`.

- The lead that plans a goal runs on the pair of `plan` when the planner has no list of its own, also when the config holds a ladder, and its line in the ledger holds that pair. (`planner plans`)
- A planner list of one pair is tried twice. The second session runs on the same pair and gets the errors of the first plan under `## Last attempt`, and the log says `align level 0` and then `align level 1`. When the second plan passes the check, the goal is planned. (`planner twice`)
- When neither of the two tries gives a plan, the goal parks with the question `no-plan`, and no third session starts. (`planner twice`, and the test `no level gives a plan`, which changes below)
- A planner list of more than one pair is tried once on each pair, in the order of the list, and then the goal parks with the question `no-plan`. (`planner in turn`)

**`test/start.test.ts`**: four changes. No other line that is there today changes.

1. In `settings`, the line that starts with `  const config: Config = { ...defaults(), ladder, suite: OK_SUITE, ...over };` becomes the line of the block below. It gives the planner of the tests that exist the pairs of their ladder, so their leads plan on the pairs they name today.

```ts
  const config: Config = { ...defaults(), ladder, models: { planner: ladder }, suite: OK_SUITE, ...over };
```

2. In the test whose name starts with `no level gives a plan`, the line `    const h = harness(['I cannot plan this', planOne()]);` becomes the line of the block below: its planner has one pair, so the goal parks after two replies that are no plan.

```ts
    const h = harness(['I cannot plan this', 'I cannot plan this', planOne()]);
```

3. In the same test, the line `    const prompt = leadCalls(h)[1].prompt;` becomes the line of the block below. Another test holds the same line, and that one stays.

```ts
    const prompt = leadCalls(h)[2].prompt;
```

4. At the end of the file, after one empty line, comes the block below. Copy it; change no line. It holds no import line: every name it uses is imported or defined in the file above it.

```ts
// The pair of each lead session, in the order they started.
const leadPairs = (h: Harness): string[] => leadCalls(h).map((c) => `${c.model}/${c.effort}`);

test('planner plans: the lead that plans a goal runs on the pair of plan when the planner has no list of its own', async () => {
  const s = settings({ models: {}, plan: ['p0', 'max'] });
  await withRepo(s.files, async (root) => {
    const h = harness([planOne()]);
    const { plan: id, result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadPairs(h), ['p0/max']);
    const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'lead' && e.plan === id);
    assert.equal(line?.kind === 'session' ? `${line.model}/${line.effort}` : '', 'p0/max');
  });
});

test('planner twice: a planner of one pair plans a goal a second time with the errors of the first plan, and the goal parks after that', async () => {
  const s = settings({ models: { planner: [['p0', 'max']] } });
  await withRepo(s.files, async (root) => {
    const bad = planOne().replace('"status": "failed"', '"status": "passed"');
    const h = harness([bad, planOne()]);
    const lines: string[] = [];
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, lines) });
    assert.deepEqual(result, { state: 'shipped' });
    assert.deepEqual(leadPairs(h), ['p0/max', 'p0/max']);
    assert.ok(checkNewPlan(bad).length > 0);
    assert.ok(leadCalls(h)[1].prompt.includes(`## Last attempt`));
    assert.ok(leadCalls(h)[1].prompt.includes(checkNewPlan(bad).join('\n')));
    inOrder(lines, ['align level 0', 'align level 1', 'planned ']);
  });
  // Two replies that are no plan: the goal parks on no-plan, and no third session starts.
  await withRepo(s.files, async (root) => {
    const h = harness(['I cannot plan this', 'Nor can I']);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.equal(result.state === 'parked' ? result.questions[0].id : result.state, 'no-plan');
    assert.deepEqual(leadPairs(h), ['p0/max', 'p0/max']);
  });
});

test('planner in turn: a planner of more than one pair plans a goal once on each pair', async () => {
  const s = settings({ models: { planner: [['p0', 'low'], ['p1', 'high'], ['p2', 'max']] } });
  await withRepo(s.files, async (root) => {
    const h = harness(['I cannot plan this', 'Nor can I', 'Neither can I']);
    const { result } = await startAndCarry({ root, goal: 'Add a thing', ...depsOf(h, s.config, []) });
    assert.equal(result.state === 'parked' ? result.questions[0].id : result.state, 'no-plan');
    assert.deepEqual(leadPairs(h), ['p0/low', 'p1/high', 'p2/max']);
  });
});
```

The pins change these lines of `src/cmd/start.ts`. Each was tried as it is written here: hand them in as they stand.

- `start-planner-list`: Plan a goal on the list of the lead. The pin that was tried: find `const planners = modelsOf(d.config, 'planner');`, replace `const planners = modelsOf(d.config, 'lead');`.
- `start-planner-twice`: Try a list of one pair once. The pin that was tried: find `const tries = Math.max(2, planners.length);`, replace `const tries = Math.max(1, planners.length);`.
- `start-planner-turn`: Plan every try on the first pair. The pin that was tried: find `planners[Math.min(level, planners.length - 1)]`, replace `planners[0]`.

### t5

The plan session starts on the first pair of the planner, and the page about the commands says so. Four files. This task waits for t1: `modelsOf` and the key `models` of the config file come from `src/config.ts` as t1 writes it. `modelsOf(config, 'planner')` gives the list of `[model, effort]` pairs of the planner: its list under `models`, or else one pair, the pair of `plan`.

**`src/cmd/plan.ts`**: two changes. No other line of the file changes.

1. The line `import { readConfig } from '../config.ts';` becomes the line of the block below.

```ts
import { modelsOf, readConfig } from '../config.ts';
```

2. In `planSession`, the last line, `  return open({ prompt: text, cwd: opts.root, model: config.plan[0], effort: config.plan[1] });`, becomes the two lines of the block below.

```ts
  const [model, effort] = modelsOf(config, 'planner')[0];
  return open({ prompt: text, cwd: opts.root, model, effort });
```

**`test/plan-cmd.test.ts`**: at the end of the file, after one empty line, comes the block below. Copy it; change no line. No line that is there today changes. The block holds no import line: every name it uses is imported or defined in the file above it.

```ts
test('planner pair: the plan session starts on the first pair of the planner list, also when the config names a plan pair', async () => {
  const root = tempDir();
  writeTree(root, { 'selfwind.config.json': '{"plan":["m1","high"],"models":{"planner":[["m2","max"],["m3","low"]]}}' });
  const fake = fakeOpen();
  await planSession({ root, idea: 'x', open: fake.open });
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].model, 'm2');
  assert.equal(fake.calls[0].effort, 'max');
});
```

**`docs/commands.md`**: the line that starts with ``- `selfwind plan "<idea>" [--print]` `` becomes the line of the block below. One sentence of it changes: the one that starts with `It starts on`. No other line of the file changes.

```text
- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It gets the intent right and waits for your yes, checks the size, splits an idea that is too big, and writes one small plan. It starts on the first `[model, effort]` pair of `models.planner` in `selfwind.config.json`, or without that list on the pair of `plan`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session's first message and starts nothing.
```

**`test/commands-doc.test.ts`**: in the list `DOC`, the entry that starts with ``  '- `selfwind plan "<idea>" [--print]` `` becomes the line of the block below: the same line of the page, between single quotes, with a backslash before the one single quote inside it. No other line of the file changes.

```ts
  '- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It gets the intent right and waits for your yes, checks the size, splits an idea that is too big, and writes one small plan. It starts on the first `[model, effort]` pair of `models.planner` in `selfwind.config.json`, or without that list on the pair of `plan`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session\'s first message and starts nothing.',
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets.

- The plan session starts on the first pair of the planner list, also when the config names a `plan` pair. (`planner pair` in `test/plan-cmd.test.ts`)
- Without a list for the planner it starts on the pair of `plan`, and without a config on `claude-fable-5-2` at `xhigh`. (the tests of `test/plan-cmd.test.ts` that exist: `plan session: opens the harness in the root with the model and effort of the config` and `plan session: without a config it starts on claude-fable-5-2 at xhigh`)
- The line of `docs/commands.md` about `selfwind plan` says those three things in one sentence, and the page is its lines of today with that one line changed. (`commands doc` in `test/commands-doc.test.ts`, which compares the whole page with the list `DOC`)

The pins change these lines. Each was tried as it is written here: hand them in as they stand.

- `plan-planner-pair`, in `src/cmd/plan.ts`: Start the plan session on the pair of `plan`. The pin that was tried: find `const [model, effort] = modelsOf(config, 'planner')[0];`, replace `const [model, effort] = config.plan;`.
- `commands-planner-line`, in `docs/commands.md`: Say that the session starts on the last pair. The pin that was tried: find `starts on the first`, replace `starts on the last`.

## Checkpoints

```json
[
  {"id":"c1","title":"The models of each role are a setting","delivers":"The config takes a list of models for the planner, the lead, the builder and the reviewer. A run builds, reviews and re-plans on those lists, a new plan is read on the first pair of the reviewer, and the plan session, the lead that plans a goal and the lead that rewrites a plan run on the pairs of the planner.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const top=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(top,'home'),repo=path.join(top,'repo');fs.mkdirSync(home);fs.mkdirSync(repo);const env={...process.env,HOME:home,USERPROFILE:home};for(const k of Object.keys(env))if(k.toUpperCase()==='CLAUDE_CONFIG_DIR')delete env[k];const cli=path.resolve('bin/selfwind.ts');const run=(cwd,args)=>cp.spawnSync(process.execPath,[cli,...args],{cwd,env,encoding:'utf8',timeout:120000});cp.spawnSync('git',['init','-q'],{cwd:repo});const heal=(config)=>{fs.writeFileSync(path.join(repo,'selfwind.config.json'),JSON.stringify(config));const r=run(repo,['heal']);return r.status+' '+String(r.stderr).trim()};const pair=[['m1','low']];const got=[heal({models:{planner:[]}}),heal({models:{coder:pair}}),heal({models:{planner:pair,lead:pair,builder:pair,reviewer:pair}})];const want=['1 models.planner must be a non-empty list of [model, effort] pairs','1 unknown key models.coder','1 no suite in selfwind.config.json'];const demo=run(top,['demo','--adapter','fake']);const lines=String(demo.stdout).split('\\n');const ok=got.join('|')===want.join('|')&&demo.status===0&&lines.includes('c1 review level 0')&&lines.includes('done 0001-add');process.stdout.write(got.join('\\n')+'\\n'+String(demo.stdout)+String(demo.stderr));fs.rmSync(top,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"e35a51a5de07abe6bda2fe522b380f6ed56b2cc5","evidence":"2026-12-01T18:34:35.422Z: 16 of 16 criteria proved. Tokens 2429265, wall clock 453 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, t5 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1 goes first. t2, t3, t4 and t5 wait for it and then run side by side: none of them reads what another of them writes, and the test files of each pass with t1 and its own files alone. The whole suite is green with all five: with t3 and without t4, the test `plan review is no gate` of `test/start.test.ts` fails.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree, so `bin/selfwind.ts` is the code this plan builds. The command makes a directory of its own with an empty home and a git repo in it, and runs the real entry point with `HOME` and `USERPROFILE` on that home. First it runs `selfwind heal` three times in that repo, each time with another `selfwind.config.json`: `selfwind heal` reads the config and starts no session. With `{"models":{"planner":[]}}` it has to exit 1 and say `models.planner must be a non-empty list of [model, effort] pairs`. With `{"models":{"coder":[["m1","low"]]}}` it has to exit 1 and say `unknown key models.coder`. With a list of one pair for each of the four roles the config is read, and heal exits 1 on what comes after it: `no suite in selfwind.config.json`. Then it runs `selfwind demo --adapter fake`, which carries one plan on a throwaway repo with sessions that are played, not real: it has to exit 0 and print the lines `c1 review level 0` and `done 0001-add`. Level 0 is the first pair of the reviewer's own list. Then the command removes its directory. On the code of before this plan it exits 1: the config refuses the key `models` with `unknown key models`, and the demo prints `c1 review level 1`. It takes about ten seconds.
4. This plan itself is planned, read and built on the code of before it: its lead, its builders and its reviewer still climb the ladder. The plan after this one is the first that uses the lists.
5. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"config-role-fallback","task":"t1","claim":"A role without a list of its own gets what ladder and plan give: the planner the pair of plan, the lead and the builder the ladder, the reviewer the ladder without its first pair.","test":["node","--test","--test-name-pattern","role lists","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Give the planner the ladder when it has no list.","find":"if (role === 'planner') return [config.plan];","replace":"if (role === 'planner') return config.ladder;"},"status":"passed","evidence":"2026-12-01T18:31:24.344Z test 123 ms, changed run exit 1"},
  {"id":"config-reviewer-short","task":"t1","claim":"With one pair in the ladder, a reviewer without a list of its own gets that pair.","test":["node","--test","--test-name-pattern","short ladder","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Take the first pair away from a ladder of one pair too.","find":"if (role === 'reviewer' && config.ladder.length > 1) return config.ladder.slice(1);","replace":"if (role === 'reviewer') return config.ladder.slice(1);"},"status":"passed","evidence":"2026-12-01T18:31:24.578Z test 116 ms, changed run exit 1"},
  {"id":"config-role-given","task":"t1","claim":"A list under models is the list of its role, and the other roles keep theirs.","test":["node","--test","--test-name-pattern","role list given","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Ignore the list that models gives a role.","find":"if (own !== undefined) return own;","replace":"if (own === null) return own;"},"status":"passed","evidence":"2026-12-01T18:31:24.812Z test 114 ms, changed run exit 1"},
  {"id":"config-role-refused","task":"t1","claim":"models that is no object, a role that is not known and a list that is no list of pairs are errors that name the key.","test":["node","--test","--test-name-pattern","role list refused","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Take an empty list for a role.","find":"} else if (!isLadder(list)) {","replace":"} else if (!Array.isArray(list)) {"},"status":"passed","evidence":"2026-12-01T18:31:25.045Z test 113 ms, changed run exit 1"},
  {"id":"moves-review-list","task":"t2","claim":"A checkpoint is reviewed at the level of its highest task, and at most at the last level of the reviewer list.","test":["node","--test","--test-name-pattern","review list","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Review one level above the highest task.","find":"Math.min(cfg.reviewer.length - 1, highest)","replace":"Math.min(cfg.reviewer.length - 1, highest + 1)"},"status":"passed","evidence":"2026-12-01T18:31:25.277Z test 114 ms, changed run exit 1"},
  {"id":"moves-builder-list","task":"t2","claim":"The last level of the builder list is the top, whatever the length of the reviewer list.","test":["node","--test","--test-name-pattern","builder list","test/moves.test.ts"],"mutation":{"file":"src/moves.ts","intent":"Take the top from the reviewer list.","find":"const top = cfg.builder.length - 1;","replace":"const top = cfg.reviewer.length - 1;"},"status":"passed","evidence":"2026-12-01T18:31:25.520Z test 115 ms, changed run exit 1"},
  {"id":"run-builder-list","task":"t2","claim":"A task is built on the first pair of the builder list, and on the next pair after a failed review.","test":["node","--test","--test-name-pattern","own list builder","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Build on the list of the lead.","find":"const builders = modelsOf(config, 'builder');","replace":"const builders = modelsOf(config, 'lead');"},"status":"passed","evidence":"2026-12-01T18:31:30.627Z test 2553 ms, changed run exit 1"},
  {"id":"run-reviewer-list","task":"t2","claim":"A checkpoint is reviewed on the pair of the reviewer list at the level of its highest task, and its evidence names the pairs.","test":["node","--test","--test-name-pattern","own list reviewer","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Review on the list of the builder.","find":"const reviewers = modelsOf(config, 'reviewer');","replace":"const reviewers = modelsOf(config, 'builder');"},"status":"passed","evidence":"2026-12-01T18:31:35.458Z test 2600 ms, changed run exit 1"},
  {"id":"run-lead-list","task":"t2","claim":"A task that fails on the last pair of the builder list is re-planned on each pair of the lead list.","test":["node","--test","--test-name-pattern","own list lead","test/run.test.ts"],"mutation":{"file":"src/run.ts","intent":"Re-plan on the list of the builder.","find":"const leads = modelsOf(config, 'lead');","replace":"const leads = modelsOf(config, 'builder');"},"status":"passed","evidence":"2026-12-01T18:31:37.139Z test 848 ms, changed run exit 1"},
  {"id":"planreview-reader-pair","task":"t3","claim":"A new plan is read on the first pair of the reviewer list.","test":["node","--test","--test-name-pattern","reader pair","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Read a new plan on the first pair of the builder.","find":"const [model, effort] = modelsOf(o.config, 'reviewer')[0];","replace":"const [model, effort] = modelsOf(o.config, 'builder')[0];"},"status":"passed","evidence":"2026-12-01T18:31:37.927Z test 395 ms, changed run exit 1"},
  {"id":"planreview-planner-rewrite","task":"t3","claim":"The lead that rewrites a plan after a failed read runs on each pair of the planner in turn.","test":["node","--test","--test-name-pattern","rewrite on the planner","test/planreview.test.ts"],"mutation":{"file":"src/planreview.ts","intent":"Rewrite a plan on the list of the lead.","find":"const planners = modelsOf(o.config, 'planner');","replace":"const planners = modelsOf(o.config, 'lead');"},"status":"passed","evidence":"2026-12-01T18:31:39.189Z test 819 ms, changed run exit 1"},
  {"id":"start-planner-list","task":"t4","claim":"The lead that plans a goal runs on the pair of plan when the planner has no list of its own.","test":["node","--test","--test-name-pattern","planner plans","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Plan a goal on the list of the lead.","find":"const planners = modelsOf(d.config, 'planner');","replace":"const planners = modelsOf(d.config, 'lead');"},"status":"passed","evidence":"2026-12-01T18:31:44.061Z test 2428 ms, changed run exit 1"},
  {"id":"start-planner-twice","task":"t4","claim":"A planner of one pair plans a goal a second time with the errors of the first plan, and the goal parks after that.","test":["node","--test","--test-name-pattern","planner twice","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Try a list of one pair once.","find":"const tries = Math.max(2, planners.length);","replace":"const tries = Math.max(1, planners.length);"},"status":"passed","evidence":"2026-12-01T18:31:47.230Z test 2792 ms, changed run exit 1"},
  {"id":"start-planner-turn","task":"t4","claim":"A planner of more than one pair plans a goal once on each pair.","test":["node","--test","--test-name-pattern","planner in turn","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Plan every try on the first pair.","find":"planners[Math.min(level, planners.length - 1)]","replace":"planners[0]"},"status":"passed","evidence":"2026-12-01T18:31:48.061Z test 397 ms, changed run exit 1"},
  {"id":"plan-planner-pair","task":"t5","claim":"The plan session starts on the first pair of the planner list.","test":["node","--test","--test-name-pattern","planner pair","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Start the plan session on the pair of plan.","find":"const [model, effort] = modelsOf(config, 'planner')[0];","replace":"const [model, effort] = config.plan;"},"status":"passed","evidence":"2026-12-01T18:31:48.317Z test 126 ms, changed run exit 1"},
  {"id":"commands-planner-line","task":"t5","claim":"The line of docs/commands.md about selfwind plan says that the session starts on the first pair of models.planner.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say that the session starts on the last pair.","find":"starts on the first","replace":"starts on the last"},"status":"passed","evidence":"2026-12-01T18:31:48.559Z test 125 ms, changed run exit 1"}
]
```

`find` and `replace` start empty, as the plan form asks. Each builder hands in the pins of its task in its reply, in the form its skill gives, and its task section gives each pin with the find and the replace that were tried.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every text under "Pinned lines" still stand exactly once in its file, is `src/config.ts` the code of this plan line for line, did `src/moves.ts`, `src/run.ts`, `src/planreview.ts`, `src/cmd/start.ts` and `src/cmd/plan.ts` change in the places their tasks name and nowhere else, do the diffs of `test/run.test.ts` and `test/plan-cmd.test.ts` show only lines added at their end, do the diffs of the other test files show the lines their tasks name and lines added at their end, did `docs/commands.md` change in its one line, does any test start a real session, and does any test leave a directory behind.

Hand over: the plan file and git are the whole state. What to read after this plan: in `.selfwind/ledger.jsonl` of the next goal that the daemon plans, the `lead` line of that plan with an empty checkpoint holds `claude-fable-5-2` and `xhigh`, where it held `haiku` and `low` before. Its `wall_ms` next to `deadlines.review` of the config, ten minutes by default, says whether the planner has the time it needs. The criterion `plan-session-model` of plan 0008 stops proving with this plan: its pin changed the line of `src/cmd/plan.ts` that task t5 replaces, and `plan-planner-pair` holds the new rule.

Left out on purpose, with the reason:

- A section in `docs/` about the models of each role. This plan changes the one line of `docs/commands.md` that would say something untrue after it. A plan that only writes text waits for the owner's answer to the question whether a sentence in a documentation file needs a test of its own.
- A role `planner` in the ledger and in the harness. A session on a pair of the planner is a lead session with the lead skill, and its line in the ledger holds its pair, so a report can tell it from a lead that re-plans. Nobody asked for another kind of session.
- A second try for the lead that rewrites a plan when the planner has one pair. A rewrite that gives no plan parks nothing: the plan is built as it is.
- The words `top of the ladder` in the question of a parked checkpoint and in the re-plan brief. They say the same after this plan, with the list of the builder as the ladder.
- `selfwind session`, which takes its model from `--model`, and `selfwind seats --fresh`, which asks each login with one short session. Neither is a session of a role.
- The keys `ladder` and `plan`. They stay and give each role its list when `models` does not: nobody asked to take them away, and every config of today keeps working.
- A deadline of its own for a session of the planner. It keeps `deadlines.review`; the numbers of the first goals say whether that is enough.
- Nothing was run on Linux.

Next plans, in order. Each is planned when its turn comes:

1. A section about the models of each role in `docs/commands.md`. It waits for the owner's answer about a test for each sentence of a documentation file.
2. Selfwind installs with npm and with pip.

## Replaced

- plan-planner-pair, replaced by 0032-intake-before-the-planner-issue-68-an: A plan session starts on the first pair of the intake list, which is the planner list when the config names no models.intake, as intake-pair holds.
