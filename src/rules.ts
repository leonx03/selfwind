import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './proof.ts';

export interface RuleMiss { task: string; rule: string; test: string; reason: string }

export function escapeName(name: string): string {
  return name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
}

function occurrences(text: string, name: string): number {
  let n = 0;
  for (const q of ["'", '"', '`']) n += text.split(`${q}${name}${q}`).length - 1;
  return n;
}

// Counts the string literals of the name in the owned files. A file that cannot be read counts 0.
function locate(cwd: string, owns: string[], name: string): { count: number; file: string } {
  let count = 0;
  let file = '';
  for (const f of owns) {
    const path = join(cwd, f);
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    const n = occurrences(text, name);
    if (n > 0 && file === '') file = f;
    count += n;
  }
  return { count, file };
}

async function checkOne(cwd: string, owns: string[], name: string, opts: { env?: Record<string, string>; timeoutMs?: number }): Promise<string | null> {
  const { count, file } = locate(cwd, owns, name);
  if (count === 0) return `no test named "${name}" in the files the task owns`;
  if (count > 1) return `the test name "${name}" stands ${count} times in the files the task owns`;
  const where = `the test "${name}" in ${file}`;
  // The TAP report goes to a file, because the run's own output keeps only its last 2000 characters.
  const dir = mkdtempSync(join(tmpdir(), 'rules-tap-'));
  try {
    const report = join(dir, 'report.tap');
    const r = await run([process.execPath, '--test', '--test-reporter=tap', `--test-reporter-destination=${report}`, '--test-name-pattern', escapeName(name), file], { cwd, env: opts.env, timeoutMs: opts.timeoutMs });
    if (r.timedOut) return `${where} timed out`;
    const tap = existsSync(report) ? readFileSync(report, 'utf8') : r.output;
    if (r.code !== 0) return `${where} does not pass\n${tap.slice(-2000)}`;
    // Node also reports a pass for the file when the name matches no test, so the named test's own line must be there.
    const named = new RegExp(`^\\s*ok \\d+ - ${escapeName(name)}(?: |$)`, 'm');
    if (!/^# pass [1-9]\d*$/m.test(tap) || !named.test(tap)) return `${where} ran no test`;
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Never throws: an error on one rule is a miss for that rule, and the check goes on.
export async function checkRules(cwd: string, tasks: { id: string; owns: string[]; rules?: { rule: string; test: string }[] }[], opts: { env?: Record<string, string>; timeoutMs?: number }): Promise<RuleMiss[]> {
  const misses: RuleMiss[] = [];
  for (const task of tasks) {
    for (const r of task.rules ?? []) {
      try {
        const reason = await checkOne(cwd, task.owns, r.test, opts);
        if (reason !== null) misses.push({ task: task.id, rule: r.rule, test: r.test, reason });
      } catch (e) {
        misses.push({ task: task.id, rule: r?.rule, test: r?.test, reason: `the rule check failed: ${(e as Error).message}` });
      }
    }
  }
  return misses;
}
