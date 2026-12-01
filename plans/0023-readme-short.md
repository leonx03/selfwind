# Plan 0023: a short README, with the commands and the FAQ in docs

## Goal

A visitor of the repo sees on one page what Selfwind is, how to try it and how to use it, and the long text has a place of its own. Today the README is 73 lines, and 21 of them are one long list that explains every command. The owner chose on 2026-12-01: a short README, the rest in a folder `docs/`. After this plan the README keeps its top (the logo, the name, what Selfwind is, the drawing of the board and the three measures) and then says how to try Selfwind in one minute, how to use it on a repo of your own in five steps with what to know before you do, the eight commands you use most, where to read on, the status, the credits and the license. The list about the commands and the section about seats move to a new file `docs/commands.md`, line for line, and the tests that hold those lines read them there. The answer to why the daemon skips a repo, written earlier on a branch that was never merged, becomes `docs/faq.md`. It works when the page of the repo on GitHub shows the short README, and its links to `docs/commands.md` and `docs/faq.md` open. The drawings of how Selfwind works and the recording of a terminal are plans of their own.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives every new file in full and every change as the exact lines. Where it says "exactly the text below" or "copy it", write those lines as they stand: the pins change them, and the files were tried as they stand. Do not improve them, reorder them, wrap them or add to them. Many lines are long: a line of a block is one line of the file, however long it is. End every file with one line break.
  - A file that exists today changes only in the lines its task section names.
  - Cap every test run at 300 s (`timeout 300 node --test ...`).
  - Each task section names the test files of its task. Run them in full before you reply, not only the tests your criteria name. Run no other test file: while the three tasks are built side by side, a test file of another task can fail in your work tree, and it is not yours to fix. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind seats --fresh` or `selfwind demo`. The driver runs the `use` command of the checkpoint; you do not.
  - No test that exists today is renamed or removed, except the one test this plan names in task t1. The tests whose names start with `readme` keep those names when they read `docs/commands.md`: the criteria of earlier plans find them by these names.
  - Every text under "Pinned lines" stands in its file exactly once after this plan.
- Pinned lines, by file. Earlier plans pin these texts. The two of `README.md` stay where they are. The others move with their lines, unchanged, from `README.md` to `docs/commands.md`:
  - `README.md`: `srcset="docs/img/logo-dark.svg"`, `srcset="docs/img/board-dark.svg"`
  - `docs/commands.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`, `with every open question, its recommendation and the command that answers it.`, `asks each login first, with one short session per seat`, `` and it prints one line per pin: `PASS` ``, `nobody reads the rewrite`, `runs one session on the free seat whose login has the most room, and logs`, `The fuller of the two counts, and a window whose reset has passed counts as empty.`
- What exists, read on 2026-12-01 with plan 0022 as the last plan on main:
  - `README.md` has 73 lines. Lines 1 to 21 are the top; line 21 is `It is measured on three things: usage, time and autonomy.` Lines 25 to 45 are 21 lines that each start with `- `: the list about the commands. Line 47 is `## Seats`, and its section ends at line 55, which starts with `Check your own plan's terms first`.
  - The folder `docs/` holds the folder `docs/img/` with four SVG files and nothing else. There is no `docs/commands.md` and no `docs/faq.md`.
  - Four test files read `README.md`: `test/readme-top.test.ts` (3 tests), `test/readme.test.ts` (12 tests), `test/readme-seats.test.ts` (2 tests) and one of the 26 tests of `test/plan-cmd.test.ts`, the one named `readme: the plan and add commands and the plan skill are named`.
  - `node bin/selfwind.ts` with no arguments exits with code 2 and prints on its error output the line `usage: selfwind <command> [args]`, an empty line, and one line per command: two spaces, the name of the command, then its arguments and its summary. It lists 21 commands. The code is `bin/selfwind.ts`.
  - Lines 25 to 45 and lines 47 to 55 of `README.md` are, word for word, lines 5 to 25 and lines 27 to 35 of the block of `docs/commands.md` in task t2. This plan moves that text and changes no word of it.
  - This plan changes no code. The three pages describe Selfwind as its code is today. The sections of task t1 and task t3 name, for each thing their text says about the code, the file that shows it and the test that fails when it breaks. The text of task t2 stands in `README.md` today and moves word for word.
  - Outside this repo, tried on this PC on 2026-12-01 and held by no test: on Windows `npm` is a script, and a script does not start without a shell, so a `suite` of `["npm", "test"]` fails to start there.
- The files of the three tasks were tried on this PC on 2026-12-01, against the code that exists with plan 0022 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 860 tests, 858 passed, 0 failed, 2 skipped. The suite ran with a home directory of its own in which no harness is logged in.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The short README","owns":["README.md","test/readme-top.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The commands and the seats in docs/commands.md","owns":["docs/commands.md","test/commands-doc.test.ts","test/readme.test.ts","test/readme-seats.test.ts","test/plan-cmd.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The FAQ in docs/faq.md","owns":["docs/faq.md","test/faq.test.ts"],"waits":[],"why":""}
]
```

### t1

The README keeps its top and gets a short text under it. Two files change. Your test file is `test/readme-top.test.ts`: run `timeout 300 node --test test/readme-top.test.ts` before you reply. It has three tests and takes less than a second.

**`README.md`**: one change. Lines 1 to 21 stay exactly as they are, up to and including the line `It is measured on three things: usage, time and autonomy.` Everything after line 21 goes away. In its place come one empty line and then the 59 lines of the block below. The file then has 81 lines and ends with one line break. One line of the block starts with four spaces, `    node bin/selfwind.ts demo --adapter fake`: keep the four spaces.

```markdown
## Try it in one minute

