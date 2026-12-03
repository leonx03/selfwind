import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import vm from 'node:vm';
import { boardData, boardHtml, cardsOf, escapeHtml, numberOf, pageHtml, progressOf, progressOfAsync, seatsHtml, titleOf } from '../src/board.ts';
import type { BoardData, BoardRepo, Card } from '../src/board.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import type { Held } from '../src/endpoint.ts';
import { reposFile, writeRepos } from '../src/repos.ts';
import { loadPlan } from '../src/plan.ts';
import { viewRepo } from '../src/overview.ts';
import type { RepoView } from '../src/overview.ts';
import { goalFile } from '../src/align.ts';
import type { SeatsView } from '../src/boardseats.ts';
import { age, clock } from '../src/readings.ts';
import { append, ledgerFile } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import { seatFile } from '../src/seats.ts';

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
  assert.ok(html.includes('<dt>&lt;b&gt;&amp;&quot;&#39;</dt>'));
  assert.ok(html.includes('<span class="rec">Advice:</span> Yes'));
  assert.ok(html.includes('<dt>Second?</dt>'));
  assert.ok(html.includes('<span class="rec">Advice:</span> No'));
  assert.equal(html.includes('q1: '), false);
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
  assert.ok(sections[0].includes('<article class="card" data-repo="/r/alpha" data-id="0001-a" data-state="Needs answer" tabindex="0">'));
  assert.ok(sections[0].includes('<span class="chip chip-0">alpha</span> <span class="id" title="0001-a">#1</span>'));
  assert.ok(sections[0].includes('<h3 class="title">Alpha question</h3>'));
  assert.ok(sections[0].includes('<p class="note">waits</p>'));
  assert.ok(sections[0].includes('<span class="count">1</span>'));
  assert.ok(sections[1].includes('<article class="card" data-repo="/r/alpha" data-id="0002-b" data-state="Ready" tabindex="0">'));
  assert.ok(sections[1].includes('<h3 class="title">Beta ready</h3>'));
  assert.ok(sections[1].includes('<span class="count">1</span>'));
  assert.ok(sections[2].includes('<article class="card" data-repo="/r/beta" data-id="0003-c" data-state="Building" tabindex="0">'));
  assert.ok(sections[2].includes('<span class="chip chip-1">beta</span> <span class="id" title="0003-c">#3</span>'));
  assert.ok(sections[2].includes('<p class="note">branch</p>'));
  assert.ok(sections[2].includes('<span class="count">1 at a time · 1</span>'));

  assert.ok(html.startsWith('<p data-pill hidden>daemon running · build 1/1</p>'));
  assert.ok(html.includes('<nav class="repos" aria-label="Repos"><a href="/" aria-current="page">All repos</a><a href="/?repo=%2Fr%2Falpha" title="/r/alpha">alpha</a><a href="/?repo=%2Fr%2Fbeta" title="/r/beta">beta</a></nav>'));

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
  assert.ok(one.match(/<section class="lane" data-lane="Building"><h2 class="head head-building"><span>Building<\/span> <span class="count">1 at a time · 0<\/span><\/h2><\/section>/) !== null);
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
    writeFileSync(join(dir, 'plans', '0007-g.md'), '# Bug: the cause\n\nText.\n');
    writeFileSync(join(dir, 'plans', '0008-h.goal.txt'), 'Bug: cards read Bug: only. Then more');
    assert.equal(titleOf(dir, '0007-g'), 'The cause');
    assert.equal(titleOf(dir, '0008-h'), 'Cards read Bug');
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
  assert.ok(html.includes('<dt>Which?</dt><dd><span class="rec">Advice:</span> Left</dd><dd class="answer" data-question="q1"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to q1"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>'));
  assert.ok(html.includes('<dt>Or?</dt><dd><span class="rec">Advice:</span> Right</dd><dd class="answer" data-question="a&lt;b"><button type="button" class="follow" data-act="follow">Follow advice</button> <button type="button" class="reply" data-act="open">Answer</button><form class="reply-form" hidden><textarea name="text" rows="3" aria-label="Your answer to a&lt;b"></textarea><button type="submit" class="send">Send</button> <button type="button" class="reply" data-act="cancel">Cancel</button></form><p class="refused" role="alert" hidden></p></dd>'));

  const ready = boardHtml(data(repos, [card('/r/alpha', '0002-b', 'Ready'), card('/r/alpha', '0003-c', 'Building')]), null);
  assert.equal(ready.includes('<button'), false);
  const bare = boardHtml(data(repos, [card('/r/alpha', '0004-d', 'Needs answer')]), null);
  assert.equal(bare.includes('<button'), false);

  const page = pageHtml('t&k');
  assert.ok(page.includes('<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="selfwind-token" content="t&amp;k">'));
  const off = page.indexOf('<p id="offline"');
  const said = page.indexOf('<div id="said" class="said" role="status" hidden></div>');
  assert.ok(off > 0 && said > page.indexOf('</p>', off) && said < page.indexOf('<main'));

  for (const sel of ['.answer {', '.answer form {', '.follow, .send {', '.reply {', 'textarea {', 'button:disabled {', '.refused {', '.said {']) {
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
    setAttribute(name: string, value: string) { attrs[name] = value; },
    removeAttribute(name: string) { delete attrs[name]; },
    focus() { this.focusCalls += 1; },
    listeners: {} as Record<string, (e: any) => void>,
    addEventListener(type: string, f: (e: any) => void) { this.listeners[type] = f; },
  };
}

