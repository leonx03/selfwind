import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENTS_SECTION, attachRepo, checkRepo, npmTest, suiteText, suiteWords } from '../src/attach.ts';
import { loadConfig } from '../src/config.ts';
import { inspect, readRepos, reposFile, writeRepos } from '../src/repos.ts';

function run(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false, windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

// A repo with one commit holding the given files, and a remote-free config.
function makeRepo(dir: string, files: Record<string, string>): void {
  run(dir, ['init', '-q', '-b', 'main']);
  run(dir, ['config', 'user.name', 'Test Person']);
  run(dir, ['config', 'user.email', 'test@example.test']);
  run(dir, ['config', 'core.autocrlf', 'false']);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  run(dir, ['add', '-A']);
  run(dir, ['commit', '-q', '--allow-empty', '-m', 'init']);
}

// Runs the body with a fresh folder for the repo and a fresh home, then removes both.
function withDirs(body: (dir: string, home: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'attach-repo-'));
  const home = mkdtempSync(join(tmpdir(), 'attach-home-'));
  try {
    body(dir, home);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
}

function rootOf(dir: string): string {
  const found = inspect(dir);
  if ('error' in found) throw new Error(found.error);
  return found.root;
}

test('attach check found: the suite, remote, branch and files to add', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'package.json': '{"scripts":{"test":"node --test"}}\n' });
    run(dir, ['remote', 'add', 'origin', 'https://example.test/repo.git']);
    const win = checkRepo(home, { path: dir }, 'win32');
    assert.ok(win.ok);
    assert.deepEqual(win.suite, ['cmd', '/c', 'npm', 'test']);
    assert.equal(win.suiteText, 'cmd /c npm test');
    assert.equal(win.suiteFrom, 'package.json');
    const linux = checkRepo(home, { path: dir }, 'linux');
    assert.ok(linux.ok);
    assert.deepEqual(linux.suite, ['npm', 'test']);
    assert.equal(linux.remote, 'https://example.test/repo.git');
    assert.equal(linux.branch, 'main');
    assert.deepEqual(linux.adds, ['selfwind.config.json', '.gitignore', 'AGENTS.md']);
  });
});

test('attach check found: the default no test specified script gives no suite', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'package.json': '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}\n' });
    const reply = checkRepo(home, { path: dir }, 'linux');
    assert.ok(reply.ok);
    assert.equal(reply.suite, null);
    assert.equal(reply.suiteFrom, null);
  });
});

test('attach check refused: bodies that are not a path as text', () => {
  withDirs((dir, home) => {
    makeRepo(dir, {});
    for (const body of [null, {}, { path: '' }, { path: 3 }]) {
      assert.deepEqual(checkRepo(home, body), { ok: false, reason: 'the request names path, and suite as text' });
    }
    assert.deepEqual(attachRepo(home, { path: dir, suite: 3 }, () => assert.fail('woken')), {
      ok: false,
      reason: 'the request names path, and suite as text',
    });
  });
});

test('attach check refused: a relative path and a missing folder', () => {
  withDirs((dir, home) => {
    assert.deepEqual(checkRepo(home, { path: 'relative/dir' }), {
      ok: false,
      reason: 'type the full path of the folder, like C:/src/my-repo',
    });
    const missing = join(dir, 'missing');
    const reply = checkRepo(home, { path: missing });
    assert.equal(reply.ok, false);
    assert.ok(!reply.ok && reply.reason.startsWith(`no folder at ${missing}: `));
  });
});

test('attach check refused: a plain folder that is not a git repo', () => {
  withDirs((dir, home) => {
    let woke = 0;
    const check = checkRepo(home, { path: dir });
    assert.equal(check.ok, false);
    assert.ok(!check.ok && check.reason.startsWith('not a git repository: '));
    assert.ok(!check.ok && check.reason.includes('git init'));
    const attach = attachRepo(home, { path: dir }, () => woke++);
    assert.deepEqual(attach, check);
    assert.equal(woke, 0);
  });
});

