import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { append, ledgerFile, modelTime, proveOutcome, read, released, stepOutcome, summary, valid } from '../src/ledger.ts';
import type { Entry, Session, Step } from '../src/ledger.ts';

function fixture(): string {
  return mkdtempSync(join(tmpdir(), 'ledger-'));
}

function session(over: Partial<Session> = {}): Session {
  return {
    kind: 'session', at: 1, plan: '0001', checkpoint: 'c3', task: 't9', role: 'builder',
    seat: 'a', model: 'haiku', effort: 'low', in: 10, out: 5, cache_read: 100,
    cache_write: 20, wall_ms: 3000, outcome: 'ok', ...over,
  };
}

test('ledgerFile is under the repo root in .selfwind', () => {
  assert.equal(ledgerFile('/repo'), join('/repo', '.selfwind', 'ledger.jsonl'));
});

test('valid accepts each kind and rejects bad shapes', () => {
  assert.equal(valid(session()), true);
  assert.equal(valid({ kind: 'limit', at: 1, seat: 'a', until: 2 }), true);
  assert.equal(valid({ kind: 'touch', at: 1, plan: '0001', what: 'approved' }), true);
  assert.equal(valid({ kind: 'shipped', at: 1, plan: '0001', started_at: 0 }), true);
  assert.equal(valid({ ...session(), extra: 'ignored' }), true);
  assert.equal(valid({ ...session(), plan: '', checkpoint: '', task: '' }), true);

  assert.equal(valid({ kind: 'nope', at: 1 }), false);
  assert.equal(valid({ kind: 'touch', at: 1, plan: '0001' }), false);
  assert.equal(valid(session({ in: -1 })), false);
  assert.equal(valid(session({ wall_ms: Number.NaN })), false);
  assert.equal(valid(session({ wall_ms: Number.POSITIVE_INFINITY })), false);
  assert.equal(valid({ ...session(), outcome: 'great' }), false);
  assert.equal(valid({ ...session(), seat: 7 }), false);
  assert.equal(valid(null), false);
  assert.equal(valid([]), false);
  assert.equal(valid('session'), false);
});

