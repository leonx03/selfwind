import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { branchOf, logFile, runQueue } from '../src/cmd/daemon.ts';
import { claim, endpointName, knock } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';
import { writeRepos } from '../src/repos.ts';
import { statusOf } from '../src/status.ts';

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

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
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
