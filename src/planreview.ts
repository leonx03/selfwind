// The review of a new plan before its build. One fresh session with read-only tools reads the plan.
// When it fails the plan, a lead rewrites it once and it is read once more. The build starts either way:
// the review is a filter, the proof and the review of each checkpoint stay the gates.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from './adapters/claude-code.ts';
import { checkNewPlan, readQuestions, readReply } from './align.ts';
import { planFixBrief, planReviewBrief } from './brief.ts';
import { bodyOf } from './cmd/plan.ts';
import type { Config } from './config.ts';
import { append, read } from './ledger.ts';
import { skillBody } from './run.ts';
import type { Start } from './run.ts';
import { pickSeat } from './seats.ts';
import type { Seat } from './seats.ts';
import { branchName, git } from './tree.ts';
import { parseVerdict } from './verdict.ts';

export type PlanReview = 'passed' | 'no-verdict' | 'failed';

export interface ReviewOpts {
  root: string; planId: string; ledger: string; start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOUR_MS = 60 * 60 * 1000;
const ROUNDS = 2;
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

// One session on the seat with the least use, written to the ledger under the role `as`.
// A limited session writes its limit line and is asked again.
async function session(o: ReviewOpts, as: 'plan-reviewer' | 'lead', prompt: string, model: string, effort: string): Promise<SessionResult> {
  for (;;) {
    let picked = pickSeat(o.seats, read(o.ledger), o.now(), o.config.window_ms);
    while (!('seat' in picked)) {
      await o.sleep(Math.max(0, picked.waitUntil - o.now()));
      picked = pickSeat(o.seats, read(o.ledger), o.now(), o.config.window_ms);
    }
    const seat = picked.seat;
    const at = o.now();
    const r = await o.start({
      prompt, cwd: o.root, model, effort, role: as === 'lead' ? 'lead' : 'reviewer',
      seat: { name: seat.name, dir: seat.dir }, deadlineMs: o.config.deadlines.review,
    });
    const u = r.usage;
    append(o.ledger, {
      kind: 'session', at, plan: o.planId, checkpoint: '', task: '', role: as, seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
    });
    if (!r.limited) return r;
    append(o.ledger, { kind: 'limit', at: o.now(), seat: seat.name, until: r.resetAt ?? o.now() + HOUR_MS });
  }
}

// A lead rewrites the plan with the reasons, from the lowest level up. True when a level gave a plan that
// passes the check and is not the plan as it stands; that plan is then committed.
async function rewrite(o: ReviewOpts, planFile: string, text: string, reasons: string[]): Promise<boolean> {
  const prompt = `${skillBody('lead')}\n\n${planFixBrief(text, reasons)}`;
  for (let level = 0; level < o.config.ladder.length; level++) {
    const [model, effort] = o.config.ladder[level];
    o.log(`plan fix level ${level}`);
    const r = await session(o, 'lead', prompt, model, effort);
    if (!r.ok) continue;
    const got = readReply(r.text, true);
    if (got.kind !== 'plan') continue;
    if (got.text === text) continue;
    if (checkNewPlan(got.text).length > 0) continue;
    writeFileSync(join(o.root, planFile), got.text);
    git(o.root, ['add', '--', planFile]);
    git(o.root, ['commit', '-q', '-m', `selfwind: plan ${o.planId} after review`, '--', planFile]);
    o.log('plan rewritten after review');
    return true;
  }
  return false;
}

// Reads the plan before its build, at most twice, with one rewrite in between.
// A plan that is not committed is not read: the build refuses it right after.
export async function reviewPlan(o: ReviewOpts): Promise<PlanReview> {
  const planFile = `plans/${o.planId}.md`;
  if (!committed(o.root, planFile)) {
    o.log('plan review: the plan is not committed');
    return 'no-verdict';
  }
  const [model, effort] = o.config.ladder[Math.min(1, o.config.ladder.length - 1)];
  const skill = bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan-reviewer', 'SKILL.md'), 'utf8'));
  for (let round = 1; ; round++) {
    const text = readFileSync(join(o.root, planFile), 'utf8').replace(/\r\n/g, '\n');
    o.log(`plan review round ${round}`);
    const r = await session(o, 'plan-reviewer', `${skill}\n\n${planReviewBrief(text)}`, model, effort);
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
    if (round === ROUNDS) {
      o.log('plan review: still failing, building as it is');
      return 'failed';
    }
    if (!(await rewrite(o, planFile, text, reasons))) {
      o.log('plan review: no rewrite, building as it is');
      return 'failed';
    }
  }
}
