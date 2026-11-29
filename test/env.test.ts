import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv } from '../src/env.ts';

const WIN = process.platform === 'win32';

function hasName(env: Record<string, string>, name: string): boolean {
  return Object.keys(env).some((k) => (WIN ? k.toUpperCase() === name.toUpperCase() : k === name));
}

test('allowlist: only listed names reach the child, a token never does', () => {
  const canary = ['canary', '-value-', '42'].join('');
  const env = cleanEnv({
    PATH: '/bin',
    HOME: '/home/x',
    SHADOW_CANARY: canary,
    GH_ACCESS: canary,
  });
  assert.ok(hasName(env, 'PATH'));
  assert.ok(hasName(env, 'HOME'));
  assert.equal(hasName(env, 'SHADOW_CANARY'), false);
  assert.equal(hasName(env, 'GH_ACCESS'), false);
  assert.equal(Object.values(env).includes(canary), false);
});

test('allowlist: Windows matches names without case', { skip: !WIN }, () => {
  const env = cleanEnv({ Path: 'C:\\bin', path: 'C:\\other', USERNAME: 'u' });
  const paths = Object.keys(env).filter((k) => k.toUpperCase() === 'PATH');
  assert.equal(paths.length, 1);
  assert.ok(hasName(env, 'USERNAME'));
});

test('secret name: an extra whose name looks like a secret is refused', () => {
  const name = ['GH', '_', 'TO', 'KEN'].join('');
  assert.throws(() => cleanEnv({}, { [name]: 'v' }), /secret-looking/);
  assert.throws(() => cleanEnv({}, { my_api_key: 'v' }), /secret-looking/);
  assert.equal(cleanEnv({}, { GIT_CONFIG_SYSTEM: '/x' }).GIT_CONFIG_SYSTEM, '/x');
});

test('no credential helper: git in the clean environment reads no system or global config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-env-'));
  try {
    const sys = join(dir, 'system.gitconfig');
    const home = join(dir, 'home');
    mkdirSync(home);
    writeFileSync(sys, '[credential]\n\thelper = fixture-system-helper\n');
    writeFileSync(join(home, '.gitconfig'), '[credential]\n\thelper = fixture-global-helper\n');
    const args = ['config', '--get-all', 'credential.helper'];
    const env = cleanEnv({ ...process.env, HOME: home, USERPROFILE: home }, { GIT_CONFIG_SYSTEM: sys });
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    // Control: with the git config switches dropped, the same fixture is read, so the check above can fail.
    const open = { ...env };
    delete open.GIT_CONFIG_GLOBAL;
    delete open.GIT_CONFIG_NOSYSTEM;
    const c = spawnSync('git', args, { cwd: dir, env: open, encoding: 'utf8' });
    assert.equal(c.status, 0);
    assert.match(c.stdout, /fixture-system-helper/);
    assert.match(c.stdout, /fixture-global-helper/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
