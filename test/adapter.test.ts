import { test } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiMsOf, limitsOf, settingsFor, startSession, parseReset, toRulePath, turnsOf, usageSoFar } from '../src/adapters/claude-code.ts';
import { PRINCIPLES_DIR } from '../src/principles.ts';
import { removeDir } from './fixtures/rm.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-harness.ts', import.meta.url));
const PROMPT = 'PROMPT-TEXT-ONLY-ON-STDIN';
const HOUR_MS = 60 * 60 * 1000;

type Mode = 'ok' | 'error' | 'limit' | 'limit-text' | 'limit-plain' | 'limit-no-reset' | 'garbage' | 'hang' | 'stream' | 'stream-half' | 'stream-broken' | 'stream-quote';
type Role = 'lead' | 'builder' | 'reviewer';
type Opts = Parameters<typeof startSession>[0];
interface Recorded { argv: string[]; env: Record<string, string>; stdin: string; pid: number; child: number | null }

async function inDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sw-adapter-'));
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

// Runs fn and gives its value with the pid of every child the adapter spawns meanwhile. The adapter's
// named import follows the builtin module, so the wrapper is put in place for the run and taken out after.
async function spawnLog<T>(fn: () => Promise<T>): Promise<{ value: T; pids: number[] }> {
  const real = cp.spawn;
  const pids: number[] = [];
  cp.spawn = ((...args: unknown[]) => {
    const child = (real as (...a: unknown[]) => ChildProcess)(...args);
    if (child.pid !== undefined) pids.push(child.pid);
    return child;
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    return { value: await fn(), pids };
  } finally {
    cp.spawn = real;
    syncBuiltinESMExports();
  }
}

function recorded(dir: string): Recorded {
  return JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as Recorded;
}

function argAfter(argv: string[], name: string): string {
  const i = argv.indexOf(name);
  assert.notEqual(i, -1, `${name} is missing from argv`);
  return argv[i + 1];
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

async function gone(pid: number): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

test('session reply: a result object gives its text and token counts', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok'));
    assert.equal(r.ok, true);
    assert.equal(r.text, 'fake done');
    assert.equal(r.timedOut, false);
    assert.equal(r.limited, false);
    assert.equal(r.resetAt, null);
    assert.deepEqual(r.usage, { in: 11, out: 22, cache_read: 33, cache_write: 44 });
    assert.equal(typeof r.wallMs, 'number');
  });
});

test('session error: an is_error reply is not ok and not limited', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'error'));
    assert.equal(r.ok, false);
    assert.equal(r.text, 'fake failure');
    assert.equal(r.limited, false);
    assert.equal(r.resetAt, null);
    assert.deepEqual(r.usage, { in: 0, out: 0, cache_read: 0, cache_write: 0 });
  });
});

test('session garbage: a reply that is not JSON is not ok and holds its text', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'garbage'));
    assert.equal(r.ok, false);
    assert.ok(r.text.includes('this is not json'));
    assert.equal(r.limited, false);
  });
});

test('session env: only allowlisted names reach the session', async () => {
  const canary = ['SELFWIND', 'CANARY', 'VALUE'].join('_');
  await inDir(async (dir) => {
    process.env[canary] = 'must-not-leak';
    try {
      const r = await startSession(opts(dir, 'ok'));
      assert.equal(r.ok, true);
      const env = recorded(dir).env;
      assert.equal(env[canary], undefined);
      assert.ok(Object.keys(env).some((k) => k.toUpperCase() === 'PATH'));
      assert.equal(env.CLAUDE_CONFIG_DIR, undefined);
    } finally {
      delete process.env[canary];
    }
  });
});

test('session seat: the session runs on the seat it was given', async () => {
  await inDir(async (dir) => {
    const seatDir = join(dir, 'seat');
    const r = await startSession(opts(dir, 'ok', 'reviewer', { seat: { name: 'seat-a', dir: seatDir } }));
    assert.equal(r.ok, true);
    assert.equal(recorded(dir).env.CLAUDE_CONFIG_DIR, seatDir);
  });
});

