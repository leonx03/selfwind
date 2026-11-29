import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPlan, writePlan, SECTIONS } from '../src/plan.ts';
import type { Plan } from '../src/plan.ts';

type Data = Record<string, any>;

function base(): Data {
  return {
    tasks: [
      { id: 't-a', checkpoint: 'c-1', title: 'A', owns: ['src/a.ts'], waits: [], why: '' },
      { id: 't-b', checkpoint: 'c-1', title: 'B', owns: ['src/b.ts'], waits: ['t-a'], why: 'needs a' },
    ],
    checkpoints: [
      { id: 'c-1', title: 'One', delivers: 'Something', use: ['node', 'x.ts'], status: 'open', commit: null, evidence: null },
    ],
    criteria: [
      { id: 'a-1', task: 't-a', claim: 'A works.', test: ['node', '--test', 'test/a.test.ts'], mutation: { file: 'src/a.ts', intent: 'Break A.', find: 'x', replace: 'y' }, status: 'failed', evidence: null },
      { id: 'b-1', task: 't-b', claim: 'B works.', test: ['node', '--test', 'test/b.test.ts'], mutation: { file: 'src/b.ts', intent: 'Break B.', find: 'x', replace: 'y' }, status: 'failed', evidence: null },
    ],
  };
}

// The canonical block layout: one record per line, as writePlan writes it.
function records(list: unknown[]): string[] {
  if (list.length === 0) return ['[]'];
  return ['[', ...list.map((r, i) => `  ${JSON.stringify(r)}${i < list.length - 1 ? ',' : ''}`), ']'];
}

// Builds a plan text from the base data; `edit` breaks one thing, `skip` drops one section.
function build(edit: (d: Data) => void = () => {}, skip = ''): string {
  const d = base();
  edit(d);
  const lines: string[] = ['# Plan 0002: test', ''];
  for (const name of SECTIONS) {
    if (name === skip) continue;
    lines.push(`## ${name}`, '');
    const key = name === 'Tasks' ? 'tasks' : name === 'Checkpoints' ? 'checkpoints' : name === 'The proof' ? 'criteria' : '';
    if (key) lines.push('```json', ...records(d[key]), '```', '');
    else lines.push('Prose.', '');
  }
  return lines.join('\n');
}

// The text outside the data blocks, as segments (LF-normalised).
function prose(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split(/```json\n[\s\S]*?\n```/);
}

function withSecondCheckpoint(d: Data): void {
  d.checkpoints.push({ id: 'c-2', title: 'Two', delivers: 'More', use: ['node', 'y.ts'], status: 'open', commit: null, evidence: null });
  d.tasks.push({ id: 't-c', checkpoint: 'c-2', title: 'C', owns: ['src/c.ts'], waits: [], why: '' });
  d.criteria.push({ id: 'c-1c', task: 't-c', claim: 'C works.', test: ['node'], mutation: { file: 'src/c.ts', intent: 'Break C.', find: 'x', replace: 'y' }, status: 'failed', evidence: null });
}

test('base plan loads with no errors', () => {
  const { plan, errors } = loadPlan(build());
  assert.deepEqual(errors, []);
  assert.ok(plan);
});

test('missing section is rejected', () => {
  assert.equal(loadPlan(build(() => {}, 'How it runs')).plan, null);
});

test('shared file is rejected', () => {
  const { errors } = loadPlan(build((d) => {
    d.tasks[1].owns = ['src/a.ts'];
    d.criteria[1].mutation.file = 'src/a.ts';
  }));
  assert.ok(errors.some((e) => e.includes('src/a.ts') && e.includes('shared file')));
});

test('waits without why is rejected', () => {
  const { errors } = loadPlan(build((d) => { d.tasks[1].why = ''; }));
  assert.ok(errors.some((e) => e.includes('t-b') && e.includes('waits without why')));
});

test('task without criterion is rejected', () => {
  const { errors } = loadPlan(build((d) => { d.criteria = d.criteria.filter((c: Data) => c.task !== 't-b'); }));
  assert.ok(errors.some((e) => e.includes('t-b') && e.includes('task without criterion')));
});

test('passed with proof is accepted', () => {
  const { errors } = loadPlan(build((d) => {
    d.criteria[0].status = 'passed';
    d.criteria[0].evidence = 'ran it';
  }));
  assert.deepEqual(errors, []);
});

test('passed without proof is rejected', () => {
  const cases: [string, (c: Data) => void][] = [
    ['empty find', (c) => { c.mutation.find = ''; }],
    ['empty replace', (c) => { c.mutation.replace = ''; }],
    ['null evidence', (c) => { c.evidence = null; }],
  ];
  for (const [name, edit] of cases) {
    const { errors } = loadPlan(build((d) => {
      d.criteria[0].status = 'passed';
      d.criteria[0].evidence = 'ran it';
      edit(d.criteria[0]);
    }));
    assert.ok(errors.some((e) => e.includes('a-1') && e.includes('passed without proof')), name);
  }
});

