import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { addQuestions, goalFile, writeQuestions } from './align.ts';
import { writeRepos } from './repos.ts';
import { seatFile } from './seats.ts';
import { branchName } from './tree.ts';

// Demo data for `selfwind board --demo`: two repos on the list, and plans in each lane.
const ATTACH = '0001-attach-from-board';
const FIX = '0002-fix-the-board-scroll';
const BUILDING = '0003-show-the-lanes';
const BACKUP = '0004-nightly-backup';
const TASK_FILE = 'src/demo.ts';

interface Demo { id: string; title: string; goal: string; plan: boolean; open?: boolean }

const SELFWIND_PLANS: Demo[] = [
  { id: ATTACH, title: 'Attach a repo from the board', goal: 'Attach a repo from the board.', plan: false, open: true },
  { id: FIX, title: 'Fix the board scroll', goal: 'Bug: the board scroll jumps when a card opens.', plan: true },
  { id: BUILDING, title: 'Show the lanes', goal: 'Show the three lanes on the board.', plan: true },
];
const INFRA_PLANS: Demo[] = [
  { id: BACKUP, title: 'Nightly backup', goal: 'Back up the board data every night.', plan: true },
];

const SEATS = [
  { name: 'leon', harness: 'claude-code', dir: null },
  { name: 'agents', harness: 'claude-code', dir: null },
];

const fence = (data: unknown): string => ['```json', JSON.stringify(data, null, 2), '```'].join('\n');

// A plan file that loadPlan reads: seven sections, and one task, checkpoint and criterion.
function planText(demo: Demo): string {
  const tasks = [{ id: 't1', checkpoint: 'c1', title: 'Show the card', owns: [TASK_FILE], waits: [], why: 'The demo needs one task.', rules: [{ rule: 'The card shows in its lane.', test: 'demo card: the card shows in its lane' }] }];
  const checkpoints = [{ id: 'c1', title: 'The card', delivers: 'A card on the board', use: ['node', '--test'], status: 'open', commit: null, evidence: null }];
  const proof = [{ id: 'k1', task: 't1', claim: 'The card shows in its lane.', test: ['node', '--test'], mutation: { file: TASK_FILE, intent: 'Move the card out of its lane.', find: 'lane', replace: 'row' }, status: 'failed', evidence: null }];
  return [
    `# ${demo.title}`, '',
    '## Goal', '', demo.goal, '',
    '## Read first', '', '- README.md', '',
    '## Tasks', '', fence(tasks), '',
    '## Checkpoints', '', fence(checkpoints), '',
    '## How it runs', '', 'One checkpoint, run by the use step.', '',
    '## The proof', '', fence(proof), '',
    '## Review and hand over', '', 'The reviewer checks the card.', '',
  ].join('\n');
}

function git(cwd: string, args: string[]): void {
  const r = spawnSync('git', ['-c', 'user.name=selfwind-demo', '-c', 'user.email=demo@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd, shell: false, windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${r.stderr}`);
}

function writeText(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

// A repo with its files written first, then one commit.
function seedRepo(root: string, demos: Demo[]): void {
  mkdirSync(root, { recursive: true });
  git(root, ['init', '-q', '-b', 'main']);
  writeText(root, 'README.md', `${basename(root)} demo repo\n`);
  for (const d of demos) {
    writeText(root, goalFile(d.id), `${d.goal}\n`);
    if (d.plan) writeText(root, `plans/${d.id}.md`, planText(d));
    if (d.open) writeQuestions(root, d.id, addQuestions([], [{ id: 'q1', question: 'Should attach ask for the branch?', recommendation: 'Yes, ask for the branch and default to main.' }], Date.now()));
  }
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'demo: plans']);
}

export function makeDemoHome(home: string): void {
  const selfwind = join(home, 'repos', 'selfwind');
  const infrastructure = join(home, 'repos', 'infrastructure');
  seedRepo(selfwind, SELFWIND_PLANS);
  seedRepo(infrastructure, INFRA_PLANS);
  git(selfwind, ['branch', branchName(BUILDING), 'HEAD']);
  writeRepos([{ path: selfwind, branch: 'main' }, { path: infrastructure, branch: 'main' }], home);
  mkdirSync(dirname(seatFile(home)), { recursive: true });
  writeFileSync(seatFile(home), `${JSON.stringify(SEATS, null, 2)}\n`);
}
