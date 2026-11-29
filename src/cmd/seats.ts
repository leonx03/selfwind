import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ledgerFile, read } from '../ledger.ts';
import { loadSeats, seatFile, seatUse, WINDOW_MS } from '../seats.ts';
import type { Seat } from '../seats.ts';

export const summary = 'seats: list seats and their use in the window, or `seats add <name>` to add one';

const USAGE = 'usage: selfwind seats | selfwind seats add <name>';
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;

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
  const uses = seatUse(seats, read(ledgerFile(process.cwd())), Date.now(), WINDOW_MS);
  const lines = uses.map((u) => {
    const state = u.limitedUntil === null ? 'free' : `limited until ${new Date(u.limitedUntil).toISOString()}`;
    return `${u.seat.name}  ${u.tokens} tokens in window  ${state}`;
  });
  process.stdout.write(lines.length > 0 ? `${lines.join('\n')}\n` : '');
  return 0;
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

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) return list();
  if (args[0] === 'add' && args.length <= 2) return add(args[1]);
  return fail([USAGE], 2);
}
