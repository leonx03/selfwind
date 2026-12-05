import { LEARN_FROM, learnOf } from './ledger.ts';
import type { Entry, Touch } from './ledger.ts';

export const TOUCH_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

// The verdict of a touch as one short text: its state, the cause and the goal or the covering goal.
function stateOf(entries: Entry[], t: Touch): string {
  const learn = learnOf(entries, t);
  if (learn === null) return t.at < LEARN_FROM ? 'before learning began' : 'not learned yet';
  if (learn.verdict === 'avoidable') {
    let where = '';
    if (learn.goal !== '') where = ` (goal ${learn.goal})`;
    else if (learn.covered !== '') where = ` (covered by ${learn.covered})`;
    return `avoidable: ${learn.cause}${where}`;
  }
  if (learn.verdict === 'needed') return learn.cause === '' ? 'needed' : `needed: ${learn.cause}`;
  return `unread: ${learn.cause}`;
}

// The touches of the last seven days, oldest first, each with its verdict. Empty when there is none.
export function touchLines(entries: Entry[], now: number): string[] {
  const since = now - TOUCH_DAYS * DAY_MS;
  const touches = entries
    .filter((e): e is Touch => e.kind === 'touch' && e.at >= since)
    .sort((a, b) => a.at - b.at);
  if (touches.length === 0) return [];
  const lines = [`touches, last ${TOUCH_DAYS} days: ${touches.length}`];
  for (const t of touches) {
    const day = new Date(t.at).toISOString().slice(0, 10);
    lines.push(`  ${day} ${t.plan} ${t.what}: ${stateOf(entries, t)}`);
  }
  return lines;
}
