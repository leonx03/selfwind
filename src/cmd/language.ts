import { LANGUAGES, readLanguage, writeLanguage } from '../language.ts';
import type { Language } from '../language.ts';

export const summary = 'language [en|nl]: the language agents write the owner\'s questions and directions in';

const USAGE = 'usage: selfwind language [en|nl]';

function fail(message: string, code: number): number {
  process.stderr.write(`${message}\n`);
  return code;
}

function isLanguage(code: string): code is Language {
  return Object.prototype.hasOwnProperty.call(LANGUAGES, code);
}

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) {
    try {
      const language = readLanguage();
      process.stdout.write(`${language} (${LANGUAGES[language]})\n`);
      return 0;
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err), 1);
    }
  }
  if (args.length !== 1 || !isLanguage(args[0])) return fail(USAGE, 2);
  const language = args[0];
  try {
    writeLanguage(language);
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err), 1);
  }
  const name = LANGUAGES[language];
  process.stdout.write(`language ${language} (${name}): the next questions, recommendations and directions are written in ${name}; plans, goals and code stay English\n`);
  return 0;
}