// An element the script makes: its children, and its text, which drops the children when set to ''.
function domNode(): any {
  const node: any = fakeNode();
  let text = '';
  node.kids = [];
  node.appendChild = (c: any) => { node.kids.push(c); return c; };
  Object.defineProperty(node, 'textContent', {
    get: () => text,
    set: (v: string) => { text = v; if (v === '') node.kids.length = 0; },
    configurable: true,
  });
  return node;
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
  const pillNode = fakeNode();
  board.querySelector = (sel: string) => (sel === '[data-pill]' ? pillNode : (sel === 'form:not([hidden])' && !form.hidden ? form : null));
  const handlers: Record<string, (e: any) => void> = {};
  board.addEventListener = (type: string, f: (e: any) => void) => { handlers[type] = f; };
  const cards: any[] = [];
  board.querySelectorAll = (sel: string) => (sel === 'article.card' ? cards : []);
  const panel = fakeNode();
  panel.hidden = false;
  const panelHandlers: Record<string, (e: any) => void> = {};
  panel.addEventListener = (type: string, f: (e: any) => void) => { panelHandlers[type] = f; };
  const planBody = fakeNode();
  // The panel's body: its forms and its toggles are found by selector, and a body names its toggles by data-keep.
  const planForms: any[] = [];
  planBody.querySelector = (sel: string) => (sel === 'form:not([hidden])' ? planForms.find((f) => !f.hidden) ?? null : null);
  planBody.details = [] as any[];
  planBody.querySelectorAll = (sel: string) => (sel === 'details[data-keep]' ? planBody.details : []);
  let planHtml = '';
  Object.defineProperty(planBody, 'innerHTML', {
    get: () => planHtml,
    set: (v: string) => {
      planHtml = v;
      planBody.details = [...v.matchAll(/data-keep="(\w+)"/g)].map((m) => {
        const d = fakeNode({ 'data-keep': m[1] });
        d.open = false;
        return d;
      });
    },
    configurable: true,
  });
  const offline = fakeNode();
  offline.hidden = true;
  const said = fakeNode();
  said.hidden = true;
  const newGoal = fakeNode();
  const intakeSection = fakeNode();
  intakeSection.hidden = true;
  const intakeForm = fakeNode();
  intakeForm.hidden = true;
  const intakeSelect = domNode();
  const intakeIdea = fakeNode();
  const intakeRefused = fakeNode();
  intakeRefused.hidden = true;
  intakeForm.querySelector = (sel: string) => ({ select: intakeSelect, textarea: intakeIdea, '.refused': intakeRefused } as Record<string, unknown>)[sel] ?? null;
  const intakeCancel = fakeNode();
  const intakeList = domNode();
  const pillBox = fakeNode();
  const pillText = fakeNode();
  const planClose = fakeNode();
  planClose.hidden = true;
  const elements: Record<string, unknown> = {
    board, offline, said, plan: panel, 'plan-body': planBody, pill: pillBox, 'pill-text': pillText, 'plan-close': planClose,
    'new-goal': newGoal, intake: intakeSection, 'intake-form': intakeForm, 'intake-cancel': intakeCancel, 'intake-list': intakeList,
  };

  const sources: any[] = [];
  const posts: Array<{ url: string; init: any }> = [];
  const intakePosts: Array<{ url: string; init: any }> = [];
  const plans: Array<{ url: string; count: number }> = [];
  const heldPlans: any[] = [];
  const timers: Array<{ f: () => void; ms: number }> = [];
  const timeouts: Array<{ f: () => void; ms: number }> = [];
  const state: { reply: unknown; reject: boolean; plan: unknown; intake: Record<string, unknown>; intakeReject: boolean } = {
    reply: null, reject: false, plan: { ok: true, body: '' },
    intake: { '/intake/list': { ok: true, repos: [], intakes: [] } }, intakeReject: false,
  };
  const page = pageHtml('tok');
  const m = /<script>\n([\s\S]*)\n<\/script>/.exec(page);
  assert.ok(m !== null);
  const context = {
    document: {
      getElementById: (id: string) => elements[id] ?? null,
      querySelector: (sel: string) => (sel === 'meta[name="selfwind-token"]' ? { getAttribute: (n: string) => (n === 'content' ? 'tok' : null) } : null),
      createElement: (tag: string) => { const n = domNode(); n.tag = tag; return n; },
    },
    EventSource: function (this: any, url: string) { this.url = url; sources.push(this); },
    location: { search: '' },
    JSON,
    setInterval: (f: () => void, ms: number) => { timers.push({ f, ms }); },
    setTimeout: (f: () => void, ms: number) => { timeouts.push({ f, ms }); },
    fetch: (...args: any[]) => {
      if (String(args[0]).startsWith('/plan')) {
        plans.push({ url: args[0], count: args.length });
        const plan = state.plan as any;
        if (plan === 'reject') return Promise.reject(new Error('down'));
        if (plan === 'hold') return new Promise((resolve) => { heldPlans.push(resolve); });
        return Promise.resolve({ ok: plan.ok, text: () => Promise.resolve(plan.body) });
      }
      if (String(args[0]).startsWith('/intake/')) {
        intakePosts.push({ url: args[0], init: args[1] as any });
        if (state.intakeReject) return Promise.reject(new Error('down'));
        const reply = args[0] in state.intake ? state.intake[args[0]] : { ok: true };
        return Promise.resolve({ json: () => Promise.resolve(reply) });
      }
      posts.push({ url: args[0], init: args[1] as any });
      return state.reject ? Promise.reject(new Error('down')) : Promise.resolve({ json: () => Promise.resolve(state.reply) });
    },
  };
  vm.runInNewContext(m[1], context);
  return {
    card, form, textarea, refused, follow, open, cancel, buttons, dd, board, offline, said, pillNode, pillBox, pillText, planClose,
    handlers, sources, posts, state, cards, panel, panelHandlers, planBody, planForms, plans, heldPlans, timers,
    newGoal, intakeSection, intakeForm, intakeSelect, intakeIdea, intakeRefused, intakeCancel, intakeList, intakePosts, timeouts,
    run: context as any,
    clickOn: (btn: unknown) => fakeEvent(within({ 'button[data-act]': btn, '[data-question]': dd, '[data-repo]': card, 'article.card': card })),
    submitOn: () => fakeEvent(within({ '[data-question]': dd, '[data-repo]': card, 'article.card': card })),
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

test('board panel', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const html = boardHtml(data(repos, [card('/r/alpha', '0001-a', 'Needs answer'), card('/r/alpha', '0002-b', 'Ready'), card('/r/alpha', '0003-c', 'Building')]), null);
  const opens = html.match(/<article class="card"[^>]*>/g) ?? [];
  assert.equal(opens.length, 3);
  for (const open of opens) assert.match(open, / tabindex="0">$/);

  const page = pageHtml('tok');
  assert.ok(page.includes([
    '<div class="view">',
    '<main id="board"><p class="empty">Loading the board…</p></main>',
    '<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div></aside>',
    '</div>',
  ].join('\n')));

  const lines = page.split('\n');
  const css = [
    `.card { background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; box-shadow: 5px 5px 0 #0E0C24; cursor: pointer; }`,
    `.card[aria-current="true"] { border-color: var(--yellow); }`,
    `.view { display: flex; flex-wrap: wrap; gap: 24px 22px; align-items: stretch; }`,
    `#board { display: contents; }`,
    `#board > * { flex: 1 1 100%; min-width: 0; }`,
    `#board > .seats { flex: 1 1 300px; order: 2; }`,
    `.plan { flex: 999 1 520px; order: 1; min-width: 0; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #0E0C24; display: flex; flex-direction: column; gap: 12px; max-height: 80vh; overflow-y: auto; overflow-wrap: anywhere; }`,
    `.plan-title { font-size: 20px; font-weight: 800; margin: 0; }`,
    `.plan-meta { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }`,
    `.numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin: 0; }`,
    `.num dt { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }`,
    `.num dd { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 18px; font-weight: 600; color: var(--text); margin: 0; }`,
    `.none, .from { color: var(--muted); font-size: 13px; margin: 0; }`,
    `.checkpoints { margin: 0; padding-left: 20px; }`,
    `.cp-state { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; }`,
    `.checkpoints li[data-status="done"] .cp-state { color: var(--green); }`,
    `.md { font-size: 14px; }`,
    `.md code { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; }`,
    `.md pre { background: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 8px; font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; max-height: 16em; }`,
  ];
  assert.equal(css.length, 19);
  for (const line of css) assert.equal(lines.filter((l) => l === line).length, 1, line);
  assert.equal(lines.filter((l) => l.startsWith('.plan {')).length, 1);
});

const PICK = 'Pick a card to see its plan here.';

function cardA(): any { return fakeNode({ 'data-repo': 'C:\\r', 'data-id': '0001-a' }); }
function cardB(): any { return fakeNode({ 'data-repo': 'C:\\r', 'data-id': '0002-b' }); }

test('board select', async () => {
  // No pick: a push shows its text and rings nothing, and the interval fetches nothing.
  const idle = boardRig();
  const a0 = cardA();
  idle.cards.push(a0);
  idle.sources[0].onmessage({ data: 'Q' });
  assert.equal(idle.board.innerHTML, 'Q');
  assert.equal(a0.getAttribute('aria-current'), null);
  idle.timers[0].f();
  assert.equal(idle.plans.length, 0);

  // Click: rings the card, shows the panel, fetches its plan, and an ok reply shows as HTML.
  const click = boardRig();
  const a = cardA();
  click.cards.push(a);
  click.state.plan = { ok: true, body: '<h2>T</h2>' };
  click.handlers.click(fakeEvent(within({ 'article.card': a })));
  assert.equal(a.getAttribute('aria-current'), 'true');
  assert.equal(click.panel.hidden, false);
  assert.equal(click.planClose.hidden, false);
  assert.deepEqual(click.plans, [{ url: '/plan?repo=C%3A%5Cr&id=0001-a', count: 1 }]);
  await settle();
  assert.equal(click.planBody.innerHTML, '<h2>T</h2>');

  // Refusal: a reply that is not ok shows as text, and a network failure shows its own line.
  const refused = boardRig();
  const r1 = cardA();
  refused.cards.push(r1);
  refused.state.plan = { ok: false, body: 'not on the board: 0001-a' };
  refused.handlers.click(fakeEvent(within({ 'article.card': r1 })));
  await settle();
  assert.equal(refused.planBody.textContent, 'not on the board: 0001-a');
  const down = boardRig();
  const d1 = cardA();
  down.cards.push(d1);
  down.state.plan = 'reject';
  down.handlers.click(fakeEvent(within({ 'article.card': d1 })));
  await settle();
  assert.equal(down.planBody.textContent, 'The board cannot reach the daemon.');

  // No selection: a button posts as before, and a question selects nothing.
  const none = boardRig();
  const n = cardA();
  none.cards.push(n);
  none.state.reply = { ok: true, said: 'answered 0001-a q1', steps: [] };
  none.handlers.click(none.clickOn(none.follow));
  assert.equal(none.posts.length, 1);
  none.handlers.click(fakeEvent(within({ '[data-question]': none.dd, 'article.card': n })));
  assert.equal(none.plans.length, 0);
  assert.equal(n.getAttribute('aria-current'), null);
  assert.equal(none.posts.length, 1);

  // Keys: Enter on the card itself rings it; other keys, and Enter inside a card, do nothing.
  const keys = boardRig();
  const k1 = cardA();
  const k2 = cardB();
  keys.cards.push(k1, k2);
  keys.handlers.click(fakeEvent(within({ 'article.card': k1 })));
  assert.equal(keys.plans.length, 1);
  k2.closest = within({ 'article.card': k2 }).closest;
  const other = fakeEvent(k2);
  other.key = 'a';
  keys.handlers.keydown(other);
  assert.equal(other.calls, 0);
  assert.equal(keys.plans.length, 1);
  const inner = fakeNode();
  inner.closest = within({ 'article.card': k2 }).closest;
  const innerEnter = fakeEvent(inner);
  innerEnter.key = 'Enter';
  keys.handlers.keydown(innerEnter);
  assert.equal(innerEnter.calls, 0);
  assert.equal(keys.plans.length, 1);
  const enter = fakeEvent(k2);
  enter.key = 'Enter';
  keys.handlers.keydown(enter);
  assert.equal(enter.calls, 1);
  assert.equal(k2.getAttribute('aria-current'), 'true');
  assert.equal(k1.getAttribute('aria-current'), null);
  assert.equal(keys.plans.length, 2);

  // Stale reply: A's reply arrives after B was selected, and changes nothing.
  const stale = boardRig();
  const s1 = cardA();
  const s2 = cardB();
  stale.cards.push(s1, s2);
  stale.state.plan = 'hold';
  stale.handlers.click(fakeEvent(within({ 'article.card': s1 })));
  stale.handlers.click(fakeEvent(within({ 'article.card': s2 })));
  assert.equal(stale.heldPlans.length, 2);
  stale.heldPlans[0]({ ok: true, text: () => Promise.resolve('<p>old</p>') });
  await settle();
  assert.equal(stale.planBody.innerHTML, '');
  assert.equal(stale.planBody.textContent, 'Loading the plan…');

  // Stale failure: A's request fails after B was selected, and its line does not show.
  const failing = boardRig();
  const f1 = cardA();
  const f2 = cardB();
  failing.cards.push(f1, f2);
  failing.state.plan = 'hold';
  failing.handlers.click(fakeEvent(within({ 'article.card': f1 })));
  failing.handlers.click(fakeEvent(within({ 'article.card': f2 })));
  failing.heldPlans[0](Promise.reject(new Error('down')));
  await settle();
  assert.equal(failing.planBody.textContent, 'Loading the plan…');
  assert.equal(failing.planBody.innerHTML, '');

  // Push: the selected plan's new card is rung and fetched; an empty list clears the choice and the panel stays.
  const push = boardRig();
  const p1 = cardB();
  push.cards.push(p1);
  push.state.plan = { ok: true, body: '<p>b</p>' };
  push.handlers.click(fakeEvent(within({ 'article.card': p1 })));
  const p2 = cardB();
  push.cards.length = 0;
  push.cards.push(p2);
  push.sources[0].onmessage({ data: 'R' });
  assert.equal(p2.getAttribute('aria-current'), 'true');
  assert.equal(p1.getAttribute('aria-current'), null);
  assert.equal(push.plans.length, 2);
  assert.deepEqual(push.plans[1], { url: '/plan?repo=C%3A%5Cr&id=0002-b', count: 1 });
  push.cards.length = 0;
  push.sources[0].onmessage({ data: 'S' });
  assert.equal(push.panel.hidden, false);
  assert.equal(push.planBody.textContent, PICK);
  assert.equal(push.planClose.hidden, true);
  assert.equal(push.plans.length, 2);

  // Interval: every 10 s it fetches the selected plan.
  const timer = boardRig();
  assert.equal(timer.timers.length, 1);
  assert.equal(timer.timers[0].ms, 10000);
  const t1 = cardA();
  timer.cards.push(t1);
  timer.handlers.click(fakeEvent(within({ 'article.card': t1 })));
  timer.timers[0].f();
  assert.equal(timer.plans.length, 2);

  // Close: the button clears the choice, unrings the card, asks for a card again, and stops the interval.
  const close = boardRig();
  const c1 = cardB();
  close.cards.push(c1);
  close.state.plan = { ok: true, body: '<h2>B</h2>' };
  close.handlers.click(fakeEvent(within({ 'article.card': c1 })));
  await settle();
  assert.equal(close.planBody.innerHTML, '<h2>B</h2>');
  close.panelHandlers.click(fakeEvent(within({ 'button[data-act="close"]': fakeNode({ 'data-act': 'close' }) })));
  assert.equal(close.panel.hidden, false);
  assert.equal(c1.getAttribute('aria-current'), null);
  assert.equal(close.planBody.textContent, PICK);
  assert.equal(close.planClose.hidden, true);
  const before = close.plans.length;
  close.timers[0].f();
  assert.equal(close.plans.length, before);
});

test('board gap', () => {
  const page = pageHtml('tok').split('\n');
  for (const line of [
    '.view { display: flex; flex-wrap: wrap; gap: 24px 22px; align-items: stretch; }',
    '#board { display: contents; }',
    '#board > * { flex: 1 1 100%; min-width: 0; }',
    '#board > .seats { flex: 1 1 300px; order: 2; }',
  ]) assert.equal(page.filter((l) => l === line).length, 1, line);
  const plan = page.find((l) => l.startsWith('.plan {')) ?? '';
  assert.ok(plan.includes('flex: 999 1 520px; order: 1;'), plan);
});

test('board look one', () => {
  const page = pageHtml('tok').split('\n');
  const lines = [
    '.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }',
    '.top-side { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }',
    ".pill { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; background: var(--card); border: 3px solid var(--text); border-radius: 10px; padding: 8px 12px; display: flex; gap: 8px; align-items: center; }",
    '.pill[data-off] .dot { background: var(--coral); }',
    ".new-goal { font-family: 'Rubik', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; box-shadow: 4px 4px 0 var(--coral); }",
    ".plan-label { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 11px; color: var(--muted); margin: 0; }",
    '#plan-close { align-self: flex-start; }',
    '.seats { background: var(--card); border: 3px solid var(--text); border-radius: 12px; box-shadow: 6px 6px 0 #0E0C24; padding: 18px; display: flex; flex-direction: column; gap: 12px; }',
    '.seats-title { font-size: 18px; font-weight: 800; margin: 0; }',
    '.seat { display: flex; flex-direction: column; gap: 5px; }',
    ".seat-line { display: flex; justify-content: space-between; gap: 8px; font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; margin: 0; }",
    '.seat-week { color: var(--muted); }',
    '.bar-thin { height: 10px; border-width: 2px; }',
    '.seats-note { font-size: 12px; color: var(--muted); line-height: 1.4; margin: 0; }',
  ];
  for (const line of lines) assert.equal(page.filter((l) => l === line).length, 1, line);
  // The header row: the brand, then the daemon pill and the New goal button, each line once.
  const header = [
    '<header class="top">',
    '<h1 class="brand">selfwind</h1>',
    '<div class="top-side"><span id="pill" class="pill"><span class="dot"></span><span id="pill-text">daemon running</span></span><button type="button" id="new-goal" class="new-goal">+ New goal</button></div>',
    '</header>',
  ];
  for (const line of header) assert.equal(page.filter((l) => l === line).length, 1, line);
  const barAt = page.findIndex((l) => l.startsWith('.bar {'));
  assert.ok(barAt >= 0 && page.indexOf('.bar-thin { height: 10px; border-width: 2px; }') > barAt);
  assert.ok(page.find((l) => l.startsWith('.plan-meta {'))?.includes('font-size: 11px'));
  assert.equal(page.includes('.actions { margin: 0; }'), false);
});

test('board now building', () => {
  const root = makeRepo();
  try {
    const repo = { path: root, branch: 'main' };
    const ready = (): RepoView => ({ repo, branch: 'main', error: null, plans: [{ id: '0001-a', state: 'Ready', note: '', questions: [] }] });
    const named = cardsOf(ready(), `${root} 0001-a pid 5`);
    assert.equal(named[0].state, 'Building');
    assert.equal(named[0].now, true);
    assert.equal(cardsOf(ready(), null)[0].state, 'Ready');
    assert.equal(cardsOf(ready(), null)[0].now, false);
    const asked: RepoView = { repo, branch: 'main', error: null, plans: [{ id: '0001-a', state: 'Needs answer', note: '', questions: [] }] };
    assert.equal(cardsOf(asked, `${root} 0001-a pid 5`)[0].state, 'Needs answer');

    const html = boardHtml(data([{ path: root, name: 'x', problem: null }], named, `${root} 0001-a pid 5`), null);
    assert.ok(html.includes('<section class="lane" data-lane="Building"><h2 class="head head-building"><span>Building</span> <span class="count">1 at a time · 1</span></h2>'), html);
    assert.ok(html.includes('<section class="lane" data-lane="Ready"><h2 class="head head-ready"><span>Ready</span> <span class="count">0</span></h2>'), html);
    assert.ok(html.includes('on the line now'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('board pill text', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const head = (builder: string | null) => boardHtml(data(repos, [], builder), null);
  assert.ok(head('C:\\r 0001-a pid 5').startsWith('<p data-pill hidden>daemon running · build 1/1</p>'));
  assert.ok(head('').startsWith('<p data-pill hidden>daemon running · build 1/1</p>'));
  assert.ok(head(null).startsWith('<p data-pill hidden>daemon running · build 0/1</p>'));
  assert.equal(head(null).includes('<header'), false);
});

test('board pill script', () => {
  const r = boardRig();
  r.pillNode.textContent = 'daemon running · build 1/1';
  r.sources[0].onerror();
  assert.equal(r.pillText.textContent, 'daemon not reachable');
  assert.equal(r.pillBox.getAttribute('data-off'), '');
  r.sources[0].onmessage({ data: 'P' });
  assert.equal(r.pillText.textContent, 'daemon running · build 1/1');
  assert.equal(r.pillBox.getAttribute('data-off'), null);
});

test('board below', () => {
  const page = pageHtml('tok');
  assert.ok(page.includes('<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div></aside>'));

  const r = boardRig();
  const a = cardA();
  r.cards.push(a);
  r.state.plan = { ok: true, body: '<p>a</p>' };
  r.handlers.click(fakeEvent(within({ 'article.card': a })));
  assert.equal(r.planClose.hidden, false);
  r.panelHandlers.click(fakeEvent(within({ 'button[data-act="close"]': fakeNode({ 'data-act': 'close' }) })));
  assert.equal(r.panel.hidden, false);
  assert.equal(r.planBody.textContent, PICK);
  assert.equal(r.planClose.hidden, true);
  assert.equal(a.getAttribute('aria-current'), null);

  // A push with no matching card does the same.
  const p = boardRig();
  const b = cardB();
  p.cards.push(b);
  p.handlers.click(fakeEvent(within({ 'article.card': b })));
  p.cards.length = 0;
  p.sources[0].onmessage({ data: 'S' });
  assert.equal(p.panel.hidden, false);
  assert.equal(p.planBody.textContent, PICK);
  assert.equal(p.planClose.hidden, true);

  // In the fragment with seats, the seats come after the lanes.
  const withSeats = boardHtml({ ...data([{ path: '/r/alpha', name: 'alpha', problem: null }], [], null, null), seats: { now: 1, error: null, seats: [] } }, null);
  assert.ok(withSeats.indexOf('<section class="seats"') > withSeats.indexOf('<div class="lanes">'));
});

const RUNNING_LINE = 'The intake reads the repo. This takes minutes; you can close the page and come back.';

// An intake record as the daemon lists it, with the fields of the record and the given changes.
function intakeRec(over: Record<string, unknown>): any {
  return { id: 'x', repo: 'C:\\r', idea: 'an idea', state: 'running', direction: null, answer: null, plans: [], error: null, at: 1, ...over };
}

test('board new goal', () => {
  const page = pageHtml('tok');
  assert.ok(page.includes('<button type="button" id="new-goal" class="new-goal">+ New goal</button>'));

  const said = page.indexOf('<div id="said" class="said" role="status" hidden></div>');
  const section = page.indexOf('<section id="intake" class="intake" aria-label="New goal" hidden>');
  const view = page.indexOf('<div class="view">');
  assert.ok(said > 0 && section > said && view > section);
  const form = page.indexOf('<form id="intake-form" hidden>');
  assert.ok(form > section && form < view);
  for (const part of [
    '<select name="repo" aria-label="Repo"></select>',
    '<textarea id="intake-idea" name="idea" rows="4"></textarea>',
    '<button type="submit" class="send">Show the direction</button>',
    '<button type="button" id="intake-cancel" class="reply">Cancel</button>',
    '<p class="refused" role="alert" hidden></p>',
    '<div id="intake-list"></div>',
  ]) assert.ok(page.includes(part), part);
  assert.ok(page.includes('<form id="intake-form" hidden><h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>'));
  assert.ok(page.indexOf('<label class="hint" for="intake-idea">') < page.indexOf('<textarea id="intake-idea"'));
  assert.ok(page.indexOf('<p class="refused" role="alert" hidden></p>') < page.indexOf('</form>'));
  assert.ok(page.indexOf('<div id="intake-list"></div>') < page.indexOf('</section>'));

  assert.ok(page.includes('.new-goal { font-family'));
  assert.match(page, /\.intake \{ background: var\(--card\);[^}]*box-shadow: 6px 6px 0 var\(--yellow\);/);
  assert.match(page, /\.direction \{[^}]*white-space: pre-line;[^}]*\}/);
  assert.match(page, /\.direction \{[^}]*'Rubik'[^}]*sans-serif/);
  assert.equal((page.match(/https?:\/\//g) ?? []).length, 1);
});

test('board intake script', async () => {
  const r = boardRig();
  const posted = (url: string) => r.intakePosts.filter((p: any) => p.url === url);
  const btn = (box: any, label: string) => box.kids.find((k: any) => k.tag === 'button' && k.textContent === label);

  // The repo list fills the picker while the form is hidden.
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [] };
  r.run.listIntakes();
  await settle();
  assert.equal(r.intakeSelect.kids.length, 1);
  assert.equal(r.intakeSelect.kids[0].value, 'C:\\r');
  assert.equal(r.intakeSelect.kids[0].textContent, 'r');
  assert.equal(r.intakeSection.hidden, true);

  // + New goal shows the form and the section; Cancel hides the form, clears the idea and posts nothing.
  r.newGoal.listeners.click({});
  assert.equal(r.intakeForm.hidden, false);
  assert.equal(r.intakeSection.hidden, false);
  r.intakeIdea.value = 'a thing';
  const before = r.intakePosts.length;
  r.intakeCancel.listeners.click({});
  assert.equal(r.intakeForm.hidden, true);
  assert.equal(r.intakeIdea.value, '');
  assert.equal(r.intakeSection.hidden, true);
  assert.equal(r.intakePosts.length, before);

  // Show the direction posts the repo and the idea with the token; a refusal shows its reason in the form.
  r.newGoal.listeners.click({});
  r.intakeSelect.value = 'C:\\r';
  r.intakeIdea.value = 'a thing';
  r.state.intake['/intake/new'] = { ok: false, reason: 'not a listed repo: x' };
  const refusedSubmit = fakeEvent({});
  r.intakeForm.listeners.submit(refusedSubmit);
  await settle();
  assert.equal(refusedSubmit.calls, 1);
  const sent = posted('/intake/new')[0];
  assert.equal(sent.init.method, 'POST');
  assert.equal(sent.init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(sent.init.body), { repo: 'C:\\r', idea: 'a thing' });
  assert.equal(r.intakeRefused.textContent, 'not a listed repo: x');
  assert.equal(r.intakeRefused.hidden, false);
  assert.equal(r.intakeForm.hidden, false);

  // An accepted idea hides the form, clears it, and shows the running record.
  r.state.intake['/intake/new'] = { ok: true, intake: intakeRec({ id: 'a1' }) };
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [intakeRec({ id: 'a1', state: 'running' })] };
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  assert.equal(r.intakeForm.hidden, true);
  assert.equal(r.intakeIdea.value, '');
  assert.equal(r.intakeList.kids.length, 1);
  assert.equal(r.intakeList.kids[0].getAttribute('data-intake'), 'a1');
  assert.ok(r.intakeList.kids[0].kids.some((k: any) => k.textContent === RUNNING_LINE));

  // A waiting direction: Yes, start it posts its id; Correct it opens a field whose Send posts the text.
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [intakeRec({ id: 'b2', state: 'waiting', direction: 'Goal: z\nIn: y' })] };
  r.run.listIntakes();
  await settle();
  const wait = r.intakeList.kids[0];
  assert.equal(wait.kids.find((k: any) => k.className === 'direction').textContent, 'Goal: z\nIn: y');
  assert.ok(btn(wait, 'Yes, start it') && btn(wait, 'Correct it') && btn(wait, 'Cancel'));
  r.state.intake['/intake/yes'] = { ok: true, intake: intakeRec({ id: 'b2', state: 'writing' }) };
  btn(wait, 'Yes, start it').listeners.click({});
  await settle();
  assert.deepEqual(JSON.parse(posted('/intake/yes')[0].init.body), { id: 'b2' });

  const correct = wait.kids.find((k: any) => k.className === 'correct');
  assert.equal(correct.hidden, true);
  btn(wait, 'Correct it').listeners.click({});
  assert.equal(correct.hidden, false);
  correct.kids.find((k: any) => k.tag === 'textarea').value = 'use the old API';
  btn(correct, 'Send').listeners.click({});
  await settle();
  assert.deepEqual(JSON.parse(posted('/intake/yes')[1].init.body), { id: 'b2', correction: 'use the old API' });

  // A refused yes shows its reason on its record; a network failure shows its own line.
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [intakeRec({ id: 'b2', state: 'waiting', direction: 'Goal: z' })] };
  r.run.listIntakes();
  await settle();
  const again = r.intakeList.kids[0];
  r.state.intake['/intake/yes'] = { ok: false, reason: 'the intake b2 does not wait for a yes' };
  btn(again, 'Yes, start it').listeners.click({});
  await settle();
  const line = again.kids[again.kids.length - 1];
  assert.equal(line.textContent, 'the intake b2 does not wait for a yes');
  assert.equal(line.hidden, false);
  r.state.intakeReject = true;
  btn(again, 'Cancel').listeners.click({});
  await settle();
  assert.equal(line.textContent, 'The board cannot reach the daemon.');
  r.state.intakeReject = false;
  assert.deepEqual(JSON.parse(posted('/intake/cancel')[0].init.body), { id: 'b2' });

  // Cancel on a waiting record posts its id; a started intake names its plans.
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [intakeRec({ id: 'b2', state: 'started', plans: ['0040-a', '0041-b'] })] };
  r.run.listIntakes();
  await settle();
  assert.ok(r.intakeList.kids[0].kids.some((k: any) => k.textContent === 'Started 0040-a, 0041-b: the new cards are in Ready.'));
  const dismissBefore = posted('/intake/cancel').length;
  btn(r.intakeList.kids[0], 'Dismiss').listeners.click({});
  await settle();
  const dismissed = posted('/intake/cancel');
  assert.equal(dismissed.length, dismissBefore + 1);
  assert.deepEqual(JSON.parse(dismissed[dismissed.length - 1].init.body), { id: 'b2' });

  // A waiting intake's Cancel posts its id to cancel.
  const repoOf = [{ path: 'C:\\r', name: 'r' }];
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'e5', state: 'waiting', direction: 'Goal: q' })] };
  r.run.listIntakes();
  await settle();
  const cancelBefore = posted('/intake/cancel').length;
  btn(r.intakeList.kids[0], 'Cancel').listeners.click({});
  await settle();
  const cancelled = posted('/intake/cancel');
  assert.equal(cancelled.length, cancelBefore + 1);
  assert.deepEqual(JSON.parse(cancelled[cancelled.length - 1].init.body), { id: 'e5' });

  // While a correction is open, a list that arrives is kept; Cancel on the correction draws the newest one.
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'h8', state: 'waiting', direction: 'Goal: one' })] };
  r.run.listIntakes();
  await settle();
  const open = r.intakeList.kids[0];
  btn(open, 'Correct it').listeners.click({});
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'h8', state: 'waiting', direction: 'Goal: two' })] };
  r.run.listIntakes();
  await settle();
  assert.equal(r.intakeList.kids[0], open);
  assert.equal(open.kids.find((k: any) => k.className === 'direction').textContent, 'Goal: one');
  const openCorrect = open.kids.find((k: any) => k.className === 'correct');
  assert.equal(openCorrect.hidden, false);
  btn(openCorrect, 'Cancel').listeners.click({});
  assert.equal(r.intakeList.kids[0].kids.find((k: any) => k.className === 'direction').textContent, 'Goal: two');

  // A writing intake shows its line; with the form shut, the section shows while a record exists and hides with none.
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'g7', state: 'writing' })] };
  r.run.listIntakes();
  await settle();
  assert.ok(r.intakeList.kids[0].kids.some((k: any) => k.textContent === 'Writing the goals…'));
  assert.equal(r.intakeForm.hidden, true);
  assert.equal(r.intakeSection.hidden, false);
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [] };
  r.run.listIntakes();
  await settle();
  assert.equal(r.intakeList.kids.length, 0);
  assert.equal(r.intakeSection.hidden, true);
});

