import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepLines } from '../src/actions.ts';
import type { Action } from '../src/actions.ts';
import { scan } from '../src/scan.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const PLAN = 'plans/0001-demo.actions.json';
const KEPT = join('.selfwind', 'act', '0001-demo');
const NODE = process.execPath;

// A directory of its own, and a home of its own, both removed after the body.
function withDirs(body: (dir: string, home: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'act-report-'));
  const home = mkdtempSync(join(tmpdir(), 'act-report-home-'));
  try {
    body(dir, home);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
}

// The environment of this process without the marks of a factory or a harness, with a home of its own.
function childEnv(home: string, extra: Record<string, string> = {}): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home };
  for (const name of ['NODE_TEST_CONTEXT', 'SELFWIND_FACTORY', 'CLAUDECODE']) delete env[name];
  return { ...env, ...extra };
}

function act(dir: string, home: string, args: string[], input?: string, extra: Record<string, string> = {}) {
  return spawnSync(NODE, [CLI, 'act', ...args], {
    cwd: dir, input, encoding: 'utf8', windowsHide: true, env: childEnv(home, extra),
  });
}

function writeActions(dir: string, actions: unknown[]): void {
  mkdirSync(join(dir, 'plans'), { recursive: true });
  writeFileSync(join(dir, PLAN), JSON.stringify(actions, null, 2));
}

const hashOf = (action: unknown): string => createHash('sha256').update(JSON.stringify(action)).digest('hex');

// A run step whose command is node with a short script.
const js = (script: string): string[] => [NODE, '-e', script];
const writes = (file: string, text: string): string[] =>
  js(`require('fs').writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(text)})`);

const goalName = (id: string): string => `${id}.goal.txt`;
const plansOf = (dir: string): string[] => readdirSync(join(dir, 'plans')).sort();
const linesOf = (text: string): string[] => text.split('\n');

const REPORT = {
  id: 'demo',
  what: 'Demo action.',
  why: 'A test needs a human.',
  steps: [{
    kind: 'run',
    command: js(`process.stdout.write(['on', 'stdout'].join(' ') + '\\n'); process.stderr.write(['the registry', 'said no'].join(' ') + '\\n'); process.exitCode = 1;`),
  }],
};
const REPORT_ID = '0002-manual-action-demo-of-plan-0001-demo';

