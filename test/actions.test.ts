import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SCRIPT_IT, actionQuestion, actionsFile, checkActions, loadActions, planActions, readActions, stepLines, writeAction,
} from '../src/actions.ts';
import type { Action, Step } from '../src/actions.ts';

const FENCE = '```';
const NODE = ['node', '-e', 'process.exit(0)'];

const deploy: Action = {
  id: 'deploy',
  what: 'Publish the site',
  why: 'the account is owned by a person',
  steps: [
    { kind: 'ask', name: 'otp', prompt: 'the one-time code' },
    { kind: 'open', url: 'https://example.com/login', fill: [{ field: 'Code', value: '{otp}' }] },
    { kind: 'run', command: NODE, destructive: true },
    { kind: 'run', command: [...NODE, '{otp}'], login: true },
    { kind: 'run', command: NODE, logout: true },
  ],
};

const block = (list: unknown) => `${FENCE}actions\n${JSON.stringify(list, null, 2)}\n${FENCE}`;

const act = (steps: Step[], id = 'x'): Action => ({ id, what: 'a', why: 'b', steps });

test('actions check: a list of actions with the three kinds of step passes, and each broken shape gets one line that starts with its action and names its step', () => {
  assert.deepEqual(checkActions([deploy]), []);
  assert.deepEqual(checkActions({}), ['the actions are not a list']);
  assert.deepEqual(checkActions('deploy'), ['the actions are not a list']);

  const lines = checkActions([
    { id: 'bad-kind', what: 'a', why: 'b', steps: [{ kind: 'wait' }] },
    { id: 'Bad Id', what: 'a', why: 'b', steps: [{ kind: 'run', command: NODE }] },
    { id: 'two-steps', what: 'a', why: 'b', steps: [{ kind: 'run', command: NODE }, { kind: 'open', url: 'ftp://x', fill: [] }] },
  ]);
  assert.equal(lines.length, 3, lines.join('\n'));
  assert.ok(lines[0].startsWith('bad-kind: step 1 '), lines[0]);
  assert.ok(lines[1].startsWith('action 2: '), lines[1]);
  assert.ok(lines[2].startsWith('two-steps: step 2 '), lines[2]);

  // The action: its exact fields, its id once, its text and its steps.
  const steps = [{ kind: 'run', command: NODE }];
  assert.ok(checkActions([{ id: 'x', what: 'a', steps }]).includes('x: missing field why'));
  assert.deepEqual(checkActions([{ id: 'x', what: 'a', why: 'b', steps, extra: 1 }]), ['x: unknown field extra']);
  assert.deepEqual(checkActions([{ id: 'x', what: 'a\nb', why: 'b', steps }]), ['x: what holds no text']);
  assert.deepEqual(checkActions([{ id: 'x', what: 'a', why: ' ', steps }]), ['x: why holds no text']);
  assert.deepEqual(checkActions([{ id: 'x', what: 'a', why: 'b', steps: [] }]), ['x: steps is not a list of at least one step']);
  assert.deepEqual(checkActions([{ id: 'x', what: 'a', why: 'b', steps: 'run' }]), ['x: steps is not a list of at least one step']);
  assert.deepEqual(checkActions([{ id: 'x', what: 'a', why: 'b', steps }, { id: 'x', what: 'a', why: 'b', steps }]), [
    'x: the id stands twice in the list',
  ]);
  assert.deepEqual(checkActions(['text']), ['action 1: the action is not an object']);

  // The step: its kind, and the exact fields and text of each kind.
  const one = (step: unknown) => checkActions([act([step as Step])]);
  assert.deepEqual(one({ kind: 'wait' }), ['x: step 1 has kind "wait", not run, open or ask']);
  assert.deepEqual(one({ command: NODE }), ['x: step 1 has kind none, not run, open or ask']);
  assert.deepEqual(one('run'), ['x: step 1 is not an object']);
  assert.deepEqual(one({ kind: 'run', command: [] }), ['x: step 1 command is not a list of at least one non-empty text']);
  assert.deepEqual(one({ kind: 'run', command: [''] }), ['x: step 1 command is not a list of at least one non-empty text']);
  assert.deepEqual(one({ kind: 'run', command: NODE, destructive: 'yes' }), ['x: step 1 destructive is not true']);
  assert.deepEqual(one({ kind: 'run', command: NODE, cwd: '/' }), ['x: step 1 unknown field cwd']);
  assert.ok(one({ kind: 'run' }).includes('x: step 1 missing field command'));
  assert.deepEqual(one({ kind: 'open', url: 'ftp://x', fill: [] }), ['x: step 1 url is not a web address']);
  assert.deepEqual(one({ kind: 'open', url: 'https://x.test', fill: 'Code' }), ['x: step 1 fill is not a list']);
  assert.deepEqual(one({ kind: 'open', url: 'https://x.test', fill: [{ field: 'Code', value: 'x', extra: 1 }] }), [
    'x: step 1 fill 1 unknown field extra',
  ]);
  assert.deepEqual(one({ kind: 'open', url: 'https://x.test', fill: [{ field: ' ', value: 'x' }] }), [
    'x: step 1 fill 1 holds no text',
  ]);
  assert.deepEqual(one({ kind: 'ask', name: 'Otp', prompt: 'code' }), ['x: step 1 name is not a name']);
  assert.deepEqual(one({ kind: 'ask', name: 'otp', prompt: '' }), ['x: step 1 prompt holds no text']);
  assert.ok(one({ kind: 'ask', name: 'otp' }).includes('x: step 1 missing field prompt'));
  assert.deepEqual(one({ kind: 'ask', name: 'otp', prompt: 'code', fill: [] }), ['x: step 1 unknown field fill']);
});