test('board intake poll', async () => {
  const r = boardRig();
  await settle();
  assert.equal(r.intakePosts.length, 1);
  assert.equal(r.intakePosts[0].url, '/intake/list');
  assert.equal(r.timeouts.length, 1);
  assert.equal(r.timeouts[0].ms, 5000);

  r.timeouts[0].f();
  await settle();
  assert.equal(r.intakePosts.length, 2);
  assert.equal(r.intakePosts[1].url, '/intake/list');
  assert.equal(r.timeouts.length, 2);

  // A failed list schedules the next run too.
  r.state.intakeReject = true;
  r.timeouts[1].f();
  await settle();
  assert.equal(r.timeouts.length, 3);
  assert.equal(r.timeouts[2].ms, 5000);

  assert.equal(r.timers.length, 1);
  assert.equal(r.posts.length, 0);
});

test('board intake text', async () => {
  const r = boardRig();
  const hostile = '<img src=x onerror="alert(1)"><b>b</b>';
  r.state.intake['/intake/list'] = {
    ok: true,
    repos: [{ path: 'C:\\r', name: '<i>r</i>' }],
    intakes: [
      intakeRec({ id: 'b2', idea: 'hostile', state: 'waiting', direction: hostile, error: '<u>e</u>' }),
      intakeRec({ id: 'c3', state: 'failed', error: '<s>f</s>' }),
      intakeRec({ id: 'd4', state: 'started', plans: ['<em>p</em>'] }),
    ],
  };
  r.run.listIntakes();
  await settle();

  const all: any[] = [];
  const walk = (node: any) => { all.push(node); for (const k of node.kids) walk(k); };
  for (const k of r.intakeList.kids) walk(k);
  assert.ok(all.length > 0);
  assert.equal(r.intakeList.innerHTML, '');
  for (const node of all) assert.equal(node.innerHTML, '', node.textContent);

  const pre = all.find((n) => n.className === 'direction');
  assert.equal(pre.textContent, hostile);
  assert.ok(all.some((n) => n.textContent === '<u>e</u>'));
  assert.ok(all.some((n) => n.textContent === '<s>f</s>'));
  assert.ok(all.some((n) => n.textContent === 'Started <em>p</em>: the new cards are in Ready.'));
  assert.equal(r.intakeList.kids[0].kids[0].textContent, '<i>r</i>');
  const head = r.intakeList.kids[0].kids;
  assert.equal(head[0].tag, 'span');
  assert.equal(head[0].className, 'chip chip-0');
  assert.equal(head[0].textContent, '<i>r</i>');
  assert.equal(head[1].tag, 'p');
  assert.equal(head[1].className, 'intake-idea');
  assert.equal(head[1].textContent, 'hostile');
  assert.equal(head[1].innerHTML, '');
});

