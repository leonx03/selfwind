import { safePath } from './paths.ts';

export type Argv = string[];
export interface Rule { rule: string; test: string }
export interface Task { id: string; checkpoint: string; title: string; owns: string[]; waits: string[]; why: string; rules?: Rule[] }
export interface Checkpoint { id: string; title: string; delivers: string; use: Argv; status: 'open' | 'done'; commit: string | null; evidence: string | null }
export interface Mutation { file: string; intent: string; find: string; replace: string }
export interface Criterion { id: string; task: string; claim: string; test: Argv; mutation: Mutation; status: 'failed' | 'passed'; evidence: string | null }
export interface Plan { tasks: Task[]; checkpoints: Checkpoint[]; criteria: Criterion[] }

export const SECTIONS: readonly string[] = ['Goal', 'Read first', 'Tasks', 'Checkpoints', 'How it runs', 'The proof', 'Review and hand over'];

type Rec = Record<string, any>;
interface Block { section: string | null; info: string; open: number; close: number; body: string[] }

const DATA_SECTIONS = ['Tasks', 'Checkpoints', 'The proof'];
const ID = /^[a-z0-9][a-z0-9.-]*$/;
const TASK_KEYS = ['id', 'checkpoint', 'title', 'owns', 'waits', 'why'];
const RULE_TASK_KEYS = [...TASK_KEYS, 'rules'];
const CHECKPOINT_KEYS = ['id', 'title', 'delivers', 'use', 'status', 'commit', 'evidence'];
const CRITERION_KEYS = ['id', 'task', 'claim', 'test', 'mutation', 'status', 'evidence'];
const MUTATION_KEYS = ['file', 'intent', 'find', 'replace'];

const isStr = (v: unknown): v is string => typeof v === 'string';
const nonEmpty = (v: unknown): boolean => isStr(v) && v.length > 0;
const strList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const nonEmptyList = (v: unknown): boolean => strList(v) && v.length > 0 && v.every(nonEmpty);
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const sameKeys = (r: Rec, keys: string[]): boolean => Object.keys(r).sort().join() === [...keys].sort().join();
const label = (r: Rec): string => String(r.id);
const ownsOf = (t: Rec): string[] => (strList(t.owns) ? t.owns : []);
const mutationOf = (c: Rec): Rec => (isObj(c.mutation) ? c.mutation : {});

// One pass over the lines. Headings and fenced blocks outside fences only.
function scan(lines: string[]): { headings: string[]; blocks: Block[] } {
  const headings: string[] = [];
  const blocks: Block[] = [];
  let section: string | null = null;
  let block: Block | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (block !== null) {
      if (line === '```') {
        block.close = i;
        blocks.push(block);
        block = null;
      } else {
        block.body.push(line);
      }
    } else if (line.startsWith('```')) {
      block = { section, info: line.slice(3), open: i, close: lines.length, body: [] };
    } else {
      const m = /^## (.+)$/.exec(line);
      if (m) {
        section = m[1];
        if (SECTIONS.includes(m[1])) headings.push(m[1]);
      }
    }
  }
  if (block !== null) blocks.push(block);
  return { headings, blocks };
}

export function loadPlan(text: string): { plan: Plan | null; errors: string[] } {
  const { headings, blocks } = scan(text.replace(/\r\n/g, '\n').split('\n'));
  if (headings.join('|') !== SECTIONS.join('|')) {
    return { plan: null, errors: [`sections must be ${SECTIONS.join(', ')} in that order; found ${headings.join(', ') || 'none'}`] };
  }
  const lists: Rec[][] = [];
  for (const name of DATA_SECTIONS) {
    const block = blocks.find((b) => b.section === name && b.info === 'json');
    if (!block) return { plan: null, errors: [`${name}: no json block`] };
    let data: unknown;
    try {
      data = JSON.parse(block.body.join('\n'));
    } catch {
      return { plan: null, errors: [`${name}: json block does not parse`] };
    }
    if (!Array.isArray(data) || !data.every(isObj)) {
      return { plan: null, errors: [`${name}: json block is not an array of objects`] };
    }
    lists.push(data as Rec[]);
  }
  const [tasks, checkpoints, criteria] = lists;
  return {
    plan: { tasks, checkpoints, criteria } as unknown as Plan,
    errors: check(tasks, checkpoints, criteria),
  };
}

