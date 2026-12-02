import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDEA_MAX, intakeDesk, intakeFile, parseGoals, readIntakes, writeIntakes } from '../src/boardintake.ts';
import type { Intake, IntakeDeps, IntakeDesk, IntakeReply } from '../src/boardintake.ts';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { bodyOf, opening } from '../src/cmd/plan.ts';
import { defaults } from '../src/config.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import { seatFile } from '../src/seats.ts';
import type { Seat } from '../src/seats.ts';
import { reposFile, writeRepos } from '../src/repos.ts';

const SKILL = fileURLToPath(new URL('../skills/plan/SKILL.md', import.meta.url));
const CONFIG = '{"models":{"intake":[["claude-sonnet-5-5","high"]]}}';
const HOUR = 3600000;
const SEAT_S1: Seat = { name: 's1', harness: 'claude-code', dir: null };
const SEAT_S2: Seat = { name: 's2', harness: 'claude-code', dir: null };

interface World { root: string; home: string; X: string; Y: string; logs: string[]; wakes: number }
type Call = Parameters<Start>[0];
type Reply = () => Promise<SessionResult>;

function makeWorld(): World {
  const root = mkdtempSync(join(tmpdir(), 'boardintake-'));
  const home = join(root, 'home');
  const X = join(root, 'repo-x');
  const Y = join(root, 'repo-y');
  for (const d of [home, X, Y]) mkdirSync(d, { recursive: true });
  writeFileSync(join(X, 'selfwind.config.json'), CONFIG);
  writeRepos([{ path: X, branch: 'main' }], home);
  return { root, home, X, Y, logs: [], wakes: 0 };
}

async function withWorld(fn: (w: World) => Promise<void>): Promise<void> {
  const w = makeWorld();
  try {
    await fn(w);
  } finally {
    rmSync(w.root, { recursive: true, force: true });
  }
}

function makeDesk(w: World, start: Start, extra: Partial<IntakeDeps> = {}): IntakeDesk {
  const letters = 'abcdef';
  let n = 0;
  return intakeDesk({
    home: w.home,
    wake: () => { w.wakes += 1; },
    log: (line) => { w.logs.push(line); },
    start,
    seats: [SEAT_S1],
    newId: () => letters[n++].repeat(12),
    ...extra,
  });
}

function result(text: string, extra: Partial<SessionResult> = {}): SessionResult {
  return { ok: true, text, timedOut: false, limited: false, resetAt: null, usage: { in: 1, out: 2, cache_read: 0, cache_write: 0 }, wallMs: 5, ...extra };
}

const says = (text: string): Reply => () => Promise.resolve(result(text));
const failed: Reply = () => Promise.resolve(result('', { ok: false }));
const boom: Reply = () => Promise.reject(new Error('boom'));
const limited = (resetAt: number): Reply => () => Promise.resolve(result('', { ok: false, limited: true, resetAt }));
const timedOut: Reply = () => Promise.resolve(result('', { ok: false, timedOut: true }));
const block = (body: string): string => `Here are the goals:\n\`\`\`json\n${body}\n\`\`\`\n`;

// A fake start: each call takes the next reply and is recorded.
function fake(...replies: Reply[]): { calls: Call[]; start: Start } {
  const calls: Call[] = [];
  const start = (c: Call): Promise<SessionResult> => {
    calls.push(c);
    const next = replies[calls.length - 1];
    return next === undefined ? Promise.reject(new Error('no reply queued')) : next();
  };
  return { calls, start: start as Start };
}

function okId(r: IntakeReply): string {
  if (!r.ok) assert.fail(r.reason);
  return r.id;
}

function reasonOf(r: IntakeReply): string {
  if (r.ok) assert.fail(`accepted: ${r.said}`);
  return r.reason;
}

async function beginAndWait(d: IntakeDesk, repo: string, idea = 'dark mode'): Promise<string> {
  const id = okId(d.begin({ repo, idea }));
  await d.idle();
  return id;
}

