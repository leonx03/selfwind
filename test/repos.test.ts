import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addRepo, inspect, inspectAsync, loadRepos, readRepos, removeRepo, reposFile, sameRepo, writeRepos } from '../src/repos.ts';
import type { Repo } from '../src/repos.ts';
import { claim, endpointName } from '../src/endpoint.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const SUMMARY = 'repos | repos add [<path>...] | repos remove [<path>...]: the repos the daemon looks at';

interface Run { code: number | null; stdout: string; stderr: string }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

// A repo with one commit, on the branch `branch`.
function makeRepo(branch = 'trunk'): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-repos-'));
  git(root, ['init', '-q']);
  git(root, ['symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'a.txt'), 'a\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

function homeDir(): string {
  return mkdtempSync(join(tmpdir(), 'selfwind-repos-home-'));
}

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// Runs the real entry point with `home` as the home directory.
function cli(args: string[], cwd: string, home: string): Run {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function listLines(home: string, cwd: string): string[] {
  return cli(['repos'], cwd, home).stdout.trimEnd().split('\n').filter((l) => l !== '');
}

test('repos file: the list lives in .selfwind/repos.json of the home', () => {
  assert.equal(reposFile('/home/x'), join('/home/x', '.selfwind', 'repos.json'));
});

test('load: no file is an empty list, and a good list is read as it is', () => {
  assert.deepEqual(loadRepos(null), { repos: [], errors: [] });
  const list: Repo[] = [{ path: resolve('/a/one'), branch: 'main' }, { path: resolve('/a/two'), branch: 'dev' }];
  assert.deepEqual(loadRepos(JSON.stringify(list)), { repos: list, errors: [] });
});

test('load refuses: each bad shape gives its one error and no repos', () => {
  const cases: [string, string[]][] = [
    ['{', ['repo list: not valid JSON']],
    ['{}', ['repo list: must be a JSON array']],
    ['["x"]', ['repo #1: must be an object']],
    [JSON.stringify([{ path: '/a', branch: 'main', extra: 1 }]), ['repo #1: unknown field extra']],
    [JSON.stringify([{ path: '/a' }]), ['repo #1: missing field branch']],
    [JSON.stringify([{ branch: 'main' }]), ['repo #1: missing field path']],
    [JSON.stringify([{ path: '/a', branch: '' }]), ['repo #1: branch must be a name without spaces']],
    [JSON.stringify([{ path: '/a', branch: 'a b' }]), ['repo #1: branch must be a name without spaces']],
    [
      JSON.stringify([{ path: '/a', branch: 'main' }, { path: '/a', branch: 'dev' }]),
      ['repo #2: path is on the list twice'],
    ],
  ];
  for (const [text, errors] of cases) {
    assert.deepEqual(loadRepos(text), { repos: [], errors }, text);
  }
});

test('load refuses: a record with an error of its own is not compared for the path', () => {
  const text = JSON.stringify([{ path: '/a', branch: 'main' }, { path: '/a', branch: 'dev', extra: 1 }]);
  assert.deepEqual(loadRepos(text), { repos: [], errors: ['repo #2: unknown field extra'] });
});

test('load path: a path that is not absolute is refused', () => {
  assert.deepEqual(
    loadRepos(JSON.stringify([{ path: 'src/x', branch: 'main' }])),
    { repos: [], errors: ['repo #1: path must be an absolute path'] },
  );
});

test('read and write: what is written is read back, and no temp file stays', () => {
  const home = homeDir();
  try {
    assert.equal(existsSync(join(home, '.selfwind')), false);
    const list: Repo[] = [{ path: join(home, 'a'), branch: 'main' }, { path: join(home, 'b'), branch: 'dev' }];
    writeRepos(list, home);
    assert.equal(readFileSync(reposFile(home), 'utf8'), `${JSON.stringify(list, null, 2)}\n`);
    assert.deepEqual(readRepos(home), list);
    assert.deepEqual(readdirSync(join(home, '.selfwind')), ['repos.json']);
  } finally {
    removeDir(home);
  }
});

test('read throws: a list that does not load throws with the file and the errors', () => {
  const home = homeDir();
  try {
    mkdirSync(join(home, '.selfwind'));
    writeFileSync(reposFile(home), '{');
    assert.throws(
      () => readRepos(home),
      (err: Error) => err.message === `cannot read ${reposFile(home)}: repo list: not valid JSON`,
    );
  } finally {
    removeDir(home);
  }
});

test('same repo: case counts everywhere but on Windows', () => {
  assert.equal(sameRepo('C:\\A', 'c:\\a', 'win32'), true);
  assert.equal(sameRepo('/a/B', '/a/b', 'linux'), false);
  assert.equal(sameRepo('/a/b', '/a/b', 'linux'), true);
  assert.equal(sameRepo('/a/b', '/a/b', 'win32'), true);
});

test('add once: a repo that is on the list is refused, and a new one comes last', () => {
  const list: Repo[] = [{ path: '/a/R', branch: 'main' }];
  assert.deepEqual(addRepo(list, { path: '/a/R', branch: 'dev' }), { error: 'already on the list: /a/R ships to main' });
  assert.deepEqual(list, [{ path: '/a/R', branch: 'main' }]);
  assert.deepEqual(addRepo(list, { path: '/a/S', branch: 'dev' }), {
    repos: [{ path: '/a/R', branch: 'main' }, { path: '/a/S', branch: 'dev' }],
  });
});

test('remove: a repo that is on the list goes, and one that is not is an error', () => {
  const list: Repo[] = [{ path: '/a/R', branch: 'main' }, { path: '/a/S', branch: 'dev' }];
  assert.deepEqual(removeRepo(list, '/a/R'), { repos: [{ path: '/a/S', branch: 'dev' }] });
  assert.deepEqual(removeRepo(list, '/a/Z'), { error: 'not on the list: /a/Z' });
  assert.equal(list.length, 2);
});

test('inspect: the root and the branch of a repo, also from a directory inside it', () => {
  const root = makeRepo('trunk');
  try {
    for (const dir of [root, join(root, 'src')]) {
      const got = inspect(dir);
      if ('error' in got) throw new Error(got.error);
      assert.equal(sameRepo(got.root, root), true);
      assert.equal(got.branch, 'trunk');
    }
  } finally {
    removeDir(root);
  }
});

test('inspect no branch: a detached head is refused', () => {
  const root = makeRepo('trunk');
  try {
    git(root, ['checkout', '-q', '--detach']);
    const expected = resolve(git(root, ['rev-parse', '--show-toplevel']).trim());
    assert.deepEqual(inspect(root), { error: `no branch is checked out in ${expected}` });
  } finally {
    removeDir(root);
  }
});

test('inspect no repo: a directory that is no repo, or that does not exist, is refused', () => {
  const dir = homeDir();
  try {
    assert.deepEqual(inspect(dir), { error: `not a git repository: ${dir}` });
    const missing = join(dir, 'missing');
    assert.deepEqual(inspect(missing), { error: `not a git repository: ${missing}` });
  } finally {
    removeDir(dir);
  }
});

test('the repos command adds the repo you are in with its branch', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  const b = makeRepo('trunk');
  try {
    const added = cli(['repos', 'add'], a, home);
    assert.equal(added.code, 0, added.stderr);
    const line = added.stdout.split('\n')[0];
    const suffix = ': ships to trunk';
    assert.ok(line.startsWith('added ') && line.endsWith(suffix), line);
    assert.equal(sameRepo(line.slice('added '.length, -suffix.length), a), true);

    const one = listLines(home, a);
    assert.equal(one.length, 1);
    assert.ok(one[0].endsWith('  trunk'));

    const second = cli(['repos', 'add'], join(b, 'src'), home);
    assert.equal(second.code, 0, second.stderr);
    const two = listLines(home, a);
    assert.equal(two.length, 2);
    assert.equal(sameRepo(two[1].slice(0, -'  trunk'.length), b), true);
  } finally {
    removeDir(home);
    removeDir(a);
    removeDir(b);
  }
});

test('the repos command adds several paths and goes on after one that fails', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  const b = makeRepo('dev');
  const plain = homeDir();
  try {
    const r = cli(['repos', 'add', a, plain, b], home, home);
    assert.equal(r.code, 1);
    assert.ok(r.stderr.includes('not a git repository: '), r.stderr);
    const lines = listLines(home, home);
    assert.equal(lines.length, 2);
    assert.equal(sameRepo(lines[0].slice(0, -'  trunk'.length), a), true);
    assert.equal(sameRepo(lines[1].slice(0, -'  dev'.length), b), true);
  } finally {
    removeDir(home);
    removeDir(a);
    removeDir(b);
    removeDir(plain);
  }
});

test('the repos command refuses a repo twice', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    assert.equal(cli(['repos', 'add'], a, home).code, 0);
    const again = cli(['repos', 'add'], a, home);
    assert.equal(again.code, 1);
    assert.ok(again.stderr.includes('already on the list: '), again.stderr);
    assert.equal(listLines(home, a).length, 1);
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('the repos command removes a repo, also when its directory is gone', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    assert.equal(cli(['repos', 'add', a], home, home).code, 0);
    removeDir(a);
    const r = cli(['repos', 'remove', a], home, home);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trimEnd(), `removed ${resolve(a)}`);
    assert.equal(cli(['repos'], home, home).stdout.trim(), 'no repos');

    const missing = cli(['repos', 'remove', join(home, 'nope')], home, home);
    assert.equal(missing.code, 1);
    assert.ok(missing.stderr.startsWith('not on the list: '), missing.stderr);
  } finally {
    removeDir(home);
  }
});

