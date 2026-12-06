import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, nextMove } from '../src/moves.ts';
import type { MoveCfg, State, TaskState } from '../src/moves.ts';

const cfg: MoveCfg = {
  builder: ['cheap', 'middle', 'top'],
  reviewer: ['first', 'last'],
  deadlines: { build: 1000, test: 2000, review: 3000, use: 4000 },
};

function withTasks(tasks: TaskState[], over: Partial<State> = {}): State {
  return { ...initialState([]), tasks, ...over };
}

test('order: a checkpoint goes build, promote, prove, review, use, commit and skips none', () => {
  let s = initialState([{ id: 'a', waits: [] }, { id: 'b', waits: ['a'] }]);
  const kinds: string[] = [];
  for (let i = 0; i < 50; i++) {
    const m = nextMove(s, 0, cfg);
    kinds.push(m.kind);
    if (m.kind === 'commit') break;
    if (m.kind === 'start-tasks') {
      const ids = m.tasks.map((t) => t.id);
      s = { ...s, tasks: s.tasks.map((t) => (ids.includes(t.id) ? { ...t, phase: 'built' } : t)) };
    } else if (m.kind === 'promote') {
      s = { ...s, tasks: s.tasks.map((t) => (t.id === m.task ? { ...t, phase: 'promoted' } : t)) };
    } else if (m.kind === 'prove') {
      s = { ...s, proof: 'passed' };
    } else if (m.kind === 'review') {
      assert.equal(m.level, 0);
      s = { ...s, review: 'passed' };
    } else if (m.kind === 'use') {
      s = { ...s, use: 'passed' };
    }
  }
  assert.deepEqual(kinds, [
    'start-tasks', 'promote', 'start-tasks', 'promote', 'prove', 'review', 'use', 'commit',
  ]);
});

test('step up: a failed proof moves the failing task exactly one level up', () => {
  const s = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { proof: 'failed', blamed: ['a'] });
  assert.deepEqual(nextMove(s, 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 1 }] });

  const s2 = withTasks(
    [
      { id: 'a', waits: [], level: 0, phase: 'promoted' },
      { id: 'b', waits: [], level: 1, phase: 'promoted' },
    ],
    { proof: 'failed', blamed: ['b'] },
  );
  assert.deepEqual(nextMove(s2, 0, cfg), { kind: 'step-up', tasks: [{ id: 'b', level: 2 }] });
});

test('re-plan then park: a failure at the top re-plans twice, then parks with a question and a recommendation', () => {
  const top = withTasks([{ id: 'a', waits: [], level: 2, phase: 'promoted' }], { proof: 'failed', blamed: ['a'], replans: 0 });
  assert.deepEqual(nextMove(top, 0, cfg), { kind: 're-plan', tasks: ['a'] });

  const once = nextMove({ ...top, replans: 1 }, 0, cfg);
  assert.equal(once.kind, 're-plan');
  if (once.kind !== 're-plan') return;
  assert.deepEqual(once.tasks, ['a']);
  assert.ok(once.advice !== undefined && once.advice.length > 0);

  for (const replans of [2, 3]) {
    const m = nextMove({ ...top, replans }, 0, cfg);
    assert.equal(m.kind, 'park');
    if (m.kind !== 'park') return;
    assert.deepEqual(m.tasks, ['a']);
    assert.ok(m.question.includes('a'));
    assert.ok(m.recommendation.length > 0);
  }
});

test('second re-plan: a failure at the top after one re-plan is a re-plan whose advice is the recommendation of the park', () => {
  const states: State[] = [
    withTasks([{ id: 'a', waits: [], level: 2, phase: 'promoted' }], { proof: 'failed', blamed: ['a'], replans: 1 }),
    withTasks([{ id: 'a', waits: [], level: 2, phase: 'promoted' }], { proof: 'passed', review: 'passed', use: 'failed', blamed: [], replans: 1 }),
    withTasks([{ id: 'a', waits: [], level: 2, phase: 'failed' }], { replans: 1 }),
  ];
  for (const s of states) {
    const park = nextMove({ ...s, replans: 2 }, 0, cfg);
    assert.equal(park.kind, 'park');
    if (park.kind !== 'park') return;
    assert.deepEqual(nextMove(s, 0, cfg), { kind: 're-plan', tasks: ['a'], advice: park.recommendation });
  }
});