test('board seats rows', () => {
  const HOUR = 3600000;
  const DAY = 86400000;
  const now = 1800000000000;
  const fresh = now - 300000;
  const win = (used: number, resetsAt: number) => ({ used, resetsAt });
  const lines = [
    { name: 'alpha', reading: { seat: 'alpha', at: fresh, five_hour: win(0.1, now + 2 * HOUR), seven_day: win(0.42, now + 3 * DAY) }, limitedUntil: null, tokens: 0 },
    { name: 'beta', reading: { seat: 'beta', at: fresh, five_hour: null, seven_day: win(0.81, now + 3 * DAY) }, limitedUntil: null, tokens: 0 },
    { name: 'gamma', reading: { seat: 'gamma', at: fresh, five_hour: null, seven_day: win(0.8, now + 3 * DAY) }, limitedUntil: null, tokens: 0 },
    { name: 'delta', reading: { seat: 'delta', at: fresh, five_hour: null, seven_day: win(1.3, now + 3 * DAY) }, limitedUntil: null, tokens: 0 },
    { name: 'eps', reading: { seat: 'eps', at: fresh, five_hour: win(0.2, now), seven_day: win(0.5, now) }, limitedUntil: null, tokens: 0 },
    { name: 'zeta', reading: { seat: 'zeta', at: fresh, five_hour: null, seven_day: null }, limitedUntil: null, tokens: 0 },
    { name: 'kappa', reading: { seat: 'kappa', at: fresh, five_hour: win(0.2, now - 60000), seven_day: win(0.5, now - 60000) }, limitedUntil: null, tokens: 0 },
    { name: 'eta', reading: null, limitedUntil: null, tokens: 12345 },
    { name: 'theta', reading: { seat: 'theta', at: fresh, five_hour: null, seven_day: win(0.3, now + 3 * DAY) }, limitedUntil: now + HOUR, tokens: 0 },
    { name: 'x<y&z', reading: null, limitedUntil: null, tokens: 0 },
  ] as SeatsView['seats'];
  const view: SeatsView = { now, error: null, seats: lines };
  const listed = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const d = { ...data(listed, [], null, null), seats: view };
  const html = boardHtml(d, null);

  // Each row, from its opening tag to the next row (or the end of the section).
  const rowOf = (escapedName: string): string => {
    const start = html.indexOf(`<div class="seat" data-seat="${escapedName}" title="`);
    assert.ok(start >= 0, `no row for ${escapedName}`);
    const next = html.indexOf('<div class="seat" data-seat="', start + 1);
    return html.slice(start, next === -1 ? html.indexOf('</section>', start) : next);
  };

  // Alpha: its week and its thin bar; the whole row is checked in board seats compact.
  assert.ok(html.includes('<div class="seat" data-seat="alpha" title="week resets '), html);
  assert.ok(html.includes('<span class="seat-week">week 42%</span>'), html);

  assert.ok(rowOf('beta').includes('fill-coral'), rowOf('beta'));
  assert.ok(rowOf('beta').includes('aria-valuenow="81"'), rowOf('beta'));
  assert.ok(rowOf('gamma').includes('fill-sky'), rowOf('gamma'));
  assert.equal(rowOf('gamma').includes('fill-coral'), false);
  assert.ok(rowOf('delta').includes('130%'), rowOf('delta'));
  assert.ok(rowOf('delta').includes('width: 100%'), rowOf('delta'));

  for (const name of ['eps', 'kappa']) {
    assert.ok(rowOf(name).includes('week reset since'), rowOf(name));
    assert.ok(rowOf(name).includes('5h reset since'), rowOf(name));
    assert.equal(rowOf(name).includes('progressbar'), false, rowOf(name));
  }

  assert.ok(rowOf('zeta').includes('week -'), rowOf('zeta'));
  assert.ok(rowOf('zeta').includes('5h -'), rowOf('zeta'));

  assert.ok(rowOf('eta').includes('not read yet'), rowOf('eta'));
  assert.ok(rowOf('eta').includes('12,345 tokens by Selfwind in the last 5 h'), rowOf('eta'));
  assert.equal(rowOf('eta').includes('%'), false, rowOf('eta'));
  assert.equal(rowOf('eta').includes('aria-valuenow'), false, rowOf('eta'));

  assert.equal(html.split('limited until').length - 1, 1);
  assert.ok(rowOf('theta').includes(`limited until ${clock(now + HOUR, now)}`), rowOf('theta'));

  const escaped = 'x&lt;y&amp;z';
  assert.ok(rowOf(escaped).startsWith(`<div class="seat" data-seat="${escaped}" title="`), rowOf(escaped));
  assert.ok(rowOf(escaped).includes(`<span class="seat-name">${escaped}</span>`), rowOf(escaped));
  assert.equal(html.includes('x<y'), false);

  // The section comes after the lanes.
  const at = html.indexOf('<section class="seats"');
  assert.ok(at > html.indexOf('<div class="lanes">'));
  const filtered = boardHtml(d, '/r/alpha');
  assert.ok(filtered.indexOf('<section class="seats"') > filtered.indexOf('<div class="lanes">'));

  // No seats: the fragment holds no seats section.
  assert.equal(boardHtml(data([], [], null, null), null).includes('class="seats"'), false);
});

