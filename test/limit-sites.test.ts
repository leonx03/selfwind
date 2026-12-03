import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import { boardIntake, intakesIdle, readIntakes } from '../src/intake.ts';
import type { IntakeStart } from '../src/intake.ts';
import { reviewPlan } from '../src/planreview.ts';
import type { ReviewOpts } from '../src/planreview.ts';
import type { Start } from '../src/run.ts';
import { writeRepos } from '../src/repos.ts';
import type { Seat } from '../src/seats.ts';
import { removeDir } from './fixtures/rm.ts';

const FENCE = '```';
const NOW = 1000000;
const SEAT: Seat = { name: 'a', harness: 'claude-code', dir: null };
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FAKE = join(ROOT, 'test', 'fixtures', 'fake-harness.ts');
const DIRECTION = readFileSync(join(ROOT, 'test', 'fixtures', 'direction.json'), 'utf8').trim();

const USAGE = { in: 3, out: 4, cache_read: 0, cache_write: 0 };

function reply(text: string, extra: Partial<SessionResult> = {}): SessionResult {
  return { ok: true, text, timedOut: false, limited: false, resetAt: null, usage: { ...USAGE }, wallMs: 7, ...extra };
}

// A limit of the model: the seat is free for other models.
function modelLimit(resetAt = 9000): SessionResult {
  return reply('', { ok: false, limited: true, limitModel: true, resetAt });
}

function scratch(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const noSleep = async (): Promise<void> => { throw new Error('the sleep stub was called'); };

// The session lines of a ledger, in order, as the role and the model they name.
function sessions(root: string): { role: string; model: string; seat: string }[] {
  return read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e as unknown as { role: string; model: string; seat: string }] : []));
}

// ---- intake -------------------------------------------------------------

