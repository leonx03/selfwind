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

test('runs in order: every step runs in its order, an asked value reaches the commands of the later run steps, and no line says it, not even the line of an open step', () => {
  const action = act([
    { kind: 'ask', name: 'otp', prompt: 'the one-time code' },
    { kind: 'open', url: 'https://example.com/login?code={otp}', fill: [{ field: 'Code', value: '{otp}' }] },
    { kind: 'run', command: ['tool', 'login', '--code', '{otp}'] },
    { kind: 'run', command: ['tool', 'done'] },
  ]);
  const { io, said, ran } = playIo(['  zq-probe-7  ', '']);
  const outcome = runAction(action, io);

  assert.deepEqual(outcome, { ok: true, failedAt: null });
  assert.deepEqual(ran, [['tool', 'login', '--code', 'zq-probe-7'], ['tool', 'done']]);
  assert.ok(said.includes(stepLines(action)[0]));
  assert.ok(said.includes(stepLines(action)[1]));
  assert.ok(said.includes('press Enter when it is done'));
  assert.ok(said.some((l) => l.includes('{otp}')), 'the open step shows the name as written');
  assert.ok(said.every((l) => !l.includes('zq-probe-7')), said.join('\n'));
  assert.equal(said.at(-1), 'done demo');
});

test('stops at: a command that fails, an ask without a value and an open without Enter end the action at their step', () => {
  const runs = act([
    { kind: 'run', command: ['tool', 'a'] },
    { kind: 'run', command: ['tool', 'b'] },
    { kind: 'run', command: ['tool', 'c'] },
  ]);
  const failing = playIo([], (argv) => (argv[1] === 'b' ? 3 : 0));
  assert.deepEqual(runAction(runs, failing.io), { ok: false, failedAt: 2 });
  assert.deepEqual(failing.ran, [['tool', 'a'], ['tool', 'b']]);
  assert.ok(failing.said.includes('step 2 failed: exit code 3'));

  const missing = playIo([], () => null);
  assert.deepEqual(runAction(act([{ kind: 'run', command: ['tool'] }]), missing.io), { ok: false, failedAt: 1 });
  assert.ok(missing.said.includes('step 1 failed: the command did not start'));

  const blank = act([{ kind: 'ask', name: 'otp', prompt: 'code' }]);
  for (const answer of [null, '   ']) {
    const { io, said } = playIo([answer]);
    assert.deepEqual(runAction(blank, io), { ok: false, failedAt: 1 });
    assert.ok(said.includes('step 1 failed: no value'));
  }

  const open = act([{ kind: 'open', url: 'https://example.com', fill: [] }]);
  const closed = playIo([null]);
  assert.deepEqual(runAction(open, closed.io), { ok: false, failedAt: 1 });
  assert.ok(closed.said.includes('step 1 failed: the input ended'));
});

test('destructive step: a step marked destructive runs only after y', () => {
  const action = act([{ kind: 'run', command: ['tool', 'wipe'], destructive: true }]);
  for (const answer of ['y', ' Y ']) {
    const { io, ran, said } = playIo([answer]);
    assert.deepEqual(runAction(action, io), { ok: true, failedAt: null });
    assert.deepEqual(ran, [['tool', 'wipe']]);
    assert.ok(said.includes('step 1 is marked destructive. Go on? y/N'));
  }
  for (const answer of ['n', '', 'yes', null]) {
    const { io, ran, said } = playIo([answer]);
    assert.deepEqual(runAction(action, io), { ok: false, failedAt: 1 });
    assert.deepEqual(ran, []);
    assert.ok(said.includes('step 1 failed: not confirmed'));
  }
});

