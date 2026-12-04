import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageHtml } from '../src/board.ts';
import { startBoard } from '../src/boardserver.ts';
import type { BoardServer } from '../src/boardserver.ts';
import { LANGUAGE_SCRIPT, boardLanguage, languageFile, languageMark, languageRoute, wordsFor } from '../src/boardwords.ts';
import { removeDir } from './fixtures/rm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

interface Events { next(): Promise<string>; close(): Promise<void> }

function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function cliEnv(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Polls until `cond` holds, and throws when it has not come true within `ms`.
async function waitUntil(cond: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`the condition did not come true within ${ms} ms`);
    await pause(50);
  }
}

// Waits for `p`, and throws when it has not settled within `ms`.
async function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function unescapeHtml(text: string): string {
  return text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// The word list the page carries in its selfwind-words meta.
function wordsOf(page: string): Record<string, string> {
  const m = /<meta name="selfwind-words" content="([^"]*)">/.exec(page);
  assert.ok(m !== null, 'the page carries its word list');
  return JSON.parse(unescapeHtml(m[1] ?? ''));
}

// Reads the events of an open event stream, one data text at a time.
function eventsOf(body: ReadableStream<Uint8Array>): Events {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  return {
    async next(): Promise<string> {
      for (;;) {
        const end = buf.indexOf('\n\n');
        if (end >= 0) {
          const block = buf.slice(0, end);
          buf = buf.slice(end + 2);
          const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          if (data !== '') return data;
          continue;
        }
        const { value, done } = await reader.read();
        if (done || value === undefined) throw new Error('the event stream ended');
        buf += decoder.decode(value, { stream: true });
      }
    },
    close: () => reader.cancel(),
  };
}

async function untilEvent(events: Events, text: string): Promise<string> {
  for (;;) {
    const data = await events.next();
    if (data.includes(text)) return data;
  }
}

// A POST to the board's /language route, with the origin of the page and the given token, if any.
async function postLanguage(board: BoardServer, body: unknown, token: string | null): Promise<{ status: number; reply: unknown }> {
  const headers: Record<string, string> = { Origin: new URL(board.url).origin, 'Content-Type': 'application/json' };
  if (token !== null) headers['X-Selfwind-Token'] = token;
  const r = await fetch(new URL('/language', board.url), { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: r.status, reply: await r.json() };
}

// Starts the real daemon with the given board port. Its output is read through out().
function startDaemonCli(home: string, port: string): { child: ChildProcess; out: () => string } {
  const child = spawn(process.execPath, [CLI, 'daemon'], { cwd: home, windowsHide: true, timeout: 110000, env: { ...cliEnv(home), SELFWIND_BOARD_PORT: port } });
  let stdout = '';
  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', () => {});
  return { child, out: () => stdout };
}

// Ends a daemon from startDaemonCli and waits for it to exit.
async function stopDaemon(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => { child.once('exit', () => resolve()); });
  child.kill();
  await within(exited, 30000, 'the killed daemon').catch(() => {});
}

// The address of the board, once the daemon has printed its line.
async function boardUrl(out: () => string): Promise<string> {
  await waitUntil(() => /^board: http:\/\/127\.0\.0\.1:\d+\/$/m.test(out()), 60000);
  const m = /^board: (http:\/\/127\.0\.0\.1:\d+\/)$/m.exec(out());
  if (m === null) throw new Error('no board line');
  return m[1] ?? '';
}

async function pageOf(url: string): Promise<string> {
  return (await fetch(url)).text();
}

async function openEvents(url: string): Promise<Events> {
  const r = await fetch(new URL('/events', url));
  return eventsOf(r.body as ReadableStream<Uint8Array>);
}

const PICKER_EN = '<span id="language" class="lang" role="group" aria-label="Language"><button type="button" data-language="en" aria-pressed="true">English</button><button type="button" data-language="nl" aria-pressed="false">Nederlands</button></span>';
const PICKER_NL = '<span id="language" class="lang" role="group" aria-label="Language"><button type="button" data-language="en" aria-pressed="false">English</button><button type="button" data-language="nl" aria-pressed="true">Nederlands</button></span>';
const LANG_CSS = [
  ".lang { display: flex; gap: 6px; margin-left: auto; }",
  ".lang button { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; min-height: 40px; cursor: pointer; }",
  '.lang button[aria-pressed="true"] { background: var(--text); color: var(--ground); }',
];

test('board language page: the page carries its language, its word list and the picker', () => {
  const nl = pageHtml('tok', 'nl');
  assert.ok(nl.includes('<html lang="nl">'));
  assert.deepEqual(wordsOf(nl), wordsFor('nl'));

  const lines = nl.split('\n');
  const picker = lines.filter((l) => l.startsWith('<span id="language"'));
  assert.deepEqual(picker, [PICKER_NL]);
  const at = lines.indexOf(PICKER_NL);
  assert.equal(lines[at - 1], '<h1 class="brand">selfwind</h1>');
  assert.ok(lines[at + 1]?.startsWith('<div class="top-side">'));

  for (const css of LANG_CSS) assert.equal(lines.filter((l) => l === css).length, 1, css);

  // This plan adds no select: the picker is buttons, and the page keeps only its one select, the intake's repo list.
  assert.equal(PICKER_NL.includes('<select'), false);
  assert.equal(nl.split('<select').length - 1, 1);

  assert.equal(nl.split('<script').length - 1, 1);
  const start = nl.indexOf('<script>\n') + '<script>\n'.length;
  const text = nl.slice(start, nl.indexOf('\n</script>'));
  assert.ok(text.includes('new EventSource('));
  assert.ok(text.endsWith('\n' + LANGUAGE_SCRIPT));

  const en = pageHtml('tok');
  assert.ok(en.includes('<html lang="en">'));
  assert.deepEqual(wordsOf(en), {});
  assert.ok(en.split('\n').includes(PICKER_EN));
});

