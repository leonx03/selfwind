# Plan 0011: the daemon

## Goal

One process on this PC keeps the line moving by itself. The owner starts `selfwind daemon` once in a terminal and leaves it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, each as a process of its own, so every plan runs the code that is on disk at that moment and no repo has to wait until another one is empty. It looks when it starts and every five minutes, and at once when something knocks on its endpoint. A repo is on the list with the branch it ships to; a repo whose root is on another branch is skipped, and the daemon says so. It prints what it does and keeps it in a log file. Ctrl+C stops it cleanly: the running build ends with everything under it, and the next start goes on from where the plan stood. Only one daemon runs at a time. The list is kept with `selfwind repos`. This is the third of six parts; the commands that knock come in the next one.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). `bin/selfwind.ts` finds it by its file name, sets the exit code and lets the process end by itself. A process ends by itself only when nothing keeps its event loop alive: a timer that still runs or a server that still listens keeps it alive.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for. Every child process a test starts gets a `timeout` of at most 30 s, and a test ends the children it started before it ends itself, also when an assertion fails: use `try` and `finally`.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test starts a real session of the harness. A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory. The harness has no login there, the repo list and the log of that home are the test's own, and so are its endpoints, because the name of an endpoint holds a hash of the home directory. A test that ran `selfwind daemon` or `selfwind queue` with the real home would meet the daemon or the queue that really runs on this PC.
  - No test that exists today is renamed or removed.
  - A new test name does not hold a pattern of an earlier plan. In `test/readme.test.ts` those are `readme start line`, `readme answer line` and `readme one builder`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", or a block of code to copy, write those lines exactly so: pins will change them.
- Pinned lines, by file:
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`, `exits with code 3`
- What exists, read on 2026-11-30:
  - `src/endpoint.ts` gives a named local endpoint that one process holds at a time. `endpointName(home, name)` is its name for a home directory. `claim(path, { info, onKnock })` resolves with a handle `{ close(): Promise<void> }`, or with `null` when another process holds the endpoint; while it is held, every connection gets the line `info()` returns and then `onKnock` is called. `knock(path)` resolves with the holder's line, with `''` when a holder gave none in time, and with `null` when nobody holds the endpoint. The system frees the endpoint when its holder dies. A held endpoint keeps the process alive until `close()`.
  - `selfwind queue --one` (`src/cmd/queue.ts`) carries at most one plan of the repo it is started in and ends. It prints `queue <plan id>` before it carries a plan, then the lines of the carry, and last `queue: <n> shipped, <n> parked, <n> stopped`. With nothing to carry it prints only `nothing to carry`. It exits 0 when the plan it carried is shipped or there was nothing, 1 when the plan parked or stopped or the queue itself failed (its message is on standard error then), and 3 when another queue on this PC holds the line: then standard output is empty and standard error holds one line that starts with `the line is busy`.
  - A plan that parks or stops gets an open question, and the queue does not pick a plan with an open question. So a plan is not carried again until its question is answered.
  - `git(cwd, args)` in `src/tree.ts` runs git, returns its standard output and throws an `Error` when git fails or the directory does not exist. `git rev-parse --show-toplevel` prints the root of the work tree with forward slashes, also on Windows. `git symbolic-ref --quiet --short HEAD` prints the name of the branch that is checked out and fails when none is.
  - `statusOf(root)` in `src/status.ts` gives every plan of a repo with its state. A plan whose checkpoints are all done, each with a commit that is in the history of the checked-out branch, is `Shipped`.
  - `src/seats.ts` and `src/cmd/seats.ts` keep the seats in `<home>/.selfwind/seats.json`: the file is written under another name and then renamed, so a kill cannot leave half a file. The repo list follows the same way.
  - `ship` merges a plan into the branch that is checked out in the root of its repo at that moment and pushes it. That is why the daemon skips a repo whose root is on another branch than the one it is listed with.
- Two things tried in a scratch folder on this PC on 2026-11-30, with the code this plan gives for them:
  - The loop of t2 behaved as its test lines say in six scenarios: the order of the repos, the quiet round, the next round at once, the same plan twice, busy, wake, stop, once, a list that cannot be read and a run that rejects.
  - The runner of t3 gave the lines of a child as they came, and on an abort the child and the child of that child were gone within half a second: `taskkill /pid <pid> /T /F` ends a whole process tree on Windows.
- Fixtures that exist, not exported: copy what you need.
  - `test/queue.test.ts` (read on 2026-11-30, after plan 0010 shipped). Take each helper with what it uses:
    - `git(cwd, args)` runs git and throws when it fails.
    - `makeRepo(files)` and `withRepo(files, body)` make a git repo in a temp directory with a first commit.
    - `planFor(task, done, commit)` gives the text of a small plan with one checkpoint and the one task `task`, done with that commit when `done`. It uses the helper `json(value)` and the constant `FENCE`.
    - `settings(over, ladder)` gives `{ config, files }`: a config, and the repo's config file with the same values and a suite that passes. It uses the constants `OK_SUITE` and `TWO_LEVELS` and `defaults` from `../src/config.ts`.
    - `homeDir()` makes a temp directory for a home and `removeDir(dir)` removes one. `cliEnv(home)` is the environment with `HOME` and `USERPROFILE` set to it. `spawnCli(args, cwd, home)` starts the real entry point with `spawn` and gives `{ child, done }`, where `done` resolves with `{ code, stdout, stderr }`; `runCli(args, cwd, home)` is its `done`. Both carry a `timeout` of 10000 ms: give the copy 30000 ms.
    - `shipOnBranch(root, id, task)` makes "a plan that is done on its branch": it commits `plans/<id>.md` as `planFor(task)` on the branch that is checked out, makes the branch `selfwind/<id>` on which the same file is `planFor(task, true, <the hash of that commit>)`, commits it, and checks the first branch out again. The queue ships such a plan without a session.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The repo list and its command","owns":["src/repos.ts","src/cmd/repos.ts","test/repos.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The loop of the daemon","owns":["src/daemon.ts","test/daemon.test.ts"],"waits":[],"why":""},
  {"id":"t3","checkpoint":"c1","title":"The daemon command","owns":["src/cmd/daemon.ts","test/daemon-cmd.test.ts"],"waits":["t1","t2"],"why":"It reads the list with readRepos, which t1 writes in src/repos.ts, and runs the loop startDaemon, which t2 writes in src/daemon.ts."},
  {"id":"t4","checkpoint":"c1","title":"README: the daemon and the repo list","owns":["README.md","test/readme.test.ts"],"waits":[],"why":""}
]
```

### t1

The list of repos the daemon looks at, per user, and the command that keeps it.

`src/repos.ts`, new:

