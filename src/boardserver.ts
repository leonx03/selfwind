import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, watch as fsWatch } from 'node:fs';
import { URL } from 'node:url';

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

interface Stream { res: ServerResponse; filter: string | null; last: string | null }
type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<void>;

const TEXT = 'text/plain; charset=utf-8';
const HTML = 'text/html; charset=utf-8';

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

export function startBoard(opts: BoardOptions): Promise<BoardServer> {
  return new Promise<BoardServer>((resolve, reject) => {
    const debounceMs = opts.debounceMs ?? 300;
    const tickMs = opts.tickMs ?? 30000;
    const watchFn = opts.watch ?? ((dir: string, onChange: () => void): Watcher => fsWatch(dir, () => onChange()) as Watcher);
    const streams = new Set<Stream>();
    const watchers = new Map<string, Watcher>();
    let timer: NodeJS.Timeout | null = null;
    let tick: NodeJS.Timeout | null = null;
    let closing: Promise<void> | null = null;

    const push = (s: Stream, text: string): void => {
      if (s.last === text) return;
      s.last = text;
      s.res.write(text.split('\n').map((line) => `data: ${line}\n`).join('') + '\n');
    };

    const syncWatchers = (): void => {
      if (closing) return;
      let names: string[];
      try { names = opts.watched?.() ?? []; } catch { return; }
      const want = new Set(names);
      for (const [dir, w] of [...watchers]) {
        if (want.has(dir)) continue;
        watchers.delete(dir);
        try { w.close(); } catch { /* already closed */ }
      }
      for (const dir of want) {
        if (watchers.has(dir) || !existsSync(dir)) continue;
        try {
          const w = watchFn(dir, () => changed());
          w.on('error', () => {
            if (watchers.get(dir) === w) watchers.delete(dir);
            try { w.close(); } catch { /* already closed */ }
          });
          watchers.set(dir, w);
        } catch { /* skip this directory */ }
      }
    };

    const refresh = async (): Promise<void> => {
      syncWatchers();
      if (streams.size === 0) return;
      const texts = new Map<string | null, string | undefined>();
      for (const s of [...streams]) {
        if (!texts.has(s.filter)) {
          try { texts.set(s.filter, await opts.fragment(s.filter)); } catch { texts.set(s.filter, undefined); }
        }
        const text = texts.get(s.filter);
        if (!streams.has(s)) continue;
        if (text !== undefined) push(s, text);
      }
    };

    const changed = (): void => {
      if (timer || closing) return;
      timer = setTimeout(() => { timer = null; void refresh(); }, debounceMs);
    };

    const routes = new Map<string, Handler>();
    routes.set('GET /', async (_req, res) => { send(res, 200, HTML, opts.page()); });
    routes.set('GET /board', async (_req, res, url) => {
      send(res, 200, HTML, await opts.fragment(url.searchParams.get('repo')));
    });
    routes.set('GET /events', async (req, res, url) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      const s: Stream = { res, filter: url.searchParams.get('repo'), last: null };
      streams.add(s);
      req.on('close', () => { streams.delete(s); });
      res.on('close', () => { streams.delete(s); });
      try { push(s, await opts.fragment(s.filter)); } catch { /* the next refresh tries again */ }
    });

    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const handler = routes.get(`${req.method} ${url.pathname}`);
      if (!handler) {
        const known = [...routes.keys()].some((k) => k.slice(k.indexOf(' ') + 1) === url.pathname);
        if (known) send(res, 405, TEXT, 'method not allowed');
        else send(res, 404, TEXT, 'not found');
        return;
      }
      handler(req, res, url).catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        if (!res.headersSent) send(res, 500, TEXT, message);
        else res.end();
      });
    });

    const onError = (e: Error): void => reject(e);
    server.once('error', onError);
    server.listen(opts.port, '127.0.0.1', () => {
      server.off('error', onError);
      server.on('error', () => { /* a late socket error must not stop the daemon */ });
      const addr = server.address();
      const url = typeof addr === 'object' && addr ? `http://${addr.address}:${addr.port}/` : '';
      syncWatchers();
      tick = setInterval(() => { if (streams.size > 0) changed(); }, tickMs);
      tick.unref();
      const close = (): Promise<void> => {
        if (!closing) {
          closing = new Promise<void>((done) => {
            if (timer) clearTimeout(timer);
            if (tick) clearInterval(tick);
            timer = null;
            for (const w of watchers.values()) { try { w.close(); } catch { /* already closed */ } }
            watchers.clear();
            const ended = [...streams].map((s) => new Promise<void>((r) => { s.res.end(() => r()); }));
            streams.clear();
            server.close(() => done());
            void Promise.all(ended).then(() => { server.closeAllConnections(); });
          });
        }
        return closing;
      };
      resolve({ url, changed, close });
    });
  });
}
