import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { writeQuestions } from '../src/align.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { queueAll } from '../src/cmd/queue.ts';
import { learnPrompt, parseLearn } from '../src/learn.ts';
import { LEARN_FROM, append, learnOf, ledgerFile, read, valid } from '../src/ledger.ts';
import type { Entry, Learn, Touch } from '../src/ledger.ts';
import { writeReplies } from '../src/replies.ts';
import type { Reply } from '../src/replies.ts';
import type { Start } from '../src/run.ts';
import { seatFile } from '../src/seats.ts';
import type { Seat } from '../src/seats.ts';
import { stopLogFile } from '../src/stop.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FENCE = '```';
const DAY = 24 * 60 * 60 * 1000;
const NOW = LEARN_FROM + 60_000;
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const CONFIG: Config = { ...defaults(), models: { planner: [['opus', 'high'], ['fable', 'xhigh']] }, suite: [process.execPath, '-e', 'process.exit(0)'] };
type QueueOpts = Parameters<typeof queueAll>[0];
type Call = Parameters<Start>[0];

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function makeRepo(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-learn-'));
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

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
}

function verdictReply(value: Record<string, unknown>): SessionResult {
  return reply(json(value));
}

// A start that records each call and answers with `answer(n)`, where n counts the calls from 1.
function fakeStart(answer: (n: number) => SessionResult): { calls: Call[]; start: Start } {
  const calls: Call[] = [];
  const start: Start = async (o) => {
    calls.push(o);
    return answer(calls.length);
  };
  return { calls, start };
}

const noSleep = async (): Promise<void> => {};

function opts(root: string, start: Start, log: (line: string) => void = () => {}, over: Partial<QueueOpts> = {}): QueueOpts {
  // max 0 keeps the queue from carrying a goal that the learn starts, so only the learn runs.
  return { root, learn: true, max: 0, start, seats: SEAT, config: CONFIG, now: () => NOW, sleep: noSleep, log, ...over };
}

function touch(root: string, plan: string, what: string, at: number): void {
  append(ledgerFile(root), { kind: 'touch', at, plan, what });
}

function learns(root: string): Learn[] {
  return read(ledgerFile(root)).filter((e): e is Learn => e.kind === 'learn');
}

function goalFiles(root: string): string[] {
  const dir = join(root, 'plans');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.goal.txt'));
}

function goalIdOf(file: string): string {
  return file.slice(0, -'.goal.txt'.length);
}

// The body of one part of a prompt: the text inside its data fence, or else the part itself.
function partOf(prompt: string, heading: string): string {
  const at = prompt.indexOf(`## ${heading}\n`);
  if (at < 0) throw new Error(`no part ${heading}`);
  const rest = prompt.slice(at + heading.length + 4);
  const end = rest.indexOf('\n## ');
  const part = end < 0 ? rest : rest.slice(0, end);
  const m = /BEGIN DATA \w+\n([\s\S]*?)\nEND DATA \w+/.exec(part);
  return m === null ? part.trim() : m[1];
}

// The environment of a child that runs the real entry point with a home of its own.
function envFor(home: string): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home };
}

test('learn one session: a queue run learns a new touch once and the next run learns nothing', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve ship', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start));
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 1);
    assert.equal(learns(root).length, 1);
  });
});

test('learn off: a queue run without learn leaves touch lines alone', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve ship', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start, () => {}, { learn: false }));
    assert.equal(h.calls.length, 0);
    assert.equal(learns(root).length, 0);
    assert.equal(read(ledgerFile(root)).filter((e) => e.kind === 'touch').length, 1);
  });
});

test('learn old: a touch before LEARN_FROM is not learned', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve ship', LEARN_FROM - 1000);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 0);
    assert.equal(learns(root).length, 0);
  });
});