test('limit intake model: an intake session limited for its model runs at once on the next intake model', async () => {
  const home = scratch('limit-intake-home-');
  const root = scratch('limit-intake-repo-');
  try {
    writeFileSync(join(root, 'selfwind.config.json'), JSON.stringify({ models: { intake: [['a-model', 'low'], ['b-model', 'low']] } }));
    writeRepos([{ path: root, branch: 'other' }], home);
    const calls: Parameters<IntakeStart>[0][] = [];
    const replies: SessionResult[] = [modelLimit(), reply(`${FENCE}json\n${DIRECTION}\n${FENCE}`)];
    const start: IntakeStart = async (opts) => {
      calls.push(opts);
      const next = replies.shift();
      if (next === undefined) throw new Error('no scripted reply left');
      return next;
    };
    const res = await boardIntake(home, 'new', { repo: root, idea: 'Add a thing' }, {
      wake: () => {}, start, seats: [SEAT], now: () => 1000, sleep: noSleep, log: () => {},
    });
    assert.equal(res.ok, true);
    await intakesIdle();
    assert.equal(readIntakes(home)[0].state, 'waiting');
    assert.deepEqual(calls.map((c) => c.model), ['a-model', 'b-model']);
    assert.deepEqual(sessions(root).map((s) => s.model), ['a-model', 'b-model']);
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.deepEqual(limits, [{ kind: 'limit', at: 1000, seat: 'a', until: 9000, model: 'a-model' }]);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

// ---- plan review and plan fix -------------------------------------------

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan that passes the plan check: one checkpoint c1, one task t1 and one criterion.
function planOne(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: '' }];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '', '## Goal', '', 'One goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '### t1', '', 'Task one body.', '',
    '## Checkpoints', '', json(cps), '', '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '', '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// A repo whose HEAD holds plans/p1.md; `body` gets its root.
async function withRepo(body: (root: string) => Promise<void>): Promise<void> {
  const root = scratch('limit-review-repo-');
  try {
    git(root, ['init', '-q']);
    git(root, ['config', 'user.name', 'test']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans', 'p1.md'), planOne());
    writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'init']);
    await body(root);
  } finally {
    removeDir(root);
  }
}

const REVIEW_CONFIG: Config = {
  ...defaults(),
  models: { reviewer: [['r1', 'low'], ['r2', 'high']], planner: [['p1', 'low'], ['p2', 'high']] },
};

function reviewOpts(root: string, start: Start, lines: string[], config: Config = REVIEW_CONFIG): ReviewOpts {
  return {
    root, planId: 'p1', ledger: ledgerFile(root), start, seats: [SEAT], config,
    now: () => NOW, sleep: noSleep, log: (line) => { lines.push(line); },
  };
}

test('limit plan review: a plan-review session limited for its model runs at once on the next reviewer model', async () => {
  await withRepo(async (root) => {
    const models: string[] = [];
    const replies: SessionResult[] = [modelLimit(NOW + 5000), reply(verdict(true, []))];
    const start: Start = async (o) => {
      models.push(o.model);
      const next = replies.shift();
      if (next === undefined) throw new Error('no scripted reply left');
      return next;
    };
    const lines: string[] = [];
    assert.equal(await reviewPlan(reviewOpts(root, start, lines)), 'passed');
    assert.deepEqual(models, ['r1', 'r2']);
    assert.deepEqual(sessions(root).map((s) => [s.role, s.model]), [['plan-reviewer', 'r1'], ['plan-reviewer', 'r2']]);
    assert.deepEqual(lines, ['plan review round 1: files shown 0, not there yet 2, not shown 0', 'plan review passed']);
  });
});

test('limit plan fix: a planner limited for its model moves on once, and the next planner model runs a single time', async () => {
  await withRepo(async (root) => {
    const reviews: SessionResult[] = [reply(verdict(false, ['t1: no test.']))];
    const leads: string[] = [];
    const leadReplies: SessionResult[] = [modelLimit(NOW + 5000), reply('', { ok: false })];
    const start: Start = async (o) => {
      if (o.role === 'lead') {
        leads.push(o.model);
        const next = leadReplies.shift();
        if (next === undefined) throw new Error('no lead reply left');
        return next;
      }
      const next = reviews.shift();
      if (next === undefined) throw new Error('no review reply left');
      return next;
    };
    const lines: string[] = [];
    const config: Config = { ...REVIEW_CONFIG, models: { reviewer: [['r1', 'low']], planner: [['p1', 'low'], ['p2', 'high']] } };
    assert.equal(await reviewPlan(reviewOpts(root, start, lines, config)), 'failed');
    assert.deepEqual(leads, ['p1', 'p2']);
    assert.deepEqual(sessions(root).filter((s) => s.role === 'lead').map((s) => s.model), ['p1', 'p2']);
    assert.equal(lines.at(-1), 'plan review: no rewrite, building as it is');
  });
});

// ---- selfwind session CLI -----------------------------------------------

interface Sandbox { root: string; home: string; project: string }

function sandbox(): Sandbox {
  const root = scratch('selfwind-limit-sites-');
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  return { root, home, project };
}

function runCli(sb: Sandbox, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = sb.home;
  env.USERPROFILE = sb.home;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: sb.project, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function fakeBin(out: string, mode: string): string {
  return JSON.stringify([process.execPath, FAKE, '--out', out, '--mode', mode]);
}

function writeSeats(sb: Sandbox): void {
  mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
  writeFileSync(join(sb.home, '.selfwind', 'seats.json'), `${JSON.stringify([{ name: 'a', harness: 'claude-code', dir: null }], null, 2)}\n`);
}

function ledgerRows(sb: Sandbox): Record<string, unknown>[] {
  return read(ledgerFile(sb.project)) as unknown as Record<string, unknown>[];
}

test('limit session cli: selfwind session limited for an Opus limit writes a limit line that names the model it ran', () => {
  const sb = sandbox();
  try {
    writeSeats(sb);
    const r = runCli(sb, ['session', '--role', 'lead', '--prompt', 'x', '--model', 'opus-x', '--bin', fakeBin(join(sb.root, 'h.json'), 'limit-model')]);
    assert.equal(r.status, 1);
    const limits = ledgerRows(sb).filter((e) => e.kind === 'limit');
    assert.equal(limits.length, 1);
    assert.equal(limits[0].seat, 'a');
    assert.equal(limits[0].model, 'opus-x');
  } finally {
    removeDir(sb.root);
  }
});

test('limit session other: selfwind session runs on a seat that is limited only for another model', () => {
  const sb = sandbox();
  try {
    writeSeats(sb);
    mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
    append(ledgerFile(sb.project), { kind: 'limit', at: Date.now(), seat: 'a', until: Date.now() + 3600000, model: 'other' });
    const r = runCli(sb, ['session', '--role', 'lead', '--prompt', 'x', '--model', 'mine', '--bin', fakeBin(join(sb.root, 'h.json'), 'ok')]);
    assert.equal(r.status, 0);
    const last = ledgerRows(sb).at(-1);
    assert.equal(last?.kind, 'session');
    assert.equal(last?.seat, 'a');
    assert.equal(last?.model, 'mine');
    // The same seat is limited for `other`, so a session for `other` finds no seat and runs nothing.
    const before = ledgerRows(sb).length;
    const again = runCli(sb, ['session', '--role', 'lead', '--prompt', 'x', '--model', 'other', '--bin', fakeBin(join(sb.root, 'h2.json'), 'ok')]);
    assert.equal(again.status, 1);
    assert.equal(ledgerRows(sb).length, before);
  } finally {
    removeDir(sb.root);
  }
});
