import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { startBoard, MAX_BODY } from '../src/boardserver.ts';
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

interface Raw { status: number; headers: IncomingHttpHeaders; body: string }

// Sends a request with node:http, so the Host header can be any value.
function raw(port: number, method: string, path: string, headers: Record<string, string>, body = ''): Promise<Raw> {
  return new Promise<Raw>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

function good(port: number, token: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    host: `127.0.0.1:${port}`,
    origin: `http://127.0.0.1:${port}`,
    'x-selfwind-token': token,
    'content-type': 'application/json',
    ...extra,
  };
}

function postAnswer(port: number, headers: Record<string, string>, body: string): Promise<Raw> {
  return raw(port, 'POST', '/answer', { ...headers, 'content-length': String(Buffer.byteLength(body)) }, body);
}

function assertAnswerHeaders(r: Raw): void {
  assert.equal(r.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.deepEqual(Object.keys(r.headers).filter((k) => k.startsWith('access-control-')), []);
}

test('server answer: a post from the board page reaches the answer and refreshes the open pages', async () => {
  let text = 'before';
  const bodies: unknown[] = [];
  let reply: { ok: boolean; [key: string]: unknown } = { ok: true, said: 's', steps: [] };
  const board = await startBoard({
    port: 0, debounceMs: 50,
    page: (token) => token,
    fragment: async () => text,
    answer: async (body) => { bodies.push(body); return reply; },
  });
  const port = Number(new URL(board.url).port);
  const other = await startBoard({ port: 0, page: () => '', fragment: async () => '' });
  let s: Opened | undefined;
  try {
    assert.match(board.token, /^[0-9a-f]{64}$/);
    assert.equal(await (await fetch(board.url)).text(), board.token);
    assert.notEqual(other.token, board.token);
    assert.match(other.token, /^[0-9a-f]{64}$/);

    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'before');
    text = 'after';
    const ok = await postAnswer(port, good(port, board.token), JSON.stringify({ a: 1 }));
    assert.equal(ok.status, 200);
    assert.deepEqual(JSON.parse(ok.body), { ok: true, said: 's', steps: [] });
    assertAnswerHeaders(ok);
    assert.deepEqual(bodies[0], { a: 1 });
    assert.equal(await s.next(3000), 'after');

    const typed = await postAnswer(port, good(port, board.token, { 'content-type': 'Application/JSON; charset=utf-8' }), '{}');
    assert.equal(typed.status, 200);
    assert.equal(bodies.length, 2);

    const local = await postAnswer(port, good(port, board.token, { host: `localhost:${port}`, origin: `http://localhost:${port}` }), '{}');
    assert.equal(local.status, 200);
    assert.equal(bodies.length, 3);

    reply = { ok: false, reason: 'r' };
    const refused = await postAnswer(port, good(port, board.token), '{}');
    assert.equal(refused.status, 409);
    assert.deepEqual(JSON.parse(refused.body), { ok: false, reason: 'r' });
    assertAnswerHeaders(refused);

    const plain = await startBoard({ port: 0, page: () => '', fragment: async () => '' });
    try {
      const plainPort = Number(new URL(plain.url).port);
      assert.equal((await postAnswer(plainPort, good(plainPort, plain.token), '{}')).status, 404);
    } finally {
      await plain.close();
    }
  } finally {
    s?.abort();
    await other.close();
    await board.close();
  }
});