function recordOf(w: World, id: string): Intake {
  const r = readIntakes(w.home).find((x) => x.id === id);
  assert.ok(r, `no record ${id}`);
  return r;
}

function fields(e: Entry): Record<string, unknown> {
  return { ...e };
}

function goalFiles(root: string): string[] {
  const dir = join(root, 'plans');
  return existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.goal.txt')).sort() : [];
}

function inOrder(got: string[], want: string[]): void {
  let at = 0;
  for (const line of want) {
    const i = got.indexOf(line, at);
    assert.ok(i >= 0, `missing, or out of order: ${line}\n${got.join('\n')}`);
    at = i + 1;
  }
}

function rec(id: string, over: Partial<Intake>): Intake {
  return { id, repo: '/r', idea: 'dark mode', state: 'waiting', direction: 'Goal: dark mode', correction: null, plans: [], reason: null, at: 10, ...over };
}

test('intake store: the list is read from intake.json, bad records are skipped, and it is written through a tmp file', async () => {
  await withWorld(async (w) => {
    const bare = join(w.root, 'bare');
    assert.deepEqual(readIntakes(bare), []);

    const A = rec('aaaaaaaaaaaa', { repo: w.X });
    writeIntakes(bare, [A]);
    assert.equal(readFileSync(intakeFile(bare), 'utf8'), JSON.stringify([A], null, 2) + '\n');
    assert.equal(existsSync(`${intakeFile(bare)}.tmp`), false);

    writeFileSync(intakeFile(bare), JSON.stringify([A, { id: 1 }, { ...A, state: 'gone' }, { ...A, plans: 'x' }], null, 2));
    assert.deepEqual(readIntakes(bare), [A]);

    // Each field has its own shape rule: every bad copy is skipped, and the good copy with nulls is kept.
    const good = { ...A, id: 'bbbbbbbbbbbb', direction: null, correction: 'fix', reason: null };
    const bad: unknown[] = [
      { ...A, id: 'AAAAAAAAAAAA' }, { ...A, id: 'aaaa' }, { ...A, repo: 1 }, { ...A, idea: null },
      { ...A, direction: 3 }, { ...A, correction: true }, { ...A, reason: {} }, { ...A, at: '10' },
      { ...A, at: null }, null, 'x', [A],
    ];
    writeFileSync(intakeFile(bare), JSON.stringify([A, ...bad, good], null, 2));
    assert.deepEqual(readIntakes(bare), [A, good]);

    const blocked = join(w.root, 'blocked');
    const B = rec('bbbbbbbbbbbb', { repo: w.X });
    writeIntakes(blocked, [A]);
    mkdirSync(`${intakeFile(blocked)}.tmp`);
    assert.throws(() => writeIntakes(blocked, [B]));
    assert.equal(readFileSync(intakeFile(blocked), 'utf8'), JSON.stringify([A], null, 2) + '\n');
  });
});

