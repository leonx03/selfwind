import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  canvasBehind, canvasLink, canvasQuestion, canvasTitle, canvasFile, publishPrompt, recordPublish,
} from '../src/canvas.ts';
import type { Behind } from '../src/canvas.ts';

const LINK = 'https://claude.ai/artifact/abc';

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), 'canvas-'));
  run(root, ['init', '-b', 'main']);
  return root;
}

function run(root: string, args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}

function put(root: string, rel: string, text: string): void {
  const file = join(root, rel);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
}

function commit(root: string, msg: string): string {
  run(root, ['add', '-A']);
  run(root, ['commit', '-m', msg]);
  return run(root, ['rev-parse', 'HEAD']);
}

function cleanup(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

test('canvas behind: one commit after the last publish gives the state', async () => {
  const root = repo();
  try {
    put(root, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(root, 'design/project/Board.dc.html', 'v1');
    const first = commit(root, 'first');
    put(root, 'design/project/Board.dc.html', 'v2');
    const second = commit(root, 'second');
    const want = { link: LINK, base: first, head: second, commits: 1, artboards: ['Board.dc.html'] };
    assert.deepEqual(await canvasBehind(root, 'HEAD'), want);

    for (const text of ['not json', '{"commit":5}', '{"commit":"xyz"}']) {
      put(root, '.selfwind/canvas.json', text);
      assert.deepEqual(await canvasBehind(root, 'HEAD'), want);
    }
    rmSync(join(root, '.selfwind'), { recursive: true, force: true });

    put(root, 'design/project/Main.dc.html', 'm1');
    const third = commit(root, 'third');
    assert.deepEqual(await canvasBehind(root, 'HEAD'), {
      link: LINK, base: first, head: third, commits: 2, artboards: ['Board.dc.html', 'Main.dc.html'],
    });
  } finally {
    cleanup(root);
  }
});

test('canvas behind: a base in canvas.json must be 4 to 64 hex characters', async () => {
  const root = repo();
  try {
    put(root, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(root, 'design/project/Board.dc.html', 'v1');
    const first = commit(root, 'first');
    put(root, 'design/project/Board.dc.html', 'v2');
    const second = commit(root, 'second');
    put(root, 'design/project/Board.dc.html', 'v3');
    const third = commit(root, 'third');
    const fallback = { link: LINK, base: first, head: third, commits: 2, artboards: ['Board.dc.html'] };
    const read = (text: string): Promise<unknown> => {
      put(root, '.selfwind/canvas.json', `{"commit":"${text}"}`);
      return canvasBehind(root, 'HEAD');
    };

    // too short or too long: the file is ignored, so the base is the commit that last changed DESIGN.md
    assert.deepEqual(await read('abc'), fallback);
    assert.deepEqual(await read('a'.repeat(65)), fallback);

    // in range: the file's commit is the base
    assert.deepEqual(await read(second), { link: LINK, base: second, head: third, commits: 1, artboards: ['Board.dc.html'] });
    assert.deepEqual(await read(second.slice(0, 4)), { link: LINK, base: second.slice(0, 4), head: third, commits: 1, artboards: ['Board.dc.html'] });
    // 64 hex characters are in range, so git is asked about that base; no such commit makes git fail, so null
    assert.equal(await read('0'.repeat(64)), null);
  } finally {
    cleanup(root);
  }
});

test('canvas quiet: no canvas state without a design change', async () => {
  // a later commit that changes only src/x.ts
  const a = repo();
  try {
    put(a, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(a, 'design/project/Board.dc.html', 'v1');
    commit(a, 'first');
    put(a, 'src/x.ts', 'x');
    commit(a, 'code');
    assert.equal(await canvasBehind(a, 'HEAD'), null);
  } finally {
    cleanup(a);
  }

  // a repo without DESIGN.md
  const b = repo();
  try {
    put(b, 'design/project/Board.dc.html', 'v1');
    commit(b, 'first');
    put(b, 'design/project/Board.dc.html', 'v2');
    commit(b, 'second');
    assert.equal(await canvasBehind(b, 'HEAD'), null);
  } finally {
    cleanup(b);
  }

  // a DESIGN.md without a claude.ai link
  const c = repo();
  try {
    put(c, 'DESIGN.md', 'No link here https://example.com/x\n');
    put(c, 'design/project/Board.dc.html', 'v1');
    commit(c, 'first');
    put(c, 'design/project/Board.dc.html', 'v2');
    commit(c, 'second');
    assert.equal(await canvasBehind(c, 'HEAD'), null);
  } finally {
    cleanup(c);
  }

  // DESIGN.md in the working tree but in no commit
  const d = repo();
  try {
    put(d, 'design/project/Board.dc.html', 'v1');
    commit(d, 'first');
    put(d, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(d, 'design/project/Board.dc.html', 'v2');
    run(d, ['add', 'design']);
    run(d, ['commit', '-m', 'second']);
    assert.equal(run(d, ['ls-files', 'DESIGN.md']), '');
    assert.equal(await canvasBehind(d, 'HEAD'), null);
  } finally {
    cleanup(d);
  }

  // the ref nosuch, so git fails
  const e = repo();
  try {
    put(e, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(e, 'design/project/Board.dc.html', 'v1');
    commit(e, 'first');
    assert.equal(await canvasBehind(e, 'nosuch'), null);
  } finally {
    cleanup(e);
  }

  // DESIGN.md is a directory, so the read throws
  const f = repo();
  try {
    mkdirSync(join(f, 'DESIGN.md'));
    put(f, 'DESIGN.md/keep.txt', 'x');
    put(f, 'design/project/Board.dc.html', 'v1');
    commit(f, 'first');
    assert.equal(await canvasBehind(f, 'HEAD'), null);
  } finally {
    cleanup(f);
  }

  // a design change after recordPublish of the head
  const g = repo();
  try {
    put(g, 'DESIGN.md', `Canvas: ${LINK}\n`);
    put(g, 'design/project/Board.dc.html', 'v1');
    commit(g, 'first');
    put(g, 'design/project/Board.dc.html', 'v2');
    const head = commit(g, 'second');
    recordPublish(g, head);
    assert.equal(readFileSync(canvasFile(g), 'utf8'), `{"commit":"${head}"}\n`);
    assert.equal(await canvasBehind(g, 'HEAD'), null);
  } finally {
    cleanup(g);
  }
});

test('canvas link: the first claude.ai address, cut at its end', () => {
  assert.equal(canvasLink(`a ${LINK} b`), LINK);
  assert.equal(canvasLink(`(${LINK})`), LINK);
  assert.equal(canvasLink(`[${LINK}]`), LINK);
  assert.equal(canvasLink(`<${LINK}>`), LINK);
  assert.equal(canvasLink(`\`${LINK}\``), LINK);
  assert.equal(canvasLink(LINK), LINK);
  assert.equal(canvasLink('https://claude.ai/artifact/one then https://claude.ai/artifact/two'), 'https://claude.ai/artifact/one');
  assert.equal(canvasLink('only https://example.com/x here'), null);
});

test('canvas text: the title, the question and the prompt', () => {
  const one: Behind = { link: LINK, base: 'B', head: 'H', commits: 1, artboards: ['Board.dc.html'] };
  const three: Behind = { ...one, commits: 3 };
  assert.equal(canvasTitle(one), 'The design canvas is 1 commit behind');
  assert.equal(canvasTitle(three), 'The design canvas is 3 commits behind');

  const both: Behind = { link: LINK, base: 'B', head: 'H', commits: 2, artboards: ['Board.dc.html', 'Main.dc.html'] };
  const q = canvasQuestion(both);
  assert.deepEqual(q, {
    id: 'publish',
    question: `Changed: Board.dc.html, Main.dc.html. Run selfwind canvas publish in this repo: it opens Claude Code on your own login to publish them to the canvas. Answer Published when the canvas shows them.`,
    recommendation: 'Published',
    answer: null,
    asked_at: 0,
    answered_at: null,
  });
  assert.ok(canvasQuestion({ ...both, artboards: [] }).question.startsWith('Changed: files of design/ outside design/project/. Run'));

  assert.equal(publishPrompt(both), [
    `Publish the changed files of design/project/ to the design canvas at ${LINK}.`,
    'These files changed since the last publish, commit B:',
    '- design/project/Board.dc.html',
    '- design/project/Main.dc.html',
    'See what changed with: git diff B H -- design/project/',
    'Upload each file whole, as it stands at commit H. Change nothing in the repo.',
    'When the canvas shows them, say so and end the session.',
  ].join('\n'));
});
