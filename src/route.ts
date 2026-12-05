import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanEnv } from './env.ts';
import { append } from './ledger.ts';
import type { Entry } from './ledger.ts';
import { loadPlan } from './plan.ts';
import type { Plan } from './plan.ts';
import { run } from './proof.ts';
import { dropWork, ensureWork } from './tree.ts';

export type Route = 'short' | 'normal';

// A plan of at most this many tasks takes the short route. The use check deadline is fixed, so it has no config key.
export const SHORT_TASKS = 2;
export const USE_CHECK_MS = 60000;

export function routeOf(plan: Plan): Route {
  return plan.tasks.length <= SHORT_TASKS ? 'short' : 'normal';
}

// The newest route line of the plan decides. 'short' is short; 'normal', 'short to normal' and no line are normal.
export function currentRoute(entries: Entry[], planId: string): Route {
  let last: string | null = null;
  for (const e of entries) {
    if (e.kind === 'route' && e.plan === planId) last = e.route;
  }
  return last === 'short' ? 'short' : 'normal';
}

export interface RouteOpts { root: string; planId: string; ledger: string; now: () => number; log: (line: string) => void; useCheckMs?: number }

export async function setRoute(o: RouteOpts): Promise<{ route: Route; hung: string | null }> {
  const file = join(o.root, 'plans', `${o.planId}.md`);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    throw new Error(`route: plan ${o.planId} does not read: ${(e as Error).message}`);
  }
  const { plan, errors } = loadPlan(text);
  if (plan === null || errors.length > 0) throw new Error(`route: plan ${o.planId} does not load: ${errors.join('; ')}`);

  const route = routeOf(plan);
  append(o.ledger, { kind: 'route', at: o.now(), plan: o.planId, route, tasks: plan.tasks.length });
  o.log(`route ${o.planId}: ${route}, ${plan.tasks.length} tasks`);
  if (route === 'normal') return { route, hung: null };

  const work = ensureWork(o.root, o.planId);
  const ms = o.useCheckMs ?? USE_CHECK_MS;
  for (const cp of plan.checkpoints.filter((c) => c.status === 'open')) {
    const r = await run(cp.use, { cwd: work, env: cleanEnv(process.env), timeoutMs: ms });
    // Before the build a use command is expected to fail, so only a use command still running at the deadline counts.
    if (!r.timedOut) continue;
    dropWork(o.root, o.planId);
    const s = ms / 1000;
    o.log(`use check ${o.planId}: ${cp.id} still running after ${s} s`);
    return {
      route,
      hung: `The use command of checkpoint ${cp.id} was still running after ${s} s on the plan branch, before any build: ${JSON.stringify(cp.use)}. A use command must end on its own; give each checkpoint one that does.`,
    };
  }
  o.log(`use check ${o.planId}: every use command ended`);
  return { route, hung: null };
}
