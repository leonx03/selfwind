import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

function run(file: string, args: string[], cwd: string) {
  // A nested `node` must not inherit the outer test runner's context variable.
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [file, ...args], { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120_000 });
}

test('version prints the package.json version and exits 0', () => {
  const r = run(CLI, ['version'], ROOT);
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
  assert.equal(r.stdout, `${version}\n`);
  assert.equal(r.status, 0, r.stderr);
});

test('version prints the package.json version read at runtime, not a literal', () => {
  // Copy the command into a tree whose package.json has a version no source file could know.
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-version-'));
  try {
    mkdirSync(join(dir, 'src', 'cmd'), { recursive: true });
    copyFileSync(join(ROOT, 'src', 'cmd', 'version.ts'), join(dir, 'src', 'cmd', 'version.ts'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '7.8.9-fixture', type: 'module' }));
    const runner = join(dir, 'run.mjs');
    writeFileSync(runner, "const m = await import('./src/cmd/version.ts');\nprocess.exitCode = await m.main([]);\n");
    const r = run(runner, [], dir);
    assert.equal(r.stdout, '7.8.9-fixture\n');
    assert.equal(r.status, 0, r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version prints the package.json version only; any argument exits 2 with usage on stderr', () => {
  for (const args of [['version', 'extra'], ['version', '--json']]) {
    const r = run(CLI, args, ROOT);
    assert.equal(r.status, 2, `args ${args.join(' ')}`);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, 'usage: selfwind version\n');
  }
});
