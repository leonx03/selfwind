import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startBoard } from '../src/boardserver.ts';
import type { BoardServer } from '../src/boardserver.ts';

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Opened { raw: () => string; next: (ms: number) => Promise<string | null>; reader: ReadableStreamDefaultReader<Uint8Array>; abort: () => void; res: Response }

// Opens an event stream; next() gives the data of the next event, null on a timeout and 'DONE' at the end.
async function openStream(url: string): Promise<Opened> {
  const ac = new AbortController();
  const res = await fetch(url, { signal: ac.signal });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let raw = '';
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  const next = async (ms: number): Promise<string | null> => {
    const end = Date.now() + ms;
    for (;;) {
      let i = buf.indexOf('\n\n');
      while (i >= 0) {
        const ev = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (!ev.startsWith('retry:')) return ev.split('\n').map((l) => l.replace(/^data: ?/, '')).join('\n');
        i = buf.indexOf('\n\n');
      }
      const left = end - Date.now();
      if (left <= 0) return null;
      pending ??= reader.read();
      let t: NodeJS.Timeout | undefined;
      const got = await Promise.race([pending, new Promise<null>((r) => { t = setTimeout(() => r(null), left); })]);
      clearTimeout(t);
      if (got === null) return null;
      pending = null;
      if (got.done) return 'DONE';
      const chunk = dec.decode(got.value);
      raw += chunk;
      buf += chunk;
    }
  };
  return { raw: () => raw, next, reader, abort: () => ac.abort(), res };
}

function tempDir(): string { return mkdtempSync(join(tmpdir(), 'selfwind-board-')); }