test('session memory: every session starts with Claude Code auto memory switched off, with or without a seat folder', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok'));
    assert.equal(r.ok, true);
    assert.equal(recorded(dir).env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1');
  });
  await inDir(async (dir) => {
    const seatDir = join(dir, 'seat');
    const r = await startSession(opts(dir, 'ok', 'reviewer', { seat: { name: 'seat-a', dir: seatDir } }));
    assert.equal(r.ok, true);
    assert.equal(recorded(dir).env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1');
  });
});

test('read-only tools: a reviewer and a lead get no tool that writes or runs', async () => {
  for (const role of ['reviewer', 'lead'] as const) {
    await inDir(async (dir) => {
      await startSession(opts(dir, 'ok', role));
      const argv = recorded(dir).argv;
      const tools = argAfter(argv, '--tools').split(',');
      assert.deepEqual(tools, ['Read', 'Grep', 'Glob']);
      assert.equal(argAfter(argv, '--permission-mode'), 'dontAsk');
    });
  }
});

test('builder rules: a builder gets the write and run tools and allows Bash', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok', 'builder'));
    const argv = recorded(dir).argv;
    assert.deepEqual(argAfter(argv, '--tools').split(','), ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'Bash']);
    assert.equal(argAfter(argv, '--permission-mode'), 'acceptEdits');
    const settings = JSON.parse(argAfter(argv, '--settings'));
    assert.deepEqual(settings.permissions.allow, ['Bash', `Read(${toRulePath(PRINCIPLES_DIR)}/**)`]);
  });
});

test('principles read: every session gets a Read allow rule for the principles folder, after the rules of its read folders', async () => {
  const principles = `Read(${toRulePath(PRINCIPLES_DIR)}/**)`;
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok', 'reviewer'));
    const allow = (JSON.parse(argAfter(recorded(dir).argv, '--settings')) as { permissions: { allow: string[] } }).permissions.allow;
    assert.deepEqual(allow, [principles]);
  });
  await inDir(async (dir) => {
    const folder = '/home/u/repo/.selfwind/attachments/p1';
    await startSession(opts(dir, 'ok', 'builder', { read: [folder] }));
    const allow = (JSON.parse(argAfter(recorded(dir).argv, '--settings')) as { permissions: { allow: string[] } }).permissions.allow;
    assert.deepEqual(allow, ['Bash', 'Read(//home/u/repo/.selfwind/attachments/p1/**)', principles]);
  });
});

test('prompt on stdin: the prompt goes in on stdin and never in argv', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok'));
    const rec = recorded(dir);
    assert.equal(rec.stdin, PROMPT);
    assert.ok(rec.argv.every((a) => !a.includes(PROMPT)), 'the prompt is in argv');
  });
});

test('command flags: the session runs headless with no settings sources', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok', 'reviewer', { model: 'haiku', effort: 'low' }));
    const argv = recorded(dir).argv;
    assert.equal(argAfter(argv, '--model'), 'haiku');
    assert.equal(argAfter(argv, '--effort'), 'low');
    assert.ok(argv.includes('--no-session-persistence'));
    assert.ok(argv.includes('--strict-mcp-config'));
    assert.equal(argAfter(argv, '--setting-sources'), '');
    assert.equal(argAfter(argv, '--output-format'), 'stream-json');
  });
});

test('session deadline: a session past its deadline is killed and reported as timed out', async () => {
  await inDir(async (dir) => {
    const started = Date.now();
    const r = await startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 2000 }));
    assert.equal(r.timedOut, true);
    assert.equal(r.ok, false);
    assert.ok(Date.now() - started < 6000, 'the promise waited for the child to end');
    const rec = recorded(dir);
    assert.notEqual(rec.child, null);
    assert.equal(await gone(rec.pid), true, 'the session is still alive');
    assert.equal(await gone(rec.child as number), true, 'the session child is still alive');
  });
});

test('session limited: a usage-limit reply is limited, with a reset time', async () => {
  await inDir(async (dir) => {
    const before = Date.now();
    const r = await startSession(opts(dir, 'limit'));
    assert.equal(r.ok, false);
    assert.equal(r.limited, true);
    assert.equal(typeof r.resetAt, 'number');
    const expected = new Date(before);
    expected.setHours(15, 45, 0, 0);
    if (expected.getTime() <= before) expected.setDate(expected.getDate() + 1);
    assert.equal(r.resetAt, expected.getTime());
  });
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'limit-text'));
    assert.equal(r.limited, true);
    assert.equal(r.ok, false);
    assert.ok(r.resetAt !== null && r.resetAt > Date.now());
  });
});

