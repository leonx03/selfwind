import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { safePath } from './paths.ts';

export interface Run { code: number | null; timedOut: boolean; ms: number; output: string }
export interface ProofResult { ok: boolean; step: 'test' | 'mutation' | 'mutant' | 'restore' | 'done'; detail: string; testMs: number; mutantCode: number | null }

type Opts = { cwd: string; env?: Record<string, string>; timeoutMs?: number };
type Criterion = { test: string[]; mutation: { file: string; find: string; replace: string } };

const JOURNAL = join('.selfwind', 'mutation.json');
const TMP = join('.selfwind', 'write.tmp');

function kill(child: ChildProcess, isWin: boolean): void {
  if (child.pid === undefined) return;
  if (isWin) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

export function run(argv: string[], opts: Opts): Promise<Run> {
  const start = Date.now();
  const isWin = process.platform === 'win32';
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (code: number | null, extra = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, timedOut, ms: Date.now() - start, output: (out + extra).slice(-2000) });
    };
    let child: ChildProcess;
    try {
      child = spawn(argv[0], argv.slice(1), {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        shell: false,
        windowsHide: true,
        detached: !isWin,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      finish(null, String((e as Error).message));
      return;
    }
    child.stdout?.on('data', (d: Buffer) => { out += d; });
    child.stderr?.on('data', (d: Buffer) => { out += d; });
    child.on('error', (e) => finish(null, String(e.message)));
    child.on('close', (code) => finish(code));
    timer = setTimeout(() => {
      timedOut = true;
      kill(child, isWin);
      finish(null);
    }, Math.min(opts.timeoutMs ?? 120000, 2147483647));
  });
}

// Writes the whole file or leaves it as it was: a kill mid-write cannot empty it.
function writeAtomic(cwd: string, path: string, text: string): void {
  mkdirSync(join(cwd, '.selfwind'), { recursive: true });
  const tmp = join(cwd, TMP);
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

function restore(cwd: string, path: string, text: string): boolean {
  try {
    writeAtomic(cwd, path, text);
    if (readFileSync(path, 'utf8') !== text) return false;
  } catch {
    return false;
  }
  try {
    rmSync(join(cwd, JOURNAL), { force: true });
  } catch {
    // A journal that stays is harmless: recover checks it before it writes anything.
  }
  return true;
}

export async function prove(c: Criterion, opts: Opts): Promise<ProofResult> {
  try {
    return await proveInner(c, opts);
  } catch (e) {
    return { ok: false, step: 'mutation', detail: (e as Error).message, testMs: 0, mutantCode: null };
  }
}

async function proveInner(c: Criterion, opts: Opts): Promise<ProofResult> {
  try {
    recover(opts.cwd);
  } catch (e) {
    return { ok: false, step: 'restore', detail: (e as Error).message, testMs: 0, mutantCode: null };
  }
  const mut = c.mutation as Partial<Record<'file' | 'find' | 'replace', unknown>> | null;
  if (typeof mut !== 'object' || mut === null || typeof mut.file !== 'string' || typeof mut.find !== 'string' || typeof mut.replace !== 'string'
    || !Array.isArray(c.test) || c.test.length === 0 || c.test.some((t) => typeof t !== 'string')) {
    return { ok: false, step: 'mutation', detail: 'malformed criterion', testMs: 0, mutantCode: null };
  }
  const first = await run(c.test, opts);
  const fail = (step: ProofResult['step'], detail: string, mutantCode: number | null = null): ProofResult =>
    ({ ok: false, step, detail, testMs: first.ms, mutantCode });

  if (first.code !== 0) return fail('test', first.output);

  const { file, find, replace } = c.mutation;
  const path = join(opts.cwd, file);
  if (!find || /[\r\n]/.test(find) || /[\r\n]/.test(replace)) return fail('mutation', 'find must not be empty and find and replace must be one line');
  if (!safePath(file)) return fail('mutation', `${file} is not a safe relative path`);
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    return fail('mutation', `cannot read ${file}`);
  }
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes)) return fail('mutation', `${file} is not UTF-8 text`);
  if (text.indexOf(find) === -1 || text.indexOf(find) !== text.lastIndexOf(find)) return fail('mutation', `find does not occur exactly once in ${file}`);

  let mutant: Run | undefined;
  let error: unknown;
  let applied = false;
  try {
    const changed = text.replace(find, () => replace);
    mkdirSync(join(opts.cwd, '.selfwind'), { recursive: true });
    writeFileSync(join(opts.cwd, JOURNAL), JSON.stringify({ file, original: text, changed }));
    applied = true;
    writeAtomic(opts.cwd, path, changed);
    mutant = await run(c.test, opts);
  } catch (e) {
    error = e;
  }
  if (applied && !restore(opts.cwd, path, text)) return fail('restore', `${file} does not match its original`, mutant?.code ?? null);
  if (!mutant) return fail('mutation', (error as Error).message);

  if (mutant.code === 0 && !mutant.timedOut) return fail('mutant', 'the test still passes with the change', 0);
  return { ok: true, step: 'done', detail: '', testMs: first.ms, mutantCode: mutant.code };
}

export function recover(cwd: string): string | null {
  const journal = join(cwd, JOURNAL);
  if (!existsSync(journal)) return null;
  let parsed: { file?: unknown; original?: unknown; changed?: unknown } | null = null;
  try {
    parsed = JSON.parse(readFileSync(journal, 'utf8'));
  } catch {
    parsed = null;
  }
  const file = parsed?.file;
  const original = parsed?.original;
  const changed = parsed?.changed;
  if (typeof file !== 'string' || typeof original !== 'string' || typeof changed !== 'string' || !safePath(file)) {
    rmSync(journal, { force: true });
    return null;
  }
  let current: string;
  try {
    current = readFileSync(join(cwd, file), 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw e;
    rmSync(journal, { force: true });
    return null;
  }
  if (current !== changed) {
    rmSync(journal, { force: true });
    return null;
  }
  writeAtomic(cwd, join(cwd, file), original);
  try {
    rmSync(journal, { force: true });
  } catch {
    // Harmless: the next recover finds the file no longer holds changed and ignores the journal.
  }
  return file;
}
