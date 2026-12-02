# Plan 0008: the plan session

## Goal

Planning with a human gets one fixed flow. `selfwind plan "<idea>"` opens an ordinary session of the harness in the repo the work is for, and that session follows the new plan skill: get the intent right and wait for the human's yes, check the size, split an idea that is too big, write one small plan, check it, and hand it in. `selfwind add <plan file>` hands it in: it puts a checked plan into `plans/` and commits it, so the queue carries it. Today a plan made with a human is written from habit, with no fixed steps, and reaches main by hand.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). `bin/selfwind.ts` finds it by its file name and lists every summary when it gets no command. Adding a command touches no shared file. Loading the file must do nothing but define things.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test that exists today is renamed or removed: earlier plans find their tests by name.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", write that line exactly so: a pin will change it.
  - No test starts a real session of the harness.
- Pinned lines, by file:
  - `src/config.ts`: `['haiku','low'],['haiku','high'],`, ``errors.push(`unknown key ${key}`);``, `  if ('suite' in raw) {`, `v.every((g) => typeof g === 'string' && GATES.includes(g));`
- What exists, read on 2026-11-30. None of it changes in this plan, except `src/config.ts` in t2 and `README.md` in t3:
  - `src/plan.ts` is the module that reads the text of a plan file (`loadPlan(text)`). The new command file `src/cmd/plan.ts` is another file; `src/plan.ts` is not changed.
  - `checkNewPlan(text)` in `src/align.ts` returns the list of errors of a new plan: the form of the plan file, and that every checkpoint starts `open` and every criterion `failed`. An empty list means the plan is good. `selfwind check` looks at the form only.
  - `statusOf(root)` in `src/status.ts` gives every plan of `plans/` with its state. A plan with a plan file that passes the check, no open question, no branch `selfwind/<plan id>` and no shipped checkpoints is `Ready`. It finds plans by the file names in `plans/` that end in `.md`, `.goal.txt` or `.questions.json`.
  - `git(cwd, args)` in `src/tree.ts` runs git, returns its output and throws an `Error` with git's message when git fails.
  - `selfwind start "<goal>"` commits a plan that a lead session wrote with the message `selfwind: plan <plan id>`: the plan file, and with it the questions file when there is one. `selfwind add` commits a plan from a plan session with the same message, and the plan file only.
  - `readConfig(root)` in `src/config.ts` returns `{ config, errors }`. With no `selfwind.config.json` in the root it gives the defaults. `loadConfig(text)` does the same from a text, and `null` means no file.
  - `skillBody` in `src/run.ts` knows the three role skills only and is not changed.
  - `startSession` in `src/adapters/claude-code.ts` starts a session without a terminal: the prompt goes in on standard input, the environment is cleaned and the settings of the user and the repo are off. A plan session is the opposite: the human's own session in their own terminal, with their login, their settings and the repo's `AGENTS.md`. That file is not changed.
- Fixtures that exist, not exported: copy what you need.
  - `test/start.test.ts`: `makeRepo(files)` and `withRepo(files, body)` make a git repo in a temp directory with a first commit, and `planOne(done)` gives the text of a small plan. `planOne()` passes `checkNewPlan`; `planOne(true)` has a done checkpoint.
  - `test/ship-cmd.test.ts`: `cli(root, args)` runs the real entry point, `node bin/selfwind.ts`, in a directory and gives the exit code and both outputs.
  - `test/skills.test.ts`: `split(text)` takes a skill file apart into its front matter lines and its body.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The plan skill","owns":["skills/plan/SKILL.md","test/plan-skill.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"Config: the model of a plan session","owns":["src/config.ts","test/config.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The plan command","owns":["src/cmd/plan.ts","src/adapters/claude-code-open.ts","test/plan-cmd.test.ts","README.md"],"waits":["t1","t2"],"why":"It reads the skill file that t1 writes and the config pair that t2 adds."},
  {"id":"t4","checkpoint":"c1","title":"The add command","owns":["src/cmd/add.ts","test/add.test.ts"],"waits":[],"why":""}
]
```

### t1

`skills/plan/SKILL.md`, new. The file is exactly the text between the two fence lines below, with one line break at its end. Copy it; change no word.

```markdown
---
name: plan
description: Plans work together with the human who asked for it. Gets the intent right first, checks the size, splits what is too big, writes one small plan file and hands it to the queue. Use when a session plans with a human present. Never writes code.
---
# Plan session

