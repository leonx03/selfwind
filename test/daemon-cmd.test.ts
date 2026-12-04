import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { branchOf, logFile, runQueue } from '../src/cmd/daemon.ts';
import { append, ledgerFile, read, summary } from '../src/ledger.ts';
import type { Session } from '../src/ledger.ts';
import { claim, endpointName, knock } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';
import { inspect, readRepos, sameRepo, writeRepos } from '../src/repos.ts';
import { suiteText } from '../src/attach.ts';
import { keepReading } from '../src/readings.ts';
import { seatFile } from '../src/seats.ts';
import { escapeHtml } from '../src/board.ts';
import { statusOf } from '../src/status.ts';
import { readQuestions, writeQuestions } from '../src/align.ts';
import type { Question } from '../src/align.ts';
import { BOARD_PORT, boardDirs, boardPort, intakeServer, notStarted } from '../src/cmd/daemon.ts';
import { intakeFile } from '../src/intake.ts';
import { createServer } from 'node:net';
import { removeDir } from './fixtures/rm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const TWO_LEVELS: [string, string][] = [['haiku', 'low'], ['sonnet', 'high']];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
const WHEN_IT_RUNS_LINE = 'no repos on the list: add one with selfwind repos add';

interface Run { code: number | null; stdout: string; stderr: string }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan of one checkpoint c1, one task `task` and one criterion. Done when `done` and its commit is `commit`.
function planFor(task: string, done = false, commit = 'abc1234'): string {
  const tasks = [{ id: task, checkpoint: 'c1', title: `Task ${task}`, owns: [`src/${task}.js`, `test/${task}.test.js`], waits: [], why: 'test' }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: done ? 'done' : 'open', commit: done ? commit : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: `${task}-run`, task, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${task} returns`, `test/${task}.test.js`],
    mutation: { file: `src/${task}.js`, intent: 'return two', find: done ? 'return 1;' : '', replace: done ? 'return 2;' : '' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    `# Plan ${task}`, '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-daemon-repo-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

async function withRepo(files: Record<string, string>, body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo(files);
  try {
    await body(root);
  } finally {
    removeDir(root);
  }
}

// The config the carry uses, and the same values as the repo's config file, which ship reads.
function settings(over: Partial<Config> = {}, ladder: [string, string][] = TWO_LEVELS): { config: Config; files: Record<string, string> } {
  const config: Config = { ...defaults(), ladder, suite: OK_SUITE, ...over };
  const file = { ladder: config.ladder, suite: config.suite, gates: config.gates, release: config.release };
  return { config, files: { 'selfwind.config.json': `${JSON.stringify(file, null, 2)}\n` } };
}

function cliEnv(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

// Starts the command without blocking this process. Ends by itself or is killed after 30 s.
function spawnCli(args: string[], cwd: string, home: string): { child: ChildProcess; done: Promise<Run> } {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, windowsHide: true, timeout: 30000, env: cliEnv(home) });
  let stdout = '';
  let stderr = '';
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.on('data', (d: string) => { stderr += d; });
  const done = new Promise<Run>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  return { child, done };
}

async function runCli(args: string[], cwd: string, home: string): Promise<Run> {
  return spawnCli(args, cwd, home).done;
}

function homeDir(): string {
  return mkdtempSync(join(tmpdir(), 'selfwind-daemon-home-'));
}

// Makes plan `id` done on a branch selfwind/<id>, as a session would leave it, and checks the first branch out again.
function shipOnBranch(root: string, id: string, task: string): void {
  const first = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', `${id}.md`), planFor(task));
  git(root, ['add', '--', `plans/${id}.md`]);
  git(root, ['commit', '-q', '-m', `plan ${id}`]);
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
  writeFileSync(join(root, 'plans', `${id}.md`), planFor(task, true, head));
  git(root, ['add', '--', `plans/${id}.md`]);
  git(root, ['commit', '-q', '-m', `done ${id}`]);
  git(root, ['checkout', '-q', first]);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Polls until `cond` holds, and throws when it has not come true within `ms`.
async function waitUntil(cond: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`the condition did not come true within ${ms} ms`);
    await pause(50);
  }
}

// Waits for `p`, and throws when it has not settled within `ms`.
async function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('log file: the log lives in .selfwind/daemon.log of the home', () => {
  const home = join(tmpdir(), 'selfwind-daemon-where');
  assert.equal(logFile(home), join(home, '.selfwind', 'daemon.log'));
});

test('branch of: the branch of a repo, and null where there is none', async () => {
  const plain = tempDir('selfwind-daemon-plain-');
  try {
    await withRepo({ 'README.md': 'x\n' }, async (repo) => {
      git(repo, ['checkout', '-q', '-b', 'trunk']);
      assert.equal(branchOf(repo), 'trunk');
      git(repo, ['checkout', '-q', '--detach']);
      assert.equal(branchOf(repo), null);
      assert.equal(branchOf(plain), null);
      assert.equal(branchOf(join(plain, 'not-here')), null);
    });
  } finally {
    removeDir(plain);
  }
});

test('run lines: output lines come as they are printed, error lines apart, and the exit code comes back', async () => {
  const dir = tempDir('selfwind-daemon-lines-');
  const repo = tempDir('selfwind-daemon-lines-repo-');
  try {
    const script = join(dir, 'lines.mjs');
    writeFileSync(script, [
      "process.stdout.write('queue a\\n\\n');",
      "process.stderr.write('warn 1\\n');",
      'setTimeout(() => {',
      "  process.stdout.write('shipped a\\n');",
      "  process.stdout.write('last without break');",
      '  process.exitCode = 4;',
      '}, 300);',
      '',
    ].join('\n'));
    const seen: string[] = [];
    const times: number[] = [];
    const result = await runQueue({ path: repo, branch: 'main' }, new AbortController().signal, (line) => {
      seen.push(line);
      times.push(Date.now());
    }, [process.execPath, script]);
    assert.deepEqual(result, { code: 4, out: ['queue a', 'shipped a', 'last without break'], err: ['warn 1'] });
    assert.deepEqual(seen, ['queue a', 'shipped a', 'last without break']);
    assert.ok(times[1] - times[0] >= 150, `the second line came ${times[1] - times[0]} ms after the first`);
  } finally {
    removeDir(dir);
    removeDir(repo);
  }
});

test('run in the repo: the command runs in the directory of the repo with the environment of the caller', async () => {
  const dir = tempDir('selfwind-daemon-env-');
  const repo = tempDir('selfwind-daemon-env-repo-');
  const script = join(dir, 'where.mjs');
  writeFileSync(script, 'process.stdout.write(`${process.cwd()}\\n${process.env.SELFWIND_DAEMON_TEST}\\n`);\n');
  process.env.SELFWIND_DAEMON_TEST = 'set by the test';
  try {
    const result = await runQueue({ path: repo, branch: 'main' }, new AbortController().signal, () => {}, [process.execPath, script]);
    assert.equal(result.code, 0);
    assert.equal(result.out.length, 2, result.out.join('\n'));
    const [where, value] = result.out;
    assert.equal(realpathSync(where).toLowerCase(), realpathSync(repo).toLowerCase());
    assert.equal(value, 'set by the test');
  } finally {
    delete process.env.SELFWIND_DAEMON_TEST;
    removeDir(dir);
    removeDir(repo);
  }
});

