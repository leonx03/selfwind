# Plan 0010: one builder at a time

## Goal

Only one `selfwind queue` builds on this PC at a time, in whatever repo. A second one says who holds the line and stops with an exit code of its own, 3, without carrying anything. And `selfwind queue --one` carries one plan and stops, so that whoever calls the queue again and again, the daemon of the next part, starts a fresh process for every plan and lets the repos take turns. Today nothing stops two queues from building side by side, and seat usage is counted per repo, so two runs cannot see what the other one uses. The lock is a named local endpoint that the system frees the moment its holder dies: a kill leaves no stale lock behind. This is the second of six parts towards the daemon.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - A command is one file, `src/cmd/<name>.ts`, exporting `summary: string` and `main(args: string[]): Promise<number>` (the exit code). `bin/selfwind.ts` sets the exit code and lets the process end by itself. A process ends by itself only when nothing keeps its event loop alive: a server that still listens keeps it alive for ever.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - Cap every test run at 120 s (`timeout 120 node --test ...`). A test that hangs is a finding, not something to wait for. Every child process a test starts gets a `timeout` of at most 30 s, and a test kills the children it started before it ends.
  - Run your own test file while you build. The driver runs the whole suite.
  - No test starts a real session of the harness. A test that runs the real entry point, `node bin/selfwind.ts`, gives the child `HOME` and `USERPROFILE` set to an empty temp directory: the harness has no login there.
  - That isolated home does a second job in this plan. The name of an endpoint holds a hash of the home directory, so a test with its own home has its own endpoints. A test that ran `selfwind queue` with the real home would meet the queue that is building this very repo and be told the line is busy. Every test here uses a home of its own.
  - No test that exists today is renamed or removed.
  - A new test name does not hold a pattern of an earlier plan. In `test/queue.test.ts` those are `in order: two ready plans`, `park and go on`, `stop written: a red suite` and `once: a plan whose ship is reverted`. In `test/readme.test.ts` they are `readme start line` and `readme answer line`.
  - Every line under "Pinned lines" stays in its file exactly as it is, exactly once.
  - A pin's `find` is one line of a file you own, occurs exactly once in that file, and its `replace` changes behaviour so that the criterion's test fails at once. Check both before you reply.
  - Where this plan gives a line in backticks "on a line of its own", write that line exactly so: a pin will change it.
- Pinned lines, by file:
  - `src/cmd/queue.ts`: `const next = statusOf(root).find((p) =>`, `lines.push({ plan: next.id, state: 'parked' });`, `writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));`, `seen.add(next.id);`
  - `README.md`: `writes a goal down for the queue and starts nothing itself`, `writes the answer to a parked question down and starts nothing itself`
- What a named local endpoint does, tried on this PC on 2026-11-30 (Windows 11, Node 24.19.0) with `node:net`:
  - `net.createServer(...).listen(name)` on a name of the form `\\.\pipe\<something>` makes a named pipe. A second `listen` on the same name fails with an `error` event whose `code` is `EADDRINUSE`, from another process and from the same one.
  - `net.connect(name)` to a name nobody listens on fails with an `error` event whose `code` is `ENOENT`, within a few milliseconds. To a name somebody listens on it connects, and the listener's connection handler runs; an answer took about 55 ms.
  - When the listener is killed the name is free at once. After `server.close()` it is free too, and a process with no other work then ends by itself.
  - A listener whose event loop is blocked still accepts the connect; its handler runs only when the loop is free again. So "connected and no answer" means: somebody holds the name.
  - A client that leaves before the listener writes makes that write fail with an `error` event (`EPIPE`) on the listener's socket. Without an `error` handler on that socket the listener's process dies. With one, ten clients that left at once changed nothing.
  - `listen` on a path that is no pipe name, such as a file path in a directory that does not exist, fails with another code (`EACCES` here).
