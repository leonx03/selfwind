import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlan } from './plan.ts';
import { safePath } from './paths.ts';

export interface Replaced { criterion: string; plan: string; rule: string }
export interface Broken { plan: string; criterion: string; file: string }

const RECORD = /^- ([a-z0-9][a-z0-9.-]*), replaced by ([a-z0-9][a-z0-9.-]*): (.*)$/;

// The records of the section Replaced of one plan text, in the order of their lines.
export function replacedOf(text: string): Replaced[] {
  const out: Replaced[] = [];
  let inFence = false;
  let started = false;
  let ended = false;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (inFence) {
      if (line === '```') inFence = false;
      continue;
    }
    if (line.startsWith('```')) {
      inFence = true;
      continue;
    }
    if (!started && !ended) {
      if (line === '## Replaced') started = true;
      continue;
    }
    if (started && !ended && line.startsWith('## ')) {
      ended = true;
      continue;
    }
    if (!started || ended) continue;
    const m = RECORD.exec(line);
    if (!m) continue;
    const rule = m[3].trim();
    if (rule === '') continue;
    out.push({ criterion: m[1], plan: m[2], rule });
  }
  return out;
}

// The passed criteria of the other plans whose find does not stand exactly once in their file and that are not named under Replaced.
export function brokenPins(root: string, own: string, files: string[] | null): Broken[] {
  const dir = join(root, 'plans');
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    return [];
  }
  const out: Broken[] = [];
  for (const name of names) {
    const id = name.slice(0, -3);
    if (id === own) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    const { plan } = loadPlan(text);
    if (plan === null) continue;
    const replaced = replacedOf(text);
    for (const c of plan.criteria as unknown as Record<string, unknown>[]) {
      if (c.status !== 'passed') continue;
      const mutation = c.mutation;
      if (typeof mutation !== 'object' || mutation === null || Array.isArray(mutation)) continue;
      const m = mutation as Record<string, unknown>;
      if (typeof m.file !== 'string' || typeof m.find !== 'string') continue;
      if (m.find === '') continue;
      if (files !== null && !files.includes(m.file)) continue;
      const criterion = String(c.id);
      if (replaced.some((r) => r.criterion === criterion)) continue;
      if (holds(root, m.file, m.find)) continue;
      out.push({ plan: id, criterion, file: m.file });
    }
  }
  return out;
}

function holds(root: string, file: string, find: string): boolean {
  if (!safePath(file)) return false;
  let text: string;
  try {
    text = readFileSync(join(root, file), 'utf8');
  } catch {
    return false;
  }
  const at = text.indexOf(find);
  return at !== -1 && at === text.lastIndexOf(find);
}
