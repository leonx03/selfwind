import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, watch as fsWatch } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';

export interface Watcher { on(event: 'error', listener: (e: Error) => void): unknown; close(): void }
export interface AnswerReply { ok: boolean }
export interface PlanReply { status: number; body: string }
export type IntakeRoute = 'list' | 'new' | 'yes' | 'cancel' | 'retry';
export type AttachRoute = 'check' | 'add';
export interface BoardOptions {
  port: number;
  page: (token: string) => string;
  fragment: (filter: string | null) => Promise<string>;
  watched?: () => string[];
  watch?: (dir: string, onChange: () => void) => Watcher;
  debounceMs?: number;
  tickMs?: number;
  answer?: (body: unknown) => Promise<AnswerReply>;
  reply?: (body: unknown) => Promise<AnswerReply>;
  language?: (body: unknown) => Promise<AnswerReply>;
  intake?: (action: IntakeRoute, body: unknown) => Promise<AnswerReply>;
  attach?: (action: AttachRoute, body: unknown) => Promise<AnswerReply>;
  plan?: (repo: string | null, id: string | null) => Promise<PlanReply>;
  attachment?: (repo: string | null, id: string | null, name: string | null) => Promise<{ status: number; type: string; body: Buffer | string }>;
}
export interface BoardServer { url: string; token: string; changed(): void; close(): Promise<void> }

export const TOKEN_HEADER = 'x-selfwind-token';
export const MAX_BODY = 65536;
export const MAX_IMAGE_BODY = 36 * 1024 * 1024;
const IMAGE_PATHS = ['/reply', '/intake/new'];

interface Stream { res: ServerResponse; filter: string | null; last: string | null }
type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<void>;

const TEXT = 'text/plain; charset=utf-8';
const HTML = 'text/html; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';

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
    let running = false;
    let again = false;
    const inflight = new Map<string | null, Promise<string>>();
    const token = randomBytes(32).toString('hex');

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

    const fragmentOf = (filter: string | null): Promise<string> => {
      const known = inflight.get(filter);
      if (known) return known;
      const p = (async () => opts.fragment(filter))();
      inflight.set(filter, p);
      const drop = (): void => { if (inflight.get(filter) === p) inflight.delete(filter); };
      p.then(drop, drop);
      return p;
    };

    const refresh = async (): Promise<void> => {
      running = true;
      try {
        syncWatchers();
        if (streams.size === 0) return;
        const texts = new Map<string | null, string | undefined>();
        for (const s of [...streams]) {
          if (!texts.has(s.filter)) {
            try { texts.set(s.filter, await fragmentOf(s.filter)); } catch { texts.set(s.filter, undefined); }
          }
          const text = texts.get(s.filter);
          if (!streams.has(s)) continue;
          if (text !== undefined) push(s, text);
        }
      } finally {
        running = false;
        if (again) { again = false; changed(); }
      }
    };

    const changed = (): void => {
      inflight.clear();
      if (closing) return;
      if (running) { again = true; return; }
      if (timer) return;
      timer = setTimeout(() => { timer = null; void refresh(); }, debounceMs);
    };

    const routes = new Map<string, Handler>();
    routes.set('GET /', async (_req, res) => { send(res, 200, HTML, opts.page(token)); });
    routes.set('GET /board', async (_req, res, url) => {
      send(res, 200, HTML, await fragmentOf(url.searchParams.get('repo')));
    });
    routes.set('GET /events', async (req, res, url) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      const s: Stream = { res, filter: url.searchParams.get('repo'), last: null };
      streams.add(s);
      req.on('close', () => { streams.delete(s); });
      res.on('close', () => { streams.delete(s); });
      try { push(s, await fragmentOf(s.filter)); } catch { /* the next refresh tries again */ }
    });

    const plan = opts.plan;
    if (plan) {
      routes.set('GET /plan', async (_req, res, url) => {
        const r = await plan(url.searchParams.get('repo'), url.searchParams.get('id'));
        send(res, r.status, r.status === 200 ? HTML : TEXT, r.body);
      });
    }

    const attachment = opts.attachment;
    if (attachment) {
      routes.set('GET /attachment', async (_req, res, url) => {
        const r = await attachment(url.searchParams.get('repo'), url.searchParams.get('id'), url.searchParams.get('name'));
        res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(r.body);
      });
    }

    // The guard of the board page: origin, token, JSON type, body size and parse, then the handler.
    const guarded = (handle: (body: unknown) => Promise<AnswerReply>, refresh: boolean): Handler => async (req, res, url) => {
      const refuse = (status: number, reason: string): void => { send(res, status, JSON_TYPE, JSON.stringify({ ok: false, reason })); };
      const got = req.headers[TOKEN_HEADER];
      const given = Buffer.from(typeof got === 'string' ? got : '');
      const want = Buffer.from(token);
      if (req.headers.origin !== `http://${req.headers.host ?? ''}` || given.length !== want.length || !timingSafeEqual(given, want)) {
        refuse(403, 'forbidden: the request does not come from the board page');
        return;
      }
      const media = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      if (media !== 'application/json') { refuse(415, 'a request must be JSON'); return; }
      const limit = IMAGE_PATHS.includes(url.pathname) ? MAX_IMAGE_BODY : MAX_BODY;
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size <= limit) chunks.push(chunk);
      }
      if (size > limit) { refuse(413, 'the request is too large'); return; }
      let body: unknown;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { refuse(400, 'the request is not JSON'); return; }
      const reply = await handle(body);
      if (reply.ok === true) {
        send(res, 200, JSON_TYPE, JSON.stringify(reply));
        if (refresh) {
          changed();
        }
      } else {
        send(res, 409, JSON_TYPE, JSON.stringify(reply));
      }
    };

    const answer = opts.answer;
    if (answer) routes.set('POST /answer', guarded(answer, true));

    const reply = opts.reply;
    if (reply) routes.set('POST /reply', guarded(reply, true));

    const language = opts.language;
    if (language) routes.set('POST /language', guarded(language, true));

    const intake = opts.intake;
    if (intake) {
      const actions: IntakeRoute[] = ['list', 'new', 'yes', 'cancel', 'retry'];
      for (const action of actions) {
        routes.set(`POST /intake/${action}`, guarded((body) => intake(action, body), action !== 'list'));
      }
    }

    const attach = opts.attach;
    if (attach) {
      const attachActions: AttachRoute[] = ['check', 'add'];
      for (const action of attachActions) {
        routes.set(`POST /attach/${action}`, guarded((body) => attach(action, body), action === 'add'));
      }
    }

    const allowedHost = (host: string | undefined): boolean => {
      const addr = server.address();
      if (typeof addr !== 'object' || !addr) return false;
      const h = (host ?? '').toLowerCase();
      return h === `127.0.0.1:${addr.port}` || h === `localhost:${addr.port}`;
    };

    const server = createServer((req, res) => {
      if (!allowedHost(req.headers.host)) { send(res, 403, TEXT, 'forbidden: unknown host'); return; }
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
            again = false;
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
      resolve({ url, token, changed, close });
    });
  });
}
