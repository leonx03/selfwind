import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readConfig } from './config.ts';
import type { Config } from './config.ts';
import { cleanEnv } from './env.ts';
import { loadPlan, writePlan } from './plan.ts';
import { safePath } from './paths.ts';
import { run } from './proof.ts';
import type { Run } from './proof.ts';
import { branchName, dropScratch, git } from './tree.ts';

export interface HealOpts { root: string; config?: Config; now?: () => number; log?: (line: string) => void }
export type HealResult =
  | { state: 'green'; main: string }
  | { state: 'no-suite' }
  | { state: 'reverted'; main: string; merge: string; plan: string; pushed: boolean; output: string }
  | { state: 'red'; main: string; detail: string; output: string };
export interface ReleaseOpts { root: string; config?: Config; approved?: string[]; now?: () => number; log?: (line: string) => void }
export type ReleaseResult =
  | { state: 'none' }
  | { state: 'released' }
  | { state: 'parked'; question: string; recommendation: string }
  | { state: 'rolled-back'; step: 'release' | 'health'; output: string; rollback: 'ok' | 'failed' | 'none'; merge: string | null; pushed: boolean };

const SHIP = /^selfwind: ship ([a-z0-9][a-z0-9.-]*)$/;

function tryGit(cwd: string, args: string[]): string | null {
  try {
    return git(cwd, args);
  } catch {
    return null;
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function mainOf(root: string): string {
  const name = tryGit(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])?.trim();
  if (!name) throw new Error('the root has no branch checked out');
  return name;
}

function configOf(root: string, config: Config | undefined): Config {
  if (config) return config;
  const r = readConfig(root);
  if (r.config === null) throw new Error(r.errors.join('; ') || 'no config');
  return r.config;
}

export function lastShip(root: string): { merge: string; plan: string; planFile: string | null } | null {
  const merge = tryGit(root, ['rev-list', '--first-parent', '--merges', '-n', '1', 'HEAD'])?.trim();
  if (!merge) return null;
  const message = tryGit(root, ['log', '-1', '--format=%B', merge]);
  if (message === null) return null;
  const lines = message.split('\n');
  const m = SHIP.exec((lines[0] ?? '').trimEnd());
  if (!m) return null;
  const plan = m[1] as string;
  const planLine = lines.find((l) => l.startsWith('Plan: '));
  let planFile: string | null = null;
  if (planLine !== undefined) {
    const p = planLine.slice('Plan: '.length).trim();
    if (safePath(p) && p.endsWith('.md')) planFile = p;
  }
  const after = tryGit(root, ['log', '--first-parent', '--format=%B', `${merge}..HEAD`]) ?? '';
  if (after.includes(`This reverts commit ${merge}`)) return null;
  return { merge, plan, planFile };
}

export function revertShip(root: string, why: string, now: number): { merge: string; plan: string; pushed: boolean } | { error: string } {
  const ship = lastShip(root);
  if (!ship) return { error: 'no ship to revert' };
  const main = mainOf(root);

  try {
    git(root, ['revert', '-m', '1', '--no-edit', ship.merge]);
  } catch (e) {
    tryGit(root, ['revert', '--abort']);
    return { error: `revert failed: ${errorText(e)}` };
  }

  dropScratch(root, resolve(root, '.selfwind', 'work', ship.plan));
  tryGit(root, ['branch', '-D', branchName(ship.plan)]);

  if (ship.planFile !== null) {
    const file = join(root, ship.planFile);
    if (existsSync(file)) {
      const text = readFileSync(file, 'utf8');
      const { plan } = loadPlan(text);
      const cp = plan?.checkpoints.find((c) => c.status === 'open');
      if (plan && cp) {
        const reason = why.replace(/\s+/g, ' ').trim().slice(0, 300);
        cp.evidence = `${new Date(now).toISOString()}: reverted ${ship.merge.slice(0, 7)}: ${reason}`;
        writeFileSync(file, writePlan(text, plan));
        git(root, ['add', '--', ship.planFile]);
        git(root, ['commit', '-q', '-m', `selfwind: reopen ${ship.plan}`, '--', ship.planFile]);
      }
    }
  }

  let pushed = false;
  if (tryGit(root, ['config', '--get', 'remote.origin.url']) !== null) {
    pushed = tryGit(root, ['push', 'origin', `refs/heads/${main}:refs/heads/${main}`]) !== null;
  }
  return { merge: ship.merge, plan: ship.plan, pushed };
}

export async function heal(opts: HealOpts): Promise<HealResult> {
  const { root } = opts;
  const main = mainOf(root);
  const config = configOf(root, opts.config);
  const log = opts.log ?? (() => {});
  const now = opts.now ?? Date.now;
  if (config.suite === null) return { state: 'no-suite' };

  const dir = join(root, '.selfwind', 'heal');
  let result: Run;
  log(`heal ${main} suite`);
  dropScratch(root, dir);
  try {
    git(root, ['worktree', 'add', '--detach', dir, main]);
    result = await run(config.suite, { cwd: dir, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });
  } finally {
    dropScratch(root, dir);
  }

  if (result.code === 0) return { state: 'green', main };
  const detail = `the suite is red on ${main}: ${result.output}`;
  log(`heal ${main} revert`);
  const rv = revertShip(root, detail, now());
  if ('error' in rv) return { state: 'red', main, detail: rv.error, output: result.output };
  return { state: 'reverted', main, merge: rv.merge, plan: rv.plan, pushed: rv.pushed, output: result.output };
}

export async function release(opts: ReleaseOpts): Promise<ReleaseResult> {
  const { root } = opts;
  const main = mainOf(root);
  const config = configOf(root, opts.config);
  const approved = opts.approved ?? [];
  const log = opts.log ?? (() => {});
  const now = opts.now ?? Date.now;
  if (config.release === null && config.health === null) return { state: 'none' };
  if (config.gates.includes('release') && !approved.includes('release')) {
    return {
      state: 'parked',
      question: `Release ${main}?`,
      recommendation: `Approve the release of ${main}: a failed release or health check rolls the merge back.`,
    };
  }

  const rollBack = async (step: 'release' | 'health', output: string): Promise<ReleaseResult> => {
    let rollback: 'ok' | 'failed' | 'none' = 'none';
    if (config.rollback !== null) {
      log(`release ${main} rollback`);
      const r = await run(config.rollback, { cwd: root, timeoutMs: config.deadlines.use });
      rollback = r.code === 0 ? 'ok' : 'failed';
    }
    const rv = revertShip(root, `the ${step} command failed: ${output}`, now());
    if ('error' in rv) return { state: 'rolled-back', step, output, rollback, merge: null, pushed: false };
    return { state: 'rolled-back', step, output, rollback, merge: rv.merge, pushed: rv.pushed };
  };

  if (config.release !== null) {
    log(`release ${main} release`);
    const r = await run(config.release, { cwd: root, timeoutMs: config.deadlines.use });
    if (r.code !== 0) return rollBack('release', r.output);
  }
  if (config.health !== null) {
    log(`release ${main} health`);
    const r = await run(config.health, { cwd: root, timeoutMs: config.deadlines.use });
    if (r.code !== 0) return rollBack('health', r.output);
  }
  return { state: 'released' };
}
