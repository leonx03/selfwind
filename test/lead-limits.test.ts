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

test('lead replaced: the plan rules of the lead skill say that a plan which changes a pinned line names its criterion and adds the Replaced line to the older plan', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const rules = lines.indexOf('## Plan rules');
  const next = lines.findIndex((line, i) => i > rules && line.startsWith('## '));
  assert.ok(rules >= 0 && next > rules, 'the section Plan rules is found');
  const rule = 'A plan that changes a line a criterion of an older plan pins names that criterion under Pinned lines in Read first. The task that changes the line owns the older plan file too and adds `- <criterion id>, replaced by <plan id>: <the new rule in one sentence>` to `## Replaced`, the last section of that file, so one commit holds both.';
  const at = lines.indexOf(rule);
  assert.equal(lines.filter((line) => line === rule).length, 1, 'the rule stands on a line of its own exactly once');
  const smallest = lines.findIndex((line) => line.startsWith('Plan the smallest change'));
  const replan = lines.findIndex((line) => line.startsWith('On a re-plan'));
  assert.ok(at > rules && at < next, 'the rule stands in Plan rules');
  assert.ok(at > smallest && at < replan, 'the rule stands after the smallest change and before the re-plan rule');
});

test('lead open point: the lead skill says that an open point of the goal is settled from the code and asked about only when the code does not answer it', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const line = '4. An open point that the goal names is yours to settle. Read the code first, and ask about it only when the code does not answer it and only the human can decide it. Never ask what the code answers.';
  assert.equal(lines.filter((l) => l === line).length, 1, 'the line stands in the file exactly once');
  const at = lines.indexOf(line);
  const start = lines.indexOf('## Start');
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  assert.ok(start >= 0 && at > start && (next < 0 || at < next), 'the line stands in the section Start');
  assert.ok(lines[at - 1]?.startsWith('3. Ask a question only when'), 'the line before it is the third step');
});
