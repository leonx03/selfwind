import { spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, rmSync, statSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { dirname, join } from 'node:path';
import { safePath } from './paths.ts';

export interface PromoteOpts { from: string; to: string; base: string; owns: string[]; protectedPaths?: string[]; maxBytes?: number }
export interface PromoteResult { promoted: string[]; dropped: string[]; refused: { file: string; reason: string }[] }

const DEFAULT_PROTECTED = ['.git/', '.selfwind/', '.claude/'];
const DEFAULT_MAX_BYTES = 1024 * 1024;

function git(from: string, args: string[]): string[] {
  const r = spawnSync('git', ['-C', from, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(String(r.stderr || r.stdout).trim() || `git ${args[0]} failed`);
  return r.stdout.split('\0').filter((s) => s !== '');
}

// The only lstat: a symlink or a junction is never followed, neither for the file nor for a directory above it.
function entry(from: string, rel: string): Stats | null {
  try {
    return lstatSync(join(from, rel), { throwIfNoEntry: false }) ?? null;
  } catch (e) {
    // Only "not there" means deleted. Any other error means the file cannot be checked.
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw e;
  }
}

function isProtected(rel: string, prefixes: string[]): boolean {
  const low = rel.toLowerCase();
  return prefixes.some((p) => low.startsWith(p.toLowerCase()));
}

// Why an existing owned file cannot leave `from`, or null when it can.
function refuseReason(from: string, rel: string, st: Stats, maxBytes: number): string | null {
  const parts = rel.split('/');
  for (let i = 1; i < parts.length; i++) {
    const dir = entry(from, parts.slice(0, i).join('/'));
    if (!dir?.isDirectory()) return 'a directory above it is not a real directory';
  }
  if (!st.isFile()) return 'not a regular file';
  if (st.size > maxBytes) return `over ${maxBytes} bytes`;
  return null;
}

export function promote(opts: PromoteOpts): PromoteResult {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const protectedPaths = opts.protectedPaths ?? DEFAULT_PROTECTED;
  const owned = new Set(opts.owns);
  const changed = new Set([
    ...git(opts.from, ['diff', '--name-only', '--no-renames', '-z', opts.base]),
    ...git(opts.from, ['ls-files', '--others', '--exclude-standard', '-z']),
  ]);
  const result: PromoteResult = { promoted: [], dropped: [], refused: [] };
  const copies: string[] = [];
  const deletes: string[] = [];

  // Every check runs before the first copy, so a refusal leaves `to` untouched.
  for (const rel of changed) {
    if (!safePath(rel)) { result.refused.push({ file: rel, reason: 'unsafe path' }); continue; }
    if (isProtected(rel, protectedPaths)) { result.refused.push({ file: rel, reason: 'protected path' }); continue; }
    // Exact, case-sensitive match on every platform: an allowlist matches exactly. Only the deny list above ignores case.
    if (!owned.has(rel)) { result.dropped.push(rel); continue; }
    let st: Stats | null = null;
    let why: string | null = null;
    try {
      st = entry(opts.from, rel);
      if (st) why = refuseReason(opts.from, rel, st, maxBytes);
    } catch (e) {
      result.refused.push({ file: rel, reason: `cannot be checked: ${(e as NodeJS.ErrnoException).code}` });
      continue;
    }
    if (!st) { deletes.push(rel); continue; }
    if (why) { result.refused.push({ file: rel, reason: why }); continue; }
    copies.push(rel);
  }

  for (const rel of copies) {
    mkdirSync(dirname(join(opts.to, rel)), { recursive: true });
    copyFileSync(join(opts.from, rel), join(opts.to, rel));
    result.promoted.push(rel);
  }
  for (const rel of deletes) {
    rmSync(join(opts.to, rel), { force: true });
    result.promoted.push(rel);
  }
  return result;
}
