import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetBrief, budgetQuestion, failedText, fixedAdvice, runSpend, spentBudget } from '../src/budget.ts';
import { fence } from '../src/brief.ts';
import type { Spend } from '../src/budget.ts';
import type { Entry } from '../src/ledger.ts';

const LIMITS = { budget_ms: 100, budget_tokens: 10 };
const EMPTY: Spend = { ms: 0, tokens: 0, roles: [], failed: [] };

// A session of 18 tokens: 10 in, 5 out, 2 cache read, 1 cache write.
function session(over: Record<string, unknown>): Entry {
  return {
    kind: 'session', at: 0, plan: 'p', checkpoint: 'c1', task: 't1', role: 'builder', seat: 'a', model: 'haiku', effort: 'low',
    in: 10, out: 5, cache_read: 2, cache_write: 1, wall_ms: 1, outcome: 'ok', ...over,
  } as Entry;
}

test('budget labels: runSpend labels failed builders, re-plan leads, reviews and steps, counts error and timeout, and keeps the order first seen', () => {
  const entries: Entry[] = [
    session({ role: 'builder', checkpoint: 'c1', task: 't1', outcome: 'error' }),
    session({ role: 'builder', checkpoint: 'c1', task: 't1', outcome: 'timeout' }),
    session({ role: 'lead', checkpoint: 'c1', outcome: 'error' }),
    session({ role: 'lead', checkpoint: '', outcome: 'error' }),
    { kind: 'review', at: 0, plan: 'p', checkpoint: 'c1', reasons: 'x' },
    { kind: 'step', at: 0, plan: 'p', checkpoint: 'c1', step: 'use', wall_ms: 1, outcome: 'failed' },
    { kind: 'step', at: 0, plan: 'p', checkpoint: 'c1', step: 'prove', wall_ms: 1, outcome: 'timeout' },
    { kind: 'step', at: 0, plan: 'p', checkpoint: 'c1', step: 'use', wall_ms: 1, outcome: 'ok' },
    session({ role: 'reviewer', checkpoint: 'c1', task: '', outcome: 'ok' }),
  ];
  const spend = runSpend(entries, 'p', 0, 0, 0);
  assert.deepEqual(spend.failed, [
    { step: 'c1 build t1', count: 2 }, { step: 'c1 re-plan', count: 1 }, { step: 'c1 review', count: 1 },
    { step: 'c1 use', count: 1 }, { step: 'c1 prove', count: 1 },
  ]);
  assert.deepEqual(spend.roles, [
    { role: 'builder', tokens: 36, sessions: 2 }, { role: 'lead', tokens: 36, sessions: 2 }, { role: 'reviewer', tokens: 18, sessions: 1 },
  ]);
  assert.equal(spend.tokens, 90);
});

test('budget filter: runSpend reads only the lines of its plan from since on and leaves the time waited out', () => {
  const entries: Entry[] = [
    session({ plan: 'p', at: 999, outcome: 'error' }),
    session({ plan: 'q', at: 2000, outcome: 'error' }),
    session({ plan: 'p', at: 1000, outcome: 'error' }),
  ];
  const spend = runSpend(entries, 'p', 1000, 5000, 1000);
  assert.equal(spend.ms, 3000);
  assert.equal(spend.tokens, 18);
  assert.deepEqual(spend.failed, [{ step: 'c1 build t1', count: 1 }]);
  assert.equal(runSpend(entries, 'p', 1000, 1500, 1000).ms, 0);
});

test('budget wording: one failure reads 1 time, no failed step reads none, and no session reads no session', () => {
  assert.equal(failedText({ ...EMPTY, failed: [{ step: 'c1 use', count: 1 }] }), 'c1 use 1 time');
  assert.equal(failedText(EMPTY), 'none');
  assert.equal(
    budgetQuestion('p', 'c1', { ms: 60000, tokens: 0, roles: [], failed: [] }, { budget_ms: 60000, budget_tokens: 10 }, 'time'),
    'Plan p used its time budget at checkpoint c1: 1 of 1 minutes and 0 of 10 tokens since its queue line. Used by: no session. Failed steps: none. What should change?',
  );
});

test('budget advice none: with no failed step the fixed recommendation says to split the goal or raise the budget', () => {
  assert.equal(
    fixedAdvice('c1', EMPTY),
    'No step failed, so the work is larger than the budget: split the goal into smaller plans, or raise budget_ms or budget_tokens in selfwind.config.json.',
  );
});

test('budget order: spentBudget names time when both budgets are spent, token when only tokens are, and null under both', () => {
  assert.equal(spentBudget({ ...EMPTY, ms: 100, tokens: 10 }, LIMITS), 'time');
  assert.equal(spentBudget({ ...EMPTY, ms: 99, tokens: 10 }, LIMITS), 'token');
  assert.equal(spentBudget({ ...EMPTY, ms: 99, tokens: 9 }, LIMITS), null);
});

test('budget brief: the brief holds the plan, the park question and the notes each fenced as data and names the checkpoint', () => {
  const text = budgetBrief('PLAN TEXT', 'THE QUESTION', 't1:\nTHE NOTE', 'c7');
  assert.ok(text.startsWith('# Budget brief\n\n'));
  assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'));
  // fence() draws a random marker per block, so each expected block is built by fence() with the marker the brief used.
  const markers = [...text.matchAll(/BEGIN DATA (\w+)\n/g)].map((m) => m[1]);
  assert.equal(markers.length, 3);
  const expected = [
    '## Plan\n\n' + fence('PLAN TEXT', markers[0]),
    '## The park question\n\n' + fence('THE QUESTION', markers[1]),
    '## What failed\n\n' + fence('t1:\nTHE NOTE', markers[2]),
  ];
  let from = 0;
  for (const part of expected) {
    const i = text.indexOf(part, from);
    assert.ok(i >= 0, part);
    from = i + part.length;
  }
  assert.match(text, /parks at checkpoint c7/);
  assert.match(text, /re-plans checkpoint c7/);
});