You plan one idea together with the human. You write no code and you start no build. The queue builds what you hand in.

Work through the six steps in order. Write to the human in their language. The plan file is in English.

The session brief below this skill names the idea, the repo and the commands. Without one, run `selfwind plan --print "<idea>"` in the repo and read the brief at its end.

## 1. Intent

Read the repo's `AGENTS.md` or `CLAUDE.md` and its `README.md`, then only the files the idea needs.

Reply with the intent and nothing else yet:

- **Goal**: the idea in your own words, in one paragraph.
- **In**: what the change covers.
- **Out**: what it leaves alone, with the reason.
- **Works when**: what the human runs or sees when it is done.
- **Questions**: only those whose answer changes the plan and that only the human can decide, each with the answer you would pick. One round.

Then stop and wait. Go on only after the human says yes.

A correction changes the intent: show the changed part and wait again.

## 2. Size

Count what the intent needs. A plan is small: at most 2 checkpoints and 5 tasks. When it fits, go to step 4.

## 3. Split

An idea that does not fit becomes parts in build order. Each part ships on its own and is worth having without the later ones. Show the list, one line per part, and wait for one yes on the whole list.

Plan only the first part now. A later part is planned when its turn comes, because it reads the code the earlier part writes.

Name the later parts, in order, under "Next plans" in the section Review and hand over.

## 4. Plan

Write the plan in the form that the plan form file of the session brief describes under "Reply with the plan". Save it as the draft file of the session brief. On top of that form:

- Goal is the intent the human agreed to.
- Read first carries every rule of the repo that a builder needs. A builder reads nothing else: no `AGENTS.md`, no README.
- A task section holds its signatures, its steps and the exact line a pin will change.
- Every rule in a task section has a test line that names it: each refusal, each exit code, each "otherwise".
- A fact about the code carries the date you read it.
- What is left out on purpose is named, each with its reason.

## 5. Check

Run the check command of the session brief on the draft until it prints `ok`. Then read the plan once as a builder who knows nothing else, and fix what that reader would have to guess.

## 6. Hand in

Show the human the plan in a few lines: what it delivers, its tasks, what is left out. After their yes, run the add command of the session brief. When it refuses the plan, fix what it names and run it again. Do not start a build.

## Rules

- A question always carries a recommendation. Never answer one for the human.
- No secret-shaped text and no customer data in a plan.
- When the human is not there to answer, stop and leave the draft. Do not guess and hand in.
```

The pin of `skill-plan-steps` changes the line `## 1. Intent`. The pin of `skill-plan-intent` changes the line `Then stop and wait. Go on only after the human says yes.`

Tests, in the new file `test/plan-skill.test.ts`. Each line is one test; its name starts with the words in quotes. The tests read the real file.

- `plan skill shape: a name, a description and at most 80 lines`: line 1 is `---`; the front matter is exactly two lines, `name: plan` and a `description: ` line of 1 to 1024 characters; the body is not empty; the file has at most 80 lines, not counting an empty last one.
- `plan skill steps: the six steps and the rules stand in order`: the lines that start with `## ` are exactly `## 1. Intent`, `## 2. Size`, `## 3. Split`, `## 4. Plan`, `## 5. Check`, `## 6. Hand in`, `## Rules`, in that order.
- `plan skill intent: the reply has five parts and the session waits for a yes`: the text from `## 1. Intent` to `## 2. Size` holds `**Goal**`, `**In**`, `**Out**`, `**Works when**` and `**Questions**` in that order, and after them the line `Then stop and wait. Go on only after the human says yes.`
- `plan skill text: the file is the agreed text, line for line`: the test holds the whole text above as one constant and compares it with the file, after turning `\r\n` into `\n`. This one test stands for every sentence of the skill.

### t2

The config knows the model and the effort of a plan session.

`src/config.ts`:

- `Config` gets `plan: [string, string];`: the model and the effort of a plan session.
- `KEYS` gets `'plan'`.
- `defaults()` gets, on a line of its own: `plan: ['claude-fable-5-2', 'xhigh'],`
- A new function next to `isLadder`:

```ts
function isPair(v: unknown): v is [string, string] {
  return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string'
    && MODEL.test(v[0]) && EFFORTS.includes(v[1]);
}
```

