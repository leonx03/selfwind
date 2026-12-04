import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGES, languageFile, loadLanguage, readLanguage, writeLanguage } from '../src/language.ts';
import { summary } from '../src/cmd/language.ts';
import { claim, endpointName } from '../src/endpoint.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const SUMMARY = 'language [en|nl]: the language agents write the owner\'s questions and directions in';

interface Run { code: number | null; stdout: string; stderr: string }

function homeDir(): string {
  return mkdtempSync(join(tmpdir(), 'selfwind-language-home-'));
}

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function cli(args: string[], home: string): Run {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function run(args: string[], home: string): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      windowsHide: true,
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('language store: no file is en, a written language reads back as its exact file text, and a bad file throws with its path', () => {
  const home = homeDir();
  try {
    assert.equal(readLanguage(home), 'en');
    assert.deepEqual(loadLanguage(null), { language: 'en' });

    writeLanguage('nl', home);
    assert.equal(readLanguage(home), 'nl');
    assert.equal(readFileSync(languageFile(home), 'utf8'), '{"language":"nl"}\n');
    assert.equal(languageFile(home), join(home, '.selfwind', 'language.json'));
    const folder = join(home, '.selfwind');
    assert.deepEqual(readdirSync(folder).filter((f) => f.endsWith('.tmp')), []);

    for (const bad of [
      'not json',
      '["nl"]',
      '"nl"',
      '{}',
      '{"language":"nl","extra":1}',
      '{"language":"de"}',
    ]) {
      const r = loadLanguage(bad);
      assert.ok('error' in r, bad);
      assert.equal('language' in r, false, bad);
    }
    assert.deepEqual(Object.keys(LANGUAGES), ['en', 'nl']);

    writeFileSync(languageFile(home), '{"language":"de"}\n');
    assert.throws(() => readLanguage(home), (err: Error) => err.message.includes(languageFile(home)));
  } finally {
    removeDir(home);
  }
});

test('language command: sets nl, a new process reads nl, refuses an unknown code or two codes, fails on a bad file and goes back to en', () => {
  const home = homeDir();
  try {
    const set = cli(['language', 'nl'], home);
    assert.equal(set.code, 0, set.stderr);
    assert.equal(set.stdout, 'language nl (Dutch): the next questions, recommendations and directions are written in Dutch; plans, goals and code stay English\n');

    const read = cli(['language'], home);
    assert.equal(read.code, 0, read.stderr);
    assert.equal(read.stdout, 'nl (Dutch)\n');

    const before = readFileSync(languageFile(home), 'utf8');
    const bad = cli(['language', 'de'], home);
    assert.equal(bad.code, 2);
    assert.equal(bad.stderr, 'usage: selfwind language [en|nl]\n');
    assert.equal(readFileSync(languageFile(home), 'utf8'), before);

    const two = cli(['language', 'nl', 'en'], home);
    assert.equal(two.code, 2);
    assert.equal(two.stderr, 'usage: selfwind language [en|nl]\n');
    assert.equal(readFileSync(languageFile(home), 'utf8'), before);

    const back = cli(['language', 'en'], home);
    assert.equal(back.code, 0, back.stderr);
    const readEn = cli(['language'], home);
    assert.equal(readEn.code, 0, readEn.stderr);
    assert.equal(readEn.stdout, 'en (English)\n');

    writeFileSync(languageFile(home), '{"language":"de"}\n');
    const broken = cli(['language'], home);
    assert.equal(broken.code, 1);
    assert.equal(broken.stdout, '');
    assert.ok(broken.stderr.includes(languageFile(home)), broken.stderr);

    const none = homeDir();
    try {
      const plain = cli([], none);
      assert.equal(plain.code, 2);
      assert.ok(plain.stderr.includes(`  ${SUMMARY}`), plain.stderr);
    } finally {
      removeDir(none);
    }
    assert.equal(summary, SUMMARY);
  } finally {
    removeDir(home);
  }
});

test('language quiet: setting a language does not knock on the daemon', async () => {
  const home = homeDir();
  try {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    let knocks = 0;
    const held = await claim(endpointName(home, 'daemon'), { info: () => 'daemon', onKnock: () => { knocks++; } });
    assert.ok(held !== null);
    try {
      const r = await run(['language', 'nl'], home);
      assert.equal(r.code, 0, r.stderr);
      assert.equal(knocks, 0);
    } finally {
      await held.close();
    }
    assert.ok(existsSync(languageFile(home)));
  } finally {
    removeDir(home);
  }
});
