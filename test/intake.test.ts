import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { startSession } from '../src/adapters/claude-code.ts';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Session } from '../src/ledger.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import type { Seat } from '../src/seats.ts';
import { seatFile } from '../src/seats.ts';
import {
  MAX_IDEA, boardIntake, boardOpening, goalsOf, goalsPrompt, intakeDeps, intakeFile, intakesIdle, readIntakes, recoverIntakes, retryPrompt,
} from '../src/intake.ts';
import { DIRECTION_SHAPE } from '../src/direction.ts';
import type { Intake, IntakeAction, IntakeDeps, IntakeStart } from '../src/intake.ts';

// The example direction of the fixture, as the session would reply it: one fenced json block.
const EXAMPLE = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'direction.json'), 'utf8')) as Record<string, unknown>;
const EXAMPLE_JSON = JSON.stringify(EXAMPLE);
const VALID = `\`\`\`json\n${JSON.stringify(EXAMPLE, null, 2)}\n\`\`\``;
// The line of BOARD_GOALS that names the open points the owner did not pick.
const OPEN_POINT_LINE = "Put each of the owner's choices into its goal as `Owner choice: <the question> <the option>.`, and each open point the owner did not pick as `Open point for the planner: <the point>.`";

const SEAT: Seat = { name: 'a', harness: 'claude-code', dir: null };
const SEAT_B: Seat = { name: 'b', harness: 'claude-code', dir: null };
const SKILL = join(import.meta.dirname, '..', 'skills', 'plan', 'SKILL.md');

function scratch(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

// A home with a listed repo whose config asks for haiku at low effort for the intake.
async function withHome(fn: (home: string, root: string) => Promise<void>): Promise<void> {
  const home = scratch('intake-home-');
  const root = scratch('intake-repo-');
  try {
    writeFileSync(join(root, 'selfwind.config.json'), JSON.stringify({ models: { intake: [['haiku', 'low']] } }));
    writeRepos([{ path: root, branch: 'other' }], home);
    await fn(home, root);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
}

function reply(text: string, extra: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 3, out: 4, cache_read: 0, cache_write: 0 }, wallMs: 7, ...extra,
  };
}

type Next = SessionResult | (() => Promise<SessionResult>);

interface Script { replies: Next[]; calls: Array<Parameters<IntakeStart>[0]>; start: IntakeStart }

// A fake start: each call takes the next scripted reply, or waits for it when the reply is a function.
function scripted(replies: Next[]): Script {
  const s: Script = {
    replies,
    calls: [],
    start: async (opts) => {
      s.calls.push(opts);
      const next = s.replies.shift();
      if (next === undefined) throw new Error('no scripted reply left');
      return typeof next === 'function' ? next() : next;
    },
  };
  return s;
}

function rig(start: IntakeStart, extra: Partial<IntakeDeps> = {}): { d: IntakeDeps; logs: string[]; wakes: { count: number } } {
  const logs: string[] = [];
  const wakes = { count: 0 };
  const d: IntakeDeps = {
    wake: () => { wakes.count++; },
    start,
    seats: [SEAT],
    now: () => 1000,
    sleep: async () => {},
    log: (line) => { logs.push(line); },
    ...extra,
  };
  return { d, logs, wakes };
}

function deferred(): { promise: Promise<void>; open: () => void } {
  let done: () => void = () => {};
  const promise = new Promise<void>((resolve) => { done = () => resolve(); });
  return { promise, open: () => done() };
}

function record(id: string, extra: Partial<Intake> = {}): Intake {
  return { id, repo: '/repo', idea: 'idea', state: 'running', direction: null, answer: null, plans: [], error: null, at: 1, ...extra };
}

function errorOf(text: string): string {
  const r = goalsOf(text);
  assert.ok('error' in r, `expected an error for ${JSON.stringify(text)}`);
  return (r as { error: string }).error;
}

// True when every background run has settled within the time, false when one still runs after it.
async function settlesWithin(ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((done) => { timer = setTimeout(() => done(false), ms); });
  const result = await Promise.race([intakesIdle().then(() => true), late]);
  clearTimeout(timer);
  return result;
}

// Asks for an idea and waits for its direction; returns the id of the new record.
async function newIdea(home: string, root: string, d: IntakeDeps): Promise<string> {
  const res = await boardIntake(home, 'new', { repo: root, idea: 'Add a thing' }, d);
  assert.equal(res.ok, true);
  await intakesIdle();
  return readIntakes(home)[0].id;
}

test('intake brief: the board opening holds the skill, the idea and the root, and asks for the direction only', () => {
  const text = boardOpening('/repo/x', 'Add a thing');
  assert.ok(text.includes(readFileSync(SKILL, 'utf8').split('\n').find((l) => l.startsWith('# Plan session')) as string));
  assert.ok(text.includes('# Session brief'));
  assert.ok(text.includes('## Idea'));
  assert.ok(text.includes('Add a thing'));
  assert.ok(text.includes('BEGIN DATA'));
  assert.ok(text.includes('- Root: /repo/x'));
  assert.ok(text.includes('Do step 1 only'));
  assert.ok(text.includes('one fenced block with the info word json'));
  assert.ok(text.includes('no start command'));
  assert.equal(/^- Start command:/m.test(text), false);
  assert.equal(text.includes('Start command'), false);
  const goals = goalsPrompt('/repo/x', 'Add a thing', 'Goal: a', null);
  assert.ok(goals.includes('## Your direction'));
  assert.ok(goals.includes('Goal: a'));
  assert.ok(goals.includes('Yes.'));
  assert.ok(goals.includes('step 2'));
  assert.ok(goals.includes('one fenced block with the info word json'));
  assert.ok(goals.includes('Run no command'));
  assert.equal(goals.includes('Start command'), false);
});

