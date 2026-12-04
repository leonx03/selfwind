// The direction of an intake: its shape, the check of a reply, the plain text and the owner's picks.
// Plain functions only: no I/O and no import outside node:.

export type CardState = 'idle' | 'run' | 'wrong';
export interface MiniCard { text: string; state: CardState; progress?: { done: number; total: number } }
export interface Lane { name: string; cards: MiniCard[] }
export interface Picture { label: string; lanes: Lane[] }
export interface OpenPoint { question: string; options: string[]; recommended: number }
export interface Direction {
  title: string; summary: string;
  labels?: { bug: boolean; plans: number }; idea?: string;
  beforeAfter?: { before: Picture; after: Picture };
  in?: string[]; out?: string[]; doneWhen?: string[];
  openPoints?: OpenPoint[]; evidence?: string[]; parts?: string[];
}
export interface Choice { question: string; option: string }

export const DIRECTION_SHAPE: readonly string[] = [
  'The direction is one JSON object. Only title and summary are required; leave out a block you have nothing for. No other key is allowed.',
  '- "title": the idea in at most 8 words. The whole title is at most 80 characters.',
  '- "labels": {"bug": true or false, "plans": the number of plans it becomes, 1 to 9}.',
  '- "idea": the owner\'s own words, as they wrote them, with their line breaks, at most 300 characters. Cut a longer idea at a word and end it with "…".',
  '- "summary": what changes and why, in at most 2 sentences and at most 400 characters.',
  '- "beforeAfter": {"before": picture, "after": picture}, the screen or the flow now and after. A picture is {"label": text, "lanes": 1 to 4 of {"name": text, "cards": 0 to 6 of {"text": at most 40 characters, "state": "idle", "run" or "wrong", "progress": {"done": 0 to total, "total": 1 to 9}, which is optional}}}.',
  '- "in": what the change covers, 1 to 8 lines.',
  '- "out": what it leaves alone, each with its reason, 1 to 8 lines.',
  '- "doneWhen": what the owner runs or sees when it is done, 1 to 8 lines.',
  '- "openPoints": what you do not know, 1 to 6 of {"question": text, "options": 2 to 4 short answers of at most 60 characters each, "recommended": the index from 0 of the option you advise}.',
  '- "evidence": code refs such as src/status.ts:80 and commits such as commit 1a5defb, 1 to 12, each at most 80 characters.',
  '- "parts": only for an idea too big for one plan: the goals it becomes, 2 to 9 lines, in build order.',
  'Every text except idea is one line and in English, with code names in backticks.',
  'A text is at most 300 characters, unless its own line names another limit.',
];

const KEYS = ['title', 'labels', 'idea', 'summary', 'beforeAfter', 'in', 'out', 'doneWhen', 'openPoints', 'evidence', 'parts'];
const REQUIRED = ['title', 'summary'];
const CARD_STATES = ['idle', 'run', 'wrong'];

type Obj = Record<string, unknown>;
type Check = (v: unknown, path: string, errs: string[]) => void;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const at = (path: string, key: string): string => (path === '' ? key : `${path}.${key}`);

function objOf(v: unknown, path: string, errs: string[]): Obj | null {
  if (isObj(v)) return v;
  errs.push(`${path} must be an object`);
  return null;
}

function str(v: unknown, path: string, errs: string[], max = 300, lines = false): void {
  if (typeof v !== 'string') errs.push(`${path} must be text`);
  else if (v.trim() === '') errs.push(`${path} is empty`);
  else if (!lines && /[\r\n]/.test(v)) errs.push(`${path} must be one line`);
  else if (v.length > max) errs.push(`${path} is longer than ${max} characters`);
}

function int(v: unknown, path: string, errs: string[], min: number, max: number): void {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) errs.push(`${path} must be an integer from ${min} to ${max}`);
}

function list(v: unknown, path: string, errs: string[], min: number, max: number, item: Check): void {
  if (!Array.isArray(v)) errs.push(`${path} must be a list`);
  else if (v.length < min || v.length > max) errs.push(`${path} must have ${min} to ${max} items`);
  else v.forEach((x, i) => item(x, `${path}[${i}]`, errs));
}

function field(o: Obj, key: string, path: string, errs: string[], check: Check, optional = false): void {
  const v = o[key];
  if (v === undefined) {
    if (!optional) errs.push(`${at(path, key)} is missing`);
  } else check(v, at(path, key), errs);
}

