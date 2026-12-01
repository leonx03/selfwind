import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepReading, lastReading } from '../src/readings.ts';
import { removeDir } from './fixtures/rm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const FAKE = join(ROOT, 'test', 'fixtures', 'fake-harness.ts');
const FIVE_MS = 4102444800000;
const SEVEN_MS = 4102531200000;

interface Sandbox { root: string; home: string; project: string; cleanup: () => void }
function sandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), 'sw-seats-'));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  return { root, home, project, cleanup: () => removeDir(root) };
}
function run(sb: Sandbox, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'CLAUDE_CONFIG_DIR') env[k] = v;
  }
  env.HOME = sb.home;
  env.USERPROFILE = sb.home;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: sb.project, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
const bin = (sb: Sandbox, mode: string): string => JSON.stringify([process.execPath, FAKE, '--out', join(sb.root, 'out.json'), '--mode', mode]);
const LINE = (name: string, age: string): RegExp => new RegExp(`^${name}  5h 16% \\(resets .+\\)  week 18% \\(resets .+\\)  read ${age}  free$`);

test('seats with a reading: a seat with a kept reading shows its windows in place of the token count', () => {
  const sb = sandbox();
  try {
    assert.equal(keepReading({ seat: 'default', at: Date.now() - 330000, five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } }, sb.home), true);
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], LINE('default', '5 min ago'));
    assert.ok(!r.stdout.includes('tokens in window'));
  } finally { sb.cleanup(); }
});

test('seats without a reading: the line is the token count', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats']);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'default  0 tokens in window  free\n');
  } finally { sb.cleanup(); }
});

test('fresh reading: seats --fresh asks each seat once, keeps what it says under that seat and shows it', () => {
  const sb = sandbox();
  try {
    const work = join(sb.home, '.selfwind', 'seats', 'work');
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'seats.json'), JSON.stringify([
      { name: 'default', harness: 'claude-code', dir: null },
      { name: 'work', harness: 'claude-code', dir: work },
    ]));
    const before = Date.now();
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const lines = r.stdout.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], LINE('default', 'just now'));
    assert.match(lines[1], LINE('work', 'just now'));
    for (const name of ['default', 'work']) {
      const kept = lastReading(name, sb.home);
      assert.ok(kept !== null, name);
      assert.deepEqual(kept.five_hour, { used: 0.16, resetsAt: FIVE_MS });
      assert.deepEqual(kept.seven_day, { used: 0.18, resetsAt: SEVEN_MS });
      assert.ok(kept.at >= before && kept.at <= Date.now());
    }
    const rec = JSON.parse(readFileSync(join(sb.root, 'out.json'), 'utf8')) as { argv: string[]; env: Record<string, string>; stdin: string; cwd: string };
    assert.equal(rec.stdin, 'Reply with the single word ok.');
    assert.equal(rec.argv[rec.argv.indexOf('--model') + 1], 'haiku');
    assert.equal(rec.argv[rec.argv.indexOf('--effort') + 1], 'low');
    assert.equal(rec.argv[rec.argv.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(rec.env.CLAUDE_CONFIG_DIR, work);
    assert.equal(existsSync(join(sb.project, '.selfwind')), false);
  } finally { sb.cleanup(); }
});

test('fresh directory: the question runs in a directory of its own that is gone afterwards', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 0, r.stderr);
    const rec = JSON.parse(readFileSync(join(sb.root, 'out.json'), 'utf8')) as { cwd: string };
    assert.notEqual(rec.cwd.toLowerCase(), sb.project.toLowerCase());
    assert.ok(!rec.cwd.toLowerCase().startsWith(sb.root.toLowerCase()));
    assert.equal(existsSync(rec.cwd), false);
  } finally { sb.cleanup(); }
});

test('fresh without an event: a seat whose session sends no limit event is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'ok')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the harness sent no limit event\n');
    assert.equal(r.stdout, 'default  0 tokens in window  free\n');
  } finally { sb.cleanup(); }
});

test('fresh failed session: a seat whose session fails is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'error')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the session failed\n');
  } finally { sb.cleanup(); }
});

test('fresh unkept: a reading that cannot be kept is named on stderr, and the exit is 1', () => {
  const sb = sandbox();
  try {
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'readings'), 'a file where the directory should be');
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'default: no reading, the reading could not be kept\n');
  } finally { sb.cleanup(); }
});

