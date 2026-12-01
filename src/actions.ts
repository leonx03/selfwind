import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// A manual action: the steps a human cannot skip, and that selfwind can script.
export interface Fill { field: string; value: string }
export type Step =
  | { kind: 'run'; command: string[]; destructive?: true; login?: true; logout?: true }
  | { kind: 'open'; url: string; fill: Fill[] }
  | { kind: 'ask'; name: string; prompt: string };
export interface Action { id: string; what: string; why: string; steps: Step[] }

export const SCRIPT_IT = 'script it';

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const NAME = /^[a-z][a-z0-9_]*$/;
const REF = /\{([a-z][a-z0-9_]*)\}/g;
const FENCE = '```';
const MARKS = ['destructive', 'login', 'logout'];

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0 && !/[\r\n]/.test(v);

function checkPlanId(planId: string): void {
  if (!ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
}

// Missing and unknown fields of a record, against its exact shape.
function fieldErrors(rec: Rec, required: string[], optional: string[] = []): string[] {
  const out: string[] = [];
  for (const f of required) if (!(f in rec)) out.push(`missing field ${f}`);
  for (const f of Object.keys(rec)) if (!required.includes(f) && !optional.includes(f)) out.push(`unknown field ${f}`);
  return out;
}

// The text of a step that a {name} may stand in: run arguments, an open url and the values of its fill.
function usedTexts(s: Rec): string[] {
  if (s.kind === 'run' && Array.isArray(s.command)) return s.command.filter((c): c is string => typeof c === 'string');
  if (s.kind === 'open') {
    const values = Array.isArray(s.fill) ? s.fill.filter(isRec).map((f) => f.value) : [];
    return [s.url, ...values].filter((t): t is string => typeof t === 'string');
  }
  return [];
}

const refsOf = (t: string): string[] => [...t.matchAll(REF)].map((m) => m[1]);

// The faults of one step, without its id and step number.
function stepErrors(s: unknown): string[] {
  if (!isRec(s)) return ['is not an object'];
  if (s.kind === 'run') {
    const out = fieldErrors(s, ['kind', 'command'], MARKS);
    const command = s.command;
    if (!Array.isArray(command) || command.length === 0 || !command.every((c) => typeof c === 'string' && c.length > 0)) {
      out.push('command is not a list of at least one non-empty text');
    }
    for (const m of MARKS) if (m in s && s[m] !== true) out.push(`${m} is not true`);
    return out;
  }
  if (s.kind === 'open') {
    const out = fieldErrors(s, ['kind', 'url', 'fill']);
    if (typeof s.url !== 'string' || !/^https?:\/\//.test(s.url)) out.push('url is not a web address');
    if (!Array.isArray(s.fill)) {
      out.push('fill is not a list');
    } else {
      s.fill.forEach((f, k) => {
        if (!isRec(f)) {
          out.push(`fill ${k + 1} is not an object`);
          return;
        }
        for (const e of fieldErrors(f, ['field', 'value'])) out.push(`fill ${k + 1} ${e}`);
        if (!text(f.field) || !text(f.value)) out.push(`fill ${k + 1} holds no text`);
      });
    }
    return out;
  }
  if (s.kind === 'ask') {
    const out = fieldErrors(s, ['kind', 'name', 'prompt']);
    if (typeof s.name !== 'string' || !NAME.test(s.name)) out.push('name is not a name');
    if (!text(s.prompt)) out.push('prompt holds no text');
    return out;
  }
  return [`has kind ${JSON.stringify(s.kind) ?? 'none'}, not run, open or ask`];
}

// One line per fault. A line starts with the id of its action, or with `action <n>` when the id does not match.
export function checkActions(data: unknown): string[] {
  if (!Array.isArray(data)) return ['the actions are not a list'];
  const out: string[] = [];
  const ids = new Set<string>();
  data.forEach((raw: unknown, i: number) => {
    const id = isRec(raw) && typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : null;
    const at = id === null ? `action ${i + 1}: ` : `${id}: `;
    if (!isRec(raw)) {
      out.push(`${at}the action is not an object`);
      return;
    }
    if (id !== null) {
      if (ids.has(id)) out.push(`${at}the id stands twice in the list`);
      ids.add(id);
    }
    for (const e of fieldErrors(raw, ['id', 'what', 'why', 'steps'])) out.push(`${at}${e}`);
    if (raw.id !== undefined && id === null) out.push(`${at}the id does not match ${ID.source}`);
    if (!text(raw.what)) out.push(`${at}what holds no text`);
    if (!text(raw.why)) out.push(`${at}why holds no text`);
    const steps = raw.steps;
    if (!Array.isArray(steps) || steps.length === 0) {
      out.push(`${at}steps is not a list of at least one step`);
      return;
    }
    steps.forEach((s: unknown, j: number) => {
      for (const e of stepErrors(s)) out.push(`${at}step ${j + 1} ${e}`);
    });

    // {name} needs an earlier ask step; a name is asked once.
    const asked = new Set<string>();
    steps.forEach((s: unknown, j: number) => {
      if (!isRec(s)) return;
      for (const t of usedTexts(s)) {
        for (const name of refsOf(t)) {
          if (!asked.has(name)) out.push(`${at}step ${j + 1} uses {${name}}, and no earlier step asks for it`);
        }
      }
      if (s.kind === 'ask' && typeof s.name === 'string') {
        if (asked.has(s.name)) out.push(`${at}step ${j + 1} asks for {${s.name}} a second time`);
        asked.add(s.name);
      }
    });

    // A login is ended by a logout that stands last, alone and after the login.
    const logins = steps.flatMap((s: unknown, j: number) => (isRec(s) && s.kind === 'run' && s.login === true ? [j] : []));
    const last = steps.length - 1;
    const lastStep = steps[last];
    if (logins.length > 0 && !(isRec(lastStep) && lastStep.kind === 'run' && lastStep.logout === true)) {
      out.push(`${at}the last step must be marked logout, since step ${logins[0] + 1} logs in`);
    }
    steps.forEach((s: unknown, j: number) => {
      if (!isRec(s) || s.kind !== 'run' || s.logout !== true) return;
      if (j !== last) out.push(`${at}step ${j + 1} is marked logout but is not the last step`);
      if (!logins.some((l) => l < j)) out.push(`${at}step ${j + 1} is marked logout but no earlier step logs in`);
      if (s.destructive === true || s.login === true) out.push(`${at}step ${j + 1} is marked logout and carries another mark`);
      for (const t of usedTexts(s)) {
        for (const name of refsOf(t)) out.push(`${at}step ${j + 1} is marked logout and uses {${name}}`);
      }
    });
  });
  return out;
}

export function loadActions(text: string): { actions: Action[]; errors: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { actions: [], errors: ['the actions file is not JSON'] };
  }
  const errors = checkActions(data);
  return { actions: errors.length === 0 ? (data as Action[]) : [], errors };
}

export function actionsFile(planId: string): string {
  checkPlanId(planId);
  return `plans/${planId}.actions.json`;
}

export function readActions(root: string, planId: string): Action[] {
  const rel = actionsFile(planId);
  const path = join(root, rel);
  if (!existsSync(path)) return [];
  const { actions, errors } = loadActions(readFileSync(path, 'utf8'));
  if (errors.length > 0) throw new Error(`cannot read ${rel}: ${errors.join('; ')}`);
  return actions;
}

export function writeAction(root: string, planId: string, action: Action): void {
  const rel = actionsFile(planId);
  const actions = readActions(root, planId);
  const i = actions.findIndex((a) => a.id === action.id);
  const next = i >= 0 ? actions.map((a, k) => (k === i ? action : a)) : [...actions, action];
  const errors = checkActions(next);
  if (errors.length > 0) throw new Error(`cannot write ${rel}: ${errors.join('; ')}`);
  const file = join(root, rel);
  mkdirSync(join(root, 'plans'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(tmp, file);
}

// One line per step, numbered from 1. A value is never shown: a {name} stays as it is written.
export function stepLines(action: Action): string[] {
  return action.steps.map((s, i) => {
    const n = `${i + 1}. `;
    if (s.kind === 'run') {
      let line = `${n}run: ${s.command.join(' ')}`;
      if (s.login) line += ' (logs in)';
      if (s.logout) line += ' (logs out)';
      if (s.destructive) line += ' (destructive: asks y/N first)';
      return line;
    }
    if (s.kind === 'open') {
      const fill = s.fill.map((f) => `${f.field} = ${f.value}`).join('; ');
      return `${n}open: ${s.url}${s.fill.length > 0 ? ` and fill in: ${fill}` : ''}`;
    }
    return `${n}ask: ${s.prompt} (used later as {${s.name}})`;
  });
}

// The actions a plan names: the one fenced block that opens with three backticks and actions, in How it runs.
export function planActions(planText: string): { actions: Action[]; errors: string[] } {
  const lines = planText.replace(/\r\n/g, '\n').split('\n');
  const blocks: { section: string | null; body: string[] }[] = [];
  let section: string | null = null;
  let inFence = false;
  let current: string[] | null = null;
  let currentSection: string | null = null;
  for (const line of lines) {
    if (inFence) {
      if (line === FENCE) {
        inFence = false;
        if (current !== null) blocks.push({ section: currentSection, body: current });
        current = null;
      } else if (current !== null) {
        current.push(line);
      }
      continue;
    }
    if (line.startsWith(FENCE)) {
      inFence = true;
      current = /^```actions\s*$/.test(line) ? [] : null;
      currentSection = section;
      continue;
    }
    if (line.startsWith('## ')) section = line.slice(3).trim();
  }

  const found = blocks.filter((b) => b.section === 'How it runs');
  if (found.length === 0) return { actions: [], errors: [] };
  if (found.length > 1) return { actions: [], errors: ['more than one actions block in How it runs'] };
  let data: unknown;
  try {
    data = JSON.parse(found[0].body.join('\n'));
  } catch {
    return { actions: [], errors: ['the actions block is not JSON'] };
  }
  const errors = checkActions(data);
  return { actions: errors.length === 0 ? (data as Action[]) : [], errors };
}

export function actionQuestion(action: Action): { id: string; question: string; recommendation: string; action: Action } {
  return {
    id: `action-${action.id}`,
    question: `Manual action ${action.id}: ${action.what} Only a human can do it: ${action.why} Script it or do it yourself?`,
    recommendation: SCRIPT_IT,
    action,
  };
}