test('run abort: an abort ends the child and the child of the child', async () => {
  const dir = tempDir('selfwind-daemon-abort-');
  const repo = tempDir('selfwind-daemon-abort-repo-');
  const innerPidFile = join(dir, 'inner.pid');
  const outerPidFile = join(dir, 'outer.pid');
  const inner = join(dir, 'inner.mjs');
  const outer = join(dir, 'outer.mjs');
  writeFileSync(inner, [
    "import { writeFileSync } from 'node:fs';",
    `writeFileSync(${JSON.stringify(innerPidFile)}, String(process.pid));`,
    'setTimeout(() => {}, 30000);',
    '',
  ].join('\n'));
  writeFileSync(outer, [
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    `writeFileSync(${JSON.stringify(outerPidFile)}, String(process.pid));`,
    `spawn(process.execPath, [${JSON.stringify(inner)}], { stdio: 'ignore' });`,
    "process.stdout.write('queue a\\n');",
    'setTimeout(() => {}, 30000);',
    '',
  ].join('\n'));

  const ac = new AbortController();
  const seen: string[] = [];
  const run = runQueue({ path: repo, branch: 'main' }, ac.signal, (line) => { seen.push(line); }, [process.execPath, outer]);
  run.catch(() => {});
  const pids: number[] = [];
  try {
    await waitUntil(() => existsSync(outerPidFile) && existsSync(innerPidFile) && seen.includes('queue a'), 15000);
    pids.push(Number(readFileSync(outerPidFile, 'utf8')), Number(readFileSync(innerPidFile, 'utf8')));
    ac.abort();
    const result = await within(run, 5000, 'the aborted run');
    assert.ok(result.out.includes('queue a'), result.out.join('\n'));
    await pause(300);
    for (const pid of pids) assert.equal(alive(pid), false, `pid ${pid} is still alive`);
  } finally {
    ac.abort();
    for (const pid of pids) {
      if (alive(pid)) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // it ended in the meantime
        }
      }
    }
    await run.catch(() => {});
    removeDir(dir);
    removeDir(repo);
  }
});

test('run rejects: a directory that does not exist rejects', async () => {
  const gone = join(tmpdir(), `selfwind-daemon-gone-${process.pid}-${Date.now()}`);
  assert.equal(existsSync(gone), false);
  await assert.rejects(runQueue({ path: gone, branch: 'main' }, new AbortController().signal, () => {}, [process.execPath, '-e', '']));
});

test('the daemon with no repos says so, logs it and ends', async () => {
  const home = homeDir();
  try {
    const r = await runCli(['daemon', '--once'], home, home);
    assert.equal(r.code, 0, r.stderr);
    const lines = r.stdout.trimEnd().split('\n');
    assert.equal(lines.length, 3, r.stdout);
    assert.ok(lines[0].startsWith('daemon started: pid '), lines[0]);
    assert.equal(lines[1], WHEN_IT_RUNS_LINE);
    assert.equal(lines[2], 'daemon stopped');

    const logged = readFileSync(logFile(home), 'utf8').trimEnd().split('\n');
    assert.equal(logged.length, 3, logged.join('\n'));
    for (const line of logged) assert.match(line, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /);
    assert.deepEqual(logged.map((line) => line.replace(/^\S+ /, '')), lines);

    const again = await claim(endpointName(home, 'daemon'), { info: () => '' });
    assert.ok(again, 'the endpoint is given back when the daemon ends');
    await again.close();
  } finally {
    removeDir(home);
  }
});

test('the daemon ships a plan of a repo on its list', async () => {
  const home = homeDir();
  const s = settings();
  try {
    await withRepo(s.files, async (root) => {
      shipOnBranch(root, 'a', 'a1');
      const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
      writeRepos([{ path: root, branch }], home);

      const r = await runCli(['daemon', '--once'], root, home);
      assert.equal(r.code, 0, r.stderr);
      const lines = r.stdout.split('\n');
      assert.ok(lines.includes(`${root}: queue a`), r.stdout);
      assert.ok(lines.some((l) => l.startsWith(`${root}: shipped a `)), r.stdout);
      const states = Object.fromEntries(statusOf(root).map((p) => [p.id, p.state]));
      assert.equal(states.a, 'Shipped');
    });
  } finally {
    removeDir(home);
  }
});

test('the daemon skips a repo that is on another branch', async () => {
  const home = homeDir();
  const s = settings();
  try {
    await withRepo(s.files, async (root) => {
      shipOnBranch(root, 'a', 'a1');
      const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
      writeRepos([{ path: root, branch: 'other' }], home);

      const r = await runCli(['daemon', '--once'], root, home);
      assert.equal(r.code, 0, r.stderr);
      assert.ok(r.stdout.includes(`skipped ${root}: on ${branch}, ships to other`), r.stdout);
      assert.equal(r.stdout.split('\n').some((l) => l.includes('queue a')), false, r.stdout);
      git(root, ['rev-parse', '--verify', '--quiet', 'refs/heads/selfwind/a']);
    });
  } finally {
    removeDir(home);
  }
});

test('a second daemon refuses: only one runs per home', async () => {
  const home = homeDir();
  const empty = tempDir('selfwind-daemon-empty-');
  let holder: Held | null = null;
  try {
    holder = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1' });
    assert.ok(holder, 'the test holds the endpoint');
    const r = await runCli(['daemon', '--once'], empty, home);
    assert.equal(r.code, 1, r.stderr);
    assert.equal(r.stderr, 'the daemon is already running: pid 1\n');
    assert.equal(r.stdout, '');
    assert.equal(existsSync(logFile(home)), false);
  } finally {
    await holder?.close();
    removeDir(home);
    removeDir(empty);
  }
});

test('a second daemon without a name: a first one that gives an empty line is still running', async () => {
  const home = homeDir();
  const empty = tempDir('selfwind-daemon-empty-');
  let holder: Held | null = null;
  try {
    holder = await claim(endpointName(home, 'daemon'), { info: () => '' });
    assert.ok(holder, 'the test holds the endpoint');
    const r = await runCli(['daemon', '--once'], empty, home);
    assert.equal(r.stderr, 'the daemon is already running\n');
    assert.equal(r.code, 1);
  } finally {
    await holder?.close();
    removeDir(home);
    removeDir(empty);
  }
});

test('knock: a knock makes the daemon look at once', async () => {
  const home = homeDir();
  const repo = makeRepo({ 'README.md': 'x\n' });
  let child: ChildProcess | null = null;
  try {
    let out = '';
    const started = spawn(process.execPath, [CLI, 'daemon'], { cwd: home, windowsHide: true, timeout: 30000, env: cliEnv(home) });
    child = started;
    started.stdout?.setEncoding('utf8');
    started.stdout?.on('data', (d: string) => { out += d; });
    started.stderr?.setEncoding('utf8');
    await waitUntil(() => out.includes(WHEN_IT_RUNS_LINE), 15000);

    writeRepos([{ path: repo, branch: 'other' }], home);
    const answer = await knock(endpointName(home, 'daemon'));
    assert.equal(answer, `pid ${started.pid}`);
    await waitUntil(() => out.split('\n').some((l) => l.startsWith('skipped ')), 5000);
  } finally {
    // The child works in the home, so it must be gone before the directory is removed.
    const daemon = child;
    if (daemon !== null && daemon.exitCode === null) {
      const exited = new Promise<void>((resolve) => { daemon.once('exit', () => resolve()); });
      daemon.kill();
      await within(exited, 10000, 'the killed daemon').catch(() => {});
    }
    removeDir(home);
    removeDir(repo);
  }
});

