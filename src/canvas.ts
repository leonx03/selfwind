import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitAsync } from './tree.ts';
import type { Question } from './align.ts';

export const CANVAS_PLAN = 'canvas';
export const CANVAS_QUESTION = 'publish';
export interface Behind { link: string; base: string; head: string; commits: number; artboards: string[] }

export function canvasFile(root: string): string {
  return join(root, '.selfwind', 'canvas.json');
}

export function canvasLink(designText: string): string | null {
  const m = /https:\/\/claude\.ai\/[^\s)\]>`]*/.exec(designText);
  return m ? m[0] : null;
}

function publishedCommit(root: string): string | null {
  const file = canvasFile(root);
  if (!existsSync(file)) return null;
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
    const commit = (data as { commit?: unknown }).commit;
    return typeof commit === 'string' && /^[0-9a-fA-F]{4,64}$/.test(commit) ? commit : null;
  } catch {
    return null;
  }
}

export async function canvasBehind(root: string, ref: string): Promise<Behind | null> {
  try {
    const designFile = join(root, 'DESIGN.md');
    if (!existsSync(designFile)) return null;
    const link = canvasLink(readFileSync(designFile, 'utf8'));
    if (link === null) return null;
    let base = publishedCommit(root);
    if (base === null) {
      base = (await gitAsync(root, ['log', '-1', '--format=%H', ref, '--', 'DESIGN.md'])).trim();
      if (base === '') return null;
    }
    const count = Number((await gitAsync(root, ['rev-list', '--count', `${base}..${ref}`, '--', 'design/'])).trim());
    if (!(count > 0)) return null;
    const head = (await gitAsync(root, ['rev-parse', ref])).trim();
    const names = await gitAsync(root, ['diff', '--name-only', base, ref, '--', 'design/project/']);
    const artboards = names
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '')
      .map((l) => l.replace(/^design\/project\//, ''));
    return { link, base, head, commits: count, artboards };
  } catch {
    return null;
  }
}

export function recordPublish(root: string, commit: string): void {
  const file = canvasFile(root);
  mkdirSync(join(root, '.selfwind'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ commit })}\n`);
  renameSync(tmp, file);
}

export function canvasTitle(b: Behind): string {
  return b.commits === 1
    ? 'The design canvas is 1 commit behind'
    : `The design canvas is ${b.commits} commits behind`;
}

export function canvasQuestion(b: Behind): Question {
  const changed = b.artboards.length > 0
    ? `Changed: ${b.artboards.join(', ')}.`
    : 'Changed: files of design/ outside design/project/.';
  return {
    id: CANVAS_QUESTION,
    question: `${changed} Run selfwind canvas publish in this repo: it opens Claude Code on your own login to publish them to the canvas. Answer Published when the canvas shows them.`,
    recommendation: 'Published',
    answer: null,
    asked_at: 0,
    answered_at: null,
  };
}

export function publishPrompt(b: Behind): string {
  return [
    `Publish the changed files of design/project/ to the design canvas at ${b.link}.`,
    `These files changed since the last publish, commit ${b.base}:`,
    ...b.artboards.map((a) => `- design/project/${a}`),
    `See what changed with: git diff ${b.base} ${b.head} -- design/project/`,
    `Upload each file whole, as it stands at commit ${b.head}. Change nothing in the repo.`,
    'When the canvas shows them, say so and end the session.',
  ].join('\n');
}