test('intake goals reply: goals come from the last json block, only as a list of 1 to 9 single-line strings', () => {
  assert.deepEqual(goalsOf('Here.\n```json\n["a", "  b  "]\n```\n'), { goals: ['a', 'b'] });
  assert.deepEqual(goalsOf('```json\n["first"]\n```\ntext\n```json\n["last"]\n```'), { goals: ['last'] });
  const nine = JSON.stringify(Array.from({ length: 9 }, (_, i) => `goal ${i + 1}`));
  assert.equal(goalsOf(`\`\`\`json\n${nine}\n\`\`\``).goals?.length, 9);
  assert.match(errorOf('no block here'), /no json block/);
  assert.match(errorOf('```json\n{"a": 1}\n```'), /not a list/);
  assert.match(errorOf('```json\n[]\n```'), /empty/);
  assert.match(errorOf('```json\n[\n```'), /does not parse/);
  assert.match(errorOf('```json\n[1]\n```'), /not a string/);
  assert.match(errorOf('```json\n["  "]\n```'), /blank/);
  assert.match(errorOf('```json\n["a\\nb"]\n```'), /line break/);
  assert.match(errorOf(`\`\`\`json\n${JSON.stringify(Array.from({ length: 10 }, (_, i) => `g${i}`))}\n\`\`\``), /more than 9/);
});

test('intake file: intake.json is written whole through a tmp file, read again before each write, and malformed records are left out', async () => {
  await withHome(async (home, root) => {
    const file = intakeFile(home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    const rec = record('r1', { state: 'running' });
    writeFileSync(file, JSON.stringify([rec, { bad: true }], null, 2) + '\n');
    assert.equal(readIntakes(home).length, 1);
    recoverIntakes(home);
    const failed = { ...rec, state: 'failed', error: 'the daemon stopped while the intake ran' };
    assert.equal(readFileSync(file, 'utf8'), `${JSON.stringify([failed, { bad: true }], null, 2)}\n`);
    assert.equal(existsSync(`${file}.tmp`), false);

    writeFileSync(file, '{}');
    assert.throws(() => readIntakes(home), /not a JSON list/);
    assert.throws(() => recoverIntakes(home), /not a JSON list/);

    rmSync(file, { force: true });
    const gate = deferred();
    const s = scripted([async () => { await gate.promise; return reply(VALID); }]);
    const { d } = rig(s.start);
    const res = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.equal(res.ok, true);
    const other = record('other', { state: 'failed', error: 'kept' });
    const onDisk = JSON.parse(readFileSync(file, 'utf8')) as unknown[];
    onDisk.push(other);
    writeFileSync(file, JSON.stringify(onDisk, null, 2));
    gate.open();
    await intakesIdle();
    const ids = readIntakes(home).map((r) => r.id).sort();
    assert.equal(ids.length, 2);
    assert.ok(ids.includes('other'));
    assert.equal(readIntakes(home).find((r) => r.id === 'other')?.error, 'kept');
  });
});

test('intake defaults: without injected deps the intake uses startSession, Date.now, a real timer and the seats of the home', async () => {
  await withHome(async (home, root) => {
    const d = intakeDeps(home, { wake: () => {} });
    assert.equal(d.start, startSession);
    assert.equal(d.now, Date.now);
    assert.deepEqual(d.seats, [{ name: 'default', harness: 'claude-code', dir: null }]);
    const t0 = Date.now();
    await d.sleep(30);
    assert.ok(Date.now() - t0 >= 25);
    d.log('nothing happens');

    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(seatFile(home), '[]');
    const res = await boardIntake(home, 'new', { repo: root, idea: 'x' }, { wake: () => {} });
    assert.deepEqual(res, { ok: false, reason: 'seat file: must be a JSON array of at least one seat' });
    assert.equal(existsSync(intakeFile(home)), false);
  });
});

test('intake direction: an idea is answered at once with a running record, and one read-only session turns it into a waiting record with the reply as direction', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([async () => { await gate.promise; return reply(VALID); }]);
    const { d } = rig(s.start);
    const posted = process.platform === 'win32' ? root.toUpperCase() : root;
    const res = await boardIntake(home, 'new', { repo: posted, idea: '  Add a thing  ' }, d);
    assert.equal(res.ok, true);
    const made = (res as { ok: true; intake: Intake }).intake;
    assert.match(made.id, /^[0-9a-f]{12}$/);
    assert.equal(made.repo, root);
    assert.equal(made.at, 1000);
    assert.deepEqual([made.state, made.direction, made.answer, made.plans, made.error], ['running', null, null, [], null]);
    assert.equal(readIntakes(home)[0].state, 'running');
    gate.open();
    await intakesIdle();
    const [rec] = readIntakes(home);
    assert.equal(rec.id, made.id);
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.direction, EXAMPLE_JSON);
    assert.equal(rec.idea, 'Add a thing');
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].role, 'lead');
    assert.equal(s.calls[0].model, 'haiku');
    assert.equal(s.calls[0].effort, 'low');
    assert.equal(s.calls[0].cwd, root);
    assert.ok(s.calls[0].prompt.includes('## On the board'));
    assert.ok(s.calls[0].prompt.includes('Add a thing'));
  });
});

test('intake yes: a yes is answered at once with a writing record, then a goals session leads to each goal written with startGoal in reply order, one wake, and no record left', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([reply(VALID), async () => { await gate.promise; return reply('```json\n["First goal", "Second goal"]\n```'); }]);
    const { d, wakes } = rig(s.start);
    const id = await newIdea(home, root, d);
    const res = await boardIntake(home, 'yes', { id }, d);
    assert.equal(res.ok, true);
    assert.equal(readIntakes(home)[0].state, 'writing');
    assert.equal(wakes.count, 0);
    gate.open();
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
    assert.equal(wakes.count, 1);
    assert.equal(existsSync(join(root, 'plans', '0002-second-goal.goal.txt')), true);
    assert.equal(readFileSync(join(root, 'plans', '0001-first-goal.goal.txt'), 'utf8'), 'First goal\n');
    assert.ok(s.calls[1].prompt.includes(EXAMPLE_JSON));
    assert.ok(s.calls[1].prompt.includes('Yes.'));
  });
});