test('fresh usage: a wrong flag, a --bin that is no JSON array of strings and a word too many exit 2, and no session runs', () => {
  const sb = sandbox();
  try {
    const usage = 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>\n';
    for (const args of [['--frosh'], ['--fresh', 'x'], ['--fresh', '--bin'], ['--fresh', '--bin', bin(sb, 'stream'), 'x'], ['--bin', bin(sb, 'stream')]]) {
      const r = run(sb, ['seats', ...args]);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stderr, usage, args.join(' '));
    }
    for (const bad of ['not json', '[]', '["a", 1]', '"a"']) {
      const r = run(sb, ['seats', '--fresh', '--bin', bad]);
      assert.equal(r.status, 2, bad);
      assert.equal(r.stderr, `--bin must be a JSON array of strings\n${usage}`, bad);
    }
    assert.equal(existsSync(join(sb.root, 'out.json')), false);
  } finally { sb.cleanup(); }
});

test('fresh with a malformed seat file: the errors go to stderr, the exit is 1 and no session runs', () => {
  const sb = sandbox();
  try {
    mkdirSync(join(sb.home, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.home, '.selfwind', 'seats.json'), '{}');
    const r = run(sb, ['seats', '--fresh', '--bin', bin(sb, 'stream')]);
    assert.equal(r.status, 1);
    assert.notEqual(r.stderr, '');
    assert.equal(r.stdout, '');
    assert.equal(existsSync(join(sb.root, 'out.json')), false);
  } finally { sb.cleanup(); }
});

test('usage of add: a name that is no seat name gives the usage line, and nothing is written', () => {
  const sb = sandbox();
  try {
    const r = run(sb, ['seats', 'add', 'Bad']);
    assert.equal(r.status, 2);
    assert.equal(r.stderr, 'usage: selfwind seats [--fresh [--bin <json array>]] | selfwind seats add <name>\n');
    assert.equal(existsSync(join(sb.home, '.selfwind')), false);
  } finally { sb.cleanup(); }
});

test('seats summary: selfwind with no arguments lists the summary of seats', () => {
  const sb = sandbox();
  try {
    const r = run(sb, []);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('seats [--fresh]: list seats and how full their logins are, or `seats add <name>` to add one'));
  } finally { sb.cleanup(); }
});

test('seats ledger reading: a seat shows the reading of its newest session line in this repo, unless the kept reading is newer', () => {
  const sb = sandbox();
  try {
    const line = (ageMs: number, used: number): string => JSON.stringify({
      kind: 'session', at: Date.now() - ageMs, plan: 'p', checkpoint: 'c1', task: 't1', role: 'builder', seat: 'default', model: 'haiku', effort: 'low',
      in: 1, out: 1, cache_read: 0, cache_write: 0, wall_ms: 1, outcome: 'ok',
      five_hour: { used, resetsAt: FIVE_MS }, seven_day: { used: 0.5, resetsAt: SEVEN_MS },
    });
    // Two session lines of the seat: the one of fifteen minutes ago says 75%, the one of two minutes ago says 25%.
    mkdirSync(join(sb.project, '.selfwind'), { recursive: true });
    writeFileSync(join(sb.project, '.selfwind', 'ledger.jsonl'), `${line(900000, 0.75)}\n${line(130000, 0.25)}\n`);
    const fromLedger = /^default  5h 25% \(resets .+\)  week 50% \(resets .+\)  read 2 min ago  free\n$/;
    const kept = (ageMs: number) => ({ seat: 'default', at: Date.now() - ageMs, five_hour: { used: 0.16, resetsAt: FIVE_MS }, seven_day: { used: 0.18, resetsAt: SEVEN_MS } });

    // No kept reading: the newest line of the ledger shows.
    assert.match(run(sb, ['seats']).stdout, fromLedger);
    // A kept reading of ten minutes ago is older than that line: the line still shows.
    assert.equal(keepReading(kept(600000), sb.home), true);
    assert.match(run(sb, ['seats']).stdout, fromLedger);
    // A kept reading of five seconds ago is newer than that line: the kept reading shows.
    assert.equal(keepReading(kept(5000), sb.home), true);
    assert.match(run(sb, ['seats']).stdout.split('\n')[0], LINE('default', 'just now'));
  } finally { sb.cleanup(); }
});
