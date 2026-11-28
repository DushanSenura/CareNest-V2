import { describe, expect, it } from 'vitest';
import { canonicalJson, redact } from './audit.service.js';

describe('audit canonical form', () => {
  it('ignores object key order', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }] })).toBe(
      canonicalJson({ a: [{ c: null, d: 2 }], b: 1 }),
    );
  });
});

describe('audit redaction', () => {
  it('removes credential-like values', () => {
    expect(
      redact({
        password: 'x',
        refreshToken: 'y',
        mfaSecret: 'z',
        recoveryCode: 'r',
        role: 'NURSE',
      }),
    ).toEqual({
      password: '[redacted]',
      refreshToken: '[redacted]',
      mfaSecret: '[redacted]',
      recoveryCode: '[redacted]',
      role: 'NURSE',
    });
  });
});