test('intake direction: an idea for a listed repo runs one read-only session with the plan skill, is logged, and waits as a direction', async () => {
  await withWorld(async (w) => {
    // While the third session runs, another record is added to the store: the change must keep it.
    const other = rec('eeeeeeeeeeee', { state: 'failed', reason: 'kept', direction: null });
    const meddle: Reply = () => {
      writeIntakes(w.home, [...readIntakes(w.home), other]);
      return says('Goal: dark mode')();
    };
    const f = fake(says('Goal: dark mode'), failed, meddle);
    const d = makeDesk(w, f.start);
    const r = d.begin({ repo: w.X, idea: ' dark mode ' });
    assert.deepEqual(r, { ok: true, said: `reading ${basename(w.X)} for the direction of aaaaaaaaaaaa`, id: 'aaaaaaaaaaaa' });
    assert.equal(readIntakes(w.home)[0].state, 'reading');
    await d.idle();

    const first = recordOf(w, 'aaaaaaaaaaaa');
    assert.equal(first.state, 'waiting');
    assert.equal(first.direction, 'Goal: dark mode');
    assert.equal(f.calls.length, 1);
    const c = f.calls[0];
    assert.equal(c.cwd, w.X);
    assert.equal(c.role, 'lead');
    assert.equal(c.model, 'claude-sonnet-5-5');
    assert.equal(c.effort, 'high');
    assert.equal(c.seat.name, 's1');
    assert.equal(c.deadlineMs, defaults().deadlines.plan);
    assert.ok(c.prompt.startsWith(bodyOf(readFileSync(SKILL, 'utf8')) + '\n\n# Session brief\n\n## Idea\n\n'));
    for (const s of ['dark mode', `- Root: ${w.X}`, 'Do step 1 now and nothing more']) assert.ok(c.prompt.includes(s), s);
    assert.ok(!c.prompt.includes('Start command:'));

    const lines = read(ledgerFile(w.X));
    assert.equal(lines.length, 1);
    const line = fields(lines[0]);
    assert.equal(line.task, 'aaaaaaaaaaaa');
    assert.equal(line.role, 'intake');
    assert.equal(line.plan, '');

    d.begin({ repo: w.X, idea: 'second idea' });
    await d.idle();
    assert.equal(recordOf(w, 'bbbbbbbbbbbb').state, 'failed');
    assert.equal(recordOf(w, 'bbbbbbbbbbbb').reason, 'the intake session ended with error');
    inOrder(w.logs, [
      'intake aaaaaaaaaaaa in ' + w.X + ': reading',
      'intake aaaaaaaaaaaa: waiting for a yes',
      'intake bbbbbbbbbbbb: failed: the intake session ended with error',
    ]);
    assert.ok(opening(w.X, 'dark mode').includes('- Start command: '));

    // The record keeps the listed path, not the text posted (which differs in case on Windows).
    const posted = process.platform === 'win32' ? w.X.toUpperCase() : w.X;
    const id3 = okId(d.begin({ repo: posted, idea: 'third idea' }));
    await d.idle();
    assert.equal(id3, 'cccccccccccc');
    assert.equal(recordOf(w, id3).repo, w.X);
    assert.equal(recordOf(w, id3).state, 'waiting');
    assert.deepEqual(readIntakes(w.home).find((r) => r.id === 'eeeeeeeeeeee'), other);
  });
});

