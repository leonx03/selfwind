import { readFileSync } from 'node:fs';
import { GATES, readConfig } from '../config.ts';
import { heal, release } from '../heal.ts';
import { append, ledgerFile, read, released } from '../ledger.ts';
import { requeue } from '../requeue.ts';
import { ship } from '../ship.ts';
import { dropWork } from '../tree.ts';

export const summary = 'ship <plan> [--approve <gate>]: merge a done plan, check main, release';

const USAGE = 'usage: selfwind ship <plan> [--approve <gate>]';

function short(hash: string): string {
  return hash.slice(0, 7);
}

function planIdOf(planFile: string): string {
  return planFile.slice(planFile.lastIndexOf('/') + 1, -3);
}

// Ship, then check main, then release. Returns the exit code.
export async function shipPlan(opts: { root: string; planFile: string; approved?: string[]; out: (line: string) => void }): Promise<number> {
  const code = await shipSteps(opts);
  if (code === 0) dropWork(opts.root, planIdOf(opts.planFile));
  return code;
}

async function shipSteps(opts: { root: string; planFile: string; approved?: string[]; out: (line: string) => void }): Promise<number> {
  const { root, planFile, out } = opts;
  const approved = opts.approved ?? [];
  const id = planIdOf(planFile);

  const s = await ship({ root, planFile, approved, log: out });
  if (s.state === 'shipped') {
    out(`shipped ${id} ${short(s.commit)} on ${s.main}${s.pushed ? ', pushed' : ''}${s.already ? ' (already)' : ''}`);
    if (s.already && released(read(ledgerFile(root)), id)) return 0;
  } else if (s.state === 'not-ready') {
    out(`not ready ${id}: ${s.detail}`);
    return 1;
  } else if (s.state === 'red') {
    out(`red ${id}: the suite fails on selfwind/${id}`);
    out(s.output.trimEnd());
    return 1;
  } else if (s.state === 'parked') {
    out(`parked ${id}: ${s.question}`);
    out(`recommendation: ${s.recommendation}`);
    return 1;
  } else {
    out(`failed ${id} ${s.step}: ${s.detail.trimEnd()}`);
    return 1;
  }

  const passed = s.state === 'shipped' && s.tested !== undefined ? { commit: s.commit, tree: s.tested } : undefined;
  const h = await heal({ root, log: out, passed });
  if (h.state === 'green') {
    out(`green ${h.main}`);
  } else if (h.state === 'reverted') {
    out(`reverted ${h.plan} ${short(h.merge)} on ${h.main}${h.pushed ? ', pushed' : ''}`);
    const rq = requeue(root, { plan: h.plan, merge: h.merge, log: h.log, tests: h.tests, now: Date.now() });
    if (rq.state === 'requeued') {
      const names = h.tests.length > 0 ? h.tests.join('; ') : 'no test named';
      out(`requeued ${h.plan}: failing ${names}; output in ${h.log}`);
    } else {
      out(`requeued ${h.plan}: reverted twice, a question waits`);
    }
    return 1;
  } else if (h.state === 'red') {
    out(`red ${h.main}: ${h.detail}`);
    return 1;
  }

  const rel = await release({ root, approved, log: out });
  if (rel.state === 'none') {
    out('no release');
  } else if (rel.state === 'released') {
    out('released');
  } else if (rel.state === 'parked') {
    out(`parked ${id}: ${rel.question}`);
    out(`recommendation: ${rel.recommendation}`);
    return 1;
  } else {
    out(`rolled back after ${rel.step}: rollback ${rel.rollback}${rel.merge === null ? '' : `, reverted ${short(rel.merge)}`}`);
    return 1;
  }
  append(ledgerFile(root), { kind: 'released', at: Date.now(), plan: id });
  return 0;
}

export async function main(args: string[]): Promise<number> {
  const usage = (): number => {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  };
  const first = args[0];
  if (first === undefined || first.startsWith('--')) return usage();

  const approved: string[] = [];
  for (let i = 1; i < args.length; i++) {
    const gate = args[i + 1];
    if (args[i] === '--approve' && gate !== undefined && GATES.includes(gate)) {
      approved.push(gate);
      i++;
    } else {
      return usage();
    }
  }

  const planFile = first.replace(/\\/g, '/');
  try {
    readFileSync(planFile, 'utf8');
  } catch {
    process.stderr.write(`cannot read ${planFile}\n`);
    return 2;
  }

  const root = process.cwd();
  try {
    const { config } = readConfig(root);
    for (const gate of approved) {
      if (config?.gates.includes(gate)) {
        append(ledgerFile(root), { kind: 'touch', at: Date.now(), plan: planIdOf(planFile), what: `approve ${gate}` });
      }
    }
    return await shipPlan({ root, planFile, approved, out: (line) => { process.stdout.write(`${line}\n`); } });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}
