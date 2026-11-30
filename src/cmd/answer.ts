import { answerQuestion, readQuestions, writeQuestions } from '../align.ts';
import { append, ledgerFile } from '../ledger.ts';
import { carry, printResult } from './start.ts';
import type { CarryResult, Deps } from './start.ts';

export const summary = 'answer <plan> <question id> <text> | --accept: answer a question and carry the plan on';

const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const GATE = /^ship-(merge|release)(-[0-9]+)?$/;
const USAGE = 'usage: selfwind answer <plan> <question id> <text> | --accept';

export async function answer(opts: { root: string; planId: string; questionId: string; text: string | null } & Deps): Promise<CarryResult | { state: 'refused'; detail: string }> {
  const { root, planId, questionId, text, ...deps } = opts;
  const now = deps.now ?? (() => Date.now());
  const r = answerQuestion(readQuestions(root, planId), questionId, text, now());
  if ('error' in r) return { state: 'refused', detail: r.error };
  writeQuestions(root, planId, r.questions);
  append(ledgerFile(root), { kind: 'touch', at: now(), plan: planId, what: `answer ${questionId}` });
  const m = text === null ? GATE.exec(questionId) : null;
  const approved = m === null ? [] : [m[1]];
  const q = r.questions.find((x) => x.id === questionId);
  const answered = questionId.startsWith('park-') && q !== undefined && q.answer !== null ? { question: q.question, answer: q.answer } : undefined;
  return carry({ ...deps, root, planId, approved, answered });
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
    const r = await answer({ root: process.cwd(), planId, questionId, text, log });
    if (r.state === 'refused') {
      process.stderr.write(`${r.detail}\n`);
      return 1;
    }
    return printResult(planId, r, log);
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