function known(o: Obj, allowed: string[], path: string, errs: string[]): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) errs.push(`unknown key: ${at(path, k)}`);
}

const title: Check = (v, p, e) => {
  str(v, p, e, 80);
  const n = typeof v === 'string' ? v.trim().split(/\s+/).length : 0;
  if (n > 8) e.push(`${p} has more than 8 words`);
};

const summary: Check = (v, p, e) => {
  str(v, p, e, 400);
  const sentences = typeof v === 'string' ? (v.match(/[.!?](?=\s|$)/g) ?? []).length : 0;
  if (sentences > 2) e.push(`${p} has more than 2 sentences`);
};

const labels: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'bug', p, e, (x, q, f) => { if (typeof x !== 'boolean') f.push(`${q} must be true or false`); });
  field(o, 'plans', p, e, (x, q, f) => int(x, q, f, 1, 9));
  known(o, ['bug', 'plans'], p, e);
};

const progress: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'total', p, e, (x, q, f) => int(x, q, f, 1, 9));
  field(o, 'done', p, e, (x, q, f) => {
    const total = o.total;
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || (typeof total === 'number' && x > total)) f.push(`${q} must be an integer from 0 to total`);
  });
  known(o, ['done', 'total'], p, e);
};

const card: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'text', p, e, (x, q, f) => str(x, q, f, 40));
  field(o, 'state', p, e, (x, q, f) => { if (typeof x !== 'string' || !CARD_STATES.includes(x)) f.push(`${q} must be idle, run or wrong`); });
  field(o, 'progress', p, e, progress, true);
  known(o, ['text', 'state', 'progress'], p, e);
};

const lane: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'name', p, e, str);
  field(o, 'cards', p, e, (x, q, f) => list(x, q, f, 0, 6, card));
  known(o, ['name', 'cards'], p, e);
};

const picture: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'label', p, e, str);
  field(o, 'lanes', p, e, (x, q, f) => list(x, q, f, 1, 4, lane));
  known(o, ['label', 'lanes'], p, e);
};

const beforeAfter: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'before', p, e, picture);
  field(o, 'after', p, e, picture);
  known(o, ['before', 'after'], p, e);
};

const point: Check = (v, p, e) => {
  const o = objOf(v, p, e);
  if (!o) return;
  field(o, 'question', p, e, str);
  field(o, 'options', p, e, (x, q, f) => list(x, q, f, 2, 4, (y, r, g) => str(y, r, g, 60)));
  const n = Array.isArray(o.options) ? o.options.length : 0;
  field(o, 'recommended', p, e, (x, q, f) => { if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= n) f.push(`${q} must be the index of one option`); });
  known(o, ['question', 'options', 'recommended'], p, e);
};

const CHECKS: Record<string, Check> = {
  title,
  labels,
  idea: (v, p, e) => str(v, p, e, 300, true),
  summary,
  beforeAfter,
  in: (v, p, e) => list(v, p, e, 1, 8, str),
  out: (v, p, e) => list(v, p, e, 1, 8, str),
  doneWhen: (v, p, e) => list(v, p, e, 1, 8, str),
  openPoints: (v, p, e) => list(v, p, e, 1, 6, point),
  evidence: (v, p, e) => list(v, p, e, 1, 12, (x, q, f) => str(x, q, f, 80)),
  parts: (v, p, e) => list(v, p, e, 2, 9, str),
};

// The errors of a direction, in the order of KEYS, then the unknown keys. An empty list is a valid direction.
export function checkDirection(value: unknown): string[] {
  if (!isObj(value)) return ['the direction must be an object'];
  const errs: string[] = [];
  for (const key of KEYS) {
    const v = value[key];
    if (v === undefined) {
      if (REQUIRED.includes(key)) errs.push(`${key} is missing`);
    } else CHECKS[key](v, key, errs);
  }
  for (const k of Object.keys(value)) if (!KEYS.includes(k)) errs.push(`unknown key: ${k}`);
  return errs;
}

