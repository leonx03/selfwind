import { addQuestions, readQuestions, writeQuestions } from '../align.ts';
import type { Asked } from '../align.ts';
import { statusOf } from '../status.ts';
import { carry } from './start.ts';
import type { CarryResult, Deps } from './start.ts';

export const summary = 'queue: carry every ready plan, one after the other';

export interface QueueLine { plan: string; state: 'shipped' | 'parked' | 'stopped' }

const USAGE = 'usage: selfwind queue';
const REASON_MAX = 300;
const NO_OUTPUT = 'no output';
const RECOMMENDATION = 'Read the output of the run, fix the cause, and answer this question to carry the plan on.';

function reasonText(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim().slice(0, REASON_MAX);
  return text === '' ? NO_OUTPUT : text;
}

// The last line the plan logged that holds any text.
function lastLine(logged: string[]): string {
  for (let i = logged.length - 1; i >= 0; i--) {
    if (logged[i].trim() !== '') return logged[i];
  }
  return '';
}

// Carries every plan that is Ready or Building, in the order of its id, one at a time.
export async function queueAll(opts: { root: string } & Deps): Promise<QueueLine[]> {
  const { root } = opts;
  const out = opts.log ?? (() => {});
  const now = opts.now ?? (() => Date.now());
  const seen = new Set<string>();
  const lines: QueueLine[] = [];
  for (;;) {
    const next = statusOf(root).find((p) => (p.state === 'Ready' || p.state === 'Building') && !seen.has(p.id));
    if (next === undefined) break;
    seen.add(next.id);
    out(`queue ${next.id}`);

    const logged: string[] = [];
    const log = (line: string): void => {
      logged.push(line);
      out(line);
    };
    let result: CarryResult | null = null;
    let thrown: unknown = null;
    try {
      result = await carry({ ...opts, root, planId: next.id, log });
    } catch (e) {
      thrown = e ?? new Error('');
    }

    if (result !== null && result.state === 'shipped') {
      lines.push({ plan: next.id, state: 'shipped' });
      continue;
    }
    if (result !== null && result.state === 'parked') {
      lines.push({ plan: next.id, state: 'parked' });
      continue;
    }

    const raw = thrown !== null ? (thrown instanceof Error ? thrown.message : String(thrown)) : lastLine(logged);
    const stop: Asked = { id: 'stopped', question: `Plan ${next.id} stopped: ${reasonText(raw)}`, recommendation: RECOMMENDATION };
    writeQuestions(root, next.id, addQuestions(readQuestions(root, next.id), [stop], now()));
    lines.push({ plan: next.id, state: 'stopped' });
  }
  return lines;
}

export async function main(args: string[]): Promise<number> {
  if (args.length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const log = (line: string): void => { process.stdout.write(`${line}\n`); };
  let lines: QueueLine[];
  try {
    lines = await queueAll({ root: process.cwd(), log });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
  if (lines.length === 0) {
    log('nothing to carry');
  } else {
    const count = (state: QueueLine['state']): number => lines.filter((l) => l.state === state).length;
    log(`queue: ${count('shipped')} shipped, ${count('parked')} parked, ${count('stopped')} stopped`);
  }
  return lines.every((l) => l.state === 'shipped') ? 0 : 1;
}