test('intake session: a limited seat gets a limit line and the next seat is tried; broken config, seats, a throw, an empty text and a timeout each fail with their reason', async () => {
  // Each case has its own repo and ledger, so one case does not leave a limit or a record for the next.
  await withWorld(async (w) => {
    // A broken config: no session starts.
    writeFileSync(join(w.X, 'selfwind.config.json'), '{');
    const f = fake(says('Goal: g'));
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X);
    const r = recordOf(w, id);
    assert.equal(r.state, 'failed');
    assert.equal(r.reason, `the config of ${w.X} cannot be read: config is not valid JSON`);
    assert.equal(f.calls.length, 0);
    assert.ok(w.logs.includes(`intake ${id}: failed: ${r.reason}`));
  });

  await withWorld(async (w) => {
    // Broken seats: no session starts.
    mkdirSync(join(w.home, '.selfwind'), { recursive: true });
    writeFileSync(seatFile(w.home), '{');
    const f = fake(says('Goal: g'));
    const d = makeDesk(w, f.start, { seats: undefined });
    const id = await beginAndWait(d, w.X);
    assert.equal(recordOf(w, id).reason, 'the seats cannot be read: seat file: not valid JSON');
    assert.equal(f.calls.length, 0);
  });

  await withWorld(async (w) => {
    // A limited seat, then the next one.
    const T = Date.now() + HOUR;
    const f = fake(limited(T), says('Goal: g'));
    const d = makeDesk(w, f.start, { seats: [SEAT_S1, SEAT_S2] });
    const id = await beginAndWait(d, w.X);
    const entries = read(ledgerFile(w.X));
    assert.deepEqual(entries.map((e) => e.kind), ['session', 'limit', 'session']);
    const [a, b, c] = entries.map(fields);
    assert.equal(a.outcome, 'limited');
    assert.equal(a.seat, 's1');
    assert.equal(b.seat, 's1');
    assert.equal(b.until, T);
    assert.equal(c.seat, 's2');
    assert.equal(f.calls[1].seat.name, 's2');
    const r = recordOf(w, id);
    assert.equal(r.state, 'waiting');
    assert.equal(r.direction, 'Goal: g');
  });

  await withWorld(async (w) => {
    // Every seat limited: one call, the limit line, and the wait as the reason.
    const T = Date.now() + HOUR;
    const f = fake(limited(T));
    const d = makeDesk(w, f.start, { seats: [SEAT_S1] });
    const id = okId(d.begin({ repo: w.X, idea: 'full' }));
    await d.idle();
    assert.equal(f.calls.length, 1);
    assert.equal(recordOf(w, id).reason, `every seat is at its limit until ${new Date(T).toISOString()}`);
    assert.ok(read(ledgerFile(w.X)).some((e) => e.kind === 'limit' && fields(e).until === T));
  });

  await withWorld(async (w) => {
    // A start that throws: the reason is the message, and no session line.
    const d = makeDesk(w, fake(boom).start);
    const id = await beginAndWait(d, w.X, 'thrown');
    assert.equal(recordOf(w, id).reason, 'boom');
    assert.equal(read(ledgerFile(w.X)).filter((e) => e.kind === 'session' && fields(e).task === id).length, 0);
  });

  await withWorld(async (w) => {
    // An empty text is no direction.
    const d = makeDesk(w, fake(says('  ')).start);
    const id = await beginAndWait(d, w.X, 'empty');
    assert.equal(recordOf(w, id).reason, 'the intake session gave no direction');
  });

  await withWorld(async (w) => {
    // A timeout.
    const d = makeDesk(w, fake(timedOut).start);
    const id = await beginAndWait(d, w.X, 'slow');
    assert.equal(recordOf(w, id).reason, 'the intake session ended with timeout');
    assert.ok(w.logs.includes(`intake ${id}: failed: the intake session ended with timeout`));
  });
});

test('intake yes: a yes on a waiting direction writes one goal file per goal in build order, records the plan ids and wakes the daemon once', async () => {
  await withWorld(async (w) => {
    let t = 1000;
    const f = fake(says('Goal: dark mode'), says(block(JSON.stringify(['First part', 'Second part']))));
    const d = makeDesk(w, f.start, { now: () => { t += 1000; return t; } });
    const id = await beginAndWait(d, w.X);
    const before = recordOf(w, id);
    assert.deepEqual(d.reply({ id, yes: true }), { ok: true, said: `writing the goals of ${id}`, id });
    assert.equal(recordOf(w, id).state, 'writing');
    await d.idle();

    const c = f.calls[1];
    assert.ok(c.prompt.includes('Yes to this direction.'));
    assert.ok(c.prompt.includes('Goal: dark mode'));
    assert.ok(c.prompt.includes('Do step 2 now'));
    assert.ok(!c.prompt.includes('Start command:'));

    assert.deepEqual(goalFiles(w.X), ['0001-first-part.goal.txt', '0002-second-part.goal.txt']);
    assert.equal(readFileSync(join(w.X, 'plans', '0001-first-part.goal.txt'), 'utf8'), 'First part\n');
    assert.equal(readFileSync(join(w.X, 'plans', '0002-second-part.goal.txt'), 'utf8'), 'Second part\n');
    const after = recordOf(w, id);
    assert.equal(after.state, 'started');
    assert.deepEqual(after.plans, ['0001-first-part', '0002-second-part']);
    assert.equal(after.at, before.at);
    assert.equal(w.wakes, 1);
    inOrder(w.logs, [
      `intake ${id}: writing the goals`,
      `intake ${id}: started 0001-first-part, 0002-second-part`,
    ]);
    assert.equal(read(ledgerFile(w.X)).some((e) => e.kind === 'touch'), false);
  });
});

