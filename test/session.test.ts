import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeDir } from './fixtures/rm.ts';
import { startSession } from '../src/adapters/claude-code.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FAKE = join(ROOT, 'test', 'fixtures', 'fake-harness.ts');
const WIN = process.platform === 'win32';

type Row = Record<string, unknown>;

interface Sandbox { root: string; home: string; project: string; cleanup: () => void }

function sandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), 'selfwind-t11-'));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  return { root, home, project, cleanup: () => removeDir(root) };
}

// Runs the real entry point in the project directory, with a second home directory.
function run(sb: Sandbox, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = sb.home;
  env.USERPROFILE = sb.home;
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: sb.project, env, encoding: 'utf8', windowsHide: true, timeout: 60000,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// The fake harness, passed through --bin, records its argv and stdin in the file named by --out.
function bin(out: string, mode: string): string {
  return JSON.stringify([process.execPath, FAKE, '--out', out, '--mode', mode]);
}

function seatFileOf(sb: Sandbox): string {
  return join(sb.home, '.selfwind', 'seats.json');
}

function writeSeats(sb: Sandbox, seats: Row[]): void {
  mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
  writeFileSync(seatFileOf(sb), `${JSON.stringify(seats, null, 2)}\n`);
}

function ledgerFileOf(sb: Sandbox): string {
  return join(sb.project, '.selfwind', 'ledger.jsonl');
}

function ledgerRows(sb: Sandbox): Row[] {
  const file = ledgerFileOf(sb);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Row);
}

function writeLedger(sb: Sandbox, rows: Row[]): void {
  mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
  writeFileSync(ledgerFileOf(sb), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
}

function sessionRow(seat: string, at: number, tokens: number): Row {
  return {
    kind: 'session', at, plan: '', checkpoint: '', task: '', role: 'builder', seat,
    model: 'haiku', effort: 'low', in: tokens, out: 0, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok',
  };
}

function limitRow(seat: string, until: number): Row {
  return { kind: 'limit', at: Date.now(), seat, until };
}

function harnessRecord(out: string): { argv: string[]; env: Record<string, string | undefined>; stdin: string } {
  return JSON.parse(readFileSync(out, 'utf8')) as { argv: string[]; env: Record<string, string | undefined>; stdin: string };
}

test('seats lists the default seat as free when there is no seat file', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'default  0 tokens in window  free\n');
  } finally {
    sb.cleanup();
  }
});

test('seats shows tokens inside the window and a limit, and never a directory', () => {
  const sb = sandbox();
  try {
    const now = Date.now();
    const work = join(sb.home, '.selfwind', 'seats', 'work');
    writeSeats(sb, [
      { name: 'default', harness: 'claude-code', dir: null },
      { name: 'work', harness: 'claude-code', dir: work },
    ]);
    const until = now + 3600000;
    writeLedger(sb, [
      sessionRow('default', now - 1000, 150),
      sessionRow('default', now - 18000000 - 60000, 999999),
      limitRow('work', until),
    ]);
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    assert.equal(
      r.stdout,
      `default  150 tokens in window  free\nwork  0 tokens in window  limited until ${new Date(until).toISOString()}\n`,
    );
    assert.ok(!r.stdout.includes(work));
    assert.ok(!r.stdout.includes('CLAUDE_CONFIG_DIR'));
  } finally {
    sb.cleanup();
  }
});

test('seats reports a malformed seat file, one line per error, and exits 1', () => {
  const sb = sandbox();
  try {
    writeSeats(sb, [{ name: 'Bad Name', harness: 'claude-code', dir: null, extra: 1 }]);
    const r = run(sb, ['seats']);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    const lines = r.stderr.trim().split('\n');
    assert.ok(lines.length >= 2);
    for (const line of lines) assert.ok(line.startsWith('seat'), line);
  } finally {
    sb.cleanup();
  }
});

test('seats add stores a name and a directory and nothing else', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', 'add', 'work']);
    assert.equal(r.status, 0);
    const file = seatFileOf(sb);
    assert.equal(existsSync(file), true);
    const dir = join(sb.home, '.selfwind', 'seats', 'work');
    const expected = [
      { name: 'default', harness: 'claude-code', dir: null },
      { name: 'work', harness: 'claude-code', dir },
    ];
    const text = readFileSync(file, 'utf8');
    assert.equal(text, `${JSON.stringify(expected, null, 2)}\n`);
    assert.equal(existsSync(dir), true);
  } finally {
    sb.cleanup();
  }
});

