import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkActions, planActions } from './actions.ts';
import type { Action } from './actions.ts';
import { loadPlan } from './plan.ts';
import type { Plan } from './plan.ts';
import { useErrors } from './usecheck.ts';
import { checkStop } from './stop.ts';
import type { Stop } from './stop.ts';
import { withoutPrinciples } from './principles.ts';

export interface Question { id: string; question: string; recommendation: string; answer: string | null; asked_at: number; answered_at: number | null; used_at?: number; action?: Action; stop?: Stop }
export interface Asked { id: string; question: string; recommendation: string; action?: Action; stop?: Stop }
export type Reply =
  | { kind: 'questions'; questions: Asked[] }
  | { kind: 'plan'; text: string }
  | { kind: 'close'; commit: string }
  | { kind: 'refused'; errors: string[] };

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const ID_RULE = 'the id must match ^[a-z0-9][a-z0-9.-]*$';
const QUESTION_KEYS = ['id', 'question', 'recommendation', 'answer', 'asked_at', 'answered_at'];
const ASKED_KEYS = ['id', 'question', 'recommendation'];
const QUESTIONS_SUFFIX = '.questions.json';

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const nonBlank = (v: unknown): boolean => isStr(v) && v.trim().length > 0;
const num0 = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function checkPlanId(planId: string): void {
  if (!ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
}

export function questionsFile(planId: string): string {
  checkPlanId(planId);
  return `plans/${planId}.questions.json`;
}

export function goalFile(planId: string): string {
  checkPlanId(planId);
  return `plans/${planId}.goal.txt`;
}

export function loadQuestions(text: string | null): { questions: Question[]; errors: string[] } {
  if (text === null) return { questions: [], errors: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { questions: [], errors: ['questions file is not JSON'] };
  }
  if (!Array.isArray(data)) return { questions: [], errors: ['questions file is not an array'] };

  const errors: string[] = [];
  const seen = new Set<string>();
  data.forEach((item: unknown, i: number) => {
    const n = i + 1;
    if (!isObj(item)) {
      errors.push(`question ${n}: not an object`);
      return;
    }
    const label = isStr(item.id) && ID.test(item.id) ? item.id : `question ${n}`;
    const missing = QUESTION_KEYS.filter((k) => !(k in item));
    const extra = Object.keys(item).filter((k) => !QUESTION_KEYS.includes(k) && k !== 'used_at' && k !== 'action' && k !== 'stop');
    if (missing.length > 0 || extra.length > 0) {
      for (const k of missing) errors.push(`${label}: missing field ${k}`);
      for (const k of extra) errors.push(`${label}: unknown field ${k}`);
      return;
    }
    if (!(isStr(item.id) && ID.test(item.id))) {
      errors.push(`${label}: ${ID_RULE}`);
    } else if (seen.has(item.id)) {
      errors.push(`${label}: used twice`);
    } else {
      seen.add(item.id);
    }
    if (!nonBlank(item.question)) errors.push(`${label}: question must be a non-empty string`);
    if (!nonBlank(item.recommendation)) errors.push(`${label}: recommendation must be a non-empty string`);
    if (item.answer !== null && !nonBlank(item.answer)) errors.push(`${label}: answer must be null or a non-empty string`);
    if (!num0(item.asked_at)) errors.push(`${label}: asked_at must be a number of 0 or more`);
    if (item.answer === null) {
      if (item.answered_at !== null) errors.push(`${label}: answered_at must be null when there is no answer`);
    } else if (nonBlank(item.answer) && !num0(item.answered_at)) {
      errors.push(`${label}: answered_at must be a number of 0 or more when there is an answer`);
    }
    if ('used_at' in item) {
      if (!num0(item.used_at)) errors.push(`${label}: used_at must be a number of 0 or more`);
      else if (item.answer === null) errors.push(`${label}: used_at needs an answer`);
    }
    if ('action' in item) {
      const bad = checkActions([item.action]);
      if (bad.length > 0) errors.push(`${label}: action is not a valid action: ${bad[0]}`);
    }
    if ('stop' in item) {
      const bad = checkStop(item.stop);
      if (bad !== null) errors.push(`${label}: stop is not valid: ${bad}`);
    }
  });

  if (errors.length > 0) return { questions: [], errors };
  return { questions: data as Question[], errors: [] };
}

export function readQuestions(root: string, planId: string): Question[] {
  const rel = questionsFile(planId);
  const path = join(root, rel);
  if (!existsSync(path)) return [];
  const { questions, errors } = loadQuestions(readFileSync(path, 'utf8'));
  if (errors.length > 0) throw new Error(`cannot read ${rel}: ${errors.join('; ')}`);
  return questions;
}

export function writeQuestions(root: string, planId: string, questions: Question[]): void {
  const file = join(root, questionsFile(planId));
  mkdirSync(join(root, 'plans'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(questions, null, 2)}\n`);
  renameSync(tmp, file);
}

export function openQuestions(questions: Question[]): Question[] {
  return questions.filter((q) => q.answer === null);
}

export interface Approval { id: string; gate: string }

const GATE = /^ship-(merge|release)(-[0-9]+)?$/;

// An answer that no run and no ship has used yet.
function unused(q: Question): boolean {
  return q.answer !== null && q.used_at === undefined;
}

// The gates the owner approved: each unused answer to a gate question that is that question's recommendation.
export function approvals(questions: Question[]): Approval[] {
  const out: Approval[] = [];
  for (const q of questions) {
    const m = GATE.exec(q.id);
    if (m === null || !unused(q)) continue;
    if (q.answer !== q.recommendation) continue;
    out.push({ id: q.id, gate: m[1] });
  }
  return out;
}

// The unused answers to park questions, in the order of the file.
export function parkAnswers(questions: Question[]): Question[] {
  return questions.filter((q) => q.id.startsWith('park-') && unused(q));
}

// A copy in which each unused answer named in `ids` is used at `now`. The input is not changed.
export function markUsed(questions: Question[], ids: string[], now: number): Question[] {
  return questions.map((q) => (ids.includes(q.id) && unused(q) ? { ...q, used_at: now } : q));
}

export function addQuestions(questions: Question[], asked: Asked[], now: number): Question[] {
  const taken = new Set(questions.map((q) => q.id));
  const out = [...questions];
  for (const a of asked) {
    let id = a.id;
    for (let k = 2; taken.has(id); k++) id = `${a.id}-${k}`;
    taken.add(id);
    const q: Question = { id, question: a.question, recommendation: a.recommendation, answer: null, asked_at: now, answered_at: null };
    if (a.action !== undefined) q.action = a.action;
    if (a.stop !== undefined) q.stop = a.stop;
    out.push(q);
  }
  return out;
}

export function answerQuestion(questions: Question[], id: string, text: string | null, now: number): { questions: Question[] } | { error: string } {
  const idx = questions.findIndex((q) => q.id === id);
  if (idx < 0) return { error: `unknown question ${id}` };
  const q = questions[idx];
  if (q.answer !== null) return { error: `already answered: ${id}` };
  if (text !== null && text.trim() === '') return { error: 'an answer needs a text' };
  const answer = text === null ? q.recommendation : text.trim();
  const out = questions.map((x, i) => (i === idx ? { ...x, answer, answered_at: now } : x));
  return { questions: out };
}

export function parkedPlans(root: string): string[] {
  const dir = join(root, 'plans');
  if (!existsSync(dir)) return [];
  const ids: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(QUESTIONS_SUFFIX)) continue;
    const id = name.slice(0, -QUESTIONS_SUFFIX.length);
    if (!ID.test(id)) continue;
    try {
      if (openQuestions(readQuestions(root, id)).length > 0) ids.push(id);
    } catch {
      // A broken file is status's to report, not parking's.
    }
  }
  return ids.sort();
}

const NEITHER = 'neither questions nor a plan';

function parseList(text: string): unknown[] | null {
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) return data;
  } catch {
    // Not bare JSON; try one fenced block below.
  }
  const lines = text.split('\n');
  if (lines.length < 3) return null;
  if (!/^```[^\s`]*\s*$/.test(lines[0])) return null;
  if (lines[lines.length - 1].trimEnd() !== '```') return null;
  try {
    const data = JSON.parse(lines.slice(1, -1).join('\n'));
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function checkRound(items: unknown[]): { questions: Asked[] } | { errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  const questions: Asked[] = [];
  items.forEach((item: unknown, i: number) => {
    const n = i + 1;
    if (!isObj(item)) {
      errors.push(`question ${n}: not an object`);
      return;
    }
    const label = isStr(item.id) && ID.test(item.id) ? item.id : `question ${n}`;
    if (!(isStr(item.id) && ID.test(item.id))) {
      errors.push(`question ${n}: ${ID_RULE}`);
    } else if (seen.has(item.id)) {
      errors.push(`${label}: used twice`);
    } else {
      seen.add(item.id);
    }
    for (const k of Object.keys(item)) if (!ASKED_KEYS.includes(k)) errors.push(`${label}: unknown field ${k}`);
    if (!nonBlank(item.question)) errors.push(`${label}: the question is empty`);
    if (!nonBlank(item.recommendation)) errors.push(`${label}: a question needs a recommendation`);
    questions.push({ id: item.id as string, question: item.question as string, recommendation: item.recommendation as string });
  });
  return errors.length > 0 ? { errors } : { questions };
}

export const CLOSE_ERROR = 'a close is {"close": "<hash>"} with the hash of the commit on main that fixed the test: 7 to 40 hex characters and no other field';

// The JSON value of the text: bare, or in one fenced block. undefined when there is none.
function jsonValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Not bare JSON; try one fenced block below.
  }
  const lines = text.split('\n');
  if (lines.length < 3) return undefined;
  if (!/^```[^\s`]*\s*$/.test(lines[0])) return undefined;
  if (lines[lines.length - 1].trimEnd() !== '```') return undefined;
  try {
    return JSON.parse(lines.slice(1, -1).join('\n'));
  } catch {
    return undefined;
  }
}

export function parseClose(text: string): Reply | null {
  const data = jsonValue(text);
  if (!isObj(data) || !('close' in data)) return null;
  const hash = data.close;
  if (Object.keys(data).length === 1 && isStr(hash) && /^[0-9a-f]{7,40}$/i.test(hash)) {
    return { kind: 'close', commit: hash };
  }
  return { kind: 'refused', errors: [CLOSE_ERROR] };
}

export function readReply(reply: string, answered: boolean): Reply {
  try {
    if (!isStr(reply)) return { kind: 'refused', errors: [NEITHER] };
    const text = withoutPrinciples(reply.replace(/\r\n/g, '\n')).trim();
    const close = parseClose(text);
    if (close !== null) return close;
    const list = parseList(text);
    if (list !== null) {
      if (answered) return { kind: 'refused', errors: ['the one round of questions is used: reply with the plan'] };
      if (list.length === 0) return { kind: 'refused', errors: ['an empty list of questions'] };
      const round = checkRound(list);
      if ('errors' in round) return { kind: 'refused', errors: round.errors };
      return { kind: 'questions', questions: round.questions };
    }
    const lines = text.split('\n');
    const first = lines.findIndex((l) => l.startsWith('# '));
    if (first >= 0) {
      return { kind: 'plan', text: `${lines.slice(first).join('\n').trimEnd()}\n` };
    }
    return { kind: 'refused', errors: [NEITHER] };
  } catch {
    return { kind: 'refused', errors: [NEITHER] };
  }
}

const MAX_CHECKPOINTS = 2;
const MAX_TASKS = 5;

export function checkNewPlan(text: string, suite: string[] | null = null): string[] {
  const { plan, errors: loadErrors } = loadPlan(text);
  if (plan === null) return loadErrors;
  const errors: string[] = [...loadErrors];
  for (const cp of plan.checkpoints) {
    if (cp.status !== 'open' || cp.commit !== null || cp.evidence !== null) {
      errors.push(`${cp.id}: a new plan starts with open checkpoints`);
    }
  }
  for (const c of plan.criteria) {
    if (c.status !== 'failed' || c.evidence !== null) {
      errors.push(`${c.id}: a new plan starts with failed criteria`);
    }
  }
  for (const e of planActions(text).errors) errors.push(`actions: ${e}`);
  if (isBugPlan(text)) errors.push(...bugPlanErrors(plan));
  for (const t of plan.tasks) {
    if (!('rules' in t)) errors.push(`${t.id}: a new plan gives each task its rules`);
  }
  if (loadErrors.length === 0) errors.push(...useErrors(plan, suite));
  const limitErrors: string[] = [];
  if (plan.checkpoints.length > MAX_CHECKPOINTS) {
    limitErrors.push(`a new plan has ${plan.checkpoints.length} checkpoints; the limit is ${MAX_CHECKPOINTS}`);
  }
  if (plan.tasks.length > MAX_TASKS) {
    limitErrors.push(`a new plan has ${plan.tasks.length} tasks; the limit is ${MAX_TASKS}`);
  }
  return [...errors, ...limitErrors];
}

const BUG_TITLE_ERROR = 'a bug goal needs a bug plan: its title line starts with # Bug:';
const BUG_REPRODUCE_ERROR = 'a bug plan needs the criterion reproduce: a test that fails on main because of the bug';
const REPRODUCE_FIRST_ERROR = 'reproduce: the bug is reproduced in the first task of the first checkpoint';
const REPRODUCE_OWNS_ERROR = 'reproduce: its test names no file that its task owns';
const REPRODUCE_MUTATION_ERROR = 'reproduce: its mutation changes a file its test names, not the fix';

export function isBugGoal(goal: string): boolean {
  return goal.trimStart().startsWith('Bug: ');
}

export function isBugPlan(text: string): boolean {
  const line = text.replace(/\r\n/g, '\n').split('\n').find((l) => l.startsWith('# '));
  return line !== undefined && line.startsWith('# Bug: ');
}

export function bugGoalErrors(goal: string, text: string): string[] {
  return isBugGoal(goal) && !isBugPlan(text) ? [BUG_TITLE_ERROR] : [];
}

// The rules of a bug plan; the plan has read.
function bugPlanErrors(plan: Plan): string[] {
  const crit = plan.criteria.find((c) => c.id === 'reproduce');
  if (crit === undefined) return [BUG_REPRODUCE_ERROR];
  const errors: string[] = [];
  const firstCp = plan.checkpoints[0]?.id;
  const first = plan.tasks.find((t) => t.checkpoint === firstCp);
  if (first === undefined || crit.task !== first.id) errors.push(REPRODUCE_FIRST_ERROR);
  const owner = plan.tasks.find((t) => t.id === crit.task);
  if (owner === undefined || !crit.test.some((s) => owner.owns.includes(s))) errors.push(REPRODUCE_OWNS_ERROR);
  if (crit.test.includes(crit.mutation.file)) errors.push(REPRODUCE_MUTATION_ERROR);
  return errors;
}
