import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { addQuestions, goalFile, readQuestions, writeQuestions } from './align.ts';
import { loadPlan } from './plan.ts';
import { git } from './tree.ts';

export interface RequeueResult { plan: string; merge: string; log: string; tests: string[]; now: number }
export type Requeued = { state: 'requeued'; pushed: boolean } | { state: 'parked'; question: string; pushed: boolean };

const TAIL_LINES = 60;
const TAIL_CHARS = 4000;

export function keptGoalFile(root: string, planId: string): string {
  return join(root, '.selfwind', 'goals', `${planId}.txt`);
}

// Copies the goal file to the kept goal file, when the goal file exists. Keeps the goal after the plan is accepted.
export function keepGoal(root: string, planId: string): void {
  const from = join(root, goalFile(planId));
  if (!existsSync(from)) return;
  const to = keptGoalFile(root, planId);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function tryGit(root: string, args: string[]): string | null {
  try {
    return git(root, args);
  } catch {
    return null;
  }
}

// How many ships of the plan were reverted on main: first-parent commits whose subject is the revert of that ship.
export function reverts(root: string, planId: string): number {
  const subjects = tryGit(root, ['log', '--first-parent', '--format=%s', 'HEAD']) ?? '';
  const subject = `Revert "selfwind: ship ${planId}"`;
  return subjects.split('\n').filter((s) => s === subject).length;
}

// The text between the `## Goal` heading of the plan text and the next `## ` heading, or null when there is none.
function goalSection(text: string): string | null {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === '## Goal');
  if (start < 0) return null;
  const body: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith('## ')) break;
    body.push(l);
  }
  return body.join('\n').trim();
}

export function originalGoal(root: string, planId: string, planText: string | null): string {
  const kept = keptGoalFile(root, planId);
  if (existsSync(kept)) return readFileSync(kept, 'utf8').trim();
  const section = planText === null ? null : goalSection(planText);
  if (section !== null) return section;
  return 'The original goal text was not found.';
}

function planSummary(planId: string, planText: string | null): string {
  if (planText === null) return `Plan ${planId}: the plan file is gone`;
  const title = (planText.replace(/\r\n/g, '\n').split('\n').find((l) => l.startsWith('# ')) ?? `# Plan ${planId}`).slice(2).trim();
  const { plan } = loadPlan(planText);
  const cps = plan ? plan.checkpoints.map((c) => `${c.id} ${c.title}`) : [];
  return `${title}; checkpoints: ${cps.length > 0 ? cps.join('; ') : 'none'}`;
}

function filesChanged(root: string, merge: string): string {
  const names = tryGit(root, ['diff', '--name-only', `${merge}^1`, merge]) ?? '';
  const files = names.split('\n').map((n) => n.trim()).filter((n) => n !== '');
  return `Files changed: ${files.length > 0 ? files.join(', ') : 'none'}`;
}

// The last lines of the red output, indented by two spaces, at most TAIL_CHARS characters.
function redTail(root: string, log: string): string[] {
  const file = join(root, log);
  if (!existsSync(file)) return ['  (the log file is gone)'];
  const text = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
  const tail = text.split('\n').slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS);
  return tail.split('\n').map((l) => `  ${l}`);
}

export function requeue(root: string, r: RequeueResult): Requeued {
  const planRel = `plans/${r.plan}.md`;
  const planPath = join(root, planRel);
  const planText = existsSync(planPath) ? readFileSync(planPath, 'utf8') : null;
  const short = r.merge.slice(0, 7);
  const names = r.tests.length > 0 ? r.tests.join('; ') : 'none named';

  const lines = [
    originalGoal(root, r.plan, planText).trim(),
    '',
    `What was learned when plan ${r.plan} was reverted on ${new Date(r.now).toISOString().slice(0, 10)}:`,
    planSummary(r.plan, planText),
    filesChanged(root, r.merge),
    `Reverted commit: ${short}, the suite was red twice on main`,
    `Failing tests: ${names}`,
    `Red output, the end of ${r.log}:`,
    ...redTail(root, r.log),
  ];
  if (r.tests.length === 0) {
    lines.push(`Question for the planner: the output names no failing test; find the cause in ${r.log} before you plan.`);
  }
  writeFileSync(join(root, goalFile(r.plan)), `${lines.join('\n')}\n`);

  let pushed = false;
  const tracked = tryGit(root, ['ls-files', '--error-unmatch', '--', planRel]) !== null;
  if (tracked) {
    git(root, ['rm', '-q', '--', planRel]);
    git(root, ['commit', '-q', '-m', `selfwind: requeue ${r.plan}`, '--', planRel]);
    if (tryGit(root, ['config', '--get', 'remote.origin.url']) !== null) {
      const main = git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim();
      pushed = tryGit(root, ['push', 'origin', `refs/heads/${main}:refs/heads/${main}`]) !== null;
    }
  }

  if (reverts(root, r.plan) >= 2) {
    const question = `Plan ${r.plan} was reverted a second time (${short}). Failing tests: ${names}. Plan the goal again?`;
    const recommendation = `Read ${r.log}; fix or name the failing tests first, then answer to plan the goal again with what was learned.`;
    const asked = addQuestions(readQuestions(root, r.plan), [{ id: 'reverted-twice', question, recommendation }], r.now);
    writeQuestions(root, r.plan, asked);
    return { state: 'parked', question, pushed };
  }
  return { state: 'requeued', pushed };
}
