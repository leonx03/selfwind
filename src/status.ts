import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadQuestions, openQuestions, questionsFile } from './align.ts';
import type { Question } from './align.ts';
import { loadPlan } from './plan.ts';
import type { Plan } from './plan.ts';
import { bugsFirst } from './priority.ts';
import { branchName, git, gitAsync } from './tree.ts';

export type BoardState = 'Ready' | 'Building' | 'Needs answer' | 'Shipped';
export const STATES: readonly BoardState[] = ['Ready', 'Building', 'Needs answer', 'Shipped'];
export interface PlanStatus { id: string; state: BoardState; note: string; questions: Question[] }

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const ENDINGS = ['.questions.json', '.goal.txt', '.md', '.closed.json'];
const HASH = /^[0-9a-f]{4,64}$/i;

function planIds(root: string): string[] {
  const dir = join(root, 'plans');
  if (!existsSync(dir)) return [];
  const ids = new Set<string>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const ending = ENDINGS.find((e) => entry.name.endsWith(e));
    if (!ending) continue;
    const id = entry.name.slice(0, -ending.length);
    if (ID.test(id)) ids.add(id);
  }
  return [...ids].sort();
}

// The git facts of a repo, read with two calls whatever the number of plans: the selfwind branches and the commits of HEAD.
export interface GitFacts { branches: Set<string>; history: Set<string> }

const BRANCHES = ['for-each-ref', '--format=%(refname)', 'refs/heads/selfwind/'];
const HISTORY = ['rev-list', 'HEAD'];

function lines(text: string | null): string[] {
  return (text ?? '').split('\n').map((l) => l.trim()).filter((l) => l !== '');
}

function factsFrom(branches: string | null, history: string | null): GitFacts {
  return {
    branches: new Set(lines(branches)),
    history: new Set(lines(history).map((h) => h.toLowerCase())),
  };
}

// The facts of a repo. A call that fails (no repo, no commit yet) gives an empty part.
export function factsOf(root: string): GitFacts {
  const run = (args: string[]): string | null => {
    try {
      return git(root, args);
    } catch {
      return null;
    }
  };
  return factsFrom(run(BRANCHES), run(HISTORY));
}

// The same facts, read without blocking the event loop.
export async function factsOfAsync(root: string): Promise<GitFacts> {
  const run = (args: string[]): Promise<string | null> => gitAsync(root, args).then((t) => t, () => null);
  const [branches, history] = await Promise.all([run(BRANCHES), run(HISTORY)]);
  return factsFrom(branches, history);
}

// A commit is in the history when it is a hash of HEAD's history, or a short hash that exactly one of them starts with.
function inHistory(facts: GitFacts, commit: string | null): boolean {
  if (commit === null || !HASH.test(commit)) return false;
  const c = commit.toLowerCase();
  if (facts.history.has(c)) return true;
  let n = 0;
  for (const h of facts.history) if (h.startsWith(c)) n += 1;
  return n === 1;
}

// The note of a closed goal: the commit that fixed it, or the bare word when the closed file does not read.
function closedNoteOf(path: string): string {
  try {
    const rec: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (rec !== null && typeof rec === 'object' && typeof (rec as { commit?: unknown }).commit === 'string') {
      return `closed: fixed by ${((rec as { commit: string }).commit).slice(0, 7)}`;
    }
  } catch { /* the closed file does not read */ }
  return 'closed';
}

function statusWith(root: string, id: string, facts: GitFacts): PlanStatus {
  const qRel = questionsFile(id);
  const qPath = join(root, qRel);
  const qRead = loadQuestions(existsSync(qPath) ? readFileSync(qPath, 'utf8') : null);
  const open = qRead.errors.length === 0 ? openQuestions(qRead.questions) : [];

  const closed = existsSync(join(root, 'plans', `${id}.closed.json`));
  const closedNote = closed ? closedNoteOf(join(root, 'plans', `${id}.closed.json`)) : '';

  const planPath = join(root, 'plans', `${id}.md`);
  const hasPlanFile = existsSync(planPath);
  let plan: Plan | null = null;
  let planErrors: string[] = [];
  if (hasPlanFile) {
    try {
      const r = loadPlan(readFileSync(planPath, 'utf8'));
      plan = r.plan;
      planErrors = r.errors;
    } catch {
      planErrors = [`cannot read plans/${id}.md`];
    }
  }

  let note = '';
  if (qRead.errors.length > 0) note = `cannot read the questions: ${qRead.errors[0]}`;
  else if (closed) note = closedNote;
  else if (!hasPlanFile) note = 'no plan yet';
  else if (plan === null || planErrors.length > 0) note = `check fails: ${planErrors[0] ?? 'the plan cannot be read'}`;

  let state: BoardState;
  if (qRead.errors.length > 0 || open.length > 0) {
    state = 'Needs answer';
  } else if (closed) {
    state = 'Shipped';
  } else if (
    plan !== null &&
    planErrors.length === 0 &&
    plan.checkpoints.every((cp) => cp.status === 'done' && inHistory(facts, cp.commit))
  ) {
    state = 'Shipped';
  } else if (facts.branches.has(`refs/heads/${branchName(id)}`)) {
    state = 'Building';
  } else {
    state = 'Ready';
  }

  return { id, state, note, questions: state === 'Needs answer' ? open : [] };
}

export function statusOf(root: string, facts: GitFacts = factsOf(root)): PlanStatus[] {
  const statusOne = (r: string, id: string): PlanStatus => statusWith(r, id, facts);
  return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));
}

export async function statusOfAsync(root: string): Promise<PlanStatus[]> {
  return statusOf(root, await factsOfAsync(root));
}
