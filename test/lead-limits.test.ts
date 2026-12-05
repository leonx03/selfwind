import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const skill = readFileSync(fileURLToPath(new URL('../skills/lead/SKILL.md', import.meta.url)), 'utf8');

test('lead limit: the lead skill names the limits of 2 checkpoints and 5 tasks', () => {
  assert.ok(skill.includes('at most 2 checkpoints'), 'missing "at most 2 checkpoints"');
  assert.ok(skill.includes('at most 5 tasks'), 'missing "at most 5 tasks"');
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

test('lead use: the lead skill says the use command runs the program the way a user does and never the test runner', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const checkpoint = '- Checkpoint: `id`, `title`, `delivers`, `use`, `status`, `commit`, `evidence`. Start it as `"open"`, `null`, `null` for status, commit and evidence. `delivers` says what works on its own once the checkpoint is done. `use` runs the program the way a user does, through its real entry point, in a temp folder with a home of its own; it never runs the test runner or a file under a test folder.';
  const checkRule = "- An open checkpoint's `use` neither equals nor starts with the `suite` command of `selfwind.config.json`, and names no path under a `test`, `tests` or `__tests__` folder. Only a checkpoint whose tasks own nothing but files under such a folder may use the `suite` command itself.";
  assert.equal(lines.filter((l) => l === checkpoint).length, 1, 'the Checkpoint line stands in the file exactly once');
  assert.equal(lines.filter((l) => l === checkRule).length, 1, 'the check rule stands in the file exactly once');
  const useLine = lines.findIndex((l) => l.startsWith('- `test` and `use` are non-empty lists'));
  assert.ok(useLine >= 0 && lines[useLine + 1] === checkRule, 'the check rule comes right after the line about test and use');
});

test('lead open point: the lead skill says that an open point of the goal is for the lead to settle', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const line = '4. An open point that the goal names is yours to settle.';
  assert.equal(lines.filter((l) => l === line).length, 1, 'the line stands in the file exactly once');
  const at = lines.indexOf(line);
  const start = lines.indexOf('## Start');
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  assert.ok(start >= 0 && at > start && (next < 0 || at < next), 'the line stands in the section Start');
  assert.ok(lines[at - 1]?.startsWith('3. Ask a question only when'), 'the line before it is the third step');
});

test('lead bug goal: the lead skill says that a bug goal is planned with a reproducing test in the first task, or asked about', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const heading = '## A bug goal';
  const intro = 'A goal that starts with `Bug: ` is a bug goal. Its plan is a bug plan: the title line starts with `# Bug: `, and the plan check holds it to the criterion `reproduce`.';
  const steps = [
    '1. The first task of the first checkpoint adds a test that fails on the current main because of the bug, and makes the smallest fix. Its criterion `reproduce` runs that test, which is a file the task owns, and its mutation undoes the fix in another file, so that the test is red again.',
    '2. When you cannot make the bug show in a test, ask one question about it instead of a plan, with your recommendation.',
  ];
  for (const line of [heading, intro, ...steps]) {
    assert.equal(lines.filter((l) => l === line).length, 1, `the line stands in the file exactly once: ${line}`);
  }
  const start = lines.indexOf('## Start');
  const at = lines.indexOf(heading);
  assert.ok(start >= 0 && at > start, 'the heading stands after ## Start');
  assert.equal(lines.findIndex((l, i) => i > start && l.startsWith('## ')), at, 'the heading is the first ## heading after ## Start');
  const reply = lines.indexOf('## Reply with questions');
  assert.equal(lines.findIndex((l, i) => i > at && l.startsWith('## ')), reply, 'the next ## heading after the heading is ## Reply with questions');
  const body = lines.slice(at + 1, reply);
  const i1 = body.indexOf(intro);
  const i2 = body.indexOf(steps[0]);
  const i3 = body.indexOf(steps[1]);
  assert.ok(i1 >= 0 && i1 < i2 && i2 < i3, 'the intro and the two steps stand in order between the headings');
  assert.equal(lines[reply - 1], '', 'the line before ## Reply with questions is empty');
  assert.equal(lines[reply - 2], steps[1], 'the line before that is the second numbered line');
});