```ts
export interface Repo { path: string; branch: string }

// <home>/.selfwind/repos.json
export function reposFile(home: string = os.homedir()): string;

// Checks the text of a list. null, no file, is an empty list.
export function loadRepos(text: string | null): { repos: Repo[]; errors: string[] };

// Reads the list of a home. Throws when the file does not pass loadRepos.
export function readRepos(home: string = os.homedir()): Repo[];

// Writes the list of a home, whole or not at all.
export function writeRepos(repos: Repo[], home: string = os.homedir()): void;

// True when two paths name the same repo.
export function sameRepo(a: string, b: string, platform: string = process.platform): boolean;

export function addRepo(repos: Repo[], repo: Repo): { repos: Repo[] } | { error: string };
export function removeRepo(repos: Repo[], path: string): { repos: Repo[] } | { error: string };

// What git says about a directory: the root of its work tree and the branch that is checked out there.
export function inspect(dir: string): { root: string; branch: string } | { error: string };
```

- `loadRepos`. One error or more gives no repos. The errors, with `n` counting from 1 and `o` the record:
  - a text that is not JSON: `repo list: not valid JSON`
  - JSON that is not a list: `repo list: must be a JSON array`
  - a record that is not an object: `repo #<n>: must be an object`. Nothing else is checked on that record.
  - a field other than `path` and `branch`: `repo #<n>: unknown field <name>`
  - a field that is missing: `repo #<n>: missing field <name>`. A field that is missing gets only this error: the two checks below look at a field only when the record has it.
  - for a record that has `path`, on a line of its own: ``if (typeof o.path !== 'string' || !isAbsolute(o.path)) errors.push(`repo #${n}: path must be an absolute path`);``, with `isAbsolute` from `node:path`
  - for a record that has `branch`: a `branch` that is not a string, is empty or holds white space gives `repo #<n>: branch must be a name without spaces`
  - a record with no error of its own whose path an earlier such record has, by `sameRepo`: `repo #<n>: path is on the list twice`. So only paths that are absolute path strings are compared.
- `readRepos`: no file gives `[]`. Errors throw `cannot read <file>: <the errors joined with "; ">`.
- `writeRepos`: makes the directory with its parents, writes the list as JSON with two spaces and a line break at the end to `<file>.<pid>.tmp`, and renames that to the file.
- `sameRepo`, on a line of its own: `return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;`
- `addRepo`: when a repo of the list has the same path by `sameRepo`, it is `found`, and on a line of its own: ``if (found !== undefined) return { error: `already on the list: ${found.path} ships to ${found.branch}` };``. Otherwise a new list with the repo at its end. The list that went in is not changed.
- `removeRepo`: `rest` is the list without the repos that have this path by `sameRepo`. On a line of its own: ``if (rest.length === repos.length) return { error: `not on the list: ${path}` };``. Otherwise `{ repos: rest }`. The list that went in is not changed.
- `inspect(dir)`: the root is `resolve` (from `node:path`) of the trimmed output of `git(dir, ['rev-parse', '--show-toplevel'])`. When that git call throws: `{ error: 'not a git repository: <dir>' }`. The branch is the trimmed output of `git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])`. When that call throws or gives an empty text, on a line of its own: ``return { error: `no branch is checked out in ${root}` };``

`src/cmd/repos.ts`, new:

```ts
export const summary = 'repos | repos add [<path>...] | repos remove [<path>...]: the repos the daemon looks at';

export async function main(args: string[]): Promise<number>;
```

- The home is `os.homedir()` and a path is resolved against the working directory. Without a path, `add` takes the working directory, and `remove` takes the root that `inspect` gives for the working directory, or the working directory itself when `inspect` gives an error. So both mean the repo you are in, also from a directory inside it. Inside a repo with no branch checked out `inspect` gives an error, so there `remove` without a path means the directory you are in.
- `main` runs in one `try`: an error that is thrown, by `readRepos` or by `writeRepos`, writes its message and a line break to standard error and gives 1.
- `selfwind repos` prints one line per repo of the list, `<path>  <branch>` with two spaces between, in the order of the list. An empty list prints `no repos`. Exit 0.
- `selfwind repos add [<path>...]` takes the paths one by one. `seen` is `inspect` of the path; an error of it goes to standard error as one line. Otherwise, on a line of its own: `const added = addRepo(list, { path: seen.root, branch: seen.branch });`. An error of that goes to standard error as one line; otherwise the list is the new one and standard output gets `added <root>: ships to <branch>`. So a path inside a repo puts the root of that repo on the list, and the branch is the one that is checked out at that moment, whatever its name. When at least one repo was added the list is written once, after the last path. Exit 0 when every path was added, 1 otherwise; a path that failed does not keep the others from being added.
- `selfwind repos remove [<path>...]` takes the paths one by one: `removeRepo` with the resolved path. An error goes to standard error as one line; otherwise the list is the new one and standard output gets `removed <path>`, with the path as it was given to `removeRepo`. For a path that is given it asks git nothing, so a repo whose directory is gone can be taken off. When at least one repo was removed the list is written once. Exit 0 when every path was removed, 1 otherwise.
- A list that cannot be read: the message of `readRepos` on standard error and exit 1, for all three forms, and nothing is written.
- A list that cannot be written, a home whose `.selfwind` is a file for one: the message of that error on standard error and exit 1.
- Any other first argument, and any path that starts with `--`: `usage: selfwind repos | selfwind repos add [<path>...] | selfwind repos remove [<path>...]` on standard error and exit 2.

The pins change these lines:

- `repos-path-absolute`: ``if (typeof o.path !== 'string' || !isAbsolute(o.path)) errors.push(`repo #${n}: path must be an absolute path`);``
- `repos-same`: `return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;`
- `repos-once`: ``if (found !== undefined) return { error: `already on the list: ${found.path} ships to ${found.branch}` };``
- `repos-remove`: ``if (rest.length === repos.length) return { error: `not on the list: ${path}` };``
- `repos-no-branch`: ``return { error: `no branch is checked out in ${root}` };``
- `repos-branch-recorded`: `const added = addRepo(list, { path: seen.root, branch: seen.branch });`

Tests, in the new file `test/repos.test.ts`. Each line is one test; its name starts with the words in quotes. A home is a fresh temp directory. A repo is made as `makeRepo` makes one. Two paths are compared with `sameRepo`, never with `===`, because git and Node do not always write a drive letter the same way. A test of the command runs the real entry point with that home as `HOME` and `USERPROFILE`.

