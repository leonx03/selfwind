import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan } from '../plan.ts';
import { runPlan } from '../run.ts';
import type { RunResult } from '../run.ts';

export const summary = 'run [<plan>]: carry a plan through its checkpoints';

const out = (s: string): void => { process.stdout.write(s); };
const err = (s: string): void => { process.stderr.write(s); };

function planIdOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1, -3);
}

// Prints the end of one run. Returns its exit code.
function report(r: RunResult, id: string, prefix: string): number {
  if (r.state === 'done') {
    out(`${prefix}done ${id}\n`);
    return 0;
  }
  out(`${prefix}parked ${id} ${r.checkpoint}: ${r.question}\n`);
  out(`${prefix}recommendation: ${r.recommendation}\n`);
  return 1;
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
      const r = await runPlan({ root, planFile: file, log: (line) => out(`${line}\n`) });
      return report(r, planIdOf(file), '');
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
    runs.push({ id: planIdOf(file), file });
  }
  if (runs.length === 0) {
    out('nothing to run\n');
    return 0;
  }

  const codes = await Promise.all(runs.map(async ({ id, file }) => {
    const prefix = `${id} `;
    try {
      const r = await runPlan({ root, planFile: file, log: (line) => out(`${prefix}${line}\n`) });
      return report(r, id, prefix);
    } catch (e) {
      err(`${prefix}${(e as Error).message}\n`);
      return 1;
    }
  }));
  return codes.every((c) => c === 0) ? 0 : 1;
}
