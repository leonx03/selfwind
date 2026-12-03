// The repos the daemon looks at: a list per user, each repo with the branch it ships to.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { git, gitAsync } from './tree.ts';

export interface Repo { path: string; branch: string }

const FIELDS = ['path', 'branch'];

// <home>/.selfwind/repos.json
export function reposFile(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'repos.json');
}

// Checks the text of a list. null, no file, is an empty list.
export function loadRepos(text: string | null): { repos: Repo[]; errors: string[] } {
  if (text === null) return { repos: [], errors: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { repos: [], errors: ['repo list: not valid JSON'] };
  }
  if (!Array.isArray(data)) return { repos: [], errors: ['repo list: must be a JSON array'] };

  const errors: string[] = [];
  const repos: Repo[] = [];
  data.forEach((raw: unknown, i: number) => {
    const n = i + 1;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      errors.push(`repo #${n}: must be an object`);
      return;
    }
    const o = raw as Record<string, unknown>;
    const before = errors.length;

    for (const k of Object.keys(o)) {
      if (!FIELDS.includes(k)) errors.push(`repo #${n}: unknown field ${k}`);
    }
    for (const f of FIELDS) {
      if (!(f in o)) errors.push(`repo #${n}: missing field ${f}`);
    }
    if ('path' in o) {
      if (typeof o.path !== 'string' || !isAbsolute(o.path)) errors.push(`repo #${n}: path must be an absolute path`);
    }
    if ('branch' in o && (typeof o.branch !== 'string' || !/^\S+$/.test(o.branch))) {
      errors.push(`repo #${n}: branch must be a name without spaces`);
    }
    if (errors.length === before) {
      const path = o.path as string;
      if (repos.some((r) => sameRepo(r.path, path))) errors.push(`repo #${n}: path is on the list twice`);
    }
    if (errors.length === before) repos.push({ path: o.path as string, branch: o.branch as string });
  });

  if (errors.length > 0) return { repos: [], errors };
  return { repos, errors: [] };
}

// Reads the list of a home. Throws when the file does not pass loadRepos.
export function readRepos(home: string = os.homedir()): Repo[] {
  const file = reposFile(home);
  const { repos, errors } = loadRepos(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if (errors.length > 0) throw new Error(`cannot read ${file}: ${errors.join('; ')}`);
  return repos;
}

// Writes the list of a home, whole or not at all.
export function writeRepos(repos: Repo[], home: string = os.homedir()): void {
  const file = reposFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(repos, null, 2)}\n`);
  renameSync(tmp, file);
}

// True when two paths name the same repo.
export function sameRepo(a: string, b: string, platform: string = process.platform): boolean {
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

export function addRepo(repos: Repo[], repo: Repo): { repos: Repo[] } | { error: string } {
  const found = repos.find((r) => sameRepo(r.path, repo.path));
  if (found !== undefined) return { error: `already on the list: ${found.path} ships to ${found.branch}` };
  return { repos: [...repos, repo] };
}

export function removeRepo(repos: Repo[], path: string): { repos: Repo[] } | { error: string } {
  const rest = repos.filter((r) => !sameRepo(r.path, path));
  if (rest.length === repos.length) return { error: `not on the list: ${path}` };
  return { repos: rest };
}

// The result of inspect: the root and the branch, or the error of a directory that is no repo or has no branch.
function outcome(dir: string, root: string | null, branch: string): { root: string; branch: string } | { error: string } {
  if (root === null) return { error: `not a git repository: ${dir}` };
  if (branch === '') {
    return { error: `no branch is checked out in ${root}` };
  }
  return { root, branch };
}

// What git says about a directory: the root of its work tree and the branch that is checked out there.
export function inspect(dir: string): { root: string; branch: string } | { error: string } {
  let top: string;
  try {
    top = git(dir, ['rev-parse', '--show-toplevel']).trim();
  } catch {
    return outcome(dir, null, '');
  }
  const root = resolve(top);
  let branch = '';
  try {
    branch = git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim();
  } catch {
    branch = '';
  }
  return outcome(dir, root, branch);
}

// The same as inspect, read without blocking the event loop.
export async function inspectAsync(dir: string): Promise<{ root: string; branch: string } | { error: string }> {
  let top: string;
  try {
    top = (await gitAsync(dir, ['rev-parse', '--show-toplevel'])).trim();
  } catch {
    return outcome(dir, null, '');
  }
  const root = resolve(top);
  let branch = '';
  try {
    branch = (await gitAsync(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])).trim();
  } catch {
    branch = '';
  }
  return outcome(dir, root, branch);
}
