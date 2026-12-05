import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brokenPins, replacedOf } from '../src/replaced.ts';
import { recordErrors } from './plans-record-check.ts';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const plansDir = join(repo, 'plans');

test('plans record: every criterion whose line is gone is named under Replaced at the end of its plan, with a plan that owns the file', () => {
  // Every criterion whose line is gone has its line.
  assert.deepEqual(brokenPins(repo, '', null), []);

  // Every record names a criterion of its plan, once, with a plan that owns its file, at the end of the file.
  assert.deepEqual(recordErrors(repo), []);

  // Plan 0001 names ship-parked-release as replaced by 0006-cut-off-ship.
  const first = replacedOf(readFileSync(join(plansDir, '0001-the-loop.md'), 'utf8'));
  assert.ok(
    first.some((r) => r.criterion === 'ship-parked-release' && r.plan === '0006-cut-off-ship'),
    'plans/0001-the-loop.md does not name ship-parked-release as replaced by 0006-cut-off-ship',
  );
});