test('attach check refused: a detached HEAD has no branch', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    const root = rootOf(dir);
    run(dir, ['checkout', '-q', '--detach']);
    const reply = checkRepo(home, { path: dir });
    assert.equal(reply.ok, false);
    assert.equal(
      !reply.ok && reply.reason,
      `no branch is checked out in ${root}: check out the branch your changes land on, then try again.`,
    );
  });
});

test('attach check refused: a repo list that does not parse', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(reposFile(home), '{');
    let woke = 0;
    const reply = attachRepo(home, { path: dir }, () => woke++);
    assert.equal(reply.ok, false);
    assert.ok(!reply.ok && reply.reason.startsWith('cannot read the repo list: cannot read '));
    assert.equal(woke, 0);
    assert.equal(readFileSync(reposFile(home), 'utf8'), '{');
    assert.equal(run(dir, ['status', '--porcelain']), '');
  });
});

test('attach check refused: a repo already on the list', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    const root = rootOf(dir);
    writeRepos([{ path: root, branch: 'main' }], home);
    const reply = checkRepo(home, { path: dir });
    assert.equal(reply.ok, false);
    assert.ok(!reply.ok && reply.reason.startsWith('already on the list: '));
    assert.ok(!reply.ok && reply.reason.endsWith(': it has its own tab on the board'));
  });
});

test('attach check refused: a config that does not read', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'selfwind.config.json': '{' });
    const reply = attachRepo(home, { path: dir }, () => assert.fail('woken'));
    assert.equal(reply.ok, false);
    const root = rootOf(dir);
    assert.ok(!reply.ok && reply.reason.startsWith(`selfwind.config.json in ${root} does not read: `));
    assert.equal(readFileSync(join(dir, 'selfwind.config.json'), 'utf8'), '{');
    assert.equal(run(dir, ['status', '--porcelain']), '');
    assert.equal(existsSync(reposFile(home)), false);
  });
});

test('attach check kept: the suite, the ignore line and the section are found', () => {
  for (const line of ['.selfwind/', '.selfwind', '/.selfwind/', '  /.selfwind  ']) {
    withDirs((dir, home) => {
      makeRepo(dir, {
        'selfwind.config.json': '{"suite":["node","--test"]}\n',
        'AGENTS.md': '# Repo\n\n## Selfwind\n',
        '.gitignore': `node_modules\n${line}\n`,
      });
      const reply = checkRepo(home, { path: dir }, 'win32');
      assert.ok(reply.ok, line);
      assert.deepEqual(reply.suite, ['node', '--test']);
      assert.equal(reply.suiteFrom, 'selfwind.config.json');
      assert.deepEqual(reply.adds, [], line);
    });
  }
});

test('attach check kept: a gitignore with only a similar line adds it', () => {
  withDirs((dir, home) => {
    makeRepo(dir, {
      'selfwind.config.json': '{"suite":["node","--test"]}\n',
      'AGENTS.md': '# Repo\n\n## Selfwind\n',
      '.gitignore': '.selfwind/x\n',
    });
    const reply = checkRepo(home, { path: dir });
    assert.ok(reply.ok);
    assert.deepEqual(reply.adds, ['.gitignore']);
  });
});

test('attach check remote: origin, the only remote, or none', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    const none = checkRepo(home, { path: dir });
    assert.ok(none.ok);
    assert.equal(none.remote, null);
  });
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    run(dir, ['remote', 'add', 'upstream', 'https://example.test/up.git']);
    const reply = checkRepo(home, { path: dir });
    assert.ok(reply.ok);
    assert.equal(reply.remote, 'https://example.test/up.git');
  });
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    run(dir, ['remote', 'add', 'aaa', 'https://example.test/aaa.git']);
    run(dir, ['remote', 'add', 'origin', 'https://example.test/origin.git']);
    const reply = checkRepo(home, { path: dir });
    assert.ok(reply.ok);
    assert.equal(reply.remote, 'https://example.test/origin.git');
  });
});