test('intake correction: a correction reaches the second session in its prompt before any goal file is written', async () => {
  await withWorld(async (w) => {
    let seen: string[] = ['unset'];
    const second: Reply = () => {
      seen = goalFiles(w.X);
      return Promise.resolve(result(block('["Only the settings page"]')));
    };
    const f = fake(says('Goal: dark mode'), second);
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X);
    assert.deepEqual(d.reply({ id, correction: ' only the settings page ' }), { ok: true, said: `writing the goals of ${id}`, id });
    await d.idle();
    assert.deepEqual(seen, []);
    const c = f.calls[1];
    assert.ok(c.prompt.includes('A correction, which is a yes to the corrected direction:'));
    assert.ok(c.prompt.includes('only the settings page'));
    assert.equal(goalFiles(w.X).length, 1);
    assert.equal(recordOf(w, id).state, 'started');
    assert.equal(recordOf(w, id).correction, 'only the settings page');
  });
});

test('intake cancel: cancel removes a waiting, reading or started direction, and is refused while its goals are written', async () => {
  // Each case has its own repo, store and ledger.
  await withWorld(async (w) => {
    // A waiting record: nothing started.
    const f = fake(says('Goal: dark mode'));
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X);
    assert.deepEqual(d.cancel({ id }), { ok: true, said: `cancelled ${id}: nothing started`, id });
    assert.deepEqual(readIntakes(w.home), []);
    assert.equal(existsSync(join(w.X, 'plans')), false);
    assert.equal(f.calls.length, 1);
  });

  await withWorld(async (w) => {
    // A reading record: the first session still ends, and its line is kept.
    let finish!: (r: SessionResult) => void;
    const f = fake(() => new Promise<SessionResult>((res) => { finish = res; }));
    const d = makeDesk(w, f.start);
    const id = okId(d.begin({ repo: w.X, idea: 'reading' }));
    assert.deepEqual(d.cancel({ id }), { ok: true, said: `cancelled ${id}: nothing started`, id });
    finish(result('Goal: g'));
    await d.idle();
    assert.deepEqual(readIntakes(w.home), []);
    assert.equal(read(ledgerFile(w.X)).filter((e) => fields(e).task === id).length, 1);
    assert.ok(w.logs.includes(`intake ${id}: cancelled while it read`));
  });

  await withWorld(async (w) => {
    // A writing record: refused, then the goals are written as usual.
    let finish!: (r: SessionResult) => void;
    const f = fake(says('Goal: dark mode'), () => new Promise<SessionResult>((res) => { finish = res; }));
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X, 'writing');
    okId(d.reply({ id, yes: true }));
    assert.deepEqual(d.cancel({ id }), { ok: false, reason: `${id} is writing its goals; wait until they are written` });
    finish(result(block('["Alpha"]')));
    await d.idle();
    assert.equal(recordOf(w, id).state, 'started');

    // A started record: closed, and its goal files stay.
    assert.deepEqual(d.cancel({ id }), { ok: true, said: `closed ${id}`, id });
    assert.deepEqual(readIntakes(w.home), []);
    assert.ok(existsSync(join(w.X, 'plans', '0001-alpha.goal.txt')));
  });
});

