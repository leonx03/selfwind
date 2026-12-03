import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { escapeHtml } from '../src/board.ts';
import { writeQuestions } from '../src/align.ts';
import type { Question } from '../src/align.ts';
import type { Stop } from '../src/stop.ts';
import { append, ledgerFile } from '../src/ledger.ts';
import type { Entry, Session, Touch } from '../src/ledger.ts';
import { duration, markdownHtml, planPanel, stepChips } from '../src/boardplan.ts';
import { loadPlan } from '../src/plan.ts';
import { statusOfAsync } from '../src/status.ts';
import { reposFile, writeRepos } from '../src/repos.ts';

const FENCE = '```';
function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A repo with one first commit, as makeRepo does in test/board.test.ts.
function makeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-plan-a&b-'));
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

// A fresh home and the directories a test made, removed when the test ends.
function scratch(): { home: string; dirs: string[] } {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-plan-home-'));
  return { home, dirs: [home] };
}

function planFile(root: string, id: string, text: string): void {
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', `${id}.md`), text);
}

function goalFileOf(root: string, id: string, text: string): void {
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, 'plans', `${id}.goal.txt`), text);
}

function session(plan: string, fields: Partial<Session>): Session {
  return {
    kind: 'session', at: 1, plan, checkpoint: 'c1', task: 't1', role: 'builder', seat: 'x', model: 'm', effort: 'e',
    in: 0, out: 0, cache_read: 0, cache_write: 0, wall_ms: 0, outcome: 'ok', ...fields,
  };
}

function touch(plan: string): Touch {
  return { kind: 'touch', at: 1, plan, what: 'answer q1' };
}

function listRepos(home: string, paths: string[]): void {
  writeRepos(paths.map((path) => ({ path, branch: 'main' })), home);
}

// Every file under a directory, with its bytes, as one sorted list: a write anywhere shows as a change.
function tree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else out.push(`${p}\n${readFileSync(p).toString('base64')}`);
    }
  };
  walk(dir);
  return out.sort();
}

