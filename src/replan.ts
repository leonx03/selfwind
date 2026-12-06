import { fence } from './brief.ts';
import { loadPlan } from './plan.ts';
import type { Plan } from './plan.ts';
import { withoutPrinciples } from './principles.ts';

const CHECKPOINT_ID = /^[a-z0-9][a-z0-9.-]*$/;

export function replanBrief(
  planText: string, checkpointId: string, notes: string,
  answered?: { question: string; answer: string }, replies: { text: string; at: number }[] = [],
  use?: string, advice?: string, repeat?: string,
): string {
  if (!CHECKPOINT_ID.test(checkpointId)) throw new Error(`invalid checkpoint id ${checkpointId}`);
  const parts = [
    '# Re-plan brief',
    `## Plan\n\n${fence(planText)}`,
    `## What failed\n\n${fence(notes)}`,
  ];
  if (use !== undefined) parts.push(`## The use command's output\n\n${fence(use)}`);
  if (repeat !== undefined) parts.push(`## What repeated\n\n${fence(repeat)}`);
  const said = answered === undefined ? '' : `Question: ${answered.question}\nAnswer: ${answered.answer}`;
  if (answered !== undefined) parts.push(`## The owner's answer\n\n${fence(said)}`);
  if (replies.length > 0) {
    const data = JSON.stringify(replies.map((r) => ({ at: new Date(r.at).toISOString(), text: r.text })), null, 2);
    parts.push(`## The owner's replies\n\n${fence(data)}`);
  }
  if (answered !== undefined) {
    parts.push(`The owner answered the question that parked checkpoint ${checkpointId}. Reply with the whole corrected plan file.`);
  } else if (replies.length > 0) {
    parts.push(`The owner added replies to this plan before checkpoint ${checkpointId} starts. Change what they ask for in the open checkpoints, and reply with the whole corrected plan file.`);
  } else if (repeat !== undefined) {
    parts.push(`Checkpoint ${checkpointId} failed in a way that a rebuild does not change; what repeated stands above. Change the plan, not only the code: correct the use command, a criterion, or which task owns the file that must change, and reply with the whole corrected plan file.`);
  } else if (advice !== undefined) {
    parts.push(`Checkpoint ${checkpointId} failed at the top of the ladder again after a re-plan. This is the last re-plan before the owner is asked. ${advice} Reply with the whole corrected plan file.`);
  } else if (use !== undefined) {
    parts.push(`The use command of checkpoint ${checkpointId} failed; its output stands above. Correct the use command or the tasks of the open checkpoints, and reply with the whole corrected plan file.`);
  } else {
    parts.push(`Checkpoint ${checkpointId} failed at the top of the ladder. Reply with the whole corrected plan file.`);
  }
  return parts.join('\n\n') + '\n';
}

// The checkpoints, tasks and criteria of the given checkpoints, taken from one plan.
function doneParts(plan: Plan, doneIds: Set<string>): { checkpoints: unknown[]; tasks: unknown[]; criteria: unknown[] } {
  const checkpoints = plan.checkpoints.filter((c) => doneIds.has(c.id));
  const tasks = plan.tasks.filter((t) => doneIds.has(t.checkpoint));
  const taskIds = new Set(tasks.map((t) => t.id));
  const criteria = plan.criteria.filter((c) => taskIds.has(c.task));
  return { checkpoints, tasks, criteria };
}

export function acceptReplan(oldText: string, reply: string): { text: string } | { errors: string[] } {
  const lines = withoutPrinciples(reply.replace(/\r\n/g, '\n')).split('\n');
  const start = lines.findIndex((l) => l.startsWith('# '));
  if (start < 0) return { errors: ['no plan in the reply'] };
  const text = lines.slice(start).join('\n').trimEnd() + '\n';

  const next = loadPlan(text);
  if (next.plan === null || next.errors.length > 0) {
    return { errors: next.errors.length > 0 ? next.errors : ['no plan in the reply'] };
  }
  const old = loadPlan(oldText);
  if (old.plan === null) return { errors: ['cannot read the old plan'] };

  const oldCps = old.plan.checkpoints;
  const newCps = next.plan.checkpoints;
  if (JSON.stringify(oldCps.map((c) => c.id)) !== JSON.stringify(newCps.map((c) => c.id))) {
    return { errors: ['checkpoints changed'] };
  }

  const errors: string[] = [];
  for (const c of oldCps) {
    const n = newCps.find((x) => x.id === c.id);
    if (c.status === 'open' && n !== undefined && n.status !== 'open') {
      errors.push(`${c.id}: only the driver sets a checkpoint to done`);
    }
  }

  const doneIds = new Set(oldCps.filter((c) => c.status === 'done').map((c) => c.id));
  const before = doneParts(old.plan, doneIds);
  const after = doneParts(next.plan, doneIds);
  if (JSON.stringify(before.checkpoints) !== JSON.stringify(after.checkpoints)) errors.push('a done checkpoint changed');
  if (JSON.stringify(before.tasks) !== JSON.stringify(after.tasks)) errors.push('tasks of a done checkpoint changed');
  if (JSON.stringify(before.criteria) !== JSON.stringify(after.criteria)) errors.push('criteria of a done checkpoint changed');

  return errors.length > 0 ? { errors } : { text };
}
