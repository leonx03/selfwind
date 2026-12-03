// Describes why a plan stopped, in plain words: the kind, a one-line summary,
// and for a red suite each failing test with its error and file:line.
// Pure: reads and writes no file.

import { fileURLToPath } from 'node:url';
import { failingTests } from './failing.ts';

export type StopKind =
  | 'suite-red'
  | 'review-failed'
  | 'limit'
  | 'revert'
  | 'merge'
  | 'manual-action'
  | 'stopped';

export interface FailedTest {
  name: string;
  error: string;
  where: string;
}

export interface Stop {
  kind: StopKind;
  summary: string;
  tests: FailedTest[];
}

export const KINDS: StopKind[] = [
  'suite-red',
  'review-failed',
  'limit',
  'revert',
  'merge',
  'manual-action',
  'stopped',
];

export const KIND_LABEL: Record<StopKind, string> = {
  'suite-red': 'suite red',
  'review-failed': 'review failed',
  limit: 'limit',
  revert: 'revert',
  merge: 'merge',
  'manual-action': 'manual action',
  stopped: 'stopped',
};

export const SUMMARY_MAX = 160;

export function stopLogFile(plan: string): string {
  return `.selfwind/stops/${plan}.log`;
}

// Squeezes white space, then cuts at the last space that fits, with an ellipsis.
export function cutAtWord(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const at = t.slice(0, max).lastIndexOf(' ');
  if (at > 0) {
    const head = t.slice(0, at).replace(/[,;:]+$/, '');
    if (head !== '') return `${head}…`;
  }
  return `${t.slice(0, max - 1)}…`;
}

export function glossOf(error: string, platform: NodeJS.Platform): string | null {
  if (/\b(EPERM|EBUSY)\b/.test(error)) {
    return platform === 'win32' ? 'file lock on Windows' : 'file in use';
  }
  if (/\bENOENT\b/.test(error)) return 'missing file';
  if (/ETIMEDOUT|timed out|timeout/i.test(error)) return 'timed out';
  if (/AssertionError/.test(error)) return 'assertion failed';
  return null;
}

const SPEC_MARK = /^(\s*)✖ (.+?)(?: \(\d+(?:\.\d+)?ms\))?\s*$/;
const TAP_MARK = /^(\s*)not ok \d+ - (.+?)\s*$/;
const YAML_KEY = /^(duration_ms|type|location|failureType|code|stack):/;
const FRAME = /(?:^at .*?\(|^at |\()(.+\.test\.(?:js|ts|mjs|cjs|mts|cts)):(\d+):\d+\)?$/;

interface Mark {
  name: string;
  indent: number;
}

function markOf(line: string): Mark | null {
  const m = SPEC_MARK.exec(line) ?? TAP_MARK.exec(line);
  if (m === null) return null;
  return { name: m[2], indent: m[1].length };
}

function indentOf(line: string): number {
  return /^\s*/.exec(line)?.[0].length ?? 0;
}

// The lines after a marker that are blank or indented deeper than it.
function blockOf(lines: string[], at: number): string[] {
  const indent = indentOf(lines[at]);
  const block: string[] = [];
  for (let j = at + 1; j < lines.length; j++) {
    const l = lines[j];
    if (l.trim() !== '' && indentOf(l) <= indent) break;
    block.push(l);
  }
  return block;
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && (t[0] === "'" || t[0] === '"') && t[t.length - 1] === t[0]) {
    return t.slice(1, -1);
  }
  return t;
}

function errorOf(block: string[]): string {
  for (let k = 0; k < block.length; k++) {
    const t = block[k].trim();
    if (t === '' || t.startsWith('at ') || t === '---' || t === '...' || YAML_KEY.test(t)) continue;
    const m = /^error:\s*(.*)$/.exec(t);
    if (m) {
      let value = m[1].trim();
      if (value === '|-' || value === '>-' || value === '|' || value === '>') {
        value = block.slice(k + 1).map((l) => l.trim()).find((l) => l !== '') ?? '';
      }
      return cutAtWord(unquote(value), SUMMARY_MAX);
    }
    return cutAtWord(t, SUMMARY_MAX);
  }
  return '';
}

