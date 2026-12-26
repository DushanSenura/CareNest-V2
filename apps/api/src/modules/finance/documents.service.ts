/** The printable invoice and credit note. Only issued records are printed as such. */
import { Injectable, NotFoundException } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { rule } from '../care/common.js';
import { fromDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { money } from './ledger.js';
import { renderFinancePdf } from './pdf.js';

const include = {
  facility: {
    select: {
      name: true,
      addressLine: true,
      timezone: true,
      organization: { select: { name: true } },
    },
  },
  resident: { select: { firstName: true, lastName: true, reference: true } },
} as const;

const file = (buffer: Buffer, fileName: string) => ({
  stream: Readable.from(buffer),
  fileName,
  mimeType: 'application/pdf',
  size: buffer.length,
});

@Injectable()
export class FinanceDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
  ) {}

  async invoice(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.prisma.invoice.findFirst({
      where: { AND: [{ id }, this.access.billing(actor)] },
      include: { ...include, lines: { orderBy: { position: 'asc' } } },
    });
    if (!row) throw new NotFoundException('Invoice not found.');
    if (row.status !== 'ISSUED') {
      throw rule('NOT_ISSUED', 'Only an issued invoice can be printed.');
    }
    const amount = (value: typeof row.total) => `${row.currency} ${money(value)}`;
    const buffer = await renderFinancePdf({
      title: 'Invoice',
      number: row.number!,
      issuer: [
        row.facility.organization.name,
        row.facility.name,
        row.facility.addressLine ?? '',
      ].filter(Boolean),
      details: [
        ['Issued', fromDate(row.issuedOn!)],
        ['Due', fromDate(row.dueOn!)],
        ['Billed to', row.payerName],
        ...(row.payerAddress ? [['Address', row.payerAddress] as [string, string]] : []),
        [
          'Resident',
          `${row.resident.firstName} ${row.resident.lastName} (${row.resident.reference})`,
        ],
        ...(row.recurringMonth
          ? [['Billing period', fromDate(row.recurringMonth).slice(0, 7)] as [string, string]]
          : []),
      ],
      lines: row.lines.map((line) => ({
        description: line.description,
        detail: `${money(line.quantity)} × ${money(line.unitAmount)}${
          line.taxName ? ` · ${line.taxName} ${money(line.taxPercent!)}%` : ''
        }`,
        amount: amount(line.amount),
      })),
      totals: [
        ...(row.taxTotal.isZero()
          ? []
          : ([
              ['Before tax', amount(row.total.sub(row.taxTotal))],
              ['Tax', amount(row.taxTotal)],
            ] as [string, string][])),
        ['Total', amount(row.total)],
        ['Owed now', amount(row.balance)],
      ],
      note: row.note,
    });
    await this.printed(actor, 'invoice.printed', 'invoice', id, row.facilityId, meta);
    return file(buffer, `${row.number}.pdf`);
  }

  async creditNote(actor: Principal, id: string, meta: RequestMeta) {
    const adjustment = await this.prisma.financialAdjustment.findFirst({
      where: {
        id,
        kind: 'CREDIT',
        status: 'APPROVED',
        invoice: this.access.billing(actor),
      },
      include: { invoice: { include } },
    });
    if (!adjustment) throw new NotFoundException('Credit note not found.');
    const row = adjustment.invoice;
    const number = adjustment.number ?? adjustment.id.slice(0, 8);
    const amount = `${row.currency} ${money(adjustment.amount)}`;
    const buffer = await renderFinancePdf({
      title: 'Credit note',
      number,
      issuer: [
        row.facility.organization.name,
        row.facility.name,
        row.facility.addressLine ?? '',
      ].filter(Boolean),
      details: [
        [
          'Issued',
          new Intl.DateTimeFormat('en-CA', { timeZone: row.facility.timezone }).format(
            adjustment.decidedAt!,
          ),
        ],
        ['Against invoice', row.number!],
        ['Billed to', row.payerName],
        [
          'Resident',
          `${row.resident.firstName} ${row.resident.lastName} (${row.resident.reference})`,
        ],
      ],
      lines: [{ description: adjustment.reason, detail: '', amount }],
      totals: [['Credited', amount]],
      note: null,
    });
    await this.printed(actor, 'credit_note.printed', 'adjustment', id, row.facilityId, meta);
    return file(buffer, `${number}.pdf`);
  }

  private async printed(
    actor: Principal,
    action: string,
    type: string,
    id: string,
    facilityId: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction((tx) =>
      this.access.record(actor, action, type, id, facilityId, meta, tx),
    );
  }
}