- `loadConfig` reads the key right after `ladder`:

```ts
  if ('plan' in raw) {
    if (isPair(value('plan'))) config.plan = value('plan') as [string, string];
    else errors.push('plan must be a [model, effort] pair');
  }
```

- As with every error, a wrong `plan` makes the config `null`.
- Each call of `defaults()` gives a new pair: changing the pair of one config changes no other.

The pin of `config-plan-default` changes the line `plan: ['claude-fable-5-2', 'xhigh'],`. The pin of `config-plan-shape` changes the line `if (isPair(value('plan'))) config.plan = value('plan') as [string, string];`.

Tests, in `test/config.test.ts`. Each line is one test; its name starts with the words in quotes.

- `plan pair: the default is claude-fable-5-2 at xhigh`: `loadConfig(null)` gives `plan` equal to `['claude-fable-5-2', 'xhigh']`, and so does a file that does not give the key.
- `plan pair: a pair in the file replaces the default`: `{"plan":["m1","high"]}` gives `['m1', 'high']` and leaves the ladder as it was.
- `plan pair: a wrong shape is refused`: each of a string, a list of one, a list of three, `["m1","huge"]`, `["m 1","high"]` and `[1,"high"]` gives the error `plan must be a [model, effort] pair` and a `null` config.
- `plan pair: each default is a new pair`: changing `defaults().plan[0]` leaves the next `defaults().plan` as it was.
- The tests that exist compare with `defaults()` and need no change. If one compares a whole config with a literal, add the `plan` pair to that literal and name the test in your reply.

### t3

`selfwind plan "<idea>" [--print]` opens a plan session.

`src/adapters/claude-code-open.ts`, new:

```ts
// Opens a session of the harness in the terminal of the caller and resolves with its exit code. Never rejects.
export function openSession(opts: { prompt: string; cwd: string; model: string; effort: string; bin?: string[]; err?: (line: string) => void }): Promise<number>;
```

- `err` gets each error line. It defaults to a function that writes the line and a line break to standard error.
- `const [cmd, ...pre] = opts.bin ?? ['claude'];`. With no `cmd` it calls `err('no command to run')` and resolves with 1.
- The arguments, on a line of its own: `const args = [...pre, '--model', opts.model, '--effort', opts.effort, opts.prompt];`
- It starts `cmd` with `spawn` from `node:child_process`: `{ cwd: opts.cwd, stdio: 'inherit', shell: false }`. It gives no `env`: the session gets the environment of the caller, because it is the human's own session.
- It resolves with the exit code of the child. A child that ends without an exit code, because it was killed, gives 1. A child that cannot start (the `error` event, or a throw of `spawn`) calls ``err(`cannot start ${cmd}: ${message}`)`` and gives 1.

`src/cmd/plan.ts`, new:

```ts
export const summary = 'plan "<idea>" [--print]: open a plan session for an idea';

export type Open = (opts: { prompt: string; cwd: string; model: string; effort: string }) => Promise<number>;

// The body of a skill text: what follows its front matter.
export function bodyOf(text: string): string;

// The next free plan number of a repo, as four digits.
export function nextNumber(root: string): string;

// The first message of a plan session: the plan skill, then the session brief.
export function opening(root: string, idea: string): string;

// Opens the session, or prints its first message. Returns the exit code.
export async function planSession(opts: { root: string; idea: string; print?: boolean; open?: Open; out?: (text: string) => void }): Promise<number>;

export async function main(args: string[]): Promise<number>;
```

- `SELFWIND` is the Selfwind checkout: two directories up from the directory of `src/cmd/plan.ts`.
- `bodyOf(text)`: turn `\r\n` into `\n` and return what follows the second line that is exactly `---`, trimmed. A text with fewer than two such lines throws `no front matter in the plan skill`.
- `nextNumber(root)`: take the file names in `<root>/plans` and in `<root>/.selfwind/drafts` that start with four digits and a hyphen. The result is the highest of those numbers plus 1, as four digits. A directory that does not exist counts as empty, and with no such name the result is `0001`.
- The skill body is `bodyOf` of the file `<SELFWIND>/skills/plan/SKILL.md`.
- `opening(root, idea)` is the skill body, an empty line, and then exactly the lines below, where `<idea>` is `idea` as given, `<root>` is `root` as given, `<number>` is `nextNumber(root)`, `<form>` is `join(SELFWIND, 'skills', 'lead', 'SKILL.md')` and `<bin>` is `join(SELFWIND, 'bin', 'selfwind.ts')`. The words `<short name>` and `<draft file>` stand in the text as they are. The text ends with one line break, and two calls with the same root and idea give the same text.