test('lead design: the plan rules of the lead skill say that only a task that changes a screen names DESIGN.md and its artboard, in its own section, and owns the artboard', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const line = 'When the repo has a `DESIGN.md` at its root, a task that changes how a screen looks names `DESIGN.md` and the artboard that `DESIGN.md` lists for that screen in a line `Read first: ` at the top of its `### <task id>` section, and owns that artboard too, so the design and the code change in one commit. Only such a task names them: the plan\'s Read first reaches every brief, so `DESIGN.md` never stands there.';
  assert.equal(lines.filter((l) => l === line).length, 1, 'the line stands in the file exactly once');
  const at = lines.indexOf(line);
  const rules = lines.indexOf('## Plan rules');
  const next = lines.findIndex((l, i) => i > rules && l.startsWith('## '));
  assert.ok(rules >= 0 && at > rules && (next < 0 || at < next), 'the line stands in Plan rules');
  assert.equal(lines[at - 1], '', 'the line before it is empty');
  assert.ok(lines[at - 2]?.startsWith('A plan that changes a line a criterion of an older plan pins'), 'the line two before it is the replaced rule');
  assert.equal(lines[at + 1], '', 'the line after it is empty');
  assert.ok(lines[at + 2]?.startsWith('On a re-plan'), 'the line two after it is the re-plan rule');
});

test('board image lead skill: the section Images stands just before Plan rules with its two lines', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const images = lines.indexOf('## Images');
  const rules = lines.indexOf('## Plan rules');
  assert.ok(images >= 0 && rules === images + 4, 'the section Images stands just before Plan rules');
  assert.equal(lines[images + 1], '', 'an empty line follows the heading');
  assert.equal(lines[images + 2], 'A line `Image: <full path>` in the goal, a reply or an answer names a screenshot the owner pasted. Read that file with Read before you plan. A builder reads only its brief: copy the `Image: ` line of each image a task needs into that task\'s `### <task id>` section. Never copy an image into the repo.');
  assert.equal(lines[images + 3], '', 'an empty line comes before Plan rules');
});

test('lead rules: the lead skill names the field rules of a task, its record of rule and test, and that each rule names the one test that holds it', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const want = [
    "- Task: `id`, `checkpoint`, `title`, `owns`, `waits`, `why`, `rules`. `owns` is a list of files the task alone may change. `waits` is a list of task ids, empty when none. `rules` lists every rule of the task, each a record with exactly `rule`, one sentence, and `test`, the full name of the one test that fails when that rule is broken, in a test file the task owns. Give each task a `### <task id>` section with its signatures and the facts a builder needs, and no rule that `rules` does not list. A sentence a task writes into a documentation file is no rule.",
    "- Every checkpoint has a task; every task owns a file and has a criterion. Every task has a non-empty `rules`, each rule names a test, and no two rules of one task name the same test.",
    "- Each criterion names one test and one intent that the test would catch, and each rule names the one test that holds it.",
  ];
  for (const line of want) {
    assert.equal(lines.filter((l) => l === line).length, 1, `the line stands in the file exactly once: ${line}`);
  }
});

test('lead close: the lead skill says when and how to reply with a close', () => {
  const lines = skill.replace(/\r\n/g, '\n').split('\n');
  const heading = '## Reply with a close';
  const first = 'Selfwind files a goal that starts with "Bug: flaky test" from flaky runs in its ledger. When you cannot make such a bug show in a test because a commit on main already fixed it, reply with a close instead of a question, also when your one round of questions is used. The reply is one object and nothing else. It names the commit that brought the fix to main: the merge commit of the ship when a plan shipped the fix.';
  const example = '{"close": "0123abc"}';
  const second = 'Selfwind closes the goal only when that commit is on main, changed the file of the test or a file that it imports by a relative path, and no flaky run of the test in the ledger is newer than it. When it refuses the close, the reason comes back to you: then ask your one question, or reply with the plan when the round is used.';
  for (const line of [heading, first, example, second]) {
    assert.equal(lines.filter((l) => l === line).length, 1, `the line stands in the file exactly once: ${line}`);
  }
  const at = lines.indexOf(heading);
  const questions = lines.indexOf('## Reply with questions');
  const plan = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  assert.ok(questions >= 0 && questions < at, 'the heading stands after ## Reply with questions');
  assert.equal(lines[plan], '## Reply with the plan', 'the next section is ## Reply with the plan');
  const i1 = lines.indexOf(first);
  const i2 = lines.indexOf(example);
  const i3 = lines.indexOf(second);
  assert.ok(at < i1 && i1 < i2 && i2 < i3 && i3 < plan, 'the two paragraphs and the example stand in order between the headings');
});
