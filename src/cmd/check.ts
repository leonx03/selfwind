import { readFileSync } from 'node:fs';
import { loadPlan } from '../plan.ts';
import { readConfig } from '../config.ts';
import { useErrors } from '../usecheck.ts';

export const summary = 'check <plan>: validate a plan file';

export async function main(args: string[]): Promise<number> {
  const file = args[0];
  if (!file) {
    process.stderr.write('usage: selfwind check <plan>\n');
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
  const problems = plan && errors.length === 0
    ? useErrors(plan, readConfig(process.cwd()).config?.suite ?? null)
    : errors.length > 0 ? errors : ['the plan structure cannot be read'];
  if (!plan || problems.length > 0) {
    for (const line of problems) process.stderr.write(`${line}\n`);
    return 1;
  }
  const passed = plan.criteria.filter((c) => c.status === 'passed').length;
  process.stdout.write(
    `ok: ${plan.checkpoints.length} checkpoints, ${plan.tasks.length} tasks, ${plan.criteria.length} criteria, ${passed} passed\n`,
  );
  return 0;
}