test('logs out: after a failed step the logout runs at once, a logout that fails is said and changes no result, and after the last step it runs once', () => {
  const action = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'more'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);

  const failing = playIo([], (argv) => (argv[1] === 'fail' ? 1 : 0));
  assert.deepEqual(runAction(action, failing.io), { ok: false, failedAt: 2 });
  assert.deepEqual(failing.ran, [['tool', 'login'], ['tool', 'fail'], ['tool', 'logout']]);
  assert.ok(failing.said.includes('logging out'));

  const badLogout = playIo([], (argv) => (argv[1] === 'fail' || argv[1] === 'logout' ? 1 : 0));
  assert.deepEqual(runAction(action, badLogout.io), { ok: false, failedAt: 2 });
  assert.ok(badLogout.said.includes('the logout failed'));

  const clean = playIo([]);
  assert.deepEqual(runAction(action, clean.io), { ok: true, failedAt: null });
  assert.equal(clean.ran.length, 4);
  assert.deepEqual(clean.ran.at(-1), ['tool', 'logout']);
  assert.ok(!clean.said.includes('logging out'));

  const ownLogout = playIo([], (argv) => (argv[1] === 'logout' ? 1 : 0));
  assert.deepEqual(runAction(action, ownLogout.io), { ok: false, failedAt: 4 });
  assert.deepEqual(ownLogout.ran, [['tool', 'login'], ['tool', 'fail'], ['tool', 'more'], ['tool', 'logout']]);
  assert.ok(ownLogout.said.includes('step 4 failed: exit code 1'));
  assert.ok(!ownLogout.said.includes('logging out'), 'a failed logout is not logged out of again');

  const noLogin = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const loginFails = playIo([], () => 1);
  assert.deepEqual(runAction(noLogin, loginFails.io), { ok: false, failedAt: 1 });
  assert.deepEqual(loginFails.ran, [['tool', 'login']]);

  const bare = act([
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const noLoginRun = playIo([], (argv) => (argv[1] === 'fail' ? 1 : 0));
  assert.deepEqual(runAction(bare, noLoginRun.io), { ok: false, failedAt: 1 });
  assert.deepEqual(noLoginRun.ran, [['tool', 'fail']]);
});

test('goes on at: a rerun skips the steps before the failed one, logs in again and asks again for a value it needs, and a step number out of range counts as 1', () => {
  const action = act([
    { kind: 'run', command: ['tool', 'build'] },
    { kind: 'ask', name: 'otp', prompt: 'code' },
    { kind: 'open', url: 'https://example.com', fill: [{ field: 'Code', value: '{otp}' }] },
    { kind: 'run', command: ['tool', 'login', '{otp}'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
    { kind: 'run', command: ['tool', 'logout'], logout: true },
  ]);
  const rerun = playIo(['zq-probe-8'], () => 0);
  assert.deepEqual(runAction(action, rerun.io, 5), { ok: true, failedAt: null });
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
  assert.deepEqual(runAction(unneeded, skipAsk.io, 3), { ok: true, failedAt: null });
  assert.equal(skipAsk.asks(), 0);
  assert.deepEqual(skipAsk.ran, [['tool', 'fail']]);

  // An open step before k holds the name, but an open step never asks again: only a run step does.
  const openOnly = act([
    { kind: 'ask', name: 'code', prompt: 'code' },
    { kind: 'open', url: 'https://example.com/{code}', fill: [] },
    { kind: 'run', command: ['tool', 'fail'] },
  ]);
  const openSkip = playIo(['zq-probe-10']);
  assert.deepEqual(runAction(openOnly, openSkip.io, 3), { ok: true, failedAt: null });
  assert.equal(openSkip.asks(), 0);
  assert.deepEqual(openSkip.ran, [['tool', 'fail']]);

  const again = act([
    { kind: 'run', command: ['tool', 'login'], login: true },
    { kind: 'run', command: ['tool', 'fail'] },
  ]);
  const loginFails = playIo([], (argv) => (argv[1] === 'login' ? 1 : 0));
  assert.deepEqual(runAction(again, loginFails.io, 2), { ok: false, failedAt: 2 });
  assert.deepEqual(loginFails.ran, [['tool', 'login']]);
  assert.ok(loginFails.said.includes('step 1 failed: exit code 1'));

  const two = act([
    { kind: 'run', command: ['tool', 'one'] },
    { kind: 'run', command: ['tool', 'two'] },
  ]);
  for (const startAt of [0, 3]) {
    const every = playIo([]);
    assert.deepEqual(runAction(two, every.io, startAt), { ok: true, failedAt: null });
    assert.deepEqual(every.ran, [['tool', 'one'], ['tool', 'two']]);
    assert.ok(!every.said.some((l) => l.startsWith('going on at step')));
  }
});
