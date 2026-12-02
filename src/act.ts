import type { Action } from './actions.ts';
import { stepLines } from './actions.ts';

// A run step whose command failed: its number, its exit code (null when it did not start) and the asked values of this call.
export interface Failed { step: number; code: number | null; asked: [string, string][] }

// What the runner talks to: the human's screen and keyboard, and the commands it starts.
export interface Io {
  say(line: string): void;
  ask(): string | null;
  run(command: string[]): number | null | Promise<number | null>;
  failed?(f: Failed): void;
}

export interface Outcome { ok: boolean; failedAt: number | null }

const REF = /\{([a-z][a-z0-9_]*)\}/g;

// Runs an action step by step. Steps are numbered from 1. A rerun from step k goes on at k.
export async function runAction(action: Action, io: Io, startAt = 1): Promise<Outcome> {
  const steps = action.steps;
  const last = steps.length - 1;
  const lines = stepLines(action);
  const from = Number.isInteger(startAt) && startAt >= 1 && startAt <= steps.length ? startAt : 1;
  const k = from - 1;
  const values = new Map<string, string>();
  let loggedIn = false;

  // The names that a run step in this call holds: every run step from k on, and the login steps before k.
  const needed = new Set<string>();
  steps.forEach((s, i) => {
    if (s.kind !== 'run' || (i < k && !s.login)) return;
    for (const c of s.command) for (const m of c.matchAll(REF)) needed.add(m[1]);
  });

  const fill = (command: string[]): string[] => command.map((c) => c.replace(REF, (m: string, name: string) => values.get(name) ?? m));

  // The asked values of this call, in the order of the steps.
  const asked = (): [string, string][] => {
    const pairs: [string, string][] = [];
    for (const s of steps) {
      const value = s.kind === 'ask' ? values.get(s.name) : undefined;
      if (s.kind === 'ask' && value !== undefined) pairs.push([s.name, value]);
    }
    return pairs;
  };

  // Runs one step, shown already. Gives the reason it failed, or null when it went on.
  const once = async (i: number): Promise<string | null> => {
    const s = steps[i];
    const n = i + 1;
    if (s.kind === 'ask') {
      const line = io.ask();
      const value = line === null ? '' : line.trim();
      if (value === '') return `step ${n} failed: no value`;
      values.set(s.name, value);
      return null;
    }
    if (s.kind === 'open') {
      io.say('press Enter when it is done');
      return io.ask() === null ? `step ${n} failed: the input ended` : null;
    }
    if (s.destructive) {
      io.say(`step ${n} is marked destructive. Go on? y/N`);
      const answer = io.ask();
      if (answer === null || !['y', 'Y'].includes(answer.trim())) return `step ${n} failed: not confirmed`;
    }
    const code = await io.run(fill(s.command));
    if (code !== 0) io.failed?.({ step: n, code, asked: asked() });
    if (code === null) return `step ${n} failed: the command did not start`;
    if (code !== 0) return `step ${n} failed: exit code ${code}`;
    if (s.login) loggedIn = true;
    return null;
  };

  if (k > 0) io.say(`going on at step ${from}`);
  const logoutAt = steps.findIndex((s) => s.kind === 'run' && s.logout === true);
  let failure: string | null = null;
  let failedIndex = -1;
  for (let i = 0; i <= last; i++) {
    const s = steps[i];
    // Before k only a login runs again, and an ask runs again when a run of this call holds its name.
    if (i < k && !(s.kind === 'run' && s.login) && !(s.kind === 'ask' && needed.has(s.name))) continue;
    // The logout runs only after a login that went on in this call.
    if (s.kind === 'run' && s.logout && !loggedIn) continue;
    io.say(lines[i]);
    const reason = await once(i);
    if (reason !== null) {
      failure = reason;
      failedIndex = i;
      break;
    }
  }

  if (failure === null) {
    io.say(`done ${action.id}`);
    return { ok: true, failedAt: null };
  }
  io.say(failure);
  const failedAt = failedIndex < k ? from : failedIndex + 1;
  const logout = logoutAt >= 0 ? steps[logoutAt] : null;
  if (loggedIn && logout !== null && logout.kind === 'run' && failedIndex !== logoutAt) {
    io.say('logging out');
    if ((await io.run(fill(logout.command))) !== 0) io.say('the logout failed');
  }
  return { ok: false, failedAt };
}