test('seats add prints the login command for this platform and the terms line', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', 'add', 'work']);
    assert.equal(r.status, 0);
    const dir = join(sb.home, '.selfwind', 'seats', 'work');
    const login = WIN
      ? `$env:CLAUDE_CONFIG_DIR = '${dir}'; claude auth login`
      : `CLAUDE_CONFIG_DIR='${dir}' claude auth login`;
    assert.ok(r.stdout.includes(login), r.stdout);
    assert.ok(r.stdout.includes("Check your own plan's terms before you run several seats."));
  } finally {
    sb.cleanup();
  }
});

test('seats add keeps the seats already in the file', () => {
  const sb = sandbox();
  try {
    const other = join(sb.home, '.selfwind', 'seats', 'other');
    writeSeats(sb, [{ name: 'other', harness: 'claude-code', dir: other }]);
    const r = run(sb, ['seats', 'add', 'work']);
    assert.equal(r.status, 0);
    const seats = JSON.parse(readFileSync(seatFileOf(sb), 'utf8')) as Row[];
    assert.deepEqual(seats.map((s) => s.name), ['other', 'work']);
    assert.equal(seats[0].dir, other);
  } finally {
    sb.cleanup();
  }
});

test('seats add creates the seat directory with mode 0700 where the platform keeps modes', { skip: WIN }, () => {
  const sb = sandbox();
  try {
    assert.equal(run(sb, ['seats', 'add', 'work']).status, 0);
    const dir = join(sb.home, '.selfwind', 'seats', 'work');
    assert.equal(statSync(dir).mode & 0o777, 0o700);
  } finally {
    sb.cleanup();
  }
});

test('seats add exits 2 for a missing or malformed name, and writes nothing', () => {
  const sb = sandbox();
  try {
    for (const args of [['seats', 'add'], ['seats', 'add', 'Bad_Name'], ['seats', 'add', '-x'], ['seats', 'add', 'a', 'b']]) {
      const r = run(sb, args);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes('usage:'), r.stderr);
    }
    assert.equal(existsSync(seatFileOf(sb)), false);
  } finally {
    sb.cleanup();
  }
});

test('seats add exits 1 for a name that exists, and leaves the file as it was', () => {
  const sb = sandbox();
  try {
    assert.equal(run(sb, ['seats', 'add', 'work']).status, 0);
    const before = readFileSync(seatFileOf(sb), 'utf8');
    const r = run(sb, ['seats', 'add', 'work']);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('seat work already exists'), r.stderr);
    assert.equal(readFileSync(seatFileOf(sb), 'utf8'), before);
    assert.equal(run(sb, ['seats', 'add', 'default']).status, 1, 'the default seat is in the file once it exists');
  } finally {
    sb.cleanup();
  }
});

test('session writes ledger line with seat, model, tokens and wall clock', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'builder', '--prompt', 'hello', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 0, r.stderr);
    const rows = ledgerRows(sb);
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.kind, 'session');
    assert.equal(row.seat, 'default');
    assert.equal(row.model, 'haiku');
    assert.equal(row.effort, 'low');
    assert.equal(row.role, 'builder');
    assert.equal(row.in, 11);
    assert.equal(row.out, 22);
    assert.equal(row.cache_read, 33);
    assert.equal(row.cache_write, 44);
    assert.equal(row.outcome, 'ok');
    assert.equal(typeof row.wall_ms, 'number');
    assert.equal(row.plan, '');
    assert.equal(row.checkpoint, '');
    assert.equal(row.task, '');
  } finally {
    sb.cleanup();
  }
});

test('session prints the reply and one numbers line, and exits 0 when ok', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'hello', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 0);
    const lines = r.stdout.split('\n');
    assert.equal(lines[0], 'fake done');
    assert.match(lines[1], /^seat default · haiku\/low · in 11 out 22 cache read 33 cache write 44 · \d+ ms · ok$/);
  } finally {
    sb.cleanup();
  }
});

test('session passes the defaults, the role tools and the prompt to the harness', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    assert.equal(run(sb, ['session', '--role', 'lead', '--prompt', 'the prompt', '--bin', bin(out, 'ok')]).status, 0);
    const h = harnessRecord(out);
    const at = (flag: string): string | undefined => h.argv[h.argv.indexOf(flag) + 1];
    assert.equal(at('--model'), 'haiku');
    assert.equal(at('--effort'), 'low');
    assert.equal(at('--tools'), 'Read,Grep,Glob');
    assert.equal(h.stdin, 'the prompt');
  } finally {
    sb.cleanup();
  }
});

