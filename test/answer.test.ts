import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionsFile } from '../src/align.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import { statusOf } from '../src/status.ts';
import { answer, summary as answerSummary } from '../src/cmd/answer.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import { writeRepos } from '../src/repos.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const USAGE = 'usage: selfwind answer <plan> <question id> <text> | --accept';

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const touches = (root: string) => read(ledgerFile(root)).filter((e) => e.kind === 'touch');

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// One checkpoint c1, one task t1 and one criterion, all open and failed.
function planOne(): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test' }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: 'open', commit: null, evidence: null,
  }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-answer-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

function withRepo(files: Record<string, string>, body: (root: string) => void): void {
  const root = makeRepo(files);
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function withHome(body: (home: string) => void): void {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-answer-home-'));
  try {
    body(home);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function cliAt(cwd: string, home: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

const open = (id: string) => ({ id, question: `Q ${id}?`, recommendation: 'A', answer: null, asked_at: 1, answered_at: null });
const qfile = (root: string) => join(root, questionsFile('p1'));
const readQ = (root: string) => JSON.parse(readFileSync(qfile(root), 'utf8'));

test('answer records: the answer is written, one human step is logged and nothing is carried', () => {
  withRepo({
    'plans/p1.md': planOne(),
    'selfwind.config.json': '{',
    [questionsFile('p1')]: JSON.stringify([open('q1'), open('q2')], null, 2),
  }, (root) => {
    const r = answer({ root, planId: 'p1', questionId: 'q1', text: 'yes', now: () => 5 });
    assert.deepEqual(r, { state: 'answered', open: [open('q2')] });
    const q = readQ(root);
    assert.equal(q[0].id, 'q1');
    assert.equal(q[0].answer, 'yes');
    assert.equal(q[0].answered_at, 5);
    const t = touches(root);
    assert.equal(t.length, 1);
    assert.equal(t[0].what, 'answer q1');
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'session').length, 0);
    assert.equal(git(root, ['branch', '--list', 'selfwind/p1']).trim(), '');
    assert.equal(statusOf(root).find((p) => p.id === 'p1')?.state, 'Needs answer');
    const r2 = answer({ root, planId: 'p1', questionId: 'q2', text: 'no', now: () => 6 });
    assert.deepEqual(r2, { state: 'answered', open: [] });
    assert.equal(statusOf(root).find((p) => p.id === 'p1')?.state, 'Ready');
  });
});

test('answer accept: a text of null takes the recommendation', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) }, (root) => {
    answer({ root, planId: 'p1', questionId: 'q1', text: null, now: () => 5 });
    assert.equal(readQ(root)[0].answer, 'A');
  });
});

test('answer refuses: an unknown question, an answered question and no questions file change nothing', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) }, (root) => {
    const before = readFileSync(qfile(root), 'utf8');
    assert.deepEqual(answer({ root, planId: 'p1', questionId: 'nope', text: 'x' }), { state: 'refused', detail: 'unknown question nope' });
    answer({ root, planId: 'p1', questionId: 'q1', text: 'yes', now: () => 5 });
    const afterFirst = readFileSync(qfile(root), 'utf8');
    assert.deepEqual(answer({ root, planId: 'p1', questionId: 'q1', text: 'again', now: () => 6 }), { state: 'refused', detail: 'already answered: q1' });
    assert.equal(readFileSync(qfile(root), 'utf8'), afterFirst);
    assert.notEqual(afterFirst, before);
    assert.equal(touches(root).length, 1);
  });
  withRepo({ 'plans/p1.md': planOne() }, (root) => {
    assert.deepEqual(answer({ root, planId: 'p1', questionId: 'q1', text: 'yes' }), { state: 'refused', detail: 'unknown question q1' });
    assert.equal(existsSync(qfile(root)), false);
    assert.equal(touches(root).length, 0);
  });
});

test('answer throws on a questions file that cannot be read', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: '{}' }, (root) => {
    assert.throws(
      () => answer({ root, planId: 'p1', questionId: 'q1', text: 'yes' }),
      (e: Error) => e.message.startsWith('cannot read plans/p1.questions.json'),
    );
  });
});

test('the answer command prints answered and ready after the last open question', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) }, (root) => {
    withHome((home) => {
      mkdirSync(join(home, '.selfwind'), { recursive: true });
      writeFileSync(join(home, '.selfwind', 'seats.json'), '{');
      const r = cliAt(root, home, ['answer', 'p1', 'q1', 'yes']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, 'answered p1 q1\nready p1: selfwind queue carries it on\n');
    });
  });
});

