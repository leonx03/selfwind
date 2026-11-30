import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addQuestions, openQuestions, parkedPlans, readQuestions, writeQuestions } from '../align.ts';
import type { Config } from '../config.ts';
import { loadPlan } from '../plan.ts';
import { runPlan } from '../run.ts';
import type { RunResult, Start } from '../run.ts';
import type { Seat } from '../seats.ts';

export const summary = 'run [<plan>]: carry a plan through its checkpoints';

export interface RunDeps { start?: Start; seats?: Seat[]; config?: Config; now?: () => number; sleep?: (ms: number) => Promise<void> }

const out = (s: string): void => { process.stdout.write(s); };
const err = (s: string): void => { process.stderr.write(s); };

function planIdOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1, -3);
}

// Prints each open question of a parked plan. Returns 1, the exit code of a parked run.
function printParked(root: string, id: string, prefix: string): number {
  for (const q of openQuestions(readQuestions(root, id))) {
    out(`${prefix}parked ${id} ${q.id}: ${q.question}\n`);
    out(`${prefix}recommendation: ${q.recommendation}\n`);
  }
  return 1;
}

// Runs one plan and prints its end. Returns the exit code. A throw of runPlan passes through.
export async function runOne(opts: { root: string; planFile: string; prefix?: string } & RunDeps): Promise<number> {
  const { root, planFile } = opts;
  const prefix = opts.prefix ?? '';
  const id = planIdOf(planFile);
  if (parkedPlans(root).includes(id)) return printParked(root, id, prefix);
  const r: RunResult = await runPlan({ root, planFile, start: opts.start, seats: opts.seats, config: opts.config, now: opts.now, sleep: opts.sleep, log: (line) => out(`${prefix}${line}\n`) });
  if (r.state === 'done') {
    out(`${prefix}done ${id}\n`);
    return 0;
  }
  writeQuestions(root, id, addQuestions(readQuestions(root, id), [{ id: `park-${r.checkpoint}`, question: r.question, recommendation: r.recommendation }], (opts.now ?? Date.now)()));
  return printParked(root, id, prefix);
}

export async function main(args: string[]): Promise<number> {
  const root = process.cwd();

  if (args.length > 0) {
    const file = args[0].replace(/\\/g, '/');
    try {
      readFileSync(file, 'utf8');
    } catch {
      err(`cannot read ${file}\n`);
      return 2;
    }
    try {
      return await runOne({ root, planFile: file });
    } catch (e) {
      err(`${(e as Error).message}\n`);
      return 1;
    }
  }

  const dir = join(root, 'plans');
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  } catch {
    names = [];
  }
  const parked = parkedPlans(root);
  const runs: { id: string; file: string }[] = [];
  for (const name of names) {
    const file = `plans/${name}`;
    let text: string;
    try {
      text = readFileSync(join(dir, name), 'utf8');
    } catch {
      err(`skip ${file}: cannot read it\n`);
      continue;
    }
    const { plan, errors } = loadPlan(text);
    if (plan === null || errors.length > 0) {
      err(`skip ${file}: ${errors[0] ?? 'the plan structure cannot be read'}\n`);
      continue;
    }
    if (!plan.checkpoints.some((c) => c.status === 'open')) continue;
    if (parked.includes(planIdOf(file))) { err(`skip ${file}: needs answer\n`); continue; }
    runs.push({ id: planIdOf(file), file });
  }
  if (runs.length === 0) {
    out('nothing to run\n');
    return 0;
  }

  const codes = await Promise.all(runs.map(async ({ id, file }) => {
    const prefix = `${id} `;
    try {
      return await runOne({ root, planFile: file, prefix });
    } catch (e) {
      err(`${prefix}${(e as Error).message}\n`);
      return 1;
    }
  }));
  return codes.every((c) => c === 0) ? 0 : 1;
}
