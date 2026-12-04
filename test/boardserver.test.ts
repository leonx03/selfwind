import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { startBoard, MAX_BODY, MAX_IMAGE_BODY } from '../src/boardserver.ts';
import type { BoardServer, PlanReply } from '../src/boardserver.ts';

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

test('server plan: GET /plan hands repo and id to the plan handler and sends its status, with HTML only for 200 and plain text for a refusal', async () => {
  const seen: Array<[string | null, string | null]> = [];
  let reply: PlanReply = { status: 200, body: '<p>x</p>' };
  let fail = false;
  let fragments = 0;
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '',
    fragment: async () => { fragments++; return 'f'; },
    plan: async (repo, id) => {
      seen.push([repo, id]);
      if (fail) throw new Error('plan failed');
      return reply;
    },
  });
  const port = Number(new URL(board.url).port);
  let s: Opened | undefined;
  try {
    const ok = await fetch(`${board.url}plan?repo=C%3A%5Cr&id=0001-a`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal(await ok.text(), '<p>x</p>');
    assert.deepEqual(seen[0], ['C:\\r', '0001-a']);

    assert.equal(await (await fetch(`${board.url}plan`)).status, 200);
    assert.deepEqual(seen[1], [null, null]);

    reply = { status: 404, body: 'not on the repo list: x' };
    const no = await fetch(`${board.url}plan?repo=x&id=0001-a`);
    assert.equal(no.status, 404);
    assert.equal(no.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(no.headers.get('cache-control'), 'no-store');
    assert.equal(await no.text(), 'not on the repo list: x');

    fail = true;
    const boom = await fetch(`${board.url}plan?repo=x&id=0001-a`);
    assert.equal(boom.status, 500);
    assert.equal(boom.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(boom.headers.get('cache-control'), 'no-store');
    assert.equal(await boom.text(), 'plan failed');
    fail = false;

    const post = await fetch(`${board.url}plan`, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('cache-control'), 'no-store');
    assert.equal(await post.text(), 'method not allowed');

    const count = seen.length;
    const evil = await raw(port, 'GET', '/plan?repo=x&id=0001-a', { host: `evil.example:${port}` });
    assert.equal(evil.status, 403);
    assert.equal(evil.headers['cache-control'], 'no-store');
    assert.equal(evil.body, 'forbidden: unknown host');
    assert.equal(seen.length, count);

    // The body is never sent: the reply must still come, and it must not wait for one.
    reply = { status: 200, body: '<p>held</p>' };
    const held = httpRequest({ host: '127.0.0.1', port, method: 'GET', path: '/plan?repo=r&id=i', headers: { host: `127.0.0.1:${port}`, 'content-length': '10' } });
    held.on('error', () => { /* destroyed below */ });
    held.flushHeaders();
    const heldStatus = await Promise.race([
      new Promise<number>((resolve) => { held.on('response', (res) => { res.resume(); resolve(res.statusCode ?? 0); }); }),
      pause(3000).then(() => -1),
    ]);
    held.destroy();
    assert.equal(heldStatus, 200);

    // A reply of GET /plan does not refresh the open event streams.
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'f');
    const frozen = fragments;
    reply = { status: 200, body: '<p>y</p>' };
    const fresh = await fetch(`${board.url}plan?repo=r&id=i`);
    assert.equal(fresh.status, 200);
    await fresh.text();
    assert.equal(await s.next(1000), null);
    await pause(600);
    assert.equal(fragments, frozen);
  } finally {
    s?.abort();
    await board.close();
  }

  const plain = await startBoard({ port: 0, page: () => '', fragment: async () => '' });
  try {
    const r = await fetch(`${plain.url}plan`);
    assert.equal(r.status, 404);
    await r.text();
  } finally {
    await plain.close();
  }
});

function postTo(port: number, path: string, headers: Record<string, string>, body: string): Promise<Raw> {
  return raw(port, 'POST', path, { ...headers, 'content-length': String(Buffer.byteLength(body)) }, body);
}

const INTAKE_ROUTES = ['list', 'new', 'yes', 'cancel', 'retry'] as const;

