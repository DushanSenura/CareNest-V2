import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { scanWithClamd } from './scanner.js';

let server: Server | undefined;
afterEach(() => server?.close());

/** Stands in for clamd: collects the stream up to its empty chunk, then answers. */
async function fake(answer: (body: Buffer) => string): Promise<number> {
  server = createServer((socket) => {
    let received = Buffer.alloc(0);
    socket.on('data', (data) => {
      received = Buffer.concat([received, data]);
      if (received.length < 14 || !received.subarray(-4).equals(Buffer.alloc(4))) return;
      const parts: Buffer[] = [];
      let at = 'zINSTREAM\0'.length;
      for (;;) {
        const size = received.readUInt32BE(at);
        if (!size) break;
        parts.push(received.subarray(at + 4, at + 4 + size));
        at += 4 + size;
      }
      socket.end(answer(Buffer.concat(parts)));
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return (server.address() as { port: number }).port;
}

describe('scanWithClamd', () => {
  it('sends the whole file and reads a clean verdict', async () => {
    const body = Buffer.alloc(200_000, 7);
    const port = await fake((seen) => (seen.equals(body) ? 'stream: OK\0' : 'stream: ERROR\0'));
    await expect(scanWithClamd('127.0.0.1', port, body)).resolves.toEqual({ clean: true });
  });

  it('reports what was found', async () => {
    const port = await fake(() => 'stream: Test-Signature FOUND\0');
    await expect(scanWithClamd('127.0.0.1', port, Buffer.from('x'))).resolves.toEqual({
      clean: false,
      signature: 'Test-Signature',
    });
  });

  it('gives no verdict when the scanner fails or is absent', async () => {
    const port = await fake(() => 'INSTREAM size limit exceeded. ERROR\0');
    await expect(scanWithClamd('127.0.0.1', port, Buffer.from('x'))).rejects.toThrow('verdict');
    await expect(scanWithClamd('127.0.0.1', 1, Buffer.from('x'))).rejects.toThrow('reached');
  });
});