function normPath(path: string, bases: string[]): string {
  let s = path.trim();
  if (/^file:\/\//i.test(s)) {
    try {
      s = fileURLToPath(s);
    } catch {
      s = s.replace(/^file:\/\//i, '');
    }
  }
  s = s.replace(/\\/g, '/');
  for (const base of bases) {
    const b = base.replace(/\\/g, '/').replace(/\/+$/, '');
    if (b !== '' && s.toLowerCase().startsWith(`${b.toLowerCase()}/`)) {
      s = s.slice(b.length + 1);
      break;
    }
  }
  return s;
}

function whereOf(block: string[], before: string | undefined, bases: string[]): string {
  let found: { path: string; line: string } | null = null;
  for (const l of block) {
    const m = FRAME.exec(l.trim());
    if (m) {
      found = { path: m[1], line: m[2] };
      break;
    }
  }
  if (found === null) {
    for (const l of block) {
      const m = /^location:\s*(.+)$/.exec(l.trim());
      if (m) {
        // node writes a Windows path with doubled backslashes inside its quotes.
        const m2 = /^(.+):(\d+):\d+$/.exec(unquote(m[1]).replace(/\\\\/g, '\\'));
        if (m2) found = { path: m2[1], line: m2[2] };
        break;
      }
    }
  }
  if (found === null && before !== undefined) {
    const m = /^test at (.+):(\d+):\d+$/.exec(before.trim());
    if (m) found = { path: m[1], line: m[2] };
  }
  if (found === null) return '';
  return `${normPath(found.path, bases)}:${found.line}`;
}

// The failing tests of a suite output, each with its first error line and file:line.
export function failedTests(output: string, bases: string[]): FailedTest[] {
  const lines = output.split(/\r?\n/);
  const marks = lines.map(markOf);
  return failingTests(output).map((name) => {
    const at: number[] = [];
    marks.forEach((m, i) => {
      if (m?.name === name) at.push(i);
    });
    const chosen = at.find((i) => blockOf(lines, i).some((l) => l.trim() !== '')) ?? at[0];
    if (chosen === undefined) return { name, error: '', where: '' };
    const block = blockOf(lines, chosen);
    return {
      name,
      error: errorOf(block),
      where: whereOf(block, lines[chosen - 1], bases),
    };
  });
}

function firstLine(text: string): string {
  return text.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== '') ?? '';
}

function summaryOf(text: string): string {
  return cutAtWord(text, SUMMARY_MAX) || 'no output';
}

const ADVICE: Record<StopKind, string> = {
  'suite-red': 'Fix the failing test on the plan\'s branch, then run the suite again.',
  'review-failed': 'Read the full log, fix the cause, then carry the plan on.',
  limit: 'Wait until the seat\'s limit resets, then carry the plan on.',
  revert: 'Find why main went red and fix it, then carry the plan on.',
  merge: 'Fix the cause on the plan\'s branch, then try the merge again.',
  'manual-action': 'Read the full log, fix the cause, then carry the plan on.',
  stopped: 'Read the full log, fix the cause, then carry the plan on.',
};

const LOCK_ADVICE = 'Probably a file lock, not a fault in the plan: run the suite again.';
const CONFLICT_ADVICE = 'Merge main into the plan\'s branch and fix the conflicts, then try the merge again.';