```text
# Session brief

## Idea

<idea>

## This repo

- Root: <root>
- Next plan number: <number>
- Draft file: .selfwind/drafts/<number>-<short name>.md
- Short name: lower-case letters, digits and hyphens, starting with a letter or a digit
- Plan form file: <form>
- Check command: node <bin> check <draft file>
- Add command: node <bin> add <draft file>
```

- In `opening` the idea enters the text on a line of its own: `const ideaLines = ['## Idea', '', idea, ''];`
- Steps of `planSession`, with `out` defaulting to a function that writes the text to standard output and `open` defaulting to `openSession`:
  1. `const idea = opts.idea.trim();`. An empty idea throws `an idea is needed`.
  2. `const text = opening(opts.root, idea);`
  3. On a line of its own: `if (opts.print) { out(text); return 0; }`. Nothing starts, no directory is made and the config is not read.
  4. A text longer than 30000 characters throws `the idea is too long for one command line: put it in a file and name the file in the idea`. Nothing starts.
  5. Read the config with `readConfig(opts.root)`. A config that does not read throws its errors, joined with `; `. Nothing starts.
  6. Make the directory `<root>/.selfwind/drafts`, with its parents.
  7. On a line of its own: `return open({ prompt: text, cwd: opts.root, model: config.plan[0], effort: config.plan[1] });`
- `main(args)`: the arguments are one idea and at most one `--print`, in either order. An argument that starts with `--` and is not `--print`, no idea, two ideas, `--print` twice or an idea of white space only: `usage: selfwind plan "<idea>" [--print]` on standard error, exit 2. Otherwise it calls `planSession` with the working directory as the root and returns its exit code. An error from `planSession` is written to standard error, its message and a line break, and gives 1.
- No test covers that `open` defaults to `openSession`, or the default of `err`: that would start a real session. Both are left out on purpose.

`README.md`, three changes:

