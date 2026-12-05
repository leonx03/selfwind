import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readReply } from '../src/align.ts';
import { append, read, valid } from '../src/ledger.ts';
import type { Entry } from '../src/ledger.ts';
import { appendPrinciples, principlesOf, withoutPrinciples } from '../src/principles.ts';
import { acceptReplan } from '../src/replan.ts';
import { parseVerdict } from '../src/verdict.ts';
import { removeDir } from './fixtures/rm.ts';

const made: string[] = [];
after(() => {
  for (const dir of made) removeDir(dir);
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'principles-reply-'));
  made.push(dir);
  return dir;
}

const block = (items: unknown): string => ['```principles', JSON.stringify(items), '```'].join('\n');

test('principles reply block: principlesOf reads the list of a principles block at the end of a reply', () => {
  const reply = `The work is done.\n\n${block([{ name: 'fix-root-causes', change: 'Fixed it where it starts.' }])}\n`;
  assert.deepEqual(principlesOf(reply), [{ name: 'fix-root-causes', change: 'Fixed it where it starts.' }]);
  const crlf = `Done.\r\n\r\n${block([{ name: 'prove-it-works', change: 'Ran the suite.' }]).replace(/\n/g, '\r\n')}  \r\n`;
  assert.deepEqual(principlesOf(crlf), [{ name: 'prove-it-works', change: 'Ran the suite.' }]);
});

test('principles reply record: principlesOf reads the principles list of a json record reply, fenced or bare', () => {
  const record = { verdict: 'pass', reasons: [], principles: [{ name: 'prove-it-works', change: 'Ran the suite.' }] };
  const want = [{ name: 'prove-it-works', change: 'Ran the suite.' }];
  assert.deepEqual(principlesOf(`\`\`\`json\n${JSON.stringify(record)}\n\`\`\``), want);
  assert.deepEqual(principlesOf(JSON.stringify(record)), want);
});

test('principles reply filter: principlesOf keeps only known names, the first record of a name and a change of one non-empty line cut to 300 characters', () => {
  const kept = principlesOf(block([
    { name: 'not-a-principle', change: 'Ignored.' },
    { name: 'fix-root-causes', change: 'First.' },
    { name: 'fix-root-causes', change: 'Second.' },
  ]));
  assert.deepEqual(kept, [{ name: 'fix-root-causes', change: 'First.' }]);
  assert.deepEqual(principlesOf(block([{ name: 'prove-it-works', change: '  Line one\nline two  ' }])), []);
  assert.deepEqual(principlesOf(block([{ name: 'prove-it-works', change: '   ' }])), []);
  assert.deepEqual(principlesOf(block([{ name: 'prove-it-works', change: 'y'.repeat(400) }])), [{ name: 'prove-it-works', change: 'y'.repeat(300) }]);
});

test('principles reply none: a reply without principles, or one that does not parse, gives an empty list', () => {
  assert.deepEqual(principlesOf('The plan is done.'), []);
  assert.deepEqual(principlesOf('{"verdict":"pass","reasons":[]}'), []);
  assert.deepEqual(principlesOf('```json\n{"principles": [' ), []);
  assert.deepEqual(principlesOf('```principles\nnot json\n```'), []);
  assert.deepEqual(principlesOf(''), []);
  assert.deepEqual(principlesOf(42 as unknown as string), []);
});

test('principles strip: withoutPrinciples takes a principles block at the end off and leaves any other text as it is', () => {
  const text = `The plan.\n\n# Title\n\n${block([{ name: 'fix-root-causes', change: 'Fixed it.' }])}\n`;
  assert.equal(withoutPrinciples(text), 'The plan.\n\n# Title');
  const plain = 'No block here.\r\n';
  assert.equal(withoutPrinciples(plain), plain);
});

test('principles fence between: a principles line with another fence line between it and the last fence is no block', () => {
  const text = [
    '# Plan', '', '```principles', '```', '[{"name":"fix-root-causes","change":"Fixed it where it starts."}]', '```',
  ].join('\n');
  assert.equal(withoutPrinciples(text), text);
  assert.deepEqual(principlesOf(text), []);
});

test('principles lead reply: readReply reads a questions list or a plan that ends with a principles block as if the block were not there', () => {
  const names = [{ name: 'fix-root-causes', change: 'Fixed it where it starts.' }];
  const questions = JSON.stringify([{ id: 'q1', question: 'Which way?', recommendation: 'Left.' }]);
  assert.deepEqual(readReply(`${questions}\n${block(names)}`, false), {
    kind: 'questions', questions: [{ id: 'q1', question: 'Which way?', recommendation: 'Left.' }],
  });
  const plan = '# Plan fixture\n\n## Goal\n\nGoal line.\n';
  assert.deepEqual(readReply(`${plan}\n${block(names)}\n`, false), { kind: 'plan', text: plan });
});

