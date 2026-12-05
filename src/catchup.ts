import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { modelsOf } from './config.ts';
import type { Config } from './config.ts';
import { cleanEnv } from './env.ts';
import { append, ledgerFile, read } from './ledger.ts';
import { run as runProcess } from './proof.ts';
import { limitLine, pickModel, readingFields } from './seats.ts';
import type { Seat } from './seats.ts';
import type { Start } from './run.ts';
import { skillBody } from './run.ts';
import { branchName, ensureWork, git, mergeMain } from './tree.ts';

export interface CatchUpOpts {
  root: string; planId: string; checkpoint: string;
  start: Start; seats: Seat[]; config: Config;
  now: () => number; sleep: (ms: number) => Promise<void>; log: (line: string) => void;
}
export type CatchUpResult =
  | { state: 'current' } | { state: 'merged'; commit: string } | { state: 'resolved'; commit: string }
  | { state: 'parked'; files: string[]; question: string; recommendation: string };

export function resolveBrief(planId: string, files: string[]): string {
  return [
    '## Resolve the merge of main',
    '',
    `The newest main is being merged into the branch of plan \`${planId}\`, and these files conflict:`,
    '',
    ...files.map((f) => `- \`${f}\``),
    '',
    'Change only these files.',
    'Remove every conflict marker and keep what both sides meant.',
    'Run no git command.',
    '',
    'There is no plan task and there are no pins.',
    '',
  ].join('\n');
}

function hasMarkers(file: string): boolean {
  return readFileSync(file, 'utf8').split(/\r?\n/).some((l) => l.startsWith('<<<<<<< ') || l.startsWith('>>>>>>> '));
}

// Merges the newest main into the plan's worktree. A conflict becomes one builder session that resolves it, and the suite must pass before the merge lands.
export async function catchUp(opts: CatchUpOpts): Promise<CatchUpResult> {
  const { root, planId, checkpoint, start, seats, config, now, sleep, log } = opts;
  const work = ensureWork(root, planId);
  const before = git(work, ['rev-parse', 'HEAD']).trim();
  const merged = mergeMain(root, planId, { keep: true });
  if (merged.state === 'current') return merged;
  if (merged.state === 'merged') {
    log(`merged main into ${branchName(planId)} at ${merged.commit.slice(0, 7)}`);
    return merged;
  }
  const files = merged.files;
  const ledger = ledgerFile(root);
  log(`main conflicts with ${branchName(planId)}: ${files.join(', ')}`);

  // Puts the branch back where it was and parks the plan with a question that names the files.
  const park = (reason: string): CatchUpResult => {
    try { git(work, ['merge', '--abort']); } catch { /* no merge in progress */ }
    git(work, ['reset', '--hard', before]);
    git(work, ['clean', '-fd']);
    return {
      state: 'parked',
      files,
      question: `Main conflicts with the branch of plan ${planId} in ${files.join(', ')}, and the resolve task failed: ${reason}. How should these files be merged?`,
      recommendation: `Merge main into ${branchName(planId)} in .selfwind/work/${planId} by hand, resolve ${files.join(', ')}, commit, and answer this question; the plan then goes on from main.`,
    };
  };

  if (config.suite === null) return park('no suite is declared');

  const builders = modelsOf(config, 'builder');
  let r;
  let outcome: 'ok' | 'error' | 'timeout';
  for (;;) {
    const picked = pickModel(seats, read(ledger), now(), config.window_ms, builders, 0);
    if (!('seat' in picked)) {
      await sleep(Math.max(0, picked.waitUntil - now()));
      continue;
    }
    const [model, effort] = builders[picked.level];
    const at = now();
    r = await start({
      prompt: `${skillBody('builder')}\n\n${resolveBrief(planId, files)}`,
      cwd: work, model, effort, role: 'builder', seat: { name: picked.seat.name, dir: picked.seat.dir },
      deadlineMs: config.deadlines.build,
    });
    const u = r.usage;
    append(ledger, {
      kind: 'session', at, plan: planId, checkpoint, task: 'merge-main', role: 'builder', seat: picked.seat.name,
      model, effort, in: u.in, out: u.out, cache_read: u.cache_read, cache_write: u.cache_write, wall_ms: r.wallMs,
      outcome: r.limited ? 'limited' : r.timedOut ? 'timeout' : r.ok ? 'ok' : 'error',
      ...(typeof r.turns === 'number' ? { turns: r.turns } : {}),
      ...readingFields(r.limits),
    });
    if (r.limited) {
      append(ledger, limitLine(picked.seat.name, model, r, now()));
      continue;
    }
    outcome = r.ok ? 'ok' : r.timedOut ? 'timeout' : 'error';
    break;
  }

  if (outcome !== 'ok') return park(`the session ended with ${outcome}`);
  const marked = files.find((f) => existsSync(join(work, f)) && hasMarkers(join(work, f)));
  if (marked !== undefined) return park(`conflict markers are left in ${marked}`);
  const mergeHead = resolve(work, git(work, ['rev-parse', '--git-path', 'MERGE_HEAD']).trim());
  if (git(work, ['rev-parse', 'HEAD']).trim() !== before || !existsSync(mergeHead)) return park('the session changed the merge itself');

  git(work, ['add', '--', ...files]);
  git(work, ['commit', '--no-edit']);
  // Drops every other change the session made.
  git(work, ['reset', '--hard', 'HEAD']);
  git(work, ['clean', '-fd']);

  const suite = await runProcess(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });
  if (suite.code !== 0) return park('the suite failed');

  const head = git(work, ['rev-parse', 'HEAD']).trim();
  log(`resolved main into ${branchName(planId)} at ${head.slice(0, 7)}`);
  return { state: 'resolved', commit: head };
}