test('attach check fallback: a null config suite falls back to scripts.test', () => {
  withDirs((dir, home) => {
    makeRepo(dir, {
      'selfwind.config.json': '{"suite":null}\n',
      'package.json': '{"scripts":{"test":"node --test"}}\n',
    });
    const reply = checkRepo(home, { path: dir }, 'linux');
    assert.ok(reply.ok);
    assert.deepEqual(reply.suite, ['npm', 'test']);
    assert.equal(reply.suiteFrom, 'package.json');
    assert.ok(reply.adds.includes('selfwind.config.json'));
  });
});

test('attach check fallback: a package.json that does not parse or has an empty test gives no suite', () => {
  for (const text of ['{', '{"scripts":{"test":""}}']) {
    withDirs((dir, home) => {
      makeRepo(dir, { 'package.json': `${text}\n` });
      const reply = checkRepo(home, { path: dir }, 'linux');
      assert.ok(reply.ok);
      assert.equal(reply.suite, null);
      assert.equal(reply.suiteFrom, null);
      assert.equal(reply.suiteText, '');
    });
  }
});

test('attach suite words: blank text gives no words and quotes keep spaces', () => {
  assert.deepEqual(suiteWords(''), []);
  assert.deepEqual(suiteWords('  \t '), []);
  assert.deepEqual(suiteWords('a  "b c"  d'), ['a', 'b c', 'd']);
  assert.equal(suiteText(['a', 'b c', 'd']), 'a "b c" d');
  assert.deepEqual(suiteWords(suiteText(['node', '--test'])), ['node', '--test']);
});

test('attach add commit: the three files go in one commit and the list holds the repo', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n', '.gitignore': 'node_modules', 'AGENTS.md': '# Repo' });
    const before = run(dir, ['rev-parse', 'HEAD']).trim();
    let woke = 0;
    const reply = attachRepo(home, { path: dir, suite: 'node --test' }, () => woke++);
    assert.equal(reply.ok, true);
    if (!reply.ok) return;
    const head = run(dir, ['rev-parse', 'HEAD']).trim();
    assert.notEqual(head, before);
    assert.equal(run(dir, ['rev-list', '--count', `${before}..HEAD`]).trim(), '1');
    assert.deepEqual(run(dir, ['show', '--name-only', '--format=', 'HEAD']).trim().split('\n').sort(), [
      '.gitignore',
      'AGENTS.md',
      'selfwind.config.json',
    ]);
    assert.equal(run(dir, ['status', '--porcelain']), '');
    assert.deepEqual(loadConfig(readFileSync(join(dir, 'selfwind.config.json'), 'utf8')).config?.suite, ['node', '--test']);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), 'node_modules\n.selfwind/\n');
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), `# Repo\n\n${AGENTS_SECTION}`);
    assert.deepEqual(readRepos(home), [{ path: reply.root, branch: 'main' }]);
    assert.equal(woke, 1);
    assert.equal(reply.commit, head);
    assert.equal(reply.said, `attached ${reply.root}: ships to main, committed ${head.slice(0, 7)}`);
  });
});

test('attach add typed suite: a quoted path with a space is written as its words', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    const typed = '"C:/Program Files/node.exe" -e 0';
    const reply = attachRepo(home, { path: dir, suite: typed }, () => {});
    assert.equal(reply.ok, true);
    const suite = loadConfig(readFileSync(join(dir, 'selfwind.config.json'), 'utf8')).config?.suite;
    assert.deepEqual(suite, ['C:/Program Files/node.exe', '-e', '0']);
    assert.equal(suiteText(suite ?? []), typed);
  });
  withDirs((dir, home) => {
    makeRepo(dir, { 'package.json': '{"scripts":{"test":"node --test"}}\n' });
    const reply = attachRepo(home, { path: dir, suite: '   ' }, () => {});
    assert.equal(reply.ok, true);
    const suite = loadConfig(readFileSync(join(dir, 'selfwind.config.json'), 'utf8')).config?.suite;
    assert.deepEqual(suite, npmTest());
  });
});

