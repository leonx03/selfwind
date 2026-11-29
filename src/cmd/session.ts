import { existsSync, readFileSync } from 'node:fs';
import { startSession } from '../adapters/claude-code.ts';
import type { Role } from '../adapters/claude-code.ts';
import { append, ledgerFile, read } from '../ledger.ts';
import { loadSeats, pickSeat, seatFile, WINDOW_MS } from '../seats.ts';

export const summary = 'session: run one session on a picked seat and log it (--role, --prompt)';

const USAGE = 'usage: selfwind session --role <lead|builder|reviewer> --prompt <text> [--model <m>] [--effort <e>] [--deadline <ms>] [--bin <json array>]';
const FLAGS = ['--role', '--prompt', '--model', '--effort', '--deadline', '--bin'];
const ROLES: readonly string[] = ['lead', 'builder', 'reviewer'];
const EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_RE = /^[A-Za-z0-9._[\]-]+$/;
const DEFAULT_DEADLINE = 600000;
const MAX_DEADLINE = 2147483647;
const HOUR_MS = 60 * 60 * 1000;

interface Opts { role: Role; prompt: string; model: string; effort: string; deadline: number; bin: string[] | undefined }

// Returns the options, or the reason the arguments are wrong.
function parse(args: string[]): Opts | string {
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    if (!FLAGS.includes(flag)) return `unknown flag ${flag}`;
    const value = args[i + 1];
    if (value === undefined) return `${flag} needs a value`;
    if (values.has(flag)) return `${flag} given twice`;
    values.set(flag, value);
  }
  const role = values.get('--role');
  if (role === undefined || !ROLES.includes(role)) return '--role must be lead, builder or reviewer';
  const prompt = values.get('--prompt');
  if (prompt === undefined || prompt.trim() === '') return '--prompt is required';
  const model = values.get('--model') ?? 'haiku';
  if (!MODEL_RE.test(model)) return '--model is not a model name';
  const effort = values.get('--effort') ?? 'low';
  if (!EFFORTS.includes(effort)) return `--effort must be one of ${EFFORTS.join(', ')}`;
  const deadlineText = values.get('--deadline') ?? String(DEFAULT_DEADLINE);
  const deadline = Number(deadlineText);
  if (!/^\d+$/.test(deadlineText) || deadline <= 0 || deadline > MAX_DEADLINE) return '--deadline must be a whole number of milliseconds';
  let bin: string[] | undefined;
  const binText = values.get('--bin');
  if (binText !== undefined) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(binText);
    } catch {
      return '--bin must be a JSON array of strings';
    }
    if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every((x) => typeof x === 'string')) {
      return '--bin must be a JSON array of strings';
    }
    bin = parsed as string[];
  }
  return { role: role as Role, prompt, model, effort, deadline, bin };
}

function fail(lines: string[], code: number): number {
  for (const line of lines) process.stderr.write(`${line}\n`);
  return code;
}

export async function main(args: string[]): Promise<number> {
  const parsed = parse(args);
  if (typeof parsed === 'string') return fail([parsed, USAGE], 2);
  const o = parsed;

  const file = seatFile();
  const { seats, errors } = loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if (errors.length > 0) return fail(errors, 1);

  const ledger = ledgerFile(process.cwd());
  const picked = pickSeat(seats, read(ledger), Date.now(), WINDOW_MS);
  if ('waitUntil' in picked) {
    return fail([`every seat is limited until ${new Date(picked.waitUntil).toISOString()}`], 1);
  }
  const seat = picked.seat;

  const at = Date.now();
  const result = await startSession({
    bin: o.bin,
    prompt: o.prompt,
    cwd: process.cwd(),
    model: o.model,
    effort: o.effort,
    role: o.role,
    seat,
    deadlineMs: o.deadline,
  });
  const outcome = result.limited ? 'limited' : result.timedOut ? 'timeout' : result.ok ? 'ok' : 'error';
  const u = result.usage;

  const sessionLine = {
    kind: 'session' as const, at, plan: '', checkpoint: '', task: '', role: o.role, seat: seat.name,
    model: o.model, effort: o.effort, in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write,
    wall_ms: result.wallMs, outcome,
  };
  append(ledger, sessionLine);
  if (result.limited) {
    append(ledger, { kind: 'limit', at: Date.now(), seat: seat.name, until: result.resetAt ?? Date.now() + HOUR_MS });
  }

  process.stdout.write(result.text.endsWith('\n') ? result.text : `${result.text}\n`);
  process.stdout.write(
    `seat ${seat.name} · ${o.model}/${o.effort} · in ${u.in} out ${u.out} cache read ${u.cache_read} cache write ${u.cache_write} · ${result.wallMs} ms · ${outcome}\n`,
  );
  return outcome === 'ok' ? 0 : 1;
}
