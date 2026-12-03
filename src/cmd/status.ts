import { statusOf } from '../status.ts';
import { gather, overviewLines } from '../overview.ts';
import { markOf, markText } from '../priority.ts';
import { readReplies, repliesNote } from '../replies.ts';

export const summary = 'status [--all]: show the plans of this repo in their four states, or with --all what is open in every repo on the list';

export async function main(args: string[]): Promise<number> {
  if (args.length === 1 && args[0] === '--all') return overview();
  if (args.length > 0) {
    process.stderr.write('usage: selfwind status [--all]\n');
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
      const t = markText(markOf(process.cwd(), p.id));
      const mark = t === '' ? '' : ` [${t}]`;
      const note = p.note === '' ? '' : ` (${p.note})`;
      let said = '';
      try {
        const replies = repliesNote(readReplies(process.cwd(), p.id));
        said = replies === '' ? '' : ` · ${replies}`;
      } catch (e) {
        said = ` · replies do not read: ${(e as Error).message}`;
      }
      lines.push(`${p.state.padEnd(12)} ${p.id}${mark}${note}${said}`);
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

// The overview of every repo on the list of this home.
async function overview(): Promise<number> {
  try {
    const lines = overviewLines(await gather());
    process.stdout.write(`${lines.join('\n')}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
