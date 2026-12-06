import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface Session {
  kind: 'session';
  at: number;
  plan: string;
  checkpoint: string;
  task: string;
  role: string;
  seat: string;
  model: string;
  effort: string;
  in: number;
  out: number;
  cache_read: number;
  cache_write: number;
  wall_ms: number;
  outcome: 'ok' | 'error' | 'timeout' | 'limited';
  turns?: number;
  api_ms?: number;
  stream?: string;
  tool_ms?: number;
  longest_tool?: { name: string; input: string; ms: number };
}

export interface Limit {
  kind: 'limit';
  at: number;
  seat: string;
  until: number;
  model?: string;
}

export interface Touch {
  kind: 'touch';
  at: number;
  plan: string;
  what: string;
}

export interface Shipped {
  kind: 'shipped';
  at: number;
  plan: string;
  started_at: number;
}

export interface ReviewFailed {
  kind: 'review';
  at: number;
  plan: string;
  checkpoint: string;
  reasons: string;
}

export interface Released {
  kind: 'released';
  at: number;
  plan: string;
}

export interface Flaky {
  kind: 'flaky';
  at: number;
  plan: string;
  where: string;
  tests: string;
}

export interface FlakyGoal {
  kind: 'flaky-goal';
  at: number;
  plan: string;
  test: string;
}

// A close of a flaky goal: the plan, the test, the time of its newest flaky run, and the commit on main that fixed it with its time in ms.
export interface FlakyClosed {
  kind: 'flaky-closed'; at: number; plan: string; test: string; newest: number; commit: string; commit_at: number;
}

// What a session said about a human touch: its verdict, the cause, the prevention, and the open goal that covers it or the goal Selfwind started.
export interface Learn {
  kind: 'learn'; at: number; plan: string; what: string; touch_at: number;
  verdict: 'needed' | 'avoidable' | 'unread';
  cause: string; prevention: string; covered: string; goal: string;
}

// One principle a session named in its reply: the time, plan and role of its session line, the name and the change it made.
export interface PrincipleUsed {
  kind: 'principle'; at: number; plan: string; role: string; name: string; change: string;
}

// One kind of miss that a failed review showed. An empty name marks a review whose sort gave no kind.
export interface Miss { kind: 'miss'; at: number; plan: string; checkpoint: string; review_at: number; name: string; what: string; principle: string }
// One kind that was due, with what became of it: its verdict and the plan of the goal it started, or empty.
export interface Candidate { kind: 'candidate'; at: number; name: string; what: string; plans: string; verdict: string; reason: string; goal: string }
// One principle that got a removal goal, with the plan id of that goal.
export interface Unused { kind: 'unused'; at: number; name: string; goal: string }

// The route a plan takes after its check. A plan built before the route change has no route line and runs as normal.
export interface RouteLine { kind: 'route'; at: number; plan: string; route: 'short' | 'normal' | 'short to normal'; tasks: number }

// One step outside the sessions: its plan, its checkpoint (empty for the suite and the merge of a ship), its start time and wall clock, and its outcome.
export interface Step { kind: 'step'; at: number; plan: string; checkpoint: string; step: 'prove' | 'use' | 'suite' | 'merge' | 'heal'; wall_ms: number; outcome: 'ok' | 'failed' | 'timeout' }

// One regrade of a checkpoint passed on the short route: the pair that passed it, the pair that graded it again, the verdict and the reasons.
export interface Regrade { kind: 'regrade'; at: number; plan: string; checkpoint: string; passed_by: string; graded_by: string; verdict: 'pass' | 'fail'; reasons: string }

// The short route stopped: more than 2 of the last regrade lines failed. `failed` and `of` are the failed lines and the lines in that window.
export interface ShortStop { kind: 'short-stop'; at: number; failed: number; of: number }

export type Entry = Session | Limit | Touch | Shipped | ReviewFailed | Released | Flaky | FlakyGoal | FlakyClosed | Learn | PrincipleUsed | Miss | Candidate | Unused | RouteLine | Step | Regrade | ShortStop;

// The regrade lines the tally looks back over.
export const REGRADE_WINDOW = 10;

// The first moment a human touch is learned. The touches before it were read by hand.
export const LEARN_FROM = Date.UTC(2026, 11, 5);
const LEARN_VERDICTS: readonly string[] = ['needed', 'avoidable', 'unread'];

type Field = 'str' | 'num' | 'outcome';

const OUTCOMES: readonly string[] = ['ok', 'error', 'timeout', 'limited'];
const STEPS: readonly string[] = ['prove', 'use', 'suite', 'merge', 'heal'];
const STEP_OUTCOMES: readonly string[] = ['ok', 'failed', 'timeout'];

