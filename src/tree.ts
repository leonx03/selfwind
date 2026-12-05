import { execFile, spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MAX_BUFFER = 256 * 1024 * 1024;

export function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd,
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    env: process.env,
  });
  if (r.error || r.status !== 0) {
    const stderr = (r.stderr ?? '').trim();
    throw new Error(stderr || `git ${args[0]} failed`);
  }
  return r.stdout;
}

// The same git call as git, without blocking the event loop: it resolves with stdout and rejects with the same message.
export function gitAsync(cwd: string, args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    execFile('git', args, {
      cwd,
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
      env: process.env,
    }, (err, stdout, stderr) => {
      if (err) {
        const text = String(stderr ?? '').trim();
        fail(new Error(text || `git ${args[0]} failed`));
        return;
      }
      ok(stdout);
    });
  });
}

function succeeds(cwd: string, args: string[]): boolean {
  const r = spawnSync('git', args, { cwd, shell: false, windowsHide: true, stdio: 'ignore' });
  return r.status === 0;
}

export function branchName(planId: string): string {
  return `selfwind/${planId}`;
}

export function ensureWork(root: string, planId: string): string {
  const work = resolve(root, '.selfwind', 'work', planId);
  const branch = branchName(planId);
  git(root, ['worktree', 'prune']);
  if (existsSync(join(work, '.git'))) {
    resetWork(work);
  } else if (succeeds(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])) {
    git(root, ['worktree', 'add', work, branch]);
  } else {
    git(root, ['worktree', 'add', '-b', branch, work, 'HEAD']);
  }
  return work;
}

export function resetWork(work: string): void {
  git(work, ['reset', '--hard', 'HEAD']);
  git(work, ['clean', '-fd']);
}

export function makeScratch(root: string, planId: string, taskId: string): { dir: string; base: string } {
  const dir = resolve(root, '.selfwind', 'scratch', `${planId}-${taskId}`);
  dropScratch(root, dir);
  git(root, ['worktree', 'add', '--detach', dir, branchName(planId)]);
  const base = git(dir, ['rev-parse', 'HEAD']).trim();
  return { dir, base };
}

export function dropScratch(root: string, dir: string): void {
  try {
    git(root, ['worktree', 'remove', '--force', dir]);
  } catch {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // a directory that cannot be removed is left for the next run
    }
    try {
      git(root, ['worktree', 'prune']);
    } catch {
      // prune is best effort
    }
  }
}

// Removes the plan's worktree, and its branch when the branch checked out in the root holds it. Never throws.
export function dropWork(root: string, planId: string): void {
  const work = resolve(root, '.selfwind', 'work', planId);
  dropScratch(root, work);
  const branch = branchName(planId);
  if (!succeeds(root, ['merge-base', '--is-ancestor', branch, 'HEAD'])) return;
  try {
    git(root, ['branch', '-D', branch]);
  } catch {
    // a branch that a worktree still holds stays
  }
}

export function stage(work: string, paths: string[]): string {
  for (const p of paths) {
    if (existsSync(join(work, p))) git(work, ['add', '--', p]);
    else git(work, ['rm', '--cached', '--quiet', '--ignore-unmatch', '--', p]);
  }
  return git(work, [
    '-c', 'core.quotePath=false',
    'diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv',
    '--src-prefix=a/', '--dst-prefix=b/',
  ]);
}

export function commit(work: string, message: string): string {
  git(work, ['commit', '--allow-empty', '-m', message]);
  return git(work, ['rev-parse', 'HEAD']).trim();
}

export type MainMerge = { state: 'current' } | { state: 'merged'; commit: string } | { state: 'conflict'; files: string[] };

function runGit(cwd: string, args: string[]): { code: number; stdout: string; stderr: string } {
  const r = spawnSync('git', args, {
    cwd,
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    env: process.env,
  });
  return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

// Merges the newest main into the plan's worktree. A conflict is aborted unless keep is set.
export function mergeMain(root: string, planId: string, opts: { keep?: boolean } = {}): MainMerge {
  const work = resolve(root, '.selfwind', 'work', planId);
  const main = git(root, ['rev-parse', 'HEAD']).trim();
  if (succeeds(work, ['merge-base', '--is-ancestor', main, 'HEAD'])) return { state: 'current' };
  const merge = runGit(work, ['merge', '--no-ff', '-m', `selfwind: ${planId} merge main`, main]);
  if (merge.code === 0) return { state: 'merged', commit: git(work, ['rev-parse', 'HEAD']).trim() };
  const output = `${merge.stdout}${merge.stderr}`.trim();
  const names = runGit(work, ['diff', '--name-only', '--diff-filter=U', '-z']).stdout;
  const files = names.split('\0').filter((f) => f !== '').sort();
  if (files.length === 0) {
    runGit(work, ['merge', '--abort']);
    throw new Error(output || 'git merge failed');
  }
  if (!opts.keep) runGit(work, ['merge', '--abort']);
  return { state: 'conflict', files };
}

// Puts every file changed between base and HEAD that keep does not name back to its content at base, and stages it.
export function restoreUnowned(work: string, base: string, keep: string[]): void {
  const changed = git(work, ['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '-z', base, 'HEAD'])
    .split('\0').filter((name) => name !== '');
  for (const path of changed) {
    if (keep.includes(path)) continue;
    if (succeeds(work, ['cat-file', '-e', `${base}:${path}`])) git(work, ['checkout', base, '--', path]);
    else git(work, ['rm', '-q', '--', path]);
  }
}
