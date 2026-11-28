import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

describe('contentSecurityPolicy', () => {
  it('never allows inline or eval scripts in production', () => {
    const scripts = contentSecurityPolicy('abc', false)
      .split('; ')
      .find((d) => d.startsWith('script-src'));
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toContain('unsafe');
  });

  it('allows eval only in development', () => {
    expect(contentSecurityPolicy('abc', true)).toContain("'unsafe-eval'");
  });

  it('blocks framing', () => {
    expect(contentSecurityPolicy('abc', false)).toContain("frame-ancestors 'none'");
  });
});
