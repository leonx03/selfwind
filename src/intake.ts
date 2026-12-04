// The intake without a terminal: a direction for an idea, read by a session and kept on disk in the home.
// The owner answers on the board; one more session turns the yes into goals, and the daemon writes them down.

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSession } from './adapters/claude-code.ts';
import type { SessionResult } from './adapters/claude-code.ts';
import { startGoal } from './cmd/start.ts';
import { attachmentsDir, listImages, readImages, saveImages, withImages } from './attachments.ts';
import { bodyOf } from './cmd/plan.ts';
import { fence } from './brief.ts';
import { choicesOf, directionOf, DIRECTION_SHAPE } from './direction.ts';
import type { Choice } from './direction.ts';
import { modelsOf, readConfig } from './config.ts';
import type { Config } from './config.ts';
import { append, ledgerFile, read } from './ledger.ts';
import type { Start } from './run.ts';
import { LANGUAGES, readLanguage } from './language.ts';
import type { Language } from './language.ts';
import { readRepos, sameRepo } from './repos.ts';
import { limitLine, loadSeats, pickModel, seatFile } from './seats.ts';
import type { Seat } from './seats.ts';

export type IntakeAction = 'list' | 'new' | 'yes' | 'cancel' | 'retry';
export type IntakeState = 'running' | 'waiting' | 'writing' | 'started' | 'failed';
export interface Intake { id: string; repo: string; idea: string; state: IntakeState; direction: string | null; answer: string | null; choices?: Choice[]; plans: string[]; error: string | null; at: number }
export interface IntakeRepo { path: string; name: string }
export type IntakeReply =
  | { ok: true; repos: IntakeRepo[]; intakes: Intake[] }
  | { ok: true; intake: Intake }
  | { ok: true; removed: string }
  | { ok: false; reason: string };
export type IntakeStart = (opts: Parameters<Start>[0] & { signal?: AbortSignal }) => Promise<SessionResult>;
export interface IntakeDeps { wake: () => void; start?: IntakeStart; seats?: Seat[]; now?: () => number; sleep?: (ms: number) => Promise<void>; signal?: AbortSignal; log?: (line: string) => void }
export interface IntakeResolved { wake: () => void; start: IntakeStart; seats: Seat[]; now: () => number; sleep: (ms: number) => Promise<void>; signal: AbortSignal | undefined; log: (line: string) => void; language: Language }

export const MAX_IDEA = 8000;

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_GOALS = 9;
const STATES: readonly string[] = ['running', 'waiting', 'writing', 'started', 'failed'];
const BOARD_FIRST = [
  'This session runs for the board, not in a terminal. It replaces step 3 and the rule about a human who is not there: there is no start command, no command is run, and no file is written.',
  'Do step 1 only.',
  'Write the direction in English, whatever language the idea is in.',
  'Reply with the direction as one fenced block with the info word json, and nothing else.',
  'The owner answers with a yes, a correction or a cancel, and a later session gets that answer.',
  'A line `Image: <path>` in the idea names a screenshot of the owner: read that file with Read.',
  '## Direction shape',
  '',
  ...DIRECTION_SHAPE,
];
const BOARD_GOALS = [
  "Step 1 is done. Change the direction by the owner's correction when there is one, and go on with step 2.",
  'Reply with one fenced block with the info word json, holding the goals as a list of strings in build order, and nothing else.',
  'Run no command: Selfwind writes each goal down.',
  'Leave the `Image: ` lines out of the goals: Selfwind adds the images of the idea to each goal.',
  "Put each of the owner's choices into its goal as `Owner choice: <the question> <the option>.`, and each open point the owner did not pick as `Open point for the planner: <the point>.`",
  'Write every goal in English, whatever language the direction, the answer and the choices are in.',
];

const running = new Set<Promise<void>>();

class Refusal extends Error {}

export function intakeFile(home: string): string {
  return join(home, '.selfwind', 'intake.json');
}

// The file as it is, every record in it; throws when it is not a JSON list.
function readRaw(home: string): unknown[] {
  const file = intakeFile(home);
  if (!existsSync(file)) return [];
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`cannot read ${file}: ${(e as Error).message}`);
  }
  if (!Array.isArray(value)) throw new Error(`${file} is not a JSON list`);
  return value;
}

