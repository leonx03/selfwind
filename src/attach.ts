// Checks a folder for Selfwind and attaches it: the three files in one commit, then the repo list.

import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { CONFIG_FILE, loadConfig } from './config.ts';
import { addRepo, inspect, readRepos, writeRepos } from './repos.ts';
import { git } from './tree.ts';

export const ADDS = ['selfwind.config.json', '.gitignore', 'AGENTS.md'] as const;

export const AGENTS_SECTION: string = [
  '## Selfwind',
  '',
  'Selfwind builds the goals of this repo. Its plans are in `plans/`, and `selfwind.config.json` names the suite that proves each change. The folder `.selfwind/` holds its work trees and its ledger and is not committed.',
].join('\n') + '\n';

const IGNORE_LINES = ['.selfwind/', '.selfwind', '/.selfwind/', '/.selfwind'];

export function npmTest(platform: string = process.platform): string[] {
  return platform === 'win32' ? ['cmd', '/c', 'npm', 'test'] : ['npm', 'test'];
}

// Splits on white space. A word in double quotes keeps its spaces and loses the quotes. No escapes.
export function suiteWords(text: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') {
      quoted = !quoted;
      word ??= '';
      continue;
    }
    if (!quoted && /\s/.test(ch)) {
      if (word !== null) words.push(word);
      word = null;
      continue;
    }
    word = (word ?? '') + ch;
  }
  if (word !== null) words.push(word);
  return words;
}

// Joins words back into text; a word with white space (or an empty one) goes in double quotes.
export function suiteText(argv: string[]): string {
  return argv.map((w) => (w === '' || /\s/.test(w) ? `"${w}"` : w)).join(' ');
}

export type CheckReply =
  | { ok: true; root: string; branch: string; remote: string | null; suite: string[] | null; suiteText: string; suiteFrom: 'selfwind.config.json' | 'package.json' | null; adds: string[] }
  | { ok: false; reason: string };

