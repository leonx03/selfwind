import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRECTION_SHAPE, checkDirection, choicesOf, directionOf, directionText } from '../src/direction.ts';
import type { Direction } from '../src/direction.ts';

const example = JSON.parse(readFileSync(new URL('./fixtures/direction.json', import.meta.url), 'utf8'));
// A fresh copy of the example, loosely typed so a test can break one field on purpose.
const fresh = (): any => JSON.parse(JSON.stringify(example));

// Puts the edit into a copy of the example and checks that an error starts with the path.
function refuses(edit: (d: any) => void, path: string): void {
  const d = fresh();
  edit(d);
  const errs = checkDirection(d);
  assert.ok(errs.some((e) => e.startsWith(path)), `expected an error at ${path}, got ${JSON.stringify(errs)}`);
}

const SHAPE = [
  'The direction is one JSON object. Only title and summary are required; leave out a block you have nothing for. No other key is allowed.',
  '- "title": the idea in at most 8 words. The whole title is at most 80 characters.',
  '- "labels": {"bug": true or false, "plans": the number of plans it becomes, 1 to 9}.',
  '- "idea": the owner\'s own words, as they wrote them, with their line breaks, at most 300 characters. Cut a longer idea at a word and end it with "…".',
  '- "summary": what changes and why, in at most 2 sentences and at most 400 characters.',
  '- "beforeAfter": {"before": picture, "after": picture}, the screen or the flow now and after. A picture is {"label": text, "lanes": 1 to 4 of {"name": text, "cards": 0 to 6 of {"text": at most 40 characters, "state": "idle", "run" or "wrong", "progress": {"done": 0 to total, "total": 1 to 9}, which is optional}}}.',
  '- "in": what the change covers, 1 to 8 lines.',
  '- "out": what it leaves alone, each with its reason, 1 to 8 lines.',
  '- "doneWhen": what the owner runs or sees when it is done, 1 to 8 lines.',
  '- "openPoints": what you do not know, 1 to 6 of {"question": text, "options": 2 to 4 short answers of at most 60 characters each, "recommended": the index from 0 of the option you advise}.',
  '- "evidence": code refs such as src/status.ts:80 and commits such as commit 1a5defb, 1 to 12, each at most 80 characters.',
  '- "parts": only for an idea too big for one plan: the goals it becomes, 2 to 9 lines, in build order.',
  'Every text except idea is one line and in English, with code names in backticks.',
  'A text is at most 300 characters, unless its own line names another limit.',
];

const EXPECTED_TEXT = [
  'Only the plan being built stands in Building',
  'bug, 1 plan',
  'Your idea: "after answering a question a plan goes straight back to building even when one is already there"',
  'After an answer, a parked plan jumps to Building, even when the builder is busy with another plan. The queue itself still builds one at a time; only the lane is wrong.',
  '',
  'Now: 3 answers, 4 in Building',
  '  READY: none',
  '  BUILDING: #44 building (running), #40 waiting (wrong), #39 waiting (wrong), #38 waiting (wrong)',
  'After: 1 in Building, 3 in Ready',
  '  READY: #40 2/3, #39 1/2, #38 1/3',
  '  BUILDING: #44 building (running)',
  '',
  'In:',
  '  + The lane follows the builder: Building means the builder line names this plan (src/board.ts:91)',
  '  + A waiting card with a branch shows its checkpoint progress',
  '  + Test: 3 plans with a branch, builder on 1, gives 1 Building and 2 Ready',
  '',
  'Out:',
  '  - Queue order and one at a time: already right',
  '  - answer and boardAnswer: they only write and wake',
  '  - Which resumed plan the queue picks: bugs first, unchanged',
  '',
  'Done when:',
  '  [ ] You answer 3 parked plans while 1 builds',
  '  [ ] Exactly 1 card stays in Building, the 3 others in Ready',
  '  [ ] When the builder finishes, the next card moves to Building',
  '',
  'Open points (the planner decides, unless you pick):',
  '  1. Should selfwind status make the same split, or only the board?',
  '     * Board only (recommended)',
  '     - Both',
  '  2. How does a Ready card show it is half built?',
  '     * Progress bar (recommended)',
  '     - A label resumes',
  '',
  'Evidence: src/status.ts:80, src/board.ts:91, src/cmd/queue.ts:109, commit 1a5defb',
];

test('direction blocks: DIRECTION_SHAPE holds the shape line for line', () => {
  assert.deepEqual([...DIRECTION_SHAPE], SHAPE);
});

test('direction blocks: the example passes and comes back equal', () => {
  assert.deepEqual(checkDirection(fresh()), []);
  const r = directionOf(JSON.stringify(example));
  assert.deepEqual('direction' in r ? r.direction : null, example);
});