- `repos file: the list lives in .selfwind/repos.json of the home`.
- `load: no file is an empty list, and a good list is read as it is`.
- `load refuses: each bad shape gives its one error and no repos`: a text that is not JSON, an object, a record that is a string, a record with a field `extra`, a record without `branch`, a record without `path`, a branch of `''`, a branch of `a b`, and the same path twice, each with the error given above and no other. A list of a good record and a second record that has the same path and a field `extra` gives only `repo #2: unknown field extra`: a record with an error of its own is not looked at for the path.
- `load path: a path that is not absolute is refused`: `{ path: 'src/x', branch: 'main' }` gives the one error `repo #1: path must be an absolute path`.
- `read and write: what is written is read back, and no temp file stays`: also in a home whose `.selfwind` directory did not exist; the text of the file is `JSON.stringify(list, null, 2)` and one line break.
- `read throws: a list that does not load throws with the file and the errors`.
- `same repo: case counts everywhere but on Windows`: `sameRepo('C:\\A', 'c:\\a', 'win32')` is true, `sameRepo('/a/B', '/a/b', 'linux')` is false, and equal paths are the same on both.
- `add once: a repo that is on the list is refused, and a new one comes last`: the refusal is `already on the list: <path> ships to <branch>`, with the path and the branch of the one that is there, also when the new one names another branch; the list that went in is unchanged.
- `remove: a repo that is on the list goes, and one that is not is an error`: the error is `not on the list: <path>`; the list that went in is unchanged.
- `inspect: the root and the branch of a repo, also from a directory inside it`: for a repo on a branch `trunk`, `inspect` of the root and of a sub-directory both give that root and `trunk`.
- `inspect no branch: a detached head is refused`: after `git checkout -q --detach` the error is `no branch is checked out in <root>`.
- `inspect no repo: a directory that is no repo, or that does not exist, is refused`: the error is `not a git repository: <dir>`.
- `the repos command adds the repo you are in with its branch`: in a repo on a branch `trunk`, `repos add` exits 0 and prints one line that starts with `added ` and ends with `: ships to trunk`; what stands between is the same repo as the root, by `sameRepo`. `repos` then prints one line that ends with two spaces and `trunk`. From a directory inside a second repo, `repos add` puts the root of that repo on the list, not the directory.
- `the repos command adds several paths and goes on after one that fails`: `repos add <repo a> <a directory that is no repo> <repo b>` exits 1, standard error holds `not a git repository: `, and `repos` lists `a` and `b` in that order.
- `the repos command refuses a repo twice`: the second `repos add` exits 1 with `already on the list: `, and the list still holds the repo once.
- `the repos command removes a repo, also when its directory is gone`: after the directory of a listed repo is removed, `repos remove <its path>` exits 0 and prints `removed <path>`; `repos` then prints `no repos`. `repos remove` of a path that is not on the list exits 1 with `not on the list: `.
- `the repos command removes the repo you are in, also from a directory inside it`: after `repos add` in a repo, `repos remove` without a path, started in a sub-directory of that repo, exits 0 and `repos` prints `no repos`. Started in a directory that is no repo and not on the list, `repos remove` exits 1 with `not on the list: `.
- `the repos command prints the error of a list that cannot be read`: with `{` as the file, `repos`, `repos add` and `repos remove` each exit 1, standard error holds `cannot read `, and the file still holds `{`.
- `the repos command prints the error of a list that cannot be written`: in a home where `.selfwind` is a file, `repos add` in a repo exits 1 and standard error is not empty.
- `the repos command exits 2 with its usage`: for `repos list`, `repos add --x` and `repos remove --x`.
- `selfwind with no arguments lists the summary of repos`: it exits 2 and standard error holds the words of the summary, written out in the test.

### t2

`src/daemon.ts`, new: the loop. It knows nothing of processes, files or git: everything it needs is handed to it, so its tests run with fakes. The file is exactly the code below. Copy it; change no line.

```ts
// The loop of the daemon: rounds over the repos on the list, one queue run per repo and round.

export interface Target { path: string; branch: string }
export interface QueueRun { code: number | null; out: string[]; err: string[] }
export interface DaemonDeps {
  repos: () => Target[];
  branchOf: (path: string) => string | null;
  runQueue: (repo: Target, signal: AbortSignal, onLine: (line: string) => void) => Promise<QueueRun>;
  log: (line: string) => void;
  roundMs?: number;
  busyMs?: number;
  once?: boolean;
}
export interface Daemon { done: Promise<void>; wake(): void; stop(): void }

export const ROUND_MS = 300000;
export const BUSY_MS = 15000;
export const BUSY = 3;
const NOTHING = 'nothing to carry';

type Next = 'again' | 'busy' | 'idle';

export function startDaemon(deps: DaemonDeps): Daemon {
  const roundMs = deps.roundMs ?? ROUND_MS;
  const busyMs = deps.busyMs ?? BUSY_MS;
  const ac = new AbortController();
  const notes = new Map<string, string>();
  const last = new Map<string, string>();
  let stopping = false;
  let woken = false;
  let endWait: (() => void) | null = null;

  // Says a thing once: again only after it changed or was cleared.
  const note = (key: string, text: string): void => {
    if (notes.get(key) === text) return;
    notes.set(key, text);
    deps.log(text);
  };

  const wait = (ms: number): Promise<void> => new Promise((resolve) => {
    const end = (): void => { clearTimeout(timer); endWait = null; resolve(); };
    const timer = setTimeout(end, ms);
    endWait = end;
  });

  const round = async (): Promise<Next> => {
    let list: Target[];
    try {
      list = deps.repos();
    } catch (e) {
      note('list', `cannot read the repo list: ${(e as Error).message}`);
      return 'idle';
    }
    if (list.length === 0) {
      note('list', 'no repos on the list: add one with selfwind repos add');
      return 'idle';
    }
    notes.delete('list');
    let progress = false;
    for (const repo of list) {
      if (stopping) break;
      const branch = deps.branchOf(repo.path);
      if (branch === null) {
        note(repo.path, `skipped ${repo.path}: no branch is checked out there, or it is no repo`);
        continue;
      }
      if (branch !== repo.branch) {
        note(repo.path, `skipped ${repo.path}: on ${branch}, ships to ${repo.branch}`);
        continue;
      }
      const say = (line: string): void => { if (line !== NOTHING) deps.log(`${repo.path}: ${line}`); };
      let run: QueueRun;
      try {
        run = await deps.runQueue(repo, ac.signal, say);
      } catch (e) {
        note(repo.path, `skipped ${repo.path}: ${(e as Error).message}`);
        continue;
      }
      if (run.code === BUSY) {
        note('line', `${repo.path}: ${run.err[0] ?? 'the line is busy'}`);
        return 'busy';
      }
      notes.delete(repo.path);
      notes.delete('line');
      for (const line of run.err) deps.log(`${repo.path}: ${line}`);
      const first = run.out.find((l) => l.startsWith('queue '));
      const carried = first === undefined ? undefined : first.slice('queue '.length);
      if (carried !== undefined && carried !== last.get(repo.path)) progress = true;
      if (carried !== undefined) last.set(repo.path, carried);
    }
    return progress ? 'again' : 'idle';
  };

  const loop = async (): Promise<void> => {
    let next: Next = 'again';
    while (!stopping) {
      if (next !== 'again' && !woken) await wait(next === 'busy' ? busyMs : roundMs);
      if (stopping) break;
      woken = false;
      next = await round();
      if (deps.once) break;
    }
  };

  return {
    done: loop(),
    wake: (): void => { woken = true; endWait?.(); },
    stop: (): void => { stopping = true; ac.abort(); endWait?.(); },
  };
}
```

