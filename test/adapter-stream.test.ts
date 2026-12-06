import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSession } from '../src/adapters/claude-code.ts';
import { removeDir } from './fixtures/rm.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-harness.ts', import.meta.url));
const PROMPT = 'PROMPT-TEXT-ONLY-ON-STDIN';
const DAY_MS = 24 * 60 * 60 * 1000;

type Mode = 'ok' | 'stream' | 'tools' | 'tool-hang' | 'result-hang';
type Role = 'lead' | 'builder' | 'reviewer';
type Opts = Parameters<typeof startSession>[0];

async function inDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sw-adapter-stream-'));
  try {
    await fn(dir);
  } finally {
    removeDir(dir);
  }
}

function opts(dir: string, mode: Mode, role: Role = 'reviewer', extra: Partial<Opts> = {}): Opts {
  return {
    bin: [process.execPath, FAKE, '--out', join(dir, 'out.json'), '--mode', mode],
    prompt: PROMPT,
    cwd: dir,
    model: 'haiku',
    effort: 'low',
    role,
    seat: { name: 'seat-a', dir: null },
    deadlineMs: 20000,
    streamDir: join(dir, 'streams'),
    ...extra,
  };
}

function records(file: string): Record<string, unknown>[] {
  return readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as Record<string, unknown>);
}

function lineTypes(file: string): string[] {
  return records(file).filter((r) => typeof r.line === 'string').map((r) => (JSON.parse(r.line as string) as { type: string }).type);
}

function lastRecord(file: string): Record<string, unknown> {
  const all = records(file);
  return all[all.length - 1];
}

test('session stream: a session writes every line its harness prints to a stream file of its own and gives that file', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'tools'));
    assert.equal(r.ok, true);
    assert.ok(r.stream, 'no stream file');
    assert.equal(dirname(r.stream as string), join(dir, 'streams'));
    assert.deepEqual(lineTypes(r.stream as string), ['system', 'assistant', 'user', 'assistant', 'user', 'result']);
    const all = records(r.stream as string);
    assert.equal(all[0].start !== undefined, true);
    const start = all[0].start as Record<string, unknown>;
    assert.equal(start.role, 'reviewer');
    assert.equal(start.seat, 'seat-a');
    assert.deepEqual(lastRecord(r.stream as string).end, 'exit');
  });
});

test('session lines as they arrive: a line of a running session is in its stream file before the session ends', async () => {
  await inDir(async (dir) => {
    const streams = join(dir, 'streams');
    let seen = false;
    const poll = setInterval(() => {
      if (seen || !existsSync(streams)) return;
      for (const name of readdirSync(streams)) {
        if (!name.endsWith('.jsonl')) continue;
        const text = readFileSync(join(streams, name), 'utf8');
        if (text.split('\n').some((l) => l.includes('"line"') && l.includes('tool_use'))) seen = true;
      }
    }, 50);
    try {
      await startSession(opts(dir, 'tools'));
    } finally {
      clearInterval(poll);
    }
    assert.equal(seen, true);
  });
});

test('session last line: a last line without a line break goes into the stream file before its end record', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok'));
    assert.equal(r.ok, true);
    const all = records(r.stream as string);
    const lines = all.filter((x) => typeof x.line === 'string');
    assert.equal(lines.length, 1);
    assert.equal((JSON.parse(lines[0].line as string) as { type: string }).type, 'result');
    assert.deepEqual(all[all.length - 1].end, 'exit');
    assert.equal(all.indexOf(lines[0]) < all.length - 1, true);
  });
});

test('session no prompt: the prompt of a session is not in its stream file', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'tools', 'reviewer', { prompt: 'prompt-c0ffee-7' }));
    assert.ok(r.stream, 'no stream file');
    assert.equal(readFileSync(r.stream as string, 'utf8').includes('prompt-c0ffee-7'), false);
  });
});

test('session tool time: a session gives its time in tool calls and its longest tool call', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'tools'));
    assert.ok(r.toolMs !== null && r.toolMs !== undefined);
    assert.ok(r.toolMs >= 1000 && r.toolMs <= r.wallMs, `toolMs was ${r.toolMs}, wallMs ${r.wallMs}`);
    assert.ok(r.longestTool, 'no longest tool call');
    assert.equal(r.longestTool.name, 'Bash');
    assert.equal(r.longestTool.input, 'npm test');
    assert.ok(r.longestTool.ms >= 900, `ms was ${r.longestTool.ms}`);
  });
});

test('session timeout tool: a session killed at its deadline during a tool call ends its stream as timeout and counts that call up to the deadline', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'tool-hang', 'reviewer', { deadlineMs: 1500 }));
    assert.equal(r.timedOut, true);
    assert.ok(r.longestTool, 'no longest tool call');
    assert.equal(r.longestTool.name, 'Bash');
    assert.ok(r.longestTool.ms >= 1000, `ms was ${r.longestTool.ms}`);
    assert.deepEqual(lastRecord(r.stream as string).end, 'timeout');
  });
});

test('session end record: the end record says exit for a harness that ended, grace for one stopped after its result line, and aborted for an aborted session', async () => {
  await inDir(async (dir) => {
    const ended = await startSession(opts(dir, 'stream'));
    assert.deepEqual(lastRecord(ended.stream as string).end, 'exit');

    const graced = await startSession(opts(dir, 'result-hang', 'reviewer', { deadlineMs: 10000, graceMs: 300 }));
    assert.deepEqual(lastRecord(graced.stream as string).end, 'grace');

    const controller = new AbortController();
    const poll = setInterval(() => {
      if (existsSync(join(dir, 'out.json'))) controller.abort();
    }, 50);
    try {
      const aborted = await startSession(opts(dir, 'tool-hang', 'reviewer', { signal: controller.signal }));
      assert.deepEqual(lastRecord(aborted.stream as string).end, 'aborted');
    } finally {
      clearInterval(poll);
    }
  });
});

test('session spawn error: a command that does not exist ends its stream with the end record error', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok', 'reviewer', { bin: [join(dir, 'no-such-command.exe')] }));
    assert.equal(r.ok, false);
    assert.ok(r.stream, 'no stream file');
    assert.deepEqual(lastRecord(r.stream as string).end, 'error');
  });
});

test('session spawn throws: a command the spawn refuses gives no stream file, and null tool time and longest tool call', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok', 'reviewer', { bin: ['bad\u0000command'] }));
    assert.equal(r.ok, false);
    assert.equal(r.stream, null);
    assert.equal(r.toolMs, null);
    assert.equal(r.longestTool, null);
    const streams = join(dir, 'streams');
    const files = existsSync(streams) ? readdirSync(streams).filter((n) => n.endsWith('.jsonl')) : [];
    assert.deepEqual(files, []);
  });
});

test('session prune: a session start removes stream files older than seven days and keeps newer ones', async () => {
  await inDir(async (dir) => {
    const streams = join(dir, 'streams');
    mkdirSync(streams, { recursive: true });
    const old = join(streams, 'old.jsonl');
    const fresh = join(streams, 'fresh.jsonl');
    writeFileSync(old, '{}\n');
    writeFileSync(fresh, '{}\n');
    const past = (Date.now() - 8 * DAY_MS) / 1000;
    utimesSync(old, past, past);
    await startSession(opts(dir, 'ok'));
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(fresh), true);
  });
});