test('the daemon command exits 2 with its usage', async () => {
  const home = homeDir();
  const empty = tempDir('selfwind-daemon-empty-');
  let holder: Held | null = null;
  try {
    holder = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1' });
    assert.ok(holder, 'the test holds the endpoint');
    for (const args of [['daemon', 'x'], ['daemon', '--once', 'x'], ['daemon', '--twice']]) {
      const r = await runCli(args, empty, home);
      assert.equal(r.code, 2, `${args.join(' ')}: ${r.stderr}`);
      assert.ok(r.stderr.includes('usage: selfwind daemon [--once]'), r.stderr);
    }
  } finally {
    await holder?.close();
    removeDir(home);
    removeDir(empty);
  }
});

test('selfwind with no arguments lists the summary of daemon', async () => {
  const home = homeDir();
  const empty = tempDir('selfwind-daemon-empty-');
  try {
    const r = await runCli([], empty, home);
    assert.equal(r.code, 2, r.stderr);
    assert.ok(
      r.stderr.includes('daemon [--once]: keep the line moving in every repo on the list'),
      r.stderr,
    );
  } finally {
    removeDir(home);
    removeDir(empty);
  }
});

// Starts `selfwind daemon` without --once, with the given board port. Its stdout is read through out(); the caller stops it.
function startDaemonCli(home: string, port: string, timeoutMs = 60000): { child: ChildProcess; out: () => string } {
  const child = spawn(process.execPath, [CLI, 'daemon'], { cwd: home, windowsHide: true, timeout: timeoutMs, env: { ...cliEnv(home), SELFWIND_BOARD_PORT: port } });
  let stdout = '';
  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', () => {});
  return { child, out: () => stdout };
}

// Ends a daemon from startDaemonCli and waits for it to exit.
async function stopDaemon(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => { child.once('exit', () => resolve()); });
  child.kill();
  await within(exited, 30000, 'the killed daemon').catch(() => {});
}

// The address of the board, once the daemon has printed its line.
async function boardUrl(out: () => string): Promise<string> {
  await waitUntil(() => /^board: http:\/\/127\.0\.0\.1:\d+\/$/m.test(out()), 60000);
  const m = /^board: (http:\/\/127\.0\.0\.1:\d+\/)$/m.exec(out());
  if (m === null) throw new Error('no board line');
  return m[1] ?? '';
}

function unescapeHtml(text: string): string {
  return text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// The (repo, id, state) of each card of a board fragment, as sorted JSON rows.
function cardTuples(html: string): string[] {
  const rows: string[] = [];
  for (const m of html.matchAll(/<article class="card"([^>]*)>/g)) {
    const field = (name: string): string => unescapeHtml(new RegExp(` ${name}="([^"]*)"`).exec(m[1] ?? '')?.[1] ?? '');
    rows.push(JSON.stringify([field('data-repo'), field('data-id'), field('data-state')]));
  }
  return rows.sort();
}

// The (repo, id, state) of each plan that `selfwind status --all` prints, as sorted JSON rows.
function statusTuples(text: string): string[] {
  const rows: string[] = [];
  let repo = '';
  for (const line of text.split('\n')) {
    if (line === '' || line.startsWith('daemon:') || line.startsWith('builder:')) continue;
    if (!line.startsWith(' ')) {
      repo = line.slice(0, line.lastIndexOf('  '));
      continue;
    }
    const m = /^ {2}(Needs answer|Ready|Building) +(\S+)/.exec(line);
    if (m !== null) rows.push(JSON.stringify([repo, m[2] ?? '', m[1] ?? '']));
  }
  return rows.sort();
}

// Reads the events of an open event stream, one data text at a time.
function eventsOf(body: ReadableStream<Uint8Array>): { next(): Promise<string>; close(): Promise<void> } {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  return {
    async next(): Promise<string> {
      for (;;) {
        const end = buf.indexOf('\n\n');
        if (end >= 0) {
          const block = buf.slice(0, end);
          buf = buf.slice(end + 2);
          const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          if (data !== '') return data;
          continue;
        }
        const { value, done } = await reader.read();
        if (done || value === undefined) throw new Error('the event stream ended');
        buf += decoder.decode(value, { stream: true });
      }
    },
    close: () => reader.cancel(),
  };
}

async function untilEvent(events: { next(): Promise<string> }, text: string): Promise<string> {
  for (;;) {
    const data = await events.next();
    if (data.includes(text)) return data;
  }
}

test('board port: SELFWIND_BOARD_PORT gives the port of the board, 4747 when unset or blank', () => {
  assert.equal(BOARD_PORT, 4747);
  assert.deepEqual(boardPort({}), { port: 4747 });
  assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: '' }), { port: 4747 });
  assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: '   ' }), { port: 4747 });
  assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: '0' }), { port: 0 });
  assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: ' 80 ' }), { port: 80 });
  assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: '65535' }), { port: 65535 });
  const error = { error: 'SELFWIND_BOARD_PORT must be a whole number from 0 to 65535' };
  for (const v of ['65536', '-1', 'x', '4.5']) assert.deepEqual(boardPort({ SELFWIND_BOARD_PORT: v }), error, v);
});

test('board dirs: the board watches the .selfwind folder and the plans folder of each listed repo', () => {
  const home = homeDir();
  const a = tempDir('selfwind-daemon-dir-a-');
  const b = tempDir('selfwind-daemon-dir-b-');
  try {
    writeRepos([{ path: a, branch: 'main' }, { path: b, branch: 'main' }], home);
    assert.deepEqual(boardDirs(home), [join(home, '.selfwind'), join(a, 'plans'), join(b, 'plans')]);
    writeFileSync(join(home, '.selfwind', 'repos.json'), '{');
    assert.deepEqual(boardDirs(home), [join(home, '.selfwind')]);
  } finally {
    removeDir(home);
    removeDir(a);
    removeDir(b);
  }
});

test('board not started: a board that cannot start gives one line that names the cause', () => {
  assert.equal(
    notStarted({ error: 'SELFWIND_BOARD_PORT must be a whole number from 0 to 65535' }, 4747),
    'board not started: SELFWIND_BOARD_PORT must be a whole number from 0 to 65535',
  );
  const taken = Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });
  assert.equal(notStarted(taken, 5123), 'board not started: port 5123 is taken; set SELFWIND_BOARD_PORT to another port');
  assert.equal(notStarted(new Error('nope'), 4747), 'board not started: nope');
});