function writeRaw(home: string, list: unknown[]): void {
  const file = intakeFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`);
  renameSync(tmp, file);
}

function isChoice(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return typeof c.question === 'string' && typeof c.option === 'string';
}

function isIntake(value: unknown): value is Intake {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.repo === 'string' && typeof r.idea === 'string'
    && typeof r.state === 'string' && STATES.includes(r.state)
    && (r.direction === null || typeof r.direction === 'string')
    && (r.answer === null || typeof r.answer === 'string')
    && (r.choices === undefined || (Array.isArray(r.choices) && r.choices.every(isChoice)))
    && (r.error === null || typeof r.error === 'string')
    && Array.isArray(r.plans) && r.plans.every((p) => typeof p === 'string')
    && typeof r.at === 'number';
}

export function readIntakes(home: string): Intake[] {
  return readRaw(home).filter(isIntake);
}

// Reads the file again, changes it, and writes it only when the change differs from what was read.
function mutate(home: string, change: (list: unknown[]) => void): void {
  const list = readRaw(home);
  const before = JSON.stringify(list);
  change(list);
  if (JSON.stringify(list) !== before) writeRaw(home, list);
}

function patchRecord(home: string, id: string, fields: Partial<Intake>): Intake | null {
  let found: Intake | null = null;
  mutate(home, (list) => {
    const at = list.findIndex((x) => isIntake(x) && x.id === id);
    if (at < 0) return;
    found = { ...(list[at] as Intake), ...fields };
    list[at] = found;
  });
  return found;
}

function seatsOf(home: string): Seat[] {
  const file = seatFile(home);
  const { seats, errors } = loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if (errors.length > 0) throw new Error(errors.join('; '));
  return seats;
}

export function intakeDeps(home: string, deps: IntakeDeps): IntakeResolved {
  return {
    wake: deps.wake,
    start: deps.start ?? startSession,
    seats: deps.seats ?? seatsOf(home),
    now: deps.now ?? Date.now,
    sleep: deps.sleep ?? ((ms: number) => new Promise<void>((done) => { setTimeout(done, ms); })),
    signal: deps.signal,
    log: deps.log ?? (() => {}),
    language: readLanguage(home),
  };
}

// The note of the direction prompt for a language other than English; English adds nothing.
export function directionLanguage(language: Language): string {
  if (language === 'en') return '';
  const name = LANGUAGES[language];
  return `\n## Language\n\nThe owner reads ${name}. Write every text of the direction in ${name}, except the idea, which stays as the owner wrote it; this replaces the English that the lines above ask for. Code names stay as they are.\n`;
}

function skillText(): string {
  return bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan', 'SKILL.md'), 'utf8'));
}

function briefOf(root: string, idea: string): string[] {
  return ['# Session brief', '', '## Idea', '', fence(idea), '', '## This repo', '', `- Root: ${root}`, ''];
}

export function boardOpening(root: string, idea: string): string {
  return `${skillText()}\n\n${[...briefOf(root, idea), '## On the board', '', ...BOARD_FIRST].join('\n')}\n`;
}

export function goalsPrompt(root: string, idea: string, direction: string, answer: string | null, choices: Choice[] = []): string {
  const owner = answer === null ? 'Yes.' : `A correction, which is a yes to the corrected direction:\n\n${fence(answer)}`;
  const parts = [
    ...briefOf(root, idea),
    '## Your direction',
    '',
    fence(direction),
    '',
    "## The owner's answer",
    '',
    owner,
    '',
    ...(choices.length > 0 ? ["## The owner's choices", '', ...choices.map((c) => `- ${c.question} Picked: ${c.option}`), ''] : []),
    '## On the board',
    '',
    ...BOARD_GOALS,
  ];
  return `${skillText()}\n\n${parts.join('\n')}\n`;
}

