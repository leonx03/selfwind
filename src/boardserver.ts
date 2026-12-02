import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, watch as fsWatch } from 'node:fs';

export interface Watcher { on(event: 'error', listener: (e: Error) => void): unknown; close(): void }
export interface BoardOptions {
  port: number;
  page: () => string;
  fragment: (filter: string | null) => Promise<string>;
  watched?: () => string[];
  watch?: (dir: string, onChange: () => void) => Watcher;
  debounceMs?: number;
  tickMs?: number;
}
export interface BoardServer { url: string; changed(): void; close(): Promise<void> }

type Handler = (res: ServerResponse, url: URL) => void | Promise<void>;

interface Stream { res: ServerResponse; filter: string | null; last: string | null; closed: boolean }

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function event(text: string): string {
  return text.split('\n').map((line) => `data: ${line}\n`).join('') + '\n';
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function closeQuietly(w: Watcher): void {
  try { w.close(); } catch { /* already closed */ }
}

export function startBoard(opts: BoardOptions): Promise<BoardServer> {
  const debounceMs = opts.debounceMs ?? 300;
  const tickMs = opts.tickMs ?? 30000;
  const watch = opts.watch ?? ((dir: string, onChange: () => void): Watcher => fsWatch(dir, onChange));
  const streams = new Set<Stream>();
  const watchers = new Map<string, Watcher>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
  let closing: Promise<void> | null = null;
  let closed = false;

  const routes = new Map<string, Handler>([
    ['GET /', (res) => send(res, 200, 'text/html; charset=utf-8', opts.page())],
    ['GET /board', async (res, url) => {
      try {
        send(res, 200, 'text/html; charset=utf-8', await opts.fragment(url.searchParams.get('repo')));
      } catch (e) {
        send(res, 500, 'text/plain; charset=utf-8', messageOf(e));
      }
    }],
    ['GET /events', (res, url) => openStream(res, url.searchParams.get('repo'))],
  ]);

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const route = routes.get(`${req.method} ${url.pathname}`);
    try {
      if (route) { await route(res, url); return; }
      const known = [...routes.keys()].some((key) => key.slice(key.indexOf(' ') + 1) === url.pathname);
      if (known) send(res, 405, 'text/plain; charset=utf-8', 'method not allowed');
      else send(res, 404, 'text/plain; charset=utf-8', 'not found');
    } catch (e) {
      if (!res.headersSent) send(res, 500, 'text/plain; charset=utf-8', messageOf(e));
      else res.end();
    }
  }

  async function openStream(res: ServerResponse, filter: string | null): Promise<void> {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
    res.write('retry: 3000\n\n');
    const s: Stream = { res, filter, last: null, closed: false };
    streams.add(s);
    res.on('close', () => { s.closed = true; streams.delete(s); });
    try {
      push(s, await opts.fragment(filter));
    } catch {
      // nothing to send yet; the next refresh tries again
    }
  }

  function push(s: Stream, text: string): void {
    if (s.closed || text === s.last) return;
    s.last = text;
    s.res.write(event(text));
  }

  function syncWatchers(): void {
    if (closed) return;
    let named: string[];
    try {
      named = opts.watched?.() ?? [];
    } catch {
      return;
    }
    for (const [dir, w] of [...watchers]) {
      if (!named.includes(dir)) {
        watchers.delete(dir);
        closeQuietly(w);
      }
    }
    for (const dir of named) {
      if (watchers.has(dir) || !existsSync(dir)) continue;
      try {
        const w = watch(dir, () => changed());
        w.on('error', () => {
          if (watchers.get(dir) === w) watchers.delete(dir);
          closeQuietly(w);
        });
        watchers.set(dir, w);
      } catch {
        // this directory is skipped
      }
    }
  }

  async function refresh(): Promise<void> {
    syncWatchers();
    if (closed || streams.size === 0) return;
    const texts = new Map<string | null, string>();
    for (const filter of new Set([...streams].map((s) => s.filter))) {
      try {
        texts.set(filter, await opts.fragment(filter));
      } catch {
        // keep the last text the streams got
      }
    }
    for (const s of [...streams]) {
      const text = texts.get(s.filter);
      if (text !== undefined) push(s, text);
    }
  }

  function changed(): void {
    if (closed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      refresh().catch(() => {});
    }, debounceMs);
  }

  function close(): Promise<void> {
    if (closing) return closing;
    closed = true;
    if (timer) clearTimeout(timer);
    if (tick) clearInterval(tick);
    timer = null;
    tick = null;
    for (const w of watchers.values()) closeQuietly(w);
    watchers.clear();
    closing = new Promise<void>((resolve) => {
      server.close(() => resolve());
      for (const s of streams) {
        s.closed = true;
        s.res.end();
      }
      streams.clear();
      server.closeAllConnections();
    });
    return closing;
  }

  const server = createServer((req, res) => { handle(req, res).catch(() => {}); });

  return new Promise((resolve, reject) => {
    const onError = (e: Error): void => reject(e);
    server.once('error', onError);
    server.listen(opts.port, '127.0.0.1', () => {
      server.off('error', onError);
      const { address, port } = server.address() as { address: string; port: number };
      syncWatchers();
      tick = setInterval(() => { if (streams.size > 0) changed(); }, tickMs);
      tick.unref();
      resolve({ url: `http://${address}:${port}/`, changed, close });
    });
  });
}
