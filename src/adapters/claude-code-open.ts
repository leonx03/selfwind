import { spawn } from 'node:child_process';

// Opens a session of the harness in the terminal of the caller and resolves with its exit code. Never rejects.
export function openSession(opts: { prompt: string; cwd: string; model: string; effort: string; bin?: string[]; err?: (line: string) => void }): Promise<number> {
  const report = opts.err ?? ((line: string) => { process.stderr.write(`${line}\n`); });
  const [cmd, ...pre] = opts.bin ?? ['claude'];
  if (!cmd) {
    report('no command to run');
    return Promise.resolve(1);
  }
  const args = [...pre, '--model', opts.model, '--effort', opts.effort, opts.prompt];
  return new Promise<number>((resolve) => {
    let done = false;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      resolve(code);
    };
    try {
      const child = spawn(cmd, args, { cwd: opts.cwd, stdio: 'inherit', shell: false });
      child.on('error', (e: Error) => {
        report(`cannot start ${cmd}: ${e.message}`);
        finish(1);
      });
      child.on('close', (code: number | null) => finish(code ?? 1));
    } catch (e) {
      report(`cannot start ${cmd}: ${(e as Error).message}`);
      finish(1);
    }
  });
}