// The goals of a reply: the last fenced block with the info word json, read as a list of 1 to 9 single-line strings.
export function goalsOf(text: string): { goals: string[] } | { error: string } {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let body: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (!/^```json\s*$/.test(lines[i])) continue;
    const end = lines.findIndex((line, k) => k > i && /^```\s*$/.test(line));
    if (end < 0) return { error: 'the json block is not closed' };
    body = lines.slice(i + 1, end).join('\n');
    i = end;
  }
  if (body === null) return { error: 'no json block' };
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { error: 'the json block does not parse' };
  }
  if (!Array.isArray(value)) return { error: 'the json block is not a list' };
  if (value.length === 0) return { error: 'the list is empty' };
  if (value.length > MAX_GOALS) return { error: `the list has more than ${MAX_GOALS} goals` };
  const goals: string[] = [];
  for (let k = 0; k < value.length; k++) {
    const item = value[k];
    if (typeof item !== 'string') return { error: `goal ${k + 1} is not a string` };
    const goal = item.trim();
    if (goal === '') return { error: `goal ${k + 1} is blank` };
    if (/[\r\n]/.test(goal)) return { error: `goal ${k + 1} holds a line break` };
    goals.push(goal);
  }
  return { goals };
}

// Settles what the last daemon left behind: a running record failed, a writing record waits for the yes again.
export function recoverIntakes(home: string): void {
  mutate(home, (list) => {
    list.forEach((x, i) => {
      if (!isIntake(x)) return;
      if (x.state === 'running') list[i] = { ...x, state: 'failed', error: 'the daemon stopped while the intake ran' };
      else if (x.state === 'writing') list[i] = { ...x, state: 'waiting', error: 'the daemon stopped before the goals were written; give the yes again' };
    });
  });
}

function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

function configOf(root: string): Config {
  const { config, errors } = readConfig(root);
  if (config === null || errors.length > 0) throw new Refusal(errors.join('; ') || 'the config cannot be read');
  return config;
}

// Waits for a timer or for the abort, whichever comes first.
function waitFor(d: IntakeResolved, ms: number): Promise<void> {
  return new Promise<void>((resolveWait) => {
    const signal = d.signal;
    const done = (): void => {
      signal?.removeEventListener('abort', done);
      resolveWait();
    };
    signal?.addEventListener('abort', done, { once: true });
    d.sleep(ms).then(done);
  });
}

// One intake session on a free seat, as carry runs a plan session. 'aborted' when the signal ends it first.
async function runSession(root: string, id: string, prompt: string, d: IntakeResolved): Promise<SessionResult | 'aborted'> {
  const config = configOf(root);
  const models = modelsOf(config, 'intake');
  const ledger = ledgerFile(root);
  for (;;) {
    if (d.signal?.aborted) return 'aborted';
    let picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models, 0);
    while (!('seat' in picked)) {
      await waitFor(d, Math.max(0, picked.waitUntil - d.now()));
      if (d.signal?.aborted) return 'aborted';
      picked = pickModel(d.seats, read(ledger), d.now(), config.window_ms, models, 0);
    }
    const seat = picked.seat;
    const [model, effort] = models[picked.level];
    const at = d.now();
    const r = await d.start({ prompt, cwd: root, model, effort, role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs: config.deadlines.plan, signal: d.signal });
    const u = r.usage;
    append(ledger, {
      kind: 'session', at, plan: '', checkpoint: '', task: id, role: 'intake', seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
    });
    if (!r.limited) return r;
    append(ledger, limitLine(seat.name, model, r, d.now()));
  }
}

// Changes a record and logs its new state. A record that is gone is logged as dropped and gives null.
function settle(home: string, root: string, id: string, fields: Partial<Intake>, d: IntakeResolved): Intake | null {
  const next = patchRecord(home, id, fields);
  if (next === null) {
    d.log(`intake ${id} ${root}: dropped, the record is gone`);
    return null;
  }
  if (next.state === 'waiting') d.log(`intake ${id} ${root}: waiting for the yes${next.error === null ? '' : `: ${next.error}`}`);
  else if (next.state === 'started') d.log(`intake ${id} ${root}: started ${next.plans.join(', ')}`);
  else if (next.state === 'failed') d.log(`intake ${id} ${root}: failed: ${next.error}`);
  return next;
}

