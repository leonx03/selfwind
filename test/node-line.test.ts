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
