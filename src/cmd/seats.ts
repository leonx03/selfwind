import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startSession } from '../adapters/claude-code.ts';
import { ledgerFile, read } from '../ledger.ts';
import { keepReading, lastReading, readingText } from '../readings.ts';
import { loadSeats, seatFile, seatUse, WINDOW_MS } from '../seats.ts';
import type { Seat } from '../seats.ts';

export const summary = 'seats [--fresh]: list seats and how full their logins are, or `seats add <name>` to add one';

const USAGE = 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>';
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const ASK = 'Reply with the single word ok.';
const ASK_MS = 60000;

function fail(lines: string[], code: number): number {
  for (const line of lines) process.stderr.write(`${line}\n`);
  return code;
}

function loadFile(file: string): { seats: Seat[]; errors: string[] } {
  return loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
}

function list(): number {
  const { seats, errors } = loadFile(seatFile());
  if (errors.length > 0) return fail(errors, 1);
  const now = Date.now();
  const uses = seatUse(seats, read(ledgerFile(process.cwd())), now, WINDOW_MS);
  const lines = uses.map((u) => {
    const state = u.limitedUntil === null ? 'free' : `limited until ${new Date(u.limitedUntil).toISOString()}`;
    const kept = lastReading(u.seat.name);
    // The reading of the newest session line of the seat in this repo's ledger, unless the reading kept in the home is newer.
    const reading = u.reading !== null && (kept === null || u.reading.at > kept.at) ? { seat: u.seat.name, ...u.reading } : kept;
    const use = reading === null ? `${u.tokens} tokens in window` : readingText(reading, now);
    return `${u.seat.name}  ${use}  ${state}`;
  });
  process.stdout.write(lines.length > 0 ? `${lines.join('\n')}\n` : '');
  return 0;
}

// Asks the login of each seat how full it is, with one short session per seat, keeps what it says, then lists.
async function fresh(bin: string[] | undefined): Promise<number> {
  const { seats, errors } = loadFile(seatFile());
  if (errors.length > 0) return fail(errors, 1);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'selfwind-ask-'));
  let missed = false;
  try {
    for (const seat of seats) {
      const r = await startSession({
        bin, prompt: ASK, cwd: dir, model: 'haiku', effort: 'low', role: 'reviewer',
        seat: { name: seat.name, dir: seat.dir }, deadlineMs: ASK_MS,
      });
      const limits = r.limits ?? null;
      if (limits !== null && keepReading({ seat: seat.name, at: Date.now(), five_hour: limits.five_hour, seven_day: limits.seven_day })) continue;
      missed = true;
      const why = limits !== null ? 'the reading could not be kept' : r.ok ? 'the harness sent no limit event' : 'the session failed';
      process.stderr.write(`${seat.name}: no reading, ${why}\n`);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // an empty temp directory that stays is harmless
    }
  }
  const listed = list();
  return listed !== 0 ? listed : missed ? 1 : 0;
}

function add(name: string | undefined): number {
  if (name === undefined || !NAME_RE.test(name)) return fail([USAGE], 2);
  const file = seatFile();
  const { seats, errors } = loadFile(file);
  if (errors.length > 0) return fail(errors, 1);
  if (seats.some((s) => s.name === name)) return fail([`seat ${name} already exists`], 1);

  const dir = path.join(os.homedir(), '.selfwind', 'seats', name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const next: Seat[] = [...seats, { name, harness: 'claude-code', dir }];
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(tmp, file);

  const login = process.platform === 'win32'
    ? `$env:CLAUDE_CONFIG_DIR = '${dir}'; claude auth login`
    : `CLAUDE_CONFIG_DIR='${dir}' claude auth login`;
  process.stdout.write([
    `seat ${name} added at ${dir}`,
    'Log in there once, with this command:',
    `  ${login}`,
    "Check your own plan's terms before you run several seats.",
    '',
  ].join('\n'));
  return 0;
}

// The command a test puts in place of the harness: a JSON array of strings, or null when it is not one.
function binOf(text: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every((x) => typeof x === 'string')) return null;
  return parsed as string[];
}

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) return list();
  if (args[0] === 'add' && args.length <= 2) return add(args[1]);
  if (args[0] === '--fresh' && args.length === 1) return fresh(undefined);
  if (args[0] === '--fresh' && args.length === 3 && args[1] === '--bin') {
    const bin = binOf(args[2]);
    if (bin === null) return fail(['--bin must be a JSON array of strings', USAGE], 2);
    return fresh(bin);
  }
  return fail([USAGE], 2);
}