test('board entry: the daemon prints the board address and the board shows the plans of status --all', async () => {
  const home = homeDir();
  const a = makeRepo({ 'plans/0001-a.goal.txt': 'Make a thing: more words\n', 'plans/0002-b.goal.txt': 'Second goal\n' });
  const b = makeRepo({ 'plans/0001-c.goal.txt': 'Third goal\n' });
  let child: ChildProcess | null = null;
  try {
    writeQuestions(a, '0002-b', [{ id: 'q1', question: 'Which way?', recommendation: 'This way', answer: null, asked_at: 0, answered_at: null }]);
    git(b, ['branch', 'selfwind/0001-c']);
    writeRepos([{ path: a, branch: 'other' }, { path: b, branch: 'other' }], home);

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);

    const page = await (await fetch(url)).text();
    assert.ok(page.includes('new EventSource('), 'the page subscribes to the events');

    const board = cardTuples(await (await fetch(new URL('board', url))).text());
    const status = await runCli(['status', '--all'], home, home);
    assert.equal(status.code, 0, status.stderr);
    assert.equal(board.length, 3, board.join('\n'));
    assert.deepEqual(board, statusTuples(status.stdout));

    const only = cardTuples(await (await fetch(new URL(`board?repo=${encodeURIComponent(a)}`, url))).text());
    assert.equal(only.length, 2, only.join('\n'));
    for (const row of only) assert.equal((JSON.parse(row) as string[])[0], a);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(a);
    removeDir(b);
  }
});

test('board live: a goal file written into plans/ of a listed repo reaches an open page as a Ready card', async () => {
  const home = homeDir();
  const repo = makeRepo({ 'plans/0001-x.goal.txt': 'Old goal\n' });
  let child: ChildProcess | null = null;
  let events: ReturnType<typeof eventsOf> | null = null;
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    events = eventsOf((await fetch(new URL('events', url))).body as ReadableStream<Uint8Array>);

    const first = await within(events.next(), 10000, 'the first event');
    assert.ok(first.includes('data-id="0001-x"'), first);
    assert.equal(first.includes('0009-new'), false);

    writeFileSync(join(repo, 'plans', '0009-new.goal.txt'), 'New goal\n');
    const live = await within(untilEvent(events, 'data-id="0009-new" data-state="Ready"'), 10000, 'the live card');
    assert.ok(live.includes('data-id="0009-new" data-state="Ready"'), live);
  } finally {
    if (events !== null) await events.close().catch(() => {});
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(repo);
  }
});

test('board taken: a daemon whose port for the board is taken says so and still ships a ready plan', async () => {
  const home = homeDir();
  const s = settings();
  const root = makeRepo(s.files);
  const holder = createServer();
  let child: ChildProcess | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      holder.once('error', reject);
      holder.listen(0, '127.0.0.1', () => resolve());
    });
    const port = (holder.address() as { port: number }).port;

    shipOnBranch(root, 'a', 'a1');
    const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    writeRepos([{ path: root, branch }], home);

    const started = startDaemonCli(home, String(port));
    child = started.child;
    const want = `board not started: port ${port} is taken; set SELFWIND_BOARD_PORT to another port`;
    await waitUntil(() => {
      const lines = started.out().split('\n');
      return lines.includes(want) && lines.some((l) => l.startsWith(`${root}: shipped a `));
    }, 60000);
    assert.equal(started.out().split('\n').some((l) => l.startsWith('board: http')), false, started.out());
  } finally {
    if (child !== null) await stopDaemon(child);
    await new Promise<void>((resolve) => { holder.close(() => resolve()); });
    removeDir(home);
    removeDir(root);
  }
});