test('learn order: the oldest touch is learned first', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve new-gate', LEARN_FROM + 2);
    touch(root, 'p1', 'approve old-gate', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start));
    assert.ok(h.calls[0].prompt.includes('What: approve old-gate'));
    assert.ok(!h.calls[0].prompt.includes('approve new-gate'));
    assert.equal(learns(root)[0].touch_at, LEARN_FROM + 1);
    assert.equal(learns(root)[1].touch_at, LEARN_FROM + 2);
  });
});

test('learn avoidable: an uncovered avoidable touch starts one high priority bug goal', async () => {
  await withRepo({ 'plans/p1.md': '# Plan p1\n' }, async (root) => {
    touch(root, 'p1', 'approve ship-gate', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'avoidable', cause: 'the gate asked for a yes', prevention: 'let approve run without asking', covered: null }));
    await queueAll(opts(root, h.start));
    const files = goalFiles(root);
    assert.equal(files.length, 1);
    const id = goalIdOf(files[0]);
    const text = readFileSync(join(root, 'plans', files[0]), 'utf8');
    assert.match(text, /^Bug: the gate asked for a yes/);
    assert.match(text, /Priority: high\./);
    assert.ok(text.trim().endsWith('Priority: high.'));
    assert.ok(text.includes(`A human touch was avoidable: approve ship-gate on plan p1 at ${new Date(LEARN_FROM + 1).toISOString()}.`));
    assert.ok(text.includes('Answer: approved'));
    assert.ok(text.includes('Evidence: plans/p1.md'));
    assert.ok(text.includes('Prevention: let approve run without asking'));
    assert.equal(readFileSync(join(root, 'plans', `${id}.priority`), 'utf8').trim(), 'high');
    assert.equal(learns(root)[0].goal, id);
    assert.equal(learns(root)[0].covered, '');
  });
});

test('learn goal text: the goal names the question, recommendation and answer on one line each', async () => {
  await withRepo({}, async (root) => {
    writeQuestions(root, 'p1', [{ id: 'q1', question: 'Which\nlayout?', recommendation: 'Use\ncards', answer: 'Cards\nplease', asked_at: 1, answered_at: 2 }]);
    touch(root, 'p1', 'answer q1', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'avoidable', cause: 'a question was asked', prevention: 'decide it', covered: null }));
    await queueAll(opts(root, h.start));
    const text = readFileSync(join(root, 'plans', goalFiles(root)[0]), 'utf8');
    assert.match(text, /^Question: Which layout\?$/m);
    assert.match(text, /^Recommendation: Use cards$/m);
    assert.match(text, /^Answer: Cards please$/m);
  });
});

test('learn covered: a second touch with the same cause starts no goal', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve a', LEARN_FROM + 1);
    touch(root, 'p1', 'approve b', LEARN_FROM + 2);
    const h = fakeStart((n) => {
      if (n === 1) return verdictReply({ verdict: 'avoidable', cause: 'the gate asked', prevention: 'skip it', covered: null });
      return verdictReply({ verdict: 'avoidable', cause: 'the gate asked', prevention: 'skip it', covered: learns(root)[0].goal });
    });
    await queueAll(opts(root, h.start));
    const files = goalFiles(root);
    assert.equal(files.length, 1);
    const goalText = readFileSync(join(root, 'plans', files[0]), 'utf8').trim();
    assert.ok(h.calls[1].prompt.includes(goalText));
    assert.equal(learns(root)[1].covered, goalIdOf(files[0]));
    assert.equal(learns(root)[1].goal, '');
  });
});

test('learn covered unknown: an id that is no open goal starts a goal', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve a', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'avoidable', cause: 'the gate asked', prevention: 'skip it', covered: 'no-such-goal' }));
    await queueAll(opts(root, h.start));
    assert.equal(goalFiles(root).length, 1);
    assert.equal(learns(root)[0].covered, '');
    assert.notEqual(learns(root)[0].goal, '');
  });
});

