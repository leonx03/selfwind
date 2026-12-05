import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, toJs } from '../scripts/build.ts';
import { BIN } from '../src/self.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'build.ts');

// One package for every test: built once into <top>/node_modules/selfwind, a place where Node runs no TypeScript.
let top = '';
let pkg = '';
let home = '';
before(() => {
  top = mkdtempSync(join(tmpdir(), 'selfwind-build-'));
  pkg = join(top, 'node_modules', 'selfwind');
  home = join(top, 'home');
  mkdirSync(home);
  build(ROOT, pkg);
});
after(() => {
  rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// Every file under a folder, as paths from that folder with forward slashes, sorted.
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1).replace(/\\/g, '/'))
    .sort();
}

// The files of bin and src of the repo, as paths from its root.
function codeOfRepo(): string[] {
  return [...filesIn(join(ROOT, 'bin')).map((f) => `bin/${f}`), ...filesIn(join(ROOT, 'src')).map((f) => `src/${f}`)];
}

// Runs the entry point of the package, with a home of its own.
function run(args: string[]) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  return spawnSync(process.execPath, [join(pkg, 'bin', 'selfwind.js'), ...args], { cwd: top, env, encoding: 'utf8', timeout: 120000 });
}

// A module of the package, loaded from where it stands.
const fromPackage = (rel: string) => import(pathToFileURL(join(pkg, rel)).href);

test('package files: the package holds each file of bin and src as .js, the skills, the principles, the README, the license and a package.json, and nothing else', () => {
  const code = codeOfRepo();
  // bin and src hold TypeScript only. A file of another kind there would not reach the package: this line says so first.
  assert.deepEqual(code.filter((f) => !f.endsWith('.ts')), []);
  const skills = filesIn(join(ROOT, 'skills')).map((f) => `skills/${f}`);
  assert.ok(skills.includes('skills/lead/SKILL.md'));
  const principles = filesIn(join(ROOT, 'principles')).map((f) => `principles/${f}`);
  assert.ok(principles.includes('principles/prove-it-works.md'));
  const want = [...code.map((f) => `${f.slice(0, -3)}.js`), ...skills, ...principles, 'LICENSE', 'README.md', 'package.json'].sort();
  assert.deepEqual(filesIn(pkg), want);
  for (const f of [...skills, ...principles, 'LICENSE', 'README.md']) assert.equal(readFileSync(join(pkg, f), 'utf8'), readFileSync(join(ROOT, f), 'utf8'), f);
});

test('package json: the package has the name, the version, the description, the type, the license, the repository and the engines of the repo, and its bin is bin/selfwind.js', () => {
  const repo = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const text = readFileSync(join(pkg, 'package.json'), 'utf8');
  assert.deepEqual(JSON.parse(text), {
    name: repo.name, version: repo.version, description: repo.description, type: repo.type, license: repo.license, repository: repo.repository, engines: repo.engines, bin: { selfwind: 'bin/selfwind.js' },
  });
  assert.equal(JSON.parse(text).name, 'selfwind');
  assert.equal(JSON.parse(text).repository.url, 'https://github.com/leonx03/selfwind');
  assert.ok(text.endsWith('}\n'));
});

test('import lines: an import line of the package names a .js file that is there, and a text that only looks like an import line stays', () => {
  const line = /^(?:import|export) .*from '(\.\.?\/[^']+)'/;
  let seen = 0;
  for (const f of filesIn(pkg).filter((x) => x.endsWith('.js'))) {
    for (const l of readFileSync(join(pkg, f), 'utf8').split('\n')) {
      const m = line.exec(l);
      if (m === null) continue;
      seen++;
      assert.ok(m[1].endsWith('.js'), `${f}: ${l}`);
      assert.ok(existsSync(join(pkg, dirname(f), m[1])), `${f}: ${l}`);
    }
  }
  assert.ok(seen > 50, String(seen));
  // The demo writes a TypeScript file into its throwaway repo. That text stands inside a line of code: it is no import line.
  assert.ok(readFileSync(join(pkg, 'src/cmd/demo.js'), 'utf8').includes("from '../src/add.ts';"));
  // Seven lines: an import, an export, an import with a comment behind it, the import of a Node module,
  // a comment that holds an import line, a line with a type, and a text inside a line of code.
  const ts = [
    "import { a } from './a.ts';", "export { b } from '../b.ts';", "import { c } from './c.ts'; // the file c.ts",
    "import { readFileSync } from 'node:fs';", "// as in: import { d } from './d.ts';", 'const n: number = 1;',
    "  + \"import { add } from '../src/add.ts';\";", '',
  ];
  const js = [
    "import { a } from './a.js';", "export { b } from '../b.js';", "import { c } from './c.js'; // the file c.ts",
    "import { readFileSync } from 'node:fs';", "// as in: import { d } from './d.ts';", 'const n         = 1;',
    "  + \"import { add } from '../src/add.ts';\";", '',
  ];
  assert.deepEqual(toJs(ts.join('\n')).split('\n'), js);
});

