import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'wheel.py');
const VERSION = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
const WHEEL = `selfwind-${VERSION}-py3-none-any.whl`;
const INFO = `selfwind-${VERSION}.dist-info`;
const NO_NODE = 'selfwind needs Node 24 or newer, and no node is on the PATH. Get it from https://nodejs.org';

// The Python of this PC as a whole path, or null when `python` and `python3` start no Python.
function findPython(): string | null {
  for (const name of ['python', 'python3']) {
    const r = spawnSync(name, ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && r.stdout.trim() !== '') return r.stdout.trim();
  }
  return null;
}
const PYTHON = findPython();
// Why a test that needs Python is skipped: a line when there is no Python, false when there is one.
const skipWithout = (python: string | null): string | false => (python === null ? 'no Python on this PC' : false);
const skip = skipWithout(PYTHON);

// Runs Python with a home of its own. `path` replaces the PATH when it is given.
function py(args: string[], cwd: string, path?: string) {
  const env: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home };
  if (path !== undefined) {
    for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k];
    env.PATH = path;
  }
  return spawnSync(PYTHON as string, args, { cwd, env, encoding: 'utf8', timeout: 120000 });
}

// Every file under a folder, as paths from that folder with forward slashes, sorted.
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1).replace(/\\/g, '/'))
    .sort();
}

// The starter of the unpacked wheel, run as the command `selfwind` with these arguments.
const START = 'import sys; sys.path.insert(0, sys.argv[1]); sys.argv = ["selfwind"] + sys.argv[2:]; import selfwind; sys.exit(selfwind.main())';

