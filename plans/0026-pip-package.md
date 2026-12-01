# Plan 0026: Selfwind can be made into a package that pip installs

## Goal

Selfwind becomes installable with pip, next to npm. Since plan 0025 one command, `node scripts/build.ts <folder>`, writes Selfwind as plain JavaScript, and npm installs that. With this plan a second command, `python scripts/wheel.py <folder>`, writes one wheel file, the kind of file pip installs. The wheel holds that same JavaScript and one small Python file, the starter: the command `selfwind` that pip makes runs the starter, and the starter runs the JavaScript with the Node on the PC and hands its arguments and its exit code on. Node 24 stays a need, also through pip, so a PC that lacks it gets one clear line instead of an error from deep inside: the starter says so when no `node` is on the PATH, and Selfwind itself says so when the Node is older than 24, also from the package that npm and pip install. Nothing is published and no account is needed: this is the second of three plans the owner agreed to on 2026-12-01, after the package for npm and before publishing from GitHub. It works when `python scripts/wheel.py <folder>` gives a wheel, `pip install` of that wheel in a fresh Python environment gives a command `selfwind`, and that command prints the version and carries the plan of `selfwind demo --adapter fake`.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step for the repo itself, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - The two Python files of this plan use the standard library of Python only, and run on Python 3.8 and newer.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it. A Python file keeps its four spaces of indent.
  - Cap every test run at 300 s (`timeout 300 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run your own test file in full before you reply, not only the tests your criteria name: `test/node-line.test.ts` for t1, `test/wheel.test.ts` for t2. Each takes a few seconds. For t1, run `test/build.test.ts` once too: it starts `bin/selfwind.ts`. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind plan` or `selfwind seats --fresh`. Do not run `npm`, `pip` or `python -m venv`. The driver runs the `use` command of the checkpoint; you do not.
  - No test that exists today is changed, renamed or removed. The two test files of this plan are new.
  - Each pin of your task stands in your task section with the find and the replace that were tried. Each makes its test fail and each find text stands in its file exactly once: hand the pins in as they stand.
  - Every text under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file. Criteria of earlier plans change these texts, so they stay:
  - `src/self.ts`: `selfwind${extname(HERE)}`
  - `bin/selfwind.ts`: `const ext = extname(here);`, `.filter((f) => f.endsWith(ext))`
- What exists, read on 2026-12-01 with plan 0025 as the last plan on main:
  - `build(root, out)` of `scripts/build.ts` writes the package of Selfwind into a folder: every file of `bin/` and `src/` as `.js`, `skills/`, `README.md`, `LICENSE` and a `package.json`. `node scripts/build.ts <folder>` does it for this repo and prints `built <n> files of code in <folder>` on stdout. The entry point of that package is `bin/selfwind.js`.
  - `src/self.ts` is eight lines and exports `BIN`, the entry point of the Selfwind that runs: `bin/selfwind.ts` in a clone. `bin/selfwind.ts` has no import line for a file of `src/` today: it loads the files of the commands with `import()` while it runs, the one it was asked for, or all of them for its usage.
  - `selfwind version` prints the `version` of `package.json` and exits 0. `selfwind` with no argument prints `usage: selfwind <command> [args]` and the commands on stderr and exits 2. `selfwind demo --adapter fake` carries one plan with played sessions and ends with the line `done 0001-add` and exit code 0.
  - `package.json` holds `"version"`, `"license": "MIT"` and `"engines": { "node": ">=24" }`.
  - `process.versions.node` is the version of the Node that runs, without a `v`: `24.19.0`. `node --import <the URL of a file> <program>` loads that file before the program, and a `node` that finds `--import <URL>` in the variable `NODE_OPTIONS` does the same. The `use` command of this plan leans on the second; no test does.
  - A wheel is a zip file with the name `<name>-<version>-py3-none-any.whl`. Next to the files of the Python package it holds a folder `<name>-<version>.dist-info` with four files: `METADATA`, `WHEEL`, `entry_points.txt` and `RECORD`. `RECORD` has one line for each other file, `<path>,sha256=<the hash in base64 with - and _ and without = at its end>,<size>`, and a last line for itself with two empty fields. From the part `[console_scripts]` of `entry_points.txt` pip makes a command. That pip does so is seen by the `use` command of this plan, not by a test.
  - Python 3.12 is on this PC as `python`. `shutil.which("node")` gives the whole path of the `node` on the PATH, or `None`. `python -m zipfile -e <zip> <folder>` unpacks a zip.
- The code and the tests of both tasks were run on this PC on 2026-12-01, against the code that exists with plan 0025 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 898 tests, 896 passed, none failed, 2 skipped; the same 2 are skipped without this plan. The suite ran with a home directory of its own in which no harness is logged in.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"A Node that is too old gets one line and no command","owns":["src/self.ts","bin/selfwind.ts","test/node-line.test.ts"],"waits":[],"why":""},
  {"id":"t2","checkpoint":"c1","title":"One command writes the wheel, and its starter runs Selfwind with the node on the PATH","owns":["python/selfwind/__init__.py","scripts/wheel.py","test/wheel.test.ts"],"waits":[],"why":""}
]
```

### t1

Selfwind says one line when the Node that runs it is older than 24, and runs no command then. Three files.

**`src/self.ts`** becomes exactly the code below. Copy it; change no line. Its first eight lines are the file as it stands; the constant `NODE` and the function `nodeLine` are new, after one empty line.

```ts
// The entry point of the Selfwind that runs: bin/selfwind.ts in a clone, bin/selfwind.js in a package that scripts/build.ts made.
// It ends the way this file ends.
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);