test('report demo: a run step that prints a line on standard error and exits with 1 makes selfwind act print the id of a new plan whose goal holds that line, the step line and the exit code', () => {
  withDirs((dir, home) => {
    writeActions(dir, [REPORT]);
    const r = act(dir, home, ['0001-demo', 'demo']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(linesOf(r.stderr).includes('the registry said no'), r.stderr);
    const out = linesOf(r.stdout.trimEnd());
    assert.ok(out.includes('on stdout'), r.stdout);
    assert.ok(out.includes('step 1 failed: exit code 1'), r.stdout);
    assert.deepEqual(out.slice(-3), ['step 1 failed: exit code 1', `plan ${REPORT_ID}`, `ready ${REPORT_ID}: selfwind queue carries it on`]);

    const gl = linesOf(readFileSync(join(dir, 'plans', goalName(REPORT_ID)), 'utf8'));
    assert.ok(gl[0].startsWith('Manual action demo of plan 0001-demo failed at step 1.'), gl[0]);
    assert.ok(gl[0].includes('`selfwind act 0001-demo demo`'), gl[0]);
    assert.ok(gl.includes('What the action does: Demo action.'));
    assert.ok(gl.includes(`The step that failed: ${stepLines(REPORT as Action)[0]}`));
    assert.ok(gl.includes('How it ended: exit code 1'));
    assert.ok(gl.includes('the registry said no'));
    assert.ok(!gl.includes('on stdout'));
    assert.deepEqual(JSON.parse(readFileSync(join(dir, KEPT, 'demo.json'), 'utf8')), { step: 1, of: hashOf(REPORT) });
  });
});

const ASK = {
  id: 'ask',
  what: 'Ask.',
  why: 'A test needs a human.',
  steps: [
    { kind: 'ask', name: 'word', prompt: 'Word' },
    { kind: 'run', command: [NODE, '-e', "process.stderr.write('saw ' + process.argv[1] + '\\n'); process.exitCode = 1;", '{word}'] },
  ],
};

test('asked value: a value an ask step got that the command prints on standard error stands in the goal only as its name in braces', () => {
  withDirs((dir, home) => {
    writeActions(dir, [ASK]);
    const word = 'swordfish-42';
    const r = act(dir, home, ['0001-demo', 'ask'], `${word}\n`);
    assert.equal(r.status, 1, r.stderr);
    const id = '0002-manual-action-ask-of-plan-0001-demo';
    const goal = readFileSync(join(dir, 'plans', goalName(id)), 'utf8');
    assert.ok(linesOf(goal).includes('saw {word}'), goal);
    assert.ok(stepLines(ASK as Action)[1].includes('{word}'));
    assert.ok(!goal.includes(word), goal);
    assert.ok(!r.stdout.includes(word), r.stdout);
    assert.ok(!readFileSync(join(dir, KEPT, 'ask.json'), 'utf8').includes(word));
  });
});

// The secret is put together from parts, so no line of this file holds it.
const LEAK = {
  id: 'leak',
  what: 'Leak.',
  why: 'A test needs a human.',
  steps: [{
    kind: 'run',
    command: js(`process.stderr.write('before\\n' + 'ghp_' + 'a1B2'.repeat(9) + '\\n'); process.exitCode = 1;`),
  }],
};

test('secret lines: a secret-shaped line on standard error leaves the goal without the kept lines', () => {
  withDirs((dir, home) => {
    writeActions(dir, [LEAK]);
    const r = act(dir, home, ['0001-demo', 'leak']);
    assert.equal(r.status, 1, r.stderr);
    const goal = readFileSync(join(dir, 'plans', goalName('0002-manual-action-leak-of-plan-0001-demo')), 'utf8');
    const gl = linesOf(goal);
    assert.ok(gl.includes('The lines it wrote on standard error are left out: they hold what reads as a secret.'), goal);
    assert.ok(!gl.includes('before'), goal);
    assert.equal(scan(goal, 'goal.txt').length, 0);
  });
});

test('how it ended: a command that does not start is reported as did not start, and one that a signal ended as exit code 1', () => {
  withDirs((dir, home) => {
    writeActions(dir, [
      { id: 'missing', what: 'Missing.', why: 'A test.', steps: [{ kind: 'run', command: ['no-such-command-act-report'] }] },
      {
        id: 'killed', what: 'Killed.', why: 'A test.',
        steps: [{ kind: 'run', command: js('process.kill(process.pid); setInterval(() => {}, 1000);') }],
      },
    ]);
    const missing = act(dir, home, ['0001-demo', 'missing']);
    assert.equal(missing.status, 1, missing.stderr);
    assert.ok(missing.stdout.includes('step 1 failed: the command did not start'), missing.stdout);
    const gm = linesOf(readFileSync(join(dir, 'plans', goalName('0002-manual-action-missing-of-plan-0001-demo')), 'utf8'));
    assert.ok(gm.includes('How it ended: did not start'), gm.join('\n'));
    assert.ok(gm.includes('It wrote nothing on standard error.'), gm.join('\n'));

    const killed = act(dir, home, ['0001-demo', 'killed']);
    assert.equal(killed.status, 1, killed.stderr);
    assert.ok(killed.stdout.includes('step 1 failed: exit code 1'), killed.stdout);
    const gk = linesOf(readFileSync(join(dir, 'plans', goalName('0003-manual-action-killed-of-plan-0001-demo')), 'utf8'));
    assert.ok(gk.includes('How it ended: exit code 1'), gk.join('\n'));
  });
});

test('after logout: the goal holds what the failed command wrote, not what the logout after it wrote', () => {
  withDirs((dir, home) => {
    writeActions(dir, [{
      id: 'pub', what: 'Publish.', why: 'A test needs a human.',
      steps: [
        { kind: 'run', command: js('process.exitCode = 0;'), login: true },
        { kind: 'run', command: js("process.stderr.write('publish failed here\\n'); process.exitCode = 1;") },
        { kind: 'run', command: js("process.stderr.write('logout noise\\n'); process.exitCode = 0;"), logout: true },
      ],
    }]);
    const r = act(dir, home, ['0001-demo', 'pub']);
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('step 2 failed: exit code 1'), r.stdout);
    assert.ok(r.stdout.includes('logging out'), r.stdout);
    const goal = readFileSync(join(dir, 'plans', goalName('0002-manual-action-pub-of-plan-0001-demo')), 'utf8');
    const gl = linesOf(goal);
    assert.ok(gl.includes('publish failed here'), goal);
    assert.ok(gl[0].includes('failed at step 2'), gl[0]);
    assert.ok(!gl.includes('logout noise'), goal);
  });
});

// Reads its standard input up to the end, writes it to in.txt, says what its standard error is, and fails.
const FAIL_SCRIPT = [
  "const fs = require('fs');",
  "let s = ''; const b = Buffer.alloc(1);",
  'for (;;) { let n = 0; try { n = fs.readSync(0, b, 0, 1, null); } catch (e) { if (e.code !== \'EOF\') throw e; } if (n === 0) break; s += b.toString(\'utf8\', 0, 1); }',
  "fs.writeFileSync('in.txt', s);",
  "process.stdout.write('on stdout\\n');",
  "let kind = 'other'; try { kind = fs.fstatSync(2).isFile() ? 'file' : 'other'; } catch (e) { kind = 'other'; }",
  "fs.writeFileSync('kind.txt', kind);",
  'process.exitCode = 1;',
].join(' ');
const FAIL = { id: 'fail', what: 'Fail.', why: 'A test needs a human.', steps: [{ kind: 'run', command: js(FAIL_SCRIPT) }] };

