import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from '../src/env.ts';
import { stepLines } from '../src/actions.ts';
import type { Action } from '../src/actions.ts';
import { readLine } from '../src/cmd/act.ts';
import { agentMark, startOf } from '../src/cmd/act.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'selfwind.ts');
const PLAN = 'plans/0001-demo.actions.json';
const KEPT = join('.selfwind', 'act', '0001-demo');

// A directory of its own, and a home of its own, both removed after the body.
function withDirs(body: (dir: string, home: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'act-cmd-'));
  const home = mkdtempSync(join(tmpdir(), 'act-home-'));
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
  return spawnSync(process.execPath, [CLI, 'act', ...args], {
    cwd: dir, input, encoding: 'utf8', windowsHide: true, env: childEnv(home, extra),
  });
}

function writeActions(dir: string, actions: unknown[]): void {
  mkdirSync(join(dir, 'plans'), { recursive: true });
  writeFileSync(join(dir, PLAN), JSON.stringify(actions, null, 2));
}

const hashOf = (action: unknown): string => createHash('sha256').update(JSON.stringify(action)).digest('hex');

const NODE = process.execPath;
const writes = (file: string, text: string) =>
  ['-e', `require('fs').writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(text)})`];

// The demo of the goal: an ask, an open, a run that writes the word, and a run that needs the file ok.
const DEMO = {
  id: 'demo',
  what: 'Demo action.',
  why: 'A test needs a human.',
  steps: [
    { kind: 'ask', name: 'word', prompt: 'Give a word' },
    { kind: 'open', url: 'https://example.com/demo', fill: [{ field: 'Word', value: '{word}' }] },
    { kind: 'run', command: [NODE, '-e', "require('fs').writeFileSync('word.txt', process.argv[1])", '{word}'] },
    { kind: 'run', command: [NODE, '-e', "process.exit(require('fs').existsSync('ok') ? 0 : 1)"] },
  ],
};

test('act demo: a demo plan with one step of each kind runs with its input on stdin, and a rerun after a failed step starts at that step', () => {
  withDirs((dir, home) => {
    writeActions(dir, [DEMO]);
    const word = 'swordfish-42';
    const first = act(dir, home, ['plans/0001-demo.md', 'demo'], `${word}\n\n`);
    assert.equal(first.status, 1, first.stderr);
    assert.ok(first.stdout.includes('2. open: https://example.com/demo and fill in: Word = {word}\n'), first.stdout);
    assert.ok(first.stdout.includes('step 4 failed: exit code 1'), first.stdout);
    assert.equal(readFileSync(join(dir, 'word.txt'), 'utf8'), word);
    const kept = readFileSync(join(dir, KEPT, 'demo.json'), 'utf8');
    assert.deepEqual(JSON.parse(kept), { step: 4, of: hashOf(DEMO) });
    for (const text of [first.stdout, first.stderr, kept]) assert.ok(!text.includes(word), text);

    writeFileSync(join(dir, 'ok'), '');
    rmSync(join(dir, 'word.txt'));
    const second = act(dir, home, ['plans/0001-demo.md', 'demo'], '');
    assert.equal(second.status, 0, second.stderr);
    assert.ok(second.stdout.includes('going on at step 4'), second.stdout);
    assert.ok(second.stdout.includes('done demo'), second.stdout);
    assert.equal(existsSync(join(dir, 'word.txt')), false);
    assert.equal(existsSync(join(dir, KEPT, 'demo.json')), false);
  });
});

test('rest of stdin: the command of a run step reads the input that follows the lines selfwind act read', () => {
  withDirs((dir, home) => {
    const reader = [NODE, '-e', "require('fs').writeFileSync('rest.txt', require('fs').readFileSync(0, 'utf8'))"];
    writeActions(dir, [{
      id: 'rest', what: 'Rest.', why: 'A test.',
      steps: [{ kind: 'ask', name: 'first', prompt: 'First line' }, { kind: 'run', command: reader }],
    }]);
    const r = act(dir, home, ['0001-demo', 'rest'], 'first\nrest of it\n');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, 'rest.txt'), 'utf8'), 'rest of it\n');
  });
});

