import { answerQuestion, openQuestions, readQuestions, writeQuestions } from '../align.ts';
import type { Question } from '../align.ts';
import { stepLines, writeAction } from '../actions.ts';
import type { Action } from '../actions.ts';
import { append, ledgerFile } from '../ledger.ts';
import { handOver, readyLine } from '../signal.ts';

export const summary = 'answer <plan> <question id> <text> | --accept: write an answer down for the queue';

export const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const USAGE = 'usage: selfwind answer <plan> <question id> <text> | --accept';

export interface ActionResult { id: string; scripted: boolean; steps: string[] }
export type Answered = { state: 'answered'; open: Question[]; action?: ActionResult } | { state: 'refused'; detail: string };

// The lines that tell a human what to do with an action: the act command for a script answer, the numbered steps otherwise.
export function actionLines(planId: string, action: ActionResult): string[] {
  if (action.scripted) {
    return [`scripted ${planId} ${action.id}: plans/${planId}.actions.json`, `start it yourself: selfwind act ${planId} ${action.id}`];
  }
  return [`do it yourself, ${planId} ${action.id}:`, ...action.steps.map((s) => `  ${s}`)];
}

// Writes the answer down and logs one human touch. Starts nothing: the queue carries the plan on.
// An answer that starts with script writes the action of the question to the actions file first.
export function answer(opts: { root: string; planId: string; questionId: string; text: string | null; now?: () => number }): Answered {
  const { root, planId, questionId, text } = opts;
  const now = opts.now ?? (() => Date.now());
  const questions = readQuestions(root, planId);
  const r = answerQuestion(questions, questionId, text, now());
  if ('error' in r) return { state: 'refused', detail: r.error };
  const action: Action | undefined = (questions.find((q) => q.id === questionId) as Question).action;
  const given = (r.questions.find((q) => q.id === questionId) as Question).answer ?? '';
  const scripted = action !== undefined && given.toLowerCase().startsWith('script');
  if (action !== undefined && scripted) writeAction(root, planId, action);
  writeQuestions(root, planId, r.questions);
  append(ledgerFile(root), { kind: 'touch', at: now(), plan: planId, what: `answer ${questionId}` });
  const out: Answered = { state: 'answered', open: openQuestions(r.questions) };
  if (action !== undefined) out.action = { id: action.id, scripted, steps: stepLines(action) };
  return out;
}

export async function main(args: string[]): Promise<number> {
  const usage = (): number => {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  };
  if (args.length < 3) return usage();
  const [planArg, questionId, ...rest] = args;
  const path = planArg.replace(/\\/g, '/');
  const planId = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
  if (!PLAN_ID.test(planId) || !PLAN_ID.test(questionId)) return usage();

  let text: string | null;
  if (rest.includes('--accept')) {
    if (rest.length !== 1) return usage();
    text = null;
  } else {
    text = rest.join(' ');
  }

  const log = (line: string): void => { process.stdout.write(`${line}\n`); };
  try {
    const r = answer({ root: process.cwd(), planId, questionId, text });
    if (r.state === 'refused') {
      process.stderr.write(`${r.detail}\n`);
      return 1;
    }
    log(`answered ${planId} ${questionId}`);
    if (r.action !== undefined) for (const line of actionLines(planId, r.action)) log(line);
    if (r.open.length === 0) {
      log(readyLine(planId, await handOver(process.cwd())));
      return 0;
    }
    for (const q of r.open) {
      log(`parked ${planId} ${q.id}: ${q.question}`);
      log(`recommendation: ${q.recommendation}`);
    }
    log(`answer: selfwind answer ${planId} <question id> <text> | --accept`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
