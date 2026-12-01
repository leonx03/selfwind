import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSession } from '../adapters/claude-code-open.ts';
import { modelsOf, readConfig } from '../config.ts';
import { BIN } from '../self.ts';

export const summary = 'plan "<idea>" [--print]: open a plan session for an idea';

export type Open = (opts: { prompt: string; cwd: string; model: string; effort: string }) => Promise<number>;

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_PROMPT = 30000;
const USAGE = 'usage: selfwind plan "<idea>" [--print]';

// The body of a skill text: what follows its front matter.
export function bodyOf(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const marks: number[] = [];
  lines.forEach((line, i) => {
    if (line === '---') marks.push(i);
  });
  if (marks.length < 2) throw new Error('no front matter in the plan skill');
  return lines.slice(marks[1] + 1).join('\n').trim();
}

function numbersIn(dir: string): number[] {
  if (!existsSync(dir)) return [];
  const found: number[] = [];
  for (const name of readdirSync(dir)) {
    const m = /^(\d{4})-/.exec(name);
    if (m) found.push(Number(m[1]));
  }
  return found;
}

// The next free plan number of a repo, as four digits.
export function nextNumber(root: string): string {
  const taken = [...numbersIn(join(root, 'plans')), ...numbersIn(join(root, '.selfwind', 'drafts'))];
  const next = Math.max(0, ...taken) + 1;
  return String(next).padStart(4, '0');
}

// The first message of a plan session: the plan skill, then the session brief.
export function opening(root: string, idea: string): string {
  const skill = readFileSync(join(SELFWIND, 'skills', 'plan', 'SKILL.md'), 'utf8');
  const number = nextNumber(root);
  const form = join(SELFWIND, 'skills', 'lead', 'SKILL.md');
  const bin = BIN;
  const ideaLines = ['## Idea', '', idea, ''];
  const brief = [
    '# Session brief',
    '',
    ...ideaLines,
    '## This repo',
    '',
    `- Root: ${root}`,
    `- Next plan number: ${number}`,
    `- Draft file: .selfwind/drafts/${number}-<short name>.md`,
    '- Short name: lower-case letters, digits and hyphens, starting with a letter or a digit',
    `- Plan form file: ${form}`,
    `- Check command: node ${bin} check <draft file>`,
    `- Add command: node ${bin} add <draft file>`,
  ];
  return `${bodyOf(skill)}\n\n${brief.join('\n')}\n`;
}

// Opens the session, or prints its first message. Returns the exit code.
export async function planSession(opts: { root: string; idea: string; print?: boolean; open?: Open; out?: (text: string) => void }): Promise<number> {
  const idea = opts.idea.trim();
  if (idea === '') throw new Error('an idea is needed');
  const text = opening(opts.root, idea);
  const out = opts.out ?? ((t: string) => { process.stdout.write(t); });
  if (opts.print) { out(text); return 0; }
  if (text.length > MAX_PROMPT) throw new Error('the idea is too long for one command line: put it in a file and name the file in the idea');
  const { config, errors } = readConfig(opts.root);
  if (config === null) throw new Error(errors.join('; '));
  mkdirSync(join(opts.root, '.selfwind', 'drafts'), { recursive: true });
  const open: Open = opts.open ?? openSession;
  const [model, effort] = modelsOf(config, 'planner')[0];
  return open({ prompt: text, cwd: opts.root, model, effort });
}

export async function main(args: string[]): Promise<number> {
  const ideas: string[] = [];
  let prints = 0;
  let bad = false;
  for (const a of args) {
    if (a === '--print') prints++;
    else if (a.startsWith('--')) bad = true;
    else ideas.push(a);
  }
  if (bad || prints > 1 || ideas.length !== 1 || ideas[0].trim() === '') {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    return await planSession({ root: process.cwd(), idea: ideas[0], print: prints === 1 });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