- What exists, read on 2026-11-30:
  - `queueAll(opts)` in `src/cmd/queue.ts` carries every plan that is Ready or Building, in the order of its id, one at a time, and returns one line per plan: `{ plan, state }` with the state `shipped`, `parked` or `stopped`. For each plan it first calls `log` with `queue <plan id>`. It remembers the plans it carried in `seen`, so no plan is carried twice in one call.
  - `main(args)` of `src/cmd/queue.ts` takes no argument today: any argument gives `usage: selfwind queue` on standard error and exit 2. It calls `queueAll` with the working directory as the root and a `log` that prints each line. With nothing to carry it prints `nothing to carry`; otherwise its last line is `queue: <n> shipped, <n> parked, <n> stopped`. It gives 0 when every plan it carried is shipped, and 1 otherwise. An error of the queue itself goes to standard error and gives 1.
  - `statusOf(root)` in `src/status.ts` gives every plan with its state. A plan with no open question whose checkpoints are all done, each with a commit that is in the history of the checked-out branch, is `Shipped`. A plan with no open question that is not shipped and whose branch `selfwind/<plan id>` exists is `Building`.
  - A plan whose branch `selfwind/<plan id>` holds the plan file with every checkpoint done is shipped by a carry without any session: the suite runs, the branch is merged, and the branch is removed.
- Fixtures that exist, not exported: copy what you need.
  - `test/queue.test.ts`: `git(cwd, args)`, `makeRepo(files)` and `withRepo(files, body)` make a git repo in a temp directory with a first commit; `planFor(task, done, commit)` gives the text of a small plan with one checkpoint and the one task `task`, done with that commit when `done`; `settings(over, ladder)` gives a config and the same values as the repo's config file; `harness(leads, builder)` is a fake harness and `depsOf(h, config, lines, extra)` the `Deps` that use it. Its tests of the command start the real entry point with `spawnSync` and an isolated home.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A named local endpoint: claim and knock","owns":["src/endpoint.ts","test/endpoint.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"The queue holds the line, and --one carries one plan","owns":["src/cmd/queue.ts","test/queue.test.ts"],"waits":["t1"],"why":"It calls endpointName, claim and knock, which t1 writes in src/endpoint.ts."},
  {"id":"t3","checkpoint":"c1","title":"README: the queue line","owns":["README.md","test/readme.test.ts"],"waits":[],"why":""}
]
```

### t1

`src/endpoint.ts`, new. One process holds a named endpoint at a time; anyone can ask the holder for one line.

```ts
// The name of an endpoint of this user: a named pipe on Windows, an abstract socket elsewhere.
export function endpointName(home: string, name: string, platform: string = process.platform): string;

export interface Held { close(): Promise<void> }

// Takes the endpoint. Resolves with a handle, or with null when another holder has it.
export function claim(path: string, opts: { info: () => string; onKnock?: () => void }): Promise<Held | null>;

// Asks the holder for its line. null: nobody holds the endpoint. An empty text: somebody holds it and gave no line in time.
export function knock(path: string, timeoutMs: number = 1000): Promise<string | null>;
```

`endpointName(home, name, platform)`:

- On a line of its own: `const id = createHash('sha256').update(home).digest('hex').slice(0, 12);`, with `createHash` from `node:crypto`.
- The base is `selfwind-<name>-<id>`. For the platform `win32` the result is the base after the pipe prefix, which is two backslashes, a dot, a backslash, the word `pipe` and a backslash: `\\.\pipe\selfwind-<name>-<id>`. For every other platform it is the base after one NUL character (`'\0'`), which on Linux names an abstract socket.

`claim(path, opts)`:

1. Make a server with `net.createServer`. Its connection handler does three things in this order. First, on a line of its own: `socket.on('error', () => {});`. Then, on a line of its own: ``socket.end(`${opts.info()}\n`);``. Then `opts.onKnock?.();`.
2. Listen on `path`. When the server listens, resolve with the handle.
3. When the listen fails: on a line of its own, `if (e.code === 'EADDRINUSE') { resolve(null); return; }`. Any other error rejects the promise with that error.
4. `close()` of the handle stops the listening, destroys every connection that is still open, and resolves when the server is closed. A second call resolves too.

`knock(path, timeoutMs)` never rejects: it always resolves. `done` is the function that settles the result once; it also clears the timer and destroys the socket, so a process that knocked is kept alive by neither. The first of these that happens decides the result:

1. A line break arrived: the result is the text before it.
2. Nobody holds the endpoint. In the `error` handler, on a line of its own: `if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') { done(null); return; }`
3. Anything else that ends the knock without a line break gives `''`: another error, a connection that closed, or the time that ran out. For the time, on a line of its own: `const timer = setTimeout(() => done(''), timeoutMs);`

The pins change these lines:

- `endpoint-name-per-home`: `const id = createHash('sha256').update(home).digest('hex').slice(0, 12);`
- `endpoint-one-holder`: `if (e.code === 'EADDRINUSE') { resolve(null); return; }`
- `endpoint-knock-line`: ``socket.end(`${opts.info()}\n`);``
- `endpoint-knock-nobody`: `if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') { done(null); return; }`
- `endpoint-knock-silent`: `const timer = setTimeout(() => done(''), timeoutMs);`
- `endpoint-early-leaver`: `socket.on('error', () => {});`

Tests, in the new file `test/endpoint.test.ts`. Each line is one test; its name starts with the words in quotes. Every test makes its own name with `endpointName(<a fresh temp directory>, 'test')`. A holder in another process is a small script file that the test writes into its temp directory and starts with `node`: it imports `claim` from the absolute file URL of `src/endpoint.ts`, claims the name it gets as its first argument with the info `child`, prints `held` or `null`, and then stays alive for 20 s. With `block` as its second argument it first blocks its own event loop for 2 s, starting 200 ms after it printed: a loop that spins until the time has passed. The test waits for the printed word before it goes on, and kills the script at its end.

- `endpoint name: one name per home and per name`: the same home and name give the same result twice; another home gives another result; another name gives another result; the part after `selfwind-test-` is 12 characters of `0-9a-f`.
- `endpoint name form: a pipe on Windows and an abstract socket elsewhere`: with the platform `win32` the result starts with `\\.\pipe\selfwind-test-`; with `linux` it starts with a NUL character followed by `selfwind-test-`.
- `claim one holder: a second claim gets null while the first holds`: in one process, the first `claim` gives a handle and a second `claim` of the same name gives `null`.
- `claim other process: a claim gets null while another process holds`: with the script as the holder, `claim` in the test gives `null`.
- `claim after close: the endpoint is free again, and close twice is fine`: after `close()` a new `claim` gives a handle; calling `close()` a second time on the first handle resolves.
- `claim after a kill: the endpoint of a killed holder is free`: the script holds the name and is killed; within 5 s a `claim` in the test gives a handle.
- `claim error: a listen that fails for another reason rejects`: `claim` of a file path in a directory that does not exist rejects.
- `knock line: the holder answers with its info`: `knock` gives `hello` for a holder whose `info` returns `hello`, and the first line only for an `info` that returns `one\ntwo`.
- `knock nobody: an endpoint nobody holds gives null`.
- `knock silent: a holder that gives no line in time counts as held`: with the script started with `block`, a `knock` with 300 ms, sent while its loop is blocked, gives `''`.
- `knock closed: a holder that ends the connection without a line gives an empty text`: against a plain `net` server on the name whose handler calls `socket.end()` and writes nothing, `knock` gives `''`.
- `knock on a plain file: an error that does not mean nobody gives an empty text`: `knock` of the path of a text file that exists resolves with `''`; it does not reject. On Windows that connect fails with `ENOTSOCK` (tried on 2026-11-30). The test carries `{ skip: process.platform !== 'win32' }`, because elsewhere that connect is refused, which means nobody.
- `knock leaves nothing behind: a process that knocked ends by itself`: a script that knocks with a time of 60000 ms, first on a name the test holds and then on a name nobody holds, prints both results as JSON and does nothing more. Started with `spawnSync` and a `timeout` of 10000 ms it would hang, because the test cannot answer while `spawnSync` runs; so the test starts it with `spawn`, and it ends with code 0 within 10 s and printed the holder's line and `null`.
- `early leaver: the holder outlives a knock that left before the answer`: set up as the test `knock silent`: the script started with `block`, and a `knock` with 300 ms sent while its loop is blocked, which gives `''`. Then, 3 s after the script printed, a second `knock` gives `child`.
- `on knock: every knock calls onKnock once`: after three knocks a counter in `onKnock` is 3.
- `close with a guest: close resolves while a connection is still open`: a raw `net.connect` to the holder that is never ended does not keep `close()` from resolving within 2 s.

### t2

`selfwind queue` holds the line while it runs, and `--one` carries one plan. All of it is in `src/cmd/queue.ts`.

```ts
export const summary = 'queue [--one]: carry every ready plan, one after the other, or one plan only';

export const BUSY = 3;

// What a queue says about itself to whoever knocks.
export function holderLine(root: string, plan: string, pid: number): string;

export async function queueAll(opts: { root: string; max?: number } & Deps): Promise<QueueLine[]>;

export async function main(args: string[]): Promise<number>;
```

