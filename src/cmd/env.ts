import { cleanEnv } from '../env.ts';

export const summary = 'env: print the names a session would get, sorted, never a value';

export async function main(_args: string[]): Promise<number> {
  const names = Object.keys(cleanEnv(process.env)).sort();
  process.stdout.write(names.map((n) => `${n}\n`).join(''));
  return 0;
}
