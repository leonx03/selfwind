import { checkActions } from './actions.ts';
import type { Action } from './actions.ts';

export interface Verdict { pass: boolean; reasons: string[] }
export interface Pin { id: string; find: string; replace: string }

const UNREADABLE = 'unreadable verdict';

function unreadable(): Verdict {
  return { pass: false, reasons: [UNREADABLE] };
}

function normalize(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function isFenceOpen(line: string): boolean {
  return /^```[A-Za-z0-9_-]*$/.test(line.trimEnd());
}

function isFenceClose(line: string): boolean {
  return line.trimEnd() === '```';
}

export function parseVerdict(text: string): Verdict {
  try {
    if (typeof text !== 'string') return unreadable();
    const lines = normalize(text).trim().split('\n');
    let body = lines.join('\n');
    if (isFenceOpen(lines[0])) {
      if (lines.length < 3 || !isFenceClose(lines[lines.length - 1])) return unreadable();
      body = lines.slice(1, -1).join('\n');
    }
    const value: unknown = JSON.parse(body);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return unreadable();
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const plain = keys.length === 2 && keys[0] === 'reasons' && keys[1] === 'verdict';
    const withPrinciples = keys.length === 3 && keys[0] === 'principles' && keys[1] === 'reasons' && keys[2] === 'verdict' && Array.isArray(record.principles);
    if (!plain && !withPrinciples) return unreadable();
    const verdict = record.verdict;
    const reasons = record.reasons;
    if (verdict !== 'pass' && verdict !== 'fail') return unreadable();
    if (!Array.isArray(reasons) || !reasons.every((r) => typeof r === 'string')) return unreadable();
    return { pass: verdict === 'pass', reasons: reasons as string[] };
  } catch {
    return unreadable();
  }
}

export function fencedBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (current === null) {
      if (isFenceOpen(line)) current = [];
    } else if (isFenceClose(line)) {
      blocks.push(current);
      current = null;
    } else {
      current.push(line);
    }
  }
  return blocks;
}

// The reply of a builder: one record with its pins and what it skipped, or, as before, a bare list of pins.
interface BuilderReply { pins: unknown[]; skipped: unknown[]; actions: unknown[] }

const SKIPPED_MAX = 20;
const SKIPPED_LINE_MAX = 300;
const ACTIONS_MAX = 5;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// A list is a reply with nothing skipped. A record is a reply when it holds a list `pins`.
function asReply(value: unknown): BuilderReply | null {
  if (Array.isArray(value)) return { pins: value, skipped: [], actions: [] };
  if (typeof value !== 'object' || value === null) return null;
  const { pins, skipped, actions } = value as Record<string, unknown>;
  if (!Array.isArray(pins)) return null;
  return { pins, skipped: Array.isArray(skipped) ? skipped : [], actions: Array.isArray(actions) ? actions : [] };
}

// The last fenced block that reads as a reply, or else the whole text. A text that holds no reply gives two empty lists.
function builderReply(text: string): BuilderReply {
  const normalized = normalize(text);
  const blocks = fencedBlocks(normalized.split('\n'));
  for (let i = blocks.length - 1; i >= 0; i--) {
    const reply = asReply(parseJson(blocks[i].join('\n')));
    if (reply !== null) return reply;
  }
  return asReply(parseJson(normalized.trim())) ?? { pins: [], skipped: [], actions: [] };
}

export function parsePins(text: string, ids: string[]): Pin[] {
  try {
    if (typeof text !== 'string' || !Array.isArray(ids)) return [];
    const known = new Set<string>(ids);
    const seen = new Set<string>();
    const pins: Pin[] = [];
    for (const item of builderReply(text).pins) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const { id, find, replace } = item as Record<string, unknown>;
      if (typeof id !== 'string' || typeof find !== 'string' || typeof replace !== 'string') continue;
      if (!known.has(id)) continue;
      if (seen.has(id)) continue;
      if (find === '' || replace === '') continue;
      if (/[\r\n]/.test(find) || /[\r\n]/.test(replace)) continue;
      if (find === replace) continue;
      seen.add(id);
      pins.push({ id, find, replace });
    }
    return pins;
  } catch {
    return [];
  }
}

// What a builder says it skipped or did not check: the lines of `skipped` in its reply.
// At most SKIPPED_MAX lines of at most SKIPPED_LINE_MAX characters, so a reply cannot flood the brief of the reviewer.
export function parseSkipped(text: string): string[] {
  try {
    if (typeof text !== 'string') return [];
    const lines: string[] = [];
    for (const item of builderReply(text).skipped) {
      if (typeof item !== 'string') continue;
      const line = item.trim();
      if (line === '' || /[\r\n]/.test(line)) continue;
      if (lines.length < SKIPPED_MAX) lines.push(line.slice(0, SKIPPED_LINE_MAX));
    }
    return lines;
  } catch {
    return [];
  }
}

// The manual actions a builder names in its reply: a list `actions`. An item is kept when the check of actions gives it no line,
// the first of two with one id is kept, and at most ACTIONS_MAX are kept. A text that is no reply gives none.
export function parseActions(text: string): Action[] {
  try {
    if (typeof text !== 'string') return [];
    const out: Action[] = [];
    const ids = new Set<string>();
    for (const item of builderReply(text).actions) {
      if (out.length >= ACTIONS_MAX) break;
      if (checkActions([item]).length > 0) continue;
      const action = item as Action;
      if (ids.has(action.id)) continue;
      ids.add(action.id);
      out.push(action);
    }
    return out;
  } catch {
    return [];
  }
}