test('direction blocks: a title and a summary alone pass', () => {
  assert.deepEqual(checkDirection({ title: 'Short idea', summary: 'It changes one thing.' }), []);
});

test('direction blocks: a missing title or summary is refused', () => {
  assert.ok(checkDirection({ summary: 'It changes one thing.' }).includes('title is missing'));
  assert.ok(checkDirection({ title: 'Short idea' }).includes('summary is missing'));
  assert.deepEqual(checkDirection({}), ['title is missing', 'summary is missing']);
});

test('direction blocks: chart at the top and an extra lane key are refused as unknown keys', () => {
  refuses((d) => { d.chart = { bars: [] }; }, 'unknown key: chart');
  refuses((d) => { d.beforeAfter.before.lanes[0].color = 'red'; }, 'unknown key: beforeAfter.before.lanes[0].color');
});

test('direction limits: a title has at most 8 words and 80 characters', () => {
  refuses((d) => { d.title = 'one two three four five six seven eight nine'; }, 'title');
  const long = [...Array(7).fill('x'.repeat(10)), 'y'.repeat(4)].join(' ');
  assert.equal(long.length, 81);
  refuses((d) => { d.title = long; }, 'title');
});

test('direction limits: a summary has at most 2 sentences and 400 characters', () => {
  refuses((d) => { d.summary = 'One. Two. Three.'; }, 'summary');
  refuses((d) => { d.summary = 'a'.repeat(401); }, 'summary');
});

test('direction limits: text lines are non-empty, one line and at most 300 characters', () => {
  refuses((d) => { d.in[0] = '  '; }, 'in[0]');
  refuses((d) => { d.in[0] = 'a'.repeat(301); }, 'in[0]');
  refuses((d) => { d.in[0] = 'one\ntwo'; }, 'in[0]');
});

test('direction limits: list sizes hold for in, openPoints, evidence and parts', () => {
  refuses((d) => { d.in = []; }, 'in');
  refuses((d) => { d.in = Array(9).fill('a'); }, 'in');
  refuses((d) => { d.openPoints = Array(7).fill(d.openPoints[0]); }, 'openPoints');
  refuses((d) => { d.evidence = Array(13).fill('src/a.ts:1'); }, 'evidence');
  refuses((d) => { d.parts = ['a']; }, 'parts');
  refuses((d) => { d.parts = Array(10).fill('a'); }, 'parts');
});

test('direction limits: a picture has 1 to 4 lanes and a lane has at most 6 cards', () => {
  refuses((d) => { d.beforeAfter.before.lanes = []; }, 'beforeAfter.before.lanes');
  refuses((d) => { d.beforeAfter.before.lanes = Array(5).fill(d.beforeAfter.before.lanes[0]); }, 'beforeAfter.before.lanes');
  refuses((d) => { d.beforeAfter.after.lanes[0].cards = Array(7).fill(d.beforeAfter.after.lanes[0].cards[0]); }, 'beforeAfter.after.lanes[0].cards');
});

test('direction limits: a card has text of at most 40 characters and a state of idle, run or wrong', () => {
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].text = 'a'.repeat(41); }, 'beforeAfter.after.lanes[0].cards[0].text');
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].state = 'done'; }, 'beforeAfter.after.lanes[0].cards[0].state');
});

test('direction limits: card progress has done from 0 to total and total from 1 to 9', () => {
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].progress = { done: 4, total: 3 }; }, 'beforeAfter.after.lanes[0].cards[0].progress.done');
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].progress = { done: 0, total: 0 }; }, 'beforeAfter.after.lanes[0].cards[0].progress.total');
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].progress = { done: 0, total: 10 }; }, 'beforeAfter.after.lanes[0].cards[0].progress.total');
  refuses((d) => { d.beforeAfter.after.lanes[0].cards[0].progress = { done: 1.5, total: 3 }; }, 'beforeAfter.after.lanes[0].cards[0].progress.done');
});

test('direction limits: an open point has 2 to 4 options of at most 60 characters, and a recommended index inside them', () => {
  refuses((d) => { d.openPoints[0].options = ['Only one']; }, 'openPoints[0].options');
  refuses((d) => { d.openPoints[0].options = ['a', 'b', 'c', 'd', 'e']; }, 'openPoints[0].options');
  refuses((d) => { d.openPoints[0].options[0] = 'a'.repeat(61); }, 'openPoints[0].options[0]');
  refuses((d) => { d.openPoints[0].recommended = 2; }, 'openPoints[0].recommended');
});

