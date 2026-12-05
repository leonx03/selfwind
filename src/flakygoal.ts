import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { startGoal } from './cmd/start.ts';
import { append, ledgerFile, read } from './ledger.ts';
import type { Entry, Flaky, FlakyGoal } from './ledger.ts';
import { git } from './tree.ts';

const COUNT_TO_START = 2;
const NOT_FOUND = 'not found in the tracked files';
const FIX = 'The fix: make the test wait on the event it needs instead of a fixed time or a race, or delete the test when it holds nothing the rest of the suite does not.';

// The files of the test name in the tracked files: not under plans/, not a .md file.
function filesOf(root: string, test: string): string {
  let out: string;
  try {
    out = git(root, ['grep', '-l', '-F', '-e', test]);
  } catch {
    return NOT_FOUND;
  }
  const keep = out.split('\n').map((p) => p.trim()).filter((p) => p !== '' && !p.startsWith('plans/') && !p.endsWith('.md'));
  return keep.length === 0 ? NOT_FOUND : keep.join(', ');
}

function goalText(root: string, test: string, counted: Flaky[]): string {
  const lines = counted.map((f) => `- ${new Date(f.at).toISOString()}, ${f.where}, plan ${f.plan === '' ? 'none' : f.plan}`);
  return [
    `Bug: flaky test ${test}. The ledger recorded it as flaky ${counted.length} times: red on one run of the suite and green on the next.`,
    `Test: ${test}`,
    `File: ${filesOf(root, test)}`,
    'Flaky lines:',
    ...lines,
    FIX,
    'Priority: high.',
  ].join('\n');
}

// Starts one high priority bug goal for each test name that has COUNT_TO_START flaky lines since its last goal.
// It returns the plan ids it started and never throws.
export async function flakyGoals(root: string, now: number, log: (line: string) => void): Promise<string[]> {
  const started: string[] = [];
  try {
    const ledger = ledgerFile(root);
    const entries: Entry[] = read(ledger);
    const flakies: Flaky[] = [];
    for (const e of entries) if (e.kind === 'flaky') flakies.push(e);

    const names: string[] = [];
    for (const f of flakies) {
      for (const name of f.tests.split('; ')) {
        if (name !== '' && !names.includes(name)) names.push(name);
      }
    }

    for (const test of names) {
      let goal: FlakyGoal | null = null;
      for (const e of entries) {
        if (e.kind === 'flaky-goal' && e.test === test && (goal === null || e.at >= goal.at)) goal = e;
      }

      let cut = 0;
      if (goal !== null) {
        let shippedAt: number | null = null;
        for (const e of entries) {
          if (e.kind === 'shipped' && e.plan === goal.plan && (shippedAt === null || e.at > shippedAt)) shippedAt = e.at;
        }
        const planOpen = existsSync(join(root, 'plans', `${goal.plan}.goal.txt`)) || existsSync(join(root, 'plans', `${goal.plan}.md`));
        if (shippedAt === null && planOpen) continue;
        cut = shippedAt === null ? goal.at : Math.max(goal.at, shippedAt);
      }

      const counted = flakies.filter((f) => f.at > cut && f.tests.split('; ').includes(test));
      if (counted.length < COUNT_TO_START) continue;

      const { plan } = await startGoal({ root, goal: goalText(root, test, counted) });
      append(ledger, { kind: 'flaky-goal', at: now, plan, test });
      log(`flaky goal ${plan}: ${test}`);
      started.push(plan);
    }
  } catch (e) {
    log(`flaky goal failed: ${(e as Error).message}`);
  }
  return started;
}
