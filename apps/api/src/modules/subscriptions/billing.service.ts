/**
 * What organizations owe for their subscription. Amounts are the plan's monthly price, with no
 * part-month charging. Being unpaid never blocks sign-in or records.
 */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PlatformInvoiceEntry } from '@carenest/types';
import type { PlatformInvoiceInput, PlatformPaymentInput } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { lock } from '../residents/facility.js';
import { fromDate, nextReference, toDate } from '../residents/records.js';
import { GRACE_DAYS } from './limits.js';

const GRACE_KEY = 'subscription.graceDays';
const today = () => new Date().toISOString().slice(0, 10);

/** The day before the same day of the following month; a short month ends at its own end. */
export function periodEnd(start: string): string {
  const [year = 0, month = 1, date = 1] = start.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, month, Math.min(date, last))).toISOString().slice(0, 10);
  return addDays(next, -1);
}

const invoiceInclude = {
  plan: { select: { name: true } },
  payments: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PlatformInvoiceInclude;
type InvoiceRow = Prisma.PlatformInvoiceGetPayload<{ include: typeof invoiceInclude }>;

const paidOf = (row: InvoiceRow) =>
  row.payments
    .filter((payment) => !payment.reversedAt)
    .reduce((total, payment) => total.add(payment.amount), new Prisma.Decimal(0));

const toEntry = (row: InvoiceRow): PlatformInvoiceEntry => ({
  id: row.id,
  number: row.number,
  plan: row.plan.name,
  periodStart: fromDate(row.periodStart),
  periodEnd: fromDate(row.periodEnd),
  amount: row.amount.toFixed(2),
  paid: paidOf(row).toFixed(2),
  currency: row.currency,
  state: row.status === 'ISSUED' && fromDate(row.dueOn) < today() ? 'OVERDUE' : row.status,
  dueOn: fromDate(row.dueOn),
  payments: row.payments.map((payment) => ({
    id: payment.id,
    amount: payment.amount.toFixed(2),
    method: payment.method,
    reference: payment.reference,
    receivedOn: fromDate(payment.receivedOn),
    reversedReason: payment.reversedReason,
  })),
});

@Injectable()
export class PlatformBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async graceDays(): Promise<number> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: GRACE_KEY } });
    const value = (row?.value as { days?: unknown } | undefined)?.days;
    return typeof value === 'number' ? value : GRACE_DAYS;
  }

  async saveGraceDays(actor: Principal, days: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const data = { value: { days }, updatedById: actor.userId };
      await tx.platformSetting.upsert({
        where: { key: GRACE_KEY },
        create: { key: GRACE_KEY, ...data },
        update: data,
      });
      await this.record(actor, 'subscription.grace_changed', 'setting', GRACE_KEY, meta, tx);
    });
  }

  async invoices(organizationId: string): Promise<PlatformInvoiceEntry[]> {
    const rows = await this.prisma.platformInvoice.findMany({
      where: { organizationId },
      include: invoiceInclude,
      orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return rows.map(toEntry);
  }

  /** One month of the current plan. A plan changed since applies from the next invoice. */
  async raise(
    actor: Principal,
    organizationId: string,
    input: PlatformInvoiceInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `platform.${organizationId}`);
      const current = await tx.organizationSubscription.findFirst({
        where: { organizationId, supersededAt: null },
        include: { plan: true },
      });
      if (!current || current.status !== 'ACTIVE') {
        throw refuse('NOT_ACTIVE', 'Only an active subscription is billed.');
      }
      if (!current.plan.monthlyPrice.gt(0)) {
        throw refuse('FREE_PLAN', 'That plan has no price.');
      }
      const end = periodEnd(input.periodStart);
      const overlapping = await tx.platformInvoice.count({
        where: {
          organizationId,
          status: { not: 'VOID' },
          periodStart: { lte: toDate(end) },
          periodEnd: { gte: toDate(input.periodStart) },
        },
      });
      if (overlapping) throw refuse('PERIOD_BILLED', 'Part of that month is already billed.');
      const issued = today();
      const row = await tx.platformInvoice.create({
        data: {
          organizationId,
          planId: current.planId,
          number: await nextReference(tx, organizationId, 'SUB'),
          periodStart: toDate(input.periodStart),
          periodEnd: toDate(end),
          amount: current.plan.monthlyPrice,
          currency: current.plan.currency,
          issuedOn: toDate(issued),
          dueOn: toDate(addDays(issued, input.dueDays)),
          createdById: actor.userId,
        },
      });
      await this.record(
        actor,
        'subscription.invoiced',
        'platform_invoice',
        row.id,
        meta,
        tx,
        organizationId,
      );
      return { id: row.id };
    });
  }

  private async locked(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.platformInvoice.findUnique({ where: { id } });
    if (!found) throw new NotFoundException('Invoice not found.');
    await lock(tx, `platform.${found.organizationId}`);
    return tx.platformInvoice.findUniqueOrThrow({ where: { id }, include: invoiceInclude });
  }

  async pay(actor: Principal, id: string, input: PlatformPaymentInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      if (row.status !== 'ISSUED') throw refuse('NOT_OWED', 'Nothing is owed on that invoice.');
      const amount = new Prisma.Decimal(input.amount);
      const owed = row.amount.sub(paidOf(row));
      if (!amount.gt(0) || amount.gt(owed)) {
        throw refuse('TOO_LARGE', 'That is not an amount still owed.');
      }
      if (input.receivedOn > today()) throw refuse('FUTURE', 'Money cannot be received later.');
      await tx.platformPayment.create({
        data: {
          invoiceId: id,
          amount,
          method: input.method,
          reference: input.reference ?? null,
          receivedOn: toDate(input.receivedOn),
          recordedById: actor.userId,
        },
      });
      if (amount.eq(owed)) {
        await tx.platformInvoice.update({ where: { id }, data: { status: 'PAID' } });
      }
      await this.record(
        actor,
        'subscription.payment_recorded',
        'platform_invoice',
        id,
        meta,
        tx,
        row.organizationId,
      );
    });
  }

  async reverse(actor: Principal, paymentId: string, reason: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.platformPayment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new NotFoundException('Payment not found.');
      const row = await this.locked(tx, payment.invoiceId);
      const changed = await tx.platformPayment.updateMany({
        where: { id: paymentId, reversedAt: null },
        data: { reversedAt: new Date(), reversedReason: reason },
      });
      if (changed.count !== 1) throw refuse('ALREADY_REVERSED', 'That payment was reversed.');
      await tx.platformInvoice.update({ where: { id: row.id }, data: { status: 'ISSUED' } });
      await this.record(
        actor,
        'subscription.payment_reversed',
        'platform_invoice',
        row.id,
        meta,
        tx,
        row.organizationId,
      );
    });
  }

  async void(actor: Principal, id: string, reason: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, id);
      if (row.status === 'VOID') throw refuse('ALREADY_VOID', 'That invoice is already void.');
      if (!paidOf(row).isZero()) {
        throw refuse('INVOICE_IN_USE', 'Reverse the payments first.');
      }
      await tx.platformInvoice.update({
        where: { id },
        data: { status: 'VOID', voidReason: reason },
      });
      await this.record(
        actor,
        'subscription.invoice_voided',
        'platform_invoice',
        id,
        meta,
        tx,
        row.organizationId,
      );
    });
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    organizationId?: string,
  ) {
    return this.audit.record(
      {
        category: 'PLATFORM',
        action,
        resourceType,
        resourceId,
        organizationId,
        ...this.audit.actor(actor),
      },
      meta,
      tx,
    );
  }
}

const refuse = (code: string, message: string) => new ConflictException({ code, message });
