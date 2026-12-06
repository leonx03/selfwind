import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { append, modelTime, read, valid } from '../src/ledger.ts';
import type { Session } from '../src/ledger.ts';

function session(extra: Partial<Session> = {}): Session {
  return {
    kind: 'session', at: 1, plan: 'p', checkpoint: 'c1', task: 't1', role: 'builder', seat: 's',
    model: 'm', effort: 'high', in: 1, out: 2, cache_read: 0, cache_write: 0, wall_ms: 10, outcome: 'ok',
    ...extra,
  };
}

test('session line stream: modelTime gives the stream file, the tool time and the longest tool call of a session, and leaves out each that is missing', () => {
  assert.deepEqual(
    modelTime({ apiMs: 5, stream: '/s/a.jsonl', toolMs: 700, longestTool: { name: 'Bash', input: 'npm test', ms: 600 } }),
    { api_ms: 5, stream: '/s/a.jsonl', tool_ms: 700, longest_tool: { name: 'Bash', input: 'npm test', ms: 600 } },
  );
  assert.deepEqual(modelTime({ stream: null, toolMs: null, longestTool: null }), {});
  assert.deepEqual(modelTime({ stream: '', toolMs: -1, longestTool: { name: '', input: 'x', ms: 1 } }), {});
  assert.deepEqual(modelTime({ longestTool: { name: 'Bash', input: 3 as unknown as string, ms: 1 } }), {});
});

test('session line stream check: a session line whose stream, tool time or longest tool call does not hold its type is refused, and one without them is valid', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-stream-'));
  try {
    const full = session({ stream: '/s/a.jsonl', tool_ms: 700, longest_tool: { name: 'Bash', input: 'npm test', ms: 600 } });
    assert.equal(valid(full), true);
    assert.equal(valid(session()), true);

    const bad: unknown[] = [
      { stream: '' },
      { stream: 3 },
      { tool_ms: -1 },
      { tool_ms: 'x' },
      { longest_tool: 'Bash' },
      { longest_tool: { name: 'Bash', input: 'x', ms: -1 } },
      { longest_tool: { name: 'Bash', input: 3, ms: 1 } },
    ];
    for (const extra of bad) {
      assert.equal(valid({ ...session(), ...extra }), false, JSON.stringify(extra));
    }

    const file = join(dir, 'ledger.jsonl');
    const line = session({ ...modelTime({ apiMs: 5, stream: '/s/a.jsonl', toolMs: 700, longestTool: { name: 'Bash', input: 'npm test', ms: 600 } }) });
    append(file, line);
    const back = read(file);
    assert.equal(back.length, 1);
    const got = back[0] as Session;
    assert.equal(got.stream, '/s/a.jsonl');
    assert.equal(got.tool_ms, 700);
    assert.deepEqual(got.longest_tool, { name: 'Bash', input: 'npm test', ms: 600 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