test('board seats compact', () => {
  const HOUR = 3600000;
  const DAY = 86400000;
  const now = 1800000000000;
  const fresh = now - 300000;
  const win = (used: number, resetsAt: number) => ({ used, resetsAt });
  const lines = [
    { name: 'alpha', reading: { seat: 'alpha', at: fresh, five_hour: win(0.1, now + 2 * HOUR), seven_day: win(0.42, now + 3 * DAY) }, limitedUntil: null, tokens: 0 },
    { name: 'eps', reading: { seat: 'eps', at: fresh, five_hour: win(0.2, now), seven_day: win(0.5, now) }, limitedUntil: null, tokens: 0 },
    { name: 'kappa', reading: { seat: 'kappa', at: fresh, five_hour: win(0.2, now - 60000), seven_day: win(0.5, now - 60000) }, limitedUntil: null, tokens: 0 },
    { name: 'zeta', reading: { seat: 'zeta', at: fresh, five_hour: null, seven_day: null }, limitedUntil: null, tokens: 0 },
  ] as SeatsView['seats'];
  const listed = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const html = boardHtml({ ...data(listed, [], null, null), seats: { now, error: null, seats: lines } }, null);

  // Alpha: a live week, its title with the week reset, the five-hour window and the read age, and a thin bar.
  const alphaTitle = `week resets ${clock(now + 3 * DAY, now)} · 5h 10% (resets ${clock(now + 2 * HOUR, now)}) · read ${age(fresh, now)}`;
  const alphaRow = `<div class="seat" data-seat="alpha" title="${escapeHtml(alphaTitle)}"><p class="seat-line"><span class="seat-name">alpha</span><span class="seat-week">week 42%</span></p>`
    + `<div class="bar bar-thin" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="42"><span class="fill-sky" style="width: 42%"></span></div></div>`;
  const epsRow = `<div class="seat" data-seat="eps" title="${escapeHtml(`5h reset since · read ${age(fresh, now)}`)}"><p class="seat-line"><span class="seat-name">eps</span><span class="seat-week">week reset since</span></p></div>`;
  const kappaRow = `<div class="seat" data-seat="kappa" title="${escapeHtml(`5h reset since · read ${age(fresh, now)}`)}"><p class="seat-line"><span class="seat-name">kappa</span><span class="seat-week">week reset since</span></p></div>`;
  const zetaRow = `<div class="seat" data-seat="zeta" title="${escapeHtml(`5h - · read ${age(fresh, now)}`)}"><p class="seat-line"><span class="seat-name">zeta</span><span class="seat-week">week -</span></p></div>`;
  const note = `<p class="seats-note">Logging a seat in from here comes later. The board keeps the seat's name, never its token.</p></section>`;
  const at = html.indexOf('<section class="seats"');
  const seatsPart = html.slice(at);
  assert.ok(seatsPart.startsWith('<section class="seats" aria-label="Seats"><h2 class="seats-title">Seats</h2><div class="seat" data-seat="alpha"'), seatsPart);
  assert.ok(seatsPart.includes(`<h2 class="seats-title">Seats</h2>${alphaRow}${epsRow}${kappaRow}${zetaRow}${note}`), seatsPart);

  // Error: the text is escaped and no rows show.
  const failed = boardHtml({ ...data([], [], null, null), seats: { now, error: '<x>', seats: [] } }, null);
  assert.ok(failed.includes('<section class="seats" aria-label="Seats"><h2 class="seats-title">Seats</h2><p class="problem">cannot read the seats: &lt;x&gt;</p></section>'), failed);
});

