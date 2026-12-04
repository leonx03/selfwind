import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shipPlan } from '../src/cmd/ship.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const PLAN = 'plans/p1.md';
const GREEN = { suite: ['node', '-e', 'process.exit(0)'] };
const FEATURE_GONE = "process.exit(require('node:fs').existsSync('feature.txt') ? 1 : 0)";

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan with one checkpoint. Done or open; the branch of a done plan holds the done one.
function planText(status: 'open' | 'done'): string {
  const done = status === 'done';
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Feature', owns: ['feature.txt'], waits: [], why: 'It is the one task.' }];
  const checkpoints = [{
    id: 'c1', title: 'Feature', delivers: 'feature.txt', use: ['node', '-e', 'process.exit(0)'],
    status, commit: done ? 'abc1234' : null, evidence: done ? 'old' : null,
  }];
  const criteria = [{
    id: 'feature-run', task: 't1', claim: 'feature.txt has the feature.',
    test: ['node', '-e', 'process.exit(0)'],
    mutation: { file: 'feature.txt', intent: 'Break the text.', find: 'feature', replace: 'bug' },
    status: done ? 'passed' : 'failed', evidence: done ? 'old' : null,
  }];
  return [
    '# Plan p1', '', '## Goal', '', 'Add a feature file.', '',
    '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '',
    '## Checkpoints', '', json(checkpoints), '',
    '## How it runs', '', 'Test.', '',
    '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

// A repo with the plan open on main, and the plan's branch holding the feature and the plan as given.
function makeRepo(config: object, branchStatus: 'open' | 'done' = 'done'): { root: string; main: string } {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t22-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
  writeFileSync(join(root, 'package.json'), '{"type":"module"}\n');
  writeFileSync(join(root, 'selfwind.config.json'), `${JSON.stringify(config)}\n`);
  writeFileSync(join(root, PLAN), planText('open'));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  const main = git(root, ['symbolic-ref', '--short', 'HEAD']);
  git(root, ['checkout', '-q', '-b', 'selfwind/p1']);
  writeFileSync(join(root, 'feature.txt'), 'feature\n');
  writeFileSync(join(root, PLAN), planText(branchStatus));
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'p1: feature']);
  git(root, ['checkout', '-q', main]);
  return { root, main };
}

