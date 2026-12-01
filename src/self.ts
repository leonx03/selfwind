// The entry point of the Selfwind that runs: bin/selfwind.ts in a clone, bin/selfwind.js in a package that scripts/build.ts made.
// It ends the way this file ends.
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);

export const BIN: string = join(dirname(HERE), '..', 'bin', `selfwind${extname(HERE)}`);

// The oldest Node that runs Selfwind: the number `engines` of package.json asks.
export const NODE = 24;

// The line for a Node that is too old, or null for one that is new enough. `version` is what `process.versions.node` gives: `22.14.0`.
export function nodeLine(version: string): string | null {
  if (Number(version.split('.')[0]) >= NODE) return null;
  return `selfwind needs Node ${NODE} or newer, and this is Node ${version}. Get it from https://nodejs.org`;
}