test('learn needed: a needed verdict is written and starts nothing', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve colour', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'only the owner picks the colour', prevention: '' }));
    await queueAll(opts(root, h.start));
    const l = learns(root);
    assert.equal(l.length, 1);
    assert.equal(l[0].verdict, 'needed');
    assert.equal(l[0].cause, 'only the owner picks the colour');
    assert.equal(l[0].prevention, '');
    assert.equal(l[0].covered, '');
    assert.equal(l[0].goal, '');
    assert.equal(goalFiles(root).length, 0);
  });
});

test('learn unread: a session without a verdict writes unread and starts nothing', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve a', LEARN_FROM + 1);
    touch(root, 'p1', 'approve b', LEARN_FROM + 2);
    const h = fakeStart((n) => (n === 1 ? reply('', { ok: false }) : reply('I have no verdict to give.')));
    await queueAll(opts(root, h.start));
    const l = learns(root);
    assert.equal(l.length, 2);
    assert.equal(l[0].verdict, 'unread');
    assert.equal(l[0].cause, 'the learn session ended with error');
    assert.equal(l[1].verdict, 'unread');
    assert.equal(l[1].cause, 'the reply held no verdict');
    for (const x of l) {
      assert.equal(x.prevention, '');
      assert.equal(x.covered, '');
      assert.equal(x.goal, '');
    }
    assert.equal(goalFiles(root).length, 0);
  });
});

test('learn parse block: the last json block is the verdict', () => {
  const text = `Some prose.\n\n${FENCE}json\n{"verdict":"needed","cause":"first","prevention":""}\n${FENCE}\n\nMore.\n${FENCE}json\n{"verdict":"avoidable","cause":"second","prevention":"fix it"}\n${FENCE}`;
  const v = parseLearn(text);
  assert.equal(v?.verdict, 'avoidable');
  assert.equal(v?.cause, 'second');
  assert.equal(v?.covered, null);
  assert.equal(parseLearn('{"verdict":"needed","cause":"x","prevention":""}')?.verdict, 'needed');
});

test('learn parse refuses: a malformed verdict gives null', () => {
  const bad: unknown[] = [
    { verdict: 'maybe', cause: 'x', prevention: 'y' },
    { verdict: 'needed', cause: '  ', prevention: '' },
    { verdict: 'avoidable', cause: 'x', prevention: '  ' },
    { verdict: 'avoidable', cause: 'x', prevention: 'y', covered: 3 },
    { verdict: 'needed', cause: 'x', prevention: 3 },
  ];
  for (const b of bad) assert.equal(parseLearn(JSON.stringify(b)), null, JSON.stringify(b));
  assert.equal(parseLearn('not json at all'), null);
});

