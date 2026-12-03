import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boardReply } from '../src/boardreply.ts';
import { readRepos, writeRepos } from '../src/repos.ts';
import { readReplies, repliesFile } from '../src/replies.ts';
import { ledgerFile, read } from '../src/ledger.ts';

function fresh(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function git(dir: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', shell: false });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function block(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
}

// A plan with one checkpoint. A done plan carries its commit.
function planText(done: boolean, commit: string | null = null): string {
  const checkpoint = {
    id: 'c1', title: 'Only', delivers: 'one thing', use: ['node', '--version'],
    status: done ? 'done' : 'open', commit: done ? commit : null, evidence: done ? 'green' : null,
  };
  const criterion = {
    id: 'c-one', task: 't1', claim: 'it works.',
    test: ['node', '--test', '--test-name-pattern', 'one', 'test/one.test.ts'],
    mutation: { file: 'src/one.ts', intent: 'Break it.', find: 'return 1;', replace: 'return 0;' },
    status: done ? 'passed' : 'failed', evidence: done ? 'passed' : null,
  };
  const task = { id: 't1', checkpoint: 'c1', title: 'One', owns: ['src/one.ts'], waits: [], why: '' };
  return [
    '# Plan', '',
    '## Goal', '', 'Do one thing.', '',
    '## Read first', '', 'The one module.', '',
    '## Tasks', '', '### t1', '', 'Write `src/one.ts`.', '',
    block([task]), '',
    '## Checkpoints', '', block([checkpoint]), '',
    '## How it runs', '', 'One builder.', '',
    '## The proof', '', block([criterion]), '',
    '## Review and hand over', '', 'Review once.', '',
  ].join('\n');
}

function questionText(): string {
  return JSON.stringify([{ id: 'q1', question: 'Which one?', recommendation: 'A', answer: null, asked_at: 1, answered_at: null }]);
}

// A git repo on the repo list of a home, with one commit.
function world(): { home: string; repo: string } {
  const home = fresh('sw-reply-home-');
  const repo = fresh('sw-reply-repo-');
  git(repo, ['init', '-q']);
  git(repo, ['config', 'user.name', 'test']);
  git(repo, ['config', 'user.email', 'test@example.invalid']);
  git(repo, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(repo, '.gitignore'), '.selfwind/\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'first']);
  writeRepos([{ path: repo, branch: 'main' }], home);
  mkdirSync(join(repo, 'plans'));
  return { home, repo };
}

function commitAll(repo: string, message: string): void {
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', message]);
}

test('ticket reply board: a reply on a Ready goal is kept and wakes the daemon once, the status line says what happens next in each lane, and a reply on a Needs answer plan leaves its question open', async () => {
  const { home, repo } = world();
  try {
    let wakes = 0;
    const wake = () => { wakes++; };
    const body = (plan: string, text: string) => ({ repo, plan, text });

    // A goal file only.
    writeFileSync(join(repo, 'plans', 'g-goal.goal.txt'), 'Do a goal.\n');
    const goal = await boardReply(home, body('g-goal', ' add a note '), wake, () => 7);
    assert.deepEqual(goal, { ok: true, said: 'replied on g-goal; the lead reads it when it plans the goal', steps: [] });
    assert.deepEqual(readReplies(repo, 'g-goal'), [{ text: 'add a note', at: 7 }]);
    assert.equal(wakes, 1);

    // A committed plan with no branch.
    writeFileSync(join(repo, 'plans', 'p-ready.md'), planText(false));
    commitAll(repo, 'plan');
    const ready = await boardReply(home, body('p-ready', 'more'), wake, () => 8);
    assert.deepEqual(ready, { ok: true, said: 'replied on p-ready; the lead plans it again with your reply', steps: [] });
    assert.equal(wakes, 2);

    // The same plan with its branch.
    git(repo, ['branch', 'selfwind/p-ready']);
    const building = await boardReply(home, body('p-ready', 'and more'), wake, () => 9);
    assert.deepEqual(building, { ok: true, said: 'replied on p-ready; the lead gets it at the next checkpoint', steps: [] });
    assert.equal(wakes, 3);

    // A plan with an open question.
    writeFileSync(join(repo, 'plans', 'p-asked.md'), planText(false));
    writeFileSync(join(repo, 'plans', 'p-asked.questions.json'), questionText());
    commitAll(repo, 'asked');
    const before = readFileSync(join(repo, 'plans', 'p-asked.questions.json'));
    const asked = await boardReply(home, body('p-asked', 'a note'), wake, () => 10);
    assert.deepEqual(asked, { ok: true, said: 'replied on p-asked; the open question still waits for its answer', steps: [] });
    assert.deepEqual(readFileSync(join(repo, 'plans', 'p-asked.questions.json')), before);
    assert.deepEqual(readReplies(repo, 'p-asked'), [{ text: 'a note', at: 10 }]);
    assert.equal(wakes, 4);
    assert.ok(existsSync(join(repo, repliesFile('p-asked'))));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('ticket reply refused: a wrong shape, a bad id, an unreadable repo list, an unlisted repo, an unknown plan, a blank text and a Shipped plan are refused, nothing is written and nothing wakes', async () => {
  const { home, repo } = world();
  const other = fresh('sw-reply-other-');
  try {
    writeFileSync(join(repo, 'plans', 'g-goal.goal.txt'), 'Do a goal.\n');
    writeFileSync(join(repo, 'plans', 's-done.md'), planText(true, 'a'.repeat(40)));
    commitAll(repo, 'shipped');
    const head = git(repo, ['rev-parse', 'HEAD']);
    writeFileSync(join(repo, 'plans', 's-done.md'), planText(true, head));
    commitAll(repo, 'done');
    const ledgerBefore = read(ledgerFile(repo)).length;

    let wakes = 0;
    const wake = () => { wakes++; };
    const shape = 'the request names repo, plan and text';
    const good = { repo, plan: 'g-goal', text: 'x' };
    const cases: Array<[string, unknown, string | RegExp]> = [
      ['an extra key', { ...good, extra: 1 }, shape],
      ['a number text', { ...good, text: 3 }, shape],
      ['a bad id', { ...good, plan: 'Bad' }, 'invalid plan id: Bad'],
      ['an unlisted repo', { ...good, repo: other }, /^not on the repo list: /],
      ['an unknown plan', { ...good, plan: 'nope' }, 'not on the board: nope'],
      ['a blank text', { ...good, text: '  ' }, 'a reply needs a text'],
      ['a shipped plan', { repo, plan: 's-done', text: 'late' }, 's-done has shipped: a reply reaches no lead'],
    ];
    for (const [name, input, reason] of cases) {
      const r = await boardReply(home, input, wake, () => 1);
      assert.equal(r.ok, false, name);
      if (!r.ok) {
        if (typeof reason === 'string') assert.equal(r.reason, reason, name);
        else assert.match(r.reason, reason, name);
      }
    }
    assert.equal(existsSync(join(repo, repliesFile('g-goal'))), false);
    assert.equal(existsSync(join(repo, repliesFile('s-done'))), false);
    assert.equal(read(ledgerFile(repo)).length, ledgerBefore);
    assert.equal(wakes, 0);
    assert.equal(readRepos(home).length, 1);

    // A repo list that is not JSON.
    writeFileSync(join(home, '.selfwind', 'repos.json'), 'not json');
    const broken = await boardReply(home, good, wake, () => 1);
    assert.equal(broken.ok, false);
    if (!broken.ok) assert.ok(broken.reason.startsWith('cannot read the repo list: '), broken.reason);
    assert.equal(wakes, 0);
    assert.equal(read(ledgerFile(repo)).length, ledgerBefore);
    assert.equal(existsSync(join(repo, repliesFile('g-goal'))), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  }
});

function pngData(): { bytes: Buffer; data: string } {
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4)]);
  return { bytes, data: bytes.toString('base64') };
}

test('board image reply: a reply with an image keeps it under the attachments folder of the plan and ends its text with the Image line of its full path', async () => {
  const { home, repo } = world();
  try {
    writeFileSync(join(repo, 'plans', 'g-goal.goal.txt'), 'Do a goal.\n');
    let wakes = 0;
    const wake = () => { wakes++; };
    const { bytes, data } = pngData();

    const first = await boardReply(home, { repo, plan: 'g-goal', text: ' see this ', images: [{ type: 'image/png', data }] }, wake, () => 7);
    assert.equal(first.ok, true);
    const file = join(repo, '.selfwind', 'attachments', 'g-goal', 'reply-7-1.png');
    assert.deepEqual(readFileSync(file), bytes);
    assert.deepEqual(readReplies(repo, 'g-goal'), [{ text: `see this\n\nImage: ${file}`, at: 7 }]);

    const only = await boardReply(home, { repo, plan: 'g-goal', text: '   ', images: [{ type: 'image/png', data }] }, wake, () => 8);
    assert.equal(only.ok, true);
    const onlyFile = join(repo, '.selfwind', 'attachments', 'g-goal', 'reply-8-1.png');
    assert.deepEqual(readReplies(repo, 'g-goal')[1], { text: `Image: ${onlyFile}`, at: 8 });
    assert.equal(wakes, 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('board image refused: a reply with a bad image is refused, and writes no image, no reply, no ledger line and no wake', async () => {
  const { home, repo } = world();
  try {
    writeFileSync(join(repo, 'plans', 'g-goal.goal.txt'), 'Do a goal.\n');
    const { data } = pngData();
    let wakes = 0;
    const wake = () => { wakes++; };
    const ledgerBefore = read(ledgerFile(repo)).length;
    const cases: unknown[] = [
      [{ type: 'image/gif', data }],
      Array.from({ length: 6 }, () => ({ type: 'image/png', data })),
      'not a list',
      [{ type: 'image/png', data, extra: 1 }],
    ];
    for (const images of cases) {
      const r = await boardReply(home, { repo, plan: 'g-goal', text: 'x', images }, wake, () => 7);
      assert.equal(r.ok, false);
    }
    assert.equal(existsSync(join(repo, '.selfwind', 'attachments')), false);
    assert.deepEqual(readReplies(repo, 'g-goal'), []);
    assert.equal(read(ledgerFile(repo)).length, ledgerBefore);
    assert.equal(wakes, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test('board image cleanup: when addReply throws after the images are saved, the reply is refused with its reason, its images are removed, and wake does not run', async () => {
  const { home, repo } = world();
  try {
    writeFileSync(join(repo, 'plans', 'g-goal.goal.txt'), 'Do a goal.\n');
    writeFileSync(join(repo, repliesFile('g-goal')), '{');
    const { data } = pngData();
    let wakes = 0;
    const r = await boardReply(home, { repo, plan: 'g-goal', text: 'x', images: [{ type: 'image/png', data }] }, () => { wakes++; }, () => 7);
    assert.equal(r.ok, false);
    assert.ok(r.reason.startsWith('cannot read '), r.reason);
    assert.equal(existsSync(join(repo, '.selfwind', 'attachments', 'g-goal', 'reply-7-1.png')), false);
    assert.equal(wakes, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});
