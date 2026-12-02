import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brokenPins, replacedOf } from '../src/replaced.ts';
import { loadPlan } from '../src/plan.ts';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const plansDir = join(repo, 'plans');

test('plans record: every criterion whose line is gone is named under Replaced at the end of its plan, with a plan that owns the file', () => {
  // Every criterion whose line is gone has its line.
  assert.deepEqual(brokenPins(repo, '', null), []);

  const files = readdirSync(plansDir).filter((n) => n.endsWith('.md')).sort();
  for (const name of files) {
    const text = readFileSync(join(plansDir, name), 'utf8');
    const records = replacedOf(text);
    if (records.length === 0) continue;

    const { plan } = loadPlan(text);
    assert.notEqual(plan, null, `${name}: the plan cannot be read`);
    const seen = new Set<string>();
    for (const r of records) {
      // Each record names a criterion of this plan, once.
      const criterion = plan!.criteria.find((c) => c.id === r.criterion);
      assert.ok(criterion, `${name}: ${r.criterion} is not a criterion of this plan`);
      assert.ok(!seen.has(r.criterion), `${name}: ${r.criterion} is named twice`);
      seen.add(r.criterion);

      // The plan that replaced it exists, and one of its tasks owns the file of the criterion.
      const byPath = join(plansDir, r.plan + '.md');
      assert.ok(existsSync(byPath), `${name}: ${r.criterion} is replaced by ${r.plan}, whose file is not there`);
      const { plan: by } = loadPlan(readFileSync(byPath, 'utf8'));
      assert.notEqual(by, null, `${r.plan}: the plan cannot be read`);
      const file = criterion!.mutation.file;
      assert.ok(
        by!.tasks.some((t) => t.owns.includes(file)),
        `${name}: ${r.criterion} is replaced by ${r.plan}, and no task of that plan owns ${file}`,
      );
    }

    // The records follow the order of the criteria in the proof list.
    const order = plan!.criteria.map((c) => c.id);
    const positions = records.map((r) => order.indexOf(r.criterion));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), `${name}: the records are not in the order of the proof list`);

    // The section Replaced is the end of the file, in this form and nothing else.
    const lines = records.map((r) => `- ${r.criterion}, replaced by ${r.plan}: ${r.rule}`);
    const expected = '\n## Replaced\n\n' + lines.join('\n') + '\n';
    assert.ok(text.replace(/\r\n/g, '\n').endsWith(expected), `${name}: the section Replaced is not the end of the file in the form of its records`);
  }

  // Plan 0001 names ship-parked-release as replaced by 0006-cut-off-ship.
  const first = replacedOf(readFileSync(join(plansDir, '0001-the-loop.md'), 'utf8'));
  assert.ok(
    first.some((r) => r.criterion === 'ship-parked-release' && r.plan === '0006-cut-off-ship'),
    'plans/0001-the-loop.md does not name ship-parked-release as replaced by 0006-cut-off-ship',
  );
});
