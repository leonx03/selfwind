import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openSession } from '../src/adapters/claude-code-open.ts';
import { bodyOf, main, nextNumber, opening, planSession } from '../src/cmd/plan.ts';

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

  test('next number: one more than the highest of plans and drafts', () => {
    const a = tempDir();
    writeTree(a, { 'plans/0003-a.md': '', '.selfwind/drafts/0005-b.md': '' });
    assert.equal(nextNumber(a), '0006');
    const b = tempDir();
    writeTree(b, {
      'plans/0007-a.md': '',
      '.selfwind/drafts/0002-b.md': '',
      'plans/notes.md': '',
      'plans/12345-z.md': '',
    });
    assert.equal(nextNumber(b), '0008');
  });

  test('next number: 0001 when neither directory exists', () => {
    assert.equal(nextNumber(tempDir()), '0001');
  });

  test('opening: the skill comes first, without its front matter', () => {
    const root = tempDir();
    const text = opening(root, 'an idea');
    assert.ok(text.startsWith('# Plan session'));
    assert.ok(text.includes('## 6. Hand in'));
    assert.ok(!text.includes('name: plan'));
  });

  test('opening: the brief holds the idea, the root, the number and the commands', () => {
    const root = tempDir();
    writeTree(root, { 'plans/0003-a.md': '' });
    const idea = 'Add a thing';
    const text = opening(root, idea);
    const form = join(SELFWIND, 'skills', 'lead', 'SKILL.md');
    const bin = join(SELFWIND, 'bin', 'selfwind.ts');
    const brief = [
      '# Session brief',
      '',
      '## Idea',
      '',
      idea,
      '',
      '## This repo',
      '',
      `- Root: ${root}`,
      '- Next plan number: 0004',
      '- Draft file: .selfwind/drafts/0004-<short name>.md',
      '- Short name: lower-case letters, digits and hyphens, starting with a letter or a digit',
      `- Plan form file: ${form}`,
      `- Check command: node ${bin} check <draft file>`,
      `- Add command: node ${bin} add <draft file>`,
      '',
    ].join('\n');
    assert.ok(text.endsWith(`\n\n${brief}`));
    assert.equal(text, opening(root, idea));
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

  test('plan session: the drafts directory is there when the harness opens', async () => {
    const root = tempDir();
    let seen = false;
    await planSession({
      root,
      idea: 'x',
      open: async () => {
        seen = existsSync(join(root, '.selfwind', 'drafts'));
        return 0;
      },
    });
    assert.equal(seen, true);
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
