// The one thin adapter between the driver and the Claude Code harness.
// It starts one session, holds its deadline and reads its reply. No model is in here.
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { cleanEnv } from '../env.ts';
import { PRINCIPLES_DIR } from '../principles.ts';
import { openStream, pruneStreams, streamDir } from '../stream.ts';
import type { Stream, ToolCall } from '../stream.ts';

export type Role = 'lead' | 'builder' | 'reviewer';
export interface Window { used: number; resetsAt: number }
export interface Limits { five_hour: Window | null; seven_day: Window | null }
export interface SessionResult { ok: boolean; text: string; timedOut: boolean; limited: boolean; limitModel?: boolean; resetAt: number | null; usage: { in: number; out: number; cache_read: number; cache_write: number }; limits?: Limits | null; turns?: number | null; apiMs?: number | null; stream?: string | null; toolMs?: number | null; longestTool?: ToolCall | null; wallMs: number }

type Outcome = Omit<SessionResult, 'wallMs'>;

const WIN = process.platform === 'win32';
const LIMIT = /hit your .*limit/i;
const HOUR_MS = 60 * 60 * 1000;
const MAX_TIMER_MS = 2147483647;
const TAIL = 2000;
const GRACE_MS = 15000;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const NO_USAGE = { in: 0, out: 0, cache_read: 0, cache_write: 0 };

// "resets 3:45pm", "resets 3pm", "resets Mon 12:00am": the first such local moment after now.
export function parseReset(text: string, now: number): number | null {
  const m = /resets\s+(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
  if (!m) return null;
  const hour12 = Number(m[2]);
  const minute = m[3] === undefined ? 0 : Number(m[3]);
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  const hour = (hour12 % 12) + (m[4].toLowerCase() === 'pm' ? 12 : 0);
  const wanted = m[1] === undefined ? -1 : DAYS.indexOf(m[1].toLowerCase());
  for (let add = 0; add <= 8; add++) {
    const d = new Date(now);
    d.setDate(d.getDate() + add);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= now) continue;
    if (wanted !== -1 && d.getDay() !== wanted) continue;
    return d.getTime();
  }
  return null;
}

function resetFrom(text: string, now: number): number {
  return parseReset(text, now) ?? now + HOUR_MS;
}

// The harness reads an absolute path in rules as //<path>, a Windows drive as //c/...
export function toRulePath(dir: string): string {
  const slashed = dir.replace(/\\/g, '/').replace(/\/+$/, '');
  const drive = /^([A-Za-z]):\/(.*)$/.exec(slashed);
  if (drive) return `//${drive[1].toLowerCase()}/${drive[2]}`;
  return `//${slashed.replace(/^\/+/, '')}`;
}

function denyRules(seatDir: string | null): string[] {
  const dirs = ['~/.claude', '~/.selfwind'];
  if (seatDir) dirs.unshift(toRulePath(seatDir));
  return dirs.flatMap((d) => [`Read(${d}/**)`, `Edit(${d}/**)`]);
}

// The folders the session may read beyond its working directory get a Read allow rule each, after Bash for a builder.
export function settingsFor(role: Role, seatDir: string | null, read: string[] = []): string {
  const deny = denyRules(seatDir);
  const allow = [...(role === 'builder' ? ['Bash'] : []), ...read.map((d) => `Read(${toRulePath(d)}/**)`)];
  const settings = allow.length > 0 ? { permissions: { allow, deny } } : { permissions: { deny } };
  return JSON.stringify(settings);
}