test('direction limits: an evidence item has at most 80 characters', () => {
  refuses((d) => { d.evidence[0] = 'a'.repeat(81); }, 'evidence[0]');
});

test('direction limits: labels hold bug as true or false and plans from 1 to 9, with no other key', () => {
  refuses((d) => { d.labels.plans = 0; }, 'labels.plans');
  refuses((d) => { d.labels.bug = 'yes'; }, 'labels.bug');
  refuses((d) => { d.labels = { bug: true }; }, 'labels.plans is missing');
  refuses((d) => { d.labels.x = 1; }, 'unknown key: labels.x');
});

test('direction reply: the last fenced json block is read, after some text', () => {
  const reply = `Here is the direction.\n\`\`\`json\n{}\n\`\`\`\nAnd a corrected one:\n\`\`\`json\n${JSON.stringify(example)}\n\`\`\`\n`;
  const r = directionOf(reply);
  assert.deepEqual('direction' in r ? r.direction : null, example);
});

test('direction reply: a bare json reply is read', () => {
  const r = directionOf(`  ${JSON.stringify(example)}  `);
  assert.deepEqual('direction' in r ? r.direction : null, example);
});

test('direction reply: a markdown reply does not parse and a blank reply is empty', () => {
  assert.deepEqual(directionOf('## Title\n- **bold** `code`'), { error: 'the json does not parse' });
  assert.deepEqual(directionOf('   \n  '), { error: 'the reply is empty' });
});

test('direction reply: a json block with no closing fence is not closed', () => {
  const reply = `Text\n\`\`\`json\n${JSON.stringify(example)}\n`;
  assert.deepEqual(directionOf(reply), { error: 'the json block is not closed' });
});

test('direction reply: an empty object in a fenced block gives both missing errors', () => {
  assert.deepEqual(directionOf('```json\n{}\n```'), { error: 'title is missing; summary is missing' });
});

test('direction text: the example gives the exact expected text with no backtick and no bold marks', () => {
  const text = directionText(example as Direction);
  assert.equal(text, EXPECTED_TEXT.join('\n'));
  assert.ok(!text.includes('`'));
  assert.ok(!text.includes('**'));
});

test('direction text: a direction of only title and summary gives two lines', () => {
  assert.deepEqual(directionText({ title: 'Short idea', summary: 'It changes one thing.' }).split('\n'), [
    'Short idea',
    'It changes one thing.',
  ]);
});

test('direction text: the labels line says plans and bug as the owner reads them', () => {
  const base = { title: 'T', summary: 'S.' };
  assert.equal(directionText({ ...base, labels: { bug: false, plans: 3 } }).split('\n')[1], '3 plans');
  assert.equal(directionText({ ...base, labels: { bug: true, plans: 2 } }).split('\n')[1], 'bug, 2 plans');
});

test('direction text: parts end the text after one empty line', () => {
  const lines = directionText({ title: 'T', summary: 'S.', parts: ['a', 'b'] }).split('\n');
  assert.deepEqual(lines.slice(-4), ['', 'Parts:', '  1. a', '  2. b']);
});

test('direction choices: picks come back sorted by point with their texts', () => {
  const r = choicesOf(example as Direction, [
    { point: 1, option: 0 },
    { point: 0, option: 1 },
  ]);
  assert.deepEqual(r, {
    choices: [
      { question: 'Should `selfwind status` make the same split, or only the board?', option: 'Both' },
      { question: 'How does a Ready card show it is half built?', option: 'Progress bar' },
    ],
  });
});

test('direction choices: an option past its point, a point twice, an unknown point, an extra key and a non-list are refused', () => {
  const d = example as Direction;
  assert.deepEqual(choicesOf(d, [{ point: 0, option: 2 }]), { error: 'choice 1: open point 0 has no option 2' });
  assert.deepEqual(choicesOf(d, [{ point: 0, option: 0 }, { point: 0, option: 1 }]), { error: 'choice 2: open point 0 is picked twice' });
  assert.deepEqual(choicesOf(d, [{ point: 5, option: 0 }]), { error: 'choice 1: no open point 5' });
  assert.deepEqual(choicesOf(d, [{ point: 0, option: 0, x: 1 }]), { error: 'choice 1 must be {point, option}' });
  assert.deepEqual(choicesOf(d, {}), { error: 'choices must be a list' });
});

test('direction choices: a point or option that is not a whole number is refused as a bad shape', () => {
  const d = example as Direction;
  assert.deepEqual(choicesOf(d, [{ point: 0.5, option: 0 }]), { error: 'choice 1 must be {point, option}' });
  assert.deepEqual(choicesOf(d, [{ point: '0', option: 0 }]), { error: 'choice 1 must be {point, option}' });
});