test('intake correction: a correction reaches the goals prompt before any goal is written', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([reply(VALID), async () => { await gate.promise; return reply('```json\n["Smaller"]\n```'); }]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const res = await boardIntake(home, 'yes', { id, correction: '  Make it smaller  ' }, d);
    assert.equal(res.ok, true);
    assert.equal(readIntakes(home)[0].answer, 'Make it smaller');
    assert.equal(s.calls[1].prompt.includes('A correction, which is a yes to the corrected direction:'), true);
    assert.equal(s.calls[1].prompt.includes('Make it smaller'), true);
    assert.equal(existsSync(join(root, 'plans')), false);
    gate.open();
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
  });
});

test('intake failures: a failed or empty direction leaves a failed record, a goals session that fails or gives no goals leaves a waiting record with its reason, and a startGoal that throws leaves a failed record', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('', { ok: false })]);
    const { d } = rig(s.start);
    await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    await intakesIdle();
    const [a] = readIntakes(home);
    assert.equal(a.state, 'failed');
    assert.equal(a.error, 'the intake session ended with error');
  });
  await withHome(async (home, root) => {
    const s = scripted([reply('   '), reply('   ')]);
    const { d } = rig(s.start);
    await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    await intakesIdle();
    assert.equal(readIntakes(home)[0].error, 'the direction does not pass the check: the reply is empty');
    assert.equal(readIntakes(home)[0].state, 'failed');
    assert.equal(s.calls.length, 2);
  });
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('', { ok: false }), reply('no json here')]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    await boardIntake(home, 'yes', { id }, d);
    await intakesIdle();
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.direction, EXAMPLE_JSON);
    assert.equal(rec.error, 'the goals session ended with error; give the yes again');
    assert.equal(existsSync(join(root, 'plans')), false);
    await boardIntake(home, 'yes', { id }, d);
    await intakesIdle();
    assert.equal(readIntakes(home)[0].error, 'no json block');
    assert.equal(readIntakes(home)[0].state, 'waiting');
    assert.equal(existsSync(join(root, 'plans')), false);
  });
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["One"]\n```')]);
    const { d, wakes } = rig(s.start);
    const id = await newIdea(home, root, d);
    writeFileSync(join(root, 'plans'), 'a file, not a folder');
    await boardIntake(home, 'yes', { id }, d);
    await intakesIdle();
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'failed');
    assert.deepEqual(rec.plans, []);
    assert.equal(typeof rec.error, 'string');
    assert.ok((rec.error as string).length > 0);
    assert.equal(wakes.count, 0);
  });
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["One", "Two", "Three"]\n```')]);
    const { d, wakes } = rig(s.start);
    const id = await newIdea(home, root, d);
    // The second goal's file cannot be written: the first is written and the third is never tried.
    const real = fs.writeFileSync;
    fs.writeFileSync = (...args: Parameters<typeof fs.writeFileSync>): void => {
      if (String(args[0]).includes('0002-')) throw new Error('disk full');
      return real(...args);
    };
    syncBuiltinESMExports();
    try {
      await boardIntake(home, 'yes', { id }, d);
      await intakesIdle();
    } finally {
      fs.writeFileSync = real;
      syncBuiltinESMExports();
    }
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'failed');
    assert.deepEqual(rec.plans, ['0001-one']);
    assert.equal(rec.error, 'disk full');
    assert.equal(readFileSync(join(root, 'plans', '0001-one.goal.txt'), 'utf8'), 'One\n');
    assert.equal(existsSync(join(root, 'plans', '0003-three.goal.txt')), false);
    assert.equal(wakes.count, 0);
  });
});

test('intake started clears: a yes whose goals are all written removes its record, logs the started line and wakes once, and the other records stay byte for byte', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('```json\n["First goal", "Second goal"]\n```')]);
    const { d, logs, wakes } = rig(s.start);
    const yes = record('y', { state: 'waiting', repo: root, direction: EXAMPLE_JSON });
    const waiting = record('w', { state: 'waiting', repo: root, direction: EXAMPLE_JSON });
    const failed = record('f', { state: 'failed', repo: root, error: 'e' });
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), JSON.stringify([yes, waiting, failed], null, 2) + '\n');
    assert.equal((await boardIntake(home, 'yes', { id: 'y' }, d)).ok, true);
    await intakesIdle();
    assert.equal(existsSync(join(root, 'plans', '0001-first-goal.goal.txt')), true);
    assert.equal(existsSync(join(root, 'plans', '0002-second-goal.goal.txt')), true);
    assert.deepEqual(readIntakes(home).map((r) => r.id), ['w', 'f']);
    assert.equal(readFileSync(intakeFile(home), 'utf8'), JSON.stringify([waiting, failed], null, 2) + '\n');
    assert.deepEqual(logs, [`intake y ${root}: started 0001-first-goal, 0002-second-goal`]);
    assert.equal(wakes.count, 1);
  });
});

