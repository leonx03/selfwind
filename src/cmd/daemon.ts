import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { attachRepo, checkRepo } from '../attach.ts';
import { startDaemon } from '../daemon.ts';
import type { Daemon, QueueRun, Target } from '../daemon.ts';
import { claim, endpointName, knock } from '../endpoint.ts';
import type { Held } from '../endpoint.ts';
import { boardData, boardHtml, pageHtml } from '../board.ts';
import { boardLanguage, languageMark, languageRoute } from '../boardwords.ts';
import { startBoard } from '../boardserver.ts';
import { boardAnswer } from '../boardanswer.ts';
import { boardReply } from '../boardreply.ts';
import { boardAttachment } from '../attachments.ts';
import { planPanel } from '../boardplan.ts';
import type { BoardServer } from '../boardserver.ts';
import { readRepos } from '../repos.ts';
import { boardIntake, intakeFile, intakesIdle, readIntakes, recoverIntakes } from '../intake.ts';
import type { IntakeAction, IntakeReply, IntakeStart } from '../intake.ts';
import { BIN } from '../self.ts';
import { git } from '../tree.ts';

export const summary = 'daemon [--once]: keep the line moving in every repo on the list';

const USAGE = 'usage: selfwind daemon [--once]';
const WIN = process.platform === 'win32';

export const BOARD_PORT = 4747;

// The command the daemon runs in a repo: this node, the entry point of this Selfwind, queue --one.
export const QUEUE_ONE: string[] = [process.execPath, BIN, 'queue', '--one'];

// <home>/.selfwind/daemon.log
export function logFile(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'daemon.log');
}

// The port of the board: SELFWIND_BOARD_PORT, or BOARD_PORT when it is unset or blank.
export function boardPort(env: NodeJS.ProcessEnv = process.env): { port: number } | { error: string } {
  const text = (env.SELFWIND_BOARD_PORT ?? '').trim();
  if (text === '') return { port: BOARD_PORT };
  if (/^\d+$/.test(text) && Number(text) <= 65535) return { port: Number(text) };
  return { error: 'SELFWIND_BOARD_PORT must be a whole number from 0 to 65535' };
}

export interface IntakeServer { handle: (action: IntakeAction, body: unknown) => Promise<IntakeReply>; stop: () => Promise<void> }

// The intake of the board: the records are settled at start, every request runs against them, and stop ends the sessions still running.
export function intakeServer(home: string, opts: { wake: () => void; log: (line: string) => void; start?: IntakeStart }): IntakeServer {
  const ctl = new AbortController();
  try {
    recoverIntakes(home);
  } catch (e) {
    opts.log(`intake records not read: ${(e as Error).message}`);
  }
  // A seat wait ends at the stop, and its timer is cleared there, so the timer does not keep the daemon alive.
  const sleep = (ms: number): Promise<void> => new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    const end = (): void => { clearTimeout(timer); done(); };
    if (ctl.signal.aborted) end();
    else ctl.signal.addEventListener('abort', end, { once: true });
  });
  const deps = { wake: opts.wake, log: opts.log, signal: ctl.signal, sleep, ...(opts.start === undefined ? {} : { start: opts.start }) };
  return {
    handle: async (action, body) => {
      try {
        readIntakes(home);
      } catch (e) {
        return { ok: false, reason: `${intakeFile(home)} does not read: ${(e as Error).message}` };
      }
      return boardIntake(home, action, body, deps);
    },
    stop: async () => {
      ctl.abort();
      await intakesIdle();
    },
  };
}

// The folders the board watches: the .selfwind folder of the home, and the plans folder of each listed repo.
export function boardDirs(home: string): string[] {
  const dirs = [join(home, '.selfwind')];
  try {
    for (const repo of readRepos(home)) dirs.push(join(repo.path, 'plans'));
  } catch {
    // The list cannot be read: the .selfwind folder alone.
  }
  return dirs;
}

// The log line for a board that cannot start.
export function notStarted(problem: { error: string } | Error, port: number): string {
  if (!(problem instanceof Error)) return `board not started: ${problem.error}`;
  if ((problem as NodeJS.ErrnoException).code === 'EADDRINUSE') return `board not started: port ${port} is taken; set SELFWIND_BOARD_PORT to another port`;
  return `board not started: ${problem.message}`;
}

