import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Role, SessionResult } from '../src/adapters/claude-code.ts';
import { checkActions, planActions } from '../src/actions.ts';
import type { Action } from '../src/actions.ts';
import { readQuestions, writeQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { queueAll } from '../src/cmd/queue.ts';
import { carry } from '../src/cmd/start.ts';
import type { Deps } from '../src/cmd/start.ts';
import { runPlan } from '../src/run.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';
import { parseActions, parsePins, parseSkipped } from '../src/verdict.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FENCE = '```';
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const ONE_LEVEL: [string, string][] = [['haiku', 'low']];
const OK_SUITE = [process.execPath, '-e', 'process.exit(0)'];
const PIN = { id: 't1-run', find: 'return 1;', replace: 'return 2;' };
// The action of every test. It is never run: a test only reads what selfwind writes for it.
const ACTION: Action = {
  id: 'first-publish',
  what: 'Publish the package to npm for the first time.',
  why: 'Only the owner of the npm account can log in to it.',
  steps: [{ kind: 'run', command: ['npm', 'login'], login: true }, { kind: 'run', command: ['npm', 'logout'], logout: true }],
};

interface Call { role: Role; task: string; cwd: string; prompt: string; seat: string; deadlineMs: number }

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

// A plan of one checkpoint c1 and one task `task` with its criterion, as the queue tests write it.
function planFor(task: string): string {
  const tasks = [{ id: task, checkpoint: 'c1', title: `Task ${task}`, owns: [`src/${task}.js`, `test/${task}.test.js`], waits: [], why: 'test' }];
  const cps = [{ id: 'c1', title: 'Checkpoint c1', delivers: 'x', use: ['node', '-e', 'process.exit(0)'], status: 'open', commit: null, evidence: null }];
  const criteria = [{
    id: `${task}-run`, task, claim: 'returns one',
    test: ['node', '--test', '--test-name-pattern', `${task} returns`, `test/${task}.test.js`],
    mutation: { file: `src/${task}.js`, intent: 'return two', find: '', replace: '' },
    status: 'failed', evidence: null,
  }];
  return [
    `# Plan ${task}`, '## Goal', '', 'Test goal.', '', '## Read first', '', 'Nothing.', '',
    '## Tasks', '', json(tasks), '', '## Checkpoints', '', json(cps), '',
    '## How it runs', '', 'Test.', '', '## The proof', '', json(criteria), '',
    '## Review and hand over', '', 'Test.', '',
  ].join('\n');
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-action-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.name', 'test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  const all = { '.gitignore': '.selfwind/\n', 'package.json': '{"type":"module"}\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

async function withRepo(files: Record<string, string>, body: (root: string) => Promise<void>): Promise<void> {
  const root = makeRepo(files);
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// The config of the carry, and the same values as the repo's config file, which ship reads.
function settings(): { config: Config; files: Record<string, string> } {
  const config: Config = { ...defaults(), ladder: ONE_LEVEL, suite: OK_SUITE };
  const file = { ladder: config.ladder, suite: config.suite, gates: config.gates, release: config.release };
  return { config, files: { 'selfwind.config.json': `${JSON.stringify(file, null, 2)}\n` } };
}

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function verdict(pass: boolean, reasons: string[]): string {
  return `${FENCE}json\n${JSON.stringify({ verdict: pass ? 'pass' : 'fail', reasons })}\n${FENCE}`;
}

function writeBuild(cwd: string, task: string, value: number): void {
  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(cwd, 'test'), { recursive: true });
  writeFileSync(join(cwd, 'src', `${task}.js`), `export function run() {\n  return ${value};\n}\n`);
  writeFileSync(join(cwd, 'test', `${task}.test.js`),
    `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n`
    + `import { run } from '../src/${task}.js';\n\ntest('${task} returns one', () => {\n  assert.equal(run(), 1);\n});\n`);
}

// A builder that builds its task correctly, pins it, and names the action when `named` is true.
function buildWith(c: Call, named: boolean): SessionResult {
  writeBuild(c.cwd, c.task, 1);
  const record: Record<string, unknown> = { pins: [{ id: `${c.task}-run`, find: 'return 1;', replace: 'return 2;' }], skipped: [] };
  if (named) record.actions = [ACTION];
  return reply(json(record));
}

// Records each session and answers by role: the builder by `build`, the reviewer with a pass, the lead with nothing.
function fakeStart(calls: Call[], build: (c: Call) => SessionResult): Start {
  return async (o) => {
    const task = o.role === 'builder' ? (/# Builder brief: (\S+)/.exec(o.prompt)?.[1] ?? '') : '';
    const c: Call = { role: o.role, task, cwd: o.cwd, prompt: o.prompt, seat: o.seat.name, deadlineMs: o.deadlineMs };
    calls.push(c);
    if (o.role === 'builder') return build(c);
    if (o.role === 'reviewer') return reply(verdict(true, []));
    return reply('no plan here');
  };
}

test('reply actions: the actions of a builder reply are read, one that breaks a rule or repeats an id is dropped, at most 5 are kept, nothing throws, and the pins and the skipped lines read as before', () => {
  const broken = { ...ACTION, id: 'broken', steps: [] };
  const twin = { ...ACTION, what: 'A second text under the same id.' };
  const many = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((id) => ({ ...ACTION, id }));

  assert.deepEqual(parseActions(JSON.stringify({ pins: [], skipped: [], actions: [ACTION] })), [ACTION]);
  assert.deepEqual(parseActions(json({ pins: [], skipped: [], actions: [broken, ACTION] })), [ACTION]);
  assert.deepEqual(parseActions(json({ pins: [], skipped: [], actions: [ACTION, twin] })), [ACTION]);
  assert.deepEqual(parseActions(json({ pins: [], skipped: [], actions: many })), many.slice(0, 5));

  assert.deepEqual(parseActions(JSON.stringify([PIN])), []);
  assert.deepEqual(parseActions(JSON.stringify({ pins: [PIN], skipped: [] })), []);
  assert.deepEqual(parseActions('Built the task, no reply here.'), []);
  for (const bad of [undefined, 3, {}, null]) assert.deepEqual(parseActions(bad as string), []);

  const text = `Built.\n${json({ pins: [PIN], skipped: ['left out the docs'], actions: [ACTION] })}\n`;
  assert.deepEqual(parsePins(text, ['t1-run']), [PIN]);
  assert.deepEqual(parseSkipped(text), ['left out the docs']);
  assert.deepEqual(parseActions(text), [ACTION]);
});

test('builder finds: an action a builder names becomes one question while the build goes on', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/a1.md': planFor('a1') }, async (root) => {
    const calls: Call[] = [];
    const lines: string[] = [];
    const r = await runPlan({
      root, planFile: 'plans/a1.md', start: fakeStart(calls, (c) => buildWith(c, true)), seats: SEAT,
      config: { ...defaults(), ladder: ONE_LEVEL }, sleep: async () => {}, log: (line) => { lines.push(line); },
    });
    assert.deepEqual(r, { state: 'done' });
    const asked = readQuestions(root, 'a1');
    assert.deepEqual(asked.map((q) => q.id), ['action-first-publish']);
    assert.equal(asked[0].recommendation, 'script it');
    assert.deepEqual(asked[0].action, ACTION);
    assert.ok(lines.includes('c1 action first-publish'), lines.join('\n'));
  });

  // A question that is there already is not asked again, so a rebuild of the task asks nothing twice.
  await withRepo({ ...s.files, 'plans/a1.md': planFor('a1') }, async (root) => {
    const before = { id: 'action-first-publish', question: 'Earlier question.', recommendation: 'script it', answer: null, asked_at: 1, answered_at: null };
    writeQuestions(root, 'a1', [before]);
    const lines: string[] = [];
    const r = await runPlan({
      root, planFile: 'plans/a1.md', start: fakeStart([], (c) => buildWith(c, true)), seats: SEAT,
      config: { ...defaults(), ladder: ONE_LEVEL }, sleep: async () => {}, log: (line) => { lines.push(line); },
    });
    assert.deepEqual(r, { state: 'done' });
    assert.deepEqual(readQuestions(root, 'a1'), [before]);
    assert.ok(!lines.some((line) => line.includes(' action ')), lines.join('\n'));
  });
});

