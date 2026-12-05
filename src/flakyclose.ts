import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { ledgerFile, read } from './ledger.ts';
import type { Entry, FlakyGoal } from './ledger.ts';
import { trackedFiles } from './flakygoal.ts';
import { git } from './tree.ts';

export type CloseCheck =
  | { ok: true; test: string; newest: number; commit: string; commit_at: number }
  | { ok: false; reason: string };

// True when the git call succeeds. It returns false when git fails.
function gitOk(root: string, args: string[]): boolean {
  try {
    git(root, args);
    return true;
  } catch {
    return false;
  }
}

// The repo-relative files that a file imports by a path starting with ./ or ../. It returns [] when the file cannot be read.
function relativeImports(root: string, file: string): string[] {
  let text: string;
  try {
    text = readFileSync(join(root, file), 'utf8');
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:from|import)\s+(['"])([^'"\n]+)\1/g)) {
    const spec = m[2];
    if (spec.startsWith('./') || spec.startsWith('../')) out.push(posix.join(posix.dirname(file), spec));
  }
  return out;
}

// The files that a commit changed, read against its first parent. A commit without a parent changed no file.
function changedFiles(root: string, hash: string): string[] {
  try {
    return git(root, ['diff', '--name-only', `${hash}^1`, hash]).split('\n').map((p) => p.trim()).filter((p) => p !== '');
  } catch {
    return [];
  }
}

// Checks that a commit closes the flaky goal of a plan. It only reads git and the ledger, and it never throws.
export function checkClose(root: string, planId: string, commit: string): CloseCheck {
  try {
    return judgeClose(root, planId, commit);
  } catch (e) {
    return { ok: false, reason: `the close could not be checked: ${(e as Error).message}` };
  }
}

function judgeClose(root: string, planId: string, commit: string): CloseCheck {
  const entries: Entry[] = read(ledgerFile(root));

  let goal: FlakyGoal | null = null;
  for (const e of entries) {
    if (e.kind === 'flaky-goal' && e.plan === planId && (goal === null || e.at >= goal.at)) goal = e;
  }
  if (goal === null) return { ok: false, reason: 'a close is only for a goal that Selfwind filed for a flaky test' };
  const test = goal.test;

  let shown: string;
  try {
    shown = git(root, ['show', '-s', '--format=%H %ct', `${commit}^{commit}`]).trim();
  } catch {
    return { ok: false, reason: `commit ${commit} is not in this repo` };
  }
  const [hash, seconds] = shown.split(' ');
  const commitAt = Number(seconds) * 1000;

  const onMain = gitOk(root, ['merge-base', '--is-ancestor', hash, 'HEAD']);
  if (!onMain) return { ok: false, reason: `commit ${commit} is not on main` };

  const testFiles = [...trackedFiles(root, test)];
  for (const file of [...testFiles]) {
    for (const p of relativeImports(root, file)) if (!testFiles.includes(p)) testFiles.push(p);
  }
  const touches = changedFiles(root, hash).some((p) => testFiles.includes(p));
  if (!touches) return { ok: false, reason: `commit ${commit} changed neither the file of the test nor a file that it imports by a relative path` };

  let newest = 0;
  for (const e of entries) {
    if (e.kind === 'flaky' && e.tests.split('; ').includes(test) && e.at > newest) newest = e.at;
  }
  if (newest > commitAt) return { ok: false, reason: `a flaky run of ${new Date(newest).toISOString()} is newer than commit ${commit} of ${new Date(commitAt).toISOString()}` };

  return { ok: true, test, newest, commit: hash, commit_at: commitAt };
}
