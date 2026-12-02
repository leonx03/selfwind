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
import { intakeFile, writeIntakes } from '../src/boardintake.ts';
import type { Intake } from '../src/boardintake.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import { loadPlan } from '../src/plan.ts';
import type { RepoView } from '../src/overview.ts';

const FENCE = '```';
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
  const html = pageHtml('tok');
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
  assert.ok(scripts[0][2].includes("new EventSource('/events' + location.search)"));
  assert.doesNotThrow(() => new vm.Script(scripts[0][2]));

  assert.ok(html.includes('<p id="offline" class="offline" role="alert" hidden>'));
  const addresses = html.match(/https?:\/\//g) ?? [];
  assert.equal(addresses.length, 1);
  assert.ok(html.includes('fonts.googleapis.com'));
});

test('board controls', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const asked = card('/r/alpha', '0001-a', 'Needs answer', {
    questions: [
      { id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null },
      { id: 'a<b', question: 'Or?', recommendation: 'Right', answer: null, asked_at: 0, answered_at: null },
    ],
  });
  const html = boardHtml(data(repos, [asked]), null);
  assert.ok(html.includes('<dt>q1: Which?</dt><dd><span class="rec">Recommendation:</span> Left</dd><dd class="answer" data-question="q1"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to q1"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>'));
  assert.ok(html.includes('<dt>a&lt;b: Or?</dt><dd><span class="rec">Recommendation:</span> Right</dd><dd class="answer" data-question="a&lt;b"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to a&lt;b"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>'));

  const ready = boardHtml(data(repos, [card('/r/alpha', '0002-b', 'Ready'), card('/r/alpha', '0003-c', 'Building')]), null);
  const readyCards = ready.match(/<article class="card".*?<\/article>/g) ?? [];
  assert.equal(readyCards.length, 2);
  for (const a of readyCards) assert.equal(a.includes('<button'), false);
  const bare = boardHtml(data(repos, [card('/r/alpha', '0004-d', 'Needs answer')]), null);
  const bareCards = bare.match(/<article class="card".*?<\/article>/g) ?? [];
  assert.equal(bareCards.length, 1);
  for (const a of bareCards) assert.equal(a.includes('<button'), false);

  const page = pageHtml('t&k');
  assert.ok(page.includes('<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="selfwind-token" content="t&amp;k">'));
  const off = page.indexOf('<p id="offline"');
  const said = page.indexOf('<div id="said" class="said" role="status" hidden></div>');
  assert.ok(off > 0 && said > page.indexOf('</p>', off) && said < page.indexOf('<main'));

  for (const sel of ['.answer {', '.answer form {', '.follow {', '.reply, .send {', '.send {', 'textarea {', 'button:disabled {', '.refused {', '.said {']) {
    assert.ok(page.includes(sel), sel);
  }
});

// A fake DOM node: its attributes, what its closest() finds, what its querySelector() finds, and the properties the script sets.
function fakeNode(attrs: Record<string, string> = {}): any {
  return {
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    focusCalls: 0,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    focus() { this.focusCalls += 1; },
  };
}

// A fake event whose target finds the given ancestors by selector; it counts its preventDefault calls.
function fakeEvent(target: unknown): any {
  const e: any = { target, calls: 0 };
  e.preventDefault = () => { e.calls += 1; };
  return e;
}

function within(found: Record<string, unknown>): any {
  return { closest: (sel: string) => (sel in found ? found[sel] : null) };
}

