// Makes the package of Selfwind in a folder: the code as plain JavaScript, the skills, the principles, the README, the license and a package.json.
//   node scripts/build.ts <folder>
// Node runs the .ts files of a clone as they are, and refuses to do that for a file under node_modules. So the package holds
// each file of bin/ and src/ as .js: its types taken out, and the .ts at the end of its import lines turned into .js.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node scripts/build.ts <folder> [version]';
const CODE = ['bin', 'src'];
const COPIED = ['skills', 'principles', 'README.md', 'LICENSE'];
const FIELDS = ['name', 'version', 'description', 'type', 'license', 'repository', 'engines'];
// Three whole numbers with a dot between them; no number has a zero in front of another digit.
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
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
// With a `version` the package carries that version; without one, the version of the repo.
export function build(root: string, out: string, version?: string): { files: number } {
  if (version !== undefined && !VERSION.test(version)) throw new Error(`the version is not three numbers with dots between them: ${version}`);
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
  if (version !== undefined) made.version = version;
  made.bin = { selfwind: 'bin/selfwind.js' };
  writeFileSync(join(out, 'package.json'), `${JSON.stringify(made, null, 2)}\n`);
  return { files: code.length };
}

function main(args: string[]): number {
  if (args.length < 1 || args.length > 2 || args[0].startsWith('--')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    const out = resolve(args[0]);
    const { files } = build(ROOT, out, args[1]);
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