test('attach add no suite: a repo with no test command is refused and nothing is written', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n' });
    let woke = 0;
    const reply = attachRepo(home, { path: dir }, () => woke++);
    assert.equal(reply.ok, false);
    assert.ok(!reply.ok && reply.reason.startsWith('no test command: '));
    assert.equal(existsSync(join(dir, 'selfwind.config.json')), false);
    assert.equal(run(dir, ['status', '--porcelain']), '');
    assert.deepEqual(readRepos(home), []);
    assert.equal(woke, 0);
  });
});

test('attach add failed commit: a failing commit leaves the repo and the list as they were', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n', '.gitignore': 'node_modules\n', 'package.json': '{"scripts":{"test":"node --test"}}\n' });
    writeFileSync(join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n');
    let woke = 0;
    const reply = attachRepo(home, { path: dir }, () => woke++);
    assert.equal(reply.ok, false);
    assert.ok(!reply.ok && reply.reason.startsWith('the commit failed and nothing was changed: '));
    assert.equal(existsSync(join(dir, 'AGENTS.md')), false);
    assert.equal(existsSync(join(dir, 'selfwind.config.json')), false);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), 'node_modules\n');
    assert.equal(run(dir, ['status', '--porcelain']), '');
    assert.deepEqual(readRepos(home), []);
    assert.equal(woke, 0);
  });
});

test('attach add files: an existing config keeps its other keys and AGENTS.md is the section', () => {
  withDirs((dir, home) => {
    makeRepo(dir, {
      'selfwind.config.json': '{"suite":null,"window_ms":1000}\n',
      'package.json': '{"scripts":{"test":"node --test"}}\n',
    });
    const reply = attachRepo(home, { path: dir, suite: 'node --test' }, () => {});
    assert.equal(reply.ok, true);
    const raw = JSON.parse(readFileSync(join(dir, 'selfwind.config.json'), 'utf8'));
    assert.deepEqual(raw, { suite: ['node', '--test'], window_ms: 1000 });
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), AGENTS_SECTION);
  });
});

test('attach add unchanged: a repo that has all three needs no commit and is still listed', () => {
  withDirs((dir, home) => {
    makeRepo(dir, {
      'selfwind.config.json': '{"suite":["node","--test"]}\n',
      '.gitignore': '.selfwind/\n',
      'AGENTS.md': '## Selfwind\n',
    });
    const before = run(dir, ['rev-parse', 'HEAD']).trim();
    let woke = 0;
    const reply = attachRepo(home, { path: dir }, () => woke++);
    assert.equal(reply.ok, true);
    if (!reply.ok) return;
    assert.equal(reply.commit, null);
    assert.equal(run(dir, ['rev-parse', 'HEAD']).trim(), before);
    assert.ok(reply.said.endsWith(', nothing to commit'));
    assert.deepEqual(readRepos(home), [{ path: reply.root, branch: 'main' }]);
    assert.equal(woke, 1);
  });
});

test('attach add list fails: a commit whose list cannot be written names the commit', () => {
  withDirs((dir, home) => {
    makeRepo(dir, { 'README.md': '# Repo\n', 'package.json': '{"scripts":{"test":"node --test"}}\n' });
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    mkdirSync(`${reposFile(home)}.${process.pid}.tmp`);
    let woke = 0;
    const reply = attachRepo(home, { path: dir }, () => woke++);
    const head = run(dir, ['rev-parse', 'HEAD']).trim();
    assert.equal(reply.ok, false);
    if (reply.ok) return;
    const root = rootOf(dir);
    assert.ok(reply.reason.startsWith(`the files are committed in ${head}, but the repo list was not written: `));
    assert.ok(reply.reason.endsWith(`. Run selfwind repos add ${root}.`));
    assert.equal(woke, 0);
    assert.equal(run(dir, ['rev-list', '--count', 'HEAD']).trim(), '2');
  });
});