function withRepo(config: object, branchStatus: 'open' | 'done', body: (root: string, main: string) => void): void {
  const { root, main } = makeRepo(config, branchStatus);
  try {
    body(root, main);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// The ship made by hand: a merge of the plan's branch into main, as the ship command makes it.
function shipByHand(root: string): void {
  git(root, ['merge', '--no-ff', '-q', '-m', 'selfwind: ship p1', '-m', `Plan: ${PLAN}`, 'selfwind/p1']);
}

// A commit on main after the plan's branch was made, so main moves and heal runs the suite.
function commitOnMain(root: string): void {
  writeFileSync(join(root, 'main.txt'), 'main\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'main']);
}

function cli(root: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 100000 });
}

function lineIndex(lines: string[], prefix: string): number {
  return lines.findIndex((l) => l.startsWith(prefix));
}

test('demo ship merges a green plan into the main of a local remote', () => {
  const r = spawnSync(process.execPath, [CLI, 'demo', '--adapter', 'fake', '--ship', '--keep'], {
    encoding: 'utf8', windowsHide: true, timeout: 100000,
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = r.stdout.trim().split('\n');
  const dir = /^kept (.+)$/.exec(lines.at(-1) ?? '')?.[1];
  assert.ok(dir, r.stdout);
  const remote = `${dir}-remote.git`;
  try {
    const done = lineIndex(lines, 'done 0001-add');
    const shipped = lineIndex(lines, 'shipped 0001-add ');
    assert.ok(done >= 0 && shipped > done, r.stdout);
    assert.ok(lines[shipped].endsWith(', pushed'), lines[shipped]);
    const main = git(dir, ['symbolic-ref', '--short', 'HEAD']);
    const green = lineIndex(lines, `green ${main}`);
    const released = lineIndex(lines, 'released');
    const remoteLine = lineIndex(lines, `remote ${main} `);
    assert.ok(green > shipped && released > green && remoteLine > released, r.stdout);
    assert.equal(lines.at(-1), `kept ${dir}`);

    assert.equal(git(dir, ['log', '-1', '--format=%s', main]), 'selfwind: ship 0001-add');
    assert.equal(git(dir, ['log', '-1', '--format=%P', main]).split(' ').length, 2);
    const head = git(dir, ['rev-parse', `refs/heads/${main}`]);
    assert.equal(git(remote, ['rev-parse', `refs/heads/${main}`]), head);
    assert.match(git(remote, ['show', `${main}:src/add.ts`]), /export function add/);
    const ledger = readFileSync(join(dir, '.selfwind', 'ledger.jsonl'), 'utf8').split('\n');
    assert.equal(ledger.filter((l) => l.includes('"kind":"shipped"')).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    rmSync(remote, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('demo ship without keep ends on the remote line and leaves nothing behind', () => {
  const r = spawnSync(process.execPath, [CLI, 'demo', '--adapter', 'fake', '--ship'], {
    encoding: 'utf8', windowsHide: true, timeout: 100000,
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.ok(lines.at(-1)?.startsWith('remote '), r.stdout);
});

test('heal command reverts a red ship on main, then passes once main is green', () => {
  const suite = ['node', '-e', FEATURE_GONE];
  withRepo({ suite }, 'done', (root, main) => {
    shipByHand(root);
    const red = cli(root, ['heal']);
    assert.equal(red.status, 1, red.stdout + red.stderr);
    assert.ok(red.stdout.split('\n').some((l) => l.startsWith('reverted p1 ')), red.stdout);
    assert.equal(existsSync(join(root, 'feature.txt')), false);

    const green = cli(root, ['heal']);
    assert.equal(green.status, 0, green.stdout + green.stderr);
    assert.ok(green.stdout.split('\n').includes(`green ${main}`), green.stdout);
  });
});

test('heal command rejects an argument with exit code 2 and its usage line', () => {
  withRepo(GREEN, 'done', (root) => {
    const r = cli(root, ['heal', 'now']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^usage: selfwind heal$/m);
  });
});

test('heal command without a suite in the config exits 1 and says so', () => {
  withRepo({}, 'done', (root) => {
    const r = cli(root, ['heal']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no suite in selfwind\.config\.json/);
  });
});

test('heal command is listed with ship when no command is given', () => {
  const r = spawnSync(process.execPath, [CLI], { encoding: 'utf8', windowsHide: true, timeout: 100000 });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ship <plan> \[--approve <gate>\]: merge a done plan/);
  assert.match(r.stderr, /heal: run the suite on main and revert a red ship/);
});

test('ship command merges a green plan once, and a second run says it already did', () => {
  withRepo(GREEN, 'done', (root, main) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.trim().split('\n');
    const shipped = lineIndex(lines, 'shipped p1 ');
    const green = lineIndex(lines, `green ${main}`);
    const none = lineIndex(lines, 'no release');
    assert.ok(shipped >= 0 && green > shipped && none > green, r.stdout);

    const again = cli(root, ['ship', PLAN]);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    const first = again.stdout.trim().split('\n')[0] ?? '';
    assert.ok(first.startsWith('shipped p1 ') && first.endsWith(' (already)'), again.stdout);
  });
});

test('ship command refuses a bad argument or a missing plan', () => {
  withRepo(GREEN, 'done', (root) => {
    const usage = /usage: selfwind ship <plan> \[--approve <gate>\]/;
    const none = cli(root, ['ship']);
    assert.equal(none.status, 2);
    assert.match(none.stderr, usage);

    const bogus = cli(root, ['ship', PLAN, '--bogus']);
    assert.equal(bogus.status, 2);
    assert.match(bogus.stderr, usage);

    const gate = cli(root, ['ship', PLAN, '--approve', 'deploy']);
    assert.equal(gate.status, 2);
    assert.match(gate.stderr, usage);

    const missing = cli(root, ['ship', 'plans/none.md']);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /cannot read plans\/none\.md/);
  });
});

test('ship command reports a plan with an open checkpoint on its branch as not ready', () => {
  withRepo(GREEN, 'open', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith('not ready p1: ')), r.stdout);
  });
});

test('ship command parks at the merge gate, and merges once a human approves it', () => {
  withRepo({ ...GREEN, gates: ['merge'] }, 'done', (root, main) => {
    const before = git(root, ['rev-parse', main]);
    const parked = cli(root, ['ship', PLAN]);
    assert.equal(parked.status, 1, parked.stdout + parked.stderr);
    const out = parked.stdout.split('\n');
    assert.ok(out.some((l) => l.startsWith('parked p1: ')), parked.stdout);
    assert.ok(out.some((l) => l.startsWith('recommendation: ')), parked.stdout);
    assert.equal(git(root, ['rev-parse', main]), before);

    const approved = cli(root, ['ship', PLAN, '--approve', 'merge']);
    assert.equal(approved.status, 0, approved.stdout + approved.stderr);
    const touches = readFileSync(join(root, '.selfwind', 'ledger.jsonl'), 'utf8')
      .split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l))
      .filter((e) => e.kind === 'touch');
    assert.equal(touches.length, 1);
    assert.equal(touches[0].what, 'approve merge');
  });
});

test('ship command runs the parked release once its gate is approved', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'selfwind-t29-'));
  const target = join(outDir, 'released.txt');
  const release = ['node', '-e', "require('node:fs').writeFileSync(process.argv[1], 'v2')", target];
  try {
    withRepo({ ...GREEN, gates: ['release'], release }, 'done', (root, main) => {
      const parked = cli(root, ['ship', PLAN]);
      assert.equal(parked.status, 1, parked.stdout + parked.stderr);
      const first = parked.stdout.split('\n');
      assert.ok(first.some((l) => l.startsWith('shipped p1 ')), parked.stdout);
      assert.ok(first.some((l) => l.startsWith('parked p1: ')), parked.stdout);
      assert.equal(existsSync(target), false);

      const approved = cli(root, ['ship', PLAN, '--approve', 'release']);
      assert.equal(approved.status, 0, approved.stdout + approved.stderr);
      const lines = approved.stdout.trim().split('\n');
      const shipped = lineIndex(lines, 'shipped p1 ');
      assert.ok(lines[shipped]?.endsWith(' (already)'), approved.stdout);
      const green = lineIndex(lines, `green ${main}`);
      const released = lineIndex(lines, 'released');
      assert.ok(green > shipped && released > green, approved.stdout);
      assert.equal(readFileSync(target, 'utf8'), 'v2');
      const touches = readFileSync(join(root, '.selfwind', 'ledger.jsonl'), 'utf8')
        .split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l))
        .filter((e) => e.kind === 'touch');
      assert.equal(touches.length, 1);
      assert.equal(touches[0].what, 'approve release');

      rmSync(target, { force: true });
      const again = cli(root, ['ship', PLAN]);
      assert.equal(again.status, 0, again.stdout + again.stderr);
      const againLines = again.stdout.trim().split('\n');
      assert.ok(againLines[0]?.startsWith('shipped p1 ') && againLines[0].endsWith(' (already)'), again.stdout);
      assert.equal(againLines.some((l) => l === 'released'), false, again.stdout);
      assert.equal(existsSync(target), false);
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('tidy: a finished ship leaves no worktree and no branch', () => {
  withRepo(GREEN, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(existsSync(join(root, '.selfwind', 'work', 'p1')), false);
    assert.equal(git(root, ['branch', '--list', 'selfwind/p1']), '');
    assert.equal(git(root, ['worktree', 'list']).split('\n').length, 1);
  });
});

test('tidy: a ship parked at its release gate keeps the branch', () => {
  const release = ['node', '-e', 'process.exit(0)'];
  withRepo({ ...GREEN, gates: ['release'], release }, 'done', (root) => {
    const parked = cli(root, ['ship', PLAN]);
    assert.equal(parked.status, 1, parked.stdout + parked.stderr);
    assert.notEqual(git(root, ['branch', '--list', 'selfwind/p1']), '');

    const approved = cli(root, ['ship', PLAN, '--approve', 'release']);
    assert.equal(approved.status, 0, approved.stdout + approved.stderr);
    assert.equal(git(root, ['branch', '--list', 'selfwind/p1']), '');
  });
});

test('tidy: a red suite keeps the branch and the worktree', () => {
  withRepo({ suite: ['node', '-e', 'process.exit(1)'] }, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.notEqual(git(root, ['branch', '--list', 'selfwind/p1']), '');
    assert.equal(existsSync(join(root, '.selfwind', 'work', 'p1')), true);
  });
});