test('intake started clears: a record that is gone before its last goal is written still gets the started line and one wake', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["One", "Two"]\n```')]);
    const { d, logs, wakes } = rig(s.start);
    const id = await newIdea(home, root, d);
    logs.length = 0;
    // The record is cancelled from the file just before the goal of the last plan is written.
    const real = fs.writeFileSync;
    let dropped = false;
    fs.writeFileSync = (...args: Parameters<typeof fs.writeFileSync>): void => {
      if (!dropped && String(args[0]).includes('0002-')) {
        dropped = true;
        const left = JSON.parse(readFileSync(intakeFile(home), 'utf8')).filter((x: Intake) => x.id !== id);
        real(intakeFile(home), JSON.stringify(left, null, 2) + '\n');
      }
      return real(...args);
    };
    syncBuiltinESMExports();
    try {
      await boardIntake(home, 'yes', { id }, d);
      await intakesIdle();
    } finally {
      fs.writeFileSync = real;
      syncBuiltinESMExports();
    }
    assert.equal(existsSync(join(root, 'plans', '0001-one.goal.txt')), true);
    assert.equal(existsSync(join(root, 'plans', '0002-two.goal.txt')), true);
    assert.equal(readIntakes(home).some((r) => r.id === id), false);
    assert.deepEqual(logs, [`intake ${id} ${root}: started 0001-one, 0002-two`]);
    assert.equal(wakes.count, 1);
  });
});

test('intake restart clears: recoverIntakes removes every stored started record, keeps waiting and failed records and an invalid entry as they are, and writes nothing on a second call', async () => {
  await withHome(async (home) => {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    const file = intakeFile(home);
    const started = record('s', { state: 'started', plans: ['0001-x'] });
    const waiting = record('w', { state: 'waiting', direction: 'd' });
    const failed = record('f', { state: 'failed', error: 'e' });
    const bad = { id: 'bad', state: 'gone' };
    writeFileSync(file, JSON.stringify([started, waiting, record('r', { state: 'running' }), failed, record('x', { state: 'writing', answer: 'c' }), bad]));
    assert.deepEqual(readIntakes(home).find((r) => r.id === 's'), started);
    recoverIntakes(home);
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Array<Record<string, unknown>>;
    assert.equal(raw.some((x) => x.state === 'started'), false);
    assert.deepEqual(raw.find((x) => x.id === 'w'), waiting);
    assert.deepEqual(raw.find((x) => x.id === 'f'), failed);
    assert.deepEqual(raw.find((x) => x.id === 'bad'), bad);
    assert.equal(raw.find((x) => x.id === 'r')?.state, 'failed');
    assert.equal(raw.find((x) => x.id === 'x')?.state, 'waiting');
    const once = readFileSync(file, 'utf8');
    recoverIntakes(home);
    assert.equal(readFileSync(file, 'utf8'), once);
  });
});

test('intake cancel: a cancel removes the record, and a session that ends after the cancel writes no goal', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([async () => { await gate.promise; return reply(VALID); }]);
    const { d, logs } = rig(s.start);
    const created = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.equal(created.ok, true);
    const id = readIntakes(home)[0].id;
    assert.deepEqual(await boardIntake(home, 'cancel', { id }, d), { ok: true, removed: id });
    assert.deepEqual(readIntakes(home), []);
    gate.open();
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
    assert.ok(logs.includes(`intake ${id} ${root}: dropped, the record is gone`));
  });
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([reply(VALID), async () => { await gate.promise; return reply('```json\n["Late"]\n```'); }]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    await boardIntake(home, 'yes', { id }, d);
    assert.deepEqual(await boardIntake(home, 'cancel', { id }, d), { ok: true, removed: id });
    gate.open();
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
    assert.equal(existsSync(join(root, 'plans')), false);
  });
});

test('intake abort: when the signal aborts, a wait for a seat ends at once with no session, and a session that ends after the abort leaves its record untouched', async () => {
  await withHome(async (home, root) => {
    append(ledgerFile(root), { kind: 'limit', at: 500, seat: 'a', until: 5000 });
    const ctl = new AbortController();
    const s = scripted([]);
    const { d } = rig(s.start, { signal: ctl.signal, sleep: () => new Promise<void>(() => {}) });
    const res = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.equal(res.ok, true);
    ctl.abort();
    assert.equal(await settlesWithin(2000), true, 'the wait for a seat did not end at the abort');
    assert.equal(s.calls.length, 0);
    assert.equal(readIntakes(home)[0].state, 'running');
  });
  await withHome(async (home, root) => {
    const ctl = new AbortController();
    const gate = deferred();
    const s = scripted([async () => { await gate.promise; return reply(VALID); }]);
    const { d, logs } = rig(s.start, { signal: ctl.signal });
    await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    ctl.abort();
    gate.open();
    await intakesIdle();
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'running');
    assert.equal(rec.direction, null);
    assert.deepEqual(logs, []);
  });
});

test('intake seat limit: a limited intake session writes a limit line and runs again on a free seat, and with no free seat it sleeps until the first seat frees', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('', { ok: false, limited: true, resetAt: 9000 }), reply(VALID)]);
    const { d } = rig(s.start, { seats: [SEAT, SEAT_B] });
    await newIdea(home, root, d);
    assert.equal(s.calls[0].seat.name, 'a');
    assert.equal(s.calls[1].seat.name, 'b');
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.deepEqual(limits, [{ kind: 'limit', at: 1000, seat: 'a', until: 9000 }]);
  });
  await withHome(async (home, root) => {
    append(ledgerFile(root), { kind: 'limit', at: 500, seat: 'a', until: 5000 });
    append(ledgerFile(root), { kind: 'limit', at: 500, seat: 'b', until: 6000 });
    const clock = { t: 1000 };
    const sleeps: number[] = [];
    const s = scripted([reply(VALID)]);
    const { d } = rig(s.start, {
      seats: [SEAT, SEAT_B],
      now: () => clock.t,
      sleep: async (ms) => { sleeps.push(ms); clock.t += ms; },
    });
    await newIdea(home, root, d);
    assert.deepEqual(sleeps, [4000]);
    assert.equal(s.calls[0].seat.name, 'a');
  });
});

test('intake recover: a waiting record stays, a running one turns failed, a writing one turns waiting again, and nothing is written when nothing changes', async () => {
  await withHome(async (home) => {
    const file = intakeFile(home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    const waiting = record('w', { state: 'waiting', direction: 'd' });
    const failed = record('f', { state: 'failed', error: 'e' });
    writeFileSync(file, JSON.stringify([waiting, record('r', { state: 'running' }), record('x', { state: 'writing', answer: 'c' }), failed]));
    recoverIntakes(home);
    const after = readIntakes(home);
    assert.deepEqual(after.find((r) => r.id === 'w'), waiting);
    assert.deepEqual(after.find((r) => r.id === 'f'), failed);
    assert.equal(after.find((r) => r.id === 'r')?.state, 'failed');
    assert.equal(after.find((r) => r.id === 'r')?.error, 'the daemon stopped while the intake ran');
    assert.equal(after.find((r) => r.id === 'x')?.state, 'waiting');
    assert.equal(after.find((r) => r.id === 'x')?.error, 'the daemon stopped before the goals were written; give the yes again');

    const compact = JSON.stringify([waiting, failed]);
    writeFileSync(file, compact);
    recoverIntakes(home);
    assert.equal(readFileSync(file, 'utf8'), compact);
  });
});

test('intake refuses: a bad shape, an unlisted repo, an empty or too long idea, an unknown id and a yes on a record that does not wait are refused and change no file', async () => {
  await withHome(async (home, root) => {
    const file = intakeFile(home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(file, JSON.stringify([record('r1', { state: 'running' }), record('w1', { state: 'waiting', direction: 'd' })], null, 2));
    const before = readFileSync(file, 'utf8');
    const s = scripted([]);
    const { d } = rig(s.start);
    const listed = await boardIntake(home, 'list', {}, d);
    assert.deepEqual(listed, {
      ok: true,
      repos: [{ path: root, name: basename(root) }],
      intakes: [record('r1', { state: 'running' }), record('w1', { state: 'waiting', direction: 'd' })],
    });
    const cases: Array<[IntakeAction, unknown, RegExp]> = [
      ['new', { repo: root }, /idea is missing/],
      ['new', { repo: root, idea: 'x', extra: 1 }, /unknown key: extra/],
      ['new', { repo: 5, idea: 'x' }, /repo must be a string/],
      ['new', { repo: join(root, 'other'), idea: 'x' }, /not a listed repo/],
      ['new', { repo: root, idea: '   ' }, /idea is empty/],
      ['new', { repo: root, idea: 'x'.repeat(MAX_IDEA + 1) }, /longer than/],
      ['new', null, /not a JSON object/],
      ['list', { x: 1 }, /unknown key/],
      ['yes', { id: 'nope' }, /no intake nope/],
      ['yes', { id: 'r1' }, /does not wait for a yes/],
      ['yes', { id: 'w1', correction: '  ' }, /correction is empty/],
      ['yes', { id: 'w1', correction: 5 }, /correction must be a string/],
      ['cancel', { id: 'nope' }, /no intake nope/],
    ];
    for (const [action, body, reason] of cases) {
      const res = await boardIntake(home, action, body, d);
      assert.equal(res.ok, false, `${action} ${JSON.stringify(body)} should be refused`);
      assert.match((res as { reason: string }).reason, reason);
      assert.equal(readFileSync(file, 'utf8'), before);
    }
    assert.equal(s.calls.length, 0);

    writeFileSync(file, '{not json');
    const broken = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.equal(broken.ok, false);
    assert.match((broken as { reason: string }).reason, /cannot read .*intake\.json/);
    assert.equal(readFileSync(file, 'utf8'), '{not json');
    writeFileSync(file, before);

    writeFileSync(join(root, 'selfwind.config.json'), '{');
    const badConfig = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.deepEqual(badConfig, { ok: false, reason: 'config is not valid JSON' });
    assert.equal(readFileSync(file, 'utf8'), before);
    writeFileSync(join(root, 'selfwind.config.json'), JSON.stringify({ models: { intake: [['haiku', 'low']] } }));

    writeFileSync(reposFile(home), 'not a repo list');
    const bad = await boardIntake(home, 'new', { repo: root, idea: 'x' }, d);
    assert.equal(bad.ok, false);
    assert.match((bad as { reason: string }).reason, /cannot read .*repos\.json/);
    assert.equal(readFileSync(file, 'utf8'), before);
    assert.equal(s.calls.length, 0);
  });
});

test('intake ledger: each intake session writes one session line to the ledger of its repo, with role intake, an empty plan and the intake id as task', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID)]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const lines = read(ledgerFile(root));
    assert.equal(lines.length, 1);
    const e = lines[0] as Session;
    assert.equal(e.kind, 'session');
    assert.equal(e.role, 'intake');
    assert.equal(e.plan, '');
    assert.equal(e.checkpoint, '');
    assert.equal(e.task, id);
    assert.equal(e.seat, 'a');
    assert.equal(e.model, 'haiku');
    assert.equal(e.effort, 'low');
    assert.equal(e.in, 3);
    assert.equal(e.out, 4);
    assert.equal(e.wall_ms, 7);
    assert.equal(e.outcome, 'ok');
    assert.equal(lines.some((x) => x.kind === 'touch'), false);
  });
});

test('intake log: each time a record turns waiting, started or failed, or is dropped, one line names its id, its repo and the new state', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([
      reply(VALID),
      reply('```json\n["One"]\n```'),
      reply('', { ok: false }),
      async () => { await gate.promise; return reply(VALID); },
      reply(VALID),
      reply('no json here'),
    ]);
    const { d, logs } = rig(s.start);
    const id1 = await newIdea(home, root, d);
    await boardIntake(home, 'yes', { id: id1 }, d);
    await intakesIdle();
    await boardIntake(home, 'new', { repo: root, idea: 'second' }, d);
    await intakesIdle();
    const id2 = readIntakes(home).find((r) => r.idea === 'second')?.id as string;
    await boardIntake(home, 'new', { repo: root, idea: 'third' }, d);
    const id3 = readIntakes(home).find((r) => r.idea === 'third')?.id as string;
    await boardIntake(home, 'cancel', { id: id3 }, d);
    gate.open();
    await intakesIdle();
    await boardIntake(home, 'new', { repo: root, idea: 'fourth' }, d);
    await intakesIdle();
    const id4 = readIntakes(home).find((r) => r.idea === 'fourth')?.id as string;
    await boardIntake(home, 'yes', { id: id4 }, d);
    await intakesIdle();
    assert.deepEqual(logs, [
      `intake ${id1} ${root}: waiting for the yes`,
      `intake ${id1} ${root}: started 0001-one`,
      `intake ${id2} ${root}: failed: the intake session ended with error`,
      `intake ${id3} ${root}: dropped, the record is gone`,
      `intake ${id4} ${root}: waiting for the yes`,
      `intake ${id4} ${root}: waiting for the yes: no json block`,
    ]);
  });
});

function pngOf(): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
}

test('board image new idea: an idea with an image keeps it under the intake folder and the record\'s idea ends with its Image line, and a bad image, an unknown key or a failed save is refused with no record and no file', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('Goal: a thing')]);
    const { d } = rig(s.start);
    const image = { type: 'image/png', data: pngOf().toString('base64') };
    const res = await boardIntake(home, 'new', { repo: root, idea: '  Add a thing  ', images: [image] }, d);
    assert.equal(res.ok, true);
    await intakesIdle();
    const rec = readIntakes(home)[0];
    const file = join(root, '.selfwind', 'attachments', `intake-${rec.id}`, 'idea-1.png');
    assert.deepEqual(readFileSync(file), pngOf());
    assert.equal(rec.idea, `Add a thing\n\nImage: ${file}`);
    assert.ok(s.calls[0].prompt.includes(`Image: ${file}`));

    // A key other than repo, idea and images is refused with the reason of strings, and nothing is written.
    const extra = await boardIntake(home, 'new', { repo: root, idea: 'x', images: [image], x: '1' }, d);
    assert.deepEqual(extra, { ok: false, reason: 'unknown key: x' });

    // A bad image is refused before anything is written.
    const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00, 0x00]).toString('base64');
    const bad = await boardIntake(home, 'new', { repo: root, idea: 'x', images: [{ type: 'image/gif', data: gif }] }, d);
    assert.equal(bad.ok, false);
    assert.equal(readIntakes(home).length, 1);

    // A save that fails (the attachments folder is a plain file) is refused with its reason and adds no record.
    const folder = join(root, '.selfwind', 'attachments');
    rmSync(folder, { recursive: true, force: true });
    writeFileSync(folder, 'plain');
    const failed = await boardIntake(home, 'new', { repo: root, idea: 'Another', images: [image] }, d);
    assert.equal(failed.ok, false);
    assert.equal(readIntakes(home).length, 1);
    assert.equal(readFileSync(folder, 'utf8'), 'plain');
  });
});

test('board image goals: each goal written from an intake with images gets them in its own plan folder and its goal file', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["First goal", "Second goal"]\n```')]);
    const { d, logs } = rig(s.start);
    await boardIntake(home, 'new', { repo: root, idea: 'Two things', images: [{ type: 'image/png', data: pngOf().toString('base64') }] }, d);
    await intakesIdle();
    const id = readIntakes(home)[0].id;
    const yes = await boardIntake(home, 'yes', { id }, d);
    assert.equal(yes.ok, true);
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
    const started = logs.find((line) => line.includes(': started ')) as string;
    const plans = started.slice(started.indexOf(': started ') + ': started '.length).split(', ');
    assert.equal(plans.length, 2);
    for (const plan of plans) {
      const kept = join(root, '.selfwind', 'attachments', plan, 'goal-1.png');
      assert.deepEqual(readFileSync(kept), pngOf());
      assert.equal(readFileSync(join(root, 'plans', `${plan}.goal.txt`), 'utf8'), `${plan.endsWith('first-goal') ? 'First goal' : 'Second goal'}\n\nImage: ${kept}\n`);
    }
  });
});

