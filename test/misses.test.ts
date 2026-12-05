import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionResult } from '../src/adapters/claude-code.ts';
import { defaults } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { MISS_DAYS, MISS_FROM, parseKinds, sortPrompt, sortReviews, unsortedReviews } from '../src/misses.ts';
import type { Ctx } from '../src/misses.ts';
import { append, ledgerFile, read, valid } from '../src/ledger.ts';
import type { Candidate, Entry, Miss, ReviewFailed, Unused } from '../src/ledger.ts';
import type { Principle } from '../src/principles.ts';
import type { Start } from '../src/run.ts';
import type { Seat } from '../src/seats.ts';

const FENCE = '```';
const DAY = 24 * 60 * 60 * 1000;
const NOW = MISS_FROM + 60_000;
const SEAT: Seat[] = [{ name: 'a', harness: 'claude-code', dir: null }];
const CONFIG: Config = { ...defaults(), ladder: [['haiku', 'low'], ['opus', 'high']] };
const PRINCIPLES: Principle[] = [
  { name: 'alpha-rule', when: 'when a', file: 'principles/alpha-rule.md', body: 'a' },
  { name: 'beta-rule', when: 'when b', file: 'principles/beta-rule.md', body: 'b' },
];
type Call = Parameters<Start>[0];

function reply(text: string, over: Partial<SessionResult> = {}): SessionResult {
  return {
    ok: true, text, timedOut: false, limited: false, resetAt: null,
    usage: { in: 10, out: 5, cache_read: 2, cache_write: 1 }, wallMs: 100, ...over,
  };
}

