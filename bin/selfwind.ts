#!/usr/bin/env node
import { existsSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nodeLine } from '../src/self.ts';

interface Command {
  summary: string;
  main(args: string[]): Promise<number>;
}

// A Node that is too old gets one line and no command.
const old = nodeLine(process.versions.node);
if (old !== null) {
  process.stderr.write(`${old}\n`);
  process.exit(1);
}

const here = fileURLToPath(import.meta.url);
const cmdDir = join(dirname(here), '..', 'src', 'cmd');
// The files of the commands end the way this file ends: .ts in a clone, .js in a package.
const ext = extname(here);

async function load(name: string): Promise<Command> {
  return (await import(pathToFileURL(join(cmdDir, `${name}${ext}`)).href)) as Command;
}

async function usage(): Promise<number> {
  const names = readdirSync(cmdDir)
    .filter((f) => f.endsWith(ext))
    .map((f) => f.slice(0, -ext.length))
    .sort();
  const lines = ['usage: selfwind <command> [args]', ''];
  for (const name of names) lines.push(`  ${(await load(name)).summary}`);
  process.stderr.write(`${lines.join('\n')}\n`);
  return 2;
}

const [name, ...rest] = process.argv.slice(2);
if (!name || !/^[a-z][a-z-]*$/.test(name) || !existsSync(join(cmdDir, `${name}${ext}`))) {
  process.exitCode = await usage();
} else {
  process.exitCode = await (await load(name)).main(rest);
}
