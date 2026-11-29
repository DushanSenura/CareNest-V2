/**
 * Report files. The spreadsheet and PDF writers are deliberately small: a single sheet of plain
 * values, and a paginated table in a standard PDF font.
 */
import { crc32 } from 'node:zlib';
import type { ReportResult } from '@carenest/types';
import { csvCell } from '../audit-logs/audit-query.service.js';

export type ReportFormat = 'CSV' | 'XLSX' | 'PDF';

export const MIME_TYPES: Record<ReportFormat, string> = {
  CSV: 'text/csv; charset=utf-8',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  PDF: 'application/pdf',
};

const table = (report: ReportResult) => [
  report.columns.map((c) => c.label),
  ...report.rows.map((row) => report.columns.map((c) => row[c.key] ?? '')),
];

export function toCsv(report: ReportResult): Buffer {
  const text = table(report)
    .map((line) => line.map(csvCell).join(','))
    .join('\r\n');
  // The byte order mark makes spreadsheet programs read the file as UTF-8.
  return Buffer.from(`\uFEFF${text}`, 'utf8');
}

// Spreadsheet

const xml = (value: string) =>
  value
    // Characters XML 1.0 cannot carry.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** A ZIP archive of uncompressed entries. */
export function zip(entries: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const file = Buffer.from(name, 'utf8');
    const sum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0x21, 12); // 1 January 1980
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(file.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, file, data);
    directory.push(central, file);
    offset += local.length + file.length + data.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

const columnName = (index: number): string =>
  (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));

export function toXlsx(report: ReportResult): Buffer {
  // Text is stored as inline strings, so nothing is ever evaluated as a formula.
  const rows = table(report)
    .map((line, r) => {
      const cells = line.map((value, c) => {
        const ref = `${columnName(c)}${r + 1}`;
        return typeof value === 'number' && Number.isFinite(value)
          ? `<c r="${ref}"><v>${value}</v></c>`
          : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value))}</t></is></c>`;
      });
      return `<row r="${r + 1}">${cells.join('')}</row>`;
    })
    .join('');
  const sheetName = report.title.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pack = 'http://schemas.openxmlformats.org/package/2006';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const entry = (name: string, body: string) => ({ name, data: Buffer.from(head + body, 'utf8') });
  return zip([
    entry(
      '[Content_Types].xml',
      `<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/></Types>`,
    ),
    entry(
      '_rels/.rels',
      `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    entry(
      'xl/workbook.xml',
      `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${xml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    entry(
      'xl/_rels/workbook.xml.rels',
      `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    entry(
      'xl/worksheets/sheet1.xml',
      `<worksheet xmlns="${main}"><sheetData>${rows}</sheetData></worksheet>`,
    ),
  ]);
}

// PDF

const PAGE = { width: 842, height: 595, margin: 40, line: 16, size: 9 };

/** Standard fonts cover Latin text only; anything else is shown as a question mark. */
const pdfText = (value: string) =>
  value
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
    .replace(/[\\()]/g, '\\$&');

export function toPdf(report: ReportResult, preparedFor: string): Buffer {
  const width = (PAGE.width - 2 * PAGE.margin) / Math.max(1, report.columns.length);
  const fits = Math.max(4, Math.floor(width / (PAGE.size * 0.55)));
  const cell = (value: string) => (value.length > fits ? `${value.slice(0, fits - 2)}..` : value);
  const text = (x: number, y: number, value: string, bold = false, size = PAGE.size) =>
    `BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfText(value)}) Tj ET`;

  const [header = [], ...body] = table(report).map((line) => line.map(String));
  const perPage = Math.floor((PAGE.height - 2 * PAGE.margin - 60) / PAGE.line);
  const pages = Math.max(1, Math.ceil(body.length / perPage));
  const contents = Array.from({ length: pages }, (_, page) => {
    let y = PAGE.height - PAGE.margin;
    const out = [text(PAGE.margin, y, report.title, true, 14)];
    y -= 18;
    out.push(
      text(PAGE.margin, y, `${report.from} to ${report.to}  |  Prepared for ${preparedFor}`),
    );
    y -= 24;
    header.forEach((value, i) => out.push(text(PAGE.margin + i * width, y, cell(value), true)));
    out.push(`${PAGE.margin} ${y - 5} m ${PAGE.width - PAGE.margin} ${y - 5} l 0.5 w S`);
    for (const line of body.slice(page * perPage, (page + 1) * perPage)) {
      y -= PAGE.line;
      line.forEach((value, i) => out.push(text(PAGE.margin + i * width, y, cell(value))));
    }
    if (!body.length) out.push(text(PAGE.margin, y - PAGE.line, 'No figures for these dates.'));
    const foot = `Page ${page + 1} of ${pages}${report.note ? `  |  ${report.note}` : ''}`;
    out.push(text(PAGE.margin, PAGE.margin - 12, foot, false, 8));
    return out.join('\n');
  });

  // Objects: 1 catalog, 2 page tree, 3 and 4 fonts, then a page and its content for each page.
  const font = (name: string) =>
    `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages} /Kids [${contents
      .map((_, i) => `${5 + i * 2} 0 R`)
      .join(' ')}] >>`,
    font('Helvetica'),
    font('Helvetica-Bold'),
    ...contents.flatMap((content, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    ]),
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(out, 'latin1');
    out += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

export function render(report: ReportResult, format: ReportFormat, preparedFor: string): Buffer {
  if (format === 'CSV') return toCsv(report);
  return format === 'XLSX' ? toXlsx(report) : toPdf(report, preparedFor);
}