test('plan panel numbers', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0001-a', planOf([false]));
    const entries: Entry[] = [
      session('0001-a', { in: 1000, out: 200, cache_read: 30000, cache_write: 4, wall_ms: 61000 }),
      session('0001-a', { in: 5, out: 5, cache_read: 0, cache_write: 0, wall_ms: 2000 }),
      touch('0001-a'),
      session('0009-z', { in: 1, wall_ms: 1 }),
      touch('0009-z'),
    ];
    for (const e of entries) append(ledgerFile(root), e);

    const panel = await planPanel(home, root, '0001-a');
    assert.equal(panel.status, 200);
    assert.ok(panel.body.includes('data-num="tokens">31,214<'));
    assert.ok(panel.body.includes('data-num="wall">1m 03s<'));
    assert.ok(panel.body.includes('data-num="touches">1<'));
    assert.ok(panel.body.includes('data-num="sessions">2<'));
    assert.ok(panel.body.includes('wall clock in sessions'));
    assert.ok(panel.body.includes('title="The wall time of its sessions added up. Sessions that ran side by side each count."'));
    assert.ok(panel.body.includes('<h2 class="plan-title"><span class="plan-no">#1</span> Plan planof</h2>'));
    assert.ok(panel.body.includes(`<p class="plan-meta"><span class="repo">${escapeHtml(root)}</span> <span class="id">0001-a</span> <span class="lane">Ready</span></p>`));
    assert.ok(panel.body.includes('a&amp;b'));
    assert.equal(panel.body.includes('a&b'), false);

    goalFileOf(root, '0003-c', 'Goal c.');
    const none = await planPanel(home, root, '0003-c');
    assert.equal(none.status, 200);
    assert.ok(none.body.includes('No numbers yet: the ledger has no line for this plan.'));
    assert.equal(none.body.includes('data-num'), false);

    goalFileOf(root, '0004-d', 'Goal d.');
    append(ledgerFile(root), touch('0004-d'));
    const onlyTouch = (await planPanel(home, root, '0004-d')).body;
    assert.ok(onlyTouch.includes('data-num="tokens">0<'));
    assert.ok(onlyTouch.includes('data-num="wall">0s<'));
    assert.ok(onlyTouch.includes('data-num="touches">1<'));
    assert.ok(onlyTouch.includes('data-num="sessions">0<'));

    goalFileOf(root, '0007-g', 'Goal g.');
    append(ledgerFile(root), session('0007-g', { in: 10, wall_ms: 5000 }));
    const onlySession = (await planPanel(home, root, '0007-g')).body;
    assert.ok(onlySession.includes('data-num="tokens">10<'));
    assert.ok(onlySession.includes('data-num="wall">5s<'));
    assert.ok(onlySession.includes('data-num="touches">0<'));
    assert.ok(onlySession.includes('data-num="sessions">1<'));

    // The panel writes nothing: the repo and the home stay as they are after every panel above.
    const before = [tree(root), tree(home)];
    for (const id of ['0001-a', '0003-c', '0004-d', '0007-g']) await planPanel(home, root, id);
    assert.deepEqual([tree(root), tree(home)], before);
    // The panel knocks no endpoint and holds no write call: its source says so.
    const source = readFileSync(new URL('../src/boardplan.ts', import.meta.url), 'utf8');
    assert.equal(/writeFileSync|appendFileSync|mkdirSync|renameSync|unlinkSync|rmSync|knock|endpoint/.test(source), false);

    assert.equal(duration(0), '0s');
    assert.equal(duration(59499), '59s');
    assert.equal(duration(61000), '1m 01s');
    assert.equal(duration(3600000), '1h 00m');
    assert.equal(duration(3661000), '1h 01m');
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('plan panel text', async () => {
  const example1 = [
    '# T', '', 'One', 'two **b** `c`', '', '- a', '  more', '- b', '1. x', '', `${FENCE}json`, '{"a": "<"}', FENCE,
  ].join('\n');
  assert.equal(
    markdownHtml(example1),
    '<h3>T</h3><p>One two <strong>b</strong> <code>c</code></p><ul><li>a more</li><li>b</li></ul><ol><li>x</li></ol><pre><code>{&quot;a&quot;: &quot;&lt;&quot;}</code></pre>',
  );

  const example2 = [
    '## Two', '#### Four', '###### Six', '* a', '* b', '1. x', '2. y', '', 'First', 'second [a](http://x)',
    `${FENCE}ts`, '<a>', '', 'b', FENCE, FENCE, 'open', 'never',
  ];
  const expected2 = '<h4>Two</h4><h5>Four</h5><h5>Six</h5><ul><li>a</li><li>b</li></ul><ol><li>x</li><li>y</li></ol><p>First second [a](http://x)</p><pre><code>&lt;a&gt;\n\nb</code></pre><pre><code>open\nnever</code></pre>';
  assert.equal(markdownHtml(example2.join('\r\n')), expected2);
  assert.equal(markdownHtml(example2.join('\n')), expected2);
  assert.equal(markdownHtml(example2.join('\n')).includes('<a'), false);

  // A heading or a fence ends an open paragraph or list; a list ends at a heading or a fence.
  assert.equal(markdownHtml(['One', '## Two', 'three'].join('\n')), '<p>One</p><h4>Two</h4><p>three</p>');
  assert.equal(markdownHtml(['- a', '# H'].join('\n')), '<ul><li>a</li></ul><h3>H</h3>');
  assert.equal(markdownHtml(['- a', FENCE, 'x', FENCE].join('\n')), '<ul><li>a</li></ul><pre><code>x</code></pre>');
  assert.equal(markdownHtml(['One', FENCE, 'x', FENCE].join('\n')), '<p>One</p><pre><code>x</code></pre>');

  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    const planText = planOf([false])
      .replace('# Plan planof', '# Plan 0001: <b>a</b> & co')
      .replace('Checkpoint c1', 'Check <i>c1</i> & co')
      .replace('Test goal.', [
        'Ship <b>it</b> & `<u>` <script>alert(1)</script>',
        '',
        '- <img src=x onerror=alert(1)>',
        '',
        '### <i>H</i>',
        '',
        FENCE,
        '<script>',
        FENCE,
      ].join('\n'));
    planFile(root, '0001-a', planText);
    const p1 = await planPanel(home, root, '0001-a');
    assert.equal(p1.status, 200);
    assert.ok(p1.body.includes('<h2 class="plan-title"><span class="plan-no">#1</span> &lt;b&gt;a&lt;/b&gt; &amp; co</h2>'));
    assert.ok(p1.body.includes('<li data-status="open"><span class="id">c1</span> Check &lt;i&gt;c1&lt;/i&gt; &amp; co <span class="cp-state">open</span></li>'));
    assert.ok(p1.body.includes('Ship &lt;b&gt;it&lt;/b&gt; &amp; <code>&lt;u&gt;</code> &lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(p1.body.includes('<li>&lt;img src=x onerror=alert(1)&gt;</li>'));
    assert.ok(p1.body.includes('<h5>&lt;i&gt;H&lt;/i&gt;</h5>'));
    assert.ok(p1.body.includes('<pre><code>&lt;script&gt;</code></pre>'));
    assert.ok(p1.body.includes('<p class="from">plans/0001-a.md</p>'));
    for (const bad of ['<script', '<img', '<b>', '<i>', '<u>']) assert.equal(p1.body.includes(bad), false, bad);

    // The copy on the plan's branch wins, and its checkpoints show their state.
    planFile(root, '0002-b', planOf([false]));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'plan 0002-b']);
    git(root, ['checkout', '-q', '-b', 'selfwind/0002-b']);
    planFile(root, '0002-b', planOf([true]));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'progress 0002-b']);
    git(root, ['checkout', '-q', '-']);
    const p2 = await planPanel(home, root, '0002-b');
    assert.ok(p2.body.includes('<p class="from">plans/0002-b.md on selfwind/0002-b</p>'));
    assert.ok(p2.body.includes('<li data-status="done"><span class="id">c1</span> Checkpoint c1 <span class="cp-state">done</span></li>'));

    goalFileOf(root, '0003-c', 'Make <b>it</b>.\n\nSecond line.');
    const p3 = await planPanel(home, root, '0003-c');
    assert.ok(p3.body.includes('<p class="from">plans/0003-c.goal.txt: no plan yet</p>'));
    assert.ok(p3.body.includes('<div class="md"><p>Make &lt;b&gt;it&lt;/b&gt;.</p><p>Second line.</p></div>'));
    assert.equal(p3.body.includes('<ol class="checkpoints"'), false);

    writeFileSync(join(root, 'plans', '0006-f.questions.json'), JSON.stringify([
      { id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null },
    ]));
    const p6 = await planPanel(home, root, '0006-f');
    assert.equal(p6.status, 200);
    assert.ok(p6.body.includes('<span class="lane">Needs answer</span>'));
    assert.ok(p6.body.includes('<p class="from">no plan and no goal file</p>'));
    assert.equal(p6.body.includes('<ol class="checkpoints"'), false);
    assert.equal(p6.body.includes('<div class="md">'), false);

    planFile(root, '0008-h', planOf([false]).replace('"checkpoint": "c1"', '"checkpoint": "c9"'));
    const p8 = await planPanel(home, root, '0008-h');
    assert.ok(p8.body.includes('<li data-status="open"><span class="id">c1</span> Checkpoint c1 <span class="cp-state">open</span></li>'));

    planFile(root, '0010-j', '# Plan j\n\nNo sections.');
    const p10 = await planPanel(home, root, '0010-j');
    assert.ok(p10.body.includes('<p class="from">plans/0010-j.md</p>'));
    assert.ok(p10.body.includes('<p>No sections.</p>'));
    assert.equal(p10.body.includes('<ol class="checkpoints"'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('plan panel refuses', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  const twin = makeRepo();
  dirs.push(twin);
  const notRepo = mkdtempSync(join(tmpdir(), 'selfwind-plan-notrepo-'));
  dirs.push(notRepo);
  try {
    listRepos(home, [root]);
    planFile(root, '0001-a', planOf([false]));
    planFile(twin, '0001-a', planOf([false]));

    let r = await planPanel(home, root, null);
    assert.deepEqual(r, { status: 400, body: 'the request names repo and id' });
    r = await planPanel(home, null, '0001-a');
    assert.deepEqual(r, { status: 400, body: 'the request names repo and id' });

    r = await planPanel(home, root, '../a');
    assert.deepEqual(r, { status: 400, body: 'invalid plan id: ../a' });
    r = await planPanel(home, root, 'A1');
    assert.deepEqual(r, { status: 400, body: 'invalid plan id: A1' });

    r = await planPanel(home, twin, '0001-a');
    assert.deepEqual(r, { status: 404, body: `not on the repo list: ${twin}` });

    const badHome = mkdtempSync(join(tmpdir(), 'selfwind-plan-badhome-'));
    dirs.push(badHome);
    mkdirSync(join(badHome, '.selfwind'), { recursive: true });
    writeFileSync(reposFile(badHome), '{');
    r = await planPanel(badHome, root, '0001-a');
    assert.equal(r.status, 404);
    assert.ok(r.body.startsWith('cannot read the repo list: '));

    const otherHome = scratch();
    dirs.push(otherHome.home);
    listRepos(otherHome.home, [notRepo]);
    r = await planPanel(otherHome.home, notRepo, '0001-a');
    assert.equal(r.status, 404);
    assert.ok(r.body.startsWith('cannot read: '));

    r = await planPanel(home, root, '0099-x');
    assert.deepEqual(r, { status: 404, body: 'not on the board: 0099-x' });

    const head = git(root, ['rev-parse', 'HEAD']).trim();
    planFile(root, '0005-e', planOf([true]).replace('abc1234', head));
    r = await planPanel(home, root, '0005-e');
    assert.equal(r.status, 200);
    assert.ok(r.body.includes('<h2 class="plan-title">'));

    if (process.platform === 'win32') {
      assert.equal((await planPanel(home, root.toUpperCase(), '0001-a')).status, 200);
    }
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('plan panel quick', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    const head = git(root, ['rev-parse', 'HEAD']).trim();
    for (let i = 1; i <= 50; i += 1) {
      shippedPlanFile(root, `${String(i).padStart(4, '0')}-shipped`, head);
    }
    const id = '0051-asked';
    planFile(root, id, planOf([false]));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'plans']);
    git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
    planFile(root, id, planOf([false]).replace('Test goal.', 'Test goal on the branch.'));
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', `plan ${id}`]);
    git(root, ['checkout', '-q', '-']);

    const spy = mock.method(childProcess, 'spawnSync');
    syncBuiltinESMExports();
    try {
      const before = spy.mock.callCount();
      const panel = await planPanel(home, root, id);
      const after = spy.mock.callCount();
      assert.equal(after - before, 0);
      assert.equal(panel.status, 200);
      assert.ok(panel.body.includes(`<p class="from">plans/${id}.md on selfwind/${id}</p>`));
    } finally {
      spy.mock.restore();
      syncBuiltinESMExports();
    }
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

// A shipped plan: three checkpoints, all done, each at the commit given.
function shippedPlanFile(root: string, id: string, commit: string): void {
  planFile(root, id, planOf([true, true, true]).replace(/abc1234/g, commit));
}

test('short names panel: the panel title shows the number, a plan without one shows the title alone, and the meta line keeps the id', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0044-a', planOf([false]));
    planFile(root, 'plain', planOf([false]));
    const numbered = await planPanel(home, root, '0044-a');
    assert.ok(numbered.body.includes('<h2 class="plan-title"><span class="plan-no">#44</span> Plan planof</h2>'));
    assert.ok(numbered.body.includes('<span class="id">0044-a</span>'));
    const plain = await planPanel(home, root, 'plain');
    assert.ok(plain.body.includes('<h2 class="plan-title">Plan planof</h2>'));
    assert.equal(plain.body.includes('plan-no'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('ticket reply panel: the replies stand last, oldest first, with their time, state and read mark, escaped, also after the from line of a plan with no plan and no goal file, and none means no section', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0001-a', planOf([false]));
    writeFileSync(join(root, 'plans', '0001-a.replies.json'), JSON.stringify([
      { text: 'Keep the old name.', at: Date.UTC(2026, 11, 3, 10, 0), used_at: Date.UTC(2026, 11, 3, 10, 5) },
      { text: '<b>x</b> & y', at: Date.UTC(2026, 11, 3, 11, 0) },
    ]));
    const a = await planPanel(home, root, '0001-a');
    assert.equal(a.status, 200);
    assert.ok(a.body.includes('2026-12-03 10:00 UTC · read by the lead'), a.body);
    assert.ok(a.body.includes('2026-12-03 11:00 UTC · waiting for the lead'), a.body);
    assert.ok(a.body.indexOf('read by the lead') < a.body.indexOf('waiting for the lead'), a.body);
    assert.ok(a.body.includes('&lt;b&gt;x&lt;/b&gt; &amp; y'), a.body);
    assert.equal(a.body.includes('<b>x</b>'), false, a.body);
    assert.deepEqual([...a.body.matchAll(/class="reply-item" data-read="(yes|no)"/g)].map((m) => m[1]), ['yes', 'no']);
    const md = a.body.indexOf('<div class="md">');
    const section = a.body.indexOf('<section class="replies"');
    assert.ok(md >= 0 && section > md, a.body);
    assert.ok(a.body.endsWith('</section>'), a.body);

    // A plan known only by its questions file and its replies file: the replies stand after the from line.
    writeFileSync(join(root, 'plans', '0002-b.questions.json'), JSON.stringify([
      { id: 'q1', question: 'Which?', recommendation: 'Left', answer: null, asked_at: 0, answered_at: null },
    ]));
    writeFileSync(join(root, 'plans', '0002-b.replies.json'), JSON.stringify([{ text: 'Add a test.', at: Date.UTC(2026, 11, 3, 12, 0) }]));
    const b = await planPanel(home, root, '0002-b');
    assert.ok(b.body.includes('<p class="from">no plan and no goal file</p>'), b.body);
    assert.ok(b.body.indexOf('<section class="replies"') > b.body.indexOf('no plan and no goal file'), b.body);

    // A plan with no replies file has no section.
    planFile(root, '0003-c', planOf([false]));
    const c = await planPanel(home, root, '0003-c');
    assert.equal(c.body.includes('class="replies"'), false, c.body);

    // A replies file that does not read says why.
    planFile(root, '0004-d', planOf([false]));
    writeFileSync(join(root, 'plans', '0004-d.replies.json'), 'not json');
    const d = await planPanel(home, root, '0004-d');
    assert.ok(d.body.includes('The replies do not read:'), d.body);
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
});

test('board image panel: the goal images stand before the plan text and each reply\'s images in its item, as links to the full image through /attachment, escaped, and a plan without images has neither', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0001-a', planOf([false]));
    const folder = join(root, '.selfwind', 'attachments', '0001-a');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'goal-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const at = Date.UTC(2026, 11, 3, 10, 0);
    writeFileSync(join(folder, `reply-${at}-1.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(root, 'plans', '0001-a.replies.json'), JSON.stringify([{ text: '<b>x</b> & y', at }]));

    const a = await planPanel(home, root, '0001-a');
    assert.equal(a.status, 200);
    const enc = encodeURIComponent(root);
    const goalSrc = `/attachment?repo=${enc}&amp;id=0001-a&amp;name=goal-1.png`;
    assert.ok(a.body.includes(`<a class="thumb" href="${goalSrc}" target="_blank" rel="noopener"><img src="${goalSrc}" alt="goal-1.png" loading="lazy"></a>`), a.body);
    const goal = a.body.indexOf('<section class="images" aria-label="Images of the goal">');
    assert.ok(goal >= 0 && goal < a.body.indexOf('<div class="md">'), a.body);

    const replySrc = `/attachment?repo=${enc}&amp;id=0001-a&amp;name=reply-${at}-1.png`;
    assert.ok(a.body.includes(`<img src="${replySrc}" alt="reply-${at}-1.png" loading="lazy">`), a.body);
    const meta = a.body.indexOf('class="reply-meta"');
    const shots = a.body.indexOf('<p class="reply-images">');
    const text = a.body.indexOf('<p class="reply-text">');
    assert.ok(meta >= 0 && meta < shots && shots < text, a.body);
    assert.ok(a.body.includes('&lt;b&gt;x&lt;/b&gt; &amp; y'), a.body);
    assert.equal(a.body.includes('<b>x</b>'), false, a.body);

    // A plan without images has neither the goal section nor reply images.
    planFile(root, '0002-b', planOf([false]));
    const b = await planPanel(home, root, '0002-b');
    assert.equal(b.status, 200);
    assert.equal(b.body.includes('class="images"'), false, b.body);
    assert.equal(b.body.includes('reply-images'), false, b.body);
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
});

test('board image panel: a goal with images and no plan or goal file shows them after the from line and before the replies', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    const folder = join(root, '.selfwind', 'attachments', '0003-c');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'goal-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const at = Date.UTC(2026, 11, 3, 12, 0);
    // No plan file and no goal file: the questions file alone puts the plan on the board.
    mkdirSync(join(root, 'plans'), { recursive: true });
    writeFileSync(join(root, 'plans', '0003-c.questions.json'), '[]');
    writeFileSync(join(root, 'plans', '0003-c.replies.json'), JSON.stringify([{ text: 'Keep it.', at }]));

    const c = await planPanel(home, root, '0003-c');
    assert.equal(c.status, 200);
    const from = c.body.indexOf('<p class="from">no plan and no goal file</p>');
    const images = c.body.indexOf('<section class="images" aria-label="Images of the goal">');
    const replies = c.body.indexOf('<section class="replies"');
    assert.ok(from >= 0 && from < images && images < replies, c.body);
    assert.ok(c.body.includes('alt="goal-1.png" loading="lazy"></a>'), c.body);
    assert.equal(c.body.includes('<div class="md">'), false, c.body);
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
});

// A plan on main with every checkpoint open, and the plan with the given checkpoints done on its branch, as a work run leaves it.
function onBranch(root: string, id: string, done: boolean[]): void {
  const base = git(root, ['symbolic-ref', '--short', 'HEAD']).trim();
  planFile(root, id, planOf(done.map(() => false)));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `plan ${id}`]);
  git(root, ['checkout', '-q', '-b', `selfwind/${id}`]);
  planFile(root, id, planOf(done));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', `work ${id}`]);
  git(root, ['checkout', '-q', base]);
}

// A question of a stopped plan, with its stop, as the queue writes it.
function stoppedQuestion(id: string, stop: Stop | undefined): Question {
  const q: Question = { id, question: 'Plan stopped: 1 test failed', recommendation: 'Run the suite again.', answer: null, asked_at: 1, answered_at: null };
  if (stop !== undefined) q.stop = stop;
  return q;
}

const RED_STOP: Stop = {
  kind: 'suite-red',
  summary: '1 test failed: board attach entry (file lock on Windows)',
  tests: [{ name: 'board attach entry', error: 'EPERM: operation not permitted', where: 'test/daemon-cmd.test.ts:1161' }],
};

test('glance panel: a red suite shows the steps, the failing tests, the numbers, the advice and the buttons', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    onBranch(root, "0044-a", [true, true]);
    writeQuestions(root, '0044-a', [stoppedQuestion('stopped', RED_STOP)]);
    append(ledgerFile(root), session('0044-a', { in: 10, out: 5, wall_ms: 1000 }));
    append(ledgerFile(root), touch('0044-a'));

    const panel = await planPanel(home, root, '0044-a');
    assert.equal(panel.status, 200);
    assert.ok(panel.body.includes('<h2 class="plan-title"><span class="plan-no">#44</span> Plan planof</h2>'));
    assert.ok(panel.body.includes('<span class="step" data-step="done">c1 done</span>'));
    assert.ok(panel.body.includes('<span class="step" data-step="done">c2 done</span>'));
    assert.ok(panel.body.includes('data-step="red">suite red<'));
    assert.ok(panel.body.includes('merge pending'));
    assert.ok(panel.body.includes('<div class="fail"><b>board attach entry</b><span>EPERM: operation not permitted</span><span>test/daemon-cmd.test.ts:1161</span></div>'));
    assert.ok(panel.body.includes('data-num="touches">1<'));
    assert.ok(panel.body.includes('<span class="rec">Advice:</span>'));
    assert.ok(panel.body.includes('data-act="follow"'));
    assert.ok(panel.body.includes(`<dl class="questions" data-repo="${escapeHtml(root)}" data-id="0044-a">`));
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('glance panel: steps follow the checkpoints and the state', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);

    onBranch(root, "0045-b", [true, false]);
    const open = await planPanel(home, root, '0045-b');
    assert.ok(open.body.includes('<span class="step" data-step="done">c1 done</span>'));
    assert.ok(open.body.includes('<span class="step" data-step="open">c2 open</span>'));
    assert.equal(open.body.includes('merge pending'), false);
    assert.equal(open.body.includes('data-step="red"'), false);

    goalFileOf(root, '0047-d', 'Goal d.');
    const goal = await planPanel(home, root, '0047-d');
    assert.equal(goal.status, 200);
    assert.equal(goal.body.includes('<p class="steps">'), false);

    // A Shipped plan is still served by the panel; its steps say c1 done and never merge pending.
    const head = git(root, ['rev-parse', 'HEAD']).trim();
    const shippedText = planOf([true]).replace('abc1234', head);
    planFile(root, '0046-c', shippedText);
    const state = (await statusOfAsync(root)).find((p) => p.id === '0046-c')?.state;
    assert.equal(state, 'Shipped');
    const shipped = await planPanel(home, root, '0046-c');
    assert.equal(shipped.status, 200);
    assert.ok(shipped.body.includes('<span class="step" data-step="done">c1 done</span>'));
    assert.equal(shipped.body.includes('merge pending'), false);
    const cps = loadPlan(shippedText).plan?.checkpoints ?? [];
    const chips = stepChips(cps, 'Shipped', undefined).join('');
    assert.ok(chips.includes('<span class="step" data-step="done">c1 done</span>'));
    assert.equal(chips.includes('merge pending'), false);
    assert.ok(stepChips(cps, 'Needs answer', undefined).join('').includes('merge pending'));
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('glance panel: failing tests box escapes its text and leaves out empty parts', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0048-e', planOf([false]));
    writeQuestions(root, '0048-e', [stoppedQuestion('stopped', {
      kind: 'suite-red',
      summary: '2 tests failed',
      tests: [
        { name: '<b>x</b> & y', error: '', where: 'test/a.test.ts:3' },
        { name: 'z', error: 'Error: <i>', where: '' },
      ],
    })]);

    const panel = await planPanel(home, root, '0048-e');
    assert.equal(panel.status, 200);
    assert.ok(panel.body.includes('<div class="fail"><b>&lt;b&gt;x&lt;/b&gt; &amp; y</b><span>test/a.test.ts:3</span></div>'));
    assert.ok(panel.body.includes('<div class="fail"><b>z</b><span>Error: &lt;i&gt;</span></div>'));
    assert.equal(panel.body.includes('<span></span>'), false);
    assert.equal(panel.body.includes('<b>x</b>'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('glance panel: show plan holds the plan text in a closed toggle', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0049-f', planOf([false]));
    writeQuestions(root, '0049-f', [stoppedQuestion('q1', undefined)]);

    const panel = await planPanel(home, root, '0049-f');
    const at = panel.body.indexOf('<summary>Show plan</summary>');
    assert.ok(at > 0);
    assert.ok(panel.body.indexOf('<div class="md">') > at);
    assert.ok(panel.body.indexOf('Test goal.') > at);
    assert.equal(panel.body.includes('<details class="plan-text" data-keep="plan" open'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('glance panel: no plan and no goal file keeps its from line and has no toggle', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    writeQuestions(root, '0050-g', [stoppedQuestion('q1', undefined)]);

    const panel = await planPanel(home, root, '0050-g');
    assert.equal(panel.status, 200);
    assert.ok(panel.body.includes('<p class="from">no plan and no goal file</p>'));
    assert.equal(panel.body.includes('<summary>Show plan</summary>'), false);
    assert.equal(panel.body.includes('<details class="plan-text"'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

test('glance panel: full log shows the stop log in a toggle', async () => {
  const { home, dirs } = scratch();
  const root = makeRepo();
  dirs.push(root);
  try {
    listRepos(home, [root]);
    planFile(root, '0051-h', planOf([false]));
    writeQuestions(root, '0051-h', [stoppedQuestion('stopped', RED_STOP)]);
    const logDir = join(root, '.selfwind', 'stops');
    mkdirSync(logDir, { recursive: true });
    writeFileSync(join(logDir, '0051-h.log'), 'first line\n<x> line\n');

    const shown = await planPanel(home, root, '0051-h');
    assert.ok(shown.body.includes('<summary>Full log</summary>'));
    assert.ok(shown.body.includes('<p class="from">.selfwind/stops/0051-h.log</p>'));
    assert.ok(shown.body.includes('&lt;x&gt; line'));

    rmSync(join(logDir, '0051-h.log'));
    const noFile = await planPanel(home, root, '0051-h');
    assert.equal(noFile.body.includes('Full log'), false);

    planFile(root, '0052-i', planOf([false]));
    writeQuestions(root, '0052-i', [stoppedQuestion('q1', undefined)]);
    writeFileSync(join(logDir, '0052-i.log'), 'some line\n');
    const noStop = await planPanel(home, root, '0052-i');
    assert.equal(noStop.body.includes('Full log'), false);

    planFile(root, '0053-j', planOf([false]));
    writeQuestions(root, '0053-j', [stoppedQuestion('stopped-2', undefined)]);
    writeFileSync(join(logDir, '0053-j.log'), 'some line\n');
    const byId = await planPanel(home, root, '0053-j');
    assert.ok(byId.body.includes('<summary>Full log</summary>'));

    const long = Array.from({ length: 9000 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
    assert.ok(long.length > 70000);
    writeFileSync(join(logDir, '0053-j.log'), long);
    const cut = await planPanel(home, root, '0053-j');
    const pre = /<pre class="log-text">([\s\S]*?)<\/pre>/.exec(cut.body);
    assert.ok(pre !== null);
    const prefix = '(the start of the log is cut)\n';
    assert.ok(pre[1].startsWith(prefix));
    const first = pre[1].slice(prefix.length, pre[1].indexOf('\n', prefix.length));
    assert.match(first, /^line \d+$/);
    assert.ok(pre[1].includes('line 9000'));
    assert.equal(pre[1].includes('line 1\n'), false);
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});
