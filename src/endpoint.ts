import { createHash } from 'node:crypto';
import net from 'node:net';

// The name of an endpoint of this user: a named pipe on Windows, an abstract socket elsewhere.
export function endpointName(home: string, name: string, platform: string = process.platform): string {
  const id = createHash('sha256').update(home).digest('hex').slice(0, 12);
  const base = `selfwind-${name}-${id}`;
  return platform === 'win32' ? `\\\\.\\pipe\\${base}` : `\0${base}`;
}

export interface Held { close(): Promise<void> }

// Takes the endpoint. Resolves with a handle, or with null when another holder has it.
export function claim(path: string, opts: { info: () => string; onKnock?: () => void }): Promise<Held | null> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<net.Socket>();
    const server = net.createServer((socket: net.Socket) => {
      socket.on('error', () => {});
      socket.end(`${opts.info()}\n`);
      opts.onKnock?.();
    });
    // Tracks every open connection, so that close() can destroy the ones that are still open.
    server.on('connection', (socket: net.Socket) => {
      sockets.add(socket);
      socket.on('close', () => { sockets.delete(socket); });
    });
    server.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'EADDRINUSE') { resolve(null); return; }
      reject(e);
    });
    server.listen(path, () => {
      let closed: Promise<void> | null = null;
      const held: Held = {
        close(): Promise<void> {
          if (!closed) {
            closed = new Promise<void>((finish) => {
              for (const s of [...sockets]) s.destroy();
              server.close(() => finish());
            });
          }
          return closed;
        },
      };
      resolve(held);
    });
  });
}

// Asks the holder for its line. null: nobody holds the endpoint. An empty text: somebody holds it and gave no line in time.
export function knock(path: string, timeoutMs: number = 1000): Promise<string | null> {
  return new Promise((resolve) => {
    let buf = '';
    let settled = false;
    const socket = net.connect(path);
    const done = (result: string | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buf += chunk;
      const i = buf.indexOf('\n');
      if (i >= 0) done(buf.slice(0, i));
    });
    socket.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') { done(null); return; }
      done('');
    });
    socket.on('close', () => done(''));
    const timer = setTimeout(() => done(''), timeoutMs);
  });
}