test('session missing command: a command that cannot start is not ok, and its error is the text', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok', 'reviewer', { bin: ['selfwind-no-such-command'] }));
    assert.equal(r.ok, false);
    assert.equal(r.timedOut, false);
    assert.equal(r.limited, false);
    assert.notEqual(r.text.trim(), '');
  });
});

test('session plain limit: a limit message that is not JSON is limited, with its reset time', async () => {
  await inDir(async (dir) => {
    const before = Date.now();
    const r = await startSession(opts(dir, 'limit-plain'));
    assert.equal(r.ok, false);
    assert.equal(r.limited, true);
    const expected = new Date(before);
    expected.setHours(15, 45, 0, 0);
    if (expected.getTime() <= before) expected.setDate(expected.getDate() + 1);
    assert.equal(r.resetAt, expected.getTime());
  });
});

test('session limit without a reset: the reset is one hour from now', async () => {
  await inDir(async (dir) => {
    const before = Date.now();
    const r = await startSession(opts(dir, 'limit-no-reset'));
    const after = Date.now();
    assert.equal(r.ok, false);
    assert.equal(r.limited, true);
    assert.ok(typeof r.resetAt === 'number', 'resetAt is not a time');
    assert.ok(r.resetAt >= before + HOUR_MS - 10000, 'the reset is more than ten seconds early');
    assert.ok(r.resetAt <= after + HOUR_MS + 10000, 'the reset is more than ten seconds late');
  });
});

test('reset time: parseReset reads the named time in local time, or gives null', () => {
  const now = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();
  const pm = new Date(parseReset("You've hit your session limit · resets 3:45pm", now) as number);
  assert.equal(pm.getHours(), 15);
  assert.equal(pm.getMinutes(), 45);
  assert.ok(pm.getTime() > now);

  const three = new Date(parseReset('resets 3pm', now) as number);
  assert.equal(three.getHours(), 15);
  assert.equal(three.getMinutes(), 0);

  const mon = parseReset("You've hit your weekly limit · resets Mon 12:00am", now) as number;
  const monDate = new Date(mon);
  assert.equal(monDate.getDay(), 1);
  assert.equal(monDate.getHours(), 0);
  assert.ok(mon > now && mon - now <= 7 * 24 * 60 * 60 * 1000);

  assert.equal(parseReset('nothing about a reset here', now), null);
});

test('seat directory denied: every session denies its tools the seat and the harness homes', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok', 'reviewer', { seat: { name: 'seat-a', dir: 'C:\\Users\\a\\seat' } }));
    const deny: string[] = JSON.parse(argAfter(recorded(dir).argv, '--settings')).permissions.deny;
    for (const rule of [
      'Read(//c/Users/a/seat/**)', 'Edit(//c/Users/a/seat/**)',
      'Read(~/.claude/**)', 'Edit(~/.claude/**)',
      'Read(~/.selfwind/**)', 'Edit(~/.selfwind/**)',
    ]) {
      assert.ok(deny.includes(rule), `missing deny rule ${rule}`);
    }
  });
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok', 'builder', { seat: { name: 'seat-b', dir: '/home/a/seat' } }));
    const deny: string[] = JSON.parse(argAfter(recorded(dir).argv, '--settings')).permissions.deny;
    assert.ok(deny.includes('Read(//home/a/seat/**)'));
    assert.ok(deny.includes('Edit(//home/a/seat/**)'));
  });
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok'));
    const deny: string[] = JSON.parse(argAfter(recorded(dir).argv, '--settings')).permissions.deny;
    assert.ok(deny.includes('Read(~/.claude/**)'));
    assert.ok(deny.includes('Edit(~/.selfwind/**)'));
  });
});

const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

test('window reading: a session that prints the limit event gives both windows in milliseconds', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream'));
    assert.equal(r.ok, true);
    assert.equal(r.text, 'fake done');
    assert.deepEqual(r.usage, { in: 11, out: 22, cache_read: 33, cache_write: 44 });
    assert.deepEqual(r.limits, { five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });
  });
});

test('window missing: a session that prints no limit event gives null', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'ok'));
    assert.equal(r.ok, true);
    assert.equal(r.limits, null);
  });
  await inDir(async (dir) => {
    const r = await startSession({ ...opts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.limits, null);
  });
});

