// The review of a new plan before its build. One fresh session with read-only tools reads the plan once,
// with the files its tasks own in its prompt. When it fails the plan, a lead rewrites it once. The build starts either way:
// the review is a filter, the proof and the review of each checkpoint stay the gates.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from './adapters/claude-code.ts';
import { checkNewPlan, isBugPlan, readQuestions, readReply } from './align.ts';
import { fence, planFixBrief, planReviewBrief } from './brief.ts';
import { bodyOf } from './cmd/plan.ts';
import { modelsOf } from './config.ts';
import type { Config } from './config.ts';
import { append, modelTime, read } from './ledger.ts';
import { loadPlan } from './plan.ts';
import { appendPrinciples, principlesIndex } from './principles.ts';
import { skillBody } from './run.ts';
import type { Start } from './run.ts';
import { limitLine, pickModel } from './seats.ts';
import type { Seat } from './seats.ts';
import { branchName, git } from './tree.ts';
import { parseVerdict } from './verdict.ts';

export type PlanReview = 'passed' | 'no-verdict' | 'rewritten' | 'failed';

export interface ReviewOpts {
  root: string; planId: string; ledger: string; start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILES_MAX = 200000;
const UNREADABLE = 'unreadable verdict';

// True when the build of a plan has begun: a checkpoint of it parked once, or its branch exists.
export function buildBegun(root: string, planId: string): boolean {
  if (readQuestions(root, planId).some((q) => q.id.startsWith('park-'))) return true;
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branchName(planId)}`]);
    return true;
  } catch {
    return false;
  }
}

// True when the commit that is checked out in `root` holds the file.
function committed(root: string, file: string): boolean {
  try {
    git(root, ['cat-file', '-e', `HEAD:${file}`]);
    return true;
  } catch {
    return false;
  }
}

function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

// One session on the first free seat of the models from `from` on, written to the ledger under the role `as`.
// It gives the result with the level of the model that ran. A limited session writes its limit line and picks again.
async function session(o: ReviewOpts, as: 'plan-reviewer' | 'lead', prompt: string, pairs: [string, string][], from: number): Promise<{ r: SessionResult; level: number }> {
  let level = from;
  const r = await attempt(o, as, prompt, pairs, from, (ran) => { level = ran; });
  return { r, level };
}

async function attempt(o: ReviewOpts, as: 'plan-reviewer' | 'lead', prompt: string, pairs: [string, string][], from: number, ran: (level: number) => void): Promise<SessionResult> {
  for (;;) {
    let picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, pairs, from);
    while (!('seat' in picked)) {
      await o.sleep(Math.max(0, picked.waitUntil - o.now()));
      picked = pickModel(o.seats, read(o.ledger), o.now(), o.config.window_ms, pairs, from);
    }
    const seat = picked.seat;
    const [model, effort] = pairs[picked.level];
    ran(picked.level);
    const at = o.now();
    const r = await o.start({
      prompt, cwd: o.root, model, effort, role: as === 'lead' ? 'lead' : 'reviewer',
      seat: { name: seat.name, dir: seat.dir }, deadlineMs: as === 'lead' ? o.config.deadlines.plan : o.config.deadlines.review,
    });
    const u = r.usage;
    append(o.ledger, {
      kind: 'session', at, plan: o.planId, checkpoint: '', task: '', role: as, seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
      ...modelTime(r),
    });
    if (r.ok) appendPrinciples(o.ledger, r.text, { at, plan: o.planId, role: as });
    if (!r.limited) return r;
    append(o.ledger, limitLine(seat.name, model, r, o.now()));
  }
}

// A lead rewrites the plan with the reasons, on each model of the planner in turn. True when one gave a plan that
// passes the check and is not the plan as it stands; that plan is then committed.
async function rewrite(o: ReviewOpts, planFile: string, text: string, reasons: string[]): Promise<boolean> {
  const prompt = `${skillBody('lead')}\n\n${planFixBrief(text, reasons)}`;
  const planners = modelsOf(o.config, 'planner');
  for (let level = 0; level < planners.length;) {
    o.log(`plan fix level ${level}`);
    const ran = await session(o, 'lead', prompt, planners, level);
    level = ran.level + 1;
    const r = ran.r;
    if (!r.ok) continue;
    const got = readReply(r.text, true);
    if (got.kind !== 'plan') continue;
    if (got.text === text) continue;
    if (checkNewPlan(got.text, o.config.suite).length > 0) continue;
    if (isBugPlan(text) && !isBugPlan(got.text)) continue;
    writeFileSync(join(o.root, planFile), got.text);
    git(o.root, ['add', '--', planFile]);
    git(o.root, ['commit', '-q', '-m', `selfwind: plan ${o.planId} after review`, '--', planFile]);
    o.log('plan rewritten after review');
    return true;
  }
  return false;
}

// Files as they stand in `root`, in the order of the list.
// `shown` holds a file while its text still fits in what is left of FILES_MAX characters. `fresh` names a file that is not
// there. `left` names a file that does not fit, that holds a NUL character or that cannot be read.
export interface Owned { shown: { file: string; text: string }[]; fresh: string[]; left: string[] }

export function readFiles(root: string, files: string[]): Owned {
  const owned: Owned = { shown: [], fresh: [], left: [] };
  let room = FILES_MAX;
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch (e) {
      ((e as { code?: string }).code === 'ENOENT' ? owned.fresh : owned.left).push(file);
      continue;
    }
    if (text.includes('\0') || text.length > room) { owned.left.push(file); continue; }
    room -= text.length;
    owned.shown.push({ file, text });
  }
  return owned;
}

// The files the tasks of a plan own, as they stand in `root` before the build: each once, in the order of the task records.
// For a plan that breaks a rule of the plan check no file is read: its paths are not known to be safe.
function ownedFiles(root: string, planText: string): Owned {
  const { plan, errors } = loadPlan(planText);
  return readFiles(root, plan !== null && errors.length === 0 ? [...new Set(plan.tasks.flatMap((t) => t.owns))] : []);
}

// The part of a prompt that hands files to a reader, so it does not fetch them one by one.
// `what` is the line that says which files they are, and `gone` the words that go before the files that are not there.
export function filesSection(owned: Owned, what: string, gone: string): string {
  const names = (list: string[]): string => list.map((file) => `\`${file}\``).join(', ');
  const parts = [`## Files\n\n${what}`];
  if (owned.fresh.length > 0) parts.push(`${gone}: ${names(owned.fresh)}`);
  if (owned.left.length > 0) parts.push(`Not shown here: ${names(owned.left)}`);
  for (const { file, text } of owned.shown) parts.push(`### ${file}\n\n${fence(text)}`);
  return parts.join('\n\n') + '\n';
}

