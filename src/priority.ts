import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { goalFile, isBugGoal, isBugPlan } from './align.ts';

export interface Mark { bug: boolean; high: boolean }

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const HIGH_SENTENCE = /(^|\s)Priority: high\.(\s|$)/;

export function priorityFile(planId: string): string {
  if (!ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
  return `plans/${planId}.priority`;
}

export function isHighGoal(goal: string): boolean {
  return isBugGoal(goal) && HIGH_SENTENCE.test(goal);
}

// A file that is missing or cannot be read as a file counts as null.
function readOrNull(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

export function markOf(root: string, planId: string): Mark {
  const planText = readOrNull(join(root, `plans/${planId}.md`));
  const goal = readOrNull(join(root, goalFile(planId)));
  const bug = planText !== null ? isBugPlan(planText) : goal !== null ? isBugGoal(goal) : false;
  const priority = readOrNull(join(root, priorityFile(planId)));
  const high = priority !== null && priority.trim() === 'high';
  return { bug, high };
}

export function markText(mark: Mark): string {
  if (mark.bug && mark.high) return 'bug, high';
  if (mark.bug) return 'bug';
  if (mark.high) return 'high';
  return '';
}

export function bugsFirst<T extends { id: string }>(root: string, plans: T[]): T[] {
  const high: T[] = [];
  const rest: T[] = [];
  for (const p of plans) {
    if (markOf(root, p.id).high) high.push(p);
    else rest.push(p);
  }
  return [...high, ...rest];
}
