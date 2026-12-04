import { openSession } from '../adapters/claude-code-open.ts';
import { canvasBehind, canvasTitle, publishPrompt, recordPublish } from '../canvas.ts';
import type { Behind } from '../canvas.ts';
import { modelsOf, readConfig } from '../config.ts';
import { agentMark } from './act.ts';

export const summary = 'canvas [publish]: show how far the design canvas is behind design/, or publish it yourself in a Claude Code session on your own login';

export type Open = (opts: { prompt: string; cwd: string; model: string; effort: string }) => Promise<number>;

const USAGE = 'usage: selfwind canvas [publish]';
const AGENT = 'selfwind canvas publish is started by a human, never by an agent or by Selfwind itself';

// Opens a Claude Code session that publishes the changed artboards, and records the head commit when it ends with 0.
export async function publishSession(opts: { root: string; open?: Open; log?: (line: string) => void }): Promise<number> {
  const log = opts.log ?? ((line: string) => { process.stdout.write(`${line}\n`); });
  const b = await canvasBehind(opts.root, 'HEAD');
  if (b === null) {
    log('nothing to publish: the design canvas is current');
    return 0;
  }
  const { config, errors } = readConfig(opts.root);
  if (config === null) throw new Error(errors.join('; '));
  const [model, effort] = modelsOf(config, 'intake')[0];
  const code = await (opts.open ?? openSession)({ prompt: publishPrompt(b), cwd: opts.root, model, effort });
  if (code === 0) {
    recordPublish(opts.root, b.head);
    log(`recorded the canvas publish at ${b.head.slice(0, 7)}`);
    return 0;
  }
  log(`the session ended with code ${code}; nothing is recorded`);
  return code;
}

function show(b: Behind | null): number {
  if (b === null) {
    process.stdout.write('the design canvas is current, or DESIGN.md names no canvas\n');
    return 0;
  }
  process.stdout.write(`${canvasTitle(b)}\n`);
  process.stdout.write(`canvas: ${b.link}\n`);
  process.stdout.write(`changed: ${b.artboards.join(', ')}\n`);
  process.stdout.write('publish it yourself: selfwind canvas publish\n');
  return 0;
}

export async function main(args: string[]): Promise<number> {
  if (args.length === 0) return show(await canvasBehind(process.cwd(), 'HEAD'));
  if (args.length !== 1 || args[0] !== 'publish') {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  if (agentMark(process.env) !== null) {
    process.stderr.write(`${AGENT}\n`);
    return 1;
  }
  try {
    return await publishSession({ root: process.cwd() });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
