import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageHtml } from '../src/board.ts';

test('board plan body spacing', () => {
  const page = pageHtml('tok');
  const lines = page.split('\n');

  const rule = '#plan-body { display: flex; flex-direction: column; gap: 12px; }';
  assert.equal(lines.filter((l) => l === rule).length, 1, rule);
  assert.equal(lines.filter((l) => l.startsWith('#plan-body')).length, 1);
  assert.ok(page.includes('<div id="plan-body">'));
  const plan = '.plan { flex: 999 1 520px; order: 1; min-width: 0; background: var(--card); border: 3px solid var(--text); border-radius: 12px; padding: 18px; box-shadow: 6px 6px 0 #0E0C24; display: flex; flex-direction: column; gap: 12px; max-height: 80vh; overflow-y: auto; overflow-wrap: anywhere; }';
  assert.equal(lines.filter((l) => l === plan).length, 1, plan);
});
