/**
 * The printed report: A4, with embedded fonts for Latin, Sinhala and Tamil text. It prints only
 * what the caller was given, so the same visibility rules apply as on screen.
 */
import type { DailyReportDetail } from '@carenest/types';
import { categoryInfo, DAILY_CATEGORIES, describeDailyData } from '@carenest/validation';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const require = createRequire(import.meta.url);
const MARGIN = 48;
const INK = '#14213d';
const MUTED = '#55607a';
const DANGER = '#a4161a';

type Script = 'latin' | 'ext' | 'sinhala' | 'tamil';
const FAMILIES: Record<Script, string> = {
  latin: 'noto-sans/files/noto-sans-latin',
  ext: 'noto-sans/files/noto-sans-latin-ext',
  sinhala: 'noto-sans-sinhala/files/noto-sans-sinhala-sinhala',
  tamil: 'noto-sans-tamil/files/noto-sans-tamil-tamil',
};

let fonts: [string, Buffer][] | undefined;
export function loadFonts(): [string, Buffer][] {
  fonts ??= Object.entries(FAMILIES).flatMap(([script, path]) =>
    [400, 700].map((weight): [string, Buffer] => [
      `${script}-${weight}`,
      readFileSync(require.resolve(`@fontsource/${path}-${weight}-normal.woff`)),
    ]),
  );
  return fonts;
}

function scriptOf(code: number): Script | null {
  if (code >= 0x0d80 && code <= 0x0dff) return 'sinhala';
  if (code >= 0x0b80 && code <= 0x0bff) return 'tamil';
  if ((code >= 0x0100 && code <= 0x024f) || (code >= 0x1e00 && code <= 0x1eff)) return 'ext';
  if (code <= 0x00ff || (code >= 0x2000 && code <= 0x206f) || code === 0x20ac) return 'latin';
  return null;
}

/** Text cut where the script changes. Spaces and joiners stay with the text around them. */
export function runsOf(text: string): { script: Script; text: string }[] {
  const runs: { script: Script; text: string }[] = [];
  for (const character of text) {
    const code = character.codePointAt(0)!;
    const current = runs.at(-1);
    const joins = current && (character === ' ' || code === 0x200c || code === 0x200d);
    let script = joins ? current.script : scriptOf(code);
    // A letter no embedded font holds is shown as a question mark, never dropped.
    const shown = script ? character : '?';
    script ??= 'latin';
    if (current?.script === script) current.text += shown;
    else runs.push({ script, text: shown });
  }
  return runs;
}

/** Joined letters such as "fi" would be lost when the text is searched or copied. */
export const featuresFor = (script: Script) =>
  (script === 'latin' || script === 'ext' ? { liga: false } : undefined) as never;

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

export interface PdfInput {
  report: DailyReportDetail;
  preparedBy: string;
  preparedAt: Date;
}

