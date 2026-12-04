import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
import { removeDir } from './fixtures/rm.ts';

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
  assert.ok(sections[0].includes('<p class="meta"><span class="chip chip-0">alpha</span></p>'));
  assert.ok(sections[0].includes('<h3 class="title"><span class="plan-no">#1</span> Alpha question</h3>'));
  assert.ok(sections[0].includes('<p class="note">waits</p>'));
  assert.ok(sections[0].includes('<span class="count">1</span>'));
  assert.ok(sections[1].includes('<article class="card" data-repo="/r/alpha" data-id="0002-b" data-state="Ready" tabindex="0">'));
  assert.ok(sections[1].includes('<h3 class="title"><span class="plan-no">#2</span> Beta ready</h3>'));
  assert.ok(sections[1].includes('<span class="count">1</span>'));
  assert.ok(sections[2].includes('<article class="card" data-repo="/r/beta" data-id="0003-c" data-state="Building" tabindex="0">'));
  assert.ok(sections[2].includes('<p class="meta"><span class="chip chip-1">beta</span></p>'));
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
    html: '',
    innerSets: [] as string[],
    get innerHTML() { return this.html; },
    set innerHTML(v: string) { this.innerSets.push(v); this.html = v; },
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
  const e: any = { target, calls: 0, stops: 0 };
  e.preventDefault = () => { e.calls += 1; };
  e.stopPropagation = () => { e.stops += 1; };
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
  const intakeIdea = fakeNode();
  const intakeRefused = fakeNode();
  intakeRefused.hidden = true;
  intakeForm.querySelector = (sel: string) => ({ textarea: intakeIdea, '.refused': intakeRefused } as Record<string, unknown>)[sel] ?? null;
  const intakeCancel = fakeNode();
  const intakeList = domNode();
  const intakeThumbs = domNode();
  intakeThumbs.hidden = true;
  const pageEl = fakeNode();
  const tabBoard = fakeNode();
  const tabIntake = fakeNode();
  const intakeCount = fakeNode();
  const intakeYes = fakeNode();
  intakeYes.hidden = true;
  const intakeView = fakeNode();
  intakeView.hidden = true;
  const intakeNow = domNode();
  const intakeWaitingCount = fakeNode();
  const intakeFailed = domNode();
  const pillBox = fakeNode();
  const pillText = fakeNode();
  const planClose = fakeNode();
  planClose.hidden = true;
  const attachSection = fakeNode();
  attachSection.hidden = true;
  const attachStep = fakeNode();
  const attachStepNodes = [fakeNode(), fakeNode(), fakeNode()];
  attachStepNodes[0].hidden = false;
  attachStepNodes[1].hidden = true;
  attachStepNodes[2].hidden = true;
  const attachPath = fakeNode();
  const attachCheck = fakeNode();
  const attachCancel = fakeNode();
  const attachRefused1 = fakeNode();
  attachRefused1.hidden = true;
  const attachHead = fakeNode();
  const attachFound = domNode();
  const attachSuite = fakeNode();
  const attachNext = fakeNode();
  const attachBack2 = fakeNode();
  const attachRefused2 = fakeNode();
  attachRefused2.hidden = true;
  const attachGo = fakeNode();
  const attachBack3 = fakeNode();
  const attachRefused3 = fakeNode();
  attachRefused3.hidden = true;
  const replyForm = fakeNode();
  replyForm.hidden = true;
  const replyText = fakeNode();
  const replyThumbs = domNode();
  replyThumbs.hidden = true;
  const replySend = fakeNode();
  const replyRefused = fakeNode();
  replyRefused.hidden = true;
  replyForm.querySelector = (sel: string) => ({ '.send': replySend, '.refused': replyRefused } as Record<string, unknown>)[sel] ?? null;
  const elements: Record<string, unknown> = {
    board, offline, said, plan: panel, 'plan-body': planBody, pill: pillBox, 'pill-text': pillText, 'plan-close': planClose,
    'reply-form': replyForm, 'reply-text': replyText, 'reply-thumbs': replyThumbs,
    'new-goal': newGoal, intake: intakeSection, 'intake-form': intakeForm, 'intake-cancel': intakeCancel, 'intake-list': intakeList,
    attach: attachSection, 'attach-step': attachStep, 'attach-1': attachStepNodes[0], 'attach-2': attachStepNodes[1], 'attach-3': attachStepNodes[2],
    'attach-path': attachPath, 'attach-check': attachCheck, 'attach-cancel': attachCancel, 'attach-refused-1': attachRefused1,
    'attach-head': attachHead, 'attach-found': attachFound, 'attach-suite': attachSuite, 'attach-next': attachNext, 'attach-back-2': attachBack2,
    'attach-refused-2': attachRefused2, 'attach-go': attachGo, 'attach-back-3': attachBack3, 'attach-refused-3': attachRefused3,
    'intake-thumbs': intakeThumbs,
    page: pageEl, 'tab-board': tabBoard, 'tab-intake': tabIntake, 'intake-count': intakeCount, 'intake-yes': intakeYes,
    'intake-view': intakeView, 'intake-now': intakeNow, 'intake-waiting-count': intakeWaitingCount, 'intake-failed': intakeFailed,
  };

  const sources: any[] = [];
  const posts: Array<{ url: string; init: any }> = [];
  const intakePosts: Array<{ url: string; init: any }> = [];
  const plans: Array<{ url: string; count: number }> = [];
  const heldPlans: any[] = [];
  const timers: Array<{ f: () => void; ms: number }> = [];
  const timeouts: Array<{ f: () => void; ms: number }> = [];
  const attachPosts: Array<{ url: string; init: any }> = [];
  const state: { reply: unknown; reject: boolean; plan: unknown; intake: Record<string, unknown>; intakeReject: boolean; attach: Record<string, unknown>; attachReject: boolean } = {
    reply: null, reject: false, plan: { ok: true, body: '' },
    intake: { '/intake/list': { ok: true, repos: [], intakes: [] } }, intakeReject: false,
    attach: {}, attachReject: false,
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
    FileReader: function (this: any) {
      this.readAsDataURL = (f: any) => { this.result = `data:${f.type};base64,${f.b64}`; this.onload(); };
    },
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
      if (String(args[0]).startsWith('/attach/')) {
        attachPosts.push({ url: args[0], init: args[1] as any });
        if (state.attachReject) return Promise.reject(new Error('down'));
        return Promise.resolve({ json: () => Promise.resolve(state.attach[args[0]]) });
      }
      posts.push({ url: args[0], init: args[1] as any });
      return state.reject ? Promise.reject(new Error('down')) : Promise.resolve({ json: () => Promise.resolve(state.reply) });
    },
  };
  vm.runInNewContext(m[1], context);
  return {
    card, form, textarea, refused, follow, open, cancel, buttons, dd, board, offline, said, pillNode, pillBox, pillText, planClose,
    handlers, sources, posts, state, cards, panel, panelHandlers, planBody, planForms, plans, heldPlans, timers,
    newGoal, intakeSection, intakeForm, intakeIdea, intakeRefused, intakeCancel, intakeList, intakePosts, intakeThumbs, timeouts,
    page: pageEl, tabBoard, tabIntake, intakeCount, intakeYes, intakeView, intakeNow, intakeWaitingCount, intakeFailed,
    attachSection, attachStep, attachStepNodes, attachPath, attachCheck, attachCancel, attachRefused1, attachHead, attachFound,
    attachSuite, attachNext, attachBack2, attachRefused2, attachGo, attachBack3, attachRefused3, attachPosts,
    replyForm, replyText, replySend, replyRefused, replyThumbs,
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
    '<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div><form id="reply-form" class="reply-box" hidden><label class="hint" for="reply-text">Add to this goal or plan, like a reply on a ticket.</label><textarea id="reply-text" name="text" rows="3"></textarea><div id="reply-thumbs" class="thumbs" hidden></div><button type="submit" class="send">Send</button><p class="refused" role="alert" hidden></p></form></aside>',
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
  assert.ok(page.includes('<aside id="plan" class="plan" aria-label="Plan"><p class="plan-label">Selected plan</p><button type="button" id="plan-close" class="reply" data-act="close" hidden>Close</button><div id="plan-body">Pick a card to see its plan here.</div><form id="reply-form" class="reply-box" hidden><label class="hint" for="reply-text">Add to this goal or plan, like a reply on a ticket.</label><textarea id="reply-text" name="text" rows="3"></textarea><div id="reply-thumbs" class="thumbs" hidden></div><button type="submit" class="send">Send</button><p class="refused" role="alert" hidden></p></form></aside>'));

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
    '<textarea id="intake-idea" name="idea" rows="4"></textarea>',
    '<button type="submit" class="send">Show the direction</button>',
    '<button type="button" id="intake-cancel" class="reply">Cancel</button>',
    '<p class="refused" role="alert" hidden></p>',
    '<div id="intake-list"></div>',
  ]) assert.ok(page.includes(part), part);
  assert.ok(page.includes('<form id="intake-form" hidden><h2 class="panel-title">New goal</h2><label class="hint" for="intake-idea">Your idea or the bug, in a few words.</label>'));
  assert.equal(page.includes('<select'), false);
  assert.ok(page.includes('</label>\n<textarea id="intake-idea"'));
  assert.ok(page.indexOf('<label class="hint" for="intake-idea">') < page.indexOf('<textarea id="intake-idea"'));
  assert.ok(page.indexOf('<p class="refused" role="alert" hidden></p>') < page.indexOf('</form>'));
  const intakeView = page.indexOf('<section id="intake-view" class="intake-view" aria-label="Intake" hidden>');
  assert.ok(intakeView > view && page.indexOf('<div id="intake-list"></div>') > intakeView);
  assert.ok(page.indexOf('<div id="intake-list"></div>') > page.indexOf('</section>'));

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

  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [] };
  r.run.listIntakes();
  await settle();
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
  r.run.location.search = '?repo=' + encodeURIComponent('C:\\r');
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
  assert.equal(r.intakeNow.kids.length, 1);
  assert.equal(r.intakeNow.kids[0].getAttribute('data-intake'), 'a1');
  assert.ok(r.intakeNow.kids[0].kids.some((k: any) => k.textContent === RUNNING_LINE));

  // A waiting direction: Yes, start it posts its id; Correct it opens a field whose Send posts the text.
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes: [intakeRec({ id: 'b2', state: 'waiting', direction: 'Goal: z\nIn: y' })] };
  r.run.listIntakes();
  await settle();
  const wait = r.intakeNow.kids[0];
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
  const again = r.intakeNow.kids[0];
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

  // A waiting intake's Cancel posts its id to cancel.
  const repoOf = [{ path: 'C:\\r', name: 'r' }];
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'e5', state: 'waiting', direction: 'Goal: q' })] };
  r.run.listIntakes();
  await settle();
  const cancelBefore = posted('/intake/cancel').length;
  btn(r.intakeNow.kids[0], 'Cancel').listeners.click({});
  await settle();
  const cancelled = posted('/intake/cancel');
  assert.equal(cancelled.length, cancelBefore + 1);
  assert.deepEqual(JSON.parse(cancelled[cancelled.length - 1].init.body), { id: 'e5' });

  // While a correction is open, a list that arrives is kept; Cancel on the correction draws the newest one.
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'h8', state: 'waiting', direction: 'Goal: one' })] };
  r.run.listIntakes();
  await settle();
  const open = r.intakeNow.kids[0];
  btn(open, 'Correct it').listeners.click({});
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'h8', state: 'waiting', direction: 'Goal: two' })] };
  r.run.listIntakes();
  await settle();
  assert.equal(r.intakeNow.kids[0], open);
  assert.equal(open.kids.find((k: any) => k.className === 'direction').textContent, 'Goal: one');
  const openCorrect = open.kids.find((k: any) => k.className === 'correct');
  assert.equal(openCorrect.hidden, false);
  btn(openCorrect, 'Cancel').listeners.click({});
  assert.equal(r.intakeNow.kids[0].kids.find((k: any) => k.className === 'direction').textContent, 'Goal: two');

  // A writing intake shows its line; with the form shut, the section stays hidden while the record shows in #intake-now.
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [intakeRec({ id: 'g7', state: 'writing' })] };
  r.run.listIntakes();
  await settle();
  assert.ok(r.intakeNow.kids[0].kids.some((k: any) => k.textContent === 'Writing the goals…'));
  assert.equal(r.intakeForm.hidden, true);
  assert.equal(r.intakeSection.hidden, true);
  r.state.intake['/intake/list'] = { ok: true, repos: repoOf, intakes: [] };
  r.run.listIntakes();
  await settle();
  assert.equal(r.intakeNow.kids.length, 1);
  assert.equal(r.intakeNow.kids[0].textContent, 'No intake runs. Add a goal to start one.');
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
      intakeRec({ id: 'b2', idea: 'hostile', state: 'waiting', direction: hostile, error: '<u>e</u>', at: 1 }),
      intakeRec({ id: 'c3', state: 'failed', error: '<s>f</s>', at: 2 }),
      intakeRec({ id: 'd4', state: 'started', plans: ['<em>p</em>'], at: 3 }),
    ],
  };
  r.run.listIntakes();
  await settle();

  const all: any[] = [];
  const walk = (node: any) => { all.push(node); for (const k of node.kids) walk(k); };
  for (const k of r.intakeNow.kids) walk(k);
  for (const k of r.intakeList.kids) walk(k);
  for (const k of r.intakeFailed.kids) walk(k);
  assert.ok(all.length > 0);
  assert.equal(r.intakeNow.innerHTML, '');
  assert.equal(r.intakeList.innerHTML, '');
  assert.equal(r.intakeFailed.innerHTML, '');
  for (const node of all) assert.equal(node.innerHTML, '', node.textContent);

  const pre = all.find((n) => n.className === 'direction');
  assert.equal(pre.textContent, hostile);
  assert.ok(all.some((n) => n.textContent === '<u>e</u>'));
  assert.ok(all.some((n) => n.textContent === '<s>f</s>'));
  assert.ok(all.every((n) => !String(n.textContent ?? '').includes('d4')));
  assert.equal(r.intakeNow.kids[0].kids[0].textContent, '<i>r</i>');
  const head = r.intakeNow.kids[0].kids;
  assert.equal(head[0].tag, 'span');
  assert.equal(head[0].className, 'chip chip-0');
  assert.equal(head[0].textContent, '<i>r</i>');
  assert.equal(head[1].tag, 'p');
  assert.equal(head[1].className, 'intake-idea');
  assert.equal(head[1].textContent, 'hostile');
  assert.equal(head[1].innerHTML, '');
});

