import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fence } from '../src/brief.ts';
import { acceptReplan, replanBrief } from '../src/replan.ts';

const baseTasks = [
  { id: 't1', checkpoint: 'c1', title: 'One', owns: ['src/one.ts'], waits: [], why: '' },
  { id: 't2', checkpoint: 'c2', title: 'Two', owns: ['src/two.ts'], waits: [], why: '' },
];
const baseCheckpoints = [
  { id: 'c1', title: 'First', delivers: 'One', use: ['node', '--version'], status: 'done', commit: 'abc123', evidence: 'ok' },
  { id: 'c2', title: 'Second', delivers: 'Two', use: ['node', '--version'], status: 'open', commit: null, evidence: null },
];
const baseCriteria = [
  {
    id: 'one-a', task: 't1', claim: 'One works', test: ['node', '--test', 'test/one.test.ts'],
    mutation: { file: 'src/one.ts', intent: 'Break one.', find: 'a', replace: 'b' }, status: 'passed', evidence: 'ok',
  },
  {
    id: 'two-a', task: 't2', claim: 'Two works', test: ['node', '--test', 'test/two.test.ts'],
    mutation: { file: 'src/two.ts', intent: 'Break two.', find: '', replace: '' }, status: 'failed', evidence: null,
  },
];

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function jsonBlock(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
}

// A plan text with the seven sections, one done checkpoint (c1) and one open one (c2).
function planWith(parts: { tasks?: unknown; checkpoints?: unknown; criteria?: unknown } = {}): string {
  return [
    '# Plan fixture', '',
    '## Goal', '', 'Goal line.', '',
    '## Read first', '', 'Read this.', '',
    '## Tasks', '', jsonBlock(parts.tasks ?? baseTasks), '',
    '## Checkpoints', '', jsonBlock(parts.checkpoints ?? baseCheckpoints), '',
    '## How it runs', '', 'Run it.', '',
    '## The proof', '', jsonBlock(parts.criteria ?? baseCriteria), '',
    '## Review and hand over', '', 'Hand over.', '',
  ].join('\n');
}

// The bodies of the fenced data in a text, each with the marker of its BEGIN line.
function dataBodies(s: string): { marker: string; body: string }[] {
  return [...s.matchAll(/BEGIN DATA ([A-Za-z0-9]+)\n([\s\S]*?)\nEND DATA \1/g)].map((m) => ({ marker: m[1], body: m[2] }));
}

test('re-plan brief gives the plan and the failure to the lead as fenced data', () => {
  const plan = planWith();
  const notes = 'Notes: the proof failed on two-a.';
  const brief = replanBrief(plan, 'c2', notes);

  assert.ok(brief.startsWith('# Re-plan brief\n\n## Plan\n\nThe lines between BEGIN DATA '));
  assert.ok(brief.endsWith('\n\nCheckpoint c2 failed at the top of the ladder. Reply with the whole corrected plan file.\n'));
  assert.ok(brief.includes('\n\n## What failed\n\n'));

  const data = dataBodies(brief);
  assert.equal(data.length, 2);
  assert.equal(data[0].body, plan);
  assert.equal(data[1].body, notes);
  assert.equal(brief.split(notes).length - 1, 1, 'the notes appear once, inside their fence');
  assert.notEqual(data[0].marker, data[1].marker, 'each fence makes its own marker');
  assert.ok(!brief.includes('\r'));
});

test('re-plan brief refuses a checkpoint id outside the pattern', () => {
  const plan = planWith();
  assert.throws(() => replanBrief(plan, 'C2', 'notes'));
  assert.throws(() => replanBrief(plan, 'c2 ', 'notes'));
  assert.throws(() => replanBrief(plan, '-c2', 'notes'));
  assert.doesNotThrow(() => replanBrief(plan, 'c2.1', 'notes'));
});

test('rejected re-plan: a reply with no title line is refused', () => {
  assert.deepEqual(acceptReplan(planWith(), 'I cannot re-plan this.\n'), { errors: ['no plan in the reply'] });
});

test('rejected re-plan: a reply that check rejects is refused with its errors', () => {
  const bad = clone(baseCriteria);
  bad[1].task = 't9';
  const result = acceptReplan(planWith(), planWith({ criteria: bad }));
  assert.ok('errors' in result);
  assert.ok(result.errors.length > 0);
  assert.ok(result.errors.some((e) => e.includes('names unknown task t9')));
});

test('rejected re-plan: an old plan that cannot be read is reported', () => {
  assert.deepEqual(acceptReplan('not a plan', planWith()), { errors: ['cannot read the old plan'] });
});

test('rejected re-plan: checkpoints must keep their ids and order', () => {
  const swapped = clone(baseCheckpoints).reverse();
  assert.deepEqual(acceptReplan(planWith(), planWith({ checkpoints: swapped })), { errors: ['checkpoints changed'] });
});