test('server intake routes: a post from the board page reaches the intake handler with its action and body, and refreshes the open pages on new, yes and cancel but not on list', async () => {
  let text = 'before';
  const calls: Array<[string, unknown]> = [];
  let reply: { ok: boolean; [key: string]: unknown } = { ok: true, n: 1 };
  const board = await startBoard({
    port: 0, debounceMs: 50, page: (token) => token,
    fragment: async () => text,
    intake: async (action, body) => { calls.push([action, body]); return reply; },
  });
  const port = Number(new URL(board.url).port);
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'before');

    text = 'after-list';
    const list = await postTo(port, '/intake/list', good(port, board.token), '{"route":"list"}');
    assert.equal(list.status, 200);
    assert.deepEqual(JSON.parse(list.body), { ok: true, n: 1 });
    assertAnswerHeaders(list);
    assert.deepEqual(calls[0], ['list', { route: 'list' }]);
    assert.equal(await s.next(1000), null);

    text = 'after-new';
    const created = await postTo(port, '/intake/new', good(port, board.token), '{"route":"new"}');
    assert.equal(created.status, 200);
    assert.deepEqual(calls[1], ['new', { route: 'new' }]);
    assert.equal(await s.next(3000), 'after-new');

    text = 'after-yes';
    const yes = await postTo(port, '/intake/yes', good(port, board.token), '{"route":"yes"}');
    assert.equal(yes.status, 200);
    assert.deepEqual(calls[2], ['yes', { route: 'yes' }]);
    assert.equal(await s.next(3000), 'after-yes');

    text = 'after-cancel';
    const cancelled = await postTo(port, '/intake/cancel', good(port, board.token), '{"route":"cancel"}');
    assert.equal(cancelled.status, 200);
    assert.deepEqual(calls[3], ['cancel', { route: 'cancel' }]);
    assert.equal(await s.next(3000), 'after-cancel');

    reply = { ok: false, reason: 'r' };
    text = 'after-refused';
    const refused = await postTo(port, '/intake/yes', good(port, board.token), '{}');
    assert.equal(refused.status, 409);
    assert.deepEqual(JSON.parse(refused.body), { ok: false, reason: 'r' });
    assertAnswerHeaders(refused);
    assert.equal(calls.length, 5);
    assert.equal(await s.next(1000), null);
  } finally {
    s?.abort();
    await board.close();
  }
});

test('server intake guard: a post to an intake route without the page token or origin, or with a body that is not small JSON, never reaches the intake handler', async () => {
  let calls = 0;
  const board = await startBoard({ port: 0, page: () => '', fragment: async () => '', intake: async () => { calls++; return { ok: true }; } });
  const port = Number(new URL(board.url).port);
  const t = board.token;
  const wrong = t.slice(0, -1) + (t.endsWith('0') ? '1' : '0');
  const forbidden = 'forbidden: the request does not come from the board page';
  const cases: Array<{ name: string; headers: Record<string, string>; body?: string; status: number; reason: string }> = [
    { name: 'no token', headers: (() => { const h = good(port, t); delete h['x-selfwind-token']; return h; })(), status: 403, reason: forbidden },
    { name: 'wrong token of the right length', headers: good(port, wrong), status: 403, reason: forbidden },
    { name: 'token tok', headers: good(port, 'tok'), status: 403, reason: forbidden },
    { name: 'no origin', headers: (() => { const h = good(port, t); delete h.origin; return h; })(), status: 403, reason: forbidden },
    { name: 'foreign origin', headers: good(port, t, { origin: 'http://evil.example' }), status: 403, reason: forbidden },
    { name: 'text body type', headers: good(port, t, { 'content-type': 'text/plain' }), status: 415, reason: 'a request must be JSON' },
    { name: 'too large body', headers: good(port, t), body: 'x'.repeat(MAX_BODY + 1), status: 413, reason: 'the request is too large' },
    { name: 'body that is not JSON', headers: good(port, t), body: '{', status: 400, reason: 'the request is not JSON' },
  ];
  try {
    for (const route of INTAKE_ROUTES) {
      for (const c of cases) {
        const body = route === 'new' && c.name === 'too large body' ? 'x'.repeat(MAX_IMAGE_BODY + 1) : c.body ?? '{}';
        const r = await postTo(port, `/intake/${route}`, c.headers, body);
        assert.equal(r.status, c.status, `${route}: ${c.name}`);
        assert.deepEqual(JSON.parse(r.body), { ok: false, reason: c.reason }, `${route}: ${c.name}`);
        assertAnswerHeaders(r);
      }
    }
    assert.equal(calls, 0);
    const ok = await postTo(port, '/intake/list', good(port, t), '{}');
    assert.equal(ok.status, 200);
    assert.equal(calls, 1);
  } finally {
    await board.close();
  }
});

