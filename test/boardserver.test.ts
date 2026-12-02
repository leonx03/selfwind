import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { startBoard } from '../src/boardserver.ts';
import type { Watcher } from '../src/boardserver.ts';

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const TIMED_OUT = Symbol('timed out');
function race<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(TIMED_OUT), ms);
    p.then((v) => { clearTimeout(t); resolve(v); });
  });
}

// Reads the events of one stream; an event is the data lines before an empty line.
class Events {
  seen = '';
  private buf = '';
  private blocks: string[] = [];
  private done = false;
  private pending: Promise<void> | null = null;
  private decoder = new TextDecoder();
  private reader: ReadableStreamDefaultReader<Uint8Array>;

  constructor(reader: ReadableStreamDefaultReader<Uint8Array>) {
    this.reader = reader;
  }

  private pump(): Promise<void> {
    if (!this.pending) {
      this.pending = this.reader.read().then(({ value, done }) => {
        this.pending = null;
        if (done || !value) { this.done = true; return; }
        const text = this.decoder.decode(value, { stream: true });
        this.seen += text;
        this.buf += text;
        let at: number;
        while ((at = this.buf.indexOf('\n\n')) >= 0) {
          this.blocks.push(this.buf.slice(0, at));
          this.buf = this.buf.slice(at + 2);
        }
      }, () => {
        this.pending = null;
        this.done = true;
      });
    }
    return this.pending;
  }

  async next(ms: number): Promise<string | null> {
    const end = Date.now() + ms;
    for (;;) {
      const block = this.blocks.shift();
      if (block !== undefined) {
        const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6));
        if (data.length > 0) return data.join('\n');
        continue;
      }
      if (this.done) return null;
      const left = end - Date.now();
      if (left <= 0) return null;
      if ((await race(this.pump(), left)) === TIMED_OUT) return null;
    }
  }

  async finished(ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    while (!this.done) {
      const left = end - Date.now();
      if (left <= 0) return false;
      await race(this.pump(), left);
    }
    return true;
  }

  cancel(): Promise<void> {
    return this.reader.cancel();
  }
}

async function open(url: string, repo: string | null): Promise<{ res: Response; events: Events }> {
  const target = new URL('/events', url);
  if (repo !== null) target.searchParams.set('repo', repo);
  const res = await fetch(target);
  return { res, events: new Events(res.body!.getReader()) };
}

function portOf(url: string): number {
  return Number(new URL(url).port);
}

