import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Limit, Session } from '../src/ledger.ts';
import { boardIntake, intakesIdle, readIntakes } from '../src/intake.ts';
import type { IntakeStart } from '../src/intake.ts';
import { reviewPlan } from '../src/planreview.ts';
import type { ReviewOpts } from '../src/planreview.ts';
import { writeRepos } from '../src/repos.ts';
import type { Seat } from '../src/seats.ts';
import type { Start } from '../src/run.ts';
import { removeDir } from './fixtures/rm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FAKE = join(ROOT, 'test', 'fixtures', 'fake-harness.ts');
const FENCE = '```';
const NOW = 1000000;
const HOUR = 3600000;
const SEAT: Seat = { name: 'a', harness: 'claude-code', dir: null };
const json = (value: unknown): string => `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
const PLAN = [
  '# Plan p1', '', '## Goal', '', 'First goal.', '', '## Read first', '', 'Nothing.', '',
  '## Tasks', '', json([{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js'], waits: [], why: '' }]), '', '### t1', '', 'Task one body.', '',
  '## Checkpoints', '', json([{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }]), '', '## How it runs', '', 'Test.', '',
  '## The proof', '', json([{
    id: 't1-run', task: 't1', claim: 'returns one', test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' }, status: 'failed', evidence: null,
  }]), '', '## Review and hand over', '', 'Test.', '',
].join('\n');

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 1, out: 2, cache_read: 0, cache_write: 0 }, wallMs: 5, ...over,
  };
}

function limited(): SessionResult {
  return reply('', { ok: false, limited: true, limitModel: true, resetAt: null });
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function git(cwd: string, args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

// A repo with the plan p1 committed; the ledger is ignored.
function repoWithPlan(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-limit-sites-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  mkdirSync(join(root, 'plans'));
  writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
  writeFileSync(join(root, 'plans', 'p1.md'), PLAN);
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

// Each call takes the next scripted reply for its role: a lead the leads, every other session the reviews.
function scripted(reviews: SessionResult[], leads: SessionResult[] = []): { calls: { role: string; model: string }[]; start: Start } {
  const calls: { role: string; model: string }[] = [];
  const start: Start = async (o) => {
    calls.push({ role: o.role, model: o.model });
    const queue = o.role === 'lead' ? leads : reviews;
    const next = queue.shift();
    if (next === undefined) throw new Error(`no ${o.role} reply is queued`);
    return next;
  };
  return { calls, start };
}

function reviewOpts(root: string, start: Start, config: Config): ReviewOpts {
  return {
    root, planId: 'p1', ledger: ledgerFile(root), start, seats: [SEAT], config,
    now: () => NOW, sleep: async () => { throw new Error('slept'); }, log: () => {},
  };
}

function sessionsOf(root: string): Session[] {
  return read(ledgerFile(root)).filter((e): e is Session => e.kind === 'session');
}

function limitsOf(root: string): Limit[] {
  return read(ledgerFile(root)).filter((e): e is Limit => e.kind === 'limit');
}

test('limit intake model: a model limit moves the intake session at once to the next intake model', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-limit-home-'));
  const root = mkdtempSync(join(tmpdir(), 'selfwind-limit-intake-'));
  try {
    writeFileSync(join(root, 'selfwind.config.json'), JSON.stringify({ models: { intake: [['a-model', 'low'], ['b-model', 'low']] } }));
    writeRepos([{ path: root, branch: 'other' }], home);
    const models: string[] = [];
    const start: IntakeStart = async (o) => {
      models.push(o.model);
      return models.length === 1 ? limited() : reply('the direction');
    };
    const deps = { wake: () => {}, start, seats: [SEAT], now: () => NOW, sleep: async () => { throw new Error('slept'); }, log: () => {} };
    const res = await boardIntake(home, 'new', { repo: root, idea: 'Add a thing' }, deps);
    assert.equal(res.ok, true);
    await intakesIdle();
    assert.deepEqual(models, ['a-model', 'b-model']);
    assert.equal(readIntakes(home)[0].state, 'waiting');
    const sessions = sessionsOf(root);
    assert.deepEqual(sessions.map((s) => s.model), ['a-model', 'b-model']);
    const limits = limitsOf(root);
    assert.equal(limits.length, 1);
    assert.equal(limits[0].model, 'a-model');
    assert.equal(limits[0].seat, 'a');
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

test('limit plan review: a reviewer limited for its model moves at once to the next reviewer pair', async () => {
  const root = repoWithPlan();
  try {
    const config: Config = { ...defaults(), models: { reviewer: [['r1', 'low'], ['r2', 'high']] } };
    const h = scripted([limited(), reply(verdict(true, []))]);
    const outcome = await reviewPlan(reviewOpts(root, h.start, config));
    assert.equal(outcome, 'passed');
    assert.deepEqual(h.calls.map((c) => c.model), ['r1', 'r2']);
    const sessions = sessionsOf(root);
    assert.deepEqual(sessions.map((s) => s.model), ['r1', 'r2']);
    assert.equal(sessions[1].effort, 'high');
    assert.equal(limitsOf(root)[0].model, 'r1');
  } finally {
    removeDir(root);
  }
});

test('limit plan fix: a planner limited for its model is not asked a second time in the same rewrite', async () => {
  const root = repoWithPlan();
  try {
    const config: Config = { ...defaults(), models: { planner: [['p1', 'low'], ['p2', 'high']] } };
    const h = scripted([reply(verdict(false, ['the goal is missing']))], [limited(), reply('', { ok: false })]);
    const outcome = await reviewPlan(reviewOpts(root, h.start, config));
    assert.equal(outcome, 'failed');
    const leads = h.calls.filter((c) => c.role === 'lead').map((c) => c.model);
    assert.deepEqual(leads, ['p1', 'p2']);
    assert.equal(limitsOf(root)[0].model, 'p1');
  } finally {
    removeDir(root);
  }
});

function sandbox(): { root: string; home: string; project: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-limit-cli-'));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  return { root, home, project, cleanup: () => removeDir(root) };
}

function run(sb: { home: string; project: string }, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = sb.home;
  env.USERPROFILE = sb.home;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: sb.project, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function bin(out: string, mode: string): string {
  return JSON.stringify([process.execPath, FAKE, '--out', out, '--mode', mode]);
}

function ledgerRowsOf(project: string): Record<string, unknown>[] {
  const file = join(project, '.selfwind', 'ledger.jsonl');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as Record<string, unknown>);
}

test('limit session cli: a limit of the model writes a limit line that names the --model it ran', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'hi', '--model', 'opus', '--bin', bin(join(sb.root, 'out.json'), 'limit-model')]);
    assert.equal(r.status, 1);
    const limits = ledgerRowsOf(sb.project).filter((x) => x.kind === 'limit');
    assert.equal(limits.length, 1);
    assert.equal(limits[0].model, 'opus');
    assert.equal(limits[0].seat, 'default');
  } finally {
    sb.cleanup();
  }
});

test('limit session other: a seat limited only for another model runs the session', () => {
  const sb = sandbox();
  try {
    const now = Date.now();
    mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
    writeFileSync(
      join(sb.project, '.selfwind', 'ledger.jsonl'),
      `${JSON.stringify({ kind: 'limit', at: now, seat: 'default', model: 'other', until: now + HOUR })}\n`,
    );
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'hi', '--model', 'mine', '--bin', bin(join(sb.root, 'out.json'), 'ok')]);
    assert.equal(r.status, 0, r.stderr);
    const sessions = ledgerRowsOf(sb.project).filter((x) => x.kind === 'session');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].seat, 'default');
    assert.equal(sessions[0].model, 'mine');
  } finally {
    sb.cleanup();
  }
});

test('limit session other: a seat limited for the same model is not picked, and the session does not run', () => {
  const sb = sandbox();
  try {
    const now = Date.now();
    mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
    writeFileSync(
      join(sb.project, '.selfwind', 'ledger.jsonl'),
      `${JSON.stringify({ kind: 'limit', at: now, seat: 'default', model: 'mine', until: now + HOUR })}\n`,
    );
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'hi', '--model', 'mine', '--bin', bin(join(sb.root, 'out.json'), 'ok')]);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('every seat is limited until'), r.stderr);
    assert.equal(ledgerRowsOf(sb.project).filter((x) => x.kind === 'session').length, 0);
  } finally {
    sb.cleanup();
  }
});
