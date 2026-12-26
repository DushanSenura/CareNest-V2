/** Resident billing accounts, statements, tax rates and the organization's billing rules. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BillableItem,
  BillingAccountDetail,
  Statement,
  StatementEntry,
  TaxRateEntry,
} from '@carenest/types';
import type {
  BillingAgreementInput,
  BillingContactInput,
  CreateTaxRateInput,
  EndAgreementInput,
  FinanceRange,
  UpdateTaxRateInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { organizationOf } from '../residents/facility.js';
import { fromDate, toDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { type Amount, money, sum, ZERO } from './ledger.js';
import { unbilled } from './sources.js';

interface Movement {
  date: string;
  /** Orders entries of the same day as they happened. */
  at: Date;
  kind: StatementEntry['kind'];
  reference: string;
  currency: string;
  amount: Amount;
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
  ) {}

  // Tax rates and settings

  async taxRates(actor: Principal): Promise<TaxRateEntry[]> {
    const rows = await this.prisma.taxRate.findMany({
      where: { organizationId: organizationOf(actor) },
      orderBy: [{ active: 'desc' }, { code: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      percent: money(row.percent),
      active: row.active,
      version: row.version,
    }));
  }

  createTaxRate(actor: Principal, input: CreateTaxRateInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.taxRate.create({
        data: { ...input, code: input.code.toUpperCase(), organizationId: organizationOf(actor) },
      });
      await this.access.record(actor, 'tax_rate.created', 'tax_rate', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updateTaxRate(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateTaxRateInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const where = { id, organizationId: organizationOf(actor) };
      if (!(await tx.taxRate.findFirst({ where }))) {
        throw new NotFoundException('Tax rate not found.');
      }
      const changed = await tx.taxRate.updateMany({
        where: { id, version },
        data: { ...input, code: input.code.toUpperCase(), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.access.record(actor, 'tax_rate.updated', 'tax_rate', id, null, meta, tx);
    });
  }

  async settings(actor: Principal) {
    const row = await this.prisma.financeSettings.findUnique({
      where: { organizationId: organizationOf(actor) },
    });
    return {
      invoiceApproval: row?.invoiceApproval ?? false,
      roomTaxRateId: row?.roomTaxRateId ?? null,
    };
  }

  /** A rule of the whole organization, so a role tied to one facility cannot change it. */
  async saveSettings(
    actor: Principal,
    input: { invoiceApproval: boolean; roomTaxRateId?: string | null },
    meta: RequestMeta,
  ) {
    if (actor.scope.facilityId) {
      throw rule('ORGANIZATION_ONLY', 'Only an organization administrator changes this.');
    }
    const organizationId = organizationOf(actor);
    await this.prisma.$transaction(async (tx) => {
      const roomTaxRateId = input.roomTaxRateId ?? null;
      if (roomTaxRateId) {
        const rate = await tx.taxRate.findFirst({
          where: { id: roomTaxRateId, organizationId, active: true },
        });
        if (!rate) throw invalid('roomTaxRateId', 'Choose a tax rate.');
      }
      const data = {
        invoiceApproval: input.invoiceApproval,
        roomTaxRateId,
        updatedById: actor.userId,
      };
      await tx.financeSettings.upsert({
        where: { organizationId },
        create: { organizationId, ...data },
        update: data,
      });
      await this.access.record(
        actor,
        'finance_settings.saved',
        'finance_settings',
        organizationId,
        null,
        meta,
        tx,
        { invoiceApproval: String(input.invoiceApproval) },
      );
    });
  }

  // Accounts

  async billable(actor: Principal, residentId: string): Promise<BillableItem[]> {
    await this.access.resident(this.prisma, actor, residentId);
    return unbilled(this.prisma, residentId);
  }

  async account(actor: Principal, residentId: string): Promise<BillingAccountDetail> {
    const resident = await this.access.resident(this.prisma, actor, residentId);
    const [contacts, agreements] = await this.prisma.$transaction([
      this.prisma.billingContact.findMany({
        where: { residentId, removedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.billingAgreement.findMany({
        where: { residentId },
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    return {
      id: residentId,
      resident: `${resident.firstName} ${resident.lastName}`,
      reference: resident.reference,
      contacts: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        relationship: c.relationship,
        email: c.email,
        phone: c.phone,
      })),
      agreements: agreements.map((a) => ({
        id: a.id,
        title: a.title,
        startsOn: fromDate(a.startsOn),
        endsOn: a.endsOn ? fromDate(a.endsOn) : null,
        terms: a.terms,
        signedBy: a.signedBy,
        signedOn: fromDate(a.signedOn),
        endedReason: a.endedReason,
      })),
    };
  }

  private async onAccount(
    actor: Principal,
    residentId: string,
    action: string,
    type: string,
    meta: RequestMeta,
    work: (tx: Prisma.TransactionClient) => Promise<string>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const resident = await this.access.resident(tx, actor, residentId);
      await this.access.lockAccount(tx, residentId);
      const id = await work(tx);
      await this.access.record(actor, action, type, id, resident.facilityId, meta, tx);
      return { id };
    });
  }

  addContact(actor: Principal, residentId: string, input: BillingContactInput, meta: RequestMeta) {
    return this.onAccount(
      actor,
      residentId,
      'billing_contact.added',
      'billing_contact',
      meta,
      async (tx) => {
        const row = await tx.billingContact.create({
          data: { ...input, residentId, createdById: actor.userId },
        });
        return row.id;
      },
    );
  }

  removeContact(actor: Principal, residentId: string, id: string, meta: RequestMeta) {
    return this.onAccount(
      actor,
      residentId,
      'billing_contact.removed',
      'billing_contact',
      meta,
      async (tx) => {
        const changed = await tx.billingContact.updateMany({
          where: { id, residentId, removedAt: null },
          data: { removedAt: new Date() },
        });
        if (changed.count !== 1) throw new NotFoundException('Contact not found.');
        return id;
      },
    );
  }

  addAgreement(
    actor: Principal,
    residentId: string,
    input: BillingAgreementInput,
    meta: RequestMeta,
  ) {
    return this.onAccount(
      actor,
      residentId,
      'billing_agreement.recorded',
      'billing_agreement',
      meta,
      async (tx) => {
        const row = await tx.billingAgreement.create({
          data: {
            ...input,
            residentId,
            startsOn: toDate(input.startsOn),
            endsOn: input.endsOn ? toDate(input.endsOn) : null,
            signedOn: toDate(input.signedOn),
            createdById: actor.userId,
          },
        });
        return row.id;
      },
    );
  }

  /** What was agreed is never rewritten; an agreement is ended and another recorded. */
  endAgreement(
    actor: Principal,
    residentId: string,
    id: string,
    input: EndAgreementInput,
    meta: RequestMeta,
  ) {
    return this.onAccount(
      actor,
      residentId,
      'billing_agreement.ended',
      'billing_agreement',
      meta,
      async (tx) => {
        const found = await tx.billingAgreement.findFirst({ where: { id, residentId } });
        if (!found) throw new NotFoundException('Agreement not found.');
        if (found.endedReason) throw rule('ALREADY_ENDED', 'That agreement has already ended.');
        if (input.endsOn < fromDate(found.startsOn)) {
          throw invalid('endsOn', 'End after the agreement started.');
        }
        await tx.billingAgreement.update({
          where: { id },
          data: { endsOn: toDate(input.endsOn), endedReason: input.reason },
        });
        return id;
      },
    );
  }

  /**
   * What happened on the account. The balance is what is owed less money held on account, so how
   * payments were allocated does not change it. Void invoices are left out.
   */
  async statement(actor: Principal, residentId: string, range: FinanceRange): Promise<Statement> {
    const resident = await this.access.resident(this.prisma, actor, residentId);
    const zone = new Intl.DateTimeFormat('en-CA', { timeZone: resident.facility.timezone });
    const [invoices, payments] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where: { residentId, status: 'ISSUED' },
        include: { adjustments: { where: { status: 'APPROVED' } } },
      }),
      this.prisma.payment.findMany({
        where: { residentId, status: 'RECORDED' },
        include: { refunds: { where: { status: 'PAID' } } },
      }),
    ]);
    const movements: Movement[] = [
      ...invoices.flatMap((invoice) => [
        {
          date: fromDate(invoice.issuedOn!),
          at: invoice.createdAt,
          kind: 'INVOICE' as const,
          reference: invoice.number!,
          currency: invoice.currency,
          amount: invoice.total,
        },
        ...invoice.adjustments.map((a) => ({
          date: zone.format(a.decidedAt!),
          at: a.decidedAt!,
          kind: a.kind,
          reference: a.number ?? invoice.number!,
          currency: invoice.currency,
          amount: a.kind === 'DEBIT' ? a.amount : a.amount.neg(),
        })),
      ]),
      ...payments.flatMap((payment) => [
        {
          date: fromDate(payment.receivedOn),
          at: payment.createdAt,
          kind: 'PAYMENT' as const,
          reference: payment.receiptNumber,
          currency: payment.currency,
          amount: payment.amount.neg(),
        },
        ...payment.refunds.map((refund) => ({
          date: fromDate(refund.paidOn!),
          at: refund.createdAt,
          kind: 'REFUND' as const,
          reference: payment.receiptNumber,
          currency: payment.currency,
          amount: refund.amount,
        })),
      ]),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.at.getTime() - b.at.getTime());

    const currencies = [...new Set(movements.map((m) => m.currency))].sort();
    const running = new Map<string, Amount>(
      currencies.map((currency) => [
        currency,
        sum(
          movements
            .filter((m) => m.currency === currency && m.date < range.from)
            .map((m) => m.amount),
        ),
      ]),
    );
    const opening = new Map(running);
    const entries: StatementEntry[] = movements
      .filter((m) => m.date >= range.from && m.date <= range.to)
      .map((m) => {
        const { amount } = m;
        const balance = (running.get(m.currency) ?? ZERO).add(amount);
        running.set(m.currency, balance);
        return {
          date: m.date,
          kind: m.kind,
          reference: m.reference,
          currency: m.currency,
          amount: money(amount),
          balance: money(balance),
        };
      });
    return {
      resident: `${resident.firstName} ${resident.lastName}`,
      reference: resident.reference,
      from: range.from,
      to: range.to,
      currencies: currencies.map((currency) => ({
        currency,
        opening: money(opening.get(currency)!),
        closing: money(running.get(currency)!),
      })),
      entries,
    };
  }
}
