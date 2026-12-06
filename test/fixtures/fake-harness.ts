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
const FIVE = { utilization: 0.16, resetsAt: 4102444800, status: 'allowed' };
const SEVEN = { utilization: 0.18, resetsAt: 4102531200, status: 'allowed' };
const INIT = { type: 'system', subtype: 'init' };
const SAID = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'fake done' }] } };
const QUOTE = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: LIMIT_TEXT }] } };
const limitEvent = (windows: unknown): unknown => ({
  type: 'rate_limit_event',
  rate_limit_info: { status: 'allowed', resetsAt: 4102444800, rateLimitType: 'five_hour', unifiedWindows: windows },
});

async function main(): Promise<void> {
  const out = value('--out');
  const mode = value('--mode');

  let stdin = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) stdin += chunk;

  let child: number | null = null;
  if (mode === 'hang' || mode === 'result-hang') {
    const ms = mode === 'hang' ? 8000 : 30000;
    const kid = spawn(process.execPath, ['-e', `setTimeout(() => {}, ${ms})`], { stdio: 'ignore', windowsHide: true });
    child = kid.pid ?? null;
  }
  writeFileSync(out, JSON.stringify({ argv: args, env: process.env, stdin, pid: process.pid, child, cwd: process.cwd() }));

  const reply = (obj: unknown, code: number): void => {
    process.stdout.write(JSON.stringify(obj));
    process.exitCode = code;
  };
  const base = { type: 'result', num_turns: 1, duration_ms: 5, duration_api_ms: 3, total_cost_usd: 0.01, permission_denials: [] };
  const done = { ...base, subtype: 'success', is_error: false, api_error_status: null, result: 'fake done', usage: USAGE };
  const lines = (events: unknown[], code: number): void => {
    process.stdout.write(events.map((e) => `${JSON.stringify(e)}\n`).join(''));
    process.exitCode = code;
  };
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
    case 'limit-model':
      reply({ ...base, subtype: 'error', is_error: true, api_error_status: 429, result: "You've hit your Opus limit · resets 3:45pm", usage: {} }, 1);
      break;
    case 'limit-event-model':
      lines([
        { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 4102444800, rateLimitType: 'seven_day_opus' } },
        { ...base, subtype: 'error', is_error: true, api_error_status: 429, result: LIMIT_TEXT, usage: {} },
      ], 1);
      break;
    case 'limit-plain-model':
      process.stdout.write("You've hit your Fable limit");
      process.exitCode = 1;
      break;
    case 'stream':
      lines([INIT, SAID, limitEvent({ five_hour: FIVE, seven_day: SEVEN }), done], 0);
      break;
    case 'stream-half':
      lines([INIT, SAID, limitEvent({ five_hour: FIVE, seven_day: { utilization: 'much', resetsAt: 4102531200 } }), done], 0);
      break;
    case 'stream-broken':
      lines([INIT, SAID, limitEvent({ five_hour: { utilization: -1, resetsAt: 4102444800 }, seven_day: null }), done], 0);
      break;
    case 'stream-quote':
      lines([INIT, QUOTE], 1);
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
    case 'result-hang':
      lines([INIT, done], 0);
      setTimeout(() => {}, 30000);
      break;
    case 'result-exit':
      lines([INIT, done], 1);
      break;
    case 'result-split': {
      const doneLine = JSON.stringify(done);
      const half = Math.floor(doneLine.length / 2);
      process.stdout.write(`${JSON.stringify(INIT)}\n${doneLine.slice(0, half)}`);
      setTimeout(() => { process.stdout.write(`${doneLine.slice(half)}\n`); }, 200);
      setTimeout(() => {}, 30000);
      break;
    }
    case 'stream-hang': {
      const usage = (i: number, o: number, r: number, c: number): unknown => ({
        input_tokens: i, output_tokens: o, cache_read_input_tokens: r, cache_creation_input_tokens: c,
      });
      const asst = (message: Record<string, unknown>): string => JSON.stringify({ type: 'assistant', message });
      const filler = 'x'.repeat(2500);
      const streamLines = [
        JSON.stringify(INIT),
        asst({ id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'one' }], usage: usage(100, 1, 1000, 10) }),
        asst({ id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'two' }], usage: usage(100, 20, 1000, 10) }),
        JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: filler }], usage: usage(5000, 5000, 5000, 5000) } }),
        asst({ id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'three' }], usage: usage(200, 30, 2000, 0) }),
      ];
      process.stdout.write(`${streamLines.join('\n')}\n`);
      process.stdout.write('{"type":"assistant","message":{"id":"m3","usage":{"input_tokens":7000');
      setTimeout(() => {}, 20000);
      break;
    }
    case 'tools': {
      const call = (id: string, name: string, input: unknown): string => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
      const closed = (id: string): string => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
      process.stdout.write(`${JSON.stringify(INIT)}\n${call('u1', 'Bash', { command: 'npm test' })}\n`);
      setTimeout(() => {
        process.stdout.write(`${closed('u1')}\n${call('u2', 'Read', { file_path: 'src/a.ts' })}\n`);
        setTimeout(() => {
          process.stdout.write(`${closed('u2')}\n${JSON.stringify(done)}\n`);
          process.exitCode = 0;
        }, 100);
      }, 1000);
      break;
    }
    case 'tool-hang':
      process.stdout.write(`${JSON.stringify(INIT)}\n${JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'u1', name: 'Bash', input: { command: 'sleep 60' } }] } })}\n`);
      setTimeout(() => {}, 30000);
      break;
    default:
      process.stderr.write(`fake-harness: unknown mode ${mode}`);
      process.exitCode = 2;
  }
}

main();