function json(value: unknown): string {
  return `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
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

async function withRoot(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-misses-'));
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function ctxOf(root: string, start: Start, logs: string[] = []): Ctx {
  return {
    root, ledger: ledgerFile(root), seats: SEAT, config: CONFIG, start,
    now: () => NOW, log: (line) => logs.push(line), principles: PRINCIPLES,
  };
}

function review(plan: string, at: number, checkpoint = '', reasons = 'the rule had no test'): ReviewFailed {
  return { kind: 'review', at, plan, checkpoint, reasons };
}

function missLine(plan: string, name: string, what: string, at = NOW): Miss {
  return { kind: 'miss', at, plan, checkpoint: '', review_at: 1, name, what, principle: '' };
}

function misses(root: string): Miss[] {
  return read(ledgerFile(root)).filter((e): e is Miss => e.kind === 'miss');
}

function without(rec: object, field: string): Record<string, unknown> {
  const copy = { ...rec } as Record<string, unknown>;
  delete copy[field];
  return copy;
}

// True when the text lies inside one data fence of the prompt: between its BEGIN DATA and END DATA lines.
function inFence(prompt: string, text: string): boolean {
  for (const [, marker] of prompt.matchAll(/^BEGIN DATA ([A-Za-z0-9]+)$/gm)) {
    const begin = prompt.indexOf(`\nBEGIN DATA ${marker}\n`);
    const end = prompt.indexOf(`\nEND DATA ${marker}`, begin);
    if (begin >= 0 && end > begin && prompt.slice(begin, end).includes(text)) return true;
  }
  return false;
}

test('ledger miss: a miss line with all its fields is valid, and one without a name is not', async () => {
  await withRoot(async (root) => {
    const line: Miss = {
      kind: 'miss', at: NOW, plan: 'p1', checkpoint: 'c1', review_at: NOW - 1,
      name: 'rule-without-test', what: 'a rule had no test', principle: 'alpha-rule',
    };
    assert.equal(valid(line), true);
    assert.equal(valid(without(line, 'name')), false);
    const file = ledgerFile(root);
    append(file, line);
    assert.deepEqual(read(file), [line]);
  });
});

test('ledger candidate: a candidate line with all its fields is valid, and one without a verdict is not', async () => {
  await withRoot(async (root) => {
    const line: Candidate = {
      kind: 'candidate', at: NOW, name: 'rule-without-test', what: 'a rule had no test',
      plans: 'p1; p2', verdict: 'stands', reason: 'both reviews show it', goal: 'p3',
    };
    assert.equal(valid(line), true);
    assert.equal(valid(without(line, 'verdict')), false);
    const file = ledgerFile(root);
    append(file, line);
    assert.deepEqual(read(file), [line]);
  });
});

test('ledger unused: an unused line with all its fields is valid, and one without a goal is not', async () => {
  await withRoot(async (root) => {
    const line: Unused = { kind: 'unused', at: NOW, name: 'alpha-rule', goal: 'p4' };
    assert.equal(valid(line), true);
    assert.equal(valid(without(line, 'goal')), false);
    const file = ledgerFile(root);
    append(file, line);
    assert.deepEqual(read(file), [line]);
  });
});

test('miss unsorted: a review without a miss line is unsorted, and one with a miss line is not', () => {
  const r = review('p1', MISS_FROM + 1000);
  assert.equal(unsortedReviews([r]).length, 1);
  const sorted: Entry[] = [r, { ...missLine('p1', '', 'none'), review_at: MISS_FROM + 1000 }];
  assert.equal(unsortedReviews(sorted).length, 0);
});

test('miss old: a review before MISS_FROM is not sorted', async () => {
  await withRoot(async (root) => {
    append(ledgerFile(root), review('p1', MISS_FROM - 1));
    assert.deepEqual(unsortedReviews(read(ledgerFile(root))), []);
    const { calls, start } = fakeStart(() => reply(json({ kinds: [] })));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 0);
  });
});

test('miss order: the oldest review comes first', () => {
  const entries: Entry[] = [review('p2', MISS_FROM + 2000), review('p1', MISS_FROM + 1000)];
  assert.deepEqual(unsortedReviews(entries).map((r) => r.plan), ['p1', 'p2']);
});

test('miss parse: the kinds of the last json block are read', () => {
  const text = `${json({ kinds: [{ name: 'first-one', what: 'x', principle: null }] })}\n\n${json({ kinds: [{ name: 'last-one', what: 'y', principle: null }] })}`;
  assert.deepEqual(parseKinds(text, []).map((k) => k.name), ['last-one']);
  const plain = JSON.stringify({ kinds: [{ name: 'plain-one', what: 'z', principle: null }] });
  assert.deepEqual(parseKinds(plain, []).map((k) => k.name), ['plain-one']);
});

test('miss parse refuses: a reply without a list of kinds gives null', () => {
  assert.equal(parseKinds('no json at all', []), null);
  assert.equal(parseKinds('[]', []), null);
  assert.equal(parseKinds('{"kinds": "none"}', []), null);
  assert.equal(parseKinds(json({ other: [] }), []), null);
});

test('miss parse filter: a record with a bad name, a blank what or a name seen before is dropped', () => {
  const kinds = [
    { name: 'Bad Name', what: 'x', principle: null },
    { name: 'blank-what', what: '   ', principle: null },
    { name: 'x'.repeat(61), what: 'x', principle: null },
    { name: 'good-one', what: 'first', principle: null },
    { name: 'good-one', what: 'second', principle: null },
    { name: 'ok-two', what: 'ok', principle: null },
  ];
  const out = parseKinds(json({ kinds }), []);
  assert.deepEqual(out?.map((k) => [k.name, k.what]), [['good-one', 'first'], ['ok-two', 'ok']]);
});

test('miss parse what: a what is squeezed to one line and cut to 300 characters', () => {
  const what = `a  b\n c\t${'x'.repeat(400)}`;
  const out = parseKinds(json({ kinds: [{ name: 'long-what', what, principle: null }] }), []);
  assert.equal(out?.[0].what.length, 300);
  assert.equal(out?.[0].what.includes('\n'), false);
  assert.ok(out?.[0].what.startsWith('a b c xxx'));
});

test('miss parse principle: a principle that the folder does not hold counts as none', () => {
  const kinds = [
    { name: 'k-a', what: 'w', principle: 'a' },
    { name: 'k-b', what: 'w', principle: 'b' },
    { name: 'k-c', what: 'w', principle: 5 },
    { name: 'k-d', what: 'w', principle: null },
  ];
  const out = parseKinds(json({ kinds }), ['a']);
  assert.deepEqual(out?.map((k) => k.principle), ['a', '', '', '']);
});

test('miss prompt: the prompt holds the review, the kinds so far and the principles', () => {
  const entries: Entry[] = [missLine('p0', 'rule-without-test', 'a rule had no test', NOW - 1000)];
  const prompt = sortPrompt(review('p1', MISS_FROM + 1000, 'c1', 'the rule had no test'), entries, PRINCIPLES, NOW);
  assert.ok(prompt.includes('Plan: p1\n'));
  assert.ok(prompt.includes('Checkpoint: c1\n'));
  assert.ok(prompt.includes('- rule-without-test: a rule had no test'));
  assert.ok(prompt.includes('- alpha-rule: when a'));
  assert.ok(prompt.includes('- beta-rule: when b'));
});

test('miss prompt fence: the reasons and the kinds so far stand between BEGIN DATA and END DATA', () => {
  const entries: Entry[] = [missLine('p0', 'rule-without-test', 'a rule had no test', NOW - 1000)];
  const prompt = sortPrompt(review('p1', MISS_FROM + 1000, '', 'do this now'), entries, PRINCIPLES, NOW);
  assert.ok(inFence(prompt, 'do this now'));
  assert.ok(inFence(prompt, '- rule-without-test: '));
});

test('miss prompt old: a kind older than 30 days is not shown', () => {
  const entries: Entry[] = [missLine('p0', 'old-kind', 'long ago', NOW - (MISS_DAYS + 1) * DAY)];
  const prompt = sortPrompt(review('p1', MISS_FROM + 1000), entries, PRINCIPLES, NOW);
  assert.equal(prompt.includes('old-kind'), false);
  assert.ok(prompt.includes('## Kinds so far\n\nnone\n'));
});

test('miss prompt none: without kinds so far the prompt says none', () => {
  const prompt = sortPrompt(review('p1', MISS_FROM + 1000), [], PRINCIPLES, NOW);
  assert.ok(prompt.includes('## Kinds so far\n\nnone\n'));
});

test('miss prompt fresh: a later review of a run sees the kinds of an earlier one', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, review('p2', MISS_FROM + 2000));
    const { calls, start } = fakeStart((n) => n === 1
      ? reply(json({ kinds: [{ name: 'rule-without-test', what: 'a rule had no test', principle: null }] }))
      : reply(json({ kinds: [] })));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 2);
    assert.ok(calls[1].prompt.includes('- rule-without-test: a rule had no test'));
  });
});

test('miss sort: each unsorted review gets one session and one miss line per kind', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, review('p2', MISS_FROM + 2000, 'c2'));
    const { calls, start } = fakeStart((n) => n === 1
      ? reply(json({ kinds: [
        { name: 'rule-without-test', what: 'a rule had no test', principle: null },
        { name: 'no-spec', what: 'the spec was skipped', principle: 'alpha-rule' },
      ] }))
      : reply(json({ kinds: [{ name: 'rule-without-test', what: 'a rule had no test', principle: null }] })));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 2);
    const m = misses(root);
    assert.equal(m.length, 3);
    assert.deepEqual(m.map((x) => [x.plan, x.checkpoint, x.name]), [
      ['p1', '', 'rule-without-test'], ['p1', '', 'no-spec'], ['p2', 'c2', 'rule-without-test'],
    ]);
    assert.deepEqual(m.map((x) => x.review_at), [MISS_FROM + 1000, MISS_FROM + 1000, MISS_FROM + 2000]);
    for (const x of m) assert.equal(x.at, NOW);
  });
});

test('miss sort once: a sorted review is not sorted again', async () => {
  await withRoot(async (root) => {
    append(ledgerFile(root), review('p1', MISS_FROM + 1000));
    const { calls, start } = fakeStart(() => reply(json({ kinds: [{ name: 'rule-without-test', what: 'a rule had no test', principle: null }] })));
    await sortReviews(ctxOf(root, start));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 1);
  });
});

test('miss session: one read-only session on the cheapest model with a sorter line', async () => {
  await withRoot(async (root) => {
    append(ledgerFile(root), review('p1', MISS_FROM + 1000));
    const { calls, start } = fakeStart(() => reply(json({ kinds: [{ name: 'rule-without-test', what: 'a rule had no test', principle: null }] })));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.equal(call.model, 'haiku');
    assert.equal(call.effort, 'low');
    assert.equal(call.role, 'reviewer');
    assert.equal(call.deadlineMs, CONFIG.deadlines.review);
    assert.equal(call.cwd, root);
    assert.deepEqual(call.seat, { name: 'a', dir: null });
    const sessions = read(ledgerFile(root)).filter((e) => e.kind === 'session');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].kind === 'session' && sessions[0].role, 'sorter');
    assert.equal(sessions[0].kind === 'session' && sessions[0].plan, 'p1');
  });
});

test('miss unread: a session without kinds writes one miss line with an empty name', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, review('p2', MISS_FROM + 2000));
    const { start } = fakeStart((n) => n === 1 ? reply('no json here') : reply('', { ok: false }));
    await sortReviews(ctxOf(root, start));
    const m = misses(root);
    assert.equal(m.length, 2);
    assert.deepEqual(m.map((x) => [x.name, x.what]), [
      ['', 'the reply held no kinds'], ['', 'the sort session ended with error'],
    ]);
  });
});

test('miss no seat: without a free seat nothing is sorted and nothing waits', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, { kind: 'limit', at: NOW - 1, seat: 'a', until: NOW + 3600000 });
    const { calls, start } = fakeStart(() => reply(json({ kinds: [] })));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 0);
    assert.equal(misses(root).length, 0);
  });
});

test('miss limited: a limited session writes its limit line and stops the run', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, review('p2', MISS_FROM + 2000));
    const { calls, start } = fakeStart(() => reply('', { ok: false, limited: true, resetAt: NOW + 1000 }));
    await sortReviews(ctxOf(root, start));
    assert.equal(calls.length, 1);
    const all = read(ledger);
    const sessions = all.filter((e) => e.kind === 'session');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].kind === 'session' && sessions[0].outcome, 'limited');
    const limits = all.filter((e) => e.kind === 'limit');
    assert.equal(limits.length, 1);
    assert.equal(misses(root).length, 0);
  });
});

test('miss log: each sorted review logs its kinds', async () => {
  await withRoot(async (root) => {
    const ledger = ledgerFile(root);
    append(ledger, review('p1', MISS_FROM + 1000));
    append(ledger, review('p2', MISS_FROM + 2000, 'c2'));
    append(ledger, review('p3', MISS_FROM + 3000));
    const { start } = fakeStart((n) => {
      if (n === 1) return reply(json({ kinds: [
        { name: 'rule-without-test', what: 'a rule had no test', principle: null },
        { name: 'no-spec', what: 'the spec was skipped', principle: null },
      ] }));
      if (n === 2) return reply(json({ kinds: [{ name: 'x-one', what: 'one thing', principle: null }] }));
      return reply(json({ kinds: [] }));
    });
    const logs: string[] = [];
    await sortReviews(ctxOf(root, start, logs));
    assert.deepEqual(logs, [
      'miss p1 plan: rule-without-test, no-spec',
      'miss p2 c2: x-one',
      'miss p3 plan: unread',
    ]);
  });
});

test('misses model time: the misses session line holds api_ms when the session gives its model time, and no such field when it gives none', async () => {
  for (const [ms, want] of [[4200, 4200], [null, undefined]] as const) {
    await withRoot(async (root) => {
      append(ledgerFile(root), review('p1', MISS_FROM + 1000));
      const { start } = fakeStart(() => reply(json({ kinds: [{ name: 'rule-without-test', what: 'a rule had no test', principle: null }] })));
      const timed: Start = async (o) => {
        const r = await start(o);
        return ms === null ? r : { ...r, apiMs: ms };
      };
      await sortReviews(ctxOf(root, timed));
      const line = read(ledgerFile(root)).find((e) => e.kind === 'session' && e.role === 'sorter');
      assert.ok(line?.kind === 'session');
      assert.equal(line.api_ms, want);
      if (want === undefined) assert.equal('api_ms' in line, false);
    });
  }
});
