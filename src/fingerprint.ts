import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';

// The text of a run with the parts that change from one run to the next taken out: times, durations and paths under the temp folder.
export function clean(text: string, tmp: string = tmpdir()): string {
  let out = text.replace(/\r\n/g, '\n');
  out = out.replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g, '<time>');
  out = out.replace(/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '<time>');
  out = out.replace(/duration_ms\s*:?\s*\d+(?:\.\d+)?/g, 'duration_ms <time>');
  out = out.replace(/\b\d+(?:\.\d+)?\s?(?:ms|s)\b/g, '<time>');
  for (const re of tmpPatterns(tmp)) out = out.replace(re, '<tmp>');
  return out;
}

// The three forms of the temp folder a run may print: as it is, with `/` for each `\`, and with `\\` for each `\`.
function tmpPatterns(tmp: string): RegExp[] {
  const forms = [tmp, tmp.replace(/\\/g, '/'), tmp.replace(/\\/g, '\\\\')];
  return forms.map((form) => new RegExp(`${form.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}[^\\s"']*`, 'gi'));
}

// The first 12 hex characters of the sha256 of the cleaned text.
const hash = (text: string): string => createHash('sha256').update(clean(text)).digest('hex').slice(0, 12);

// The print of a use run: its exit code (or timeout) and the hash of its output.
export function usePrint(r: { code: number | null; timedOut: boolean; output: string }): string {
  return r.timedOut ? `timeout ${hash(r.output)}` : `exit ${r.code} ${hash(r.output)}`;
}

// The print of a proof: the failing criteria and the missed rule tests, sorted and once each. With neither, the exit code and the output hash.
export function provePrint(criteria: string[], rules: string[], code: number | null, output: string): string {
  const parts = [
    ...[...new Set(criteria)].sort().map((id) => `criterion ${id}`),
    ...[...new Set(rules)].sort().map((test) => `rule ${test}`),
  ];
  if (parts.length === 0) return `exit ${code} ${hash(output)}`;
  return parts.join('; ');
}
