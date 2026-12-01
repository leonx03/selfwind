import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAction } from '../src/act.ts';
import type { Io } from '../src/act.ts';
import { stepLines } from '../src/actions.ts';
import type { Action, Step } from '../src/actions.ts';

// A stand-in for the human and the machine: answers come from a list, exit codes from a function.
function playIo(answers: (string | null)[], exit: (argv: string[]) => number | null = () => 0) {
  const said: string[] = [];
  const ran: string[][] = [];
  const left = [...answers];
  let asks = 0;
  const io: Io = {
    say: (line) => { said.push(line); },
    ask: () => {
      asks++;
      return left.length > 0 ? (left.shift() ?? null) : null;
    },
    run: (command) => {
      ran.push(command);
      return exit(command);
    },
  };
  return { io, said, ran, asks: () => asks };
}

const act = (steps: Step[], id = 'demo'): Action => ({ id, what: 'Do it', why: 'a person must', steps });

test('runs in order: every step runs in its order, an asked value reaches the commands of the later run steps, and no line says it, not even the line of an open step', async () => {
  const action = act([
    { kind: 'ask', name: 'otp', prompt: 'the one-time code' },
    { kind: 'open', url: 'https://example.com/login?code={otp}', fill: [{ field: 'Code', value: '{otp}' }] },
    { kind: 'run', command: ['tool', 'login', '--code', '{otp}'] },
    { kind: 'run', command: ['tool', 'done'] },
  ]);
  const { io, said, ran } = playIo(['  zq-probe-7  ', '']);
  const outcome = await runAction(action, io);

  assert.deepEqual(outcome, { ok: true, failedAt: null });
  assert.deepEqual(ran, [['tool', 'login', '--code', 'zq-probe-7'], ['tool', 'done']]);
  assert.ok(said.includes(stepLines(action)[0]));
  assert.ok(said.includes(stepLines(action)[1]));
  assert.ok(said.includes('press Enter when it is done'));
  assert.ok(said.some((l) => l.includes('{otp}')), 'the open step shows the name as written');
  assert.ok(said.every((l) => !l.includes('zq-probe-7')), said.join('\n'));
  assert.equal(said.at(-1), 'done demo');
});

test('stops at: a command that fails, an ask without a value and an open without Enter end the action at their step', async () => {
  const runs = act([
    { kind: 'run', command: ['tool', 'a'] },
    { kind: 'run', command: ['tool', 'b'] },
    { kind: 'run', command: ['tool', 'c'] },
  ]);
  const failing = playIo([], (argv) => (argv[1] === 'b' ? 3 : 0));
  assert.deepEqual(await runAction(runs, failing.io), { ok: false, failedAt: 2 });
  assert.deepEqual(failing.ran, [['tool', 'a'], ['tool', 'b']]);
  assert.ok(failing.said.includes('step 2 failed: exit code 3'));

  const missing = playIo([], () => null);
  assert.deepEqual(await runAction(act([{ kind: 'run', command: ['tool'] }]), missing.io), { ok: false, failedAt: 1 });
  assert.ok(missing.said.includes('step 1 failed: the command did not start'));

  const blank = act([{ kind: 'ask', name: 'otp', prompt: 'code' }]);
  for (const answer of [null, '   ']) {
    const { io, said } = playIo([answer]);
    assert.deepEqual(await runAction(blank, io), { ok: false, failedAt: 1 });
    assert.ok(said.includes('step 1 failed: no value'));
  }

  const open = act([{ kind: 'open', url: 'https://example.com', fill: [] }]);
  const closed = playIo([null]);
  assert.deepEqual(await runAction(open, closed.io), { ok: false, failedAt: 1 });
  assert.ok(closed.said.includes('step 1 failed: the input ended'));
});

