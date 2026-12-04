import type { Plan } from './plan.ts';

export const TEST_FOLDERS: readonly string[] = ['test', 'tests', '__tests__'];

// True when a folder part of the path (every part but the last) is a test folder.
export function underTestFolder(path: string): boolean {
  const parts = path.split(/[\\/]/);
  return parts.slice(0, -1).some((p) => TEST_FOLDERS.includes(p));
}

const startsWith = (use: string[], prefix: string[]): boolean =>
  use.length >= prefix.length && prefix.every((s, i) => use[i] === s);

const sameList = (a: string[], b: string[]): boolean => a.length === b.length && startsWith(a, b);

// The use errors of the open checkpoints of a plan that loadPlan gave no errors for.
export function useErrors(plan: Plan, suite: string[] | null): string[] {
  const errors: string[] = [];
  for (const cp of plan.checkpoints) {
    if (cp.status !== 'open') continue;
    const owned = plan.tasks.filter((t) => t.checkpoint === cp.id).flatMap((t) => t.owns);
    const testOnly = owned.length > 0 && owned.every(underTestFolder);
    if (testOnly && suite !== null && sameList(cp.use, suite)) continue;
    if (suite !== null && startsWith(cp.use, suite)) {
      errors.push(`${cp.id}: use runs the suite command; a use command runs the program the way a user does`);
      continue;
    }
    const arg = cp.use.find(underTestFolder);
    if (arg !== undefined) {
      errors.push(`${cp.id}: use names ${arg} under a test folder; a use command runs the program the way a user does`);
    }
  }
  return errors;
}
