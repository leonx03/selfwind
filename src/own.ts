import { git } from './tree.ts';

// The diff of the checkpoint's own commits: merge commits and main's files stay out.
export function ownDiff(work: string, base: string, planFile: string): { diff: string; names: string[] } {
  const out = git(work, ['-c', 'core.quotePath=false', 'log', '--first-parent', '--no-merges', '--no-renames', '--name-only', '--format=', `${base}..HEAD`]);
  const paths = [...new Set(out.split(/\r?\n/).filter((l) => l !== '' && l !== planFile))];
  if (paths.length === 0) return { diff: '', names: [] };
  const diff = git(work, [
    '-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
    base, 'HEAD', '--', ...paths,
  ]);
  const names = git(work, ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--', ...paths]);
  return { diff, names: names.split('\0').filter((name) => name !== '') };
}