test('learn prompt: the prompt holds the evidence of the touch', () => {
  const root = makeRepo({ 'plans/p1.md': 'PLAN-EVIDENCE\n', 'plans/g1.goal.txt': 'GOAL-EVIDENCE\n' });
  try {
    writeQuestions(root, 'p1', [{ id: 'q1', question: 'QUESTION-EVIDENCE', recommendation: 'RECOMMEND-EVIDENCE', answer: 'ANSWER-EVIDENCE', asked_at: 1, answered_at: 2 }]);
    mkdirSync(join(root, '.selfwind', 'stops'), { recursive: true });
    writeFileSync(join(root, stopLogFile('p1')), 'STOP-EVIDENCE\n');
    const learned = (at: number, cause: string): Entry => ({
      kind: 'learn', at, plan: 'p0', what: 'approve x', touch_at: at - 1, verdict: 'needed', cause, prevention: '', covered: '', goal: '',
    });
    const entries: Entry[] = [learned(NOW - 31 * DAY, 'OLD-EVIDENCE'), learned(NOW - DAY, 'RECENT-EVIDENCE')];
    const touchLine: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'answer q1' };
    const prompt = learnPrompt(root, touchLine, entries, NOW);
    for (const s of ['QUESTION-EVIDENCE', 'RECOMMEND-EVIDENCE', 'ANSWER-EVIDENCE', 'STOP-EVIDENCE', 'PLAN-EVIDENCE', 'GOAL-EVIDENCE', 'RECENT-EVIDENCE']) {
      assert.ok(prompt.includes(s), s);
    }
    assert.ok(!prompt.includes('OLD-EVIDENCE'));
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('learn prompt approve: a gate touch shows the gate', () => {
  const root = makeRepo({});
  try {
    const touchLine: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'approve ship-gate' };
    const prompt = learnPrompt(root, touchLine, [], NOW);
    assert.equal(partOf(prompt, 'Question'), 'approve the ship-gate gate');
    assert.equal(partOf(prompt, 'Recommendation'), 'none');
    assert.equal(partOf(prompt, 'Answer'), 'approved');
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('learn prompt reply: a reply touch shows the reply it logged', () => {
  const root = makeRepo({});
  try {
    const replies: Reply[] = [{ text: 'REPLY-OLD', at: LEARN_FROM + 1 }, { text: 'REPLY-LOGGED', at: LEARN_FROM + 5 }, { text: 'REPLY-LAST', at: LEARN_FROM + 9 }];
    writeReplies(root, 'p1', replies);
    const touchLine: Touch = { kind: 'touch', at: LEARN_FROM + 5, plan: 'p1', what: 'reply' };
    const prompt = learnPrompt(root, touchLine, [], NOW);
    assert.ok(!prompt.includes('REPLY-LAST'));
    assert.equal(partOf(prompt, 'Question'), 'none: a reply on the plan');
    assert.equal(partOf(prompt, 'Recommendation'), 'none');
    assert.equal(partOf(prompt, 'Answer'), 'REPLY-LOGGED');
    // A touch with no reply at its time gets the last reply; a plan with no replies gets not found.
    const unmatched: Touch = { ...touchLine, at: LEARN_FROM + 7 };
    assert.equal(partOf(learnPrompt(root, unmatched, [], NOW), 'Answer'), 'REPLY-LAST');
    const noReplies: Touch = { ...touchLine, plan: 'p9' };
    assert.equal(partOf(learnPrompt(root, noReplies, [], NOW), 'Answer'), 'not found');
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('learn prompt not found: a missing question shows not found', () => {
  const root = makeRepo({});
  try {
    const touchLine: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'answer missing' };
    const prompt = learnPrompt(root, touchLine, [], NOW);
    assert.equal(partOf(prompt, 'Question'), 'not found');
    assert.equal(partOf(prompt, 'Recommendation'), 'not found');
    assert.equal(partOf(prompt, 'Answer'), 'not found');
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('learn prompt stop log: only the tail of a long stop log is shown', () => {
  const root = makeRepo({});
  try {
    mkdirSync(join(root, '.selfwind', 'stops'), { recursive: true });
    // OUT-MARK lies past the last 8000 characters; IN-MARK lies inside them, so a shorter tail would drop it.
    const log = `OUT-MARK${'a'.repeat(1000)}IN-MARK${'b'.repeat(7500)}END`;
    writeFileSync(join(root, stopLogFile('p1')), log);
    const touchLine: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'approve g' };
    const prompt = learnPrompt(root, touchLine, [], NOW);
    assert.equal(partOf(prompt, 'Stop log'), log.slice(-8000));
    assert.ok(!prompt.includes('OUT-MARK'));
    assert.ok(prompt.includes('IN-MARK'));
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('learn session: one read-only session on the planner model with a learner line', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].model, 'opus');
    assert.equal(h.calls[0].effort, 'high');
    assert.equal(h.calls[0].role, 'reviewer');
    assert.equal(h.calls[0].cwd, root);
    assert.equal(h.calls[0].deadlineMs, CONFIG.deadlines.review);
    const session = read(ledgerFile(root)).filter((e) => e.kind === 'session');
    assert.equal(session.length, 1);
    assert.equal(session[0].role, 'learner');
    assert.equal(session[0].plan, 'p1');
    assert.equal(session[0].checkpoint, '');
    assert.equal(session[0].task, '');
  });
});

test('learn log: each learned touch logs its verdict', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    touch(root, 'p1', 'approve a', LEARN_FROM + 2);
    touch(root, 'p1', 'approve b', LEARN_FROM + 3);
    const lines: string[] = [];
    const h = fakeStart((n) => {
      if (n === 1) return verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' });
      if (n === 2) return verdictReply({ verdict: 'avoidable', cause: 'the gate asked', prevention: 'skip it', covered: null });
      return verdictReply({ verdict: 'avoidable', cause: 'the gate asked', prevention: 'skip it', covered: learns(root)[1].goal });
    });
    await queueAll(opts(root, h.start, (line) => lines.push(line)));
    const goal = learns(root)[1].goal;
    assert.ok(lines.includes('learn p1 approve g: needed'));
    assert.ok(lines.includes(`learn p1 approve a: avoidable, goal ${goal}`));
    assert.ok(lines.includes(`learn p1 approve b: avoidable, covered by ${goal}`));
  });
});

test('learn quiet: no new touch reads no seats and no config', async () => {
  await withRepo({ 'selfwind.config.json': '{not json' }, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    append(ledgerFile(root), {
      kind: 'learn', at: NOW, plan: 'p1', what: 'approve g', touch_at: LEARN_FROM + 1, verdict: 'needed', cause: 'taste', prevention: '', covered: '', goal: '',
    });
    const lines: string[] = [];
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll({ root, learn: true, max: 0, start: h.start, seats: SEAT, now: () => NOW, sleep: noSleep, log: (line) => lines.push(line) });
    assert.equal(h.calls.length, 0);
    assert.ok(!lines.some((l) => l.includes('learn failed')));
  });
});

test('learn config: a bad config is logged as learn failed', async () => {
  await withRepo({ 'selfwind.config.json': '{not json' }, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const lines: string[] = [];
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll({ root, learn: true, max: 0, start: h.start, seats: SEAT, now: () => NOW, sleep: noSleep, log: (line) => lines.push(line) });
    assert.ok(lines.some((l) => l.startsWith('learn failed: ')));
    assert.equal(learns(root).length, 0);
  });
});

test('learn main: selfwind queue --one learns new touches', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const home = mkdtempSync(join(tmpdir(), 'selfwind-home-'));
    try {
      mkdirSync(join(home, '.selfwind'), { recursive: true });
      writeFileSync(seatFile(home), 'not json');
      const r = spawnSync(process.execPath, [CLI, 'queue', '--one'], { cwd: root, env: envFor(home), encoding: 'utf8', timeout: 30_000 });
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.includes('learn failed: seat file: not valid JSON'), r.stdout);
      assert.equal(learns(root).length, 0);
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

test('learn failed: an error while learning never stops the queue', async () => {
  await withRepo({ 'plans/p2.md': '# Plan p2\n' }, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const lines: string[] = [];
    const start: Start = async (o) => {
      if (o.prompt.includes('# Learn brief')) throw new Error('the session broke');
      return reply('');
    };
    const carried = await queueAll(opts(root, start, (line) => lines.push(line), { max: undefined }));
    assert.ok(lines.some((l) => l.startsWith('learn failed')));
    assert.ok(carried.some((l) => l.plan === 'p2'), JSON.stringify(carried));
    assert.equal(learns(root).length, 0);
  });
});

test('learn first: the learn session runs before the queue carries a plan', async () => {
  await withRepo({ 'plans/p2.md': '# Plan p2\n' }, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const lines: string[] = [];
    const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
    await queueAll(opts(root, h.start, (line) => lines.push(line), { max: undefined }));
    const learned = lines.indexOf('learn p1 approve g: needed');
    const carried = lines.indexOf('queue p2');
    assert.ok(learned >= 0, lines.join('\n'));
    assert.ok(carried > learned, lines.join('\n'));
  });
});

