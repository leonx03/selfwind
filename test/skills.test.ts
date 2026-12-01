import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const roles = ['lead', 'builder', 'reviewer'] as const;

function read(role: string): string {
  return readFileSync(join(root, 'skills', role, 'SKILL.md'), 'utf8');
}

function split(text: string): { front: string[]; body: string } {
  const lines = text.split('\n');
  assert.equal(lines[0], '---', 'line 1 is ---');
  const end = lines.indexOf('---', 1);
  assert.ok(end > 0, 'front matter is closed by ---');
  return { front: lines.slice(1, end), body: lines.slice(end + 1).join('\n') };
}

function firstJson(body: string): unknown {
  const match = /```json\n([\s\S]*?)\n```/.exec(body);
  assert.ok(match, 'the body has a json block');
  return JSON.parse(match[1] as string);
}

function keysOf(record: unknown): string[] {
  assert.equal(typeof record, 'object');
  assert.notEqual(record, null);
  return Object.keys(record as object).sort();
}

test('skill shape: each role has a name, a description and at most 80 lines', () => {
  for (const role of roles) {
    const text = read(role);
    const { front, body } = split(text);
    assert.equal(front.length, 2, `${role}: exactly two front matter lines`);
    assert.equal(front[0], `name: ${role}`, `${role}: name is the directory name`);
    assert.match(front[1] as string, /^description: .+/, `${role}: description on one line`);
    const description = (front[1] as string).slice('description: '.length);
    assert.ok(description.length >= 1 && description.length <= 1024, `${role}: description length`);
    assert.ok(body.trim().length > 0, `${role}: body is not empty`);
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    assert.ok(lines.length <= 80, `${role}: at most 80 lines`);
  }
});

test('skill reply: lead shows a list of questions with id, question and recommendation', () => {
  const { body } = split(read('lead'));
  const list = firstJson(body);
  assert.ok(Array.isArray(list) && list.length >= 1, 'lead: at least one question');
  for (const q of list) {
    assert.deepEqual(keysOf(q), ['id', 'question', 'recommendation'], 'lead: fields');
    for (const v of Object.values(q as object)) {
      assert.ok(typeof v === 'string' && v.length > 0, 'lead: non-empty strings');
    }
  }
});

test('skill reply: builder shows pins with id, find and replace on one line', () => {
  const { body } = split(read('builder'));
  const reply = firstJson(body) as { pins: unknown; skipped: unknown };
  assert.deepEqual(keysOf(reply), ['pins', 'skipped'], 'builder: the reply is a record with pins and skipped');
  const pins = reply.pins;
  assert.ok(Array.isArray(pins) && pins.length >= 1, 'builder: at least one pin');
  for (const p of pins) {
    assert.deepEqual(keysOf(p), ['find', 'id', 'replace'], 'builder: fields');
    for (const v of Object.values(p as object)) {
      assert.ok(typeof v === 'string' && v.length > 0 && !v.includes('\n'), 'builder: one-line non-empty strings');
    }
  }
  assert.ok(Array.isArray(reply.skipped), 'builder: skipped is a list');
  for (const line of reply.skipped as unknown[]) assert.equal(typeof line, 'string', 'builder: skipped lines are strings');
});

test('skill reply: reviewer shows a verdict object with verdict and reasons', () => {
  const { body } = split(read('reviewer'));
  const verdict = firstJson(body) as { verdict: unknown; reasons: unknown };
  assert.deepEqual(keysOf(verdict), ['reasons', 'verdict'], 'reviewer: fields');
  assert.ok(verdict.verdict === 'pass' || verdict.verdict === 'fail', 'reviewer: pass or fail');
  assert.ok(Array.isArray(verdict.reasons), 'reviewer: reasons is a list');
  for (const r of verdict.reasons as unknown[]) assert.equal(typeof r, 'string', 'reviewer: reasons are strings');
});