What the code does, rule by rule. The tests below prove each one:

- The first round starts at once. A round takes the repos in the order of the list, read anew for every round, and runs the queue once per repo.
- A repo whose root is on another branch than the one it is listed with is skipped: its queue does not run, and the daemon says `skipped <path>: on <branch>, ships to <listed branch>`. A repo with no branch checked out, or that is no repo, is skipped with `skipped <path>: no branch is checked out there, or it is no repo`. A queue run that rejects skips its repo with `skipped <path>: <message>`. The next repo of the list still gets its turn.
- A skip is said once. It is said again only after its words changed, or after that repo's queue ran in between.
- Each line of a run's standard output is logged as it comes, as `<path>: <line>`, except the line `nothing to carry`. The lines of its standard error are logged the same way when the run has ended. So a queue run that carried nothing and wrote nothing to standard error adds no line to the log.
- A run that exits 3 ends the round: the line is held by somebody else, and no other repo is visited. The daemon says so once, as `<path>: <the first line of standard error>`, or `<path>: the line is busy` when there is none, and looks again after `busyMs`.
- The plan a run carried is the rest of its first output line that starts with `queue ` and a space after the word. A round in which some repo carried another plan than the last one it carried is followed by the next round at once. Otherwise the daemon waits `roundMs`. So a repo that carries the same plan again and again costs one run per wait, not a run without end.
- `wake()` ends a wait at once. A wake that comes while a round runs makes the next round start right after it.
- `stop()` aborts the signal that every queue run got, ends a wait at once, and no further repo is visited. `done` resolves when the round in flight has returned. A second `stop()` changes nothing.
- A list that cannot be read is said once, as `cannot read the repo list: <message>`, and the daemon keeps going: the next round reads it again. An empty list is said once, as `no repos on the list: add one with selfwind repos add`.
- With `once` the daemon does one round and `done` resolves.
- The file imports nothing. 3 is the exit code of a queue that found the line held, `BUSY` in `src/cmd/queue.ts`; the loop keeps its own copy of the number, so that the daemon loads none of the queue's code.

The pins change these lines:

- `daemon-guard`: `if (branch !== repo.branch) {`
- `daemon-quiet`: ``const say = (line: string): void => { if (line !== NOTHING) deps.log(`${repo.path}: ${line}`); };``
- `daemon-same-plan`: `if (carried !== undefined && carried !== last.get(repo.path)) progress = true;`
- `daemon-busy`: `if (run.code === BUSY) {`
- `daemon-said-once`: `if (notes.get(key) === text) return;`
- `daemon-wake`: `wake: (): void => { woken = true; endWait?.(); },`
- `daemon-stop`: `stop: (): void => { stopping = true; ac.abort(); endWait?.(); },`

Tests, in the new file `test/daemon.test.ts`. Each line is one test; its name starts with the words in quotes. The deps are fakes: `repos` returns a list the test holds, `branchOf` returns from a map the test can change, `runQueue` records the path it was called with, calls `onLine` for each output line of the run the test scripted for it and resolves with that run, and `log` collects the lines. Unless a test says otherwise, `roundMs` and `busyMs` are one hour, so nothing happens by a timer. Two repos are `A` (`C:\a`, ships to `main`) and `B` (`C:\b`, ships to `master`).

Three things keep these tests from hanging, also when a pin has changed the code. They are how every test below is written, not tests of their own:

1. The fake `runQueue` lets the timers run before it resolves: its first step is `await new Promise((r) => setImmediate(r));`. A fake that resolved at once would let a loop that never waits starve every timer of the test.
2. A test waits with a short pause (30 to 150 ms) for the loop to settle, and calls `stop()` in a `finally`.
3. A test never awaits `done` alone. It awaits `done` together with a timer of 1 s, and fails when the timer comes first.

The tests:

- `stands alone: the file imports nothing`: no line of `src/daemon.ts` starts with `import `.
- `turns: the repos are visited in the order of the list, one run each`: with nothing to carry anywhere, after the first round the calls are `A` then `B`, and nothing is logged.
- `quiet: nothing to carry is not logged, and every other output line is, with its repo`: for a run of `A` with the output `queue p`, `shipped p abc` and `queue: 1 shipped, 0 parked, 0 stopped`, the log holds those three lines, each after `C:\a: `; a run with the output `nothing to carry` logs nothing.
- `error lines: the lines of standard error are logged with their repo`: a run with code 1, the output `nothing to carry` and the error line `boom` logs exactly `C:\b: boom` for `B`.
- `next round at once: a repo that carried a plan is visited again without a wait`: `A` carries `p` in the first run and `q` in the second, then nothing; with `roundMs` of one hour `A` is run three times within the pause.
- `same plan again: a repo that carries the same plan twice in a row makes no third round`: `A` carries `p` in every run; after the pause `A` was run exactly twice.
- `branch guard: a repo on another branch is skipped and its queue does not run`: with `A` on `feature`, `runQueue` is not called for `A`, it is called for `B`, and the log holds `skipped C:\a: on feature, ships to main`.
- `no branch: a repo without a branch is skipped`: with `branchOf` giving `null` for `A` the log holds `skipped C:\a: no branch is checked out there, or it is no repo`, and `B` is run.
- `run rejects: a queue run that fails to start skips its repo and the next one runs`: with `runQueue` rejecting for `A` with `spawn ENOENT`, the log holds `skipped C:\a: spawn ENOENT` and `B` is run.
- `skip once: the same skip is logged one time over several rounds, and again after the repo ran in between`: with `roundMs` of 20 ms and `A` alone on `feature`, after 150 ms the log holds the skip one time; with the branch set to `main` the queue runs within the next 150 ms; set back to `feature`, after another 150 ms the log holds the skip a second time.
- `busy: a run that exits 3 ends the round, and the daemon looks again after busyMs`: with `busyMs` of 20 ms and `A` giving code 3 and the error line `the line is busy: x`, after 300 ms `B` was never run, `A` was run three times or more, and the log holds `C:\a: the line is busy: x` exactly one time. When `A` then gives code 0, `B` is run within the next 300 ms.
- `busy without a line: a busy run with no error line is said as the line is busy`: the log holds `C:\a: the line is busy`.
- `wait: after a round with nothing to carry the next round comes after roundMs`: with `roundMs` of 20 ms, `A` is run three times or more within 300 ms.
- `wake: a wake ends the wait at once`: after the first round, with `roundMs` of one hour, `wake()` makes a second round run within the pause.
- `wake in a round: a wake that comes during a round starts the next round right after it`: while the run of `A` hangs on a promise the test holds, `wake()` is called; when the test lets the run end, `A` is run a second time; after that run ends too, no third run comes.
- `stop: stop aborts the run in flight, visits no further repo, and done resolves`: `runQueue` for `A` resolves only when its signal aborts. After `stop()`, `done` resolves within 1 s (the test fails when it has not by then), the signal was aborted, and `B` was never run. A second `stop()` throws nothing.
- `stop in a wait: done resolves at once`: with nothing to carry and `roundMs` of one hour, `stop()` after the first round makes `done` resolve within the pause.
- `list fails: a list that cannot be read is logged one time and read again in the next round`: with `roundMs` of 20 ms and `repos` throwing `cannot read x: bad`, after 150 ms the log holds `cannot read the repo list: cannot read x: bad` exactly one time; when `repos` then returns `[A]`, `A` is run within the next 150 ms.
- `no repos: an empty list is logged one time`: with `roundMs` of 20 ms, after 150 ms the log holds `no repos on the list: add one with selfwind repos add` exactly one time.
- `once: one round and done`: with `once`, `done` resolves without `stop()`, and `A` and `B` were each run once although `A` carried a plan.

