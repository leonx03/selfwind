export type Phase = 'todo' | 'built' | 'promoted' | 'failed';
export type Step = 'todo' | 'passed' | 'failed';
export interface TaskState { id: string; waits: string[]; level: number; phase: Phase }
export interface State { tasks: TaskState[]; proof: Step; review: Step; use: Step; look: Step; blamed: string[]; replans: number; seatsFreeAt: number | null }
export interface MoveCfg { builder: readonly unknown[]; reviewer: readonly unknown[]; deadlines: { build: number; test: number; review: number; use: number } }
export type Move =
  | { kind: 'start-tasks'; tasks: { id: string; level: number }[]; deadlineMs: number }
  | { kind: 'promote'; task: string }
  | { kind: 'prove'; deadlineMs: number }
  | { kind: 'review'; level: number; deadlineMs: number }
  | { kind: 'use'; deadlineMs: number }
  | { kind: 'look'; level: number; deadlineMs: number }
  | { kind: 'commit' }
  | { kind: 'step-up'; tasks: { id: string; level: number }[] }
  | { kind: 're-plan'; tasks: string[] }
  | { kind: 'park'; tasks: string[]; question: string; recommendation: string }
  | { kind: 'wait-until'; at: number };

export function initialState(tasks: { id: string; waits: string[] }[], replans = 0, look = false): State {
  return {
    tasks: tasks.map((t) => ({ id: t.id, waits: [...t.waits], level: 0, phase: 'todo' })),
    proof: 'todo',
    review: 'todo',
    use: 'todo',
    look: look ? 'todo' : 'passed',
    blamed: [],
    replans,
    seatsFreeAt: null,
  };
}

export function nextMove(state: State, now: number, cfg: MoveCfg): Move {
  const top = cfg.builder.length - 1;
  const stepFailed = state.proof === 'failed' || state.review === 'failed' || state.use === 'failed' || state.look === 'failed';
  const known = new Set(state.tasks.map((t) => t.id));
  const blamedIds = state.blamed.filter((id) => known.has(id));
  const named = (t: TaskState): boolean => blamedIds.length === 0 || blamedIds.includes(t.id);
  const failing = state.tasks.filter((t) => t.phase === 'failed' || (stepFailed && named(t)));

  if (failing.length > 0) {
    const ids = failing.map((t) => t.id);
    if (failing.some((t) => t.level >= top)) {
      if (state.replans === 0) return { kind: 're-plan', tasks: ids };
      return {
        kind: 'park',
        tasks: ids,
        question: `Tasks ${ids.join(', ')} failed at the top of the ladder after a re-plan. Should the goal, the plan or the proof change?`,
        recommendation: `Re-plan ${ids.join(', ')} with smaller slices, or correct the criterion if the proof is wrong.`,
      };
    }
    return { kind: 'step-up', tasks: failing.map((t) => ({ id: t.id, level: t.level + 1 })) };
  }

  const built = state.tasks.find((t) => t.phase === 'built');
  if (built) return { kind: 'promote', task: built.id };

  const promoted = new Set(state.tasks.filter((t) => t.phase === 'promoted').map((t) => t.id));
  const startable = state.tasks.filter((t) => t.phase === 'todo' && t.waits.every((w) => !known.has(w) || promoted.has(w)));
  if (startable.length > 0) {
    const freeAt = state.seatsFreeAt;
    if (freeAt !== null && freeAt > now) return { kind: 'wait-until', at: freeAt };
    return {
      kind: 'start-tasks',
      tasks: startable.map((t) => ({ id: t.id, level: t.level })),
      deadlineMs: cfg.deadlines.build,
    };
  }

  if (state.proof === 'todo') return { kind: 'prove', deadlineMs: cfg.deadlines.test };

  if (state.review === 'todo') {
    const freeAt = state.seatsFreeAt;
    if (freeAt !== null && freeAt > now) return { kind: 'wait-until', at: freeAt };
    const highest = state.tasks.reduce((m, t) => Math.max(m, t.level), 0);
    return { kind: 'review', level: Math.min(cfg.reviewer.length - 1, highest), deadlineMs: cfg.deadlines.review };
  }

  if (state.use === 'todo') return { kind: 'use', deadlineMs: cfg.deadlines.use };

  if (state.look === 'todo') {
    const freeAt = state.seatsFreeAt;
    if (freeAt !== null && freeAt > now) return { kind: 'wait-until', at: freeAt };
    const highest = state.tasks.reduce((m, t) => Math.max(m, t.level), 0);
    return { kind: 'look', level: Math.min(highest, cfg.reviewer.length - 1), deadlineMs: cfg.deadlines.review };
  }

  return { kind: 'commit' };
}
