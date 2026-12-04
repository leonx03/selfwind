import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUSY, startDaemon } from '../src/daemon.ts';
import type { Daemon, DaemonDeps, QueueRun, Target } from '../src/daemon.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOUR = 3600000;
const A: Target = { path: 'C:\\a', branch: 'main' };
const B: Target = { path: 'C:\\b', branch: 'master' };
const EMPTY: QueueRun = { code: 0, out: [], err: [] };

type RunFn = (path: string, n: number, signal: AbortSignal) => Promise<QueueRun>;

const quiet: RunFn = async () => EMPTY;

// Fake deps. Each run first lets the timers run, then calls onLine for each output line and resolves with what `run` gave.
function fake(run: RunFn, over: Partial<DaemonDeps> = {}) {
  const calls: string[] = [];
  const logs: string[] = [];
  const counts = new Map<string, number>();
  const signals: AbortSignal[] = [];
  const branches = new Map<string, string | null>([[A.path, 'main'], [B.path, 'master']]);
  const deps: DaemonDeps = {
    repos: () => [A, B],
    branchOf: (path) => branches.get(path) ?? null,
    runQueue: async (repo, signal, onLine) => {
      await new Promise((r) => setImmediate(r));
      const n = (counts.get(repo.path) ?? 0) + 1;
      counts.set(repo.path, n);
      calls.push(repo.path);
      signals.push(signal);
      const result = await run(repo.path, n, signal);
      for (const line of result.out) onLine(line);
      return result;
    },
    log: (line) => { logs.push(line); },
    roundMs: HOUR,
    busyMs: HOUR,
    ...over,
  };
  return { deps, calls, logs, counts, signals, branches };
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// Waits for `done`, and fails when it has not resolved within 10 s.
async function settle(d: Daemon): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      d.done,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('done did not resolve within 10000 ms')), 10000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test('stands alone: the file imports nothing', () => {
  const src = readFileSync(join(ROOT, 'src', 'daemon.ts'), 'utf8');
  assert.equal(src.split('\n').some((l) => l.startsWith('import ')), false);
});

