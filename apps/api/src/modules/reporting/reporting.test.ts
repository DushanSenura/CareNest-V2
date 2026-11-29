import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { REPORTS, tally } from './catalogue.js';
import { toCsv, toPdf, toXlsx } from './files.js';
import { coverage, nextRun } from './reports.service.js';

const report = {
  key: 'care.tasks',
  title: 'Tasks',
  from: '2026-01-01',
  to: '2026-01-31',
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'count', label: 'Count', numeric: true },
  ],
  rows: [
    { name: '=HYPERLINK("http://x")', count: 2 },
    { name: 'A <b> & (c) \u0D85', count: 3 },
  ],
  note: null,
};

describe('report files', () => {
  it('neutralises spreadsheet formulas in CSV', () => {
    const csv = toCsv(report).toString('utf8');
    expect(csv.startsWith('\uFEFF"Name","Count"')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")","2"`);
  });

  it('writes a spreadsheet whose entries have correct checksums', () => {
    const file = toXlsx(report);
    const names: string[] = [];
    let offset = 0;
    while (file.readUInt32LE(offset) === 0x04034b50) {
      const sum = file.readUInt32LE(offset + 14);
      const size = file.readUInt32LE(offset + 18);
      const length = file.readUInt16LE(offset + 26);
      const name = file.subarray(offset + 30, offset + 30 + length).toString();
      const data = file.subarray(offset + 30 + length, offset + 30 + length + size);
      expect(crc32(data), name).toBe(sum);
      names.push(name);
      if (name.endsWith('sheet1.xml')) {
        const sheet = data.toString('utf8');
        // Text cells are strings, never formulas, and markup is escaped.
        expect(sheet).not.toContain('<f>');
        expect(sheet).toContain('A &lt;b&gt; &amp; (c)');
        expect(sheet).toContain('<c r="B2"><v>2</v></c>');
      }
      offset += 30 + length + size;
    }
    expect(names).toContain('xl/workbook.xml');
    expect(file.readUInt32LE(file.length - 22)).toBe(0x06054b50);
  });

  it('writes a PDF with a correct cross-reference table and pages', () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({ name: `Row (${i}) \u0D85`, count: i }));
    const pdf = toPdf({ ...report, rows }, 'Fictional person').toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('/Count 3');
    expect(pdf).toContain('Row \\(0\\) ?');
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n/gm)].map((match) => Number(match[1]));
    offsets.forEach((offset, i) =>
      expect(pdf.slice(offset)).toMatch(new RegExp(`^${i + 1} 0 obj`)),
    );
  });
});

describe('report definitions', () => {
  it('has unique keys, each needing a permission', () => {
    expect(new Set(REPORTS.map((r) => r.key)).size).toBe(REPORTS.length);
    expect(REPORTS.every((r) => r.needs)).toBe(true);
  });

  it('adds up grouped values in a stable order', () => {
    expect(
      tally(
        [
          { k: 'b', v: 1.1 },
          { k: 'a', v: 2 },
          { k: 'b', v: 2.2 },
        ],
        (i) => ({ k: i.k }),
        (i) => ({ total: i.v }),
      ),
    ).toEqual([
      { k: 'a', total: 2 },
      { k: 'b', total: 3.3 },
    ]);
  });
});

describe('schedules', () => {
  // A Sunday.
  const now = new Date('2026-11-29T08:00:00Z');

  it('falls due after the moment given', () => {
    expect(nextRun('NONE', now)).toBeNull();
    expect(nextRun('DAILY', now)?.toISOString()).toBe('2026-11-30T06:00:00.000Z');
    expect(nextRun('DAILY', new Date('2026-11-29T05:00:00Z'))?.toISOString()).toBe(
      '2026-11-29T06:00:00.000Z',
    );
    expect(nextRun('WEEKLY', now)?.toISOString()).toBe('2026-11-30T06:00:00.000Z');
    expect(nextRun('WEEKLY', new Date('2026-11-30T07:00:00Z'))?.toISOString()).toBe(
      '2026-12-07T06:00:00.000Z',
    );
    expect(nextRun('MONTHLY', now)?.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(nextRun('MONTHLY', new Date('2026-12-31T07:00:00Z'))?.toISOString()).toBe(
      '2027-01-01T06:00:00.000Z',
    );
  });

  it('covers the number of days ending today', () => {
    expect(coverage(7, now)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(coverage(1, now)).toEqual({ from: '2026-11-29', to: '2026-11-29' });
  });
});
