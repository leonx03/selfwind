import { test } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startSession } from '../src/adapters/claude-code.ts';
import { removeDir } from './fixtures/rm.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-harness.ts', import.meta.url));
const ADAPTER = fileURLToPath(new URL('../src/adapters/claude-code.ts', import.meta.url));
const PROMPT = 'PROMPT-TEXT-ONLY-ON-STDIN';

type Mode = 'result-hang' | 'result-exit' | 'result-split';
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

function recorded(dir: string): Recorded {
  return JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as Recorded;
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

test('session grace: a harness that prints its result line and keeps running is finished with that result after the grace time, and its process tree is stopped', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'result-hang', 'reviewer', { deadlineMs: 10000, graceMs: 300 }));
    assert.equal(r.ok, true);
    assert.equal(r.text, 'fake done');
    assert.equal(r.timedOut, false);
    assert.ok(r.wallMs < 8000, `wallMs was ${r.wallMs}`);
    const rec = recorded(dir);
    assert.equal(await gone(rec.pid), true);
    assert.notEqual(rec.child, null);
    assert.equal(await gone(rec.child as number), true);
  });
});

test('session grace close: a harness that ends after its result line is finished by its own exit code before the grace time', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'result-exit', 'reviewer', { graceMs: 5000 }));
    assert.equal(r.ok, false);
    assert.equal(r.timedOut, false);
    assert.ok(r.wallMs < 5000, `wallMs was ${r.wallMs}`);
  });
});

test('session grace default: without a grace time given, a harness that keeps running after its result line is stopped after 15 seconds', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'result-hang', 'reviewer', { deadlineMs: 40000 }));
    assert.equal(r.ok, true);
    assert.equal(r.timedOut, false);
    assert.ok(r.wallMs >= 14500 && r.wallMs < 18000, `wallMs was ${r.wallMs}`);
  });
});

test('session grace split: a result line that arrives in two parts still finishes the session after the grace time', async () => {
  await inDir(async (dir) => {
    const r = await startSession(opts(dir, 'result-split', 'reviewer', { deadlineMs: 10000, graceMs: 300 }));
    assert.equal(r.ok, true);
    assert.equal(r.text, 'fake done');
    assert.equal(r.timedOut, false);
    assert.ok(r.wallMs < 8000, `wallMs was ${r.wallMs}`);
  });
});

test('session grace cleared: a process whose session ended by its close exits before the grace time ends', async () => {
  await inDir(async (dir) => {
    const script = join(dir, 'run.mjs');
    const out = join(dir, 'out.json');
    writeFileSync(script, [
      `import { startSession } from ${JSON.stringify(pathToFileURL(ADAPTER).href)};`,
      `const r = await startSession({ bin: [process.execPath, ${JSON.stringify(FAKE)}, '--out', ${JSON.stringify(out)}, '--mode', 'result-exit'], prompt: ${JSON.stringify(PROMPT)}, cwd: ${JSON.stringify(dir)}, model: 'haiku', effort: 'low', role: 'reviewer', seat: { name: 'seat-a', dir: null }, deadlineMs: 60000, graceMs: 20000, streamDir: ${JSON.stringify(join(dir, 'streams'))} });`,
      'console.log(r.ok);',
    ].join('\n'));
    const started = Date.now();
    const run = cp.spawnSync(process.execPath, [script], { timeout: 60000, encoding: 'utf8' });
    const elapsed = Date.now() - started;
    assert.equal(run.status, 0, `status was ${run.status}: ${run.stderr}`);
    assert.equal(run.stdout.trim(), 'false');
    assert.ok(elapsed < 10000, `process lived ${elapsed} ms`);
  });
});