// A plan with the seven sections, one done checkpoint and one open one, as the replan tests build them.
function planText(): string {
  const json = (v: unknown): string => ['```json', JSON.stringify(v, null, 2), '```'].join('\n');
  const tasks = [
    { id: 't1', checkpoint: 'c1', title: 'One', owns: ['src/one.ts'], waits: [], why: '' },
    { id: 't2', checkpoint: 'c2', title: 'Two', owns: ['src/two.ts'], waits: [], why: '' },
  ];
  const checkpoints = [
    { id: 'c1', title: 'First', delivers: 'One', use: ['node', '--version'], status: 'done', commit: 'abc123', evidence: 'ok' },
    { id: 'c2', title: 'Second', delivers: 'Two', use: ['node', '--version'], status: 'open', commit: null, evidence: null },
  ];
  const criteria = [
    {
      id: 'one-a', task: 't1', claim: 'One works', test: ['node', '--test', 'test/one.test.ts'],
      mutation: { file: 'src/one.ts', intent: 'Break one.', find: 'a', replace: 'b' }, status: 'passed', evidence: 'ok',
    },
    {
      id: 'two-a', task: 't2', claim: 'Two works', test: ['node', '--test', 'test/two.test.ts'],
      mutation: { file: 'src/two.ts', intent: 'Break two.', find: '', replace: '' }, status: 'failed', evidence: null,
    },
  ];
  return [
    '# Plan fixture', '',
    '## Goal', '', 'Goal line.', '',
    '## Read first', '', 'Read this.', '',
    '## Tasks', '', json(tasks), '',
    '## Checkpoints', '', json(checkpoints), '',
    '## How it runs', '', 'Run it.', '',
    '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Hand over.', '',
  ].join('\n');
}

test('principles replan: acceptReplan accepts a plan that ends with a principles block, and the accepted text holds no block', () => {
  const plan = planText();
  const result = acceptReplan(plan, `${plan}\n${block([{ name: 'fix-root-causes', change: 'Fixed it.' }])}\n`);
  assert.ok('text' in result, JSON.stringify(result));
  assert.equal(result.text, plan);
  assert.ok(!result.text.includes('principles'));
});

test('verdict principles: a verdict record with a principles list reads as its verdict, and another extra field stays unreadable', () => {
  const principles = [{ name: 'fix-root-causes', change: 'Fixed it.' }];
  assert.deepEqual(parseVerdict(JSON.stringify({ verdict: 'pass', reasons: [], principles })), { pass: true, reasons: [] });
  assert.deepEqual(parseVerdict(JSON.stringify({ verdict: 'fail', reasons: ['x'], principles: [] })), { pass: false, reasons: ['x'] });
  const unreadable = { pass: false, reasons: ['unreadable verdict'] };
  assert.deepEqual(parseVerdict(JSON.stringify({ verdict: 'pass', reasons: [], principles, extra: 1 })), unreadable);
  assert.deepEqual(parseVerdict(JSON.stringify({ verdict: 'pass', reasons: [], principles: 'x' })), unreadable);
});

test('principles ledger: a principle line with at, plan, role, name and change is valid, and one without change is not', () => {
  const line = { kind: 'principle', at: 1, plan: '0069-selfwind-gets-own-set', role: 'builder', name: 'fix-root-causes', change: 'Fixed it.' };
  assert.equal(valid(line), true);
  const { change: _change, ...without } = line;
  assert.equal(valid(without), false);
  const file = join(tempDir(), '.selfwind', 'ledger.jsonl');
  append(file, line as Entry);
  assert.deepEqual(read(file), [line]);
});

test('principles append: appendPrinciples writes one ledger line per principle a reply names, with the given at, plan and role', () => {
  const dir = tempDir();
  const file = join(dir, '.selfwind', 'ledger.jsonl');
  const base = { at: 5, plan: '0069-selfwind-gets-own-set', role: 'builder' };
  appendPrinciples(file, `Done.\n${block([{ name: 'fix-root-causes', change: 'Fixed it.' }, { name: 'prove-it-works', change: 'Ran it.' }])}`, base);
  assert.deepEqual(read(file), [
    { kind: 'principle', ...base, name: 'fix-root-causes', change: 'Fixed it.' },
    { kind: 'principle', ...base, name: 'prove-it-works', change: 'Ran it.' },
  ]);
  appendPrinciples(join(dir, 'none.jsonl'), 'No principles here.', base);
  assert.deepEqual(read(join(dir, 'none.jsonl')), []);
});

test('principles skills: the builder, reviewer, plan-reviewer and lead skills each say once how to name the principles applied', () => {
  const phrase = 'with its `name` and the `change` it made, in one line.';
  for (const role of ['builder', 'reviewer', 'plan-reviewer', 'lead']) {
    const text = readFileSync(new URL(`../skills/${role}/SKILL.md`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(text.split('\n').filter((l) => l.includes(phrase)).length, 1, role);
  }
});
