import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelLimit, startSession } from '../src/adapters/claude-code.ts';
import type { Limits, SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { carry, startGoal } from '../src/cmd/start.ts';
import type { CarryResult } from '../src/cmd/start.ts';
import { ledgerFile, read, valid } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import { limitLine, pickModel, pickSeat } from '../src/seats.ts';
import type { Seat, SeatEvent } from '../src/seats.ts';
import { removeDir } from './fixtures/rm.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-harness.ts', import.meta.url));
const FENCE = '```';
const NOW = 1000000;
const LATER = 2000000;
const WINDOW_MS = 18000000;
const TWO_SEATS: Seat[] = [
  { name: 'a', harness: 'claude-code', dir: null },
  { name: 'b', harness: 'claude-code', dir: null },
];
const ONE_SEAT: Seat[] = [TWO_SEATS[0]];
const FABLE = 'claude-fable-5-2';
const OPUS = 'claude-opus-5-5';
const PLANNERS: [string, string][] = [[FABLE, 'xhigh'], [OPUS, 'high']];
const QUESTIONS = `${FENCE}json\n${JSON.stringify([{ id: 'q1', question: 'Which?', recommendation: 'A' }])}\n${FENCE}`;
const ROOM: Limits = { five_hour: { used: 0.01, resetsAt: LATER }, seven_day: { used: 0.71, resetsAt: LATER } };

function git(cwd: string, args: string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

function makeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-limit-model-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

const rejected = (rateLimitType: string): unknown => ({
  type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType },
});

test('limit model planner: a planner limited on one model moves to the next model at once, and its limit names the model', async () => {
  const root = makeRepo();
  try {
    const config: Config = { ...defaults(), models: { planner: PLANNERS } };
    const calls: { model: string; seat: string }[] = [];
    const start: Start = async (o) => {
      if (o.role !== 'lead') throw new Error('only the lead runs in this test');
      calls.push({ model: o.model, seat: o.seat.name });
      if (o.model === FABLE) return reply('', { ok: false, limited: true, limitModel: true, resetAt: null });
      return reply(QUESTIONS);
    };
    const lines: string[] = [];
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const result: CarryResult = await carry({
      root, planId: plan, start, seats: TWO_SEATS, config, now: () => NOW,
      sleep: async () => { throw new Error('a wait was asked'); },
      log: (line) => { lines.push(line); },
    });

    assert.deepEqual(calls, [{ model: FABLE, seat: 'a' }, { model: FABLE, seat: 'b' }, { model: OPUS, seat: 'a' }]);
    assert.ok(lines.includes(`align limit ${FABLE}: next model ${OPUS}`));
    assert.equal(result.state, 'parked');
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.equal(limits.length, 2);
    for (const e of limits) assert.equal(e.kind === 'limit' ? e.model : null, FABLE);
    assert.equal('seat' in pickSeat(TWO_SEATS, read(ledgerFile(root)), NOW, WINDOW_MS, OPUS), true);
    const sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
    assert.deepEqual(sessions.map((e) => [e.role, e.model, e.effort, e.seat, e.outcome]), [
      ['planner', FABLE, 'xhigh', 'a', 'limited'],
      ['planner', FABLE, 'xhigh', 'b', 'limited'],
      ['planner', OPUS, 'high', 'a', 'ok'],
    ]);
  } finally {
    removeDir(root);
  }
});

test('limit model role: the align session line has the role planner, and the harness call keeps the role lead', async () => {
  const root = makeRepo();
  try {
    const config: Config = { ...defaults(), models: { planner: [['p1', 'high']] } };
    const roles: string[] = [];
    const start: Start = async (o) => {
      roles.push(o.role);
      return reply(QUESTIONS);
    };
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    await carry({ root, planId: plan, start, seats: ONE_SEAT, config, now: () => NOW, sleep: async () => {}, log: () => {} });

    assert.deepEqual(roles, ['lead']);
    const sessions = read(ledgerFile(root)).flatMap((e) => (e.kind === 'session' ? [e] : []));
    assert.ok(sessions.length > 0);
    for (const e of sessions) {
      assert.equal(e.role, 'planner');
      assert.equal(e.model, 'p1');
    }
  } finally {
    removeDir(root);
  }
});

test('limit scope: a model limit is told from a seat limit by the event, the message, and the reading', () => {
  // The event decides first.
  assert.equal(modelLimit("You've hit your session limit", rejected('seven_day_opus'), null, NOW), true);
  assert.equal(modelLimit("You've hit your Fable limit", rejected('five_hour'), null, NOW), false);
  assert.equal(modelLimit("You've hit your Fable limit", rejected('seven_day'), null, NOW), false);
  assert.equal(modelLimit("You've hit your session limit", { type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'seven_day_opus' } }, null, NOW), false);
  assert.equal(modelLimit("You've hit your Fable limit", 'x', null, NOW), true);
  // A rejected event of another kind, or a seven_day_ with no name, does not decide: the message and the reading do.
  assert.equal(modelLimit("You've hit your Fable limit", rejected('org'), null, NOW), true);
  assert.equal(modelLimit("You've hit your session limit", rejected('org'), null, NOW), false);
  assert.equal(modelLimit("You've hit your session limit", rejected('seven_day_'), null, NOW), false);
  assert.equal(modelLimit("You've hit your limit", rejected('org'), ROOM, NOW), true);
  // Then the message names the window.
  assert.equal(modelLimit("You've hit your Fable limit · resets 3:45pm", null, null, NOW), true);
  for (const word of ['session', 'weekly', 'usage', 'daily']) {
    assert.equal(modelLimit(`You've hit your ${word} limit`, null, ROOM, NOW), false);
  }
  // Then the reading of the login.
  assert.equal(modelLimit("You've hit your limit", null, ROOM, NOW), true);
  assert.equal(modelLimit("You've hit your limit", null, { five_hour: { used: 1, resetsAt: LATER }, seven_day: { used: 0.01, resetsAt: LATER } }, NOW), false);
  assert.equal(modelLimit("You've hit your limit", null, { five_hour: { used: 0.01, resetsAt: NOW }, seven_day: { used: 0.71, resetsAt: NOW } }, NOW), false);
  assert.equal(modelLimit("You've hit your limit", null, null, NOW), false);
});

