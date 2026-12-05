# Plan 0025: Selfwind can be made into a package that npm installs

## Goal

Selfwind becomes installable with npm, without a clone. Today it runs only from a clone of this repo, as `node bin/selfwind.ts`: Node 24 runs the TypeScript files as they are. Node refuses to do that for a file under a folder `node_modules`, and that is where npm puts a package, so a package made from this repo as it stands installs and then does not start. With this plan one command, `node scripts/build.ts <folder>`, writes the package of Selfwind into a folder: every file of `bin/` and `src/` as plain JavaScript, the skills, the README, the license and a `package.json` whose command `selfwind` is `bin/selfwind.js`. So that the same code runs from a clone and from a package, the code no longer names its own entry point as `bin/selfwind.ts`: it takes the ending of its own files. Nothing is published and no account is needed: this is the first of three plans the owner agreed to on 2026-12-01, before the package for pip and before publishing from GitHub. It works when `npm pack` of that folder gives a file, `npm install` of that file gives a command `selfwind`, and the installed `selfwind version` prints the version and the installed `selfwind demo --adapter fake` carries its plan. Node 24 stays a need of the installed package.

## Read first

A builder reads Goal, Read first, How it runs and its own task. Nothing else.

- Code rules for every task:
  - TypeScript that Node 24 runs directly. No build step for the repo itself, no dependencies, nothing to install. Nothing checks the types, so write them right yourself.
  - Erasable syntax only: no `enum`, no `namespace`, no parameter properties, no decorators.
  - Imports carry the `.ts` extension. Type-only imports use `import type`.
  - Tests use `node:test` and `node:assert/strict`. A test builds its fixtures in a fresh directory under `os.tmpdir()` and removes it.
  - The name of a criterion's test contains the pattern from its `test` command, and no other test in that file does.
  - Child processes start from an argv array, never through a shell.
  - No secret-shaped literal in the repo, tests included.
  - Everything in the repo is in English.
- Work rules for every task:
  - This plan gives its code and its tests in full. Where it says "exactly the code below", "becomes the line of the block below" or "copy it", write those lines as they stand: the pins change them, and the code was run as it stands. Do not improve it, reorder it or add to it.
  - Where a task says that a line becomes another line, the line keeps the spaces in front of it. Every block shows its lines with their spaces.
  - Cap every test run at 300 s (`timeout 300 node --test ...`). A test that hangs is a finding, not something to wait for.
  - Run `test/build.test.ts` in full before you reply, not only the tests your criteria name. It takes about 5 seconds. Run `test/run.test.ts` (about 100 seconds) and `test/plan-cmd.test.ts` once too: they hold the paths of a clone. The driver runs the whole suite.
  - No test starts a real session of the harness, and neither do you: never run `claude`, and never run `selfwind queue`, `selfwind start`, `selfwind daemon`, `selfwind run`, `selfwind session`, `selfwind plan` or `selfwind seats --fresh`. Do not run `npm`. The driver runs the `use` command of the checkpoint; you do not.
  - No test that exists today is changed, renamed or removed. `test/build.test.ts` is new.
  - Each pin of your task stands in your task section with the find and the replace that were tried. Each makes its test fail and each find text stands in its file exactly once: hand the pins in as they stand.
  - Every text under "Pinned lines" stays in its file exactly as it is, exactly once.
- Pinned lines, by file. Criteria of earlier plans change these texts, so they stay:
  - `src/run.ts`: `const cp = plan.checkpoints.find((c) => c.status === 'open');`, `if (findings.length > 0) {`, `if (verdict.pass) { st.review = 'passed'; return; }`, `if (outcome === 'limited') {`, `append(ledger, { kind: 'review'`, `if (opts.answered !== undefined && !answerUsed) {`, `for (const t of tasks) addNote(t.id,`, `` const prompt = `${skillBody('builder')}\n\n${builderBrief(text, t.id)}\n${pinsSection(planFile, t.id)}` ``, `...(typeof r.turns === 'number' ? { turns: r.turns } : {}),`, `skipped.set(taskId, parseSkipped(replies.get(taskId) ?? ''));`, `` prompt: `${skillBody('reviewer')}\n\n${reviewerBrief(planText(), cp.id, diff, said)}\n${shown}`, ``, `const shown = filesSection(files, 'The files the diff names, as they stand after the build.', 'Not there any more');`, `...readingFields(r.limits),`, `const builders = modelsOf(config, 'builder');`, `const reviewers = modelsOf(config, 'reviewer');`, `const leads = modelsOf(config, 'lead');`
  - `src/cmd/daemon.ts`: `if (held === null) return running(await knock(path));`, `` appendFileSync(file, `${new Date().toISOString()} ${line}\n`); ``, `` held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } }); ``, `const onAbort = (): void => { killTree(child); };`, `const outReader = lineReader((line) => { out.push(line); onLine(line); });`, `daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });`
  - `src/cmd/plan.ts`: `const ideaLines = ['## Idea', '', idea, ''];`, `if (opts.print) { out(text); return 0; }`, `const [model, effort] = modelsOf(config, 'planner')[0];`