test('board seats data', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-seats-home-'));
  const r = makeRepo();
  try {
    const now = Date.now();
    mkdirSync(join(home, '.selfwind', 'seats', 'alpha'), { recursive: true });
    writeFileSync(seatFile(home), JSON.stringify([{ name: 'alpha', harness: 'claude-code', dir: join(home, '.selfwind', 'seats', 'alpha') }]));
    append(ledgerFile(r), { kind: 'session', at: now - 60000, plan: 'p', checkpoint: 'c', task: 't', role: 'builder', seat: 'alpha', model: 'm', effort: 'e', in: 0, out: 0, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok', seven_day: { used: 0.6, resetsAt: now + 3 * 86400000 } } as Entry);
    writeRepos([{ path: r, branch: 'other' }], home);

    const d = await boardData(home);
    assert.equal(d.seats?.seats[0]?.name, 'alpha');
    assert.equal(d.seats?.seats[0]?.reading?.seven_day?.used, 0.6);
    assert.ok(boardHtml(d, null).includes('<span class="seat-week">week 60%</span>'));

    writeFileSync(reposFile(home), '{');
    const broken = await boardData(home);
    assert.equal(broken.seats?.seats[0]?.name, 'alpha');
    assert.equal(broken.seats?.seats[0]?.reading, null);
  } finally {
    for (const dir of [home, r]) rmSync(dir, { recursive: true, force: true });
  }
});

test('priority board: a card shows the bug mark and the priority', () => {
  const root = makeRepo();
  try {
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans', '0001-a.md'), planOf([false]).replace('# Plan planof', '# Bug: a'));
    writeFileSync(join(root, 'plans', '0001-a.priority'), 'high\n');
    writeFileSync(join(root, 'plans', '0002-b.md'), planOf([false]));
    const view: RepoView = {
      repo: { path: root, branch: 'main' }, branch: 'main', error: null,
      plans: [
        { id: '0001-a', state: 'Ready', note: '', questions: [] },
        { id: '0002-b', state: 'Ready', note: '', questions: [] },
      ],
    };
    const cards = cardsOf(view, null);
    assert.deepEqual(cards.map((c) => c.mark), ['bug, high', '']);

    const shelf = [{ path: root, name: 'x', problem: null }];
    const html = boardHtml(data(shelf, cards), null);
    assert.ok(html.includes('<span class="id" title="0001-a">#1</span> <span class="chip chip-bug">bug · high</span></p>'));
    assert.equal(html.split('chip-bug').length - 1, 1);

    const plainCard = { ...cards[1] };
    delete plainCard.mark;
    assert.equal(boardHtml(data(shelf, [cards[1]]), null), boardHtml(data(shelf, [plainCard]), null));

    const alpha = [{ path: '/r/alpha', name: 'alpha', problem: null }];
    assert.ok(boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: '<b>' })]), null).includes('<span class="chip chip-bug">&lt;b&gt;</span></p>'));

    const plain = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready')]), null);
    assert.ok(!plain.includes('chip-bug'));
    assert.equal(boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: '' })]), null), plain);
    const marked = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: 'bug' })]), null);
    assert.equal(marked.split('<span class="chip chip-bug">bug</span>').length, 2);
    assert.equal(marked.replace(' <span class="chip chip-bug">bug</span>', ''), plain);

    assert.equal(pageHtml('tok').split('\n').some((l) => l.startsWith('.mark {')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('board card chips', () => {
  const alpha = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const marked = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: 'bug, high' })]), null);
  assert.ok(marked.includes('<span class="id" title="0001-a">#1</span> <span class="chip chip-bug">bug · high</span></p>'));

  const angle = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: '<b>' })]), null);
  assert.ok(angle.includes('<span class="chip chip-bug">&lt;b&gt;</span></p>'));
  assert.equal(angle.includes('<b>'), false);

  const plain = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready')]), null);
  assert.equal(plain.includes('chip-bug'), false);
  assert.equal(boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { mark: '' })]), null), plain);
});

test('board building head', () => {
  const alpha = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const html = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Building'), card('/r/alpha', '0002-b', 'Building'), card('/r/alpha', '0003-c', 'Ready')]), null);
  assert.ok(html.includes('<h2 class="head head-building"><span>Building</span> <span class="count">1 at a time · 2</span></h2>'));
  assert.ok(html.includes('<h2 class="head head-ready"><span>Ready</span> <span class="count">1</span></h2>'));
});

test('board look two', () => {
  const page = pageHtml('tok').split('\n');
  const lines = [
    '.chip-bug { background: var(--coral); }',
    ".note { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); margin: 0; }",
    'dt { font-size: 14px; line-height: 1.4; }',
    'dd { font-size: 13px; line-height: 1.4; color: var(--muted); margin: 0; }',
    '.card[aria-current="true"] { border-color: var(--yellow); }',
    '.repos a[aria-current="page"] { background: var(--text); color: var(--ground); }',
    ".follow, .send { font-family: 'Rubik', system-ui, sans-serif; font-weight: 800; font-size: 13px; background: var(--yellow); color: var(--ground); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }",
    ".reply { font-family: 'Rubik', system-ui, sans-serif; font-weight: 600; font-size: 13px; background: transparent; color: var(--text); border: 3px solid var(--text); border-radius: 10px; padding: 9px 14px; min-height: 40px; cursor: pointer; }",
    '.numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin: 0; }',
    '.num { border: 3px solid var(--text); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }',
    '.num dt { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }',
    ".num dd { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 18px; font-weight: 600; color: var(--text); margin: 0; }",
    '.intake { background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 var(--yellow); display: flex; flex-direction: column; gap: 12px; }',
    '.panel-title { font-size: 18px; font-weight: 800; margin: 0; }',
    '.hint { font-size: 13px; color: var(--muted); }',
    '#intake textarea { font-size: 15px; padding: 10px; resize: vertical; }',
    ".direction { font-family: 'Rubik', system-ui, sans-serif; font-size: 14px; line-height: 1.5; color: var(--muted); white-space: pre-line; max-width: 72ch; margin: 0; }",
    '.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; margin: 0; }',
    '.intake .chip { align-self: flex-start; }',
  ];
  for (const line of lines) assert.equal(page.filter((l) => l === line).length, 1, line);
  const head = page.find((l) => l.startsWith('.head {')) ?? '';
  assert.ok(head.includes('align-items: center; gap: 8px;'), head);
  const count = page.find((l) => l.startsWith('.count {')) ?? '';
  assert.ok(count.includes('font-size: 12px'), count);
  assert.equal(page.some((l) => l.startsWith('.mark {')), false);
  assert.equal(page.some((l) => l.startsWith('.note, dd {')), false);
});

