#!/usr/bin/env node
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface Command {
  summary: string;
  main(args: string[]): Promise<number>;
}

const cmdDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cmd');

async function load(name: string): Promise<Command> {
  return (await import(pathToFileURL(join(cmdDir, `${name}.ts`)).href)) as Command;
}

async function usage(): Promise<number> {
  const names = readdirSync(cmdDir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => f.slice(0, -3))
    .sort();
  const lines = ['usage: selfwind <command> [args]', ''];
  for (const name of names) lines.push(`  ${(await load(name)).summary}`);
  process.stderr.write(`${lines.join('\n')}\n`);
  return 2;
}

const [name, ...rest] = process.argv.slice(2);
if (!name || !/^[a-z][a-z-]*$/.test(name) || !existsSync(join(cmdDir, `${name}.ts`))) {
  process.exitCode = await usage();
} else {
  process.exitCode = await (await load(name)).main(rest);
}