test('session runs the picked seat with its config directory', () => {
  const sb = sandbox();
  try {
    const dir = join(sb.home, '.selfwind', 'seats', 'idle');
    writeSeats(sb, [{ name: 'idle', harness: 'claude-code', dir }]);
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 0);
    assert.equal(harnessRecord(out).env.CLAUDE_CONFIG_DIR, dir);
    assert.equal(ledgerRows(sb)[0].seat, 'idle');
  } finally {
    sb.cleanup();
  }
});

test('session picks the seat with the fewest tokens in the window', () => {
  const sb = sandbox();
  try {
    const idle = join(sb.home, '.selfwind', 'seats', 'idle');
    writeSeats(sb, [
      { name: 'busy', harness: 'claude-code', dir: null },
      { name: 'idle', harness: 'claude-code', dir: idle },
    ]);
    writeLedger(sb, [sessionRow('busy', Date.now() - 1000, 500)]);
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 0);
    assert.ok(r.stdout.includes('seat idle'), r.stdout);
    assert.equal(ledgerRows(sb).at(-1)?.seat, 'idle');
  } finally {
    sb.cleanup();
  }
});

test('session skips a limited seat for a free one', () => {
  const sb = sandbox();
  try {
    const b = join(sb.home, '.selfwind', 'seats', 'b');
    writeSeats(sb, [
      { name: 'a', harness: 'claude-code', dir: null },
      { name: 'b', harness: 'claude-code', dir: b },
    ]);
    writeLedger(sb, [limitRow('a', Date.now() + 3600000)]);
    const out = join(sb.root, 'h.json');
    assert.equal(run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')]).status, 0);
    assert.equal(ledgerRows(sb).at(-1)?.seat, 'b');
  } finally {
    sb.cleanup();
  }
});

test('session stops with every seat limited: no session and no ledger line', () => {
  const sb = sandbox();
  try {
    const until = Date.now() + 3600000;
    writeLedger(sb, [limitRow('default', until)]);
    const before = ledgerRows(sb).length;
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), `every seat is limited until ${new Date(until).toISOString()}`);
    assert.equal(ledgerRows(sb).length, before);
    assert.equal(existsSync(out), false, 'the harness must not run');
  } finally {
    sb.cleanup();
  }
});

test('session logs an error outcome and exits 1', () => {
  const sb = sandbox();
  try {
    for (const mode of ['error', 'garbage']) {
      const out = join(sb.root, `h-${mode}.json`);
      const r = run(sb, ['session', '--role', 'reviewer', '--prompt', 'x', '--bin', bin(out, mode)]);
      assert.equal(r.status, 1, mode);
      assert.match(r.stdout.trim().split('\n').at(-1) ?? '', / · error$/);
    }
    const rows = ledgerRows(sb);
    assert.deepEqual(rows.map((r) => r.outcome), ['error', 'error']);
    assert.equal(rows.some((r) => r.kind === 'limit'), false);
  } finally {
    sb.cleanup();
  }
});

test('session logs a limit with its reset time and exits 1', () => {
  for (const mode of ['limit', 'limit-text']) {
    const sb = sandbox();
    try {
      const out = join(sb.root, `h-${mode}.json`);
      const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, mode)]);
      assert.equal(r.status, 1, mode);
      const rows = ledgerRows(sb);
      assert.deepEqual(rows.map((x) => x.kind), ['session', 'limit'], mode);
      assert.equal(rows[0].outcome, 'limited', mode);
      assert.equal(rows[1].seat, 'default');
      assert.equal(typeof rows[1].until, 'number');
      assert.ok((rows[1].until as number) > Date.now());
    } finally {
      sb.cleanup();
    }
  }
});

test('session logs a timeout and exits 1', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--deadline', '1500', '--bin', bin(out, 'hang')]);
    assert.equal(r.status, 1);
    assert.equal(ledgerRows(sb)[0].outcome, 'timeout');
  } finally {
    sb.cleanup();
  }
});

