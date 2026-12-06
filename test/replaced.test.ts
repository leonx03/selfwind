import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlan } from '../src/plan.ts';
import { brokenPins, replacedOf } from '../src/replaced.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const TASK = { id: 't1', checkpoint: 'c1', title: 'Fixture', owns: ['a.txt', 'gone.txt'], waits: [], why: '' };
const DONE_CHECKPOINT = {
  id: 'c1', title: 'Fixture', delivers: 'fixture', use: ['node', '--version'], status: 'done', commit: 'abc1234', evidence: 'proved',
};
const OPEN_CHECKPOINT = { ...DONE_CHECKPOINT, status: 'open', commit: null, evidence: null };

function block(records: object[]): string {
  if (records.length === 0) return '[]';
  return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]`;
}

function crit(id: string, file: string, find: string, status: 'passed' | 'failed' = 'passed', task = 't1') {
  return {
    id, task, claim: `${id} holds.`, test: ['node', '--test'],
    mutation: { file, intent: 'Change it.', find, replace: find === '' ? '' : `${find}!` },
    status, evidence: status === 'passed' ? 'ok' : null,
  };
}

// The same shape as planText of test/cli.test.ts; an optional section Replaced is appended last.
function planText(criteria: object[], tasks: object[] = [TASK], checkpoints: object[] = [DONE_CHECKPOINT], replaced: string[] = []): string {
  const parts = [
    '# Plan fixture', '', '## Goal', '', 'Fixture.', '', '## Read first', '', 'Nothing else.', '',
    '## Tasks', '', '```json', block(tasks), '```', '',
    '## Checkpoints', '', '```json', block(checkpoints), '```', '',
    '## How it runs', '', 'Run it.', '',
    '## The proof', '', '```json', block(criteria), '```', '',
    '## Review and hand over', '', 'Hand over.', '',
  ];
  if (replaced.length > 0) parts.push('## Replaced', '', ...replaced, '');
  return parts.join('\n');
}

function fixture(): { dir: string; repo: string } {
  const dir = mkdtempSync(join(tmpdir(), 'replaced-'));
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'plans'), { recursive: true });
  writeFileSync(join(dir, 'secret.txt'), 'one');
  writeFileSync(join(repo, 'a.txt'), 'one\ntwo\ntwo\n');
  writeFileSync(join(repo, 'plans', '0001-a.md'), planText(
    [
      crit('once', 'a.txt', 'one'),
      crit('twice', 'a.txt', 'two'),
      crit('none', 'a.txt', 'three'),
      crit('no-file', 'gone.txt', 'x'),
      crit('marked', 'a.txt', 'four'),
      crit('outside', '../secret.txt', 'one'),
    ],
    [TASK],
    [DONE_CHECKPOINT],
    ['- marked, replaced by 0002-b: four is gone.'],
  ));
  writeFileSync(join(repo, 'plans', '0002-b.md'), planText(
    [crit('b-none', 'a.txt', 'five')],
    [TASK],
    [OPEN_CHECKPOINT],
  ));
  return { dir, repo };
}

const FIVE = [
  { plan: '0001-a', criterion: 'twice', file: 'a.txt' },
  { plan: '0001-a', criterion: 'none', file: 'a.txt' },
  { plan: '0001-a', criterion: 'no-file', file: 'gone.txt' },
  { plan: '0001-a', criterion: 'outside', file: '../secret.txt' },
  { plan: '0002-b', criterion: 'b-none', file: 'a.txt' },
];

const HEAD = ['## Goal', '', 'Words.', '', '- early-one, replaced by 0002-b: a line before the section.', ''].join('\n');
const TWO = [
  '- add-old, replaced by 0002-new: add sums again.',
  'Some words.',
  '- label-sum, replaced by 0003-later.one:   the label is total.  ',
];
const TWO_RECORDS = [
  { criterion: 'add-old', plan: '0002-new', rule: 'add sums again.' },
  { criterion: 'label-sum', plan: '0003-later.one', rule: 'the label is total.' },
];

test('replaced lines: the section Replaced gives one record per line of the form, and no line outside it or in another form counts', () => {
  assert.deepEqual(replacedOf(HEAD), []);

  const text = `${HEAD}\n## Replaced\n\n${TWO.join('\n')}\n`;
  assert.deepEqual(replacedOf(text), TWO_RECORDS);
  assert.deepEqual(replacedOf(text.replace(/\n/g, '\r\n')), TWO_RECORDS);

  const forms = [
    '- add-old replaced by 0002-new: no comma',
    '- Add-old, replaced by 0002-new: an upper-case letter',
    '- add-old, replaced by 0002-new:',
    '- add-old, replaced by 0002-new:    ',
    '  - add-old, replaced by 0002-new: indented',
    '* add-old, replaced by 0002-new: a star',
  ];
  for (const line of forms) {
    assert.deepEqual(replacedOf(`## Replaced\n\n${line}\n`), [], line);
  }

  const later = '## Replaced\n\n- add-old, replaced by 0002-new: first.\n\n## Notes\n\n- add-old, replaced by 0002-new: after heading.\n';
  assert.deepEqual(replacedOf(later), [{ criterion: 'add-old', plan: '0002-new', rule: 'first.' }]);

  const fenced = [
    '## Notes', '', '```', '## Replaced', '- hidden, replaced by 0002-new: in a fence.', '```', '',
    '## Replaced', '', '```', '- inner, replaced by 0002-new: inside.', '```',
    '- after, replaced by 0002-new: after the fence.', '',
  ].join('\n');
  assert.deepEqual(replacedOf(fenced), [{ criterion: 'after', plan: '0002-new', rule: 'after the fence.' }]);
});