test('intake refuses: a bad request, an unlisted repo, an unknown or invalid id, an unreadable store or a direction that does not wait gets its reason and starts nothing', async () => {
  const shape = 'the request names repo and idea';
  const replyShape = 'the request names id and either yes or correction';

  // begin: every case is refused and nothing is written or started.
  await withWorld(async (w) => {
    const f = fake();
    const d = makeDesk(w, f.start);
    const beginCases: Array<[unknown, string]> = [
      [null, shape],
      ['x', shape],
      [{ repo: w.X }, shape],
      [{ repo: w.X, idea: 'a', extra: 1 }, shape],
      [{ repo: 1, idea: 'a' }, shape],
      [{ repo: w.X, idea: '   ' }, 'an idea is needed'],
      [{ repo: w.X, idea: 'x'.repeat(IDEA_MAX + 1) }, 'the idea is longer than 20000 characters'],
      [{ repo: w.Y, idea: 'a' }, `not on the repo list: ${w.Y}`],
    ];
    for (const [body, reason] of beginCases) assert.equal(reasonOf(d.begin(body)), reason);
    assert.equal(existsSync(intakeFile(w.home)), false);
    assert.equal(f.calls.length, 0);
    assert.equal(w.wakes, 0);
  });

  await withWorld(async (w) => {
    // A repo list that is not JSON.
    const f = fake();
    writeFileSync(reposFile(w.home), '{');
    const d = makeDesk(w, f.start);
    assert.ok(reasonOf(d.begin({ repo: w.X, idea: 'a' })).startsWith('cannot read the repo list: '));
    assert.equal(f.calls.length, 0);
  });

  // reply and cancel against a waiting record
  await withWorld(async (w) => {
    const f = fake(says('Goal: dark mode'));
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X);
    const kept = readFileSync(intakeFile(w.home), 'utf8');
    const replyCases: Array<[unknown, string]> = [
      [{ id, yes: true, correction: 'x' }, replyShape],
      [{ id, yes: false }, replyShape],
      [{ id: '../x', yes: true }, 'invalid id: ../x'],
      [{ id: '0123456789ab', yes: true }, 'no direction 0123456789ab'],
      [{ id, correction: '   ' }, 'a correction needs a text'],
      [{ id, correction: 'x'.repeat(IDEA_MAX + 1) }, 'the correction is longer than 20000 characters'],
    ];
    for (const [body, reason] of replyCases) assert.equal(reasonOf(d.reply(body)), reason);
    const cancelCases: Array<[unknown, string]> = [
      [{}, 'the request names id'],
      [{ id, extra: 1 }, 'the request names id'],
      [{ id: '../x' }, 'invalid id: ../x'],
      [{ id: '0123456789ab' }, 'no direction 0123456789ab'],
    ];
    for (const [body, reason] of cancelCases) assert.equal(reasonOf(d.cancel(body)), reason);
    assert.equal(readFileSync(intakeFile(w.home), 'utf8'), kept);
    assert.equal(f.calls.length, 1);
    assert.equal(w.wakes, 0);
  });

  await withWorld(async (w) => {
    // reply to a reading record
    let finish!: (r: SessionResult) => void;
    const g = fake(() => new Promise<SessionResult>((res) => { finish = res; }));
    const d = makeDesk(w, g.start);
    const rid = okId(d.begin({ repo: w.X, idea: 'reading' }));
    assert.equal(reasonOf(d.reply({ id: rid, yes: true })), `${rid} is reading, not waiting for a yes`);
    assert.equal(g.calls.length, 1);
    finish(result('Goal: g'));
    await d.idle();
    assert.equal(w.wakes, 0);
  });

  await withWorld(async (w) => {
    // a store that is not a list
    const f = fake(says('Goal: dark mode'));
    const d = makeDesk(w, f.start);
    const id = await beginAndWait(d, w.X);
    writeFileSync(intakeFile(w.home), '{');
    assert.equal(reasonOf(d.reply({ id, yes: true })), 'cannot read the directions: intake.json is not a list');
    assert.equal(reasonOf(d.cancel({ id })), 'cannot read the directions: intake.json is not a list');
    assert.equal(readFileSync(intakeFile(w.home), 'utf8'), '{');
    assert.equal(f.calls.length, 1);
    assert.equal(w.wakes, 0);
  });
});

