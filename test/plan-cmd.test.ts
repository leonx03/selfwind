import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openSession } from '../src/adapters/claude-code-open.ts';
import { bodyOf, main, opening, planSession } from '../src/cmd/plan.ts';
import { DIRECTION_SHAPE, directionOf, directionText } from '../src/direction.ts';
import { principlesIndex } from '../src/principles.ts';

const SELFWIND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(SELFWIND, 'bin', 'selfwind.ts');
const made: string[] = [];

after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'plan-cmd-'));
  made.push(dir);
  return dir;
}

function writeTree(root: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}

type Opts = { prompt: string; cwd: string; model: string; effort: string };

function fakeOpen(result = 7) {
  const calls: Opts[] = [];
  const open = async (o: Opts): Promise<number> => {
    calls.push(o);
    return result;
  };
  return { calls, open };
}

function harnessScript(dir: string, name: string, body: string): string {
  const file = join(dir, name);
  writeFileSync(file, body);
  return file;
}

const RECORD = `import { writeFileSync } from 'node:fs';
writeFileSync(process.argv[2], JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), env: process.env.SELFWIND_PLAN_TEST ?? null }));
`;

function readRecord(file: string): { args: string[]; cwd: string; env: string | null } {
  return JSON.parse(readFileSync(file, 'utf8'));
}