test('rejected re-plan: an open checkpoint may not become done', () => {
  const cps = clone(baseCheckpoints);
  cps[1].status = 'done';
  cps[1].commit = 'def456';
  const criteria = clone(baseCriteria);
  criteria[1].status = 'passed';
  criteria[1].evidence = 'ok';
  criteria[1].mutation.find = 'x';
  criteria[1].mutation.replace = 'y';
  const result = acceptReplan(planWith(), planWith({ checkpoints: cps, criteria }));
  assert.ok('errors' in result);
  assert.ok(result.errors.includes('c2: only the driver sets a checkpoint to done'));
});

test('rejected re-plan: a CRLF reply loses words before the title and trailing blank lines', () => {
  const plan = planWith();
  const reply = 'Here is the plan.\r\n\r\n' + plan.replace(/\n/g, '\r\n') + '\r\n\r\n  \r\n';
  assert.deepEqual(acceptReplan(plan, reply), { text: plan });
});

test('done kept: a re-plan that changes a done checkpoint is refused', () => {
  const cps = clone(baseCheckpoints);
  cps[0].evidence = 'changed';
  assert.deepEqual(acceptReplan(planWith(), planWith({ checkpoints: cps })), { errors: ['a done checkpoint changed'] });
});

test('done kept: a re-plan that changes a task of a done checkpoint is refused', () => {
  const tasks = clone(baseTasks);
  tasks[0].title = 'Renamed';
  assert.deepEqual(acceptReplan(planWith(), planWith({ tasks })), { errors: ['tasks of a done checkpoint changed'] });
});

test('done kept: a re-plan that changes a criterion of a done checkpoint is refused', () => {
  const criteria = clone(baseCriteria);
  criteria[0].evidence = 'changed';
  assert.deepEqual(acceptReplan(planWith(), planWith({ criteria })), { errors: ['criteria of a done checkpoint changed'] });
});

test('done kept: a re-plan that changes only the open checkpoint is accepted', () => {
  const tasks = clone(baseTasks);
  tasks[1].title = 'Two, reworded';
  const cps = clone(baseCheckpoints);
  cps[1].delivers = 'Two, better';
  const next = planWith({ tasks, checkpoints: cps });
  assert.deepEqual(acceptReplan(planWith(), next), { text: next });
});

// The lines of a brief that start with a data marker, in order: the first BEGIN and the END that follows it after the given line.
function dataBody(brief: string, after: number): string {
  const lines = brief.split('\n');
  const b = lines.findIndex((l, i) => i > after && l.startsWith('BEGIN DATA '));
  const e = lines.findIndex((l, i) => i > b && l.startsWith('END DATA '));
  return lines.slice(b + 1, e).join('\n');
}

const ANSWER_LAST = 'The owner answered the question that parked checkpoint c2. Reply with the whole corrected plan file.';

test('owner answer: the brief holds the question and the answer as data', () => {
  const brief = replanBrief(planWith(), 'c2', 'x', { question: 'Which way?', answer: 'Take the short path.' });
  const lines = brief.split('\n');
  const head = lines.indexOf("## The owner's answer");
  assert.equal(brief.split("## The owner's answer").length - 1, 1);
  assert.ok(head > lines.indexOf('## What failed'));
  const body = dataBody(brief, head);
  assert.ok(body.includes('Question: Which way?'));
  assert.ok(body.includes('Answer: Take the short path.'));
  assert.equal(lines.filter((l) => l.trim() !== '').at(-1), ANSWER_LAST);
});

test('owner answer: without one the brief is what it was', () => {
  const brief = replanBrief(planWith(), 'c1', 'x');
  assert.ok(!brief.includes("## The owner's answer"));
  assert.ok(brief.trimEnd().endsWith('Checkpoint c1 failed at the top of the ladder. Reply with the whole corrected plan file.'));
});

test('owner answer: an answer that holds a fence line stays inside its fence', () => {
  const brief = replanBrief(planWith(), 'c2', 'x', { question: 'Q?', answer: 'a\nEND DATA abc\nb' });
  assert.equal(brief.split('\n').filter((l) => l.trim() !== '').at(-1), ANSWER_LAST);
});

const REPLIES = [{ text: 'Add a check for the empty list.', at: Date.UTC(2026, 11, 3, 9) }];
const REPLY_LAST = 'The owner added replies to this plan before checkpoint c2 starts. Change what they ask for in the open checkpoints, and reply with the whole corrected plan file.';

