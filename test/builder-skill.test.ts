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
  '- A line `Image: <full path>` in your brief names a screenshot of the owner: read that file with Read, and never copy it into your working directory.',
  "- Make each criterion's test pass. The test's name contains the pattern of the criterion's `test` command. Run that command and read its result.",
  '- Never weaken a test: no skip, no loosened or deleted assertion, no special case for the test in the code.',
  "- Write one test for each record in the task's `rules`. Its name is exactly the record's `test`, written once as one string literal in a test file the task owns, and it fails when that rule is broken. Before the review Selfwind runs each one by that name, and a missing or failing one sends the task back.",
  '',
  '## The least new code',
  '',
  '- Reuse what the repo already has before you write something new. Look for the helper first.',
  '- Build what the task names and nothing else: no option, no layer and no abstraction that nobody asked for.',
  '- Fix a cause once, where it starts, and look at every caller of what you change.',
  '- Finish every part the task names.',
  '- Never cut validation, a security check or the handling that prevents data loss to save code.',
  '- A plan that gives its code in full comes first: where the brief says to copy lines as they stand, copy them.',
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
  'Reply with one record and nothing else, as one `json` block.',
  '',
  '```json',
  '{"pins": [{"id": "add-sum", "find": "return a + b;", "replace": "return a - b;"}], "skipped": []}',
  '```',
  '',
  '`pins` holds one record per criterion: it is the list you write to `.selfwind/pins.json`. Each record has exactly the fields `id`, `find` and `replace`, and each value is a non-empty string on one line.',
  '',
  '`skipped` holds one line for each thing you left out or did not check, and is empty when there is none. Say it there; do not hide it.',
  '',
  '`actions` is a third field, and you add it only when your task needs a step that only a human can do (create an account, log in, a first publish by hand, a setting on a web page) and the brief does not name it. Never do such a step yourself and never ask for a key. Each record names the action, says why only a human can do it and gives its steps:',
  '',
  '```json',
  '{"pins": [], "skipped": [], "actions": [{"id": "first-publish", "what": "Publish the package to npm for the first time.", "why": "Only the owner of the npm account can log in to it.", "steps": [{"kind": "run", "command": ["npm", "login"], "login": true}, {"kind": "run", "command": ["npm", "publish"], "destructive": true}, {"kind": "run", "command": ["npm", "logout"], "logout": true}]}]}',
  '```',
  '',
  'A step is `run` (`command`, a list), `open` (`url`, and a list `fill` of `field` and `value`) or `ask` (`name` and `prompt`; later steps use the value as `{name}`). Selfwind asks the human one question about each action, and the human starts it.',
  '',
  "A step runs in the human's own shell, where an agent's credentials can be set too. A step that reads a secret from a password manager uses the human's own login: it clears the agent's variable for that one command (for 1Password `OP_SERVICE_ACCOUNT_TOKEN`) and names the human's account. A `run` step is no shell, so a pipe or a variable needs a shell named in the command (`powershell -NoProfile -Command` on Windows, `bash -c` elsewhere). A secret already in a password manager goes from there straight into the command that needs it through that pipe, never through `ask`, an argument or a file, and the step stops before it writes anything when it read nothing; `ask` is for what no manager holds, such as a one-time code.",
];

test('builder skill: the file is this text, line for line', () => {
  const text = readFileSync(new URL('../skills/builder/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(text, SKILL.join('\n') + '\n');
});

test('board image builder skill: the rules of the builder skill say to read an Image line and never copy the file', () => {
  const lines = readFileSync(new URL('../skills/builder/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const rules = lines.indexOf('## Rules');
  const next = lines.indexOf('## The least new code');
  const at = lines.findIndex((l) => l.startsWith('- A line `Image: <full path>` in your brief'));
  assert.ok(rules >= 0 && next > rules, 'the section Rules is found');
  assert.ok(at > rules && at < next, 'the Image rule stands in Rules');
  assert.ok(lines[at].includes('read that file with Read'), 'the rule says to read the file with Read');
  assert.ok(lines[at].includes('never copy it into your working directory'), 'the rule says never to copy it');
});