test('window half: one window that does not read is null and the other stays', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-half'));
    assert.deepEqual(r.limits, { five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: null });
  });
});

test('window broken: a limit event with no window that reads gives null and the session stays ok', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-broken'));
    assert.equal(r.ok, true);
    assert.equal(r.limits, null);
  });
});

test('quoted limit: an assistant line that quotes the limit message does not count as a limit', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'stream-quote'));
    assert.equal(r.ok, false);
    assert.equal(r.limited, false);
    assert.equal(r.resetAt, null);
  });
});

test('stream flags: the session asks the harness for one JSON line per event', async () => {
  await inDir(async (dir) => {
    await startSession(opts(dir, 'ok'));
    const argv = (JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as { argv: string[] }).argv;
    assert.equal(argv[argv.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(argv.includes('--verbose'));
  });
});

test('limit event shapes: limitsOf reads seconds as milliseconds and gives null for what is no reading', () => {
  const ev = (w: unknown): unknown => ({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: w } });
  assert.deepEqual(limitsOf(ev({ five_hour: { utilization: 0, resetsAt: 10 } })), { five_hour: { used: 0, resetsAt: 10000 }, seven_day: null });
  assert.deepEqual(limitsOf(ev({ seven_day: { utilization: 1.2, resetsAt: 10.4 } })), { five_hour: null, seven_day: { used: 1.2, resetsAt: 10400 } });
  for (const bad of [null, 'x', [], {}, { rate_limit_info: null }, { rate_limit_info: {} }, ev(null), ev([]), ev({}),
    ev({ five_hour: { utilization: -0.1, resetsAt: 10 } }), ev({ five_hour: { utilization: '0.1', resetsAt: 10 } }),
    ev({ five_hour: { utilization: 0.1, resetsAt: 0 } }), ev({ five_hour: { utilization: 0.1 } }),
    ev({ five_hour: { utilization: Number.NaN, resetsAt: 10 } })]) {
    assert.equal(limitsOf(bad), null, JSON.stringify(bad));
  }
});

test('session turns: a session gives the turns of its result line, and null when it has no result line', async () => {
  for (const mode of ['ok', 'stream', 'error'] as const) {
    await inDir(async (dir) => {
      assert.equal((await startSession(opts(dir, mode))).turns, 1, mode);
    });
  }
  await inDir(async (dir) => {
    assert.equal((await startSession(opts(dir, 'garbage'))).turns, null);
  });
  await inDir(async (dir) => {
    const r = await startSession({ ...opts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.ok, false);
    assert.equal(r.turns, null);
  });
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 2000 }));
    assert.equal(r.timedOut, true);
    assert.equal(r.turns, null);
    const rec = recorded(dir);
    assert.equal(await gone(rec.pid), true, 'the session is still alive');
    assert.equal(await gone(rec.child as number), true, 'the session child is still alive');
  });
});

test('model time: a session gives duration_api_ms of its result line as apiMs, and null when it has no result line', async () => {
  for (const mode of ['ok', 'stream', 'error'] as const) {
    await inDir(async (dir) => {
      assert.equal((await startSession(opts(dir, mode))).apiMs, 3, mode);
    });
  }
  await inDir(async (dir) => {
    assert.equal((await startSession(opts(dir, 'garbage'))).apiMs, null);
  });
});

test('model time failed: a session whose command cannot start or that times out gives apiMs null', async () => {
  await inDir(async (dir) => {
    const r = await startSession({ ...opts(dir, 'ok'), bin: ['selfwind-no-such-command'] });
    assert.equal(r.ok, false);
    assert.equal(r.apiMs, null);
  });
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 2000 }));
    assert.equal(r.timedOut, true);
    assert.equal(r.apiMs, null);
  });
});

test('model time shapes: apiMsOf takes a number of 0 or more and gives null for anything else', () => {
  assert.equal(apiMsOf({ duration_api_ms: 0 }), 0);
  assert.equal(apiMsOf({ duration_api_ms: 2500 }), 2500);
  for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined, [2]]) {
    assert.equal(apiMsOf({ duration_api_ms: bad }), null, String(bad));
  }
  assert.equal(apiMsOf({}), null);
});

