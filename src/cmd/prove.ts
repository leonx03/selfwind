import { readFileSync, writeFileSync } from 'node:fs';
import { cleanEnv } from '../env.ts';
import { loadPlan, writePlan } from '../plan.ts';
import { prove } from '../proof.ts';

export const summary = 'prove <plan> [checkpoint]: decide the open criteria';

export async function main(args: string[]): Promise<number> {
  const [file, only] = args;
  if (!file) {
    process.stderr.write('usage: selfwind prove <plan> [checkpoint]\n');
    return 2;
  }
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    process.stderr.write(`cannot read ${file}\n`);
    return 2;
  }
  const loaded = loadPlan(text);
  if (!loaded.plan || loaded.errors.length > 0) {
    const lines = loaded.errors.length > 0 ? loaded.errors : ['the plan structure cannot be read'];
    for (const line of lines) process.stderr.write(`${line}\n`);
    return 1;
  }
  const plan = loaded.plan;

  let checkpoints: string[];
  if (only !== undefined) {
    if (!plan.checkpoints.some((c) => c.id === only)) {
      process.stderr.write(`unknown checkpoint ${only}\n`);
      return 2;
    }
    checkpoints = [only];
  } else {
    checkpoints = plan.checkpoints.filter((c) => c.status === 'open').map((c) => c.id);
  }
  const taskIds = new Set(plan.tasks.filter((t) => checkpoints.includes(t.checkpoint)).map((t) => t.id));
  const criteria = plan.criteria.filter((c) => taskIds.has(c.task));

  let proved = 0;
  for (const c of criteria) {
    let status: 'passed' | 'failed' = 'failed';
    let evidence: string | null = null;
    if (c.mutation.find === '' || c.mutation.replace === '') {
      console.log(`FAIL ${c.id} mutation: not pinned`);
    } else {
      const r = await prove(c, { cwd: process.cwd(), env: cleanEnv(process.env) });
      if (r.ok) {
        status = 'passed';
        evidence = `${new Date().toISOString()} test ${r.testMs} ms, changed run exit ${r.mutantCode ?? 'timeout'}`;
        console.log(`PASS ${c.id}`);
      } else {
        console.log(`FAIL ${c.id} ${r.step}: ${r.detail}`);
      }
    }
    const wasPassed = c.status === 'passed';
    const priorEvidence = c.evidence;
    c.status = status;
    c.evidence = wasPassed && status === 'passed' && priorEvidence !== null ? priorEvidence : evidence;
    const task = plan.tasks.find((t) => t.id === c.task);
    const checkpoint = plan.checkpoints.find((k) => k.id === task?.checkpoint);
    if (checkpoint && checkpoint.status === 'done' && status === 'failed') checkpoint.status = 'open';
    if (status === 'passed') proved++;
    text = writePlan(text, plan);
    writeFileSync(file, text);
  }
  console.log(`${proved} of ${criteria.length} proved`);
  return proved === criteria.length ? 0 : 1;
}
