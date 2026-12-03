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
import type { Deps } from '../src/cmd/start.ts';
import { ledgerFile, read, valid } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import { pickModel, pickSeat } from '../src/seats.ts';
import type { Seat, SeatEvent } from '../src/seats.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-harness.ts', import.meta.url));
const FENCE = '```';
const NOW = 1000000;
const HOUR = 3600000;
const SEAT_A: Seat = { name: 'a', harness: 'claude-code', dir: null };
const SEAT_B: Seat = { name: 'b', harness: 'claude-code', dir: null };
const TWO_SEATS: Seat[] = [SEAT_A, SEAT_B];
const ONE_SEAT: Seat[] = [SEAT_A];
const FABLE = 'claude-fable-5-2';
const OPUS = 'claude-opus-5-5';
const PLANNERS: [string, string][] = [[FABLE, 'xhigh'], [OPUS, 'high']];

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

async function withRepo(body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo();
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function inDir(body: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-limit-model-dir-'));
  try {
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function questionText(): string {
  return `${FENCE}json\n${JSON.stringify([{ id: 'q1', question: 'Which?', recommendation: 'A' }])}\n${FENCE}`;
}

function win(used: number, resetsAt: number): { used: number; resetsAt: number } {
  return { used, resetsAt };
}

function event(status: string, rateLimitType: string): unknown {
  return { type: 'rate_limit_event', rate_limit_info: { status, rateLimitType } };
}

const FRESH = NOW + HOUR;
const FULL_SEVEN = (used: number): Limits => ({ five_hour: win(0.01, FRESH), seven_day: win(used, FRESH) });

function fakeOpts(dir: string, mode: string) {
  return {
    bin: [process.execPath, FAKE, '--out', join(dir, 'out.json'), '--mode', mode],
    prompt: 'PROMPT',
    cwd: dir,
    model: 'haiku',
    effort: 'low',
    role: 'lead' as const,
    seat: { name: 'a', dir: null },
    deadlineMs: 20000,
  };
}

test('limit model planner: a limit of the first planner model moves the next try to the next model, with no wait', async () => {
  await withRepo(async (root) => {
    const config: Config = { ...defaults(), models: { planner: PLANNERS } };
    const calls: { model: string; seat: string }[] = [];
    const start: Start = async (o) => {
      calls.push({ model: o.model, seat: o.seat.name });
      if (o.model === FABLE) return reply('', { ok: false, limited: true, limitModel: true, resetAt: null });
      return reply(questionText());
    };
    const lines: string[] = [];
    const deps: Deps = {
      start,
      seats: TWO_SEATS,
      config,
      now: () => NOW,
      sleep: async () => { throw new Error('no wait expected'); },
      log: (line) => { lines.push(line); },
    };
    const { plan } = await startGoal({ root, goal: 'Add a thing' });
    const result = await carry({ root, planId: plan, ...deps });

    assert.deepEqual(calls, [
      { model: FABLE, seat: 'a' },
      { model: FABLE, seat: 'b' },
      { model: OPUS, seat: 'a' },
    ]);
    assert.ok(lines.includes(`align limit ${FABLE}: next model ${OPUS}`), lines.join('\n'));
    assert.equal(result.state, 'parked');
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.equal(limits.length, 2);
    for (const l of limits) {
      assert.equal(l.kind === 'limit' ? l.model : null, FABLE);
    }
    const picked = pickSeat(TWO_SEATS, read(ledgerFile(root)) as SeatEvent[], NOW, config.window_ms, OPUS);
    assert.ok('seat' in picked);
  });
});

test('limit scope: a limit is the model\'s from a rejected model event, a model message or a reading with room', () => {
  const rejected = (type: string): unknown => event('rejected', type);
  assert.equal(modelLimit("You've hit your session limit", rejected('seven_day_opus'), null, NOW), true);
  assert.equal(modelLimit("You've hit your Fable limit", rejected('five_hour'), null, NOW), false);
  assert.equal(modelLimit("You've hit your Fable limit", rejected('seven_day'), null, NOW), false);
  assert.equal(modelLimit("You've hit your session limit", event('allowed', 'seven_day_opus'), null, NOW), false);
  assert.equal(modelLimit("You've hit your Fable limit", 'x', null, NOW), true);
  assert.equal(modelLimit("You've hit your Fable limit · resets 3:45pm", null, null, NOW), true);
  for (const word of ['session', 'weekly', 'usage', 'daily']) {
    assert.equal(modelLimit(`You've hit your ${word} limit`, null, FULL_SEVEN(0.71), NOW), false, word);
  }
  assert.equal(modelLimit("You've hit your limit", null, FULL_SEVEN(0.71), NOW), true);
  assert.equal(modelLimit("You've hit your limit", null, { five_hour: win(1, FRESH), seven_day: win(0.01, FRESH) }, NOW), false);
  assert.equal(modelLimit("You've hit your limit", null, { five_hour: win(0.01, NOW), seven_day: win(0.71, NOW) }, NOW), false);
  assert.equal(modelLimit("You've hit your limit", null, null, NOW), false);
});

test('limit interpret: a limited session says whether the limit is the model\'s', async () => {
  const cases: [string, boolean | undefined][] = [
    ['limit-model', true],
    ['limit-event-model', true],
    ['limit-plain-model', true],
    ['limit', false],
    ['ok', undefined],
  ];
  for (const [mode, want] of cases) {
    await inDir(async (dir) => {
      const r = await startSession(fakeOpts(dir, mode));
      if (want === undefined) assert.ok(!r.limitModel, mode);
      else assert.equal(r.limitModel, want, mode);
      if (mode === 'limit-model' || mode === 'limit-event-model' || mode === 'limit-plain-model') {
        assert.equal(r.limited, true, mode);
      }
    });
  }
  await inDir(async (dir) => {
    const r = await startSession({ ...fakeOpts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.limitModel, false);
  });
});

test('limit ledger: a limit line names a model only as a non-empty string', () => {
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2 }), true);
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2, model: 'x' }), true);
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2, model: '' }), false);
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2, model: 3 }), false);
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2, model: null }), false);
});