test('server guard: a post that is not from the board page or is not small JSON never reaches the answer', async () => {
  let calls = 0;
  const board = await startBoard({ port: 0, page: () => '', fragment: async () => '', answer: async () => { calls++; return { ok: true }; } });
  const port = Number(new URL(board.url).port);
  const t = board.token;
  const wrong = t.slice(0, -1) + (t.endsWith('0') ? '1' : '0');
  const forbidden = 'forbidden: the request does not come from the board page';
  const cases: Array<{ name: string; headers: Record<string, string>; body?: string; status: number; reason: string }> = [
    { name: 'no token', headers: (() => { const h = good(port, t); delete h['x-selfwind-token']; return h; })(), status: 403, reason: forbidden },
    { name: 'wrong token of the right length', headers: good(port, wrong), status: 403, reason: forbidden },
    { name: 'token tok', headers: good(port, 'tok'), status: 403, reason: forbidden },
    { name: 'token with one more 0', headers: good(port, t + '0'), status: 403, reason: forbidden },
    { name: 'no origin', headers: (() => { const h = good(port, t); delete h.origin; return h; })(), status: 403, reason: forbidden },
    { name: 'foreign origin', headers: good(port, t, { origin: 'http://evil.example' }), status: 403, reason: forbidden },
    { name: 'origin of another host name', headers: good(port, t, { host: `localhost:${port}` }), status: 403, reason: forbidden },
    { name: 'text body type', headers: good(port, t, { 'content-type': 'text/plain' }), status: 415, reason: 'a request must be JSON' },
    { name: 'too large body', headers: good(port, t), body: 'x'.repeat(MAX_BODY + 1), status: 413, reason: 'the request is too large' },
    { name: 'body that is not JSON', headers: good(port, t), body: '{', status: 400, reason: 'the request is not JSON' },
  ];
  try {
    for (const c of cases) {
      const body = c.body ?? '{}';
      const r = await postAnswer(port, c.headers, body);
      assert.equal(r.status, c.status, c.name);
      assert.deepEqual(JSON.parse(r.body), { ok: false, reason: c.reason }, c.name);
      assertAnswerHeaders(r);
    }
    assert.equal(calls, 0);
    const options = await raw(port, 'OPTIONS', '/answer', good(port, t));
    assert.equal(options.status, 405);
    assert.deepEqual(Object.keys(options.headers).filter((k) => k.startsWith('access-control-')), []);
    assert.equal(calls, 0);
  } finally {
    await board.close();
  }
});

test('server host: a request under another host name is refused on every route', async () => {
  let calls = 0;
  const board = await startBoard({
    port: 0, page: (token) => `<p>${token}</p>`, fragment: async () => '',
    answer: async () => { calls++; return { ok: true }; },
  });
  const port = Number(new URL(board.url).port);
  const evil = `evil.example:${port}`;
  try {
    const cases: Array<[string, string]> = [['GET', '/'], ['GET', '/board'], ['GET', '/events'], ['GET', '/nope'], ['POST', '/'], ['POST', '/answer']];
    for (const [method, path] of cases) {
      const headers = good(port, board.token, { host: evil, origin: `http://${evil}` });
      const res = method === 'POST' && path === '/answer'
        ? await postAnswer(port, headers, '{}')
        : await raw(port, method, path, { host: evil });
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8', `${method} ${path}`);
      assert.equal(res.body, 'forbidden: unknown host', `${method} ${path}`);
    }
    const other = await raw(port, 'GET', '/', { host: `127.0.0.1:${port + 1}` });
    assert.equal(other.status, 403);
    assert.equal(other.body, 'forbidden: unknown host');
    assert.equal(other.body.includes(board.token), false);
    assert.equal(calls, 0);

    const root = await raw(port, 'GET', '/', { host: `localhost:${port}` });
    assert.equal(root.status, 200);
    assert.equal(root.body, `<p>${board.token}</p>`);
  } finally {
    await board.close();
  }
});

