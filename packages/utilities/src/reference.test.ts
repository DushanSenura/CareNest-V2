import { describe, expect, it } from 'vitest';
import { formatReference } from './reference.js';

describe('formatReference', () => {
  it('formats admission and staff references', () => {
    expect(formatReference('ADM', 1, 2026)).toBe('ADM-2026-00001');
    expect(formatReference('NU', 42)).toBe('NU-00042');
  });

  it('does not truncate large sequences', () => {
    expect(formatReference('ADM', 123456, 2026)).toBe('ADM-2026-123456');
  });

  it.each([
    ['adm', 1, undefined],
    ['ADM', 0, undefined],
    ['ADM', 1.5, undefined],
    ['ADM', 1, 26],
  ] as const)('rejects prefix=%s sequence=%s year=%s', (prefix, sequence, year) => {
    expect(() => formatReference(prefix, sequence, year)).toThrow(RangeError);
  });
});