test('session exits 2 with usage for bad input, and runs nothing', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const good = ['--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')];
    const cases: string[][] = [
      [],
      ['--role', 'boss', '--prompt', 'x'],
      ['--role', 'lead'],
      ['--role', 'lead', '--prompt', '   '],
      ['--nope', 'x'],
      ['--role', 'lead', '--prompt', 'x', '--effort', 'ultra'],
      ['--role', 'lead', '--prompt', 'x', '--deadline', '0'],
      ['--role', 'lead', '--prompt', 'x', '--deadline', 'soon'],
      ['--role', 'lead', '--prompt', 'x', '--bin', 'not json'],
      ['--role', 'lead', '--prompt', 'x', '--bin', '"claude"'],
      ['--role', 'lead', '--prompt', 'x', '--model', 'bad model'],
      ['--role', 'lead', '--prompt', 'x', '--role', 'lead'],
      ['--role', 'lead', '--prompt'],
      ['session-extra', ...good],
    ];
    for (const args of cases) {
      const r = run(sb, ['session', ...args]);
      assert.equal(r.status, 2, args.join(' '));
      assert.ok(r.stderr.includes('usage: selfwind session'), r.stderr);
    }
    assert.equal(existsSync(out), false);
    assert.equal(existsSync(ledgerFileOf(sb)), false);
  } finally {
    sb.cleanup();
  }
});

test('session with a malformed seat file: the errors go to stderr, and nothing runs', () => {
  const sb = sandbox();
  try {
    writeSeats(sb, [{ name: 'a', harness: 'claude-code', dir: null, token: 'x' }]);
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--bin', bin(out, 'ok')]);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.includes('unknown field "token"'), r.stderr);
    assert.equal(existsSync(out), false, 'the harness must not run');
    assert.equal(existsSync(ledgerFileOf(sb)), false, 'the ledger must not be written');
  } finally {
    sb.cleanup();
  }
});

test('killed session: a session that printed usage and is killed at its deadline leaves a ledger line with the outcome timeout and those tokens', async () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const r = run(sb, ['session', '--role', 'lead', '--prompt', 'x', '--deadline', '5000', '--bin', bin(out, 'stream-hang')]);
    assert.equal(r.status, 1, r.stderr);
    const rows = ledgerRows(sb);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].kind, 'session');
    assert.equal(rows[0].outcome, 'timeout');
    assert.equal(rows[0].in, 300);
    assert.equal(rows[0].out, 50);
    assert.equal(rows[0].cache_read, 3000);
    assert.equal(rows[0].cache_write, 10);
    const last = r.stdout.trimEnd().split('\n').at(-1) ?? '';
    assert.match(last, /^seat default · haiku\/low · in 300 out 50 cache read 3000 cache write 10 · \d+ ms · timeout$/);
  } finally {
    sb.cleanup();
  }

  const other = sandbox();
  try {
    const r = run(other, ['session', '--role', 'lead', '--prompt', 'x', '--deadline', '1500', '--bin', bin(join(other.root, 'h.json'), 'hang')]);
    assert.equal(r.status, 1, r.stderr);
    const rows = ledgerRows(other);
    assert.equal(rows[0].outcome, 'timeout');
    assert.deepEqual([rows[0].in, rows[0].out, rows[0].cache_read, rows[0].cache_write], [0, 0, 0, 0]);
  } finally {
    other.cleanup();
  }

  const direct = sandbox();
  try {
    const out = join(direct.root, 'h.json');
    const r = await startSession({
      bin: [process.execPath, FAKE, '--out', out, '--mode', 'stream-hang'],
      prompt: 'x',
      cwd: direct.project,
      model: 'haiku',
      effort: 'low',
      role: 'lead',
      seat: { name: 'default', dir: null },
      deadlineMs: 5000,
      streamDir: join(direct.root, 'streams'),
    });
    assert.equal(r.ok, false);
    assert.equal(r.timedOut, true);
    assert.equal(r.limited, false);
    assert.equal(r.resetAt, null);
    assert.equal(r.limits, null);
    assert.equal(r.turns, null);
    assert.deepEqual(r.usage, { in: 300, out: 50, cache_read: 3000, cache_write: 10 });
    assert.equal(r.text.length, 2000);
    assert.ok(r.text.includes('{"type":"assistant","message":{"id":"m3","usage":{"input_tokens":7000'));
    assert.equal(r.text.includes('"subtype":"init"'), false);
  } finally {
    direct.cleanup();
  }
});

test('session model time: selfwind session writes api_ms from the result line of its harness, and no api_ms when the harness prints no result line', () => {
  const sb = sandbox();
  try {
    const out = join(sb.root, 'h.json');
    const ok = run(sb, ['session', '--role', 'builder', '--prompt', 'hello', '--bin', bin(out, 'ok')]);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ledgerRows(sb)[0].api_ms, 3);
    const garbage = run(sb, ['session', '--role', 'builder', '--prompt', 'hello', '--bin', bin(join(sb.root, 'g.json'), 'garbage')]);
    const row = ledgerRows(sb)[1];
    assert.equal(row.kind, 'session');
    assert.equal('api_ms' in row, false);
  } finally {
    sb.cleanup();
  }
});