export type AttachReply =
  | { ok: true; root: string; branch: string; commit: string | null; said: string }
  | { ok: false; reason: string };

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function readText(file: string): string | null {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

function lines(text: string): string[] {
  return text.split(/\r?\n/);
}

function hasIgnoreLine(text: string): boolean {
  return lines(text).some((l) => IGNORE_LINES.includes(l.trim()));
}

function hasAgentsSection(text: string): boolean {
  return lines(text).includes('## Selfwind');
}

function isDir(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

function shapeReason(body: unknown, attach: boolean): string | null {
  const o = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const pathOk = o !== null && typeof o.path === 'string' && o.path !== '';
  const suiteOk = !attach || o === null || !('suite' in o) || typeof o.suite === 'string';
  return pathOk && suiteOk ? null : 'the request names path, and suite as text';
}

function remoteUrl(root: string): string | null {
  let names: string[];
  try {
    names = git(root, ['remote']).split(/\r?\n/).map((s) => s.trim()).filter((s) => s !== '');
  } catch {
    return null;
  }
  if (names.length === 0) return null;
  const name = names.includes('origin') ? 'origin' : names[0];
  try {
    return git(root, ['remote', 'get-url', name]).trim() || null;
  } catch {
    return null;
  }
}

// True when package.json parses and its scripts.test is a real test command.
function packageHasTest(root: string): boolean {
  const file = join(root, 'package.json');
  if (!existsSync(file)) return false;
  let pkg: unknown;
  try {
    pkg = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
  if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) return false;
  const scripts = (pkg as Record<string, unknown>).scripts;
  if (typeof scripts !== 'object' || scripts === null) return false;
  const test = (scripts as Record<string, unknown>).test;
  return typeof test === 'string' && test !== '' && !test.includes('no test specified');
}

export function checkRepo(home: string, body: unknown, platform: string = process.platform): CheckReply {
  const shape = shapeReason(body, false);
  if (shape !== null) return { ok: false, reason: shape };
  const path = (body as { path: string }).path;
  if (!isAbsolute(path)) return { ok: false, reason: 'type the full path of the folder, like C:/src/my-repo' };
  if (!isDir(path)) return { ok: false, reason: `no folder at ${path}: type the full path of a folder on this PC` };

  const found = inspect(path);
  if ('error' in found) {
    if (found.error.startsWith('not a git repository')) {
      return { ok: false, reason: `${found.error}. Run git init in it first, or type the folder of a repo.` };
    }
    return { ok: false, reason: `${found.error}: check out the branch your changes land on, then try again.` };
  }
  const { root, branch } = found;

  let repos;
  try {
    repos = readRepos(home);
  } catch (e) {
    return { ok: false, reason: `cannot read the repo list: ${msg(e)}` };
  }
  const listed = addRepo(repos, { path: root, branch });
  if ('error' in listed) return { ok: false, reason: `${listed.error}: it has its own tab on the board` };

  const cfgText = readText(join(root, CONFIG_FILE));
  const loaded = loadConfig(cfgText);
  if (loaded.errors.length > 0) {
    return {
      ok: false,
      reason: `${CONFIG_FILE} in ${root} does not read: ${loaded.errors.join('; ')}. Fix it or remove it, then try again.`,
    };
  }

  const remote = remoteUrl(root);

  let suite: string[] | null = null;
  let suiteFrom: 'selfwind.config.json' | 'package.json' | null = null;
  const cfgSuite = loaded.config?.suite ?? null;
  if (cfgSuite !== null) {
    suite = cfgSuite;
    suiteFrom = 'selfwind.config.json';
  } else if (packageHasTest(root)) {
    suite = npmTest(platform);
    suiteFrom = 'package.json';
  }

  const adds: string[] = [];
  if (cfgSuite === null) adds.push(CONFIG_FILE);
  const ignore = readText(join(root, '.gitignore'));
  if (ignore === null || !hasIgnoreLine(ignore)) adds.push('.gitignore');
  const agents = readText(join(root, 'AGENTS.md'));
  if (agents === null || !hasAgentsSection(agents)) adds.push('AGENTS.md');

  return {
    ok: true,
    root,
    branch,
    remote,
    suite,
    suiteText: suite === null ? '' : suiteText(suite),
    suiteFrom,
    adds,
  };
}

type Change = { name: string; file: string; old: string | null; next: string };

function restore(c: Change): void {
  if (c.old === null) rmSync(c.file, { force: true });
  else writeFileSync(c.file, c.old);
}

export function attachRepo(home: string, body: unknown, wake: () => void, platform: string = process.platform): AttachReply {
  const shape = shapeReason(body, true);
  if (shape !== null) return { ok: false, reason: shape };
  const o = body as { path: string; suite?: string };

  const check = checkRepo(home, body, platform);
  if (!check.ok) return check;
  const { root, branch } = check;

  const words = typeof o.suite === 'string' && o.suite.trim() !== '' ? suiteWords(o.suite) : (check.suite ?? []);
  if (words.length === 0) {
    return {
      ok: false,
      reason: `no test command: ${root} has no scripts.test in package.json and none was typed. Type the command that runs your whole test suite, like node --test.`,
    };
  }

  const changes: Change[] = [];

  const cfgFile = join(root, CONFIG_FILE);
  const cfgOld = readText(cfgFile);
  if (cfgOld === null) {
    changes.push({ name: CONFIG_FILE, file: cfgFile, old: null, next: `${JSON.stringify({ suite: words }, null, 2)}\n` });
  } else {
    const raw = JSON.parse(cfgOld) as Record<string, unknown>;
    if (JSON.stringify(raw.suite) !== JSON.stringify(words)) {
      raw.suite = words;
      changes.push({ name: CONFIG_FILE, file: cfgFile, old: cfgOld, next: `${JSON.stringify(raw, null, 2)}\n` });
    }
  }

  const ignoreFile = join(root, '.gitignore');
  const ignoreOld = readText(ignoreFile);
  if (ignoreOld === null || !hasIgnoreLine(ignoreOld)) {
    const base = ignoreOld === null || ignoreOld === '' || ignoreOld.endsWith('\n') ? (ignoreOld ?? '') : `${ignoreOld}\n`;
    changes.push({ name: '.gitignore', file: ignoreFile, old: ignoreOld, next: `${base}.selfwind/\n` });
  }

  const agentsFile = join(root, 'AGENTS.md');
  const agentsOld = readText(agentsFile);
  if (agentsOld === null) {
    changes.push({ name: 'AGENTS.md', file: agentsFile, old: null, next: AGENTS_SECTION });
  } else if (!hasAgentsSection(agentsOld)) {
    const sep = agentsOld === '' ? '' : agentsOld.endsWith('\n') ? '\n' : '\n\n';
    changes.push({ name: 'AGENTS.md', file: agentsFile, old: agentsOld, next: `${agentsOld}${sep}${AGENTS_SECTION}` });
  }

  let commit: string | null = null;
  if (changes.length > 0) {
    const names = changes.map((c) => c.name);
    try {
      for (const c of changes) writeFileSync(c.file, c.next);
      git(root, ['add', '--', ...names]);
      git(root, ['commit', '-q', '-m', 'selfwind: attach', '--', ...names]);
    } catch (e) {
      for (const c of changes) restore(c);
      try {
        git(root, ['reset', '-q', '--', ...names]);
      } catch {
        // nothing was staged
      }
      return { ok: false, reason: `the commit failed and nothing was changed: ${msg(e)}` };
    }
    commit = git(root, ['rev-parse', 'HEAD']).trim();
  }

  try {
    const added = addRepo(readRepos(home), { path: root, branch });
    if ('error' in added) throw new Error(added.error);
    writeRepos(added.repos, home);
  } catch (e) {
    const committed = commit === null ? '' : `the files are committed in ${commit}, but `;
    return { ok: false, reason: `${committed}the repo list was not written: ${msg(e)}. Run selfwind repos add ${root}.` };
  }

  wake();
  const tail = commit === null ? ', nothing to commit' : `, committed ${commit.slice(0, 7)}`;
  return { ok: true, root, branch, commit, said: `attached ${root}: ships to ${branch}${tail}` };
}
