import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGRADE_WINDOW, append, ledgerFile, read, regradeTally, valid } from '../src/ledger.ts';
import type { Regrade } from '../src/ledger.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

function regrade(verdict: 'pass' | 'fail', at = 1): Regrade {
  return {
    kind: 'regrade', at, plan: '0001-x', checkpoint: 'c1',
    passed_by: 'model-a/high', graded_by: 'model-b/low', verdict, reasons: '',
  };
}

test('regrade line: the ledger keeps a regrade line and a short-stop line and refuses a regrade verdict other than pass or fail', () => {
  const dir = mkdtempSync(join(tmpdir(), 'regrade-line-'));
  const file = ledgerFile(dir);
  append(file, regrade('pass'));
  append(file, { kind: 'short-stop', at: 2, failed: 3, of: 4 });
  const kept = read(file);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].kind, 'regrade');
  assert.equal(kept[1].kind, 'short-stop');

  assert.equal(valid({ ...regrade('pass'), verdict: 'maybe' }), false);
  assert.equal(valid({ ...regrade('pass'), verdict: 'fail' }), true);
  assert.throws(() => append(file, { ...regrade('pass'), verdict: 'maybe' } as unknown as Regrade));
  assert.equal(read(file).length, 2);
});

test('regrade tally: counts passed and failed over all regrade lines, the failures among the last 10, and stopped from a short-stop line', () => {
  const verdicts: Array<'pass' | 'fail'> = [];
  // 12 regrade lines: the first two fail, and the rest of the ledger holds 10 lines of which 3 fail.
  verdicts.push('fail', 'fail');
  for (let i = 0; i < 10; i++) verdicts.push(i < 3 ? 'fail' : 'pass');
  const entries = verdicts.map((v, i) => regrade(v, i + 1));

  const tally = regradeTally(entries);
  assert.equal(tally.passed, 7);
  assert.equal(tally.failed, 5);
  assert.equal(tally.recent, REGRADE_WINDOW);
  assert.equal(tally.recentFailed, 3);
  assert.equal(tally.stopped, false);

  const stopped = regradeTally([...entries, { kind: 'short-stop', at: 99, failed: 3, of: 10 }]);
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.failed, 5);

  const none = regradeTally([]);
  assert.deepEqual(none, { passed: 0, failed: 0, recent: 0, recentFailed: 0, stopped: false });
});

test('status regrades: selfwind status prints the regrade count, the stop when there is one, and nothing without regrade lines', () => {
  const run = (lines: unknown[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'status-regrades-'));
    const git = (args: string[]) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git(['init', '-q']);
    git(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init']);
    mkdirSync(join(dir, '.selfwind'), { recursive: true });
    writeFileSync(ledgerFile(dir), lines.map((l) => JSON.stringify(l) + '\n').join(''));
    const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };

  const plain = run([regrade('pass'), regrade('fail'), regrade('pass')]);
  assert.match(plain, /regrades: 2 passed, 1 failed\n/);
  assert.doesNotMatch(plain, /short route step up stopped/);

  const stopped = run([regrade('fail'), regrade('fail'), regrade('fail'), { kind: 'short-stop', at: 5, failed: 3, of: 3 }]);
  assert.match(stopped, /regrades: 0 passed, 3 failed, short route step up stopped/);

  const none = run([]);
  assert.doesNotMatch(none, /regrades:/);
});