test('board intake idea breaks', async () => {
  const r = boardRig();
  const [box] = await drawEach(r, [intakeRec({ id: 'k1', idea: 'first line\nsecond line\n\nnext paragraph' })]);
  const idea = classed(box, 'intake-idea');
  assert.equal(idea.length, 1);
  assert.equal(idea[0].textContent, 'first line\nsecond line\n\nnext paragraph');
  const rules = pageHtml('tok').split('\n').filter((l: string) => l.includes('.intake-idea {'));
  assert.equal(rules.length, 1);
  assert.ok(rules[0].includes('white-space: pre-line;'));
});

test('board intake idea images', async () => {
  const r = boardRig();
  const two = 'two\n\nparas\n\nImage: C:\\r\\.selfwind\\attachments\\intake-k2\\idea-1.png\nImage: C:\\r\\.selfwind\\attachments\\intake-k2\\idea-2.png';
  const boxes = await drawEach(r, [
    intakeRec({ id: 'k2', idea: two }),
    intakeRec({ id: 'k3', idea: 'plain idea' }),
    intakeRec({ id: 'k4', idea: 'note\nImage: C:\\r\\notes.txt' }),
    intakeRec({ id: 'k5', state: 'waiting', direction: JSON.stringify({ title: 't', summary: 's' }), idea: two }),
  ]);

  const box = boxes[0];
  const idea = classed(box, 'intake-idea')[0];
  assert.equal(idea.textContent, 'two\n\nparas');
  assert.ok(treeOf(box).every((n) => !String(n.textContent ?? '').includes('Image:')));

  const images = classed(box, 'images');
  assert.equal(images.length, 1);
  assert.equal(images[0].tag, 'div');
  assert.ok(box.kids.indexOf(images[0]) > box.kids.indexOf(idea));
  const links = classed(images[0], 'thumb');
  assert.equal(links.length, 2);
  const href = '/attachment?repo=C%3A%5Cr&id=intake-k2&name=idea-1.png';
  assert.equal(links[0].tag, 'a');
  assert.equal(links[0].getAttribute('href'), href);
  assert.equal(links[0].getAttribute('target'), '_blank');
  assert.equal(links[0].getAttribute('rel'), 'noopener');
  const img = links[0].kids[0];
  assert.equal(img.tag, 'img');
  assert.equal(img.getAttribute('src'), href);
  assert.equal(img.getAttribute('alt'), 'idea-1.png');
  assert.equal(img.getAttribute('loading'), 'lazy');
  assert.ok(boxes.flatMap((b) => treeOf(b)).every((n) => n.innerHTML === ''));

  assert.equal(classed(boxes[1], 'images').length, 0);

  const note = boxes[2];
  assert.equal(classed(note, 'intake-idea')[0].textContent, 'note\nImage: C:\\r\\notes.txt');
  assert.equal(classed(note, 'images').length, 0);

  const waiting = boxes[3];
  assert.equal(classed(waiting, 'dir-title').length, 1);
  assert.equal(classed(waiting, 'intake-idea').length, 0);
  assert.equal(classed(waiting, 'images').length, 0);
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
    assert.ok(html.includes(`<span class="chip chip-0">${escapeHtml(basename(root))}</span> <span class="chip chip-bug">bug · high</span></p>`));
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
  assert.ok(marked.includes('<span class="chip chip-0">alpha</span> <span class="chip chip-bug">bug · high</span></p>'));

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
    '.intake-idea { font-size: 18px; font-weight: 800; line-height: 1.25; white-space: pre-line; margin: 0; }',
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

// A check reply for a repo with a remote, a test command from package.json and the three files to add.
const ATTACH_CHECK = {
  ok: true, root: 'C:\\r', branch: 'main', remote: 'https://example.com/r.git', suite: ['npm', 'test'], suiteText: 'npm test',
  suiteFrom: 'package.json', adds: ['selfwind.config.json', '.gitignore', 'AGENTS.md'],
};

test('board attach chip', () => {
  const alpha = { path: '/r/alpha', name: 'alpha', problem: null };
  const beta = { path: '/r/beta', name: 'beta', problem: null };
  const chip = '</nav><a href="#attach" class="add-repo" role="button" data-act="attach">+ Add repo</a></div>';
  const views = [
    boardHtml(data([alpha, beta], []), null),
    boardHtml(data([alpha, beta], []), '/r/alpha'),
    boardHtml(data([], []), null),
    boardHtml(data([], [], null, 'bad list'), null),
  ];
  for (const html of views) {
    assert.ok(html.includes('<div class="tabs"><nav class="repos" aria-label="Repos">'));
    assert.ok(html.includes(chip));
  }
  assert.ok(views[0].includes('<nav class="repos" aria-label="Repos"><a href="/" aria-current="page">All repos</a>'));
  assert.equal(views[0].includes('<button'), false);
  assert.ok(views[3].includes('cannot read the repo list: bad list'));
});

test('board attach page', () => {
  const page = pageHtml('tok');
  const section = page.indexOf('<section id="attach" class="attach" aria-label="Add a repo" hidden>');
  assert.ok(section > page.indexOf('<section id="intake"') && section < page.indexOf('<div class="view">'));
  for (const part of [
    '<h2 class="panel-title">Add a repo</h2>',
    '<span id="attach-step" class="plan-label">step 1 of 3</span>',
    '<div id="attach-1">',
    '<label class="hint" for="attach-path">The folder of the repo on this PC</label>',
    '<input id="attach-path" name="path" type="text">',
    '<button type="button" id="attach-check" class="send">Check the repo</button>',
    '<button type="button" id="attach-cancel" class="reply">Cancel</button>',
    '<p id="attach-refused-1" class="refused" role="alert" hidden></p>',
    '<div id="attach-2" hidden>',
    '<p id="attach-head" class="hint">What Selfwind found, and what it will add:</p>',
    '<ul id="attach-found" class="found"></ul>',
    '<label class="hint" for="attach-suite">The test command, run as the suite</label>',
    '<input id="attach-suite" name="suite" type="text">',
    '<button type="button" id="attach-next" class="send">Next: read the board</button>',
    '<button type="button" id="attach-back-2" class="reply">Back</button>',
    '<p id="attach-refused-2" class="refused" role="alert" hidden></p>',
    '<div id="attach-3" hidden>',
    "<p class=\"hint\">Before the first goal, Selfwind reads the repo's open issues once and sorts them. This groom comes in a later version; for now the repo starts with an empty board.</p>",
    '<div class="later">Open issues: later</div>',
    '<div class="later">Duplicates: later</div>',
    '<div class="later">Unclear: later</div>',
    '<button type="button" id="attach-go" class="send">Attach repo</button>',
    '<button type="button" id="attach-back-3" class="reply">Back</button>',
    '<p id="attach-refused-3" class="refused" role="alert" hidden></p>',
  ]) assert.ok(page.includes(part), part);
  assert.ok(page.includes('.add-repo {'));
  assert.ok(page.includes('.tag-none {'));
});

test('board attach script', async () => {
  const r = boardRig();
  const chip = fakeNode({ 'data-act': 'attach' });

  // The chip click prevents the link, hides the intake form and shows step 1.
  r.newGoal.listeners.click({});
  assert.equal(r.intakeSection.hidden, false);
  const click = fakeEvent(within({ 'a[data-act="attach"]': chip }));
  r.handlers.click(click);
  assert.equal(click.calls, 1);
  assert.equal(r.intakeForm.hidden, true);
  assert.equal(r.intakeSection.hidden, true);
  assert.equal(r.attachSection.hidden, false);
  assert.equal(r.attachStepNodes[0].hidden, false);
  assert.equal(r.attachStepNodes[1].hidden, true);
  assert.equal(r.attachStep.textContent, 'step 1 of 3');

  // A refused check shows its reason in the step 1 line and stays on step 1.
  r.attachPath.value = 'C:\\nope';
  r.state.attach['/attach/check'] = { ok: false, reason: 'not a git repository: C:\\nope' };
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachRefused1.textContent, 'not a git repository: C:\\nope');
  assert.equal(r.attachRefused1.hidden, false);
  assert.equal(r.attachStepNodes[0].hidden, false);

  // An ok check posts the path with the token, shows step 2 with a none row for a null suite, and fills the suite field.
  r.state.attach['/attach/check'] = { ...ATTACH_CHECK, suite: null, suiteText: '', suiteFrom: null, adds: ['AGENTS.md'] };
  r.attachPath.value = 'C:\\r';
  r.attachCheck.listeners.click({});
  await settle();
  const checks = r.attachPosts.filter((p: any) => p.url === '/attach/check');
  assert.equal(checks.length, 2);
  assert.equal(checks[1].init.method, 'POST');
  assert.equal(checks[1].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(checks[1].init.body), { path: 'C:\\r' });
  assert.equal(r.attachStepNodes[0].hidden, true);
  assert.equal(r.attachStepNodes[1].hidden, false);
  assert.equal(r.attachStep.textContent, 'step 2 of 3');
  assert.equal(r.attachHead.textContent, 'What Selfwind found in C:\\r, and what it will add:');
  assert.equal(r.attachFound.kids.length, 3);
  assert.equal(r.attachFound.kids[1].kids[0].textContent, 'none');
  assert.equal(r.attachFound.kids[1].kids[1].textContent, 'No test command found: type the one that runs your whole suite');
  assert.equal(r.attachSuite.value, '');
  r.state.attach['/attach/check'] = ATTACH_CHECK;
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachSuite.value, 'npm test');

  // Next shows step 3; Attach posts the path and the typed suite, and a refusal shows its reason.
  r.attachNext.listeners.click({});
  assert.equal(r.attachStepNodes[2].hidden, false);
  assert.equal(r.attachStep.textContent, 'step 3 of 3');
  r.attachSuite.value = 'npm run test:all';
  r.state.attach['/attach/add'] = { ok: false, reason: 'the repo list was not written' };
  r.attachGo.listeners.click({});
  await settle();
  const adds = r.attachPosts.filter((p: any) => p.url === '/attach/add');
  assert.equal(adds.length, 1);
  assert.equal(adds[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(adds[0].init.body), { path: 'C:\\r', suite: 'npm run test:all' });
  assert.equal(r.attachRefused3.textContent, 'the repo list was not written');
  assert.equal(r.attachRefused3.hidden, false);
  assert.equal(r.run.location.href, undefined);

  // An ok attach opens the repo's tab.
  r.state.attach['/attach/add'] = { ok: true, root: 'C:\\r', branch: 'main', commit: 'abc1234', said: 'attached' };
  r.attachGo.listeners.click({});
  await settle();
  assert.equal(r.run.location.href, '/?repo=' + encodeURIComponent('C:\\r'));
});

test('board attach steps', async () => {
  const r = boardRig();
  const chip = fakeNode({ 'data-act': 'attach' });
  const openChip = () => r.handlers.click(fakeEvent(within({ 'a[data-act="attach"]': chip })));

  // + New goal hides the panel.
  openChip();
  assert.equal(r.attachSection.hidden, false);
  r.newGoal.listeners.click({});
  assert.equal(r.attachSection.hidden, true);

  // Cancel hides the panel and clears the path.
  openChip();
  r.attachPath.value = 'C:\\r';
  r.attachCancel.listeners.click({});
  assert.equal(r.attachSection.hidden, true);
  assert.equal(r.attachPath.value, '');

  // Back goes one step at a time, and the label names the step shown.
  openChip();
  r.state.attach['/attach/check'] = ATTACH_CHECK;
  r.attachPath.value = 'C:\\r';
  r.attachCheck.listeners.click({});
  await settle();
  r.attachNext.listeners.click({});
  assert.equal(r.attachStep.textContent, 'step 3 of 3');
  r.attachBack3.listeners.click({});
  assert.equal(r.attachStepNodes[1].hidden, false);
  assert.equal(r.attachStepNodes[2].hidden, true);
  assert.equal(r.attachStep.textContent, 'step 2 of 3');
  r.attachBack2.listeners.click({});
  assert.equal(r.attachStepNodes[0].hidden, false);
  assert.equal(r.attachStepNodes[1].hidden, true);
  assert.equal(r.attachStep.textContent, 'step 1 of 3');

  // A check whose fetch rejects says the daemon cannot be reached, in the step 1 line.
  r.state.attachReject = true;
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachRefused1.textContent, 'The board cannot reach the daemon.');
  assert.equal(r.attachRefused1.hidden, false);

  // An attach whose fetch rejects says so in the step 3 line.
  r.state.attachReject = false;
  r.attachCheck.listeners.click({});
  await settle();
  r.attachNext.listeners.click({});
  r.state.attachReject = true;
  r.attachGo.listeners.click({});
  await settle();
  assert.equal(r.attachRefused3.textContent, 'The board cannot reach the daemon.');
  assert.equal(r.attachRefused3.hidden, false);
});