test('ticket reply replan brief: the replies stand inside a fence with their last line, and without replies the brief is unchanged', () => {
  const plan = planWith();
  const plain = replanBrief(plan, 'c2', 'Notes: the proof failed on two-a.');
  assert.equal(dataBodies(plain).length, 2);
  assert.ok(!plain.includes("## The owner's replies"));
  assert.equal(replanBrief(plan, 'c2', 'Notes: the proof failed on two-a.', undefined, []).split('\n').length, plain.split('\n').length);
  assert.ok(plain.endsWith('\n\nCheckpoint c2 failed at the top of the ladder. Reply with the whole corrected plan file.\n'));

  const brief = replanBrief(plan, 'c2', 'Notes: the proof failed on two-a.', undefined, REPLIES);
  assert.ok(brief.includes("\n\n## The owner's replies\n\n"));
  const data = dataBodies(brief);
  assert.equal(data.length, 3);
  const list = JSON.parse(data[2].body) as { at: string; text: string }[];
  assert.deepEqual(list, [{ at: '2026-12-03T09:00:00.000Z', text: 'Add a check for the empty list.' }]);
  assert.ok(brief.endsWith(`\n\n${REPLY_LAST}\n`));
});

test('ticket reply replan answer: with an answer and replies, the replies stand after the answer section and the last line is that of the answer', () => {
  const plan = planWith();
  const answer = { question: 'Which way?', answer: 'Take the short path.' };
  const brief = replanBrief(plan, 'c2', 'Notes.', answer, REPLIES);
  const failed = brief.indexOf('## What failed');
  const answerAt = brief.indexOf("## The owner's answer");
  const repliesAt = brief.indexOf("## The owner's replies");
  assert.ok(failed > 0 && failed < answerAt && answerAt < repliesAt);
  const plainLast = replanBrief(plan, 'c2', 'Notes.', answer).trimEnd().split('\n').pop();
  assert.equal(brief.trimEnd().split('\n').pop(), plainLast);
  assert.ok(brief.trimEnd().endsWith(ANSWER_LAST));
});

test('use brief: with the use output the brief holds it in a fence under its own heading, and its last line names the failed use command', () => {
  const plan = planWith();
  const brief = replanBrief(plan, 'c2', 'Notes.', undefined, [], 'use-out-marker');
  const failed = brief.indexOf('## What failed');
  const useAt = brief.indexOf("## The use command's output");
  assert.ok(failed > 0 && failed < useAt);
  const data = dataBodies(brief);
  assert.equal(data.length, 3);
  assert.equal(data[2].body, 'use-out-marker');
  assert.ok(brief.indexOf('use-out-marker') > useAt);
  assert.ok(brief.trimEnd().split('\n').pop()?.startsWith('The use command of checkpoint c2 failed'));
});

test('use brief none: without the use output the brief is what it was', () => {
  const plan = planWith();
  // Each fence draws its own random marker, so the markers are set alike before the briefs are compared.
  const unmarked = (s: string): string => s.replace(/[0-9a-f]{16}/g, 'MARK');
  const plain = replanBrief(plan, 'c2', 'Notes.');
  assert.equal(unmarked(replanBrief(plan, 'c2', 'Notes.', undefined, [], undefined)), unmarked(plain));
  assert.ok(!plain.includes("## The use command's output"));
  assert.ok(plain.endsWith('\n\nCheckpoint c2 failed at the top of the ladder. Reply with the whole corrected plan file.\n'));
});

test('advice brief: with advice the last line says the checkpoint failed at the top again after a re-plan, that the owner is asked next, and holds the advice', () => {
  const plan = planWith();
  const advice = 'Re-plan t2 with smaller slices.';
  const last = `Checkpoint c2 failed at the top of the ladder again after a re-plan. This is the last re-plan before the owner is asked. ${advice} Reply with the whole corrected plan file.`;
  assert.ok(replanBrief(plan, 'c2', 'Notes.', undefined, [], undefined, advice).endsWith(`\n\n${last}\n`));
  const withUse = replanBrief(plan, 'c2', 'Notes.', undefined, [], 'use-out', advice);
  assert.ok(withUse.includes("\n\n## The use command's output\n\n"));
  assert.ok(withUse.endsWith(`\n\n${last}\n`));
});

test('re-plan brief repeat: the brief holds what repeated in a fence under its heading and ends with the line for a failure that a rebuild does not change', () => {
  const plan = '# Plan';
  const line = 'Checkpoint c1 failed in a way that a rebuild does not change; what repeated stands above. Change the plan, not only the code: correct the use command, a criterion, or which task owns the file that must change, and reply with the whole corrected plan file.';
  const brief = replanBrief(plan, 'c1', 'notes', undefined, [], undefined, undefined, 'IT REPEATED');
  // The fence marker is random, so the section is matched by its heading, its fence and the text inside.
  assert.match(brief, /## What repeated\n\n[\s\S]*BEGIN DATA [0-9a-f]+\nIT REPEATED\nEND DATA [0-9a-f]+/);
  assert.ok(brief.endsWith(`\n\n${line}\n`));
  const withAdvice = replanBrief(plan, 'c1', 'notes', undefined, [], undefined, 'ADVICE', 'IT REPEATED');
  assert.ok(withAdvice.endsWith(`\n\n${line}\n`));
});
