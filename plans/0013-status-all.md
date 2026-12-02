# Plan 0013: one overview over all repos

## Goal

`selfwind status --all` shows in one place what is going on in every repo on the daemon's list: whether a daemon runs, what is being built right now, and for each repo the plans that are not shipped, with every open question, its recommendation and the command that answers it. Today the owner has to run `selfwind status` in each repo to find the questions that wait for them. `selfwind status` without `--all` stays as it is. This is the fifth of six parts.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). `bin/selfwind.ts` sets the exit code and lets the process end by itself.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for. Every child process a new test starts gets a `timeout` of at most 30 s.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test starts a real session of the harness. A new test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory. The endpoints and the repo list of that home are the test's own, because the name of an endpoint holds a hash of the home directory. `selfwind status --all` with the real home would knock on the daemon that really runs on this PC and read the owner's repos.
  - A test that plays the daemon or the builder claims `endpointName(home, 'daemon')` or `endpointName(home, 'worker')` itself and closes it in a `finally`: an endpoint that stays held keeps the test file from ending. `spawnSync` blocks the event loop of the test, so such a holder cannot answer while it runs: a test with a holder starts the command with `spawn` and waits for its `close` event. Such a test is `async`, and everything it awaits happens before its directories are removed: it does not use a helper that runs its body without awaiting it, such as `withRepo` and `withDir` of `test/status.test.ts`.
  - No test that exists today is renamed or removed.
  - A new test name does not hold a pattern of an earlier plan. In `test/status.test.ts` that is `four states`. In `test/readme.test.ts` they are `readme start line`, `readme answer line`, `readme one builder`, `readme daemon line`, `readme repos line` and `readme signal`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", or a block of code to copy, write those lines exactly so: pins will change them.