- `USAGE` becomes `'usage: selfwind queue [--one]'`.
- `holderLine(root, plan, pid)` is `<root> <plan> pid <pid>`, and `<root> pid <pid>` when `plan` is empty. On a line of its own: ``return plan === '' ? `${root} pid ${pid}` : `${root} ${plan} pid ${pid}`;``
- `queueAll` gets `max`. The first statement inside its `for (;;)` loop is, on a line of its own: `if (opts.max !== undefined && lines.length >= opts.max) break;`. With `max` the queue stops once it has carried that many plans; a plan it did not get to stays as it is. Without `max` nothing changes.

`busy(who)` is a new function of the file. It writes one line to standard error, on a line of its own in the code: ``process.stderr.write(`the line is busy${who ? `: ${who}` : ''}\n`);``, and it returns `BUSY`. So a holder that gave its line is named, and a holder that gave none is not.

`main(args)` becomes this. Copy it; `os` comes from `node:os`, `claim`, `endpointName` and `knock` from `../endpoint.ts`, and the type `Held` from there too:

```ts
export async function main(args: string[]): Promise<number> {
  const one = args.length === 1 && args[0] === '--one';
  if (args.length > 0 && !one) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const root = process.cwd();
  const path = endpointName(os.homedir(), 'worker');
  let plan = '';
  const log = (line: string): void => {
    if (line.startsWith('queue ')) plan = line.slice('queue '.length);
    process.stdout.write(`${line}\n`);
  };
  let held: Held | null = null;
  try {
    held = await claim(path, { info: () => holderLine(root, plan, process.pid) });
    if (held === null) return busy(await knock(path));
    const lines = await queueAll({ root, log, max: one ? 1 : undefined });
    if (lines.length === 0) {
      log('nothing to carry');
    } else {
      const count = (state: QueueLine['state']): number => lines.filter((l) => l.state === state).length;
      log(`queue: ${count('shipped')} shipped, ${count('parked')} parked, ${count('stopped')} stopped`);
    }
    return lines.every((l) => l.state === 'shipped') ? 0 : 1;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  } finally {
    await held?.close();
  }
}
```

What it means:

- The arguments are checked first: anything but no argument or exactly `--one` gives the usage and exit 2 before the line is looked at, also while another queue holds it.
- A queue that finds the line held carries nothing, prints nothing to standard output and exits 3.
- While it runs, the queue answers a knock with `holderLine` of its root, the plan it logged last with `queue <plan id>`, and its pid.
- With `--one` it carries one plan at most.
- The last line, the exit codes 0 and 1, and an error of the queue itself (its message on standard error, exit 1, nothing on standard output) are as they are today.
- The line is given back before `main` returns, whatever happened: after a carry, after nothing to carry and after an error. A queue that kept it would never end, because the listening endpoint keeps the process alive.

The pins change these lines:

- `queue-one`: `if (opts.max !== undefined && lines.length >= opts.max) break;`
- `queue-busy`: `if (held === null) return busy(await knock(path));`
- `queue-busy-says`: ``process.stderr.write(`the line is busy${who ? `: ${who}` : ''}\n`);``
- `queue-released`: `await held?.close();`
- `queue-holder-line`: ``return plan === '' ? `${root} pid ${pid}` : `${root} ${plan} pid ${pid}`;``

Tests, added to `test/queue.test.ts`. Each line is one test; its name starts with the words in quotes. The import list gets `holderLine` and `BUSY` from `../src/cmd/queue.ts`, and `claim`, `endpointName` and `knock` from `../src/endpoint.ts`. A test of the command gets a fresh temp directory as its home, and "the line of that home" is `endpointName(home, 'worker')`. `spawnSync` blocks the event loop of the test, so a holder inside the test cannot answer while it runs; a test that needs the holder to answer starts the command with `spawn` and waits for its `close` event. Every start of the command in a new test carries a `timeout` of 10000 ms, and a command that has not ended by then fails its test. The three tests of the command that exist today, whose names start with `the queue command`, get the same `timeout` on their `spawnSync` calls; nothing else in them changes. "A plan that is done on its branch" is made like this: the plan file `plans/<id>.md` on the first branch is `planFor(task)`; then a branch `selfwind/<id>` is made on which the same file is `planFor(task, true, <the hash of the first commit>)`, committed; then the first branch is checked out again. The queue ships such a plan without a session.