test('line ends: a line arrives without its line break and without the carriage return before it, and input that ends gives no line', () => {
  const feed = (bytes: number[], end: 'zero' | 'throw') => {
    let i = 0;
    const read = (one: Uint8Array): number => {
      assert.equal(one.length, 1);
      if (i >= bytes.length) {
        if (end === 'zero') return 0;
        throw Object.assign(new Error('closed pipe'), { code: 'EOF' });
      }
      one[0] = bytes[i++];
      return 1;
    };
    return { read, count: () => i };
  };
  const bytes = (text: string) => [...Buffer.from(text, 'utf8')];
  for (const end of ['zero', 'throw'] as const) {
    const f = feed(bytes('one\r\ntwo\nété\n'), end);
    assert.equal(readLine(f.read), 'one');
    assert.equal(f.count(), 5, 'nothing is read ahead');
    assert.equal(readLine(f.read), 'two');
    assert.equal(readLine(f.read), 'été');
    assert.equal(readLine(f.read), null);
    assert.equal(readLine(f.read), null);
    const tail = feed(bytes('last'), end);
    assert.equal(readLine(tail.read), 'last');
    assert.equal(readLine(tail.read), null);
  }

  withDirs((dir, home) => {
    writeActions(dir, [{ id: 'ask', what: 'Ask.', why: 'A test.', steps: [{ kind: 'ask', name: 'word', prompt: 'Word' }] }]);
    const r = act(dir, home, ['0001-demo', 'ask'], '');
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.includes('step 1 failed: no value'), r.stdout);
    assert.doesNotMatch(r.stderr, /EOF/);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  });
});

test('human environment: a command starts with the environment and in the directory of the human, and one that does not start fails its step', () => {
  withDirs((dir, home) => {
    writeActions(dir, [
      {
        id: 'env', what: 'Env.', why: 'A test.',
        steps: [{ kind: 'run', command: [NODE, '-e', "require('fs').writeFileSync('seen.txt', process.env.ACT_DEMO_SIGN)"] }],
      },
      { id: 'missing', what: 'Missing.', why: 'A test.', steps: [{ kind: 'run', command: ['no-such-command-act-demo'] }] },
    ]);
    const ok = act(dir, home, ['0001-demo', 'env'], undefined, { ACT_DEMO_SIGN: 'sign-7731' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readFileSync(join(dir, 'seen.txt'), 'utf8'), 'sign-7731');
    assert.equal(cleanEnv({ ACT_DEMO_SIGN: 'x' }).ACT_DEMO_SIGN, undefined);

    const missing = act(dir, home, ['0001-demo', 'missing']);
    assert.equal(missing.status, 1, missing.stderr);
    assert.ok(missing.stdout.includes('step 1 failed: the command did not start'), missing.stdout);
  });
});

test('dry run: --dry-run prints the steps, runs nothing, asks nothing and writes nothing', () => {
  withDirs((dir, home) => {
    writeActions(dir, [DEMO]);
    const expected = `${stepLines(DEMO as Action).join('\n')}\n`;
    for (const args of [['0001-demo', 'demo', '--dry-run'], ['--dry-run', '0001-demo', 'demo']]) {
      const r = act(dir, home, args, 'swordfish-42\n');
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, expected);
    }
    assert.equal(existsSync(join(dir, 'word.txt')), false);
    assert.equal(existsSync(join(dir, '.selfwind')), false);
  });
});

test('agent refused: with the mark of the factory or of a harness in its environment selfwind act starts nothing', () => {
  assert.equal(agentMark({ SELFWIND_FACTORY: '' }), null);
  assert.equal(agentMark({ SELFWIND_FACTORY: '1' }), 'SELFWIND_FACTORY');
  assert.equal(agentMark({ CLAUDECODE: '1' }), 'CLAUDECODE');
  withDirs((dir, home) => {
    writeActions(dir, [{
      id: 'touch', what: 'Touch.', why: 'A test.',
      steps: [{ kind: 'run', command: [NODE, ...writes('ran.txt', 'ran')] }],
    }]);
    for (const extra of [{ SELFWIND_FACTORY: '1' }, { CLAUDECODE: '1' }]) {
      for (const args of [['0001-demo', 'touch'], ['0001-demo', 'touch', '--dry-run'], []]) {
        const r = act(dir, home, args, undefined, extra);
        assert.equal(r.status, 1, r.stderr);
        assert.equal(r.stdout, '');
        assert.equal(
          r.stderr,
          'selfwind act is started by a human, never by an agent or by Selfwind itself (charter rule 17)\n',
        );
      }
    }
    assert.equal(existsSync(join(dir, 'ran.txt')), false);
    assert.equal(existsSync(join(dir, '.selfwind')), false);
  });
});

test('factory mark: every process that starts from the clean environment carries SELFWIND_FACTORY', () => {
  assert.equal(cleanEnv({}).SELFWIND_FACTORY, '1');
  assert.equal(cleanEnv({ PATH: '/x', SELFWIND_FACTORY: '0' }).SELFWIND_FACTORY, '1');
});

