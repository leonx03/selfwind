# Plan 0012: the signal

## Goal

A command that leaves work for the line tells the daemon at once, so the daemon starts within seconds and not at its next look, up to five minutes later. `selfwind add`, `selfwind answer` and `selfwind start` knock on the daemon's endpoint after they wrote their work down, and say who carries it on: the daemon, or `selfwind queue` when no daemon runs, or nobody yet when the daemon runs but this repo is not on its list. `selfwind repos add` knocks too, so a new repo is looked at right away. A knock is the whole signal: the daemon answers it and starts a round. No command builds anything itself. This is the fourth of six parts.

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
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for. Every child process a new test starts gets a `timeout` of at most 30 s; the helpers that exist keep the timeout they have.
  - Run your own test file while you build. The driver runs the whole suite. `test/start.test.ts` takes about 45 s as a whole: run one test with `--test-name-pattern` while you build, and the whole file once at the end.
  - No test starts a real session of the harness. A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory. The harness has no login there, and the endpoints and the repo list of that home are the test's own, because the name of an endpoint holds a hash of the home directory. From this plan on that matters for `add`, `answer`, `start` and `repos add` too: with the real home they would knock on the daemon that really runs on this PC.
  - A test that plays the daemon claims `endpointName(home, 'daemon')` itself, with an `onKnock` that counts. `spawnSync` blocks the event loop of the test, so such a holder cannot answer while it runs: a test with a holder starts the command with `spawn` and waits for its `close` event. It closes the holder in a `finally`: an endpoint that stays held keeps the test file from ending.
  - A test with a holder is an `async` test, and everything it awaits happens before its directories are removed. Some helpers that exist run their body without awaiting it and remove the directory right after: `withRepo` and `withHome` of `test/answer.test.ts` and `inRepo` of `test/add.test.ts`. A test with a holder does not use those. It makes its repo with `makeRepo` and its home with `mkdtempSync` itself, and removes both in its own `finally`, after the command ended and the holder is closed. `withDir` and `withHome` of `test/start.test.ts` await their body and may be used.
  - No test that exists today is renamed or removed.
  - A new test name does not hold a pattern of an earlier plan. In `test/answer.test.ts` those are `answer records` and `the answer command prints answered and ready`. In `test/start.test.ts`: `rejected plan`, `parks one`, `touch`, `gate answer`, `approval kept`, `approval used`, `park answer: the answer to a park question`, `park answer used` and `start records`. In `test/add.test.ts`: `add refuses: a plan the check rejects`, `add: a checked plan lands`, `add refuses: a number that is taken` and `add heals`. In `test/repos.test.ts`: `load path: a path that is not absolute`, `same repo: case counts everywhere but on Windows`, `add once: a repo that is on the list is refused`, `remove: a repo that is on the list goes`, `inspect no branch` and `the repos command adds the repo you are in`. In `test/readme.test.ts`: `readme start line`, `readme answer line`, `readme one builder`, `readme daemon line` and `readme repos line`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", write that line exactly so: a pin will change it.
