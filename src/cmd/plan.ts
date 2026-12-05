import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSession } from '../adapters/claude-code-open.ts';
import { modelsOf, readConfig } from '../config.ts';
import { DIRECTION_SHAPE, directionOf, directionText } from '../direction.ts';
import { BIN } from '../self.ts';
import { principlesIndex } from '../principles.ts';

export const summary = 'plan "<idea>" [--print]: open a plan session for an idea';

export type Open = (opts: { prompt: string; cwd: string; model: string; effort: string }) => Promise<number>;

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_PROMPT = 30000;
const USAGE = 'usage: selfwind plan "<idea>" [--print] | selfwind plan --show <file>';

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

// The first message of a plan session: the plan skill, then the session brief.
export function opening(root: string, idea: string): string {
  const skill = readFileSync(join(SELFWIND, 'skills', 'plan', 'SKILL.md'), 'utf8');
  const ideaLines = ['## Idea', '', idea, ''];
  const bin = BIN;
  const brief = [
    '# Session brief',
    '',
    ...ideaLines,
    '## Direction shape',
    '',
    ...DIRECTION_SHAPE,
    '',
    '## This repo',
    '',
    `- Root: ${root}`,
    '- Direction file: .selfwind/direction.json',
    `- Show command: node ${bin} plan --show .selfwind/direction.json`,
    `- Start command: node ${bin} start "<goal>"`,
  ];
  return `${bodyOf(skill)}\n\n${principlesIndex()}\n\n${brief.join('\n')}\n`;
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
  const open: Open = opts.open ?? openSession;
  const [model, effort] = modelsOf(config, 'intake')[0];
  return open({ prompt: text, cwd: opts.root, model, effort });
}

// Prints a direction file as plain text. Returns the exit code.
function showDirection(file: string): number {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    const reason = (e as Error).message;
    process.stderr.write(`${reason}\n`);
    return 1;
  }
  const got = directionOf(text);
  if ('error' in got) {
    process.stderr.write(`the direction does not pass the check: ${got.error}\nFix only what failed in the direction file, keep the rest as it is, and run the show command again.\n`);
    return 1;
  }
  process.stdout.write(`${directionText(got.direction)}\n`);
  return 0;
}

export async function main(args: string[]): Promise<number> {
  const ideas: string[] = [];
  const shows: string[] = [];
  let prints = 0;
  let bad = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--print') prints++;
    else if (a === '--show') {
      const file = args[i + 1];
      if (file === undefined || file.startsWith('--')) bad = true;
      else shows.push(file);
      i++;
    } else if (a.startsWith('--')) bad = true;
    else ideas.push(a);
  }
  if (shows.length > 0) {
    if (bad || shows.length > 1 || prints > 0 || ideas.length > 0 || shows[0].trim() === '') {
      process.stderr.write(`${USAGE}\n`);
      return 2;
    }
    return showDirection(shows[0]);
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
