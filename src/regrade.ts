import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionResult } from './adapters/claude-code.ts';
import { attachmentsDir } from './attachments.ts';
import { reviewerBrief } from './brief.ts';
import { modelsOf } from './config.ts';
import type { Config } from './config.ts';
import { append, ledgerFile, modelTime, read, regradeTally } from './ledger.ts';
import type { Entry, Session } from './ledger.ts';
import { appendPrinciples } from './principles.ts';
import { loadPlan, writePlan } from './plan.ts';
import type { Checkpoint, Plan } from './plan.ts';
import { filesSection, readFiles } from './planreview.ts';
import { currentRoute } from './route.ts';
import type { Start } from './run.ts';
import { skillBody } from './run.ts';
import { limitLine, pickModel, readingFields } from './seats.ts';
import type { Seat } from './seats.ts';
import { dropScratch, git } from './tree.ts';
import { parseVerdict } from './verdict.ts';

// The step up stops when more than this many of the last REGRADE_WINDOW regrade lines fail.
export const REGRADE_FAILS = 2;

export interface RegradeOpts { root: string; planId: string; start: Start; seats: Seat[]; config: Config; now: () => number; log: (line: string) => void }

// What a regrade of one checkpoint needs from the plan: its id, its commit, and the pair that passed it.
interface Target { cp: Checkpoint; commit: string; rev: Session }