- Pinned lines, by file:
  - `src/cmd/answer.ts`: `append(ledgerFile(root), {`, `writeQuestions(root, planId, r.questions);`, ``log(`answered ${planId} ${questionId}`);``
  - `src/cmd/start.ts`: `const errors = checkNewPlan(got.text);`, `if (parkedPlans(root).includes(planId)) return parkedState(root, planId, d.log);`, `const approved = given.map((a) => a.gate);`, `const spent = seen.shipped ? given.map((a) => a.id) : [];`, `if (spent.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), spent, d.now()));`, `const answered = last === undefined ? undefined : { question: last.question, answer: last.answer as string };`, `if (parks.length > 0) writeQuestions(root, planId, markUsed(readQuestions(root, planId), parks.map((q) => q.id), d.now()));`, ``writeFileSync(join(opts.root, goalFile(planId)), `${goal}\n`);``
  - `src/cmd/add.ts`: `if (errors.length > 0) return { ok: false, errors };`, ``git(root, ['commit', '-q', '-m', `selfwind: plan ${id}`, '--', rel]);``, ``const taken = names.find((n) => n.startsWith(`${number}-`));``, `rmSync(path, { force: true });`
  - `src/cmd/repos.ts`: `const added = addRepo(list, { path: seen.root, branch: seen.branch });`
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`, `Only one daemon runs at a time.`, `with the branch that is checked out in it at that moment`
- What exists, read on 2026-11-30:
  - `src/endpoint.ts`: `endpointName(home, name)` is the name of a local endpoint for a home directory. `claim(path, { info, onKnock })` resolves with a handle `{ close(): Promise<void> }`, or with `null` when another process holds the endpoint; every connection gets the line `info()` returns, and then `onKnock` is called. `knock(path)` resolves with the holder's line, with `''` when a holder gave none within a second, and with `null` when nobody holds the endpoint. It never rejects, and a process that knocked ends by itself.
  - `selfwind daemon` (`src/cmd/daemon.ts`) holds the endpoint `endpointName(os.homedir(), 'daemon')` while it runs. Its answer to a knock is `pid <pid>`, and every knock makes it start a round at once.
  - `src/repos.ts`: `readRepos(home)` gives the list of repos of a home, each `{ path, branch }`, and throws when the file is broken; no file is an empty list. `sameRepo(a, b)` is true when two paths name the same repo: case does not count on Windows.
  - `selfwind answer` (`src/cmd/answer.ts`) writes an answer down. When no question of the plan is open after it, its last line is `ready <plan id>: selfwind queue carries it on`. `selfwind start "<goal>"` (`src/cmd/start.ts`) writes a goal down and prints `plan <plan id>` and the same `ready` line. `selfwind add <plan file>` (`src/cmd/add.ts`) commits a plan and prints `added <plan id>: <n> checkpoints, <n> tasks, <n> criteria`. All three run in the root of the repo: the working directory is the root.
  - `selfwind repos add [<path>...]` (`src/cmd/repos.ts`) puts repos on the list of the home. Its function `add(paths)` collects one line `added <root>: ships to <branch>` per repo it added in `notes`, writes the list once when `notes` is not empty, prints the notes and returns 0, or 1 when a path failed. `main` runs it through `guard(body)`, which catches an error, prints its message to standard error and gives 1. Both are not `async` today.
- Fixtures that exist, not exported: copy what you need.
  - `test/queue.test.ts`: `cliEnv(home)` is the environment with `HOME` and `USERPROFILE` set to a home, and `spawnCli(args, cwd, home)` starts the real entry point with `spawn` and gives `{ child, done }`, where `done` resolves with `{ code, stdout, stderr }`. A test with a daemon needs this one, because the test itself has to answer the knock.
  - `test/answer.test.ts`: `makeRepo(files)`, `withRepo(files, body)`, `withHome(body)`, `planOne()`, `open(id)` for one open question, and `cliAt(cwd, home, args)`, which uses `spawnSync`.
  - `test/start.test.ts`: `withDir(body)` gives an empty temp directory, `withHome(body)` a home, and `cliAt(cwd, home, args)` uses `spawnSync`.
  - `test/add.test.ts`: `inRepo(files, body)`, `draft(root, rel, text)`, `planOne()`, the constant `DRAFT` (`.selfwind/drafts/0001-a.md`), and `cli(root, args)`, which uses `spawnSync` and no home of its own yet.
  - `test/repos.test.ts`: `makeRepo(branch)` gives a repo on that branch, `homeDir()` a home, `removeDir(dir)` removes one, and `cli(args, cwd, home)` uses `spawnSync`.
  - `writeRepos(list, home)` from `src/repos.ts` writes the repo list of a home.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The hand-over: knock and say who carries on","owns":["src/signal.ts","test/signal.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"answer tells the daemon","owns":["src/cmd/answer.ts","test/answer.test.ts"],"waits":["t1"],"why":"It calls handOver and readyLine, which t1 writes in src/signal.ts."},
  {"id":"t3","checkpoint":"c1","title":"start tells the daemon","owns":["src/cmd/start.ts","test/start.test.ts"],"waits":["t1"],"why":"It calls handOver and readyLine, which t1 writes in src/signal.ts."},
  {"id":"t4","checkpoint":"c1","title":"add tells the daemon","owns":["src/cmd/add.ts","test/add.test.ts"],"waits":["t1"],"why":"It calls handOver and readyLine, which t1 writes in src/signal.ts."},
  {"id":"t5","checkpoint":"c1","title":"repos add tells the daemon, and the README says so","owns":["src/cmd/repos.ts","test/repos.test.ts","README.md","test/readme.test.ts"],"waits":["t1"],"why":"It calls tellDaemon, which t1 writes in src/signal.ts."}
]
```