test('use replan: a failed use before any re-plan re-plans every failing task, at any level', () => {
  const mixed = withTasks(
    [
      { id: 'a', waits: [], level: 0, phase: 'promoted' },
      { id: 'b', waits: [], level: 2, phase: 'promoted' },
    ],
    { proof: 'passed', review: 'passed', use: 'failed', blamed: [], replans: 0 },
  );
  assert.deepEqual(nextMove(mixed, 0, cfg), { kind: 're-plan', tasks: ['a', 'b'] });

  const low = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { proof: 'passed', review: 'passed', use: 'failed', blamed: [], replans: 0 });
  assert.deepEqual(nextMove(low, 0, cfg), { kind: 're-plan', tasks: ['a'] });
});

test('use climbs: a failed use after a re-plan steps the failing tasks up one level, re-plans once more at the top, and parks at the top after two re-plans', () => {
  const low = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { proof: 'passed', review: 'passed', use: 'failed', blamed: [], replans: 1 });
  assert.deepEqual(nextMove(low, 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 1 }] });

  const top = withTasks([{ id: 'a', waits: [], level: 2, phase: 'promoted' }], { proof: 'passed', review: 'passed', use: 'failed', blamed: [], replans: 1 });
  const once = nextMove(top, 0, cfg);
  assert.equal(once.kind, 're-plan');
  if (once.kind !== 're-plan') return;
  assert.deepEqual(once.tasks, ['a']);
  const m = nextMove({ ...top, replans: 2 }, 0, cfg);
  assert.equal(m.kind, 'park');
  if (m.kind !== 'park') return;
  assert.deepEqual(m.tasks, ['a']);
});

test('deadline: every move with a deadline carries the configured one, and a build past it steps up', () => {
  const s0 = initialState([{ id: 'a', waits: [] }]);
  const start = nextMove(s0, 0, cfg);
  assert.equal(start.kind, 'start-tasks');
  if (start.kind === 'start-tasks') assert.equal(start.deadlineMs, cfg.deadlines.build);

  const promoted = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }]);
  const prove = nextMove(promoted, 0, cfg);
  assert.equal(prove.kind, 'prove');
  if (prove.kind === 'prove') assert.equal(prove.deadlineMs, cfg.deadlines.test);

  const proved = { ...promoted, proof: 'passed' as const };
  const review = nextMove(proved, 0, cfg);
  assert.equal(review.kind, 'review');
  if (review.kind === 'review') assert.equal(review.deadlineMs, cfg.deadlines.review);

  const reviewed = { ...proved, review: 'passed' as const };
  const use = nextMove(reviewed, 0, cfg);
  assert.equal(use.kind, 'use');
  if (use.kind === 'use') assert.equal(use.deadlineMs, cfg.deadlines.use);

  const killed = withTasks([{ id: 'a', waits: [], level: 0, phase: 'failed' }]);
  assert.deepEqual(nextMove(killed, 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 1 }] });
});

