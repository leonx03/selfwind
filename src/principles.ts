// The principles: one short file per principle in the folder principles/ of the install. A brief carries only the index
// of them; a session reads the body of one when its `when` line fits what it does.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRINCIPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'principles');

export interface Principle {
  name: string;
  when: string;
  file: string;
  body: string;
}

// One principle file: front matter between two lines `---`, then the body. Names the file in every error.
function parse(dir: string, fileName: string): Principle {
  const fail = (what: string) => new Error(`principle ${fileName}: ${what}`);
  const lines = readFileSync(join(dir, fileName), 'utf8').replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') throw fail('no front matter');
  const end = lines.indexOf('---', 1);
  if (end === -1) throw fail('no front matter');
  const fields = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    const at = line.indexOf(':');
    if (at === -1) continue;
    fields.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  const name = fields.get('name');
  const when = fields.get('when');
  if (!name) throw fail('no name');
  if (!when) throw fail('no when line');
  const body = lines.slice(end + 1).join('\n').trim();
  if (body === '') throw fail('empty body');
  const stem = fileName.slice(0, -'.md'.length);
  if (name !== stem) throw fail(`the name ${name} is not the file name ${stem}`);
  return { name, when, file: join(dir, fileName), body };
}

// Every principle of the folder, sorted by name. A file that does not end in .md is left out.
export function loadPrinciples(dir: string = PRINCIPLES_DIR): Principle[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => parse(dir, f));
}

// The index a brief carries: a heading, one line that says where the bodies are, and one line per principle.
export function principlesIndex(dir: string = PRINCIPLES_DIR): string {
  const shown = dir.replace(/\\/g, '/');
  const lines = ['## Principles', '', `Read \`${shown}/<name>.md\` only when its line fits what you do.`, ''];
  for (const p of loadPrinciples(dir)) lines.push(`- ${p.name}: ${p.when}`);
  return lines.join('\n');
}
