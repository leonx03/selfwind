import { answerQuestion, openQuestions, readQuestions, writeQuestions } from '../align.ts';
import type { Question } from '../align.ts';
import { append, ledgerFile } from '../ledger.ts';
import { handOver, readyLine } from '../signal.ts';

export const summary = 'answer <plan> <question id> <text> | --accept: write an answer down for the queue';

const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const USAGE = 'usage: selfwind answer <plan> <question id> <text> | --accept';

export type Answered = { state: 'answered'; open: Question[] } | { state: 'refused'; detail: string };

// Writes the answer down and logs one human touch. Starts nothing: the queue carries the plan on.
export function answer(opts: { root: string; planId: string; questionId: string; text: string | null; now?: () => number }): Answered {
  const { root, planId, questionId, text } = opts;
  const now = opts.now ?? (() => Date.now());
  const r = answerQuestion(readQuestions(root, planId), questionId, text, now());
  if ('error' in r) return { state: 'refused', detail: r.error };
  writeQuestions(root, planId, r.questions);
  append(ledgerFile(root), { kind: 'touch', at: now(), plan: planId, what: `answer ${questionId}` });
  return { state: 'answered', open: openQuestions(r.questions) };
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