const SCHEMA: Record<Entry['kind'], Record<string, Field>> = {
  session: {
    at: 'num', plan: 'str', checkpoint: 'str', task: 'str', role: 'str', seat: 'str',
    model: 'str', effort: 'str', in: 'num', out: 'num', cache_read: 'num',
    cache_write: 'num', wall_ms: 'num', outcome: 'outcome',
  },
  limit: { at: 'num', seat: 'str', until: 'num' },
  touch: { at: 'num', plan: 'str', what: 'str' },
  shipped: { at: 'num', plan: 'str', started_at: 'num' },
  review: { at: 'num', plan: 'str', checkpoint: 'str', reasons: 'str' },
  released: { at: 'num', plan: 'str' },
  flaky: { at: 'num', plan: 'str', where: 'str', tests: 'str' },
  'flaky-goal': { at: 'num', plan: 'str', test: 'str' },
  'flaky-closed': { at: 'num', plan: 'str', test: 'str', newest: 'num', commit: 'str', commit_at: 'num' },
  principle: { at: 'num', plan: 'str', role: 'str', name: 'str', change: 'str' },
  learn: {
    at: 'num', plan: 'str', what: 'str', touch_at: 'num', verdict: 'str',
    cause: 'str', prevention: 'str', covered: 'str', goal: 'str',
  },
  miss: { at: 'num', plan: 'str', checkpoint: 'str', review_at: 'num', name: 'str', what: 'str', principle: 'str' },
  candidate: { at: 'num', name: 'str', what: 'str', plans: 'str', verdict: 'str', reason: 'str', goal: 'str' },
  unused: { at: 'num', name: 'str', goal: 'str' },
  route: { at: 'num', plan: 'str', route: 'str', tasks: 'num' },
  step: { at: 'num', plan: 'str', checkpoint: 'str', step: 'str', wall_ms: 'num', outcome: 'str' },
  regrade: { at: 'num', plan: 'str', checkpoint: 'str', passed_by: 'str', graded_by: 'str', verdict: 'str', reasons: 'str' },
  'short-stop': { at: 'num', failed: 'num', of: 'num' },
};

const ROUTES: readonly string[] = ['short', 'normal', 'short to normal'];

// True when a value is a longest tool call: a non-empty string name, a string input and a duration of 0 or more.
function longestToolHolds(v: unknown): v is { name: string; input: string; ms: number } {
  if (typeof v !== 'object' || v === null) return false;
  const lt = v as Record<string, unknown>;
  return typeof lt.name === 'string' && lt.name !== '' && typeof lt.input === 'string' && typeof lt.ms === 'number' && Number.isFinite(lt.ms) && lt.ms >= 0;
}

// The time fields of a session line, and where its stream file is. Each field that does not hold its type is left out.
export function modelTime(r: {
  apiMs?: number | null; stream?: string | null; toolMs?: number | null;
  longestTool?: { name: string; input: string; ms: number } | null;
}): Pick<Session, 'api_ms' | 'stream' | 'tool_ms' | 'longest_tool'> {
  const out: Pick<Session, 'api_ms' | 'stream' | 'tool_ms' | 'longest_tool'> = {};
  const n = r.apiMs;
  if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out.api_ms = n;
  if (typeof r.stream === 'string' && r.stream !== '') out.stream = r.stream;
  const t = r.toolMs;
  if (typeof t === 'number' && Number.isFinite(t) && t >= 0) out.tool_ms = t;
  if (longestToolHolds(r.longestTool)) out.longest_tool = { name: r.longestTool.name, input: r.longestTool.input, ms: r.longestTool.ms };
  return out;
}

// The outcome of a step that ran a command: timeout when it timed out, ok for exit code 0, else failed.
export function stepOutcome(r: { code: number | null; timedOut: boolean }): Step['outcome'] {
  if (r.timedOut) return 'timeout';
  return r.code === 0 ? 'ok' : 'failed';
}

// The outcome of a prove step: ok when the proof passed, timeout when its run timed out, else failed.
export function proveOutcome(passed: boolean, r: { timedOut: boolean }): Step['outcome'] {
  if (passed) return 'ok';
  return r.timedOut ? 'timeout' : 'failed';
}

export function ledgerFile(root: string): string {
  return join(root, '.selfwind', 'ledger.jsonl');
}

// True when every field of the schema holds its type.
function fieldsHold(rec: Record<string, unknown>, fields: Record<string, Field>): boolean {
  for (const name of Object.keys(fields)) {
    const want = fields[name];
    const got = rec[name];
    if (want === 'num') {
      if (typeof got !== 'number' || !Number.isFinite(got) || got < 0) return false;
    } else if (want === 'outcome') {
      if (typeof got !== 'string' || !OUTCOMES.includes(got)) return false;
    } else if (typeof got !== 'string') {
      return false;
    }
  }
  return true;
}