test('parallel: tasks start together, a waiting task starts once its waits are promoted, and seats limit the wait', () => {
  const s = initialState([
    { id: 'a', waits: [] },
    { id: 'b', waits: [] },
    { id: 'c', waits: ['a'] },
  ]);
  const m = nextMove(s, 0, cfg);
  assert.deepEqual(m, {
    kind: 'start-tasks',
    tasks: [{ id: 'a', level: 0 }, { id: 'b', level: 0 }],
    deadlineMs: cfg.deadlines.build,
  });

  const waiting = withTasks([
    { id: 'a', waits: [], level: 0, phase: 'promoted' },
    { id: 'b', waits: [], level: 0, phase: 'promoted' },
    { id: 'c', waits: ['a'], level: 0, phase: 'todo' },
  ]);
  assert.deepEqual(nextMove(waiting, 0, cfg), {
    kind: 'start-tasks',
    tasks: [{ id: 'c', level: 0 }],
    deadlineMs: cfg.deadlines.build,
  });

  const blocked = withTasks([
    { id: 'a', waits: [], level: 0, phase: 'todo' },
    { id: 'c', waits: ['a'], level: 0, phase: 'todo' },
  ]);
  assert.deepEqual(nextMove(blocked, 0, cfg), {
    kind: 'start-tasks',
    tasks: [{ id: 'a', level: 0 }],
    deadlineMs: cfg.deadlines.build,
  });

  const limited = { ...s, seatsFreeAt: 5000 };
  assert.deepEqual(nextMove(limited, 1000, cfg), { kind: 'wait-until', at: 5000 });
  assert.deepEqual(nextMove({ ...s, seatsFreeAt: 500 }, 1000, cfg).kind, 'start-tasks');
});

test('order: initialState makes every task todo at level 0 with a copy of waits, the steps todo, blamed empty, seats null, replans 0 by default', () => {
  const input = [{ id: 'a', waits: ['x'] }, { id: 'b', waits: [] as string[] }];
  const s = initialState(input);
  assert.deepEqual(s.tasks, [
    { id: 'a', waits: ['x'], level: 0, phase: 'todo' },
    { id: 'b', waits: [], level: 0, phase: 'todo' },
  ]);
  assert.deepEqual([s.proof, s.review, s.use], ['todo', 'todo', 'todo']);
  assert.deepEqual(s.blamed, []);
  assert.equal(s.seatsFreeAt, null);
  assert.equal(s.replans, 0);
  assert.equal(initialState([], 2).replans, 2);
  input[0].waits.push('y');
  input.push({ id: 'c', waits: [] });
  assert.deepEqual(s.tasks[0].waits, ['x']);
  assert.equal(s.tasks.length, 2);
});

test('order: nextMove changes neither state nor cfg', () => {
  const states: State[] = [
    initialState([{ id: 'a', waits: [] }, { id: 'b', waits: ['a'] }]),
    withTasks([{ id: 'a', waits: [], level: 2, phase: 'failed' }], { blamed: ['a'], proof: 'failed', replans: 1, seatsFreeAt: 9000 }),
    withTasks([{ id: 'a', waits: [], level: 0, phase: 'built' }], { proof: 'passed' }),
  ];
  for (const s of states) {
    const sCopy = structuredClone(s);
    const cCopy = structuredClone(cfg);
    nextMove(s, 1000, cfg);
    assert.deepEqual(s, sCopy);
    assert.deepEqual(cfg, cCopy);
  }
});

test('review list: a checkpoint is reviewed at the level of its highest task, and at most at the last level of the reviewer list', () => {
  const mk = (levels: number[]): State =>
    withTasks(levels.map((l, i) => ({ id: `t${i}`, waits: [], level: l, phase: 'promoted' as const })), { proof: 'passed' });
  assert.deepEqual(nextMove(mk([0]), 0, cfg), { kind: 'review', level: 0, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([0, 1]), 0, cfg), { kind: 'review', level: 1, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([2]), 0, cfg), { kind: 'review', level: 1, deadlineMs: cfg.deadlines.review });
  assert.deepEqual(nextMove(mk([2]), 0, { ...cfg, reviewer: ['only'] }), { kind: 'review', level: 0, deadlineMs: cfg.deadlines.review });
});

test('order: prove and use do not wait for seats', () => {
  const s = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { seatsFreeAt: 9000 });
  assert.deepEqual(nextMove(s, 1000, cfg), { kind: 'prove', deadlineMs: cfg.deadlines.test });
  const u = { ...s, proof: 'passed' as const, review: 'passed' as const };
  assert.deepEqual(nextMove(u, 1000, cfg), { kind: 'use', deadlineMs: cfg.deadlines.use });
});