test('asked values: a value in braces needs an earlier ask step with that name, and a name is asked once', () => {
  const login = { kind: 'run' as const, command: NODE };
  const ask = { kind: 'ask' as const, name: 'otp', prompt: 'code' };
  const missing = 'x: step 1 uses {otp}, and no earlier step asks for it';

  assert.deepEqual(checkActions([act([{ kind: 'run', command: ['node', '{otp}'] }])]), [missing]);
  assert.deepEqual(checkActions([act([{ kind: 'run', command: ['node', '{otp}'] }, ask])]), [
    'x: step 1 uses {otp}, and no earlier step asks for it',
  ]);
  assert.deepEqual(checkActions([act([ask, login])]), []);

  // A name in the url of an open step and in the value of its fill needs the same ask.
  assert.deepEqual(checkActions([act([{ kind: 'open', url: 'https://example.com/{otp}', fill: [] }])]), [missing]);
  assert.deepEqual(checkActions([act([{ kind: 'open', url: 'https://example.com', fill: [{ field: 'Code', value: '{otp}' }] }])]), [missing]);
  assert.deepEqual(checkActions([act([
    ask,
    { kind: 'open', url: 'https://example.com/{otp}', fill: [{ field: 'Code', value: '{otp}' }] },
  ])]), []);

  // A name is asked once.
  assert.deepEqual(checkActions([act([ask, { ...ask, prompt: 'again' }])]), ['x: step 2 asks for {otp} a second time']);

  // Braces around something that is no name stay text.
  assert.deepEqual(checkActions([act([{ kind: 'run', command: ['node', '{Otp}'] }])]), []);
});

test('login rule: an action that logs in ends with its logout, and a logout stands last, alone and after a login', () => {
  const plain = { kind: 'run' as const, command: NODE };
  const logIn = { kind: 'run' as const, command: NODE, login: true as const };
  const logOut = { kind: 'run' as const, command: NODE, logout: true as const };

  assert.deepEqual(checkActions([act([plain])]), []);
  assert.deepEqual(checkActions([act([plain, logOut])]), ['x: step 2 is marked logout but no earlier step logs in']);

  assert.deepEqual(checkActions([act([logIn])]), [
    'x: the last step must be marked logout, since step 1 logs in',
  ]);
  const notLast = checkActions([act([logIn, logOut, plain])]);
  assert.equal(notLast.length, 2, notLast.join('\n'));
  assert.ok(notLast.includes('x: step 2 is marked logout but is not the last step'));
  assert.deepEqual(checkActions([act([logIn, logOut])]), []);
  assert.deepEqual(checkActions([act([logOut])]), [
    'x: step 1 is marked logout but no earlier step logs in',
  ]);
  assert.deepEqual(checkActions([act([logIn, { ...logOut, destructive: true as const }])]), [
    'x: step 2 is marked logout and carries another mark',
  ]);
  assert.deepEqual(checkActions([act([logIn, { ...logOut, login: true as const }])]), [
    'x: step 2 is marked logout and carries another mark',
  ]);
  assert.deepEqual(checkActions([act([
    { kind: 'ask', name: 'otp', prompt: 'code' },
    logIn,
    { kind: 'run', command: ['node', '{otp}'], logout: true },
  ])]), ['x: step 3 is marked logout and uses {otp}']);
});

