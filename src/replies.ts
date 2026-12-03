// The replies a human adds to a plan or goal after it was written: plans/<id>.replies.json, one list per plan.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { append, ledgerFile } from './ledger.ts';

export interface Reply { text: string; at: number; used_at?: number }

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const KEYS = ['text', 'at', 'used_at'];

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonBlank = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;
const num0 = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function checkPlanId(planId: string): void {
  if (!ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);
}

export function repliesFile(planId: string): string {
  checkPlanId(planId);
  return `plans/${planId}.replies.json`;
}

export function loadReplies(text: string | null): { replies: Reply[]; errors: string[] } {
  if (text === null) return { replies: [], errors: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { replies: [], errors: ['replies file is not JSON'] };
  }
  if (!Array.isArray(data)) return { replies: [], errors: ['replies file is not an array'] };

  const errors: string[] = [];
  data.forEach((item: unknown, i: number) => {
    const n = i + 1;
    if (!isObj(item)) {
      errors.push(`reply ${n}: not an object`);
      return;
    }
    const missing = ['text', 'at'].filter((k) => !(k in item));
    const extra = Object.keys(item).filter((k) => !KEYS.includes(k));
    if (missing.length > 0 || extra.length > 0) {
      for (const k of missing) errors.push(`reply ${n}: missing field ${k}`);
      for (const k of extra) errors.push(`reply ${n}: unknown field ${k}`);
      return;
    }
    if (!nonBlank(item.text)) errors.push(`reply ${n}: text must be a non-empty string`);
    if (!num0(item.at)) errors.push(`reply ${n}: at must be a number of 0 or more`);
    if ('used_at' in item && !num0(item.used_at)) errors.push(`reply ${n}: used_at must be a number of 0 or more`);
  });

  if (errors.length > 0) return { replies: [], errors };
  return { replies: data as Reply[], errors: [] };
}

export function readReplies(root: string, planId: string): Reply[] {
  const rel = repliesFile(planId);
  const path = join(root, rel);
  if (!existsSync(path)) return [];
  const { replies, errors } = loadReplies(readFileSync(path, 'utf8'));
  if (errors.length > 0) throw new Error(`cannot read ${rel}: ${errors.join('; ')}`);
  return replies;
}

export function writeReplies(root: string, planId: string, replies: Reply[]): void {
  const file = join(root, repliesFile(planId));
  mkdirSync(join(root, 'plans'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(replies, null, 2)}\n`);
  renameSync(tmp, file);
}

// Keeps a reply at the end of the list and logs it as one human touch.
export function addReply(root: string, planId: string, text: string, now: number): Reply[] {
  const trimmed = text.trim();
  if (trimmed === '') throw new Error('a reply needs a text');
  const list = [...readReplies(root, planId), { text: trimmed, at: now }];
  writeReplies(root, planId, list);
  append(ledgerFile(root), { kind: 'touch', at: now, plan: planId, what: 'reply' });
  return list;
}

export function unusedReplies(replies: Reply[]): Reply[] {
  return replies.filter((r) => r.used_at === undefined);
}

// A copy in which each unused reply among the first `count` is used at `now`. The input is not changed.
export function markRepliesUsed(replies: Reply[], count: number, now: number): Reply[] {
  return replies.map((r, i) => (i < count && r.used_at === undefined ? { ...r, used_at: now } : r));
}

export function repliesNote(replies: Reply[]): string {
  if (replies.length === 0) return '';
  const head = replies.length === 1 ? '1 reply' : `${replies.length} replies`;
  const unread = unusedReplies(replies).length;
  return unread > 0 ? `${head}, ${unread} not read yet` : head;
}