test('server intake method: a GET on an intake path gives 405 and never reaches the intake handler', async () => {
  let calls = 0;
  const board = await startBoard({ port: 0, page: () => '', fragment: async () => '', intake: async () => { calls++; return { ok: true }; } });
  const port = Number(new URL(board.url).port);
  try {
    for (const route of INTAKE_ROUTES) {
      const r = await raw(port, 'GET', `/intake/${route}`, { host: `127.0.0.1:${port}` });
      assert.equal(r.status, 405, route);
      assert.equal(r.body, 'method not allowed', route);
      assert.equal(r.headers['cache-control'], 'no-store', route);
    }
    assert.equal(calls, 0);
  } finally {
    await board.close();
  }
});

test('server attach routes: each attach route reaches the handler with its action and body, is sent back as 200 JSON, and only an add refreshes the open pages', async () => {
  let text = 'before';
  const calls: Array<[string, unknown]> = [];
  let reply: { ok: boolean; [key: string]: unknown } = { ok: true, n: 1 };
  const board = await startBoard({
    port: 0, debounceMs: 50, page: (token) => token,
    fragment: async () => text,
    attach: async (action, body) => { calls.push([action, body]); return reply; },
  });
  const port = Number(new URL(board.url).port);
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'before');

    text = 'after-check';
    const check = await postTo(port, '/attach/check', good(port, board.token), '{"path":"a"}');
    assert.equal(check.status, 200);
    assert.deepEqual(JSON.parse(check.body), { ok: true, n: 1 });
    assertAnswerHeaders(check);
    assert.deepEqual(calls[0], ['check', { path: 'a' }]);
    assert.equal(await s.next(1000), null);

    text = 'after-add';
    const add = await postTo(port, '/attach/add', good(port, board.token), '{"path":"b"}');
    assert.equal(add.status, 200);
    assert.deepEqual(JSON.parse(add.body), { ok: true, n: 1 });
    assertAnswerHeaders(add);
    assert.deepEqual(calls[1], ['add', { path: 'b' }]);
    assert.equal(await s.next(3000), 'after-add');

    reply = { ok: false, reason: 'r' };
    const refused = await postTo(port, '/attach/add', good(port, board.token), '{}');
    assert.equal(refused.status, 409);
    assert.deepEqual(JSON.parse(refused.body), { ok: false, reason: 'r' });
    assertAnswerHeaders(refused);
    assert.equal(calls.length, 3);
  } finally {
    s?.abort();
    await board.close();
  }
});