// One wheel for every test: made once by the real command, unpacked into `site`, next to a package of scripts/build.ts to compare with.
let top = '';
let home = '';
let site = '';
let js = '';
let empty = '';
let made = { status: -1 as number | null, stdout: '', stderr: '' };
before(() => {
  if (PYTHON === null) return;
  top = mkdtempSync(join(tmpdir(), 'selfwind-wheel-'));
  home = join(top, 'home');
  site = join(top, 'site');
  js = join(top, 'js');
  empty = join(top, 'empty');
  mkdirSync(home);
  mkdirSync(empty);
  made = py([SCRIPT, 'dist'], top);
  assert.equal(made.status, 0, made.stderr);
  const unpacked = py(['-m', 'zipfile', '-e', join(top, 'dist', WHEEL), site], top);
  assert.equal(unpacked.status, 0, unpacked.stderr);
  build(ROOT, js);
});
after(() => {
  if (top !== '') rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('python needed: with no Python on the PATH the tests of this file that need one are skipped with a line that says why', () => {
  assert.equal(skipWithout(null), 'no Python on this PC');
  assert.equal(skipWithout('/usr/bin/python3'), false);
  // This file once more, as a process of its own with a PATH that holds nothing: the eight tests that need Python, by the first words of their names.
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-no-python-'));
  try {
    const env: Record<string, string | undefined> = { ...process.env };
    for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH' || k === 'NODE_TEST_CONTEXT') delete env[k];
    env.PATH = dir;
    const args = ['--test-reporter', 'tap', '--test-name-pattern', '^(wheel|starter|no node|ctrl c)', fileURLToPath(import.meta.url)];
    const r = spawnSync(process.execPath, args, { cwd: dir, env, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.equal(lines.filter((l) => l.startsWith('ok ') && l.endsWith('# SKIP no Python on this PC')).length, 8, r.stdout);
    for (const line of ['# tests 8', '# pass 0', '# fail 0', '# skipped 8']) assert.ok(lines.includes(line), `${line}\n${r.stdout}`);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('wheel files: the wheel holds the starter, the package of scripts/build.ts under selfwind/js and four files about itself, and nothing else', { skip }, () => {
  assert.deepEqual(readdirSync(join(top, 'dist')), [WHEEL]);
  // The folder was given by its name alone: it is made in the directory the command runs in, and the line names its whole path.
  assert.equal(made.stdout.trim(), `made ${join(top, 'dist', WHEEL)}`);
  const code = filesIn(js);
  assert.ok(code.includes('bin/selfwind.js') && code.includes('skills/lead/SKILL.md') && code.includes('package.json'));
  const want = ['selfwind/__init__.py', ...code.map((f) => `selfwind/js/${f}`), ...['METADATA', 'RECORD', 'WHEEL', 'entry_points.txt'].map((f) => `${INFO}/${f}`)].sort();
  assert.deepEqual(filesIn(site), want);
  assert.deepEqual(readFileSync(join(site, 'selfwind/__init__.py')), readFileSync(join(ROOT, 'python/selfwind/__init__.py')));
  for (const f of code) assert.deepEqual(readFileSync(join(site, 'selfwind/js', f)), readFileSync(join(js, f)), f);
});

test('wheel information: METADATA names selfwind with the version, the description, the license and the repository of package.json, WHEEL says any Python 3, and the entry point is the command selfwind', { skip }, () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { description: string; license: string; repository: { url: string } };
  assert.equal(readFileSync(join(site, INFO, 'METADATA'), 'utf8'), `Metadata-Version: 2.1\nName: selfwind\nVersion: ${VERSION}\nSummary: ${pkg.description}\nLicense: ${pkg.license}\nProject-URL: Repository, ${pkg.repository.url}\nRequires-Python: >=3.8\n`);
  assert.ok(readFileSync(join(site, INFO, 'METADATA'), 'utf8').split('\n').includes('Project-URL: Repository, https://github.com/leonx03/selfwind'));
  assert.equal(readFileSync(join(site, INFO, 'WHEEL'), 'utf8'), 'Wheel-Version: 1.0\nGenerator: selfwind scripts/wheel.py\nRoot-Is-Purelib: true\nTag: py3-none-any\n');
  assert.equal(readFileSync(join(site, INFO, 'entry_points.txt'), 'utf8'), '[console_scripts]\nselfwind = selfwind:main\n');
});

test('wheel record: RECORD names every other file of the wheel with its sha256 and its size, and itself with neither', { skip }, () => {
  const others = filesIn(site).filter((f) => f !== `${INFO}/RECORD`);
  const want = others.map((f) => {
    const data = readFileSync(join(site, f));
    return `${f},sha256=${createHash('sha256').update(data).digest('base64url')},${data.length}`;
  });
  const text = readFileSync(join(site, INFO, 'RECORD'), 'utf8');
  assert.ok(text.endsWith(`\n${INFO}/RECORD,,\n`), text.slice(-120));
  assert.deepEqual(text.split('\n').slice(0, -2).sort(), want.sort());
});

test('wheel dates: Python reads every file of the wheel without a fault, each is deflated and each carries the date 1980-01-01', { skip }, () => {
  const look = 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print(z.testzip()); print(sorted(set(i.date_time for i in z.infolist()))); print(sorted(set(i.compress_type for i in z.infolist())))';
  const r = py(['-c', look, join(top, 'dist', WHEEL)], top);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), ['None', '[(1980, 1, 1, 0, 0, 0)]', '[8]']);
});

test('starter runs: the starter runs Selfwind with its arguments and gives its exit code', { skip }, () => {
  const version = py(['-c', START, site, 'version'], top);
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), VERSION);
  // With no argument Selfwind prints its usage and exits 2: the starter passes that on.
  const usage = py(['-c', START, site], top);
  assert.equal(usage.status, 2);
  assert.ok(usage.stderr.includes('usage: selfwind <command> [args]'), usage.stderr);
});

test('no node: with no node on the PATH the starter prints one line and exits 1', { skip }, () => {
  const r = py(['-c', START, site, 'version'], top, empty);
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), NO_NODE);
  assert.equal(r.stdout, '');
});

test('ctrl c: when Ctrl+C reaches the starter it goes on waiting for Selfwind and gives its exit code', { skip }, () => {
  // A stand-in for the process of Selfwind: its first wait is broken off by Ctrl+C, its second gives exit code 7.
  const script = [
    'import sys', 'sys.path.insert(0, sys.argv[1])', 'import selfwind',
    'class Child:',
    '    def __init__(self, argv):',
    '        self.waits = 0',
    '    def wait(self):',
    '        self.waits += 1',
    '        if self.waits == 1:',
    '            raise KeyboardInterrupt',
    '        return 7',
    'selfwind.subprocess.Popen = Child',
    'sys.exit(selfwind.main())',
  ].join('\n');
  const r = py(['-c', script, site], top);
  assert.equal(r.status, 7, r.stderr);
  assert.equal(r.stderr, '');
});