Needs [Node](https://nodejs.org) 24 or newer and git. There is nothing to install. In a clone of this repo:

    node bin/selfwind.ts demo --adapter fake

It makes a throwaway repo and carries one small plan through the whole loop without a real agent session: it builds the task, promotes its files, proves the claim, reviews the change, uses it and commits. It prints each step, and then what the plan cost: tokens, sessions, time and human touches.

Two more to try: `node bin/selfwind.ts status` lists the plans of this repo by their state, and `npm test` runs the suite.

## Use it on your repo

There is no attach command yet, so you set a repo up by hand, and Selfwind has run on Windows only. You need Node 24 or newer, git, and [Claude Code](https://claude.com/claude-code) logged in. For a repo on GitHub you also need the `gh` command logged in, because Selfwind merges there through a pull request. Below, `selfwind` stands for `node <path to your clone of Selfwind>/bin/selfwind.ts`.

1. **Say how your repo is checked.** In the root of your repo, commit a file `selfwind.config.json` that names the command of your whole test suite, for example `{ "suite": ["node", "--test"] }`. Selfwind starts it without a shell, so name the program itself: `npm` does not start that way on Windows. Add the line `.selfwind/` to your `.gitignore`: that folder holds Selfwind's work trees and its ledger.
2. **Put the repo on the list.** Run `selfwind repos add` in your repo, on the branch your changes land on.
3. **Start the daemon.** Run `selfwind daemon` in a terminal of its own and leave it open. It builds what is ready in every repo on the list.
4. **Give it work.** `selfwind start "<goal>"` takes one line, and Selfwind writes the plan itself. Or plan together first: `selfwind plan "<idea>"` opens a session in which you and an agent write one small plan, and `selfwind add <plan file>` puts a plan in the queue. A plan is a file in the folder `plans/` of your repo.
5. **Answer when it asks.** `selfwind status --all` shows what is being built and every open question, each with a recommendation and the command that answers it.

Know this before you start it on a repo you care about:

- **It does not ask before it merges.** When a plan is built and your suite is green, Selfwind merges it into your branch, and pushes it when the repo has a remote. To be asked first, add `"gates": ["merge"]` to the config: the merge then waits as a question.
- **Its build sessions edit files and run commands on your PC without asking.** Each one works in a work tree of its own under `.selfwind/` and starts from a short list of environment variables in place of yours (`selfwind env` prints their names), but no sandbox holds it there.

## Commands

The eight you use most:

| Command | What it does |
|---|---|
| `selfwind daemon` | Builds what is ready in every repo on its list, until you stop it. |
| `selfwind repos add` | Puts the repo you are in on that list. |
| `selfwind start "<goal>"` | Writes a goal down. Selfwind plans it and builds it. |
| `selfwind plan "<idea>"` | Opens a session in which you and an agent write one small plan. |
| `selfwind add <plan file>` | Puts a finished plan in the queue. |
| `selfwind status --all` | Shows every repo on the list: what is being built and which questions are open. |
| `selfwind answer <plan> <question id> --accept` | Takes the recommendation as your answer, and the plan goes on. |
| `selfwind seats` | Shows how full each login is. |

Every command, and how Selfwind spreads its sessions over several logins: [`docs/commands.md`](docs/commands.md).

## Read on

- [`docs/faq.md`](docs/faq.md): why the daemon skips a repo, and what to do then.
- [`AGENTS.md`](AGENTS.md): the charter. What Selfwind is and the rules it is built by.
- [`plans/`](plans/): what was built, and how each claim was proved.

## Status

Early. The loop works, and Selfwind uses it to build itself: the newest plans in [`plans/`](plans/) were built, proved and merged by the daemon without a human touch. It has run on Windows only, with Claude Code as the harness. It has no board of its own yet, so the plan files are the board.

## Credits

Selfwind is built on ideas of others. The [charter](AGENTS.md#credits) names them.

## License

[MIT](LICENSE)
```

The block is the text of the file. It describes Selfwind as its code is today, and this plan changes no code. What the text says about the code, each with the file that shows it and the test that exists today and fails when it breaks:

- `selfwind demo --adapter fake` prints one line per move, the id of the checkpoint and the name of the move (`start-tasks`, `promote`, `prove`, `review`, `use`, `commit`), and one line with tokens, sessions, session time and human touches: `src/run.ts` and `src/cmd/demo.ts`. Test: `demo --adapter fake runs every move in order and ends done`, in `test/demo.test.ts`.
- `selfwind status` lists the plans by their state: `src/status.ts`. Test: `four states: every plan is in exactly one of the four`, in `test/status.test.ts`.
- For a remote on GitHub the merge goes through `gh pr create` and `gh pr merge`: `src/ship.ts`. Tests: the ones whose names start with `GitHub:`, in `test/ship.test.ts`.
- The `suite` command of the config runs before a merge, and without one nothing merges: `src/ship.ts`. Tests: `merge on green: a red suite is red with its output and does not merge` and `no suite parks and main does not move`, in `test/ship.test.ts`.
- A command is started without a shell: `shell: false` in `run` of `src/proof.ts`. Test: `no shell: arguments with shell characters arrive unchanged`, in `test/proof.test.ts`.
- The work tree of a plan is `.selfwind/work/<plan>` and the one of a task `.selfwind/scratch/<plan>-<task>`: `src/tree.ts`. Tests: `ensureWork starts the plan branch at the root commit` and `makeScratch replaces a leftover directory that is not a worktree`, in `test/tree.test.ts`. The ledger is `.selfwind/ledger.jsonl`: `src/ledger.ts`. Test: `ledgerFile is under the repo root in .selfwind`, in `test/ledger.test.ts`.
- `selfwind repos add` records the branch that is checked out: `src/cmd/repos.ts`. Test: `the repos command adds the repo you are in with its branch`, in `test/repos.test.ts`.
- The daemon goes through the repos on its list: `src/daemon.ts`. Test: `turns: the repos are visited in the order of the list, one run each`, in `test/daemon.test.ts`.
- `selfwind start "<goal>"` writes a goal down, and the queue plans it and builds it: `src/cmd/start.ts` and `src/cmd/queue.ts`. Test: `a goal without a plan is planned and carried`, in `test/queue.test.ts`.
- `selfwind plan "<idea>"` opens a session of the harness: `src/cmd/plan.ts`. Test: `plan session: opens the harness in the root with the model and effort of the config`, in `test/plan-cmd.test.ts`.
- `selfwind add <plan file>` copies a checked plan to `plans/` and commits it: `src/cmd/add.ts`. Test: `add: a checked plan lands in plans/, is committed and is Ready`, in `test/add.test.ts`.
- `selfwind status --all` shows an open question with its recommendation and the command that answers it: `src/overview.ts`. Test: `lines answer: an open question shows its words, the advice and the command with the repo`, in `test/overview.test.ts`.
- `selfwind answer` with `--accept` takes the recommendation as the answer: `src/align.ts` and `src/cmd/answer.ts`. Test: `answer accept: a text of null takes the recommendation`, in `test/answer.test.ts`.
- `selfwind seats` shows how full each login is: `src/cmd/seats.ts`. Test: `seats with a reading: a seat with a kept reading shows its windows in place of the token count`, in `test/seats-cmd.test.ts`.
- A merge needs no yes unless the config names the gate `merge`: `src/ship.ts` and `GATES` in `src/config.ts`. Tests: the ones whose names start with `gate:`, in `test/ship.test.ts`. A repo with a remote is pushed: `src/ship.ts`. Test: `log: a ship to a plain remote logs suite, merge and push in order`, in `test/ship.test.ts`.
- A build session gets the tools `Read,Grep,Glob,Edit,Write,Bash` with `--permission-mode acceptEdits`, and `Bash` is allowed: `src/adapters/claude-code.ts`. Test: `builder rules: a builder gets the write and run tools and allows Bash`, in `test/adapter.test.ts`.
- A session starts from the names that `cleanEnv` in `src/env.ts` lets through. Test: `allowlist: only listed names reach the child, a token never does`, in `test/env.test.ts`. `selfwind env` prints those names: `src/cmd/env.ts`. Test: `env prints names and never a value`, in `test/cleanroom.test.ts`.

The one rule of this task about the text itself stands further below, with its test.

**`test/readme-top.test.ts`**: one change. The last three lines of the file are the test `top rest`, shown in the first block below. They go away, and the lines of the second block take their place.

```ts
test('top rest: the README has the 57 lines it had and the 16 that the two blocks add', () => {
  assert.equal(text.replace(/\n$/, '').split('\n').length, 73);
});
```

```ts
// Line 11 of the file: the paragraph that says what Selfwind is.
const WHAT = 'An open-source software factory you attach to an existing repo. It keeps a board of work moving on its own, from a ready item to a released change, and stops for a human only when the decision is really theirs.';
// Everything after line 21, the line about the three measures, line for line. The last entry is the empty text after the last line break.
const REST = [
  '',
  '## Try it in one minute',
  '',
  'Needs [Node](https://nodejs.org) 24 or newer and git. There is nothing to install. In a clone of this repo:',
  '',
  '    node bin/selfwind.ts demo --adapter fake',
  '',
  'It makes a throwaway repo and carries one small plan through the whole loop without a real agent session: it builds the task, promotes its files, proves the claim, reviews the change, uses it and commits. It prints each step, and then what the plan cost: tokens, sessions, time and human touches.',
  '',
  'Two more to try: `node bin/selfwind.ts status` lists the plans of this repo by their state, and `npm test` runs the suite.',
  '',
  '## Use it on your repo',
  '',
  'There is no attach command yet, so you set a repo up by hand, and Selfwind has run on Windows only. You need Node 24 or newer, git, and [Claude Code](https://claude.com/claude-code) logged in. For a repo on GitHub you also need the `gh` command logged in, because Selfwind merges there through a pull request. Below, `selfwind` stands for `node <path to your clone of Selfwind>/bin/selfwind.ts`.',
  '',
  '1. **Say how your repo is checked.** In the root of your repo, commit a file `selfwind.config.json` that names the command of your whole test suite, for example `{ "suite": ["node", "--test"] }`. Selfwind starts it without a shell, so name the program itself: `npm` does not start that way on Windows. Add the line `.selfwind/` to your `.gitignore`: that folder holds Selfwind\'s work trees and its ledger.',
  '2. **Put the repo on the list.** Run `selfwind repos add` in your repo, on the branch your changes land on.',
  '3. **Start the daemon.** Run `selfwind daemon` in a terminal of its own and leave it open. It builds what is ready in every repo on the list.',
  '4. **Give it work.** `selfwind start "<goal>"` takes one line, and Selfwind writes the plan itself. Or plan together first: `selfwind plan "<idea>"` opens a session in which you and an agent write one small plan, and `selfwind add <plan file>` puts a plan in the queue. A plan is a file in the folder `plans/` of your repo.',
  '5. **Answer when it asks.** `selfwind status --all` shows what is being built and every open question, each with a recommendation and the command that answers it.',
  '',
  'Know this before you start it on a repo you care about:',
  '',
  '- **It does not ask before it merges.** When a plan is built and your suite is green, Selfwind merges it into your branch, and pushes it when the repo has a remote. To be asked first, add `"gates": ["merge"]` to the config: the merge then waits as a question.',
  '- **Its build sessions edit files and run commands on your PC without asking.** Each one works in a work tree of its own under `.selfwind/` and starts from a short list of environment variables in place of yours (`selfwind env` prints their names), but no sandbox holds it there.',
  '',
  '## Commands',
  '',
  'The eight you use most:',
  '',
  '| Command | What it does |',
  '|---|---|',
  '| `selfwind daemon` | Builds what is ready in every repo on its list, until you stop it. |',
  '| `selfwind repos add` | Puts the repo you are in on that list. |',
  '| `selfwind start "<goal>"` | Writes a goal down. Selfwind plans it and builds it. |',
  '| `selfwind plan "<idea>"` | Opens a session in which you and an agent write one small plan. |',
  '| `selfwind add <plan file>` | Puts a finished plan in the queue. |',
  '| `selfwind status --all` | Shows every repo on the list: what is being built and which questions are open. |',
  '| `selfwind answer <plan> <question id> --accept` | Takes the recommendation as your answer, and the plan goes on. |',
  '| `selfwind seats` | Shows how full each login is. |',
  '',
  'Every command, and how Selfwind spreads its sessions over several logins: [`docs/commands.md`](docs/commands.md).',
  '',
  '## Read on',
  '',
  '- [`docs/faq.md`](docs/faq.md): why the daemon skips a repo, and what to do then.',
  '- [`AGENTS.md`](AGENTS.md): the charter. What Selfwind is and the rules it is built by.',
  '- [`plans/`](plans/): what was built, and how each claim was proved.',
  '',
  '## Status',
  '',
  'Early. The loop works, and Selfwind uses it to build itself: the newest plans in [`plans/`](plans/) were built, proved and merged by the daemon without a human touch. It has run on Windows only, with Claude Code as the harness. It has no board of its own yet, so the plan files are the board.',
  '',
  '## Credits',
  '',
  'Selfwind is built on ideas of others. The [charter](AGENTS.md#credits) names them.',
  '',
  '## License',
  '',
  '[MIT](LICENSE)',
  '',
];

test('short readme: after the three measures come try it, use it on your repo, the commands you use most, read on, status, credits and license', () => {
  assert.equal(readme[10], WHAT);
  assert.equal(readme.indexOf(MEASURES), 20);
  assert.deepEqual(readme.slice(21), REST);
});
```

What the README is, rule by rule. The test that holds the rule stands behind it in brackets; it is in `test/readme-top.test.ts`.

- Line 11 of the README is the paragraph that says what Selfwind is, as it stands today. Line 21 is the line about the three measures. After it come one empty line and then the 59 lines of the block above, line for line, and nothing else. The file ends with one line break. (`short readme`)

The pin changes this line of `README.md`. The block shows the line as this plan writes it. The pin was tried as it is written here and makes its test fail: hand it in as it stands.

- `readme-short`: Point the link to the FAQ at a file that is not there. The pin that was tried: find `](docs/faq.md)`, replace `](docs/faq.txt)`.

```markdown
- [`docs/faq.md`](docs/faq.md): why the daemon skips a repo, and what to do then.
```

### t2

The list about the commands and the section about seats get a file of their own, and the tests that hold their lines read that file. Two files are new and three change in one line each. Your test files are the four below: run `timeout 300 node --test test/commands-doc.test.ts test/readme.test.ts test/readme-seats.test.ts test/plan-cmd.test.ts` before you reply. They hold 42 tests and take about two seconds. No test of `test/plan-cmd.test.ts` starts a real session: it hands in a harness of its own.

**`docs/commands.md`** is new and is exactly the text below: 35 lines. Copy the block; change no line.

```markdown
# Commands

Every command of Selfwind and what it does. Here `selfwind` stands for `node bin/selfwind.ts` in a clone of this repo, and for `node <path to that clone>/bin/selfwind.ts` in any other repo.

- `selfwind daemon` keeps the line moving on this PC: start it once in a terminal and leave it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, as a process of its own. It looks when it starts, every five minutes, and at once when `selfwind add`, `selfwind answer`, `selfwind start` or `selfwind repos add` tells it. A repo whose root is on another branch than the one it ships to is skipped, and the daemon says so. It prints what it does and keeps it in `~/.selfwind/daemon.log`. Ctrl+C stops it cleanly: the running build ends with it, and the next start goes on from where the plan stood. Only one daemon runs at a time. `selfwind daemon --once` does one round and stops.
- `selfwind repos` lists the repos the daemon looks at, each with the branch it ships to. `selfwind repos add [<path>...]` puts a repo on the list with the branch that is checked out in it at that moment, and `selfwind repos remove [<path>...]` takes one off. Without a path both mean the repo you are in. The list is kept per user, in `~/.selfwind/repos.json`.
- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.
- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.
- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It gets the intent right and waits for your yes, checks the size, splits an idea that is too big, and writes one small plan. It starts on the model and effort of `plan` in `selfwind.config.json`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session's first message and starts nothing.
- `selfwind add <plan file>` puts a checked plan in the queue: it copies the file to `plans/` and commits it. A plan that the check rejects, or whose number is taken, is refused.
- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.
- `selfwind status` lists the plans of the repo you are in by their four states. `selfwind status --all` shows every repo on the daemon's list in one place: whether a daemon runs, what is being built right now, and per repo the plans that are not shipped, with every open question, its recommendation and the command that answers it.
- `selfwind check <plan>` validates a plan file.
- `selfwind run [<plan>]` carries a plan through its checkpoints. With no plan it runs each plan in `plans/`. A plan with an open question is left alone, and a run that parks writes its question down.
- `selfwind demo [--adapter fake] [--keep] [--ship]` runs the loop on a throwaway repo and prints the ledger summary. `--adapter fake` runs it without a real session; `--keep` keeps the repo; `--ship` also ships the plan to a local bare remote.
- `selfwind ship <plan> [--approve <gate>]` merges a done plan into main, runs the suite on main, and releases. It needs a `suite` command in `selfwind.config.json`. After a finished ship it removes the plan's worktree and its branch. A ship that was cut off after its merge finishes on the next call: main is checked and the release runs then, so a release command must be safe to run twice.
- `selfwind heal` runs the suite on main and reverts the last ship if main is red.
- `selfwind prove <plan> [checkpoint]` decides a plan's criteria. For each one it runs the test, applies a pinned one-line change that must make the test fail, and puts the file back.
- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.
- `selfwind env` prints the names of the variables a session would get, never a value. `selfwind scan` scans the working diff and the untracked files for secret shapes. `selfwind version` prints the version from `package.json`. `selfwind` with no arguments prints each command's summary.
- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.
- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.
- `selfwind brief <plan> <task>` prints the builder brief of a task.
- The three role skills in `skills/` (`lead`, `builder`, `reviewer`) are the instructions each role starts from. The plan skill (`plan`) is what a plan session with a human follows.
- Before a build starts, one fresh session with read-only tools reads the new plan once, with the files its tasks own in its prompt: does every rule of a task have a test, can every test, pin and `use` command work, and does the plan agree with the code. When it fails the plan, a lead rewrites the plan once and the build starts: nobody reads the rewrite. The reasons stand in `.selfwind/ledger.jsonl`, and the proof and the review of each checkpoint stay the gates. Its skill is `skills/plan-reviewer`.

## Seats

A seat is a name, a harness and a config directory that you logged into once. Selfwind spreads sessions over the seats, so one seat at its limit does not stop the line.

A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.

To add a seat, run `selfwind seats add <name>` and then the login command it prints, for example `CLAUDE_CONFIG_DIR='<dir>' claude auth login` (on Windows, `$env:CLAUDE_CONFIG_DIR = '<dir>'; claude auth login`). Selfwind never reads or stores a login: it only points the harness at the directory.

Check your own plan's terms first, before you run several seats, and keep what Anthropic told you.
```

The block is the text of the file. From its line 5 on it is text that stands in `README.md` today, and this plan changes no word of it and no code. The rules of this task are about where that text stands and which tests read it, and they stand below.

**`test/commands-doc.test.ts`** is new and is exactly the code below. Its list `DOC` holds the 35 lines of `docs/commands.md` once more, each as a text between single quotes. Copy the block; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const text = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BIN = fileURLToPath(new URL('../bin/selfwind.ts', import.meta.url));

// The whole file, line for line. The last entry is the empty text after the last line break.
const DOC = [
  '# Commands',
  '',
  'Every command of Selfwind and what it does. Here `selfwind` stands for `node bin/selfwind.ts` in a clone of this repo, and for `node <path to that clone>/bin/selfwind.ts` in any other repo.',
  '',
  '- `selfwind daemon` keeps the line moving on this PC: start it once in a terminal and leave it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, as a process of its own. It looks when it starts, every five minutes, and at once when `selfwind add`, `selfwind answer`, `selfwind start` or `selfwind repos add` tells it. A repo whose root is on another branch than the one it ships to is skipped, and the daemon says so. It prints what it does and keeps it in `~/.selfwind/daemon.log`. Ctrl+C stops it cleanly: the running build ends with it, and the next start goes on from where the plan stood. Only one daemon runs at a time. `selfwind daemon --once` does one round and stops.',
  '- `selfwind repos` lists the repos the daemon looks at, each with the branch it ships to. `selfwind repos add [<path>...]` puts a repo on the list with the branch that is checked out in it at that moment, and `selfwind repos remove [<path>...]` takes one off. Without a path both mean the repo you are in. The list is kept per user, in `~/.selfwind/repos.json`.',
  '- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.',
  '- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.',
  '- `selfwind plan "<idea>" [--print]` opens a plan session for an idea: an ordinary session of your harness that follows the plan skill. It gets the intent right and waits for your yes, checks the size, splits an idea that is too big, and writes one small plan. It starts on the model and effort of `plan` in `selfwind.config.json`, `claude-fable-5-2` at `xhigh` by default. `--print` prints the session\'s first message and starts nothing.',
  '- `selfwind add <plan file>` puts a checked plan in the queue: it copies the file to `plans/` and commits it. A plan that the check rejects, or whose number is taken, is refused.',
  '- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.',
  '- `selfwind status` lists the plans of the repo you are in by their four states. `selfwind status --all` shows every repo on the daemon\'s list in one place: whether a daemon runs, what is being built right now, and per repo the plans that are not shipped, with every open question, its recommendation and the command that answers it.',
  '- `selfwind check <plan>` validates a plan file.',
  '- `selfwind run [<plan>]` carries a plan through its checkpoints. With no plan it runs each plan in `plans/`. A plan with an open question is left alone, and a run that parks writes its question down.',
  '- `selfwind demo [--adapter fake] [--keep] [--ship]` runs the loop on a throwaway repo and prints the ledger summary. `--adapter fake` runs it without a real session; `--keep` keeps the repo; `--ship` also ships the plan to a local bare remote.',
  '- `selfwind ship <plan> [--approve <gate>]` merges a done plan into main, runs the suite on main, and releases. It needs a `suite` command in `selfwind.config.json`. After a finished ship it removes the plan\'s worktree and its branch. A ship that was cut off after its merge finishes on the next call: main is checked and the release runs then, so a release command must be safe to run twice.',
  '- `selfwind heal` runs the suite on main and reverts the last ship if main is red.',
  '- `selfwind prove <plan> [checkpoint]` decides a plan\'s criteria. For each one it runs the test, applies a pinned one-line change that must make the test fail, and puts the file back.',
  '- `selfwind pins <plan> <task> <pins file>` tries the pins of one task in the directory you are in. For each criterion of the task it runs the test, applies the one-line change of its pin, sees the test fail and puts the file back, and it prints one line per pin: `PASS`, or `FAIL` with the step that went wrong. A builder runs it once for all its pins instead of trying each one by hand. It changes nothing in the plan.',
  '- `selfwind env` prints the names of the variables a session would get, never a value. `selfwind scan` scans the working diff and the untracked files for secret shapes. `selfwind version` prints the version from `package.json`. `selfwind` with no arguments prints each command\'s summary.',
  '- `selfwind seats` lists the seats and how full each login is, as the harness last said it: the share of its five-hour window and of its weekly window that is used, when each resets, and how old that reading is. `selfwind seats --fresh` asks each login first, with one short session per seat. A seat with no reading yet shows the tokens Selfwind itself used on it in this repo in the last five hours. `selfwind seats add <name>` adds one.',
  '- `selfwind session --role <lead|builder|reviewer> --prompt <text>` runs one session on the free seat whose login has the most room, and logs it to `.selfwind/ledger.jsonl`.',
  '- `selfwind brief <plan> <task>` prints the builder brief of a task.',
  '- The three role skills in `skills/` (`lead`, `builder`, `reviewer`) are the instructions each role starts from. The plan skill (`plan`) is what a plan session with a human follows.',
  '- Before a build starts, one fresh session with read-only tools reads the new plan once, with the files its tasks own in its prompt: does every rule of a task have a test, can every test, pin and `use` command work, and does the plan agree with the code. When it fails the plan, a lead rewrites the plan once and the build starts: nobody reads the rewrite. The reasons stand in `.selfwind/ledger.jsonl`, and the proof and the review of each checkpoint stay the gates. Its skill is `skills/plan-reviewer`.',
  '',
  '## Seats',
  '',
  'A seat is a name, a harness and a config directory that you logged into once. Selfwind spreads sessions over the seats, so one seat at its limit does not stop the line.',
  '',
  'A session goes to the free seat whose login has the most room. Each build session writes into its line of `.selfwind/ledger.jsonl` how full its login was, as the harness said it: the share that is used of the five-hour window and of the week. The fuller of the two counts, and a window whose reset has passed counts as empty. A seat with no such line in this repo counts as empty too. With the same room, the seat on which Selfwind used the fewest tokens in the last five hours goes first.',
  '',
  'To add a seat, run `selfwind seats add <name>` and then the login command it prints, for example `CLAUDE_CONFIG_DIR=\'<dir>\' claude auth login` (on Windows, `$env:CLAUDE_CONFIG_DIR = \'<dir>\'; claude auth login`). Selfwind never reads or stores a login: it only points the harness at the directory.',
  '',
  'Check your own plan\'s terms first, before you run several seats, and keep what Anthropic told you.',
  '',
];