### t3

`src/cmd/daemon.ts`, new: `selfwind daemon [--once]`. It gives the loop its real parts: the list from the home, git for the branch, a child process for the queue, the terminal and a file for the log, an endpoint so that only one daemon runs, and the signals for the stop.

```ts
export const summary = 'daemon [--once]: keep the line moving in every repo on the list';

// <home>/.selfwind/daemon.log
export function logFile(home: string = os.homedir()): string;

// The branch that is checked out in the root of a repo, or null.
export function branchOf(path: string): string | null;

// The command the daemon runs in a repo: this node, the bin of this checkout, queue --one.
export const QUEUE_ONE: string[];

// Runs a command in a repo and gives its lines. When the signal aborts, the child and everything under it is ended.
export function runQueue(repo: Target, signal: AbortSignal, onLine: (line: string) => void, argv: string[] = QUEUE_ONE): Promise<QueueRun>;

export async function main(args: string[]): Promise<number>;
```

- The imports: `spawn`, `spawnSync` and the type `ChildProcess` from `node:child_process`; `appendFileSync` and `mkdirSync` from `node:fs`; `os` from `node:os`; `dirname` and `join` from `node:path`; `fileURLToPath` from `node:url`; `startDaemon` and the types `Daemon`, `QueueRun` and `Target` from `../daemon.ts`; `claim`, `endpointName`, `knock` and the type `Held` from `../endpoint.ts`; `readRepos` from `../repos.ts`; `git` from `../tree.ts`.
- `USAGE` is `'usage: selfwind daemon [--once]'`. `SELFWIND` is the checkout: two directories up from the directory of this file. `QUEUE_ONE` is `[process.execPath, join(SELFWIND, 'bin', 'selfwind.ts'), 'queue', '--one']`. `logFile(home)` is `join(home, '.selfwind', 'daemon.log')`.
- `branchOf(path)`: the trimmed output of `git(path, ['symbolic-ref', '--quiet', '--short', 'HEAD'])`. When git throws, or the text is empty, the result is `null`.

`runQueue` and its two helpers are exactly the code below. Copy it; `WIN` is `process.platform === 'win32'`:

```ts
// Ends a child and everything it started.
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

// Splits a stream into lines as they come. `rest()` gives what came after the last line break.
function lineReader(onLine: (line: string) => void): { push(chunk: string): void; rest(): string } {
  let buf = '';
  return {
    push(chunk: string): void {
      buf += chunk;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        if (line !== '') onLine(line);
      }
    },
    rest(): string { return buf.replace(/\r$/, ''); },
  };
}

export function runQueue(repo: Target, signal: AbortSignal, onLine: (line: string) => void, argv: string[] = QUEUE_ONE): Promise<QueueRun> {
  return new Promise((resolve, reject) => {
    const out: string[] = [];
    const err: string[] = [];
    const outReader = lineReader((line) => { out.push(line); onLine(line); });
    const errReader = lineReader((line) => { err.push(line); });
    let child: ChildProcess;
    try {
      child = spawn(argv[0], argv.slice(1), { cwd: repo.path, shell: false, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      reject(e as Error);
      return;
    }
    const onAbort = (): void => { killTree(child); };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => { outReader.push(d); });
    child.stderr?.on('data', (d: string) => { errReader.push(d); });
    child.on('error', (e) => {
      signal.removeEventListener('abort', onAbort);
      reject(e);
    });
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      for (const [reader, list, live] of [[outReader, out, true], [errReader, err, false]] as const) {
        const tail = reader.rest();
        if (tail !== '') { list.push(tail); if (live) onLine(tail); }
      }
      resolve({ code, out, err });
    });
  });
}
```

What `runQueue` does: it starts `argv` in the directory of the repo, with the environment of the daemon. Each line of standard output goes to `onLine` as it comes and into `out`; each line of standard error goes into `err`; empty lines are left out, and a last line without a line break counts. It resolves with the exit code when the child has closed. A child that cannot start, a directory that does not exist for one, rejects. When the signal aborts, the child and everything it started is ended, and the promise resolves with what came until then.

`main(args)` is exactly this. `running(who: string | null): number` is a function of the file: it writes one line to standard error, on a line of its own in the code, ``process.stderr.write(`the daemon is already running${who ? `: ${who}` : ''}\n`);``, and returns 1.

```ts
export async function main(args: string[]): Promise<number> {
  const once = args.length === 1 && args[0] === '--once';
  if (args.length > 0 && !once) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const home = os.homedir();
  const file = logFile(home);
  const log = (line: string): void => {
    process.stdout.write(`${line}\n`);
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  };
  const path = endpointName(home, 'daemon');
  let daemon: Daemon | null = null;
  let held: Held | null = null;
  try {
    held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });
    if (held === null) return running(await knock(path));
    log(`daemon started: pid ${process.pid}`);
    daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });
    const stop = (): void => { daemon?.stop(); };
    for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(name, stop);
    await daemon.done;
    log('daemon stopped');
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  } finally {
    await held?.close();
  }
}
```

What `main` does:

- No argument, or exactly `--once`. Anything else gives the usage on standard error and exit 2, before anything else happens.
- Only one daemon runs per home. A second one writes `the daemon is already running: <the line of the first>` to standard error, with nothing after `running` when the first gave no line, and exits 1. It writes no log line and runs no queue.
- Every line the daemon logs goes to standard output as it is, and to the log file of the home with the time in front: `<ISO time> <line>`. The directory of the log file is made when it is missing. The first line is `daemon started: pid <pid>` and the last one `daemon stopped`.
- A knock on the daemon's endpoint is answered with `pid <pid>` and wakes the loop: the next round starts at once.
- Ctrl+C, the closing of the terminal and a kill signal call `stop()` of the loop: the queue run in flight is ended with everything under it, `daemon stopped` is logged, and the exit code is 0. No test proves that a signal reaches `stop()`: on Windows a test cannot send one to a child. The two halves are proved apart, `stop()` in t2 and the ending of a process tree in `run abort`.
- With `--once` the daemon does one round and ends with 0.
- The endpoint is given back before `main` returns, whatever happened.

The pins change these lines:

- `daemon-one-at-a-time`: `if (held === null) return running(await knock(path));`
- `daemon-log-file`: ``appendFileSync(file, `${new Date().toISOString()} ${line}\n`);``
- `daemon-knock-wakes`: ``held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });``
- `daemon-abort-ends-tree`: `const onAbort = (): void => { killTree(child); };`
- `daemon-lines-live`: `const outReader = lineReader((line) => { out.push(line); onLine(line); });`
- `daemon-reads-the-list`: `daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });`

Tests, in the new file `test/daemon-cmd.test.ts`. Each line is one test; its name starts with the words in quotes. A home is a fresh temp directory; the list of that home is written with `writeRepos(list, home)`. A test of the command runs the real entry point with that home as `HOME` and `USERPROFILE` and a `timeout` of 30000 ms. `spawnSync` blocks the event loop of the test, so a holder inside the test cannot answer while it runs: a test that holds an endpoint itself, or that knocks, starts the command with `spawn`. A script is a small `.mjs` file the test writes into its temp directory. A test that holds an endpoint closes it in a `finally`, and a test that starts a daemon without `--once` ends that child in a `finally`: an endpoint that stays held, or a child that stays alive, keeps the test file from ending.

- `log file: the log lives in .selfwind/daemon.log of the home`.
- `branch of: the branch of a repo, and null where there is none`: the name of the branch for a repo on `trunk`; `null` after `git checkout -q --detach`, for a directory that is no repo, and for a directory that does not exist.
- `run lines: output lines come as they are printed, error lines apart, and the exit code comes back`: a script prints `queue a`, an empty line and the error line `warn 1`, and 300 ms later writes `shipped a`, a line break and `last without break` and exits with 4. With that script as `argv`, the result is `{ code: 4, out: ['queue a', 'shipped a', 'last without break'], err: ['warn 1'] }`: the empty line is left out. `onLine` got the three output lines in that order, and the first of them at least 150 ms before the second.
- `run in the repo: the command runs in the directory of the repo with the environment of the caller`: a script prints `process.cwd()` and the value of the variable `SELFWIND_DAEMON_TEST`, which the test set in its own environment before the call and removes afterwards. The first line names the same directory as the repo's path, compared after `realpathSync` and without regard to case, and the second is the value the test set.
- `run abort: an abort ends the child and the child of the child`: a script starts a second script as its own child, which writes its pid to a file and then waits 30 s; the first writes its own pid to another file, prints `queue a` and waits 30 s. When both files are there and `onLine` got `queue a`, the test aborts the signal: the promise resolves within 5 s with `queue a` in `out` (the test fails when it has not by then), and 300 ms later neither pid is alive (`process.kill(pid, 0)` throws for both). In its `finally` the test ends both pids when they are still alive.
- `run rejects: a directory that does not exist rejects`.
- `the daemon with no repos says so, logs it and ends`: `daemon --once` in a home with no list exits 0; standard output is three lines: one that starts with `daemon started: pid `, then `no repos on the list: add one with selfwind repos add`, then `daemon stopped`; the log file holds the same three lines, each after a time of the form `2026-11-30T21:00:00.000Z` and one space. After the command ended, a `claim` of `endpointName(home, 'daemon')` gives a handle, which the test closes: the endpoint was given back.
- `the daemon ships a plan of a repo on its list`: a repo with the config file of `settings()` holds one plan `a` that is done on its branch, and the list of the home holds that repo with the branch that is checked out in it. `daemon --once` exits 0; standard output holds the line `<path>: queue a` and a line that starts with `<path>: shipped a `, with the path as it is on the list; `statusOf` gives `a` as `Shipped`.
- `the daemon skips a repo that is on another branch`: as the test before, with the branch `other` on the list. `daemon --once` exits 0, standard output holds `skipped <path>: on <the branch that is checked out>, ships to other`, no line holds `queue a`, and the branch `selfwind/a` is still there.
- `a second daemon refuses: only one runs per home`: the test claims `endpointName(home, 'daemon')` with the info `pid 1`. `daemon --once`, started with `spawn`, ends with 1, standard error is exactly `the daemon is already running: pid 1\n`, standard output is empty and no log file exists.
- `a second daemon without a name: a first one that gives an empty line is still running`: as the test before, with the info `''`. Standard error is exactly `the daemon is already running\n` and the code is 1.
- `knock: a knock makes the daemon look at once`: `daemon` without `--once` is started with `spawn` in a home with an empty list, and the test waits for the line `no repos on the list`. It then writes a list with one repo and the branch `other`, and knocks on `endpointName(home, 'daemon')`: the answer is `pid <the pid of the child>`, and within 5 s standard output holds a line that starts with `skipped `. The test then ends the child.
- `the daemon command exits 2 with its usage`: for `daemon x`, `daemon --once x` and `daemon --twice`; standard error holds `usage: selfwind daemon [--once]`. The test holds the daemon's endpoint of the home during these calls, and the code is still 2, not 1.
- `selfwind with no arguments lists the summary of daemon`: it exits 2 and standard error holds the words `daemon [--once]: keep the line moving in every repo on the list`, written out in the test.

### t4

`README.md`: two new lines, right before the line that starts with `` - `selfwind start "<goal>"` ``. They are the two lines of the block below, in this order, each one line of the file exactly as it stands in the block. No line that exists changes.

```text
- `selfwind daemon` keeps the line moving on this PC: start it once in a terminal and leave it open. It goes through the repos on its list in turn and lets `selfwind queue --one` carry one plan per repo and turn, as a process of its own. It looks when it starts and every five minutes. A repo whose root is on another branch than the one it ships to is skipped, and the daemon says so. It prints what it does and keeps it in `~/.selfwind/daemon.log`. Ctrl+C stops it cleanly: the running build ends with it, and the next start goes on from where the plan stood. Only one daemon runs at a time. `selfwind daemon --once` does one round and stops.
- `selfwind repos` lists the repos the daemon looks at, each with the branch it ships to. `selfwind repos add [<path>...]` puts a repo on the list with the branch that is checked out in it at that moment, and `selfwind repos remove [<path>...]` takes one off. Without a path both mean the repo you are in. The list is kept per user, in `~/.selfwind/repos.json`.
```

The pin of `readme-daemon` changes the words `Only one daemon runs at a time` in the first line. The pin of `readme-repos` changes the words `with the branch that is checked out in it at that moment` in the second.

Tests, added to `test/readme.test.ts`, which exists and holds the lines of the README as the list `readme`. Each line is one test; its name starts with the words in quotes. Each test holds its whole line as a constant.

- `readme daemon line: the daemon keeps the line moving`: exactly one line starts with `` - `selfwind daemon` ``, it equals the first line of the block, and the line after it is the repos line.
- `readme repos line: the repo list and its branch`: exactly one line starts with `` - `selfwind repos` ``, it equals the second line of the block, and the line after it starts with `` - `selfwind start "<goal>"` ``.

## Checkpoints