const LINES = JSON.parse(readFileSync(new URL('./fixtures/direction-lines.json', import.meta.url), 'utf8'));

test('direction idea lines: an idea with line breaks passes the check and a reply keeps them', () => {
  assert.deepEqual(checkDirection(LINES), []);
  const d = fresh();
  d.idea = 'first line\nsecond line\n\nlast line';
  assert.deepEqual(checkDirection(d), []);
  d.idea = 'a\r\nb';
  assert.deepEqual(checkDirection(d), []);
  d.idea = 'a\rb';
  assert.deepEqual(checkDirection(d), []);
  const r = directionOf('```json\n' + JSON.stringify(LINES) + '\n```');
  assert.deepEqual('direction' in r ? r.direction : null, LINES);
  assert.ok(('direction' in r ? r.direction.idea : '').includes('\n'));
});

test('direction idea blank: an idea of nothing but spaces and line breaks is refused', () => {
  for (const idea of ['', '   ', '\n', ' \r\n\t\n ']) {
    const d = fresh();
    d.idea = idea;
    assert.ok(checkDirection(d).includes('idea is empty'), `idea ${JSON.stringify(idea)}`);
  }
  const d = fresh();
  d.idea = 5;
  assert.ok(checkDirection(d).includes('idea must be text'));
});

test('direction idea cap: an idea is at most 300 characters, line breaks counted', () => {
  const d = fresh();
  d.idea = 'a'.repeat(149) + '\n' + 'b'.repeat(150);
  assert.equal(d.idea.length, 300);
  assert.deepEqual(checkDirection(d), []);
  d.idea = 'a'.repeat(149) + '\n' + 'b'.repeat(151);
  assert.ok(checkDirection(d).includes('idea is longer than 300 characters'));
});

test('direction one line: every text but idea is refused when it holds a line break', () => {
  const cases: [string, (d: any) => void][] = [
    ['title', (d) => { d.title = 'a\nb'; }],
    ['summary', (d) => { d.summary = 'a\nb'; }],
    ['beforeAfter.before.label', (d) => { d.beforeAfter.before.label = 'a\nb'; }],
    ['beforeAfter.before.lanes[1].name', (d) => { d.beforeAfter.before.lanes[1].name = 'a\nb'; }],
    ['beforeAfter.before.lanes[1].cards[0].text', (d) => { d.beforeAfter.before.lanes[1].cards[0].text = 'a\nb'; }],
    ['in[0]', (d) => { d.in[0] = 'a\nb'; }],
    ['out[0]', (d) => { d.out[0] = 'a\nb'; }],
    ['doneWhen[0]', (d) => { d.doneWhen[0] = 'a\nb'; }],
    ['openPoints[0].question', (d) => { d.openPoints[0].question = 'a\nb'; }],
    ['openPoints[0].options[0]', (d) => { d.openPoints[0].options[0] = 'a\nb'; }],
    ['evidence[0]', (d) => { d.evidence[0] = 'a\nb'; }],
    ['parts[0]', (d) => { d.parts = ['a\nb', 'c']; }],
    ['in[0]', (d) => { d.in[0] = 'a\rb'; }],
  ];
  for (const [path, edit] of cases) {
    const d = fresh();
    edit(d);
    assert.ok(checkDirection(d).includes(`${path} must be one line`), `path ${path}`);
  }
});

test('direction idea shape: DIRECTION_SHAPE says every text but idea is one line', () => {
  assert.equal(DIRECTION_SHAPE.length, 14);
  assert.ok(DIRECTION_SHAPE.includes('- "idea": the owner\'s own words, as they wrote them, with their line breaks, at most 300 characters. Cut a longer idea at a word and end it with "…".'));
  assert.ok(DIRECTION_SHAPE.includes('Every text except idea is one line and in English, with code names in backticks.'));
  assert.ok(!DIRECTION_SHAPE.includes('Every text is one line, in English except idea, with code names in backticks.'));
});

type Seg = string | number;
const pathOf = (segs: Seg[]): string => segs.reduce<string>(
  (acc, s) => (typeof s === 'number' ? `${acc}[${s}]` : acc === '' ? s : `${acc}.${s}`),
  '',
);
const valueAt = (root: any, segs: Seg[]): any => segs.reduce((v, s) => v[s], root);
// A deep copy of root with the value put at segs.
const withAt = (root: any, segs: Seg[], value: unknown): any => {
  const copy = JSON.parse(JSON.stringify(root));
  const parent = valueAt(copy, segs.slice(0, -1));
  parent[segs[segs.length - 1]] = value;
  return copy;
};
// Every text, number and non-empty list of a direction, by its path segments.
function walk(v: unknown, segs: Seg[], found: Seg[][]): void {
  if (Array.isArray(v)) {
    if (v.length > 0) found.push(segs);
    v.forEach((x, i) => walk(x, [...segs, i], found));
  } else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) walk((v as any)[k], [...segs, k], found);
  } else found.push(segs);
}