test('learn limit: a limited session writes a limit line and picks again', async () => {
  await withRepo({}, async (root) => {
    touch(root, 'p1', 'approve g', LEARN_FROM + 1);
    const h = fakeStart((n) => (n === 1
      ? reply('', { ok: false, limited: true, limitModel: true })
      : verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' })));
    await queueAll(opts(root, h.start));
    assert.equal(h.calls.length, 2);
    assert.equal(h.calls[0].model, 'opus');
    assert.equal(h.calls[1].model, 'fable');
    const limits = read(ledgerFile(root)).filter((e) => e.kind === 'limit');
    assert.equal(limits.length, 1);
    assert.equal(limits[0].model, 'opus');
    assert.equal(learns(root)[0].verdict, 'needed');
  });
});

test('learn ledger: a learn line with an unknown verdict is refused', () => {
  const bad = { kind: 'learn', at: 1, plan: 'p', what: 'w', touch_at: 2, verdict: 'maybe', cause: 'c', prevention: '', covered: '', goal: '' };
  assert.equal(valid(bad), false);
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-ledger-'));
  try {
    assert.throws(() => append(join(dir, 'ledger.jsonl'), bad as unknown as Entry), /not valid/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('learn ledger keeps: read keeps a valid learn line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'selfwind-ledger-'));
  try {
    const file = join(dir, 'ledger.jsonl');
    const base = { kind: 'learn', at: 1, plan: 'p', what: 'w', touch_at: 2, cause: 'c', prevention: '', covered: '', goal: '' };
    const lines = ['needed', 'avoidable', 'unread'].map((verdict) => JSON.stringify({ ...base, verdict }));
    writeFileSync(file, `${lines.join('\n')}\n`);
    const kept = read(file);
    assert.deepEqual(kept.map((e) => (e as Learn).verdict), ['needed', 'avoidable', 'unread']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('learn of: the learn line of a touch is found by plan, what and time', () => {
  const t: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'approve g' };
  const line: Learn = { kind: 'learn', at: NOW, plan: 'p1', what: 'approve g', touch_at: LEARN_FROM + 1, verdict: 'needed', cause: 'c', prevention: '', covered: '', goal: '' };
  assert.equal(learnOf([line], t), line);
  assert.equal(learnOf([line], { ...t, at: LEARN_FROM + 2 }), null);
  assert.equal(learnOf([line], { ...t, plan: 'p2' }), null);
  assert.equal(learnOf([], t), null);
});

test('learn of newest: the newest learn line of a touch is the one found', () => {
  const t: Touch = { kind: 'touch', at: LEARN_FROM + 1, plan: 'p1', what: 'approve g' };
  const base: Learn = { kind: 'learn', at: NOW, plan: 'p1', what: 'approve g', touch_at: LEARN_FROM + 1, verdict: 'unread', cause: 'c', prevention: '', covered: '', goal: '' };
  const newer: Learn = { ...base, at: NOW + 1, verdict: 'needed', cause: 'the owner decides' };
  assert.equal(learnOf([base, newer], t), newer);
});

test('learn ledger types: a learn line with a field of the wrong type is refused', () => {
  const good = { kind: 'learn', at: 1, plan: 'p', what: 'w', touch_at: 2, verdict: 'needed', cause: 'c', prevention: '', covered: '', goal: '' };
  assert.equal(valid(good), true);
  for (const bad of [{ at: '1' }, { at: -1 }, { touch_at: '2' }, { cause: 3 }, { goal: null }, { covered: 7 }]) {
    assert.equal(valid({ ...good, ...bad }), false, JSON.stringify(bad));
  }
});

test('learner model time: the learner session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withRepo({}, async (root) => {
      touch(root, 'p1', 'approve g', LEARN_FROM + 1);
      const h = fakeStart(() => verdictReply({ verdict: 'needed', cause: 'taste', prevention: '' }));
      const start: Start = async (o) => {
        const r = await h.start(o);
        return ms === null ? r : { ...r, apiMs: ms };
      };
      await queueAll(opts(root, start));
      const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'learner');
      assert.ok(line?.kind === 'session');
      assert.equal(line.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in line, false);
    });
  }
});