function toolArgs(role: Role): string[] {
  return role === 'builder'
    ? ['--tools', 'Read,Grep,Glob,Edit,Write,Bash', '--permission-mode', 'acceptEdits']
    : ['--tools', 'Read,Grep,Glob', '--permission-mode', 'dontAsk'];
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function usageOf(o: Record<string, unknown>): SessionResult['usage'] {
  const u = (typeof o.usage === 'object' && o.usage !== null ? o.usage : {}) as Record<string, unknown>;
  return {
    in: count(u.input_tokens),
    out: count(u.output_tokens),
    cache_read: count(u.cache_read_input_tokens),
    cache_write: count(u.cache_creation_input_tokens),
  };
}

// The model time the harness reports for a session: `duration_api_ms` of its result line, or null when that is no number of 0 or more.
export function apiMsOf(result: Record<string, unknown>): number | null {
  const n = result.duration_api_ms;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

// The turns the harness counted for a session: `num_turns` of its result line, or null when that is no whole number of 0 or more.
export function turnsOf(result: Record<string, unknown>): number | null {
  const n = result.num_turns;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function windowOf(v: unknown): Window | null {
  if (!isRecord(v)) return null;
  const used = v.utilization;
  const at = v.resetsAt;
  if (typeof used !== 'number' || !Number.isFinite(used) || used < 0) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return null;
  return { used, resetsAt: Math.round(at * 1000) };
}

// The limit event of the harness: how full the two windows of the login are. null when neither window reads.
export function limitsOf(event: unknown): Limits | null {
  if (!isRecord(event) || !isRecord(event.rate_limit_info)) return null;
  const windows = event.rate_limit_info.unifiedWindows;
  if (!isRecord(windows)) return null;
  const five_hour = windowOf(windows.five_hour);
  const seven_day = windowOf(windows.seven_day);
  if (five_hour === null && seven_day === null) return null;
  return { five_hour, seven_day };
}

const SEAT_WINDOWS = ['session', 'weekly', 'usage', 'daily'];
const MODEL_WINDOW = /hit your (.+?) limit/i;

// Whether a limited session hit the limit of its model, not of the seat. The first signal that decides wins:
// 1. the last limit event: a rejected seven_day_<model> is the model's; five_hour and seven_day are the seat's;
// 2. the limit message: "hit your <word> limit", where session, weekly, usage and daily are the seat's and any other word is the model's;
// 3. the reading of the login: when each window that reads has room and has not reset, the wall is the model's;
// 4. otherwise the seat's.
export function modelLimit(text: string, event: unknown, limits: Limits | null, now: number): boolean {
  if (isRecord(event) && isRecord(event.rate_limit_info) && event.rate_limit_info.status === 'rejected') {
    const kind = event.rate_limit_info.rateLimitType;
    if (typeof kind === 'string') {
      if (kind === 'five_hour' || kind === 'seven_day') return false;
      if (/^seven_day_.+/.test(kind)) return true;
    }
  }
  const word = MODEL_WINDOW.exec(text);
  if (word !== null) return !SEAT_WINDOWS.includes(word[1].toLowerCase());
  if (limits !== null) {
    const windows = [limits.five_hour, limits.seven_day].filter((w): w is Window => w !== null);
    if (windows.length > 0 && windows.every((w) => w.used < 1 && w.resetsAt > now)) return true;
  }
  return false;
}

// What the harness printed, line by line: its last result line, its last limit event that reads,
// its last limit event of any kind, and the lines that are no JSON object.
function sift(stdout: string): { result: Record<string, unknown> | null; limits: Limits | null; event: Record<string, unknown> | null; plain: string } {
  let result: Record<string, unknown> | null = null;
  let limits: Limits | null = null;
  let event: Record<string, unknown> | null = null;
  const plain: string[] = [];
  for (const line of stdout.split('\n')) {
    let o: unknown = null;
    try {
      o = JSON.parse(line);
    } catch {
      o = null;
    }
    if (!isRecord(o)) {
      plain.push(line);
      continue;
    }
    if (o.type === 'result') result = o;
    if (o.type === 'rate_limit_event') {
      limits = limitsOf(o) ?? limits;
      event = o;
    }
  }
  if (result === null) {
    try {
      const whole: unknown = JSON.parse(stdout.trim());
      if (isRecord(whole)) result = whole;
    } catch {
      // not one JSON object either
    }
  }
  return { result, limits, event, plain: plain.join('\n') };
}

// The usage a harness has reported in what it printed so far: the last result line when it printed one,
// else the sum over its messages, each message counted once with its last reading.
export function usageSoFar(stdout: string): SessionResult['usage'] {
  let result: Record<string, unknown> | null = null;
  const byId = new Map<string, Record<string, unknown>>();
  const alone: Record<string, unknown>[] = [];
  for (const line of stdout.split('\n')) {
    let o: unknown = null;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord(o)) continue;
    if (o.type === 'result') {
      result = o;
      continue;
    }
    if (o.type !== 'assistant' || !isRecord(o.message) || !isRecord(o.message.usage)) continue;
    const reading = { usage: o.message.usage };
    const id = o.message.id;
    if (typeof id === 'string' && id !== '') byId.set(id, reading);
    else alone.push(reading);
  }
  if (result !== null) return usageOf(result);
  const total = { ...NO_USAGE };
  for (const reading of [...byId.values(), ...alone]) {
    const u = usageOf(reading);
    total.in += u.in;
    total.out += u.out;
    total.cache_read += u.cache_read;
    total.cache_write += u.cache_write;
  }
  return total;
}

function interpret(code: number | null, stdout: string, stderr: string, now: number): Outcome {
  const tail = (stdout + stderr).slice(-TAIL);
  const seen = sift(stdout);
  const limits = seen.limits;
  if (seen.result === null) {
    const plain = seen.plain + stderr;
    const limited = LIMIT.test(plain);
    const limitModel = limited ? modelLimit(plain, seen.event, limits, now) : false;
    return { ok: false, text: tail, timedOut: false, limited, limitModel, resetAt: limited ? resetFrom(plain, now) : null, usage: { ...NO_USAGE }, limits, turns: null, apiMs: null };
  }
  const o = seen.result;
  const result = typeof o.result === 'string' ? o.result : null;
  const limited = o.is_error === true && (o.api_error_status === 429 || (result !== null && LIMIT.test(result)));
  const ok = code === 0 && o.is_error === false && result !== null;
  const limitModel = limited ? modelLimit(result ?? tail, seen.event, limits, now) : false;
  return {
    ok,
    text: result ?? tail,
    timedOut: false,
    limited,
    limitModel,
    resetAt: limited ? resetFrom(result ?? tail, now) : null,
    usage: usageOf(o),
    limits,
    turns: turnsOf(o),
    apiMs: apiMsOf(o),
  };
}

function kill(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function startSession(opts: { bin?: string[]; prompt: string; cwd: string; model: string; effort: string; role: Role; seat: { name: string; dir: string | null }; deadlineMs: number; graceMs?: number; read?: string[]; parentEnv?: Record<string, string | undefined>; signal?: AbortSignal; streamDir?: string }): Promise<SessionResult> {
  const start = Date.now();
  return new Promise((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let grace: ReturnType<typeof setTimeout> | undefined;
    let line = '';
    let how = 'exit';
    let stream: Stream | null = null;
    let out = '';
    let err = '';
    let child: ChildProcess | undefined;
    const onAbort = (): void => {
      how = 'aborted';
      if (child !== undefined) kill(child);
      finish({ ...failed('aborted'), usage: usageSoFar(out) });
    };
    const finish = (o: Outcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(grace);
      opts.signal?.removeEventListener('abort', onAbort);
      stream?.end(o.timedOut ? 'timeout' : how, Date.now());
      resolve({ ...o, stream: stream?.file ?? null, toolMs: stream ? stream.toolMs() : null, longestTool: stream?.longest() ?? null, wallMs: Date.now() - start });
    };
    const failed = (text: string): Outcome => ({ ok: false, text, timedOut: false, limited: false, limitModel: false, resetAt: null, usage: { ...NO_USAGE }, limits: null, turns: null, apiMs: null });

    const [cmd, ...pre] = opts.bin ?? ['claude'];
    if (!cmd) {
      finish(failed('no command to run'));
      return;
    }
    const folder = opts.streamDir ?? streamDir();
    pruneStreams(folder, Date.now());
    const args = [
      ...pre,
      '-p', '--output-format', 'stream-json', '--verbose', '--model', opts.model, '--effort', opts.effort,
      '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '',
      ...toolArgs(opts.role),
      '--settings', settingsFor(opts.role, opts.seat.dir, [...(opts.read ?? []), PRINCIPLES_DIR]),
    ];

    try {
      // Auto memory would be state outside the plan, git and the board, so every session switches it off.
      const env = cleanEnv(opts.parentEnv ?? process.env, { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ...(opts.seat.dir ? { CLAUDE_CONFIG_DIR: opts.seat.dir } : {}) });
      child = spawn(cmd, args, {
        cwd: opts.cwd,
        env,
        shell: false,
        windowsHide: true,
        detached: !WIN,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      stream = openStream(folder, { role: opts.role, seat: opts.seat.name, model: opts.model, effort: opts.effort, cwd: opts.cwd, pid: child.pid ?? 0 }, Date.now());
    } catch (e) {
      finish(failed(message(e)));
      return;
    }

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    // A result line that has come, with the process still running, ends the session after the grace time.
    const startGrace = (): void => {
      if (done || grace !== undefined) return;
      grace = setTimeout(() => {
        how = 'grace';
        kill(child);
        finish(interpret(0, out, err, Date.now()));
      }, opts.graceMs ?? GRACE_MS);
    };
    child.stdout?.on('data', (d: string) => {
      out += d;
      const parts = (line + d).split('\n');
      line = parts.pop() ?? '';
      for (const p of parts) {
        stream?.line(p, Date.now());
        let o: unknown = null;
        try {
          o = JSON.parse(p);
        } catch {
          o = null;
        }
        if (isRecord(o) && o.type === 'result') startGrace();
      }
    });
    child.stderr?.on('data', (d: string) => { err += d; });
    child.stdin?.on('error', () => { /* a child that left before it read the prompt */ });
    child.stdin?.end(opts.prompt);
    child.on('error', (e) => {
      how = 'error';
      finish(failed(message(e)));
    });
    child.on('close', (code) => {
      if (line !== '') stream?.line(line, Date.now());
      finish(interpret(code, out, err, Date.now()));
    });
    timer = setTimeout(() => {
      kill(child);
      finish({ ...failed((out + err).slice(-TAIL) || 'timed out'), timedOut: true, usage: usageSoFar(out) });
    }, Math.min(opts.deadlineMs, MAX_TIMER_MS));
    opts.signal?.addEventListener('abort', onAbort);
    if (opts.signal?.aborted) onAbort();
  });
}