test('board image briefs: the prompt of the direction session holds the Image line of BOARD_FIRST and the prompt of the goals session holds the Image line of BOARD_GOALS', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["A goal"]\n```')]);
    const { d } = rig(s.start);
    await boardIntake(home, 'new', { repo: root, idea: 'Add a thing' }, d);
    await intakesIdle();
    await boardIntake(home, 'yes', { id: readIntakes(home)[0].id }, d);
    await intakesIdle();
    assert.ok(s.calls[0].prompt.includes('A line `Image: <path>` in the idea names a screenshot of the owner: read that file with Read.'));
    assert.ok(s.calls[1].prompt.includes('Leave the `Image: ` lines out of the goals: Selfwind adds the images of the idea to each goal.'));
  });
});

test('intake json direction: a fenced valid reply leaves a waiting record whose direction is the checked object as JSON text, after one session, and the board brief asks for one json block in English with the shape', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID)]);
    const { d } = rig(s.start);
    await newIdea(home, root, d);
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.direction, EXAMPLE_JSON);
    assert.equal(s.calls.length, 1);
    const prompt = s.calls[0].prompt;
    assert.ok(prompt.includes('## Direction shape'));
    for (const line of DIRECTION_SHAPE) assert.ok(prompt.includes(line), line);
    assert.ok(prompt.includes('one fenced block with the info word json'));
    assert.ok(prompt.includes('in English'));
  });
});

test('intake json retry: a markdown reply followed by a valid one leaves a waiting record after exactly two sessions, and the second prompt names the reason', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('Goal: a'), reply(VALID)]);
    const { d } = rig(s.start);
    await newIdea(home, root, d);
    assert.equal(s.calls.length, 2);
    assert.ok(s.calls[1].prompt.includes('It did not pass the check: the json does not parse'));
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.direction, EXAMPLE_JSON);
    assert.equal(rec.error, null);
  });
});

test('intake json retry: two replies that fail the check leave a failed record with the reason, after exactly two sessions', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('Goal: a'), reply('Goal: b')]);
    const { d } = rig(s.start);
    await newIdea(home, root, d);
    assert.equal(s.calls.length, 2);
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'failed');
    assert.equal(rec.error, 'the direction does not pass the check: the json does not parse');
  });
});

test('intake json retry: a markdown reply followed by a session that is not ok leaves a failed record, after exactly two sessions', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('Goal: a'), reply('', { ok: false })]);
    const { d } = rig(s.start);
    await newIdea(home, root, d);
    assert.equal(s.calls.length, 2);
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'failed');
    assert.equal(rec.error, 'the intake session ended with error');
  });
});

test('intake json choices: a yes with picks stores the choices sorted by open point, and the goals prompt holds them with the BOARD_GOALS line', async () => {
  await withHome(async (home, root) => {
    const gate = deferred();
    const s = scripted([reply(VALID), async () => { await gate.promise; return reply('```json\n["Only"]\n```'); }]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const res = await boardIntake(home, 'yes', { id, choices: [{ point: 1, option: 1 }, { point: 0, option: 0 }] }, d);
    assert.equal(res.ok, true);
    assert.deepEqual(readIntakes(home)[0].choices, [
      { question: 'Should `selfwind status` make the same split, or only the board?', option: 'Board only' },
      { question: 'How does a Ready card show it is half built?', option: 'A label resumes' },
    ]);
    gate.open();
    await intakesIdle();
    const prompt = s.calls[1].prompt;
    assert.ok(prompt.includes("## The owner's choices"));
    assert.ok(prompt.includes('- How does a Ready card show it is half built? Picked: A label resumes'));
    assert.ok(prompt.includes(OPEN_POINT_LINE));
    assert.deepEqual(readIntakes(home), []);
  });
});

test('intake json choices: a pick that does not match the stored direction is refused, with nothing written and no session', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID)]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const before = readFileSync(intakeFile(home), 'utf8');
    const res = await boardIntake(home, 'yes', { id, choices: [{ point: 0, option: 5 }] }, d);
    assert.deepEqual(res, { ok: false, reason: 'choice 1: open point 0 has no option 5' });
    assert.equal(readFileSync(intakeFile(home), 'utf8'), before);
    assert.equal(s.calls.length, 1);
  });
});

test('intake json choices: a yes with an unknown key is refused with the same error as without picks, with nothing written and no session', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID)]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const before = readFileSync(intakeFile(home), 'utf8');
    const withPicks = await boardIntake(home, 'yes', { id, choices: [], extra: 'x' }, d);
    const without = await boardIntake(home, 'yes', { id, extra: 'x' }, d);
    assert.deepEqual(withPicks, { ok: false, reason: 'unknown key: extra' });
    assert.deepEqual(withPicks, without);
    assert.equal(readFileSync(intakeFile(home), 'utf8'), before);
    assert.equal(s.calls.length, 1);
  });
});

test('intake json choices: a record whose direction has no open points refuses a pick, with nothing written and no session', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply('```json\n{"title": "t", "summary": "s"}\n```')]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    const before = readFileSync(intakeFile(home), 'utf8');
    const res = await boardIntake(home, 'yes', { id, choices: [{ point: 0, option: 0 }] }, d);
    assert.deepEqual(res, { ok: false, reason: 'the direction has no open points' });
    assert.equal(readFileSync(intakeFile(home), 'utf8'), before);
    assert.equal(s.calls.length, 1);
  });
});

test('intake json choices: a yes without choices stores an empty list of choices', async () => {
  await withHome(async (home, root) => {
    const s = scripted([reply(VALID), reply('```json\n["Only"]\n```')]);
    const { d } = rig(s.start);
    const id = await newIdea(home, root, d);
    assert.equal((await boardIntake(home, 'yes', { id }, d)).ok, true);
    assert.deepEqual(readIntakes(home)[0].choices, []);
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
  });
});

test('intake json old record: a record with a markdown direction and no choices field reads, takes a plain yes, and refuses a yes with picks', async () => {
  await withHome(async (home, root) => {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), JSON.stringify([record('old', { state: 'waiting', direction: 'Goal: a' })]));
    const [old] = readIntakes(home);
    assert.equal(old.id, 'old');
    assert.equal(old.choices, undefined);
    const s = scripted([reply('```json\n["One"]\n```')]);
    const { d } = rig(s.start);
    assert.deepEqual(await boardIntake(home, 'yes', { id: 'old', choices: [{ point: 0, option: 0 }] }, d), { ok: false, reason: 'the direction has no open points' });
    assert.equal(s.calls.length, 0);
    assert.equal((await boardIntake(home, 'yes', { id: 'old' }, d)).ok, true);
    assert.deepEqual(readIntakes(home)[0].choices, []);
    await intakesIdle();
    assert.deepEqual(readIntakes(home), []);
  });
});

test('intake retry: a failed record is answered at once as running with its error, direction, answer and choices cleared and a new at, and one direction session then leaves it waiting with the stored idea and its Image line', async () => {
  await withHome(async (home, root) => {
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(intakeFile(home), JSON.stringify([record('f1', {
      repo: root, state: 'failed', direction: EXAMPLE_JSON, answer: 'yes', choices: [{ question: 'q', option: 'o' }],
      idea: 'Add a thing\nImage: /x/a.png', error: 'boom', at: 5,
    })]));
    const gate = deferred();
    const s = scripted([async () => { await gate.promise; return reply(VALID); }]);
    const { d } = rig(s.start, { now: () => 2000 });
    const res = await boardIntake(home, 'retry', { id: 'f1' }, d);
    assert.equal(res.ok, true);
    const made = (res as { ok: true; intake: Intake }).intake;
    assert.deepEqual(
      [made.id, made.state, made.error, made.direction, made.answer, made.choices, made.at],
      ['f1', 'running', null, null, null, [], 2000],
    );
    assert.deepEqual(readIntakes(home)[0], made);
    gate.open();
    await intakesIdle();
    assert.equal(s.calls.length, 1);
    assert.ok(s.calls[0].prompt.includes('Add a thing\nImage: /x/a.png'));
    assert.equal(readIntakes(home)[0].state, 'waiting');
    assert.equal(readIntakes(home)[0].direction, EXAMPLE_JSON);
  });
});

test('intake retry refuses: a retry of a waiting, running or planned record, an unknown id, a bad body, an unlisted repo or a broken config is refused and leaves intake.json unchanged with no session', async () => {
  await withHome(async (home, root) => {
    const file = intakeFile(home);
    mkdirSync(join(home, '.selfwind'), { recursive: true });
    writeFileSync(file, JSON.stringify([
      record('w1', { repo: root, state: 'waiting', direction: 'd' }),
      record('r1', { repo: root, state: 'running' }),
      record('p1', { repo: root, state: 'failed', plans: ['0001-a'], error: 'x' }),
      record('f1', { repo: root, state: 'failed', error: 'x', direction: EXAMPLE_JSON, idea: 'Add a thing' }),
    ], null, 2));
    const before = readFileSync(file, 'utf8');
    const s = scripted([]);
    const { d } = rig(s.start);
    const cases: Array<[unknown, RegExp]> = [
      [{ id: 'w1' }, /the intake w1 has not failed/],
      [{ id: 'r1' }, /the intake r1 has not failed/],
      [{ id: 'p1' }, /the intake p1 already started 0001-a/],
      [{ id: 'nope' }, /no intake nope/],
      [{ id: 'f1', extra: 1 }, /unknown key: extra/],
      [{}, /id is missing/],
      [{ id: 7 }, /id must be a string/],
      [null, /not a JSON object/],
    ];
    for (const [body, reason] of cases) {
      const res = await boardIntake(home, 'retry', body, d);
      assert.equal(res.ok, false, `retry ${JSON.stringify(body)} should be refused`);
      assert.match((res as { reason: string }).reason, reason);
      assert.equal(readFileSync(file, 'utf8'), before);
    }
    assert.equal(s.calls.length, 0);

    writeRepos([], home);
    const unlisted = await boardIntake(home, 'retry', { id: 'f1' }, d);
    assert.deepEqual(unlisted, { ok: false, reason: `not a listed repo: ${root}` });
    assert.equal(readFileSync(file, 'utf8'), before);
    writeRepos([{ path: root, branch: 'other' }], home);

    writeFileSync(join(root, 'selfwind.config.json'), '{');
    const badConfig = await boardIntake(home, 'retry', { id: 'f1' }, d);
    assert.deepEqual(badConfig, { ok: false, reason: 'config is not valid JSON' });
    assert.equal(readFileSync(file, 'utf8'), before);
    assert.equal(s.calls.length, 0);
  });
});

test('intake repair: a first reply with a too long summary and a fixed second reply leave a waiting record, and the retry prompt holds the rejected reply and its errors', async () => {
  await withHome(async (home, root) => {
    const long = { ...EXAMPLE, summary: 'a'.repeat(401) };
    const bad = `\`\`\`json\n${JSON.stringify(long)}\n\`\`\``;
    const s = scripted([reply(bad), reply(VALID)]);
    const { d } = rig(s.start);
    await newIdea(home, root, d);
    assert.equal(s.calls.length, 2);
    const rec = readIntakes(home)[0];
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.direction, EXAMPLE_JSON);
    assert.equal(rec.error, null);
    const first = s.calls[0].prompt;
    const second = s.calls[1].prompt;
    assert.ok(second.startsWith(first));
    const rest = second.slice(first.length);
    const steps = [
      '## Your last reply',
      '\nBEGIN DATA ',
      JSON.stringify(long),
      '\nEND DATA ',
      'It did not pass the check: summary is longer than 400 characters',
      'Fix only what failed and keep the rest as it is.',
    ];
    let at = 0;
    for (const step of steps) {
      const found = rest.indexOf(step, at);
      assert.ok(found >= at, `${JSON.stringify(step)} is not after the step before it`);
      at = found + step.length;
    }
  });
});