// Reads a reply: the last ```json block, or the whole reply when it has none.
export function directionOf(text: string): { direction: Direction } | { error: string } {
  if (text.trim() === '') return { error: 'the reply is empty' };
  const lines = text.split('\n');
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].replace(/\r$/, '') !== '```json') continue;
    let end = i + 1;
    while (end < lines.length && lines[end].trim() !== '```') end++;
    if (end === lines.length) return { error: 'the json block is not closed' };
    blocks.push(lines.slice(i + 1, end).join('\n'));
    i = end;
  }
  const body = blocks.length > 0 ? blocks[blocks.length - 1] : text.trim();
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { error: 'the json does not parse' };
  }
  const errs = checkDirection(value);
  return errs.length > 0 ? { error: errs.join('; ') } : { direction: value as Direction };
}

const cardText = (c: MiniCard): string => {
  const progress = c.progress ? ` ${c.progress.done}/${c.progress.total}` : '';
  const state = c.state === 'run' ? ' (running)' : c.state === 'wrong' ? ' (wrong)' : '';
  return `${c.text}${progress}${state}`;
};

const pictureLines = (p: Picture): string[] => [
  p.label,
  ...p.lanes.map((l) => `  ${l.name}: ${l.cards.length > 0 ? l.cards.map(cardText).join(', ') : 'none'}`),
];

// The direction as plain text for a terminal: blocks parted by one empty line, no backtick.
export function directionText(d: Direction): string {
  const groups: string[][] = [];
  const head = [d.title];
  if (d.labels) head.push(`${d.labels.bug ? 'bug, ' : ''}${d.labels.plans} ${d.labels.plans === 1 ? 'plan' : 'plans'}`);
  if (d.idea !== undefined && /[\r\n]/.test(d.idea)) {
    head.push('Your idea:');
    for (const line of d.idea.split(/\r\n|\r|\n/)) {
      const text = line.trimEnd();
      if (text !== '') head.push(`  ${text}`);
    }
  } else if (d.idea !== undefined) head.push(`Your idea: "${d.idea}"`);
  head.push(d.summary);
  groups.push(head);
  if (d.beforeAfter) groups.push([...pictureLines(d.beforeAfter.before), ...pictureLines(d.beforeAfter.after)]);
  if (d.in) groups.push(['In:', ...d.in.map((x) => `  + ${x}`)]);
  if (d.out) groups.push(['Out:', ...d.out.map((x) => `  - ${x}`)]);
  if (d.doneWhen) groups.push(['Done when:', ...d.doneWhen.map((x) => `  [ ] ${x}`)]);
  if (d.openPoints) {
    groups.push([
      'Open points (the planner decides, unless you pick):',
      ...d.openPoints.flatMap((o, i) => [
        `  ${i + 1}. ${o.question}`,
        ...o.options.map((opt, j) => (j === o.recommended ? `     * ${opt} (recommended)` : `     - ${opt}`)),
      ]),
    ]);
  }
  if (d.evidence) groups.push([`Evidence: ${d.evidence.join(', ')}`]);
  if (d.parts) groups.push(['Parts:', ...d.parts.map((x, i) => `  ${i + 1}. ${x}`)]);
  return groups.map((g) => g.join('\n')).join('\n\n').replace(/`/g, '');
}

// Checks the owner's picks against the open points and gives the choices, sorted by point.
export function choicesOf(d: Direction, picks: unknown): { choices: Choice[] } | { error: string } {
  if (!Array.isArray(picks)) return { error: 'choices must be a list' };
  const points = d.openPoints ?? [];
  const seen = new Set<number>();
  const picked: { point: number; option: number }[] = [];
  for (let i = 0; i < picks.length; i++) {
    const n = i + 1;
    const pick = picks[i];
    const shaped = isObj(pick) && Object.keys(pick).sort().join(',') === 'option,point'
      && Number.isInteger(pick.point) && Number.isInteger(pick.option);
    if (!shaped) return { error: `choice ${n} must be {point, option}` };
    const p = pick as { point: number; option: number };
    if (p.point < 0 || p.point >= points.length) return { error: `choice ${n}: no open point ${p.point}` };
    const op = points[p.point];
    if (p.option < 0 || p.option >= op.options.length) return { error: `choice ${n}: open point ${p.point} has no option ${p.option}` };
    if (seen.has(p.point)) return { error: `choice ${n}: open point ${p.point} is picked twice` };
    seen.add(p.point);
    picked.push({ point: p.point, option: p.option });
  }
  picked.sort((a, b) => a.point - b.point);
  return {
    choices: picked.map(({ point, option }) => ({
      question: points[point].question,
      option: points[point].options[option],
    })),
  };
}