// The branch that is checked out in the root of a repo, or null.
export function branchOf(path: string): string | null {
  let text: string;
  try {
    text = git(path, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim();
  } catch {
    return null;
  }
  return text === '' ? null : text;
}

// Ends a child and everything it started.
function killTree(child: ChildProcess): void {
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

// Splits a stream into lines as they come. `rest()` gives what came after the last line break.
function lineReader(onLine: (line: string) => void): { push(chunk: string): void; rest(): string } {
  let buf = '';
  return {
    push(chunk: string): void {
      buf += chunk;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        if (line !== '') onLine(line);
      }
    },
    rest(): string { return buf.replace(/\r$/, ''); },
  };
}

export function runQueue(repo: Target, signal: AbortSignal, onLine: (line: string) => void, argv: string[] = QUEUE_ONE): Promise<QueueRun> {
  return new Promise((resolve, reject) => {
    const out: string[] = [];
    const err: string[] = [];
    const outReader = lineReader((line) => { out.push(line); onLine(line); });
    const errReader = lineReader((line) => { err.push(line); });
    let child: ChildProcess;
    try {
      child = spawn(argv[0], argv.slice(1), { cwd: repo.path, shell: false, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      reject(e as Error);
      return;
    }
    const onAbort = (): void => { killTree(child); };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => { outReader.push(d); });
    child.stderr?.on('data', (d: string) => { errReader.push(d); });
    child.on('error', (e) => {
      signal.removeEventListener('abort', onAbort);
      reject(e);
    });
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      for (const [reader, list, live] of [[outReader, out, true], [errReader, err, false]] as const) {
        const tail = reader.rest();
        if (tail !== '') { list.push(tail); if (live) onLine(tail); }
      }
      resolve({ code, out, err });
    });
  });
}

// Says that another daemon runs, with its line when it gave one, and returns the exit code.
function running(who: string | null): number {
  process.stderr.write(`the daemon is already running${who ? `: ${who}` : ''}\n`);
  return 1;
}

export async function main(args: string[]): Promise<number> {
  const once = args.length === 1 && args[0] === '--once';
  if (args.length > 0 && !once) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const home = os.homedir();
  const file = logFile(home);
  const log = (line: string): void => {
    process.stdout.write(`${line}\n`);
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  };
  const path = endpointName(home, 'daemon');
  let daemon: Daemon | null = null;
  let held: Held | null = null;
  let board: BoardServer | null = null;
  let stopIntakes = async (): Promise<void> => {};
  try {
    held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });
    if (held === null) return running(await knock(path));
    log(`daemon started: pid ${process.pid}`);
    if (!once) {
      const chosen = boardPort();
      if ('error' in chosen) log(notStarted(chosen, BOARD_PORT));
      else {
        try {
          const intakes = intakeServer(home, { wake: () => { daemon?.wake(); }, log });
          stopIntakes = intakes.stop;
          board = await startBoard({ port: chosen.port, page: (token) => pageHtml(token, boardLanguage(home)), fragment: async (f) => boardHtml(await boardData(home), f) + languageMark(boardLanguage(home)), watched: () => boardDirs(home), language: async (body) => languageRoute(home, body), answer: async (body) => boardAnswer(home, body, () => { daemon?.wake(); }), intake: intakes.handle, reply: async (body) => boardReply(home, body, () => { daemon?.wake(); }), attachment: async (repo, id, name) => boardAttachment(home, repo, id, name), attach: async (action, body) => (action === 'check' ? checkRepo(home, body) : attachRepo(home, body, () => { daemon?.wake(); })), plan: async (repo, id) => planPanel(home, repo, id) });
          log(`board: ${board.url}`);
        } catch (e) {
          log(notStarted(e as Error, chosen.port));
        }
      }
    }
    daemon = startDaemon({ repos: () => readRepos(home), branchOf, runQueue, log, once });
    const stop = (): void => { daemon?.stop(); };
    for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(name, stop);
    await daemon.done;
    log('daemon stopped');
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  } finally {
    await stopIntakes();
    await board?.close();
    await held?.close();
  }
}