- Pinned lines, by file:
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`, `and at once when`
- What exists, read on 2026-11-30:
  - `statusOf(root)` in `src/status.ts` gives every plan of a repo as `{ id, state, note, questions }`. `state` is one of `Ready`, `Building`, `Needs answer` and `Shipped`. `note` is empty or says something about the plan, such as `no plan yet`. `questions` holds the open questions of a plan that needs an answer, each with `id`, `question` and `recommendation`, and is empty for every other state. `PlanStatus` is the type of one such record. The file is not changed.
  - `selfwind status` (`src/cmd/status.ts`) prints the plans of the repo it is started in. Per plan one line, ``${p.state.padEnd(12)} ${p.id}`` and then the note in brackets when there is one; under a plan that needs an answer, per question the two lines `  <question id>: <question>` and `    recommendation: <recommendation>`. With no plans it prints `no plans`. Any argument gives `usage: selfwind status` on standard error and exit 2. An error goes to standard error and gives 1.
  - `src/repos.ts`: `readRepos(home)` gives the repos on the list of a home, each `{ path, branch }`, and throws `cannot read <file>: ...` when the file is broken; no file is an empty list. `inspect(dir)` gives `{ root, branch }` for a repo, or `{ error }`: `not a git repository: <dir>` for a directory that is no repo or does not exist, `no branch is checked out in <root>` for a detached head. `writeRepos(list, home)` writes a list. `Repo` is the type of one record. The file of the list is `reposFile(home)`, which is `<home>/.selfwind/repos.json`: a test that wants a list that cannot be read makes that directory with `mkdirSync(..., { recursive: true })` and writes `{` to that file.
  - `src/endpoint.ts`: `endpointName(home, name)` is the name of a local endpoint of a home. `knock(path)` resolves with the holder's line, with `''` when a holder gave none within a second, and with `null` when nobody holds the endpoint. It never rejects. `claim(path, { info, onKnock })` holds an endpoint and resolves with `{ close(): Promise<void> }`.
  - Two endpoints are in use. `daemon` is held by `selfwind daemon`; its line is `pid <pid>`, and a knock on it also makes the daemon look at its repos once. `worker` is held by a running `selfwind queue`; its line is `<root> <plan id> pid <pid>`, or `<root> pid <pid>` between two plans, and a knock on it does nothing else.
- The code of t1 was run on this PC on 2026-11-30 against the code that exists: for an empty home, for a real repo with a plan that was being built, for a directory that is gone, for a repo listed with another branch, and for a made-up repo with an open question. The lines came out as the task says.
- Fixtures that exist, not exported: copy what you need.
  - A path such as `C:\r` in a test line is written `'C:\\r'` in the code of a test: in a string, `\r` alone would be a carriage return.
  - The branch that is checked out in a test repo depends on the git of the machine. Read it with `git(dir, ['symbolic-ref', '--short', 'HEAD'])`; do not write `main` or `master` into a test.
  - `test/status.test.ts`: `git(dir, args)`, `makeRepo()` gives a git repo with a first commit, `writePlans(dir, files)` writes files into its `plans` directory, `planText(done, commit)` gives the text of a small plan, `questionsText(answered)` the text of a questions file with one question `q1` (`Which one?`, recommendation `A`), and `fourPlans(dir)` makes four plans, one in each state: `p-asked`, `p-building`, `p-ready` and `p-shipped`. `withRepo(fn)` and `withDir(fn)` run a body that is not `async`.
  - `test/queue.test.ts`: `cliEnv(home)` is the environment with `HOME` and `USERPROFILE` set to a home, and `spawnCli(args, cwd, home)` starts the real entry point with `spawn` and gives `{ child, done }`, where `done` resolves with `{ code, stdout, stderr }`.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The overview: gather and lines","owns":["src/overview.ts","test/overview.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"status --all","owns":["src/cmd/status.ts","test/status.test.ts"],"waits":["t1"],"why":"It calls gather and overviewLines, which t1 writes in src/overview.ts."},
  {"id":"t3","checkpoint":"c1","title":"README: the status line","owns":["README.md","test/readme.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/overview.ts`, new. The file is exactly the code below. Copy it; change no line.

```ts
// The overview over every repo on the list: who runs, what is building, what is open.
import os from 'node:os';
import { endpointName, knock } from './endpoint.ts';
import { inspect, readRepos } from './repos.ts';
import type { Repo } from './repos.ts';
import { statusOf } from './status.ts';
import type { PlanStatus } from './status.ts';

export interface RepoView { repo: Repo; branch: string | null; error: string | null; plans: PlanStatus[] }
export interface Overview { daemon: string | null; builder: string | null; repos: RepoView[] }

// What one repo shows: the branch that is checked out there and its plans that are not shipped.
export function viewRepo(repo: Repo): RepoView {
  const seen = inspect(repo.path);
  if ('error' in seen) return { repo, branch: null, error: seen.error, plans: [] };
  try {
    return { repo, branch: seen.branch, error: null, plans: statusOf(repo.path).filter((p) => p.state !== 'Shipped') };
  } catch (e) {
    return { repo, branch: seen.branch, error: (e as Error).message, plans: [] };
  }
}

// Asks the daemon and the builder of a home who they are, and reads every repo on its list.
export async function gather(home: string = os.homedir()): Promise<Overview> {
  const repos = readRepos(home);
  const daemon = await knock(endpointName(home, 'daemon'));
  const builder = await knock(endpointName(home, 'worker'));
  return { daemon, builder, repos: repos.map(viewRepo) };
}

// One of the two top lines: nobody, somebody without a line, or somebody with their line.
function who(line: string | null, none: string, some: string): string {
  if (line === null) return none;
  return line === '' ? some : `${some}, ${line}`;
}

// The lines of the overview, top to bottom.
export function overviewLines(o: Overview): string[] {
  const lines = [
    `daemon: ${who(o.daemon, 'not running', 'running')}`,
    `builder: ${who(o.builder, 'idle', 'building')}`,
  ];
  if (o.repos.length === 0) lines.push('', 'no repos on the list: add one with selfwind repos add');
  for (const v of o.repos) {
    lines.push('', `${v.repo.path}  ${v.repo.branch}`);
    if (v.error !== null) {
      lines.push(`  cannot read: ${v.error}`);
      continue;
    }
    if (v.branch !== v.repo.branch) lines.push(`  on ${v.branch}, ships to ${v.repo.branch}: the daemon skips this repo`);
    if (v.plans.length === 0) lines.push('  nothing open');
    for (const p of v.plans) {
      lines.push(`  ${p.state.padEnd(12)} ${p.id}${p.note === '' ? '' : ` (${p.note})`}`);
      for (const q of p.questions) {
        lines.push(`    ${q.id}: ${q.question}`);
        lines.push(`      recommendation: ${q.recommendation}`);
        lines.push(`      answer in ${v.repo.path}: selfwind answer ${p.id} ${q.id} <text> | --accept`);
      }
    }
  }
  return lines;
}
```

What the code does, rule by rule:

- `viewRepo(repo)` gives the branch that is checked out in the repo and its plans that are not `Shipped`, in the order `statusOf` gives them. A repo that `inspect` refuses, a directory that is gone or a detached head for one, has that error, no branch and no plans. A repo whose plans cannot be read has that error and no plans.
- `gather(home)` reads the list of the home first: a list that cannot be read throws, and then nothing is knocked on. Then it knocks once on the daemon's endpoint and once on the builder's, and views every repo in the order of the list.
- `overviewLines` starts with two lines. The first is `daemon: not running`, `daemon: running` for a daemon that gave no line, or `daemon: running, <its line>`. The second is `builder: idle`, `builder: building` for a builder that gave no line, or `builder: building, <its line>`.
- With no repos on the list an empty line and `no repos on the list: add one with selfwind repos add` follow.
- Per repo an empty line and then `<path>  <listed branch>`, with two spaces between. Under it, each with two spaces in front:
  - `cannot read: <error>` for a repo with an error, and nothing more for that repo;
  - `on <branch>, ships to <listed branch>: the daemon skips this repo` when another branch is checked out than the one on the list; the plans still follow;
  - `nothing open` when no plan is left;
  - per plan `<state, padded to 12> <plan id>`, with ` (<note>)` after it when the note is not empty.
- Under a plan, per open question, three lines: `    <question id>: <question>` with four spaces in front, and with six spaces `      recommendation: <recommendation>` and `      answer in <path>: selfwind answer <plan id> <question id> <text> | --accept`, where `<text>` stands as it is.

The pins change these lines:

- `overview-not-shipped`: `return { repo, branch: seen.branch, error: null, plans: statusOf(repo.path).filter((p) => p.state !== 'Shipped') };`
- `overview-builder`: `const builder = await knock(endpointName(home, 'worker'));`
- `overview-daemon-line`: ``` `daemon: ${who(o.daemon, 'not running', 'running')}`, ```
- `overview-answer-line`: ``lines.push(`      answer in ${v.repo.path}: selfwind answer ${p.id} ${q.id} <text> | --accept`);``
- `overview-skip-line`: ``if (v.branch !== v.repo.branch) lines.push(`  on ${v.branch}, ships to ${v.repo.branch}: the daemon skips this repo`);``

Tests, in the new file `test/overview.test.ts`. Each line is one test; its name starts with the words in quotes. A home is a fresh temp directory. A repo is made as `makeRepo` makes one, and its plans as `fourPlans` makes them. The tests of `overviewLines` build their `Overview` by hand, with made-up paths, and compare whole lists of lines.

- `lines top: the daemon and the builder each have three forms`: `null` gives `daemon: not running` and `builder: idle`; `''` gives `daemon: running` and `builder: building`; `pid 12` and `C:\r p1 pid 34` give `daemon: running, pid 12` and `builder: building, C:\r p1 pid 34`.
- `lines no repos: an empty list says how to add one`: the lines are the two top lines, an empty line and `no repos on the list: add one with selfwind repos add`.
- `lines repo: a repo with nothing open, and a plan with and without a note`: for a repo `C:\x` listed with `master` and on `master`, with no plans the lines after the top are `''`, `C:\x  master` and `  nothing open`; with a plan `0003-c` that is `Ready` with the note `no plan yet` and a plan `0004-d` that is `Building`, they are `''`, `C:\x  master`, `  Ready        0003-c (no plan yet)` and `  Building     0004-d`.
- `lines answer: an open question shows its words, the advice and the command with the repo`: for a plan `0002-b` that needs an answer with the question `park-c1` (`Which one?`, recommendation `A`) in the repo `C:\x`, the lines under the repo are `  Needs answer 0002-b`, `    park-c1: Which one?`, `      recommendation: A` and `      answer in C:\x: selfwind answer 0002-b park-c1 <text> | --accept`.
- `lines skip: a repo on another branch says that the daemon skips it, and still shows its plans`: for a repo listed with `release` and on `main`, the first line under the repo is `  on main, ships to release: the daemon skips this repo`, and the plan lines follow.
- `lines error: a repo that cannot be read shows the error and nothing more`: the one line under the repo is `  cannot read: <error>`.
- `lines order: the repos come in the order of the list, each after an empty line`.
- `view: a repo shows its branch and its plans that are not shipped`: for a repo with the four plans, `viewRepo` gives the branch that is checked out, no error, and the plans `p-asked`, `p-building` and `p-ready` in that order; `p-shipped` is not among them; `p-asked` has its one question.
- `view gone: a directory that does not exist has an error and no plans`: the error starts with `not a git repository: `.
- `view detached: a repo with no branch checked out has an error and no plans`: after `git checkout -q --detach`, the error starts with `no branch is checked out in `.
- `view unreadable: a repo whose plans cannot be read has that error`: in a repo where `plans` is a file, the error is not `null`, the branch is the one that is checked out, and the plans are empty.
- `gather: the daemon, the builder and the repos of a home`: the test holds both endpoints of the home, the daemon's with the line `pid 1` and a counter in `onKnock`, the builder's with the line `C:\r p1 pid 2`, and the list of the home holds two repos. `gather(home)` gives those two lines, the two repos in the order of the list, and the counter is 1.
- `gather nobody: without a daemon and without a builder both are null`.
- `gather list fails: a list that cannot be read throws and knocks on nobody`: with `{` as the file of the list and the test holding the daemon's endpoint, `gather(home)` rejects with a message that starts with `cannot read `, and the counter is 0.

### t2

`selfwind status --all` prints the overview. In `src/cmd/status.ts`:

- The summary becomes `'status [--all]: show the plans of this repo in their four states, or with --all what is open in every repo on the list'`.
- With no argument the command does what it does today, line for line.
- With exactly `--all` it prints the lines of `overviewLines(await gather())`, one per line, and gives 0. On a line of its own: `const lines = overviewLines(await gather());`
- An error that is thrown, a repo list that cannot be read for one, writes its message and a line break to standard error and gives 1, as an error does today.
- Any other argument, and `--all` together with anything else, gives `usage: selfwind status [--all]` on standard error and exit 2.

The pin of `status-all` changes the line `const lines = overviewLines(await gather());`.

Tests, added to `test/status.test.ts`. Each line is one test; its name starts with the words in quotes. The tests that exist stay as they are. A test of `--all` gives the command a home of its own, and the list of that home is written with `writeRepos(list, home)`.

- `status all: the overview of a home with one repo`: the list holds one repo with the four plans and the branch that is checked out in it. `status --all`, started in another directory, exits 0, and standard output is exactly: `daemon: not running`, `builder: idle`, an empty line, `<path>  <branch>`, `  Needs answer p-asked`, `    q1: Which one?`, `      recommendation: A`, `      answer in <path>: selfwind answer p-asked q1 <text> | --accept`, `  Building     p-building` and `  Ready        p-ready`, each with its line break.
- `status all no repos: a home with no list says how to add a repo`: standard output is exactly `daemon: not running\nbuilder: idle\n\nno repos on the list: add one with selfwind repos add\n`, and the exit code is 0.
- `status all with a daemon and a builder: both are named`: the test holds both endpoints of the home, with the lines `pid 1` and `C:\r p1 pid 2`, and starts the command with `spawn`. The first two lines of standard output are `daemon: running, pid 1` and `builder: building, C:\r p1 pid 2`.
- `status all list fails: a list that cannot be read is an error`: with `{` as the file of the list, `status --all` exits 1, standard error holds `cannot read `, and standard output is empty.
- `status usage: an argument it does not know`: `status --all x`, `status --every` and `status x --all` exit 2, and standard error holds `usage: selfwind status [--all]`.
- `status alone is as before: no home is read and nobody is knocked on`: with a home whose list file holds `{` and the test holding the daemon's endpoint of that home with a counter, `status` in a repo with the four plans, started with `spawn`, exits 0 and the counter is 0. Standard output is exactly these six lines, each with its line break: `Needs answer p-asked`, `  q1: Which one?`, `    recommendation: A`, `Building     p-building`, `Ready        p-ready` and `Shipped      p-shipped`.
- `selfwind with no arguments lists the new summary of status`: it exits 2 and standard error holds the words of the summary above, written out in the test.

### t3

`README.md`: one line changes, the one that starts with `` - `selfwind status` ``. It becomes the line of the block below, exactly as it stands there, and it stays where it is. No other line changes.

```text
- `selfwind status` lists the plans of the repo you are in by their four states. `selfwind status --all` shows every repo on the daemon's list in one place: whether a daemon runs, what is being built right now, and per repo the plans that are not shipped, with every open question, its recommendation and the command that answers it.
```

The pin of `readme-status-all` changes the words `with every open question, its recommendation and the command that answers it` in that line.

Tests, added to `test/readme.test.ts`, which exists and holds the lines of the README as the list `readme`. Each line is one test; its name starts with the words in quotes.

- `readme status line: status and status --all`: exactly one line starts with `` - `selfwind status` ``, and it equals the line of the block, which the test holds as a constant.

## Checkpoints

```json
[
  {"id":"c1","title":"One overview over all repos","delivers":"`selfwind status --all` shows whether a daemon runs, what is being built, and per repo on the list what is open, with each question and the command that answers it.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),work=path.join(dir,'work');fs.mkdirSync(home);fs.mkdirSync(work);const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'status','--all'],{cwd:work,env,encoding:'utf8',timeout:60000});const ok=r.status===0&&r.stdout==='daemon: not running\\nbuilder: idle\\n\\nno repos on the list: add one with selfwind repos add\\n';process.stdout.write(r.stdout+r.stderr);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"a65804931716aedc5fb38605fd9440a2d9eccfd6","evidence":"2026-11-30T22:47:02.177Z: 7 of 7 criteria proved. Tokens 1241013, wall clock 290 s, human touches 0. Levels: t1 haiku/low, t2 haiku/high, t3 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1 and t3 run side by side. t2 waits for t1: it calls `gather` and `overviewLines`.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command runs `selfwind status --all` through the real entry point with a home of its own that has no list. It passes when the command exits 0 and prints the two top lines and the line that says how to add a repo. On the code of before this plan the command prints its usage and exits 2.
4. `node bin/selfwind.ts queue` carries the plan and ships it.

## The proof

```json
[
  {"id":"overview-not-shipped","task":"t1","claim":"The overview of a repo holds its plans that are not shipped.","test":["node","--test","--test-name-pattern","view: a repo shows its branch and its plans","test/overview.test.ts"],"mutation":{"file":"src/overview.ts","intent":"Show the shipped plans too.","find":".filter((p) => p.state !== 'Shipped')","replace":".filter(() => true)"},"status":"passed","evidence":"2026-11-30T22:46:49.862Z test 376 ms, changed run exit 1"},
  {"id":"overview-builder","task":"t1","claim":"The overview asks the builder of the home what it is building.","test":["node","--test","--test-name-pattern","gather: the daemon, the builder and the repos","test/overview.test.ts"],"mutation":{"file":"src/overview.ts","intent":"Ask the daemon's endpoint for the builder's line.","find":"const builder = await knock(endpointName(home, 'worker'));","replace":"const builder = await knock(endpointName(home, 'daemon'));"},"status":"passed","evidence":"2026-11-30T22:46:50.671Z test 388 ms, changed run exit 1"},
  {"id":"overview-daemon-line","task":"t1","claim":"The first line says whether a daemon runs.","test":["node","--test","--test-name-pattern","lines top","test/overview.test.ts"],"mutation":{"file":"src/overview.ts","intent":"Say running when no daemon holds the endpoint.","find":"'not running', 'running')","replace":"'running', 'running')"},"status":"passed","evidence":"2026-11-30T22:46:50.922Z test 129 ms, changed run exit 1"},
  {"id":"overview-answer-line","task":"t1","claim":"An open question comes with the command that answers it and the repo to run it in.","test":["node","--test","--test-name-pattern","lines answer","test/overview.test.ts"],"mutation":{"file":"src/overview.ts","intent":"Leave the repo out of the answer line.","find":"answer in ${v.repo.path}: selfwind","replace":"answer: selfwind"},"status":"passed","evidence":"2026-11-30T22:46:51.194Z test 137 ms, changed run exit 1"},
  {"id":"overview-skip-line","task":"t1","claim":"A repo that is on another branch than the one it ships to says that the daemon skips it.","test":["node","--test","--test-name-pattern","lines skip","test/overview.test.ts"],"mutation":{"file":"src/overview.ts","intent":"Say nothing about the branch.","find":"if (v.branch !== v.repo.branch) lines.push(","replace":"if (false) lines.push("},"status":"passed","evidence":"2026-11-30T22:46:51.435Z test 119 ms, changed run exit 1"},
  {"id":"status-all","task":"t2","claim":"The status command prints the overview with --all.","test":["node","--test","--test-name-pattern","status all: the overview of a home with one repo","test/status.test.ts"],"mutation":{"file":"src/cmd/status.ts","intent":"Print an empty overview.","find":"const lines = overviewLines(await gather());","replace":"const lines: string[] = [];"},"status":"passed","evidence":"2026-11-30T22:46:52.191Z test 415 ms, changed run exit 1"},
  {"id":"readme-status-all","task":"t3","claim":"The README says what status --all shows.","test":["node","--test","--test-name-pattern","readme status line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out that each question comes with the command that answers it.","find":"with every open question, its recommendation and the command that answers it.","replace":"with every open question and its recommendation."},"status":"passed","evidence":"2026-11-30T22:46:52.415Z test 117 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, is `src/overview.ts` the code of this plan line for line, does `selfwind status` without an argument print what it printed before, does the diff of `README.md` show exactly one changed line, does any new test run `status --all` without a home of its own, and does any test leave an endpoint held or a child process behind.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- Asking the daemon whether it runs is a knock, and a knock makes the daemon look at its repos once. So `selfwind status --all` costs the daemon one look. Telling a question from a signal would need a second kind of knock, and nothing asks for it yet.
- The overview shows no shipped plans. `selfwind status` in a repo shows all four states.
- The overview reads the repos as they are on disk at that moment. It does not fetch, and it keeps nothing.
- For a repo with no branch checked out the overview shows the error and no plans: the daemon skips such a repo too.
- The builder's line is shown as the builder gives it: the root, the plan and its pid in one line.
- The overview answers no question and starts nothing. The command it prints is for the owner to run in that repo.
- No colours and no table: plain lines that also read well in a log or a chat.

Next plans, in order. Each is planned when its turn comes:

1. Selfwind builds in a folder of its own on the branch the repo ships to, so the folder the owner works in is left alone. The skip of a repo on another branch stays as a safeguard. This part needs the owner's intent first: it changes where plans are read, where `selfwind add` commits, where a plan's branch starts, where the merge lands and where a bad ship is reverted.

## Replaced

- readme-status-all, replaced by 0023-readme-short: The line about what status --all shows now stands in docs/commands.md, which commands-lines holds.
