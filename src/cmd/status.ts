import os from 'node:os';
import { isAbsolute, relative, sep } from 'node:path';
import { liveLine, liveSessions, streamDir } from '../stream.ts';
import { statusOf } from '../status.ts';
import { gather, overviewLines } from '../overview.ts';
import { markOf, markText } from '../priority.ts';
import { readReplies, repliesNote } from '../replies.ts';
import { ledgerFile, read, regradeTally } from '../ledger.ts';
import { readRepos } from '../repos.ts';
import { touchLines } from '../touches.ts';

export const summary = 'status [--all]: show the plans of this repo in their four states, or with --all what is open in every repo on the list';

export async function main(args: string[]): Promise<number> {
  if (args.length === 1 && args[0] === '--all') return overview();
  if (args.length > 0) {
    process.stderr.write('usage: selfwind status [--all]\n');
    return 2;
  }
  try {
    const plans = statusOf(process.cwd());
    const lines: string[] = [];
    if (plans.length === 0) lines.push('no plans');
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
    const here = process.cwd();
    const running = liveSessions(streamDir()).filter((l) => {
      const rel = relative(here, l.start.cwd);
      return !rel.startsWith('..') && !isAbsolute(rel);
    });
    if (running.length > 0) lines.push('', 'running:', ...running.map((l) => `  ${liveLine(l, Date.now(), whereOf(here, l.start.cwd))}`));
    const touches = touchLines(read(ledgerFile(process.cwd())), Date.now());
    if (touches.length > 0) lines.push('', ...touches);
    const tally = regradeTally(read(ledgerFile(process.cwd())));
    if (tally.passed + tally.failed > 0) {
      const stop = tally.stopped ? ', short route step up stopped' : '';
      lines.push('', `regrades: ${tally.passed} passed, ${tally.failed} failed${stop}`);
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}

// The folder of a running session as status shows it: relative to the repo, with forward slashes, or . for the repo itself.
function whereOf(here: string, cwd: string): string {
  const rel = relative(here, cwd).split(sep).join('/');
  return rel === '' ? '.' : rel;
}

// The touch lines of one repo, or the reason its ledger does not read.
function repoTouches(path: string): string[] {
  try {
    return touchLines(read(ledgerFile(path)), Date.now());
  } catch (e) {
    return [`touches do not read: ${(e as Error).message}`];
  }
}

// The overview of every repo on the list of this home, with the touches of each repo.
async function overview(): Promise<number> {
  try {
    const lines = overviewLines(await gather());
    for (const repo of readRepos(os.homedir())) {
      const got = repoTouches(repo.path);
      if (got.length === 0) continue;
      lines.push('', repo.path, ...got.map((l) => `  ${l}`));
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