// Reads the plan once before its build. A lead rewrites a plan that fails its read, and nobody reads the rewrite:
// the build starts either way. A plan that is not committed is not read: the build refuses it right after.
export async function reviewPlan(o: ReviewOpts): Promise<PlanReview> {
  const planFile = `plans/${o.planId}.md`;
  if (!committed(o.root, planFile)) {
    o.log('plan review: the plan is not committed');
    return 'no-verdict';
  }
  const [model, effort] = modelsOf(o.config, 'reviewer')[0];
  const skill = `${bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan-reviewer', 'SKILL.md'), 'utf8'))}\n\n${principlesIndex()}`;
  const text = readFileSync(join(o.root, planFile), 'utf8').replace(/\r\n/g, '\n');
  const owned = ownedFiles(o.root, text);
  o.log(`plan review round 1: files shown ${owned.shown.length}, not there yet ${owned.fresh.length}, not shown ${owned.left.length}`);
  const shown = filesSection(owned, 'The files the tasks own, as they stand before the build.', 'Not there yet');
  const { r } = await session(o, 'plan-reviewer', `${skill}\n\n${planReviewBrief(text)}\n${shown}`, modelsOf(o.config, 'reviewer'), 0);
  const verdict = r.ok ? parseVerdict(r.text) : null;
  if (verdict !== null && verdict.pass) {
    o.log('plan review passed');
    return 'passed';
  }
  const reasons = verdict === null ? [] : verdict.reasons.filter((reason) => reason.trim() !== '' && reason !== UNREADABLE);
  if (reasons.length === 0) {
    o.log('plan review: no verdict');
    return 'no-verdict';
  }
  append(o.ledger, { kind: 'review', at: o.now(), plan: o.planId, checkpoint: '', reasons: reasons.join('\n') });
  o.log(`plan review failed (${reasons.length})`);
  if (await rewrite(o, planFile, text, reasons)) return 'rewritten';
  o.log('plan review: no rewrite, building as it is');
  return 'failed';
}