### t1

`src/signal.ts`, new: the one place that knocks on the daemon. The file is exactly the code below. Copy it; change no line.

```ts
// The signal to the daemon: a knock on its endpoint. The daemon answers and starts a round.
import os from 'node:os';
import { endpointName, knock } from './endpoint.ts';
import { readRepos, sameRepo } from './repos.ts';

export type HandOver = 'daemon' | 'unlisted' | 'none';

// Knocks on the daemon of a home. True when a daemon holds the endpoint.
export async function tellDaemon(home: string = os.homedir()): Promise<boolean> {
  const who = await knock(endpointName(home, 'daemon'));
  return who !== null;
}

// Tells the daemon that a repo has work, and says who carries it on.
export async function handOver(root: string, home: string = os.homedir()): Promise<HandOver> {
  if (!(await tellDaemon(home))) return 'none';
  let listed = false;
  try {
    listed = readRepos(home).some((r) => sameRepo(r.path, root));
  } catch {
    listed = false;
  }
  return listed ? 'daemon' : 'unlisted';
}

// The last line of a command that wrote work down for a plan.
export function readyLine(planId: string, how: HandOver): string {
  if (how === 'daemon') return `ready ${planId}: the daemon carries it on`;
  if (how === 'unlisted') return `ready ${planId}: a daemon runs, but this repo is not on its list: selfwind repos add`;
  return `ready ${planId}: selfwind queue carries it on`;
}
```

What the code does, rule by rule:

- `tellDaemon(home)` knocks once on the daemon's endpoint of that home. It is true when somebody holds the endpoint, also when the holder gave no line in time, and false when nobody does. The knock is the signal: the holder's `onKnock` runs.
- `handOver(root, home)` is `none` when no daemon runs. With a daemon it is `daemon` when the root is on the repo list of that home, by `sameRepo`, and `unlisted` when it is not or when the list cannot be read.
- `readyLine(planId, how)` is one of three lines: `ready <plan id>: the daemon carries it on`, `ready <plan id>: a daemon runs, but this repo is not on its list: selfwind repos add`, and `ready <plan id>: selfwind queue carries it on`.

The pins change these lines:

- `signal-knocks`: `const who = await knock(endpointName(home, 'daemon'));`
- `signal-listed`: `listed = readRepos(home).some((r) => sameRepo(r.path, root));`
- `signal-none`: `if (!(await tellDaemon(home))) return 'none';`
- `signal-line-daemon`: ``if (how === 'daemon') return `ready ${planId}: the daemon carries it on`;``

Tests, in the new file `test/signal.test.ts`. Each line is one test; its name starts with the words in quotes. A home is a fresh temp directory. "A daemon" is the test itself: it claims `endpointName(home, 'daemon')` with the info `pid 1` and an `onKnock` that counts, and closes it in a `finally`. The list of a home is written with `writeRepos(list, home)` from `../src/repos.ts`.

- `tell: with a daemon the knock arrives and the result is true`: `tellDaemon(home)` is true and the counter is 1.
- `tell nobody: without a daemon the result is false`.
- `tell a silent daemon: a holder that gives an empty line still counts`: with a holder whose info is `''`, `tellDaemon(home)` is true.
- `hand over none: without a daemon the answer is none`: also when the root is on the list.
- `hand over daemon: with a daemon and the root on the list the answer is daemon`: the counter is 1 afterwards. A root that differs from the listed path in case only is `daemon` too on Windows; the test checks that with `{ skip: process.platform !== 'win32' }` on a second test, `hand over case: the root may differ in case on Windows`.
- `hand over unlisted: with a daemon and the root not on the list the answer is unlisted`: with another repo on the list, and with no list at all.
- `hand over broken list: a list that cannot be read counts as unlisted`: with `{` as the file of the list, the answer is `unlisted` and nothing throws.
- `ready lines: the three lines`: for the plan id `p1` and each of `daemon`, `unlisted` and `none`, the line is the one given above, written out in the test.

