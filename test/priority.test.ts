import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bugsFirst, isHighGoal, markOf, markText, priorityFile } from '../src/priority.ts';

function withDir(fn: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'priority-'));
  try {
    mkdirSync(join(root, 'plans'));
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function put(root: string, name: string, text: string): void {
  writeFileSync(join(root, 'plans', name), text);
}

test('priority marks: a bug goal with the sentence Priority: high. is a high goal, and the priority file is plans/<id>.priority', () => {
  assert.equal(isHighGoal('Bug: run fails. Priority: high.'), true);
  assert.equal(isHighGoal('Bug: run fails. Priority: high. Log: x.'), true);
  assert.equal(isHighGoal('  Bug: x Priority: high.'), true);
  assert.equal(isHighGoal('Bug: run fails.'), false);
  assert.equal(isHighGoal('Add x. Priority: high.'), false);
  assert.equal(isHighGoal('Bug: run fails. Priority: high'), false);
  assert.equal(isHighGoal('Bug: run fails. Priority: highest.'), false);
  assert.equal(isHighGoal('Bug: run fails. priority: high.'), false);
  assert.equal(isHighGoal('Bug: run fails.Priority: high.'), false);
  assert.equal(priorityFile('0001-a'), 'plans/0001-a.priority');
  assert.throws(() => priorityFile('Bad/id'));
});

test('priority mark of: the bug mark comes from the plan title or else the goal, and high comes from the priority file', () => {
  withDir((root) => {
    put(root, 'a.goal.txt', 'Bug: x.\n');
    put(root, 'b.goal.txt', 'Bug: x. Priority: high.\n');
    put(root, 'b.priority', 'high\n');
    put(root, 'c.md', '# Bug: c\n');
    put(root, 'c.priority', 'high\r\n');
    put(root, 'd.md', '# Plan d\n');
    put(root, 'd.goal.txt', 'Bug: x.\n');
    put(root, 'e.goal.txt', 'Bug: x.\n');
    put(root, 'e.priority', 'low\n');
    put(root, 'g.md', '# Plan g\n');
    put(root, 'g.priority', 'high\n');
    mkdirSync(join(root, 'plans', 'h.md'));
    mkdirSync(join(root, 'plans', 'h.priority'));
    put(root, 'h.goal.txt', 'Bug: x.\n');
    put(root, 'i.goal.txt', 'Bug: x.\n');
    put(root, 'i.priority', 'highest\n');
    put(root, 'j.goal.txt', 'Bug: x.\n');
    put(root, 'j.priority', 'not high\n');
    put(root, 'k.goal.txt', 'Bug: x.\n');
    put(root, 'k.priority', 'high priority\n');
    put(root, 'l.goal.txt', 'Bug: x.\n');
    put(root, 'l.priority', '  high  \n');

    assert.deepEqual(markOf(root, 'a'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'b'), { bug: true, high: true });
    assert.deepEqual(markOf(root, 'c'), { bug: true, high: true });
    assert.deepEqual(markOf(root, 'd'), { bug: false, high: false });
    assert.deepEqual(markOf(root, 'e'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'f'), { bug: false, high: false });
    assert.deepEqual(markOf(root, 'g'), { bug: false, high: true });
    assert.deepEqual(markOf(root, 'h'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'i'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'j'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'k'), { bug: true, high: false });
    assert.deepEqual(markOf(root, 'l'), { bug: true, high: true });

    assert.equal(markText({ bug: true, high: true }), 'bug, high');
    assert.equal(markText({ bug: true, high: false }), 'bug');
    assert.equal(markText({ bug: false, high: true }), 'high');
    assert.equal(markText({ bug: false, high: false }), '');
  });
});

test('priority order: high plans come first, and each group keeps its order', () => {
  withDir((root) => {
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      put(root, `${id}.goal.txt`, id === 'b' ? 'Bug: x.\n' : 'Add x.\n');
    }
    put(root, 'c.goal.txt', 'Bug: x. Priority: high.\n');
    put(root, 'c.priority', 'high\n');
    put(root, 'e.priority', 'high\n');
    const input = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, n: id }));
    const out = bugsFirst(root, input);
    assert.deepEqual(out.map((p) => p.id), ['c', 'e', 'a', 'b', 'd']);
    assert.deepEqual(input.map((p) => p.id), ['a', 'b', 'c', 'd', 'e']);
    assert.equal(out[0], input[2]);
    assert.deepEqual(bugsFirst(root, []), []);
  });
});
