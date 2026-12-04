import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { checkNewPlan } from '../align.ts';
import { readConfig } from '../config.ts';
import { loadPlan } from '../plan.ts';
import { git } from '../tree.ts';
import { handOver, readyLine } from '../signal.ts';

export const summary = 'add <plan file>: put a checked plan in the queue';

export type Added =
  | { ok: true; id: string; checkpoints: number; tasks: number; criteria: number }
  | { ok: false; errors: string[] };

const NAME = /^\d{4}-[a-z0-9][a-z0-9.-]*\.md$/;
const NAME_ERROR = 'the file name must be four digits, a hyphen and a short name, and end in .md';

function refuse(message: string): Added {
  return { ok: false, errors: [message] };
}

// Copies a checked plan into plans/ and commits it. Never throws.
export function addPlan(root: string, file: string): Added {
  try {
    const base = basename(file);
    if (!NAME.test(base)) return refuse(NAME_ERROR);
    const id = base.slice(0, -'.md'.length);
    const number = id.slice(0, 4);

    let raw: string;
    try {
      raw = readFileSync(resolve(root, file), 'utf8');
    } catch {
      return refuse(`cannot read ${file}`);
    }
    const text = raw.replace(/\r\n/g, '\n');

    const errors = checkNewPlan(text, readConfig(root).config?.suite ?? null);
    if (errors.length > 0) return { ok: false, errors };
    const { plan, errors: loadErrors } = loadPlan(text);
    if (plan === null) return { ok: false, errors: loadErrors };

    const plansDir = join(root, 'plans');
    const names = existsSync(plansDir) ? readdirSync(plansDir).sort() : [];
    const taken = names.find((n) => n.startsWith(`${number}-`));
    if (taken !== undefined) return refuse(`plan number ${number} is taken by plans/${taken}`);

    const rel = `plans/${id}.md`;
    const path = join(root, rel);
    mkdirSync(plansDir, { recursive: true });
    writeFileSync(path, text);

    try {
      git(root, ['add', '--', rel]);
      git(root, ['commit', '-q', '-m', `selfwind: plan ${id}`, '--', rel]);
    } catch (e) {
      rmSync(path, { force: true });
      try {
        git(root, ['reset', '-q', '--', rel]);
      } catch {
        // the plan file is gone; a failed reset leaves the index as git has it
      }
      return refuse((e as Error).message);
    }

    return {
      ok: true,
      id,
      checkpoints: plan.checkpoints.length,
      tasks: plan.tasks.length,
      criteria: plan.criteria.length,
    };
  } catch (e) {
    return refuse((e as Error).message);
  }
}

export async function main(args: string[]): Promise<number> {
  if (args.length !== 1 || args[0].startsWith('--')) {
    process.stderr.write('usage: selfwind add <plan file>\n');
    return 2;
  }
  const r = addPlan(process.cwd(), args[0]);
  if (!r.ok) {
    for (const e of r.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  process.stdout.write(`added ${r.id}: ${r.checkpoints} checkpoints, ${r.tasks} tasks, ${r.criteria} criteria\n`);
  process.stdout.write(`${readyLine(r.id, await handOver(process.cwd()))}\n`);
  return 0;
}
