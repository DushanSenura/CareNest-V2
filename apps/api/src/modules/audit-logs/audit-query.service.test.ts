import { describe, expect, it } from 'vitest';
import { csvCell } from './audit-query.service.js';

describe('csvCell', () => {
  it('escapes quotes and neutralizes spreadsheet formulas', () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    for (const formula of ['=1+1', '+1', '-1', '@cmd']) {
      expect(csvCell(formula)).toBe(`"'${formula}"`);
    }
    expect(csvCell(null)).toBe('""');
  });
});