test('board answer entry: an answer posted as the board page posts it is written, the card leaves Needs answer and the daemon wakes to ship', { timeout: 230000 }, async () => {
  const home = homeDir();
  const r = makeRepo(settings().files);
  const s = makeRepo({ 'README.md': 'x\n' });
  let child: ChildProcess | null = null;
  let events: ReturnType<typeof eventsOf> | null = null;
  try {
    shipOnBranch(r, 'a', 'a1');
    const rBranch = git(r, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    const sBranch = git(s, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    writeQuestions(r, 'a', [{ id: 'q1', question: 'Ship it?', recommendation: 'yes', answer: null, asked_at: 0, answered_at: null }]);
    const questions = join(r, 'plans', 'a.questions.json');
    const ledger = join(r, '.selfwind', 'ledger.jsonl');
    writeRepos([{ path: r, branch: rBranch }, { path: s, branch: 'other' }], home);

    const started = startDaemonCli(home, '0', 200000);
    child = started.child;
    const url = await boardUrl(started.out);
    const skipped = `skipped ${s}: on ${sBranch}, ships to other`;
    await waitUntil(() => started.out().split('\n').includes(skipped), 60000);

    const page = await (await fetch(url)).text();
    const m = /<meta name="selfwind-token" content="([0-9a-f]{64})">/.exec(page);
    assert.ok(m !== null, 'the page carries the token');
    const token = m[1] ?? '';
    const origin = url.slice(0, -1);
    events = eventsOf((await fetch(new URL('events', url))).body as ReadableStream<Uint8Array>);
    const first = await within(events.next(), 10000, 'the first event');
    assert.ok(first.includes('data-id="a" data-state="Needs answer"'), first);

    const body = JSON.stringify({ repo: r, plan: 'a', question: 'q1', accept: true });
    const before = readFileSync(questions, 'utf8');
    const denied = await fetch(new URL('answer', url), { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body });
    assert.equal(denied.status, 403);
    assert.equal(readFileSync(questions, 'utf8'), before);
    assert.equal(existsSync(ledger), false);

    const posted = await fetch(new URL('answer', url), { method: 'POST', headers: { Origin: origin, 'X-Selfwind-Token': token, 'Content-Type': 'application/json' }, body });
    assert.equal(posted.status, 200);
    const reply = await posted.json() as { ok: boolean; said: string };
    assert.equal(reply.ok, true);
    assert.ok(reply.said.startsWith('answered a q1; ready a'), reply.said);

    const q1 = readQuestions(r, 'a').find((q) => q.id === 'q1');
    assert.equal(q1?.answer, 'yes');
    assert.equal(typeof q1?.answered_at, 'number');
    const lines = readFileSync(ledger, 'utf8').split('\n').filter((l) => l !== '');
    assert.equal(lines.length, 1, lines.join('\n'));
    const entry = JSON.parse(lines[0] ?? '{}') as { kind: string; plan: string; what: string };
    assert.equal(entry.kind, 'touch');
    assert.equal(entry.plan, 'a');
    assert.equal(entry.what, 'answer q1');

    const gone = (async (): Promise<string> => {
      for (;;) {
        const data = await events!.next();
        if (!data.includes('data-id="a" data-state="Needs answer"')) return data;
      }
    })();
    await within(gone, 10000, 'an event without the card in Needs answer');

    // Read in this process: `selfwind status --all` knocks the daemon, which would wake it and spoil the proof below.
    assert.notEqual(statusOf(r).find((p) => p.id === 'a')?.state, 'Needs answer');

    // The daemon is still alive and idle, so the ship below can only come from the wake.
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    const shipped = `${r}: shipped a `;
    await waitUntil(() => started.out().split('\n').some((l) => l.startsWith(shipped)), 60000);

    // `status --all` knocks the daemon (overview.ts), which starts a round: it runs only after the ship is seen.
    const status = await runCli(['status', '--all'], home, home);
    assert.equal(status.code, 0, status.stderr);
    const rows = statusTuples(status.stdout).map((t) => JSON.parse(t) as string[]);
    assert.equal(rows.some((row) => row[1] === 'a' && row[2] === 'Needs answer'), false, status.stdout);
  } finally {
    if (events !== null) await events.close().catch(() => {});
    if (child !== null) await stopDaemon(child);
    // The queue run that the daemon started may still hold R for a moment after the daemon is gone.
    for (const dir of [home, r, s]) {
      for (let tries = 0; ; tries++) {
        try { removeDir(dir); break; } catch (e) {
          if (tries >= 20) throw e;
          await new Promise<void>((resolve) => { setTimeout(resolve, 500); });
        }
      }
    }
  }
});

test('board plan entry: through the daemon, GET /plan gives the ledger numbers and the escaped plan of a listed plan, the goal without numbers, and refuses an unlisted repo and a bad id', { timeout: 120000 }, async () => {
  const home = homeDir();
  const a = makeRepo({ 'plans/0001-a.md': planFor('t1').replace('Test goal.', 'Ship <b>it</b> & more.'), 'plans/0002-b.goal.txt': 'Make <i>this</i>.\n' });
  const unlisted = mkdtempSync(join(tmpdir(), 'selfwind-daemon-unlisted-'));
  let child: ChildProcess | null = null;
  try {
    writeRepos([{ path: a, branch: 'other' }], home);
    const session = (plan: string, tokens: number, at: number): Session => ({
      kind: 'session', at, plan, checkpoint: 'c1', task: 't1', role: 'builder', seat: 'seat', model: 'haiku', effort: 'low',
      in: tokens, out: 0, cache_read: 0, cache_write: 0, wall_ms: 1000, outcome: 'ok',
    });
    const ledger = ledgerFile(a);
    append(ledger, session('0001-a', 1200, 1));
    append(ledger, session('0001-a', 3400, 2));
    append(ledger, { kind: 'touch', at: 3, plan: '0001-a', what: 'answer q1' });
    append(ledger, session('0009-z', 999, 4));
    const s = summary(read(ledger), '0001-a');

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);

    const planRes = await fetch(`${url}plan?repo=${encodeURIComponent(a)}&id=0001-a`);
    const planBody = await planRes.text();
    assert.equal(planRes.status, 200, planBody);
    assert.ok((planRes.headers.get('content-type') ?? '').includes('text/html'));
    assert.ok(planBody.includes('<h2 class="plan-title"><span class="plan-no">#1</span> Plan t1</h2>'), planBody);
    assert.ok(planBody.includes('Ready'), planBody);
    assert.ok(planBody.includes(`data-num="tokens">${s.tokens.toLocaleString('en-US')}<`), planBody);
    assert.ok(planBody.includes(`data-num="sessions">${s.sessions}<`), planBody);
    assert.ok(planBody.includes(`data-num="touches">${s.touches}<`), planBody);
    assert.ok(planBody.includes('<p>Ship &lt;b&gt;it&lt;/b&gt; &amp; more.</p>'), planBody);
    assert.equal(planBody.includes('<b>'), false, planBody);

    const goalRes = await fetch(`${url}plan?repo=${encodeURIComponent(a)}&id=0002-b`);
    const goalBody = await goalRes.text();
    assert.equal(goalRes.status, 200, goalBody);
    assert.ok(goalBody.includes('Make &lt;i&gt;this&lt;/i&gt;.'), goalBody);
    assert.ok(goalBody.includes('No numbers yet'), goalBody);
    assert.equal(goalBody.includes('data-num'), false, goalBody);

    const unlistedRes = await fetch(`${url}plan?repo=${encodeURIComponent(unlisted)}&id=0001-a`);
    assert.equal(unlistedRes.status, 404);
    assert.ok((await unlistedRes.text()).startsWith('not on the repo list: '));

    const badRes = await fetch(`${url}plan?repo=${encodeURIComponent(a)}&id=..%2Fx`);
    assert.equal(badRes.status, 400);
    assert.equal(await badRes.text(), 'invalid plan id: ../x');
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(a);
    removeDir(unlisted);
  }
});

test('board seats entry: through the real daemon, the board shows a seat as selfwind seats prints it, not read yet without a reading, and nothing inside a seat directory', { timeout: 120000 }, async () => {
  const home = homeDir();
  const empty = mkdtempSync(join(tmpdir(), 'selfwind-daemon-empty-'));
  const alphaDir = join(home, '.selfwind', 'seats', 'alpha');
  const betaDir = join(home, '.selfwind', 'seats', 'beta');
  const a = makeRepo({ 'plans/0001-a.goal.txt': 'Goal A\n' });
  let child: ChildProcess | null = null;
  try {
    for (const dir of [alphaDir, betaDir]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'marker.txt'), 'inside-the-seat\n');
    }
    writeFileSync(seatFile(home), JSON.stringify([
      { name: 'alpha', harness: 'claude-code', dir: alphaDir },
      { name: 'beta', harness: 'claude-code', dir: betaDir },
    ]));
    keepReading({ seat: 'alpha', at: Date.now() - 300000, five_hour: { used: 0.3, resetsAt: Date.now() - 60000 }, seven_day: { used: 0.42, resetsAt: Date.now() + 3 * 86400000 } }, home);
    writeRepos([{ path: a, branch: 'other' }], home);

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);

    const cli = await runCli(['seats'], empty, home);
    assert.equal(cli.code, 0, cli.stderr);
    const lines = cli.stdout.split(/\r?\n/);
    const alphaLine = lines.find((l) => l.startsWith('alpha ')) ?? '';
    const betaLine = lines.find((l) => l.startsWith('beta ')) ?? '';
    const m = /week (\d+)% \(resets ([^)]+)\)/.exec(alphaLine);
    assert.ok(m !== null, cli.stdout);
    const P = m?.[1] ?? '';
    const R = m?.[2] ?? '';
    assert.ok(betaLine.includes('0 tokens in window'), cli.stdout);

    const board = await (await fetch(new URL('board', url))).text();
    assert.ok(board.includes(`<span class="seat-week">week ${P}%</span>`), board);
    assert.ok(board.includes(escapeHtml(`week resets ${R}`)), board);
    assert.ok(board.includes('5h reset since'), board);
    const start = board.indexOf('data-seat="beta"');
    assert.ok(start >= 0, board);
    const betaRow = board.slice(start, board.indexOf('</section>', start));
    assert.ok(betaRow.includes('not read yet'), betaRow);
    assert.equal(betaRow.includes('aria-valuenow'), false, betaRow);
    assert.equal(board.includes('inside-the-seat'), false);
    assert.equal(board.includes(alphaDir), false);
    assert.equal(board.includes(betaDir), false);
    assert.equal(board.includes(escapeHtml(alphaDir)), false);
    assert.equal(board.includes(escapeHtml(betaDir)), false);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(empty);
    removeDir(a);
  }
});

