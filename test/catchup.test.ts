import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { catchUp, resolveBrief } from '../src/catchup.ts';
import type { CatchUpOpts } from '../src/catchup.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { append, ledgerFile, read } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { commit, ensureWork, git, stage } from '../src/tree.ts';

const SEAT: Seat = { name: 's1', harness: 'claude-code', dir: null };
const PASS = [process.execPath, '-e', 'process.exit(0)'];
const FAIL = [process.execPath, '-e', 'process.exit(1)'];
// A suite that writes its file outside the work tree, so a park cannot clean the proof that it ran away.
function writeRan(file: string): string[] {
  return [process.execPath, '-e', "require('fs').writeFileSync(process.argv[1], 'x')", file];
}

// How main moves after the plan's branch was made: nothing, a new file, or a change to shared.txt that the plan also changed.
type Main = 'none' | 'clean' | 'conflict';

// A repo with a plan branch p1 that has its own commit. Then main moves as `main` says.
async function repo(main: Main, fn: (root: string, work: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-catchup-'));
  try {
    git(root, ['init', '-q', '-b', 'master']);
    git(root, ['config', 'user.name', 'test']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    writeFileSync(join(root, '.gitignore'), '.selfwind/\n');
    writeFileSync(join(root, 'shared.txt'), 'base\n');
    writeFileSync(join(root, 'other.txt'), 'other\n');
    git(root, ['add', '--', '.gitignore', 'shared.txt', 'other.txt']);
    git(root, ['commit', '-q', '-m', 'first']);
    const work = ensureWork(root, 'p1');
    writeFileSync(join(work, 'plan.txt'), 'plan\n');
    stage(work, ['plan.txt']);
    commit(work, 'plan work');
    if (main === 'conflict') {
      writeFileSync(join(work, 'shared.txt'), 'plan side\n');
      stage(work, ['shared.txt']);
      commit(work, 'plan edits shared');
      writeFileSync(join(root, 'shared.txt'), 'main side\n');
      stage(root, ['shared.txt']);
      commit(root, 'main edits shared');
    } else if (main === 'clean') {
      writeFileSync(join(root, 'main.txt'), 'main\n');
      stage(root, ['main.txt']);
      commit(root, 'main work');
    }
    await fn(root, work);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function config(suite: string[] | null): Config {
  return { ...defaults(), suite };
}

function opts(root: string, start: Start, cfg: Config, log: string[], clock: { t: number; slept: number[] }): CatchUpOpts {
  return {
    root, planId: 'p1', checkpoint: 'c1', start, seats: [SEAT], config: cfg,
    now: () => clock.t,
    sleep: async (ms: number) => { clock.slept.push(ms); clock.t += ms; },
    log: (line: string) => { log.push(line); },
  };
}

function clockAt(t = 1000): { t: number; slept: number[] } {
  return { t, slept: [] };
}

function sessions(root: string): Entry[] {
  return read(ledgerFile(root)).filter((e) => e.kind === 'session');
}

function headOf(dir: string): string {
  return git(dir, ['rev-parse', 'HEAD']).trim();
}

test('catch up current: an up-to-date branch gets no commit, no session and no log line', async () => {
  await repo('none', async (root, work) => {
    const before = headOf(work);
    const log: string[] = [];
    const calls: unknown[] = [];
    const start: Start = async (o) => { calls.push(o); return reply(''); };
    const r = await catchUp(opts(root, start, config(PASS), log, clockAt()));
    assert.deepEqual(r, { state: 'current' });
    assert.equal(headOf(work), before);
    assert.deepEqual(log, []);
    assert.deepEqual(calls, []);
  });
});

test('catch up merged: a clean merge is one commit and one log line', async () => {
  await repo('clean', async (root, work) => {
    const log: string[] = [];
    const start: Start = async () => reply('');
    const r = await catchUp(opts(root, start, config(PASS), log, clockAt()));
    assert.equal(r.state, 'merged');
    const head = headOf(work);
    assert.equal(git(work, ['rev-parse', 'HEAD^2']).trim(), headOf(root));
    assert.deepEqual(log, [`merged main into selfwind/p1 at ${head.slice(0, 7)}`]);
  });
});

test('resolve task: a conflict runs one builder session in the plan worktree and lands the merge when the suite is green', async () => {
  await repo('conflict', async (root, work) => {
    const log: string[] = [];
    const calls: { cwd: string; role: string }[] = [];
    const start: Start = async (o) => {
      calls.push({ cwd: o.cwd, role: o.role });
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      writeFileSync(join(o.cwd, 'stray.txt'), 'stray\n');
      writeFileSync(join(o.cwd, 'other.txt'), 'changed\n');
      return reply('');
    };
    const r = await catchUp(opts(root, start, config(PASS), log, clockAt()));
    assert.equal(r.state, 'resolved');
    const head = headOf(work);
    assert.equal((r as { commit: string }).commit, head);
    assert.equal(git(work, ['rev-parse', 'HEAD^2']).trim(), headOf(root));
    assert.equal(readFileSync(join(work, 'shared.txt'), 'utf8'), 'resolved\n');
    assert.equal(existsSync(join(work, 'stray.txt')), false);
    assert.equal(readFileSync(join(work, 'other.txt'), 'utf8'), 'other\n');
    assert.equal(git(work, ['status', '--porcelain']), '');
    assert.deepEqual(log, [
      'main conflicts with selfwind/p1: shared.txt',
      `resolved main into selfwind/p1 at ${head.slice(0, 7)}`,
    ]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cwd, work);
    assert.equal(calls[0].role, 'builder');
    const s = sessions(root);
    assert.equal(s.length, 1);
    assert.equal((s[0] as { task: string }).task, 'merge-main');
  });
});

test('resolve fails: a red suite parks with the files named and the branch back where it was', async () => {
  await repo('conflict', async (root, work) => {
    const before = headOf(work);
    const log: string[] = [];
    const start: Start = async (o) => {
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      return reply('');
    };
    const r = await catchUp(opts(root, start, config(FAIL), log, clockAt()));
    assert.equal(r.state, 'parked');
    const q = (r as { question: string }).question;
    assert.match(q, /shared\.txt/);
    assert.match(q, /the suite failed/);
    assert.equal(headOf(work), before);
    assert.equal(git(work, ['status', '--porcelain']), '');
    const mergeHead = resolve(work, git(work, ['rev-parse', '--git-path', 'MERGE_HEAD']).trim());
    assert.equal(existsSync(mergeHead), false);
  });
});

test('session fails: a resolve session that is not ok parks and runs no suite', async () => {
  await repo('conflict', async (root, work) => {
    const before = headOf(work);
    const log: string[] = [];
    const ran = join(root, '..', `ran-${basename(root)}-session.txt`);
    const start: Start = async (o) => {
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      return reply('boom', { ok: false });
    };
    try {
      const r = await catchUp(opts(root, start, config(writeRan(ran)), log, clockAt()));
      assert.equal(r.state, 'parked');
      assert.match((r as { question: string }).question, /the session ended with error/);
      assert.equal(existsSync(ran), false);
    } finally {
      rmSync(ran, { force: true });
    }
    assert.equal(headOf(work), before);
    assert.equal(git(work, ['status', '--porcelain']), '');
  });
});

test('markers left: a resolve that leaves conflict markers parks and runs no suite', async () => {
  await repo('conflict', async (root, work) => {
    const before = headOf(work);
    const log: string[] = [];
    const start: Start = async () => reply('');
    const ran = join(root, '..', `ran-${basename(root)}-markers.txt`);
    try {
      const r = await catchUp(opts(root, start, config(writeRan(ran)), log, clockAt()));
      assert.equal(r.state, 'parked');
      assert.match((r as { question: string }).question, /conflict markers are left in shared\.txt/);
      assert.equal(existsSync(ran), false);
    } finally {
      rmSync(ran, { force: true });
    }
    assert.equal(headOf(work), before);
    assert.equal(git(work, ['status', '--porcelain']), '');
  });
});

test('no suite: a conflict with no suite parks without a session', async () => {
  await repo('conflict', async (root) => {
    const log: string[] = [];
    const calls: unknown[] = [];
    const start: Start = async (o) => { calls.push(o); return reply(''); };
    const r = await catchUp(opts(root, start, config(null), log, clockAt()));
    assert.deepEqual(log, ['main conflicts with selfwind/p1: shared.txt']);
    assert.equal(r.state, 'parked');
    assert.match((r as { question: string }).question, /no suite is declared/);
    assert.equal(calls.length, 0);
  });
});

test('seat wait: a resolve waits for a free seat and then runs', async () => {
  await repo('conflict', async (root) => {
    const clock = clockAt(1000);
    append(ledgerFile(root), { kind: 'limit', at: 900, seat: 's1', until: 6000 });
    const log: string[] = [];
    let calls = 0;
    const start: Start = async (o) => {
      calls++;
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      return reply('');
    };
    const r = await catchUp(opts(root, start, config(PASS), log, clock));
    assert.deepEqual(clock.slept, [5000]);
    assert.equal(calls, 1);
    assert.equal(r.state, 'resolved');
  });
});

test('limited resolve: a limited session writes a limit line and the session runs again', async () => {
  await repo('conflict', async (root) => {
    const log: string[] = [];
    let calls = 0;
    const start: Start = async (o) => {
      calls++;
      if (calls === 1) return reply('', { ok: false, limited: true, resetAt: 6000 });
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      return reply('');
    };
    const r = await catchUp(opts(root, start, config(PASS), log, clockAt(1000)));
    assert.equal(calls, 2);
    const entries = read(ledgerFile(root));
    assert.equal(entries.filter((e) => e.kind === 'limit').length, 1);
    const s = sessions(root);
    assert.equal(s.length, 2);
    assert.ok(s.every((e) => (e as { task: string }).task === 'merge-main'));
    assert.equal(r.state, 'resolved');
  });
});

test('resolve brief: the brief names the files and its rules', () => {
  const brief = resolveBrief('p1', ['a.txt', 'b.txt']);
  assert.ok(brief.startsWith('## Resolve the merge of main'));
  for (const s of ['- `a.txt`', '- `b.txt`', 'Change only these files.',
    'Remove every conflict marker and keep what both sides meant.', 'Run no git command.']) {
    assert.ok(brief.includes(s), s);
  }
});

test('resolve commits: a resolve session that commits the merge itself parks, runs no suite and puts the branch back', async () => {
  await repo('conflict', async (root, work) => {
    const before = headOf(work);
    const log: string[] = [];
    const ran = join(root, '..', `ran-${basename(root)}-commits.txt`);
    const start: Start = async (o) => {
      writeFileSync(join(o.cwd, 'shared.txt'), 'resolved\n');
      git(o.cwd, ['add', '--', 'shared.txt']);
      git(o.cwd, ['commit', '-q', '--no-edit']);
      return reply('');
    };
    try {
      const r = await catchUp(opts(root, start, config(writeRan(ran)), log, clockAt()));
      assert.equal(r.state, 'parked');
      assert.match((r as { question: string }).question, /changed the merge itself/);
      assert.equal(existsSync(ran), false);
    } finally {
      rmSync(ran, { force: true });
    }
    assert.equal(headOf(work), before);
    assert.equal(git(work, ['status', '--porcelain']), '');
  });
});