test('board attach rows', async () => {
  const r = boardRig();
  r.handlers.click(fakeEvent(within({ 'a[data-act="attach"]': fakeNode({ 'data-act': 'attach' }) })));

  // No remote gives the no-remote row, and the suite row follows it.
  r.state.attach['/attach/check'] = { ...ATTACH_CHECK, remote: null, adds: [] };
  r.attachPath.value = 'C:\\r';
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachFound.kids[0].kids[1].textContent, 'A git repository on branch main, with no remote');
  assert.equal(r.attachFound.kids[1].kids[1].textContent, 'Test command from package.json: npm test, used as the suite');

  // Nothing to add gives exactly one more row, a found row that says so.
  assert.equal(r.attachFound.kids.length, 3);
  assert.equal(r.attachFound.kids[2].kids[0].textContent, 'found');
  assert.equal(r.attachFound.kids[2].kids[1].textContent, 'Everything Selfwind needs is already there: nothing to commit');

  // Each file to add gets a row with its text.
  r.state.attach['/attach/check'] = ATTACH_CHECK;
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachFound.kids.length, 5);
  assert.equal(r.attachFound.kids[2].kids[0].textContent, 'adds');
  assert.equal(r.attachFound.kids[2].kids[1].textContent, 'selfwind.config.json with that suite');
  assert.equal(r.attachFound.kids[3].kids[1].textContent, '.selfwind/ as a line in .gitignore');
  assert.equal(r.attachFound.kids[4].kids[1].textContent, 'A Selfwind section in AGENTS.md');
});