### t2

`selfwind answer` tells the daemon when the plan can go on. In `src/cmd/answer.ts`, `main` only:

- The import of `handOver` and `readyLine` from `../signal.ts`.
- The line ``log(`ready ${planId}: selfwind queue carries it on`);`` is replaced by, on a line of its own: `log(readyLine(planId, await handOver(process.cwd())));`
- Nothing else changes. While a question of the plan is still open nothing knocks: the plan cannot go on yet.

The pin of `answer-tells` changes the line `log(readyLine(planId, await handOver(process.cwd())));`.

Tests, added to `test/answer.test.ts`. Each line is one test; its name starts with the words in quotes. The tests that exist stay as they are: their home has no daemon, and the line for that is the old one. A repo is made as `makeRepo` makes one, with the plan `p1` and its questions as in the tests that exist. A test with a daemon starts the command with `spawn`, the home as `HOME` and `USERPROFILE`, and a `timeout` of 30000 ms.

- `answer tells the daemon: after the last open question the daemon is knocked on and named`: with a daemon and the repo on the list of the home, `answer p1 q1 yes` exits 0, standard output is exactly `answered p1 q1\nready p1: the daemon carries it on\n`, and the counter is 1.
- `answer unlisted: a daemon that does not know this repo is said`: with a daemon and no list, standard output is exactly `answered p1 q1\nready p1: a daemon runs, but this repo is not on its list: selfwind repos add\n`.
- `answer still open: no knock while another question is open`: with a daemon and the questions `q1` and `q2` open, `answer p1 q1 yes` exits 0, no line of standard output starts with `ready `, and the counter is 0.

### t3

`selfwind start "<goal>"` tells the daemon. In `src/cmd/start.ts`, `main` only:

- The import of `handOver` and `readyLine` from `../signal.ts`.
- The line ``log(`ready ${plan}: selfwind queue carries it on`);`` is replaced by, on a line of its own: `log(readyLine(plan, await handOver(process.cwd())));`
- Nothing else changes.

The pin of `start-tells` changes the line `log(readyLine(plan, await handOver(process.cwd())));`.

Tests, added to `test/start.test.ts`. Each line is one test; its name starts with the words in quotes. The tests that exist stay as they are. A test with a daemon starts the command with `spawn` in an empty temp directory, with the home as `HOME` and `USERPROFILE` and a `timeout` of 30000 ms.

- `start tells the daemon: the goal is written down and the daemon is knocked on and named`: with a daemon and the directory on the list of the home (`writeRepos([{ path: <the directory>, branch: 'main' }], home)`), `start "Add a thing"` exits 0, standard output is exactly `plan 0001-add-a-thing\nready 0001-add-a-thing: the daemon carries it on\n`, the goal file is there, and the counter is 1.
- `start unlisted: a daemon that does not know this directory is said`: with a daemon and no list, the second line is `ready 0001-add-a-thing: a daemon runs, but this repo is not on its list: selfwind repos add`.

### t4

`selfwind add <plan file>` tells the daemon. In `src/cmd/add.ts`, `main` only:

- The import of `handOver` and `readyLine` from `../signal.ts`.
- After the line that prints `added <plan id>: ...`, one more line goes to standard output, written on a line of its own in the code: ``process.stdout.write(`${readyLine(r.id, await handOver(process.cwd()))}\n`);``
- A refusal and the usage print what they print today, and nothing knocks.

The pin of `add-tells` changes the line ``process.stdout.write(`${readyLine(r.id, await handOver(process.cwd()))}\n`);``.

Changes to the tests that exist in `test/add.test.ts`:

- The helper `cli(root, args)` starts the real entry point with the real home today. It gets a home of its own: one temp directory for the whole file, made at the top of the file with `mkdtempSync`, given to the child as `HOME` and `USERPROFILE`, and removed in an `after` hook. `after` is imported from `node:test` next to `test`.
- `the add command prints the added line and exits 0` compares the whole standard output. It is now two lines: the `added 0001-a: ...` line as today, and after it `ready 0001-a: selfwind queue carries it on` with its line break. The exit code stays 0.