test('installed version: from a folder node_modules the package prints the version of the repo', () => {
  const version = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
  assert.equal(pkg, join(top, 'node_modules', 'selfwind'));
  const r = run(['version']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${version}\n`);
});

test('installed commands: the package lists the same commands with the same lines as the clone', () => {
  const clone = spawnSync(process.execPath, [BIN], { encoding: 'utf8', timeout: 120000 });
  assert.equal(clone.status, 2);
  assert.ok(clone.stderr.includes('\n  version: print the package version\n'));
  const r = run([]);
  assert.equal(r.status, 2);
  assert.equal(r.stderr, clone.stderr);
});

test('installed demo: the package carries a plan through its checkpoint, and proves it by starting itself', () => {
  const r = run(['demo', '--adapter', 'fake']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.split('\n').includes('done 0001-add'), r.stdout);
});

test('own entry: the entry point is bin/selfwind.ts in a clone and bin/selfwind.js in the package', async () => {
  assert.equal(BIN, join(ROOT, 'bin', 'selfwind.ts'));
  assert.equal((await fromPackage('src/self.js')).BIN, join(pkg, 'bin', 'selfwind.js'));
});

test('daemon entry: the command the daemon of the package runs in a repo starts bin/selfwind.js', async () => {
  assert.deepEqual((await fromPackage('src/cmd/daemon.js')).QUEUE_ONE, [process.execPath, join(pkg, 'bin', 'selfwind.js'), 'queue', '--one']);
});

test('pins entry: the pins command a builder of the package gets starts bin/selfwind.js', async () => {
  const entry = join(pkg, 'bin', 'selfwind.js').replace(/\\/g, '/');
  const section: string = (await fromPackage('src/run.js')).pinsSection('plans/p1.md', 't1');
  assert.ok(section.split('\n').includes(`node "${entry}" pins plans/p1.md t1 .selfwind/pins.json`), section);
});

test('brief entry: the start command of a plan session of the package starts bin/selfwind.js', async () => {
  const entry = join(pkg, 'bin', 'selfwind.js');
  const opening: string = (await fromPackage('src/cmd/plan.js')).opening(top, 'an idea');
  assert.ok(opening.includes(`\n- Start command: node ${entry} start "<goal>"\n`), opening.slice(-400));
});

test('not empty: a folder that holds something is refused and stays as it is, and an empty folder is taken', () => {
  const full = join(top, 'full');
  mkdirSync(full);
  writeFileSync(join(full, 'keep.txt'), 'mine\n');
  assert.throws(() => build(ROOT, full), { message: `the folder is not empty: ${full}` });
  assert.deepEqual(readdirSync(full), ['keep.txt']);
  const empty = join(top, 'empty');
  mkdirSync(empty);
  assert.deepEqual(build(ROOT, empty), { files: codeOfRepo().length });
  assert.deepEqual(filesIn(empty), filesIn(pkg));
});

test('other files: of a small repo of its own, build writes the .ts files of bin and src and of the folders below them, and leaves out a file of another kind', () => {
  const root = join(top, 'small');
  const files: Record<string, string> = {
    'bin/tool.ts': "import { n } from '../src/deep/n.ts';\nconsole.log(n);\n",
    'src/deep/n.ts': 'export const n: number = 1;\n',
    'src/notes.txt': 'no code\n',
    'skills/a/SKILL.md': '# A\n',
    'principles/a.md': '# A\n',
    'README.md': '# Small\n',
    'LICENSE': 'MIT\n',
    'package.json': '{"name":"small","version":"1.2.3","private":true,"type":"module","license":"MIT","engines":{"node":">=24"}}\n',
  };
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  const out = join(top, 'small-package');
  assert.equal(existsSync(out), false);
  assert.deepEqual(build(root, out), { files: 2 });
  assert.deepEqual(filesIn(out), ['LICENSE', 'README.md', 'bin/tool.js', 'package.json', 'principles/a.md', 'skills/a/SKILL.md', 'src/deep/n.js']);
  assert.equal(readFileSync(join(out, 'bin/tool.js'), 'utf8'), "import { n } from '../src/deep/n.js';\nconsole.log(n);\n");
  assert.equal(JSON.parse(readFileSync(join(out, 'package.json'), 'utf8')).version, '1.2.3');
});

test('build command: node scripts/build.ts with a folder, or with a folder and a version, makes the package and says so, and with anything else it prints its usage', () => {
  // This file imports scripts/build.ts at its top. That started no command: a command without a folder sets the exit code to 2.
  assert.equal(process.exitCode, undefined);
  const out = join(top, 'by-command');
  const opts = { cwd: top, encoding: 'utf8' as const, timeout: 120000 };
  // The folder is given by its name alone: it is made in the directory the command runs in, and the line names its whole path.
  const made = spawnSync(process.execPath, [SCRIPT, 'by-command'], opts);
  assert.equal(made.status, 0, made.stderr);
  const said = /^built (\d+) files of code in (.+)\n$/.exec(made.stdout);
  assert.ok(said !== null, made.stdout);
  assert.equal(Number(said[1]), codeOfRepo().length);
  assert.ok(isAbsolute(said[2]) && said[2].endsWith('by-command'), said[2]);
  assert.deepEqual(filesIn(out), filesIn(pkg));
  for (const args of [[], ['a', '1.2.3', 'c'], ['--help'], ['--help', '1.2.3']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], opts);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.ok(r.stderr.includes('usage: node scripts/build.ts <folder> [version]\n'), r.stderr);
    assert.equal(r.stdout, '');
  }
  // The folder now holds the package, so a second time it is refused.
  const again = spawnSync(process.execPath, [SCRIPT, out], opts);
  assert.equal(again.status, 1);
  assert.ok(again.stderr.includes(`the folder is not empty: ${out}\n`), again.stderr);
});

test('given version: with a version as its last argument the package carries that version and prints it, and without one the version of the repo', () => {
  const gpkg = join(top, 'given', 'node_modules', 'selfwind');
  build(ROOT, gpkg, '1.2.3');
  const repo = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
  assert.deepEqual(JSON.parse(readFileSync(join(gpkg, 'package.json'), 'utf8')), { ...repo, version: '1.2.3' });
  assert.deepEqual(filesIn(gpkg), filesIn(pkg));
  for (const f of filesIn(pkg).filter((x) => x !== 'package.json')) {
    assert.deepEqual(readFileSync(join(gpkg, f)), readFileSync(join(pkg, f)), f);
  }
  const shown = spawnSync(process.execPath, [join(gpkg, 'bin', 'selfwind.js'), 'version'], { cwd: top, encoding: 'utf8', timeout: 120000 });
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(shown.stdout, '1.2.3\n');
  const out = join(top, 'by-version', 'node_modules', 'selfwind');
  const opts = { cwd: top, encoding: 'utf8' as const, timeout: 120000 };
  const made = spawnSync(process.execPath, [SCRIPT, out, '4.5.6'], opts);
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stdout, /^built \d+ files of code in .+\n$/);
  assert.equal(JSON.parse(readFileSync(join(out, 'package.json'), 'utf8')).version, '4.5.6');
});

test('bad version: a version that is not three numbers with dots between them is refused, and no folder is made', () => {
  const line = (v: string) => `the version is not three numbers with dots between them: ${v}`;
  const texts = ['1.2', '1.2.3.4', 'v1.2.3', '1.2.3-beta.1', '01.2.3', '1.2.x', '1.2.3\n', ''];
  texts.forEach((text, i) => {
    const out = join(top, 'bad', `case-${i}`);
    assert.throws(() => build(ROOT, out, text), { message: line(text) });
    assert.equal(existsSync(out), false, JSON.stringify(text));
  });
  const opts = { cwd: top, encoding: 'utf8' as const, timeout: 120000 };
  for (const text of ['1.2', 'v1.2.3']) {
    const out = join(top, 'bad', `command-${text}`);
    const r = spawnSync(process.execPath, [SCRIPT, out, text], opts);
    assert.equal(r.status, 1, text);
    assert.equal(r.stderr, `${line(text)}\n`);
    assert.equal(r.stdout, '');
    assert.equal(existsSync(out), false);
  }
});

test('root fields: the package.json of the repo names its description and its repository, stays private and stays at version 0.0.0', () => {
  const text = readFileSync(join(ROOT, 'package.json'), 'utf8');
  const repo = JSON.parse(text);
  assert.equal(typeof repo.description, 'string');
  assert.equal(repo.description, 'An open-source software factory you attach to an existing repo.');
  assert.ok(repo.description.length > 0 && !repo.description.includes('\n'), repo.description);
  assert.deepEqual(repo.repository, { type: 'git', url: 'https://github.com/leonx03/selfwind' });
  assert.deepEqual(Object.keys(repo.repository), ['type', 'url']);
  assert.equal(repo.private, true);
  assert.equal(repo.version, '0.0.0');
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim());
  assert.equal(lines.filter((l) => l === '"url": "https://github.com/leonx03/selfwind"').length, 1);
});
