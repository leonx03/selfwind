// The language agents write the owner's questions and directions in: one per user, for every repo.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';

export const LANGUAGES = { en: 'English', nl: 'Dutch' } as const;
export type Language = keyof typeof LANGUAGES;

// <home>/.selfwind/language.json
export function languageFile(home: string = os.homedir()): string {
  return join(home, '.selfwind', 'language.json');
}

// Checks the text of the setting. null, no file, is English.
export function loadLanguage(text: string | null): { language: Language } | { error: string } {
  if (text === null) return { language: 'en' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'language: not valid JSON' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { error: 'language: must be a JSON object' };
  }
  const o = data as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (k !== 'language') return { error: `language: unknown field ${k}` };
  }
  if (!('language' in o)) return { error: 'language: missing field language' };
  const code = o.language;
  if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(LANGUAGES, code)) {
    return { error: `language: ${String(code)} is not one of ${Object.keys(LANGUAGES).join(', ')}` };
  }
  return { language: code as Language };
}

// Reads the setting of a home. Throws when the file does not pass loadLanguage.
export function readLanguage(home: string = os.homedir()): Language {
  const file = languageFile(home);
  const r = loadLanguage(existsSync(file) ? readFileSync(file, 'utf8') : null);
  if ('error' in r) throw new Error(`cannot read ${file}: ${r.error}`);
  return r.language;
}

// Writes the setting of a home, whole or not at all.
export function writeLanguage(language: Language, home: string = os.homedir()): void {
  const file = languageFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ language })}\n`);
  renameSync(tmp, file);
}
