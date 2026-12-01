// The entry point of the Selfwind that runs: bin/selfwind.ts in a clone, bin/selfwind.js in a package that scripts/build.ts made.
// It ends the way this file ends.
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);

export const BIN: string = join(dirname(HERE), '..', 'bin', `selfwind${extname(HERE)}`);