test('the answer command lists what is still open', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1'), open('q2'), open('q3')]) }, (root) => {
    withHome((home) => {
      const r = cliAt(root, home, ['answer', 'p1', 'q1', 'two', 'words']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(
        r.stdout,
        'answered p1 q1\nparked p1 q2: Q q2?\nrecommendation: A\nparked p1 q3: Q q3?\nrecommendation: A\nanswer: selfwind answer p1 <question id> <text> | --accept\n',
      );
      assert.equal(readQ(root)[0].answer, 'two words');
    });
  });
});

test('the answer command takes --accept and a plan file path', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1'), open('q2')]) }, (root) => {
    withHome((home) => {
      const r1 = cliAt(root, home, ['answer', 'plans\\p1.md', 'q1', '--accept']);
      assert.equal(r1.status, 0, r1.stderr);
      assert.equal(readQ(root)[0].answer, 'A');
      const r2 = cliAt(root, home, ['answer', 'plans/p1.md', 'q2', 'yes']);
      assert.equal(r2.status, 0, r2.stderr);
      assert.equal(readQ(root)[1].answer, 'yes');
    });
  });
});

test('the answer command exits 1 on a refusal', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) }, (root) => {
    withHome((home) => {
      const r = cliAt(root, home, ['answer', 'p1', 'nope', 'yes']);
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes('unknown question nope'));
      assert.equal(r.stdout, '');
    });
  });
});

test('the answer command exits 1 on a questions file that cannot be read', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: '{}' }, (root) => {
    withHome((home) => {
      const r = cliAt(root, home, ['answer', 'p1', 'q1', 'yes']);
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes('cannot read plans/p1.questions.json'));
    });
  });
});

test('the answer command exits 2 with its usage', () => {
  withRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) }, (root) => {
    withHome((home) => {
      const cases = [
        ['answer', 'p1', 'q1'],
        ['answer', 'p1', 'q1', '--accept', 'more'],
        ['answer', 'Bad_Id', 'q1', 'yes'],
        ['answer', 'p1', 'Bad_Q', 'yes'],
      ];
      for (const args of cases) {
        const r = cliAt(root, home, args);
        assert.equal(r.status, 2, args.join(' '));
        assert.ok(r.stderr.includes(USAGE), args.join(' '));
      }
    });
  });
});

test('selfwind with no arguments lists the summary of answer', () => {
  withHome((home) => {
    const r = cliAt(ROOT, home, []);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('answer <plan> <question id> <text> | --accept: write an answer down for the queue'));
    assert.equal(answerSummary, 'answer <plan> <question id> <text> | --accept: write an answer down for the queue');
  });
});

// Runs the real entry point with spawn, so the test can answer the knock of the daemon it holds.
function spawnAt(cwd: string, home: string, args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd, windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => { stdout += d; });
    child.stderr.on('data', (d: string) => { stderr += d; });
    const timer = setTimeout(() => child.kill(), 30000);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

// Holds the daemon endpoint of a home and counts the knocks it gets.
async function holdDaemon(home: string): Promise<{ knocks: () => number; close: () => Promise<void> }> {
  let count = 0;
  const held = await claim(endpointName(home, 'daemon'), { info: () => 'pid 1', onKnock: () => { count += 1; } });
  assert.ok(held, 'the daemon endpoint is free');
  return { knocks: () => count, close: () => held.close() };
}

test('answer tells the daemon: after the last open question the daemon is knocked on and named', async () => {
  const root = makeRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) });
  const home = mkdtempSync(join(tmpdir(), 'selfwind-answer-home-'));
  const daemon = await holdDaemon(home);
  try {
    writeRepos([{ path: root, branch: 'main' }], home);
    const r = await spawnAt(root, home, ['answer', 'p1', 'q1', 'yes']);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'answered p1 q1\nready p1: the daemon carries it on\n');
    assert.equal(daemon.knocks(), 1);
  } finally {
    await daemon.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('answer unlisted: a daemon that does not know this repo is said', async () => {
  const root = makeRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1')]) });
  const home = mkdtempSync(join(tmpdir(), 'selfwind-answer-home-'));
  const daemon = await holdDaemon(home);
  try {
    const r = await spawnAt(root, home, ['answer', 'p1', 'q1', 'yes']);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(
      r.stdout,
      'answered p1 q1\nready p1: a daemon runs, but this repo is not on its list: selfwind repos add\n',
    );
  } finally {
    await daemon.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('answer still open: no knock while another question is open', async () => {
  const root = makeRepo({ 'plans/p1.md': planOne(), [questionsFile('p1')]: JSON.stringify([open('q1'), open('q2')]) });
  const home = mkdtempSync(join(tmpdir(), 'selfwind-answer-home-'));
  const daemon = await holdDaemon(home);
  try {
    writeRepos([{ path: root, branch: 'main' }], home);
    const r = await spawnAt(root, home, ['answer', 'p1', 'q1', 'yes']);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.split('\n').some((line) => line.startsWith('ready ')), false);
    assert.equal(daemon.knocks(), 0);
  } finally {
    await daemon.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