test('board language design: the Board artboard shows the language picker before the daemon pill', () => {
  const text = readFileSync(join(ROOT, 'design/project/Board.dc.html'), 'utf8');
  assert.ok(text.includes('>English</button>'));
  assert.ok(text.includes('>Nederlands</button>'));
  const pill = text.indexOf('daemon running');
  assert.ok(text.indexOf('>English</button>') < pill);
  assert.ok(text.indexOf('>Nederlands</button>') < pill);
});

test('board language guard: POST /language without the token is refused and writes nothing', async () => {
  const home = tempDir('selfwind-language-guard-');
  const board = await startBoard({
    port: 0,
    page: (token) => pageHtml(token),
    fragment: async () => '',
    language: async (body) => languageRoute(home, body),
  });
  try {
    const bare = await postLanguage(board, { language: 'nl' }, null);
    assert.equal(bare.status, 403);
    assert.equal(existsSync(languageFile(home)), false);

    const ok = await postLanguage(board, { language: 'nl' }, board.token);
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.reply, { ok: true });
    assert.equal(boardLanguage(home), 'nl');

    const bad = await postLanguage(board, { language: 'de' }, board.token);
    assert.equal(bad.status, 409);
    assert.deepEqual(bad.reply, { ok: false, reason: 'language must be one of en, nl' });
  } finally {
    await board.close();
    removeDir(home);
  }
});

test('board language push: an accepted POST /language pushes a fragment with the new language to an open stream', async () => {
  const home = tempDir('selfwind-language-push-');
  const board = await startBoard({
    port: 0,
    debounceMs: 10,
    page: (token) => pageHtml(token),
    fragment: async () => languageMark(boardLanguage(home)),
    language: async (body) => languageRoute(home, body),
  });
  const events = await openEvents(board.url);
  try {
    assert.equal(await within(events.next(), 5000, 'the first event'), '<p data-lang="en" hidden></p>');
    const posted = await postLanguage(board, { language: 'nl' }, board.token);
    assert.equal(posted.status, 200);
    assert.equal(await within(events.next(), 5000, 'the pushed event'), '<p data-lang="nl" hidden></p>');
  } finally {
    await events.close();
    await board.close();
    removeDir(home);
  }
});

test('board language daemon: the picker\'s post, a restart and a setting file written as selfwind language writes it all set the board\'s language', { timeout: 120000 }, async () => {
  const home = tempDir('selfwind-language-daemon-');
  const streams: Events[] = [];
  let daemon = startDaemonCli(home, '0');
  try {
    const url = await boardUrl(daemon.out);
    assert.ok((await pageOf(url)).includes('<html lang="en">'));

    const first = await openEvents(url);
    streams.push(first);
    const token = /<meta name="selfwind-token" content="([0-9a-f]{64})">/.exec(await pageOf(url))?.[1] ?? '';
    const posted = await fetch(new URL('/language', url), {
      method: 'POST',
      headers: { Origin: new URL(url).origin, 'X-Selfwind-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'nl' }),
    });
    assert.equal(posted.status, 200);
    assert.deepEqual(await posted.json(), { ok: true });
    await within(untilEvent(first, '<p data-lang="nl" hidden></p>'), 30000, 'the pushed nl event');
    assert.equal(readFileSync(languageFile(home), 'utf8'), '{"language":"nl"}\n');

    let page = await pageOf(url);
    assert.ok(page.includes('<html lang="nl">'));
    assert.equal(wordsOf(page)['Ready'], 'Klaar');

    await stopDaemon(daemon.child);
    daemon = startDaemonCli(home, '0');
    const again = await boardUrl(daemon.out);
    page = await pageOf(again);
    assert.ok(page.includes('<html lang="nl">'));

    const second = await openEvents(again);
    streams.push(second);
    writeFileSync(languageFile(home), '{"language":"en"}\n');
    await within(untilEvent(second, '<p data-lang="en" hidden></p>'), 30000, 'the pushed en event');
    page = await pageOf(again);
    assert.ok(page.includes('<html lang="en">'));
    assert.deepEqual(wordsOf(page), {});

    writeFileSync(languageFile(home), '{"language":"nl"}\n');
    await within(untilEvent(second, '<p data-lang="nl" hidden></p>'), 30000, 'the pushed nl event again');
    page = await pageOf(again);
    assert.ok(page.includes('<html lang="nl">'));
  } finally {
    for (const s of streams) await s.close().catch(() => {});
    await stopDaemon(daemon.child);
    removeDir(home);
  }
});