- What exists, read on 2026-12-01 with plan 0024 as the last plan on main:
  - `bin/` holds one file, `selfwind.ts`, and `src/` holds 49 files, in `src/`, `src/adapters/` and `src/cmd/`. All of them end in `.ts`.
  - `stripTypeScriptTypes(code)` of `node:module` gives the JavaScript of a TypeScript text. Every type becomes spaces, so each line keeps its place and its start, and a line `import type ...` becomes a line of spaces. The first line `#!/usr/bin/env node` of `bin/selfwind.ts` stays. The first call in a process prints an `ExperimentalWarning` on stderr.
  - Every import of a file of this repo in `bin/` and `src/` is one line that starts with `import ` or `export ` at the start of the line and ends with `from '<path>.ts';`, where the path starts with `./` or `../`. None is spread over more lines.
  - `src/cmd/demo.ts` writes a test file into the throwaway repo of the demo. Its text holds `import { add } from '../src/add.ts';` inside a string that stands in the middle of a line of code. That repo is no package, so there Node runs TypeScript: this text must stay as it is.
  - Four files name a file of Selfwind itself with `.ts` at its end. `bin/selfwind.ts` looks for the file of a command as `src/cmd/<name>.ts`, in three lines, and cuts those three characters off in a fourth. In `src/run.ts`, `pinsSection` and `proveStep` each have a line `const bin = join(SELFWIND, 'bin', 'selfwind.ts')`, the first with `.replace(/\\/g, '/')` behind it. `src/cmd/daemon.ts` has `QUEUE_ONE`, the command the daemon runs in a repo. `opening` in `src/cmd/plan.ts` has the line `const bin = join(SELFWIND, 'bin', 'selfwind.ts');` for the check and add commands of a session brief.
  - While it runs, Selfwind reads two things from its own folder: `skills/<name>/SKILL.md`, five files, and `package.json`, of which `selfwind version` prints the field `version`.
  - `package.json` of the repo holds `name` (`selfwind`), `version`, `private` (true), `type`, `license`, `bin`, `engines` and `scripts`. It does not change: the repo itself stays a package that cannot be published.
  - `selfwind demo --adapter fake` carries one plan in a throwaway repo with played sessions. Its proof starts the entry point of Selfwind as a process of its own, through the line of `proveStep` named above, and it ends with the line `done 0001-add` and exit code 0.
- The code and the tests of this plan were run on this PC on 2026-12-01, against the code that exists with plan 0024 in it: the tests of this plan passed, every pin made its test fail, and the whole suite stayed green: 887 tests, 885 passed, none failed, 2 skipped; the same 2 are skipped without this plan. The suite ran with a home directory of its own in which no harness is logged in.

## Tasks

```json
[
  {"id":"t1","checkpoint":"c1","title":"The code finds its own entry point by the ending of its files, and one command writes the package","owns":["src/self.ts","bin/selfwind.ts","src/run.ts","src/cmd/daemon.ts","src/cmd/plan.ts","scripts/build.ts","test/build.test.ts"],"waits":[],"why":""}
]
```

### t1

Seven files: two parts and one test file. First the code stops naming `bin/selfwind.ts` and takes the ending of its own files. Then `scripts/build.ts` writes the package. The tests build the package once and run it from a folder `node_modules`, so they hold both parts.

**`src/self.ts`** is new and is exactly the code below. Copy it; change no line.

```ts
// The entry point of the Selfwind that runs: bin/selfwind.ts in a clone, bin/selfwind.js in a package that scripts/build.ts made.
// It ends the way this file ends.
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);

export const BIN: string = join(dirname(HERE), '..', 'bin', `selfwind${extname(HERE)}`);
```

**`bin/selfwind.ts`** becomes exactly the code below. Copy it; change no line. Against the file as it stands: the import of `node:path` gets `extname`; the two constants `here` and `ext` and the comment line between `cmdDir` and `ext` are new, and `cmdDir` uses `here`; and four lines use `ext` where they named the ending `.ts` or its length: the one in `load`, the two in `usage` (the one with `.endsWith(` and the one with `.slice(`) and the one that starts with `if (!name || `.