- One more item in the list of what works, on the line right after the item of `selfwind queue`: `` - `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It gets the intent right and waits for your yes, checks the size, splits an idea that is too big, and writes one small plan. It starts on the model and effort of `plan` in `selfwind.config.json`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session's first message and starts nothing. ``
- The item on the line after it: `` - `selfwind add <plan file>` puts a checked plan in the queue: it copies the file to `plans/` and commits it. A plan that the check rejects, or whose number is taken, is refused. ``
- At the end of the item about the three role skills, on the same line: `` The plan skill (`plan`) is what a plan session with a human follows. ``

Tests, in the new file `test/plan-cmd.test.ts`. Each line is one test; its name starts with the words in quotes. A fake `open` records what it is given and returns a number. A harness for `openSession` is a small script file in the temp directory, run as `bin: ['node', <script file>, <out file>]`, that writes its arguments, its working directory and one named variable of its environment as JSON to the out file. The Selfwind checkout in a test is one directory up from the directory of the test file.

- `skill body: the front matter is left out, and a text without one is an error`: `bodyOf` of a text with `\r\n` line ends gives the trimmed body with `\n` only; a text with one `---` line or none throws `no front matter in the plan skill`.
- `next number: one more than the highest of plans and drafts`: with `0003-a.md` in `plans/` and `0005-b.md` in the drafts the result is `0006`; with `0007-a.md` in `plans/` and `0002-b.md` in the drafts it is `0008`. A name without four digits and a hyphen does not count.
- `next number: 0001 when neither directory exists`.
- `opening: the skill comes first, without its front matter`: the text starts with `# Plan session`, holds `## 6. Hand in`, and does not hold `name: plan`.
- `opening: the brief holds the idea, the root, the number and the commands`: for a root with `0003-a.md` in `plans/`, the text ends with the lines of the brief exactly as given above and one line break, with the idea on its own line under `## Idea`, the number `0004`, and the form file and the commands under the Selfwind checkout of the test. An empty line stands between the skill body and `# Session brief`. Two calls give the same text.
- `plan session: opens the harness in the root with the model and effort of the config`: with `{"plan":["m1","high"]}` in the root's config, the fake `open` gets `model` `m1`, `effort` `high`, `cwd` the root and `prompt` equal to `opening(root, idea)`, and `planSession` returns the number the fake returns, 7.
- `plan session: without a config it starts on claude-fable-5-2 at xhigh`.
- `plan session: the idea is trimmed, and an empty idea is an error`: `'  x  '` gives the opening of `x`; `'   '` rejects with `an idea is needed` and the fake is not called.
- `plan session: the drafts directory is there when the harness opens`: the fake `open` finds `<root>/.selfwind/drafts` when it is called.
- `print: prints the opening, starts nothing and makes no directory`: the fake `open` throws when it is called; `out` got `opening(root, idea)`; the result is 0; `<root>/.selfwind` does not exist afterwards. A config file that holds `{` changes none of this.
- `too long: an opening over 30000 characters is refused and nothing starts`: an idea of 31000 characters rejects with the message of step 4, the fake is not called and no directory is made. With `print` the same idea is printed and gives 0.
- `plan session: a config that does not read is an error`: a config file that holds `{"x":1,"y":2}` rejects with `unknown key x; unknown key y`, the fake is not called and no directory is made.
- `open session: the harness gets the model, the effort and the prompt last, in the given directory`: the out file holds the arguments `[<out file>, '--model', 'm1', '--effort', 'high', <prompt>]` and the working directory is the `cwd` given.
- `open session: a prompt with line breaks and quotes arrives unchanged`: a prompt of several lines that holds `"`, `'`, a backslash and `%PATH%` is the last argument, character for character. This also shows that no shell stands in between.
- `open session: the harness gets the environment of the caller`: a variable that the test sets in its own environment before the call, `SELFWIND_PLAN_TEST`, is in the out file with its value. The test removes the variable afterwards.
- `open session: the exit code of the harness comes back`: a script that ends with code 7 gives 7.
- `open session: a harness that is killed gives 1`: a script that kills its own process gives 1.
- `open session: the output of the harness reaches the caller`: a second script file imports `openSession` and opens a harness script that prints `hello from the harness`; run with `spawnSync` and piped output, the output of that second script holds the words.
- `open session: a command that does not exist gives 1 and says cannot start`: with `bin: ['selfwind-no-such-command']` the promise resolves with 1, it does not reject, and `err` got one line that starts with `cannot start selfwind-no-such-command: `.
- `open session: a prompt that spawn refuses gives 1 and says cannot start`: a prompt that holds a NUL character makes `spawn` throw; the promise resolves with 1, it does not reject, and `err` got one line that starts with `cannot start node: `.
- `open session: an empty bin gives 1 and says no command to run`: with `bin: []` the promise resolves with 1 and `err` got `no command to run`.
- `the plan command prints the opening with --print before or after the idea`: through the real entry point in a temp directory, both orders exit 0 and print a text that starts with `# Plan session` and holds the idea.
- `the plan command exits 2 with its usage`: for no argument, two ideas, `--print` alone, `--print` twice, `--other x` and an idea of spaces only; standard error holds `usage: selfwind plan "<idea>" [--print]`.
- `the plan command prints an error and exits 1`: through the real entry point in a temp directory whose config file holds `{`, an idea without `--print` exits 1 and standard error holds `config is not valid JSON`. Step 5 comes before step 7, so no session starts.
- `selfwind with no arguments lists the summary of plan`.
- `readme: the plan and add commands and the plan skill are named`: in `README.md` the line after the one that starts with `` - `selfwind queue` `` starts with `` - `selfwind plan "<idea>" [--print]` ``, the line after that starts with `` - `selfwind add <plan file>` ``, and the line that holds `The three role skills` ends with ``The plan skill (`plan`) is what a plan session with a human follows.``

### t4

`selfwind add <plan file>` puts a checked plan in the queue.

`src/cmd/add.ts`, new:

```ts
export const summary = 'add <plan file>: put a checked plan in the queue';

export type Added =
  | { ok: true; id: string; checkpoints: number; tasks: number; criteria: number }
  | { ok: false; errors: string[] };

// Copies a checked plan into plans/ and commits it. Never throws.
export function addPlan(root: string, file: string): Added;

export async function main(args: string[]): Promise<number>;
```

Steps of `addPlan`. A refusal returns `{ ok: false, errors }`, writes no plan file and makes no commit:

1. The base name of `file` must match `^\d{4}-[a-z0-9][a-z0-9.-]*\.md$`. Otherwise the one error is `the file name must be four digits, a hyphen and a short name, and end in .md`. The file is not read. The plan id, `id`, is the base name without `.md`, and `number` is the first four characters of the id.
2. Read the file, `resolve(root, file)`. A file that cannot be read: the one error is `cannot read <file>`, with `file` as given.
3. The text is the file's text with `\r\n` turned into `\n`. On a line of its own: `const errors = checkNewPlan(text);`. With errors the refusal holds exactly those.
4. The number is free when no file name in `<root>/plans` starts with the same four digits and a hyphen. On a line of its own: ``const taken = names.find((n) => n.startsWith(`${number}-`));``, where `names` is the sorted list of file names in `plans/`, empty when the directory does not exist. A taken number: the one error is `plan number <number> is taken by plans/<that name>`.
5. Make `<root>/plans` when it is missing and write the text to `plans/<id>.md`. `path` is that file and `rel` is `plans/<id>.md`.
6. Commit that one file: `git(root, ['add', '--', rel]);` and then, on a line of its own: ``git(root, ['commit', '-q', '-m', `selfwind: plan ${id}`, '--', rel]);``. Other changes in the repo, staged or not, stay out of the commit and stay as they are.
7. When a git step throws: remove the plan file, on a line of its own, `rmSync(path, { force: true });`, then try `git(root, ['reset', '-q', '--', rel])` and ignore its failure. The one error is git's message. A `plans/` directory that step 5 made may stay, empty.
8. Return `ok` with the id and the counts of checkpoints, tasks and criteria of the plan.
9. Any other error in steps 2 to 5, such as a `plans` that is a file and not a directory, is a refusal too: the one error is that error's message.

The source file is never changed and never removed. `addPlan` returns in every case: it does not throw.

`main(args)`: exactly one argument that does not start with `--`; anything else is `usage: selfwind add <plan file>` on standard error and exit 2. It calls `addPlan` with the working directory as the root. A refusal writes each error on its own line to standard error and gives 1. Otherwise it prints `added <id>: <n> checkpoints, <n> tasks, <n> criteria` and gives 0.

Tests, in the new file `test/add.test.ts`. Each line is one test; its name starts with the words in quotes. A repo is made as `makeRepo` makes one, and a good plan text is what `planOne()` gives.

- `add: a checked plan lands in plans/, is committed and is Ready`: the draft is `.selfwind/drafts/0001-a.md`. The result is `ok` with the id `0001-a` and the counts of the plan; `plans/0001-a.md` holds the text; the subject of the last commit is `selfwind: plan 0001-a` and the commit holds that one file; `git status --porcelain -- plans` is empty; `statusOf(root)` gives `0001-a` as `Ready`; the draft is still there with the same text.
- `add: only the plan file is committed`: a staged new file and a changed tracked file from before the call are not in the commit, and are still staged and changed afterwards.
- `add: line endings become LF`: a draft with `\r\n` gives a plan file without `\r`.
- `add: a relative file is read from the root`, and an absolute path works too.
- `add refuses: a plan the check rejects writes nothing`: a text with a section missing gives exactly the errors of `checkNewPlan` for that text, no file in `plans/` and no new commit.
- `add refuses: a plan that does not start open and failed`: `planOne(true)` is refused with an error that holds `a new plan starts with open checkpoints`.
- `add refuses: a file name without four digits, a hyphen and a short name`: each of `plan.md`, `8-x.md`, `0008-X.md`, `0008-.md` and `0008-x.txt` is refused with the message of step 1, also when no such file exists, and nothing is written.
- `add refuses: a number that is taken`: with `plans/0003-old.md` there, `0003-new.md` is refused with `plan number 0003 is taken by plans/0003-old.md`; with only `plans/0003-x.goal.txt` there it is refused with that name; `0004-new.md` is added.
- `add refuses: a file that cannot be read`: for `.selfwind/drafts/0001-a.md` that does not exist the one error is `cannot read .selfwind/drafts/0001-a.md`.
- `add heals: when git fails the plan file is removed`: in a directory that is not a git repository the call returns, it does not throw; the result is a refusal with one error that holds `not a git repository`; `plans/0001-a.md` does not exist afterwards; the draft is still there.
- `add refuses: an error of the file system is a refusal, not a throw`: in a repo where `plans` is a file, the call returns a refusal with one error and does not throw, and the draft is still there.
- `the add command prints the added line and exits 0`: through the real entry point in a repo; the line is `added 0001-a: ` followed by the real counts of the plan of `planOne()`.
- `the add command prints the errors of a refusal and exits 1`: for a draft with a section missing, standard error holds each error of `checkNewPlan` on its own line.
- `the add command exits 2 with its usage`: for no argument, two arguments and `--x`; standard error holds `usage: selfwind add <plan file>`.
- `selfwind with no arguments lists the summary of add`.