test('wheel command: without a folder, or with more than a folder and a version, it prints its usage, and it refuses a version of package.json that pip does not take and a PC without node', { skip }, () => {
  for (const args of [[], ['a', '1.2.3', 'c'], ['--help']]) {
    const r = py([SCRIPT, ...args], top);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stderr.trim(), 'usage: python scripts/wheel.py <folder> [version]');
    assert.equal(r.stdout, '');
  }
  // A second time into the folder that holds the wheel: the command exits 0, and the folder holds that one file.
  const again = py([SCRIPT, 'dist'], top);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(readdirSync(join(top, 'dist')), [WHEEL]);
  // The command reads the package.json one folder above its own: a copy of it under another package.json reads that one.
  const other = join(top, 'other');
  mkdirSync(join(other, 'scripts'), { recursive: true });
  copyFileSync(SCRIPT, join(other, 'scripts', 'wheel.py'));
  writeFileSync(join(other, 'package.json'), '{"name":"selfwind","version":"1.0.0-beta.1","license":"MIT"}\n');
  const bad = py([join(other, 'scripts', 'wheel.py'), 'out'], other);
  assert.equal(bad.status, 1);
  assert.equal(bad.stderr.trim(), 'the version of package.json is no version for pip: 1.0.0-beta.1');
  assert.equal(existsSync(join(other, 'out')), false);
  const nodeless = py([SCRIPT, 'nodeless'], top, empty);
  assert.equal(nodeless.status, 1);
  assert.equal(nodeless.stderr.trim(), 'node is not on the PATH, and scripts/build.ts needs it');
  assert.equal(existsSync(join(top, 'nodeless')), false);
});

test('given version: with a version as its last argument the wheel, its METADATA and the JavaScript in it carry that version and the starter prints it, and without one they carry the version of the repo', { skip }, () => {
  // With the version 1.2.3: the one wheel of that name, unpacked, carries it everywhere.
  const tagged = join(top, 'tagged');
  const r = py([SCRIPT, 'tagged', '1.2.3'], top);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(tagged), ['selfwind-1.2.3-py3-none-any.whl']);
  const taggedSite = join(top, 'tagged-site');
  const unpacked = py(['-m', 'zipfile', '-e', join(tagged, 'selfwind-1.2.3-py3-none-any.whl'), taggedSite], top);
  assert.equal(unpacked.status, 0, unpacked.stderr);
  assert.deepEqual(readdirSync(taggedSite).sort(), ['selfwind', 'selfwind-1.2.3.dist-info']);
  assert.ok(readFileSync(join(taggedSite, 'selfwind-1.2.3.dist-info', 'METADATA'), 'utf8').split('\n').includes('Version: 1.2.3'));
  assert.equal((JSON.parse(readFileSync(join(taggedSite, 'selfwind/js/package.json'), 'utf8')) as { version: string }).version, '1.2.3');
  assert.ok(readFileSync(join(taggedSite, 'selfwind-1.2.3.dist-info', 'RECORD'), 'utf8').endsWith('\nselfwind-1.2.3.dist-info/RECORD,,\n'));
  const version = py(['-c', START, taggedSite, 'version'], top);
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), '1.2.3');
  // Without a version: the wheel of the repo, in dist and in site, and its package has the same bytes as the one of build.
  assert.deepEqual(readdirSync(join(top, 'dist')), [WHEEL]);
  assert.ok(readFileSync(join(site, INFO, 'METADATA'), 'utf8').split('\n').includes(`Version: ${VERSION}`));
  assert.deepEqual(readFileSync(join(site, 'selfwind/js/package.json')), readFileSync(join(js, 'package.json')));
  assert.equal((JSON.parse(readFileSync(join(site, 'selfwind/js/package.json'), 'utf8')) as { version: string }).version, VERSION);
  const repoVersion = py(['-c', START, site, 'version'], top);
  assert.equal(repoVersion.status, 0, repoVersion.stderr);
  assert.equal(repoVersion.stdout.trim(), VERSION);
});

test('bad version: a version argument that is not three numbers with dots between them is refused before node is looked for, and no folder is made', { skip }, () => {
  const refused = ['1.2', '1.2.3.4', 'v1.2.3', '1.2.3-beta.1', '01.2.3', '1.2.x', '1.2.3\n', ''];
  for (const version of refused) {
    const r = py([SCRIPT, 'refused', version], top);
    assert.equal(r.status, 1, JSON.stringify(version));
    assert.ok(r.stderr.startsWith('the version is not three numbers with dots between them: '), JSON.stringify(r.stderr));
    assert.equal(r.stdout, '', JSON.stringify(version));
    assert.equal(existsSync(join(top, 'refused')), false, JSON.stringify(version));
  }
  // With no node on the PATH the line of the version rule still comes first.
  const r = py([SCRIPT, 'refused', '1.2'], top, empty);
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'the version is not three numbers with dots between them: 1.2');
  assert.equal(r.stdout, '');
  assert.equal(existsSync(join(top, 'refused')), false);
});