```ts
#!/usr/bin/env node
import { existsSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface Command {
  summary: string;
  main(args: string[]): Promise<number>;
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

**`src/run.ts`**: three changes. No other line of the file changes.

1. Directly after the line `import type { Seat, SeatEvent } from './seats.ts';` comes the line of the block below.

```ts
import { BIN } from './self.ts';
```

2. In `pinsSection`, the line that starts with `  const bin = join(SELFWIND, 'bin', 'selfwind.ts').replace(` becomes the line of the block below.

```ts
  const bin = BIN.replace(/\\/g, '/');
```

3. In `proveStep`, the line `    const bin = join(SELFWIND, 'bin', 'selfwind.ts');` becomes the line of the block below.

```ts
    const bin = BIN;
```

**`src/cmd/daemon.ts`**: four changes. No other line of the file changes.

1. The line `import { fileURLToPath } from 'node:url';` goes.
2. Directly after the line `import { readRepos } from '../repos.ts';` comes the line of the block below.

```ts
import { BIN } from '../self.ts';
```

3. The line that starts with `const SELFWIND = ` goes. The line `const WIN = process.platform === 'win32';` above it and the empty line below it stay.
4. The comment line that starts with `// The command the daemon runs in a repo: ` and the line after it, which starts with `export const QUEUE_ONE`, become the two lines of the block below.

```ts
// The command the daemon runs in a repo: this node, the entry point of this Selfwind, queue --one.
export const QUEUE_ONE: string[] = [process.execPath, BIN, 'queue', '--one'];
```

**`src/cmd/plan.ts`**: two changes. No other line of the file changes.

1. Directly after the line `import { modelsOf, readConfig } from '../config.ts';` comes the line of the block below.

```ts
import { BIN } from '../self.ts';
```

2. In `opening`, the line `  const bin = join(SELFWIND, 'bin', 'selfwind.ts');` becomes the line of the block below.

```ts
  const bin = BIN;
```

**`scripts/build.ts`** is new, in a new folder `scripts/`, and is exactly the code below. Copy it; change no line.

```ts
// Makes the package of Selfwind in a folder: the code as plain JavaScript, the skills, the README, the license and a package.json.
//   node scripts/build.ts <folder>
// Node runs the .ts files of a clone as they are, and refuses to do that for a file under node_modules. So the package holds
// each file of bin/ and src/ as .js: its types taken out, and the .ts at the end of its import lines turned into .js.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node scripts/build.ts <folder>';
const CODE = ['bin', 'src'];
const COPIED = ['skills', 'README.md', 'LICENSE'];
const FIELDS = ['name', 'version', 'type', 'license', 'engines'];
// An import or export line that names a file of this repo: the line starts with the word, and the file follows `from`.
const IMPORT = /^((?:import|export) .*from '\.\.?\/[^']+)\.ts(')/;

// The .ts files under one folder of the root and the folders below it, as paths from the root. A file of another kind is left out.
function sources(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(dir, name));
}

// The JavaScript of one TypeScript file. Every line keeps its place.
export function toJs(code: string): string {
  return stripTypeScriptTypes(code).split('\n').map((line) => line.replace(IMPORT, '$1.js$2')).join('\n');
}

// Writes the package of the repo at `root` into a folder that is not there yet or is empty. Gives the number of code files it wrote.
export function build(root: string, out: string): { files: number } {
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the folder is not empty: ${out}`);
  const code = CODE.flatMap((dir) => sources(root, dir));
  for (const rel of code) {
    const to = join(out, `${rel.slice(0, -3)}.js`);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, toJs(readFileSync(join(root, rel), 'utf8')));
  }
  for (const name of COPIED) cpSync(join(root, name), join(out, name), { recursive: true });
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;
  const made: Record<string, unknown> = {};
  for (const field of FIELDS) made[field] = pkg[field];
  made.bin = { selfwind: 'bin/selfwind.js' };
  writeFileSync(join(out, 'package.json'), `${JSON.stringify(made, null, 2)}\n`);
  return { files: code.length };
}