test('board attach text', async () => {
  const r = boardRig();
  r.handlers.click(fakeEvent(within({ 'a[data-act="attach"]': fakeNode({ 'data-act': 'attach' }) })));

  r.state.attach['/attach/check'] = { ok: false, reason: '<b>x</b>' };
  r.attachPath.value = 'C:\\r';
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachRefused1.textContent, '<b>x</b>');

  r.state.attach['/attach/check'] = { ...ATTACH_CHECK, branch: '<i>y</i>', remote: null, suiteText: '<i>y</i>', adds: ['.gitignore'] };
  r.attachCheck.listeners.click({});
  await settle();
  assert.equal(r.attachSuite.value, '<i>y</i>');
  assert.equal(r.attachFound.kids[0].kids[1].textContent, 'A git repository on branch <i>y</i>, with no remote');
  assert.equal(r.attachFound.kids[1].kids[1].textContent, 'Test command from package.json: <i>y</i>, used as the suite');

  const nodes: any[] = [
    r.attachSection, r.attachStep, ...r.attachStepNodes, r.attachPath, r.attachCheck, r.attachCancel, r.attachRefused1, r.attachHead,
    r.attachFound, r.attachSuite, r.attachNext, r.attachBack2, r.attachRefused2, r.attachGo, r.attachBack3, r.attachRefused3,
  ];
  for (const row of r.attachFound.kids) nodes.push(row, ...row.kids);
  for (const node of nodes) assert.equal(node.innerHTML, '');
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
    assert.ok(Math.max(...gaps) < 1000, `the longest gap was ${Math.max(...gaps)} ms`);
    assert.deepEqual(d.cards.map((c) => c.id).sort(), goals);
    assert.ok(d.cards.every((c) => c.state === 'Ready'));
  } finally {
    for (const dir of [home, r]) removeDir(dir);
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
    assert.ok(took < 5000, `boardData took ${took} ms`);
    assert.equal(data.builder, '');
    assert.deepEqual(data.cards.map((c) => c.id), ['0001-a']);
  } finally {
    if (close !== null) await close();
    for (const dir of [home, r]) removeDir(dir);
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
    const realDestroy = net.Socket.prototype.destroy;
    let gitAtDestroy = -1;
    const destroy = mock.method(net.Socket.prototype, 'destroy', function (this: net.Socket, ...args: Parameters<net.Socket['destroy']>) {
      if (gitAtDestroy < 0) gitAtDestroy = spy.mock.callCount();
      return realDestroy.apply(this, args);
    });
    syncBuiltinESMExports();
    try {
      const before = spy.mock.callCount();
      await boardData(home);
      // the repo reads start before the knock of the silent builder destroys its socket
      assert.ok(gitAtDestroy > before, `the knock was destroyed after ${gitAtDestroy} git calls, and before the reads it was ${before}`);
    } finally {
      spy.mock.restore();
      destroy.mock.restore();
      syncBuiltinESMExports();
    }
  } finally {
    if (close !== null) await close();
    for (const dir of [home, r]) removeDir(dir);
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

test('short names card: a card shows no plan id and its label row holds no number', () => {
  const html = boardHtml(data([{ path: '/r/alpha', name: 'alpha', problem: null }], [card('/r/alpha', '0044-attach-a-repo-from-the-board-today-a', 'Ready', { title: 'Attach a repo from the board', mark: 'bug, high' })]), null);
  const start = html.indexOf('<article class="card"');
  const openEnd = html.indexOf('>', start) + 1;
  const openTag = html.slice(start, openEnd);
  const body = html.slice(openEnd, html.indexOf('</article>', openEnd));
  assert.equal(body.includes('0044-attach'), false);
  assert.equal(body.includes('class="id"'), false);
  const metaStart = body.indexOf('<p class="meta">');
  const meta = body.slice(metaStart, body.indexOf('</p>', metaStart) + 4);
  assert.equal(meta.includes('#44'), false);
  assert.equal(meta.includes('plan-no'), false);
  assert.ok(openTag.includes('data-id="0044-attach-a-repo-from-the-board-today-a"'));
  assert.equal(openTag.includes('title='), false);
});

test('short names number: numberOf drops leading zeros and needs a leading number', () => {
  assert.equal(numberOf('0044-x'), '#44');
  assert.equal(numberOf('0-x'), '#0');
  assert.equal(numberOf('x-1'), null);
  assert.equal(numberOf('44'), null);
});

test('short names title: the title line starts with the number', () => {
  const alpha = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const numbered = boardHtml(data(alpha, [card('/r/alpha', '0044-attach-a-repo-from-the-board-today-a', 'Ready', { title: 'Attach a repo from the board' })]), null);
  assert.ok(numbered.includes('<h3 class="title"><span class="plan-no">#44</span> Attach a repo from the board</h3>'));
  const plain = boardHtml(data(alpha, [card('/r/alpha', 'plain', 'Ready', { title: 'T' })]), null);
  assert.ok(plain.includes('<h3 class="title">T</h3>'));
  const angle = boardHtml(data(alpha, [card('/r/alpha', '0001-a', 'Ready', { title: '<b>x</b>' })]), null);
  assert.ok(angle.includes('<h3 class="title"><span class="plan-no">#1</span> &lt;b&gt;x&lt;/b&gt;</h3>'));
  assert.equal(angle.includes('<b>'), false);
});

test('short names labels: a chip never breaks and the row wraps whole labels', () => {
  const lines = pageHtml('tok').split('\n');
  const chip = lines.filter((l) => l.startsWith('.chip {'));
  assert.equal(chip.length, 1);
  assert.ok(chip[0].includes('white-space: nowrap;'));
  assert.equal(lines.filter((l) => l === '.meta { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin: 0; }').length, 1);
  assert.equal(lines.filter((l) => l.startsWith('.plan-no {')).length, 1);
  assert.ok(lines.includes(".plan-no { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 600; color: var(--muted); }"));
});

test('short names design: the artboards show no id on a card and #number before the card and panel titles', () => {
  const board = readFileSync(new URL('../design/project/Board.dc.html', import.meta.url), 'utf8');
  assert.equal(board.includes('>{{ item.id }}</span>'), false);
  assert.equal(board.split("num: '#' + Number(p.id.split('-')[0]),").length - 1, 1);
  assert.equal(board.split("sel: { ...selP, num: '#' + Number(selP.id.split('-')[0]), lane: laneName[selP.lane] },").length - 1, 1);
  assert.equal(board.split('>{{ item.num }}</span> {{ item.title }}</span>').length - 1, 3);
  assert.equal(board.split('>{{ sel.num }}</span> {{ sel.title }}</span>').length - 1, 1);
  assert.ok(board.split('display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap').length - 1 >= 3);
  const chips = [...board.matchAll(/<span style="([^"]*)">\{\{ item\.(repo|bugLabel) \}\}<\/span>/g)];
  assert.ok(chips.length >= 6);
  for (const m of chips) assert.ok(m[1].includes('white-space: nowrap'), m[0]);

  const comp = readFileSync(new URL('../design/project/Components.dc.html', import.meta.url), 'utf8');
  const sec = comp.slice(comp.indexOf('>Cards</span>'), comp.indexOf('The shadow tells the lane'));
  assert.equal(sec.includes('>0043-attach-from-board<'), false);
  assert.equal(sec.includes('>0041<'), false);
  assert.equal(sec.includes('>0040<'), false);
  assert.ok(sec.includes('>#43</span> Attach a repo from the board</span>'));
  assert.ok(sec.includes('>#41</span> One red suite run reverts or stops a plan</span>'));
  assert.ok(sec.includes('>#40</span> A model limit blocks the whole seat</span>'));
  assert.equal(sec.split('display: flex; gap: 6px 8px; align-items: center; flex-wrap: wrap').length - 1, 4);
  const styled = [...sec.matchAll(/style="([^"]*)"/g)].map((m) => m[1]).filter((st) => st.includes('border-radius: 6px; padding: 2px 7px'));
  assert.ok(styled.length >= 1);
  for (const st of styled) assert.ok(st.includes('white-space: nowrap'), st);
});

test('ticket reply box: selecting a card shows the box, Send posts repo, plan and text to /reply with the token and stops the event, an ok reply empties the box and reloads the panel, a refusal shows its reason, a network failure says the daemon cannot be reached, a submit with no card posts nothing, and closing hides the box', async () => {
  // Select and send: the box shows, Send posts to /reply with the token, the event stops at the form, and an ok reply empties the box and reloads the panel.
  const ok = boardRig();
  const a = cardA();
  ok.cards.push(a);
  ok.state.plan = { ok: true, body: '<h2>T</h2>' };
  ok.state.reply = { ok: true, said: 'replied on 0001-a; the lead plans it again with your reply', steps: [] };
  ok.handlers.click(fakeEvent(within({ 'article.card': a })));
  assert.equal(ok.replyForm.hidden, false);
  assert.equal(ok.replyRefused.hidden, true);
  await settle();
  ok.replyText.value = 'Keep the old name.';
  const sent = fakeEvent(null);
  ok.replyForm.listeners.submit(sent);
  assert.equal(sent.calls, 1);
  assert.equal(sent.stops, 1);
  assert.equal(ok.replySend.disabled, true);
  assert.equal(ok.posts.length, 1);
  assert.equal(ok.posts[0].url, '/reply');
  assert.equal(ok.posts[0].init.headers['X-Selfwind-Token'], 'tok');
  assert.deepEqual(JSON.parse(ok.posts[0].init.body), { repo: 'C:\\r', plan: '0001-a', text: 'Keep the old name.' });
  await settle();
  assert.equal(ok.said.textContent, 'replied on 0001-a; the lead plans it again with your reply');
  assert.equal(ok.said.hidden, false);
  assert.equal(ok.replyText.value, '');
  assert.equal(ok.replySend.disabled, false);
  assert.equal(ok.plans.length, 2);

  // Refusal: a reply that is not ok shows its reason, and keeps the text and the box.
  const refused = boardRig();
  const r1 = cardA();
  refused.cards.push(r1);
  refused.state.reply = { ok: false, reason: 'not on the board: 0001-a' };
  refused.handlers.click(fakeEvent(within({ 'article.card': r1 })));
  refused.replyText.value = 'x';
  refused.replyForm.listeners.submit(fakeEvent(null));
  await settle();
  assert.equal(refused.replyRefused.textContent, 'not on the board: 0001-a');
  assert.equal(refused.replyRefused.hidden, false);
  assert.equal(refused.replySend.disabled, false);
  assert.equal(refused.replyText.value, 'x');

  // Network failure: the daemon cannot be reached, and Send is enabled again.
  const down = boardRig();
  const d1 = cardA();
  down.cards.push(d1);
  down.handlers.click(fakeEvent(within({ 'article.card': d1 })));
  await settle();
  down.state.reject = true;
  down.replyText.value = 'x';
  down.replyForm.listeners.submit(fakeEvent(null));
  await settle();
  assert.equal(down.replyRefused.textContent, 'The board cannot reach the daemon.');
  assert.equal(down.replyRefused.hidden, false);
  assert.equal(down.replySend.disabled, false);

  // No card: a submit stops at the form and posts nothing.
  const none = boardRig();
  const n = fakeEvent(null);
  none.replyForm.listeners.submit(n);
  assert.equal(n.calls, 1);
  assert.equal(n.stops, 1);
  assert.equal(none.posts.length, 0);

  // Close: the box hides and empties, and a submit then posts nothing.
  const close = boardRig();
  const c1 = cardA();
  close.cards.push(c1);
  close.handlers.click(fakeEvent(within({ 'article.card': c1 })));
  close.replyText.value = 'half written';
  close.panelHandlers.click(fakeEvent(within({ 'button[data-act="close"]': fakeNode({ 'data-act': 'close' }) })));
  assert.equal(close.replyForm.hidden, true);
  assert.equal(close.replyText.value, '');
  const plansBefore = close.plans.length;
  close.replyForm.listeners.submit(fakeEvent(null));
  await settle();
  assert.equal(close.posts.length, 0);
  assert.equal(close.plans.length, plansBefore);
});

test('ticket reply design: the Selected plan panel of the artboard has the replies list and the Reply box, and the Components artboard has the reply item read and waiting', () => {
  const board = readFileSync(new URL('../design/project/Board.dc.html', import.meta.url), 'utf8');
  const list = board.indexOf('data-part="replies"');
  const boxAt = board.indexOf('data-part="reply-box"');
  assert.ok(list >= 0, 'the artboard has the replies list');
  assert.ok(boxAt > list, 'the Reply box comes after the replies list');
  const listPart = board.slice(list, boxAt);
  assert.ok(listPart.includes('class="reply-item"') && listPart.includes('data-read="yes"') && listPart.includes('data-read="no"'));
  const box = board.slice(boxAt, board.indexOf('Send', boxAt) + 'Send'.length);
  assert.ok(box.includes('<textarea'), 'the Reply box has a textarea');
  assert.ok(box.endsWith('Send'), 'the Reply box has the Send button');

  const components = readFileSync(new URL('../design/project/Components.dc.html', import.meta.url), 'utf8');
  assert.ok(/class="reply-item" data-read="yes"/.test(components), 'Components has the read reply item');
  assert.ok(/class="reply-item" data-read="no"/.test(components), 'Components has the waiting reply item');
});

// Image fixtures: the signature bytes and then zeros, built at run time.
function pngBytes(): Buffer { return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]); }
function jpegBytes(): Buffer { return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(8)]); }
function imageFile(type: string, bytes: Buffer, size = bytes.length): any { return { type, size, b64: bytes.toString('base64') }; }
function pasteOf(files: any[]): any {
  const e = fakeEvent(null);
  e.clipboardData = { items: files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })) };
  return e;
}
function dropEvent(files: any[], types: string[] = ['Files']): any {
  const e = fakeEvent(null);
  e.dataTransfer = { files, types };
  return e;
}

