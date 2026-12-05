import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { cleanEnv } from '../src/env.ts';
import {
  BOARD_START_MS,
  artboardPage,
  findBrowser,
  fillTemplate,
  makeShoot,
  needsLook,
  takePictures,
} from '../src/look.ts';
import type { Shoot } from '../src/look.ts';
import { main } from '../src/cmd/look.ts';
import type { LookResult } from '../src/look.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-look-test-'));
  temps.push(dir);
  return dir;
}
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const ARTBOARD = [
  '<!doctype html>',
  '<script src="./support.js"></script>',
  '<x-dc>',
  '<helmet><title>X</title></helmet>',
  '<b>{{ title }} {{ count }}</b>',
  '</x-dc>',
  '<script type="text/x-dc" data-dc-script data-props=\'{"$preview":{"width":1000,"height":700}}\'>',
  "class Component extends DCLogic {",
  "  constructor(props) { super(props); this.state = { title: 'A' }; }",
  '  renderVals() { return { count: 2 }; }',
  '}',
  '</script>',
].join('\n');

// A board that prints its url line and serves until it is killed.
const BOARD_CMD = [
  process.execPath,
  '-e',
  "const http = require('node:http'); const s = http.createServer((q, r) => r.end('ok')); s.listen(0, '127.0.0.1', () => console.log('board: http://127.0.0.1:' + s.address().port + '/'));",
];

function workFolder(withBoard = true): string {
  const dir = tempDir();
  mkdirSync(join(dir, 'design', 'project'), { recursive: true });
  mkdirSync(join(dir, 'src', 'cmd'), { recursive: true });
  writeFileSync(join(dir, 'design', 'project', 'Board.dc.html'), ARTBOARD);
  if (withBoard) writeFileSync(join(dir, 'src', 'cmd', 'board.ts'), '');
  return dir;
}

interface ShootCall { browser: string; url: string; width: number; height: number; file: string; deadlineMs: number }

function fakeShoot(calls: ShootCall[], failName?: string): Shoot {
  return async (o) => {
    calls.push(o);
    if (failName !== undefined && basename(o.file) === `${failName}.png`) return false;
    writeFileSync(o.file, 'png');
    return true;
  };
}

function shotFile(argv: string[]): string {
  const arg = argv.find((a) => a.startsWith('--screenshot='));
  assert.ok(arg, 'a screenshot flag');
  return arg.slice('--screenshot='.length);
}