test('turns: the repos are visited in the order of the list, one run each', async () => {
  const f = fake(quiet);
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.deepEqual(f.calls, ['C:\\a', 'C:\\b']);
    assert.deepEqual(f.logs, []);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('quiet: nothing to carry is not logged, and every other output line is, with its repo', async () => {
  const carry = fake(async (path, n) => (n === 1 && path === A.path
    ? { code: 0, out: ['queue p', 'shipped p abc', 'queue: 1 shipped, 0 parked, 0 stopped'], err: [] }
    : { code: 0, out: ['nothing to carry'], err: [] }));
  const d1 = startDaemon(carry.deps);
  try {
    await pause(50);
    assert.deepEqual(carry.logs, [
      'C:\\a: queue p',
      'C:\\a: shipped p abc',
      'C:\\a: queue: 1 shipped, 0 parked, 0 stopped',
    ]);
  } finally {
    d1.stop();
    await settle(d1);
  }

  const idle = fake(async () => ({ code: 0, out: ['nothing to carry'], err: [] }));
  const d2 = startDaemon(idle.deps);
  try {
    await pause(50);
    assert.deepEqual(idle.logs, []);
  } finally {
    d2.stop();
    await settle(d2);
  }
});

test('error lines: the lines of standard error are logged with their repo', async () => {
  const f = fake(async (path) => (path === B.path
    ? { code: 1, out: ['nothing to carry'], err: ['boom'] }
    : EMPTY));
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.deepEqual(f.logs, ['C:\\b: boom']);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('next round at once: a repo that carried a plan is visited again without a wait', async () => {
  const f = fake(async (path, n) => {
    if (path !== A.path) return EMPTY;
    if (n === 1) return { code: 0, out: ['queue p'], err: [] };
    if (n === 2) return { code: 0, out: ['queue q'], err: [] };
    return { code: 0, out: ['nothing to carry'], err: [] };
  });
  const d = startDaemon(f.deps);
  try {
    await pause(100);
    assert.equal(f.counts.get(A.path), 3);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('same plan again: a repo that carries the same plan twice in a row makes no third round', async () => {
  const f = fake(async (path) => (path === A.path
    ? { code: 0, out: ['queue p'], err: [] }
    : EMPTY));
  const d = startDaemon(f.deps);
  try {
    await pause(100);
    assert.equal(f.counts.get(A.path), 2);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('branch guard: a repo on another branch is skipped and its queue does not run', async () => {
  const f = fake(quiet);
  f.branches.set(A.path, 'feature');
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.deepEqual(f.calls, ['C:\\b']);
    assert.ok(f.logs.includes('skipped C:\\a: on feature, ships to main'));
  } finally {
    d.stop();
    await settle(d);
  }
});

test('no branch: a repo without a branch is skipped', async () => {
  const f = fake(quiet);
  f.branches.set(A.path, null);
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.ok(f.logs.includes('skipped C:\\a: no branch is checked out there, or it is no repo'));
    assert.deepEqual(f.calls, ['C:\\b']);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('run rejects: a queue run that fails to start skips its repo and the next one runs', async () => {
  const f = fake(async (path) => {
    if (path === A.path) throw new Error('spawn ENOENT');
    return EMPTY;
  });
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.ok(f.logs.includes('skipped C:\\a: spawn ENOENT'));
    assert.ok(f.calls.includes('C:\\b'));
  } finally {
    d.stop();
    await settle(d);
  }
});

test('skip once: the same skip is logged one time over several rounds, and again after the repo ran in between', async () => {
  const skipped = 'skipped C:\\a: on feature, ships to main';
  const f = fake(quiet, { roundMs: 20, repos: () => [A] });
  f.branches.set(A.path, 'feature');
  const d = startDaemon(f.deps);
  try {
    await pause(150);
    assert.equal(f.logs.filter((l) => l === skipped).length, 1);

    f.branches.set(A.path, 'main');
    await pause(150);
    assert.ok(f.calls.length >= 1);

    f.branches.set(A.path, 'feature');
    await pause(150);
    assert.equal(f.logs.filter((l) => l === skipped).length, 2);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('busy: a run that exits 3 ends the round, and the daemon looks again after busyMs', async () => {
  let busy = true;
  const f = fake(async (path) => {
    if (path === A.path && busy) return { code: BUSY, out: [], err: ['the line is busy: x'] };
    return EMPTY;
  }, { busyMs: 20 });
  const d = startDaemon(f.deps);
  try {
    await pause(300);
    assert.equal(f.calls.includes(B.path), false);
    assert.ok((f.counts.get(A.path) ?? 0) >= 3);
    assert.equal(f.logs.filter((l) => l === 'C:\\a: the line is busy: x').length, 1);

    busy = false;
    await pause(300);
    assert.ok(f.calls.includes(B.path));
  } finally {
    d.stop();
    await settle(d);
  }
});

test('busy without a line: a busy run with no error line is said as the line is busy', async () => {
  const f = fake(async (path) => (path === A.path ? { code: BUSY, out: [], err: [] } : EMPTY));
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    assert.ok(f.logs.includes('C:\\a: the line is busy'));
  } finally {
    d.stop();
    await settle(d);
  }
});

test('wait: after a round with nothing to carry the next round comes after roundMs', async () => {
  const f = fake(quiet, { roundMs: 20 });
  const d = startDaemon(f.deps);
  try {
    await pause(300);
    assert.ok((f.counts.get(A.path) ?? 0) >= 3);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('wake: a wake ends the wait at once', async () => {
  const f = fake(quiet);
  const d = startDaemon(f.deps);
  try {
    await until(() => f.counts.get(A.path) === 1 && f.counts.get(B.path) === 1, 10000);
    d.wake();
    await until(() => f.counts.get(A.path) === 2, 10000);
    assert.equal(f.counts.get(A.path), 2);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('wake in a round: a wake that comes during a round starts the next round right after it', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const f = fake(async (path, n) => {
    if (path === A.path && n === 1) await gate;
    return EMPTY;
  });
  const d = startDaemon(f.deps);
  try {
    await until(() => f.calls.length === 1, 10000);
    assert.deepEqual(f.calls, ['C:\\a']);
    d.wake();
    release();
    await until(() => f.counts.get(A.path) === 2, 10000);
    assert.equal(f.counts.get(A.path), 2);
    await pause(50);
    assert.equal(f.counts.get(A.path), 2);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('stop: stop aborts the run in flight, visits no further repo, and done resolves', async () => {
  const f = fake((_path, _n, signal) => new Promise<QueueRun>((resolve) => {
    signal.addEventListener('abort', () => resolve(EMPTY));
  }));
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    d.stop();
    await settle(d);
    assert.equal(f.signals[0].aborted, true);
    assert.deepEqual(f.calls, ['C:\\a']);
    assert.doesNotThrow(() => d.stop());
  } finally {
    d.stop();
  }
});

test('stop in a wait: done resolves at once', async () => {
  const f = fake(quiet);
  const d = startDaemon(f.deps);
  try {
    await pause(50);
    d.stop();
    await settle(d);
  } finally {
    d.stop();
  }
});

test('list fails: a list that cannot be read is logged one time and read again in the next round', async () => {
  let ok = false;
  const f = fake(quiet, {
    roundMs: 20,
    repos: () => {
      if (!ok) throw new Error('cannot read x: bad');
      return [A];
    },
  });
  const d = startDaemon(f.deps);
  try {
    await pause(150);
    assert.equal(f.logs.filter((l) => l === 'cannot read the repo list: cannot read x: bad').length, 1);
    ok = true;
    await pause(150);
    assert.ok(f.calls.includes('C:\\a'));
  } finally {
    d.stop();
    await settle(d);
  }
});

test('no repos: an empty list is logged one time', async () => {
  const f = fake(quiet, { roundMs: 20, repos: () => [] });
  const d = startDaemon(f.deps);
  try {
    await pause(150);
    assert.equal(f.logs.filter((l) => l === 'no repos on the list: add one with selfwind repos add').length, 1);
  } finally {
    d.stop();
    await settle(d);
  }
});

test('once: one round and done', async () => {
  const f = fake(async (path) => (path === A.path
    ? { code: 0, out: ['queue p'], err: [] }
    : EMPTY), { once: true });
  const d = startDaemon(f.deps);
  try {
    await settle(d);
    assert.deepEqual(f.calls, ['C:\\a', 'C:\\b']);
  } finally {
    d.stop();
  }
});

// Polls every 10 ms until `cond` holds, and throws when it has not held within `ms`.
async function until(cond: () => boolean, ms: number): Promise<void> {
  const started = Date.now();
  while (!cond()) {
    if (Date.now() - started >= ms) throw new Error(`the condition did not come true within ${ms} ms`);
    await pause(10);
  }
}
