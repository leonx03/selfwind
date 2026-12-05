// The fix of a red ship suite: one builder session per level of the builder ladder, in the plan's worktree. A fix is taken only
// when the whole suite is green again, touches no protected path and the plan's own file, and holds no secret-shaped text.
import type { SessionResult } from './adapters/claude-code.ts';
import { fence } from './brief.ts';
import { modelsOf } from './config.ts';
import type { Config } from './config.ts';
import { cleanEnv } from './env.ts';
import { failingTests } from './failing.ts';
import { append, ledgerFile, modelTime, read } from './ledger.ts';
import { scanDiff } from './scan.ts';
import { limitLine, pickModel, readingFields } from './seats.ts';
import type { Seat } from './seats.ts';
import type { Start } from './run.ts';
import { skillBody } from './run.ts';
import { run } from './proof.ts';
import { commit, ensureWork, git, resetWork, stage } from './tree.ts';

export const FIX_TASK = 'ship-fix';
const SUITE_TAIL = 20000;

export interface FixOpts {
  root: string; planId: string; output: string;
  start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}
export type FixResult = { state: 'fixed'; commit: string } | { state: 'failed' };

function outcomeOf(r: SessionResult): 'ok' | 'error' | 'timeout' | 'limited' {
  return r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error';
}

// The protected path check of promote.ts: a path is protected when its lower-cased form starts with the lower-cased entry.
function isProtected(rel: string, prefixes: string[]): boolean {
  const low = rel.toLowerCase();
  return prefixes.some((p) => low.startsWith(p.toLowerCase()));
}

export function fixBrief(planId: string, output: string, protectedPaths: string[]): string {
  const names = failingTests(output);
  const tests = names.length === 0 ? ['- no test named'] : names.map((n) => `- ${n}`);
  const guarded = protectedPaths.length === 0 ? 'none' : protectedPaths.map((p) => `\`${p}\``).join(', ');
  return [
    `# Ship fix brief: ${planId}`,
    '',
    `Every checkpoint of the plan is done, but the whole suite fails twice on the branch \`selfwind/${planId}\`, so it is not flaky.`,
    '',
    '- Make the smallest change that makes the whole suite green again. Fix the cause; do not delete or skip a test to hide it.',
    `- You work in the plan's worktree. Any file may change except \`plans/${planId}.md\` and the protected paths: ${guarded}.`,
    '- Commit nothing; reply in one short paragraph with what you changed.',
    '',
    '## Failing tests',
    '',
    ...tests,
    '',
    '## Suite output',
    '',
    fence(output.slice(-SUITE_TAIL)),
    '',
  ].join('\n');
}

// The paths a worktree changes, untracked files included. A rename counts with both of its paths.
function changedPaths(work: string): string[] {
  const parts = git(work, ['status', '--porcelain', '-z', '--untracked-files=all']).split('\0');
  const paths: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    if (entry[0] === 'R' || entry[1] === 'R' || entry[0] === 'C' || entry[1] === 'C') {
      i++;
      if (i < parts.length && parts[i] !== '') paths.push(parts[i]);
    }
  }
  return paths;
}

// Runs the fix sessions, one per level, until one fix leaves the whole suite green and passes every check. It never throws on a
// failed fix: it returns failed, and the caller stops the plan.
export async function fixSuite(opts: FixOpts): Promise<FixResult> {
  const { root, planId, config, seats, now, sleep, log, start } = opts;
  const suite = config.suite;
  if (suite === null) return { state: 'failed' };
  const work = ensureWork(root, planId);
  const planFile = `plans/${planId}.md`;
  const builders = modelsOf(config, 'builder');
  const ledger = ledgerFile(root);
  const base = `${skillBody('builder')}\n\n${fixBrief(planId, opts.output, config.protected)}`;
  let note: string | null = null;

  for (let level = 0; level < builders.length; level++) {
    let r: SessionResult;
    let model: string;
    let effort: string;
    for (;;) {
      let picked = pickModel(seats, read(ledger), now(), config.window_ms, builders, level);
      while (!('seat' in picked)) {
        await sleep(Math.max(0, picked.waitUntil - now()));
        picked = pickModel(seats, read(ledger), now(), config.window_ms, builders, level);
      }
      const seat = picked.seat;
      [model, effort] = builders[picked.level];
      const prompt = note === null ? base : `${base}\n## Last attempt\n\n${fence(note)}`;
      log(`ship fix ${planId} level ${level}`);
      const at = now();
      r = await start({
        prompt, cwd: work, model, effort, role: 'builder',
        seat: { name: seat.name, dir: seat.dir }, deadlineMs: config.deadlines.build,
      });
      const u = r.usage;
      append(ledger, {
        kind: 'session', at, plan: planId, checkpoint: '', task: FIX_TASK, role: 'builder', seat: seat.name, model, effort,
        in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs, outcome: outcomeOf(r),
        ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
        ...modelTime(r),
        ...readingFields(r.limits),
      });
      if (!r.limited) break;
      append(ledger, limitLine(seat.name, model, r, now()));
      resetWork(work);
    }

    if (outcomeOf(r) !== 'ok') {
      resetWork(work);
      note = `the fix session ended with ${outcomeOf(r)}`;
      continue;
    }
    const changed = changedPaths(work);
    if (changed.length === 0) {
      note = 'the fix session changed nothing';
      continue;
    }
    const guarded = changed.find((p) => p === planFile || isProtected(p, config.protected));
    if (guarded !== undefined) {
      resetWork(work);
      note = `changed a protected path: ${guarded}`;
      continue;
    }

    const check = await run(suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });
    if (check.code !== 0) {
      const names = failingTests(check.output).map((n) => `- ${n}`);
      note = ['the suite is still red', ...names, '', check.output.slice(-SUITE_TAIL)].join('\n');
      resetWork(work);
      log(`ship fix ${planId} level ${level}: red`);
      continue;
    }

    const findings = scanDiff(stage(work, changed));
    if (findings.length > 0) {
      resetWork(work);
      note = ['the fix holds secret-shaped text:', ...findings.map((f) => `${f.file}:${f.line} ${f.shape}`)].join('\n');
      continue;
    }
    const sha = commit(work, `selfwind: ${planId} ship fix`);
    log(`ship fix ${planId}: green`);
    return { state: 'fixed', commit: sha };
  }

  log(`ship fix ${planId}: failed on every level`);
  return { state: 'failed' };
}
