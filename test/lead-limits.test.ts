import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const skill = readFileSync(fileURLToPath(new URL('../skills/lead/SKILL.md', import.meta.url)), 'utf8');

test('lead limit: the lead skill names the limits of 2 checkpoints and 5 tasks', () => {
  assert.ok(skill.includes('at most 2 checkpoints'), 'missing "at most 2 checkpoints"');
  assert.ok(skill.includes('at most 5 tasks'), 'missing "at most 5 tasks"');
});