// Posts one request of the intake routes as the board page does: its origin and its token.
async function intakePost(url: string, token: string, route: string, body: unknown): Promise<{ status: number; reply: Record<string, unknown> }> {
  const res = await fetch(new URL(`intake/${route}`, url), {
    method: 'POST',
    headers: { Origin: url.slice(0, -1), 'X-Selfwind-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, reply: await res.json() as Record<string, unknown> };
}

// The token the board page carries.
async function tokenOf(url: string): Promise<string> {
  const page = await (await fetch(url)).text();
  const m = /<meta name="selfwind-token" content="([0-9a-f]{64})">/.exec(page);
  assert.ok(m !== null, 'the page carries the token');
  return m?.[1] ?? '';
}

test('board intake entry: through the real daemon, the intake routes refuse a post without the page token and an unlisted repo, list a waiting direction, and a cancel removes it and writes no goal', { timeout: 120000 }, async () => {
  const home = homeDir();
  const repo = makeRepo({ 'README.md': 'x\n' });
  const unlisted = tempDir('selfwind-daemon-unlisted-');
  let child: ChildProcess | null = null;
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), JSON.stringify([{ id: 'w1', repo, idea: 'Add a thing', state: 'waiting', direction: 'Goal: a thing', answer: null, plans: [], error: null, at: 1 }]));

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    const token = await tokenOf(url);

    const denied = await fetch(new URL('intake/list', url), { method: 'POST', headers: { Origin: url.slice(0, -1), 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(denied.status, 403);

    const listed = await intakePost(url, token, 'list', {});
    assert.equal(listed.status, 200, JSON.stringify(listed.reply));
    const intakes = listed.reply.intakes as { id: string; direction: string | null }[];
    assert.deepEqual(intakes.map((x) => [x.id, x.direction]), [['w1', 'Goal: a thing']]);
    assert.ok((listed.reply.repos as { path: string }[]).some((r) => r.path === repo));

    const unknown = await intakePost(url, token, 'new', { repo: unlisted, idea: 'Nope' });
    assert.equal(unknown.status, 409);
    assert.ok(String(unknown.reply.reason).includes('list'), JSON.stringify(unknown.reply));

    const cancelled = await intakePost(url, token, 'cancel', { id: 'w1' });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.reply));
    const after = await intakePost(url, token, 'list', {});
    assert.deepEqual(after.reply.intakes, []);
    assert.equal(existsSync(join(repo, 'plans')), false);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(repo);
    removeDir(unlisted);
  }
});

test('board intake restart: a daemon that starts settles the records the last one left, and a waiting direction is still listed after a second daemon starts on the same home', { timeout: 120000 }, async () => {
  const home = homeDir();
  const repo = makeRepo({ 'README.md': 'x\n' });
  let child: ChildProcess | null = null;
  let second: ChildProcess | null = null;
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), JSON.stringify([
      { id: 'run1', repo, idea: 'Run', state: 'running', direction: null, answer: null, plans: [], error: null, at: 1 },
      { id: 'wr1', repo, idea: 'Write', state: 'writing', direction: 'Goal: write', answer: 'yes', plans: [], error: null, at: 2 },
      { id: 'wa1', repo, idea: 'Wait', state: 'waiting', direction: 'Goal: waits', answer: null, plans: [], error: null, at: 3 },
    ]));

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    const token = await tokenOf(url);
    const first = await intakePost(url, token, 'list', {});
    const recs = first.reply.intakes as { id: string; state: string; direction: string | null; error: string | null }[];
    const run = recs.find((x) => x.id === 'run1');
    const wr = recs.find((x) => x.id === 'wr1');
    const wa = recs.find((x) => x.id === 'wa1');
    assert.equal(run?.state, 'failed');
    assert.equal(wr?.state, 'waiting');
    assert.ok(String(wr?.error).includes('give the yes again'), JSON.stringify(wr));
    assert.equal(wa?.state, 'waiting');
    assert.equal(wa?.direction, 'Goal: waits');

    await stopDaemon(child);
    child = null;

    const again = startDaemonCli(home, '0');
    second = again.child;
    const url2 = await boardUrl(again.out);
    const token2 = await tokenOf(url2);
    const listed = await intakePost(url2, token2, 'list', {});
    const left = (listed.reply.intakes as { id: string; state: string; direction: string | null }[]).find((x) => x.id === 'wa1');
    assert.equal(left?.state, 'waiting');
    assert.equal(left?.direction, 'Goal: waits');
  } finally {
    if (child !== null) await stopDaemon(child);
    if (second !== null) await stopDaemon(second);
    removeDir(home);
    removeDir(repo);
  }
});

test('board intake unreadable: a daemon whose intake.json does not read logs that the intake records were not read, still starts its board, and refuses a list with a reason that names intake.json', { timeout: 120000 }, async () => {
  const home = homeDir();
  const repo = makeRepo({ 'README.md': 'x\n' });
  let child: ChildProcess | null = null;
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), '{');

    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    assert.ok(started.out().split('\n').some((l) => l.startsWith('intake records not read: ')), started.out());

    const token = await tokenOf(url);
    const listed = await intakePost(url, token, 'list', {});
    assert.equal(listed.status, 409, JSON.stringify(listed.reply));
    assert.ok(String(listed.reply.reason).includes('intake.json'), JSON.stringify(listed.reply));
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(repo);
  }
});

test('daemon intake stop: stopping the intake server aborts the running intake session and waits until it has settled, leaving its record running for recovery', { timeout: 60000 }, async () => {
  const home = homeDir();
  const repo = makeRepo({ 'selfwind.config.json': '{"models":{"intake":[["haiku","low"]]}}\n' });
  let aborted = false;
  let markCalled: () => void = () => {};
  const called = new Promise<void>((resolve) => { markCalled = resolve; });
  const start = (opts: { signal?: AbortSignal }): Promise<{ ok: boolean; text: string; timedOut: boolean; limited: boolean; resetAt: number | null; usage: { in: number; out: number; cache_read: number; cache_write: number }; wallMs: number }> => {
    markCalled();
    return new Promise((resolve) => {
      opts.signal?.addEventListener('abort', () => {
        aborted = true;
        resolve({ ok: false, text: '', timedOut: false, limited: false, resetAt: null, usage: { in: 0, out: 0, cache_read: 0, cache_write: 0 }, wallMs: 1 });
      }, { once: true });
    });
  };
  const server = intakeServer(home, { wake: () => {}, log: () => {}, start });
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    const reply = await server.handle('new', { repo, idea: 'Make it' });
    assert.ok('intake' in reply, JSON.stringify(reply));
    assert.equal(reply.intake.state, 'running');

    await within(called, 10000, 'the intake session');
    await within(server.stop(), 2000, 'the stop of the intake server');
    assert.equal(aborted, true);
    const records = JSON.parse(readFileSync(intakeFile(home), 'utf8')) as { state: string }[];
    assert.deepEqual(records.map((x) => x.state), ['running']);

    // A session that waits for a seat ends at the stop too, and the process of the intake server then exits on its own.
    append(ledgerFile(repo), { kind: 'limit', at: Date.now(), seat: 'default', until: Date.now() + 3600000 });
    const daemonUrl = pathToFileURL(join(ROOT, 'src', 'cmd', 'daemon.ts')).href;
    const code = [
      `const { intakeServer } = await import(${JSON.stringify(daemonUrl)});`,
      `const server = intakeServer(${JSON.stringify(home)}, { wake: () => {}, log: () => {}, start: async () => { console.log('session'); throw new Error('no session'); } });`,
      `const reply = await server.handle('new', { repo: ${JSON.stringify(repo)}, idea: 'Wait' });`,
      `console.log(reply.ok ? reply.intake.state : reply.reason);`,
      `await new Promise((r) => setTimeout(r, 300));`,
      `await server.stop();`,
      `console.log('stopped');`,
    ].join('\n');
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { windowsHide: true });
    let out = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => { out += d; });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', () => {});
    try {
      const exited = new Promise<number | null>((resolve) => { child.once('exit', (exitCode) => resolve(exitCode)); });
      assert.equal(await within(exited, 30000, 'the exit of the intake server process'), 0);
      assert.equal(out, 'running\nstopped\n');
    } finally {
      if (child.exitCode === null) child.kill();
    }
  } finally {
    removeDir(home);
    removeDir(repo);
  }
});