test('board image paste: a pasted png and a dropped jpeg in the Reply box show as thumbnails, the remove button drops one, Send posts the rest as type and data, and an ok reply clears them', async () => {
  const rig = boardRig();
  const a = cardA();
  rig.cards.push(a);
  rig.state.plan = { ok: true, body: '<h2>T</h2>' };
  rig.state.reply = { ok: true, said: 'replied on 0001-a', steps: [] };
  rig.handlers.click(fakeEvent(within({ 'article.card': a })));
  await settle();
  assert.equal(rig.replyThumbs.hidden, true);

  // A paste with no image file is left to the browser.
  const text = fakeEvent(null);
  text.clipboardData = { items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }] };
  rig.replyText.listeners.paste(text);
  assert.equal(text.calls, 0);

  // A pasted png shows as one thumbnail.
  const png = imageFile('image/png', pngBytes());
  const pasted = pasteOf([png]);
  rig.replyText.listeners.paste(pasted);
  assert.equal(pasted.calls, 1);
  assert.equal(rig.replyThumbs.hidden, false);
  assert.equal(rig.replyThumbs.kids.length, 1);

  // A dragover with files is allowed; one without files is not.
  const over = dropEvent([], ['Files']);
  rig.replyText.listeners.dragover(over);
  assert.equal(over.calls, 1);
  const textDrag = dropEvent([], ['text/plain']);
  rig.replyText.listeners.dragover(textDrag);
  assert.equal(textDrag.calls, 0);

  // A dropped jpeg is the second thumbnail; each has its alt, its remove label, and never got innerHTML.
  const jpeg = imageFile('image/jpeg', jpegBytes());
  const dropped = dropEvent([jpeg]);
  rig.replyText.listeners.drop(dropped);
  assert.equal(dropped.calls, 1);
  assert.equal(rig.replyThumbs.kids.length, 2);
  const [first, second] = rig.replyThumbs.kids;
  assert.equal(first.kids[0].alt, 'Image 1');
  assert.equal(first.kids[1].getAttribute('aria-label'), 'Remove image 1');
  assert.equal(second.kids[0].alt, 'Image 2');
  assert.equal(second.kids[1].getAttribute('aria-label'), 'Remove image 2');
  for (const node of [rig.replyThumbs, first, first.kids[0], first.kids[1], second, second.kids[0], second.kids[1]]) {
    assert.deepEqual(node.innerSets, []);
  }

  // The remove button of the png drops it; the jpeg renumbers to Image 1 and the box stays shown.
  first.kids[1].listeners.click({});
  assert.equal(rig.replyThumbs.kids.length, 1);
  assert.equal(rig.replyThumbs.kids[0].kids[0].alt, 'Image 1');
  assert.ok(rig.replyThumbs.kids[0].kids[0].src.startsWith('data:image/jpeg;base64,'));
  assert.equal(rig.replyThumbs.hidden, false);

  // Send posts the rest as type and data, and an ok reply clears the images and hides the thumbnails.
  rig.replyText.value = 'Keep it.';
  rig.replyForm.listeners.submit(fakeEvent(null));
  assert.deepEqual(JSON.parse(rig.posts[0].init.body), {
    repo: 'C:\\r', plan: '0001-a', text: 'Keep it.', images: [{ type: 'image/jpeg', data: jpeg.b64 }],
  });
  await settle();
  assert.equal(rig.replyThumbs.kids.length, 0);
  assert.equal(rig.replyThumbs.hidden, true);
  assert.equal(rig.replyText.value, '');
});

test('board image limits: a gif, a file over 5 MB and a sixth image are refused with their line and add no thumbnail', async () => {
  const rig = boardRig();
  const a = cardA();
  rig.cards.push(a);
  rig.state.plan = { ok: true, body: '' };
  rig.handlers.click(fakeEvent(within({ 'article.card': a })));
  await settle();

  rig.replyText.listeners.drop(dropEvent([imageFile('image/gif', Buffer.alloc(8))]));
  assert.equal(rig.replyRefused.textContent, 'Only png, jpeg or webp images.');
  assert.equal(rig.replyRefused.hidden, false);
  assert.equal(rig.replyThumbs.kids.length, 0);
  assert.equal(rig.replyThumbs.hidden, true);

  rig.replyText.listeners.drop(dropEvent([imageFile('image/png', pngBytes(), 5 * 1024 * 1024 + 1)]));
  assert.equal(rig.replyRefused.textContent, 'An image is at most 5 MB.');
  assert.equal(rig.replyThumbs.kids.length, 0);

  for (let i = 0; i < 5; i++) rig.replyText.listeners.drop(dropEvent([imageFile('image/png', pngBytes())]));
  assert.equal(rig.replyThumbs.kids.length, 5);
  rig.replyText.listeners.drop(dropEvent([imageFile('image/png', pngBytes())]));
  assert.equal(rig.replyRefused.textContent, 'At most 5 images per message.');
  assert.equal(rig.replyThumbs.kids.length, 5);
});

test('board image design: the Board artboard has the thumbnails in the Reply box, a reply and the goal, and the Components artboard has the thumbnail with its remove button', () => {
  const board = readFileSync(new URL('../design/project/Board.dc.html', import.meta.url), 'utf8');
  const box = board.slice(board.indexOf('data-part="reply-box"'));
  assert.ok(box.indexOf('<textarea') < box.indexOf('data-part="thumbs"'), box);
  assert.ok(box.includes('class="thumb-remove"'), box);
  const reply = board.indexOf('class="reply-images"');
  assert.ok(reply > board.indexOf('data-part="replies"') && reply < board.indexOf('data-part="reply-box"'), board);
  assert.ok(board.slice(reply).includes('class="thumb"'), board);
  const goal = board.indexOf('class="images"');
  assert.ok(goal > 0 && goal < board.indexOf('data-part="replies"'), board);
  assert.equal(board.slice(goal, board.indexOf('data-part="replies"')).split('class="thumb"').length - 1, 2);

  const components = readFileSync(new URL('../design/project/Components.dc.html', import.meta.url), 'utf8');
  const thumb = components.indexOf('class="thumb"');
  assert.ok(thumb > 0, components);
  assert.ok(components.indexOf('class="thumb-remove"') > thumb, components);
});

test('board image paste: selecting another card or closing the panel clears the pasted images of the Reply box', async () => {
  const rig = boardRig();
  const a = cardA();
  const b = cardB();
  rig.cards.push(a, b);
  rig.state.plan = { ok: true, body: '<h2>T</h2>' };
  rig.handlers.click(fakeEvent(within({ 'article.card': a })));
  await settle();
  rig.replyText.listeners.paste(pasteOf([imageFile('image/png', pngBytes())]));
  assert.equal(rig.replyThumbs.kids.length, 1);
  assert.equal(rig.replyThumbs.hidden, false);

  // Another card: the images of the first plan do not go on to the next one.
  rig.handlers.click(fakeEvent(within({ 'article.card': b })));
  await settle();
  assert.equal(rig.replyThumbs.kids.length, 0);
  assert.equal(rig.replyThumbs.hidden, true);

  // Close: the images of the open plan go too.
  rig.replyText.listeners.paste(pasteOf([imageFile('image/png', pngBytes())]));
  assert.equal(rig.replyThumbs.kids.length, 1);
  rig.panelHandlers.click(fakeEvent(within({ 'button[data-act="close"]': fakeNode({ 'data-act': 'close' }) })));
  assert.equal(rig.replyThumbs.kids.length, 0);
  assert.equal(rig.replyThumbs.hidden, true);
});

test('board goal repo tab: a goal goes to the open repo tab, not the first listed repo', async () => {
  const r = boardRig();
  const sent = () => r.intakePosts.filter((p: any) => p.url === '/intake/new');
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\first', name: 'first' }, { path: 'C:\\r', name: 'r' }], intakes: [] };
  r.run.listIntakes();
  await settle();
  r.state.intake['/intake/new'] = { ok: true, intake: intakeRec({ id: 'a1' }) };

  r.run.location.search = '?repo=' + encodeURIComponent('C:\\r');
  r.intakeIdea.value = 'a thing';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  assert.equal(JSON.parse(sent()[0].init.body).repo, 'C:\\r');

  r.run.location.search = '?repo=%2Fr%2Fbeta';
  r.intakeIdea.value = 'b thing';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  assert.equal(JSON.parse(sent()[1].init.body).repo, '/r/beta');
});

test('board goal repo empty: an empty repo parameter posts an empty repo, not the first listed repo', async () => {
  const r = boardRig();
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\first', name: 'first' }], intakes: [] };
  r.run.listIntakes();
  await settle();
  r.state.intake['/intake/new'] = { ok: false, reason: 'not a listed repo: ' };
  r.run.location.search = '?repo=';
  r.intakeIdea.value = 'a thing';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  const sent = r.intakePosts.filter((p: any) => p.url === '/intake/new');
  assert.equal(JSON.parse(sent[0].init.body).repo, '');
});

test('board goal repo raw: a repo parameter that does not decode is posted raw and does not throw', async () => {
  const r = boardRig();
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\first', name: 'first' }], intakes: [] };
  r.run.listIntakes();
  await settle();
  r.state.intake['/intake/new'] = { ok: false, reason: 'not a listed repo: 100%' };
  r.run.location.search = '?repo=100%';
  r.intakeIdea.value = 'a thing';
  assert.doesNotThrow(() => r.intakeForm.listeners.submit(fakeEvent({})));
  await settle();
  const sent = r.intakePosts.filter((p: any) => p.url === '/intake/new');
  assert.equal(JSON.parse(sent[0].init.body).repo, '100%');
});

test('board goal repo all: on All repos a goal goes to the first listed repo, or an empty repo when none is listed', async () => {
  const r = boardRig();
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\a', name: 'a' }, { path: 'C:\\b', name: 'b' }], intakes: [] };
  r.run.listIntakes();
  await settle();
  r.state.intake['/intake/new'] = { ok: true, intake: intakeRec({ id: 'a1' }) };
  r.run.location.search = '';
  r.intakeIdea.value = 'a thing';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  const sent = () => r.intakePosts.filter((p: any) => p.url === '/intake/new');
  assert.equal(JSON.parse(sent()[0].init.body).repo, 'C:\\a');

  r.state.intake['/intake/list'] = { ok: true, repos: [], intakes: [] };
  r.run.listIntakes();
  await settle();
  r.state.intake['/intake/new'] = { ok: false, reason: 'not a listed repo: ' };
  r.intakeIdea.value = 'b thing';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  assert.equal(JSON.parse(sent()[1].init.body).repo, '');
  assert.equal(r.intakeRefused.textContent, 'not a listed repo: ');
  assert.equal(r.intakeRefused.hidden, false);
});

