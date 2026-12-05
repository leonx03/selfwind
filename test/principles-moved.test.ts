import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The rules on how to work moved to principles/. No role skill may hold them.
const ROLES = ['lead', 'builder', 'reviewer', 'plan-reviewer', 'plan'];
const MOVED = [
  'Never weaken a test',
  'The least new code',
  'Reuse what the repo already has',
  'Build what the task names and nothing else',
  'Fix a cause once',
  'Finish every part the task names',
  'Never cut validation',
  'gives its code in full',
  'Find the cause first',
  'Never ask what the code answers',
  'Read the code first',
  'Plan the smallest change',
  'password manager',
  "the human's own shell",
];

test('principles moved: no role skill holds a rule that moved to a principle', () => {
  for (const role of ROLES) {
    const text = readFileSync(new URL(`../skills/${role}/SKILL.md`, import.meta.url), 'utf8');
    for (const phrase of MOVED) {
      assert.ok(!text.includes(phrase), `skills/${role}/SKILL.md still holds "${phrase}"`);
    }
  }
});