// The page's script run in a new context with fakes of the DOM, the EventSource and fetch.
function boardRig(): any {
  const card = fakeNode({ 'data-repo': 'C:\\r', 'data-id': '0001-a' });
  const form = fakeNode();
  form.hidden = true;
  const textarea = fakeNode();
  const refused = fakeNode();
  refused.hidden = true;
  const follow = fakeNode({ 'data-act': 'follow' });
  const open = fakeNode({ 'data-act': 'open' });
  const cancel = fakeNode({ 'data-act': 'cancel' });
  const buttons = [follow, open, cancel];
  const dd = fakeNode({ 'data-question': 'q1' });
  dd.querySelector = (sel: string) => ({ form, textarea, '.refused': refused } as Record<string, unknown>)[sel] ?? null;
  dd.querySelectorAll = (sel: string) => (sel === 'button' ? buttons : []);
  const board = fakeNode();
  board.querySelector = (sel: string) => (sel === 'form:not([hidden])' && !form.hidden ? form : null);
  const handlers: Record<string, (e: any) => void> = {};
  board.addEventListener = (type: string, f: (e: any) => void) => { handlers[type] = f; };
  const offline = fakeNode();
  offline.hidden = true;
  const said = fakeNode();
  said.hidden = true;
  const elements: Record<string, unknown> = { board, offline, said };

  const sources: any[] = [];
  const posts: Array<{ url: string; init: any }> = [];
  const state: { reply: unknown; reject: boolean } = { reply: null, reject: false };
  const page = pageHtml('tok');
  const m = /<script>\n([\s\S]*)\n<\/script>/.exec(page);
  assert.ok(m !== null);
  const context = {
    document: {
      getElementById: (id: string) => elements[id] ?? null,
      querySelector: (sel: string) => (sel === 'meta[name="selfwind-token"]' ? { getAttribute: (n: string) => (n === 'content' ? 'tok' : null) } : null),
    },
    EventSource: function (this: any, url: string) { this.url = url; sources.push(this); },
    location: { search: '' },
    JSON,
    fetch: (url: string, init: unknown) => {
      posts.push({ url, init: init as any });
      return state.reject ? Promise.reject(new Error('down')) : Promise.resolve({ json: () => Promise.resolve(state.reply) });
    },
  };
  vm.runInNewContext(m[1], context);
  return {
    card, form, textarea, refused, follow, open, cancel, buttons, dd, board, offline, said,
    handlers, sources, posts, state,
    clickOn: (btn: unknown) => fakeEvent(within({ 'button[data-act]': btn, '[data-question]': dd, 'article.card': card })),
    submitOn: () => fakeEvent(within({ '[data-question]': dd, 'article.card': card })),
  };
}

const settle = () => new Promise<void>((r) => setImmediate(r));

test('board script', async () => {
  // Push: the banner follows the stream, and a push waits while a reply form is open.
  const push = boardRig();
  push.sources[0].onerror();
  assert.equal(push.offline.hidden, false);
  push.sources[0].onmessage({ data: 'P' });
  assert.equal(push.offline.hidden, true);
  assert.equal(push.board.innerHTML, 'P');

  // Follow advice: posts the card's repo, plan and question, with the token, and shows the reply's lines.
  const follow = boardRig();
  follow.state.reply = { ok: true, said: 'answered 0001-a q1', steps: ['scripted x', 'start it yourself: selfwind act 0001-a x'] };
  follow.handlers.click(follow.clickOn(follow.follow));
  assert.equal(follow.posts.length, 1);
  assert.equal(follow.posts[0].url, '/answer');
  assert.equal(follow.posts[0].init.method, 'POST');
  assert.equal(follow.posts[0].init.headers['Content-Type'], 'application/json');
  assert.equal(follow.posts[0].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(follow.posts[0].init.body), { repo: 'C:\\r', plan: '0001-a', question: 'q1', accept: true });
  for (const b of follow.buttons) assert.equal(b.disabled, true);
  await settle();
  assert.equal(follow.said.textContent, 'answered 0001-a q1\nscripted x\nstart it yourself: selfwind act 0001-a x');
  assert.equal(follow.said.hidden, false);

  // Answer: the form opens with focus, a push waits, a refused reason shows, and a network failure shows its own line.
  const answer = boardRig();
  answer.sources[0].onmessage({ data: 'P' });
  answer.handlers.click(answer.clickOn(answer.open));
  assert.equal(answer.form.hidden, false);
  assert.equal(answer.textarea.focusCalls, 1);
  answer.sources[0].onmessage({ data: 'X' });
  assert.equal(answer.board.innerHTML, 'P');

  answer.textarea.value = 'no, later';
  answer.state.reply = { ok: false, reason: 'already answered: q1' };
  const submit = answer.submitOn();
  answer.handlers.submit(submit);
  assert.equal(submit.calls, 1);
  assert.equal(answer.posts.length, 1);
  const sent = JSON.parse(answer.posts[0].init.body);
  assert.deepEqual(sent, { repo: 'C:\\r', plan: '0001-a', question: 'q1', text: 'no, later' });
  assert.equal('accept' in sent, false);
  await settle();
  assert.equal(answer.refused.textContent, 'already answered: q1');
  assert.equal(answer.refused.hidden, false);
  assert.equal(answer.buttons.some((b: any) => b.disabled), false);

  answer.state.reject = true;
  answer.handlers.submit(answer.submitOn());
  await settle();
  assert.equal(answer.refused.textContent, 'The board cannot reach the daemon.');
  assert.equal(answer.refused.hidden, false);
  assert.equal(answer.buttons.some((b: any) => b.disabled), false);

  answer.handlers.click(answer.clickOn(answer.cancel));
  assert.equal(answer.form.hidden, true);
  assert.equal(answer.textarea.value, '');
  assert.equal(answer.board.innerHTML, 'X');

  // An answer that goes through: the form closes, the held push shows, and the reply's line shows.
  const through = boardRig();
  through.sources[0].onmessage({ data: 'X' });
  through.handlers.click(through.clickOn(through.open));
  through.sources[0].onmessage({ data: 'Y' });
  assert.equal(through.board.innerHTML, 'X');
  through.state.reply = { ok: true, said: 'answered 0001-a q1', steps: [] };
  through.handlers.submit(through.submitOn());
  await settle();
  assert.equal(through.form.hidden, true);
  assert.equal(through.board.innerHTML, 'Y');
  assert.equal(through.said.textContent, 'answered 0001-a q1');
});

