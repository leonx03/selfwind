import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';

export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export function streamDir(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'streams');
}

export interface StreamStart { role: string; seat: string; model: string; effort: string; cwd: string; pid: number }
export interface ToolCall { name: string; input: string; ms: number }
export interface Stream {
  file: string | null;
  line(text: string, at: number): void;
  end(how: string, at: number): void;
  toolMs(): number;
  longest(): ToolCall | null;
}

export function inputOf(name: string, input: unknown): string {
  const obj = isObj(input) ? input : {};
  let raw: string | undefined;
  if (name === 'Bash' && typeof obj.command === 'string') raw = obj.command;
  else if (name !== 'Bash') {
    for (const key of ['file_path', 'pattern', 'path', 'url']) {
      const v = obj[key];
      if (typeof v === 'string') { raw = v; break; }
    }
  }
  if (raw === undefined) raw = JSON.stringify(input) ?? '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function pruneStreams(dir: string, now: number, keepMs: number = KEEP_MS): void {
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.jsonl')) continue;
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < now - keepMs) unlinkSync(file);
      } catch { /* a file that cannot be removed is kept */ }
    }
  } catch { /* a missing folder has nothing to prune */ }
}

export function pidAlive(pid: number): boolean {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export interface Live { file: string; start: StreamStart; since: number; tool: { name: string; input: string; since: number } | null }

export function liveLine(live: Live, now: number, where: string): string {
  const s = live.start;
  const tool = live.tool === null ? 'no tool call' : `${live.tool.name} ${live.tool.input} for ${dur(now - live.tool.since)}`;
  return `${s.role} ${s.model}/${s.effort} seat ${s.seat} · ${where} · ${dur(now - live.since)} · ${tool}`;
}

export function liveSessions(dir: string, alive: (pid: number) => boolean = pidAlive): Live[] {
  if (!existsSync(dir)) return [];
  const out: Live[] = [];
  let names: string[];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.jsonl')); } catch { return []; }
  for (const name of names) {
    const file = join(dir, name);
    let records: unknown[];
    try {
      records = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '').flatMap((l) => {
        try { return [JSON.parse(l) as unknown]; } catch { return []; }
      });
    } catch { continue; }
    const first = records[0];
    if (!isObj(first) || typeof first.at !== 'number' || !isObj(first.start)) continue;
    const start = first.start as unknown as StreamStart;
    if (typeof start.pid !== 'number') continue;
    const ended = records.some((r) => isObj(r) && r.end !== undefined);
    if (ended) continue;
    if (!alive(start.pid)) continue;
    const t = tracker();
    for (const r of records) {
      if (isObj(r) && typeof r.line === 'string' && typeof r.at === 'number') {
        for (const op of opsOf(r.line)) t.apply(op, r.at);
      }
    }
    const last = [...t.open.values()].pop();
    out.push({ file, start, since: first.at, tool: last ? { name: last.name, input: last.input, since: last.at } : null });
  }
  return out.sort((a, b) => a.since - b.since);
}

export function openStream(dir: string, start: StreamStart, at: number): Stream {
  let file: string | null = null;
  try {
    mkdirSync(dir, { recursive: true });
    made += 1;
    const candidate = join(dir, `${at}-${start.role}-${process.pid}-${made}.jsonl`);
    appendFileSync(candidate, JSON.stringify({ at, start }) + '\n');
    file = candidate;
  } catch {
    file = null;
  }
  const t = tracker();
  let ended = false;
  return {
    file,
    line(text: string, when: number): void {
      if (ended) return;
      write(file, { at: when, line: text });
      for (const op of opsOf(text)) t.apply(op, when);
    },
    end(how: string, when: number): void {
      if (ended) return;
      ended = true;
      for (const id of [...t.open.keys()]) t.shut(id, when);
      write(file, { at: when, end: how });
    },
    toolMs: () => t.toolMs(),
    longest: () => t.longest(),
  };
}

let made = 0;

type Op = { kind: 'open'; id: string; name: string; input: string } | { kind: 'close'; id: string };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function opsOf(text: string): Op[] {
  let rec: unknown;
  try { rec = JSON.parse(text); } catch { return []; }
  if (!isObj(rec) || !isObj(rec.message) || !Array.isArray(rec.message.content)) return [];
  const ops: Op[] = [];
  for (const b of rec.message.content as unknown[]) {
    if (!isObj(b)) continue;
    if (rec.type === 'assistant' && b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string') {
      ops.push({ kind: 'open', id: b.id, name: b.name, input: inputOf(b.name, b.input) });
    } else if (rec.type === 'user' && b.type === 'tool_result' && typeof b.tool_use_id === 'string') {
      ops.push({ kind: 'close', id: b.tool_use_id });
    }
  }
  return ops;
}

interface Open { name: string; input: string; at: number }

function tracker() {
  const open = new Map<string, Open>();
  const closed: ToolCall[] = [];
  let busy = 0;
  let since: number | null = null;
  function shut(id: string, at: number): void {
    const c = open.get(id); if (!c) return; open.delete(id);
    closed.push({ name: c.name, input: c.input, ms: at - c.at });
    if (open.size === 0 && since !== null) { busy += at - since; since = null; }
  }
  function apply(op: Op, at: number): void {
    if (op.kind === 'close') { shut(op.id, at); return; }
    if (open.has(op.id)) return;
    open.set(op.id, { name: op.name, input: op.input, at });
    if (open.size === 1) since = at;
  }
  function longest(): ToolCall | null {
    let best: ToolCall | null = null;
    for (const c of closed) if (best === null || c.ms > best.ms) best = c;
    return best === null ? null : { ...best };
  }
  return { open, shut, apply, toolMs: () => busy, longest };
}

function write(file: string | null, rec: object): void {
  if (file === null) return;
  try { appendFileSync(file, JSON.stringify(rec) + '\n'); } catch { /* a failed write is skipped */ }
}

function dur(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
}