export function valid(value: unknown): value is Entry {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  const kind = rec.kind;
  if (kind === 'learn') return fieldsHold(rec, SCHEMA.learn) && typeof rec.verdict === 'string' && LEARN_VERDICTS.includes(rec.verdict);
  if (kind === 'route') return fieldsHold(rec, SCHEMA.route) && typeof rec.route === 'string' && ROUTES.includes(rec.route);
  if (kind === 'step') return fieldsHold(rec, SCHEMA.step) && STEPS.includes(rec.step as string) && STEP_OUTCOMES.includes(rec.outcome as string);
  if (kind === 'regrade') return fieldsHold(rec, SCHEMA.regrade) && (rec.verdict === 'pass' || rec.verdict === 'fail');
  if (kind === 'short-stop') return fieldsHold(rec, SCHEMA['short-stop']);
  if (kind === 'flaky-closed') return fieldsHold(rec, SCHEMA['flaky-closed']);
  if (kind !== 'session' && kind !== 'limit' && kind !== 'touch' && kind !== 'shipped' && kind !== 'review' && kind !== 'flaky' && kind !== 'flaky-goal' && kind !== 'principle' && kind !== 'miss' && kind !== 'candidate' && kind !== 'unused' && kind !== 'released') return false;
  if (!fieldsHold(rec, SCHEMA[kind])) return false;
  // A session line may hold the turns the harness counted. When it does, they are a number of 0 or more.
  const turns = rec.turns;
  if (kind === 'session' && turns !== undefined && (typeof turns !== 'number' || !Number.isFinite(turns) || turns < 0)) return false;
  // A session line may hold the model time the harness reported. When it does, it is a number of 0 or more.
  const apiMs = rec.api_ms;
  if (kind === 'session' && apiMs !== undefined && (typeof apiMs !== 'number' || !Number.isFinite(apiMs) || apiMs < 0)) return false;
  // A session line may name its stream file and hold its tool time and longest tool call. When it does, each holds its type.
  if (kind === 'session') {
    const stream = rec.stream;
    if (stream !== undefined && (typeof stream !== 'string' || stream === '')) return false;
    const toolMs = rec.tool_ms;
    if (toolMs !== undefined && (typeof toolMs !== 'number' || !Number.isFinite(toolMs) || toolMs < 0)) return false;
    if (rec.longest_tool !== undefined && !longestToolHolds(rec.longest_tool)) return false;
  }
  // A limit line may name the model that hit its limit. When it does, the name is a non-empty string; without one the limit is the seat's.
  const model = rec.model;
  if (kind === 'limit' && model !== undefined && (typeof model !== 'string' || model === '')) return false;
  return true;
}

// A killed run can leave a last line without its newline. Such a file needs
// a leading newline before the next entry, so the new line never joins it.
function endsWithoutNewline(file: string): boolean {
  if (!existsSync(file)) return false;
  const size = statSync(file).size;
  if (size === 0) return false;
  const fd = openSync(file, 'r');
  try {
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    return last[0] !== 0x0a;
  } finally {
    closeSync(fd);
  }
}

export function append(file: string, entry: Entry): void {
  if (!valid(entry)) throw new Error('ledger: entry is not valid');
  mkdirSync(dirname(file), { recursive: true });
  const lead = endsWithoutNewline(file) ? '\n' : '';
  appendFileSync(file, lead + JSON.stringify(entry) + '\n');
}

export function read(file: string): Entry[] {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, 'utf8');
  const entries: Entry[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let parsed: unknown;
    try { parsed = JSON.parse(line); } catch { continue; }
    if (valid(parsed)) entries.push(parsed);
  }
  return entries;
}

// The regrade counts of the ledger: every pass and fail, the failures among the last REGRADE_WINDOW regrade lines, and whether a short-stop line stands.
export function regradeTally(entries: Entry[]): { passed: number; failed: number; recent: number; recentFailed: number; stopped: boolean } {
  const regrades = entries.filter((e): e is Regrade => e.kind === 'regrade');
  const recentLines = regrades.slice(-REGRADE_WINDOW);
  const failed = regrades.filter((e) => e.verdict === 'fail').length;
  return {
    passed: regrades.length - failed,
    failed,
    recent: recentLines.length,
    recentFailed: recentLines.filter((e) => e.verdict === 'fail').length,
    stopped: entries.some((e) => e.kind === 'short-stop'),
  };
}

// The newest learn line of a touch: the one with the touch's plan, what and time. Null when the touch is not learned.
export function learnOf(entries: Entry[], touch: Touch): Learn | null {
  let found: Learn | null = null;
  for (const e of entries) {
    if (e.kind === 'learn' && e.plan === touch.plan && e.what === touch.what && e.touch_at === touch.at) found = e;
  }
  return found;
}

// True when the newest line of the plan among `shipped` and `released` is a `released` line.
export function released(entries: Entry[], plan: string): boolean {
  let last = '';
  for (const e of entries) {
    if ((e.kind === 'shipped' || e.kind === 'released') && e.plan === plan) last = e.kind;
  }
  return last === 'released';
}

export function summary(entries: Entry[], plan: string): {
  tokens: number; in: number; out: number; cache_read: number; cache_write: number;
  wall_ms: number; touches: number; sessions: number;
} {
  const s = { tokens: 0, in: 0, out: 0, cache_read: 0, cache_write: 0, wall_ms: 0, touches: 0, sessions: 0 };
  for (const e of entries) {
    if (e.kind === 'session' && e.plan === plan) {
      s.in += e.in;
      s.out += e.out;
      s.cache_read += e.cache_read;
      s.cache_write += e.cache_write;
      s.wall_ms += e.wall_ms;
      s.sessions += 1;
    } else if (e.kind === 'touch' && e.plan === plan) {
      s.touches += 1;
    }
  }
  s.tokens = s.in + s.out + s.cache_read + s.cache_write;
  return s;
}
