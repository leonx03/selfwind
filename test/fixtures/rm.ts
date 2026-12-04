import { rmSync } from 'node:fs';

const RETRY = ['EPERM', 'EBUSY', 'ENOTEMPTY'];

// Removes a directory tree. On Windows a process that was just killed can hold its working directory for a moment.
export function removeDir(dir: string, waitMs: number = 30000): void {
  const started = Date.now();
  for (;;) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch (e) {
      const raw = (e as { code?: unknown }).code;
      const code = typeof raw === 'string' ? raw : '';
      if (!RETRY.includes(code) || Date.now() - started >= waitMs) throw e;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}
