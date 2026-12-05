import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan } from '../src/plan.ts';
import { replacedOf } from '../src/replaced.ts';

// The plan file that a plan id names: <id>.md when it exists, else the one file that starts with <id>-.
export function planFileOf(plansDir: string, id: string): string | null {
  const exact = id + '.md';
  if (existsSync(join(plansDir, exact))) return exact;
  const starts = readdirSync(plansDir).filter((n) => n.endsWith('.md') && n.startsWith(id + '-'));
  return starts.length === 1 ? starts[0] : null;
}

// The errors of the section Replaced in every plan of <root>/plans; [] when all hold.
export function recordErrors(root: string): string[] {
  const plansDir = join(root, 'plans');
  let names: string[];
  try {
    names = readdirSync(plansDir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const name of names) {
    const text = readFileSync(join(plansDir, name), 'utf8');
    const records = replacedOf(text);
    if (records.length === 0) continue;

    const { plan } = loadPlan(text);
    if (plan === null) {
      out.push(`${name}: the plan cannot be read`);
      continue;
    }

    const seen = new Set<string>();
    for (const r of records) {
      const criterion = plan.criteria.find((c) => c.id === r.criterion);
      if (!criterion) {
        out.push(`${name}: ${r.criterion} is not a criterion of this plan`);
        continue;
      }
      if (seen.has(r.criterion)) {
        out.push(`${name}: ${r.criterion} is named twice`);
        continue;
      }
      seen.add(r.criterion);

      const file = planFileOf(plansDir, r.plan);
      if (file === null) {
        const matches = names.filter((n) => n.startsWith(r.plan + '-'));
        const why = matches.length > 1 ? 'which names more than one plan file' : 'which names no plan file';
        out.push(`${name}: ${r.criterion} is replaced by ${r.plan}, ${why}`);
        continue;
      }
      const { plan: by } = loadPlan(readFileSync(join(plansDir, file), 'utf8'));
      if (by === null) {
        out.push(`${name}: ${r.criterion} is replaced by ${r.plan}, which cannot be read`);
        continue;
      }
      const owned = criterion.mutation.file;
      if (!by.tasks.some((t) => t.owns.includes(owned))) {
        out.push(`${name}: ${r.criterion} is replaced by ${r.plan}, and no task of that plan owns ${owned}`);
      }
    }

    const lines = records.map((r) => `- ${r.criterion}, replaced by ${r.plan}: ${r.rule}`);
    const expected = '\n## Replaced\n\n' + lines.join('\n') + '\n';
    if (!text.replace(/\r\n/g, '\n').endsWith(expected)) {
      out.push(`${name}: the section Replaced is not the end of the file in the form of its records`);
    }
  }
  return out;
}