test('board image new goal: a pasted png in the New goal text shows a thumbnail and is posted to /intake/new as type and data, an ok reply clears it so the next post has no images, and Cancel clears it', async () => {
  const r = boardRig();
  r.newGoal.listeners.click({});
  r.run.location.search = '?repo=' + encodeURIComponent('C:\r');
  r.intakeIdea.value = 'a thing';
  assert.equal(r.intakeThumbs.hidden, true);

  // A pasted png shows as one thumbnail under the text.
  const png = imageFile('image/png', pngBytes());
  const pasted = pasteOf([png]);
  r.intakeIdea.listeners.paste(pasted);
  assert.equal(pasted.calls, 1);
  assert.equal(r.intakeThumbs.hidden, false);
  assert.equal(r.intakeThumbs.kids.length, 1);
  assert.equal(r.intakeThumbs.kids[0].kids[1].getAttribute('aria-label'), 'Remove image 1');

  // Show the direction posts the idea with the image as type and data; an ok reply clears the images.
  r.state.intake['/intake/new'] = { ok: true, intake: intakeRec({ id: 'a1' }) };
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  const first = r.intakePosts.filter((p: any) => p.url === '/intake/new')[0];
  assert.deepEqual(JSON.parse(first.init.body), { repo: 'C:\r', idea: 'a thing', images: [{ type: 'image/png', data: png.b64 }] });
  assert.equal(r.intakeThumbs.kids.length, 0);
  assert.equal(r.intakeThumbs.hidden, true);

  // The next post has no images key at all.
  r.newGoal.listeners.click({});
  r.intakeIdea.value = 'another';
  r.intakeForm.listeners.submit(fakeEvent({}));
  await settle();
  const second = r.intakePosts.filter((p: any) => p.url === '/intake/new')[1];
  assert.deepEqual(JSON.parse(second.init.body), { repo: 'C:\r', idea: 'another' });

  // Cancel clears a pasted image.
  r.newGoal.listeners.click({});
  r.intakeIdea.listeners.paste(pasteOf([imageFile('image/png', pngBytes())]));
  assert.equal(r.intakeThumbs.kids.length, 1);
  r.intakeCancel.listeners.click({});
  assert.equal(r.intakeThumbs.kids.length, 0);
  assert.equal(r.intakeThumbs.hidden, true);
});

test('board image intake design: the New goal panel of the Board artboard has a data-part intake-thumbs element under its textarea with a thumbnail and its remove button', () => {
  const board = readFileSync(new URL('../design/project/Board.dc.html', import.meta.url), 'utf8');
  const part = board.indexOf('data-part="intake-thumbs"');
  assert.ok(part > board.indexOf('id="goal-idea"'), board);
  const line = board.slice(part, board.indexOf('\n', part));
  const thumb = line.indexOf('class="thumb"');
  assert.ok(thumb > 0, line);
  assert.ok(line.indexOf('class="thumb-remove"') > thumb, line);
});

// The example direction of the fixture, the one the board and the artboard draw.
const EXAMPLE = JSON.parse(readFileSync(new URL('./fixtures/direction.json', import.meta.url), 'utf8'));

// Every node under a drawn node, the node itself first.
function treeOf(node: any): any[] {
  const out: any[] = [];
  const walk = (n: any): void => {
    out.push(n);
    for (const k of n.kids ?? []) walk(k);
  };
  walk(node);
  return out;
}

// The nodes under a node that carry a class name.
function classed(node: any, name: string): any[] {
  return treeOf(node).filter((n) => String(n.className ?? '').split(' ').includes(name));
}

function buttonNamed(node: any, label: string): any {
  return treeOf(node).find((n) => n.tag === 'button' && n.textContent === label);
}

function rowsOf(table: any): any[] {
  return treeOf(table).filter((n) => n.tag === 'tr');
}

async function drawList(r: any, intakes: unknown[]): Promise<void> {
  r.state.intake['/intake/list'] = { ok: true, repos: [{ path: 'C:\\r', name: 'r' }], intakes };
  r.run.listIntakes();
  await settle();
}

// Each record drawn alone: the record in #intake-now, one per record, in order.
async function drawEach(r: any, recs: unknown[]): Promise<any[]> {
  const boxes: any[] = [];
  for (const rec of recs) {
    await drawList(r, [rec]);
    boxes.push(r.intakeNow.kids[0]);
  }
  return boxes;
}

test('glance direction view: a waiting JSON direction draws its blocks in order, and a text direction stays plain', async () => {
  const r = boardRig();
  const [box, text, broken] = await drawEach(r, [
    intakeRec({ id: 'v1', idea: 'a short idea', state: 'waiting', direction: JSON.stringify(EXAMPLE) }),
    intakeRec({ id: 'v2', state: 'waiting', direction: 'Goal: z' }),
    intakeRec({ id: 'v3', state: 'waiting', direction: '{"title": "t"' }),
  ]);
  assert.deepEqual(classed(box, 'dir-labels')[0].kids.map((k: any) => k.textContent), ['r', 'bug', '1 plan', 'waiting for your yes']);
  assert.equal(classed(box, 'dir-title')[0].textContent, EXAMPLE.title);
  assert.equal(classed(box, 'dir-idea')[0].textContent, `Your idea: “${EXAMPLE.idea}”`);
  assert.equal(classed(box, 'dir-summary')[0].textContent, EXAMPLE.summary);

  const before = classed(box, 'dir-before')[0];
  assert.deepEqual(classed(before, 'mini').map((n: any) => n.textContent), ['#44 building', '#40 waiting', '#39 waiting', '#38 waiting']);
  assert.equal(classed(before, 'mini-run').length, 1);
  assert.equal(classed(before, 'mini-wrong').length, 3);
  const after = classed(box, 'dir-after')[0];
  assert.ok(classed(after, 'mini').some((n: any) => n.textContent === '#40 ▰▰▱ 2/3'));

  assert.equal(rowsOf(classed(box, 'dir-in')[0]).length, 3);
  assert.equal(rowsOf(classed(box, 'dir-out')[0]).length, 3);
  assert.equal(classed(box, 'dir-check')[0].kids.length, 3);
  assert.equal(classed(box, 'dir-q').length, 2);
  assert.deepEqual(classed(box, 'opt').map((n: any) => n.textContent), ['★ Board only', 'Both', '★ Progress bar', 'A label resumes']);
  assert.equal(classed(box, 'dir-refs')[0].kids.filter((k: any) => k.tag === 'code').length, 4);
  assert.deepEqual(classed(box, 'dir-btns')[0].kids.map((k: any) => k.textContent), ['Yes, start it', 'Correct it', 'Cancel']);

  assert.deepEqual(box.kids.map((k: any) => k.className), [
    'dir-labels', 'dir-title', 'dir-idea', 'dir-summary', 'dir-sec', 'dir-cols', 'dir-sec', 'dir-sec', 'dir-sec', 'correct', 'dir-btns', 'refused',
  ]);
  assert.equal(classed(box, 'direction').length, 0);
  assert.equal(classed(box, 'intake-idea').length, 0);
  assert.ok(treeOf(box).every((n) => n.innerHTML === ''));

  const pill = buttonNamed(box, '★ Board only');
  assert.equal(pill.getAttribute('type'), 'button');
  assert.equal(pill.getAttribute('data-point'), '0');
  assert.equal(pill.getAttribute('data-option'), '0');
  assert.equal(buttonNamed(box, 'Both').getAttribute('data-option'), '1');

  assert.equal(classed(text, 'direction')[0].textContent, 'Goal: z');
  assert.equal(classed(text, 'intake-idea').length, 1);
  assert.equal(classed(broken, 'direction')[0].textContent, '{"title": "t"');
  assert.equal(classed(broken, 'dir-title').length, 0);
});

test('glance direction edges: a JSON direction with a block of the wrong type draws what it can, and the rest stays plain', async () => {
  const r = boardRig();
  const direction = (d: unknown) => JSON.stringify(d);
  const list = await drawEach(r, [
    intakeRec({ id: 'e1', state: 'waiting', direction: direction({ title: 1, summary: 's' }) }),
    intakeRec({ id: 'e2', state: 'waiting', direction: direction({ title: 't' }) }),
    intakeRec({ id: 'e3', state: 'waiting', direction: direction({ title: 't', summary: 's', in: 'x', openPoints: 'x', beforeAfter: { before: null } }) }),
    intakeRec({ id: 'e4', idea: 'abcd '.repeat(40).trim(), state: 'waiting', direction: direction({ title: 't', summary: 's' }) }),
    intakeRec({ id: 'e5', state: 'waiting', direction: direction({ ...EXAMPLE, labels: { bug: false, plans: 3 } }) }),
    intakeRec({ id: 'e6', state: 'waiting', direction: direction({ ...EXAMPLE, parts: ['a', 'b'] }) }),
    intakeRec({ id: 'e7', state: 'waiting', error: 'went wrong', direction: direction(EXAMPLE) }),
  ]);
  assert.equal(classed(list[0], 'direction')[0].textContent, '{"title":1,"summary":"s"}');
  assert.equal(classed(list[0], 'intake-idea').length, 1);
  assert.equal(classed(list[1], 'direction')[0].textContent, '{"title":"t"}');
  assert.equal(classed(list[1], 'intake-idea').length, 1);

  const broken = list[2];
  assert.equal(classed(broken, 'dir-title')[0].textContent, 't');
  assert.equal(classed(broken, 'dir-summary')[0].textContent, 's');
  assert.equal(classed(broken, 'dir-ba').length, 0);
  assert.equal(classed(broken, 'dir-in').length, 0);
  assert.equal(classed(broken, 'dir-q').length, 0);

  assert.equal(classed(list[3], 'dir-idea')[0].textContent, 'Your idea: “' + 'abcd '.repeat(23) + 'abcd…”');

  assert.deepEqual(classed(list[4], 'dir-labels')[0].kids.map((k: any) => k.textContent), ['r', '3 plans', 'waiting for your yes']);
  assert.equal(classed(list[4], 'chip-bug').length, 0);

  const sixth = list[5];
  const parts = classed(sixth, 'dir-parts');
  assert.equal(parts.length, 1);
  assert.deepEqual(parts[0].kids.map((k: any) => [k.tag, k.textContent]), [['li', 'a'], ['li', 'b']]);
  const secs = sixth.kids.filter((k: any) => k.className === 'dir-sec');
  const evidence = secs.findIndex((s: any) => classed(s, 'dir-refs').length === 1);
  assert.ok(evidence >= 0 && secs.findIndex((s: any) => classed(s, 'dir-parts').length === 1) === evidence + 1);

  const failed = list[6];
  const refusedAt = failed.kids.findIndex((k: any) => k.className === 'refused' && k.textContent === 'went wrong');
  assert.ok(refusedAt >= 0 && refusedAt < failed.kids.findIndex((k: any) => k.className === 'dir-btns'));
});

test('glance direction code: text between backticks becomes a code element, and the rest a span', async () => {
  const r = boardRig();
  const direction = JSON.stringify({ title: 't', summary: 's', out: ['`answer` and `boardAnswer`: they only write and wake', 'x `y` z `w'] });
  const [box] = await drawEach(r, [intakeRec({ id: 'c1', state: 'waiting', direction })]);
  const out = classed(box, 'dir-out')[0];
  const cell = (i: number) => rowsOf(out)[i].kids[1].kids.map((k: any) => [k.tag, k.textContent]);
  assert.deepEqual(cell(0), [['code', 'answer'], ['span', ' and '], ['code', 'boardAnswer'], ['span', ': they only write and wake']]);
  assert.deepEqual(cell(1), [['span', 'x '], ['code', 'y'], ['span', ' z `w']]);
});

