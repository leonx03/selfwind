import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const summary = 'version: print the package version';

export async function main(args: string[]): Promise<number> {
  if (args.length > 0) {
    process.stderr.write('usage: selfwind version\n');
    return 2;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
  process.stdout.write(`${pkg.version}\n`);
  return 0;
}