test('intake fix only: retryPrompt puts the fenced reply, the errors and the fix line after the opening', () => {
  const lines = retryPrompt('OPENING\n', 'my reply', 'title has more than 8 words').split('\n');
  assert.equal(lines.length, 13);
  assert.equal(lines[0], 'OPENING');
  assert.equal(lines[1], '');
  assert.equal(lines[2], '## Your last reply');
  assert.equal(lines[3], '');
  assert.ok(lines[4].startsWith('The lines between BEGIN DATA '));
  assert.ok(lines[5].startsWith('BEGIN DATA '));
  assert.equal(lines[6], 'my reply');
  assert.equal(lines[7], `END DATA ${lines[5].slice('BEGIN DATA '.length)}`);
  assert.equal(lines[8], '');
  assert.equal(lines[9], 'It did not pass the check: title has more than 8 words');
  assert.equal(lines[10], '');
  assert.equal(lines[11], 'Fix only what failed and keep the rest as it is. Reply again with the whole direction in one fenced block with the info word json, and nothing else.');
  assert.equal(lines[12], '');

  const two = retryPrompt('OPENING\n', 'first line\nsecond line', 'title has more than 8 words').split('\n');
  assert.equal(two.length, 14);
  assert.equal(two[6], 'first line');
  assert.equal(two[7], 'second line');
  assert.ok(two[8].startsWith('END DATA '));
});