test('server one refresh: changes during a refresh never run beside it, and the last text reaches the stream', async () => {
  let text = 'v0';
  let now = 0;
  let peak = 0;
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '',
    fragment: async (f) => {
      now++;
      peak = Math.max(peak, now);
      const t = text;
      try { await pause(300); return `${t}|${f}`; } finally { now--; }
    },
  });
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events?repo=x`);
    assert.equal(await s.next(3000), 'v0|x');
    for (let i = 1; i <= 20; i++) {
      text = `v${i}`;
      board.changed();
      await pause(50);
    }
    await pause(1500);
    assert.equal(peak, 1);
    let last: string | null = null;
    for (;;) {
      const ev = await s.next(300);
      if (ev === null) break;
      last = ev;
    }
    assert.equal(last, 'v20|x');
  } finally {
    s?.abort();
    await board.close();
  }
});

test('server attach guard: a post to an attach route without the page token or origin, or with a body that is not JSON, never reaches the attach handler; GET gives 405; without attach both paths give 404', async () => {
  let calls = 0;
  const board = await startBoard({ port: 0, page: () => '', fragment: async () => '', attach: async () => { calls++; return { ok: true }; } });
  const port = Number(new URL(board.url).port);
  const t = board.token;
  const forbidden = 'forbidden: the request does not come from the board page';
  const cases: Array<{ name: string; headers: Record<string, string>; body?: string; status: number; reason: string }> = [
    { name: 'no token', headers: (() => { const h = good(port, t); delete h['x-selfwind-token']; return h; })(), status: 403, reason: forbidden },
    { name: 'foreign origin', headers: good(port, t, { origin: 'http://evil.example' }), status: 403, reason: forbidden },
    { name: 'body that is not JSON', headers: good(port, t), body: '{', status: 400, reason: 'the request is not JSON' },
  ];
  try {
    for (const route of ['check', 'add'] as const) {
      for (const c of cases) {
        const r = await postTo(port, `/attach/${route}`, c.headers, c.body ?? '{}');
        assert.equal(r.status, c.status, `${route}: ${c.name}`);
        assert.deepEqual(JSON.parse(r.body), { ok: false, reason: c.reason }, `${route}: ${c.name}`);
        assertAnswerHeaders(r);
      }
      const get = await raw(port, 'GET', `/attach/${route}`, { host: `127.0.0.1:${port}` });
      assert.equal(get.status, 405, route);
      assert.equal(get.body, 'method not allowed', route);
      assert.equal(get.headers['cache-control'], 'no-store', route);
    }
    assert.equal(calls, 0);
    const ok = await postTo(port, '/attach/check', good(port, t), '{}');
    assert.equal(ok.status, 200);
    assert.equal(calls, 1);
  } finally {
    await board.close();
  }

  const plain = await startBoard({ port: 0, page: () => '', fragment: async () => '' });
  try {
    const plainPort = Number(new URL(plain.url).port);
    for (const route of ['check', 'add'] as const) {
      const r = await postTo(plainPort, `/attach/${route}`, good(plainPort, plain.token), '{}');
      assert.equal(r.status, 404, route);
    }
  } finally {
    await plain.close();
  }
});

test('server shared fragment: two board requests for one filter at once share one call, and another filter gets its own', async () => {
  let calls = 0;
  const board = await startBoard({
    port: 0, page: () => '',
    fragment: async (f) => { calls++; await pause(300); return `f:${f}`; },
  });
  try {
    const [x, y] = await Promise.all([fetch(`${board.url}board?repo=a`), fetch(`${board.url}board?repo=a`)]);
    const bx = await x.text();
    const by = await y.text();
    assert.equal(calls, 1);
    assert.equal(bx, 'f:a');
    assert.equal(by, bx);
    await Promise.all([
      fetch(`${board.url}board?repo=a`).then((r) => r.text()),
      fetch(`${board.url}board?repo=b`).then((r) => r.text()),
    ]);
    assert.equal(calls, 3);
  } finally {
    await board.close();
  }
});

test('server shared stream: a first push and a refresh share the call in flight for their filter with the board requests', async () => {
  let text = 'one';
  let calls = 0;
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '',
    fragment: async (f) => { calls++; const t = text; await pause(300); return `${t}|${f}`; },
  });
  let a: Opened | undefined;
  let b: Opened | undefined;
  try {
    const [sa, sb, body] = await Promise.all([
      openStream(`${board.url}events?repo=a`),
      openStream(`${board.url}events?repo=a`),
      fetch(`${board.url}board?repo=a`).then((r) => r.text()),
    ]);
    a = sa;
    b = sb;
    assert.equal(calls, 1);
    assert.equal(await a.next(3000), 'one|a');
    assert.equal(await b.next(3000), 'one|a');
    assert.equal(body, 'one|a');

    text = 'two';
    const before = calls;
    board.changed();
    await pause(150);
    const fresh = await fetch(`${board.url}board?repo=a`).then((r) => r.text());
    assert.equal(fresh, 'two|a');
    assert.equal(calls, before + 1);
    assert.equal(await a.next(3000), 'two|a');
    assert.equal(await b.next(3000), 'two|a');
  } finally {
    a?.abort();
    b?.abort();
    await board.close();
  }
});

test('server change fresh: a board request after a change never gets a fragment started before it', async () => {
  let text = 'old';
  let calls = 0;
  const board = await startBoard({
    port: 0, debounceMs: 10000, page: () => '',
    fragment: async (f) => { calls++; const t = text; await pause(300); return `${t}|${f}`; },
  });
  try {
    const first = fetch(`${board.url}board?repo=a`).then((r) => r.text());
    await pause(50);
    text = 'new';
    board.changed();
    const second = await fetch(`${board.url}board?repo=a`).then((r) => r.text());
    assert.equal(await first, 'old|a');
    assert.equal(second, 'new|a');
    assert.equal(calls, 2);
  } finally {
    await board.close();
  }
});

test('server close refresh: a close during a refresh starts no next one', async () => {
  let calls = 0;
  const board = await startBoard({
    port: 0, debounceMs: 50, page: () => '',
    fragment: async () => { calls++; await pause(300); return 'x'; },
  });
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'x');
    board.changed();
    await pause(100);
    board.changed();
    await board.close();
    await pause(600);
    assert.equal(calls, 2);
  } finally {
    s?.abort();
    await board.close();
  }
});

test('ticket reply route: POST /reply runs the reply handler behind the guard of the board page', async () => {
  const bodies: unknown[] = [];
  const board = await startBoard({
    port: 0, page: (token) => token, fragment: async () => '',
    reply: async (body) => { bodies.push(body); return { ok: true }; },
  });
  const port = Number(new URL(board.url).port);
  const body = JSON.stringify({ repo: 'r', plan: 'p', text: 'x' });
  try {
    const ok = await raw(port, 'POST', '/reply', { ...good(port, board.token), 'content-length': String(Buffer.byteLength(body)) }, body);
    assert.equal(ok.status, 200, ok.body);
    assert.deepEqual(bodies, [JSON.parse(body)]);

    const refused = await raw(port, 'POST', '/reply', { ...good(port, 'wrong'), 'content-length': String(Buffer.byteLength(body)) }, body);
    assert.equal(refused.status, 403);
    assert.equal(bodies.length, 1);

    const get = await raw(port, 'GET', '/reply', {});
    assert.equal(get.status, 405);
  } finally {
    await board.close();
  }
});

test('board image body: POST /reply and POST /intake/new take a body over MAX_BODY up to MAX_IMAGE_BODY, and POST /answer still gives 413 over MAX_BODY', async () => {
  const ok = async () => ({ ok: true });
  const board = await startBoard({ port: 0, page: () => '', fragment: async () => '', answer: ok, reply: ok, intake: async () => ({ ok: true }) });
  const port = Number(new URL(board.url).port);
  const t = board.token;
  const padded = (size: number): string => {
    const head = '{"p":"';
    const tail = '"}';
    return `${head}${'x'.repeat(size - head.length - tail.length)}${tail}`;
  };
  try {
    for (const path of ['/reply', '/intake/new']) {
      assert.equal((await postTo(port, path, good(port, t), padded(MAX_BODY + 1))).status, 200, path);
      assert.equal((await postTo(port, path, good(port, t), padded(MAX_IMAGE_BODY + 1))).status, 413, path);
    }
    assert.equal((await postAnswer(port, good(port, t), padded(MAX_BODY + 1))).status, 413);
  } finally {
    await board.close();
  }
});

test('board image route: GET /attachment hands repo, id and name to its handler and sends the bytes with the type, no-store and nosniff, and POST /attachment is 405', async () => {
  const seen: unknown[] = [];
  const bytes = Buffer.from('a picture');
  const board = await startBoard({
    port: 0, page: () => '', fragment: async () => '',
    attachment: async (repo, id, name) => { seen.push([repo, id, name]); return { status: 200, type: 'image/png', body: bytes }; },
  });
  const port = Number(new URL(board.url).port);
  try {
    const r = await raw(port, 'GET', '/attachment?repo=R&id=g-goal&name=goal-1.png', { host: `127.0.0.1:${port}` });
    assert.equal(r.status, 200);
    assert.deepEqual(seen, [['R', 'g-goal', 'goal-1.png']]);
    assert.equal(r.headers['content-type'], 'image/png');
    assert.equal(r.headers['cache-control'], 'no-store');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.body, bytes.toString('utf8'));
    const post = await raw(port, 'POST', '/attachment', { host: `127.0.0.1:${port}`, 'content-length': '0' });
    assert.equal(post.status, 405);
    assert.equal(seen.length, 1);
  } finally {
    await board.close();
  }
});

test('server intake retry: a post to /intake/retry from the board page reaches the intake handler with the action retry and its body, and refreshes the open pages', async () => {
  let text = 'before';
  const calls: Array<[string, unknown]> = [];
  const board = await startBoard({
    port: 0, debounceMs: 50, page: (token) => token,
    fragment: async () => text,
    intake: async (action, body) => { calls.push([action, body]); return { ok: true }; },
  });
  const port = Number(new URL(board.url).port);
  let s: Opened | undefined;
  try {
    s = await openStream(`${board.url}events`);
    assert.equal(await s.next(3000), 'before');
    text = 'after-retry';
    const res = await postTo(port, '/intake/retry', good(port, board.token), '{"id":"f1"}');
    assert.equal(res.status, 200);
    assert.deepEqual(calls[0], ['retry', { id: 'f1' }]);
    assert.equal(await s.next(3000), 'after-retry');
  } finally {
    s?.abort();
    await board.close();
  }
});