test('server posts: each extra post route answers only POST, behind the guard of /answer, and refreshes the pages', async () => {
  let text = 'before';
  const answerBodies: unknown[] = [];
  const intakeBodies: unknown[] = [];
  const replyBodies: unknown[] = [];
  let intakeReply: { ok: boolean; [key: string]: unknown } = { ok: true, said: 's', id: 'aaaaaaaaaaaa' };
  let replyReply: { ok: boolean; [key: string]: unknown } = { ok: true };
  const board = await startBoard({
    port: 0, debounceMs: 50, page: (token) => token,
    fragment: async () => text,
    answer: async (body) => { answerBodies.push(body); return { ok: true }; },
    posts: {
      '/intake': async (body) => { intakeBodies.push(body); return intakeReply; },
      '/intake/reply': async (body) => { replyBodies.push(body); return replyReply; },
    },
  });
  const port = Number(new URL(board.url).port);
  const t = board.token;
  const post = (path: string, headers: Record<string, string>, body = '{}'): Promise<Raw> =>
    raw(port, 'POST', path, { ...headers, 'content-length': String(Buffer.byteLength(body)) }, body);
  const noToken = (extra: Record<string, string> = {}): Record<string, string> => {
    const h = good(port, t, extra);
    delete h['x-selfwind-token'];
    return h;
  };
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'before');
    text = 'after';
    const ok = await post('/intake', good(port, t), JSON.stringify({ a: 1 }));
    assert.equal(ok.status, 200);
    assert.deepEqual(JSON.parse(ok.body), { ok: true, said: 's', id: 'aaaaaaaaaaaa' });
    assertAnswerHeaders(ok);
    assert.deepEqual(intakeBodies, [{ a: 1 }]);
    assert.equal(await s.next(3000), 'after');

    replyReply = { ok: false, reason: 'r' };
    const refused = await post('/intake/reply', good(port, t));
    assert.equal(refused.status, 409);
    assert.deepEqual(JSON.parse(refused.body), { ok: false, reason: 'r' });
    assertAnswerHeaders(refused);
    assert.equal(replyBodies.length, 1);

    const forbidden = 'forbidden: the request does not come from the board page';
    const cases: Array<{ name: string; headers: Record<string, string>; body?: string; status: number; reason: string }> = [
      { name: 'foreign origin with no token', headers: noToken({ origin: 'http://evil.example' }), status: 403, reason: forbidden },
      { name: 'no token with text body type', headers: noToken({ 'content-type': 'text/plain' }), status: 403, reason: forbidden },
      { name: 'text body type with the right headers', headers: good(port, t, { 'content-type': 'text/plain' }), body: 'x'.repeat(MAX_BODY + 1), status: 415, reason: 'a request must be JSON' },
      { name: 'too large body', headers: good(port, t), body: 'x'.repeat(MAX_BODY + 1), status: 413, reason: 'the request is too large' },
      { name: 'body that is not JSON', headers: good(port, t), body: '{', status: 400, reason: 'the request is not JSON' },
    ];
    for (const c of cases) {
      for (const path of ['/answer', '/intake']) {
        const r = await post(path, c.headers, c.body);
        assert.equal(r.status, c.status, `${c.name} ${path}`);
        assert.deepEqual(JSON.parse(r.body), { ok: false, reason: c.reason }, `${c.name} ${path}`);
        assertAnswerHeaders(r);
      }
    }
    assert.equal(answerBodies.length, 0);
    assert.equal(intakeBodies.length, 1);

    const get = await raw(port, 'GET', '/intake', { host: `127.0.0.1:${port}` });
    assert.equal(get.status, 405);
    assert.equal(get.body, 'method not allowed');
    const right = await post('/answer', good(port, t));
    assert.equal(right.status, 200);
    assert.equal(answerBodies.length, 1);

    const notKey = await post('/intake/nope', good(port, t));
    assert.equal(notKey.status, 404);
    assert.equal(notKey.body, 'not found');
    assert.equal(intakeBodies.length, 1);
    assert.equal(replyBodies.length, 1);

    const plain = await startBoard({ port: 0, page: () => '', fragment: async () => '' });
    try {
      const plainPort = Number(new URL(plain.url).port);
      const missing = await raw(plainPort, 'POST', '/intake', { ...good(plainPort, plain.token), 'content-length': '2' }, '{}');
      assert.equal(missing.status, 404);
    } finally {
      await plain.close();
    }
  } finally {
    s?.abort();
    await board.close();
  }
});
