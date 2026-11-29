// Plays the Claude Code harness for tests. It is never the real claude.
// It records what it was given in the file named by --out, then does what --mode says.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const value = (name: string): string => {
  const i = args.indexOf(name);
  return i === -1 ? '' : (args[i + 1] ?? '');
};

const LIMIT_TEXT = "You've hit your session limit · resets 3:45pm";
const LIMIT_NO_RESET = "You've hit your session limit";
const USAGE = { input_tokens: 11, output_tokens: 22, cache_read_input_tokens: 33, cache_creation_input_tokens: 44 };

async function main(): Promise<void> {
  const out = value('--out');
  const mode = value('--mode');

  let stdin = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) stdin += chunk;

  let child: number | null = null;
  if (mode === 'hang') {
    const kid = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'ignore', windowsHide: true });
    child = kid.pid ?? null;
  }
  writeFileSync(out, JSON.stringify({ argv: args, env: process.env, stdin, pid: process.pid, child }));

  const reply = (obj: unknown, code: number): void => {
    process.stdout.write(JSON.stringify(obj));
    process.exitCode = code;
  };
  const base = { type: 'result', num_turns: 1, duration_ms: 5, total_cost_usd: 0.01, permission_denials: [] };
  switch (mode) {
    case 'ok':
      reply({ ...base, subtype: 'success', is_error: false, api_error_status: null, result: 'fake done', usage: USAGE }, 0);
      break;
    case 'error':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: null, result: 'fake failure', usage: {} }, 1);
      break;
    case 'limit':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: 429, result: LIMIT_TEXT, usage: {} }, 1);
      break;
    case 'limit-text':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: null, result: LIMIT_TEXT, usage: {} }, 1);
      break;
    case 'limit-no-reset':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: 429, result: LIMIT_NO_RESET, usage: {} }, 1);
      break;
    case 'limit-plain':
      process.stdout.write(LIMIT_TEXT);
      process.exitCode = 1;
      break;
    case 'garbage':
      process.stdout.write('this is not json');
      process.exitCode = 1;
      break;
    case 'hang':
      setTimeout(() => {}, 8000);
      break;
    default:
      process.stderr.write(`fake-harness: unknown mode ${mode}`);
      process.exitCode = 2;
  }
}

main();