## Checkpoints

```json
[
  {"id":"c1","title":"A plan session","delivers":"`selfwind plan` opens a session that follows the plan skill, on the model of the config, and `selfwind add` puts the plan it wrote in the queue.","use":["node","bin/selfwind.ts","plan","--print","Add a hello command"],"status":"done","commit":"54b8432588f8a71025f3d51581f3a3c209c9bc77","evidence":"2026-11-30T19:28:47.876Z: 12 of 12 criteria proved. Tokens 1623162, wall clock 416 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1, t2 and t4 run side by side. t3 waits for t1 and t2: it reads the skill file and the config pair.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command prints the first message of a plan session. It starts no session: a session needs a human and a terminal.
4. `node bin/selfwind.ts start --plan 0008-the-plan-session` carries the plan and ships it.

## The proof

```json
[
  {"id":"skill-plan-steps","task":"t1","claim":"The plan skill has six steps and its rules, in a fixed order.","test":["node","--test","--test-name-pattern","plan skill steps","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Give the first step another heading.","find":"## 1. Intent","replace":"## 1. Intention"},"status":"passed","evidence":"2026-11-30T19:25:32.391Z test 119 ms, changed run exit 1"},
  {"id":"skill-plan-intent","task":"t1","claim":"A plan session waits for the human's yes on the intent before it goes on.","test":["node","--test","--test-name-pattern","plan skill intent","test/plan-skill.test.ts"],"mutation":{"file":"skills/plan/SKILL.md","intent":"Let the session go on without the human's yes.","find":"Then stop and wait. Go on only after the human says yes.","replace":"Then go on without waiting for the human yes."},"status":"passed","evidence":"2026-11-30T19:25:32.601Z test 103 ms, changed run exit 1"},
  {"id":"config-plan-default","task":"t2","claim":"A plan session runs on claude-fable-5-2 at xhigh unless the config says otherwise.","test":["node","--test","--test-name-pattern","plan pair: the default","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Give the default plan pair another effort.","find":"plan: ['claude-fable-5-2', 'xhigh'],","replace":"plan: ['claude-fable-5-2', 'high'],"},"status":"passed","evidence":"2026-11-30T19:25:32.820Z test 110 ms, changed run exit 1"},
  {"id":"config-plan-shape","task":"t2","claim":"A plan value that is not a model and an effort is refused.","test":["node","--test","--test-name-pattern","plan pair: a wrong shape","test/config.test.ts"],"mutation":{"file":"src/config.ts","intent":"Take any value for the plan key.","find":"if (isPair(value('plan'))) config.plan = value('plan') as [string, string];","replace":"if (true) config.plan = value('plan') as [string, string];"},"status":"passed","evidence":"2026-11-30T19:25:33.041Z test 109 ms, changed run exit 1"},
  {"id":"plan-opening","task":"t3","claim":"The first message of a plan session is the plan skill followed by the idea and the facts of the repo.","test":["node","--test","--test-name-pattern","opening: the brief holds","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Leave the idea out of the first message.","find":"const ideaLines = ['## Idea', '', idea, ''];","replace":"const ideaLines = ['## Idea', '', '', ''];"},"status":"passed","evidence":"2026-11-30T19:25:33.280Z test 116 ms, changed run exit 1"},
  {"id":"plan-session-model","task":"t3","claim":"A plan session starts on the model and the effort of the config.","test":["node","--test","--test-name-pattern","plan session: opens the harness","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Start the session on a fixed effort instead of the one in the config.","find":"effort: config.plan[1] });","replace":"effort: 'low' });"},"status":"passed","evidence":"2026-11-30T19:25:33.516Z test 117 ms, changed run exit 1"},
  {"id":"plan-print","task":"t3","claim":"With --print the first message is printed and no session starts.","test":["node","--test","--test-name-pattern","print: prints the opening","test/plan-cmd.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Go on to start the session when --print is given.","find":"if (opts.print) { out(text); return 0; }","replace":"if (opts.print) { out(text); }"},"status":"passed","evidence":"2026-11-30T19:25:33.752Z test 116 ms, changed run exit 1"},
  {"id":"plan-open-prompt","task":"t3","claim":"The harness gets the whole first message as its last argument, unchanged.","test":["node","--test","--test-name-pattern","open session: a prompt with line breaks","test/plan-cmd.test.ts"],"mutation":{"file":"src/adapters/claude-code-open.ts","intent":"Pass only the first line of the prompt.","find":"opts.prompt];","replace":"opts.prompt.split('\\n')[0]];"},"status":"passed","evidence":"2026-11-30T19:25:34.046Z test 145 ms, changed run exit 1"},
  {"id":"add-checked","task":"t4","claim":"Only a plan that passes the check for a new plan is added.","test":["node","--test","--test-name-pattern","add refuses: a plan the check rejects","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Add the plan whatever the check says.","find":"if (errors.length > 0) return { ok: false, errors };","replace":"if (false) return { ok: false, errors };"},"status":"passed","evidence":"2026-11-30T19:25:34.850Z test 378 ms, changed run exit 1"},
  {"id":"add-committed","task":"t4","claim":"An added plan is committed, so the queue can carry it.","test":["node","--test","--test-name-pattern","add: a checked plan lands","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Write the plan file and commit nothing.","find":"git(root, ['commit', '-q', '-m', `selfwind: plan ${id}`, '--', rel]);","replace":"void rel;"},"status":"passed","evidence":"2026-11-30T19:25:35.705Z test 493 ms, changed run exit 1"},
  {"id":"add-number-taken","task":"t4","claim":"A plan number is used once.","test":["node","--test","--test-name-pattern","add refuses: a number that is taken","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Find no number taken.","find":"const taken = names.find((n) => n.startsWith(`${number}-`));","replace":"const taken = undefined;"},"status":"passed","evidence":"2026-11-30T19:25:36.663Z test 570 ms, changed run exit 1"},
  {"id":"add-heals","task":"t4","claim":"A commit that fails leaves no plan file behind.","test":["node","--test","--test-name-pattern","add heals","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Leave the plan file when git fails.","find":"rmSync(path, { force: true });","replace":"void path;"},"status":"passed","evidence":"2026-11-30T19:25:37.014Z test 164 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, and is `skills/plan/SKILL.md` the text of this plan, line for line.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- A plan session gets the environment, the login and the settings of the human who starts it, unlike every session that Selfwind starts for a run. It is the human's own session with the human present, it must read the repo's `AGENTS.md`, and it needs a terminal. The owner decides whether charter rule 17 should say so.
- No test starts a real session, so nothing proves that `selfwind plan` opens one in a terminal. The owner tries it once by hand after the ship.
- Nothing logs a plan session in the ledger: an interactive session reports no usage when it ends.
- `selfwind add` checks the form of a plan, not its size and not its content. The size limit and the review of a plan before the build are the next two plans.
- `selfwind check` looks at the form only, so a draft with a done checkpoint prints `ok` and is refused by `selfwind add`. The skill tells the session to fix what `add` names.
- `selfwind add` commits on the branch that is checked out and pushes nothing. The next ship pushes main, as it does for a plan that `selfwind start` wrote.
- The only harness is Claude Code. Another harness gets its own file next to `src/adapters/claude-code-open.ts`, and can use `selfwind plan --print` until then.
- The draft file stays where it is after `selfwind add`. `.selfwind/` is not in git.

Next plans, in order. Each is planned when its turn comes:

1. The size limit: `selfwind check` refuses a new plan with more than 2 checkpoints or 5 tasks, and so does `selfwind add`.
2. The plan review: a fresh reviewer with no write tools reads a plan before the build and names every rule without a test.
3. The weighing: the queue weighs a goal that has no plan, sends back one that is unclear or too big with a question, and plans the others on a strong model.

## Replaced

- plan-session-model, replaced by 0024-models-per-role: A plan session starts on the first pair of the planner list, as plan-planner-pair holds.
