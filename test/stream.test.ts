import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  inputOf, liveLine, liveSessions, openStream, pidAlive, pruneStreams,
  type StreamStart,
} from '../src/stream.ts';

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'stream-test-'));
}

const START: StreamStart = { role: 'builder', seat: 'a', model: 'sonnet', effort: 'medium', cwd: '/x', pid: 42 };

function assistant(id: string, name: string, input: unknown): string {
  return JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
}

function result(id: string): string {
  return JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } });
}

function records(file: string): Record<string, unknown>[] {
  return readFileSync(file, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
}

test('stream file: every line goes into the file in order between a start and an end record, each with its time', () => {
  const dir = tempDir();
  try {
    const s = openStream(dir, { ...START, pid: 42 }, 1000);
    s.line('a', 1100);
    s.line('{"type":"system"}', 1200);
    s.line('c', 1300);
    s.end('exit', 1400);
    assert.ok(s.file);
    assert.deepEqual(records(s.file), [
      { at: 1000, start: { ...START, pid: 42 } },
      { at: 1100, line: 'a' },
      { at: 1200, line: '{"type":"system"}' },
      { at: 1300, line: 'c' },
      { at: 1400, end: 'exit' },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream name: the file is named by its start time, role, process id and a count, and two streams opened at once get two files', () => {
  const dir = tempDir();
  try {
    const a = openStream(dir, START, 1000);
    const b = openStream(dir, START, 1000);
    assert.ok(a.file && b.file);
    const pattern = new RegExp(`^1000-builder-${process.pid}-\\d+\\.jsonl$`);
    const na = a.file.split(/[\\/]/).pop() as string;
    const nb = b.file.split(/[\\/]/).pop() as string;
    assert.match(na, pattern);
    assert.match(nb, pattern);
    assert.notEqual(na, nb);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream tool time: the time in tool calls counts the span with at least one call open, and the longest call gives its name, input and duration', () => {
  const dir = tempDir();
  try {
    const s = openStream(dir, START, 0);
    s.line(assistant('u1', 'Bash', { command: 'npm test' }), 0);
    s.line(assistant('u2', 'Read', { file_path: 'src/a.ts' }), 100);
    s.line(result('u2'), 300);
    s.line(result('u1'), 1000);
    s.end('exit', 2000);
    assert.equal(s.toolMs(), 1000);
    assert.deepEqual(s.longest(), { name: 'Bash', input: 'npm test', ms: 1000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream ids: a tool use whose id is already open and a tool result whose id is not open change nothing', () => {
  const dir = tempDir();
  try {
    const s = openStream(dir, START, 0);
    s.line(assistant('u1', 'Bash', { command: 'x' }), 0);
    s.line(assistant('u1', 'Bash', { command: 'x' }), 500);
    s.line(result('u9'), 600);
    s.line(result('u1'), 1000);
    s.line(result('u1'), 1500);
    s.end('exit', 2000);
    assert.equal(s.toolMs(), 1000);
    assert.equal(s.longest()?.ms, 1000);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream longest: longest is null before a call closes, and of two calls of the same duration it gives the one that closed first', () => {
  const dir = tempDir();
  try {
    const s = openStream(dir, START, 0);
    s.line(assistant('u1', 'Bash', { command: 'a' }), 0);
    assert.equal(s.longest(), null);
    s.line(result('u1'), 100);
    s.line(assistant('u2', 'Read', { file_path: 'b' }), 200);
    s.line(result('u2'), 300);
    assert.deepEqual(s.longest(), { name: 'Bash', input: 'a', ms: 100 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream end closes: a call still open at the end counts up to the end time, and a line or an end given after the end is not written', () => {
  const dir = tempDir();
  try {
    const s = openStream(dir, START, 0);
    s.line(assistant('u1', 'Bash', { command: 'sleep 60' }), 0);
    s.end('timeout', 5000);
    assert.equal(s.toolMs(), 5000);
    assert.equal(s.longest()?.ms, 5000);
    s.line('late', 6000);
    assert.equal(s.toolMs(), 5000);
    s.end('exit', 7000);
    assert.ok(s.file);
    const ends = records(s.file).filter((r) => 'end' in r);
    assert.deepEqual(ends, [{ at: 5000, end: 'timeout' }]);
    assert.ok(!records(s.file).some((r) => r.line === 'late'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream input: the input of a Bash call is its command, of another tool its file path, pattern, path or url, else its JSON, with white space made one space and cut to 80 characters', () => {
  assert.equal(inputOf('Bash', { command: 'npm   test\n --x' }), 'npm test --x');
  assert.equal(inputOf('Read', { file_path: 'a.ts' }), 'a.ts');
  assert.equal(inputOf('Grep', { pattern: 'x' }), 'x');
  assert.equal(inputOf('Glob', { path: 'src' }), 'src');
  assert.equal(inputOf('WebFetch', { url: 'https://example.com' }), 'https://example.com');
  assert.equal(inputOf('Grep', { pattern: 'x', path: 'src' }), 'x');
  assert.equal(inputOf('Other', { a: 1 }), '{"a":1}');
  assert.equal(inputOf('Bash', { command: 'c'.repeat(200) }).length, 80);
});

test('stream write fails: a stream whose start cannot be written has no file, and a stream whose writes fail throws nothing and still counts its tool calls', () => {
  const dir = tempDir();
  try {
    const blocker = join(dir, 'blocker');
    writeFileSync(blocker, 'x');
    const bad = openStream(join(blocker, 'sub'), START, 0);
    assert.equal(bad.file, null);
    bad.line(assistant('u1', 'Bash', { command: 'x' }), 0);
    bad.line(result('u1'), 50);
    bad.end('exit', 60);
    assert.equal(bad.toolMs(), 50);

    const fresh = join(dir, 'fresh');
    const s = openStream(fresh, START, 0);
    rmSync(fresh, { recursive: true, force: true });
    s.line(assistant('u1', 'Bash', { command: 'x' }), 0);
    s.line(result('u1'), 50);
    s.end('exit', 60);
    assert.equal(s.toolMs(), 50);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stream prune: files older than the keep time are removed and newer ones stay', () => {
  const dir = tempDir();
  try {
    const old = join(dir, 'old.jsonl');
    const fresh = join(dir, 'new.jsonl');
    const other = join(dir, 'old.txt');
    for (const f of [old, fresh, other]) writeFileSync(f, '{}\n');
    const eightDays = (Date.now() - 8 * 24 * 60 * 60 * 1000) / 1000;
    utimesSync(old, eightDays, eightDays);
    utimesSync(other, eightDays, eightDays);
    pruneStreams(dir, Date.now());
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(fresh), true);
    assert.equal(existsSync(other), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pid alive: the pid of this process and a pid it may not signal are alive, and a pid of 0 or less and a finished process are not', () => {
  assert.equal(pidAlive(process.pid), true);
  assert.equal(pidAlive(0), false);
  assert.equal(pidAlive(-1), false);
  const done = spawnSync(process.execPath, ['-e', '']);
  assert.equal(pidAlive(done.pid as number), false);
  assert.equal(pidAlive(process.platform === 'win32' ? 4 : 1), true);
});

test('live sessions: a stream file without an end record whose pid is alive is live with its open tool call, and one with an end record or a dead pid is not', () => {
  const dir = tempDir();
  try {
    const open = openStream(dir, { ...START, pid: 1 }, 100);
    open.line(assistant('u1', 'Bash', { command: 'npm test' }), 110);
    open.line(result('u1'), 120);
    open.line(assistant('u2', 'Read', { file_path: 'a.ts' }), 130);

    const ended = openStream(dir, { ...START, pid: 2 }, 200);
    ended.end('exit', 210);

    const dead = openStream(dir, { ...START, pid: 999999 }, 300);
    dead.line('x', 310);

    // Two calls open at once: the tool is the one opened last, Bash u1 is still open.
    const two = openStream(dir, { ...START, pid: 3 }, 150);
    two.line(assistant('u1', 'Bash', { command: 'npm test' }), 160);
    two.line(assistant('u2', 'Read', { file_path: 'a.ts' }), 170);
    two.line(result('u2'), 180);

    // No call open: the tool is null.
    const idle = openStream(dir, { ...START, pid: 4 }, 180);
    idle.line(assistant('u3', 'Bash', { command: 'npm test' }), 185);
    idle.line(result('u3'), 190);

    // A file without a start record is not a session, even with a live pid.
    writeFileSync(join(dir, 'nostart-1.jsonl'), JSON.stringify({ at: 50, line: 'x' }) + '\n');

    const live = liveSessions(dir, (pid) => pid !== 999999);
    assert.deepEqual(live.map((l) => l.since), [100, 150, 180]);
    assert.deepEqual(live[0].tool, { name: 'Read', input: 'a.ts', since: 130 });
    assert.deepEqual(live[1].tool, { name: 'Bash', input: 'npm test', since: 160 });
    assert.equal(live[2].tool, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('live sessions order: a missing folder gives none, a line that does not parse is skipped, and live sessions come sorted by start time', () => {
  const dir = tempDir();
  try {
    assert.deepEqual(liveSessions(join(dir, 'missing'), () => true), []);
    const first = openStream(dir, { ...START, pid: 1 }, 1000);
    openStream(dir, { ...START, pid: 1 }, 900);
    assert.ok(first.file);
    writeFileSync(first.file, readFileSync(first.file, 'utf8') + 'not json\n');
    const live = liveSessions(dir, () => true);
    assert.deepEqual(live.map((l) => l.since), [900, 1000]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('live line: the line of a live session names role, model, effort, seat, place, run time and the tool call with its run time, or no tool call', () => {
  const base = { file: 'f', start: START, since: 0 };
  assert.equal(
    liveLine({ ...base, tool: { name: 'Bash', input: 'npm test', since: 60000 } }, 187000, '.selfwind/scratch/p-t1'),
    'builder sonnet/medium seat a · .selfwind/scratch/p-t1 · 3m07s · Bash npm test for 2m07s',
  );
  assert.ok(liveLine({ ...base, tool: null }, 42000, 'w').endsWith('· 42s · no tool call'));
});