test('append creates the directory and writes one line per entry', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    append(file, session());
    append(file, { kind: 'touch', at: 2, plan: '0001', what: 'answered' });
    const lines = readFileSync(file, 'utf8').split('\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[2], '');
    assert.equal(JSON.parse(lines[0]).kind, 'session');
    assert.equal(read(file).length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('append throws on an entry that is not valid', () => {
  const root = fixture();
  try {
    const bad = { kind: 'touch', at: 1, plan: '0001' } as unknown as Entry;
    assert.throws(() => append(ledgerFile(root), bad));
    assert.deepEqual(read(ledgerFile(root)), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('read gives [] for a missing file and keeps file order', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    assert.deepEqual(read(file), []);
    append(file, { kind: 'touch', at: 1, plan: 'a', what: 'first' });
    append(file, { kind: 'limit', at: 2, seat: 's', until: 3 });
    append(file, { kind: 'shipped', at: 4, plan: 'a', started_at: 0 });
    assert.deepEqual(read(file).map((e) => e.kind), ['touch', 'limit', 'shipped']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('read skips empty, unparsable and invalid lines', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const good = JSON.stringify({ kind: 'touch', at: 1, plan: 'a', what: 'ok' });
    const invalid = JSON.stringify({ kind: 'touch', at: -1, plan: 'a', what: 'ok' });
    append(file, { kind: 'touch', at: 0, plan: 'a', what: 'seed' });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, ['', good, '{not json', invalid, '   ', good, ''].join('\n'));
    assert.equal(read(file).length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a torn line from a killed run is skipped, not fatal', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const good = JSON.stringify({ kind: 'touch', at: 1, plan: 'a', what: 'before' });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, good + '\n' + '{"kind":"touch","at":2,"pl');
    let before: Entry[] = [];
    assert.doesNotThrow(() => { before = read(file); });
    assert.deepEqual(before.map((e) => e.kind), ['touch']);

    append(file, { kind: 'touch', at: 3, plan: 'a', what: 'after' });
    const entries = read(file);
    assert.equal(entries.length, 2);
    assert.equal((entries[1] as { what: string }).what, 'after');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('summary adds up tokens, wall clock and touches for one plan only', () => {
  const entries: Entry[] = [
    session({ in: 1, out: 2, cache_read: 3, cache_write: 4, wall_ms: 100 }),
    session({ in: 10, out: 20, cache_read: 30, cache_write: 40, wall_ms: 200 }),
    session({ plan: '0002', in: 1000, out: 1000, cache_read: 1000, cache_write: 1000, wall_ms: 1000 }),
    { kind: 'touch', at: 1, plan: '0001', what: 'a' },
    { kind: 'touch', at: 2, plan: '0001', what: 'b' },
    { kind: 'touch', at: 3, plan: '0002', what: 'c' },
    { kind: 'limit', at: 4, seat: 's', until: 5 },
  ];
  assert.deepEqual(summary(entries, '0001'), {
    tokens: 110, in: 11, out: 22, cache_read: 33, cache_write: 44,
    wall_ms: 300, touches: 2, sessions: 2,
  });
});

test('a review entry with plan, checkpoint and reasons is valid and reads back; one without reasons is rejected', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const review = { kind: 'review' as const, at: 5, plan: '0004', checkpoint: 'c2', reasons: 'missing test\nno pins' };
    assert.equal(valid(review), true);
    assert.equal(valid({ kind: 'review', at: 5, plan: '0004', checkpoint: 'c2' }), false);
    append(file, review);
    const text = readFileSync(file, 'utf8');
    assert.equal(text.split('\n').length, 2);
    assert.deepEqual(read(file), [review]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a review entry missing its plan, checkpoint or at is rejected', () => {
  const full = { kind: 'review' as const, at: 5, plan: '0004', checkpoint: 'c2', reasons: 'missing test' };
  assert.equal(valid(full), true);
  const { plan: _plan, ...noPlan } = full;
  const { checkpoint: _checkpoint, ...noCheckpoint } = full;
  const { at: _at, ...noAt } = full;
  assert.equal(valid(noPlan), false);
  assert.equal(valid(noCheckpoint), false);
  assert.equal(valid(noAt), false);
  assert.equal(valid({ ...full, reasons: 7 }), false);
});

test('released line: valid with at and plan, and it reads back', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const line = { kind: 'released' as const, at: 9, plan: '0006' };
    assert.equal(valid(line), true);
    append(file, line);
    assert.deepEqual(read(file), [line]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('released line: without plan or without at it is not valid, and append throws', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    assert.equal(valid({ kind: 'released', at: 9 }), false);
    assert.equal(valid({ kind: 'released', plan: '0006' }), false);
    assert.throws(() => append(file, { kind: 'released', at: 9 } as unknown as Entry));
    assert.deepEqual(read(file), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('released state: true when the released line is the newest of the plan', () => {
  const entries: Entry[] = [
    { kind: 'shipped', at: 1, plan: '0006', started_at: 0 },
    { kind: 'released', at: 2, plan: '0006' },
  ];
  assert.equal(released(entries, '0006'), true);
});

test('released state: false when a shipped line follows the released line', () => {
  const entries: Entry[] = [
    { kind: 'shipped', at: 1, plan: '0006', started_at: 0 },
    { kind: 'released', at: 2, plan: '0006' },
    { kind: 'shipped', at: 3, plan: '0006', started_at: 2 },
  ];
  assert.equal(released(entries, '0006'), false);
});

test('released state: false with no line, and the lines of another plan do not count', () => {
  assert.equal(released([], '0006'), false);
  const entries: Entry[] = [
    { kind: 'shipped', at: 1, plan: '0005', started_at: 0 },
    { kind: 'released', at: 2, plan: '0005' },
    { kind: 'released', at: 3, plan: '0004' },
  ];
  assert.equal(released(entries, '0006'), false);
});

test('summary is the same with a released line in the ledger', () => {
  const base: Entry[] = [
    session({ in: 1, out: 2, cache_read: 3, cache_write: 4, wall_ms: 100 }),
    { kind: 'touch', at: 1, plan: '0001', what: 'a' },
  ];
  const withReleased: Entry[] = [...base, { kind: 'released', at: 5, plan: '0001' }];
  assert.deepEqual(summary(withReleased, '0001'), summary(base, '0001'));
});

test('model time kept: a session line with api_ms is valid and reads back with it, and one without stays valid', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const timed = session({ api_ms: 2500 });
    assert.equal(valid(timed), true);
    assert.equal(valid(session({ api_ms: 0 })), true);
    assert.equal(valid(session()), true);
    append(file, timed);
    append(file, session());
    const back = read(file);
    assert.deepEqual(back, [timed, session()]);
    assert.equal('api_ms' in back[1], false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('model time refused: a session line whose api_ms is no number of 0 or more is not valid, and append throws', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, [1]]) {
      const line = { ...session(), api_ms: bad } as unknown as Entry;
      assert.equal(valid(line), false, String(bad));
      assert.throws(() => append(file, line), /ledger: entry is not valid/);
    }
    assert.deepEqual(read(file), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('model time fields: modelTime gives api_ms for a number of 0 or more and no field for null, undefined or anything else', () => {
  assert.deepEqual(modelTime({ apiMs: 0 }), { api_ms: 0 });
  assert.deepEqual(modelTime({ apiMs: 3 }), { api_ms: 3 });
  for (const bad of [null, undefined, -1, Number.NaN, Number.POSITIVE_INFINITY, '3']) {
    assert.deepEqual(modelTime({ apiMs: bad as number | null | undefined }), {}, String(bad));
  }
  assert.deepEqual(modelTime({}), {});
});

test('step line: a step line of each of prove, use, suite, merge and heal is valid and reads back', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const steps: Step[] = (['prove', 'use', 'suite', 'merge', 'heal'] as const).map((step, i) => ({
      kind: 'step', at: 100 + i, plan: '0001', checkpoint: step === 'suite' || step === 'merge' ? '' : 'c1', step, wall_ms: 40, outcome: 'ok',
    }));
    for (const s of steps) {
      assert.equal(valid(s), true, s.step);
      append(file, s);
    }
    assert.deepEqual(read(file), steps);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('step refused: a step line with an unknown step or outcome, or a wall clock below 0, is not valid', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const step: Step = { kind: 'step', at: 1, plan: '0001', checkpoint: 'c1', step: 'use', wall_ms: 5, outcome: 'ok' };
    const bad = [
      { ...step, step: 'deploy' },
      { ...step, outcome: 'limited' },
      { ...step, wall_ms: -1 },
    ] as unknown as Entry[];
    for (const line of bad) {
      assert.equal(valid(line), false, JSON.stringify(line));
      assert.throws(() => append(file, line), /ledger: entry is not valid/);
    }
    assert.deepEqual(read(file), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('step outcome: stepOutcome gives timeout for a timed out run, ok for exit code 0 and failed otherwise', () => {
  assert.equal(stepOutcome({ code: null, timedOut: true }), 'timeout');
  assert.equal(stepOutcome({ code: 0, timedOut: true }), 'timeout');
  assert.equal(stepOutcome({ code: 0, timedOut: false }), 'ok');
  assert.equal(stepOutcome({ code: 1, timedOut: false }), 'failed');
  assert.equal(stepOutcome({ code: null, timedOut: false }), 'failed');
});

test('prove outcome: proveOutcome gives ok for a passed proof, timeout for a prove run that timed out and failed otherwise', () => {
  assert.equal(proveOutcome(true, { timedOut: false }), 'ok');
  assert.equal(proveOutcome(false, { timedOut: true }), 'timeout');
  assert.equal(proveOutcome(false, { timedOut: false }), 'failed');
});

test('summary of a plan with no lines is all zeros', () => {
  assert.deepEqual(summary([], 'none'), {
    tokens: 0, in: 0, out: 0, cache_read: 0, cache_write: 0, wall_ms: 0, touches: 0, sessions: 0,
  });
});

test('turns kept: a session line with its turns is valid and reads back with them, and one without stays valid', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    const counted = session({ turns: 12 });
    assert.equal(valid(counted), true);
    assert.equal(valid(session({ turns: 0 })), true);
    assert.equal(valid(session()), true);
    append(file, counted);
    append(file, session());
    const back = read(file);
    assert.deepEqual(back, [counted, session()]);
    assert.equal('turns' in back[1], false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('turns refused: a session line whose turns are no number of 0 or more is not valid, and append throws', () => {
  const root = fixture();
  try {
    const file = ledgerFile(root);
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, [1]]) {
      const line = { ...session(), turns: bad } as unknown as Entry;
      assert.equal(valid(line), false, String(bad));
      assert.throws(() => append(file, line), /ledger: entry is not valid/);
    }
    assert.deepEqual(read(file), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fingerprint ledger: a step line and a review line keep a fingerprint string, and a line whose fingerprint is not a string is refused', () => {
  const root = fixture();
  try {
    const file = join(root, '.selfwind', 'ledger.jsonl');
    const step: Step = { kind: 'step', at: 1, plan: '0001', checkpoint: 'c1', step: 'use', wall_ms: 5, outcome: 'failed', fingerprint: 'exit 1 abc' };
    const review: Entry = { kind: 'review', at: 2, plan: '0001', checkpoint: 'c1', reasons: 'x', fingerprint: 'exit 1 abc' };
    append(file, step);
    append(file, review);
    assert.deepEqual(read(file), [step, review]);
    assert.equal(valid({ ...step, fingerprint: 3 }), false);
    assert.equal(valid({ ...review, fingerprint: 3 }), false);
    assert.equal(valid({ kind: 'step', at: 1, plan: '0001', checkpoint: 'c1', step: 'use', wall_ms: 5, outcome: 'failed' }), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