test('skill body: the front matter is left out, and a text without one is an error', () => {
    assert.equal(bodyOf('---\r\nname: x\r\n---\r\n# Body \r\n'), '# Body');
    assert.throws(() => bodyOf('---\nname: x\n# Body\n'), { message: 'no front matter in the plan skill' });
    assert.throws(() => bodyOf('# Body\nno front matter\n'), { message: 'no front matter in the plan skill' });
  });

  test('opening: the skill comes first, without its front matter', () => {
    const root = tempDir();
    const text = opening(root, 'an idea');
    assert.ok(text.startsWith('# Plan session'));
    assert.ok(text.includes('## 1. Intent'));
    assert.ok(!text.includes('name: plan'));
  });

  test('opening: the brief holds the idea, the root and the start command', () => {
    const root = tempDir();
    writeTree(root, { 'plans/0003-a.md': '' });
    const idea = 'Add a thing';
    const text = opening(root, idea);
    const bin = join(SELFWIND, 'bin', 'selfwind.ts');
    const brief = [
      '# Session brief',
      '',
      '## Idea',
      '',
      idea,
      '',
      '## Direction shape',
      '',
      ...DIRECTION_SHAPE,
      '',
      '## This repo',
      '',
      `- Root: ${root}`,
      '- Direction file: .selfwind/direction.json',
      `- Show command: node ${bin} plan --show .selfwind/direction.json`,
      `- Start command: node ${bin} start "<goal>"`,
      '',
    ].join('\n');
    assert.ok(text.endsWith(`\n\n${brief}`));
    assert.equal(text, opening(root, idea));
    for (const prefix of ['- Next plan number:', '- Draft file:', '- Short name:', '- Plan form file:', '- Check command:', '- Add command:']) {
      assert.ok(!text.split('\n').some((l) => l.startsWith(prefix)), prefix);
    }
    const source = readFileSync(join(SELFWIND, 'src', 'cmd', 'plan.ts'), 'utf8');
    assert.ok(!source.includes('numbersIn'));
    assert.ok(!source.includes('nextNumber'));
  });

  test('plan session: opens the harness in the root with the model and effort of the config', async () => {
    const root = tempDir();
    writeTree(root, { 'selfwind.config.json': '{"plan":["m1","high"]}' });
    const fake = fakeOpen(7);
    const code = await planSession({ root, idea: 'x', open: fake.open, out: () => {} });
    assert.equal(code, 7);
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.calls[0].model, 'm1');
    assert.equal(fake.calls[0].effort, 'high');
    assert.equal(fake.calls[0].cwd, root);
    assert.equal(fake.calls[0].prompt, opening(root, 'x'));
  });

  test('plan session: without a config it starts on claude-fable-5-2 at xhigh', async () => {
    const root = tempDir();
    const fake = fakeOpen();
    await planSession({ root, idea: 'x', open: fake.open });
    assert.equal(fake.calls[0].model, 'claude-fable-5-2');
    assert.equal(fake.calls[0].effort, 'xhigh');
  });

  test('plan session: the idea is trimmed, and an empty idea is an error', async () => {
    const root = tempDir();
    const fake = fakeOpen();
    await planSession({ root, idea: '  x  ', open: fake.open });
    assert.equal(fake.calls[0].prompt, opening(root, 'x'));
    await assert.rejects(planSession({ root, idea: '   ', open: fake.open }), { message: 'an idea is needed' });
    assert.equal(fake.calls.length, 1);
  });

  test('plan session: nothing is written before the harness opens', async () => {
    const root = tempDir();
    let seen: boolean | undefined;
    await planSession({
      root,
      idea: 'x',
      open: async () => {
        seen = existsSync(join(root, '.selfwind'));
        return 0;
      },
    });
    assert.equal(seen, false);
    assert.equal(existsSync(join(root, '.selfwind')), false);
  });

  test('print: prints the opening, starts nothing and makes no directory', async () => {
    const root = tempDir();
    writeTree(root, { 'selfwind.config.json': '{' });
    const printed: string[] = [];
    const code = await planSession({
      root,
      idea: 'x',
      print: true,
      open: async () => {
        throw new Error('must not open');
      },
      out: (t) => printed.push(t),
    });
    assert.equal(code, 0);
    assert.deepEqual(printed, [opening(root, 'x')]);
    assert.equal(existsSync(join(root, '.selfwind')), false);
  });

  test('too long: an opening over 30000 characters is refused and nothing starts', async () => {
    const root = tempDir();
    const idea = 'a'.repeat(31000);
    const fake = fakeOpen();
    await assert.rejects(planSession({ root, idea, open: fake.open }), {
      message: 'the idea is too long for one command line: put it in a file and name the file in the idea',
    });
    assert.equal(fake.calls.length, 0);
    assert.equal(existsSync(join(root, '.selfwind')), false);
    const printed: string[] = [];
    assert.equal(await planSession({ root, idea, print: true, out: (t) => printed.push(t) }), 0);
    assert.equal(printed[0], opening(root, idea));
  });

  test('plan session: a config that does not read is an error', async () => {
    const root = tempDir();
    writeTree(root, { 'selfwind.config.json': '{"x":1,"y":2}' });
    const fake = fakeOpen();
    await assert.rejects(planSession({ root, idea: 'x', open: fake.open }), { message: 'unknown key x; unknown key y' });
    assert.equal(fake.calls.length, 0);
    assert.equal(existsSync(join(root, '.selfwind')), false);
  });

  test('open session: the harness gets the model, the effort and the prompt last, in the given directory', async () => {
    const dir = tempDir();
    const script = harnessScript(dir, 'record.mjs', RECORD);
    const out = join(dir, 'out.json');
    const cwd = tempDir();
    const code = await openSession({
      prompt: 'the prompt',
      cwd,
      model: 'm1',
      effort: 'high',
      bin: ['node', script, out],
      err: () => {},
    });
    assert.equal(code, 0);
    const rec = readRecord(out);
    assert.deepEqual(rec.args, [out, '--model', 'm1', '--effort', 'high', 'the prompt']);
    assert.equal(realpathSync(rec.cwd), realpathSync(cwd));
  });

  test('open session: a prompt with line breaks and quotes arrives unchanged', async () => {
    const dir = tempDir();
    const script = harnessScript(dir, 'record.mjs', RECORD);
    const out = join(dir, 'out.json');
    const prompt = 'line one "two"\nline \'three\' \\ back\nline %PATH% $HOME `x` & | ; end';
    await openSession({ prompt, cwd: dir, model: 'm1', effort: 'high', bin: ['node', script, out], err: () => {} });
    assert.equal(readRecord(out).args.at(-1), prompt);
  });

  test('open session: the harness gets the environment of the caller', async () => {
    const dir = tempDir();
    const script = harnessScript(dir, 'record.mjs', RECORD);
    const out = join(dir, 'out.json');
    process.env.SELFWIND_PLAN_TEST = 'set-by-test';
    try {
      await openSession({ prompt: 'p', cwd: dir, model: 'm1', effort: 'high', bin: ['node', script, out], err: () => {} });
    } finally {
      delete process.env.SELFWIND_PLAN_TEST;
    }
    assert.equal(readRecord(out).env, 'set-by-test');
  });

  test('open session: the exit code of the harness comes back', async () => {
    const dir = tempDir();
    const script = harnessScript(dir, 'exit7.mjs', 'process.exit(7);\n');
    const code = await openSession({ prompt: 'p', cwd: dir, model: 'm', effort: 'high', bin: ['node', script], err: () => {} });
    assert.equal(code, 7);
  });

  test('open session: a harness that is killed gives 1', async () => {
    const dir = tempDir();
    const script = harnessScript(dir, 'kill.mjs', 'process.kill(process.pid, "SIGKILL");\n');
    const code = await openSession({ prompt: 'p', cwd: dir, model: 'm', effort: 'high', bin: ['node', script], err: () => {} });
    assert.equal(code, 1);
  });

  test('open session: the output of the harness reaches the caller', () => {
    const dir = tempDir();
    const harness = harnessScript(dir, 'hello.mjs', "console.log('hello from the harness');\n");
    const caller = harnessScript(
      dir,
      'caller.ts',
      `import { openSession } from ${JSON.stringify(pathToFileURL(join(SELFWIND, 'src', 'adapters', 'claude-code-open.ts')).href)};
await openSession({ prompt: 'p', cwd: ${JSON.stringify(dir)}, model: 'm', effort: 'high', bin: ['node', ${JSON.stringify(harness)}] });
`,
    );
    const r = spawnSync(process.execPath, [caller], { encoding: 'utf8', timeout: 120000 });
    assert.ok(r.stdout.includes('hello from the harness'), r.stdout + r.stderr);
  });

  test('open session: a command that does not exist gives 1 and says cannot start', async () => {
    const dir = tempDir();
    const lines: string[] = [];
    const code = await openSession({
      prompt: 'p',
      cwd: dir,
      model: 'm',
      effort: 'high',
      bin: ['selfwind-no-such-command'],
      err: (l) => lines.push(l),
    });
    assert.equal(code, 1);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].startsWith('cannot start selfwind-no-such-command: '));
  });

  test('open session: a prompt that spawn refuses gives 1 and says cannot start', async () => {
    const dir = tempDir();
    const lines: string[] = [];
    const code = await openSession({
      prompt: 'bad\u0000prompt',
      cwd: dir,
      model: 'm',
      effort: 'high',
      bin: ['node'],
      err: (l) => lines.push(l),
    });
    assert.equal(code, 1);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].startsWith('cannot start node: '));
  });

  test('open session: an empty bin gives 1 and says no command to run', async () => {
    const lines: string[] = [];
    const code = await openSession({ prompt: 'p', cwd: tempDir(), model: 'm', effort: 'high', bin: [], err: (l) => lines.push(l) });
    assert.equal(code, 1);
    assert.deepEqual(lines, ['no command to run']);
  });

  test('the plan command prints the opening with --print before or after the idea', () => {
    const root = tempDir();
    for (const args of [['--print', 'my idea'], ['my idea', '--print']]) {
      const r = spawnSync(process.execPath, [BIN, 'plan', ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.startsWith('# Plan session'));
      assert.ok(r.stdout.includes('my idea'));
    }
  });

  test('the plan command exits 2 with its usage', () => {
    const root = tempDir();
    const cases: string[][] = [
      [],
      ['one', 'two'],
      ['--print'],
      ['--print', '--print', 'x'],
      ['--other', 'x'],
      ['   '],
    ];
    for (const args of cases) {
      const r = spawnSync(process.execPath, [BIN, 'plan', ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
      assert.equal(r.status, 2, JSON.stringify(args));
      assert.ok(r.stderr.includes('usage: selfwind plan "<idea>" [--print]'), r.stderr);
    }
  });

  test('the plan command prints an error and exits 1', () => {
    const root = tempDir();
    writeTree(root, { 'selfwind.config.json': '{' });
    const r = spawnSync(process.execPath, [BIN, 'plan', 'my idea'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('config is not valid JSON'), r.stderr);
    assert.equal(existsSync(join(root, '.selfwind', 'drafts')), false);
  });

  test('selfwind with no arguments lists the summary of plan', () => {
    const r = spawnSync(process.execPath, [BIN], { encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('plan "<idea>" [--print]: open a plan session for an idea'), r.stderr);
  });

  test('readme: the plan and add commands and the plan skill are named', () => {
    const lines = readFileSync(join(SELFWIND, 'docs', 'commands.md'), 'utf8').split('\n');
    const q = lines.findIndex((l) => l.startsWith('- `selfwind queue`'));
    assert.ok(q >= 0);
    assert.ok(lines[q + 1].startsWith('- `selfwind plan "<idea>" [--print]`'));
    assert.ok(lines[q + 2].startsWith('- `selfwind add <plan file>`'));
    const roles = lines.find((l) => l.includes('The three role skills'));
    assert.ok(roles !== undefined);
    assert.ok(roles.endsWith('The plan skill (`plan`) is what a plan session with a human follows.'));
});

test('planner pair: the plan session starts on the first pair of the planner list, also when the config names a plan pair', async () => {
  const root = tempDir();
  writeTree(root, { 'selfwind.config.json': '{"plan":["m1","high"],"models":{"planner":[["m2","max"],["m3","low"]]}}' });
  const fake = fakeOpen();
  await planSession({ root, idea: 'x', open: fake.open });
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].model, 'm2');
  assert.equal(fake.calls[0].effort, 'max');
});

test('intake pair: the plan session starts on the first pair of models.intake, also when the config names a planner list and a plan pair', async () => {
  const root = tempDir();
  writeTree(root, { 'selfwind.config.json': '{"plan":["m1","high"],"models":{"planner":[["m2","max"],["m3","low"]],"intake":[["m4","xhigh"],["m5","low"]]}}' });
  const fake = fakeOpen();
  await planSession({ root, idea: 'x', open: fake.open });
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].model, 'm4');
  assert.equal(fake.calls[0].effort, 'xhigh');
});

test('intake entry: selfwind plan --print prints the plan skill and then a brief that ends with the start command', () => {
  const root = tempDir();
  const r = spawnSync(process.execPath, [BIN, 'plan', '--print', 'my idea'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const skill = bodyOf(readFileSync(join(SELFWIND, 'skills', 'plan', 'SKILL.md'), 'utf8'));
  const head = ['# Session brief', '', '## Idea', '', 'my idea', '', '## Direction shape', '', ...DIRECTION_SHAPE, '', '## This repo', '', '- Root: '].join('\n');
  const marker = `${skill}\n\n${principlesIndex()}\n\n${head}`;
  assert.ok(r.stdout.startsWith(marker), r.stdout);
  const tail = r.stdout.slice(marker.length).split('\n');
  assert.equal(tail.length, 5, r.stdout);
  assert.equal(realpathSync(tail[0]), realpathSync(root));
  assert.equal(tail[1], '- Direction file: .selfwind/direction.json');
  assert.equal(tail[2], `- Show command: node ${BIN} plan --show .selfwind/direction.json`);
  const m = /^- Start command: node (.+) start "<goal>"$/.exec(tail[3]);
  assert.ok(m !== null, tail[3]);
  assert.equal(realpathSync(m[1]), realpathSync(BIN));
  assert.equal(tail[4], '');
  assert.equal(existsSync(join(root, '.selfwind')), false);
});

test('session order: the length of the idea is checked before the config is read', async () => {
  const root = tempDir();
  writeTree(root, { 'selfwind.config.json': '{' });
  const fake = fakeOpen();
  await assert.rejects(planSession({ root, idea: 'a'.repeat(31000), open: fake.open }), {
    message: 'the idea is too long for one command line: put it in a file and name the file in the idea',
  });
  assert.equal(fake.calls.length, 0);
  assert.equal(existsSync(join(root, '.selfwind')), false);
});

const SHOW_USAGE = 'usage: selfwind plan "<idea>" [--print] | selfwind plan --show <file>';

test('show entry: a valid direction file prints its plain text and exits 0', () => {
  const root = tempDir();
  const fixture = join(SELFWIND, 'test', 'fixtures', 'direction.json');
  const r = spawnSync(process.execPath, [BIN, 'plan', '--show', fixture], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${directionText(JSON.parse(readFileSync(fixture, 'utf8')))}\n`);
});

test('show entry: a file that fails the check exits 1 with the reason on stderr and nothing on stdout', () => {
  const root = tempDir();
  writeTree(root, { 'direction.md': '# Direction\n\nSome text.\n' });
  const r = spawnSync(process.execPath, [BIN, 'plan', '--show', join(root, 'direction.md')], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 1);
  assert.equal(
    r.stderr,
    'the direction does not pass the check: the json does not parse\nFix only what failed in the direction file, keep the rest as it is, and run the show command again.\n',
  );
  assert.equal(r.stdout, '');
});

test('show entry: a path that does not exist exits 1 with stderr and nothing on stdout', () => {
  const root = tempDir();
  const r = spawnSync(process.execPath, [BIN, 'plan', '--show', join(root, 'none.json')], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.length > 0);
  assert.equal(r.stdout, '');
});

test('show entry: a file that cannot be read writes only its own message, without the fix line', () => {
  const root = tempDir();
  const r = spawnSync(process.execPath, [BIN, 'plan', '--show', join(root, 'none.json')], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.ok(r.stderr.length > 0);
  assert.ok(r.stderr.endsWith('\n'));
  assert.equal(r.stderr.slice(0, -1).includes('\n'), false, r.stderr);
  assert.ok(!r.stderr.includes('Fix only what failed'), r.stderr);
});

test('show entry: --show with the wrong arguments exits 2 with the usage on stderr', () => {
  const root = tempDir();
  const fixture = join(SELFWIND, 'test', 'fixtures', 'direction.json');
  const cases: string[][] = [
    ['--show', fixture, 'my idea'],
    ['--show', fixture, '--print'],
    ['--show', fixture, '--show', fixture],
    ['--show'],
  ];
  for (const args of cases) {
    const r = spawnSync(process.execPath, [BIN, 'plan', ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.ok(r.stderr.includes(SHOW_USAGE), r.stderr);
    assert.equal(r.stdout, '');
  }
});

test('show brief: the terminal brief holds the direction shape, the direction file and the show command, and ends with the start command', () => {
  const root = tempDir();
  const text = opening(root, 'my idea');
  const lines = text.split('\n');
  const at = lines.indexOf('## Direction shape');
  assert.ok(at >= 0, 'the brief names the direction shape');
  assert.deepEqual(lines.slice(at + 2, at + 2 + DIRECTION_SHAPE.length), [...DIRECTION_SHAPE]);
  const file = lines.indexOf('- Direction file: .selfwind/direction.json');
  assert.ok(file > at + 2 + DIRECTION_SHAPE.length, 'the direction file line follows the shape');
  const show = /^- Show command: node (.+) plan --show \.selfwind\/direction\.json$/.exec(lines[file + 1]);
  assert.ok(show !== null, lines[file + 1]);
  assert.equal(realpathSync(show[1]), realpathSync(BIN));
  const nonEmpty = lines.filter((l) => l !== '');
  assert.ok(/^- Start command: node .+ start "<goal>"$/.test(nonEmpty[nonEmpty.length - 1]), nonEmpty[nonEmpty.length - 1]);
});