test('tidy: prints nothing after the last line of the ship', async () => {
  const { root } = makeRepo(GREEN, 'done');
  try {
    const lines: string[] = [];
    const code = await shipPlan({ root, planFile: PLAN, out: (line) => { lines.push(line); } });
    assert.equal(code, 0);
    assert.equal(lines.at(-1), 'no release');
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('ship command stops on a red suite on the plan branch', () => {
  withRepo({ suite: ['node', '-e', 'process.exit(1)'] }, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.includes('red p1: the suite fails on selfwind/p1'), r.stdout);
  });
});

test('ship command reverts a ship that turns main red', () => {
  const suite = ['node', '-e', "process.exit(require('node:path').basename(process.cwd()) === 'heal' ? 1 : 0)"];
  withRepo({ suite }, 'done', (root) => {
    commitOnMain(root);
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    const shipped = lineIndex(lines, 'shipped p1 ');
    const reverted = lineIndex(lines, 'reverted p1 ');
    assert.ok(shipped >= 0 && reverted > shipped, r.stdout);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
  });
});

test('skip: a ship followed by heal runs the suite once', () => withTrace((trace) => {
  const suite = ['node', '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", trace];
  withRepo({ suite }, 'done', (root, main) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(readFileSync(trace, 'utf8'), 'x');
    const lines = r.stdout.trim().split('\n');
    const skip = lineIndex(lines, `heal ${main} skip: `);
    assert.ok(skip >= 0 && lines[skip].endsWith(' has the tree the ship suite passed'), r.stdout);
    assert.ok(lineIndex(lines, `green ${main}`) > skip, r.stdout);
  });
}));

test('ship command rolls back a release whose health check fails', () => {
  withRepo({ ...GREEN, health: ['node', '-e', 'process.exit(1)'] }, 'done', (root, main) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    const green = lineIndex(lines, `green ${main}`);
    const rolled = lineIndex(lines, 'rolled back after health: rollback none, reverted ');
    assert.ok(green >= 0 && rolled > green, r.stdout);
    assert.equal(existsSync(join(root, 'feature.txt')), false);
  });
});

