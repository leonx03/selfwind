import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import vm from 'node:vm';
import { boardData, boardHtml, cardsOf, escapeHtml, pageHtml, progressOf, titleOf } from '../src/board.ts';
import type { BoardData, BoardRepo, Card } from '../src/board.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import { loadPlan } from '../src/plan.ts';
import type { RepoView } from '../src/overview.ts';

const FENCE = '```';
const SCRIPT_LINES = [
  "var board = document.getElementById('board');",
  "var offline = document.getElementById('offline');",
  "var events = new EventSource('/events' + location.search);",
  'events.onmessage = function (e) { board.innerHTML = e.data; offline.hidden = true; };',
  'events.onerror = function () { offline.hidden = false; };',
].join('\n');

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A repo with one first commit, as makeRepo does in test/daemon-cmd.test.ts.
function makeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-board-repo-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

// A plan with one checkpoint per entry: a `true` entry is done, a `false` entry is open.
function planOf(done: boolean[]): string {
  const tasks = done.map((_, i) => ({ id: `t${i + 1}`, checkpoint: `c${i + 1}`, title: `Task t${i + 1}`, owns: [`src/t${i + 1}.js`], waits: [], why: 'test' }));
  const cps = done.map((d, i) => ({
    id: `c${i + 1}`, title: `Checkpoint c${i + 1}`, delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: d ? 'done' : 'open', commit: d ? 'abc1234' : null, evidence: d ? 'old' : null,
  }));
  const criteria = done.map((d, i) => ({
    id: `t${i + 1}-run`, task: `t${i + 1}`, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `t${i + 1} returns`, `test/t${i + 1}.test.js`],
    mutation: { file: `src/t${i + 1}.js`, intent: 'return two', find: d ? 'return 1;' : '', replace: d ? 'return 2;' : '' },
    status: d ? 'passed' : 'failed', evidence: d ? 'old' : null,
  }));
  return [
    '# Plan planof', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function card(repo: string, id: string, state: Card['state'], extra: Partial<Card> = {}): Card {
  return { repo, id, state, title: `Title ${id}`, note: '', questions: [], progress: null, now: false, ...extra };
}

function data(repos: BoardRepo[], cards: Card[], builder: string | null = null, listError: string | null = null): BoardData {
  return { builder, listError, repos, cards };
}

test('board questions', () => {
  assert.equal(escapeHtml(`<b>&"'`), '&lt;b&gt;&amp;&quot;&#39;');
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const asked = card('/r/alpha', '0001-a', 'Needs answer', {
    questions: [
      { id: 'q1', question: `<b>&"'`, recommendation: 'Yes', answer: null, asked_at: 0, answered_at: null },
      { id: 'q2', question: 'Second?', recommendation: 'No', answer: null, asked_at: 0, answered_at: null },
    ],
  });
  const html = boardHtml(data(repos, [asked]), null);
  assert.ok(html.includes('<dt>q1: &lt;b&gt;&amp;&quot;&#39;</dt>'));
  assert.ok(html.includes('<span class="rec">Recommendation:</span> Yes'));
  assert.ok(html.includes('<dt>q2: Second?</dt>'));
  assert.ok(html.includes('<span class="rec">Recommendation:</span> No'));
  const ready = boardHtml(data(repos, [card('/r/alpha', '0002-b', 'Ready')]), null);
  assert.equal(ready.includes('<dl'), false);
  const bare = boardHtml(data(repos, [card('/r/alpha', '0003-c', 'Needs answer')]), null);
  assert.ok(bare.includes('<dl class="questions"></dl>'));
});

test('board lanes', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }, { path: '/r/beta', name: 'beta', problem: null }];
  const a = card('/r/alpha', '0001-a', 'Needs answer', { title: 'Alpha question', note: 'waits', questions: [{ id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null }] });
  const b = card('/r/alpha', '0002-b', 'Ready', { title: 'Beta ready' });
  const c = card('/r/beta', '0003-c', 'Building', { title: 'Gamma build', note: 'branch' });
  const html = boardHtml(data(repos, [c, b, a], 'C:\\r b0001 pid 9'), null);

  const order = ['data-lane="Needs answer"', 'data-lane="Ready"', 'data-lane="Building"'].map((s) => html.indexOf(s));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.ok(html.includes('<h2 class="head head-needs">'));
  assert.ok(html.includes('<h2 class="head head-ready">'));
  assert.ok(html.includes('<h2 class="head head-building">'));

  const sections = html.split('<section class="lane" ').slice(1);
  assert.equal(sections.length, 3);
  assert.ok(sections[0].includes('<article class="card" data-repo="/r/alpha" data-id="0001-a" data-state="Needs answer">'));
  assert.ok(sections[0].includes('<span class="chip chip-0">alpha</span> <span class="id">0001-a</span>'));
  assert.ok(sections[0].includes('<h3 class="title">Alpha question</h3>'));
  assert.ok(sections[0].includes('<p class="note">waits</p>'));
  assert.ok(sections[0].includes('<span class="count">1</span>'));
  assert.ok(sections[1].includes('<article class="card" data-repo="/r/alpha" data-id="0002-b" data-state="Ready">'));
  assert.ok(sections[1].includes('<h3 class="title">Beta ready</h3>'));
  assert.ok(sections[1].includes('<span class="count">1</span>'));
  assert.ok(sections[2].includes('<article class="card" data-repo="/r/beta" data-id="0003-c" data-state="Building">'));
  assert.ok(sections[2].includes('<span class="chip chip-1">beta</span> <span class="id">0003-c</span>'));
  assert.ok(sections[2].includes('<p class="note">branch</p>'));
  assert.ok(sections[2].includes('<span class="count">1</span>'));

  assert.ok(html.startsWith('<header class="top"><span class="dot"></span> <span>daemon: running</span> <span>builder: building, C:\\r b0001 pid 9</span></header>'));
  assert.ok(html.includes('<nav class="repos" aria-label="Repos"><a href="/" aria-current="page">All repos</a><a href="/?repo=%2Fr%2Falpha" title="/r/alpha">alpha</a><a href="/?repo=%2Fr%2Fbeta" title="/r/beta">beta</a></nav>'));
  assert.ok(html.includes('daemon: running'));
  assert.ok(html.includes('builder: building, C:\\r b0001 pid 9'));
  assert.ok(boardHtml(data(repos, [], null), null).includes('builder: idle'));
  const none = boardHtml(data(repos, [], ''), null);
  assert.ok(none.includes('builder: building'));
  assert.equal(none.includes('builder: building,'), false);

  const withProblem = boardHtml(data([{ path: '/r/beta', name: 'beta', problem: 'cannot read: x' }], []), null);
  assert.ok(withProblem.includes('<p class="problem">beta: cannot read: x</p>'));
  assert.ok(boardHtml(data([], []), null).includes('<p class="problem">no repos on the list: add one with selfwind repos add</p>'));
  assert.ok(boardHtml(data([], [], null, 'bad list'), null).includes('<p class="problem">cannot read the repo list: bad list</p>'));

  const six: BoardRepo[] = [0, 1, 2, 3, 4, 5].map((i) => ({ path: `/r/p${i}`, name: `p${i}`, problem: null }));
  const sixth = boardHtml(data(six, [card('/r/p5', '0009-x', 'Ready')]), null);
  assert.ok(sixth.includes('<span class="chip chip-0">p5</span>'));
});

