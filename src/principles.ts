// The principles: one short file per principle in the folder principles/ of the install. A brief carries only the index
// of them; a session reads the body of one when its `when` line fits what it does.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { append } from './ledger.ts';
import { fencedBlocks } from './verdict.ts';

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

// One principle a reply names: its name and the change it made, as the session wrote them.
export interface Applied { name: string; change: string }

const CHANGE_MAX = 300;

function normalize(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function isFenceLine(line: string): boolean {
  return line.trimEnd().startsWith('```');
}

// The principles block at the end of a text: the lines between its opening line and the last line, and the text above it.
// Null when the text does not end with one.
function blockAtEnd(text: string): { head: string[]; inner: string[] } | null {
  const lines = normalize(text).replace(/\s+$/, '').split('\n');
  const last = lines.length - 1;
  if (last < 1 || lines[last].trimEnd() !== '```') return null;
  let open = last - 1;
  while (open >= 0 && !isFenceLine(lines[open])) open--;
  if (open < 0 || lines[open].trimEnd() !== '```principles') return null;
  return { head: lines.slice(0, open), inner: lines.slice(open + 1, last) };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// The list `principles` of a record, or null when the value is no such record.
function recordList(value: unknown): unknown[] | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const list = (value as Record<string, unknown>).principles;
  return Array.isArray(list) ? list : null;
}

// The items a reply names: the list of its principles block at the end, else the list of the last fenced record that holds one,
// else the list of the whole text when it is one record.
function itemsOf(text: string): unknown[] {
  const block = blockAtEnd(text);
  if (block !== null) {
    const list = parseJson(block.inner.join('\n'));
    return Array.isArray(list) ? list : [];
  }
  const blocks = fencedBlocks(normalize(text).split('\n'));
  for (let i = blocks.length - 1; i >= 0; i--) {
    const list = recordList(parseJson(blocks[i].join('\n')));
    if (list !== null) return list;
  }
  return recordList(parseJson(normalize(text).trim())) ?? [];
}

function knownNames(): string[] {
  try {
    return loadPrinciples().map((p) => p.name);
  } catch {
    return [];
  }
}

// The principles a reply names. An item is kept when its name is one of `names` and no kept item had that name before,
// and its change, trimmed, is one non-empty line, cut to CHANGE_MAX characters. At most names.length items are kept.
export function principlesOf(text: string, names: string[] = knownNames()): Applied[] {
  try {
    if (typeof text !== 'string' || !Array.isArray(names)) return [];
    const known = new Set<string>(names);
    const seen = new Set<string>();
    const out: Applied[] = [];
    for (const item of itemsOf(text)) {
      if (out.length >= names.length) break;
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const { name, change } = item as Record<string, unknown>;
      if (typeof name !== 'string' || !known.has(name) || seen.has(name)) continue;
      if (typeof change !== 'string') continue;
      const line = change.trim();
      if (line === '' || /[\r\n]/.test(line)) continue;
      seen.add(name);
      out.push({ name, change: line.slice(0, CHANGE_MAX) });
    }
    return out;
  } catch {
    return [];
  }
}

// The text without its principles block at the end, with the white space before the block removed. A text without one is kept as it is.
export function withoutPrinciples(text: string): string {
  const block = blockAtEnd(text);
  return block === null ? text : block.head.join('\n').replace(/\s+$/, '');
}

// One ledger line per principle the reply names, with the time, plan and role of its session line.
export function appendPrinciples(file: string, text: string, base: { at: number; plan: string; role: string }): void {
  for (const p of principlesOf(text)) {
    append(file, { kind: 'principle', at: base.at, plan: base.plan, role: base.role, name: p.name, change: p.change });
  }
}
