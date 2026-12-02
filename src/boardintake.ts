// The intake of the board: a direction for an idea, the yes or the correction, and the goals written down by the daemon.
// Two one-shot read-only sessions run without a terminal. The daemon writes the goals with startGoal.

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSession } from './adapters/claude-code.ts';
import type { SessionResult } from './adapters/claude-code.ts';
import { bodyOf } from './cmd/plan.ts';
import { startGoal } from './cmd/start.ts';
import { fence } from './brief.ts';
import { modelsOf, readConfig } from './config.ts';
import { append, ledgerFile, read } from './ledger.ts';
import { readRepos, sameRepo } from './repos.ts';
import type { Start } from './run.ts';
import { loadSeats, pickSeat, seatFile } from './seats.ts';
import type { Seat } from './seats.ts';

export type IntakeState = 'reading' | 'waiting' | 'writing' | 'started' | 'failed';
export interface Intake { id: string; repo: string; idea: string; state: IntakeState; direction: string | null; correction: string | null; plans: string[]; reason: string | null; at: number }
export type IntakeReply = { ok: true; said: string; id: string } | { ok: false; reason: string };

export const IDEA_MAX = 20000;
export const MAX_GOALS = 10;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATES: readonly string[] = ['reading', 'waiting', 'writing', 'started', 'failed'];
const ID_RE = /^[0-9a-f]{12}$/;
const HOUR_MS = 60 * 60 * 1000;

const BOARD_FIRST = [
  'The human is not in a terminal: they read your reply on the board of Selfwind and answer there. There is no start command in this session.',
  '',
  'Do step 1 now and nothing more: reply with the direction alone, under the six headings of step 1, as plain text. Selfwind shows it to the human as it is and waits for their yes or their correction. Your tools only read: run no command and write no file.',
].join('\n');

const BOARD_SECOND = 'The human said yes on the board of Selfwind. Do step 2 now. Step 3 is not yours: there is no start command in this session, and Selfwind writes each goal down as selfwind start does, in the order you give. Reply with one fenced block with the info word json and nothing else: a list of strings, one goal per string, in build order.';

export function intakeFile(home: string): string {
  return join(home, '.selfwind', 'intake.json');
}

function isRec(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function keysOf(v: Record<string, unknown>): string {
  return Object.keys(v).sort().join(',');
}

function shaped(v: unknown): v is Intake {
  if (!isRec(v)) return false;
  const nullable = (x: unknown): boolean => x === null || typeof x === 'string';
  return typeof v.id === 'string' && ID_RE.test(v.id)
    && typeof v.repo === 'string' && typeof v.idea === 'string'
    && typeof v.state === 'string' && STATES.includes(v.state)
    && nullable(v.direction) && nullable(v.correction) && nullable(v.reason)
    && Array.isArray(v.plans) && v.plans.every((p) => typeof p === 'string')
    && typeof v.at === 'number' && Number.isFinite(v.at);
}

export function readIntakes(home: string): Intake[] {
  const file = intakeFile(home);
  if (!existsSync(file)) return [];
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error('intake.json is not a list');
  }
  if (!Array.isArray(data)) throw new Error('intake.json is not a list');
  return data.filter(shaped);
}