test('no report: with --no-report a failed step starts no plan and its command gets the standard error of selfwind act itself, and a dry run starts none', () => {
  withDirs((dir, home) => {
    writeActions(dir, [FAIL]);
    const expected = `${stepLines(FAIL as Action).join('\n')}\n`;
    for (const args of [['0001-demo', 'fail', '--dry-run'], ['--no-report', '0001-demo', 'fail', '--dry-run']]) {
      const r = act(dir, home, args);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, expected);
    }
    assert.equal(existsSync(join(dir, 'kind.txt')), false);
    assert.equal(existsSync(join(dir, '.selfwind')), false);
    assert.deepEqual(plansOf(dir), ['0001-demo.actions.json']);

    // selfwind act gets its standard error from a file of the test, which the command then inherits.
    const errFile = join(dir, 'stderr.log');
    const run = (args: string[]) => {
      const fd = openSync(errFile, 'w');
      try {
        return spawnSync(NODE, [CLI, 'act', ...args], {
          cwd: dir, input: 'from the test\n', encoding: 'utf8', windowsHide: true,
          env: childEnv(home), stdio: ['pipe', 'pipe', fd],
        });
      } finally {
        closeSync(fd);
      }
    };
    const off = run(['--no-report', '0001-demo', 'fail']);
    assert.equal(off.status, 1, off.stdout);
    assert.equal(readFileSync(join(dir, 'in.txt'), 'utf8'), 'from the test\n');
    assert.ok(linesOf(off.stdout).includes('on stdout'), off.stdout);
    assert.equal(readFileSync(join(dir, 'kind.txt'), 'utf8'), 'file');
    assert.deepEqual(plansOf(dir), ['0001-demo.actions.json']);
    assert.ok(!linesOf(off.stdout).some((l) => l.startsWith('plan ')), off.stdout);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, KEPT, 'fail.json'), 'utf8')), { step: 1, of: hashOf(FAIL) });

    rmSync(join(dir, 'kind.txt'));
    const on = run(['0001-demo', 'fail']);
    assert.equal(on.status, 1);
    assert.equal(readFileSync(join(dir, 'kind.txt'), 'utf8'), 'other');
    assert.ok(plansOf(dir).some((n) => n.endsWith('.goal.txt')), plansOf(dir).join(' '));
  });
});

test('live stderr: what a command writes on standard error arrives while the command still runs, also without a line break', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'act-report-live-'));
  const home = mkdtempSync(join(tmpdir(), 'act-report-live-home-'));
  try {
    writeActions(dir, [{
      id: 'live', what: 'Live.', why: 'A test needs a human.',
      steps: [{ kind: 'run', command: js("process.stdin.once('data', () => process.exit(0)); process.stderr.write('code> ');") }],
    }]);
    const child = spawn(NODE, [CLI, 'act', '0001-demo', 'live'], {
      cwd: dir, env: childEnv(home), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c: string) => { out += c; });
    child.stderr.on('data', (c: string) => { err += c; });
    const exited = new Promise<number | null>((resolve) => child.on('close', (code) => resolve(code)));

    const started = Date.now();
    while (!err.includes('code> ') && child.exitCode === null && Date.now() - started < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!err.includes('code> ')) {
      child.kill();
      await exited;
      assert.fail(`code> did not arrive on stderr within 20 s, stderr was: ${JSON.stringify(err)}`);
    }
    child.stdin.end('go\n');
    const code = await Promise.race([
      exited,
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 20_000)),
    ]);
    if (code === 'timeout') {
      child.kill();
      assert.fail('selfwind act did not end after its input');
    }
    assert.equal(code, 0, err);
    assert.ok(linesOf(out).includes('done live'), out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('stopped by hand: an ask without a value and a destructive step that is not confirmed start no plan', () => {
  withDirs((dir, home) => {
    writeActions(dir, [
      { id: 'ask', what: 'Ask.', why: 'A test.', steps: [{ kind: 'ask', name: 'word', prompt: 'Word' }] },
      {
        id: 'wipe', what: 'Wipe.', why: 'A test.',
        steps: [{ kind: 'run', command: writes('ran.txt', 'ran'), destructive: true }],
      },
    ]);
    const ask = act(dir, home, ['0001-demo', 'ask'], '');
    assert.equal(ask.status, 1, ask.stderr);
    assert.ok(ask.stdout.includes('step 1 failed: no value'), ask.stdout);
    assert.equal(ask.stderr, '');

    const wipe = act(dir, home, ['0001-demo', 'wipe'], 'n\n');
    assert.equal(wipe.status, 1, wipe.stderr);
    assert.ok(wipe.stdout.includes('step 1 failed: not confirmed'), wipe.stdout);
    assert.equal(wipe.stderr, '');

    assert.equal(existsSync(join(dir, 'ran.txt')), false);
    assert.ok(existsSync(join(dir, KEPT, 'ask.json')));
    assert.ok(existsSync(join(dir, KEPT, 'wipe.json')));
    assert.deepEqual(plansOf(dir), ['0001-demo.actions.json']);
  });
});
