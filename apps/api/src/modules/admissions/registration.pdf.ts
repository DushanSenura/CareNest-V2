/** The A4 registration summary. It prints only the steps the caller was given. */
import type { RegistrationDetail } from '@carenest/types';
import {
  describeRegistrationValue,
  REGISTRATION_STEPS,
  registrationOptionLabel,
  type RegistrationEntry,
} from '@carenest/validation';
import PDFDocument from 'pdfkit';
import { featuresFor, loadFonts, runsOf } from '../daily-reports/pdf.js';

const MARGIN = 48;
const INK = '#14213d';
const MUTED = '#55607a';

export function renderRegistration({
  registration,
  organization,
  preparedBy,
  preparedAt,
  timezone,
}: {
  registration: RegistrationDetail;
  organization: string;
  preparedBy: string;
  preparedAt: Date;
  timezone: string;
}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Registration ${registration.reference}`, Author: 'CareNest' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  for (const [name, data] of loadFonts()) doc.registerFont(name, data);
  const width = doc.page.width - 2 * MARGIN;
  const write = (text: string, { size = 9.5, bold = false, color = INK, indent = 0 } = {}) => {
    for (const line of text.split(/\r?\n/)) {
      const runs = runsOf(line || ' ');
      doc.fillColor(color).fontSize(size);
      runs.forEach((run, index) => {
        doc.font(`${run.script}-${bold ? 700 : 400}`);
        const options = {
          continued: index < runs.length - 1,
          width: width - indent,
          paragraphGap: 2,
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
    doc.moveDown(0.2);
  };
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const approved = registration.status === 'APPROVED' || registration.status === 'ADMITTED';

  write('CareNest', { size: 16, bold: true });
  write('Resident Registration & Admission Summary', { color: MUTED });
  write(
    [organization, registration.facility.name, registration.branch?.name]
      .filter(Boolean)
      .join(' · '),
  );
  write(
    [
      `Registration ${registration.reference}`,
      registration.resident && `Resident ${registration.resident.reference}`,
      registrationOptionLabel(registration.status),
    ]
      .filter(Boolean)
      .join(' · '),
    { bold: true },
  );
  write(
    `Registered by ${registration.createdBy} on ${time.format(new Date(registration.createdAt))}`,
  );
  if (registration.approvedBy) write(`Approved by ${registration.approvedBy}`);
  const { confirmation } = registration;
  if (confirmation) {
    const role = confirmation.role ? ` (${registrationOptionLabel(confirmation.role)})` : '';
    write(`Admitted ${confirmation.admittedOn}, confirmed by ${confirmation.by}${role}`);
  }
  write('Intake information is as supplied and is not clinically verified.', { color: MUTED });

  for (const step of REGISTRATION_STEPS) {
    heading(step.title);
    if (!registration.visible.includes(step.key)) {
      write('Not included for your role.', { color: MUTED });
      continue;
    }
    const values = registration.data[step.key] ?? {};
    let empty = true;
    for (const { fields, list } of step.sections) {
      for (const field of fields ?? []) {
        const text = describeRegistrationValue(
          field,
          values[field.name] as string | boolean | undefined,
          registration.names,
        );
        if (!text) continue;
        empty = false;
        write(`${field.label}: ${text}`);
      }
      if (!list) continue;
      const entries = (values[list.name] as RegistrationEntry[] | undefined) ?? [];
      entries.forEach((entry, index) => {
        empty = false;
        write(`${list.label} ${index + 1}`, { bold: true });
        for (const field of list.fields) {
          const text = describeRegistrationValue(field, entry[field.name], registration.names);
          if (text) write(`${field.label}: ${text}`, { indent: 14 });
        }
      });
    }
    if (empty) write('Nothing recorded.', { color: MUTED });
  }

  heading('Uploaded documents');
  if (!registration.documents.length) write('None visible.', { color: MUTED });
  for (const item of registration.documents) {
    write(`${item.title} (${registrationOptionLabel(item.category)})`);
  }
  write(`Prepared for ${preparedBy}`, { size: 8, color: MUTED });

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(index);
    // Writing below the margin must not start another page.
    doc.page.margins.bottom = 0;
    if (!approved) {
      doc.save();
      doc.rotate(-45, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc
        .font('latin-700')
        .fontSize(40)
        .fillColor('#a4161a')
        .fillOpacity(0.16)
        .text('DRAFT — NOT APPROVED', 0, doc.page.height / 2 - 24, {
          width: doc.page.width,
          align: 'center',
          lineBreak: false,
        });
      doc.restore();
    }
    doc.font('latin-400').fontSize(7.5).fillColor(MUTED);
    doc.text(
      'Confidential personal and health information. Share only with people entitled to it.',
      MARGIN,
      doc.page.height - 34,
      { lineBreak: false },
    );
    doc.text(
      `${registration.reference} · generated ${time.format(preparedAt)} · page ${index + 1} of ${range.count}`,
      MARGIN,
      doc.page.height - 23,
      { lineBreak: false },
    );
  }
  doc.end();
  return done;
}
