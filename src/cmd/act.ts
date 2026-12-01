import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readActions, stepLines, actionsFile } from '../actions.ts';
import type { Action } from '../actions.ts';
import { runAction } from '../act.ts';
import type { Failed, Io } from '../act.ts';
import { errTail, failureGoal } from '../failure.ts';
import { startGoal } from './start.ts';
import { handOver, readyLine } from '../signal.ts';

export const summary = 'act <plan> <action> [--dry-run] [--no-report]: run a manual action of a plan yourself, step by step';

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const USAGE = 'usage: selfwind act <plan> <action> [--dry-run] [--no-report]';
const AGENT = 'selfwind act is started by a human, never by an agent or by Selfwind itself (charter rule 17)';
const MARKS = ['SELFWIND_FACTORY', 'CLAUDECODE'];
const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';
const CMD_FILE = /\.(cmd|bat)$/i;
const CMD_CHARS = /["%!^&|<>\r\n]/;
const CR = 0x0d;
const LF = 0x0a;
type Tail = ReturnType<typeof errTail>;

export type Start = { file: string; args: string[]; verbatim: boolean } | { error: string };

// The first mark of the factory or of a harness that is set to a non-empty text, by its name.
export function agentMark(env: Record<string, string | undefined>): string | null {
  for (const name of MARKS) {
    const value = env[name];
    if (typeof value === 'string' && value !== '') return name;
  }
  return null;
}

// One line of input without its line break, and without a carriage return just before it.
// The end of input is 0 bytes, or an EOF error as Windows throws it on a closed pipe.
export function readLine(read: (one: Uint8Array) => number): string | null {
  const one = new Uint8Array(1);
  const bytes: number[] = [];
  for (;;) {
    let n = 0;
    try {
      n = read(one);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EOF') throw err;
    }
    if (n === 0) return bytes.length === 0 ? null : Buffer.from(bytes).toString('utf8');
    if (one[0] === LF) {
      if (bytes.length > 0 && bytes[bytes.length - 1] === CR) bytes.pop();
      return Buffer.from(bytes).toString('utf8');
    }
    bytes.push(one[0]);
  }
}

// The value of a variable whose name matches without regard to case.
function variable(env: Record<string, string | undefined>, name: string): string | undefined {
  const key = Object.keys(env).find((k) => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

function parts(text: string | undefined): string[] {
  return (text ?? '').split(';').filter((p) => p !== '');
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// The first file of PATH and PATHEXT that a bare name stands for, or null.
function lookup(word: string, env: Record<string, string | undefined>): string | null {
  const endings = parts(variable(env, 'PATHEXT'));
  const list = endings.length > 0 ? endings : parts(DEFAULT_PATHEXT);
  const named = list.some((e) => word.toUpperCase().endsWith(e.toUpperCase()));
  const names = named ? [word] : list.map((e) => `${word}${e}`);
  for (const dir of parts(variable(env, 'PATH'))) {
    for (const name of names) {
      const path = join(dir, name);
      if (isFile(path)) return path;
    }
  }
  return null;
}

// A value inside double quotes for cmd.exe, with a run of backslashes at its end doubled.
function quoted(text: string): string {
  return `"${text.replace(/\\+$/, (run) => run + run)}"`;
}

// How a command starts. A .cmd or .bat file goes through the command processor.
export function startOf(command: string[], env: Record<string, string | undefined>, platform: string): Start {
  const [first, ...rest] = command;
  let file = first;
  if (platform === 'win32' && !/[\\/:]/.test(first)) file = lookup(first, env) ?? first;
  if (platform !== 'win32' || !CMD_FILE.test(file)) return { file, args: rest, verbatim: false };
  const bad = rest.findIndex((a) => CMD_CHARS.test(a));
  if (bad >= 0) {
    return { error: `argument ${bad + 1} of ${first} holds a character that cmd.exe reads as its own, and it is a .cmd file: do this step by hand` };
  }
  const line = `"${[file, ...rest].map(quoted).join(' ')}"`;
  return { file: variable(env, 'COMSPEC') || 'cmd.exe', args: ['/d', '/s', '/c', line], verbatim: true };
}

const hashOf = (action: Action): string => createHash('sha256').update(JSON.stringify(action)).digest('hex');

// The step kept by a failed run, when the file reads as such a record for this action. Otherwise null.
function keptStep(path: string, action: Action): number | null {
  if (!existsSync(path)) return null;
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  const step = rec.step;
  if (typeof step !== 'number' || !Number.isInteger(step) || step < 1 || step > action.steps.length) return null;
  if (typeof rec.of !== 'string' || rec.of !== hashOf(action)) return null;
  return step;
}

// Starts a command. Its standard input and output are those of selfwind act. With a tail, its standard error is a pipe:
// every chunk goes on to the standard error of selfwind act at once, and into the tail. Gives the exit code, 1 for a
// signal, or null when the command did not start (the first of the error and the close decides).
function runCommand(start: { file: string; args: string[]; verbatim: boolean }, root: string, tail: Tail | null): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (code: number | null): void => {
      if (settled) return;
      settled = true;
      resolve(code);
    };
    const child = spawn(start.file, start.args, {
      cwd: root,
      env: process.env as NodeJS.ProcessEnv,
      stdio: tail === null ? 'inherit' : ['inherit', 'inherit', 'pipe'],
      windowsVerbatimArguments: start.verbatim,
      windowsHide: true,
    });
    child.on('error', () => done(null));
    if (tail !== null && child.stderr !== null) {
      child.stderr.on('data', (chunk: Buffer) => {
        process.stderr.write(chunk);
        tail.add(chunk);
      });
    }
    child.on('close', (code) => done(code ?? 1));
  });
}

function refuse(message: string, code: number): number {
  process.stderr.write(`${message}\n`);
  return code;
}

// Runs one manual action of a plan in the directory it is started in. Only a human starts it.
export async function main(args: string[]): Promise<number> {
  if (agentMark(process.env) !== null) return refuse(AGENT, 1);

  const flags = args.filter((a) => a === '--dry-run');
  const offs = args.filter((a) => a === '--no-report');
  const rest = args.filter((a) => a !== '--dry-run' && a !== '--no-report');
  if (flags.length > 1 || offs.length > 1 || rest.length !== 2) return refuse(USAGE, 2);
  const [planArg, actionId] = rest;
  const path = planArg.replace(/\\/g, '/');
  const planId = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
  if (!ID.test(planId) || !ID.test(actionId)) return refuse(USAGE, 2);

  const root = process.cwd();
  const rel = actionsFile(planId);
  if (!existsSync(join(root, rel))) return refuse(`no actions for ${planId}: ${rel} is not there`, 1);
  let actions: Action[];
  try {
    actions = readActions(root, planId);
  } catch (err) {
    return refuse((err as Error).message, 1);
  }
  const action = actions.find((a) => a.id === actionId);
  if (action === undefined) {
    return refuse(`unknown action ${actionId}: ${rel} has ${actions.map((a) => a.id).join(', ')}`, 1);
  }

  if (flags.length === 1) {
    for (const line of stepLines(action)) process.stdout.write(`${line}\n`);
    return 0;
  }

  const keep = join(root, '.selfwind', 'act', planId, `${action.id}.json`);
  const say = (line: string): void => { process.stdout.write(`${line}\n`); };
  // With a report, the standard error of each command is kept; a failed run step is remembered with the text of its tail.
  const report = offs.length === 0;
  let tail: Tail | null = null;
  const seen: { failed: (Failed & { stderr: string }) | null } = { failed: null };
  const io: Io = {
    say,
    ask: () => readLine((one) => readSync(0, one, 0, 1, null)),
    run: async (command) => {
      const start = startOf(command, process.env, process.platform);
      if ('error' in start) {
        say(start.error);
        return null;
      }
      tail = report ? errTail() : null;
      return runCommand(start, root, tail);
    },
    ...(report ? {
      failed: (f: Failed) => {
        seen.failed = { ...f, stderr: tail === null ? '' : tail.text() };
      },
    } : {}),
  };

  const outcome = await runAction(action, io, keptStep(keep, action) ?? 1);
  if (outcome.ok) {
    rmSync(keep, { force: true });
    return 0;
  }
  mkdirSync(dirname(keep), { recursive: true });
  writeFileSync(keep, `${JSON.stringify({ step: outcome.failedAt, of: hashOf(action) })}\n`);
  const f = seen.failed;
  if (f !== null) {
    try {
      const goal = failureGoal({ plan: planId, action, step: f.step, code: f.code, stderr: f.stderr, asked: f.asked });
      const { plan } = await startGoal({ root, goal, log: say });
      say(readyLine(plan, await handOver(root)));
    } catch (err) {
      return refuse((err as Error).message, 1);
    }
  }
  return 1;
}