test('actions file: plans/<id>.actions.json is read, refused when broken, and written one action at a time', () => {
  assert.equal(actionsFile('p1'), 'plans/p1.actions.json');
  assert.throws(() => actionsFile('../x'), /^Error: invalid plan id: \.\.\/x$/);
  assert.deepEqual(loadActions('nope'), { actions: [], errors: ['the actions file is not JSON'] });

  const root = mkdtempSync(join(tmpdir(), 'actions-file-'));
  try {
    assert.deepEqual(readActions(root, 'p1'), []);
    writeAction(root, 'p1', deploy);
    writeAction(root, 'p1', { ...deploy, id: 'second', what: 'Log in again' });
    assert.deepEqual(readActions(root, 'p1').map((a) => a.id), ['deploy', 'second']);

    writeAction(root, 'p1', { ...deploy, what: 'Publish it' });
    const list = readActions(root, 'p1');
    assert.equal(list.length, 2);
    assert.equal(list[0].what, 'Publish it');
    const text = readFileSync(join(root, actionsFile('p1')), 'utf8');
    assert.equal(text, `${JSON.stringify(list, null, 2)}\n`);
    assert.deepEqual(readdirTmp(root), []);

    // A broken action is refused and nothing is written.
    assert.throws(() => writeAction(root, 'p4', { ...deploy, what: 'a\nb' }), /^Error: cannot write plans\/p4\.actions\.json: deploy: what holds no text$/);
    assert.equal(existsSync(join(root, actionsFile('p4'))), false);

    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, actionsFile('p2')), '[{"id":"BAD"}]');
    assert.throws(() => readActions(root, 'p2'), /^Error: cannot read plans\/p2\.actions\.json: /);
    assert.throws(() => writeAction(root, 'p2', deploy), /^Error: cannot read plans\/p2\.actions\.json: /);
    assert.equal(readFileSync(join(root, actionsFile('p2')), 'utf8'), '[{"id":"BAD"}]');
    assert.equal(existsSync(join(root, actionsFile('p3'))), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Names of the temporary files left in plans/ of a root.
function readdirTmp(root: string): string[] {
  const dir = join(root, 'plans');
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.tmp')) : [];
}

test('step lines: each step is one numbered line, with its marks and never a value', () => {
  const act1: Action = {
    id: 'deploy',
    what: 'Publish the site',
    why: 'the account is owned by a person',
    steps: [
      { kind: 'ask', name: 'otp', prompt: 'the one-time code' },
      { kind: 'open', url: 'https://example.com/login', fill: [{ field: 'Code', value: '{otp}' }] },
      { kind: 'run', command: NODE, destructive: true },
      { kind: 'run', command: [...NODE, '{otp}'], login: true },
      { kind: 'run', command: NODE, logout: true },
    ],
  };
  assert.deepEqual(stepLines(act1), [
    '1. ask: the one-time code (used later as {otp})',
    '2. open: https://example.com/login and fill in: Code = {otp}',
    '3. run: node -e process.exit(0) (destructive: asks y/N first)',
    '4. run: node -e process.exit(0) {otp} (logs in)',
    '5. run: node -e process.exit(0) (logs out)',
  ]);

  // An open step without fill has no fill part; several fill records are joined by "; ".
  assert.deepEqual(stepLines(act([
    { kind: 'open', url: 'https://example.com', fill: [] },
    { kind: 'open', url: 'https://example.com/form', fill: [{ field: 'Name', value: 'Ada' }, { field: 'Role', value: 'owner' }] },
  ])), [
    '1. open: https://example.com',
    '2. open: https://example.com/form and fill in: Name = Ada; Role = owner',
  ]);
});

test('plan block: the actions of a plan stand in one fenced block of How it runs', () => {
  const list = [deploy];
  const plan = `# Plan\n\n## Goal\n\n${block(list)}\n\n## How it runs\n\n1. Build.\n\n${block(list)}\n`;
  assert.deepEqual(planActions(plan), { actions: list, errors: [] });
  assert.deepEqual(planActions(plan.replace(/\n/g, '\r\n')), { actions: list, errors: [] });
  assert.deepEqual(planActions('## How it runs\n\nNo block here.\n'), { actions: [], errors: [] });
  assert.deepEqual(planActions(`## Goal\n\n${block(list)}\n`), { actions: [], errors: [] });
  assert.deepEqual(planActions(`## Goal\n\n${FENCE}text\n## How it runs\n${FENCE}\n\n${block(list)}\n`), { actions: [], errors: [] });
  assert.deepEqual(planActions(`## How it runs\n\n${FENCE}json\n{}\n${FENCE}\n\n${block(list)}\n`), { actions: list, errors: [] });
  assert.deepEqual(planActions(`## How it runs\n\n${block(list)}\n\n${block(list)}\n`), {
    actions: [], errors: ['more than one actions block in How it runs'],
  });
  assert.deepEqual(planActions(`## How it runs\n\n${FENCE}actions\nnot json\n${FENCE}\n`), {
    actions: [], errors: ['the actions block is not JSON'],
  });
  assert.deepEqual(planActions(`## How it runs\n\n${block([{ ...deploy, why: '' }])}\n`), {
    actions: [], errors: ['deploy: why holds no text'],
  });
});

test('question text: an action becomes one question that says what, why and script it or do it yourself', () => {
  assert.equal(SCRIPT_IT, 'script it');
  const q = actionQuestion(deploy);
  assert.equal(q.id, 'action-deploy');
  assert.equal(q.recommendation, 'script it');
  assert.equal(
    q.question,
    'Manual action deploy: Publish the site Only a human can do it: the account is owned by a person Script it or do it yourself?',
  );
  assert.deepEqual(q.action, deploy);
});