test('ship command ships an approval of a gate the config does not have, with no touch logged', () => {
  withRepo(GREEN, 'done', (root) => {
    const r = cli(root, ['ship', PLAN, '--approve', 'release']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const file = join(root, '.selfwind', 'ledger.jsonl');
    const touches = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('"kind":"touch"')) : [];
    assert.equal(touches.length, 0);
  });
});

test('ship command reports a merge that conflicts as failed at the merge step', () => {
  withRepo(GREEN, 'done', (root) => {
    writeFileSync(join(root, 'feature.txt'), 'main\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'main: feature']);
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith('failed p1 merge: ')), r.stdout);
  });
});

test('ship command marks the ship and its revert as pushed to origin', () => {
  const suite = ['node', '-e', "process.exit(require('node:path').basename(process.cwd()) === 'heal' ? 1 : 0)"];
  withRepo({ suite }, 'done', (root, main) => {
    const remote = `${root}-origin.git`;
    try {
      git(root, ['init', '-q', '--bare', remote]);
      git(root, ['remote', 'add', 'origin', remote]);
      commitOnMain(root);
      git(root, ['push', '-q', 'origin', `HEAD:refs/heads/${main}`]);
      const r = cli(root, ['ship', PLAN]);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      const lines = r.stdout.trim().split('\n');
      assert.ok(lines.find((l) => l.startsWith('shipped p1 '))?.endsWith(', pushed'), r.stdout);
      assert.ok(lines.find((l) => l.startsWith('reverted p1 '))?.endsWith(', pushed'), r.stdout);
      assert.equal(git(remote, ['rev-parse', `refs/heads/${main}`]), git(root, ['rev-parse', 'HEAD']));
    } finally {
      rmSync(remote, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('ship command ends a rollback that could not revert with no reverted part', () => {
  const health = ['node', '-e', "require('node:fs').writeFileSync('feature.txt','dirty'); process.exit(1)"];
  withRepo({ ...GREEN, health }, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(r.stdout.trim().split('\n').at(-1), 'rolled back after health: rollback none');
  });
});

test('heal command outside a git repo exits 1 and says the root has no branch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-t22-nogit-'));
  try {
    const r = cli(dir, ['heal']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /the root has no branch checked out/);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('ship command prints a config it cannot read and exits 1', () => {
  withRepo({ bogus: 1 }, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unknown key bogus/);
  });
});

// A release that leaves one 'x' in the trace file for each run.
function traceRelease(file: string): string[] {
  return ['node', '-e', "require('node:fs').appendFileSync(process.argv[1], 'x')", file];
}

// The shipped and released lines of the ledger, as "kind plan".
function shipKinds(root: string): string[] {
  return readFileSync(join(root, '.selfwind', 'ledger.jsonl'), 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l) as { kind: string; plan: string })
    .filter((e) => e.kind === 'shipped' || e.kind === 'released')
    .map((e) => `${e.kind} ${e.plan}`);
}

function withTrace(body: (trace: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-t2t-'));
  try {
    body(join(dir, 'trace.txt'));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test('cut off: a merge in place with no ledger line is checked, released and written down', () => withTrace((trace) => {
  withRepo({ ...GREEN, release: traceRelease(trace) }, 'done', (root, main) => {
    shipByHand(root);
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.trim().split('\n');
    const shipped = lineIndex(lines, 'shipped p1 ');
    const green = lineIndex(lines, `green ${main}`);
    const released = lines.indexOf('released');
    assert.ok(lines[shipped]?.endsWith(' (already)'), r.stdout);
    assert.ok(shipped >= 0 && green > shipped && released > green, r.stdout);
    assert.equal(readFileSync(trace, 'utf8'), 'x');
    assert.deepEqual(shipKinds(root), ['shipped p1', 'released p1']);
  });
}));

test('cut off: a red main after the cut-off merge is reverted', () => withTrace((trace) => {
  withRepo({ suite: ['node', '-e', 'process.exit(1)'], release: traceRelease(trace) }, 'done', (root) => {
    shipByHand(root);
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith('reverted p1 ')), r.stdout);
    assert.equal(shipKinds(root).includes('released p1'), false);
  });
}));

test('released once: a second call with the gate approved releases nothing again', () => withTrace((trace) => {
  withRepo({ ...GREEN, release: traceRelease(trace) }, 'done', (root) => {
    const first = cli(root, ['ship', PLAN]);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    const again = cli(root, ['ship', PLAN, '--approve', 'release']);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    const lines = again.stdout.trim().split('\n');
    assert.ok(lines[0]?.startsWith('shipped p1 ') && lines[0].endsWith(' (already)'), again.stdout);
    assert.equal(lines.includes('released'), false, again.stdout);
    assert.equal(readFileSync(trace, 'utf8'), 'x');
    assert.deepEqual(shipKinds(root), ['shipped p1', 'released p1']);
  });
}));

test('released once: a ship that parks at the release gate writes no released line', () => withTrace((trace) => {
  withRepo({ ...GREEN, gates: ['release'], release: traceRelease(trace) }, 'done', (root) => {
    const parked = cli(root, ['ship', PLAN]);
    assert.equal(parked.status, 1, parked.stdout + parked.stderr);
    assert.deepEqual(shipKinds(root), ['shipped p1']);
    const approved = cli(root, ['ship', PLAN, '--approve', 'release']);
    assert.equal(approved.status, 0, approved.stdout + approved.stderr);
    assert.deepEqual(shipKinds(root), ['shipped p1', 'released p1']);
    assert.equal(readFileSync(trace, 'utf8'), 'x');
  });
}));

test('released once: a rollback writes no released line', () => withTrace((trace) => {
  withRepo({ ...GREEN, health: ['node', '-e', 'process.exit(1)'], release: traceRelease(trace) }, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith('rolled back after health: ')), r.stdout);
    assert.equal(shipKinds(root).includes('released p1'), false);
  });
}));