- `one: with max 1 the queue carries one plan and leaves the next`: `queueAll` with `max: 1` over two ready plans `a` and `b` and the fake harness gives `[{ plan: 'a', state: 'shipped' }]`, and no builder ran for the task of `b`. With `max: 2` both are carried.
- `holder line: the root, the plan and the pid`: `holderLine('C:\\r', 'p1', 7)` is `C:\r p1 pid 7`, and with an empty plan it is `C:\r pid 7`.
- `busy: a queue that finds the line held exits 3 and names the holder`: the test claims the line of the home with the info `somebody else`. The command, started with `spawn` in a repo that holds one ready plan, ends with the code 3, standard error is exactly `the line is busy: somebody else\n`, standard output is empty and no branch `selfwind/<plan id>` exists.
- `busy without a name: a holder that gives an empty line is still busy`: as the test before, with a holder whose info is `''`. The code is 3 and standard error is exactly `the line is busy\n`.
- `released: when the queue command ends the line is free again`: the command runs in an empty directory, prints `nothing to carry` and ends with 0 within its 10000 ms; a `claim` of the line of that home then gives a handle. A queue that kept the line would not end, and the test fails on the timeout.
- `released after an error: the line is free after an error of the queue itself`: in a directory where `plans` is a file the command ends with 1, and a `claim` of the line of that home then gives a handle.
- `held while it carries: a knock during a carry gets the plan and the pid`: the repo holds one plan `a` that is done on its branch, and its config has a suite that waits 1500 ms and then exits 0. The command is started with `spawn`; the test knocks on the line of the home every 100 ms, for 20 s at most, until the answer holds ` a pid `. That answer ends with `` ` a pid ${child.pid}` ``. The command then ends with 0.
- `the queue command with --one carries one plan and stops`: with two plans `a` and `b` that are done on their branches, `queue --one` ends with 0 and its last line is `queue: 1 shipped, 0 parked, 0 stopped`; `statusOf` gives `a` as `Shipped` and `b` as `Building`, and a `claim` of the line of that home gives a handle, which the test closes again: the line is free after a carry. A second `queue --one` ships `b`, and a third prints `nothing to carry`.
- `the queue command exits 2 for arguments it does not know`: for `queue --two`, `queue --one x` and `queue --one --one`; standard error holds `usage: selfwind queue [--one]`. The test holds the line of the home during these calls, and the code is still 2, not 3: the arguments are checked before the line is looked at.
- `selfwind with no arguments lists the new summary of queue`: it exits 2 and standard error holds the words `queue [--one]: carry every ready plan, one after the other, or one plan only`, written out in the test.

### t3

`README.md`: one line is yours to change, the one that starts with `` - `selfwind queue` ``. It becomes the line of the block below, exactly as it stands there, and it stays where it is.

```text
- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.
```

`test/readme.test.ts` exists (read on 2026-11-30). It holds the queue line as the constant `QUEUE`, which two of its tests compare with: give that constant the line of the block. No test in the file is renamed, and no assertion changes. Add one test:

- `readme one builder: the queue line names the lock, its exit code and --one`: the line that starts with `` - `selfwind queue` `` holds `Only one queue builds on this PC at a time`, `exits with code 3` and `` `selfwind queue --one` carries one plan and stops ``.

The pin of `readme-one-builder` changes the words `exits with code 3` in the line of `selfwind queue` in `README.md`.

## Checkpoints

```json
[
  {"id":"c1","title":"One builder at a time","delivers":"A second `selfwind queue` on this PC exits 3 and says who holds the line, and `selfwind queue --one` carries one plan and stops.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(dir,'home'),repo=path.join(dir,'repo');fs.mkdirSync(home);fs.mkdirSync(repo);const env={...process.env,HOME:home,USERPROFILE:home};const r=cp.spawnSync(process.execPath,[path.resolve('bin/selfwind.ts'),'queue','--one'],{cwd:repo,env,encoding:'utf8',timeout:60000});const ok=r.status===0&&r.stdout==='nothing to carry\\n';process.stdout.write(r.stdout+r.stderr);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"d92ce464ce19458bded9828975592ba56549241c","evidence":"2026-11-30T21:51:45.110Z: 12 of 12 criteria proved. Tokens 3236365, wall clock 843 s, human touches 0. Levels: t1 haiku/high, t2 haiku/high, t3 haiku/low, reviewer sonnet/medium."}
]
```