test('board slow', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-slow-home-'));
  const r = makeRepo();
  try {
    const head = git(r, ['rev-parse', 'HEAD']).trim();
    mkdirSync(join(r, 'plans'));
    for (let i = 0; i < 50; i += 1) writeFileSync(join(r, 'plans', `shipped-${String(i).padStart(2, '0')}.md`), shippedPlan(head));
    const goals: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const id = `goal-${String(i).padStart(2, '0')}`;
      goals.push(id);
      writeFileSync(join(r, goalFile(id)), `Add item ${i} to the board.`);
    }
    writeRepos([{ path: r, branch: git(r, ['symbolic-ref', '--short', 'HEAD']).trim() }], home);

    const spy = mock.method(childProcess, 'spawnSync');
    syncBuiltinESMExports();
    const gaps: number[] = [];
    let last = Date.now();
    const timer = setInterval(() => {
      const t = Date.now();
      gaps.push(t - last);
      last = t;
    }, 5);
    let d: BoardData;
    let calls = 0;
    try {
      const before = spy.mock.callCount();
      d = await boardData(home);
      calls = spy.mock.callCount() - before;
    } finally {
      clearInterval(timer);
      spy.mock.restore();
      syncBuiltinESMExports();
    }
    gaps.push(Date.now() - last);

    assert.equal(calls, 0);
    assert.ok(Math.max(...gaps) < 250, `the longest gap was ${Math.max(...gaps)} ms`);
    assert.deepEqual(d.cards.map((c) => c.id).sort(), goals);
    assert.ok(d.cards.every((c) => c.state === 'Ready'));
  } finally {
    for (const dir of [home, r]) rmSync(dir, { recursive: true, force: true });
  }
});

test('board busy builder', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-busy-home-'));
  writeRepos([], home);
  const closers: Array<() => Promise<void>> = [];
  let held: Held | null = null;
  try {
    held = await claim(endpointName(home, 'worker'), { info: () => 'x 0001-a pid 1' }) as Held;
    assert.equal((await boardData(home)).builder, 'x 0001-a pid 1');
    await held.close();
    held = null;

    closers.push(await silent(endpointName(home, 'worker')));
    const started = Date.now();
    const busy = await boardData(home);
    assert.ok(Date.now() - started < 800, `boardData took ${Date.now() - started} ms`);
    assert.equal(busy.builder, 'x 0001-a pid 1');

    await closers.pop()?.();
    assert.equal((await boardData(home)).builder, null);

    closers.push(await silent(endpointName(home, 'worker')));
    assert.equal((await boardData(home)).builder, '');
  } finally {
    if (held !== null) await held.close();
    for (const close of closers) await close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('board builder home', async () => {
  const a = mkdtempSync(join(tmpdir(), 'selfwind-board-home-a-'));
  const b = mkdtempSync(join(tmpdir(), 'selfwind-board-home-b-'));
  writeRepos([], a);
  writeRepos([], b);
  const closers: Array<() => Promise<void>> = [];
  let held: Held | null = null;
  try {
    held = await claim(endpointName(a, 'worker'), { info: () => 'x 0001-a pid 1' }) as Held;
    assert.equal((await boardData(a)).builder, 'x 0001-a pid 1');

    closers.push(await silent(endpointName(b, 'worker')));
    assert.equal((await boardData(b)).builder, '');

    await held.close();
    held = null;
    closers.push(await silent(endpointName(a, 'worker')));
    assert.equal((await boardData(a)).builder, 'x 0001-a pid 1');
  } finally {
    if (held !== null) await held.close();
    for (const close of closers) await close();
    for (const dir of [a, b]) rmSync(dir, { recursive: true, force: true });
  }
});

test('board building progress', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-progress-home-'));
  const r2 = makeRepo();
  const r1 = makeRepo();
  try {
    branchPlan(r2, '0003-c', [true, true, false]);
    branchPlan(r1, '0001-a', [true, false]);
    writeFileSync(join(r1, goalFile('0002-b')), 'Add a line to the board.');
    const b2 = git(r2, ['symbolic-ref', '--short', 'HEAD']).trim();
    const b1 = git(r1, ['symbolic-ref', '--short', 'HEAD']).trim();
    writeRepos([{ path: r2, branch: b2 }, { path: r1, branch: b1 }], home);

    const data = await boardData(home);
    assert.deepEqual(data.repos.map((r) => r.path), [r2, r1]);
    assert.deepEqual(data.cards, [
      ...cardsOf(viewRepo({ path: r2, branch: b2 }), data.builder),
      ...cardsOf(viewRepo({ path: r1, branch: b1 }), data.builder),
    ]);
    assert.deepEqual(data.cards.filter((c) => c.state === 'Building').map((c) => c.progress), [{ done: 2, total: 3 }, { done: 1, total: 2 }]);
    assert.equal(data.cards.find((c) => c.id === '0002-b')?.progress, null);

    const plain = cardsOf(viewRepo({ path: r1, branch: b1 }), null, false);
    assert.ok(plain.every((c) => c.progress === null));
    assert.deepEqual(plain, cardsOf(viewRepo({ path: r1, branch: b1 }), null).map((c) => ({ ...c, progress: null })));
  } finally {
    for (const dir of [home, r1, r2]) rmSync(dir, { recursive: true, force: true });
  }
});

// The plan of a shipped plan in a fixture: three checkpoints, all done, with the commit given.
function shippedPlan(commit: string): string {
  return planOf([true, true, true]).split('abc1234').join(commit);
}

// A holder of an endpoint that accepts connections and never writes a line. It resolves with the function that closes it.
function silent(path: string): Promise<() => Promise<void>> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<net.Socket>();
    const server = net.createServer((socket) => {
      socket.on('error', () => {});
      sockets.add(socket);
      socket.on('close', () => { sockets.delete(socket); });
    });
    server.on('error', reject);
    server.listen(path, () => {
      resolve(() => new Promise<void>((done) => {
        for (const s of [...sockets]) s.destroy();
        server.close(() => done());
      }));
    });
  });
}

// Puts a plan on the main branch of a repo, and the same plan with the checkpoints given on its branch selfwind/<id>.
function branchPlan(root: string, id: string, onBranch: boolean[]): void {
  const base = git(root, ['symbolic-ref', '--short', 'HEAD']).trim();
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', `${id}.md`), planOf(onBranch.map(() => false)));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `plan ${id}`]);
  git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
  writeFileSync(join(root, 'plans', `${id}.md`), planOf(onBranch));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `work ${id}`]);
  git(root, ['checkout', '-q', base]);
}

test('board progress of a branch whose plan cannot be read is null', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-unreadable-home-'));
  const r = makeRepo();
  try {
    const base = git(r, ['symbolic-ref', '--short', 'HEAD']).trim();
    mkdirSync(join(r, 'plans'), { recursive: true });
    writeFileSync(join(r, goalFile('0001-a')), 'Fix the first thing.');
    writeFileSync(join(r, goalFile('0002-b')), 'Fix the second thing.');
    git(r, ['add', '-A']);
    git(r, ['commit', '-q', '-m', 'goals']);
    // the branch of 0001-a holds a plan file that is not a plan; the branch of 0002-b holds no plan file at all
    git(r, ['checkout', '-q', '-b', 'selfwind/0001-a']);
    mkdirSync(join(r, 'plans'), { recursive: true });
    writeFileSync(join(r, 'plans', '0001-a.md'), 'not a plan\n');
    git(r, ['add', '-A']);
    git(r, ['commit', '-q', '-m', 'bad plan']);
    git(r, ['checkout', '-q', base]);
    git(r, ['branch', 'selfwind/0002-b']);
    writeRepos([{ path: r, branch: base }], home);

    const byId = Object.fromEntries((await boardData(home)).cards.map((c) => [c.id, c]));
    assert.equal(byId['0001-a']?.state, 'Building');
    assert.equal(byId['0001-a']?.progress, null);
    assert.equal(byId['0002-b']?.state, 'Building');
    assert.equal(byId['0002-b']?.progress, null);
  } finally {
    for (const dir of [home, r]) rmSync(dir, { recursive: true, force: true });
  }
});

test('board knock waits about 300 ms for a silent builder', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-knock-home-'));
  const r = makeRepo();
  let close: (() => Promise<void>) | null = null;
  try {
    mkdirSync(join(r, 'plans'), { recursive: true });
    writeFileSync(join(r, goalFile('0001-a')), 'Fix the first thing.');
    writeRepos([{ path: r, branch: git(r, ['symbolic-ref', '--short', 'HEAD']).trim() }], home);
    close = await silent(endpointName(home, 'worker'));
    const started = Date.now();
    const data = await boardData(home);
    const took = Date.now() - started;
    // the knock waits its full time for a builder that never writes, and the repo of the home is read meanwhile
    assert.ok(took >= 250, `boardData gave up the builder after ${took} ms`);
    assert.ok(took < 800, `boardData took ${took} ms`);
    assert.equal(data.builder, '');
    assert.deepEqual(data.cards.map((c) => c.id), ['0001-a']);
  } finally {
    if (close !== null) await close();
    for (const dir of [home, r]) rmSync(dir, { recursive: true, force: true });
  }
});

