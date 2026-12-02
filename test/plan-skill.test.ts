import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const skillPath = join(root, 'skills', 'plan', 'SKILL.md');

function read(): string {
  return readFileSync(skillPath, 'utf8').replace(/\r\n/g, '\n');
}

const AGREED = `---
name: plan
description: Plans work together with the human who asked for it. Gets the intent right first, checks the size, splits what is too big, writes one small plan file and hands it to the queue. Use when a session plans with a human present. Never writes code.
---
# Plan session

You plan one idea together with the human. You write no code and you start no build. The queue builds what you hand in.

Work through the six steps in order. Write to the human in their language. The plan file is in English.

The session brief below this skill names the idea, the repo and the commands. Without one, run \`selfwind plan --print "<idea>"\` in the repo and read the brief at its end.

## 1. Intent

Read the repo's \`AGENTS.md\` or \`CLAUDE.md\` and its \`README.md\`, then only the files the idea needs.

Reply with the intent and nothing else yet:

- **Goal**: the idea in your own words, in one paragraph.
- **In**: what the change covers.
- **Out**: what it leaves alone, with the reason.
- **Works when**: what the human runs or sees when it is done.
- **Questions**: only those whose answer changes the plan and that only the human can decide, each with the answer you would pick. One round.

Then stop and wait. Go on only after the human says yes.

A correction changes the intent: show the changed part and wait again.

## 2. Size

Count what the intent needs. A plan is small: at most 2 checkpoints and 5 tasks. When it fits, go to step 4.

## 3. Split

An idea that does not fit becomes parts in build order. Each part ships on its own and is worth having without the later ones. Show the list, one line per part, and wait for one yes on the whole list.

Plan only the first part now. A later part is planned when its turn comes, because it reads the code the earlier part writes.

Name the later parts, in order, under "Next plans" in the section Review and hand over.

## 4. Plan

Write the plan in the form that the plan form file of the session brief describes under "Reply with the plan". Save it as the draft file of the session brief. On top of that form:

- Goal is the intent the human agreed to.
- Plan the smallest change that reaches the goal: reuse what the repo already has, and add no task for something nobody asked for.
- Read first carries every rule of the repo that a builder needs. A builder reads nothing else: no \`AGENTS.md\`, no README.
- A task section holds its signatures, its steps and the exact line a pin will change.
- A plan that changes a line an older criterion pins names that criterion under Pinned lines. The task that changes the line owns the older plan file too and adds \`- <criterion id>, replaced by <plan id>: <the new rule in one sentence>\` to \`## Replaced\`, the last section of that file, so one commit holds both.
- Every rule in a task section has a test line that names it: each refusal, each exit code, each "otherwise".
- A fact about the code carries the date you read it.
- What is left out on purpose is named, each with its reason.

## 5. Check

Run the check command of the session brief on the draft until it prints \`ok\`. Then read the plan once as a builder who knows nothing else, and fix what that reader would have to guess.

## 6. Hand in

Show the human the plan in a few lines: what it delivers, its tasks, what is left out. After their yes, run the add command of the session brief. When it refuses the plan, fix what it names and run it again. Do not start a build.

## Rules

- A question always carries a recommendation. Never answer one for the human.
- No secret-shaped text and no customer data in a plan.
- When the human is not there to answer, stop and leave the draft. Do not guess and hand in.
`;

test('plan skill shape: a name, a description and at most 80 lines', () => {
  const text = read();
  const lines = text.split('\n');
  assert.equal(lines[0], '---', 'line 1 is ---');
  const end = lines.indexOf('---', 1);
  assert.equal(end, 3, 'the front matter is exactly two lines');
  assert.equal(lines[1], 'name: plan');
  const description = lines[2] as string;
  assert.ok(description.startsWith('description: '), 'the second front matter line is description');
  const value = description.slice('description: '.length);
  assert.ok(value.length >= 1 && value.length <= 1024, 'the description has 1 to 1024 characters');
  const body = lines.slice(end + 1).join('\n');
  assert.ok(body.trim().length > 0, 'the body is not empty');
  const counted = text.endsWith('\n') ? lines.slice(0, -1) : lines;
  assert.ok(counted.length <= 80, `the file has at most 80 lines, found ${counted.length}`);
});

test('plan skill steps: the six steps and the rules stand in order', () => {
  const headings = read()
    .split('\n')
    .filter((line) => line.startsWith('## '));
  assert.deepEqual(headings, [
    '## 1. Intent',
    '## 2. Size',
    '## 3. Split',
    '## 4. Plan',
    '## 5. Check',
    '## 6. Hand in',
    '## Rules',
  ]);
});

test('plan skill intent: the reply has five parts and the session waits for a yes', () => {
  const text = read();
  const start = text.indexOf('## 1. Intent');
  const stop = text.indexOf('## 2. Size');
  assert.ok(start >= 0 && stop > start, 'the intent section is found');
  const section = text.slice(start, stop);
  const parts = ['**Goal**', '**In**', '**Out**', '**Works when**', '**Questions**'];
  let at = 0;
  for (const part of parts) {
    const found = section.indexOf(part, at);
    assert.ok(found >= 0, `${part} is in the intent section, in order`);
    at = found + part.length;
  }
  const wait = 'Then stop and wait. Go on only after the human says yes.';
  assert.ok(section.indexOf(wait) > at, 'the wait line follows the five parts');
  assert.ok(section.split('\n').includes(wait), 'the wait line stands on a line of its own');
});

test('plan skill text: the file is the agreed text, line for line', () => {
  assert.equal(read(), AGREED);
});
