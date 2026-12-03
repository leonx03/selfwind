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
  assert.equal(lines.filter((l) => l.startsWith('.plan {')).length, 1);
});
