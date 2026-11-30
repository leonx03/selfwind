import { heal } from '../heal.ts';

export const summary = 'heal: run the suite on main and revert a red ship';

const USAGE = 'usage: selfwind heal';

export async function main(args: string[]): Promise<number> {
  if (args.length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const out = (line: string): void => { process.stdout.write(`${line}\n`); };
  try {
    const r = await heal({ root: process.cwd(), log: out });
    const code = r.state === 'green' ? 0 : 1;
    if (r.state === 'green') {
      out(`green ${r.main}`);
    } else if (r.state === 'no-suite') {
      process.stderr.write('no suite in selfwind.config.json\n');
    } else if (r.state === 'reverted') {
      out(`reverted ${r.plan} ${r.merge.slice(0, 7)} on ${r.main}${r.pushed ? ', pushed' : ''}`);
    } else {
      out(`red ${r.main}: ${r.detail}`);
    }
    return code;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