function main(args: string[]): number {
  if (args.length !== 1 || args[0].startsWith('--')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    const out = resolve(args[0]);
    const { files } = build(ROOT, out);
    process.stdout.write(`built ${files} files of code in ${out}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}

// Only when this file is the program that node was started with, not when a test imports it.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
```

**`test/build.test.ts`** is new and is exactly the code below. Copy it; change no line. Its `before` builds the package once, into `<a fresh directory>/node_modules/selfwind`, and its `after` removes that directory.

```ts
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

test('package files: the package holds each file of bin and src as .js, the skills, the README, the license and a package.json, and nothing else', () => {
  const code = codeOfRepo();
  // bin and src hold TypeScript only. A file of another kind there would not reach the package: this line says so first.
  assert.deepEqual(code.filter((f) => !f.endsWith('.ts')), []);
  const skills = filesIn(join(ROOT, 'skills')).map((f) => `skills/${f}`);
  assert.ok(skills.includes('skills/lead/SKILL.md'));
  const want = [...code.map((f) => `${f.slice(0, -3)}.js`), ...skills, 'LICENSE', 'README.md', 'package.json'].sort();
  assert.deepEqual(filesIn(pkg), want);
  for (const f of [...skills, 'LICENSE', 'README.md']) assert.equal(readFileSync(join(pkg, f), 'utf8'), readFileSync(join(ROOT, f), 'utf8'), f);
});

test('package json: the package has the name, the version, the type, the license and the engines of the repo, and its bin is bin/selfwind.js', () => {
  const repo = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const text = readFileSync(join(pkg, 'package.json'), 'utf8');
  assert.deepEqual(JSON.parse(text), {
    name: repo.name, version: repo.version, type: repo.type, license: repo.license, engines: repo.engines, bin: { selfwind: 'bin/selfwind.js' },
  });
  assert.equal(JSON.parse(text).name, 'selfwind');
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

test('brief entry: the check and add commands of a plan session of the package start bin/selfwind.js', async () => {
  const entry = join(pkg, 'bin', 'selfwind.js');
  const opening: string = (await fromPackage('src/cmd/plan.js')).opening(top, 'an idea');
  assert.ok(opening.includes(`\n- Check command: node ${entry} check <draft file>\n`), opening.slice(-400));
  assert.ok(opening.includes(`\n- Add command: node ${entry} add <draft file>\n`), opening.slice(-400));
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
  assert.deepEqual(filesIn(out), ['LICENSE', 'README.md', 'bin/tool.js', 'package.json', 'skills/a/SKILL.md', 'src/deep/n.js']);
  assert.equal(readFileSync(join(out, 'bin/tool.js'), 'utf8'), "import { n } from '../src/deep/n.js';\nconsole.log(n);\n");
  assert.equal(JSON.parse(readFileSync(join(out, 'package.json'), 'utf8')).version, '1.2.3');
});

test('build command: node scripts/build.ts with one folder makes the package and says so, and with anything else it prints its usage', () => {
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
  for (const args of [[], ['a', 'b'], ['--help']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], opts);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.ok(r.stderr.includes('usage: node scripts/build.ts <folder>\n'), r.stderr);
    assert.equal(r.stdout, '');
  }
  // The folder now holds the package, so a second time it is refused.
  const again = spawnSync(process.execPath, [SCRIPT, out], opts);
  assert.equal(again.status, 1);
  assert.ok(again.stderr.includes(`the folder is not empty: ${out}\n`), again.stderr);
});
```

What the code does, rule by rule. The test that holds a rule stands behind it in brackets; all of them are in `test/build.test.ts`.

- `BIN` of `src/self.ts` is `bin/selfwind.ts` of the repo in a clone, and `bin/selfwind.js` of the package in the package. (`own entry`)
- From the package, in a folder `node_modules`, `selfwind version` exits 0 and prints the version of the repo: the entry point finds the file of a command by its own ending. (`installed version`)
- From the package, `selfwind` with no argument exits 2 and lists the same commands with the same lines as the clone does. (`installed commands`)
- From the package, `selfwind demo --adapter fake` exits 0 and prints the line `done 0001-add`: `proveStep` starts the entry point of the package. (`installed demo`)
- In the package, the pins command that `pinsSection` gives a builder starts `bin/selfwind.js` of the package, with forward slashes in its path. (`pins entry`)
- In the package, `QUEUE_ONE` is this node, `bin/selfwind.js` of the package, `queue` and `--one`. (`daemon entry`)
- In the package, the lines `- Check command: ` and `- Add command: ` of a session brief name `bin/selfwind.js` of the package. (`brief entry`)
- In a clone these paths stay the ones of today. (the tests that exist: `pins command` in `test/run.test.ts` for `pinsSection`, and `opening: the brief holds the idea, the root, the number and the commands` in `test/plan-cmd.test.ts` for the session brief)
- For this repo, the package holds each file of `bin/` and `src/` as a `.js` file at the same place, `skills/`, `README.md` and `LICENSE` as they are, a `package.json`, and nothing else. (`package files`)
- `build(root, out)` works for a root that is not this repo and for a folder that is not there yet. It writes each `.ts` file under `bin/` and `src/` of the root, also in a folder below them, as a `.js` file at the same place under `out`, and leaves out a file there that does not end in `.ts`. It gives the number of code files it wrote. (`other files`)
- The `package.json` of the package holds `name`, `version`, `type`, `license` and `engines` as the repo has them and `bin` with `selfwind` on `bin/selfwind.js`, no other field, and ends with a line break. (`package json`)
- `toJs(code)` takes the types out, and each line keeps its place. A line that starts with `import ` or `export ` and names a file of this repo after `from` gets `.js` in place of the `.ts` of that file, also when a comment stands behind it. The import of a Node module stays. A comment line that holds an import line stays, and so does such a text inside a line of code. In the package every import line of a file of the package names a `.js` file that is there, and the text of the demo stays. (`import lines`)
- A folder that holds something is refused with the error `the folder is not empty: <folder>` and stays as it is. A folder that is there and empty is taken, and `build` gives the number of code files it wrote. (`not empty`)
- `node scripts/build.ts <folder>` builds the package of this repo into that folder, prints `built <n> files of code in <folder>` and exits 0. A folder that is given by its name alone is made in the directory the command runs in, and the line names its whole path. With no argument, with two, or with one that starts with `--`, it prints `usage: node scripts/build.ts <folder>` on stderr, nothing on stdout, and exits 2. When `build` throws, it prints the message on stderr and exits 1. A file that imports `scripts/build.ts` starts no command. (`build command`)

The pins change these lines. Each was tried as it is written here: hand them in as they stand.

- `self-entry`, in `src/self.ts`: Name the entry point of a clone everywhere. The pin that was tried: find `selfwind${extname(HERE)}`, replace `selfwind.ts`.
- `cli-version`, in `bin/selfwind.ts`: Look for the files of the commands as `.ts` files only. The pin that was tried: find `const ext = extname(here);`, replace `const ext = '.ts';`.
- `cli-commands`, in `bin/selfwind.ts`: List only `.ts` files as commands. The pin that was tried: find `.filter((f) => f.endsWith(ext))`, replace `.filter((f) => f.endsWith('.ts'))`.
- `run-prove-entry`, in `src/run.ts`: Prove with the entry point of a clone. The pin that was tried: find `const bin = BIN;`, replace `const bin = join(SELFWIND, 'bin', 'selfwind.ts');`.
- `run-pins-entry`, in `src/run.ts`: Give a builder the entry point of a clone. The pin that was tried: find `const bin = BIN.replace(`, replace `const bin = join(SELFWIND, 'bin', 'selfwind.ts').replace(`.
- `daemon-entry`, in `src/cmd/daemon.ts`: Let the daemon start the entry point of a clone. The pin that was tried: find `[process.execPath, BIN, 'queue', '--one']`, replace `[process.execPath, 'bin/selfwind.ts', 'queue', '--one']`.
- `brief-entry`, in `src/cmd/plan.ts`: Name the entry point of a clone in a session brief. The pin that was tried: find `const bin = BIN;`, replace `const bin = join(SELFWIND, 'bin', 'selfwind.ts');`.
- `build-package-files`, in `scripts/build.ts`: Leave the skills out of the package. The pin that was tried: find `const COPIED = ['skills', 'README.md', 'LICENSE'];`, replace `const COPIED = ['README.md', 'LICENSE'];`.
- `build-other-files`, in `scripts/build.ts`: Take a file of another kind for code. The pin that was tried: find `.filter((name) => name.endsWith('.ts'))`, replace `.filter((name) => name.includes('.'))`.
- `build-package-json`, in `scripts/build.ts`: Keep the bin of the repo. The pin that was tried: find `made.bin = { selfwind: 'bin/selfwind.js' };`, replace `made.bin = pkg.bin;`.
- `build-import-lines`, in `scripts/build.ts`: Leave the import lines as they are. The pin that was tried: find `line.replace(IMPORT, '$1.js$2')`, replace `line.replace(IMPORT, '$1.ts$2')`.
- `build-not-empty`, in `scripts/build.ts`: Write into a folder that holds something. The pin that was tried: find `readdirSync(out).length > 0`, replace `readdirSync(out).length < 0`.
- `build-command`, in `scripts/build.ts`: Exit 0 after the usage. The pin that was tried: find `return 2;`, replace `return 0;`.

## Checkpoints

```json
[
  {"id":"c1","title":"Selfwind can be made into a package that npm installs","delivers":"`node scripts/build.ts <folder>` writes the package of Selfwind as plain JavaScript, and the same code runs from a clone and from that package. `npm pack` and `npm install` of it give a command `selfwind` that works.","use":["node","-e","const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const top=fs.mkdtempSync(path.join(os.tmpdir(),'selfwind-use-'));const home=path.join(top,'home'),out=path.join(top,'package'),prefix=path.join(top,'prefix');fs.mkdirSync(home);const env={...process.env,HOME:home,USERPROFILE:home,npm_config_cache:path.join(top,'cache'),npm_config_update_notifier:'false'};for(const k of Object.keys(env))if(k.toUpperCase()==='CLAUDE_CONFIG_DIR')delete env[k];const node=(args,cwd)=>cp.spawnSync(process.execPath,args,{cwd,env,encoding:'utf8',timeout:240000});const said=[];const step=(name,r,good)=>{const ok=r.status===0&&good(String(r.stdout));said.push((ok?'ok   ':'BAD  ')+name+(ok?'':': exit '+r.status+' '+String(r.stdout).slice(-300)+String(r.stderr).slice(-300)));return ok};const dir=path.dirname(process.execPath);const npm=[path.join(dir,'node_modules','npm','bin','npm-cli.js'),path.join(dir,'..','lib','node_modules','npm','bin','npm-cli.js')].find((f)=>fs.existsSync(f));let ok=npm!==undefined;if(!ok)said.push('BAD  no npm next to '+process.execPath);ok=ok&&step('node scripts/build.ts',node(['scripts/build.ts',out],process.cwd()),(o)=>o.startsWith('built '));ok=ok&&step('npm pack',node([npm,'pack','--pack-destination',top],out),()=>fs.readdirSync(top).some((f)=>f.endsWith('.tgz')));const tgz=ok?path.join(top,fs.readdirSync(top).find((f)=>f.endsWith('.tgz'))):'';ok=ok&&step('npm install',node([npm,'install','--global','--offline','--no-audit','--no-fund','--prefix',prefix,tgz],top),()=>true);const lib=process.platform==='win32'?path.join(prefix,'node_modules','selfwind'):path.join(prefix,'lib','node_modules','selfwind');const shim=process.platform==='win32'?path.join(prefix,'selfwind.cmd'):path.join(prefix,'bin','selfwind');const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;ok=ok&&step('npm made the command selfwind',{status:fs.existsSync(shim)?0:1,stdout:'',stderr:shim},()=>true);ok=ok&&step('the installed selfwind version',node([path.join(lib,'bin','selfwind.js'),'version'],top),(o)=>o===version+'\\n');ok=ok&&step('the installed selfwind demo',node([path.join(lib,'bin','selfwind.js'),'demo','--adapter','fake'],top),(o)=>o.split('\\n').includes('done 0001-add'));process.stdout.write(said.join('\\n')+'\\n');fs.rmSync(top,{recursive:true,force:true,maxRetries:5,retryDelay:200});process.exit(ok?0:1)"],"status":"done","commit":"7d32bac873b0b87ac7b3cd4912205a90d5d385b4","evidence":"2026-12-01T19:20:37.139Z: 13 of 13 criteria proved. Tokens 639401, wall clock 260 s, human touches 0. Levels: t1 haiku/low, reviewer haiku/high."}
]
```

## How it runs

1. One checkpoint with one task.
2. The driver does the rest in its fixed order: build the task in a scratch worktree, promote the files the task owns, prove the criteria, have a fresh reviewer with no write tools read the diff, run the `use` command, commit.
3. The driver runs the `use` command in the root of the plan's work tree, so `scripts/build.ts` is the code this plan builds. The command makes a directory of its own with an empty home, a cache for npm and a folder that stands for the place npm installs into, and it sets `HOME` and `USERPROFILE` on that home. It starts npm as `node <npm-cli.js>`, without a shell: the `npm-cli.js` under `node_modules/npm/bin` in the folder of this node, or else under `lib/node_modules/npm/bin` one folder up. Then it does what a user does, in six steps, and prints one line per step: `node scripts/build.ts <its package folder>`; `npm pack` of that folder, which gives a `.tgz` file; `npm install --global --offline --prefix <its install folder>` of that file, which reaches no registry because the package has no dependencies; a look whether npm made the command `selfwind` (`selfwind.cmd` on Windows, `bin/selfwind` elsewhere); the installed `bin/selfwind.js version`, which has to print the version of `package.json`; and the installed `bin/selfwind.js demo --adapter fake`, which has to print the line `done 0001-add`. It exits 0 when all six pass, and removes its directory. On the code of before this plan it exits 1 at the first step: `scripts/build.ts` is not there. It takes about ten seconds. It needs npm on the PC that runs it.
4. The daemon carries the plan and ships it, or `node bin/selfwind.ts queue` when no daemon runs.

## The proof

```json
[
  {"id":"self-entry","task":"t1","claim":"The entry point is bin/selfwind.ts in a clone and bin/selfwind.js in the package.","test":["node","--test","--test-name-pattern","own entry","test/build.test.ts"],"mutation":{"file":"src/self.ts","intent":"Name the entry point of a clone everywhere.","find":"selfwind${extname(HERE)}","replace":"selfwind.ts"},"status":"passed","evidence":"2026-12-01T19:18:49.676Z test 212 ms, changed run exit 1"},
  {"id":"cli-version","task":"t1","claim":"From a folder node_modules the package prints the version of the repo.","test":["node","--test","--test-name-pattern","installed version","test/build.test.ts"],"mutation":{"file":"bin/selfwind.ts","intent":"Look for the files of the commands as .ts files only.","find":"const ext = extname(here);","replace":"const ext = '.ts';"},"status":"passed","evidence":"2026-12-01T19:18:50.114Z test 218 ms, changed run exit 1"},
  {"id":"cli-commands","task":"t1","claim":"The package lists the same commands with the same lines as the clone.","test":["node","--test","--test-name-pattern","installed commands","test/build.test.ts"],"mutation":{"file":"bin/selfwind.ts","intent":"List only .ts files as commands.","find":".filter((f) => f.endsWith(ext))","replace":".filter((f) => f.endsWith('.ts'))"},"status":"passed","evidence":"2026-12-01T19:18:50.841Z test 375 ms, changed run exit 1"},
  {"id":"run-prove-entry","task":"t1","claim":"The package carries the plan of the demo and proves it with its own entry point.","test":["node","--test","--test-name-pattern","installed demo","test/build.test.ts"],"mutation":{"file":"src/run.ts","intent":"Prove with the entry point of a clone.","find":"const bin = BIN;","replace":"const bin = join(SELFWIND, 'bin', 'selfwind.ts');"},"status":"passed","evidence":"2026-12-01T19:18:55.865Z test 1729 ms, changed run exit 1"},
  {"id":"run-pins-entry","task":"t1","claim":"The pins command a builder of the package gets starts bin/selfwind.js.","test":["node","--test","--test-name-pattern","pins entry","test/build.test.ts"],"mutation":{"file":"src/run.ts","intent":"Give a builder the entry point of a clone.","find":"const bin = BIN.replace(","replace":"const bin = join(SELFWIND, 'bin', 'selfwind.ts').replace("},"status":"passed","evidence":"2026-12-01T19:18:56.276Z test 210 ms, changed run exit 1"},
  {"id":"daemon-entry","task":"t1","claim":"The command the daemon of the package runs in a repo starts bin/selfwind.js.","test":["node","--test","--test-name-pattern","daemon entry","test/build.test.ts"],"mutation":{"file":"src/cmd/daemon.ts","intent":"Let the daemon start the entry point of a clone.","find":"[process.execPath, BIN, 'queue', '--one']","replace":"[process.execPath, 'bin/selfwind.ts', 'queue', '--one']"},"status":"passed","evidence":"2026-12-01T19:18:56.659Z test 189 ms, changed run exit 1"},
  {"id":"brief-entry","task":"t1","claim":"The check and add commands of a session brief of the package start bin/selfwind.js.","test":["node","--test","--test-name-pattern","brief entry","test/build.test.ts"],"mutation":{"file":"src/cmd/plan.ts","intent":"Name the entry point of a clone in a session brief.","find":"const bin = BIN;","replace":"const bin = join(SELFWIND, 'bin', 'selfwind.ts');"},"status":"passed","evidence":"2026-12-01T19:18:57.050Z test 197 ms, changed run exit 1"},
  {"id":"build-package-files","task":"t1","claim":"The package holds each file of bin and src as .js, the skills, the README, the license and a package.json, and nothing else.","test":["node","--test","--test-name-pattern","package files","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Leave the skills out of the package.","find":"const COPIED = ['skills', 'README.md', 'LICENSE'];","replace":"const COPIED = ['README.md', 'LICENSE'];"},"status":"passed","evidence":"2026-12-01T19:18:57.442Z test 193 ms, changed run exit 1"},
  {"id":"build-other-files","task":"t1","claim":"Of a small repo of its own, build writes the .ts files of bin and src and of the folders below them, and leaves out a file of another kind.","test":["node","--test","--test-name-pattern","other files","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Take a file of another kind for code.","find":".filter((name) => name.endsWith('.ts'))","replace":".filter((name) => name.includes('.'))"},"status":"passed","evidence":"2026-12-01T19:18:57.828Z test 194 ms, changed run exit 1"},
  {"id":"build-package-json","task":"t1","claim":"The package.json of the package has the name, the version, the type, the license and the engines of the repo, and its bin is bin/selfwind.js.","test":["node","--test","--test-name-pattern","package json","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Keep the bin of the repo.","find":"made.bin = { selfwind: 'bin/selfwind.js' };","replace":"made.bin = pkg.bin;"},"status":"passed","evidence":"2026-12-01T19:18:58.198Z test 184 ms, changed run exit 1"},
  {"id":"build-import-lines","task":"t1","claim":"An import line of the package names a .js file that is there, and a text that only looks like an import line stays.","test":["node","--test","--test-name-pattern","import lines","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Leave the import lines as they are.","find":"line.replace(IMPORT, '$1.js$2')","replace":"line.replace(IMPORT, '$1.ts$2')"},"status":"passed","evidence":"2026-12-01T19:18:58.592Z test 202 ms, changed run exit 1"},
  {"id":"build-not-empty","task":"t1","claim":"A folder that holds something is refused and stays as it is.","test":["node","--test","--test-name-pattern","not empty","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Write into a folder that holds something.","find":"readdirSync(out).length > 0","replace":"readdirSync(out).length < 0"},"status":"passed","evidence":"2026-12-01T19:18:59.102Z test 267 ms, changed run exit 1"},
  {"id":"build-command","task":"t1","claim":"node scripts/build.ts with one folder makes the package and says so, and with anything else it prints its usage and exits 2.","test":["node","--test","--test-name-pattern","build command","test/build.test.ts"],"mutation":{"file":"scripts/build.ts","intent":"Exit 0 after the usage.","find":"return 2;","replace":"return 0;"},"status":"passed","evidence":"2026-12-01T19:19:00.009Z test 516 ms, changed run exit 1"}
]
```

`find` and `replace` start empty, as the plan form asks. The builder hands in the pins in its reply, in the form its skill gives, and the task section gives each pin with the find and the replace that were tried.

## Review and hand over

The reviewer gets the checkpoint's records and the diff, and answers: does each test really test its claim, does each pin match its intent and change behaviour, did anything change outside the owned files, is anything secret-shaped in the diff, does every text under "Pinned lines" still stand exactly once in its file, are `src/self.ts`, `bin/selfwind.ts`, `scripts/build.ts` and `test/build.test.ts` the code of this plan line for line, did `src/run.ts`, `src/cmd/daemon.ts` and `src/cmd/plan.ts` change in the places the task names and nowhere else, does any test start a real session or npm, and does any test leave a directory behind.

Hand over: the plan file and git are the whole state. To see it yourself after the ship, in a clone: `node scripts/build.ts <a folder outside the clone>`, then `npm pack` in that folder and `npm install -g` of the file it names. That installs Selfwind as it stands on your PC; nothing goes to a registry.

Left out on purpose, with the reason:

- Publishing, the lines in the README about `npm install`, and the package for pip. They are the next plans.
- A version from a tag. The package gets the `version` of `package.json`, `0.0.0` today. The plan that publishes sets it from the tag the owner pushes.
- The fields `repository`, `description` and `keywords` in the `package.json` of the package. The page of the package on npm needs them, and so does a publish from GitHub. They come with the plan that publishes.
- The pictures of the README. The README of the package names `docs/img/` and the package does not hold that folder. A page on npm shows them once the package names its repository; the plan that publishes sees to it.
- A line in `.gitignore` for a build folder, and a `scripts` line in `package.json`. The folder is the choice of whoever runs the command, and no test and no step of the driver builds inside the repo.
- A file of another kind than `.ts` under `bin/` or `src/` in the package. The build leaves such a file out, and there is none today. The first assertion of the test `package files` fails on the day one is added, so that day somebody decides whether the package needs it.
- Source maps, one bundled file, smaller files. Nobody asked for them: the package holds the same files as the repo, so a line number in an error is the line number in the repo.
- The `use` command reaches npm as `node <npm-cli.js next to node>`. On a PC where npm stands somewhere else it stops at its first line and says so.
- Nothing was run on Linux. The `use` command has a branch for the place npm installs into there, and that branch was not tried.

Next plans, in order. Each is planned when its turn comes:

1. The package for pip: the same JavaScript in a Python package whose command `selfwind` starts Node, with a clear line when Node 24 is not there.
2. Publishing from GitHub when the owner pushes a version tag, with no stored key, to npm and to PyPI under the owner's accounts, and the two install lines in the README.
3. A section about the models of each role in `docs/commands.md`. It waits for the owner's answer about a test for each sentence of a documentation file.

## Replaced

- build-package-files, replaced by 0069-selfwind-gets-own-set: The package holds each file of bin and src as .js, the skills, the principles, the README, the license and a package.json, and nothing else.
