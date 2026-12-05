import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { readConfig } from './config.ts';
import type { Config } from './config.ts';
import { cleanEnv } from './env.ts';
import { failingTests } from './failing.ts';
import { flakyGoals } from './flakygoal.ts';
import { append, ledgerFile, read, stepOutcome } from './ledger.ts';
import { loadPlan } from './plan.ts';
import { safePath } from './paths.ts';
import { run } from './proof.ts';
import { branchName, ensureWork, git } from './tree.ts';

export type Hub = (args: string[], cwd: string) => { code: number | null; output: string };
export interface ShipOpts { root: string; planFile: string; config?: Config; approved?: string[]; hub?: Hub; now?: () => number; log?: (line: string) => void }
export type ShipResult =
  | { state: 'shipped'; main: string; commit: string; already: boolean; pushed: boolean; tested?: string }
  | { state: 'not-ready'; detail: string }
  | { state: 'red'; output: string }
  | { state: 'parked'; question: string; recommendation: string }
  | { state: 'failed'; step: 'merge' | 'push' | 'pull-request' | 'pull'; detail: string };

const PLAN_ID = /^[a-z0-9][a-z0-9.-]*$/;
const GITHUB = /^(https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i;
const MAX_BUFFER = 256 * 1024 * 1024;

export function isGitHub(url: string): boolean {
  return GITHUB.test(url.toLowerCase());
}

const defaultHub: Hub = (args, cwd) => {
  const r = spawnSync('gh', args, { cwd, shell: false, windowsHide: true, encoding: 'utf8' });
  return { code: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

function succeeds(cwd: string, args: string[]): boolean {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
}

function gitOut(cwd: string, args: string[]): string | null {
  try {
    return git(cwd, args).trim();
  } catch {
    return null;
  }
}

// Like git() but keeps the exit code and the text git printed, conflicts included.
function gitCapture(cwd: string, args: string[]): { code: number; output: string } {
  const r = spawnSync('git', args, { cwd, shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: MAX_BUFFER, env: process.env });
  return { code: r.status ?? 1, output: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

// Writes the shipped line of a merge that was found in place, when the ledger has none of the plan.
function lineFor(ledgerPath: string, planId: string, at: number): void {
  const entries = read(ledgerPath);
  if (entries.some((e) => e.kind === 'shipped' && e.plan === planId)) return;
  const mine = entries.filter((e) => 'plan' in e && e.plan === planId).map((e) => e.at);
  append(ledgerPath, { kind: 'shipped', at, plan: planId, started_at: mine.length > 0 ? Math.min(...mine) : at });
}

// The hash of the ship of this plan on main, or null when main does not hold it or a newer commit reverts it.
function shipOn(root: string, mainRef: string, subject: string): string | null {
  const log = gitOut(root, ['log', '--first-parent', '--format=%H%x09%s', mainRef]) ?? '';
  const found = log.split('\n').map((l) => l.split('\t')).find((p) => p[1] === subject);
  if (found === undefined) return null;
  const hash = found[0] ?? '';
  const after = gitOut(root, ['log', '--first-parent', '--format=%B', `${hash}..${mainRef}`]) ?? '';
  if (after.includes(`This reverts commit ${hash}`)) return null;
  return hash;
}

// The principle files the branch adds or deletes since it left main, in the order of their paths.
function principleFiles(root: string, mainRef: string, branch: string): string[] {
  const out = git(root, ['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '--diff-filter=AD', mainRef + '...refs/heads/' + branch, '--', 'principles']);
  return out.split('\n').map((l) => l.trim()).filter((l) => /^principles\/[^/]+\.md$/.test(l)).sort();
}

function readCfg(root: string): Config {
  const { config, errors } = readConfig(root);
  if (config === null || errors.length > 0) throw new Error(errors.join('; ') || 'the config cannot be read');
  return config;
}

export async function ship(opts: ShipOpts): Promise<ShipResult> {
  const root = opts.root;
  const planFile = opts.planFile;
  if (!isAbsolute(root)) throw new Error(`root must be an absolute path: ${root}`);
  if (!safePath(planFile) || !planFile.endsWith('.md')) throw new Error(`not a plan file: ${planFile}`);
  const planId = planFile.slice(planFile.lastIndexOf('/') + 1, -3);
  if (!PLAN_ID.test(planId)) throw new Error(`invalid plan id: ${planId}`);

  const config = opts.config ?? readCfg(root);
  const approved = opts.approved ?? [];
  const hub = opts.hub ?? defaultHub;
  const now = opts.now ?? (() => Date.now());
  const log = opts.log ?? (() => {});

  const main = gitOut(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  if (main === null || main === '') throw new Error('the root has no branch checked out');
  const branch = branchName(planId);
  const subject = `selfwind: ship ${planId}`;
  const body = `Plan: ${planFile}`;
  const mainRef = `refs/heads/${main}`;

  // 1. No branch: a ship that main holds is already done, a tidy run may have removed the branch.
  if (!succeeds(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])) {
    if (shipOn(root, mainRef, subject) === null) return { state: 'not-ready', detail: `no branch ${branch}` };
    return { state: 'shipped', main, commit: gitOut(root, ['rev-parse', mainRef]) ?? '', already: true, pushed: false };
  }

  // 2. The plan on the branch must have every checkpoint done.
  const work = ensureWork(root, planId);
  const planPath = join(work, planFile);
  if (!existsSync(planPath)) return { state: 'not-ready', detail: `the plan is not on ${branch}` };
  const { plan, errors } = loadPlan(readFileSync(planPath, 'utf8'));
  if (plan === null || errors.length > 0) throw new Error(errors.join('; ') || 'the plan cannot be read');
  const open = plan.checkpoints.filter((c) => c.status === 'open').map((c) => c.id);
  if (open.length > 0) return { state: 'not-ready', detail: `open: ${open.join(' ')}` };

  const url = gitOut(root, ['config', '--get', 'remote.origin.url']);
  const remote = url !== null && url !== '';
  const github = remote && isGitHub(url);

  // 3. Merged already: finish the push a killed or failed call left behind.
  if (succeeds(root, ['merge-base', '--is-ancestor', branch, main])) {
    let pushed = false;
    if (remote && !github) {
      log(`ship ${planId} push`);
      const p = gitCapture(root, ['push', 'origin', `${mainRef}:${mainRef}`]);
      if (p.code !== 0) return { state: 'failed', step: 'push', detail: p.output };
      pushed = true;
    }
    lineFor(ledgerFile(root), planId, now());
    return { state: 'shipped', main, commit: gitOut(root, ['rev-parse', mainRef]) ?? '', already: true, pushed };
  }

  // 4. The whole suite on the plan's branch, in the clean environment.
  if (config.suite === null) {
    return {
      state: 'parked',
      question: `No suite is declared, so nothing shows that the whole repo still works with the branch of plan ${planId}. Which command runs the full suite of this repo?`,
      recommendation: 'Add "suite" to selfwind.config.json, the command that runs the whole suite, and run the plan again.',
    };
  }
  const tested = git(work, ['rev-parse', 'HEAD^{tree}']).trim();
  log(`ship ${planId} suite`);
  const suiteAt = now();
  const suiteRun = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });
  append(ledgerFile(root), { kind: 'step', at: suiteAt, plan: planId, checkpoint: '', step: 'suite', wall_ms: now() - suiteAt, outcome: stepOutcome(suiteRun) });
  if (suiteRun.code !== 0) {
    // A red run is proof only when the same suite on the same work tree is red again.
    const againAt = now();
    const again = await run(config.suite, { cwd: work, env: cleanEnv(process.env), timeoutMs: config.deadlines.suite });
    append(ledgerFile(root), { kind: 'step', at: againAt, plan: planId, checkpoint: '', step: 'suite', wall_ms: now() - againAt, outcome: stepOutcome(again) });
    if (again.code !== 0) return { state: 'red', output: `${suiteRun.output}\n${again.output}` };
    const names = failingTests(suiteRun.output).join('; ');
    log(`ship ${planId} flaky: ${names === '' ? 'no test named' : names}`);
    append(ledgerFile(root), { kind: 'flaky', at: now(), plan: planId, where: 'ship', tests: names });
    await flakyGoals(root, now(), log);
  }

  // 5. The gate. A plan shipped before and reverted merges again only when a human says so.
  const ledgerPath = ledgerFile(root);
  const shippedBefore = read(ledgerPath).some((e) => e.kind === 'shipped' && e.plan === planId);
  const changed = principleFiles(root, mainRef, branch);
  if (!approved.includes('merge') && (config.gates.includes('merge') || shippedBefore || changed.length > 0)) {
    if (shippedBefore) {
      return {
        state: 'parked',
        question: `Plan ${planId} was shipped before and its branch is not in ${main}. Merge it again?`,
        recommendation: 'Yes, if the revert was understood and the suite is green on this branch.',
      };
    }
    if (changed.length > 0) {
      return {
        state: 'parked',
        question: `Plan ${planId} adds or removes a principle: ${changed.join(', ')}. A principle is learned or removed only when the owner says yes. Merge it into ${main}?`,
        recommendation: 'Yes, when every session should work by this from now on: the suite is green and every checkpoint is done.',
      };
    }
    return {
      state: 'parked',
      question: `Merge plan ${planId} into ${main}?`,
      recommendation: 'Yes: the suite is green and every checkpoint is done.',
    };
  }

  // 6. The merge, by the remote.
  log(`ship ${planId} merge`);
  const mergeAt = now();
  const mergeStep = (outcome: 'ok' | 'failed'): void => {
    append(ledgerFile(root), { kind: 'step', at: mergeAt, plan: planId, checkpoint: '', step: 'merge', wall_ms: now() - mergeAt, outcome });
  };
  let pushed = false;
  if (github) {
    log(`ship ${planId} push`);
    const p = gitCapture(root, ['push', '--force', 'origin', `refs/heads/${branch}:refs/heads/${branch}`]);
    if (p.code !== 0) { mergeStep('failed'); return { state: 'failed', step: 'push', detail: p.output }; }
    const created = hub(['pr', 'create', '--base', main, '--head', branch, '--title', subject, '--body', body], root);
    if (created.code !== 0 && !created.output.includes('already exists')) {
      mergeStep('failed');
      return { state: 'failed', step: 'pull-request', detail: created.output };
    }
    const merged = hub(['pr', 'merge', branch, '--merge', '--subject', subject, '--body', body], root);
    if (merged.code !== 0) { mergeStep('failed'); return { state: 'failed', step: 'pull-request', detail: merged.output }; }
    const pull = gitCapture(root, ['pull', '--ff-only', 'origin', main]);
    if (pull.code !== 0 || !succeeds(root, ['merge-base', '--is-ancestor', branch, main])) {
      mergeStep('failed');
      return { state: 'failed', step: 'pull', detail: pull.output || `${branch} is not in ${main}` };
    }
    gitCapture(root, ['push', 'origin', '--delete', `refs/heads/${branch}`]);
    pushed = true;
  } else {
    const m = gitCapture(root, ['merge', '--no-ff', '-m', subject, '-m', body, branch]);
    if (m.code !== 0) {
      gitCapture(root, ['merge', '--abort']);
      mergeStep('failed');
      return { state: 'failed', step: 'merge', detail: m.output };
    }
    if (remote) {
      log(`ship ${planId} push`);
      const p = gitCapture(root, ['push', 'origin', `${mainRef}:${mainRef}`]);
      if (p.code !== 0) { mergeStep('failed'); return { state: 'failed', step: 'push', detail: p.output }; }
      pushed = true;
    }
  }
  mergeStep('ok');

  // 7. The ledger: the wall clock runs from the first line of the plan.
  const at = now();
  const mine = read(ledgerPath).filter((e) => 'plan' in e && e.plan === planId).map((e) => e.at);
  const startedAt = mine.length > 0 ? Math.min(...mine) : at;
  append(ledgerPath, { kind: 'shipped', at, plan: planId, started_at: startedAt });

  // 8. Done.
  return { state: 'shipped', main, commit: gitOut(root, ['rev-parse', mainRef]) ?? '', already: false, pushed, tested };
}
