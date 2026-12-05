// The board's answer: the same answer() that selfwind answer calls, behind the checks of a request from the board page.

import { actionLines, answer, PLAN_ID } from './cmd/answer.ts';
import { CANVAS_PLAN, CANVAS_QUESTION, recordPublish } from './canvas.ts';
import { readyLine } from './signal.ts';
import { readRepos, sameRepo } from './repos.ts';
import { git } from './tree.ts';

export type BoardReply = { ok: true; said: string; steps: string[] } | { ok: false; reason: string };

const KEYS = ['repo', 'plan', 'question', 'accept', 'text'];

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// The exact shape: repo, plan and question as text, and either accept true or text as text.
function shapeOk(b: Record<string, unknown>): boolean {
  const keys = Object.keys(b);
  if (keys.some((k) => !KEYS.includes(k))) return false;
  if (typeof b.repo !== 'string' || typeof b.plan !== 'string' || typeof b.question !== 'string') return false;
  const hasAccept = keys.includes('accept');
  const hasText = keys.includes('text');
  if (hasAccept === hasText) return false;
  if (hasAccept) return b.accept === true;
  return typeof b.text === 'string';
}

export function boardAnswer(home: string, body: unknown, wake: () => void, now?: () => number): BoardReply {
  const shape = 'the request names repo, plan, question and either accept or text';
  if (!isRec(body) || !shapeOk(body)) return { ok: false, reason: shape };
  const repo = body.repo as string;
  const plan = body.plan as string;
  const question = body.question as string;
  if (!PLAN_ID.test(plan)) return { ok: false, reason: `invalid plan id: ${plan}` };
  if (!PLAN_ID.test(question)) return { ok: false, reason: `invalid question id: ${question}` };

  let repos;
  try {
    repos = readRepos(home);
  } catch (e) {
    return { ok: false, reason: `cannot read the repo list: ${(e as Error).message}` };
  }
  const listed = repos.find((r) => sameRepo(r.path, repo));
  if (listed === undefined) return { ok: false, reason: `not on the repo list: ${repo}` };

  // The canvas card: Published, or accept, records the head commit; it never wakes the daemon.
  if (plan === CANVAS_PLAN) {
    if (question !== CANVAS_QUESTION) return { ok: false, reason: `unknown question: ${question}` };
    const given = 'accept' in body || (body.text as string).trim().toLowerCase() === 'published';
    if (!given) return { ok: false, reason: 'answer Published once the canvas shows design/' };
    let head: string;
    try {
      head = git(listed.path, ['rev-parse', listed.branch]).trim();
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
    recordPublish(listed.path, head);
    return { ok: true, said: `recorded the canvas publish at ${head.slice(0, 7)}`, steps: [] };
  }

  // The root is the listed path, never the posted text: the two can differ only in letter case.
  let r;
  try {
    r = answer({ root: listed.path, planId: plan, questionId: question, text: 'accept' in body ? null : (body.text as string), now });
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  if (r.state === 'refused') return { ok: false, reason: r.detail };

  const steps = r.action !== undefined ? actionLines(plan, r.action) : [];
  if (r.open.length === 0) {
    wake();
    return { ok: true, said: `answered ${plan} ${question}; ${readyLine(plan, 'daemon')}`, steps };
  }
  return { ok: true, said: `answered ${plan} ${question}; still open: ${r.open.map((q) => q.id).join(', ')}`, steps };
}