test('order: promote takes the first built task in state order and comes before start-tasks', () => {
  const s = withTasks([
    { id: 'a', waits: [], level: 0, phase: 'todo' },
    { id: 'b', waits: [], level: 0, phase: 'built' },
    { id: 'c', waits: [], level: 0, phase: 'built' },
  ]);
  assert.deepEqual(nextMove(s, 0, cfg), { kind: 'promote', task: 'b' });
});

test('step up: a failed review or a failed use steps the blamed task up too', () => {
  const tasks: TaskState[] = [
    { id: 'a', waits: [], level: 0, phase: 'promoted' },
    { id: 'b', waits: [], level: 0, phase: 'promoted' },
  ];
  const r = withTasks(tasks, { review: 'failed', blamed: ['b'] });
  assert.deepEqual(nextMove(r, 0, cfg), { kind: 'step-up', tasks: [{ id: 'b', level: 1 }] });
  const u = withTasks(tasks, { proof: 'passed', use: 'failed', blamed: ['a'], replans: 1 });
  assert.deepEqual(nextMove(u, 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 1 }] });
});

test('step up: blamed empty or naming no task steps every task up', () => {
  const tasks: TaskState[] = [
    { id: 'a', waits: [], level: 0, phase: 'promoted' },
    { id: 'b', waits: [], level: 1, phase: 'promoted' },
  ];
  const want = { kind: 'step-up', tasks: [{ id: 'a', level: 1 }, { id: 'b', level: 2 }] };
  assert.deepEqual(nextMove(withTasks(tasks, { proof: 'failed', blamed: [] }), 0, cfg), want);
  assert.deepEqual(nextMove(withTasks(tasks, { proof: 'failed', blamed: ['ghost'] }), 0, cfg), want);
});

test('step up: holds every failing task and no other, and a failed-phase task steps up with a blamed one', () => {
  const s = withTasks(
    [
      { id: 'a', waits: [], level: 0, phase: 'promoted' },
      { id: 'b', waits: [], level: 0, phase: 'failed' },
      { id: 'c', waits: [], level: 1, phase: 'promoted' },
    ],
    { proof: 'failed', blamed: ['a'] },
  );
  assert.deepEqual(nextMove(s, 0, cfg), {
    kind: 'step-up',
    tasks: [{ id: 'a', level: 1 }, { id: 'b', level: 1 }],
  });
});

test('re-plan then park: several failing tasks with one at the top re-plan with all their ids, then park with the same ids', () => {
  const tasks: TaskState[] = [
    { id: 'a', waits: [], level: 0, phase: 'failed' },
    { id: 'b', waits: [], level: 2, phase: 'promoted' },
    { id: 'c', waits: [], level: 1, phase: 'failed' },
    { id: 'd', waits: [], level: 0, phase: 'promoted' },
  ];
  const s = withTasks(tasks, { proof: 'failed', blamed: ['b'], replans: 0 });
  assert.deepEqual(nextMove(s, 0, cfg), { kind: 're-plan', tasks: ['a', 'b', 'c'] });
  const once = nextMove({ ...s, replans: 1 }, 0, cfg);
  assert.equal(once.kind, 're-plan');
  if (once.kind === 're-plan') assert.deepEqual(once.tasks, ['a', 'b', 'c']);
  const m = nextMove({ ...s, replans: 2 }, 0, cfg);
  assert.equal(m.kind, 'park');
  if (m.kind === 'park') assert.deepEqual(m.tasks, ['a', 'b', 'c']);
});

test('re-plan then park: a level above the top counts as the top', () => {
  const s = withTasks([{ id: 'a', waits: [], level: 5, phase: 'failed' }], { replans: 0 });
  assert.deepEqual(nextMove(s, 0, cfg), { kind: 're-plan', tasks: ['a'] });
});

