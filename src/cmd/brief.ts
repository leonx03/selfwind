import { readFileSync } from 'node:fs';
import { builderBrief } from '../brief.ts';
import { loadPlan } from '../plan.ts';

export const summary = 'brief <plan> <task>: print the builder brief of a task';

export async function main(args: string[]): Promise<number> {
  const [file, taskId] = args;
  if (!file || !taskId) {
    process.stderr.write('usage: selfwind brief <plan> <task>\n');
    return 2;
  }
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    process.stderr.write(`cannot read ${file}\n`);
    return 2;
  }
  const { plan, errors } = loadPlan(text);
  if (!plan) {
    for (const line of errors) process.stderr.write(`${line}\n`);
    return 1;
  }
  if (!plan.tasks.some((t) => t.id === taskId)) {
    process.stderr.write(`unknown task ${taskId}\n`);
    return 1; // unknown task
  }
  process.stdout.write(builderBrief(text, taskId));
  return 0;
}
