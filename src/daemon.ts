// The loop of the daemon: rounds over the repos on the list, one queue run per repo and round.

export interface Target { path: string; branch: string }
export interface QueueRun { code: number | null; out: string[]; err: string[] }
export interface DaemonDeps {
  repos: () => Target[];
  branchOf: (path: string) => string | null;
  runQueue: (repo: Target, signal: AbortSignal, onLine: (line: string) => void) => Promise<QueueRun>;
  log: (line: string) => void;
  roundMs?: number;
  busyMs?: number;
  once?: boolean;
}
export interface Daemon { done: Promise<void>; wake(): void; stop(): void }

export const ROUND_MS = 300000;
export const BUSY_MS = 15000;
export const BUSY = 3;
const NOTHING = 'nothing to carry';

type Next = 'again' | 'busy' | 'idle';

export function startDaemon(deps: DaemonDeps): Daemon {
  const roundMs = deps.roundMs ?? ROUND_MS;
  const busyMs = deps.busyMs ?? BUSY_MS;
  const ac = new AbortController();
  const notes = new Map<string, string>();
  const last = new Map<string, string>();
  let stopping = false;
  let woken = false;
  let endWait: (() => void) | null = null;

  // Says a thing once: again only after it changed or was cleared.
  const note = (key: string, text: string): void => {
    if (notes.get(key) === text) return;
    notes.set(key, text);
    deps.log(text);
  };

  const wait = (ms: number): Promise<void> => new Promise((resolve) => {
    const end = (): void => { clearTimeout(timer); endWait = null; resolve(); };
    const timer = setTimeout(end, ms);
    endWait = end;
  });

  const round = async (): Promise<Next> => {
    let list: Target[];
    try {
      list = deps.repos();
    } catch (e) {
      note('list', `cannot read the repo list: ${(e as Error).message}`);
      return 'idle';
    }
    if (list.length === 0) {
      note('list', 'no repos on the list: add one with selfwind repos add');
      return 'idle';
    }
    notes.delete('list');
    let progress = false;
    for (const repo of list) {
      if (stopping) break;
      const branch = deps.branchOf(repo.path);
      if (branch === null) {
        note(repo.path, `skipped ${repo.path}: no branch is checked out there, or it is no repo`);
        continue;
      }
      if (branch !== repo.branch) {
        note(repo.path, `skipped ${repo.path}: on ${branch}, ships to ${repo.branch}`);
        continue;
      }
      const say = (line: string): void => { if (line !== NOTHING) deps.log(`${repo.path}: ${line}`); };
      let run: QueueRun;
      try {
        run = await deps.runQueue(repo, ac.signal, say);
      } catch (e) {
        note(repo.path, `skipped ${repo.path}: ${(e as Error).message}`);
        continue;
      }
      if (run.code === BUSY) {
        note('line', `${repo.path}: ${run.err[0] ?? 'the line is busy'}`);
        return 'busy';
      }
      notes.delete(repo.path);
      notes.delete('line');
      for (const line of run.err) deps.log(`${repo.path}: ${line}`);
      const first = run.out.find((l) => l.startsWith('queue '));
      const carried = first === undefined ? undefined : first.slice('queue '.length);
      if (carried !== undefined && carried !== last.get(repo.path)) progress = true;
      if (carried !== undefined) last.set(repo.path, carried);
    }
    return progress ? 'again' : 'idle';
  };

  const loop = async (): Promise<void> => {
    let next: Next = 'again';
    while (!stopping) {
      if (next !== 'again' && !woken) await wait(next === 'busy' ? busyMs : roundMs);
      if (stopping) break;
      woken = false;
      next = await round();
      if (deps.once) break;
    }
  };

  return {
    done: loop(),
    wake: (): void => { woken = true; endWait?.(); },
    stop: (): void => { stopping = true; ac.abort(); endWait?.(); },
  };
}