function intakeRec(id: string, repo: string, state: Intake['state'], extra: Partial<Intake> = {}): Intake {
  return { id, repo, idea: `idea ${id}`, state, direction: null, correction: null, plans: [], reason: null, at: 0, ...extra };
}

// One direction as the panel shows it: its chip, its idea and its body.
function artOf(id: string, state: string, chip: number, name: string, body: string): string {
  return `<article class="direction" data-box data-intake="${id}" data-state="${state}"><p class="meta"><span class="chip chip-${chip}">${name}</span> <span class="id">${id}</span></p><p class="idea">idea ${id}</p>${body}<p class="refused" role="alert" hidden></p></article>`;
}

test('board intake panel', async () => {
  const repos: BoardRepo[] = [{ path: '/r/alpha', name: 'alpha', problem: null }, { path: '/r/b"eta', name: 'b"eta', problem: null }];
  const intakes: Intake[] = [
    intakeRec('111111111111', '/r/alpha', 'reading'),
    intakeRec('222222222222', '/r/b"eta', 'waiting', { direction: 'a <b> & c', reason: 'r1' }),
    intakeRec('333333333333', '/r/gone', 'failed', { reason: 'no such repo' }),
    intakeRec('444444444444', '/r/alpha', 'started', { plans: ['0007-x', '0008-y'] }),
    intakeRec('555555555555', '/r/alpha', 'writing'),
  ];
  const base = data(repos, []);
  const html = boardHtml({ ...base, intakes, intakeError: null }, null);
  const head = '<section class="intake" aria-label="New goal"><div class="new-goal" data-box><button type="button" class="new" data-act="new-goal">+ New goal</button><form class="goal-form" hidden><select name="repo" aria-label="Repo"><option value="/r/alpha">alpha</option><option value="/r/b&quot;eta">b&quot;eta</option></select><textarea name="idea" rows="4" aria-label="Your idea"></textarea><button type="submit" class="send">Show the direction</button> <button type="button" class="reply" data-act="new-cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></div>';
  const waitingBody = '<div class="direction-text">a &lt;b&gt; &amp; c</div><p class="note">r1</p><div class="actions"><button type="button" class="new" data-act="yes">Yes, start it</button> <button type="button" class="reply" data-act="correct">Correct it</button> <button type="button" class="reply" data-act="drop">Cancel</button></div><form class="correct-form" hidden><textarea name="correction" rows="3" aria-label="Your correction"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="correct-cancel">Cancel</button></form>';
  const directions = [
    artOf('111111111111', 'reading', 0, 'alpha', '<p class="progress">Reading the repo for the direction. This takes minutes, and you can close the page.</p><button type="button" class="reply" data-act="drop">Cancel</button>'),
    artOf('222222222222', 'waiting', 1, 'b&quot;eta', waitingBody),
    artOf('333333333333', 'failed', 0, 'gone', '<p class="note">no such repo</p><button type="button" class="reply" data-act="drop">Close</button>'),
    artOf('444444444444', 'started', 0, 'alpha', '<p class="progress">Started: 0007-x, 0008-y. They wait in Ready.</p><button type="button" class="reply" data-act="drop">Close</button>'),
    artOf('555555555555', 'writing', 0, 'alpha', '<p class="progress">Writing the goals.</p>'),
  ].join('');
  assert.ok(html.includes(head + directions + '</section><div class="lanes">'));

  // With a filter, the option of that repo is selected and only its directions show.
  const alpha = boardHtml({ ...base, intakes, intakeError: null }, '/r/alpha');
  assert.ok(alpha.includes('<option value="/r/alpha" selected>alpha</option>'));
  assert.equal(alpha.includes('data-intake="222222222222"'), false);
  assert.equal(alpha.includes('data-intake="333333333333"'), false);
  assert.ok(alpha.includes('data-intake="444444444444"'));

  // Without intakes: the section shows and holds no direction.
  const bare = boardHtml(base, null);
  assert.ok(bare.includes('<section class="intake" aria-label="New goal">'));
  assert.equal(bare.includes('<article class="direction"'), false);

  // A direction file that cannot be read: its problem stands right after the new-goal part.
  const broken = boardHtml({ ...base, intakes: [], intakeError: 'x<y' }, null);
  assert.ok(broken.includes('<p class="refused" role="alert" hidden></p></div><p class="problem">cannot read the directions: x&lt;y</p>'));

  // The chip of a direction is its repo's index modulo five: the sixth repo takes chip 0, and a repo not listed takes chip 0.
  const six: BoardRepo[] = [0, 1, 2, 3, 4, 5].map((n) => ({ path: `/r/n${n}`, name: `n${n}`, problem: null }));
  const wrapped = boardHtml({ ...base, repos: six, intakes: [intakeRec('666666666666', '/r/n5', 'reading'), intakeRec('777777777777', '/r/n4', 'reading'), intakeRec('888888888888', '/r/nope', 'reading')], intakeError: null }, null);
  assert.ok(wrapped.includes('<span class="chip chip-0">n5</span>'));
  assert.ok(wrapped.includes('<span class="chip chip-4">n4</span>'));
  assert.ok(wrapped.includes('<span class="chip chip-0">nope</span>'));

  // Every new CSS selector is in the page.
  const page = pageHtml('tok');
  for (const sel of ['.intake {', '.new {', '.goal-form, .correct-form {', 'select {', '.direction {', '.direction-text {', '.actions {']) {
    assert.ok(page.includes(sel), sel);
  }

  // boardData reads the directions from the home, and a broken file or list is reported apart.
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-intake-'));
  try {
    writeIntakes(home, intakes);
    const read = await boardData(home);
    assert.deepEqual(read.intakes, intakes);
    assert.equal(read.intakeError, null);

    writeFileSync(intakeFile(home), '{');
    const bad = await boardData(home);
    assert.deepEqual(bad.intakes, []);
    assert.equal(typeof bad.intakeError, 'string');
    assert.equal(bad.listError, null);
    assert.deepEqual(bad.cards, []);

    writeFileSync(reposFile(home), '{');
    writeIntakes(home, intakes);
    const noList = await boardData(home);
    assert.deepEqual(noList.intakes, intakes);
    assert.equal(noList.intakeError, null);
    assert.ok(noList.listError !== null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// A fake box of the page: its attributes, what its querySelector() and querySelectorAll('button') find.
function fakeBox(attrs: Record<string, string>, parts: Record<string, unknown>, buttons: unknown[]): any {
  const box = fakeNode(attrs);
  box.querySelector = (sel: string) => (sel in parts ? parts[sel] : null);
  box.querySelectorAll = (sel: string) => (sel === 'button' ? buttons : []);
  return box;
}

// The page's script with a new-goal box and a direction box, run as in boardRig.
function intakeRig(): any {
  const newForm = fakeNode();
  newForm.hidden = true;
  const newArea = fakeNode();
  const newSelect = fakeNode();
  newSelect.value = 'C:\\r';
  const newRefused = fakeNode();
  newRefused.hidden = true;
  const newGo = fakeNode({ 'data-act': 'new-goal' });
  const newSend = fakeNode();
  const newCancel = fakeNode({ 'data-act': 'new-cancel' });
  const newButtons = [newGo, newSend, newCancel];
  const newBox = fakeBox({}, { form: newForm, textarea: newArea, select: newSelect, '.refused': newRefused }, newButtons);

  const corrForm = fakeNode();
  corrForm.hidden = true;
  const corrArea = fakeNode();
  const dirRefused = fakeNode();
  dirRefused.hidden = true;
  const yes = fakeNode({ 'data-act': 'yes' });
  const correct = fakeNode({ 'data-act': 'correct' });
  const drop = fakeNode({ 'data-act': 'drop' });
  const corrSend = fakeNode();
  const corrCancel = fakeNode({ 'data-act': 'correct-cancel' });
  const dirButtons = [yes, correct, drop, corrSend, corrCancel];
  const dirBox = fakeBox({ 'data-intake': 'aaaaaaaaaaaa' }, { form: corrForm, textarea: corrArea, '.refused': dirRefused }, dirButtons);

  const board = fakeNode();
  const forms = [newForm, corrForm];
  board.querySelector = (sel: string) => (sel === 'form:not([hidden])' ? (forms.find((f) => !f.hidden) ?? null) : null);
  const handlers: Record<string, (e: any) => void> = {};
  board.addEventListener = (type: string, f: (e: any) => void) => { handlers[type] = f; };
  const offline = fakeNode();
  offline.hidden = true;
  const said = fakeNode();
  said.hidden = true;
  const elements: Record<string, unknown> = { board, offline, said };

  const sources: any[] = [];
  const posts: Array<{ url: string; init: any }> = [];
  const state: { reply: unknown; reject: boolean } = { reply: null, reject: false };
  const m = /<script>\n([\s\S]*)\n<\/script>/.exec(pageHtml('tok'));
  assert.ok(m !== null);
  const context = {
    document: {
      getElementById: (id: string) => elements[id] ?? null,
      querySelector: (sel: string) => (sel === 'meta[name="selfwind-token"]' ? { getAttribute: (n: string) => (n === 'content' ? 'tok' : null) } : null),
    },
    EventSource: function (this: any, url: string) { this.url = url; sources.push(this); },
    location: { search: '' },
    JSON,
    fetch: (url: string, init: unknown) => {
      posts.push({ url, init: init as any });
      return state.reject ? Promise.reject(new Error('down')) : Promise.resolve({ json: () => Promise.resolve(state.reply) });
    },
  };
  vm.runInNewContext(m[1], context);
  return {
    newBox, newForm, newArea, newSelect, newRefused, newGo, newCancel, newButtons,
    dirBox, corrForm, corrArea, dirRefused, yes, correct, drop, corrCancel, dirButtons,
    board, offline, said, handlers, sources, posts, state,
    onButton: (btn: unknown, box: unknown) => fakeEvent(within({ 'button[data-act]': btn, '[data-box]': box })),
    onSubmit: (box: unknown) => fakeEvent(within({ '[data-box]': box })),
  };
}

test('board intake script', async () => {
  // A new goal: the form opens with focus, a push waits while it is open, and the submit posts the repo and the idea.
  const goal = intakeRig();
  goal.handlers.click(goal.onButton(goal.newGo, goal.newBox));
  assert.equal(goal.newForm.hidden, false);
  assert.equal(goal.newArea.focusCalls, 1);
  goal.sources[0].onmessage({ data: 'X' });
  assert.equal(goal.board.innerHTML, '');
  goal.newArea.value = 'dark mode';
  goal.state.reply = { ok: true, said: 'reading r for the direction of aaaaaaaaaaaa', id: 'aaaaaaaaaaaa' };
  const submit = goal.onSubmit(goal.newBox);
  goal.handlers.submit(submit);
  assert.equal(submit.calls, 1);
  assert.equal(goal.posts.length, 1);
  assert.equal(goal.posts[0].url, '/intake');
  assert.equal(goal.posts[0].init.method, 'POST');
  assert.equal(goal.posts[0].init.headers['Content-Type'], 'application/json');
  assert.equal(goal.posts[0].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(goal.posts[0].init.body), { repo: 'C:\\r', idea: 'dark mode' });
  for (const b of goal.newButtons) assert.equal(b.disabled, true);
  await settle();
  assert.equal(goal.said.textContent, 'reading r for the direction of aaaaaaaaaaaa');
  assert.equal(goal.said.hidden, false);
  assert.equal(goal.newForm.hidden, true);
  assert.equal(goal.board.innerHTML, 'X');

  // Cancel on the new goal: the form closes, its text is cleared, and the held push shows.
  const cancelGoal = intakeRig();
  cancelGoal.handlers.click(cancelGoal.onButton(cancelGoal.newGo, cancelGoal.newBox));
  cancelGoal.newArea.value = 'half typed';
  cancelGoal.sources[0].onmessage({ data: 'Z' });
  cancelGoal.handlers.click(cancelGoal.onButton(cancelGoal.newCancel, cancelGoal.newBox));
  assert.equal(cancelGoal.newForm.hidden, true);
  assert.equal(cancelGoal.newArea.value, '');
  assert.equal(cancelGoal.board.innerHTML, 'Z');

  // Yes posts the id to the reply route.
  const yesRig = intakeRig();
  yesRig.state.reply = { ok: true, said: 'started', id: 'aaaaaaaaaaaa' };
  yesRig.handlers.click(yesRig.onButton(yesRig.yes, yesRig.dirBox));
  assert.equal(yesRig.posts.length, 1);
  assert.equal(yesRig.posts[0].url, '/intake/reply');
  assert.deepEqual(JSON.parse(yesRig.posts[0].init.body), { id: 'aaaaaaaaaaaa', yes: true });
  await settle();

  // Correct, then a submit with the correction: one preventDefault, and the correction posts to the reply route.
  const corr = intakeRig();
  corr.handlers.click(corr.onButton(corr.correct, corr.dirBox));
  assert.equal(corr.corrForm.hidden, false);
  assert.equal(corr.corrArea.focusCalls, 1);
  corr.corrArea.value = 'smaller';
  corr.state.reply = { ok: true, said: 'correcting', id: 'aaaaaaaaaaaa' };
  const corrSubmit = corr.onSubmit(corr.dirBox);
  corr.handlers.submit(corrSubmit);
  assert.equal(corrSubmit.calls, 1);
  assert.equal(corr.posts.length, 1);
  assert.equal(corr.posts[0].url, '/intake/reply');
  assert.deepEqual(JSON.parse(corr.posts[0].init.body), { id: 'aaaaaaaaaaaa', correction: 'smaller' });
  await settle();

  // Drop posts the id to the cancel route; a refused reply shows its reason and turns the buttons back on.
  const drop = intakeRig();
  drop.state.reply = { ok: false, reason: 'no direction aaaaaaaaaaaa' };
  drop.handlers.click(drop.onButton(drop.drop, drop.dirBox));
  assert.equal(drop.posts[0].url, '/intake/cancel');
  assert.deepEqual(JSON.parse(drop.posts[0].init.body), { id: 'aaaaaaaaaaaa' });
  await settle();
  assert.equal(drop.dirRefused.textContent, 'no direction aaaaaaaaaaaa');
  assert.equal(drop.dirRefused.hidden, false);
  assert.equal(drop.dirButtons.some((b: any) => b.disabled), false);

  // A rejected fetch shows the daemon line.
  const down = intakeRig();
  down.state.reject = true;
  down.handlers.click(down.onButton(down.drop, down.dirBox));
  await settle();
  assert.equal(down.dirRefused.textContent, 'The board cannot reach the daemon.');
  assert.equal(down.dirRefused.hidden, false);

  // Cancel on a correction: the form closes, its text is cleared, and the held push shows.
  const cc = intakeRig();
  cc.handlers.click(cc.onButton(cc.correct, cc.dirBox));
  cc.corrArea.value = 'z';
  cc.sources[0].onmessage({ data: 'Y' });
  assert.equal(cc.board.innerHTML, '');
  cc.handlers.click(cc.onButton(cc.corrCancel, cc.dirBox));
  assert.equal(cc.corrForm.hidden, true);
  assert.equal(cc.corrArea.value, '');
  assert.equal(cc.board.innerHTML, 'Y');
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