test('found parks: a plan whose builder named an action parks before its ship, and the queue carries the next plan', async () => {
  const s = settings();
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1'), 'plans/b.md': planFor('b1') }, async (root) => {
    const calls: Call[] = [];
    const deps: Deps = {
      start: fakeStart(calls, (c) => buildWith(c, c.task === 'a1')), seats: SEAT, config: s.config,
      sleep: async () => {}, log: () => {},
    };
    const result = await queueAll({ root, ...deps });
    assert.deepEqual(result, [{ plan: 'a', state: 'parked' }, { plan: 'b', state: 'shipped' }]);
    assert.deepEqual(readQuestions(root, 'a').map((q) => q.id), ['action-first-publish']);
    assert.ok(calls.some((c) => c.role === 'builder' && c.task === 'b1'), 'the next plan was built');
  });

  // Alone, the plan parks before its ship: carry gives the parked state with the action question, and main does not move.
  await withRepo({ ...s.files, 'plans/a.md': planFor('a1') }, async (root) => {
    const deps: Deps = {
      start: fakeStart([], (c) => buildWith(c, true)), seats: SEAT, config: s.config,
      sleep: async () => {}, log: () => {},
    };
    const main = git(root, ['rev-parse', 'HEAD']).trim();
    const parked = await carry({ root, planId: 'a', ...deps });
    assert.equal(parked.state, 'parked');
    assert.deepEqual(parked.state === 'parked' ? parked.questions.map((q) => q.id) : [], ['action-first-publish']);
    assert.equal(git(root, ['rev-parse', 'HEAD']).trim(), main, 'main stays where it was');
  });
});

test('lead names: the lead skill says how a plan names its manual actions', () => {
  const text = readFileSync(new URL('../skills/lead/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = text.indexOf('\n## Plan rules\n');
  assert.ok(at > 0, 'the section Plan rules is there');
  const head = text.slice(0, at);
  assert.ok(head.includes('A step that only a human can do'));
  assert.ok(head.includes('A step is `run`'));
  assert.ok(head.includes('Mark a run step that cannot be undone'));

  const block = /\n```actions\n(.+)\n```\n\nA step is `run`/.exec(head);
  assert.ok(block !== null, 'the block opens with three backticks and actions, and stands before the paragraph of the steps');
  const data: unknown = JSON.parse(block[1]);
  assert.deepEqual(checkActions(data), []);

  const plan = ['# Plan p1', '## Goal', '', 'Test goal.', '', '## How it runs', '', 'Run it.', '', '```actions', block[1], '```', '', '## The proof', ''].join('\n');
  assert.deepEqual(planActions(plan), { actions: data, errors: [] });
});
