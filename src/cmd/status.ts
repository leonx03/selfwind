import { statusOf } from '../status.ts';

export const summary = 'status: show every plan in one of the four states, with its open questions';

export async function main(args: string[]): Promise<number> {
  if (args.length > 0) {
    process.stderr.write('usage: selfwind status\n');
    return 2;
  }
  try {
    const plans = statusOf(process.cwd());
    if (plans.length === 0) {
      process.stdout.write('no plans\n');
      return 0;
    }
    const lines: string[] = [];
    for (const p of plans) {
      const note = p.note === '' ? '' : ` (${p.note})`;
      lines.push(`${p.state.padEnd(12)} ${p.id}${note}`);
      for (const q of p.questions) {
        lines.push(`  ${q.id}: ${q.question}`);
        lines.push(`    recommendation: ${q.recommendation}`);
      }
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