test('limit interpret: a session that hit its model limit ends with limitModel, and every other one without it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-limit-interpret-'));
  const run = (mode: string) => startSession({
    bin: [process.execPath, FAKE, '--out', join(dir, 'out.json'), '--mode', mode],
    prompt: 'PROMPT', cwd: dir, model: 'm', effort: 'low', role: 'lead', seat: { name: 'a', dir: null }, deadlineMs: 20000, streamDir: join(dir, 'streams'),
  });
  try {
    const model = await run('limit-model');
    assert.equal(model.limited, true);
    assert.equal(model.limitModel, true);

    const event = await run('limit-event-model');
    assert.equal(event.limitModel, true);

    const plain = await run('limit-plain-model');
    assert.equal(plain.limited, true);
    assert.equal(plain.limitModel, true);

    const seat = await run('limit');
    assert.equal(seat.limitModel, false);

    const ok = await run('ok');
    assert.ok(!ok.limitModel);

    const missing = await startSession({
      bin: ['selfwind-no-such-command'], prompt: 'PROMPT', cwd: dir, model: 'm', effort: 'low', role: 'lead', seat: { name: 'a', dir: null }, deadlineMs: 20000, streamDir: join(dir, 'streams'),
    });
    assert.equal(missing.limitModel, false);
  } finally {
    removeDir(dir);
  }
});

test('limit ledger: a limit line takes a model that is a non-empty string, or none', () => {
  const line = { kind: 'limit', at: 1, seat: 'a', until: 2 };
  assert.equal(valid(line), true);
  assert.equal(valid({ ...line, model: 'x' }), true);
  assert.equal(valid({ ...line, model: '' }), false);
  assert.equal(valid({ ...line, model: 3 }), false);
  assert.equal(valid({ ...line, model: null }), false);
});

test('pick model: a limited model is skipped for the next level, and the wait is the smallest one', () => {
  const models: [string, string][] = [['x', 'low'], ['y', 'low']];
  const limit = (seat: string, model: string, until: number): SeatEvent => ({ kind: 'limit', at: 1, seat, model, until });

  const onlyX = [limit('a', 'x', NOW + 5000), limit('b', 'x', NOW + 5000)];
  const next = pickModel(TWO_SEATS, onlyX, NOW, WINDOW_MS, models, 0);
  assert.ok('seat' in next);
  assert.equal('seat' in next ? next.level : -1, 1);

  const bothLimited = [
    limit('a', 'x', 7000), limit('b', 'x', 9000),
    limit('a', 'y', 9000), limit('b', 'y', 6000),
  ];
  const wait = pickModel(TWO_SEATS, bothLimited, 1000, WINDOW_MS, models, 0);
  assert.deepEqual(wait, { waitUntil: 6000 });

  const free = pickModel(TWO_SEATS, [], NOW, WINDOW_MS, models, 1);
  assert.ok('seat' in free);
  assert.equal('seat' in free ? free.level : -1, 1);
  const waitY = pickModel(TWO_SEATS, [limit('a', 'y', NOW + 5000), limit('b', 'y', NOW + 8000)], NOW, WINDOW_MS, models, 1);
  assert.deepEqual(waitY, { waitUntil: NOW + 5000 });

  assert.throws(() => pickModel(TWO_SEATS, [], NOW, WINDOW_MS, [], 0));
  assert.throws(() => pickModel(TWO_SEATS, [], NOW, WINDOW_MS, models, -1));
  assert.throws(() => pickModel(TWO_SEATS, [], NOW, WINDOW_MS, models, models.length));
});

test('seat-wide limit: a limit line without a model blocks the seat for every model and for none', () => {
  const events: SeatEvent[] = [{ kind: 'limit', at: 1, seat: 'a', until: 5000 }];
  for (const model of [undefined, 'x', 'y']) {
    const r = pickSeat(ONE_SEAT, events, 1000, WINDOW_MS, model);
    assert.deepEqual(r, { waitUntil: 5000 });
  }
});

test('model line only: a limit line with a model blocks the seat only for that model', () => {
  const events: SeatEvent[] = [{ kind: 'limit', at: 1, seat: 'a', until: 5000, model: 'x' }];
  assert.equal('seat' in pickSeat(ONE_SEAT, events, 1000, WINDOW_MS), true);
  assert.equal('seat' in pickSeat(ONE_SEAT, events, 1000, WINDOW_MS, 'y'), true);
  assert.deepEqual(pickSeat(ONE_SEAT, events, 1000, WINDOW_MS, 'x'), { waitUntil: 5000 });
});

test('limit line: it names the model only when the limit is the model\'s, and an hour is the default reset', () => {
  assert.deepEqual(limitLine('a', FABLE, { limitModel: true, resetAt: null }, NOW), { kind: 'limit', at: NOW, seat: 'a', until: NOW + 3600000, model: FABLE });
  assert.deepEqual(limitLine('a', FABLE, { limitModel: false, resetAt: 5000 }, NOW), { kind: 'limit', at: NOW, seat: 'a', until: 5000 });
});