test('unsafe path is rejected', () => {
  for (const p of ['src/../a.ts', '/abs/a.ts', 'src\\a.ts', 'C:/a.ts', './a.ts', 'src//a.ts', 'a/.. /b', 'con.txt']) {
    const { errors } = loadPlan(build((d) => {
      d.tasks[0].owns = [p];
      d.criteria[0].mutation.file = p;
    }));
    assert.ok(errors.some((e) => e.includes('unsafe path')), p);
  }
});

test('each rule rejects its violation', () => {
  const cases: [string, (d: Data) => void][] = [
    ['extra field on a task', (d) => { d.tasks[0].extra = 1; }],
    ['missing field on a criterion', (d) => { delete d.criteria[0].claim; }],
    ['owns as a string', (d) => { d.tasks[0].owns = 'src/a.ts'; }],
    ['uppercase id', (d) => { d.tasks[0].id = 'T-a'; }],
    ['same id on a task and a checkpoint', (d) => { d.checkpoints[0].id = 't-a'; d.tasks[0].checkpoint = 't-a'; }],
    ['task naming an unknown checkpoint', (d) => { d.tasks[0].checkpoint = 'c-9'; }],
    ['criterion naming an unknown task', (d) => { d.criteria[0].task = 't-z'; }],
    ['checkpoint with no task', (d) => { d.checkpoints.push({ id: 'c-2', title: 'Two', delivers: 'More', use: ['node'], status: 'open', commit: null, evidence: null }); }],
    ['task that owns nothing', (d) => { d.tasks[0].owns = []; }],
    ['task that waits on itself', (d) => { d.tasks[0].waits = ['t-a']; d.tasks[0].why = 'loop'; }],
    ['task that waits on a task of another checkpoint', (d) => { withSecondCheckpoint(d); d.tasks[1].waits = ['t-c']; }],
    ['two tasks that wait on each other', (d) => { d.tasks[0].waits = ['t-b']; d.tasks[0].why = 'x'; }],
    ['empty test list', (d) => { d.criteria[0].test = []; }],
    ['empty string inside use', (d) => { d.checkpoints[0].use = ['node', '']; }],
    ['mutation file the task does not own', (d) => { d.criteria[0].mutation.file = 'src/b.ts'; }],
    ['line break in find', (d) => { d.criteria[0].mutation.find = 'x\ny'; }],
    ['find equal to replace', (d) => { d.criteria[0].mutation.replace = 'x'; }],
    ['done checkpoint without a commit', (d) => { d.checkpoints[0].status = 'done'; }],
    ['done checkpoint with a failed criterion', (d) => { d.checkpoints[0].status = 'done'; d.checkpoints[0].commit = 'abc1234'; }],
  ];
  for (const [name, edit] of cases) {
    const { errors } = loadPlan(build(edit));
    assert.ok(errors.length > 0, name);
  }
});

test('write keeps prose', () => {
  const text = build();
  const plan = loadPlan(text).plan as Plan;
  assert.equal(writePlan(text, plan), text);

  const changed = structuredClone(plan);
  changed.criteria[0].status = 'passed';
  changed.criteria[0].evidence = 'ran it';
  changed.checkpoints[0].evidence = 'checked';
  const out = writePlan(text, changed);
  const again = loadPlan(out);
  assert.deepEqual(again.errors, []);
  assert.deepEqual(again.plan, changed);
  assert.deepEqual(prose(out), prose(text));
});

test('write keeps prose with CRLF line ends', () => {
  const text = build().replace(/\n/g, '\r\n');
  const plan = loadPlan(text).plan as Plan;
  assert.equal(writePlan(text, plan), text);

  const changed = structuredClone(plan);
  changed.criteria[0].status = 'passed';
  changed.criteria[0].evidence = 'ran it';
  changed.checkpoints[0].evidence = 'checked';
  const out = writePlan(text, changed);
  assert.equal(out.replace(/\r\n/g, '').includes('\n'), false);
  assert.deepEqual(loadPlan(out).plan, changed);
  assert.deepEqual(prose(out), prose(text));
});

test('real plan 0001 loads and writes back unchanged', () => {
  const text = readFileSync(new URL('../plans/0001-the-loop.md', import.meta.url), 'utf8');
  const { plan, errors } = loadPlan(text);
  assert.deepEqual(errors, []);
  assert.ok(plan);
  assert.equal(writePlan(text, plan), text);
});
