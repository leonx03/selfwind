export type Phase = 'todo' | 'built' | 'promoted' | 'failed';
export type Step = 'todo' | 'passed' | 'failed';
export interface TaskState { id: string; waits: string[]; level: number; phase: Phase }
export interface State { tasks: TaskState[]; proof: Step; review: Step; use: Step; blamed: string[]; replans: number; seatsFreeAt: number | null; repeat?: string }
export interface MoveCfg { builder: readonly unknown[]; reviewer: readonly unknown[]; deadlines: { build: number; test: number; review: number; use: number } }
export type Move =
  | { kind: 'start-tasks'; tasks: { id: string; level: number }[]; deadlineMs: number }
  | { kind: 'promote'; task: string }
  | { kind: 'prove'; deadlineMs: number }
  | { kind: 'review'; level: number; deadlineMs: number }
  | { kind: 'use'; deadlineMs: number }
  | { kind: 'commit' }
  | { kind: 'step-up'; tasks: { id: string; level: number }[] }
  | { kind: 're-plan'; tasks: string[]; advice?: string }
  | { kind: 'park'; tasks: string[]; question: string; recommendation: string }
  | { kind: 'wait-until'; at: number };

export function initialState(tasks: { id: string; waits: string[] }[], replans = 0, level = 0): State {
  return {
    tasks: tasks.map((t) => ({ id: t.id, waits: [...t.waits], level, phase: 'todo' })),
    proof: 'todo',
    review: 'todo',
    use: 'todo',
    blamed: [],
    replans,
    seatsFreeAt: null,
  };
}

export function nextMove(state: State, now: number, cfg: MoveCfg): Move {
  const top = cfg.builder.length - 1;
  const stepFailed = state.proof === 'failed' || state.review === 'failed' || state.use === 'failed';
  const known = new Set(state.tasks.map((t) => t.id));
  const blamedIds = state.blamed.filter((id) => known.has(id));
  const named = (t: TaskState): boolean => blamedIds.length === 0 || blamedIds.includes(t.id);
  const failing = state.tasks.filter((t) => t.phase === 'failed' || (stepFailed && named(t)));

  if (failing.length > 0) {
    const ids = failing.map((t) => t.id);
    if (state.repeat !== undefined) {
      if (state.replans < 2) return { kind: 're-plan', tasks: ids };
      return {
        kind: 'park',
        tasks: ids,
        question: `Tasks ${ids.join(', ')} failed the same way again after ${state.replans} re-plans: ${state.repeat} Should the goal, the plan or the proof change?`,
        recommendation: `Change what failed the same way (the use command, a criterion, or which task owns the file that must change) so that a rebuild can fix it, and answer with that change.`,
      };
    }
    if (state.use === 'failed' && state.replans === 0) return { kind: 're-plan', tasks: ids };
    if (failing.some((t) => t.level >= top)) {
      if (state.replans === 0) return { kind: 're-plan', tasks: ids };
      const recommendation = `Re-plan ${ids.join(', ')} with smaller slices, or correct the criterion if the proof is wrong.`;
      if (state.replans === 1) return { kind: 're-plan', tasks: ids, advice: recommendation };
      return {
        kind: 'park',
        tasks: ids,
        question: `Tasks ${ids.join(', ')} failed at the top of the ladder after a re-plan. Should the goal, the plan or the proof change?`,
        recommendation,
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

  return { kind: 'commit' };
}
