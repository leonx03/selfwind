import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addQuestions, answerQuestion, approvals, checkNewPlan, goalFile, loadQuestions, markUsed, openQuestions,
  parkAnswers, parkedPlans, questionsFile, readQuestions, readReply, writeQuestions,
  bugGoalErrors, isBugGoal, isBugPlan, CLOSE_ERROR,
} from '../src/align.ts';
import type { Question } from '../src/align.ts';
import type { Stop } from '../src/stop.ts';
import { loadPlan } from '../src/plan.ts';

function fresh(): string {
  return mkdtempSync(join(tmpdir(), 'align-'));
}

function withDir(fn: (root: string) => void): void {
  const root = fresh();
  try {
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const SECTION_TEXT: Record<string, string> = {
  Goal: 'A goal.',
  'Read first': 'Read the charter.',
  'How it runs': 'It runs.',
  'The proof': '',
  'Review and hand over': 'Review.',
};

function planText(tasks: unknown[], cps: unknown[], crits: unknown[]): string {
  const lines: string[] = ['# Test plan', ''];
  const sections = ['Goal', 'Read first', 'Tasks', 'Checkpoints', 'How it runs', 'The proof', 'Review and hand over'];
  for (const s of sections) {
    lines.push(`## ${s}`, '');
    if (s === 'Tasks') lines.push('```json', JSON.stringify(tasks, null, 2), '```', '');
    else if (s === 'Checkpoints') lines.push('```json', JSON.stringify(cps, null, 2), '```', '');
    else if (s === 'The proof') lines.push('```json', JSON.stringify(crits, null, 2), '```', '');
    else lines.push(SECTION_TEXT[s], '');
  }
  return lines.join('\n');
}

const TASK = { id: 't1', checkpoint: 'c1', title: 'Task', owns: ['src/a.ts'], waits: [], why: '', rules: [{ rule: 'The module of t1 returns one.', test: 't1 returns one' }] };
const CP = { id: 'c1', title: 'Checkpoint', delivers: 'Something', use: ['node', 'x.ts'], status: 'open', commit: null, evidence: null };
const CRIT = { id: 'c1-a', task: 't1', claim: 'Claim.', test: ['node', '--test'], mutation: { file: 'src/a.ts', intent: 'Break it.', find: 'a', replace: 'b' }, status: 'failed', evidence: null };

function good(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return { id: 'q1', question: 'Which way?', recommendation: 'Left.', ...over };
}

function asQ(over: Partial<Question> = {}): Question {
  return { id: 'q1', question: 'Q?', recommendation: 'R.', answer: null, asked_at: 1, answered_at: null, ...over };
}

// recommendation

test('recommendation: a list with one good question is questions with its three fields', () => {
  const r = readReply(JSON.stringify([good()]), false);
  assert.deepEqual(r, { kind: 'questions', questions: [{ id: 'q1', question: 'Which way?', recommendation: 'Left.' }] });
});

test('recommendation: a question without a recommendation is refused', () => {
  const missing = { id: 'q1', question: 'Which way?' };
  const r = readReply(JSON.stringify([missing]), false);
  assert.equal(r.kind, 'refused');
  assert.ok((r as { errors: string[] }).errors.includes('q1: a question needs a recommendation'));
});

test('recommendation: an empty, a blank and a numeric recommendation are refused', () => {
  for (const rec of ['', '   ', 5]) {
    const r = readReply(JSON.stringify([good({ recommendation: rec })]), false);
    assert.equal(r.kind, 'refused', `recommendation ${JSON.stringify(rec)}`);
    assert.ok((r as { errors: string[] }).errors.includes('q1: a question needs a recommendation'));
  }
});

test('recommendation: a list of two in which only the second lacks one is refused whole', () => {
  const r = readReply(JSON.stringify([good(), good({ id: 'q2', recommendation: '' })]), false);
  assert.equal(r.kind, 'refused');
  assert.deepEqual((r as { errors: string[] }).errors, ['q2: a question needs a recommendation']);
});

// one round

test('one round: the same good list is questions when not answered', () => {
  const r = readReply(JSON.stringify([good()]), false);
  assert.equal(r.kind, 'questions');
});

test('one round: the same list is refused with the one error when answered', () => {
  const r = readReply(JSON.stringify([good()]), true);
  assert.deepEqual(r, { kind: 'refused', errors: ['the one round of questions is used: reply with the plan'] });
});

test('one round: a plan reply is a plan when answered', () => {
  const r = readReply('# Plan\nbody', true);
  assert.equal(r.kind, 'plan');
});

// new plan

test('new plan: a plan with an open checkpoint and a failed criterion has no reasons', () => {
  assert.deepEqual(checkNewPlan(planText([TASK], [CP], [CRIT])), []);
});

test('new plan: a done checkpoint with a commit, evidence and a passed criterion is named', () => {
  const cp = { ...CP, status: 'done', commit: 'abc123', evidence: 'ran' };
  const crit = { ...CRIT, status: 'passed', evidence: 'ran' };
  const text = planText([TASK], [cp], [crit]);
  assert.equal(loadPlan(text).plan !== null, true);
  assert.deepEqual(loadPlan(text).errors, []);
  const errors = checkNewPlan(text);
  assert.ok(errors.some((e) => e.startsWith('c1: a new plan starts with open checkpoints')), errors.join('|'));
});

test('new plan: an open checkpoint with a commit is named', () => {
  const errors = checkNewPlan(planText([TASK], [{ ...CP, commit: 'abc' }], [CRIT]));
  assert.ok(errors.some((e) => e.startsWith('c1: a new plan starts with open checkpoints')), errors.join('|'));
});

test('new plan: a criterion with an evidence is named', () => {
  const errors = checkNewPlan(planText([TASK], [CP], [{ ...CRIT, evidence: 'ran' }]));
  assert.ok(errors.some((e) => e.startsWith('c1-a: a new plan starts with failed criteria')), errors.join('|'));
});

test('new plan: a passed criterion without a checkpoint change is named', () => {
  const errors = checkNewPlan(planText([TASK], [CP], [{ ...CRIT, status: 'passed' }]));
  assert.ok(errors.some((e) => e.startsWith('c1-a: a new plan starts with failed criteria')), errors.join('|'));
});

test('new plan: text that is no plan gives the errors of loadPlan', () => {
  assert.deepEqual(checkNewPlan('hello'), loadPlan('hello').errors);
  assert.ok(checkNewPlan('hello').length > 0);
});

test('new plan: a plan with a rule error gives that error', () => {
  const errors = checkNewPlan(planText([TASK], [CP], [{ ...CRIT, task: 'nope' }]));
  assert.ok(errors.includes('c1-a: names unknown task nope'), errors.join('|'));
});

// plan limit: at most 2 checkpoints and 5 tasks, one file and one criterion per task

function sizedPlan(nTasks: number, nCps: number): string {
  const cps = Array.from({ length: nCps }, (_, i) => ({ ...CP, id: `c${i + 1}` }));
  const tasks = Array.from({ length: nTasks }, (_, i) => ({
    ...TASK, id: `t${i + 1}`, checkpoint: `c${(i % nCps) + 1}`, owns: [`src/f${i + 1}.ts`],
  }));
  const crits = Array.from({ length: nTasks }, (_, i) => ({
    ...CRIT, id: `k${i + 1}-a`, task: `t${i + 1}`, mutation: { ...CRIT.mutation, file: `src/f${i + 1}.ts` },
  }));
  return planText(tasks, cps, crits);
}

test('plan limit: 2 checkpoints and 5 tasks give no errors', () => {
  assert.deepEqual(checkNewPlan(sizedPlan(5, 2)), []);
});

test('plan limit: 3 checkpoints give exactly the checkpoint error', () => {
  assert.deepEqual(checkNewPlan(sizedPlan(3, 3)), ['a new plan has 3 checkpoints; the limit is 2']);
});

test('plan limit: 6 tasks give exactly the task error', () => {
  assert.deepEqual(checkNewPlan(sizedPlan(6, 2)), ['a new plan has 6 tasks; the limit is 5']);
});

test('plan limit: loadPlan on the 3-checkpoint text still has no errors', () => {
  assert.deepEqual(loadPlan(sizedPlan(3, 3)).errors, []);
});

test('checkNewPlan puts limit errors last', () => {
  const tasks = [1, 2, 3].map((i) => ({ ...TASK, id: `t${i}`, checkpoint: `c${i}`, owns: [`src/f${i}.ts`] }));
  const crits = [1, 2, 3].map((i) => ({ ...CRIT, id: `k${i}-a`, task: `t${i}`, mutation: { ...CRIT.mutation, file: `src/f${i}.ts` } }));
  const cps = [
    { ...CP, id: 'c1', commit: 'abc123' },
    { ...CP, id: 'c2' },
    { ...CP, id: 'c3' },
  ];
  assert.deepEqual(checkNewPlan(planText(tasks, cps, crits)), [
    'c1: a new plan starts with open checkpoints',
    'a new plan has 3 checkpoints; the limit is 2',
  ]);
});

// list forms and round errors

test('list forms: bare, json fence, fence with no word and CRLF are all questions', () => {
  const bare = JSON.stringify([good()]);
  const forms = [
    bare,
    '```json\n' + bare + '\n```',
    '```\n' + bare + '\n```',
    '```json\r\n' + JSON.stringify([good()], null, 2).replace(/\n/g, '\r\n') + '\r\n```\r\n',
    JSON.stringify([good()], null, 2).replace(/\n/g, '\r\n'),
  ];
  for (const f of forms) {
    assert.equal(readReply(f, false).kind, 'questions', JSON.stringify(f));
  }
});

test('list forms: white space at the end of the opening and closing fence lines is ignored', () => {
  const bare = JSON.stringify([good()]);
  const forms = [
    '```json   \n' + bare + '\n```   ',
    '```json \t\n' + bare + '\n```\t',
    '```   \n' + bare + '\n```  \t ',
  ];
  for (const f of forms) {
    assert.equal(readReply(f, false).kind, 'questions', JSON.stringify(f));
  }
});

test('list forms: a fenced array with words before or after it is neither', () => {
  const bare = JSON.stringify([good()]);
  for (const f of [`Here:\n\`\`\`json\n${bare}\n\`\`\``, `\`\`\`json\n${bare}\n\`\`\`\nDone.`]) {
    assert.deepEqual(readReply(f, false), { kind: 'refused', errors: ['neither questions nor a plan'] });
  }
});

test('round errors: an empty list is refused', () => {
  assert.deepEqual(readReply('[]', false), { kind: 'refused', errors: ['an empty list of questions'] });
});

test('round errors: an item that is a string gives its line', () => {
  assert.deepEqual(readReply('["x"]', false), { kind: 'refused', errors: ['question 1: not an object'] });
});

test('round errors: an id that is missing gives its line', () => {
  const r = readReply(JSON.stringify([{ question: 'q', recommendation: 'r' }]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['question 1: the id must match ^[a-z0-9][a-z0-9.-]*$'] });
});

test('round errors: an id of Q 1 gives its line', () => {
  const r = readReply(JSON.stringify([good({ id: 'Q 1' })]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['question 1: the id must match ^[a-z0-9][a-z0-9.-]*$'] });
});

test('round errors: the same id twice gives its line', () => {
  const r = readReply(JSON.stringify([good(), good()]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['q1: used twice'] });
});

test('round errors: a fourth field gives its line', () => {
  const r = readReply(JSON.stringify([good({ extra: 1 })]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['q1: unknown field extra'] });
});

test('round errors: an empty question gives its line', () => {
  const r = readReply(JSON.stringify([good({ question: ' ' })]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['q1: the question is empty'] });
});

// plan reply and refusals

test('plan reply: words, a title line and more lines give the plan from the title, with one line end', () => {
  const r = readReply('Here is the plan.\n\n# Title\nline one\nline two\n\n\n', false);
  assert.deepEqual(r, { kind: 'plan', text: '# Title\nline one\nline two\n' });
});

test('plan reply: a reply with no title line and no list is refused', () => {
  assert.deepEqual(readReply('just some words', false), { kind: 'refused', errors: ['neither questions nor a plan'] });
});

test('readReply never throws on odd text', () => {
  for (const t of ['', '[', '{}', null as unknown as string]) {
    assert.equal(readReply(t, false).kind, 'refused');
  }
});

// paths

test('paths: questionsFile and goalFile give the two files of a plan id', () => {
  assert.equal(questionsFile('0002-add'), 'plans/0002-add.questions.json');
  assert.equal(goalFile('0002-add'), 'plans/0002-add.goal.txt');
});

test('paths: an id that leaves plans or is not valid throws', () => {
  for (const id of ['../x', 'A', '']) {
    assert.throws(() => questionsFile(id), { message: `invalid plan id: ${id}` });
    assert.throws(() => goalFile(id), { message: `invalid plan id: ${id}` });
  }
});

// loadQuestions

test('loadQuestions: null and an empty array give nothing', () => {
  assert.deepEqual(loadQuestions(null), { questions: [], errors: [] });
  assert.deepEqual(loadQuestions('[]'), { questions: [], errors: [] });
});

test('loadQuestions: a good file with one open and one answered question is read as it is', () => {
  const qs = [
    asQ({ id: 'a' }),
    asQ({ id: 'b', answer: 'Yes.', answered_at: 5 }),
  ];
  assert.deepEqual(loadQuestions(JSON.stringify(qs)), { questions: qs, errors: [] });
});

test('loadQuestions: each bad shape gives one error and no questions', () => {
  const base = asQ();
  const cases: [string, string][] = [
    ['not json', '{not json'],
    ['an object', JSON.stringify({ a: 1 })],
    ['a missing field', JSON.stringify([{ id: 'q1', question: 'Q?', recommendation: 'R.', asked_at: 1, answered_at: null }])],
    ['a field too many', JSON.stringify([{ ...base, extra: 1 }])],
    ['a bad id', JSON.stringify([{ ...base, id: 'Bad Id' }])],
    ['the same id twice', JSON.stringify([base, base])],
    ['an empty question', JSON.stringify([{ ...base, question: '' }])],
    ['an empty recommendation', JSON.stringify([{ ...base, recommendation: '' }])],
    ['an answer that is empty', JSON.stringify([{ ...base, answer: '', answered_at: 3 }])],
    ['a negative asked_at', JSON.stringify([{ ...base, asked_at: -1 }])],
    ['an answer with answered_at null', JSON.stringify([{ ...base, answer: 'x', answered_at: null }])],
    ['an answered_at with answer null', JSON.stringify([{ ...base, answer: null, answered_at: 4 }])],
  ];
  for (const [name, text] of cases) {
    const r = loadQuestions(text);
    assert.equal(r.errors.length, 1, `${name}: ${r.errors.join('|')}`);
    assert.deepEqual(r.questions, [], name);
  }
});

// files

test('writeQuestions and readQuestions: what is written is read back, with a line end and no temp file', () => {
  withDir((root) => {
    const qs = [asQ({ id: 'a' }), asQ({ id: 'b', answer: 'Yes.', answered_at: 5 })];
    writeQuestions(root, '0002-add', qs);
    assert.deepEqual(readQuestions(root, '0002-add'), qs);
    const text = readFileSync(join(root, questionsFile('0002-add')), 'utf8');
    assert.ok(text.endsWith('\n'));
    assert.deepEqual(readdirSync(join(root, 'plans')), ['0002-add.questions.json']);
  });
});

test('writeQuestions: the plans directory is made when it is not there', () => {
  withDir((root) => {
    assert.equal(existsSync(join(root, 'plans')), false);
    writeQuestions(root, 'a', []);
    assert.equal(existsSync(join(root, 'plans', 'a.questions.json')), true);
  });
});

test('readQuestions: no file gives an empty list, and a broken file throws with its path', () => {
  withDir((root) => {
    assert.deepEqual(readQuestions(root, 'a'), []);
    mkdirSync(join(root, 'plans'));
    writeFileSync(join(root, questionsFile('a')), '{bad');
    assert.throws(() => readQuestions(root, 'a'), (e: Error) => e.message.startsWith(`cannot read ${questionsFile('a')}: `));
  });
});

// open, add, answer

test('openQuestions: gives the open ones in order', () => {
  const qs = [asQ({ id: 'a' }), asQ({ id: 'b', answer: 'x', answered_at: 1 }), asQ({ id: 'c' })];
  assert.deepEqual(openQuestions(qs).map((q) => q.id), ['a', 'c']);
});

test('addQuestions: new ones come last with answer null and asked_at now', () => {
  const before = [asQ({ id: 'a' })];
  const out = addQuestions(before, [{ id: 'b', question: 'Q', recommendation: 'R' }], 42);
  assert.deepEqual(out[1], { id: 'b', question: 'Q', recommendation: 'R', answer: null, asked_at: 42, answered_at: null });
  assert.equal(out.length, 2);
});

test('addQuestions: a taken id gets -2, a second gets -3, two in one call get -2, and the input is unchanged', () => {
  const before = [asQ({ id: 'a' }), asQ({ id: 'a-2' })];
  const out = addQuestions(before, [
    { id: 'a', question: 'Q1', recommendation: 'R' },
    { id: 'a', question: 'Q2', recommendation: 'R' },
    { id: 'z', question: 'Q3', recommendation: 'R' },
    { id: 'z', question: 'Q4', recommendation: 'R' },
  ], 7);
  assert.deepEqual(out.map((q) => q.id), ['a', 'a-2', 'a-3', 'a-4', 'z', 'z-2']);
  assert.equal(before.length, 2);
});

test('answerQuestion: a text is trimmed and stored with answered_at, and the input is unchanged', () => {
  const qs = [asQ({ id: 'a' })];
  const r = answerQuestion(qs, 'a', '  Yes.  ', 9);
  assert.deepEqual(r, { questions: [asQ({ id: 'a', answer: 'Yes.', answered_at: 9 })] });
  assert.equal(qs[0].answer, null);
});

test('answerQuestion: null stores the recommendation', () => {
  const r = answerQuestion([asQ({ id: 'a', recommendation: 'Go left.' })], 'a', null, 3);
  assert.deepEqual(r, { questions: [asQ({ id: 'a', recommendation: 'Go left.', answer: 'Go left.', answered_at: 3 })] });
});

test('answerQuestion: the three errors change nothing', () => {
  const qs = [asQ({ id: 'a' }), asQ({ id: 'b', answer: 'x', answered_at: 1 })];
  const snapshot = JSON.stringify(qs);
  assert.deepEqual(answerQuestion(qs, 'zz', 'x', 1), { error: 'unknown question zz' });
  assert.deepEqual(answerQuestion(qs, 'b', 'x', 1), { error: 'already answered: b' });
  assert.deepEqual(answerQuestion(qs, 'a', '   ', 1), { error: 'an answer needs a text' });
  assert.equal(JSON.stringify(qs), snapshot);
});

// parkedPlans

test('parkedPlans: only plans with an open question, sorted; broken and badly named files left out', () => {
  withDir((root) => {
    const dir = join(root, 'plans');
    mkdirSync(dir);
    const answered = [asQ({ id: 'x', answer: 'y', answered_at: 1 })];
    writeFileSync(join(dir, 'a.questions.json'), JSON.stringify(answered));
    writeFileSync(join(dir, 'b.questions.json'), JSON.stringify([asQ({ id: 'x' })]));
    writeFileSync(join(dir, 'c.questions.json'), '{broken');
    writeFileSync(join(dir, 'Bad Name.questions.json'), JSON.stringify([asQ({ id: 'x' })]));
    writeFileSync(join(dir, '0002-add.md'), '# plan');
    assert.deepEqual(parkedPlans(root), ['b']);
  });
});

test('parkedPlans: two parked plans come sorted', () => {
  withDir((root) => {
    writeQuestions(root, 'zeta', [asQ({ id: 'x' })]);
    writeQuestions(root, 'alpha', [asQ({ id: 'x' })]);
    assert.deepEqual(parkedPlans(root), ['alpha', 'zeta']);
  });
});

test('parkedPlans: no plans directory gives an empty list', () => {
  withDir((root) => {
    assert.deepEqual(parkedPlans(root), []);
  });
});

// used_at

test('used_at: a file with a used answer is read as it is', () => {
  const qs = [asQ({ id: 'q1', answer: 'Yes.', answered_at: 5, used_at: 7 })];
  assert.deepEqual(loadQuestions(JSON.stringify(qs)), { questions: qs, errors: [] });
  assert.equal(loadQuestions(JSON.stringify(qs)).questions[0].used_at, 7);
});

test('used_at: a wrong value is refused', () => {
  for (const v of [-1, 'x', null]) {
    const text = JSON.stringify([{ ...asQ({ answer: 'Yes.', answered_at: 5 }), used_at: v }]);
    const r = loadQuestions(text);
    assert.deepEqual(r, { questions: [], errors: ['q1: used_at must be a number of 0 or more'] }, JSON.stringify(v));
  }
});

test('used_at: an open question cannot be used', () => {
  const r = loadQuestions(JSON.stringify([{ ...asQ(), used_at: 3 }]));
  assert.deepEqual(r, { questions: [], errors: ['q1: used_at needs an answer'] });
});

test('used_at: another extra field is refused as before', () => {
  const r = loadQuestions(JSON.stringify([{ ...asQ({ answer: 'Yes.', answered_at: 5 }), used_at: 7, extra: 1 }]));
  assert.deepEqual(r, { questions: [], errors: ['q1: unknown field extra'] });
});

test('used_at: written and read back', () => {
  withDir((root) => {
    const qs = [asQ({ id: 'a', answer: 'Yes.', answered_at: 5, used_at: 7 })];
    writeQuestions(root, '0002-add', qs);
    assert.deepEqual(readQuestions(root, '0002-add'), qs);
    assert.equal(readQuestions(root, '0002-add')[0].used_at, 7);
  });
});

// approvals

test('approvals: an accepted gate answer approves its gate', () => {
  const qs = [
    asQ({ id: 'ship-merge', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'ship-release-2', answer: 'R.', answered_at: 3 }),
  ];
  assert.deepEqual(approvals(qs), [{ id: 'ship-merge', gate: 'merge' }, { id: 'ship-release-2', gate: 'release' }]);
});

test('approvals: an answer in words approves nothing', () => {
  const qs = [asQ({ id: 'ship-merge', recommendation: 'Merge it.', answer: 'yes', answered_at: 2 })];
  assert.deepEqual(approvals(qs), []);
});

test('approvals: a used answer approves nothing', () => {
  const qs = [asQ({ id: 'ship-merge', answer: 'R.', answered_at: 2, used_at: 5 })];
  assert.deepEqual(approvals(qs), []);
});

test('approvals: only an answered gate question counts', () => {
  const qs = [
    asQ({ id: 'ship-suite', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'park-c1', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'q1', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'stopped', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'ship-merge-x', answer: 'R.', answered_at: 2 }),
    asQ({ id: 'ship-merge' }),
  ];
  assert.deepEqual(approvals(qs), []);
});

// park answers

test('park answers: the unused answers to park questions, in file order', () => {
  const qs = [
    asQ({ id: 'park-c1', answer: 'R.', answered_at: 2, used_at: 2 }),
    asQ({ id: 'park-c1-2', answer: 'R.', answered_at: 3 }),
    asQ({ id: 'q1', answer: 'R.', answered_at: 3 }),
    asQ({ id: 'park-c2' }),
    asQ({ id: 'park-c2-2', answer: 'R.', answered_at: 4 }),
  ];
  assert.deepEqual(parkAnswers(qs).map((q) => q.id), ['park-c1-2', 'park-c2-2']);
});

// mark used

test('mark used: the named unused answers get used_at, and nothing else changes', () => {
  const a = asQ({ id: 'a', answer: 'R.', answered_at: 1 });
  const b = asQ({ id: 'b', answer: 'R.', answered_at: 1, used_at: 3 });
  const c = asQ({ id: 'c' });
  const d = asQ({ id: 'd', answer: 'R.', answered_at: 1 });
  const qs = [a, b, c, d];
  const snapshot = JSON.stringify(qs);
  const out = markUsed(qs, ['a', 'b', 'c', 'zz'], 9);
  assert.deepEqual(out, [{ ...a, used_at: 9 }, b, c, d]);
  assert.equal('used_at' in out[2], false);
  assert.equal('used_at' in out[3], false);
  assert.equal(JSON.stringify(qs), snapshot);
});

// bug plans

const BUG_TITLE_ERROR = 'a bug goal needs a bug plan: its title line starts with # Bug:';
const R1 = 'a bug plan needs the criterion reproduce: a test that fails on main because of the bug';
const R2 = 'reproduce: the bug is reproduced in the first task of the first checkpoint';
const R3 = 'reproduce: its test names no file that its task owns';
const R4 = 'reproduce: its mutation changes a file its test names, not the fix';
const BUG_TASK = { ...TASK, owns: ['src/a.ts', 'test/a.test.ts'] };
const REPRO = { ...CRIT, id: 'reproduce', test: ['node', '--test', 'test/a.test.ts'] };

function bugPlan(tasks: unknown[], cps: unknown[], crits: unknown[]): string {
  return planText(tasks, cps, crits).replace('# Test plan', '# Bug: test plan');
}

const GOOD_BUG = bugPlan([BUG_TASK], [CP], [REPRO]);

// Two tasks: t1 owns src/b.ts, t2 owns the fix and its test. The reproduce test is given by the caller.
function twoTasks(test: string[]): string {
  return bugPlan(
    [{ ...TASK, id: 't1', owns: ['src/b.ts'] }, { ...TASK, id: 't2', owns: ['src/a.ts', 'test/a.test.ts'] }],
    [CP],
    [{ ...CRIT, id: 'c1-b', task: 't1', test: ['node', '--test'], mutation: { ...CRIT.mutation, file: 'src/b.ts' } },
      { ...REPRO, task: 't2', test }],
  );
}

test('bug marks: a goal that starts with Bug: is a bug goal, and a plan whose title line starts with # Bug: is a bug plan', () => {
  assert.equal(isBugGoal('Bug: run fails'), true);
  assert.equal(isBugGoal('  Bug: run fails'), true);
  for (const g of ['Bug plans (owner decided)', 'bug: run fails', 'Bug:run fails', 'A Bug: run fails']) {
    assert.equal(isBugGoal(g), false, g);
  }
  assert.equal(isBugPlan(GOOD_BUG), true);
  assert.equal(isBugPlan(GOOD_BUG.replace(/\n/g, '\r\n')), true);
  assert.equal(isBugPlan('words\n# Bug: x\n'), true);
  assert.equal(isBugPlan(planText([TASK], [CP], [CRIT])), false);
  for (const t of ['# Plan 1: Bug: x\n', '## Bug: x\n# Plan\n', '# Plan\n# Bug: x\n', '', 'words\n## Bug: x\n']) {
    assert.equal(isBugPlan(t), false, JSON.stringify(t));
  }
});

test('bug goal errors: the plan of a bug goal must be a bug plan', () => {
  assert.deepEqual(bugGoalErrors('Bug: x', planText([TASK], [CP], [CRIT])), [BUG_TITLE_ERROR]);
  assert.deepEqual(bugGoalErrors('Bug: x', GOOD_BUG), []);
  assert.deepEqual(bugGoalErrors('Add x', planText([TASK], [CP], [CRIT])), []);
});

test('bug plan reproduce: a bug plan without the criterion reproduce is refused, and a plan that is no bug plan needs none', () => {
  assert.deepEqual(checkNewPlan(GOOD_BUG), []);
  const noRepro = [{ ...REPRO, id: 'c1-a' }];
  assert.deepEqual(checkNewPlan(bugPlan([BUG_TASK], [CP], noRepro)), [R1]);
  assert.deepEqual(checkNewPlan(planText([BUG_TASK], [CP], noRepro)), []);

  // A bug plan that does not read gets the load errors only.
  const broken = bugPlan([BUG_TASK], [CP], noRepro).replace('## Tasks\n', '');
  const { errors } = loadPlan(broken);
  assert.equal(errors.length, 1);
  assert.deepEqual(checkNewPlan(broken), errors);
  assert.ok(!checkNewPlan(broken).includes(R1));

  // The bug error comes after the errors of the actions block.
  const badActions = bugPlan([BUG_TASK], [CP], noRepro).replace('It runs.', '```actions\nnot json\n```');
  assert.deepEqual(checkNewPlan(badActions), ['actions: the actions block is not JSON', R1]);

  // The limit errors stay last, after the bug error.
  const cps3 = ['c1', 'c2', 'c3'].map((id) => ({ ...CP, id }));
  const tasks3 = [
    { ...TASK, id: 't1', checkpoint: 'c1', owns: ['src/a.ts', 'test/a.test.ts'] },
    { ...TASK, id: 't2', checkpoint: 'c2', owns: ['src/b.ts'] },
    { ...TASK, id: 't3', checkpoint: 'c3', owns: ['src/c.ts'] },
  ];
  const crits3 = [
    CRIT,
    { ...CRIT, id: 'c2-a', task: 't2', mutation: { ...CRIT.mutation, file: 'src/b.ts' } },
    { ...CRIT, id: 'c3-a', task: 't3', mutation: { ...CRIT.mutation, file: 'src/c.ts' } },
  ];
  assert.deepEqual(checkNewPlan(bugPlan(tasks3, cps3, crits3)), [R1, 'a new plan has 3 checkpoints; the limit is 2']);
});

test('bug plan first task: the criterion reproduce belongs to the first task of the first checkpoint', () => {
  assert.deepEqual(checkNewPlan(twoTasks(['node', '--test', 'test/a.test.ts'])), [R2]);

  const cps2 = [CP, { ...CP, id: 'c2' }];
  const text = bugPlan(
    [{ ...TASK, id: 't1', owns: ['src/b.ts'] }, { ...TASK, id: 't2', checkpoint: 'c2', owns: ['src/a.ts', 'test/a.test.ts'] }],
    cps2,
    [{ ...CRIT, id: 'c1-b', task: 't1', test: ['node', '--test'], mutation: { ...CRIT.mutation, file: 'src/b.ts' } },
      { ...REPRO, task: 't2' }],
  );
  assert.deepEqual(checkNewPlan(text), [R2]);
});

test('bug plan fix: the test of reproduce names a file its task owns, and its mutation changes another file', () => {
  assert.deepEqual(checkNewPlan(bugPlan([BUG_TASK], [CP], [{ ...REPRO, test: ['node', '--test'] }])), [R3]);
  assert.deepEqual(
    checkNewPlan(bugPlan([BUG_TASK], [CP], [{ ...REPRO, mutation: { ...REPRO.mutation, file: 'test/a.test.ts' } }])),
    [R4],
  );

  const t9 = bugPlan([BUG_TASK], [CP], [{
    ...REPRO, task: 't9', test: ['node', '--test', 'src/a.ts'], mutation: { ...REPRO.mutation, file: 'src/a.ts' },
  }]);
  assert.deepEqual(checkNewPlan(t9), [...loadPlan(t9).errors, R2, R3, R4]);

  assert.deepEqual(checkNewPlan(twoTasks(['node', '--test'])), [R2, R3]);
});

test('questions stop field: a valid stop reads and is kept by addQuestions, a bad one is refused', () => {
  const stop: Stop = {
    kind: 'suite-red', summary: '1 test failed: board attach entry',
    tests: [{ name: 'board attach entry', error: 'Error: EPERM', where: 'test/x.test.ts:12' }],
  };
  const base = { id: 'stopped', question: 'Plan a stopped: x', recommendation: 'R.', answer: null, asked_at: 1, answered_at: null };

  const good = loadQuestions(JSON.stringify([{ ...base, stop }]));
  assert.deepEqual(good, { questions: [{ ...base, stop }], errors: [] });

  const added = addQuestions([], [{ id: 'stopped', question: 'Plan a stopped: x', recommendation: 'R.', stop }], 5);
  assert.deepEqual(added[0].stop, stop);

  const bad = loadQuestions(JSON.stringify([{ ...base, stop: { ...stop, kind: 'odd' } }]));
  assert.equal(bad.questions.length, 0);
  assert.ok(bad.errors.some((e) => e.includes('stop is not valid')), bad.errors.join('; '));

  const plain = loadQuestions(JSON.stringify([base]));
  assert.deepEqual(plain.errors, []);
  assert.equal(plain.questions.length, 1);

  const r = readReply(JSON.stringify([{ id: 'q1', question: 'Q?', recommendation: 'R.', stop }]), false);
  assert.deepEqual(r, { kind: 'refused', errors: ['q1: unknown field stop'] });
});

// new plan use
test('new plan use: checkNewPlan refuses a use under a test folder, and a use that starts with the suite it is given', () => {
  const under = planText([TASK], [{ ...CP, use: ['node', '--test', 'test/x.test.ts'] }], [CRIT]);
  assert.ok(checkNewPlan(under).some((e) => e.startsWith('c1: use names test/x.test.ts under a test folder')));
  const suite = planText([TASK], [{ ...CP, use: ['npm', 'test', '--', 'x'] }], [CRIT]);
  assert.ok(checkNewPlan(suite, ['npm', 'test']).some((e) => e.startsWith('c1: use runs the suite command')));
  assert.deepEqual(checkNewPlan(suite), []);
});

// new plan use broken
test('new plan use broken: checkNewPlan gives the load errors for a checkpoint without use and does not throw', () => {
  const { use: _use, ...noUse } = CP;
  const text = planText([TASK], [noUse], [CRIT]);
  const errors = checkNewPlan(text, ['npm', 'test']);
  assert.deepEqual(errors, loadPlan(text).errors);
  assert.equal(errors.some((e) => e.includes('suite')), false);
});

const CLOSE_HASH = '0123abc';
const LONG_HASH = CLOSE_HASH + '0'.repeat(33);
const LONG_BAD = CLOSE_HASH + '0'.repeat(34);

test('close reply read: an object with the hash of a commit is a close, bare and in a fence', () => {
  const want = { kind: 'close', commit: CLOSE_HASH };
  assert.deepEqual(readReply(`{"close": "${CLOSE_HASH}"}`, false), want);
  assert.deepEqual(readReply(`\`\`\`json\n{"close": "${CLOSE_HASH}"}\n\`\`\``, false), want);
  assert.deepEqual(readReply(`\`\`\`\n{"close": "${CLOSE_HASH}"}\n\`\`\``, false), want);
  assert.deepEqual(readReply(`{"close": "${LONG_HASH}"}`, false), { kind: 'close', commit: LONG_HASH });
});

test('close reply answered: a close is read when the one round of questions is used', () => {
  assert.deepEqual(readReply(`{"close": "${CLOSE_HASH}"}`, true), { kind: 'close', commit: CLOSE_HASH });
});

test('close reply bad: a close without a hash or with another field is refused with the one error', () => {
  const refused = { kind: 'refused', errors: [CLOSE_ERROR] };
  for (const value of ['"main"', '7', '"012345"', '"0123abg"', `"${LONG_BAD}"`]) {
    assert.deepEqual(readReply(`{"close": ${value}}`, false), refused, `close ${value}`);
  }
  assert.deepEqual(readReply(`{"close": "${CLOSE_HASH}", "why": "x"}`, false), refused);
});

test('close reply other: a value that is no close is read as before', () => {
  const neither = { kind: 'refused', errors: ['neither questions nor a plan'] };
  assert.deepEqual(readReply('{"why": "x"}', false), neither);
  assert.deepEqual(readReply(`"${CLOSE_HASH}"`, false), neither);
  assert.deepEqual(readReply('null', false), neither);
  const q = { id: 'q1', question: 'Keep it?', recommendation: 'Keep.' };
  assert.deepEqual(readReply(JSON.stringify([q]), false), { kind: 'questions', questions: [q] });
});