export function writeIntakes(home: string, list: Intake[]): void {
  const file = intakeFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`);
  renameSync(tmp, file);
}

function skillBody(): string {
  return bodyOf(readFileSync(join(ROOT, 'skills', 'plan', 'SKILL.md'), 'utf8'));
}

export function directionPrompt(root: string, idea: string): string {
  return [
    skillBody(), '', '# Session brief', '',
    '## Idea', '', fence(idea), '',
    '## This repo', '', `- Root: ${root}`, '',
    '## On the board', '', BOARD_FIRST, '',
  ].join('\n');
}

export function goalsPrompt(root: string, idea: string, direction: string, correction: string | null): string {
  const answer = correction === null
    ? ['Yes to this direction.']
    : ['A correction, which is a yes to the corrected direction:', '', fence(correction)];
  return [
    skillBody(), '', '# Session brief', '',
    '## Idea', '', fence(idea), '',
    '## This repo', '', `- Root: ${root}`, '',
    '## The direction you gave', '', fence(direction), '',
    '## The answer of the human', '', ...answer, '',
    '## On the board', '', BOARD_SECOND, '',
  ].join('\n');
}

export function parseGoals(text: string): { goals: string[] } | { error: string } {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let body: string | null = null;
  for (let i = 0; i < lines.length && body === null; i++) {
    if (lines[i] !== '```json') continue;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j] === '```') {
        body = lines.slice(i + 1, j).join('\n');
        break;
      }
    }
  }
  if (body === null) return { error: 'no json block' };
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return { error: 'the json block does not parse' };
  }
  if (!Array.isArray(data) || data.length < 1 || data.length > MAX_GOALS || !data.every((g) => typeof g === 'string')) {
    return { error: `the goals must be a list of 1 to ${MAX_GOALS} texts` };
  }
  const goals = data as string[];
  for (let n = 0; n < goals.length; n++) {
    if (goals[n].trim() === '') return { error: `goal ${n + 1} is empty` };
  }
  for (let n = 0; n < goals.length; n++) {
    if (/[\r\n]/.test(goals[n])) return { error: `goal ${n + 1} holds a line break` };
  }
  return { goals: goals.map((g) => g.trim()) };
}

export interface IntakeDeps { home: string; wake: () => void; log?: (line: string) => void; start?: Start; seats?: Seat[]; now?: () => number; newId?: () => string }
export interface IntakeDesk {
  begin(body: unknown): IntakeReply;
  reply(body: unknown): IntakeReply;
  cancel(body: unknown): IntakeReply;
  recover(): void;
  idle(): Promise<void>;
}

type Ran = { r: SessionResult } | { stop: string };

function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

export function intakeDesk(deps: IntakeDeps): IntakeDesk {
  const home = deps.home;
  const start: Start = deps.start ?? startSession;
  const now = deps.now ?? (() => Date.now());
  const newId = deps.newId ?? (() => randomBytes(6).toString('hex'));
  const log = deps.log ?? (() => {});
  const running = new Set<Promise<void>>();

  const refuse = (reason: string): IntakeReply => ({ ok: false, reason });

  function spawn(job: () => Promise<void>): void {
    const p: Promise<void> = job()
      .catch((e: unknown) => { log(`intake: ${(e as Error).message}`); })
      .finally(() => { running.delete(p); });
    running.add(p);
  }

  // One read, one change, one write. Null when the record is gone.
  function change(id: string, fn: (r: Intake) => Intake): Intake | null {
    const list = readIntakes(home);
    const i = list.findIndex((r) => r.id === id);
    if (i < 0) return null;
    list[i] = fn(list[i]);
    writeIntakes(home, list);
    return list[i];
  }

  // One session of the intake: the config and the seats, the first seat that is free, one ledger line for each session.
  async function runTurn(root: string, prompt: string, id: string): Promise<Ran> {
    const { config, errors } = readConfig(root);
    if (config === null || errors.length > 0) return { stop: `the config of ${root} cannot be read: ${errors.join('; ')}` };
    let seats: Seat[];
    if (deps.seats !== undefined) {
      seats = deps.seats;
    } else {
      const file = seatFile(home);
      const loaded = loadSeats(existsSync(file) ? readFileSync(file, 'utf8') : null);
      if (loaded.errors.length > 0) return { stop: `the seats cannot be read: ${loaded.errors.join('; ')}` };
      seats = loaded.seats;
    }
    const [model, effort] = modelsOf(config, 'intake')[0];
    const ledger = ledgerFile(root);
    for (;;) {
      const picked = pickSeat(seats, read(ledger), now(), config.window_ms);
      if (!('seat' in picked)) return { stop: `every seat is at its limit until ${new Date(picked.waitUntil).toISOString()}` };
      const seat = picked.seat;
      const at = now();
      let r: SessionResult;
      try {
        r = await start({ prompt, cwd: root, model, effort, role: 'lead', seat: { name: seat.name, dir: seat.dir }, deadlineMs: config.deadlines.plan });
      } catch (e) {
        return { stop: (e as Error).message };
      }
      const u = r.usage;
      append(ledger, {
        kind: 'session', at, plan: '', checkpoint: '', task: id, role: 'intake', seat: seat.name, model, effort,
        in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      });
      if (!r.limited) return { r };
      append(ledger, { kind: 'limit', at: now(), seat: seat.name, until: r.resetAt ?? now() + HOUR_MS });
    }
  }

  async function readDirection(rec: Intake): Promise<void> {
    const ran = await runTurn(rec.repo, directionPrompt(rec.repo, rec.idea), rec.id);
    let done: { direction: string } | { reason: string };
    if ('stop' in ran) {
      done = { reason: ran.stop };
    } else if (!ran.r.ok) {
      done = { reason: `the intake session ended with ${outcomeOf(ran.r)}` };
    } else {
      const text = ran.r.text.trim();
      done = text === '' ? { reason: 'the intake session gave no direction' } : { direction: text };
    }
    const updated = change(rec.id, (cur) => ('direction' in done
      ? { ...cur, state: 'waiting', direction: done.direction, reason: null }
      : { ...cur, state: 'failed', reason: done.reason }));
    if (updated === null) {
      log(`intake ${rec.id}: cancelled while it read`);
      return;
    }
    log(updated.state === 'waiting' ? `intake ${rec.id}: waiting for a yes` : `intake ${rec.id}: failed: ${updated.reason}`);
  }

  async function writeGoals(rec: Intake, correction: string | null): Promise<void> {
    const back = (reason: string): void => {
      if (change(rec.id, (cur) => ({ ...cur, state: 'waiting', reason })) !== null) log(`intake ${rec.id}: ${reason}`);
    };
    const ran = await runTurn(rec.repo, goalsPrompt(rec.repo, rec.idea, rec.direction ?? '', correction), rec.id);
    if ('stop' in ran) return back(`the goals did not come back: ${ran.stop}`);
    if (!ran.r.ok) return back(`the goals did not come back: the session ended with ${outcomeOf(ran.r)}`);
    const got = parseGoals(ran.r.text);
    if ('error' in got) return back(`the goals did not come back: ${got.error}`);
    const plans: string[] = [];
    try {
      for (const goal of got.goals) plans.push((await startGoal({ root: rec.repo, goal })).plan);
    } catch (e) {
      // Goals already written for this reply are taken back, so a yes again writes them once.
      for (const plan of plans) rmSync(join(rec.repo, 'plans', `${plan}.goal.txt`), { force: true });
      return back(`the goals did not come back: ${(e as Error).message}`);
    }
    const updated = change(rec.id, (cur) => ({ ...cur, state: 'started', plans, reason: null }));
    if (updated === null) return;
    log(`intake ${rec.id}: started ${plans.join(', ')}`);
    deps.wake();
  }

  return {
    begin(body: unknown): IntakeReply {
      if (!isRec(body) || keysOf(body) !== 'idea,repo' || typeof body.repo !== 'string' || typeof body.idea !== 'string') {
        return refuse('the request names repo and idea');
      }
      const posted = body.repo;
      const idea = body.idea.trim();
      if (idea === '') return refuse('an idea is needed');
      if (idea.length > IDEA_MAX) return refuse(`the idea is longer than ${IDEA_MAX} characters`);
      let repos;
      try {
        repos = readRepos(home);
      } catch (e) {
        return refuse(`cannot read the repo list: ${(e as Error).message}`);
      }
      const listed = repos.find((r) => sameRepo(r.path, posted));
      if (listed === undefined) return refuse(`not on the repo list: ${posted}`);
      let list: Intake[];
      try {
        list = readIntakes(home);
      } catch (e) {
        return refuse(`cannot read the directions: ${(e as Error).message}`);
      }
      const rec: Intake = { id: newId(), repo: listed.path, idea, state: 'reading', direction: null, correction: null, plans: [], reason: null, at: now() };
      writeIntakes(home, [...list, rec]);
      log(`intake ${rec.id} in ${rec.repo}: reading`);
      spawn(() => readDirection(rec));
      return { ok: true, said: `reading ${basename(rec.repo)} for the direction of ${rec.id}`, id: rec.id };
    },

    reply(body: unknown): IntakeReply {
      const shape = 'the request names id and either yes or correction';
      if (!isRec(body)) return refuse(shape);
      const keys = keysOf(body);
      const yes = keys === 'id,yes' && body.yes === true;
      const corr = keys === 'correction,id' && typeof body.correction === 'string';
      if (!yes && !corr) return refuse(shape);
      const id = body.id;
      if (typeof id !== 'string' || !ID_RE.test(id)) return refuse(`invalid id: ${String(id)}`);
      let correction: string | null = null;
      if (corr) {
        const text = (body.correction as string).trim();
        if (text === '') return refuse('a correction needs a text');
        if (text.length > IDEA_MAX) return refuse(`the correction is longer than ${IDEA_MAX} characters`);
        correction = text;
      }
      let list: Intake[];
      try {
        list = readIntakes(home);
      } catch (e) {
        return refuse(`cannot read the directions: ${(e as Error).message}`);
      }
      const rec = list.find((r) => r.id === id);
      if (rec === undefined) return refuse(`no direction ${id}`);
      if (rec.state !== 'waiting') return refuse(`${id} is ${rec.state}, not waiting for a yes`);
      const writing = change(id, (cur) => ({ ...cur, state: 'writing', correction, reason: null }));
      if (writing === null) return refuse(`no direction ${id}`);
      log(`intake ${id}: writing the goals`);
      spawn(() => writeGoals(writing, correction));
      return { ok: true, said: `writing the goals of ${id}`, id };
    },

    cancel(body: unknown): IntakeReply {
      if (!isRec(body) || keysOf(body) !== 'id') return refuse('the request names id');
      const id = body.id;
      if (typeof id !== 'string' || !ID_RE.test(id)) return refuse(`invalid id: ${String(id)}`);
      let list: Intake[];
      try {
        list = readIntakes(home);
      } catch (e) {
        return refuse(`cannot read the directions: ${(e as Error).message}`);
      }
      const rec = list.find((r) => r.id === id);
      if (rec === undefined) return refuse(`no direction ${id}`);
      if (rec.state === 'writing') return refuse(`${id} is writing its goals; wait until they are written`);
      writeIntakes(home, list.filter((r) => r.id !== id));
      return { ok: true, said: rec.state === 'started' ? `closed ${id}` : `cancelled ${id}: nothing started`, id };
    },

    recover(): void {
      let list: Intake[];
      try {
        list = readIntakes(home);
      } catch (e) {
        log(`intake: cannot read the directions: ${(e as Error).message}`);
        return;
      }
      let changed = false;
      const next = list.map((r): Intake => {
        if (r.state === 'reading') {
          changed = true;
          return { ...r, state: 'failed', reason: 'the daemon stopped while it read the repo: bring the idea in again' };
        }
        if (r.state === 'writing') {
          changed = true;
          return { ...r, state: 'waiting', reason: 'the daemon stopped before the goals were written: say yes again' };
        }
        return r;
      });
      if (changed) writeIntakes(home, next);
    },

    async idle(): Promise<void> {
      while (running.size > 0) await Promise.all([...running]);
    },
  };
}
