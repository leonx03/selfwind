// The unused principles: a principle that no reply named in the last UNUSED_PLANS shipped plans gets one goal that removes it.
// The owner says yes at the merge, as for a learned principle. It never throws: an error is logged and the queue goes on.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openPrincipleGoal } from './candidates.ts';
import { startGoal } from './cmd/start.ts';
import { append, ledgerFile, read } from './ledger.ts';
import type { Entry, Shipped } from './ledger.ts';
import { loadPrinciples } from './principles.ts';
import type { Principle } from './principles.ts';
import { git } from './tree.ts';

export const UNUSED_PLANS = 20;
export interface UnusedPrinciple { name: string; when: string; plans: string[] }

// The newest shipped line of each plan, newest first.
function newestShipped(entries: Entry[]): Shipped[] {
  const byPlan = new Map<string, Shipped>();
  for (const e of entries) {
    if (e.kind !== 'shipped') continue;
    const have = byPlan.get(e.plan);
    if (have === undefined || e.at > have.at) byPlan.set(e.plan, e);
  }
  return [...byPlan.values()].sort((a, b) => b.at - a.at);
}

// The principles that no reply named in the last UNUSED_PLANS counted plans. A plan counts for a principle when it began
// after the principle was added and after the newest unused line of that principle.
export function unusedPrinciples(entries: Entry[], principles: Principle[], born: (name: string) => number | null): UnusedPrinciple[] {
  const shipped = newestShipped(entries);
  const out: UnusedPrinciple[] = [];
  for (const p of principles) {
    const bornAt = born(p.name);
    if (bornAt === null) continue;
    let since = bornAt;
    for (const e of entries) if (e.kind === 'unused' && e.name === p.name && e.at > since) since = e.at;
    const counted = shipped.filter((s) => s.started_at >= since).slice(0, UNUSED_PLANS);
    if (counted.length < UNUSED_PLANS) continue;
    const ids = counted.map((s) => s.plan);
    const named = entries.some((e) => e.kind === 'principle' && e.name === p.name && ids.includes(e.plan));
    if (named) continue;
    out.push({ name: p.name, when: p.when, plans: ids });
  }
  return out;
}

// The text of the goal that removes an unused principle.
export function removalGoal(u: UnusedPrinciple): string {
  return [
    `Remove the principle ${u.name}: no reply named it in the last ${UNUSED_PLANS} shipped plans.`,
    `Its file is principles/${u.name}.md and its when line is: ${u.when}`,
    `The plans: ${u.plans.join(', ')}`,
    'Delete the file, and change every test and every line that names the principle.',
    'Owner choice: a principle is removed only when the owner says yes at the merge. Selfwind asks that question itself when the branch deletes the file.',
  ].join('\n');
}

// The time in milliseconds of the commit that first added the file of a principle, or null when no commit added it.
function bornOf(root: string): (name: string) => number | null {
  return (name) => {
    try {
      const out = git(root, ['log', '--diff-filter=A', '--format=%ct', '--', `principles/${name}.md`]);
      const first = out.split('\n').find((l) => l.trim() !== '');
      if (first === undefined) return null;
      const seconds = Number(first.trim());
      return Number.isFinite(seconds) ? seconds * 1000 : null;
    } catch {
      return null;
    }
  };
}

// Starts one goal that removes the first unused principle by name, when no principle goal is open. It never throws.
export async function proposeRemovals(opts: { root: string; now?: () => number; log?: (line: string) => void }): Promise<void> {
  const { root } = opts;
  const log = opts.log ?? (() => {});
  try {
    if (!existsSync(join(root, 'principles'))) return;
    const file = ledgerFile(root);
    const entries = read(file);
    if (openPrincipleGoal(root, entries) !== null) return;
    const principles = loadPrinciples(join(root, 'principles'));
    const u = unusedPrinciples(entries, principles, bornOf(root))[0];
    if (u === undefined) return;
    const { plan } = await startGoal({ root, goal: removalGoal(u) });
    append(file, { kind: 'unused', at: (opts.now ?? (() => Date.now()))(), name: u.name, goal: plan });
    log(`unused ${u.name}: goal ${plan}`);
  } catch (e) {
    log(`unused failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