async function captureOutput(fn: () => Promise<number>): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const realOut = process.stdout.write;
  const realErr = process.stderr.write;
  process.stdout.write = ((s: string) => { out.push(String(s)); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((s: string) => { err.push(String(s)); return true; }) as typeof process.stderr.write;
  try {
    const code = await fn();
    return { code, out: out.join(''), err: err.join('') };
  } finally {
    process.stdout.write = realOut;
    process.stderr.write = realErr;
  }
}

test('look needs: a file under design/ or a board source needs a look, src/run.ts does not', () => {
  assert.equal(needsLook(['design/project/Board.dc.html']), true);
  assert.equal(needsLook(['src/board.ts']), true);
  assert.equal(needsLook(['src/boardplan.ts']), true);
  assert.equal(needsLook(['src/boardwords.ts']), true);
  assert.equal(needsLook(['src/run.ts']), false);
  assert.equal(needsLook(['src/run.ts', 'design/project/Board.dc.html']), true);
  assert.equal(needsLook(['src/run.ts', 'src/boardplan.ts']), true);
  assert.equal(needsLook(['src/run.ts', 'src/cmd/look.ts']), false);
  assert.equal(needsLook([]), false);
});

test('look browser: Edge is found before Chrome, and nothing found gives null', () => {
  const env = { ProgramFiles: 'C:\\PF', 'ProgramFiles(x86)': 'C:\\PF86' };
  const edge = win32.join('C:\\PF', 'Microsoft', 'Edge', 'Application', 'msedge.exe');
  const chrome = win32.join('C:\\PF', 'Google', 'Chrome', 'Application', 'chrome.exe');
  assert.equal(findBrowser(env, 'win32', (p) => p === edge || p === chrome), edge);
  assert.equal(findBrowser(env, 'win32', () => false), null);
});

test('look browser env: SELFWIND_BROWSER none gives null and an existing path is taken first', () => {
  const edge = win32.join('C:\\PF', 'Microsoft', 'Edge', 'Application', 'msedge.exe');
  const custom = 'D:\\tools\\browser.exe';
  assert.equal(findBrowser({ SELFWIND_BROWSER: 'none', ProgramFiles: 'C:\\PF' }, 'win32', () => true), null);
  assert.equal(findBrowser({ SELFWIND_BROWSER: custom, ProgramFiles: 'C:\\PF' }, 'win32', (p) => p === custom || p === edge), custom);
});

test('look browser fallback: without the ProgramFiles variables Edge is found under the system drive', () => {
  const edge = 'D:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.equal(findBrowser({ SystemDrive: 'D:' }, 'win32', (p) => p === edge), edge);
  const edge64 = 'D:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.equal(findBrowser({ SystemDrive: 'D:' }, 'win32', (p) => p === edge64), edge64);
  const chrome64 = 'D:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  assert.equal(findBrowser({ SystemDrive: 'D:', ProgramFiles: 'E:\\PF' }, 'win32', (p) => p === chrome64), null);
});

test('look browser drive: without SystemDrive the Program Files folders are looked for on C:', () => {
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.equal(findBrowser({}, 'win32', (p) => p === edge), edge);
});

test('look browser platforms: LOCALAPPDATA Chrome, the darwin apps and the PATH names are found in order', () => {
  const local = win32.join('C:\\L', 'Google', 'Chrome', 'Application', 'chrome.exe');
  assert.equal(findBrowser({ LOCALAPPDATA: 'C:\\L' }, 'win32', (p) => p === local), local);
  const mac = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  assert.equal(findBrowser({}, 'darwin', (p) => p === mac || p === macChrome), mac);
  assert.equal(findBrowser({ PATH: '/a:/b' }, 'linux', (p) => p === '/b/google-chrome' || p === '/b/chromium'), '/b/google-chrome');
  const names = ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'];
  for (const name of names) {
    const found = `/b/${name}`;
    assert.equal(findBrowser({ PATH: '/a:/b' }, 'linux', (p) => p === found), found, name);
  }
  assert.equal(findBrowser({ PATH: '/a' }, 'linux', (p) => p === '/a/chromium-browser' || p === '/a/microsoft-edge'), '/a/microsoft-edge');
  assert.equal(findBrowser({ PATH: '/a' }, 'linux', (p) => p === '/a/chromium' || p === '/a/chromium-browser'), '/a/chromium');
  assert.equal(findBrowser({ PATH: '/a' }, 'linux', () => false), null);
});

test('look template: paths, sc-for, sc-if and nesting are filled', () => {
  const tpl = '<ul><sc-for list="{{ rows }}" as="row"><li class="{{ row.cls }}">{{ row.name }}<sc-if value="{{ row.on }}"> on</sc-if></li></sc-for></ul>{{ missing }}{{ fn }}';
  const vals = { rows: [{ name: 'a', cls: 'x', on: true }, { name: 'b', cls: 'y', on: false }], fn: () => 1 };
  assert.equal(fillTemplate(tpl, vals), '<ul><li class="x">a on</li><li class="y">b</li></ul>');
});

test('look template escape: values are HTML-escaped in text and attributes', () => {
  const out = fillTemplate('<p title="{{ t }}">{{ t }}</p>', { t: '<a "b" & \'c\'>' });
  const esc = '&lt;a &quot;b&quot; &amp; &#39;c&#39;&gt;';
  assert.equal(out, `<p title="${esc}">${esc}</p>`);
});

test('look template attributes: on and hint- attributes are dropped', () => {
  const out = fillTemplate('<button class="k" onClick="{{ fn }}" onchange="x" hint-placeholder="{{ p }}">go</button>', { fn: () => 1, p: 'z' });
  assert.equal(out, '<button class="k">go</button>');
});

test('look artboard page: the size comes from $preview and the page loads no support.js', () => {
  const page = artboardPage(ARTBOARD);
  assert.equal(page.width, 1000);
  assert.equal(page.height, 700);
  assert.equal(page.html.includes('support.js'), false);
  assert.equal(page.html.includes('text/x-dc'), false);
  const script = page.html.slice(page.html.indexOf('<script>') + '<script>'.length, page.html.indexOf('</script>'));
  new vm.Script(script);
  assert.equal(artboardPage('<x-dc><b>a</b></x-dc>').width, 1280);
  assert.equal(artboardPage('<x-dc><b>a</b></x-dc>').height, 1400);
});

test('look artboard head: the helmet goes into head and not into the body', () => {
  const html = artboardPage(ARTBOARD).html;
  const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
  const body = html.slice(html.indexOf('<body>'));
  assert.ok(head.indexOf('<meta charset="utf-8">') < head.indexOf('<title>X</title>'));
  assert.equal(body.includes('<title>X</title>'), false);
});

test('look artboard script: the script fills dc-root from state and renderVals and holds no </', () => {
  const html = artboardPage(ARTBOARD).html;
  const script = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('</script>'));
  assert.equal(script.includes('</'), false);
  const el = { innerHTML: '' };
  vm.runInNewContext(script, { document: { getElementById: () => el } });
  assert.equal(el.innerHTML, '<b>A 2</b>');
});