test('commands doc: the file is its title, what selfwind stands for, the list about the commands and the section Seats', () => {
  assert.deepEqual(text.split('\n'), DOC);
});

test('commands all: every command that selfwind lists is named in the file', () => {
  const r = spawnSync(process.execPath, [BIN], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 2);
  const names = r.stderr.split('\n').map((line) => /^ {2}([a-z]+)/.exec(line)).filter((m) => m !== null).map((m) => m[1]);
  assert.ok(names.includes('daemon'));
  for (const name of names) {
    assert.ok(text.includes(`\`selfwind ${name}\``) || text.includes(`\`selfwind ${name} `), name);
  }
});
```

**`test/readme.test.ts`**: one change. The line of the first block becomes the line of the second block. It is the first of the three lines of one statement: the two lines after it, which start with `.replace(` and `.split(`, stay as they are.

```ts
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
```

```ts
const readme = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8')
```

**`test/readme-seats.test.ts`**: one change. The line of the first block becomes the line of the second block.

```ts
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');
```

```ts
const readme = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');
```

**`test/plan-cmd.test.ts`**: one change. The line of the first block becomes the line of the second block. It stands in the test `readme: the plan and add commands and the plan skill are named`, with four spaces before it: keep them.

```ts
    const lines = readFileSync(join(SELFWIND, 'README.md'), 'utf8').split('\n');
```

```ts
    const lines = readFileSync(join(SELFWIND, 'docs', 'commands.md'), 'utf8').split('\n');
```

What the files are, rule by rule. The test that holds a rule stands behind it in brackets, with its file.

- `docs/commands.md` is the text of its block above, line for line, and ends with one line break. (`commands doc`, in `test/commands-doc.test.ts`)
- `selfwind` with no arguments exits with code 2 and lists its commands, and `daemon` is one of them. `docs/commands.md` names each command of that list as `selfwind <name>` at the start of a code span, with the end of the span or a space directly after the name. (`commands all`, in `test/commands-doc.test.ts`)
- The tests of `test/readme.test.ts` read `docs/commands.md`: the line about the daemon stands there as the test holds it. (`readme daemon line`, in `test/readme.test.ts`)
- The tests of `test/readme-seats.test.ts` read `docs/commands.md`: the section Seats stands there as the test holds it. (`readme room`, in `test/readme-seats.test.ts`)
- The README test of `test/plan-cmd.test.ts` reads `docs/commands.md`: the lines about `selfwind plan` and `selfwind add` and the sentence about the plan skill stand there as the test holds them. (`readme: the plan and add commands`, in `test/plan-cmd.test.ts`)

The pins change these lines of `docs/commands.md`. Each pin was tried as it is written here and makes its test fail: hand it in as it stands. Each find text stands in the file exactly once.

- `commands-doc`: Give the file another title. The pin that was tried: find `# Commands`, replace `# All commands`. It changes line 1.
- `commands-all`: Call the heal command by another name in its line. The pin that was tried: find ``- `selfwind heal` runs``, replace ``- `selfwind mend` runs``. It changes the line that starts with ``- `selfwind heal` ``.
- `commands-lines`: Let the line about the daemon allow a second daemon. The pin that was tried: find `Only one daemon runs at a time.`, replace `Two daemons can run at a time.`. It changes the line that starts with ``- `selfwind daemon` ``.
- `commands-seats`: Let the emptier of the two windows count. The pin that was tried: find `The fuller of the two counts, and a window whose reset has passed counts as empty.`, replace `The emptier of the two counts, and a window whose reset has passed counts as empty.`. It changes the line that starts with `A session goes to the free seat`.
- `commands-plan-line`: Say that the plan skill is for a builder. The pin that was tried: find `is what a plan session with a human follows.`, replace `is what a builder follows.`. It changes the line that starts with `- The three role skills`.

### t3

The answer to why the daemon skips a repo gets a file of its own. Two new files. Your test file is `test/faq.test.ts`: run `timeout 300 node --test test/faq.test.ts` before you reply. It has two tests and takes less than a second.

**`docs/faq.md`** is new and is exactly the text below: 15 lines. Copy it; change no line.

```markdown
# FAQ

## Why does the daemon skip my repo?

Because the repo's folder is not on the branch the repo ships to.

Each repo is on the daemon's list with one branch: the one that was checked out when you ran `selfwind repos add`. `selfwind repos` shows it. Before it starts anything for a repo, the daemon looks at which branch is checked out in that repo's folder. If that is another branch, or no branch at all (a detached HEAD), it starts nothing there: no plan is built, merged or released. The other repos on the list go on.

Selfwind starts a plan's branch from whatever is checked out in the folder and merges the finished plan back into it. On another branch your plans would be built on the wrong code and land in the wrong place, so the daemon waits instead.

- See it: the daemon prints `skipped <path>: on <branch>, ships to <branch>` once, in its terminal and in `~/.selfwind/daemon.log`. `selfwind status --all` shows `on <branch>, ships to <branch>: the daemon skips this repo` under that repo.
- Fix it: check the branch out again, for example `git switch main`. The daemon picks the repo up on its next look, within five minutes.
- Ship to another branch from now on: check that branch out, then run `selfwind repos remove` and `selfwind repos add` in the repo.

Only the daemon checks this. `selfwind queue` typed by hand builds on the branch that is checked out.
```

The block is the text of the file. It describes the daemon as its code is today, and this plan changes no code. What the text says about the code, each with the file that shows it and the test that fails when it breaks:

- The daemon skips a repo that is on another branch than the one on its list, or on no branch: the round in `src/daemon.ts`. Tests: `branch guard: a repo on another branch is skipped and its queue does not run` and `no branch: a repo without a branch is skipped`, in `test/daemon.test.ts`.
- It says `skipped <path>: on <branch>, ships to <branch>` once: `note` in `src/daemon.ts`. Test: `skip once: the same skip is logged one time over several rounds, and again after the repo ran in between`, in `test/daemon.test.ts`.
- A detached HEAD counts as no branch: `branchOf` in `src/cmd/daemon.ts`. Test: `branch of: the branch of a repo, and null where there is none`, in `test/daemon-cmd.test.ts`. The log file is `~/.selfwind/daemon.log`: `src/cmd/daemon.ts`. Test: `log file: the log lives in .selfwind/daemon.log of the home`, in `test/daemon-cmd.test.ts`.
- `selfwind status --all` prints `on <branch>, ships to <branch>: the daemon skips this repo`: `src/overview.ts`. Test: `lines skip: a repo on another branch says that the daemon skips it, and still shows its plans`, in `test/overview.test.ts`.
- `selfwind repos add` records the branch that is checked out, and `selfwind repos` shows it: `src/cmd/repos.ts`. Test: `the repos command adds the repo you are in with its branch`, in `test/repos.test.ts`.
- After a round in which it found nothing to carry, the daemon waits `ROUND_MS`, which is 300,000 ms: `src/daemon.ts`. Test for the wait: `wait: after a round with nothing to carry the next round comes after roundMs`, in `test/daemon.test.ts`. Test for the number: `faq five minutes`, the second test of this task.
- A queue typed by hand reads no list of repos: `src/cmd/queue.ts` does not import `src/repos.ts`. Test: `in order: two ready plans ship one after the other`, in `test/queue.test.ts`, which ships two plans in a repo that is on no list.

The two rules of this task about the text itself stand further below, each with its test.

**`test/faq.test.ts`** is new and is exactly the code below. It imports `ROUND_MS` from `src/daemon.ts`, which exports it today. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUND_MS } from '../src/daemon.ts';

const text = readFileSync(new URL('../docs/faq.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The whole file, line for line. The last entry is the empty text after the last line break.
const FAQ = [
  '# FAQ',
  '',
  '## Why does the daemon skip my repo?',
  '',
  'Because the repo\'s folder is not on the branch the repo ships to.',
  '',
  'Each repo is on the daemon\'s list with one branch: the one that was checked out when you ran `selfwind repos add`. `selfwind repos` shows it. Before it starts anything for a repo, the daemon looks at which branch is checked out in that repo\'s folder. If that is another branch, or no branch at all (a detached HEAD), it starts nothing there: no plan is built, merged or released. The other repos on the list go on.',
  '',
  'Selfwind starts a plan\'s branch from whatever is checked out in the folder and merges the finished plan back into it. On another branch your plans would be built on the wrong code and land in the wrong place, so the daemon waits instead.',
  '',
  '- See it: the daemon prints `skipped <path>: on <branch>, ships to <branch>` once, in its terminal and in `~/.selfwind/daemon.log`. `selfwind status --all` shows `on <branch>, ships to <branch>: the daemon skips this repo` under that repo.',
  '- Fix it: check the branch out again, for example `git switch main`. The daemon picks the repo up on its next look, within five minutes.',
  '- Ship to another branch from now on: check that branch out, then run `selfwind repos remove` and `selfwind repos add` in the repo.',
  '',
  'Only the daemon checks this. `selfwind queue` typed by hand builds on the branch that is checked out.',
  '',
];

test('faq skipped: the FAQ says why the daemon skips a repo, how you see it and how you fix it', () => {
  assert.deepEqual(text.split('\n'), FAQ);
});

test('faq five minutes: the wait of the daemon after a round with nothing to carry is the five minutes the FAQ names', () => {
  assert.equal(ROUND_MS, 5 * 60 * 1000);
  assert.equal(text.split('within five minutes').length, 2);
});
```

What the file is, rule by rule. The test that holds a rule stands behind it in brackets; both are in `test/faq.test.ts`.

- `docs/faq.md` is the text of the block above, line for line, and ends with one line break. (`faq skipped`)
- The file says once that the daemon picks a repo up `within five minutes`, and `ROUND_MS`, the wait of the daemon after a round in which it found nothing to carry, is five minutes in milliseconds. (`faq five minutes`)

The pin changes this line of `docs/faq.md`. The block shows the line as this plan writes it. The pin was tried as it is written here and makes its test fail: hand it in as it stands.

- `faq-skipped`: Say that the daemon looks again within five hours. The pin that was tried: find `within five minutes`, replace `within five hours`.

```markdown
- Fix it: check the branch out again, for example `git switch main`. The daemon picks the repo up on its next look, within five minutes.
```

## Checkpoints

```json
[
  {"id":"c1","title":"A short README, with the commands and the FAQ in docs","delivers":"`README.md` is short: its top, how to try Selfwind, how to use it on a repo of your own, the eight commands you use most, where to read on, the status, the credits and the license. `docs/commands.md` explains every command and the seats, and `docs/faq.md` says why the daemon skips a repo.","use":["node","-e","const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');let ok=true;const say=(good,line)=>{ok=ok&&good;console.log((good?'ok   ':'BAD  ')+line)};for(const file of ['README.md','docs/commands.md','docs/faq.md']){if(!fs.existsSync(file)){say(false,file+' is not there');continue}const text=fs.readFileSync(file,'utf8');const names=[...text.matchAll(/\\]\\(([^)\\s]+)\\)/g),...text.matchAll(/(?:src|srcset)=\\x22([^\\x22]+)\\x22/g)].map((m)=>m[1]);for(const name of new Set(names)){if(/^[a-z]+:/.test(name))continue;say(fs.existsSync(path.join(path.dirname(file),name.split('#')[0])),file+' names '+name)}}const run=cp.spawnSync(process.execPath,['bin/selfwind.ts'],{encoding:'utf8'});const cmds=String(run.stderr).split('\\n').map((l)=>/^ {2}([a-z]+)/.exec(l)).filter(Boolean).map((m)=>m[1]);const doc=fs.existsSync('docs/commands.md')?fs.readFileSync('docs/commands.md','utf8'):'';const lost=cmds.filter((c)=>!doc.includes('`selfwind '+c+'`')&&!doc.includes('`selfwind '+c+' '));say(cmds.length>0&&lost.length===0,'selfwind lists '+cmds.length+' commands, docs/commands.md leaves out: '+(lost.join(' ')||'none'));process.exit(ok?0:1)"],"status":"open","commit":null,"evidence":null}
]
```

## How it runs

1. One checkpoint. The three tasks run side by side: no task reads what another one writes. While they are built, the work tree of t1 holds the short README with the tests of before, and the work tree of t2 holds the README of before with the tests that read `docs/commands.md`. So each builder runs the test files of its own task and no other.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree. It does what a reader of the three pages does, and it asks Selfwind itself which commands there are. First it takes every link and every picture that `README.md`, `docs/commands.md` and `docs/faq.md` name inside the repo, and looks whether that file or folder is there; a link to another site is left alone. Then it runs `node bin/selfwind.ts` with no arguments, the entry point that lists every command, and looks whether `docs/commands.md` names each command of that list. It prints one line per link and picture and one line about the commands, and exits 0 when every line is `ok`. On the code of before this plan it exits 1, because `docs/commands.md` is not there. It takes less than a second.
4. How the README reads on GitHub is seen on the page of the repo after the ship.
5. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"readme-short","task":"t1","claim":"After its top the README is the short text of this plan: try it, use it on your repo, the commands you use most, read on, status, credits and license.","test":["node","--test","--test-name-pattern","short readme","test/readme-top.test.ts"],"mutation":{"file":"README.md","intent":"Point the link to the FAQ at a file that is not there.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"commands-doc","task":"t2","claim":"docs/commands.md is its title, what selfwind stands for, the list about the commands and the section Seats, line for line.","test":["node","--test","--test-name-pattern","commands doc","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Give the file another title.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"commands-all","task":"t2","claim":"docs/commands.md names every command that selfwind lists.","test":["node","--test","--test-name-pattern","commands all","test/commands-doc.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Call the heal command by another name in its line.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"commands-lines","task":"t2","claim":"The tests of test/readme.test.ts hold the lines about the commands in docs/commands.md.","test":["node","--test","--test-name-pattern","readme daemon line","test/readme.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Let the line about the daemon allow a second daemon.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"commands-seats","task":"t2","claim":"The tests of test/readme-seats.test.ts hold the section Seats in docs/commands.md.","test":["node","--test","--test-name-pattern","readme room","test/readme-seats.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Let the emptier of the two windows count.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"commands-plan-line","task":"t2","claim":"The README test of test/plan-cmd.test.ts holds the lines about the plan session in docs/commands.md.","test":["node","--test","--test-name-pattern","readme: the plan and add commands","test/plan-cmd.test.ts"],"mutation":{"file":"docs/commands.md","intent":"Say that the plan skill is for a builder.","find":"","replace":""},"status":"failed","evidence":null},
  {"id":"faq-skipped","task":"t3","claim":"docs/faq.md says why the daemon skips a repo, how you see it and how you fix it.","test":["node","--test","--test-name-pattern","faq skipped","test/faq.test.ts"],"mutation":{"file":"docs/faq.md","intent":"Say that the daemon looks again within five hours.","find":"","replace":""},"status":"failed","evidence":null}
]
```

`find` and `replace` start empty, as the plan form asks. Each builder hands in the pins of its task in its reply, in the form its skill gives, and its task section gives each pin with the find and the replace that were tried.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every text under "Pinned lines" stand exactly once in its file, are lines 1 to 21 of `README.md` unchanged and is the rest of it the block of task t1 line for line, are the 21 lines of the list and the 9 lines of the section Seats that left `README.md` the lines that `docs/commands.md` now holds, unchanged and in the same order, are `docs/faq.md` and the two new test files the text of this plan line for line, and did `test/readme.test.ts`, `test/readme-seats.test.ts` and `test/plan-cmd.test.ts` change in one line each and `test/readme-top.test.ts` in its last test only.

Hand over: the plan file and git are the whole state. What to look at after this plan: the page of the repo on GitHub. The README is short, and its links to `docs/commands.md` and `docs/faq.md` open.

These criteria of earlier plans stop proving with this plan, because the line they change left `README.md`: `readme-start` of plan 0009, `readme-answer` of plan 0009, `readme-one-builder` of plan 0010, `readme-daemon` of plan 0011, `readme-repos` of plan 0011, `readme-signal` of plan 0012, `readme-status-all` of plan 0013, `readme-seats` of plan 0015, `readme-pins-line` of plan 0017, `readme-one-read` of plan 0018, `readme-session-room` of plan 0021, `readme-room` of plan 0021. The tests they name still hold the same lines, in `docs/commands.md`, and the criteria `commands-lines`, `commands-seats` and `commands-plan-line` of this plan prove that. One more criterion names `README.md`, `readme-plan-review` of plan 0016: it stopped proving with plan 0018, which changed its line.

Left out on purpose, with the reason:

- Another order or a grouping of the list about the commands. The lines move as they are, so the tests of earlier plans hold them unchanged.
- New names for the tests that start with `readme`. The criteria of earlier plans find them by these names.
- `docs/how-it-works.md` and a link to it. The next plan.
- More answers in the FAQ. One answer was written; others come when the questions do.
- The local branch `docs/faq-skipped-repo`, where the answer was first written. The owner removes it.
- The Status section of `AGENTS.md`. A change to the charter is the owner's pull request.

Next plans, in order. Each is planned when its turn comes:

1. `docs/how-it-works.md` with three drawings in Mermaid: the way of one plan, who does what, how a claim is proved. The README links to it.
2. A recording of the terminal under "Try it in one minute", made by a script of our own from what `selfwind demo --adapter fake` prints.
