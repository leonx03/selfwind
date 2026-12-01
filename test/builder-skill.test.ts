import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The whole skill, line by line.
const SKILL = [
  '---',
  'name: builder',
  'description: Builds one task of a plan in its own scratch directory and pins each acceptance criterion with one one-line change that must make its test fail. Use when a session is given a task brief to build. Changes only the files the task owns.',
  '---',
  '# Builder',
  '',
  'You build one task. The brief is your whole instruction: its Goal, Read first, the section of the plan that applies, and its records. Read source only where the brief points.',
  '',
  '## Rules',
  '',
  '- Touch only the files the task owns. Anything else is dropped when the work is promoted.',
  '- No commit, no push, nothing outside the working directory, no secret-shaped text (keys, tokens, passwords, private addresses).',
  "- Make each criterion's test pass. The test's name contains the pattern of the criterion's `test` command. Run that command and read its result.",
  '- Never weaken a test: no skip, no loosened or deleted assertion, no special case for the test in the code.',
  "- Every rule in the task's section gets a test, and that test's name carries the pattern of its criterion.",
  '',
  '## Pins',
  '',
  'For each criterion, choose the one-line change in `mutation.file` that matches `mutation.intent`:',
  '',
  '- `find` occurs exactly once in that file. `find` and `replace` are each on one line, not empty, and differ.',
  '- The change alters behaviour and does not break the syntax.',
  '- Do not try a pin by hand. Write all your pins to `.selfwind/pins.json`, as the list of your reply, and run the command under `## Pins command` once. For each pin it runs the test, applies the change, sees the test fail and puts the file back, and it prints one line per pin.',
  '- Fix what a `FAIL` line names and run the command again, until every line says `PASS`.',
  '',
  '## Reply',
  '',
  'Reply with the pins and nothing else: one record per criterion, as one `json` block.',
  '',
  '```json',
  '[{"id": "add-sum", "find": "return a + b;", "replace": "return a - b;"}]',
  '```',
  '',
  'Each record has exactly the fields `id`, `find` and `replace`. Each value is a non-empty string on one line.',
];

test('builder skill: the file is this text, line for line', () => {
  const text = readFileSync(new URL('../skills/builder/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(text, SKILL.join('\n') + '\n');
});
