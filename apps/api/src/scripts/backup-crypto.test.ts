import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decrypted, digest, encryptor } from './backup-crypto.js';

const key = randomBytes(32).toString('hex');
const plain = Buffer.from('fictional backup content '.repeat(10_000));
let folder: string;
let path: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carenest-backup-'));
  path = join(folder, 'backup.enc');
  await pipeline(Readable.from([plain]), encryptor(key), createWriteStream(path));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

describe('backup encryption', () => {
  it('stores nothing readable and restores every byte', async () => {
    const stored = await readFile(path);
    expect(stored.includes(Buffer.from('fictional'))).toBe(false);
    expect(await digest(await decrypted(path, key))).toBe(await digest(Readable.from([plain])));
  });

  it('refuses a wrong key', async () => {
    const other = randomBytes(32).toString('hex');
    await expect(digest(await decrypted(path, other))).rejects.toThrow();
  });

  it('refuses a changed or shortened file', async () => {
    const stored = await readFile(path);
    const changed = join(folder, 'changed.enc');
    stored[100]! ^= 1;
    await writeFile(changed, stored);
    await expect(digest(await decrypted(changed, key))).rejects.toThrow();
    await writeFile(changed, stored.subarray(0, stored.length - 50));
    await expect(digest(await decrypted(changed, key))).rejects.toThrow();
  });

  it('refuses a file that is not a backup, and a malformed key', async () => {
    const other = join(folder, 'plain.txt');
    await writeFile(other, 'x'.repeat(100));
    await expect(decrypted(other, key)).rejects.toThrow('Not an encrypted backup');
    await expect(decrypted(path, 'short')).rejects.toThrow('64 hexadecimal');
  });
});
