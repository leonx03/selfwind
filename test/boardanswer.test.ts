import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionsFile, readQuestions, writeQuestions } from '../src/align.ts';
import type { Question } from '../src/align.ts';
import type { Action } from '../src/actions.ts';
import { ledgerFile, read } from '../src/ledger.ts';
import { answer } from '../src/cmd/answer.ts';
import { boardAnswer } from '../src/boardanswer.ts';
import { writeRepos } from '../src/repos.ts';
import { replacedOf } from '../src/replaced.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const SHAPE = 'the request names repo, plan, question and either accept or text';

const dirs: string[] = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function fresh(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
}

const q = (id: string, recommendation = 'yes', extra: Partial<Question> = {}): Question => ({
  id, question: `Q ${id}?`, recommendation, answer: null, asked_at: 1, answered_at: null, ...extra,
});

// Repo X is listed in the home; twin Y is the same kind of directory and is not listed.
// Both hold the same plans/a.questions.json.
function world(questions: Question[]): { home: string; x: string; y: string } {
  const home = fresh('sw-board-home-');
  const x = fresh('sw-board-x-');
  const y = fresh('sw-board-y-');
  writeRepos([{ path: x, branch: 'main' }], home);
  writeQuestions(x, 'a', questions);
  writeQuestions(y, 'a', questions);
  return { home, x, y };
}

function cliAt(cwd: string, home: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

// Questions with answered_at at 0, so a board answer and a command answer compare equal.
const norm = (root: string) => readQuestions(root, 'a').map((x) => ({ ...x, answered_at: x.answered_at === null ? null : 0 }));
const ledgerOf = (root: string) => read(ledgerFile(root)).map((e) => ({ ...e, at: 0 })) as Array<Record<string, unknown>>;

const deploy: Action = {
  id: 'deploy',
  what: 'Deploy the site',
  why: 'Only the owner can deploy.',
  steps: [
    { kind: 'run', command: ['echo', 'hi'] },
    { kind: 'open', url: 'https://example.invalid/x', fill: [] },
  ],
};

test('board answer same: the board answer leaves the files and the ledger as the command leaves them', () => {
  const accept = world([q('q1', 'yes')]);
  const reply = boardAnswer(accept.home, { repo: accept.x, plan: 'a', question: 'q1', accept: true }, () => {});
  const cli = cliAt(accept.y, accept.home, ['answer', 'a', 'q1', '--accept']);
  assert.equal(cli.status, 0, cli.stderr);
  assert.ok(reply.ok);
  assert.deepEqual(reply.steps, []);
  assert.deepEqual(norm(accept.x), norm(accept.y));
  assert.deepEqual(ledgerOf(accept.x), ledgerOf(accept.y));
  const ledger = ledgerOf(accept.x);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].kind, 'touch');
  assert.equal(ledger[0].what, 'answer q1');
  assert.equal(readQuestions(accept.x, 'a')[0].answer, 'yes');

  const text = world([q('q1', 'yes')]);
  const typed = boardAnswer(text.home, { repo: text.x, plan: 'a', question: 'q1', text: 'no, later' }, () => {});
  const cliText = cliAt(text.y, text.home, ['answer', 'a', 'q1', 'no, later']);
  assert.equal(cliText.status, 0, cliText.stderr);
  assert.ok(typed.ok);
  assert.deepEqual(typed.steps, []);
  assert.deepEqual(norm(text.x), norm(text.y));
  assert.deepEqual(ledgerOf(text.x), ledgerOf(text.y));
  assert.equal(readQuestions(text.x, 'a')[0].answer, 'no, later');
});