test('broken pins: a criterion whose text does not stand exactly once in its file is reported, unless its plan names it under Replaced', () => {
  const { dir, repo } = fixture();
  try {
    const before = ['a.txt', join('plans', '0001-a.md'), join('plans', '0002-b.md')].map((p) => readFileSync(join(repo, p), 'utf8'));
    assert.deepEqual(brokenPins(repo, '', null), FIVE);
    const after = ['a.txt', join('plans', '0001-a.md'), join('plans', '0002-b.md')].map((p) => readFileSync(join(repo, p), 'utf8'));
    assert.deepEqual(after, before);

    const src = readFileSync(join(ROOT, 'src', 'replaced.ts'), 'utf8').replace(/\r\n/g, '\n');
    const imports = src.split('\n').filter((l) => l.startsWith('import')).sort();
    assert.deepEqual(imports, [
      "import { readdirSync, readFileSync } from 'node:fs';",
      "import { join } from 'node:path';",
      "import { loadPlan } from './plan.ts';",
      "import { safePath } from './paths.ts';",
    ].sort());
    assert.equal(src.includes('import('), false);
    assert.equal(src.includes('require('), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pins scope: the plan named as own, a file that is not asked for, an empty find and a file that is no plan are left out', () => {
  const { dir, repo } = fixture();
  try {
    writeFileSync(join(repo, 'plans', '0003-c.md'), planText([crit('c-empty', 'a.txt', '')], [TASK], [OPEN_CHECKPOINT]));
    writeFileSync(join(repo, 'plans', 'notes.md'), 'hello');
    writeFileSync(join(repo, 'plans', 'list.txt'), readFileSync(join(repo, 'plans', '0002-b.md'), 'utf8'));
    writeFileSync(join(repo, 'plans', '0004-d.md'), planText([
      { id: 'd-bare', task: 't1', claim: 'x.', test: ['node'], status: 'passed', evidence: 'ok' },
      { ...crit('d-file', 'a.txt', 'nine'), mutation: { file: 7, intent: 'i.', find: 'nine', replace: 'ten' } },
      { ...crit('d-find', 'a.txt', 'seven'), mutation: { file: 'a.txt', intent: 'i.', find: 7, replace: 'ten' } },
    ], [TASK], [OPEN_CHECKPOINT]));
    const e = planText([crit('e-none', 'a.txt', 'six', 'passed', 'no-such')], [TASK], [OPEN_CHECKPOINT]);
    writeFileSync(join(repo, 'plans', '0005-e.md'), e);
    const parsed = loadPlan(e);
    assert.notEqual(parsed.plan, null);
    assert.ok(parsed.errors.length >= 1);

    const all = [...FIVE, { plan: '0005-e', criterion: 'e-none', file: 'a.txt' }];
    assert.deepEqual(brokenPins(repo, '', null), all);
    assert.deepEqual(brokenPins(repo, '0001-a', null), [FIVE[4], all[5]]);
    assert.deepEqual(brokenPins(repo, '', ['gone.txt']), [FIVE[2]]);
    assert.deepEqual(brokenPins(repo, '', []), []);
    assert.deepEqual(brokenPins(join(dir, 'empty'), '', null), []);

    const realReaddir = fs.readdirSync;
    let calls = 0;
    (fs as any).readdirSync = (...args: any[]) => {
      calls++;
      return (realReaddir as any)(...args).reverse();
    };
    try {
      syncBuiltinESMExports();
      assert.deepEqual(brokenPins(repo, '', null), all);
      assert.ok(calls >= 1);
    } finally {
      (fs as any).readdirSync = realReaddir;
      syncBuiltinESMExports();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pins proved: only a passed criterion pins its line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'replaced-'));
  const repo = join(dir, 'repo');
  try {
    mkdirSync(join(repo, 'plans'), { recursive: true });
    writeFileSync(join(repo, 'a.txt'), 'one\n');
    writeFileSync(join(repo, 'plans', '0001-a.md'), planText(
      [crit('unproved', 'a.txt', 'three', 'failed'), crit('proved', 'a.txt', 'four')],
      [TASK],
      [OPEN_CHECKPOINT],
    ));
    const broken = [{ plan: '0001-a', criterion: 'proved', file: 'a.txt' }];
    assert.deepEqual(brokenPins(repo, '', null), broken);
    assert.deepEqual(brokenPins(repo, '', ['a.txt']), broken);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