test('intake recover: directions on disk survive a new desk; a running one becomes failed or waiting with its reason, the others stay, and nothing to change is not rewritten', async () => {
  await withWorld(async (w) => {
    const base = { repo: w.X, idea: 'dark mode', correction: null, at: 10 };
    const reading: Intake = { ...base, id: 'aaaaaaaaaaaa', state: 'reading', direction: null, plans: [], reason: null };
    const writing: Intake = { ...base, id: 'bbbbbbbbbbbb', state: 'writing', direction: 'Goal: dark mode', plans: [], reason: null };
    const waiting: Intake = { ...base, id: 'cccccccccccc', state: 'waiting', direction: 'Goal: dark mode', plans: [], reason: null };
    const started: Intake = { ...base, id: 'dddddddddddd', state: 'started', direction: 'Goal: dark mode', plans: ['0001-x'], reason: null };
    writeIntakes(w.home, [reading, writing, waiting, started]);
    makeDesk(w, fake().start).recover();
    const got = readIntakes(w.home);
    assert.deepEqual(got[0], { ...reading, state: 'failed', reason: 'the daemon stopped while it read the repo: bring the idea in again' });
    assert.deepEqual(got[1], { ...writing, state: 'waiting', reason: 'the daemon stopped before the goals were written: say yes again' });
    assert.deepEqual(got[2], waiting);
    assert.deepEqual(got[3], started);

    const bare = join(w.root, 'bare');
    mkdirSync(join(bare, '.selfwind'), { recursive: true });
    const text = JSON.stringify([waiting, started]);
    writeFileSync(intakeFile(bare), text);
    makeDesk({ ...w, home: bare }, fake().start).recover();
    assert.equal(readFileSync(intakeFile(bare), 'utf8'), text);

    writeFileSync(intakeFile(bare), '{');
    const before = w.logs.length;
    makeDesk({ ...w, home: bare }, fake().start).recover();
    assert.ok(w.logs.slice(before).includes('intake: cannot read the directions: intake.json is not a list'));
    assert.equal(readFileSync(intakeFile(bare), 'utf8'), '{');
  });
});

test('intake goals: only one fenced json list of 1 to 10 one-line goals is taken; any other reply leaves the direction waiting with its reason', async () => {
  // parseGoals on its own
  assert.deepEqual(parseGoals('just words'), { error: 'no json block' });
  assert.deepEqual(parseGoals(block('{')), { error: 'the json block does not parse' });
  assert.deepEqual(parseGoals(block('[]')), { error: 'the goals must be a list of 1 to 10 texts' });
  assert.deepEqual(parseGoals(block(JSON.stringify(Array(11).fill('x')))), { error: 'the goals must be a list of 1 to 10 texts' });
  assert.deepEqual(parseGoals(block('["a", " "]')), { error: 'goal 2 is empty' });
  assert.deepEqual(parseGoals(block('["a\\nb"]')), { error: 'goal 1 holds a line break' });
  assert.deepEqual(parseGoals('before\n```json\n[" a ", "b"]\n```\nafter'), { goals: ['a', 'b'] });

  // The second session's reply is checked before anything is written.
  const cases: Array<[Reply, string]> = [
    [says(block('["a\\nb"]')), 'the goals did not come back: goal 1 holds a line break'],
    [failed, 'the goals did not come back: the session ended with error'],
    [boom, 'the goals did not come back: boom'],
  ];
  for (const [reply, reason] of cases) {
    await withWorld(async (w) => {
      const f = fake(says('Goal: dark mode'), reply);
      const d = makeDesk(w, f.start);
      const id = await beginAndWait(d, w.X);
      okId(d.reply({ id, yes: true }));
      await d.idle();
      const r = recordOf(w, id);
      assert.equal(r.state, 'waiting');
      assert.equal(r.direction, 'Goal: dark mode');
      assert.equal(r.reason, reason);
      assert.deepEqual(goalFiles(w.X), []);
      assert.equal(w.wakes, 0);
      assert.ok(w.logs.includes(`intake ${id}: ${reason}`));
    });
  }
});