test('server routes answer the page, the fragment, 404, 405 and 500', async () => {
  const board = await startBoard({
    port: 0,
    page: () => '<html>page</html>',
    fragment: async (filter) => {
      if (filter === 'boom') throw new Error('boom failed');
      return `f:${filter}`;
    },
  });
  try {
    assert.match(board.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.ok(portOf(board.url) > 0);

    const page = await fetch(board.url);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') ?? '', /^text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(await page.text(), '<html>page</html>');

    const named = await fetch(new URL('/board?repo=a%20b', board.url));
    assert.equal(await named.text(), 'f:a b');
    assert.equal(named.headers.get('cache-control'), 'no-store');

    const none = await fetch(new URL('/board', board.url));
    assert.equal(await none.text(), 'f:null');

    const boom = await fetch(new URL('/board?repo=boom', board.url));
    assert.equal(boom.status, 500);
    assert.equal(await boom.text(), 'boom failed');

    const missing = await fetch(new URL('/nope', board.url));
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    await missing.text();

    const wrong = await fetch(board.url, { method: 'POST' });
    assert.equal(wrong.status, 405);
    assert.equal(wrong.headers.get('cache-control'), 'no-store');
    assert.match(wrong.headers.get('content-type') ?? '', /^text\/plain; charset=utf-8$/);
    await wrong.text();
  } finally {
    await board.close();
  }
});

test('server push sends at once, then only changed text, and stops with no stream', async () => {
  let text = 'one\ntwo';
  let fail = false;
  let calls = 0;
  const board = await startBoard({
    port: 0,
    debounceMs: 50,
    page: () => '',
    fragment: async () => {
      calls++;
      if (fail) throw new Error('down');
      return text;
    },
  });
  try {
    board.changed();
    await pause(500);
    assert.equal(calls, 0);

    const { res, events } = await open(board.url, 'x');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(await events.next(3000), 'one\ntwo');
    assert.ok(events.seen.startsWith('retry: 3000\n\n'));

    board.changed();
    assert.equal(await events.next(1000), null);

    text = 'three';
    board.changed();
    assert.equal(await events.next(3000), 'three');

    const before = calls;
    board.changed();
    board.changed();
    board.changed();
    await pause(200);
    assert.equal(calls - before, 1);

    fail = true;
    board.changed();
    assert.equal(await events.next(1000), null);
    fail = false;
    board.changed();
    assert.equal(await events.next(1000), null);
    text = 'four';
    board.changed();
    assert.equal(await events.next(3000), 'four');

    await events.cancel();
    await pause(300);
    const after = calls;
    text = 'five';
    board.changed();
    await pause(600);
    assert.equal(calls, after);
  } finally {
    await board.close();
  }
});

test('server tick calls changed() while a stream is open', async () => {
  let text = 'a';
  let calls = 0;
  const board = await startBoard({
    port: 0,
    debounceMs: 50,
    tickMs: 200,
    page: () => '',
    fragment: async () => {
      calls++;
      return text;
    },
  });
  try {
    await pause(600);
    assert.equal(calls, 0);

    const { events } = await open(board.url, 't');
    assert.equal(await events.next(3000), 'a');
    await pause(300);
    text = 'b';
    assert.equal(await events.next(3000), 'b');
    await events.cancel();
  } finally {
    await board.close();
  }
});

test('server watch follows the watched directories and their errors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'board-watch-'));
  const boards: { close(): Promise<void> }[] = [];
  try {
    // A real directory: a write into it brings an event without changed().
    const D = join(root, 'd');
    await mkdir(D);
    let named = [D];
    const real = await startBoard({
      port: 0,
      debounceMs: 50,
      page: () => '',
      watched: () => named,
      fragment: async () => readdirSync(D).join(','),
    });
    boards.push(real);
    const { events } = await open(real.url, 'w');
    assert.equal(await events.next(3000), '');
    await writeFile(join(D, 'one.txt'), 'x');
    assert.equal(await events.next(5000), 'one.txt');
    named = [];
    real.changed();
    await pause(500);
    await writeFile(join(D, 'two.txt'), 'x');
    assert.equal(await events.next(1000), null);
    await events.cancel();

    // A fake watcher: a new directory is watched again after its error.
    const E = join(root, 'e');
    const F = join(root, 'f');
    await mkdir(E);
    await mkdir(F);
    const calls: string[] = [];
    let closes = 0;
    const emitters: EventEmitter[] = [];
    const fake = await startBoard({
      port: 0,
      debounceMs: 50,
      page: () => '',
      fragment: async () => '',
      watched: () => [E, F],
      watch: (dir: string): Watcher => {
        calls.push(dir);
        if (dir === F) throw new Error('cannot watch');
        const w = Object.assign(new EventEmitter(), { close: () => { closes++; } });
        emitters.push(w);
        return w;
      },
    });
    boards.push(fake);
    assert.equal(calls.filter((d) => d === E).length, 1);
    emitters[0]!.emit('error', new Error('gone'));
    assert.equal(closes, 1);
    fake.changed();
    await pause(300);
    assert.equal(calls.filter((d) => d === E).length, 2);

    // A watched() that throws leaves the server running.
    const broken = await startBoard({
      port: 0,
      page: () => 'ok',
      fragment: async () => '',
      watched: () => {
        throw new Error('no list');
      },
    });
    boards.push(broken);
    const page = await fetch(broken.url);
    assert.equal(page.status, 200);
    await page.text();
  } finally {
    for (const b of boards) await b.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('server close ends open streams and frees the port', async () => {
  const board = await startBoard({
    port: 0,
    page: () => '',
    fragment: async () => 'x',
  });
  let events: Events | null = null;
  try {
    const port = portOf(board.url);
    events = (await open(board.url, null)).events;
    assert.equal(await events.next(3000), 'x');
    const a = board.close();
    const b = board.close();
    assert.equal(a, b);
    assert.notEqual(await race(a, 5000), TIMED_OUT);
    assert.equal(await events.finished(3000), true);

    await new Promise<void>((resolve, reject) => {
      const probe = createServer();
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', () => probe.close(() => resolve()));
    });
  } finally {
    await race(board.close(), 5000);
    // A failing run may leave the stream open; cancelling the client side lets the process end.
    await events?.cancel().catch(() => {});
  }
});

test('server taken rejects with EADDRINUSE when the port is held', async () => {
  const hold = createServer();
  await new Promise<void>((resolve) => hold.listen(0, '127.0.0.1', () => resolve()));
  const port = (hold.address() as { port: number }).port;
  try {
    await assert.rejects(
      startBoard({ port, page: () => '', fragment: async () => '' }),
      (e: NodeJS.ErrnoException) => e.code === 'EADDRINUSE',
    );
  } finally {
    await new Promise<void>((resolve) => hold.close(() => resolve()));
  }
});