New tests in `test/add.test.ts`. Each line is one test; its name starts with the words in quotes. A test with a daemon starts the command with `spawn`, a home of its own as `HOME` and `USERPROFILE`, and a `timeout` of 30000 ms.

- `add tells the daemon: the plan is committed and the daemon is knocked on and named`: with a daemon and the repo on the list of the home, `add .selfwind/drafts/0001-a.md` exits 0, the second line of standard output is `ready 0001-a: the daemon carries it on`, the plan is committed, and the counter is 1.
- `add unlisted: a daemon that does not know this repo is said`: with a daemon and no list, the second line is `ready 0001-a: a daemon runs, but this repo is not on its list: selfwind repos add`.
- `add refused: a refusal knocks on nobody`: with a daemon, a draft the check rejects exits 1, standard output is empty, and the counter is 0. `add` with no argument and `add a b`, with the same daemon, exit 2 with an empty standard output, and the counter is still 0.

### t5

`selfwind repos add` tells the daemon, and the README says what tells it.

In `src/cmd/repos.ts`, in the `add` form only:

- `add(paths)` becomes `async` and returns a `Promise<number>`. `guard(body)` becomes `async` too and returns `await body()` inside its `try`. An error that `add` throws now arrives as a rejected promise; with the `await`, `guard` still catches it and prints only its message, as today.
- After the notes were printed, and only when `notes` is not empty, the command knocks once and prints one more line. These three lines go into the function `add`, after its loop that prints the notes and right before its last line, `return failed ? 1 : 0;`. The function `remove` ends with the same line and is not changed:

```ts
  if (notes.length > 0) {
    const told = await tellDaemon(os.homedir());
    process.stdout.write(told ? 'the daemon looks at it now\n' : 'no daemon runs: start one with selfwind daemon\n');
  }
```

- `tellDaemon` comes from `../signal.ts` and `os` from `node:os`.
- With no repo added nothing knocks and no such line is printed. `repos` and `repos remove` knock on nobody.

The pin of `repos-add-tells` changes the line `const told = await tellDaemon(os.homedir());`.

One test that exists changes: `the repos command adds the repo you are in with its branch` takes the whole standard output of `repos add` as its one line today (`added.stdout.trimEnd()`). The output now has a second line, so the test takes the first line of the output for that check. Nothing else in it changes.

Tests, added to `test/repos.test.ts`. Each line is one test; its name starts with the words in quotes. A test with a daemon starts the command with `spawn`, the home as `HOME` and `USERPROFILE`, and a `timeout` of 30000 ms.

- `repos add tells the daemon: after a repo was added the daemon is knocked on`: with a daemon, `repos add` in a repo exits 0, the last line of standard output is `the daemon looks at it now`, and the counter is 1.
- `repos add without a daemon says how to start one`: the last line is `no daemon runs: start one with selfwind daemon`.
- `repos add that adds nothing knocks on nobody`: with a daemon, `repos add` of a directory that is no repo exits 1, the counter is 0, and no line of standard output holds `daemon`.
- `repos and repos remove knock on nobody`: with a daemon and one repo on the list, `repos` and `repos remove <its path>` leave the counter at 0.
- `repos add prints only the message of a list that cannot be read`: the test makes the directory `.selfwind` in the home and writes `{` to `reposFile(home)`, as the test that exists for a list that cannot be read does. `repos add` in a repo exits 1 and standard error is exactly one line, which starts with `cannot read `: no stack trace follows it.

`README.md`: one line changes, the one that starts with `` - `selfwind daemon` ``. In it, the sentence `It looks when it starts and every five minutes.` becomes `It looks when it starts, every five minutes, and at once when ``selfwind add``, ``selfwind answer``, ``selfwind start`` or ``selfwind repos add`` tells it.` where each doubled backtick here stands for one backtick in the file. Nothing else in the line changes, and no other line changes.

`test/readme.test.ts` holds the daemon line as a constant: give that constant the new sentence. No test in the file is renamed. Add one test:

- `readme signal: the daemon line names the four commands that tell it`: the line that starts with `` - `selfwind daemon` `` holds `and at once when` and each of `` `selfwind add` ``, `` `selfwind answer` ``, `` `selfwind start` `` and `` `selfwind repos add` ``.

The pin of `readme-signal` changes the words `and at once when` in that line of `README.md`.

## Checkpoints

```json
[
  {"id":"c1","title":"The signal","delivers":"`selfwind add`, `answer`, `start` and `repos add` knock on the daemon when they left work, and say who carries it on.","use":["node","-e","(async()=>{const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),url=require('node:url');const {claim,endpointName}=await import(url.pathToFileURL(path.resolve('src/endpoint.ts')).href);const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),work=path.join(dir,'work');fs.mkdirSync(home);fs.mkdirSync(work);let knocks=0;const held=await claim(endpointName(home,'daemon'),{info:()=>'pid 1',onKnock:()=>{knocks++;}});const env={...process.env,HOME:home,USERPROFILE:home};const child=cp.spawn(process.execPath,[path.resolve('bin/selfwind.ts'),'start','Add a thing'],{cwd:work,env,timeout:60000});let out='';child.stdout.on('data',(d)=>{out+=d;});child.stderr.on('data',(d)=>{out+=d;});const code=await new Promise((r)=>child.on('close',r));await held.close();const ok=code===0&&knocks===1&&out.includes('a daemon runs, but this repo is not on its list');process.stdout.write(out);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)})()"],"status":"done","commit":"e489a1052f59a5c3a5b61920ba96d269296d27d3","evidence":"2026-11-30T22:35:11.143Z: 9 of 9 criteria proved. Tokens 2037986, wall clock 310 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/low, t4 haiku/low, t5 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1 goes first; t2, t3, t4 and t5 wait for it and then run side by side.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command plays the daemon of a home of its own: it holds that home's daemon endpoint, runs `selfwind start "Add a thing"` through the real entry point in an empty temp directory, and passes when the command exits 0, knocked exactly once, and said that a daemon runs but does not know this repo. On the code of before this plan the command knocks on nobody.
4. `node bin/selfwind.ts queue` carries the plan and ships it.

## The proof

```json
[
  {"id":"signal-knocks","task":"t1","claim":"Telling the daemon is one knock on its endpoint, and it is true when somebody holds it.","test":["node","--test","--test-name-pattern","tell: with a daemon the knock arrives","test/signal.test.ts"],"mutation":{"file":"src/signal.ts","intent":"Knock on another endpoint than the daemon's.","find":"const who = await knock(endpointName(home, 'daemon'));","replace":"const who = await knock(endpointName(home, 'other'));"},"status":"passed","evidence":"2026-11-30T22:32:43.954Z test 127 ms, changed run exit 1"},
  {"id":"signal-none","task":"t1","claim":"Without a daemon the hand-over is none, whatever the list says.","test":["node","--test","--test-name-pattern","hand over none","test/signal.test.ts"],"mutation":{"file":"src/signal.ts","intent":"Go on to the list when no daemon runs.","find":"if (!(await tellDaemon(home))) return 'none';","replace":"if (!(await tellDaemon(home))) {}"},"status":"passed","evidence":"2026-11-30T22:32:44.192Z test 116 ms, changed run exit 1"},
  {"id":"signal-listed","task":"t1","claim":"With a daemon, a repo that is not on its list is unlisted.","test":["node","--test","--test-name-pattern","hand over unlisted","test/signal.test.ts"],"mutation":{"file":"src/signal.ts","intent":"Take every repo for listed.","find":"listed = readRepos(home).some((r) => sameRepo(r.path, root));","replace":"listed = true;"},"status":"passed","evidence":"2026-11-30T22:32:44.434Z test 120 ms, changed run exit 1"},
  {"id":"signal-line-daemon","task":"t1","claim":"The ready line names who carries the plan on.","test":["node","--test","--test-name-pattern","ready lines","test/signal.test.ts"],"mutation":{"file":"src/signal.ts","intent":"Say that the queue carries on when the daemon does.","find":"if (how === 'daemon') return `ready ${planId}: the daemon carries it on`;","replace":"if (how === 'daemon') return `ready ${planId}: selfwind queue carries it on`;"},"status":"passed","evidence":"2026-11-30T22:32:44.693Z test 113 ms, changed run exit 1"},
  {"id":"answer-tells","task":"t2","claim":"An answer that lets a plan go on knocks on the daemon and names it.","test":["node","--test","--test-name-pattern","answer tells the daemon","test/answer.test.ts"],"mutation":{"file":"src/cmd/answer.ts","intent":"Print the line of no daemon without knocking.","find":"log(readyLine(planId, await handOver(process.cwd())));","replace":"log(readyLine(planId, 'none'));"},"status":"passed","evidence":"2026-11-30T22:32:45.433Z test 370 ms, changed run exit 1"},
  {"id":"start-tells","task":"t3","claim":"A goal that was written down knocks on the daemon and names it.","test":["node","--test","--test-name-pattern","start tells the daemon","test/start.test.ts"],"mutation":{"file":"src/cmd/start.ts","intent":"Print the line of no daemon without knocking.","find":"log(readyLine(plan, await handOver(process.cwd())));","replace":"log(readyLine(plan, 'none'));"},"status":"passed","evidence":"2026-11-30T22:32:45.938Z test 256 ms, changed run exit 1"},
  {"id":"add-tells","task":"t4","claim":"A plan that was added knocks on the daemon and names it.","test":["node","--test","--test-name-pattern","add tells the daemon","test/add.test.ts"],"mutation":{"file":"src/cmd/add.ts","intent":"Print the line of no daemon without knocking.","find":"process.stdout.write(`${readyLine(r.id, await handOver(process.cwd()))}\\n`);","replace":"process.stdout.write(`${readyLine(r.id, 'none')}\\n`);"},"status":"passed","evidence":"2026-11-30T22:32:46.816Z test 444 ms, changed run exit 1"},
  {"id":"repos-add-tells","task":"t5","claim":"A repo that was added knocks on the daemon.","test":["node","--test","--test-name-pattern","repos add tells the daemon","test/repos.test.ts"],"mutation":{"file":"src/cmd/repos.ts","intent":"Knock on nobody after a repo was added.","find":"const told = await tellDaemon(os.homedir());","replace":"const told = false;"},"status":"passed","evidence":"2026-11-30T22:32:47.604Z test 406 ms, changed run exit 1"},
  {"id":"readme-signal","task":"t5","claim":"The README says which commands tell the daemon at once.","test":["node","--test","--test-name-pattern","readme signal","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out that the daemon looks at once when a command tells it.","find":"and at once when","replace":"and in five minutes when"},"status":"passed","evidence":"2026-11-30T22:32:47.828Z test 112 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, is `src/signal.ts` the code of this plan line for line, does the diff of `README.md` show exactly one changed line, does any test run a command that knocks without a home of its own, and does any test leave an endpoint held or a child process behind.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- A knock carries no words: it does not say which repo or which plan. The daemon looks at every repo on its list, which costs a fraction of a second per repo.
- A command does not wait for the daemon to start the work. It says who carries on and ends. `selfwind status` shows the plan as Building a moment later.
- A knock that comes while the daemon carries a plan is kept by the daemon: the next round starts right after the one in flight.
- `selfwind answer` knocks only when no question of the plan is open any more. An answer that leaves another question open changes nothing for the line.
- When a daemon runs but the repo is not on its list, the command says so and does not put the repo on the list itself. The list is the owner's.
- A plan that reaches the repo by `git pull`, and a knock that was sent while no daemon ran, are found by the daemon's look at its start and every five minutes.
- `selfwind queue` by hand still works when no daemon runs, and says the line is busy while one builds.

Next plans, in order. Each is planned when its turn comes:

1. One overview over all repos: `selfwind status --all`.
2. Selfwind builds in a folder of its own on the branch the repo ships to, so the folder the owner works in is left alone. The skip of a repo on another branch stays as a safeguard.

## Replaced

- readme-signal, replaced by 0023-readme-short: The line about the commands that tell the daemon at once now stands in docs/commands.md, which commands-lines holds.
