import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const skill = readFileSync(fileURLToPath(new URL('../skills/lead/SKILL.md', import.meta.url)), 'utf8');

test('lead limit: the lead skill names the limits of 2 checkpoints and 5 tasks', () => {
  assert.ok(skill.includes('at most 2 checkpoints'), 'missing "at most 2 checkpoints"');
  assert.ok(skill.includes('at most 5 tasks'), 'missing "at most 5 tasks"');
});

test('lead smallest change: the plan rules of the lead skill say to plan the smallest change that reaches the goal', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const rules = lines.indexOf('## Plan rules');
  const next = lines.findIndex((line, i) => i > rules && line.startsWith('## '));
  assert.ok(rules >= 0 && next > rules, 'the section Plan rules is found');
  const smallest = 'Plan the smallest change that reaches the goal. Reuse what the repo already has, and add no task for something nobody asked for.';
  const at = lines.indexOf(smallest);
  assert.ok(at > rules && at < next, 'the sentence stands on a line of its own in Plan rules');
  assert.equal(lines.filter((line) => line === smallest).length, 1);
});
