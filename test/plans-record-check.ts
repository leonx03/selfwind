import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan, type Plan } from '../src/plan.ts';
import { replacedOf, type Replaced } from '../src/replaced.ts';

// The path of the plan file that an id names: <id>.md when that file exists, else the one .md file whose name starts with <id>-.
export function planFileOf(plansDir: string, id: string): string | null {
  const names = readdirSync(plansDir).filter((n) => n.endsWith('.md'));
  if (names.includes(`${id}.md`)) return join(plansDir, `${id}.md`);
  const starts = names.filter((n) => n.startsWith(`${id}-`));
  return starts.length === 1 ? join(plansDir, starts[0]) : null;
}

// The errors of the Replaced records of every plan file under root. A plan file without records is not read as a plan.
export function recordErrors(root: string): string[] {
  const plansDir = join(root, 'plans');
  let names: string[];
  try {
    names = readdirSync(plansDir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    return [];
  }
  const errors: string[] = [];
  for (const name of names) {
    const text = readFileSync(join(plansDir, name), 'utf8');
    const entries = replacedOf(text);
    if (entries.length === 0) continue;
    const { plan } = loadPlan(text);
    if (plan === null) {
      errors.push(`${name}: the plan cannot be read`);
      continue;
    }
    for (const e of entries) {
      const error = entryError(plansDir, name, plan, e);
      if (error !== null) errors.push(error);
    }
    if (!endsWithRecords(text, entries)) {
      errors.push(`${name}: the section Replaced is not the end of the file in the form of its records`);
    }
  }
  return errors;
}

// The error of one record of a plan file, or null when the record holds.
function entryError(plansDir: string, name: string, plan: Plan, e: Replaced): string | null {
  const criterion = plan.criteria.find((c) => c.id === e.criterion);
  if (criterion === undefined) return `${name}: ${e.criterion} is not a criterion of this plan`;
  const file = planFileOf(plansDir, e.plan);
  if (file === null) return `${name}: ${e.criterion} is replaced by ${e.plan}, which names no plan file`;
  const replacing = loadPlan(readFileSync(file, 'utf8')).plan;
  if (replacing === null) return `${name}: ${e.criterion} is replaced by ${e.plan}, which cannot be read`;
  if (!replacing.tasks.some((t) => t.owns.includes(criterion.mutation.file))) return `${name}: ${e.criterion} is replaced by ${e.plan}, which owns no task for ${criterion.mutation.file}`;
  return null;
}

// The records must be the last section of the file, in the form they are written in.
function endsWithRecords(text: string, entries: Replaced[]): boolean {
  const expected = ['## Replaced', '', ...entries.map((e) => `- ${e.criterion}, replaced by ${e.plan}: ${e.rule}`)].join('\n');
  return text.replace(/\r\n/g, '\n').trimEnd().endsWith(expected);
}