## How it runs

1. One checkpoint. t1 and t3 run side by side. t2 waits for t1: it calls the three functions of `src/endpoint.ts`.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The `use` command runs `selfwind queue --one` through the real entry point in an empty temp directory with a home of its own. It passes when the command takes the line, prints `nothing to carry`, gives the line back and ends with 0. It must not run in the checkout itself: there the plan that is being built is `Building`, and the queue would carry it a second time. On the code of before this plan the command prints its usage and exits 2.
4. `node bin/selfwind.ts queue` carries the plan and ships it. That queue runs the code of before this plan, so it holds no line yet.

## The proof

```json
[
  {"id":"endpoint-name-per-home","task":"t1","claim":"Each home directory has its own endpoint names.","test":["node","--test","--test-name-pattern","endpoint name: one name per home","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Leave the home directory out of the name.","find":"const id = createHash('sha256').update(home).digest('hex').slice(0, 12);","replace":"const id = createHash('sha256').update('').digest('hex').slice(0, 12);"},"status":"passed","evidence":"2026-11-30T21:51:01.952Z test 122 ms, changed run exit 1"},
  {"id":"endpoint-one-holder","task":"t1","claim":"A claim of an endpoint that is held gives null.","test":["node","--test","--test-name-pattern","claim one holder","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Reject instead of answering null when the endpoint is held.","find":"if (e.code === 'EADDRINUSE') { resolve(null); return; }","replace":"if (e.code === 'EADDRINUSE') { reject(e); return; }"},"status":"passed","evidence":"2026-11-30T21:51:02.182Z test 112 ms, changed run exit 1"},
  {"id":"endpoint-knock-line","task":"t1","claim":"A knock gets the line the holder gives about itself.","test":["node","--test","--test-name-pattern","knock line","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Answer a knock with an empty line.","find":"socket.end(`${opts.info()}\\n`);","replace":"socket.end(`\\n`);"},"status":"passed","evidence":"2026-11-30T21:51:02.419Z test 117 ms, changed run exit 1"},
  {"id":"endpoint-knock-nobody","task":"t1","claim":"A knock on an endpoint nobody holds gives null.","test":["node","--test","--test-name-pattern","knock nobody","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Take an endpoint nobody holds for a held one.","find":"if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') { done(null); return; }","replace":"if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') { done(''); return; }"},"status":"passed","evidence":"2026-11-30T21:51:02.665Z test 116 ms, changed run exit 1"},
  {"id":"endpoint-knock-silent","task":"t1","claim":"A holder that gives no line in time counts as a holder.","test":["node","--test","--test-name-pattern","knock silent","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Take a holder that gives no line in time for nobody.","find":"const timer = setTimeout(() => done(''), timeoutMs);","replace":"const timer = setTimeout(() => done(null), timeoutMs);"},"status":"passed","evidence":"2026-11-30T21:51:04.148Z test 732 ms, changed run exit 1"},
  {"id":"endpoint-early-leaver","task":"t1","claim":"A knock that leaves before the answer does not end the holder.","test":["node","--test","--test-name-pattern","early leaver","test/endpoint.test.ts"],"mutation":{"file":"src/endpoint.ts","intent":"Put no error handler on a connection.","find":"socket.on('error', () => {});","replace":"void 0;"},"status":"passed","evidence":"2026-11-30T21:51:10.548Z test 3210 ms, changed run exit 1"},
  {"id":"queue-one","task":"t2","claim":"With a maximum the queue stops once it has carried that many plans.","test":["node","--test","--test-name-pattern","one: with max 1","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Carry every ready plan whatever the maximum.","find":"if (opts.max !== undefined && lines.length >= opts.max) break;","replace":"if (opts.max !== undefined && lines.length >= opts.max + 99) break;"},"status":"passed","evidence":"2026-11-30T21:51:18.104Z test 4445 ms, changed run exit 1"},
  {"id":"queue-busy","task":"t2","claim":"A queue that finds the line held carries nothing and exits 3.","test":["node","--test","--test-name-pattern","busy: a queue that finds the line held","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Exit 0 when the line is held.","find":"if (held === null) return busy(await knock(path));","replace":"if (held === null) return 0;"},"status":"passed","evidence":"2026-11-30T21:51:18.968Z test 438 ms, changed run exit 1"},
  {"id":"queue-busy-says","task":"t2","claim":"A queue that finds the line held says so, also when the holder gives no line.","test":["node","--test","--test-name-pattern","busy without a name","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Say nothing when the line is held.","find":"process.stderr.write(`the line is busy${who ? `: ${who}` : ''}\\n`);","replace":"void who;"},"status":"passed","evidence":"2026-11-30T21:51:19.787Z test 394 ms, changed run exit 1"},
  {"id":"queue-released","task":"t2","claim":"The queue gives the line back when it ends.","test":["node","--test","--test-name-pattern","released: when the queue command ends","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Keep the line when the queue is done.","find":"await held?.close();","replace":"void held;"},"status":"passed","evidence":"2026-11-30T21:51:30.201Z test 237 ms, changed run exit 1"},
  {"id":"queue-holder-line","task":"t2","claim":"The holder's line names the root, the plan and the pid.","test":["node","--test","--test-name-pattern","holder line","test/queue.test.ts"],"mutation":{"file":"src/cmd/queue.ts","intent":"Leave the plan out of the line.","find":"return plan === '' ? `${root} pid ${pid}` : `${root} ${plan} pid ${pid}`;","replace":"return `${root} pid ${pid}`;"},"status":"passed","evidence":"2026-11-30T21:51:30.510Z test 147 ms, changed run exit 1"},
  {"id":"readme-one-builder","task":"t3","claim":"The README says that one queue builds at a time and what --one does.","test":["node","--test","--test-name-pattern","readme one builder","test/readme.test.ts"],"mutation":{"file":"README.md","intent":"Leave the exit code of a second queue out.","find":"exits with code 3","replace":"stops quietly"},"status":"passed","evidence":"2026-11-30T21:51:30.723Z test 104 ms, changed run exit 1"}
]
```

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every line under "Pinned lines" still stand exactly once in its file, does the diff of `README.md` show exactly one changed line, does any test run `selfwind queue` without a home of its own, and does any test leave a child process behind.