test('the repos command removes the repo you are in, also from a directory inside it', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  const outside = homeDir();
  try {
    assert.equal(cli(['repos', 'add'], a, home).code, 0);
    const r = cli(['repos', 'remove'], join(a, 'src'), home);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(cli(['repos'], home, home).stdout.trim(), 'no repos');

    const none = cli(['repos', 'remove'], outside, home);
    assert.equal(none.code, 1);
    assert.ok(none.stderr.startsWith('not on the list: '), none.stderr);
  } finally {
    removeDir(home);
    removeDir(a);
    removeDir(outside);
  }
});

test('the repos command prints the error of a list that cannot be read', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    mkdirSync(join(home, '.selfwind'));
    writeFileSync(reposFile(home), '{');
    for (const args of [['repos'], ['repos', 'add'], ['repos', 'remove']]) {
      const r = cli(args, a, home);
      assert.equal(r.code, 1, args.join(' '));
      assert.ok(r.stderr.includes('cannot read '), r.stderr);
      assert.equal(readFileSync(reposFile(home), 'utf8'), '{');
    }
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('the repos command prints the error of a list that cannot be written', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    writeFileSync(join(home, '.selfwind'), 'not a directory');
    const r = cli(['repos', 'add'], a, home);
    assert.equal(r.code, 1);
    assert.notEqual(r.stderr.trim(), '');
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('the repos command exits 2 with its usage', () => {
  const home = homeDir();
  try {
    for (const args of [['repos', 'list'], ['repos', 'add', '--x'], ['repos', 'remove', '--x']]) {
      const r = cli(args, home, home);
      assert.equal(r.code, 2, args.join(' '));
      assert.ok(r.stderr.includes('usage: selfwind repos'), r.stderr);
    }
  } finally {
    removeDir(home);
  }
});

// Starts the real entry point without blocking this process; resolves when it has ended.
function runAsync(args: string[], cwd: string, home: string): Promise<Run> {
  const child = spawn(process.execPath, [CLI, ...args], {
    cwd,
    windowsHide: true,
    timeout: 30000,
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  let stdout = '';
  let stderr = '';
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.on('data', (d: string) => { stderr += d; });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('repos add tells the daemon: after a repo was added the daemon is knocked on', async () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  let knocks = 0;
  try {
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    if (holder === null) throw new Error('the daemon endpoint is taken');
    try {
      const r = await runAsync(['repos', 'add'], a, home);
      assert.equal(r.code, 0, r.stderr);
      const lines = r.stdout.trimEnd().split('\n');
      assert.equal(lines[lines.length - 1], 'the daemon looks at it now');
      assert.equal(knocks, 1);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('repos add without a daemon says how to start one', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    const r = cli(['repos', 'add'], a, home);
    assert.equal(r.code, 0, r.stderr);
    const lines = r.stdout.trimEnd().split('\n');
    assert.equal(lines[lines.length - 1], 'no daemon runs: start one with selfwind daemon');
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('repos add that adds nothing knocks on nobody', async () => {
  const home = homeDir();
  const plain = homeDir();
  let knocks = 0;
  try {
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    if (holder === null) throw new Error('the daemon endpoint is taken');
    try {
      const r = await runAsync(['repos', 'add'], plain, home);
      assert.equal(r.code, 1);
      assert.equal(knocks, 0);
      assert.equal(r.stdout.split('\n').some((l) => l.includes('daemon')), false, r.stdout);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(home);
    removeDir(plain);
  }
});

test('repos and repos remove knock on nobody', async () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  let knocks = 0;
  try {
    writeRepos([{ path: resolve(a), branch: 'trunk' }], home);
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    if (holder === null) throw new Error('the daemon endpoint is taken');
    try {
      const shown = await runAsync(['repos'], a, home);
      assert.equal(shown.code, 0, shown.stderr);
      const removed = await runAsync(['repos', 'remove', a], a, home);
      assert.equal(removed.code, 0, removed.stderr);
      assert.equal(knocks, 0);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('repos add prints only the message of a list that cannot be read', () => {
  const home = homeDir();
  const a = makeRepo('trunk');
  try {
    mkdirSync(join(home, '.selfwind'));
    writeFileSync(reposFile(home), '{');
    const r = cli(['repos', 'add'], a, home);
    assert.equal(r.code, 1);
    const lines = r.stderr.trimEnd().split('\n');
    assert.equal(lines.length, 1, r.stderr);
    assert.ok(lines[0].startsWith('cannot read '), r.stderr);
  } finally {
    removeDir(home);
    removeDir(a);
  }
});

test('selfwind with no arguments lists the summary of repos', () => {
  const home = homeDir();
  try {
    const r = cli([], home, home);
    assert.equal(r.code, 2);
    assert.ok(r.stderr.includes(SUMMARY), r.stderr);
  } finally {
    removeDir(home);
  }
});

test('inspect async: gives what inspect gives in every case', async () => {
  const root = makeRepo('trunk');
  const detached = makeRepo('trunk');
  const plain = mkdtempSync(join(tmpdir(), 'selfwind-repos-plain-'));
  try {
    mkdirSync(join(root, 'src'), { recursive: true });
    git(detached, ['checkout', '-q', '--detach']);
    for (const dir of [root, join(root, 'src'), detached, plain, join(plain, 'no-such-dir')]) {
      assert.deepEqual(await inspectAsync(dir), inspect(dir));
    }
    const got = await inspectAsync(detached);
    assert.ok('error' in got && got.error.startsWith('no branch is checked out in '));
  } finally {
    for (const dir of [root, detached, plain]) removeDir(dir);
  }
});
