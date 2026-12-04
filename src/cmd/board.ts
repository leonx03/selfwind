import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boardData, boardHtml, pageHtml } from '../board.ts';
import { makeDemoHome } from '../boarddemo.ts';
import { planPanel } from '../boardplan.ts';
import { startBoard } from '../boardserver.ts';
import { boardLanguage, languageMark } from '../boardwords.ts';

export const summary = 'board --demo <folder>: serve the board with demo data from a new home in <folder>, until stopped';

const USAGE = 'usage: selfwind board --demo <folder>';

// Resolves on the first interrupt. Made only when the caller passes no stop promise.
function interrupted(): Promise<void> {
  return new Promise((resolveStop) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.once(signal, () => resolveStop());
  });
}

export async function main(args: string[], stop?: Promise<unknown>): Promise<number> {
  if (args.length !== 2 || args[0] !== '--demo') {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const folder = resolve(args[1]);
  if (existsSync(folder) && readdirSync(folder).length > 0) {
    process.stderr.write(`board: ${folder} is not empty\n`);
    return 1;
  }
  let server;
  try {
    mkdirSync(folder, { recursive: true });
    makeDemoHome(folder);
    server = await startBoard({
      port: 0,
      page: (token) => pageHtml(token, boardLanguage(folder)),
      fragment: async (f) => boardHtml(await boardData(folder), f) + languageMark(boardLanguage(folder)),
      plan: async (repo, id) => planPanel(folder, repo, id),
    });
  } catch (e) {
    process.stderr.write(`board: ${(e as Error).message}\n`);
    return 1;
  }
  process.stdout.write(`board: ${server.url}\n`);
  try {
    await (stop ?? interrupted());
  } finally {
    await server.close();
  }
  return 0;
}
