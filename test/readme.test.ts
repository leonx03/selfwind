import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n')
  .split('\n');

const START = '- `selfwind start "<goal>"` writes a goal down for the queue and starts nothing itself. `selfwind queue` plans the goal, builds it, merges it and releases it.';
const QUEUE = '- `selfwind queue` carries every plan that is ready, one after the other, and plans a goal that has no plan yet. `selfwind start` and `selfwind answer` leave the building to it. Only one queue builds on this PC at a time, in whatever repo: a second one says who holds the line and exits with code 3. `selfwind queue --one` carries one plan and stops. A plan that needs an answer keeps its question and the next plan starts; a plan that stops for another reason gets the reason written down as a question.';
const ANSWER = '- `selfwind answer <plan> <question id> <text> | --accept` writes the answer to a parked question down and starts nothing itself. `selfwind queue` carries the plan on with it: an accepted merge or release question approves that step, and the answer to a parked checkpoint goes to the lead. `--accept` takes the recommendation as the answer. A question is kept in `plans/<plan id>.questions.json` and parks only its own plan.';
const ADD_PREFIX = '- `selfwind add <plan file>`';
const PLAN_PREFIX = '- `selfwind plan "<idea>" [--print]`';

test('readme start line: start writes a goal down and the queue builds it', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind start "<goal>"`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], START);
  assert.equal(readme[i + 1], QUEUE);
});

test('readme answer line: answer writes down and the queue carries the plan on', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind answer <plan> '));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], ANSWER);
  assert.ok(readme[i - 1].startsWith(ADD_PREFIX));
});

test('readme queue line: the queue carries every ready plan and plans a goal', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind queue`'));
  assert.equal(hits.length, 1);
  const i = readme.indexOf(hits[0]);
  assert.equal(hits[0], QUEUE);
  assert.ok(readme[i + 1].startsWith(PLAN_PREFIX));
});

test('readme one builder: the queue line names the lock, its exit code and --one', () => {
  const hits = readme.filter((l) => l.startsWith('- `selfwind queue`'));
  assert.equal(hits.length, 1);
  assert.ok(hits[0].includes('Only one queue builds on this PC at a time'));
  assert.ok(hits[0].includes('exits with code 3'));
  assert.ok(hits[0].includes('`selfwind queue --one` carries one plan and stops'));
});

test('readme: start --plan is named nowhere', () => {
  assert.equal(readme.some((l) => l.includes('start --plan')), false);
});