// A POST to an attach route of the board, with the page's origin and token.
async function attachPost(url: string, token: string, route: string, body: unknown): Promise<{ status: number; reply: Record<string, unknown> }> {
  const res = await fetch(new URL(`attach/${route}`, url), {
    method: 'POST',
    headers: { Origin: url.slice(0, -1), 'X-Selfwind-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, reply: await res.json() as Record<string, unknown> };
}

test('board attach entry: through the real daemon, a plain folder is refused, a fresh repo is checked and attached in one commit, its tab appears and the wake makes the daemon ship a plan in it', { timeout: 120000 }, async () => {
  const home = homeDir();
  const plain = tempDir('selfwind-daemon-attach-plain-');
  const repo = makeRepo({ '.gitignore': 'node_modules/\n', 'package.json': '{"type":"module","scripts":{"test":"node --test"}}\n' });
  const root = inspect(repo);
  assert.ok(!('error' in root));
  let child: ChildProcess | null = null;
  try {
    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    const token = await tokenOf(url);

    const refused = await attachPost(url, token, 'check', { path: plain });
    assert.equal(refused.status, 409);
    assert.ok(String(refused.reply.reason).startsWith('not a git repository: '), JSON.stringify(refused.reply));

    const checked = await attachPost(url, token, 'check', { path: repo });
    assert.equal(checked.status, 200, JSON.stringify(checked.reply));
    assert.equal(checked.reply.branch, root.branch);
    assert.deepEqual(checked.reply.suite, process.platform === 'win32' ? ['cmd', '/c', 'npm', 'test'] : ['npm', 'test']);
    assert.deepEqual(checked.reply.adds, ['selfwind.config.json', '.gitignore', 'AGENTS.md']);

    shipOnBranch(repo, 'a', 'a1');
    const oldHead = git(repo, ['rev-parse', 'HEAD']).trim();

    const added = await attachPost(url, token, 'add', { path: repo, suite: suiteText(OK_SUITE) });
    assert.equal(added.status, 200, JSON.stringify(added.reply));
    const commit = String(added.reply.commit);
    assert.equal(git(repo, ['rev-list', '--count', `${oldHead}..${commit}`]).trim(), '1');
    const names = git(repo, ['show', '--name-only', '--format=', commit]).split('\n').filter((n) => n !== '').sort();
    assert.deepEqual(names, ['.gitignore', 'AGENTS.md', 'selfwind.config.json']);
    assert.deepEqual(JSON.parse(git(repo, ['show', `${commit}:selfwind.config.json`])).suite, OK_SUITE);

    const listed = readRepos(home);
    assert.equal(listed.length, 1);
    assert.ok(sameRepo(listed[0]?.path ?? '', root.root));

    const tabTitle = `title="${root.root}"`;
    const tabDeadline = Date.now() + 60000;
    let tabFound = false;
    while (!tabFound && Date.now() < tabDeadline) {
      const html = unescapeHtml(await (await fetch(new URL('board', url))).text());
      tabFound = html.includes(tabTitle);
      if (!tabFound) await pause(200);
    }
    assert.ok(tabFound, 'the board shows a tab titled with the attached repo');

    await waitUntil(() => started.out().split('\n').some((l) => l.startsWith(`${root.root}: shipped a `)), 60000);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(repo);
    removeDir(plain);
  }
});

test('short names entry: through the real daemon, a card shows #number and title without its id, and the panel title shows #number while its meta line keeps the id', { timeout: 120000 }, async () => {
  const home = homeDir();
  const repo = makeRepo({ 'plans/0044-attach-a-repo.goal.txt': 'Attach a repo from the board. Today a plan id is long\n', 'plans/0045-b.md': planFor('t1') });
  let child: ChildProcess | null = null;
  try {
    writeRepos([{ path: repo, branch: 'other' }], home);
    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);

    const boardBody = await (await fetch(`${url}board`)).text();
    assert.ok(boardBody.includes('<h3 class="title"><span class="plan-no">#44</span> Attach a repo from the board</h3>'), boardBody);
    const cardStart = boardBody.lastIndexOf('<article class="card"', boardBody.indexOf('data-id="0044-attach-a-repo"'));
    const openEnd = boardBody.indexOf('>', cardStart) + 1;
    assert.equal(boardBody.slice(openEnd, boardBody.indexOf('</article>', openEnd)).includes('0044-attach'), false, boardBody);

    const planRes = await fetch(`${url}plan?repo=${encodeURIComponent(repo)}&id=0045-b`);
    const planBody = await planRes.text();
    assert.equal(planRes.status, 200, planBody);
    assert.ok(planBody.includes('<h2 class="plan-title"><span class="plan-no">#45</span> Plan t1</h2>'), planBody);
    assert.ok(planBody.includes('<span class="id">0045-b</span>'), planBody);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(repo);
  }
});

test('ticket reply entry: through the real daemon, a reply posted as the board page posts it is kept in the replies file and listed in the panel, and a post without the token is refused', { timeout: 120000 }, async () => {
  const home = homeDir();
  const a = makeRepo({ 'plans/0001-a.goal.txt': 'Goal A\n' });
  let child: ChildProcess | null = null;
  try {
    writeRepos([{ path: a, branch: 'other' }], home);
    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    const origin = url.slice(0, -1);
    const page = await (await fetch(url)).text();
    const m = /<meta name="selfwind-token" content="([0-9a-f]{64})">/.exec(page);
    assert.ok(m !== null, 'the page carries the token');
    const token = m[1] ?? '';
    const body = JSON.stringify({ repo: a, plan: '0001-a', text: 'Keep <i>it</i> small.' });
    const repliesFile = join(a, 'plans', '0001-a.replies.json');

    const denied = await fetch(new URL('reply', url), { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body });
    assert.equal(denied.status, 403);
    assert.equal(existsSync(repliesFile), false);

    const posted = await fetch(new URL('reply', url), { method: 'POST', headers: { Origin: origin, 'X-Selfwind-Token': token, 'Content-Type': 'application/json' }, body });
    assert.equal(posted.status, 200);
    const reply = await posted.json() as { ok: boolean };
    assert.equal(reply.ok, true);
    const kept = JSON.parse(readFileSync(repliesFile, 'utf8')) as Array<{ text: string }>;
    assert.equal(kept.length, 1);
    assert.equal(kept[0]?.text, 'Keep <i>it</i> small.');

    const panel = await (await fetch(`${url}plan?repo=${encodeURIComponent(a)}&id=0001-a`)).text();
    assert.ok(panel.includes('class="replies"'), panel);
    assert.ok(panel.includes('Keep &lt;i&gt;it&lt;/i&gt; small.'), panel);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(a);
  }
});

test('board image entry: through the real daemon, a reply with an image posted as the board page posts it is kept outside git, shown in the panel, served full size, and never logged', { timeout: 120000 }, async () => {
  const home = homeDir();
  const a = makeRepo({ 'plans/0001-a.goal.txt': 'Goal A\n' });
  let child: ChildProcess | null = null;
  try {
    // A repo with no .gitignore of its own: the attachments folder must keep its images out of git by itself.
    git(a, ['rm', '-q', '.gitignore']);
    git(a, ['commit', '-q', '-m', 'no ignore']);
    writeRepos([{ path: a, branch: 'other' }], home);
    const started = startDaemonCli(home, '0');
    child = started.child;
    const url = await boardUrl(started.out);
    const origin = url.slice(0, -1);
    const page = await (await fetch(url)).text();
    const m = /<meta name="selfwind-token" content="([0-9a-f]{64})">/.exec(page);
    assert.ok(m !== null, 'the page carries the token');
    const token = m[1] ?? '';
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
    const data = png.toString('base64');
    const body = JSON.stringify({ repo: a, plan: '0001-a', text: 'See <i>this</i>.', images: [{ type: 'image/png', data }] });
    const repliesFile = join(a, 'plans', '0001-a.replies.json');
    const attachments = join(a, '.selfwind', 'attachments');

    // Refused: without the token nothing is written.
    const denied = await fetch(new URL('reply', url), { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body });
    assert.equal(denied.status, 403);
    assert.equal(existsSync(repliesFile), false);
    assert.equal(existsSync(attachments), false);

    // Kept: the reply ends with the image's full path, and that file holds the posted bytes.
    const posted = await fetch(new URL('reply', url), { method: 'POST', headers: { Origin: origin, 'X-Selfwind-Token': token, 'Content-Type': 'application/json' }, body });
    assert.equal(posted.status, 200);
    assert.equal((await posted.json() as { ok: boolean }).ok, true);
    const kept = JSON.parse(readFileSync(repliesFile, 'utf8')) as Array<{ text: string; at: number }>;
    assert.equal(kept.length, 1);
    const lines = (kept[0]?.text ?? '').split('\n');
    const line = lines[lines.length - 1] ?? '';
    assert.ok(line.startsWith('Image: '), kept[0]?.text);
    const path = line.slice('Image: '.length);
    assert.ok(path.includes(join('.selfwind', 'attachments', '0001-a')), path);
    assert.deepEqual(readFileSync(path), png);

    // Outside git: no line of the status names an attachment.
    const status = git(a, ['status', '--porcelain', '--untracked-files=all']);
    assert.equal(status.split('\n').some((l) => l.includes('.selfwind/attachments')), false, status);

    // Shown and served: the panel holds the image as a link, and its src gives the bytes back.
    const panel = await (await fetch(`${url}plan?repo=${encodeURIComponent(a)}&id=0001-a`)).text();
    assert.ok(panel.includes('<img src="/attachment?'), panel);
    const src = panel.slice(panel.indexOf('<img src="/attachment?')).split('"')[1] ?? '';
    assert.ok(src.includes(`name=reply-${kept[0]?.at}-1.png`), src);
    const shot = await fetch(new URL(src.replaceAll('&amp;', '&'), url));
    assert.equal(shot.status, 200);
    assert.equal(shot.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await shot.arrayBuffer()), png);

    // Never logged: the daemon log does not hold the image's data.
    const log = existsSync(logFile(home)) ? readFileSync(logFile(home), 'utf8') : '';
    assert.equal(log.includes(data), false);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(a);
  }
});

test('board image intake entry: through the real daemon, a new idea with an image posted as the board page posts it is kept under the intake folder outside git and listed with its Image line', { timeout: 120000 }, async (t) => {
  const gitDir = (process.env.PATH ?? '').split(delimiter).find((dir) => dir !== '' && (existsSync(join(dir, 'git')) || existsSync(join(dir, 'git.exe'))));
  if (gitDir === undefined) return t.skip('no git on PATH');
  if (['claude', 'claude.exe', 'claude.cmd', 'claude.bat'].some((name) => existsSync(join(gitDir, name)))) return t.skip('a claude stands beside git');
  const home = homeDir();
  const a = makeRepo({ 'plans/0001-a.goal.txt': 'Goal A\n' });
  let child: ChildProcess | null = null;
  try {
    // A repo with no .gitignore of its own: the intake folder must keep its images out of git by itself.
    git(a, ['rm', '-q', '.gitignore']);
    git(a, ['commit', '-q', '-m', 'no ignore']);
    writeRepos([{ path: a, branch: 'other' }], home);
    // Only the directory of git is on PATH, so no claude can start the intake.
    const env: NodeJS.ProcessEnv = { HOME: home, USERPROFILE: home, PATH: gitDir, SELFWIND_BOARD_PORT: '0' };
    if (process.env.SystemRoot !== undefined) env.SystemRoot = process.env.SystemRoot;
    child = spawn(process.execPath, [CLI, 'daemon'], { cwd: home, windowsHide: true, timeout: 60000, env });
    let stdout = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => { stdout += d; });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', () => {});
    const url = await boardUrl(() => stdout);
    const token = await tokenOf(url);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
    const posted = await intakePost(url, token, 'new', { repo: a, idea: 'Add a thing', images: [{ type: 'image/png', data: png.toString('base64') }] });
    assert.equal(posted.reply.ok, true, JSON.stringify(posted.reply));

    // Kept and listed: the record's idea ends with the Image line of its file, and that file holds the posted bytes.
    const listed = await intakePost(url, token, 'list', {});
    const intakes = listed.reply.intakes as Array<{ id: string; idea: string }>;
    assert.equal(intakes.length, 1);
    const file = join(a, '.selfwind', 'attachments', `intake-${intakes[0]?.id ?? ''}`, 'idea-1.png');
    assert.equal(intakes[0]?.idea, `Add a thing\n\nImage: ${file}`);
    assert.deepEqual(readFileSync(file), png);

    // Outside git: no line of the status names an attachment.
    const status = git(a, ['status', '--porcelain', '--untracked-files=all']);
    assert.equal(status.split('\n').some((l) => l.includes('.selfwind/attachments')), false, status);
  } finally {
    if (child !== null) await stopDaemon(child);
    removeDir(home);
    removeDir(a);
  }
});

test('remove dir held: a repo folder that a process holds for 8 s is removed once the process ends', { skip: process.platform !== 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-daemon-repo-'));
  let child: ChildProcess | null = null;
  try {
    const script = "require('node:fs').writeFileSync('ready', ''); setTimeout(() => {}, 8000);";
    const held = spawn(process.execPath, ['-e', script], { cwd: dir, stdio: 'ignore', windowsHide: true });
    child = held;
    await waitUntil(() => existsSync(join(dir, 'ready')), 30000);
    removeDir(dir);
    assert.equal(existsSync(dir), false);
  } finally {
    const holder = child;
    if (holder !== null && holder.exitCode === null && holder.signalCode === null) {
      const exited = new Promise<void>((resolve) => { holder.once('exit', () => resolve()); });
      holder.kill();
      await within(exited, 30000, 'the held process').catch(() => {});
    }
    removeDir(dir);
  }
});
