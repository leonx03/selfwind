import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDaemon } from '../daemon.ts';
import type { Daemon, QueueRun, Target } from '../daemon.ts';
import { claim, endpointName, knock } from '../endpoint.ts';
import type { Held } from '../endpoint.ts';
import { readRepos } from '../repos.ts';
import { git } from '../tree.ts';

export const summary = 'daemon [--once]: keep the line moving in every repo on the list';

const USAGE = 'usage: selfwind daemon [--once]';
const WIN = process.platform === 'win32';
const SELFWIND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// The command the daemon runs in a repo: this node, the bin of this checkout, queue --one.
export const QUEUE_ONE: string[] = [process.execPath, join(SELFWIND, 'bin', 'selfwind.ts'), 'queue', '--one'];

// <home>/.selfwind/daemon.log
export function logFile(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'daemon.log');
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
  try {
    held = await claim(path, { info: () => `pid ${process.pid}`, onKnock: () => { daemon?.wake(); } });
    if (held === null) return running(await knock(path));
    log(`daemon started: pid ${process.pid}`);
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
    await held?.close();
  }
}