test('turn shapes: turnsOf takes a whole number of 0 or more and gives null for anything else', () => {
  assert.equal(turnsOf({ num_turns: 0 }), 0);
  assert.equal(turnsOf({ num_turns: 7 }), 7);
  for (const bad of [1.5, -1, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined, [2]]) {
    assert.equal(turnsOf({ num_turns: bad }), null, String(bad));
  }
  assert.equal(turnsOf({}), null);
});

test('usage so far: the usage of a stream without a result line is the sum over its messages, each counted once with its last usage', () => {
  const u = (i: unknown, o: unknown, r: unknown, c: unknown): unknown => ({
    input_tokens: i, output_tokens: o, cache_read_input_tokens: r, cache_creation_input_tokens: c,
  });
  const line = (v: unknown): string => JSON.stringify(v);
  const asst = (message: Record<string, unknown>): string => line({ type: 'assistant', message });
  const four = (i: number, o: number, r: number, c: number) => ({ in: i, out: o, cache_read: r, cache_write: c });
  const init = line({ type: 'system', subtype: 'init' });
  const m1a = asst({ id: 'm1', content: [], usage: u(100, 1, 1000, 10) });
  const m1b = asst({ id: 'm1', content: [], usage: u(100, 20, 1000, 10) });
  const user = line({ type: 'user', message: { role: 'user', content: [], usage: u(5000, 5000, 5000, 5000) } });
  const m2 = asst({ id: 'm2', content: [], usage: u(200, 30, 2000, 0) });
  const five = [init, m1a, m1b, user, m2];
  const partial = '{"type":"assistant","message":{"id":"m3","usage":{"input_tokens":7000';

  // 1. nothing printed, or only the init line
  assert.deepEqual(usageSoFar(''), four(0, 0, 0, 0));
  assert.deepEqual(usageSoFar(init), four(0, 0, 0, 0));
  // 2. the five lines, and 3. the same with a last line cut off without a line break
  assert.deepEqual(usageSoFar(`${five.join('\n')}\n`), four(300, 50, 3000, 10));
  assert.deepEqual(usageSoFar([...five, partial].join('\n')), four(300, 50, 3000, 10));
  // 4. messages with no id, an empty id and a numeric id count each line on its own
  const six = [
    asst({ content: [], usage: u(1, 1, 0, 0) }),
    asst({ content: [], usage: u(2, 2, 0, 0) }),
    asst({ id: '', content: [], usage: u(4, 0, 0, 0) }),
    asst({ id: '', content: [], usage: u(8, 0, 0, 0) }),
    asst({ id: 7, content: [], usage: u(16, 0, 0, 0) }),
    asst({ id: 7, content: [], usage: u(32, 0, 0, 0) }),
  ];
  assert.deepEqual(usageSoFar(six.join('\n')), four(63, 3, 0, 0));
  // 5. a reading of m1 followed by an m1 line without usage keeps the reading
  assert.deepEqual(usageSoFar([m1a, asst({ id: 'm1', content: [] })].join('\n')), four(100, 1, 1000, 10));
  // 6. a field that is no finite number counts 0
  assert.deepEqual(usageSoFar(asst({ id: 'x', content: [], usage: { input_tokens: '5', output_tokens: 7 } })), four(0, 7, 0, 0));
  // 7. a result line gives its own usage, and adds no message
  const result = (i: number, o: number, r: number, c: number) => line({ type: 'result', usage: u(i, o, r, c) });
  assert.deepEqual(usageSoFar([...five, result(11, 22, 33, 44)].join('\n')), four(11, 22, 33, 44));
  // 8. with two result lines, the last one counts
  assert.deepEqual(usageSoFar([...five, result(11, 22, 33, 44), result(1, 2, 3, 4)].join('\n')), four(1, 2, 3, 4));
});

