import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardData, boardHtml } from '../src/board.ts';
import { boardAnswer } from '../src/boardanswer.ts';
import { writeRepos } from '../src/repos.ts';

const dirs: string[] = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function fresh(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
}

const LINK = 'https://claude.ai/artifact/test-canvas';

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout;
}

// A repo on main with DESIGN.md (the canvas link) and one artboard, committed.
function makeRepo(): string {
  const repo = fresh('canvas-repo-');
  git(repo, ['init', '-b', 'main']);
  writeFileSync(join(repo, 'DESIGN.md'), `# Design\n\nThe canvas with every Selfwind screen and the brand guide: ${LINK}\n`);
  mkdirSync(join(repo, 'design', 'project'), { recursive: true });
  writeFileSync(join(repo, 'design', 'project', 'Board.dc.html'), '<p>v1</p>\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-m', 'first']);
  return repo;
}

function commitFile(repo: string, name: string, text: string): void {
  writeFileSync(join(repo, 'design', 'project', name), text);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-m', `change ${name}`]);
}

function canvasCards(data: Awaited<ReturnType<typeof boardData>>) {
  return data.cards.filter((c) => c.id === 'canvas');
}

test('board canvas card: one Needs answer card per repo behind its design', async () => {
  const home = fresh('canvas-home-');
  const repo = makeRepo();
  writeRepos([{ path: repo, branch: 'main' }], home);

  assert.equal(canvasCards(await boardData(home)).length, 0);

  commitFile(repo, 'Board.dc.html', '<p>v2</p>\n');
  const data = await boardData(home);
  const cards = canvasCards(data);
  assert.equal(cards.length, 1);
  const [card] = cards;
  assert.equal(card.state, 'Needs answer');
  assert.equal(card.title, 'The design canvas is 1 commit behind');
  assert.equal(card.note, LINK);
  assert.equal(card.questions.length, 1);
  assert.match(card.questions[0].question, /Board\.dc\.html/);
  const html = boardHtml(data, null);
  assert.ok(html.includes(LINK));
  assert.ok(html.includes('Board.dc.html'));

  commitFile(repo, 'Main.dc.html', '<p>main</p>\n');
  const second = canvasCards(await boardData(home));
  assert.equal(second.length, 1);
  assert.equal(second[0].title, 'The design canvas is 2 commits behind');
});

test('board canvas published: a Published answer records the head and clears the card', async () => {
  const home = fresh('canvas-home-');
  const behind = makeRepo();
  const accepted = makeRepo();
  const gone = makeRepo();
  commitFile(behind, 'Board.dc.html', '<p>v2</p>\n');
  commitFile(accepted, 'Board.dc.html', '<p>v2</p>\n');
  commitFile(gone, 'Board.dc.html', '<p>v2</p>\n');
  writeRepos([
    { path: behind, branch: 'main' },
    { path: accepted, branch: 'main' },
    { path: gone, branch: 'gone' },
  ], home);

  let wakes = 0;
  const wake = (): void => {
    wakes += 1;
  };
  const base = { repo: behind, plan: 'canvas' };

  const other = boardAnswer(home, { ...base, question: 'other', text: 'Published' }, wake);
  assert.deepEqual(other, { ok: false, reason: 'unknown question: other' });
  const later = boardAnswer(home, { ...base, question: 'publish', text: 'later' }, wake);
  assert.deepEqual(later, { ok: false, reason: 'answer Published once the canvas shows design/' });
  assert.equal(existsSync(join(behind, '.selfwind', 'canvas.json')), false);

  const head = git(behind, ['rev-parse', 'main']).trim();
  const done = boardAnswer(home, { ...base, question: 'publish', text: 'Published' }, wake);
  assert.deepEqual(done, { ok: true, said: `recorded the canvas publish at ${head.slice(0, 7)}`, steps: [] });
  const file = JSON.parse(readFileSync(join(behind, '.selfwind', 'canvas.json'), 'utf8')) as { commit: string };
  assert.equal(file.commit, head);
  assert.equal(canvasCards(await boardData(home)).some((c) => c.repo === behind), false);

  const acceptHead = git(accepted, ['rev-parse', 'main']).trim();
  const acc = boardAnswer(home, { repo: accepted, plan: 'canvas', question: 'publish', accept: true }, wake);
  assert.deepEqual(acc, { ok: true, said: `recorded the canvas publish at ${acceptHead.slice(0, 7)}`, steps: [] });
  const accFile = JSON.parse(readFileSync(join(accepted, '.selfwind', 'canvas.json'), 'utf8')) as { commit: string };
  assert.equal(accFile.commit, acceptHead);

  const refused = boardAnswer(home, { repo: gone, plan: 'canvas', question: 'publish', text: 'Published' }, wake);
  assert.equal(refused.ok, false);
  assert.match((refused as { reason: string }).reason, /gone/);
  assert.equal(existsSync(join(gone, '.selfwind', 'canvas.json')), false);

  assert.equal(wakes, 0);
});

test('board canvas card: no card while the repo is checked out off its ship branch', async () => {
  const home = fresh('canvas-home-');
  const repo = makeRepo();
  commitFile(repo, 'Board.dc.html', '<p>v2</p>\n');
  git(repo, ['checkout', '-b', 'side']);
  writeRepos([{ path: repo, branch: 'main' }], home);

  assert.equal(canvasCards(await boardData(home)).length, 0);
});

test('board canvas published: surrounding spaces and capitals still count as Published', async () => {
  const home = fresh('canvas-home-');
  const repo = makeRepo();
  commitFile(repo, 'Board.dc.html', '<p>v2</p>\n');
  writeRepos([{ path: repo, branch: 'main' }], home);

  let wakes = 0;
  const head = git(repo, ['rev-parse', 'main']).trim();
  const done = boardAnswer(home, { repo, plan: 'canvas', question: 'publish', text: '  PUBLISHED \n' }, () => {
    wakes += 1;
  });
  assert.deepEqual(done, { ok: true, said: `recorded the canvas publish at ${head.slice(0, 7)}`, steps: [] });
  assert.equal(wakes, 0);
});