test('pick model: a model limited on every seat is skipped for the next level, and the smallest wait is given', () => {
  const models: [string, string][] = [[FABLE, 'xhigh'], [OPUS, 'high']];
  const fableOnBoth: SeatEvent[] = [
    { kind: 'limit', at: NOW, seat: 'a', model: FABLE, until: FRESH },
    { kind: 'limit', at: NOW, seat: 'b', model: FABLE, until: FRESH },
  ];
  const skipped = pickModel(TWO_SEATS, fableOnBoth, NOW, HOUR, models, 0);
  assert.ok('seat' in skipped);
  assert.equal(skipped.level, 1);
  assert.equal(skipped.seat.name, 'a');

  const both: SeatEvent[] = [
    { kind: 'limit', at: NOW, seat: 'a', model: FABLE, until: NOW + 5000 },
    { kind: 'limit', at: NOW, seat: 'b', model: FABLE, until: NOW + 9000 },
    { kind: 'limit', at: NOW, seat: 'a', model: OPUS, until: NOW + 7000 },
    { kind: 'limit', at: NOW, seat: 'b', model: OPUS, until: NOW + 8000 },
  ];
  const waited = pickModel(TWO_SEATS, both, NOW, HOUR, models, 0);
  assert.deepEqual(waited, { waitUntil: NOW + 5000 });

  const fromOne: SeatEvent[] = [
    { kind: 'limit', at: NOW, seat: 'a', model: OPUS, until: NOW + 7000 },
    { kind: 'limit', at: NOW, seat: 'b', model: OPUS, until: NOW + 7000 },
  ];
  assert.deepEqual(pickModel(TWO_SEATS, fromOne, NOW, HOUR, models, 1), { waitUntil: NOW + 7000 });
  const level = pickModel(TWO_SEATS, [], NOW, HOUR, models, 1);
  assert.ok('seat' in level);
  assert.equal(level.level, 1);

  assert.throws(() => pickModel(TWO_SEATS, [], NOW, HOUR, [], 0));
  assert.throws(() => pickModel(TWO_SEATS, [], NOW, HOUR, models, -1));
  assert.throws(() => pickModel(TWO_SEATS, [], NOW, HOUR, models, models.length));
});

test('seat-wide limit: a limit line without a model blocks the seat for every model and for none', () => {
  const events: SeatEvent[] = [{ kind: 'limit', at: NOW, seat: 'a', until: FRESH }];
  assert.ok('waitUntil' in pickSeat(ONE_SEAT, events, NOW, HOUR, 'x'));
  assert.ok('waitUntil' in pickSeat(ONE_SEAT, events, NOW, HOUR));
});

test('model line only: a limit line with a model blocks the seat only for that model', () => {
  const events: SeatEvent[] = [{ kind: 'limit', at: NOW, seat: 'a', model: 'x', until: FRESH }];
  assert.ok('seat' in pickSeat(ONE_SEAT, events, NOW, HOUR));
  assert.ok('seat' in pickSeat(ONE_SEAT, events, NOW, HOUR, 'y'));
  assert.ok('waitUntil' in pickSeat(ONE_SEAT, events, NOW, HOUR, 'x'));
});
