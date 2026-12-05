import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bodyOf, opening } from '../src/cmd/plan.ts';
import { boardOpening, goalsPrompt } from '../src/intake.ts';
import { loadPrinciples, principlesIndex } from '../src/principles.ts';
import { skillBody } from '../src/run.ts';
import { removeDir } from './fixtures/rm.ts';

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The length of the builder skill body at commit c6bd93e, measured as skillBody reads a body without the index.
const BUILDER_SKILL_BEFORE = 4567; // git show c6bd93e:skills/builder/SKILL.md

const skillOf = (role: string): string => bodyOf(readFileSync(join(SELFWIND, 'skills', role, 'SKILL.md'), 'utf8'));
const planSkill = (): string => readFileSync(join(SELFWIND, 'skills', 'plan', 'SKILL.md'), 'utf8');

test('principles brief: skillBody of lead, builder and reviewer is the skill body, an empty line and the principles index', () => {
  for (const role of ['lead', 'builder', 'reviewer'] as const) {
    const body = readFileSync(join(SELFWIND, 'skills', role, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n').split('\n');
    let seen = 0;
    let start = -1;
    for (let i = 0; i < body.length; i++) if (body[i] === '---' && ++seen === 2) { start = i + 1; break; }
    const text = body.slice(start).join('\n').trim();
    assert.equal(skillBody(role), `${text}\n\n${principlesIndex()}`, role);
  }
});

test('principles brief body: no skill text of any role holds the body of a principle', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'sw-brief-'));
  try {
    const texts = [
      skillBody('lead'), skillBody('builder'), skillBody('reviewer'),
      opening(tempRoot, 'an idea'), boardOpening('/repo/x', 'an idea'),
    ];
    for (const p of loadPrinciples()) {
      const lines = p.body.split('\n');
      const title = lines[0].startsWith('# ') ? 1 : 0;
      const line = lines.slice(title).map((l) => l.trim()).find((l) => l !== '');
      assert.ok(line, `principle ${p.name} has no body line`);
      for (const t of texts) assert.ok(!t.includes(line), `${p.name} body line is in a skill text`);
    }
  } finally {
    removeDir(tempRoot);
  }
});

test('principles brief plan: the opening of a plan session holds the index between the plan skill and the session brief', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'sw-brief-'));
  try {
    const text = opening(tempRoot, 'an idea');
    assert.ok(text.startsWith(`${bodyOf(planSkill())}\n\n${principlesIndex()}\n\n# Session brief\n`), text.slice(0, 200));
  } finally {
    removeDir(tempRoot);
  }
});

test('principles brief intake: the board opening and the goals prompt of an intake hold the index after the plan skill', () => {
  const prefix = `${bodyOf(planSkill())}\n\n${principlesIndex()}\n\n`;
  assert.ok(boardOpening('/repo/x', 'an idea').startsWith(prefix));
  assert.ok(goalsPrompt('/repo/x', 'Add a thing', 'Goal: a', null).startsWith(prefix));
});

test('principles shorter: the builder skill with the index is shorter than the builder skill of commit c6bd93e', () => {
  assert.ok(skillBody('builder').length < BUILDER_SKILL_BEFORE, `${skillBody('builder').length}`);
});
