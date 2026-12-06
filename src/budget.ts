import { fence } from './brief.ts';
import type { Entry } from './ledger.ts';

// What one run of a plan has spent since its start: the time less the seat waits, the tokens of its sessions,
// the tokens and sessions of each role, and each failed step with how often it failed.
export interface Spend {
  ms: number;
  tokens: number;
  roles: { role: string; tokens: number; sessions: number }[];
  failed: { step: string; count: number }[];
}

export interface Limits { budget_ms: number; budget_tokens: number }

const FAILED = ['error', 'timeout'];

// Reads the lines of `plan` from `since` on. The time is the span to `now` less the time waited for seats, never below zero.
export function runSpend(entries: Entry[], plan: string, since: number, now: number, waited: number): Spend {
  const spend: Spend = { ms: Math.max(0, now - since - waited), tokens: 0, roles: [], failed: [] };
  // A label is its non-empty parts joined by one space.
  const fail = (...parts: string[]): void => {
    const step = parts.filter((p) => p !== '').join(' ');
    const item = spend.failed.find((f) => f.step === step);
    if (item === undefined) spend.failed.push({ step, count: 1 });
    else item.count += 1;
  };
  for (const e of entries) {
    if (e.kind === 'session') {
      if (e.plan !== plan || e.at < since) continue;
      const tokens = e.in + e.out + e.cache_read + e.cache_write;
      spend.tokens += tokens;
      let role = spend.roles.find((r) => r.role === e.role);
      if (role === undefined) {
        role = { role: e.role, tokens: 0, sessions: 0 };
        spend.roles.push(role);
      }
      role.tokens += tokens;
      role.sessions += 1;
      if (FAILED.includes(e.outcome)) {
        if (e.role === 'builder') fail(e.checkpoint, 'build', e.task);
        if (e.role === 'lead' && e.checkpoint !== '') fail(e.checkpoint, 're-plan');
      }
    } else if (e.kind === 'review') {
      if (e.plan !== plan || e.at < since) continue;
      fail(e.checkpoint, 'review');
    } else if (e.kind === 'step') {
      if (e.plan !== plan || e.at < since) continue;
      if (e.outcome === 'failed' || e.outcome === 'timeout') fail(e.checkpoint, e.step);
    }
  }
  return spend;
}

// The budget spent first, the time before the tokens, or null when neither is spent.
export function spentBudget(spend: Spend, limits: Limits): 'time' | 'token' | null {
  if (spend.ms >= limits.budget_ms) return 'time';
  if (spend.tokens >= limits.budget_tokens) return 'token';
  return null;
}

export function failedText(spend: Spend): string {
  if (spend.failed.length === 0) return 'none';
  return spend.failed.map((f) => (f.count === 1 ? `${f.step} 1 time` : `${f.step} ${f.count} times`)).join(', ');
}

function minutes(ms: number): number {
  return Math.round(ms / 6000) / 10;
}

export function budgetQuestion(plan: string, checkpoint: string, spend: Spend, limits: Limits, which: 'time' | 'token'): string {
  const roles = spend.roles.length === 0
    ? 'no session'
    : spend.roles.map((r) => `${r.role} ${r.tokens} tokens in ${r.sessions} sessions`).join(', ');
  return `Plan ${plan} used its ${which} budget at checkpoint ${checkpoint}: ${minutes(spend.ms)} of ${minutes(limits.budget_ms)} minutes and ${spend.tokens} of ${limits.budget_tokens} tokens since its queue line. Used by: ${roles}. Failed steps: ${failedText(spend)}. What should change?`;
}

export function fixedAdvice(checkpoint: string, spend: Spend): string {
  if (spend.failed.length > 0) {
    return `Re-plan checkpoint ${checkpoint} so that these steps pass: ${failedText(spend)}. Or split the goal into smaller plans.`;
  }
  return 'No step failed, so the work is larger than the budget: split the goal into smaller plans, or raise budget_ms or budget_tokens in selfwind.config.json.';
}

// The brief of the lead session that writes the recommendation of a budget park: the plan, the park question and the notes, each fenced as data.
export function budgetBrief(planText: string, question: string, notes: string, checkpoint: string): string {
  return [
    '# Budget brief',
    '',
    '## Plan',
    '',
    fence(planText),
    '',
    '## The park question',
    '',
    fence(question),
    '',
    '## What failed',
    '',
    fence(notes),
    '',
    `The run of this plan used its budget and parks at checkpoint ${checkpoint}. The owner reads the question above with your recommendation and can follow it with one click: their answer is then your recommendation, and a lead re-plans checkpoint ${checkpoint} with it. Write that recommendation from the failed steps and what failed: what to change so that the plan ships, in at most three sentences. Reply with the recommendation only: no plan, no code, no questions.`,
    '',
  ].join('\n');
}
