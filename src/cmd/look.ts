import { resolve } from 'node:path';
import { takePictures } from '../look.ts';
import type { LookResult } from '../look.ts';

export const summary = 'look <folder>: take pictures of the board as built and of its artboard, from the current folder, into <folder>';

const USAGE = 'usage: selfwind look <folder>';

// Takes the four pictures of the folder you are in into <folder>, one line per picture.
export async function main(
  args: string[],
  take: (work: string, outDir: string) => Promise<LookResult> = takePictures,
): Promise<number> {
  if (args.length !== 1) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const result = await take(process.cwd(), resolve(args[0]));
  if ('pictures' in result) {
    for (const p of result.pictures) process.stdout.write(`picture: ${p.file}\n`);
    return 0;
  }
  if ('skipped' in result) {
    process.stdout.write(`look skipped: ${result.skipped}\n`);
    return 0;
  }
  process.stderr.write(`look failed: ${result.failed}\n`);
  return 1;
}