test('cmd file: on Windows a .cmd or .bat is found through PATH and PATHEXT, also without PATHEXT, and started through cmd.exe with a backslash at the end of an argument doubled, and an argument cmd.exe would read is refused', () => {
  const dirA = mkdtempSync(join(tmpdir(), 'act-pa-'));
  const dirB = mkdtempSync(join(tmpdir(), 'act-pb-'));
  try {
    const comspec = 'C:\\Windows\\system32\\cmd.exe';
    writeFileSync(join(dirB, 'tool.CMD'), '');
    const fileB = join(dirB, 'tool.CMD');
    const env = { PATH: `${dirA};${dirB}`, PATHEXT: '.COM;.EXE;.BAT;.CMD', ComSpec: comspec };
    const got = startOf(['tool', 'a b', 'C:\\out\\'], env, 'win32');
    assert.deepEqual(got, {
      file: comspec,
      args: ['/d', '/s', '/c', `""${fileB}" "a b" "C:\\out\\\\""`],
      verbatim: true,
    });
    const lower = startOf(['tool', 'x'], { Path: `${dirA};${dirB}`, pathext: '.CMD', comspec }, 'win32');
    assert.deepEqual(lower, { file: comspec, args: ['/d', '/s', '/c', `""${fileB}" "x""`], verbatim: true });

    // Without PATHEXT the endings are .COM, .EXE, .BAT and .CMD, and an empty part of PATH is skipped.
    const noExt = startOf(['tool', 'x'], { PATH: `;${dirB};`, ComSpec: comspec }, 'win32');
    assert.deepEqual(noExt, { file: comspec, args: ['/d', '/s', '/c', `""${fileB}" "x""`], verbatim: true });

    // A bare name that already ends in an ending is looked for as it is, and a .bat file goes through cmd.exe too.
    const named = startOf(['tool.CMD', 'x'], { PATH: dirB, ComSpec: comspec }, 'win32');
    assert.deepEqual(named, { file: comspec, args: ['/d', '/s', '/c', `""${fileB}" "x""`], verbatim: true });
    writeFileSync(join(dirA, 'task.BAT'), '');
    const bat = startOf(['task', 'x'], { PATH: dirA, ComSpec: comspec }, 'win32');
    assert.deepEqual(bat, {
      file: comspec, args: ['/d', '/s', '/c', `""${join(dirA, 'task.BAT')}" "x""`], verbatim: true,
    });

    const cmdChar = (n: number) => ({
      error: `argument ${n} of tool holds a character that cmd.exe reads as its own, and it is a .cmd file: do this step by hand`,
    });
    assert.deepEqual(startOf(['tool', 'a&b'], env, 'win32'), cmdChar(1));
    for (const ch of ['"', '%', '!', '^', '|', '<', '>', '\r', '\n']) {
      assert.deepEqual(startOf(['tool', `a${ch}b`], env, 'win32'), cmdChar(1), JSON.stringify(ch));
    }
    assert.deepEqual(startOf(['tool', 'ok', 'x&y'], env, 'win32'), cmdChar(2));

    if (process.platform === 'win32') {
      writeFileSync(join(dirA, 'show.cmd'), '@echo off\r\necho got %~1\r\n');
      withDirs((dir, home) => {
        writeActions(dir, [{
          id: 'show', what: 'Show.', why: 'A test.',
          steps: [{ kind: 'run', command: [join(dirA, 'show.cmd'), 'a b'] }],
        }]);
        const r = act(dir, home, ['0001-demo', 'show']);
        assert.equal(r.status, 0, r.stderr);
        assert.ok(r.stdout.includes('got a b'), r.stdout);
      });
    }
  } finally {
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
  }
});