test('intake blank reply: retryPrompt puts a blank reply in blank between the data lines', () => {
  const lines = retryPrompt('OPENING\n', '', 'the json does not parse').split('\n');
  assert.equal(lines.length, 13);
  assert.ok(lines[5].startsWith('BEGIN DATA '));
  assert.equal(lines[6], '');
  assert.ok(lines[7].startsWith('END DATA '));
  assert.equal(lines[9], 'It did not pass the check: the json does not parse');
});

test('intake no cap: retryPrompt keeps a reply of 100000 characters whole', () => {
  const big = 'a'.repeat(100000);
  const lines = retryPrompt('OPENING\n', big, 'summary is longer than 400 characters').split('\n');
  const at = lines.findIndex((line) => line.startsWith('BEGIN DATA '));
  assert.ok(at >= 0);
  assert.equal(lines[at + 1], big);
  assert.ok(lines[at + 2].startsWith('END DATA '));
});

test('intake model time: the intake session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withHome(async (home, root) => {
      const s = scripted([reply(VALID)]);
      const start: IntakeStart = async (o) => {
        const r = await s.start(o);
        return ms === null ? r : { ...r, apiMs: ms };
      };
      const { d } = rig(start);
      await newIdea(home, root, d);
      const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'intake');
      assert.ok(line?.kind === 'session');
      assert.equal(line.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in line, false);
    });
  }
});