// The direction of an idea: one session, and one more when its reply does not pass the check.
async function direction(home: string, root: string, id: string, idea: string, d: IntakeResolved): Promise<void> {
  const prompt = boardOpening(root, idea) + directionLanguage(d.language);
  const first = await runSession(root, id, prompt, d);
  if (first === 'aborted' || d.signal?.aborted) return;
  if (!first.ok) {
    settle(home, root, id, { state: 'failed', error: `the intake session ended with ${outcomeOf(first)}` }, d);
    return;
  }
  let got = directionOf(first.text);
  if ('error' in got) {
    const again = await runSession(root, id, `${prompt}\n## Your last reply\n\nIt did not pass the check: ${got.error}\n\nReply again with the whole direction in one fenced block with the info word json, and nothing else.\n`, d);
    if (again === 'aborted' || d.signal?.aborted) return;
    if (!again.ok) {
      settle(home, root, id, { state: 'failed', error: `the intake session ended with ${outcomeOf(again)}` }, d);
      return;
    }
    got = directionOf(again.text);
    if ('error' in got) {
      settle(home, root, id, { state: 'failed', error: `the direction does not pass the check: ${got.error}` }, d);
      return;
    }
  }
  settle(home, root, id, { state: 'waiting', direction: JSON.stringify(got.direction), error: null }, d);
}

// The full paths of the images an intake kept under its folder.
function intakeImages(rec: Intake): string[] {
  const id = `intake-${rec.id}`;
  const dir = attachmentsDir(rec.repo, id);
  return listImages(rec.repo, id).map((name) => join(dir, name));
}

async function goals(home: string, root: string, rec: Intake, d: IntakeResolved): Promise<void> {
  const prompt = goalsPrompt(root, rec.idea, rec.direction ?? '', rec.answer, rec.choices ?? []);
  const r = await runSession(root, rec.id, prompt, d);
  if (r === 'aborted' || d.signal?.aborted) return;
  if (readIntakes(home).every((x) => x.id !== rec.id)) {
    d.log(`intake ${rec.id} ${root}: dropped, the record is gone`);
    return;
  }
  if (!r.ok) {
    settle(home, root, rec.id, { state: 'waiting', error: `the goals session ended with ${outcomeOf(r)}; give the yes again` }, d);
    return;
  }
  const got = goalsOf(r.text);
  if ('error' in got) {
    settle(home, root, rec.id, { state: 'waiting', error: got.error }, d);
    return;
  }
  const plans: string[] = [];
  const images = intakeImages(rec);
  for (const goal of got.goals) {
    try {
      plans.push((await startGoal({ root, goal, images })).plan);
    } catch (e) {
      settle(home, root, rec.id, { state: 'failed', error: (e as Error).message, plans }, d);
      return;
    }
  }
  settle(home, root, rec.id, { state: 'started', plans, error: null }, d);
  d.wake();
}

function background(d: IntakeResolved, root: string, id: string, work: () => Promise<void>): void {
  const task: Promise<void> = work()
    .catch((e) => { d.log(`intake ${id} ${root}: ${(e as Error).message}`); })
    .finally(() => { running.delete(task); });
  running.add(task);
}

// Resolves when every background run of an intake has settled.
export async function intakesIdle(): Promise<void> {
  while (running.size > 0) await Promise.allSettled([...running]);
}

// Checks that a body holds exactly the required strings and the optional ones it has.
function strings(body: unknown, required: string[], optional: string[] = []): Record<string, string> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refusal('the body is not a JSON object');
  const obj = body as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!required.includes(key) && !optional.includes(key)) throw new Refusal(`unknown key: ${key}`);
  }
  const out: Record<string, string> = {};
  for (const key of [...required, ...optional]) {
    if (obj[key] === undefined) {
      if (required.includes(key)) throw new Refusal(`${key} is missing`);
      continue;
    }
    if (typeof obj[key] !== 'string') throw new Refusal(`${key} must be a string`);
    out[key] = obj[key] as string;
  }
  return out;
}

// Takes the picks out of a yes, so that the rest is checked alone.
function withoutChoices(body: unknown): { rest: unknown; picks: unknown } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { rest: body, picks: undefined };
  const { choices, ...rest } = body as Record<string, unknown>;
  return { rest, picks: choices };
}

// The owner's picks as choices of the stored direction. No picks give an empty list.
function choicesFor(rec: Intake, picks: unknown): Choice[] {
  if (picks === undefined || (Array.isArray(picks) && picks.length === 0)) return [];
  const got = directionOf(rec.direction ?? '');
  if ('error' in got || !got.direction.openPoints?.length) throw new Refusal('the direction has no open points');
  const picked = choicesOf(got.direction, picks);
  if ('error' in picked) throw new Refusal(picked.error);
  return picked.choices;
}