test('server routes: answers its routes, 404, 405 and 500', async () => {
  const board = await startBoard({
    port: 0,
    page: () => '<p>page</p>',
    fragment: async (f) => { if (f === 'boom') throw new Error('boom failed'); return `f:${f}`; },
  });
  try {
    assert.match(board.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.ok(Number(new URL(board.url).port) > 0);
    const root = await fetch(board.url);
    assert.equal(root.status, 200);
    assert.equal(root.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(await root.text(), '<p>page</p>');
    const a = await fetch(`${board.url}board?repo=a%20b`);
    assert.equal(a.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(await a.text(), 'f:a b');
    assert.equal(await (await fetch(`${board.url}board`)).text(), 'f:null');
    const boom = await fetch(`${board.url}board?repo=boom`);
    assert.equal(boom.status, 500);
    assert.equal(await boom.text(), 'boom failed');
    const nope = await fetch(`${board.url}nope`);
    assert.equal(nope.status, 404);
    assert.equal(await nope.text(), 'not found');
    assert.equal(nope.headers.get('content-type'), 'text/plain; charset=utf-8');
    const post = await fetch(board.url, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(await post.text(), 'method not allowed');
    assert.equal(post.headers.get('content-type'), 'text/plain; charset=utf-8');
    for (const r of [root, a, boom, nope, post]) assert.equal(r.headers.get('cache-control'), 'no-store');
  } finally {
    await board.close();
  }
});

test('server push: sends the fragment at once and again only when it differs', async () => {
  let text = 'l1\nl2';
  let calls = 0;
  let broken = false;
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '',
    fragment: async (f) => { calls++; if (broken) throw new Error('down'); return `${text}|${f}`; },
  });
  let s: Opened | undefined;
  try {
    board.changed();
    await pause(500);
    assert.equal(calls, 0);
    s = await openStream(`${board.url}events?repo=x`);
    assert.equal(s.res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(await s.next(3000), 'l1\nl2|x');
    assert.ok(s.raw().startsWith('retry: 3000\n\n'));
    text = 'new';
    board.changed();
    assert.equal(await s.next(3000), 'new|x');
    board.changed();
    assert.equal(await s.next(1000), null);
    const before = calls;
    board.changed(); board.changed(); board.changed();
    await pause(400);
    assert.equal(calls, before + 1);
    broken = true;
    board.changed();
    assert.equal(await s.next(1000), null);
    broken = false;
    board.changed();
    assert.equal(await s.next(1000), null);
    text = 'again';
    board.changed();
    assert.equal(await s.next(3000), 'again|x');
    await s.reader.cancel();
    s.abort();
    await pause(300);
    text = 'after';
    const seen = calls;
    board.changed();
    await pause(600);
    assert.equal(calls, seen);
  } finally {
    s?.abort();
    await board.close();
  }
});

test('server tick: the safety tick refreshes only while a stream is open', async () => {
  let text = 'one';
  let calls = 0;
  const board = await startBoard({
    port: 0, debounceMs: 50, tickMs: 200, page: () => '',
    fragment: async () => { calls++; return text; },
  });
  let s: Opened | undefined;
  try {
    await pause(730);
    assert.equal(calls, 0);
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'one');
    text = 'two';
    assert.equal(await s.next(3000), 'two');
  } finally {
    s?.abort();
    await board.close();
  }
});

test('server watch: watchers follow the directories and their errors', async () => {
  const d = tempDir();
  const e = tempDir();
  const f = tempDir();
  let list = [d];
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '', watched: () => list,
    fragment: async () => readdirSync(d).join(','),
  });
  let s: Opened | undefined;
  let fake: BoardServer | undefined;
  let bad: BoardServer | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), '');
    writeFileSync(join(d, 'one.txt'), 'x');
    const ev = await s.next(5000);
    assert.ok(ev !== null && ev.includes('one.txt'), `event: ${ev}`);
    list = [];
    board.changed();
    await pause(500);
    writeFileSync(join(d, 'two.txt'), 'x');
    assert.equal(await s.next(1000), null);

    const made: EventEmitter[] = [];
    let closes = 0;
    const calls: string[] = [];
    fake = await startBoard({
      port: 0, debounceMs: 50, page: () => '', fragment: async () => '', watched: () => [e, f],
      watch: (dir) => {
        calls.push(dir);
        if (dir === f) throw new Error('no watch');
        const w = Object.assign(new EventEmitter(), { close: () => { closes++; } });
        made.push(w);
        return w;
      },
    });
    assert.equal(calls.filter((c) => c === e).length, 1);
    made[0]!.emit('error', new Error('lost'));
    assert.equal(closes, 1);
    fake.changed();
    await pause(300);
    assert.equal(calls.filter((c) => c === e).length, 2);

    bad = await startBoard({ port: 0, page: () => 'ok', fragment: async () => '', watched: () => { throw new Error('nope'); } });
    assert.equal((await fetch(bad.url)).status, 200);
  } finally {
    s?.abort();
    await board.close();
    await fake?.close();
    await bad?.close();
    for (const dir of [d, e, f]) rmSync(dir, { recursive: true, force: true });
  }
});

test('server close: ends streams, closes watchers and frees the port', async () => {
  const d = tempDir();
  let closes = 0;
  const board = await startBoard({
    port: 0, page: () => '', fragment: async () => 'x', watched: () => [d],
    watch: () => Object.assign(new EventEmitter(), { close: () => { closes++; } }),
  });
  const port = Number(new URL(board.url).port);
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'x');
    const a = board.close();
    const b = board.close();
    assert.equal(a, b);
    const ok = await Promise.race([a.then(() => true), pause(5000).then(() => false)]);
    assert.ok(ok, 'close did not finish');
    assert.equal(closes, 1);
    assert.equal(await s.next(3000), 'DONE');
    await new Promise<void>((resolve, reject) => {
      const probe = createServer();
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', () => { probe.close(() => resolve()); });
    });
  } finally {
    s?.abort();
    await Promise.race([board.close(), pause(2000)]);
    rmSync(d, { recursive: true, force: true });
  }
});

test('server taken: a taken port rejects with EADDRINUSE', async () => {
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, '127.0.0.1', () => resolve()));
  try {
    const port = (holder.address() as { port: number }).port;
    await assert.rejects(startBoard({ port, page: () => '', fragment: async () => '' }), (e: NodeJS.ErrnoException) => e.code === 'EADDRINUSE');
  } finally {
    await new Promise<void>((resolve) => holder.close(() => resolve()));
  }
});