```json
[
  {"id":"c1","title":"The daemon","delivers":"`selfwind daemon` carries what is ready in every repo on the list of `selfwind repos`, one plan per repo and turn, skips a repo on another branch, logs what it does and stops cleanly.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),work=path.join(dir,'work');fs.mkdirSync(home);fs.mkdirSync(work);const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'daemon','--once'],{cwd:work,env,encoding:'utf8',timeout:60000});const log=path.join(home,'.selfwind','daemon.log');const ok=r.status===0&&r.stdout.includes('no repos on the list')&&r.stdout.includes('daemon stopped')&&fs.existsSync(log);process.stdout.write(r.stdout+r.stderr);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"d7c425fda7f193378a7fc892c69966c63f199ea6","evidence":"2026-11-30T22:20:35.054Z: 21 of 21 criteria proved. Tokens 2767695, wall clock 538 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, t3 haiku/high, t4 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1, t2 and t4 run side by side. t3 waits for t1 and t2: it reads the list with `readRepos` and runs the loop `startDaemon`.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command runs `selfwind daemon --once` through the real entry point with a home of its own that has no list. It passes when the daemon starts, says that no repos are on the list, stops, exits 0 and left its log file. It must not run with the real home: there it would carry what is ready in the owner's repos. On the code of before this plan the command does not exist and exits 2.
4. `node bin/selfwind.ts queue` carries the plan and ships it. Nothing starts a daemon: the owner does that.

## The proof

```json
[
  {"id":"repos-path-absolute","task":"t1","claim":"A list with a path that is not absolute is refused.","test":["node","--test","--test-name-pattern","load path: a path that is not absolute","test/repos.test.ts"],"mutation":{"file":"src/repos.ts","intent":"Take any text as a path.","find":"if (typeof o.path !== 'string' || !isAbsolute(o.path)) errors.push(`repo #${n}: path must be an absolute path`);","replace":"if (typeof o.path !== 'string') errors.push(`repo #${n}: path must be an absolute path`);"},"status":"passed","evidence":"2026-11-30T22:19:53.053Z test 122 ms, changed run exit 1"},
  {"id":"repos-same","task":"t1","claim":"Two paths that differ in case only are the same repo on Windows and two repos elsewhere.","test":["node","--test","--test-name-pattern","same repo: case counts everywhere but on Windows","test/repos.test.ts"],"mutation":{"file":"src/repos.ts","intent":"Compare paths exactly on every platform.","find":"return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;","replace":"return a === b;"},"status":"passed","evidence":"2026-11-30T22:19:53.278Z test 111 ms, changed run exit 1"},
  {"id":"repos-once","task":"t1","claim":"A repo is on the list once.","test":["node","--test","--test-name-pattern","add once: a repo that is on the list is refused","test/repos.test.ts"],"mutation":{"file":"src/repos.ts","intent":"Add a repo that is on the list already.","find":"if (found !== undefined) return { error: `already on the list: ${found.path} ships to ${found.branch}` };","replace":"if (found !== undefined) return { repos: [...repos, repo] };"},"status":"passed","evidence":"2026-11-30T22:19:53.503Z test 110 ms, changed run exit 1"},
  {"id":"repos-remove","task":"t1","claim":"Taking off a repo that is not on the list is an error.","test":["node","--test","--test-name-pattern","remove: a repo that is on the list goes","test/repos.test.ts"],"mutation":{"file":"src/repos.ts","intent":"Report no error for a repo that is not on the list.","find":"if (rest.length === repos.length) return { error: `not on the list: ${path}` };","replace":"if (rest.length === repos.length) return { repos: rest };"},"status":"passed","evidence":"2026-11-30T22:19:53.731Z test 111 ms, changed run exit 1"},
  {"id":"repos-no-branch","task":"t1","claim":"A repo with no branch checked out cannot be put on the list.","test":["node","--test","--test-name-pattern","inspect no branch","test/repos.test.ts"],"mutation":{"file":"src/repos.ts","intent":"Give a repo with a detached head a branch name anyway.","find":"return { error: `no branch is checked out in ${root}` };","replace":"return { root, branch: 'main' };"},"status":"passed","evidence":"2026-11-30T22:19:54.414Z test 341 ms, changed run exit 1"},
  {"id":"repos-branch-recorded","task":"t1","claim":"A repo goes on the list with the branch that is checked out in it, whatever its name.","test":["node","--test","--test-name-pattern","the repos command adds the repo you are in","test/repos.test.ts"],"mutation":{"file":"src/cmd/repos.ts","intent":"Put every repo on the list with the branch main.","find":"const added = addRepo(list, { path: seen.root, branch: seen.branch });","replace":"const added = addRepo(list, { path: seen.root, branch: 'main' });"},"status":"passed","evidence":"2026-11-30T22:19:55.752Z test 747 ms, changed run exit 1"},
  {"id":"daemon-guard","task":"t2","claim":"A repo whose root is on another branch than the one it ships to is skipped.","test":["node","--test","--test-name-pattern","branch guard","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Run the queue whatever branch is checked out.","find":"if (branch !== repo.branch) {","replace":"if (false) {"},"status":"passed","evidence":"2026-11-30T22:19:56.092Z test 165 ms, changed run exit 1"},
  {"id":"daemon-quiet","task":"t2","claim":"A queue run that carried nothing adds no line to the log.","test":["node","--test","--test-name-pattern","quiet: nothing to carry is not logged","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Log the line nothing to carry too.","find":"const say = (line: string): void => { if (line !== NOTHING) deps.log(`${repo.path}: ${line}`); };","replace":"const say = (line: string): void => { deps.log(`${repo.path}: ${line}`); };"},"status":"passed","evidence":"2026-11-30T22:19:56.504Z test 234 ms, changed run exit 1"},
  {"id":"daemon-same-plan","task":"t2","claim":"A repo that carries the same plan twice in a row does not make the daemon go on at once.","test":["node","--test","--test-name-pattern","same plan again","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Go on at once after every carried plan.","find":"if (carried !== undefined && carried !== last.get(repo.path)) progress = true;","replace":"if (carried !== undefined) progress = true;"},"status":"passed","evidence":"2026-11-30T22:19:56.941Z test 217 ms, changed run exit 1"},
  {"id":"daemon-busy","task":"t2","claim":"A queue that found the line held ends the round, and no other repo is visited.","test":["node","--test","--test-name-pattern","busy: a run that exits 3","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Treat a busy run as any other run.","find":"if (run.code === BUSY) {","replace":"if (run.code === -1) {"},"status":"passed","evidence":"2026-11-30T22:19:58.120Z test 744 ms, changed run exit 1"},
  {"id":"daemon-said-once","task":"t2","claim":"The same skip is logged once, not in every round.","test":["node","--test","--test-name-pattern","skip once","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Log a skip in every round.","find":"if (notes.get(key) === text) return;","replace":"if (false) return;"},"status":"passed","evidence":"2026-11-30T22:19:58.998Z test 590 ms, changed run exit 1"},
  {"id":"daemon-wake","task":"t2","claim":"A wake ends the wait at once.","test":["node","--test","--test-name-pattern","wake: a wake ends the wait","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Let a wake do nothing.","find":"wake: (): void => { woken = true; endWait?.(); },","replace":"wake: (): void => { },"},"status":"passed","evidence":"2026-11-30T22:19:59.475Z test 235 ms, changed run exit 1"},
  {"id":"daemon-stop","task":"t2","claim":"A stop aborts the run in flight and ends the loop.","test":["node","--test","--test-name-pattern","stop: stop aborts the run in flight","test/daemon.test.ts"],"mutation":{"file":"src/daemon.ts","intent":"Stop the loop without aborting the run in flight.","find":"stop: (): void => { stopping = true; ac.abort(); endWait?.(); },","replace":"stop: (): void => { stopping = true; endWait?.(); },"},"status":"passed","evidence":"2026-11-30T22:20:00.833Z test 173 ms, changed run exit 1"},
  {"id":"daemon-one-at-a-time","task":"t3","claim":"Only one daemon runs per home.","test":["node","--test","--test-name-pattern","a second daemon refuses","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Exit 0 when another daemon holds the endpoint.","find":"if (held === null) return running(await knock(path));","replace":"if (held === null) return 0;"},"status":"passed","evidence":"2026-11-30T22:20:01.257Z test 214 ms, changed run exit 1"},
  {"id":"daemon-log-file","task":"t3","claim":"Every line the daemon logs is kept in the log file with its time.","test":["node","--test","--test-name-pattern","the daemon with no repos says so, logs it and ends","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Write the lines to the file without their time.","find":"appendFileSync(file, `${new Date().toISOString()} ${line}\\n`);","replace":"appendFileSync(file, `${line}\\n`);"},"status":"passed","evidence":"2026-11-30T22:20:01.678Z test 221 ms, changed run exit 1"},
  {"id":"daemon-knock-wakes","task":"t3","claim":"A knock on the daemon's endpoint makes it look at once.","test":["node","--test","--test-name-pattern","knock: a knock makes the daemon look at once","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Answer a knock without waking the loop.","find":"held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });","replace":"held = await claim(path, { info: () => `pid ${process.pid}` });"},"status":"passed","evidence":"2026-11-30T22:20:07.561Z test 452 ms, changed run exit 1"},
  {"id":"daemon-abort-ends-tree","task":"t3","claim":"An abort ends the queue run and everything it started.","test":["node","--test","--test-name-pattern","run abort","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Leave the child alone when the signal aborts.","find":"const onAbort = (): void => { killTree(child); };","replace":"const onAbort = (): void => {};"},"status":"passed","evidence":"2026-11-30T22:20:13.505Z test 645 ms, changed run exit 1"},
  {"id":"daemon-lines-live","task":"t3","claim":"An output line of a queue run reaches the log when it is printed, not when the run ends.","test":["node","--test","--test-name-pattern","run lines","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Keep the output lines and hand none on while the run goes.","find":"const outReader = lineReader((line) => { out.push(line); onLine(line); });","replace":"const outReader = lineReader((line) => { out.push(line); });"},"status":"passed","evidence":"2026-11-30T22:20:14.480Z test 476 ms, changed run exit 1"},
  {"id":"daemon-reads-the-list","task":"t3","claim":"The daemon carries what is ready in a repo on the list of its home.","test":["node","--test","--test-name-pattern","the daemon ships a plan of a repo on its list","test/daemon-cmd.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Give the loop an empty list.","find":"daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });","replace":"daemon = startDaemon({ repos: () => [], branchOf, runQueue, log, once });"},"status":"passed","evidence":"2026-11-30T22:20:16.290Z test 1259 ms, changed run exit 1"},
  {"id":"readme-daemon","task":"t4","claim":"The README says what the daemon does and that one runs at a time.","test":["node","--test","--test-name-pattern","readme daemon line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out that only one daemon runs at a time.","find":"Only one daemon runs at a time.","replace":"Several daemons run at a time."},"status":"passed","evidence":"2026-11-30T22:20:16.513Z test 103 ms, changed run exit 1"},
  {"id":"readme-repos","task":"t4","claim":"The README says that a repo is listed with the branch that is checked out in it.","test":["node","--test","--test-name-pattern","readme repos line","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave out which branch a repo is listed with.","find":"with the branch that is checked out in it at that moment","replace":"with the branch it ships to"},"status":"passed","evidence":"2026-11-30T22:20:16.723Z test 103 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, is `src/daemon.ts` the code of this plan line for line, are `runQueue`, its two helpers and `main` in `src/cmd/daemon.ts` the code of this plan, does the diff of `README.md` show exactly two added lines and no changed one, does any test run the daemon or the queue without a home of its own, and does any test leave a child process behind.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- No test sends a signal to the daemon. On Windows a signal to a child ends it at once and its handler never runs. `stop()` of the loop and the ending of a process tree are both proved; that Ctrl+C reaches `stop()` is one line, and the owner tries it the first time they stop the daemon.
- Nothing knocks on the daemon yet, so a new plan or an answer is found within five minutes at the latest, not at once. The next part makes `add`, `answer`, `start` and `repos add` knock.
- The daemon does not start by itself at login and is no service. That is a small later part, also for the home server.
- The daemon does not restart itself when a plan changes the daemon. Every queue run is a fresh process and so runs new code at once; only the loop and its command stay as they were until the owner starts the daemon again.
- The log file grows without end. It gets a line only when something happens: a queue run that carried nothing adds none, and a skip is written once.
- A queue run has no deadline of the daemon's. The steps inside a plan have their own deadlines, and a seat at its limit waits for its reset by design.
- The daemon ends a queue run on stop; it does not wait for the plan to finish. What was committed stays, and the task that was being built starts again on the next run.
- After a hard kill of the daemon its queue run goes on as an orphan and holds the line. A new daemon then says that the line is busy and looks again every 15 seconds until the orphan is done.
- The pid in `daemon started` and in the answer to a knock is for the human. Nothing here ends a daemon by its pid.
- One plan runs at a time over all repos. Usage per seat is not counted across repos yet.
- On Linux and macOS nothing here has run. The runner ends a process group there, and the endpoint is an abstract socket by its name; both are tried with the part that takes Selfwind to the home server.

Next plans, in order. Each is planned when its turn comes:

1. The signal: `selfwind add`, `answer`, `start` and `repos add` knock on the daemon's endpoint, so it starts within seconds, and each says whether a daemon picked it up.
2. One overview over all repos: `selfwind status --all`.
3. Selfwind builds in a folder of its own on the branch the repo ships to, so the folder the owner works in is left alone. The skip of a repo on another branch stays as a safeguard.

## Replaced

- readme-daemon, replaced by 0023-readme-short: The line that the daemon runs and that one runs at a time now stands in docs/commands.md, which commands-lines holds.
- readme-repos, replaced by 0023-readme-short: The line that a repo is listed with its checked-out branch now stands in docs/commands.md, which commands-lines holds.
