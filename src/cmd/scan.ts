import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanEnv } from '../env.ts';
import { scan, scanDiff } from '../scan.ts';
import type { Finding } from '../scan.ts';

export const summary = 'scan: scan git diff HEAD and untracked files for secret shapes';

function git(argv: string[], cwd: string): SpawnSyncReturns<string> {
  return spawnSync('git', argv, {
    cwd,
    env: cleanEnv(process.env),
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
}

function fail(r: SpawnSyncReturns<string>): number {
  const message = r.error ? String(r.error.message) : String(r.stderr).trim();
  process.stderr.write(`${message}\n`);
  return 2;
}

export async function main(_args: string[]): Promise<number> {
  // Run every git call from the repository root, so the diff and the untracked list cover the whole repo.
  const top = git(['rev-parse', '--show-toplevel'], process.cwd());
  if (top.error || top.status !== 0) return fail(top);
  const root = top.stdout.trim();

  const diff = git(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD'], root);
  if (diff.error || diff.status !== 0) return fail(diff);
  const findings: Finding[] = scanDiff(diff.stdout);

  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], root);
  if (untracked.error || untracked.status !== 0) return fail(untracked);
  for (const file of untracked.stdout.split('\0')) {
    if (file === '') continue;
    let text: string;
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch {
      continue;
    }
    findings.push(...scan(text, file));
  }

  if (findings.length === 0) {
    process.stdout.write('clean\n');
    return 0;
  }
  for (const f of findings) process.stdout.write(`${f.file}:${f.line} ${f.shape} ${f.hint}\n`);
  return 1;
}