test('shape in step: every limit the check reports stands in the shape line of its key', () => {
  const full: any = { ...fresh(), parts: ['a', 'b'] };
  assert.deepEqual(checkDirection(full), []);
  const lineOf = (key: string): string => {
    const lines = DIRECTION_SHAPE.filter((l) => l.startsWith(`- "${key}":`));
    assert.equal(lines.length, 1, `one shape line for ${key}`);
    return lines[0];
  };
  const general = DIRECTION_SHAPE.filter((l) => !l.startsWith('- "'));
  const probe = (segs: Seg[], value: unknown): { at: string; errs: string[]; err: string } => {
    const at = pathOf(segs);
    const errs = checkDirection(withAt(full, segs, value));
    const err = errs.find((e) => e.startsWith(`${at} `));
    assert.ok(err, `expected an error at ${at}, got ${JSON.stringify(errs)}`);
    return { at, errs, err };
  };
  const found: Seg[][] = [];
  walk(full, [], found);
  let probes = 0;
  for (const segs of found) {
    const at = pathOf(segs);
    const key = at.split(/[.[]/)[0];
    const last = segs[segs.length - 1];
    const v = valueAt(full, segs);
    if (Array.isArray(v)) {
      const r = probe(segs, Array(100).fill(v[0]));
      const m = /must have (\d+) to (\d+) items$/.exec(r.err);
      assert.ok(m, `list error of ${at}: ${r.err}`);
      assert.ok(lineOf(key).includes(`${m[1]} to ${m[2]}`), `${key} shape must name ${m[1]} to ${m[2]}`);
      probes++;
    } else if (typeof v === 'string') {
      if (last === 'state') continue;
      const r = probe(segs, 'a'.repeat(5000));
      const m = /is longer than (\d+) characters$/.exec(r.err);
      assert.ok(m, `text error of ${at}: ${r.err}`);
      const phrase = `at most ${m[1]} characters`;
      assert.ok(lineOf(key).includes(phrase) || general.some((l) => l.includes(phrase)), `${key} shape must name ${phrase}`);
      probes++;
      if (at === 'title') {
        const w = probe(segs, Array(40).fill('a').join(' '));
        const n = /has more than (\d+) words$/.exec(w.err);
        assert.ok(n, `word error of title: ${w.err}`);
        assert.ok(lineOf('title').includes(`at most ${n[1]} words`), `title shape must name ${n[1]} words`);
        probes++;
      }
      if (at === 'summary') {
        const s = probe(segs, Array(20).fill('A.').join(' '));
        const n = /has more than (\d+) sentences$/.exec(s.err);
        assert.ok(n, `sentence error of summary: ${s.err}`);
        assert.ok(lineOf('summary').includes(`at most ${n[1]} sentences`), `summary shape must name ${n[1]} sentences`);
        probes++;
      }
    } else if (typeof v === 'number' && last !== 'recommended') {
      const r = probe(segs, 1000);
      const m = /must be an integer from (.+)$/.exec(r.err);
      assert.ok(m, `number error of ${at}: ${r.err}`);
      assert.ok(lineOf(key).includes(m[1]), `${key} shape must name ${m[1]}`);
      probes++;
    }
  }
  assert.ok(probes > 0);
});

test('direction idea text: a multi-line idea prints as indented lines under Your idea:', () => {
  const expected = [
    'Keep the lines of a typed idea',
    '1 plan',
    'Your idea:',
    '  the board squashes my idea into one line',
    '  keep my lines as I typed them',
    '  - in the direction card',
    '  - in the terminal',
    'An idea typed over several lines keeps its lines in the direction. Only the idea may hold line breaks.',
    '',
    'Done when:',
    '  [ ] The direction card shows the idea line by line',
  ];
  assert.equal(directionText(LINES as Direction), expected.join('\n'));
  assert.deepEqual(directionText({ title: 'T', summary: 'S.', idea: 'a\r\nb  ' }).split('\n'), ['T', 'Your idea:', '  a', '  b', 'S.']);
  assert.deepEqual(directionText({ title: 'T', summary: 'S.', idea: 'a\rb\nc' }).split('\n'), ['T', 'Your idea:', '  a', '  b', '  c', 'S.']);
});