test('a plain call at the release gate parks again', () => withTrace((trace) => {
  withRepo({ ...GREEN, gates: ['release'], release: traceRelease(trace) }, 'done', (root) => {
    const first = cli(root, ['ship', PLAN]);
    assert.equal(first.status, 1, first.stdout + first.stderr);
    const second = cli(root, ['ship', PLAN]);
    assert.equal(second.status, 1, second.stdout + second.stderr);
    assert.ok(second.stdout.split('\n').some((l) => l.startsWith('parked p1: ')), second.stdout);
    assert.equal(existsSync(trace), false);
  });
}));

test('a repo with no release writes the released line after no release', () => {
  withRepo(GREEN, 'done', (root) => {
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').includes('no release'), r.stdout);
    assert.deepEqual(shipKinds(root), ['shipped p1', 'released p1']);
  });
});

test('shipped before the released line: the next call checks main, releases and writes it', () => withTrace((trace) => {
  withRepo({ ...GREEN, release: traceRelease(trace) }, 'done', (root) => {
    shipByHand(root);
    git(root, ['branch', '-D', 'selfwind/p1']);
    mkdirSync(join(root, '.selfwind'), { recursive: true });
    writeFileSync(join(root, '.selfwind', 'ledger.jsonl'), `${JSON.stringify({ kind: 'shipped', at: 1, plan: 'p1', started_at: 1 })}\n`);
    const r = cli(root, ['ship', PLAN]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.split('\n').includes('released'), r.stdout);
    assert.equal(readFileSync(trace, 'utf8'), 'x');
    assert.deepEqual(shipKinds(root), ['shipped p1', 'released p1']);
  });
}));
