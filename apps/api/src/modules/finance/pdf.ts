/** Invoices and credit notes on A4, with the same embedded fonts as the daily report. */
import PDFDocument from 'pdfkit';
import { featuresFor, loadFonts, runsOf } from '../daily-reports/pdf.js';

const MARGIN = 48;
const INK = '#14213d';
const MUTED = '#55607a';
const AMOUNT = 110;

export interface FinancePdf {
  title: string;
  number: string;
  issuer: string[];
  /** Label and value, shown under the title. */
  details: [string, string][];
  lines: { description: string; detail: string; amount: string }[];
  totals: [string, string][];
  note: string | null;
}

export function renderFinancePdf(input: FinancePdf): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: { Title: `${input.title} ${input.number}`, Author: 'CareNest' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  for (const [name, data] of loadFonts()) doc.registerFont(name, data);
  const width = doc.page.width - MARGIN * 2;

  const write = (
    text: string,
    { size = 9.5, bold = false, color = INK, x = MARGIN, w = width } = {},
  ) => {
    for (const line of text.split(/\r?\n/)) {
      const runs = runsOf(line || ' ');
      doc.fillColor(color).fontSize(size);
      runs.forEach((run, index) => {
        doc.font(`${run.script}-${bold ? 700 : 400}`);
        const options = {
          continued: index < runs.length - 1,
          width: w,
          features: featuresFor(run.script),
        };
        if (index === 0) doc.text(run.text, x, doc.y, options);
        else doc.text(run.text, options);
      });
    }
  };
  /** A label on the left and a figure on the right, on the same line. */
  const row = (left: string, right: string, detail = '', bold = false) => {
    if (doc.y > doc.page.height - MARGIN - 50) doc.addPage();
    const top = doc.y;
    write(right, { x: MARGIN + width - AMOUNT, w: AMOUNT, bold });
    const afterAmount = doc.y;
    doc.y = top;
    write(left, { w: width - AMOUNT - 12, bold });
    if (detail) write(detail, { w: width - AMOUNT - 12, size: 8.5, color: MUTED });
    doc.y = Math.max(doc.y, afterAmount) + 3;
  };
  const rule = () => {
    doc
      .moveTo(MARGIN, doc.y + 2)
      .lineTo(MARGIN + width, doc.y + 2)
      .lineWidth(0.5)
      .strokeColor('#c9cfdb')
      .stroke();
    doc.y += 8;
  };

  input.issuer.forEach((line, index) =>
    write(line, index === 0 ? { size: 14, bold: true } : { color: MUTED }),
  );
  doc.y += 12;
  write(`${input.title} ${input.number}`, { size: 16, bold: true });
  doc.y += 4;
  for (const [label, value] of input.details) write(`${label}: ${value}`);
  doc.y += 10;
  rule();
  for (const line of input.lines) row(line.description, line.amount, line.detail);
  rule();
  input.totals.forEach(([label, value], index) =>
    row(label, value, '', index === input.totals.length - 1),
  );
  if (input.note) {
    doc.y += 10;
    write(input.note, { color: MUTED });
  }
  doc.end();
  return done;
}