test('plain start: on another platform, for a first word that is a path and for a name that no directory of PATH holds, a command starts as it is written', () => {
  const dir = mkdtempSync(join(tmpdir(), 'act-plain-'));
  try {
    // The file has the ending the lookup tries, so a lookup on another platform would find it.
    writeFileSync(join(dir, 'tool.CMD'), '');
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'tool.cmd'), '');
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    assert.deepEqual(startOf(['tool', 'a'], { PATH: dir }, 'linux'), { file: 'tool', args: ['a'], verbatim: false });
    assert.deepEqual(startOf(['sub/tool', 'a'], { PATH: dir }, 'win32'), { file: 'sub/tool', args: ['a'], verbatim: false });
    assert.deepEqual(startOf(['sub\\tool', 'a'], { PATH: dir }, 'win32'), { file: 'sub\\tool', args: ['a'], verbatim: false });
    assert.deepEqual(startOf(['tool', 'a'], { PATH: empty }, 'win32'), { file: 'tool', args: ['a'], verbatim: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('act refuses: without a plan and an action it prints its usage, and it names a missing file, a file that does not read and an unknown action', async () => {
  const { summary } = await import('../src/cmd/act.ts');
  withDirs((dir, home) => {
    const none = act(dir, home, []);
    assert.equal(none.status, 2);
    assert.equal(none.stderr, 'usage: selfwind act <plan> <action> [--dry-run] [--no-report]\n');
    assert.equal(act(dir, home, ['0001-demo']).status, 2);
    assert.equal(act(dir, home, ['0001-demo', 'demo', '--dry-run', '--dry-run']).status, 2);
    const twice = act(dir, home, ['0001-demo', 'demo', '--no-report', '--no-report']);
    assert.equal(twice.status, 2);
    assert.equal(twice.stderr, 'usage: selfwind act <plan> <action> [--dry-run] [--no-report]\n');
    assert.equal(summary, 'act <plan> <action> [--dry-run] [--no-report]: run a manual action of a plan yourself, step by step');
    for (const args of [['0001-DEMO', 'demo'], ['0001-demo', 'De mo'], ['plans/Bad.md', 'demo'], ['--x', 'demo']]) {
      const r = act(dir, home, args);
      assert.equal(r.status, 2, args.join(' '));
      assert.equal(r.stderr, 'usage: selfwind act <plan> <action> [--dry-run] [--no-report]\n', args.join(' '));
    }

    const missing = act(dir, home, ['plans/0001-demo.md', 'demo']);
    assert.equal(missing.status, 1);
    assert.equal(missing.stderr, 'no actions for 0001-demo: plans/0001-demo.actions.json is not there\n');

    mkdirSync(join(dir, 'plans'));
    writeFileSync(join(dir, PLAN), 'not json');
    const unreadable = act(dir, home, ['0001-demo', 'demo']);
    assert.equal(unreadable.status, 1);
    assert.equal(unreadable.stderr, 'cannot read plans/0001-demo.actions.json: the actions file is not JSON\n');

    writeActions(dir, [DEMO]);
    const windowsPath = act(dir, home, ['plans\\0001-demo.md', 'nope']);
    assert.equal(windowsPath.status, 1, windowsPath.stderr);
    assert.equal(windowsPath.stderr, 'unknown action nope: plans/0001-demo.actions.json has demo\n');
    const unknown = act(dir, home, ['0001-demo', 'nope']);
    assert.equal(unknown.status, 1);
    assert.equal(unknown.stderr, 'unknown action nope: plans/0001-demo.actions.json has demo\n');
  });
});

test('changed action: a kept step of an action that changed since is not used, and neither is a kept file that is no such record', () => {
  withDirs((dir, home) => {
    const marker = (name: string) => ({ kind: 'run', command: [NODE, ...writes(name, 'x')] });
    const gate = { kind: 'run', command: [NODE, '-e', "process.exit(require('fs').existsSync('ok') ? 0 : 1)"] };
    const action = { id: 'two', what: 'Two.', why: 'A test.', steps: [marker('one.txt'), gate] };
    writeActions(dir, [action]);
    const failed = act(dir, home, ['0001-demo', 'two']);
    assert.equal(failed.status, 1, failed.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, KEPT, 'two.json'), 'utf8')), { step: 2, of: hashOf(action) });

    writeFileSync(join(dir, 'ok'), '');
    const changed = { ...action, what: 'Two, changed.' };
    writeActions(dir, [changed]);
    rmSync(join(dir, 'one.txt'), { force: true });
    const after = act(dir, home, ['0001-demo', 'two']);
    assert.equal(after.status, 0, after.stderr);
    assert.ok(!after.stdout.includes('going on at step'), after.stdout);
    assert.equal(existsSync(join(dir, 'one.txt')), true);

    const bogus = [
      'not json',
      '[1]',
      JSON.stringify({ step: 0, of: hashOf(changed) }),
      JSON.stringify({ step: 99, of: hashOf(changed) }),
      JSON.stringify({ step: 1.5, of: hashOf(changed) }),
      JSON.stringify({ step: 2, of: 5 }),
    ];
    for (const text of bogus) {
      mkdirSync(join(dir, KEPT), { recursive: true });
      writeFileSync(join(dir, KEPT, 'two.json'), text);
      rmSync(join(dir, 'one.txt'), { force: true });
      const r = act(dir, home, ['0001-demo', 'two']);
      assert.equal(r.status, 0, `${text}: ${r.stderr}`);
      assert.ok(!r.stdout.includes('going on at step'), `${text}: ${r.stdout}`);
      assert.equal(existsSync(join(dir, 'one.txt')), true, text);
    }
  });
});