Hand over: the plan file and git are the whole state.

Left out on purpose, with the reason:

- `selfwind run`, `selfwind ship`, `selfwind prove` and `selfwind session` take no line. They are hand tools for one step, and a human who types one while a queue builds the same plan is on their own.
- A queue that finds the line held does not wait for it. Whoever called it calls again: the owner, or the daemon of the next part on its next round.
- A holder that left between the claim and the knock is reported as busy once, without a name: the knock then finds nobody, and `busy` gets `null`. No test covers it, because a test cannot make a holder leave at exactly that moment. The next call finds the line free.
- No test covers a `claim` that rejects inside the queue command. The name of the line is always a valid one, so nothing makes it happen on purpose; the `catch` of `main` would print its message and give 1, as for any error of the queue itself.
- The line is per user, by the home directory, not per machine. Two users of one PC have two lines, and each has their own seats.
- On Linux and macOS the endpoint is an abstract socket by its name. Nothing here runs that: the suite has run on Windows only. macOS has no abstract sockets, so it needs its own answer. Both come with the part that takes Selfwind to the home server.
- The pid in the holder's line is for the human. Nothing here kills a holder.
- After the queue of this plan shipped it, the first queue that holds a line is the next one that starts.

Next plans, in order. Each is planned when its turn comes:

1. The daemon: the list of repos (`selfwind repos`), each with the branch it ships to, and `selfwind daemon`. It looks at every repo when it starts and every five minutes, takes the repos in turn with `selfwind queue --one` as a process of its own, skips a repo whose root is on another branch and says so, writes a log, and stops cleanly on Ctrl+C.
2. The signal: `selfwind add`, `answer`, `start` and `repos add` knock on the daemon's endpoint, so it starts within seconds.
3. One overview over all repos: `selfwind status --all`.
4. Selfwind builds in a folder of its own on the branch the repo ships to, so the folder the owner works in is left alone. The skip of a repo on another branch stays as a safeguard.

## Replaced

- readme-one-builder, replaced by 0023-readme-short: The line that one queue builds at a time now stands in docs/commands.md, which commands-lines holds.