test('glance direction pills: picked options go with Yes, start it and the correction, and the picks survive a redraw', async () => {
  const r = boardRig();
  await drawEach(r, [intakeRec({ id: 'p1', state: 'waiting', direction: JSON.stringify(EXAMPLE) })]);
  const pills = () => classed(r.intakeNow.kids[0], 'opt').map((n: any) => [n.textContent, n.getAttribute('aria-pressed')]);
  const yesPosts = () => r.intakePosts.filter((p: any) => p.url === '/intake/yes');
  const press = async (label: string): Promise<void> => {
    buttonNamed(r.intakeNow.kids[0], label).listeners.click({});
    await settle();
  };

  await press('Yes, start it');
  assert.deepEqual(JSON.parse(yesPosts()[0].init.body), { id: 'p1' });

  buttonNamed(r.intakeNow.kids[0], 'Both').listeners.click({});
  assert.deepEqual(pills(), [['★ Board only', 'false'], ['Both', 'true'], ['★ Progress bar', 'false'], ['A label resumes', 'false']]);
  buttonNamed(r.intakeNow.kids[0], '★ Board only').listeners.click({});
  assert.deepEqual(pills().slice(0, 2), [['★ Board only', 'true'], ['Both', 'false']]);
  buttonNamed(r.intakeNow.kids[0], '★ Board only').listeners.click({});
  assert.deepEqual(pills().slice(0, 2), [['★ Board only', 'false'], ['Both', 'false']]);

  buttonNamed(r.intakeNow.kids[0], 'Both').listeners.click({});
  buttonNamed(r.intakeNow.kids[0], '★ Progress bar').listeners.click({});
  r.run.listIntakes();
  await settle();
  assert.deepEqual(pills().filter((p: any[]) => p[1] === 'true').map((p: any[]) => p[0]), ['Both', '★ Progress bar']);

  await press('Yes, start it');
  assert.deepEqual(JSON.parse(yesPosts()[1].init.body), { id: 'p1', choices: [{ point: 0, option: 1 }, { point: 1, option: 0 }] });
  assert.ok(pills().every((p: any[]) => p[1] === 'false'));

  buttonNamed(r.intakeNow.kids[0], 'Both').listeners.click({});
  await press('Correct it');
  const correct = r.intakeNow.kids[0].kids.find((k: any) => k.className === 'correct');
  assert.equal(correct.hidden, false);
  correct.kids.find((k: any) => k.tag === 'textarea').value = 'use x';
  await press('Send');
  const last = JSON.parse(yesPosts()[2].init.body);
  assert.deepEqual(last, { id: 'p1', correction: 'use x', choices: [{ point: 0, option: 1 }] });
});

