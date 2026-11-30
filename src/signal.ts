// The signal to the daemon: a knock on its endpoint. The daemon answers and starts a round.
import os from 'node:os';
import { endpointName, knock } from './endpoint.ts';
import { readRepos, sameRepo } from './repos.ts';

export type HandOver = 'daemon' | 'unlisted' | 'none';

// Knocks on the daemon of a home. True when a daemon holds the endpoint.
export async function tellDaemon(home: string = os.homedir()): Promise<boolean> {
  const who = await knock(endpointName(home, 'daemon'));
  return who !== null;
}

// Tells the daemon that a repo has work, and says who carries it on.
export async function handOver(root: string, home: string = os.homedir()): Promise<HandOver> {
  if (!(await tellDaemon(home))) return 'none';
  let listed = false;
  try {
    listed = readRepos(home).some((r) => sameRepo(r.path, root));
  } catch {
    listed = false;
  }
  return listed ? 'daemon' : 'unlisted';
}

// The last line of a command that wrote work down for a plan.
export function readyLine(planId: string, how: HandOver): string {
  if (how === 'daemon') return `ready ${planId}: the daemon carries it on`;
  if (how === 'unlisted') return `ready ${planId}: a daemon runs, but this repo is not on its list: selfwind repos add`;
  return `ready ${planId}: selfwind queue carries it on`;
}
