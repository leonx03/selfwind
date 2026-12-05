import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Role, SessionResult } from '../adapters/claude-code.ts';
import { ledgerFile, read, summary as ledgerSummary } from '../ledger.ts';
import { runPlan } from '../run.ts';
import type { Start } from '../run.ts';
import { setRoute } from '../route.ts';
import type { Seat } from '../seats.ts';
import { shipPlan } from './ship.ts';

export const summary = 'demo [--adapter fake] [--keep] [--ship]: run the loop on a throwaway repo';

const USAGE = 'usage: selfwind demo [--adapter fake] [--keep] [--ship]';
const CONFIG_FILE = 'selfwind.config.json';
const CONFIG_TEXT = '{"suite":["node","--test","test/add.test.ts"],"release":["node","--version"],"health":["node","--test","test/add.test.ts"]}\n';
const PLAN = 'plans/0001-add.md';
const PLAN_ID = '0001-add';
const FENCE = '```';
const FAKE_SEATS: Seat[] = [{ name: 'demo', harness: 'claude-code', dir: null }];
const USAGE_TOKENS = { in: 10, out: 5, cache_read: 2, cache_write: 1 };

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function planText(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Add', owns: ['src/add.ts', 'test/add.test.ts'], waits: [], why: 'It is the one task.' }];
  const checkpoints = [{
    id: 'c1', title: 'Add two numbers', delivers: 'add(a, b) returns the sum', use: ['node', '--test', 'test/add.test.ts'],
    status: 'open', commit: null, evidence: null,
  }];
  const criteria = [{
    id: 'add-sum', task: 't1', claim: 'add returns the sum of two numbers.',
    test: ['node', '--test', '--test-name-pattern', 'adds', 'test/add.test.ts'],
    mutation: { file: 'src/add.ts', intent: 'Subtract instead of add.', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan 0001-add', '',
    '## Goal', '', 'Add a function that returns the sum of two numbers.', '',
    '## Read first', '',
    'TypeScript that Node 24 runs directly: no build step, no dependencies, nothing to install.',
    'Imports carry the `.ts` extension. Tests use `node:test` and `node:assert/strict`.', '',
    '## Tasks', '', json(tasks), '',
    '### t1', '',
    'Write `export function add(a: number, b: number): number` in `src/add.ts`, returning `a + b`.',
    'Write a test in `test/add.test.ts`, with `node:test` and `node:assert/strict`, whose name contains `adds`,',
    'that checks `add(2, 3)` is `5`.', '',
    '## Checkpoints', '', json(checkpoints), '',
    '## How it runs', '', 'One checkpoint, one task, one session per role. The loop runs on this repo only.', '',
    '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'A reviewer reads the diff against the task. The ledger shows the tokens.', '',
  ].join('\n');
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function makeRepo(dir: string, ship: boolean): void {
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.name', 'selfwind-demo']);
  git(dir, ['config', 'user.email', 'demo@example.invalid']);
  git(dir, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(dir, '.gitignore'), '.selfwind/\nnode_modules/\n');
  writeFileSync(join(dir, 'package.json'), '{"name":"demo","private":true,"type":"module"}\n');
  mkdirSync(join(dir, 'plans'), { recursive: true });
  writeFileSync(join(dir, PLAN), planText());
  if (ship) writeFileSync(join(dir, CONFIG_FILE), CONFIG_TEXT);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'demo: plan']);
}

// A local bare repo as origin, holding the demo's main, so the ship has a remote to push to.
function addRemote(dir: string, remote: string): void {
  git(dir, ['init', '-q', '--bare', remote]);
  git(dir, ['remote', 'add', 'origin', remote]);
  git(dir, ['push', '-q', 'origin', `HEAD:refs/heads/${git(dir, ['symbolic-ref', '--short', 'HEAD'])}`]);
}

// Ships the plan, then checks that the remote's main is the same commit as the demo's. Returns the exit code.
async function shipAndCheck(dir: string, remote: string, log: (line: string) => void): Promise<number> {
  const code = await shipPlan({ root: dir, planFile: PLAN, out: log });
  if (code !== 0) return code;
  const main = git(dir, ['symbolic-ref', '--short', 'HEAD']);
  const ref = `refs/heads/${main}`;
  const here = git(dir, ['rev-parse', ref]);
  if (git(remote, ['rev-parse', ref]) !== here) {
    process.stderr.write('the remote does not have the merge\n');
    return 1;
  }
  log(`remote ${main} ${here.slice(0, 7)}`);
  return 0;
}

function session(text: string, ok: boolean, apiMs?: number): SessionResult {
  return { ok, text, timedOut: false, limited: false, resetAt: null, usage: { ...USAGE_TOKENS }, wallMs: 100, ...(apiMs === undefined ? {} : { apiMs }) };
}

// A builder writes the task's files and pins its criterion; a reviewer passes; a lead is not ok.
function fakeStart(): Start {
  return async (o: { role: Role; cwd: string }) => {
    if (o.role === 'builder') {
      mkdirSync(join(o.cwd, 'src'), { recursive: true });
      mkdirSync(join(o.cwd, 'test'), { recursive: true });
      writeFileSync(join(o.cwd, 'src', 'add.ts'), 'export function add(a: number, b: number): number {\n  return a + b;\n}\n');
      writeFileSync(join(o.cwd, 'test', 'add.test.ts'),
        "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n"
        + "import { add } from '../src/add.ts';\n\ntest('adds two numbers', () => {\n  assert.equal(add(2, 3), 5);\n});\n");
      return session(json([{ id: 'add-sum', find: 'return a + b;', replace: 'return a - b;' }]), true, 60);
    }
    if (o.role === 'reviewer') return session(json({ verdict: 'pass', reasons: [], principles: [{ name: 'prove-it-works', change: 'Checked that the test of add-sum fails when add subtracts.' }] }), true);
    return session('no plan here', false);
  };
}

export async function main(args: string[]): Promise<number> {
  let fake = false;
  let keep = false;
  let ship = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--adapter' && args[i + 1] === 'fake') { fake = true; i++; }
    else if (args[i] === '--keep') keep = true;
    else if (args[i] === '--ship') ship = true;
    else {
      process.stderr.write(`${USAGE}\n`);
      return 2;
    }
  }

  const dir = mkdtempSync(join(tmpdir(), 'selfwind-demo-'));
  const remote = `${dir}-remote.git`;
  try {
    makeRepo(dir, ship);
    if (ship) addRemote(dir, remote);
    const extra: { start?: Start; seats?: Seat[] } = fake ? { start: fakeStart(), seats: FAKE_SEATS } : {};
    const log = (line: string): void => { process.stdout.write(`${line}\n`); };
    // The demo plan has one task, so it takes the short route. Its use command ends at once, so the demo has no hang path.
    await setRoute({ root: dir, planId: PLAN_ID, ledger: ledgerFile(dir), now: () => Date.now(), log });
    const r = await runPlan({ root: dir, planFile: PLAN, log, ...extra });

    const s = ledgerSummary(read(ledgerFile(dir)), PLAN_ID);
    log(`tokens ${s.tokens} · in ${s.in} out ${s.out} cache read ${s.cache_read} cache write ${s.cache_write}`
      + ` · sessions ${s.sessions} · session time ${s.wall_ms} ms · human touches ${s.touches}`);

    let code = 0;
    if (r.state === 'done') {
      log(`done ${PLAN_ID}`);
      if (ship) code = await shipAndCheck(dir, remote, log);
    } else {
      log(`parked ${PLAN_ID} ${r.checkpoint}: ${r.question}`);
      log(`recommendation: ${r.recommendation}`);
      code = 1;
    }
    if (keep) log(`kept ${dir}`);
    return code;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  } finally {
    if (!keep) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      if (ship) rmSync(remote, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}
