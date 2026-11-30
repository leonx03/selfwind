import os from 'node:os';
import { resolve } from 'node:path';
import { addRepo, inspect, readRepos, removeRepo, writeRepos } from '../repos.ts';
import { tellDaemon } from '../signal.ts';

export const summary = 'repos | repos add [<path>...] | repos remove [<path>...]: the repos the daemon looks at';

const USAGE = 'usage: selfwind repos | selfwind repos add [<path>...] | selfwind repos remove [<path>...]';

function fail(message: string, code: number): number {
  process.stderr.write(`${message}\n`);
  return code;
}

function show(): number {
  const repos = readRepos();
  const lines = repos.map((r) => `${r.path}  ${r.branch}\n`);
  process.stdout.write(lines.length > 0 ? lines.join('') : 'no repos\n');
  return 0;
}

async function add(paths: string[]): Promise<number> {
  let list = readRepos();
  const targets = paths.length > 0 ? paths.map((p) => resolve(p)) : [process.cwd()];
  const notes: string[] = [];
  let failed = false;
  for (const given of targets) {
    const seen = inspect(given);
    if ('error' in seen) {
      fail(seen.error, 1);
      failed = true;
      continue;
    }
    const added = addRepo(list, { path: seen.root, branch: seen.branch });
    if ('error' in added) {
      fail(added.error, 1);
      failed = true;
      continue;
    }
    list = added.repos;
    notes.push(`added ${seen.root}: ships to ${seen.branch}`);
  }
  if (notes.length > 0) writeRepos(list);
  for (const note of notes) process.stdout.write(`${note}\n`);
  if (notes.length > 0) {
    const told = await tellDaemon(os.homedir());
    process.stdout.write(told ? 'the daemon looks at it now\n' : 'no daemon runs: start one with selfwind daemon\n');
  }
  return failed ? 1 : 0;
}

function remove(paths: string[]): number {
  let list = readRepos();
  let targets: string[];
  if (paths.length > 0) {
    targets = paths.map((p) => resolve(p));
  } else {
    const here = inspect(process.cwd());
    targets = ['error' in here ? process.cwd() : here.root];
  }
  const notes: string[] = [];
  let failed = false;
  for (const path of targets) {
    const removed = removeRepo(list, path);
    if ('error' in removed) {
      fail(removed.error, 1);
      failed = true;
      continue;
    }
    list = removed.repos;
    notes.push(`removed ${path}`);
  }
  if (notes.length > 0) writeRepos(list);
  for (const note of notes) process.stdout.write(`${note}\n`);
  return failed ? 1 : 0;
}

async function guard(body: () => number | Promise<number>): Promise<number> {
  try {
    return await body();
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err), 1);
  }
}

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) return guard(show);
  const [form, ...paths] = args;
  if (form !== 'add' && form !== 'remove') return fail(USAGE, 2);
  if (paths.some((p) => p.startsWith('--'))) return fail(USAGE, 2);
  return guard(() => (form === 'add' ? add(paths) : remove(paths)));
}
