// The board's reply: a note kept next to the plan or goal, behind the checks of a request from the board page.

import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PLAN_ID } from './cmd/answer.ts';
import type { BoardReply } from './boardanswer.ts';
import { readRepos, sameRepo } from './repos.ts';
import { statusOfAsync } from './status.ts';
import { addReply } from './replies.ts';
import { readImages, saveImages, withImages, type Image } from './attachments.ts';

const KEYS = ['plan', 'repo', 'text'];

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function shapeOk(b: Record<string, unknown>): boolean {
  if (Object.keys(b).some((k) => !KEYS.includes(k) && k !== 'images')) return false;
  if (!KEYS.every((k) => k in b)) return false;
  return typeof b.repo === 'string' && typeof b.plan === 'string' && typeof b.text === 'string';
}

export async function boardReply(home: string, body: unknown, wake: () => void, now: () => number = Date.now): Promise<BoardReply> {
  const shape = 'the request names repo, plan and text';
  if (!isRec(body) || !shapeOk(body)) return { ok: false, reason: shape };
  const repo = body.repo as string;
  const plan = body.plan as string;
  const text = body.text as string;
  if (!PLAN_ID.test(plan)) return { ok: false, reason: `invalid plan id: ${plan}` };

  let repos;
  try {
    repos = readRepos(home);
  } catch (e) {
    return { ok: false, reason: `cannot read the repo list: ${(e as Error).message}` };
  }
  const listed = repos.find((r) => sameRepo(r.path, repo));
  if (listed === undefined) return { ok: false, reason: `not on the repo list: ${repo}` };

  // The root is the listed path, never the posted text: the two can differ only in letter case.
  const root = listed.path;
  let statuses;
  try {
    statuses = await statusOfAsync(root);
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  const status = statuses.find((s) => s.id === plan);
  if (status === undefined) return { ok: false, reason: `not on the board: ${plan}` };
  if (status.state === 'Shipped') return { ok: false, reason: `${plan} has shipped: a reply reaches no lead` };

  let images: Image[] = [];
  try { images = readImages(body.images); } catch (e) { return { ok: false, reason: (e as Error).message }; }
  const at = now();
  let paths: string[] = [];
  if (images.length > 0) {
    try { paths = saveImages(root, plan, `reply-${at}`, images); } catch (e) { return { ok: false, reason: (e as Error).message }; }
  }
  try {
    addReply(root, plan, withImages(text, paths), at);
  } catch (e) {
    for (const p of paths) rmSync(p, { force: true });
    return { ok: false, reason: (e as Error).message };
  }
  wake();

  let next: string;
  if (status.state === 'Needs answer') next = 'the open question still waits for its answer';
  else if (status.state === 'Building') next = 'the lead gets it at the next checkpoint';
  else if (existsSync(join(root, 'plans', `${plan}.md`))) next = 'the lead plans it again with your reply';
  else next = 'the lead reads it when it plans the goal';
  return { ok: true, said: `replied on ${plan}; ${next}`, steps: [] };
}
