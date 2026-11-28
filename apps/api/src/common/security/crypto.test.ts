import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, safeEqual } from './crypto.js';

const key = 'ab'.repeat(32);

describe('secret encryption', () => {
  it('round-trips and never repeats ciphertext', () => {
    const first = encryptSecret(key, 'JBSWY3DPEHPK3PXP');
    expect(first).not.toContain('JBSWY3DPEHPK3PXP');
    expect(encryptSecret(key, 'JBSWY3DPEHPK3PXP')).not.toBe(first);
    expect(decryptSecret(key, first)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('rejects tampering and the wrong key', () => {
    const [iv, tag, data] = encryptSecret(key, 'secret-value').split('.') as [
      string,
      string,
      string,
    ];
    const flipped = Buffer.from(data, 'base64url');
    flipped[0] = flipped[0]! ^ 1;
    expect(() => decryptSecret(key, [iv, tag, flipped.toString('base64url')].join('.'))).toThrow();
    expect(() => decryptSecret('cd'.repeat(32), [iv, tag, data].join('.'))).toThrow();
  });

  it('compares strings of different lengths safely', () => {
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('abc', 'abc')).toBe(true);
  });
});