test('board answer refuses: a bad request, a bad id, an unlisted repo or a refused answer gets its reason and writes nothing', () => {
  const w = world([q('q1')]);
  writeFileSync(join(w.x, questionsFile('b')), '{');
  const before = () => [readFileSync(join(w.x, questionsFile('a')), 'utf8'), readFileSync(join(w.x, questionsFile('b')), 'utf8')];
  const start = before();
  let wakes = 0;
  const wake = (): void => { wakes += 1; };
  const good = { repo: w.x, plan: 'a', question: 'q1', accept: true };
  const detail = (planId: string, questionId: string, text: string | null): string => {
    try {
      const r = answer({ root: w.x, planId, questionId, text });
      assert.equal(r.state, 'refused');
      return r.detail;
    } catch (e) {
      return (e as Error).message;
    }
  };
  const cases: Array<{ name: string; body: unknown; reason: string }> = [
    { name: 'not an object', body: 'x', reason: SHAPE },
    { name: 'both accept and text', body: { ...good, text: 'x' }, reason: SHAPE },
    { name: 'extra key', body: { ...good, x: 1 }, reason: SHAPE },
    { name: 'no question', body: { repo: w.x, plan: 'a', accept: true }, reason: SHAPE },
    { name: 'repo not text', body: { ...good, repo: 1 }, reason: SHAPE },
    { name: 'text not text', body: { repo: w.x, plan: 'a', question: 'q1', text: 5 }, reason: SHAPE },
    { name: 'accept false', body: { ...good, accept: false }, reason: SHAPE },
    { name: 'plan with a path', body: { ...good, plan: '../a' }, reason: 'invalid plan id: ../a' },
    { name: 'question with a space', body: { ...good, question: 'Q 1' }, reason: 'invalid question id: Q 1' },
    { name: 'unlisted repo', body: { ...good, repo: w.y }, reason: `not on the repo list: ${w.y}` },
    { name: 'unknown question', body: { ...good, question: 'q9' }, reason: detail('a', 'q9', null) },
    { name: 'questions file unreadable', body: { ...good, plan: 'b' }, reason: detail('b', 'q1', null) },
    { name: 'blank text', body: { repo: w.x, plan: 'a', question: 'q1', text: '  ' }, reason: detail('a', 'q1', '  ') },
  ];
  for (const c of cases) {
    const reply = boardAnswer(w.home, c.body, wake);
    assert.deepEqual(reply, { ok: false, reason: c.reason }, c.name);
    assert.deepEqual(before(), start, c.name);
  }
  assert.equal(existsSync(ledgerFile(w.x)), false);
  assert.equal(wakes, 0);

  const bad = fresh('sw-board-bad-');
  mkdirSync(join(bad, '.selfwind'), { recursive: true });
  writeFileSync(join(bad, '.selfwind', 'repos.json'), '{');
  const broken = boardAnswer(bad, good, wake);
  assert.equal(broken.ok, false);
  assert.ok(!broken.ok && broken.reason.startsWith('cannot read the repo list: '));
  assert.equal(wakes, 0);

  const once = boardAnswer(w.home, good, wake);
  assert.ok(once.ok);
  assert.equal(wakes, 1);
  const again = before();
  assert.deepEqual(boardAnswer(w.home, good, wake), { ok: false, reason: 'already answered: q1' });
  assert.deepEqual(before(), again);
  assert.equal(wakes, 1);

  if (process.platform === 'win32') {
    const v = world([q('q1')]);
    const cased = boardAnswer(v.home, { ...good, repo: v.x.toUpperCase() }, () => {});
    assert.ok(cased.ok);
    assert.equal(readQuestions(v.x, 'a')[0].answer, 'yes');
  }
});

test('board answer wakes: the daemon wakes once, when no question of the plan stays open', () => {
  const w = world([q('q1'), q('q2')]);
  let wakes = 0;
  const wake = (): void => { wakes += 1; };
  const first = boardAnswer(w.home, { repo: w.x, plan: 'a', question: 'q1', accept: true }, wake);
  assert.deepEqual(first, { ok: true, said: 'answered a q1; still open: q2', steps: [] });
  assert.equal(wakes, 0);
  const second = boardAnswer(w.home, { repo: w.x, plan: 'a', question: 'q2', accept: true }, wake);
  assert.deepEqual(second, { ok: true, said: 'answered a q2; ready a: the daemon carries it on', steps: [] });
  assert.equal(wakes, 1);
});

test('board answer action: an answer to a manual action gives the lines that selfwind answer prints', () => {
  const scripted = world([q('action-deploy', 'script it', { action: deploy })]);
  const reply = boardAnswer(scripted.home, { repo: scripted.x, plan: 'a', question: 'action-deploy', text: 'script it' }, () => {});
  const cli = cliAt(scripted.y, scripted.home, ['answer', 'a', 'action-deploy', 'script it']);
  assert.equal(cli.status, 0, cli.stderr);
  assert.ok(reply.ok);
  const steps = ['scripted a deploy: plans/a.actions.json', 'start it yourself: selfwind act a deploy'];
  assert.deepEqual(reply.steps, steps);
  assert.deepEqual(cli.stdout.split('\n').slice(1, 1 + steps.length), steps);
  assert.equal(
    readFileSync(join(scripted.x, 'plans', 'a.actions.json'), 'utf8'),
    readFileSync(join(scripted.y, 'plans', 'a.actions.json'), 'utf8'),
  );

  const myself = world([q('action-deploy', 'script it', { action: deploy })]);
  const typed = boardAnswer(myself.home, { repo: myself.x, plan: 'a', question: 'action-deploy', text: 'myself' }, () => {});
  const cliMyself = cliAt(myself.y, myself.home, ['answer', 'a', 'action-deploy', 'myself']);
  assert.equal(cliMyself.status, 0, cliMyself.stderr);
  const lines = ['do it yourself, a deploy:', '  1. run: echo hi', '  2. open: https://example.invalid/x'];
  assert.ok(typed.ok);
  assert.deepEqual(typed.steps, lines);
  assert.deepEqual(cliMyself.stdout.split('\n').slice(1, 1 + lines.length), lines);
  assert.equal(existsSync(join(myself.x, 'plans', 'a.actions.json')), false);
  assert.equal(existsSync(join(myself.y, 'plans', 'a.actions.json')), false);
});

test('board answer replaced lines: plan 0027 gives up its two answer lines under Replaced, as its last section', () => {
  const text = readFileSync(join(ROOT, 'plans', '0027-manual-actions-a-plan-can-name-steps.md'), 'utf8');
  const lines = [
    '- answer-lists, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: actionLines in src/cmd/answer.ts gives each step of a do it yourself answer with two spaces in front, and selfwind answer prints those lines.',
    '- action-flow, replaced by 0034-board-part-2-of-5-answer-on-a-card-issue: actionLines in src/cmd/answer.ts gives the line that starts with scripted and names plans/<plan>.actions.json, and selfwind answer prints it.',
  ];
  assert.ok(text.endsWith(`\n\n## Replaced\n\n${lines.join('\n')}\n`));
  assert.deepEqual(replacedOf(text).map((r) => `- ${r.criterion}, replaced by ${r.plan}: ${r.rule}`), lines);
});