test('board filter', () => {
  const repos: BoardRepo[] = [
    { path: '/r/a', name: 'a', problem: 'cannot read: x' },
    { path: `/r/it's`, name: 'b', problem: 'cannot read: y' },
  ];
  const cards = [card('/r/a', '0001-a', 'Ready'), card(`/r/it's`, '0002-b', 'Ready')];
  const d = data(repos, cards);

  const only = boardHtml(d, `/r/it's`);
  assert.equal(only.includes('data-id="0001-a"'), false);
  assert.ok(only.includes('data-id="0002-b"'));
  assert.ok(only.includes('<span class="count">1</span>'));
  assert.equal(only.includes('a: cannot read: x'), false);
  assert.ok(only.includes('b: cannot read: y'));
  const chosen = only.match(/<a href="[^"]*"[^>]*aria-current="page"[^>]*>b<\/a>/);
  assert.ok(chosen !== null);
  const allLink = only.match(/<a href="\/"[^>]*>All repos<\/a>/);
  assert.ok(allLink !== null);
  assert.equal(allLink[0].includes('aria-current'), false);
  assert.ok(only.includes(`href="${escapeHtml(`/?repo=${encodeURIComponent(`/r/it's`)}`)}" title="${escapeHtml(`/r/it's`)}"`));

  for (const filter of [null, '/r/nowhere', '/R/A']) {
    const all = boardHtml(d, filter);
    assert.ok(all.includes('data-id="0001-a"'));
    assert.ok(all.includes('data-id="0002-b"'));
    assert.ok(all.includes('a: cannot read: x'));
    assert.ok(all.includes('b: cannot read: y'));
    assert.ok(all.includes('<a href="/" aria-current="page">All repos</a>'));
  }
});

test('board empty', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const none = boardHtml(data(repos, [card('/r/alpha', '0002-b', 'Ready'), card('/r/alpha', '0003-c', 'Building')]), null);
  assert.equal(none.split('Nothing waits for you.').length - 1, 1);
  const sections = none.split('<section class="lane" ');
  assert.ok(sections[1].includes('Nothing waits for you.'));
  assert.ok(sections[1].indexOf('Nothing waits for you.') < sections[1].indexOf('</section>'));

  const one = boardHtml(data(repos, [card('/r/alpha', '0001-a', 'Needs answer')]), null);
  assert.equal(one.includes('Nothing waits for you.'), false);
  assert.ok(one.match(/<section class="lane" data-lane="Ready"><h2 class="head head-ready"><span>Ready<\/span> <span class="count">0<\/span><\/h2><\/section>/) !== null);
  assert.ok(one.match(/<section class="lane" data-lane="Building"><h2 class="head head-building"><span>Building<\/span> <span class="count">0<\/span><\/h2><\/section>/) !== null);
});

test('board title', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-board-title-'));
  try {
    mkdirSync(join(dir, 'plans'));
    writeFileSync(join(dir, 'plans', '0001-a.md'), '# Plan 0001: the queue\n\nText.\n');
    writeFileSync(join(dir, 'plans', '0002-b.goal.txt'), 'Board part 1 of 5, the page (issue #57): the owner wants more. Next.');
    writeFileSync(join(dir, 'plans', '0003-c.goal.txt'), 'Fix  the\n  page. Then: more');
    writeFileSync(join(dir, 'plans', '0004-d.goal.txt'), 'a'.repeat(200));
    writeFileSync(join(dir, 'plans', '0006-f.md'), '# Plain title\n\nText.\n');
    assert.equal(titleOf(dir, '0006-f'), 'Plain title');
    assert.equal(titleOf(dir, '0001-a'), 'the queue');
    assert.equal(titleOf(dir, '0002-b'), 'Board part 1 of 5, the page (issue #57)');
    assert.equal(titleOf(dir, '0003-c'), 'Fix the page');
    const long = titleOf(dir, '0004-d');
    assert.equal(long.length, 80);
    assert.ok(long.endsWith('…'));
    assert.equal(titleOf(dir, '0005-e'), '0005-e');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('board progress', () => {
  const root = makeRepo();
  try {
    const base = git(root, ['symbolic-ref', '--short', 'HEAD']).trim();
    mkdirSync(join(root, 'plans'));
    writeFileSync(join(root, 'plans', '0001-a.md'), planOf([false, false, false]));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'plan']);

    git(root, ['checkout', '-q', '-b', 'selfwind/0001-a']);
    writeFileSync(join(root, 'plans', '0001-a.md'), planOf([true, false, false]));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'done one']);
    git(root, ['checkout', '-q', base]);

    git(root, ['checkout', '-q', '-b', 'selfwind/0002-b']);
    writeFileSync(join(root, 'plans', '0002-b.md'), planOf([false]).replace('"checkpoint": "c1"', '"checkpoint": "c9"'));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'broken']);
    git(root, ['checkout', '-q', base]);

    assert.deepEqual(progressOf(root, '0001-a'), { done: 1, total: 3 });
    assert.equal(progressOf(root, '0002-b'), null);
    assert.equal(progressOf(root, '0009-z'), null);
    assert.equal(loadPlan(planOf([true, false])).errors.length, 0);

    const view = (): RepoView => ({
      repo: { path: root, branch: base }, branch: base, error: null,
      plans: [{ id: '0001-a', state: 'Building', note: '', questions: [] }],
    });
    const marked = cardsOf(view(), `${root} 0001-a pid 5`);
    assert.equal(marked[0].now, true);
    assert.deepEqual(marked[0].progress, { done: 1, total: 3 });
    assert.equal(cardsOf(view(), `${root} 0009-z pid 5`)[0].now, false);

    const asked = cardsOf({
      repo: { path: root, branch: base }, branch: base, error: null,
      plans: [
        { id: '0003-c', state: 'Needs answer', note: 'waits', questions: [{ id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null }] },
        { id: '0004-d', state: 'Ready', note: 'no plan yet', questions: [] },
      ],
    }, null);
    assert.deepEqual(asked.map((c) => c.id), ['0003-c', '0004-d']);
    assert.equal(asked[0].note, 'waits');
    assert.equal(asked[0].questions[0].recommendation, 'Left');
    assert.equal(asked[0].progress, null);
    assert.equal(asked[1].note, 'no plan yet');
    assert.equal(asked[1].questions.length, 0);

    const html = boardHtml(data([{ path: root, name: 'x', problem: null }], marked, `${root} 0001-a pid 5`), null);
    assert.ok(html.includes('role="progressbar" aria-valuemin="0" aria-valuemax="3" aria-valuenow="1"'));
    assert.ok(html.includes('width: 33%'));
    assert.ok(html.includes('1 of 3 checkpoints done'));
    assert.ok(html.includes('on the line now'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('board page', () => {
  const html = pageHtml();
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(html.includes('<meta charset="utf-8">'));
  assert.ok(html.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'));
  assert.ok(html.includes('<title>Selfwind board</title>'));
  assert.ok(html.includes('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap">'));

  for (const c of ['--ground: #1D1A3A;', '--card: #2C2856;', '--text: #FFF8EE;', '--muted: #CFC8E8;', '--coral: #FF8A65;', '--sky: #7FD8FF;', '--yellow: #FFD166;', '--green: #7BE495;', '#B9A8FF', '#7BE495', '#7FD8FF', '#FF8A65', '#FFD166']) {
    assert.ok(html.includes(c), c);
  }
  assert.match(html, /:focus-visible \{[^}]*outline: 3px solid/);
  assert.ok(html.includes('repeat(auto-fit, minmax(280px, 1fr))'));
  assert.ok(html.includes('[hidden] { display: none !important; }'));

  const shadows = [...html.matchAll(/box-shadow: ([^;]+);/g)].map((m) => m[1]);
  assert.ok(shadows.length > 0);
  for (const s of shadows) assert.match(s, /^\d+px \d+px 0 /);
  assert.match(html, /\[data-state="Needs answer"\][^{}]*\{[^}]*5px 5px 0 var\(--coral\)/);
  assert.match(html, /\[data-state="Building"\][^{}]*\{[^}]*5px 5px 0 var\(--sky\)/);

  assert.match(html, /'Rubik'[^;]*sans-serif/);
  assert.match(html, /'IBM Plex Mono'[^;]*monospace/);

  assert.ok(html.includes('<h1 class="brand">selfwind</h1>'));
  assert.ok(html.includes('<main id="board"><p class="empty">Loading the board…</p></main>'));

  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0][1], '');
  assert.equal(scripts[0][2], `\n${SCRIPT_LINES}\n`);
  assert.doesNotThrow(() => new vm.Script(scripts[0][2]));

  assert.ok(html.includes('<p id="offline" class="offline" role="alert" hidden>'));
  const addresses = html.match(/https?:\/\//g) ?? [];
  assert.equal(addresses.length, 1);
  assert.ok(html.includes('fonts.googleapis.com'));
});

test('board quiet', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-home-'));
  const r1 = makeRepo();
  const r2 = makeRepo();
  const r3 = mkdtempSync(join(tmpdir(), 'selfwind-board-plain-'));
  const holds: Held[] = [];
  let knocks = 0;
  try {
    const r1Branch = git(r1, ['symbolic-ref', '--short', 'HEAD']).trim();
    const r2Branch = git(r2, ['symbolic-ref', '--short', 'HEAD']).trim();
    writeRepos([{ path: r1, branch: r1Branch }, { path: r2, branch: 'other' }, { path: r3, branch: 'main' }], home);
    holds.push(await claim(endpointName(home, 'daemon'), { info: () => '', onKnock: () => { knocks += 1; } }) as Held);
    holds.push(await claim(endpointName(home, 'worker'), { info: () => 'x 0001-a pid 1' }) as Held);

    const d = await boardData(home);
    assert.equal(d.builder, 'x 0001-a pid 1');
    assert.equal(knocks, 0);
    assert.equal(d.listError, null);
    assert.deepEqual(d.repos.map((r) => r.name), [basename(r1), basename(r2), basename(r3)]);
    assert.equal(d.repos[0].problem, null);
    assert.equal(d.repos[1].problem, `on ${r2Branch}, ships to other: the daemon skips this repo`);
    assert.equal(d.repos[2].problem, `cannot read: not a git repository: ${r3}`);

    writeFileSync(reposFile(home), '{');
    const broken = await boardData(home);
    assert.ok(broken.listError !== null && broken.listError.startsWith('cannot read'));
    assert.deepEqual(broken.repos, []);
    assert.deepEqual(broken.cards, []);
  } finally {
    for (const h of holds) await h.close();
    for (const dir of [home, r1, r2, r3]) rmSync(dir, { recursive: true, force: true });
  }
});