function outcomeOf(r: SessionResult): Session['outcome'] {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

// The newest reviewer session of the checkpoint with no task and outcome ok: the review that passed it.
function passingReview(entries: Entry[], planId: string, cpId: string): Session | null {
  let found: Session | null = null;
  for (const e of entries) {
    if (e.kind === 'session' && e.plan === planId && e.checkpoint === cpId && e.role === 'reviewer' && e.task === '' && e.outcome === 'ok') found = e;
  }
  return found;
}

// The hash of the newest commit in the log lines (`hash<TAB>subject`) whose subject is `subject`, or null.
function commitWith(log: string, subject: string): string | null {
  for (const line of log.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    if (line.slice(tab + 1).trim() === subject) return line.slice(0, tab);
  }
  return null;
}

// The plan text the first reviewer saw: the done commit's plan file with its checkpoint open again.
function firstText(doneText: string, cpId: string): string {
  const { plan, errors } = loadPlan(doneText);
  if (plan === null || errors.length > 0) throw new Error(`regrade: the done plan does not load: ${errors.join('; ')}`);
  const cp = plan.checkpoints.find((c) => c.id === cpId) as Checkpoint;
  cp.status = 'open';
  cp.commit = null;
  cp.evidence = null;
  return writePlan(doneText, plan);
}

// Grades one target again on the last reviewer pair, from the brief and the files as git holds them, and writes its lines.
async function gradeOne(o: RegradeOpts, plan: Plan, t: Target, reviewers: [string, string][]): Promise<void> {
  const root = o.root;
  const planFile = `plans/${o.planId}.md`;
  const ledger = ledgerFile(root);
  const last = reviewers.length - 1;
  const { cp, commit, rev } = t;

  const ship = commitWith(git(root, ['log', '--first-parent', '--format=%H%x09%s', 'HEAD']), `selfwind: ship ${o.planId}`);
  if (ship === null) { o.log(`regrade ${o.planId} ${cp.id}: no grade, no ship merge`); return; }
  const done = commitWith(git(root, ['log', '--format=%H%x09%s', `${commit}..${ship}^2`]), `selfwind: ${o.planId} ${cp.id} done`);
  if (done === null) { o.log(`regrade ${o.planId} ${cp.id}: no grade, no done commit`); return; }

  const text = firstText(git(root, ['show', `${done}:${planFile}`]), cp.id);
  const idx = plan.checkpoints.findIndex((c) => c.id === cp.id);
  const prev = idx > 0 ? plan.checkpoints[idx - 1] : undefined;
  const base = prev?.commit ?? git(root, ['merge-base', commit, `${ship}^1`]).trim();
  const diff = git(root, [
    '-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
    base, commit, '--', '.', `:(exclude)${planFile}`,
  ]);
  const names = git(root, ['diff', '--name-only', '--no-renames', '-z', base, commit, '--', '.', `:(exclude)${planFile}`])
    .split('\0').filter((name) => name !== '');

  // The worktree at the checkpoint's commit stays until the session ends, so the session runs in it.
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-regrade-'));
  try {
    git(root, ['worktree', 'add', '--detach', dir, commit]);
    writeFileSync(join(dir, planFile), text);
    const shown = filesSection(readFiles(dir, names), 'The files the diff names, as they stand after the build.', 'Not there any more');
    const prompt = `${skillBody('reviewer')}\n\n${reviewerBrief(text, cp.id, diff)}\n${shown}`;

    const picked = pickModel(o.seats, read(ledger), o.now(), o.config.window_ms, reviewers, last);
    if (!('seat' in picked)) { o.log(`regrade ${o.planId} ${cp.id}: no grade, no free seat for ${reviewers[last][0]}`); return; }

    const [model, effort] = reviewers[last];
    const seat = picked.seat;
    const folder = attachmentsDir(root, o.planId);
    const at = o.now();
    const r = await o.start({
      prompt, cwd: dir, model, effort, role: 'reviewer', seat: { name: seat.name, dir: seat.dir },
      deadlineMs: o.config.deadlines.review, read: existsSync(folder) ? [folder] : undefined,
    });

    const u = r.usage;
    append(ledger, {
      kind: 'session', at, plan: o.planId, checkpoint: cp.id, task: 'regrade', role: 'reviewer', seat: seat.name, model, effort,
      in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
      ...modelTime(r),
      ...readingFields(r.limits),
    });
    if (r.ok) appendPrinciples(ledger, r.text, { at, plan: o.planId, role: 'reviewer' });
    if (r.limited) append(ledger, limitLine(seat.name, model, r, o.now()));

    const outcome = outcomeOf(r);
    if (outcome !== 'ok') { o.log(`regrade ${o.planId} ${cp.id}: no grade, the session ended with ${outcome}`); return; }

    const verdict = parseVerdict(r.text);
    const v = verdict.pass ? 'pass' : 'fail';
    const reasons = verdict.reasons.join('\n') || (verdict.pass ? '' : 'the regrade failed without a reason');
    const passedBy = `${rev.model}/${rev.effort}`;
    const gradedBy = `${model}/${effort}`;
    append(ledger, { kind: 'regrade', at: o.now(), plan: o.planId, checkpoint: cp.id, passed_by: passedBy, graded_by: gradedBy, verdict: v, reasons });
    o.log(`regrade ${o.planId} ${cp.id}: ${v}, passed by ${passedBy}, graded by ${gradedBy}`);

    const tally = regradeTally(read(ledger));
    if (!tally.stopped && tally.recentFailed > REGRADE_FAILS) {
      append(ledger, { kind: 'short-stop', at: o.now(), failed: tally.recentFailed, of: tally.recent });
      o.log(`short route: step up stopped, ${tally.recentFailed} of the last ${tally.recent} regrades failed`);
    }
  } finally {
    dropScratch(root, dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Grades again each short-route checkpoint of a shipped plan on the last reviewer pair. It only observes: it never commits,
// resets, checks out, merges or writes a question, and it does not wait for a seat.
export async function regradePlan(o: RegradeOpts): Promise<void> {
  const ledger = ledgerFile(o.root);
  if (regradeTally(read(ledger)).stopped) return;

  const planFile = join(o.root, 'plans', `${o.planId}.md`);
  const { plan, errors } = loadPlan(readFileSync(planFile, 'utf8'));
  if (plan === null || errors.length > 0) { o.log(`regrade ${o.planId}: no grade, the plan does not load`); return; }

  const reviewers = modelsOf(o.config, 'reviewer');
  const last = reviewers.length - 1;
  for (const cp of plan.checkpoints) {
    if (cp.status !== 'done' || cp.commit === null) continue;
    const entries = read(ledger);
    if (regradeTally(entries).stopped) return;
    const rev = passingReview(entries, o.planId, cp.id);
    if (rev === null) continue;
    if (entries.some((e) => e.kind === 'regrade' && e.plan === o.planId && e.checkpoint === cp.id)) continue;
    if (currentRoute(entries.filter((e) => e.at <= rev.at), o.planId) !== 'short') continue;
    if (rev.model === reviewers[last][0] && rev.effort === reviewers[last][1]) continue;
    await gradeOne(o, plan, { cp, commit: cp.commit, rev }, reviewers);
  }
}