function check(tasks: Rec[], cps: Rec[], crits: Rec[]): string[] {
  const errors: string[] = [];
  const bad = (msg: string): void => { errors.push(msg); };
  const all = [...tasks, ...cps, ...crits];

  // Rule 1: exact fields and their types.
  for (const t of tasks) {
    const ok = (sameKeys(t, TASK_KEYS) || sameKeys(t, RULE_TASK_KEYS)) && nonEmpty(t.id) && nonEmpty(t.checkpoint) && nonEmpty(t.title) && strList(t.owns) && strList(t.waits) && isStr(t.why);
    if (!ok) bad(`${label(t)}: task has a missing field, a wrong type or an empty required string`);
  }
  for (const c of cps) {
    const ok = sameKeys(c, CHECKPOINT_KEYS) && nonEmpty(c.id) && nonEmpty(c.title) && nonEmpty(c.delivers) && strList(c.use) && (c.status === 'open' || c.status === 'done') && (c.commit === null || isStr(c.commit)) && (c.evidence === null || isStr(c.evidence));
    if (!ok) bad(`${label(c)}: checkpoint has a missing field, a wrong type or an empty required string`);
  }
  for (const c of crits) {
    const m = mutationOf(c);
    const ok = sameKeys(c, CRITERION_KEYS) && nonEmpty(c.id) && nonEmpty(c.task) && nonEmpty(c.claim) && strList(c.test) && isObj(c.mutation) && sameKeys(m, MUTATION_KEYS) && nonEmpty(m.file) && nonEmpty(m.intent) && isStr(m.find) && isStr(m.replace) && (c.status === 'failed' || c.status === 'passed') && (c.evidence === null || isStr(c.evidence));
    if (!ok) bad(`${label(c)}: criterion has a missing field, a wrong type or an empty required string`);
  }

  // Rule 2: ids are valid and unique across the three lists.
  const seen = new Set<string>();
  for (const r of all) {
    const id = label(r);
    if (!(isStr(r.id) && ID.test(r.id))) bad(`${id}: id is not valid`);
    if (seen.has(id)) bad(`${id}: duplicate id`);
    seen.add(id);
  }

  // Rule 3: references name something that exists.
  const cpIds = new Set(cps.map(label));
  const taskIds = new Set(tasks.map(label));
  for (const t of tasks) if (!cpIds.has(String(t.checkpoint))) bad(`${label(t)}: names unknown checkpoint ${t.checkpoint}`);
  for (const c of crits) if (!taskIds.has(String(c.task))) bad(`${label(c)}: names unknown task ${c.task}`);

  // Rule 4: every checkpoint has a task, every task owns a file and has a criterion.
  for (const c of cps) if (!tasks.some((t) => String(t.checkpoint) === label(c))) bad(`${label(c)}: checkpoint has no task`);
  for (const t of tasks) {
    if (ownsOf(t).length === 0) bad(`${label(t)}: task owns no file`);
    if (!crits.some((c) => String(c.task) === label(t))) bad(`${label(t)}: task without criterion`);
  }

  // Rule 5: owned and mutated paths are safe relative paths.
  for (const t of tasks) for (const p of ownsOf(t)) if (!safePath(p)) bad(`${label(t)}: unsafe path ${p}`);
  for (const c of crits) {
    const file = mutationOf(c).file;
    if (isStr(file) && !safePath(file)) bad(`${label(c)}: unsafe path ${file}`);
  }

  // Rule 6: inside one checkpoint no file has two owners.
  const owner = new Map<string, string>();
  for (const t of tasks) {
    for (const p of ownsOf(t)) {
      const key = `${t.checkpoint}|${p}`;
      const prev = owner.get(key);
      if (prev !== undefined && prev !== label(t)) bad(`${t.checkpoint}: ${p} is owned by ${prev} and ${label(t)} (shared file)`);
      owner.set(key, label(t));
    }
  }

  // Rule 7: waits names tasks of the same checkpoint, not itself, no cycle; a waiting task says why.
  const byId = new Map<string, Rec>(tasks.map((t): [string, Rec] => [label(t), t]));
  for (const t of tasks) {
    if (!strList(t.waits)) continue;
    if (t.waits.length > 0 && !nonEmpty(t.why)) bad(`${label(t)}: waits without why`);
    for (const w of t.waits) {
      const other = byId.get(w);
      if (w === label(t)) bad(`${label(t)}: waits on itself`);
      else if (!other || String(other.checkpoint) !== String(t.checkpoint)) bad(`${label(t)}: waits on ${w}, which is not a task of its checkpoint`);
    }
    const visited = new Set<string>();
    const stack: string[] = [...t.waits];
    while (stack.length > 0) {
      const w = stack.pop() as string;
      if (w === label(t)) {
        bad(`${label(t)}: waits form a cycle`);
        break;
      }
      if (visited.has(w)) continue;
      visited.add(w);
      const next = byId.get(w);
      if (next && strList(next.waits)) stack.push(...next.waits);
    }
  }

  // Rule 8: test and use are non-empty lists of non-empty strings.
  for (const c of cps) if (!nonEmptyList(c.use)) bad(`${label(c)}: use must be a non-empty list of non-empty strings`);
  for (const c of crits) if (!nonEmptyList(c.test)) bad(`${label(c)}: test must be a non-empty list of non-empty strings`);

  // Rule 9: the mutated file is owned by the criterion's task; find and replace are one line and differ.
  for (const c of crits) {
    const m = mutationOf(c);
    const t = tasks.find((x) => String(x.id) === String(c.task));
    if (t && isStr(m.file) && !ownsOf(t).includes(m.file)) bad(`${label(c)}: mutation file ${m.file} is not owned by ${c.task}`);
    if (/[\r\n]/.test(String(m.find)) || /[\r\n]/.test(String(m.replace))) bad(`${label(c)}: find or replace has a line break`);
    if (nonEmpty(m.find) && nonEmpty(m.replace) && m.find === m.replace) bad(`${label(c)}: find equals replace`);
  }

  // Rule 10: a passed criterion has a pinned change and evidence.
  for (const c of crits) {
    const m = mutationOf(c);
    if (c.status === 'passed' && !(nonEmpty(m.find) && nonEmpty(m.replace) && c.evidence !== null)) bad(`${label(c)}: passed without proof`);
  }

  // Rule 11: a done checkpoint has a commit and all its criteria passed.
  for (const c of cps) {
    if (c.status !== 'done') continue;
    if (!isStr(c.commit)) bad(`${label(c)}: done without commit`);
    const taskIdsOfCp = new Set(tasks.filter((t) => String(t.checkpoint) === label(c)).map(label));
    for (const x of crits) {
      if (taskIdsOfCp.has(String(x.task)) && x.status !== 'passed') bad(`${label(c)}: criterion ${label(x)} is not passed`);
    }
  }

  // Rule 12: a task with rules has a non-empty list of rules, each naming its test once.
  for (const t of tasks) {
    if (!('rules' in t)) continue;
    if (!Array.isArray(t.rules) || t.rules.length === 0) {
      bad(`${label(t)}: rules must be a non-empty list`);
      continue;
    }
    const counts = new Map<string, number>();
    t.rules.forEach((r: unknown, i: number) => {
      const n = i + 1;
      const test = isObj(r) ? r.test : undefined;
      if (!isStr(test) || test.trim() === '') {
        bad(`${label(t)}: rule ${n} names no test`);
        return;
      }
      const ok = isObj(r) && sameKeys(r, ['rule', 'test']) && isStr(r.rule) && r.rule.trim() !== ''
        && !/[\r\n]/.test(r.rule) && !/[\r\n]/.test(test);
      if (!ok) bad(`${label(t)}: rule ${n} must have exactly the fields rule and test, each one line`);
      counts.set(test, (counts.get(test) ?? 0) + 1);
    });
    for (const [name, count] of counts) {
      if (count > 1) bad(`${label(t)}: two rules name the test ${name}`);
    }
  }

  return errors;
}

function listLines(records: unknown[]): string[] {
  if (records.length === 0) return ['[]'];
  return ['[', ...records.map((r, i) => `  ${JSON.stringify(r)}${i < records.length - 1 ? ',' : ''}`), ']'];
}

export function writePlan(text: string, plan: Plan): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const { blocks } = scan(lines);
  const sources: [string, unknown[]][] = [['Tasks', plan.tasks], ['Checkpoints', plan.checkpoints], ['The proof', plan.criteria]];
  const found = sources.map(([name, records]) => {
    const block = blocks.find((b) => b.section === name && b.info === 'json');
    if (!block) throw new Error(`${name}: no json block`);
    return { open: block.open, close: block.close, body: listLines(records) };
  });
  const lastClose = Math.max(...found.map((f) => f.close));
  const out: string[] = [];
  for (let i = 0; i <= lastClose; i++) {
    const f = found.find((x) => x.open === i);
    if (f) {
      out.push(lines[i], ...f.body);
      i = f.close - 1;
    } else {
      out.push(lines[i]);
    }
  }
  out.push(...lines.slice(lastClose + 1));
  return out.join(eol);
}