test('board knock runs alongside the repo reads', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-board-alongside-home-'));
  const r = makeRepo();
  let close: (() => Promise<void>) | null = null;
  try {
    mkdirSync(join(r, 'plans'), { recursive: true });
    writeFileSync(join(r, goalFile('0001-a')), 'Fix the first thing.');
    writeRepos([{ path: r, branch: git(r, ['symbolic-ref', '--short', 'HEAD']).trim() }], home);
    close = await silent(endpointName(home, 'worker'));
    const spy = mock.method(childProcess, 'execFile');
    syncBuiltinESMExports();
    const started = Date.now();
    let firstGit = -1;
    try {
      const before = spy.mock.callCount();
      const pending = boardData(home);
      // the repo reads start at once, not after the 300 ms the silent builder takes
      const timer = setInterval(() => {
        if (firstGit < 0 && spy.mock.callCount() > before) firstGit = Date.now() - started;
      }, 1);
      await pending;
      clearInterval(timer);
      if (firstGit < 0 && spy.mock.callCount() > before) firstGit = 0;
    } finally {
      spy.mock.restore();
      syncBuiltinESMExports();
    }
    assert.ok(firstGit >= 0 && firstGit < 150, `the first git call came after ${firstGit} ms`);
  } finally {
    if (close !== null) await close();
    for (const dir of [home, r]) rmSync(dir, { recursive: true, force: true });
  }
});

test('board progress of a branch that cannot be read is null', async () => {
  const r = makeRepo();
  try {
    assert.equal(await progressOfAsync(r, '0001-a'), null);
    git(r, ['branch', 'selfwind/0001-a']);
    assert.equal(await progressOfAsync(r, '0001-a'), null);
  } finally {
    rmSync(r, { recursive: true, force: true });
  }
});

test('compact card: a red suite shows #number, the badge, the summary with the test in bold, the advice and the buttons', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const stop = {
    kind: 'suite-red' as const,
    summary: '1 test failed: board attach entry (file lock on Windows)',
    tests: [{ name: 'board attach entry', error: 'EPERM: operation not permitted', where: 'test/daemon-cmd.test.ts:1161' }],
  };
  const red = card('/r/alpha', '0044-a', 'Needs answer', {
    questions: [{ id: 'stopped', question: 'Plan 0044-a stopped: long old text', recommendation: 'Run the suite again.', answer: null, asked_at: 0, answered_at: null, stop }],
  });
  const html = boardHtml(data(repos, [red]), null);
  assert.ok(html.includes('>#44</span>'));
  assert.ok(html.includes('<span class="badge">suite red</span>'));
  assert.ok(html.includes('<b>board attach entry</b>'));
  assert.ok(html.includes('1 test failed: <b>board attach entry</b> (file lock on Windows)</dt>'));
  assert.ok(html.includes('<span class="rec">Advice:</span> Run the suite again.'));
  assert.ok(html.includes('data-act="follow"'));
  assert.equal(html.includes('Plan 0044-a stopped:'), false);
  assert.equal(html.includes('<dt title'), false);
});

test('compact card: an old question is cut at a word and keeps its whole text in the title', () => {
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const words = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega ';
  const long = words.repeat(10).trim();
  const old = card('/r/alpha', '0045-b', 'Needs answer', {
    questions: [{ id: 'q1', question: long, recommendation: 'Yes', answer: null, asked_at: 0, answered_at: null }],
  });
  const html = boardHtml(data(repos, [old]), null);
  const m = /<dt title="([^"]*)">([^<]*)<\/dt>/.exec(html);
  assert.ok(m !== null);
  assert.equal(m[1], long);
  assert.ok(m[2].endsWith('…'));
  assert.ok(m[2].length <= 160);
  const whole = m[2].slice(0, -1);
  assert.ok(long.startsWith(whole));
  assert.equal(long[whole.length], ' ');
});

test('compact card: the meta row shows the number with the id in its title, and a badge only for a known kind', () => {
  assert.equal(numberOf('0044-x'), '#44');
  assert.equal(numberOf('0-x'), '#0');
  assert.equal(numberOf('x-1'), null);
  assert.equal(numberOf('44'), null);
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const numbered = card('/r/alpha', '0044-a', 'Needs answer', {
    questions: [{ id: 'no-plan', question: 'Which plan?', recommendation: 'Name one.', answer: null, asked_at: 0, answered_at: null }],
  });
  const html = boardHtml(data(repos, [numbered]), null);
  assert.ok(html.includes('<span class="id" title="0044-a">#44</span>'));
  assert.equal(html.includes('class="badge"'), false);
  const plain = card('/r/alpha', 'plain', 'Ready');
  assert.ok(boardHtml(data(repos, [plain]), null).includes('<span class="id" title="plain">plain</span>'));
  const parked = card('/r/alpha', '0046-c', 'Needs answer', {
    questions: [{ id: 'park-c1', question: 'Parked.', recommendation: 'Look.', answer: null, asked_at: 0, answered_at: null }],
  });
  assert.ok(boardHtml(data(repos, [parked]), null).includes('<span class="badge">review failed</span>'));
});

test('glance script: a refresh keeps the toggles the owner opened', async () => {
  const r = boardRig();
  const c1 = cardB();
  r.cards.push(c1);
  r.state.plan = { ok: true, body: '<details class="log" data-keep="log"><summary>Full log</summary></details><details class="plan-text" data-keep="plan"><summary>Show plan</summary></details>' };
  r.handlers.click(fakeEvent(within({ 'article.card': c1 })));
  await settle();
  assert.equal(r.planBody.details.length, 2);
  assert.equal(r.planBody.details[0].open, false);
  assert.equal(r.planBody.details[1].open, false);

  r.planBody.details[0].open = true;
  r.planBody.details[1].open = true;
  r.state.plan = { ok: true, body: '<details class="log" data-keep="log"><summary>Full log</summary></details><details class="plan-text" data-keep="plan"><summary>Show plan</summary><div class="md">new</div></details>' };
  r.timers[0].f();
  await settle();
  assert.equal(r.planBody.details.length, 2);
  assert.equal(r.planBody.details[0].open, true);
  assert.equal(r.planBody.details[1].open, true);

  const c2 = cardA();
  r.cards.push(c2);
  r.handlers.click(fakeEvent(within({ 'article.card': c2 })));
  await settle();
  assert.equal(r.planBody.details[0].open, false);
  assert.equal(r.planBody.details[1].open, false);
});

test('glance script: an answer from the panel posts with the plan\'s repo and id', async () => {
  const r = boardRig();
  const holder = fakeNode({ 'data-repo': 'C:\r', 'data-id': '0001-a' });
  r.state.reply = { ok: true, said: 'answered 0001-a q1', steps: [] };
  r.panelHandlers.click(fakeEvent(within({ 'button[data-act]': r.follow, '[data-question]': r.dd, '[data-repo]': holder })));
  assert.equal(r.posts.length, 1);
  assert.equal(r.posts[0].url, '/answer');
  assert.equal(r.posts[0].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(r.posts[0].init.body), { repo: 'C:\r', plan: '0001-a', question: 'q1', accept: true });

  const c1 = cardA();
  r.cards.push(c1);
  r.handlers.click(fakeEvent(within({ 'article.card': c1 })));
  await settle();
  const before = r.plans.length;
  r.form.hidden = false;
  r.planForms.push(r.form);
  r.timers[0].f();
  assert.equal(r.plans.length, before);
});

test('glance script: the panel form opens, cancels, sends text and reloads the panel', async () => {
  const r = boardRig();
  const c1 = cardB();
  r.cards.push(c1);
  r.state.plan = { ok: true, body: '<p>B</p>' };
  r.handlers.click(fakeEvent(within({ 'article.card': c1 })));
  await settle();
  const holder = fakeNode({ 'data-repo': 'C:\r', 'data-id': '0002-b' });
  r.planForms.push(r.form);
  const click = (btn: unknown) => fakeEvent(within({ 'button[data-act]': btn, '[data-question]': r.dd, '[data-repo]': holder }));

  r.panelHandlers.click(click(r.open));
  assert.equal(r.form.hidden, false);
  assert.equal(r.textarea.focusCalls, 1);

  r.panelHandlers.click(click(r.cancel));
  assert.equal(r.form.hidden, true);
  assert.equal(r.textarea.value, '');

  r.form.hidden = false;
  r.textarea.value = 'Use left';
  r.state.reply = { ok: true, said: 'answered 0002-b q1', steps: [] };
  const plansBefore = r.plans.length;
  const submit = fakeEvent(within({ '[data-question]': r.dd, '[data-repo]': holder }));
  r.panelHandlers.submit(submit);
  assert.equal(submit.calls, 1);
  assert.equal(r.posts.length, 1);
  assert.equal(r.posts[0].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(r.posts[0].init.body), { repo: 'C:\r', plan: '0002-b', question: 'q1', text: 'Use left' });
  await settle();
  assert.equal(r.plans.length, plansBefore + 1);
  assert.equal(r.plans[r.plans.length - 1].url, `/plan?repo=${encodeURIComponent('C:\\r')}&id=0002-b`);
});