test('destructive step: a step marked destructive runs only after y', async () => {
  const action = act([{ kind: 'run', command: ['tool', 'wipe'], destructive: true }]);
  for (const answer of ['y', ' Y ']) {
    const { io, ran, said } = playIo([answer]);
    assert.deepEqual(await runAction(action, io), { ok: true, failedAt: null });
    assert.deepEqual(ran, [['tool', 'wipe']]);
    assert.ok(said.includes('step 1 is marked destructive. Go on? y/N'));
  }
  for (const answer of ['n', '', 'yes', null]) {
    const { io, ran, said } = playIo([answer]);
    assert.deepEqual(await runAction(action, io), { ok: false, failedAt: 1 });
    assert.deepEqual(ran, []);
    assert.ok(said.includes('step 1 failed: not confirmed'));
  }
});

test('logs out: after a failed step the logout runs at once, a logout that fails is said and changes no result, and after the last step it runs once', async () => {
  const action = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'more'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);

  const failing = playIo([], (argv) => (argv[1] === 'fail' ? 1 : 0));
  assert.deepEqual(await runAction(action, failing.io), { ok: false, failedAt: 2 });
  assert.deepEqual(failing.ran, [['tool', 'login'], ['tool', 'fail'], ['tool', 'logout']]);
  assert.ok(failing.said.includes('logging out'));

  const badLogout = playIo([], (argv) => (argv[1] === 'fail' || argv[1] === 'logout' ? 1 : 0));
  assert.deepEqual(await runAction(action, badLogout.io), { ok: false, failedAt: 2 });
  assert.ok(badLogout.said.includes('the logout failed'));

  const clean = playIo([]);
  assert.deepEqual(await runAction(action, clean.io), { ok: true, failedAt: null });
  assert.equal(clean.ran.length, 4);
  assert.deepEqual(clean.ran.at(-1), ['tool', 'logout']);
  assert.ok(!clean.said.includes('logging out'));

  const ownLogout = playIo([], (argv) => (argv[1] === 'logout' ? 1 : 0));
  assert.deepEqual(await runAction(action, ownLogout.io), { ok: false, failedAt: 4 });
  assert.deepEqual(ownLogout.ran, [['tool', 'login'], ['tool', 'fail'], ['tool', 'more'], ['tool', 'logout']]);
  assert.ok(ownLogout.said.includes('step 4 failed: exit code 1'));
  assert.ok(!ownLogout.said.includes('logging out'), 'a failed logout is not logged out of again');

  const noLogin = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const loginFails = playIo([], () => 1);
  assert.deepEqual(await runAction(noLogin, loginFails.io), { ok: false, failedAt: 1 });
  assert.deepEqual(loginFails.ran, [['tool', 'login']]);

  const bare = act([
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const noLoginRun = playIo([], (argv) => (argv[1] === 'fail' ? 1 : 0));
  assert.deepEqual(await runAction(bare, noLoginRun.io), { ok: false, failedAt: 1 });
  assert.deepEqual(noLoginRun.ran, [['tool', 'fail']]);
});

test('goes on at: a rerun skips the steps before the failed one, logs in again and asks again for a value it needs, and a step number out of range counts as 1', async () => {
  const action = act([
    { kind: 'run', command: ['tool', 'build'] },
    { kind: 'ask', name: 'otp', prompt: 'code' },
    { kind: 'open', url: 'https://example.com', fill: [{ field: 'Code', value: '{otp}' }] },
    { kind: 'run', command: ['tool', 'login', '{otp}'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const rerun = playIo(['zq-probe-8'], () => 0);
  assert.deepEqual(await runAction(action, rerun.io, 5), { ok: true, failedAt: null });
  assert.equal(rerun.said[0], 'going on at step 5');
  assert.deepEqual(rerun.ran, [['tool', 'login', 'zq-probe-8'], ['tool', 'fail'], ['tool', 'logout']]);
  assert.equal(rerun.asks(), 1);
  assert.ok(!rerun.said.includes(stepLines(action)[0]), 'the step before k is skipped');
  assert.ok(!rerun.said.includes(stepLines(action)[2]), 'the open step before k is skipped');

  const unneeded = act([
    { kind: 'ask', name: 'pin', prompt: 'pin' },
    { kind: 'run', command: ['tool', 'use', '{pin}'] },
    { kind: 'run', command: ['tool', 'fail'] },
  ]);
  const skipAsk = playIo(['zq-probe-9']);
  assert.deepEqual(await runAction(unneeded, skipAsk.io, 3), { ok: true, failedAt: null });
  assert.equal(skipAsk.asks(), 0);
  assert.deepEqual(skipAsk.ran, [['tool', 'fail']]);

  // An open step before k holds the name, but an open step never asks again: only a run step does.
  const openOnly = act([
    { kind: 'ask', name: 'code', prompt: 'code' },
    { kind: 'open', url: 'https://example.com/{code}', fill: [] },
    { kind: 'run', command: ['tool', 'fail'] },
  ]);
  const openSkip = playIo(['zq-probe-10']);
  assert.deepEqual(await runAction(openOnly, openSkip.io, 3), { ok: true, failedAt: null });
  assert.equal(openSkip.asks(), 0);
  assert.deepEqual(openSkip.ran, [['tool', 'fail']]);

  const again = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
  ]);
  const loginFails = playIo([], (argv) => (argv[1] === 'login' ? 1 : 0));
  assert.deepEqual(await runAction(again, loginFails.io, 2), { ok: false, failedAt: 2 });
  assert.deepEqual(loginFails.ran, [['tool', 'login']]);
  assert.ok(loginFails.said.includes('step 1 failed: exit code 1'));

  const two = act([
    { kind: 'run', command: ['tool', 'one'] },
    { kind: 'run', command: ['tool', 'two'] },
  ]);
  for (const startAt of [0, 3]) {
    const every = playIo([]);
    assert.deepEqual(await runAction(two, every.io, startAt), { ok: true, failedAt: null });
    assert.deepEqual(every.ran, [['tool', 'one'], ['tool', 'two']]);
    assert.ok(!every.said.some((l) => l.startsWith('going on at step')));
  }
});

test('waits for run: a command whose result is a promise ends before the next step starts, and its exit code counts', async () => {
  const action = act([
    { kind: 'run', command: ['tool', 'one'] },
    { kind: 'run', command: ['tool', 'two'] },
    { kind: 'run', command: ['tool', 'three'] },
  ]);
  const events: string[] = [];
  const io: Io = {
    say: (line) => { events.push(`say ${line}`); },
    ask: () => null,
    run: (command) => new Promise((resolve) => {
      events.push(`start ${command[1]}`);
      setTimeout(() => {
        events.push(`end ${command[1]}`);
        resolve(command[1] === 'two' ? 3 : 0);
      }, 5);
    }),
  };
  assert.deepEqual(await runAction(action, io), { ok: false, failedAt: 2 });
  assert.deepEqual(events.filter((e) => e.startsWith('start') || e.startsWith('end')), ['start one', 'end one', 'start two', 'end two']);
  assert.ok(events.includes('say step 2 failed: exit code 3'));

  const missing = act([{ kind: 'run', command: ['tool', 'gone'] }]);
  const none: Io = { say: () => {}, ask: () => null, run: () => Promise.resolve(null) };
  const said: string[] = [];
  none.say = (line) => { said.push(line); };
  assert.deepEqual(await runAction(missing, none), { ok: false, failedAt: 1 });
  assert.ok(said.includes('step 1 failed: the command did not start'));

  const login = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  for (const [exit, logged] of [[1, true], [0, false]] as const) {
    const log: string[] = [];
    const lio: Io = {
      say: (line) => { log.push(line); },
      ask: () => null,
      run: (command) => new Promise((resolve) => {
        setTimeout(() => {
          const code = command[1] === 'logout' ? exit : command[1] === 'fail' ? 1 : 0;
          log.push(`end ${command[1]}`);
          resolve(code);
        }, 5);
      }),
    };
    const outcome = await runAction(login, lio);
    assert.deepEqual(outcome, { ok: false, failedAt: 2 });
    assert.ok(log.includes('end logout'), 'the promise of runAction settles after the logout ended');
    assert.equal(log.includes('the logout failed'), logged);
  }
});

test('failed hook: a run step that fails hands its number, its exit code and the asked values to the Io before the logout, and no other failure does', async () => {
  const action = act([
    { kind: 'ask', name: 'otp', prompt: 'code' },
    { kind: 'run', command: ['tool', 'login', '--code', '{otp}'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const events: string[] = [];
  const reports: unknown[] = [];
  const make = (codes: (argv: string[]) => number | null, answers: (string | null)[]): Io => {
    const left = [...answers];
    return {
      say: (line) => { events.push(`say ${line}`); },
      ask: () => (left.length > 0 ? (left.shift() ?? null) : null),
      run: (command) => {
        events.push(`run ${command.join(' ')}`);
        return codes(command);
      },
      failed: (f) => {
        reports.push(f);
        events.push('failed');
      },
    };
  };

  const io = make((argv) => (argv[1] === 'fail' ? 7 : 0), ['  zq-probe-11 ']);
  assert.deepEqual(await runAction(action, io), { ok: false, failedAt: 3 });
  assert.deepEqual(reports, [{ step: 3, code: 7, asked: [['otp', 'zq-probe-11']] }]);
  const at = (prefix: string) => events.findIndex((e) => e.startsWith(prefix));
  assert.ok(at('run tool fail') < at('failed'));
  assert.ok(at('failed') < at('say step 3 failed: exit code 7'));
  assert.ok(at('say step 3 failed: exit code 7') < at('say logging out'));
  assert.ok(at('say logging out') < at('run tool logout'));

  events.length = 0;
  reports.length = 0;
  const badLogout = make((argv) => (argv[1] === 'fail' || argv[1] === 'logout' ? 1 : 0), ['zq-probe-11']);
  assert.deepEqual(await runAction(action, badLogout), { ok: false, failedAt: 3 });
  assert.equal(reports.length, 1);

  reports.length = 0;
  const nullio = make((argv) => (argv[1] === 'fail' ? null : 0), ['zq-probe-11']);
  assert.deepEqual(await runAction(action, nullio), { ok: false, failedAt: 3 });
  assert.deepEqual(reports, [{ step: 3, code: null, asked: [['otp', 'zq-probe-11']] }]);

  // A rerun from step 4 whose login (step 2) fails: the report carries the login's own number.
  reports.length = 0;
  const rerun = make((argv) => (argv[1] === 'login' ? 1 : 0), ['zq-probe-12']);
  assert.deepEqual(await runAction(action, rerun, 4), { ok: false, failedAt: 4 });
  assert.deepEqual(reports, [{ step: 2, code: 1, asked: [['otp', 'zq-probe-12']] }]);

  // Failures that are not a run step's command exit code are never reported.
  const quiet = (answers: (string | null)[], codes: (argv: string[]) => number | null = () => 0) => {
    reports.length = 0;
    return make(codes, answers);
  };
  const asks = act([{ kind: 'ask', name: 'otp', prompt: 'code' }, { kind: 'run', command: ['tool', 'x'] }]);
  assert.deepEqual(await runAction(asks, quiet([null])), { ok: false, failedAt: 1 });
  assert.equal(reports.length, 0, 'an ask without a value');

  const opens = act([{ kind: 'open', url: 'https://example.com', fill: [] }]);
  assert.deepEqual(await runAction(opens, quiet([null])), { ok: false, failedAt: 1 });
  assert.equal(reports.length, 0, 'an open step whose input ended');

  const wipe = act([{ kind: 'run', command: ['tool', 'wipe'], destructive: true }]);
  assert.deepEqual(await runAction(wipe, quiet(['n'])), { ok: false, failedAt: 1 });
  assert.equal(reports.length, 0, 'a destructive step not confirmed');

  const fine = act([{ kind: 'run', command: ['tool', 'ok'] }]);
  assert.deepEqual(await runAction(fine, quiet([])), { ok: true, failedAt: null });
  assert.equal(reports.length, 0, 'an action that succeeds');
});