function textOf(text: string, label: string): string {
  const trimmed = text.trim();
  if (trimmed === '') throw new Refusal(`the ${label} is empty`);
  if (trimmed.length > MAX_IDEA) throw new Refusal(`the ${label} is longer than ${MAX_IDEA} characters`);
  return trimmed;
}

// Answers one request of the board. Writes nothing on a refusal; a session runs in the background.
export async function boardIntake(home: string, action: IntakeAction, body: unknown, deps: IntakeDeps): Promise<IntakeReply> {
  try {
    if (action === 'list') {
      strings(body, []);
      return {
        ok: true,
        repos: readRepos(home).map((r) => ({ path: r.path, name: basename(r.path) })),
        intakes: readIntakes(home),
      };
    }
    if (action === 'new') {
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refusal('the body is not a JSON object');
      const { images: rawImages, ...rest } = body as Record<string, unknown>;
      const f = strings(rest, ['repo', 'idea']);
      const images = readImages(rawImages);
      const d = intakeDeps(home, deps);
      const typed = textOf(f.idea, 'idea');
      const listed = readRepos(home).find((r) => sameRepo(r.path, f.repo));
      if (listed === undefined) throw new Refusal(`not a listed repo: ${f.repo}`);
      configOf(listed.path);
      const id = randomBytes(6).toString('hex');
      const paths = images.length > 0 ? saveImages(listed.path, `intake-${id}`, 'idea', images) : [];
      const idea = withImages(typed, paths);
      const rec: Intake = {
        id, repo: listed.path, idea, state: 'running',
        direction: null, answer: null, plans: [], error: null, at: d.now(),
      };
      mutate(home, (list) => { list.push(rec); });
      background(d, listed.path, rec.id, () => direction(home, listed.path, rec.id, idea, d));
      return { ok: true, intake: rec };
    }
    if (action === 'yes') {
      const { rest, picks } = withoutChoices(body);
      const f = strings(rest, ['id'], ['correction']);
      const d = intakeDeps(home, deps);
      const rec = readIntakes(home).find((x) => x.id === f.id);
      if (rec === undefined) throw new Refusal(`no intake ${f.id}`);
      if (rec.state !== 'waiting') throw new Refusal(`the intake ${f.id} does not wait for a yes`);
      const answer = f.correction === undefined ? null : textOf(f.correction, 'correction');
      const choices = choicesFor(rec, picks);
      const next = patchRecord(home, rec.id, { state: 'writing', answer, choices, error: null });
      if (next === null) throw new Refusal(`no intake ${f.id}`);
      background(d, rec.repo, rec.id, () => goals(home, rec.repo, next, d));
      return { ok: true, intake: next };
    }
    if (action === 'cancel') {
      const f = strings(body, ['id']);
      let found = false;
      mutate(home, (list) => {
        const at = list.findIndex((x) => isIntake(x) && x.id === f.id);
        if (at < 0) return;
        list.splice(at, 1);
        found = true;
      });
      if (!found) throw new Refusal(`no intake ${f.id}`);
      return { ok: true, removed: f.id };
    }
    if (action === 'retry') {
      const f = strings(body, ['id']);
      const d = intakeDeps(home, deps);
      const rec = readIntakes(home).find((x) => x.id === f.id);
      if (rec === undefined) throw new Refusal(`no intake ${f.id}`);
      if (rec.state !== 'failed') throw new Refusal(`the intake ${f.id} has not failed`);
      if (rec.plans.length > 0) throw new Refusal(`the intake ${f.id} already started ${rec.plans.join(', ')}`);
      const listed = readRepos(home).find((r) => sameRepo(r.path, rec.repo));
      if (listed === undefined) throw new Refusal(`not a listed repo: ${rec.repo}`);
      configOf(listed.path);
      const next = patchRecord(home, rec.id, {
        state: 'running', direction: null, answer: null, choices: [], error: null, at: d.now(),
      });
      if (next === null) throw new Refusal(`no intake ${f.id}`);
      background(d, listed.path, next.id, () => direction(home, listed.path, next.id, next.idea, d));
      return { ok: true, intake: next };
    }
    throw new Refusal(`unknown action: ${String(action)}`);
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}
