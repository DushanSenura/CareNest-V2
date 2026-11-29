/**
 * Encryption of backup files with AES-256-GCM, as a stream so that nothing unencrypted is written
 * to disk. Layout: "CNB1", a 12-byte IV, the ciphertext, the 16-byte authentication tag.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { PassThrough, Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAGIC = Buffer.from('CNB1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER = MAGIC.length + IV_BYTES;

const keyOf = (hex: string) => {
  if (!/^[0-9a-f]{64}$/i.test(hex)) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be 64 hexadecimal characters');
  }
  return Buffer.from(hex, 'hex');
};

/** A stream that turns plain bytes into the encrypted file format. */
export function encryptor(hexKey: string): Transform {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keyOf(hexKey), iv);
  let started = false;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (!started) this.push(Buffer.concat([MAGIC, iv]));
      started = true;
      done(null, cipher.update(chunk));
    },
    flush(done) {
      if (!started) this.push(Buffer.concat([MAGIC, iv]));
      this.push(cipher.final());
      done(null, cipher.getAuthTag());
    },
  });
}

/**
 * The plain bytes of an encrypted file. The stream fails at its end if the file was changed or the
 * key is wrong, so a reader must treat the result as unusable until it has finished.
 */
export async function decrypted(path: string, hexKey: string): Promise<Readable> {
  const key = keyOf(hexKey);
  const { size } = await stat(path);
  if (size < HEADER + TAG_BYTES) throw new Error('Not an encrypted backup');
  const header = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(TAG_BYTES);
  const file = await open(path, 'r');
  try {
    await file.read(header, 0, HEADER, 0);
    await file.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await file.close();
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Not an encrypted backup');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(MAGIC.length));
  decipher.setAuthTag(tag);
  const out = new PassThrough();
  const body =
    size === HEADER + TAG_BYTES
      ? Readable.from([])
      : createReadStream(path, { start: HEADER, end: size - TAG_BYTES - 1 });
  pipeline(body, decipher, out).catch((error: Error) => out.destroy(error));
  return out;
}

export async function digest(source: Readable): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(
    source,
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done();
      },
    }),
  );
  return hash.digest('hex');
}
