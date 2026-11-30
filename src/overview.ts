// The overview over every repo on the list: who runs, what is building, what is open.
import os from 'node:os';
import { endpointName, knock } from './endpoint.ts';
import { inspect, readRepos } from './repos.ts';
import type { Repo } from './repos.ts';
import { statusOf } from './status.ts';
import type { PlanStatus } from './status.ts';

export interface RepoView { repo: Repo; branch: string | null; error: string | null; plans: PlanStatus[] }
export interface Overview { daemon: string | null; builder: string | null; repos: RepoView[] }

// What one repo shows: the branch that is checked out there and its plans that are not shipped.
export function viewRepo(repo: Repo): RepoView {
  const seen = inspect(repo.path);
  if ('error' in seen) return { repo, branch: null, error: seen.error, plans: [] };
  try {
    return { repo, branch: seen.branch, error: null, plans: statusOf(repo.path).filter((p) => p.state !== 'Shipped') };
  } catch (e) {
    return { repo, branch: seen.branch, error: (e as Error).message, plans: [] };
  }
}

// Asks the daemon and the builder of a home who they are, and reads every repo on its list.
export async function gather(home: string = os.homedir()): Promise<Overview> {
  const repos = readRepos(home);
  const daemon = await knock(endpointName(home, 'daemon'));
  const builder = await knock(endpointName(home, 'worker'));
  return { daemon, builder, repos: repos.map(viewRepo) };
}

// One of the two top lines: nobody, somebody without a line, or somebody with their line.
function who(line: string | null, none: string, some: string): string {
  if (line === null) return none;
  return line === '' ? some : `${some}, ${line}`;
}

// The lines of the overview, top to bottom.
export function overviewLines(o: Overview): string[] {
  const lines = [
    `daemon: ${who(o.daemon, 'not running', 'running')}`,
    `builder: ${who(o.builder, 'idle', 'building')}`,
  ];
  if (o.repos.length === 0) lines.push('', 'no repos on the list: add one with selfwind repos add');
  for (const v of o.repos) {
    lines.push('', `${v.repo.path}  ${v.repo.branch}`);
    if (v.error !== null) {
      lines.push(`  cannot read: ${v.error}`);
      continue;
    }
    if (v.branch !== v.repo.branch) lines.push(`  on ${v.branch}, ships to ${v.repo.branch}: the daemon skips this repo`);
    if (v.plans.length === 0) lines.push('  nothing open');
    for (const p of v.plans) {
      lines.push(`  ${p.state.padEnd(12)} ${p.id}${p.note === '' ? '' : ` (${p.note})`}`);
      for (const q of p.questions) {
        lines.push(`    ${q.id}: ${q.question}`);
        lines.push(`      recommendation: ${q.recommendation}`);
        lines.push(`      answer in ${v.repo.path}: selfwind answer ${p.id} ${q.id} <text> | --accept`);
      }
    }
  }
  return lines;
}
