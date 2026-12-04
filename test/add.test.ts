import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNewPlan } from '../src/align.ts';
import { loadPlan } from '../src/plan.ts';
import { statusOf } from '../src/status.ts';
import { addPlan, summary } from '../src/cmd/add.ts';
import { claim, endpointName } from '../src/endpoint.ts';
import { writeRepos } from '../src/repos.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const DRAFT = '.selfwind/drafts/0001-a.md';
const HOME = mkdtempSync(join(tmpdir(), 'selfwind-add-home-'));

after(() => {
  rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// One checkpoint c1, one task t1 and one criterion, all open and failed.
function planOne(done = false): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Task t1', owns: ['src/t1.js', 'test/t1.test.js'], waits: [], why: 'test', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] }];
  const cps = [{
    id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'],
    status: done ? 'done' : 'open', commit: done ? 'abc1234' : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: 't1-run', task: 't1', claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', 't1 returns', 'test/t1.test.js'],
    mutation: { file: 'src/t1.js', intent: 'return two', find: done ? 'return 1;' : '', replace: done ? 'return 2;' : '' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    '# Plan p1', '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-add-'));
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

function inRepo(files: Record<string, string>, body: (root: string) => void): void {
  const root = makeRepo(files);
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function draft(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

function cli(root: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout: 100000,
    env: { ...process.env, HOME, USERPROFILE: HOME },
  });
}

interface Run { code: number | null; stdout: string; stderr: string }

// Starts the command without blocking the event loop, so a daemon held by the test can answer.
function runAdd(root: string, args: string[], home: string): Promise<Run> {
  const child = spawn(process.execPath, [CLI, ...args], {
    cwd: root, windowsHide: true, timeout: 30000, env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  let stdout = '';
  let stderr = '';
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (d: string) => { stdout += d; });
  child.stderr?.on('data', (d: string) => { stderr += d; });
  return new Promise<Run>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

test('add: a checked plan lands in plans/, is committed and is Ready', () => {
  inRepo({}, (root) => {
    const text = planOne();
    draft(root, DRAFT, text);
    assert.deepEqual(addPlan(root, DRAFT), { ok: true, id: '0001-a', checkpoints: 1, tasks: 1, criteria: 1 });
    assert.equal(readFileSync(join(root, 'plans/0001-a.md'), 'utf8'), text);
    assert.equal(git(root, ['log', '-1', '--format=%s']).trim(), 'selfwind: plan 0001-a');
    assert.equal(git(root, ['show', '--name-only', '--format=', 'HEAD']).trim(), 'plans/0001-a.md');
    assert.equal(git(root, ['status', '--porcelain', '--', 'plans']).trim(), '');
    assert.equal(statusOf(root).find((s) => s.id === '0001-a')?.state, 'Ready');
    assert.equal(readFileSync(join(root, DRAFT), 'utf8'), text);
  });
});

test('add: only the plan file is committed', () => {
  inRepo({ 'notes.txt': 'one\n', 'other.txt': 'x\n' }, (root) => {
    writeFileSync(join(root, 'other.txt'), 'y\n');
    writeFileSync(join(root, 'staged.txt'), 's\n');
    git(root, ['add', '--', 'staged.txt']);
    draft(root, DRAFT, planOne());
    assert.equal(addPlan(root, DRAFT).ok, true);
    assert.equal(git(root, ['show', '--name-only', '--format=', 'HEAD']).trim(), 'plans/0001-a.md');
    assert.equal(git(root, ['diff', '--cached', '--name-only']).trim(), 'staged.txt');
    assert.equal(git(root, ['diff', '--name-only']).trim(), 'other.txt');
  });
});

test('add: line endings become LF', () => {
  inRepo({}, (root) => {
    draft(root, DRAFT, planOne().replace(/\n/g, '\r\n'));
    assert.equal(addPlan(root, DRAFT).ok, true);
    const saved = readFileSync(join(root, 'plans/0001-a.md'), 'utf8');
    assert.ok(!saved.includes('\r'));
    assert.equal(saved, planOne());
  });
});

test('add: a relative file is read from the root, and an absolute path works too', () => {
  inRepo({}, (root) => {
    draft(root, DRAFT, planOne());
    assert.equal(addPlan(root, DRAFT).ok, true);
    const abs = join(root, '.selfwind/drafts/0002-b.md');
    draft(root, '.selfwind/drafts/0002-b.md', planOne());
    assert.deepEqual(addPlan(root, abs), { ok: true, id: '0002-b', checkpoints: 1, tasks: 1, criteria: 1 });
    assert.ok(existsSync(join(root, 'plans/0002-b.md')));
  });
});

test('add use suite: add refuses a plan whose use is the suite of the config', () => {
  const suite = ['node', '-e', 'process.exit(0)'];
  inRepo({ 'selfwind.config.json': `${JSON.stringify({ suite })}\n` }, (root) => {
    draft(root, DRAFT, planOne());
    const before = git(root, ['rev-parse', 'HEAD']);
    const errors = checkNewPlan(planOne(), suite);
    assert.ok(errors.some((e) => e.startsWith('c1:')));
    assert.deepEqual(addPlan(root, DRAFT), { ok: false, errors });
    assert.ok(!existsSync(join(root, 'plans')));
    assert.equal(git(root, ['rev-parse', 'HEAD']), before);
  });
});

test('add refuses: a plan the check rejects writes nothing', () => {
  inRepo({}, (root) => {
    const text = planOne().replace('## How it runs', '## How it works');
    draft(root, DRAFT, text);
    const before = git(root, ['rev-parse', 'HEAD']);
    const r = addPlan(root, DRAFT);
    assert.deepEqual(r, { ok: false, errors: checkNewPlan(text) });
    assert.ok(!existsSync(join(root, 'plans')));
    assert.equal(git(root, ['rev-parse', 'HEAD']), before);

    // A plan that parses but that the check rejects (open checkpoints) is refused the same way.
    const open = planOne(true);
    const openErrors = checkNewPlan(open);
    assert.ok(openErrors.length > 0);
    draft(root, '.selfwind/drafts/0002-b.md', open);
    assert.deepEqual(addPlan(root, '.selfwind/drafts/0002-b.md'), { ok: false, errors: openErrors });
    assert.ok(!existsSync(join(root, 'plans')));
    assert.equal(git(root, ['rev-parse', 'HEAD']), before);
  });
});

test('add refuses: a plan that does not start open and failed', () => {
  inRepo({}, (root) => {
    draft(root, DRAFT, planOne(true));
    const r = addPlan(root, DRAFT);
    assert.equal(r.ok, false);
    assert.ok(r.ok === false && r.errors.some((e) => e.includes('a new plan starts with open checkpoints')));
    assert.ok(!existsSync(join(root, 'plans/0001-a.md')));
  });
});

test('add refuses: a file name without four digits, a hyphen and a short name', () => {
  inRepo({}, (root) => {
    const message = 'the file name must be four digits, a hyphen and a short name, and end in .md';
    for (const name of ['plan.md', '8-x.md', '0008-X.md', '0008-.md', '0008-x.txt']) {
      assert.deepEqual(addPlan(root, name), { ok: false, errors: [message] }, name);
    }
    draft(root, 'plan.md', planOne());
    assert.deepEqual(addPlan(root, 'plan.md'), { ok: false, errors: [message] });
    assert.ok(!existsSync(join(root, 'plans')));
  });
});

test('add refuses: a number that is taken', () => {
  inRepo({ 'plans/0003-old.md': '# old\n' }, (root) => {
    draft(root, '.selfwind/drafts/0003-new.md', planOne());
    assert.deepEqual(addPlan(root, '.selfwind/drafts/0003-new.md'), {
      ok: false, errors: ['plan number 0003 is taken by plans/0003-old.md'],
    });
  });
  inRepo({ 'plans/0003-x.goal.txt': 'goal\n' }, (root) => {
    draft(root, '.selfwind/drafts/0003-new.md', planOne());
    assert.deepEqual(addPlan(root, '.selfwind/drafts/0003-new.md'), {
      ok: false, errors: ['plan number 0003 is taken by plans/0003-x.goal.txt'],
    });
    draft(root, '.selfwind/drafts/0004-new.md', planOne());
    assert.deepEqual(addPlan(root, '.selfwind/drafts/0004-new.md'), { ok: true, id: '0004-new', checkpoints: 1, tasks: 1, criteria: 1 });
  });
});

test('add refuses: a file that cannot be read', () => {
  inRepo({}, (root) => {
    assert.deepEqual(addPlan(root, DRAFT), { ok: false, errors: [`cannot read ${DRAFT}`] });
  });
});

test('add heals: when git fails the plan file is removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-add-dir-'));
  try {
    draft(dir, DRAFT, planOne());
    const r = addPlan(dir, DRAFT);
    assert.equal(r.ok, false);
    assert.equal(r.ok === false && r.errors.length, 1);
    assert.ok(r.ok === false && r.errors[0].includes('not a git repository'));
    assert.ok(!existsSync(join(dir, 'plans/0001-a.md')));
    assert.ok(existsSync(join(dir, DRAFT)));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('add refuses: an error of the file system is a refusal, not a throw', () => {
  inRepo({ plans: 'not a folder\n' }, (root) => {
    draft(root, DRAFT, planOne());
    let r: ReturnType<typeof addPlan> | undefined;
    assert.doesNotThrow(() => { r = addPlan(root, DRAFT); });
    assert.equal(r?.ok, false);
    assert.equal(r?.ok === false && r.errors.length, 1);
    assert.ok(existsSync(join(root, DRAFT)));
  });
});

test('the add command prints the added line and exits 0', () => {
  inRepo({}, (root) => {
    draft(root, DRAFT, planOne());
    const { plan } = loadPlan(planOne());
    assert.ok(plan !== null);
    const r = cli(root, ['add', DRAFT]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      r.stdout,
      `added 0001-a: ${plan.checkpoints.length} checkpoints, ${plan.tasks.length} tasks, ${plan.criteria.length} criteria\n`
        + 'ready 0001-a: selfwind queue carries it on\n',
    );
  });
});

test('add tells the daemon: the plan is committed and the daemon is knocked on and named', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-add-daemon-home-'));
  const root = makeRepo({});
  try {
    writeRepos([{ path: root, branch: git(root, ['branch', '--show-current']).trim() }], home);
    let knocks = 0;
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    assert.ok(holder, 'the test holds the daemon endpoint');
    try {
      draft(root, DRAFT, planOne());
      const r = await runAdd(root, ['add', DRAFT], home);
      assert.equal(r.code, 0, r.stderr);
      assert.equal(r.stdout.split('\n')[1], 'ready 0001-a: the daemon carries it on');
      assert.equal(git(root, ['log', '-1', '--format=%s']).trim(), 'selfwind: plan 0001-a');
      assert.equal(knocks, 1);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(root);
    removeDir(home);
  }
});

test('add unlisted: a daemon that does not know this repo is said', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-add-unlisted-home-'));
  const root = makeRepo({});
  try {
    let knocks = 0;
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    assert.ok(holder, 'the test holds the daemon endpoint');
    try {
      draft(root, DRAFT, planOne());
      const r = await runAdd(root, ['add', DRAFT], home);
      assert.equal(r.code, 0, r.stderr);
      assert.equal(
        r.stdout.split('\n')[1],
        'ready 0001-a: a daemon runs, but this repo is not on its list: selfwind repos add',
      );
      assert.equal(knocks, 1);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(root);
    removeDir(home);
  }
});

test('add refused: a refusal knocks on nobody', async () => {
  const home = mkdtempSync(join(tmpdir(), 'selfwind-add-refused-home-'));
  const root = makeRepo({});
  try {
    let knocks = 0;
    const holder = await claim(endpointName(home, 'daemon'), {
      info: () => `pid ${process.pid}`,
      onKnock: () => { knocks += 1; },
    });
    assert.ok(holder, 'the test holds the daemon endpoint');
    try {
      draft(root, DRAFT, planOne().replace('## How it runs', '## How it works'));
      const refused = await runAdd(root, ['add', DRAFT], home);
      assert.equal(refused.code, 1);
      assert.equal(refused.stdout, '');
      assert.equal(knocks, 0);

      for (const args of [['add'], ['add', 'a', 'b']]) {
        const r = await runAdd(root, args, home);
        assert.equal(r.code, 2, args.join(' '));
        assert.equal(r.stdout, '', args.join(' '));
      }
      assert.equal(knocks, 0);
    } finally {
      await holder.close();
    }
  } finally {
    removeDir(root);
    removeDir(home);
  }
});

test('the add command prints the errors of a refusal and exits 1', () => {
  inRepo({}, (root) => {
    const text = planOne().replace('## How it runs', '## How it works');
    const errors = checkNewPlan(text);
    assert.ok(errors.length > 0);
    draft(root, DRAFT, text);
    const r = cli(root, ['add', DRAFT]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, errors.map((e) => `${e}\n`).join(''));
  });
});

test('the add command exits 2 with its usage', () => {
  inRepo({}, (root) => {
    for (const args of [['add'], ['add', 'a', 'b'], ['add', '--x']]) {
      const r = cli(root, args);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes('usage: selfwind add <plan file>'), args.join(' '));
    }
  });
});

test('selfwind with no arguments lists the summary of add', () => {
  inRepo({}, (root) => {
    const r = cli(root, []);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes(summary));
  });
});

test('bug add: the add command refuses a bug plan without the criterion reproduce and adds one with it', () => {
  const bad = planOne().replace('# Plan p1', '# Bug: p1');
  const r1 = 'a bug plan needs the criterion reproduce: a test that fails on main because of the bug';
  assert.deepEqual(checkNewPlan(bad), [r1]);
  inRepo({}, (root) => {
    draft(root, DRAFT, bad);
    const refused = cli(root, ['add', DRAFT]);
    assert.equal(refused.status, 1);
    assert.equal(refused.stderr, `${r1}\n`);
    assert.ok(!existsSync(join(root, 'plans/0001-a.md')));

    const good = bad.replace('"id": "t1-run"', '"id": "reproduce"');
    draft(root, DRAFT, good);
    const added = cli(root, ['add', DRAFT]);
    assert.equal(added.status, 0, added.stderr);
    assert.ok(added.stdout.startsWith('added 0001-a: 1 checkpoints, 1 tasks, 1 criteria'));
    assert.ok(existsSync(join(root, 'plans/0001-a.md')));
  });
});