export function describeStop(input: {
  plan: string;
  root: string;
  logged: string[];
  thrown: string | null;
  platform?: NodeJS.Platform;
}): { stop: Stop; recommendation: string } {
  const platform = input.platform ?? process.platform;
  const { plan, logged } = input;
  const bases = [`${input.root}/.selfwind/work/${plan}`, input.root];
  const done = (kind: StopKind, summary: string, tests: FailedTest[] = [], advice?: string) => ({
    stop: { kind, summary: summaryOf(summary), tests },
    recommendation: advice ?? ADVICE[kind],
  });

  if (input.thrown !== null) {
    const kind: StopKind = /\blimit/i.test(input.thrown) ? 'limit' : 'stopped';
    return done(kind, summaryOf(input.thrown));
  }

  const redLine = `red ${plan}: the suite fails on selfwind/${plan}`;
  const redAt = logged.lastIndexOf(redLine);
  if (redAt >= 0) {
    const output = logged.slice(redAt + 1).join('\n');
    const tests = failedTests(output, bases);
    if (tests.length === 0) {
      return done(
        'suite-red',
        `The suite fails on selfwind/${plan}, and its output names no failing test.`,
      );
    }
    const first = tests[0];
    const gloss = glossOf(first.error, platform);
    const count = tests.length === 1 ? '1 test failed' : `${tests.length} tests failed`;
    let summary = `${count}: ${first.name}`;
    if (gloss !== null) summary += ` (${gloss})`;
    if (tests.length > 1) summary += ` and ${tests.length - 1} more`;
    const allLock = tests.every((t) => glossOf(t.error, platform) === 'file lock on Windows');
    return done('suite-red', summaryOf(summary), tests, allLock ? LOCK_ADVICE : undefined);
  }

  const failedPrefix = `failed ${plan} `;
  const failed = logged.filter((e) => e.startsWith(failedPrefix)).at(-1);
  if (failed !== undefined) {
    const rest = failed.slice(failedPrefix.length);
    const colon = rest.indexOf(':');
    const step = colon < 0 ? rest.trim() : rest.slice(0, colon).trim();
    const detail = colon < 0 ? '' : rest.slice(colon + 1);
    const advice = /conflict/i.test(detail) ? CONFLICT_ADVICE : undefined;
    return done('merge', `The merge stopped at ${step}: ${firstLine(detail)}`, [], advice);
  }

  const readyPrefix = `not ready ${plan}: `;
  const notReady = logged.filter((e) => e.startsWith(readyPrefix)).at(-1);
  if (notReady !== undefined) {
    const detail = firstLine(notReady.slice(readyPrefix.length));
    return done('stopped', `The plan is not ready to ship: ${detail}`);
  }

  const mainRed = logged.filter((e) => /^red \S+: /.test(e) && e !== redLine).at(-1);
  if (mainRed !== undefined) {
    const detail = firstLine(mainRed.replace(/^red \S+: /, ''));
    return done('revert', `Main is red after the merge: ${detail}`);
  }

  const text = logged.filter((e) => e.trim() !== '').at(-1);
  if (text === undefined) return done('stopped', 'no output');
  const kind: StopKind = /\blimit/i.test(text) ? 'limit' : 'stopped';
  return done(kind, summaryOf(text));
}

const STOP_KEYS = ['kind', 'summary', 'tests'];
const TEST_KEYS = ['name', 'error', 'where'];

function exactKeys(v: object, keys: string[]): string | null {
  const have = Object.keys(v);
  for (const k of have) if (!keys.includes(k)) return `unknown field ${k}`;
  for (const k of keys) if (!have.includes(k)) return `missing field ${k}`;
  return null;
}

// null for a valid stop, else one reason it is refused.
export function checkStop(v: unknown): string | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'stop is not an object';
  const shape = exactKeys(v, STOP_KEYS);
  if (shape !== null) return shape;
  const s = v as Record<string, unknown>;
  if (typeof s.kind !== 'string' || !KINDS.includes(s.kind as StopKind)) return 'unknown kind';
  if (typeof s.summary !== 'string' || s.summary.trim() === '') return 'summary is blank';
  if (!Array.isArray(s.tests)) return 'tests is not an array';
  for (const t of s.tests) {
    if (typeof t !== 'object' || t === null || Array.isArray(t)) return 'test is not an object';
    const keys = exactKeys(t, TEST_KEYS);
    if (keys !== null) return keys;
    const x = t as Record<string, unknown>;
    if (typeof x.name !== 'string' || x.name.trim() === '') return 'test name is blank';
    if (typeof x.error !== 'string') return 'test error is not a string';
    if (typeof x.where !== 'string') return 'test where is not a string';
  }
  return null;
}

// The kind of a question: its stop, else its action or its id.
export function kindOf(q: { id: string; action?: unknown; stop?: Stop }): StopKind | null {
  if (q.stop !== undefined) return q.stop.kind;
  if (q.action !== undefined) return 'manual-action';
  if (q.id.startsWith('park-')) return 'review-failed';
  if (q.id.startsWith('ship-')) return 'merge';
  if (q.id.startsWith('reverted-twice')) return 'revert';
  if (/^stopped(-\d+)?$/.test(q.id)) return 'stopped';
  return null;
}

// The one line a card shows for a question.
export function whatLine(q: { question: string; stop?: Stop }): string {
  return q.stop !== undefined ? q.stop.summary : cutAtWord(q.question, SUMMARY_MAX);
}
