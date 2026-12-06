import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeDir } from './fixtures/rm.ts';
import { openStream, streamDir } from '../src/stream.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');

// Writes one stream of a session whose harness is pid, with one open tool call.
function stream(home: string, cwd: string, pid: number, since: number, tool: { name: string; input: Record<string, string> }, opts: { ended?: boolean } = {}): void {
  const s = openStream(streamDir(home), { role: 'builder', seat: 'a', model: 'opus', effort: 'high', cwd, pid }, since);
  s.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `id-${since}`, name: tool.name, input: tool.input }] } }), since + 1000);
  if (opts.ended) s.end('done', since + 2000);
}

// Runs plain status in the project folder with a home of its own.
function status(home: string, project: string): string {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = home;
  env.USERPROFILE = home;
  const r = spawnSync(process.execPath, [CLI, 'status'], { cwd: project, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

function sandbox(): { root: string; home: string; project: string } {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t5-'));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  mkdirSync(join(project, '.selfwind', 'scratch', 'p-t1'), { recursive: true });
  return { root, home, project };
}

test('status running: plain status shows each running session of this repo with its folder, its tool call and how long it has run', () => {
  const sb = sandbox();
  try {
    const now = Date.now();
    stream(sb.home, join(sb.project, '.selfwind', 'scratch', 'p-t1'), process.pid, now - 120000, { name: 'Bash', input: { command: 'npm test' } });
    stream(sb.home, sb.project, process.pid, now - 10000, { name: 'Read', input: { file_path: 'src/a.ts' } });
    const out = status(sb.home, sb.project);
    assert.match(out, /^running:$/m);
    assert.match(out, /\.selfwind\/scratch\/p-t1 · 2m\d\ds · Bash npm test for/);
    assert.match(out, / · \. · .*Read src\/a\.ts for/);
  } finally {
    removeDir(sb.root);
  }
});

test('status running filter: a session of another folder, an ended session and a session whose process is gone are not shown', () => {
  const sb = sandbox();
  try {
    const now = Date.now();
    const other = mkdtempSync(join(tmpdir(), 'selfwind-t5-other-'));
    const gone = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' }).pid as number;
    try {
      stream(sb.home, other, process.pid, now - 5000, { name: 'Bash', input: { command: 'npm test' } });
      stream(sb.home, sb.project, process.pid, now - 5000, { name: 'Bash', input: { command: 'npm test' } }, { ended: true });
      stream(sb.home, sb.project, gone, now - 5000, { name: 'Bash', input: { command: 'npm test' } });
      const out = status(sb.home, sb.project);
      assert.doesNotMatch(out, /running:/);
      assert.doesNotMatch(out, /Bash/);
    } finally {
      removeDir(other);
    }
  } finally {
    removeDir(sb.root);
  }
});