test('session abort: a signal that aborts while the session runs, or has aborted before it starts, ends the session at once as aborted', async () => {
  for (const early of [false, true]) {
    await inDir(async (dir) => {
      const controller = new AbortController();
      let poll: ReturnType<typeof setInterval> | undefined;
      if (early) controller.abort();
      else {
        // The fake harness writes out.json only after it has started its child, so the abort comes after that.
        const giveUp = Date.now() + 30000;
        poll = setInterval(() => {
          if (existsSync(join(dir, 'out.json')) || Date.now() >= giveUp) {
            clearInterval(poll);
            controller.abort();
          }
        }, 20);
      }
      const started = Date.now();
      const { value: r, pids } = await spawnLog(() => startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 20000, signal: controller.signal }))).finally(() => clearInterval(poll));
      assert.ok(Date.now() - started < 15000, 'the promise waited past the abort');
      assert.equal(r.ok, false);
      assert.equal(r.text, 'aborted');
      assert.equal(r.timedOut, false);
      assert.equal(r.limited, false);
      assert.equal(r.resetAt, null);
      assert.deepEqual(r.usage, usageSoFar(''));
      assert.deepEqual(r.usage, { in: 0, out: 0, cache_read: 0, cache_write: 0 });
      assert.equal(pids.length, 1, 'the session did not spawn exactly one harness');
      assert.equal(await gone(pids[0]), true, 'the session is still alive');
      if (early) {
        // The harness is killed in the same step that starts it, before it reads its prompt, so it never writes
        // its record and never starts its child.
        assert.equal(existsSync(join(dir, 'out.json')), false, 'the harness ran although its signal had already aborted');
      } else {
        const rec = recorded(dir);
        assert.equal(rec.pid, pids[0], 'the record is not from the spawned harness');
        assert.equal(await gone(rec.child as number), true, 'the session child is still alive');
      }
    });
  }
});

test('session signal listener: a session that ends without an abort removes the abort listener it added to its signal', async () => {
  const controller = new AbortController();
  const signal = controller.signal;
  const added: unknown[] = [];
  const removed: unknown[] = [];
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = (type: string, fn: unknown, o?: unknown) => {
    if (type === 'abort') added.push(fn);
    add(type, fn as EventListener, o as AddEventListenerOptions);
  };
  signal.removeEventListener = (type: string, fn: unknown, o?: unknown) => {
    if (type === 'abort') removed.push(fn);
    remove(type, fn as EventListener, o as EventListenerOptions);
  };
  await inDir(async (dir) => {
    const ok = await startSession(opts(dir, 'ok', 'reviewer', { signal }));
    assert.equal(ok.ok, true);
    assert.equal(added.length, 1);
    assert.deepEqual(removed, added);
    const timed = await startSession(opts(dir, 'hang', 'reviewer', { deadlineMs: 2000, signal }));
    assert.equal(timed.timedOut, true);
    assert.equal(added.length, 2);
    assert.deepEqual(removed, added);
  });
});

test('board image session read: a read folder adds its Read allow rule in the rule form of the harness, for a builder after Bash, and no read folder leaves the settings as they were', async () => {
  const win = 'C:\\src\\repo\\.selfwind\\attachments\\p1';
  const posix = '/home/u/repo/.selfwind/attachments/p1';
  const builder = JSON.parse(settingsFor('builder', null, [win, posix])) as { permissions: { allow: string[] } };
  assert.deepEqual(builder.permissions.allow, [
    'Bash',
    'Read(//c/src/repo/.selfwind/attachments/p1/**)',
    'Read(//home/u/repo/.selfwind/attachments/p1/**)',
  ]);
  const reviewer = JSON.parse(settingsFor('reviewer', null, [win])) as { permissions: { allow: string[] } };
  assert.deepEqual(reviewer.permissions.allow, ['Read(//c/src/repo/.selfwind/attachments/p1/**)']);
  assert.deepEqual(JSON.parse(settingsFor('builder', null)).permissions.allow, ['Bash']);
  assert.equal('allow' in JSON.parse(settingsFor('reviewer', null)).permissions, false);
  assert.equal(settingsFor('builder', null, []), settingsFor('builder', null));
  assert.equal(settingsFor('reviewer', null, []), settingsFor('reviewer', null));
});

test('board image session read: a session given a read folder passes its rule in --settings', async () => {
  await inDir(async (dir) => {
    const folder = '/home/u/repo/.selfwind/attachments/p1';
    await startSession(opts(dir, 'ok', 'builder', { read: [folder] }));
    const allow = (JSON.parse(argAfter(recorded(dir).argv, '--settings')) as { permissions: { allow: string[] } }).permissions.allow;
    assert.deepEqual(allow, ['Bash', 'Read(//home/u/repo/.selfwind/attachments/p1/**)', `Read(${toRulePath(PRINCIPLES_DIR)}/**)`]);
  });
});
