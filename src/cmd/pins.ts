import { readFileSync } from 'node:fs';
import { cleanEnv } from '../env.ts';
import { loadPlan } from '../plan.ts';
import { prove } from '../proof.ts';
import { parsePins } from '../verdict.ts';

export const summary = 'pins <plan> <task> <pins file>: try the pins of a task, one line per pin';

const USAGE = 'usage: selfwind pins <plan> <task> <pins file>';
const DETAIL_MAX = 300;

// What went wrong with a pin, on one line and no longer than a builder needs.
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX);
}

function refuse(message: string, code: number): number {
  process.stderr.write(`${message}\n`);
  return code;
}

// Tries the pins of one task in the directory it is run in. It writes neither the plan nor the pins file.
export async function main(args: string[]): Promise<number> {
  if (args.length !== 3) return refuse(USAGE, 2);
  const [file, taskId, pinsFile] = args;
  const texts: string[] = [];
  for (const name of [file, pinsFile]) {
    try {
      texts.push(readFileSync(name, 'utf8'));
    } catch {
      return refuse(`cannot read ${name}`, 2);
    }
  }
  const loaded = loadPlan(texts[0]);
  if (!loaded.plan || loaded.errors.length > 0) {
    return refuse((loaded.errors.length > 0 ? loaded.errors : ['the plan structure cannot be read']).join('\n'), 1);
  }
  const plan = loaded.plan;
  if (!plan.tasks.some((t) => t.id === taskId)) return refuse(`unknown task ${taskId}`, 2);

  const criteria = plan.criteria.filter((c) => c.task === taskId);
  const pins = parsePins(texts[1], criteria.map((c) => c.id));
  let held = 0;
  for (const c of criteria) {
    const pin = pins.find((p) => p.id === c.id);
    if (pin === undefined) {
      console.log(`FAIL ${c.id} pin: no pin for this criterion`);
      continue;
    }
    const mutation = { file: c.mutation.file, find: pin.find, replace: pin.replace };
    const r = await prove({ test: c.test, mutation }, { cwd: process.cwd(), env: cleanEnv(process.env) });
    if (r.ok) {
      held++;
      console.log(`PASS ${c.id}`);
    } else {
      console.log(`FAIL ${c.id} ${r.step}: ${oneLine(r.detail)}`);
    }
  }
  console.log(`${held} of ${criteria.length} pins hold`);
  return held === criteria.length ? 0 : 1;
}