export const BIN: string = join(dirname(HERE), '..', 'bin', `selfwind${extname(HERE)}`);

// The oldest Node that runs Selfwind: the number `engines` of package.json asks.
export const NODE = 24;

// The line for a Node that is too old, or null for one that is new enough. `version` is what `process.versions.node` gives: `22.14.0`.
export function nodeLine(version: string): string | null {
  if (Number(version.split('.')[0]) >= NODE) return null;
  return `selfwind needs Node ${NODE} or newer, and this is Node ${version}. Get it from https://nodejs.org`;
}
```

**`bin/selfwind.ts`** becomes exactly the code below. Copy it; change no line. Against the file as it stands: the import of `../src/self.ts` is new, after the import of `node:url`; and the comment line, the constant `old` and the four lines of the `if` are new, between the interface `Command` and the constant `here`, with one empty line above and below them. Nothing else changes.

```ts
#!/usr/bin/env node
import { existsSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nodeLine } from '../src/self.ts';

interface Command {
  summary: string;
  main(args: string[]): Promise<number>;
}

// A Node that is too old gets one line and no command.
const old = nodeLine(process.versions.node);
if (old !== null) {
  process.stderr.write(`${old}\n`);
  process.exit(1);
}

const here = fileURLToPath(import.meta.url);
const cmdDir = join(dirname(here), '..', 'src', 'cmd');
// The files of the commands end the way this file ends: .ts in a clone, .js in a package.
const ext = extname(here);

async function load(name: string): Promise<Command> {
  return (await import(pathToFileURL(join(cmdDir, `${name}${ext}`)).href)) as Command;
}

async function usage(): Promise<number> {
  const names = readdirSync(cmdDir)
    .filter((f) => f.endsWith(ext))
    .map((f) => f.slice(0, -ext.length))
    .sort();
  const lines = ['usage: selfwind <command> [args]', ''];
  for (const name of names) lines.push(`  ${(await load(name)).summary}`);
  process.stderr.write(`${lines.join('\n')}\n`);
  return 2;
}

const [name, ...rest] = process.argv.slice(2);
if (!name || !/^[a-z][a-z-]*$/.test(name) || !existsSync(join(cmdDir, `${name}${ext}`))) {
  process.exitCode = await usage();
} else {
  process.exitCode = await (await load(name)).main(rest);
}
```

**`test/node-line.test.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../scripts/build.ts';
import { BIN, NODE, nodeLine } from '../src/self.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LINE = 'selfwind needs Node 24 or newer, and this is Node 20.11.1. Get it from https://nodejs.org';