test('look skip: no browser gives one skip reason and starts no board', async () => {
  const work = workFolder();
  const marker = join(work, 'started.txt');
  const result = await takePictures(work, join(tempDir(), 'out'), {
    browser: null,
    boardCommand: [process.execPath, '-e', "require('node:fs').writeFileSync('started.txt', 'x')"],
  });
  assert.deepEqual(result, { skipped: 'no Edge or Chrome found' });
  assert.equal(existsSync(marker), false);
});

test('look no screen: a folder without the artboard or the board command gives a skip', async () => {
  const bare = tempDir();
  assert.deepEqual(await takePictures(bare, join(bare, 'out'), { browser: 'fake' }), { skipped: 'no board screen in this folder' });
  const noCmd = workFolder(false);
  assert.deepEqual(await takePictures(noCmd, join(noCmd, 'out'), { browser: 'fake' }), { skipped: 'no board screen in this folder' });
});

test('look pictures: four pictures at desktop and phone width, and the board is stopped', async () => {
  const work = workFolder();
  const out = join(tempDir(), 'out');
  const calls: ShootCall[] = [];
  const result: LookResult = await takePictures(work, out, { browser: 'fake', shoot: fakeShoot(calls), boardCommand: BOARD_CMD });
  assert.ok('pictures' in result, 'pictures');
  assert.deepEqual(result.pictures.map((p) => basename(p.file)), ['board-desktop.png', 'board-phone.png', 'artboard-desktop.png', 'artboard-phone.png']);
  assert.ok(result.pictures.every((p) => dirname(p.file) === out), 'the pictures are written into the out folder');
  assert.ok(result.pictures.every((p) => existsSync(p.file) && readFileSync(p.file, 'utf8') === 'png'), 'each picture file exists');
  assert.deepEqual(calls.map((c) => c.width), [1000, 390, 1000, 390]);
  assert.ok(calls.every((c) => c.height === 700 && c.deadlineMs === 60000));
  assert.match(calls[0].url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal(calls[1].url, calls[0].url);
  assert.ok(calls[2].url.startsWith('file:'));
  assert.ok(calls[3].url.startsWith('file:'));
  await assert.rejects(fetch(calls[0].url));
});

test('look board fails: a board that does not start gives a failed result', async () => {
  const work = workFolder();
  const result = await takePictures(work, join(tempDir(), 'out'), {
    browser: 'fake',
    boardCommand: [process.execPath, '-e', "console.error('boom'); process.exit(1)"],
  });
  assert.ok('failed' in result, 'failed');
  assert.ok(result.failed.startsWith('the board did not start'));
});

test('look board slow: a board without a url line in time gives a failed result and is killed', async () => {
  assert.equal(BOARD_START_MS, 30000);
  const silent = [process.execPath, '-e', "require('node:fs').writeFileSync('board.pid', String(process.pid)); setInterval(() => {}, 1000);"];
  const work = workFolder();
  const result = await takePictures(work, join(tempDir(), 'out'), { browser: 'fake', startMs: 500, boardCommand: silent });
  assert.ok('failed' in result, 'failed');
  assert.ok(result.failed.startsWith('the board did not start'));
  const pid = Number(readFileSync(join(work, 'board.pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0));
  // Without startMs the board gets BOARD_START_MS before it is given up.
  const waiting = workFolder();
  const began = Date.now();
  const late = await takePictures(waiting, join(tempDir(), 'out'), { browser: 'fake', boardCommand: silent });
  const waited = Date.now() - began;
  assert.ok('failed' in late, 'failed by default');
  assert.ok(late.failed.startsWith('the board did not start'));
  assert.ok(waited >= 29500 && waited < 45000, `waited ${waited} ms`);
  const latePid = Number(readFileSync(join(waiting, 'board.pid'), 'utf8'));
  assert.throws(() => process.kill(latePid, 0));
});

test('look shot fails: a picture the browser does not make gives a skip', async () => {
  const work = workFolder();
  const calls: ShootCall[] = [];
  const result = await takePictures(work, join(tempDir(), 'out'), {
    browser: 'fake',
    shoot: fakeShoot(calls, 'board-phone'),
    boardCommand: BOARD_CMD,
  });
  assert.deepEqual(result, { skipped: 'the browser made no picture of board-phone' });
  assert.equal(calls.length, 2);
});

test('look shoot args: the browser gets the headless flags, the size, the file and the deadline', async () => {
  const calls: { argv: string[]; opts: { cwd: string; env?: Record<string, string>; timeoutMs?: number } }[] = [];
  const runner = async (argv: string[], opts: { cwd: string; env?: Record<string, string>; timeoutMs?: number }) => {
    calls.push({ argv, opts });
    assert.ok(existsSync(opts.cwd), 'the profile folder exists during the shot');
    writeFileSync(shotFile(argv), 'png');
    return { code: 0 };
  };
  const file = join(tempDir(), 'shot.png');
  const url = 'file:///x/artboard.html';
  const ok = await makeShoot(runner)({ browser: 'fake-browser', url, width: 390, height: 700, file, deadlineMs: 60000 });
  assert.equal(ok, true);
  const { argv, opts } = calls[0];
  assert.equal(argv[0], 'fake-browser');
  assert.ok(argv.includes('--headless=new'));
  assert.ok(argv.includes('--window-size=390,700'));
  assert.ok(argv.includes(`--screenshot=${file}`));
  assert.equal(argv[argv.length - 1], url);
  assert.equal(opts.timeoutMs, 60000);
  const profile = argv.find((a) => a.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
  assert.ok(profile);
  assert.equal(existsSync(profile), false);
});

test('look shoot result: a picture counts only after exit 0 with a file that is not empty', async () => {
  const file = join(tempDir(), 'shot.png');
  const cases: [number, string, boolean][] = [[0, 'png', true], [0, '', false], [1, 'png', false]];
  for (const [code, text, expected] of cases) {
    const runner = async (argv: string[]) => {
      writeFileSync(shotFile(argv), text);
      return { code };
    };
    const ok = await makeShoot(runner)({ browser: 'b', url: 'u', width: 1, height: 1, file, deadlineMs: 1000 });
    assert.equal(ok, expected, `code ${code} text "${text}"`);
  }
});

test('look cmd: selfwind look with no browser prints one skip line and exits 0', () => {
  const home = tempDir();
  const r = spawnSync(process.execPath, [CLI, 'look', join(home, 'out')], {
    cwd: home,
    encoding: 'utf8',
    env: cleanEnv(process.env, { HOME: home, USERPROFILE: home, SELFWIND_BROWSER: 'none' }),
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'look skipped: no Edge or Chrome found\n');
});

test('look cmd usage: selfwind look without one folder exits 2', () => {
  const home = tempDir();
  const r = spawnSync(process.execPath, [CLI, 'look'], {
    cwd: home,
    encoding: 'utf8',
    env: cleanEnv(process.env, { HOME: home, USERPROFILE: home }),
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage: selfwind look <folder>/);
});

test('look cmd lines: picture lines exit 0 and a failed look exits 1', async () => {
  let seen = '';
  const names = ['board-desktop', 'board-phone', 'artboard-desktop', 'artboard-phone'];
  const pictures = await captureOutput(() => main(['out'], async (work, outDir) => {
    seen = outDir;
    assert.equal(work, process.cwd());
    return { pictures: names.map((name) => ({ name, file: join(outDir, `${name}.png`) })) };
  }));
  assert.equal(pictures.code, 0);
  assert.equal(pictures.out, names.map((name) => `picture: ${join(resolve('out'), `${name}.png`)}\n`).join(''));
  assert.equal(seen, resolve('out'));
  const failed = await captureOutput(() => main(['out'], async () => ({ failed: 'boom' })));
  assert.equal(failed.code, 1);
  assert.equal(failed.err, 'look failed: boom\n');
});
