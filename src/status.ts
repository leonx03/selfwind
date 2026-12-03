import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadQuestions, openQuestions, questionsFile } from './align.ts';
import type { Question } from './align.ts';
import { loadPlan } from './plan.ts';
import type { Plan } from './plan.ts';
import { bugsFirst } from './priority.ts';
import { branchName, git } from './tree.ts';

export type BoardState = 'Ready' | 'Building' | 'Needs answer' | 'Shipped';
export const STATES: readonly BoardState[] = ['Ready', 'Building', 'Needs answer', 'Shipped'];
export interface PlanStatus { id: string; state: BoardState; note: string; questions: Question[] }

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const ENDINGS = ['.questions.json', '.goal.txt', '.md'];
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

function succeeds(fn: () => unknown): boolean {
  try {
    fn();
    return true;
  } catch {
    return false;
  }
}

function inHistory(root: string, commit: string | null): boolean {
  if (commit === null || !HASH.test(commit)) return false;
  return succeeds(() => git(root, ['merge-base', '--is-ancestor', commit, 'HEAD']));
}

function statusOne(root: string, id: string): PlanStatus {
  const qRel = questionsFile(id);
  const qPath = join(root, qRel);
  const qRead = loadQuestions(existsSync(qPath) ? readFileSync(qPath, 'utf8') : null);
  const open = qRead.errors.length === 0 ? openQuestions(qRead.questions) : [];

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
  else if (!hasPlanFile) note = 'no plan yet';
  else if (plan === null || planErrors.length > 0) note = `check fails: ${planErrors[0] ?? 'the plan cannot be read'}`;

  let state: BoardState;
  if (qRead.errors.length > 0 || open.length > 0) {
    state = 'Needs answer';
  } else if (
    plan !== null &&
    planErrors.length === 0 &&
    plan.checkpoints.every((cp) => cp.status === 'done' && inHistory(root, cp.commit))
  ) {
    state = 'Shipped';
  } else if (succeeds(() => git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branchName(id)}`]))) {
    state = 'Building';
  } else {
    state = 'Ready';
  }

  return { id, state, note, questions: state === 'Needs answer' ? open : [] };
}

export function statusOf(root: string): PlanStatus[] {
  return bugsFirst(root, planIds(root).map((id) => statusOne(root, id)));
}