test('re-plan then park: the park question names each failing task and both texts are non-empty', () => {
  const s = withTasks(
    [
      { id: 'alpha', waits: [], level: 2, phase: 'failed' },
      { id: 'beta', waits: [], level: 2, phase: 'failed' },
    ],
    { replans: 2 },
  );
  const m = nextMove(s, 0, cfg);
  assert.equal(m.kind, 'park');
  if (m.kind !== 'park') return;
  assert.ok(m.question.includes('alpha') && m.question.includes('beta'));
  assert.ok(m.question.length > 0 && m.recommendation.length > 0);
});

test('parallel: a wait on a task that is not in the state does not block', () => {
  const s = initialState([{ id: 'a', waits: ['ghost'] }]);
  assert.deepEqual(nextMove(s, 0, cfg), {
    kind: 'start-tasks',
    tasks: [{ id: 'a', level: 0 }],
    deadlineMs: cfg.deadlines.build,
  });
});

test('parallel: seatsFreeAt not after now does not wait', () => {
  const s = { ...initialState([{ id: 'a', waits: [] }]), seatsFreeAt: 1000 };
  assert.equal(nextMove(s, 1000, cfg).kind, 'start-tasks');
  assert.equal(nextMove(s, 1500, cfg).kind, 'start-tasks');
  const proved = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { proof: 'passed', seatsFreeAt: 1000 });
  assert.equal(nextMove(proved, 1000, cfg).kind, 'review');
});

test('parallel: review waits for limited seats at seatsFreeAt', () => {
  const s = withTasks([{ id: 'a', waits: [], level: 0, phase: 'promoted' }], { proof: 'passed', seatsFreeAt: 5000 });
  assert.deepEqual(nextMove(s, 1000, cfg), { kind: 'wait-until', at: 5000 });
});

test('builder list: the last level of the builder list is the top, whatever the length of the reviewer list', () => {
  const failed = (level: number): State => withTasks([{ id: 'a', waits: [], level, phase: 'failed' }]);
  // Three builder levels and two reviewer levels: level 1 is not the top, level 2 is.
  assert.deepEqual(nextMove(failed(1), 0, cfg), { kind: 'step-up', tasks: [{ id: 'a', level: 2 }] });
  assert.deepEqual(nextMove(failed(2), 0, cfg), { kind: 're-plan', tasks: ['a'] });
  // One builder level and two reviewer levels: level 0 is the top.
  assert.deepEqual(nextMove(failed(0), 0, { ...cfg, builder: ['only'] }), { kind: 're-plan', tasks: ['a'] });
});

test('repeat re-plan: a failure that repeated re-plans at the first level with no or one re-plan before it, where the same failure without it steps up', () => {
  const two = { ...cfg, builder: ['cheap', 'top'] };
  const failed = (over: Partial<State>): State => withTasks([{ id: 't1', waits: [], level: 0, phase: 'promoted' }], { proof: 'failed', ...over });
  assert.deepEqual(nextMove(failed({ repeat: 'X', replans: 0 }), 0, two), { kind: 're-plan', tasks: ['t1'] });
  assert.deepEqual(nextMove(failed({ repeat: 'X', replans: 1 }), 0, two), { kind: 're-plan', tasks: ['t1'] });
  assert.deepEqual(nextMove(failed({ replans: 0 }), 0, two), { kind: 'step-up', tasks: [{ id: 't1', level: 1 }] });
});

test('repeat park: a failure that repeated after two re-plans parks with a question that holds what repeated', () => {
  const two = { ...cfg, builder: ['cheap', 'top'] };
  const s = withTasks([{ id: 't1', waits: [], level: 0, phase: 'promoted' }], { proof: 'failed', replans: 2, repeat: 'X' });
  const move = nextMove(s, 0, two);
  assert.equal(move.kind, 'park');
  if (move.kind !== 'park') return;
  assert.ok(move.question.includes('X'));
  assert.ok(move.question.includes('after 2 re-plans'));
});