export function renderDailyReport({ report, preparedBy, preparedAt }: PdfInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Daily Resident Report ${report.reference}`, Author: 'CareNest' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  for (const [name, data] of loadFonts()) doc.registerFont(name, data);

  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: report.timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const at = (iso: string) => time.format(new Date(iso));
  const width = doc.page.width - 2 * MARGIN;

  const write = (
    text: string,
    { size = 9.5, bold = false, color = INK, indent = 0, gap = 2 } = {},
  ) => {
    for (const line of text.split(/\r?\n/)) {
      const runs = runsOf(line || ' ');
      doc.fillColor(color).fontSize(size);
      runs.forEach((run, index) => {
        doc.font(`${run.script}-${bold ? 700 : 400}`);
        const options = {
          continued: index < runs.length - 1,
          width: width - indent,
          paragraphGap: gap,
          features: featuresFor(run.script),
        };
        if (index === 0) doc.text(run.text, MARGIN + indent, doc.y, options);
        else doc.text(run.text, options);
      });
    }
  };
  const heading = (text: string) => {
    // A heading is not left alone at the foot of a page.
    if (doc.y > doc.page.height - MARGIN - 80) doc.addPage();
    doc.moveDown(0.6);
    write(text, { size: 11.5, bold: true });
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + width, doc.y)
      .lineWidth(0.5)
      .strokeColor('#c9cfdb')
      .stroke();
    doc.moveDown(0.3);
  };

  const logo = fileURLToPath(new URL('../../../assets/logo-mark.png', import.meta.url));
  doc.image(readFileSync(logo), MARGIN, MARGIN, { fit: [36, 36] });
  doc
    .font('latin-700')
    .fontSize(16)
    .fillColor(INK)
    .text('CareNest', MARGIN + 46, MARGIN + 2);
  doc
    .font('latin-400')
    .fontSize(9)
    .fillColor(MUTED)
    .text('Daily Resident Report', MARGIN + 46);
  doc.y = MARGIN + 48;

  const { content } = report;
  write(content.resident.name, { size: 14, bold: true });
  write(
    [
      content.resident.reference,
      `${content.resident.age} years`,
      content.resident.room && `Room ${content.resident.room}`,
    ]
      .filter(Boolean)
      .join(' · '),
  );
  write([report.organization, report.facility, report.branch].filter(Boolean).join(' · '));
  write(
    `Date ${report.date} (${report.timezone}) · ${report.reference} · ` +
      (report.status === 'DRAFT'
        ? 'Draft'
        : `${words(report.status)}, revision ${report.revision}`),
    { bold: true },
  );
  if (report.finalizedAt) write(`Finalized ${at(report.finalizedAt)} by the system.`);
  write(
    `Review: ${words(report.review.status)}${report.review.by ? ` by ${report.review.by}` : ''}. ` +
      'Finalization and review are not a clinical sign-off.',
    { color: MUTED },
  );
  if (content.careTeam.length) write(`Care team: ${content.careTeam.join(', ')}`);

  if (content.alerts.length) {
    heading('Needs attention');
    for (const alert of content.alerts) {
      write(`${categoryInfo(alert.category as 'VITALS').title}: ${alert.text}`, { color: DANGER });
    }
  }

  const { progress, hydration } = content;
  heading('Summary');
  write(
    progress.percent === null
      ? 'No checks were scheduled.'
      : `Checks completed: ${progress.completed} of ${progress.applicable} (${progress.percent}%). ` +
          `Missed ${progress.missed}, declined ${progress.declined}, for review ` +
          `${progress.requiresReview}, pending ${progress.pending + progress.overdue}, ` +
          `not applicable ${progress.notApplicable}.`,
  );
  write(
    `Fluid recorded: ${hydration.totalMl} ml` +
      (hydration.targetMl
        ? ` of an individual target of ${hydration.targetMl} ml (${hydration.percent}%).`
        : '. No individual target is set.'),
  );

  for (const key of DAILY_CATEGORIES) {
    heading(categoryInfo(key).title);
    if (!report.visible.includes(key)) {
      const checks = content.checks.filter((check) => check.category === key);
      write(
        checks.length
          ? `Not included for your role. Checks done: ${checks.filter((c) => c.state === 'COMPLETED').length} of ${checks.length}.`
          : 'Not included for your role.',
        { color: MUTED },
      );
      continue;
    }
    const entries = content.entries.filter((e) => e.category === key);
    const sources = content.sources.filter((s) => s.category === key);
    const checks = content.checks.filter((c) => c.category === key);
    const morning = key === 'MORNING' ? content.morning : undefined;
    if (morning) {
      const { completed, applicable, percent } = morning.progress;
      write(
        `Required activities completed: ${completed} of ${applicable}` +
          (percent === null ? '.' : ` (${percent}%).`),
      );
      for (const item of morning.items.filter((i) => i.required && i.state !== 'COMPLETED')) {
        write(`${item.title}: ${words(item.state).toLowerCase()}`, { indent: 12, gap: 0 });
      }
    }
    if (entries.length + sources.length + checks.length === 0) {
      write('Nothing recorded.', { color: MUTED });
      continue;
    }
    for (const entry of entries) {
      write(
        `${entry.time}  ${describeDailyData(key, entry.data)}` +
          (entry.replaced ? '  [replaced by a later entry]' : ''),
        { color: entry.replaced ? MUTED : INK },
      );
      const extra = [
        entry.note,
        entry.followUp && `Follow-up: ${entry.followUp}`,
        entry.reviewReason && `Review asked: ${entry.reviewReason}`,
      ].filter(Boolean);
      for (const line of extra) write(String(line), { indent: 30, gap: 0 });
      write(`${entry.by}, ${words(entry.role)}${entry.amendment ? ', added by amendment' : ''}`, {
        indent: 30,
        size: 8,
        color: MUTED,
        gap: 4,
      });
    }
    for (const item of sources) {
      write([item.time, item.title, item.detail].filter(Boolean).join('  '));
      if (item.by) write(item.by, { indent: 30, size: 8, color: MUTED, gap: 4 });
    }
    for (const check of checks) {
      write(
        `Check ${check.time} ${check.title}: ${words(check.state)}` +
          (check.reason ? ` (${check.reason})` : ''),
        { color: MUTED },
      );
    }
  }

  // What was done in the care rounds. Clinical care appears only for those who may read it.
  const rounds = content.rounds ?? [];
  if (rounds.length) {
    heading('Care rounds');
    let current = '';
    for (const record of rounds) {
      if (record.roundTitle !== current) {
        current = record.roundTitle;
        write(`${current} round`, { gap: 2 });
      }
      write(
        [
          record.time,
          record.title,
          words(record.status).toLowerCase(),
          record.assistance && `${words(record.assistance).toLowerCase()} assistance`,
          record.detail,
        ]
          .filter(Boolean)
          .join('  '),
        { indent: 12 },
      );
      if (record.note) write(record.note, { indent: 30, gap: 0 });
      write(`${record.by}, ${words(record.role)}`, {
        indent: 30,
        size: 8,
        color: MUTED,
        gap: 4,
      });
    }
  }

  heading('Contributors');
  if (!content.contributors.length) write('Nothing was recorded.', { color: MUTED });
  for (const person of content.contributors) {
    write(
      `${person.name}${person.role ? `, ${words(person.role)}` : ''}: ${person.count} record(s)`,
    );
  }

  const amendments = report.amendments.filter((item) => item.revision <= report.revision);
  if (amendments.length) {
    heading('Amendment history');
    for (const item of amendments) {
      write(`Revision ${item.revision} · ${at(item.at)} · ${item.by}, ${words(item.role)}`, {
        bold: true,
      });
      write(`Reason: ${item.reason}`);
      for (const change of item.changes) {
        write(`${categoryInfo(change.category as 'VITALS').title}`, { indent: 12 });
        write(`Before: ${change.before.join(' | ') || 'Nothing recorded'}`, { indent: 24 });
        write(`After: ${change.after.join(' | ') || 'Nothing recorded'}`, { indent: 24 });
      }
    }
  }

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(index);
    // Writing below the margin must not start another page.
    doc.page.margins.bottom = 0;
    if (report.status === 'DRAFT') {
      doc.save();
      doc.rotate(-45, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc
        .font('latin-700')
        .fontSize(40)
        .fillColor(DANGER)
        .fillOpacity(0.16)
        .text('DRAFT — NOT FINALIZED', 0, doc.page.height / 2 - 24, {
          width: doc.page.width,
          align: 'center',
          lineBreak: false,
        });
      doc.restore();
    }
    const foot = (text: string, y: number) => {
      const line = runsOf(text);
      doc.fontSize(7.5).fillColor(MUTED);
      line.forEach((run, i) => {
        doc.font(`${run.script}-400`);
        const options = {
          continued: i < line.length - 1,
          lineBreak: false,
          features: featuresFor(run.script),
        };
        if (i === 0) doc.text(run.text, MARGIN, y, options);
        else doc.text(run.text, options);
      });
    };
    foot(
      'Confidential health information. Share only with people entitled to it.',
      doc.page.height - 34,
    );
    foot(
      `${report.reference} · revision ${report.revision} · prepared ${time.format(preparedAt)} for ${preparedBy} · page ${index + 1} of ${range.count}`,
      doc.page.height - 23,
    );
  }
  doc.end();
  return done;
}