test('glance direction css: the view has its exact rules, and the page keeps its one address', () => {
  const page = pageHtml('tok');
  for (const rule of [
    '.dir-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }',
    '.dir-ba { display: grid; grid-template-columns: 1fr 40px 1fr; gap: 12px; align-items: center; }',
    '.opt[aria-pressed="true"] { background: var(--yellow); color: var(--ground); border-color: var(--yellow); }',
    '@media (max-width: 640px) { .dir-cols, .dir-ba { grid-template-columns: 1fr; } .dir-arrow { transform: rotate(90deg); } }',
  ]) assert.ok(page.includes(rule), rule);
  assert.equal((page.match(/https?:\/\//g) ?? []).length, 1);
  assert.ok(page.includes('href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap"'));
});

test('glance direction artboard: the Board artboard shows the direction view with a Cancel link, and keeps the bug branch', () => {
  const art = readFileSync(new URL('../design/project/Board.dc.html', import.meta.url), 'utf8');
  const count = (s: string): number => art.split(s).length - 1;
  const waiting = art.slice(art.indexOf('{{ curNeedsYes }}'), art.indexOf('The evidence shows a fault, so no yes is needed.'));
  for (const part of ['waiting for your yes', EXAMPLE.title, '★ Board only', '>Cancel</button>']) assert.ok(waiting.includes(part), part);
  assert.equal(count('>No</button>'), 0);
  assert.equal(count('The evidence shows a fault, so no yes is needed.'), 1);
  assert.equal(count('Skip ahead'), 1);
  assert.equal(count('{{ cur.text }}'), 1);
  assert.ok(art.slice(art.indexOf('{{ cur.text }}') - 400, art.indexOf('{{ cur.text }}')).includes('{{ curIsBug }}'));
});

test('glance direction view: the In and Out rows carry their marks, the recommended option is marked, and Cancel is the dir-x link', async () => {
  const r = boardRig();
  const [box] = await drawEach(r, [intakeRec({ id: 'v4', state: 'waiting', direction: JSON.stringify(EXAMPLE) })]);
  assert.deepEqual(rowsOf(classed(box, 'dir-in')[0]).map((row: any) => row.kids[0].textContent), ['✓', '✓', '✓']);
  assert.deepEqual(rowsOf(classed(box, 'dir-out')[0]).map((row: any) => row.kids[0].textContent), ['–', '–', '–']);
  assert.equal(buttonNamed(box, '★ Board only').className, 'opt opt-rec');
  assert.equal(buttonNamed(box, 'Both').className, 'opt');
  assert.equal(buttonNamed(classed(box, 'dir-btns')[0], 'Cancel').className, 'dir-x');
});

test('glance direction edges: an idea over 120 characters with no space is cut at 120 and gets the ellipsis', async () => {
  const r = boardRig();
  const idea = 'x'.repeat(130);
  const [box] = await drawEach(r, [intakeRec({ id: 'e8', idea, state: 'waiting', direction: JSON.stringify({ title: 't', summary: 's' }) })]);
  assert.equal(classed(box, 'dir-idea')[0].textContent, 'Your idea: “' + 'x'.repeat(120) + '…”');
});

test('glance direction edges: a block of a wrong type is left out without a throw, for out, doneWhen, evidence, parts and labels', async () => {
  const r = boardRig();
  const [wrong, typed] = await drawEach(r, [
    intakeRec({ id: 'e9', state: 'waiting', direction: JSON.stringify({ title: 't', summary: 's', out: 'x', doneWhen: 'x', evidence: 'x', parts: 'x', labels: 'x' }) }),
    intakeRec({ id: 'e10', state: 'waiting', direction: JSON.stringify({ title: 't', summary: 's', labels: { bug: 'yes', plans: '2' } }) }),
  ]);
  assert.equal(classed(wrong, 'dir-title')[0].textContent, 't');
  assert.equal(classed(wrong, 'dir-out').length, 0);
  assert.equal(classed(wrong, 'dir-check').length, 0);
  assert.equal(classed(wrong, 'dir-refs').length, 0);
  assert.equal(classed(wrong, 'dir-parts').length, 0);
  assert.deepEqual(classed(wrong, 'dir-labels')[0].kids.map((k: any) => k.textContent), ['r', 'waiting for your yes']);

  assert.deepEqual(classed(typed, 'dir-labels')[0].kids.map((k: any) => k.textContent), ['r', 'waiting for your yes']);
  assert.equal(classed(typed, 'chip-bug').length, 0);
});

test('glance direction pills: a correction that the board accepts clears the picks of its record', async () => {
  const r = boardRig();
  await drawEach(r, [intakeRec({ id: 'p2', state: 'waiting', direction: JSON.stringify(EXAMPLE) })]);
  buttonNamed(r.intakeNow.kids[0], 'Both').listeners.click({});
  buttonNamed(r.intakeNow.kids[0], 'Correct it').listeners.click({});
  const correct = r.intakeNow.kids[0].kids.find((k: any) => k.className === 'correct');
  correct.kids.find((k: any) => k.tag === 'textarea').value = 'use x';
  buttonNamed(correct, 'Send').listeners.click({});
  await settle();
  const posts = r.intakePosts.filter((p: any) => p.url === '/intake/yes');
  assert.deepEqual(JSON.parse(posts[0].init.body), { id: 'p2', correction: 'use x', choices: [{ point: 0, option: 1 }] });
  const pressed = classed(r.intakeNow.kids[0], 'opt').map((n: any) => n.getAttribute('aria-pressed'));
  assert.deepEqual(pressed, ['false', 'false', 'false', 'false']);
});

test('glance direction css: a record with a direction view spaces its blocks 18px apart, and a text record keeps the panel as it was', async () => {
  const page = pageHtml('tok');
  assert.ok(page.includes('.intake-dir { gap: 18px; }'));
  assert.ok(page.indexOf('.intake-dir { gap: 18px; }') > page.indexOf('.intake { background: var(--card);'));
  const r = boardRig();
  const [first, second] = await drawEach(r, [
    intakeRec({ id: 'g1', state: 'waiting', direction: JSON.stringify(EXAMPLE) }),
    intakeRec({ id: 'g2', state: 'waiting', direction: 'Goal: z' }),
  ]);
  assert.equal(first.className, 'intake intake-dir');
  assert.equal(second.className, 'intake');
});

// Every node drawn in the Intake view: #intake-now, the waiting rows and the failed rows.
function intakeNodes(r: any): any[] {
  return [r.intakeNow, r.intakeList, r.intakeFailed].flatMap((n: any) => treeOf(n));
}

test('tabs board: the page opens on Board, and the chosen tab stays through a push and a click on + New goal', async () => {
  const r = boardRig();
  assert.equal(r.tabBoard.getAttribute('aria-pressed'), 'true');
  assert.equal(r.tabIntake.getAttribute('aria-pressed'), 'false');
  assert.equal(r.page.getAttribute('data-view'), 'board');
  assert.equal(r.intakeView.hidden, true);
  const page = pageHtml('tok');
  for (const rule of ['.wrap[data-view="intake"] #board > :not(.tabs) { display: none; }', '.wrap[data-view="intake"] #plan { display: none; }']) {
    assert.ok(page.includes(rule), rule);
  }

  r.tabIntake.listeners.click({});
  assert.equal(r.intakeView.hidden, false);
  assert.equal(r.page.getAttribute('data-view'), 'intake');
  assert.equal(r.tabBoard.getAttribute('aria-pressed'), 'false');
  assert.equal(r.tabIntake.getAttribute('aria-pressed'), 'true');

  r.sources[0].onmessage({ data: '<p>P</p>' });
  assert.equal(r.page.getAttribute('data-view'), 'intake');
  assert.equal(r.intakeView.hidden, false);

  r.run.listIntakes();
  await settle();
  assert.equal(r.page.getAttribute('data-view'), 'intake');
  assert.equal(r.intakeView.hidden, false);

  r.newGoal.listeners.click({});
  assert.equal(r.intakeForm.hidden, false);
  assert.equal(r.page.getAttribute('data-view'), 'intake');

  r.tabBoard.listeners.click({});
  assert.equal(r.page.getAttribute('data-view'), 'board');
  assert.equal(r.intakeView.hidden, true);
});

test('tabs count: the Intake tab counts the open and failed intakes but not the started ones, and waits for your yes only when the current intake waits', async () => {
  const r = boardRig();
  await drawList(r, [
    intakeRec({ id: 'r1', state: 'running', at: 2 }),
    intakeRec({ id: 'w1', state: 'waiting', direction: 'Goal: z', at: 3 }),
    intakeRec({ id: 'f1', state: 'failed', error: 'broke', at: 4 }),
    intakeRec({ id: 's1', state: 'started', plans: ['0040-a'], at: 1 }),
  ]);
  assert.equal(r.intakeCount.textContent, '3');
  assert.ok(intakeNodes(r).every((n) => n.getAttribute('data-intake') !== 's1'));
  assert.equal(r.intakeYes.hidden, true);

  await drawList(r, [
    intakeRec({ id: 'w1', state: 'waiting', direction: 'Goal: z', at: 1 }),
    intakeRec({ id: 'r1', state: 'running', at: 2 }),
  ]);
  assert.equal(r.intakeYes.hidden, false);
  assert.equal(r.intakeCount.textContent, '2');

  await drawList(r, []);
  assert.equal(r.intakeCount.textContent, '0');
  assert.equal(r.intakeYes.hidden, true);
  assert.equal(r.intakeNow.kids.length, 1);
  assert.equal(r.intakeNow.kids[0].textContent, 'No intake runs. Add a goal to start one.');
  assert.equal(r.intakeWaitingCount.textContent, '0');
  assert.equal(r.intakeList.kids.length, 1);
  assert.equal(r.intakeList.kids[0].textContent, 'Nothing waits. A new goal starts at once.');

  await drawList(r, [intakeRec({ id: 'f2', state: 'failed', error: 'broke' })]);
  assert.equal(r.intakeCount.textContent, '1');
  assert.equal(r.intakeYes.hidden, true);
});

test('tabs failed row: a failed intake stands as one row whose Retry posts its id to /intake/retry, and Remove to /intake/cancel', async () => {
  const r = boardRig();
  await drawList(r, [intakeRec({ id: 'f1', state: 'failed', idea: 'an idea', error: 'it broke', at: 5 })]);
  assert.equal(r.intakeFailed.kids.length, 1);
  const row = r.intakeFailed.kids[0];
  assert.equal(row.className, 'failed-row');
  assert.equal(row.getAttribute('data-intake'), 'f1');
  assert.ok(treeOf(row).some((n) => n.className === 'chip chip-failed' && n.textContent === 'failed'));
  assert.ok(treeOf(row).some((n) => n.textContent === 'r'));
  assert.equal(classed(row, 'failed-idea')[0].textContent, 'an idea');
  assert.equal(classed(row, 'failed-reason')[0].textContent, 'it broke');
  assert.equal(treeOf(r.intakeFailed).filter((n) => n.tag === 'button').length, 2);

  buttonNamed(row, 'Retry').listeners.click({});
  await settle();
  const retries = r.intakePosts.filter((p: any) => p.url === '/intake/retry');
  assert.equal(retries.length, 1);
  assert.deepEqual(JSON.parse(retries[0].init.body), { id: 'f1' });

  buttonNamed(r.intakeFailed.kids[0], 'Remove').listeners.click({});
  await settle();
  const removes = r.intakePosts.filter((p: any) => p.url === '/intake/cancel');
  assert.deepEqual(JSON.parse(removes[removes.length - 1].init.body), { id: 'f1' });

  await drawList(r, [
    intakeRec({ id: 'f3', state: 'failed', error: 'late', at: 9 }),
    intakeRec({ id: 'f2', state: 'failed', error: 'early', at: 3 }),
  ]);
  assert.deepEqual(r.intakeFailed.kids.map((k: any) => k.getAttribute('data-intake')), ['f2', 'f3']);

  r.state.intake['/intake/retry'] = { ok: false, reason: 'no such intake' };
  buttonNamed(r.intakeFailed.kids[0], 'Retry').listeners.click({});
  await settle();
  const shown = classed(r.intakeFailed.kids[0], 'refused');
  assert.equal(shown[0].textContent, 'no such intake');
  assert.equal(shown[0].hidden, false);

  r.state.intake['/intake/cancel'] = { ok: false, reason: 'cannot remove' };
  buttonNamed(r.intakeFailed.kids[0], 'Remove').listeners.click({});
  await settle();
  assert.equal(classed(r.intakeFailed.kids[0], 'refused')[0].textContent, 'cannot remove');

  assert.ok(intakeNodes(r).every((n) => n.textContent !== 'Dismiss'));
});

test('tabs line: Intake now shows the oldest open intake, and Intake waiting lists the others numbered in at order', async () => {
  const r = boardRig();
  await drawList(r, [
    intakeRec({ id: 'L3', state: 'waiting', direction: 'Goal: c', at: 30 }),
    intakeRec({ id: 'L1', state: 'running', at: 10 }),
    intakeRec({ id: 'L2', state: 'writing', at: 20 }),
  ]);
  assert.equal(r.intakeNow.kids[0].getAttribute('data-intake'), 'L1');
  assert.deepEqual(r.intakeList.kids.map((k: any) => k.className), ['wait-row', 'wait-row']);
  assert.deepEqual(r.intakeList.kids.map((k: any) => k.getAttribute('data-intake')), ['L2', 'L3']);
  assert.deepEqual(r.intakeList.kids.map((k: any) => classed(k, 'wait-no')[0].textContent), ['1', '2']);
  assert.equal(r.intakeWaitingCount.textContent, '2');

  await drawList(r, [
    intakeRec({ id: 'B1', state: 'running', idea: 'Bug: x', at: 1 }),
    intakeRec({ id: 'B2', state: 'running', idea: 'Bug: y', at: 2 }),
    intakeRec({ id: 'B3', state: 'running', idea: 'plain', direction: JSON.stringify({ title: 't', summary: 's', labels: { bug: true } }), at: 3 }),
    intakeRec({ id: 'B4', state: 'running', idea: 'plain two', at: 4 }),
  ]);
  const chips = r.intakeList.kids.map((k: any) => classed(k, 'chip').map((c: any) => c.textContent)[0]);
  assert.deepEqual(chips, ['bug', 'bug', 'feature']);
  assert.ok(treeOf(r.intakeList.kids[0]).some((n) => n.className === 'chip chip-bug' && n.textContent === 'bug'));
  assert.ok(treeOf(r.intakeList.kids[2]).some((n) => n.className === 'chip chip-feature' && n.textContent === 'feature'));

  buttonNamed(r.intakeList.kids[0], 'Remove').listeners.click({});
  await settle();
  const removed = r.intakePosts.filter((p: any) => p.url === '/intake/cancel');
  assert.deepEqual(JSON.parse(removed[removed.length - 1].init.body), { id: 'B2' });

  r.state.intake['/intake/cancel'] = { ok: false, reason: 'not now' };
  buttonNamed(r.intakeList.kids[0], 'Remove').listeners.click({});
  await settle();
  assert.equal(classed(r.intakeList.kids[0], 'refused')[0].textContent, 'not now');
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

test('compact card: the meta row shows the badge only for a known kind, and the number stands in the title line', () => {
  assert.equal(numberOf('0044-x'), '#44');
  assert.equal(numberOf('0-x'), '#0');
  assert.equal(numberOf('x-1'), null);
  assert.equal(numberOf('44'), null);
  const repos = [{ path: '/r/alpha', name: 'alpha', problem: null }];
  const numbered = card('/r/alpha', '0044-a', 'Needs answer', {
    questions: [{ id: 'no-plan', question: 'Which plan?', recommendation: 'Name one.', answer: null, asked_at: 0, answered_at: null }],
  });
  const html = boardHtml(data(repos, [numbered]), null);
  assert.ok(html.includes('<h3 class="title"><span class="plan-no">#44</span> '));
  assert.equal(html.includes('class="badge"'), false);
  const plain = card('/r/alpha', 'plain', 'Ready');
  const plainHtml = boardHtml(data(repos, [plain]), null);
  assert.equal(plainHtml.includes('plan-no'), false);
  assert.equal(plainHtml.includes('class="id"'), false);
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

test('glance idea lines: the direction card keeps the owner line breaks and shows at most 4 lines', async () => {
  const r = boardRig();
  const dir = (idea: string) => JSON.stringify({ title: 't', summary: 's', idea });
  const quote = async (rec: unknown) => {
    const [box] = await drawEach(r, [rec]);
    return classed(box, 'dir-idea')[0];
  };
  const cases: [string, string][] = [
    ['first line\nsecond line\n\nfourth line', 'Your idea: “first line\nsecond line\n\nfourth line”'],
    ['a\r\nb\rc', 'Your idea: “a\nb\nc”'],
    ['l1\nl2\nl3\nl4\nl5\nl6', 'Your idea: “l1\nl2\nl3\nl4…”'],
    ['l1\nl2\nl3\nl4', 'Your idea: “l1\nl2\nl3\nl4”'],
    ['a\nb\nc\n\ne\nf', 'Your idea: “a\nb\nc…”'],
  ];
  for (const [idea, want] of cases) {
    const p = await quote(intakeRec({ id: 'L', idea, state: 'waiting', direction: dir(idea) }));
    assert.equal(p.textContent, want);
    assert.ok(treeOf(p).every((n) => n.innerHTML === ''));
  }
  const none = await quote(intakeRec({ id: 'L2', idea: 'one\ntwo\n\n', state: 'waiting', direction: JSON.stringify({ title: 't', summary: 's' }) }));
  assert.equal(none.textContent, 'Your idea: “one\ntwo”');
});

test('glance idea cut: each shown line of the idea is cut at 120 characters', async () => {
  const r = boardRig();
  const dir = (idea: string) => JSON.stringify({ title: 't', summary: 's', idea });
  const idea1 = 'short\n' + 'abcd '.repeat(40).trim();
  const [box1] = await drawEach(r, [intakeRec({ id: 'C1', idea: idea1, state: 'waiting', direction: dir(idea1) })]);
  assert.equal(classed(box1, 'dir-idea')[0].textContent, 'Your idea: “short\n' + 'abcd '.repeat(23) + 'abcd…”');
  const idea2 = 'a\nb\nc\n' + 'x'.repeat(130) + '\ne';
  const [box2] = await drawEach(r, [intakeRec({ id: 'C2', idea: idea2, state: 'waiting', direction: dir(idea2) })]);
  const text = classed(box2, 'dir-idea')[0].textContent;
  assert.equal(text, 'Your idea: “a\nb\nc\n' + 'x'.repeat(120) + '…”');
  assert.equal(text.split('…').length - 1, 1);
});

test('glance idea css: the idea line keeps its line breaks on the page', () => {
  const line = '.dir-idea { font-size: 13px; font-style: italic; color: var(--muted); border-left: 4px solid var(--muted); padding-left: 10px; white-space: pre-line; margin: 0; }';
  const page = pageHtml('tok');
  assert.equal(page.split(line).length - 1, 1);
});

test('glance idea artboard: the idea quote of the Board artboard keeps its line breaks', () => {
  const art = readFileSync(join(process.cwd(), 'design', 'project', 'Board.dc.html'), 'utf8');
  assert.equal(art.split('padding-left: 10px; white-space: pre-line; margin: 0">Your idea: “').length - 1, 1);
});
