/** A minimal client for ClamAV's INSTREAM command. */
import { createConnection } from 'node:net';

const CHUNK = 64 * 1024;
const TIMEOUT_MS = 30_000;

export type ScanResult = { clean: true } | { clean: false; signature: string };

/** Rejects when no verdict was reached, which callers must treat as "not scanned". */
export function scanWithClamd(
  host: string,
  port: number,
  body: Buffer,
  timeoutMs = TIMEOUT_MS,
): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let reply = '';
    const fail = (reason: string) => {
      socket.destroy();
      reject(new Error(reason));
    };
    socket.setTimeout(timeoutMs, () => fail('The scanner did not answer in time'));
    socket.on('error', () => fail('The scanner could not be reached'));
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      for (let at = 0; at < body.length; at += CHUNK) {
        const part = body.subarray(at, at + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on('data', (data) => (reply += data.toString('utf8')));
    socket.on('end', () => {
      const text = reply.replaceAll('\0', '').trim();
      const found = /^stream: (.+) FOUND$/.exec(text);
      if (found) resolve({ clean: false, signature: found[1]! });
      else if (text === 'stream: OK') resolve({ clean: true });
      else reject(new Error('The scanner returned no verdict'));
    });
  });
}