test('node line: a Node older than 24 gets one line that names it, a Node of 24 or newer gets none, and 24 is what package.json asks', () => {
  assert.equal(nodeLine('24.0.0'), null);
  assert.equal(nodeLine('24.19.0'), null);
  assert.equal(nodeLine('25.1.0'), null);
  assert.equal(nodeLine('20.11.1'), LINE);
  assert.equal(nodeLine('23.11.0'), 'selfwind needs Node 24 or newer, and this is Node 23.11.0. Get it from https://nodejs.org');
  assert.equal(nodeLine('8.9.4'), 'selfwind needs Node 24 or newer, and this is Node 8.9.4. Get it from https://nodejs.org');
  assert.equal(NODE, 24);
  const engines = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { engines: { node: string } }).engines;
  assert.equal(engines.node, `>=${NODE}`);
});

test('old node: on a Node that says it is 20.11.1 selfwind prints that line and nothing else and exits 1, from the clone and from the package, and on this Node it runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-node-line-'));
  try {
    // A file that node loads before the program: it makes this Node say that it is version 20.11.1.
    const fake = join(dir, 'fake.mjs');
    writeFileSync(fake, "Object.defineProperty(process, 'versions', { value: { ...process.versions, node: '20.11.1' } });\n");
    const opts = { cwd: dir, encoding: 'utf8' as const, timeout: 120000 };
    for (const args of [['version'], [], ['demo', '--adapter', 'fake']]) {
      const old = spawnSync(process.execPath, ['--import', pathToFileURL(fake).href, BIN, ...args], opts);
      assert.equal(old.status, 1, JSON.stringify(args));
      assert.equal(old.stderr, `${LINE}\n`, JSON.stringify(args));
      assert.equal(old.stdout, '', JSON.stringify(args));
    }
    const now = spawnSync(process.execPath, [BIN, 'version'], opts);
    assert.equal(now.status, 0, now.stderr);
    assert.equal(now.stderr, '');
    // The package of scripts/build.ts, in a folder node_modules: its entry point is JavaScript, and it says the same line.
    const pkg = join(dir, 'node_modules', 'selfwind');
    build(ROOT, pkg);
    const packed = spawnSync(process.execPath, ['--import', pathToFileURL(fake).href, join(pkg, 'bin', 'selfwind.js'), 'version'], opts);
    assert.equal(packed.status, 1);
    assert.equal(packed.stderr, `${LINE}\n`);
    assert.equal(packed.stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; both are in `test/node-line.test.ts`.

- `nodeLine(version)` gives null for a Node of 24 or newer. For an older one it gives the line `selfwind needs Node 24 or newer, and this is Node <version>. Get it from https://nodejs.org`. It reads the number before the first dot of the version. (`node line`)
- `NODE` is 24, the number that `engines` of `package.json` asks. (`node line`)
- On a Node that says it is older than 24, `selfwind` prints that line on stderr and nothing on stdout, exits 1 and runs no command: with a command, with no argument and with the demo. On the Node of today it runs as before. (`old node`)
- The package that `scripts/build.ts` writes does the same from a folder `node_modules`: its `bin/selfwind.js` prints that line and nothing else and exits 1. (`old node`)

The pins change these lines. Each was tried as it is written here: hand them in as they stand.

- `node-line`, in `src/self.ts`: Let every Node pass. The pin that was tried: find `>= NODE) return null;`, replace `>= 0) return null;`.
- `old-node`, in `bin/selfwind.ts`: Run the command on a Node that is too old. The pin that was tried: find `if (old !== null) {`, replace `if (old === undefined) {`.

### t2

One command writes the wheel of Selfwind, and the starter in it runs Selfwind with the node on the PATH. Three new files, two of them Python: `python/selfwind/__init__.py` in a folder that is new, and `scripts/wheel.py` in the folder `scripts/`, which is there and holds `build.ts`.

**`python/selfwind/__init__.py`** is new and is exactly the code below. Copy it; change no line. It is the starter: the wheel carries it as `selfwind/__init__.py`, and the command `selfwind` of the wheel is its function `main`.

```python
"""Selfwind for pip: the command selfwind starts the JavaScript of Selfwind, which stands in the folder js next to this file."""
import os
import shutil
import subprocess
import sys

NO_NODE = "selfwind needs Node 24 or newer, and no node is on the PATH. Get it from https://nodejs.org"


def main():
    """Runs Selfwind with the node on the PATH and the arguments of this command, and gives its exit code."""
    node = shutil.which("node")
    if node is None:
        print(NO_NODE, file=sys.stderr)
        return 1
    entry = os.path.join(os.path.dirname(__file__), "js", "bin", "selfwind.js")
    child = subprocess.Popen([node, entry] + sys.argv[1:])
    while True:
        try:
            return child.wait()
        except KeyboardInterrupt:
            # Ctrl+C reaches Selfwind too. It ends by itself, and this command waits for that.
            pass
```

**`scripts/wheel.py`** is new and is exactly the code below. Copy it; change no line.

```python
"""Makes the package of Selfwind for pip: one wheel file.

    python scripts/wheel.py <folder>

The wheel holds the Python package selfwind: its starter, python/selfwind/__init__.py of this repo, and in the folder js next
to it the package that scripts/build.ts writes. Its entry point names the command selfwind.
"""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USAGE = "usage: python scripts/wheel.py <folder>"
WHEEL = "Wheel-Version: 1.0\nGenerator: selfwind scripts/wheel.py\nRoot-Is-Purelib: true\nTag: py3-none-any\n"
ENTRY = "[console_scripts]\nselfwind = selfwind:main\n"


def files_of(package):
    """The files of the wheel as (name, bytes), without its RECORD."""
    node = shutil.which("node")
    if node is None:
        raise SystemExit("node is not on the PATH, and scripts/build.ts needs it")
    with open(os.path.join(ROOT, "python", "selfwind", "__init__.py"), "rb") as f:
        files = [("selfwind/__init__.py", f.read())]
    with tempfile.TemporaryDirectory() as tmp:
        js = os.path.join(tmp, "js")
        subprocess.check_call([node, os.path.join(ROOT, "scripts", "build.ts"), js], stdout=subprocess.DEVNULL)
        for folder, _, names in os.walk(js):
            for name in names:
                path = os.path.join(folder, name)
                with open(path, "rb") as f:
                    files.append(("selfwind/js/" + os.path.relpath(path, js).replace(os.sep, "/"), f.read()))
    info = "selfwind-%s.dist-info/" % package["version"]
    metadata = "Metadata-Version: 2.1\nName: selfwind\nVersion: %s\nLicense: %s\nRequires-Python: >=3.8\n"
    files.append((info + "METADATA", (metadata % (package["version"], package["license"])).encode()))
    files.append((info + "WHEEL", WHEEL.encode()))
    files.append((info + "entry_points.txt", ENTRY.encode()))
    return files


def main(args):
    if len(args) != 1 or args[0].startswith("--"):
        print(USAGE, file=sys.stderr)
        return 2
    with open(os.path.join(ROOT, "package.json"), "rb") as f:
        package = json.load(f)
    version = package["version"]
    if not re.fullmatch("[0-9]+([.][0-9]+)*", version):
        print("the version of package.json is no version for pip: " + version, file=sys.stderr)
        return 1
    files = files_of(package)
    record = "selfwind-%s.dist-info/RECORD" % version
    lines = []
    for name, data in files:
        digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
        lines.append("%s,sha256=%s,%d" % (name, digest, len(data)))
    files.append((record, ("\n".join(lines + [record + ",,"]) + "\n").encode()))
    out = os.path.abspath(args[0])
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "selfwind-%s-py3-none-any.whl" % version)
    with zipfile.ZipFile(path, "w") as wheel:
        for name, data in files:
            wheel.writestr(zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)), data, zipfile.ZIP_DEFLATED)
    print("made " + path)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
```

**`test/wheel.test.ts`** is new and is exactly the code below. Copy it; change no line. Its `before` makes the wheel once with the real command, unpacks it with Python into a folder `site`, and builds the package of `scripts/build.ts` next to it to compare with. 
```ts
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

test('wheel information: METADATA names selfwind with the version and the license of package.json, WHEEL says any Python 3, and the entry point is the command selfwind', { skip }, () => {
  const license = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { license: string }).license;
  assert.equal(readFileSync(join(site, INFO, 'METADATA'), 'utf8'), `Metadata-Version: 2.1\nName: selfwind\nVersion: ${VERSION}\nLicense: ${license}\nRequires-Python: >=3.8\n`);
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

test('wheel command: without one folder it prints its usage, and it refuses a version that pip does not take and a PC without node', { skip }, () => {
  for (const args of [[], ['a', 'b'], ['--help']]) {
    const r = py([SCRIPT, ...args], top);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stderr.trim(), 'usage: python scripts/wheel.py <folder>');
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
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/wheel.test.ts`.

- Eight tests of this file need Python. Run with a PATH that holds no Python, each of the eight is skipped with the line `no Python on this PC`, none fails and the run exits 0. The test that says so starts this file once more as a process of its own, and needs no Python itself. (`python needed`)
- `python scripts/wheel.py <folder>` writes one file into the folder, `selfwind-<version>-py3-none-any.whl` with the version of `package.json`, and prints `made <the whole path of the file>`. A folder that is given by its name alone is made in the directory the command runs in. (`wheel files`)
- The wheel holds the starter as `selfwind/__init__.py`, every file of the package of `scripts/build.ts` under `selfwind/js/` as that package has it, and the four files `METADATA`, `WHEEL`, `entry_points.txt` and `RECORD` in `selfwind-<version>.dist-info/`, and nothing else. (`wheel files`)
- `METADATA` names `selfwind`, the version and the license of `package.json` and `Requires-Python: >=3.8`. `WHEEL` says `Tag: py3-none-any`. `entry_points.txt` gives the command `selfwind` the function `selfwind:main`. Each of the three is its lines of the test and nothing else. (`wheel information`)
- `RECORD` has one line for every other file of the wheel, with its path, its sha256 in that form and its size, and a last line `selfwind-<version>.dist-info/RECORD,,`. (`wheel record`)
- Python reads every file of the wheel without a fault. Each file is deflated and carries the date 1980-01-01. (`wheel dates`)
- The starter runs `js/bin/selfwind.js`, which stands next to it, with the node on the PATH and the arguments of the command, and gives the exit code of Selfwind: 0 for `version`, which prints the version, and 2 for no argument, which prints the usage. (`starter runs`)
- With no `node` on the PATH the starter prints `selfwind needs Node 24 or newer, and no node is on the PATH. Get it from https://nodejs.org` on stderr, prints nothing on stdout and exits 1. (`no node`)
- When Ctrl+C reaches the starter while Selfwind runs, it goes on waiting and gives the exit code Selfwind ends with. (`ctrl c`)
- With no argument, with two, or with one that starts with `--`, `scripts/wheel.py` prints `usage: python scripts/wheel.py <folder>` on stderr, nothing on stdout, and exits 2. (`wheel command`)
- A second time into the same folder it exits 0, and the folder holds that one wheel and nothing else. (`wheel command`)
- A version in `package.json` that is not numbers with dots between them is refused: `the version of package.json is no version for pip: <version>` on stderr, exit 1, and no folder is made. The command reads the `package.json` one folder above its own. (`wheel command`)
- With no `node` on the PATH it prints `node is not on the PATH, and scripts/build.ts needs it` on stderr, exits 1 and makes no folder. (`wheel command`)

The pins change these lines. Each was tried as it is written here: hand them in as they stand.

- `wheel-files`, in `scripts/wheel.py`: Put the starter in the wheel under another name. The pin that was tried: find `files = [("selfwind/__init__.py", f.read())]`, replace `files = [("selfwind/start.py", f.read())]`.
- `wheel-information`, in `scripts/wheel.py`: Point the command at a function that is not there. The pin that was tried: find `selfwind = selfwind:main`, replace `selfwind = selfwind:start`.
- `wheel-record`, in `scripts/wheel.py`: Write the length of the name as the size of a file. The pin that was tried: find `digest, len(data))`, replace `digest, len(name))`.
- `wheel-dates`, in `scripts/wheel.py`: Give the files another date. The pin that was tried: find `(1980, 1, 1, 0, 0, 0)`, replace `(1981, 1, 1, 0, 0, 0)`.
- `wheel-command`, in `scripts/wheel.py`: Exit 0 after the usage. The pin that was tried: find `return 2`, replace `return 0`.
- `starter-runs`, in `python/selfwind/__init__.py`: Always give exit code 0. The pin that was tried: find `return child.wait()`, replace `return 0 * child.wait()`.
- `starter-no-node`, in `python/selfwind/__init__.py`: Go on without a node. The pin that was tried: find `if node is None:`, replace `if node == 0:`.
- `starter-ctrl-c`, in `python/selfwind/__init__.py`: Let Ctrl+C end the starter. The pin that was tried: find `except KeyboardInterrupt:`, replace `except KeyError:`.

## Checkpoints

```json
[
  {"id":"c1","title":"Selfwind can be made into a package that pip installs","delivers":"`python scripts/wheel.py <folder>` writes a wheel of Selfwind, and `pip install` of it gives a command `selfwind` that runs Selfwind with the node on the PATH. A PC with no node, or with a Node older than 24, gets one clear line.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),url=require('node:url');const top=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(top,'home'),venv=path.join(top,'venv'),empty=path.join(top,'empty'),dist=path.join(top,'dist');fs.mkdirSync(home);fs.mkdirSync(empty);const env={...process.env,HOME:home,USERPROFILE:home,PIP_DISABLE_PIP_VERSION_CHECK:'1'};for(const k of Object.keys(env))if(k.toUpperCase()==='CLAUDE_CONFIG_DIR')delete env[k];const bare={...env};for(const k of Object.keys(bare))if(k.toUpperCase()==='PATH')delete bare[k];bare.PATH=empty;const run=(cmd,args,cwd,e)=>cp.spawnSync(cmd,args,{cwd,env:e||env,encoding:'utf8',timeout:240000});const said=[];const step=(name,r,good)=>{const ok=good(r);said.push((ok?'ok   ':'BAD  ')+name+(ok?'':': exit '+r.status+' '+String(r.stdout).slice(-300)+String(r.stderr).slice(-300)));return ok};const win=process.platform==='win32';const python=['python','python3'].find((p)=>run(p,['--version'],top).status===0);let ok=python!==undefined;if(!ok)said.push('BAD  no python on the PATH');ok=ok&&step('python scripts/wheel.py',run(python,['scripts/wheel.py',dist],process.cwd()),(r)=>r.status===0&&String(r.stdout).startsWith('made '));const whl=ok?path.join(dist,fs.readdirSync(dist)[0]):'';ok=ok&&step('python -m venv',run(python,['-m','venv',venv],top),(r)=>r.status===0);const bin=path.join(venv,win?'Scripts':'bin');ok=ok&&step('pip install of the wheel',run(path.join(bin,win?'python.exe':'python'),['-m','pip','install','--no-index','--no-deps',whl],top),(r)=>r.status===0);const cmd=path.join(bin,win?'selfwind.exe':'selfwind');const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;ok=ok&&step('pip made the command selfwind',{status:fs.existsSync(cmd)?0:1,stdout:'',stderr:cmd},(r)=>r.status===0);ok=ok&&step('the installed selfwind version',run(cmd,['version'],top),(r)=>r.status===0&&String(r.stdout).trim()===version);ok=ok&&step('the installed selfwind demo',run(cmd,['demo','--adapter','fake'],top),(r)=>r.status===0&&String(r.stdout).split(/\\r?\\n/).includes('done 0001-add'));ok=ok&&step('the installed selfwind with no node on the PATH',run(cmd,['version'],top,bare),(r)=>r.status===1&&String(r.stderr).includes('no node is on the PATH'));const fake=path.join(top,'fake.mjs');fs.writeFileSync(fake,`Object.defineProperty(process,'versions',{value:{...process.versions,node:'20.11.1'}});`);ok=ok&&step('the installed selfwind on a Node that says it is 20.11.1',run(cmd,['version'],top,{...env,NODE_OPTIONS:'--import '+url.pathToFileURL(fake).href}),(r)=>r.status===1&&String(r.stderr).includes('and this is Node 20.11.1'));process.stdout.write(said.join('\\n')+'\\n');fs.rmSync(top,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"278359d2c4666945753939fb4c4ebf86ed35df70","evidence":"2026-12-01T20:19:23.688Z: 10 of 10 criteria proved. Tokens 409342, wall clock 128 s, human touches 0. Levels: t1 haiku/low, t2 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint. t1 and t2 run side by side: neither changes a file the other owns. The wheel of t2 carries the JavaScript of `bin/` and `src/` as its work tree has them, so the tests of t2 pass without the files of t1 and with them, and the tests of t1 need no file of t2.
2. The driver does the rest in its fixed order: build each task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree, so `scripts/wheel.py` and `bin/selfwind.ts` are the code this plan builds. The command makes a directory of its own with an empty home and sets `HOME` and `USERPROFILE` on it. It finds Python as `python` or `python3`. Then it does what a user does, in eight steps, and prints one line per step: `python scripts/wheel.py <its folder>`; `python -m venv <its folder>`, a fresh Python environment; `pip install --no-index --no-deps` of the wheel in that environment, which reaches no registry; a look whether pip made the command `selfwind` there (`Scripts/selfwind.exe` on Windows, `bin/selfwind` elsewhere); that command with `version`, which has to print the version of `package.json`; that command with `demo --adapter fake`, which has to print the line `done 0001-add`; that command with a PATH that holds no node, which has to exit 1 and say `no node is on the PATH`; and that command once more with `NODE_OPTIONS` set to `--import <a file that makes the Node say it is 20.11.1>`, which has to exit 1 and say `and this is Node 20.11.1`. It exits 0 when all eight pass, and removes its directory. On the code of before this plan it exits 1 at the first step: `scripts/wheel.py` is not there. It takes about ten seconds. It needs Python with pip on the PC that runs it.
4. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"node-line","task":"t1","claim":"A Node older than 24 gets one line that names it, and a Node of 24 or newer gets none.","test":["node","--test","--test-name-pattern","node line","test/node-line.test.ts"],"mutation":{"file":"src/self.ts","intent":"Let every Node pass.","find":">= NODE) return null;","replace":">= 0) return null;"},"status":"passed","evidence":"2026-12-01T20:18:00.668Z test 115 ms, changed run exit 1"},
  {"id":"old-node","task":"t1","claim":"On a Node that is too old selfwind prints that line and nothing else, exits 1 and runs no command.","test":["node","--test","--test-name-pattern","old node","test/node-line.test.ts"],"mutation":{"file":"bin/selfwind.ts","intent":"Run the command on a Node that is too old.","find":"if (old !== null) {","replace":"if (old === undefined) {"},"status":"passed","evidence":"2026-12-01T20:18:01.266Z test 427 ms, changed run exit 1"},
  {"id":"wheel-files","task":"t2","claim":"The wheel holds the starter, the package of scripts/build.ts under selfwind/js and four files about itself, and nothing else.","test":["node","--test","--test-name-pattern","wheel files","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Put the starter in the wheel under another name.","find":"files = [(\"selfwind/__init__.py\", f.read())]","replace":"files = [(\"selfwind/start.py\", f.read())]"},"status":"passed","evidence":"2026-12-01T20:18:02.511Z test 625 ms, changed run exit 1"},
  {"id":"wheel-information","task":"t2","claim":"METADATA, WHEEL and entry_points.txt of the wheel name selfwind, its version, its license and its command.","test":["node","--test","--test-name-pattern","wheel information","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Point the command at a function that is not there.","find":"selfwind = selfwind:main","replace":"selfwind = selfwind:start"},"status":"passed","evidence":"2026-12-01T20:18:03.687Z test 598 ms, changed run exit 1"},
  {"id":"wheel-record","task":"t2","claim":"RECORD names every other file of the wheel with its sha256 and its size, and itself with neither.","test":["node","--test","--test-name-pattern","wheel record","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Write the length of the name as the size of a file.","find":"digest, len(data))","replace":"digest, len(name))"},"status":"passed","evidence":"2026-12-01T20:18:04.969Z test 606 ms, changed run exit 1"},
  {"id":"wheel-dates","task":"t2","claim":"Python reads every file of the wheel without a fault, each is deflated and each carries the date 1980-01-01.","test":["node","--test","--test-name-pattern","wheel dates","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Give the files another date.","find":"(1980, 1, 1, 0, 0, 0)","replace":"(1981, 1, 1, 0, 0, 0)"},"status":"passed","evidence":"2026-12-01T20:18:06.245Z test 613 ms, changed run exit 1"},
  {"id":"wheel-command","task":"t2","claim":"Without one folder scripts/wheel.py prints its usage and exits 2, and it refuses a version that pip does not take and a PC without node.","test":["node","--test","--test-name-pattern","wheel command","test/wheel.test.ts"],"mutation":{"file":"scripts/wheel.py","intent":"Exit 0 after the usage.","find":"return 2","replace":"return 0"},"status":"passed","evidence":"2026-12-01T20:18:08.202Z test 1240 ms, changed run exit 1"},
  {"id":"starter-runs","task":"t2","claim":"The starter runs Selfwind with its arguments and gives its exit code.","test":["node","--test","--test-name-pattern","starter runs","test/wheel.test.ts"],"mutation":{"file":"python/selfwind/__init__.py","intent":"Always give exit code 0.","find":"return child.wait()","replace":"return 0 * child.wait()"},"status":"passed","evidence":"2026-12-01T20:18:09.877Z test 874 ms, changed run exit 1"},
  {"id":"starter-no-node","task":"t2","claim":"With no node on the PATH the starter prints one line and exits 1.","test":["node","--test","--test-name-pattern","no node","test/wheel.test.ts"],"mutation":{"file":"python/selfwind/__init__.py","intent":"Go on without a node.","find":"if node is None:","replace":"if node == 0:"},"status":"passed","evidence":"2026-12-01T20:18:11.123Z test 634 ms, changed run exit 1"},
  {"id":"starter-ctrl-c","task":"t2","claim":"When Ctrl+C reaches the starter it goes on waiting for Selfwind and gives its exit code.","test":["node","--test","--test-name-pattern","ctrl c","test/wheel.test.ts"],"mutation":{"file":"python/selfwind/__init__.py","intent":"Let Ctrl+C end the starter.","find":"except KeyboardInterrupt:","replace":"except KeyError:"},"status":"passed","evidence":"2026-12-01T20:18:12.372Z test 632 ms, changed run exit 1"}
]
```

`find` and `replace` start empty, as the plan form asks. Each builder hands in the pins of its task in its reply, in the form its skill gives, and its task section gives each pin with the find and the replace that were tried.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every text under "Pinned lines" still stand exactly once in its file, are the six files of this plan the code of this plan line for line, does any test start a real session, npm or pip, and does any test leave a directory behind.

Hand over: the plan file and git are the whole state. To see it yourself after the ship, in a clone: `python scripts/wheel.py <a folder outside the clone>`, then `pip install <the file it names>`. That installs Selfwind as it stands on your PC; nothing goes to a registry. `pip uninstall selfwind` takes it away again.

Left out on purpose, with the reason:

- Publishing and the lines in the README about `pip install`. They are the next plan.
- A summary, a long description and the address of the repo in `METADATA`. The page of the package on PyPI needs them. They come with the plan that publishes, together with the same fields for npm.
- A version with letters, such as a pre-release. The owner sets versions as numbers with dots; the command refuses another one instead of making a wheel that pip names differently.
- Node inside the wheel. It would make the wheel tens of megabytes and different per system; the owner agreed that Node 24 stays a need.
- A check of the Node version in the starter. Selfwind itself says the line for a Node that is too old, so npm and pip give the same line from one place.
- A way to make the wheel without Python. On a PC without one the tests of `test/wheel.test.ts` that need it are skipped, so there the criteria of t2 do not prove; the PC of the daemon has Python.
- The `use` command reaches Python as `python` or `python3` on the PATH.
- Nothing was run on Linux or macOS. The `use` command has a branch for the place a Python environment keeps its commands there, and that branch was not tried.

Next plans, in order. Each is planned when its turn comes:

1. Publishing from GitHub when the owner pushes a version tag, with no stored key, to npm and to PyPI under the owner's accounts, and the two install lines in the README.
2. A section about the models of each role in `docs/commands.md`. It waits for the owner's answer about a test for each sentence of a documentation file.
