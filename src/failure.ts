import { scan } from './scan.ts';
import { stepLines } from './actions.ts';
import type { Action } from './actions.ts';

// The failure text of a manual action: the plan, the action, what it does, the failed step and the last lines of standard error.
export const KEPT_LINES = 20;
export const LINE_CUT = 300;
export const TAIL_BYTES = 65536;

// Keeps the last `limit` bytes that a command wrote on standard error.
export function errTail(limit = TAIL_BYTES): { add(chunk: Uint8Array): void; text(): string; held(): number } {
  let bytes = new Uint8Array(0);
  let dropped = false;
  return {
    add(chunk: Uint8Array): void {
      const all = new Uint8Array(bytes.length + chunk.length);
      all.set(bytes);
      all.set(chunk, bytes.length);
      if (all.length > limit) {
        dropped = true;
        bytes = all.slice(all.length - limit);
      } else {
        bytes = all;
      }
    },
    text(): string {
      let kept = bytes;
      if (dropped) {
        // The first line of what is held may be cut: it is left out.
        const nl = bytes.indexOf(10);
        if (nl < 0) return '';
        kept = bytes.subarray(nl + 1);
      }
      return new TextDecoder('utf-8', { ignoreBOM: true }).decode(kept);
    },
    held: () => bytes.length,
  };
}

export interface Failure {
  plan: string;
  action: Action;
  step: number;
  code: number | null;
  stderr: string;
  asked: [string, string][];
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function failureGoal(f: Failure): string {
  const { plan, action, step, code } = f;

  // Each asked value becomes its {name}, in one pass; the longer value counts where two start at one place.
  const names = new Map<string, string>();
  for (const [name, value] of f.asked) if (value !== '' && !names.has(value)) names.set(value, name);
  let text = f.stderr;
  if (names.size > 0) {
    const values = [...names.keys()].sort((a, b) => b.length - a.length);
    const re = new RegExp(values.map(escapeRe).join('|'), 'g');
    text = text.replace(re, (m) => `{${names.get(m)}}`);
  }

  // Each line loses its end white space and what a terminal shows as written over; empty lines are left out.
  const lines = text
    .split('\n')
    .map((l) => {
      const t = l.trimEnd();
      return t.slice(t.lastIndexOf('\r') + 1);
    })
    .filter((l) => l !== '');
  const kept = lines.slice(-KEPT_LINES);

  let tail: string[];
  if (scan(kept.join('\n')).length > 0) {
    tail = ['The lines it wrote on standard error are left out: they hold what reads as a secret.'];
  } else if (kept.length === 0) {
    tail = ['It wrote nothing on standard error.'];
  } else {
    tail = [
      'The last lines it wrote on standard error, with each value the owner typed shown as its {name}:',
      ...kept.map((l) => l.slice(0, LINE_CUT)),
    ];
  }

  return [
    `Manual action ${action.id} of plan ${plan} failed at step ${step}. Its steps stand in plans/${plan}.actions.json. Find the cause and fix it in the repo, or, when only the owner can fix it, say exactly what the owner has to change. Then the owner reruns \`selfwind act ${plan} ${action.id}\`, which goes on at the failed step.`,
    '',
    `What the action does: ${action.what}`,
    `The step that failed: ${stepLines(action)[step - 1]}`,
    code === null ? 'How it ended: did not start' : `How it ended: exit code ${code}`,
    ...tail,
  ].join('\n');
}
