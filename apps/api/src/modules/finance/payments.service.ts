/**
 * Payments received, how they are applied to invoices, reversals, refunds and gateway
 * notifications. Money is recorded; CareNest never moves it.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { GatewayStatus, PaymentDetail, PaymentEntry, RefundEntry } from '@carenest/types';
import type {
  CheckoutInput,
  FinanceDecisionInput,
  FinanceQuery,
  PaymentAllocationInput,
  PaymentInput,
  PaymentQuery,
  RefundPaymentInput,
  RefundRequestInput,
  ReleaseInput,
} from '@carenest/validation';
import { PAYMENT_METHODS } from '@carenest/validation';
import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { runOnce } from '../../common/idempotency.js';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { RefundStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { todayIn } from '../accommodation/state.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { PaymentProviders } from './gateway.js';
import { type Amount, Decimal, money, postJournal, sum } from './ledger.js';

const include = {
  facility: { select: { id: true, name: true } },
  resident: named,
  allocations: { include: { invoice: { select: { number: true } } } },
  refunds: true,
} satisfies Prisma.PaymentInclude;
type Row = Prisma.PaymentGetPayload<{ include: typeof include }>;

/** What of a payment is neither applied to an invoice nor refunded or awaiting refund. */
export function available(payment: {
  status: string;
  amount: Amount;
  allocations: { amount: Amount }[];
  refunds: { amount: Amount; status: string }[];
}): Amount {
  if (payment.status !== 'RECORDED') return new Decimal(0);
  return payment.amount
    .sub(sum(payment.allocations.map((a) => a.amount)))
    .sub(sum(payment.refunds.filter((r) => r.status !== 'REJECTED').map((r) => r.amount)));
}

export const presentPayment = (row: Row): PaymentEntry => ({
  id: row.id,
  receiptNumber: row.receiptNumber,
  resident: residentName(row.resident),
  facility: row.facility,
  method: row.method,
  amount: money(row.amount),
  currency: row.currency,
  unallocated: money(available(row)),
  receivedOn: fromDate(row.receivedOn),
  reference: row.reference,
  payerName: row.payerName,
  status: row.status,
  version: row.version,
});
export const paymentInclude = include;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
    private readonly providers: PaymentProviders,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Principal, query: PaymentQuery) {
    const where: Prisma.PaymentWhereInput = {
      AND: [
        this.access.billing(actor),
        { method: query.method, residentId: query.residentId },
        query.search
          ? {
              OR: [
                { receiptNumber: contains(query.search) },
                { reference: contains(query.search) },
                { payerName: contains(query.search) },
                { resident: { lastName: contains(query.search) } },
              ],
            }
          : {},
        query.unallocated ? { status: 'RECORDED' } : {},
      ],
    };
    const orderBy = [{ receivedOn: 'desc' as const }, { createdAt: 'desc' as const }];
    if (query.unallocated) {
      const all = await this.prisma.payment.findMany({ where, include, orderBy, take: 2000 });
      const open = all.filter((row) => available(row).gt(0));
      const { skip, take } = pageArgs(query);
      return new Page(open.slice(skip, skip + take).map(presentPayment), open.length, query);
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({ where, include, orderBy, ...pageArgs(query) }),
      this.prisma.payment.count({ where }),
    ]);
    return new Page(rows.map(presentPayment), total, query);
  }

  async detail(actor: Principal, id: string): Promise<PaymentDetail> {
    const row = await this.prisma.payment.findFirst({
      where: { AND: [{ id }, this.access.billing(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Payment not found.');
    const names = await namesOf(
      this.prisma,
      [row.recordedById, row.reversedById].filter((value): value is string => !!value),
    );
    const invoices = [...new Set(row.allocations.map((a) => a.invoiceId))];
    return {
      ...presentPayment(row),
      note: row.note,
      recordedBy: row.recordedById ? names(row.recordedById) : 'Payment gateway',
      reversal:
        row.reversedById && row.reversedAt
          ? {
              by: names(row.reversedById),
              reason: row.reversalReason ?? '',
              at: row.reversedAt.toISOString(),
            }
          : null,
      allocations: invoices
        .map((invoiceId) => {
          const rows = row.allocations.filter((a) => a.invoiceId === invoiceId);
          return {
            invoiceId,
            number: rows[0]!.invoice.number,
            net: sum(rows.map((a) => a.amount)),
          };
        })
        .filter((entry) => !entry.net.isZero())
        .map(({ net, ...entry }) => ({ ...entry, amount: money(net) })),
      history: row.allocations.map((a) => ({
        id: a.id,
        number: a.invoice.number,
        amount: money(a.amount),
        reason: a.reason,
      })),
    };
  }

  /** Applies money from a payment to issued invoices of the same resident and currency. */
  private async apply(
    tx: Prisma.TransactionClient,
    userId: string | null,
    paymentId: string,
    allocations: { invoiceId: string; amount: Amount }[],
  ) {
    if (new Set(allocations.map((a) => a.invoiceId)).size !== allocations.length) {
      throw invalid('allocations', 'List each invoice once.');
    }
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { allocations: true, refunds: true },
    });
    if (sum(allocations.map((a) => a.amount)).gt(available(payment))) {
      throw rule('OVER_ALLOCATION', 'That is more than is left of this payment.');
    }
    for (const { invoiceId, amount } of allocations) {
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, residentId: payment.residentId, status: 'ISSUED' },
      });
      if (!invoice) throw invalid('allocations', 'Choose issued invoices of this resident.');
      if (invoice.currency !== payment.currency) {
        throw invalid('allocations', `That invoice is in ${invoice.currency}.`);
      }
      if (amount.gt(invoice.balance)) {
        throw rule('OVER_ALLOCATION', `${invoice.number} owes ${money(invoice.balance)}.`);
      }
      await tx.paymentAllocation.create({ data: { paymentId, invoiceId, amount, userId } });
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { balance: invoice.balance.sub(amount), version: { increment: 1 } },
      });
    }
  }

  private async create(
    tx: Prisma.TransactionClient,
    data: Omit<Prisma.PaymentUncheckedCreateInput, 'receiptNumber'>,
  ) {
    const payment = await tx.payment.create({
      data: {
        ...data,
        receiptNumber: await nextReference(tx, data.organizationId, 'RCT'),
      },
    });
    await postJournal(
      tx,
      {
        organizationId: payment.organizationId,
        facilityId: payment.facilityId,
        kind: 'PAYMENT',
        sourceId: payment.id,
        occurredOn: payment.receivedOn,
        currency: payment.currency,
        memo: `Receipt ${payment.receiptNumber}`,
        userId: payment.recordedById,
      },
      [
        ['CASH', payment.amount],
        ['RECEIVABLE', payment.amount.neg()],
      ],
    );
    return payment;
  }

  record(actor: Principal, key: string | undefined, input: PaymentInput, meta: RequestMeta) {
    return runOnce(this.prisma, actor.userId, key, 'payment.record', input, async (tx) => {
      const resident = await this.access.resident(tx, actor, input.residentId);
      if (input.receivedOn > todayIn(resident.facility.timezone)) {
        throw invalid('receivedOn', 'Money cannot be received in the future.');
      }
      await this.access.lockAccount(tx, resident.id);
      if (input.reference) {
        await lock(tx, `reference.${resident.organizationId}.${input.reference}`);
        const seen = await tx.payment.findFirst({
          where: {
            organizationId: resident.organizationId,
            method: input.method,
            reference: input.reference,
            status: 'RECORDED',
          },
        });
        if (seen) {
          throw rule(
            'DUPLICATE_PAYMENT',
            `That reference is already recorded as ${seen.receiptNumber}.`,
          );
        }
      }
      const { allocations, ...fields } = input;
      const payment = await this.create(tx, {
        ...fields,
        organizationId: resident.organizationId,
        facilityId: resident.facilityId,
        reference: input.reference ?? null,
        note: input.note ?? null,
        receivedOn: toDate(input.receivedOn),
        recordedById: actor.userId,
      });
      await this.apply(
        tx,
        actor.userId,
        payment.id,
        allocations.map((a) => ({ invoiceId: a.invoiceId, amount: new Decimal(a.amount) })),
      );
      await this.access.record(
        actor,
        'payment.recorded',
        'payment',
        payment.id,
        payment.facilityId,
        meta,
        tx,
      );
      return { id: payment.id, receiptNumber: payment.receiptNumber };
    });
  }

  private async locked(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version?: number,
  ) {
    const found = await tx.payment.findFirst({
      where: { AND: [{ id }, this.access.billing(actor)] },
    });
    if (!found) throw new NotFoundException('Payment not found.');
    await this.access.lockAccount(tx, found.residentId);
    const row = await tx.payment.findUniqueOrThrow({ where: { id }, include });
    if (version !== undefined && row.version !== version) {
      throw new ConflictException(versionConflict());
    }
    return row;
  }

  private bump = (tx: Prisma.TransactionClient, id: string) =>
    tx.payment.update({ where: { id }, data: { version: { increment: 1 } } });

  async allocate(actor: Principal, id: string, input: PaymentAllocationInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, input.version);
      if (row.status !== 'RECORDED') throw rule('REVERSED', 'That payment was reversed.');
      await this.apply(
        tx,
        actor.userId,
        id,
        input.allocations.map((a) => ({
          invoiceId: a.invoiceId,
          amount: new Decimal(a.amount),
        })),
      );
      await this.bump(tx, id);
      await this.access.record(actor, 'payment.allocated', 'payment', id, row.facilityId, meta, tx);
    });
  }

  /** Takes applied money back off an invoice, keeping both steps on record. */
  async release(actor: Principal, id: string, input: ReleaseInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, input.version);
      if (row.status !== 'RECORDED') throw rule('REVERSED', 'That payment was reversed.');
      const applied = sum(
        row.allocations.filter((a) => a.invoiceId === input.invoiceId).map((a) => a.amount),
      );
      if (applied.lt(input.amount)) {
        throw rule('OVER_RELEASE', 'That is more than is applied to the invoice.');
      }
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: input.invoiceId } });
      await tx.paymentAllocation.create({
        data: {
          paymentId: id,
          invoiceId: invoice.id,
          amount: new Decimal(input.amount).neg(),
          reason: input.reason,
          userId: actor.userId,
        },
      });
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { balance: invoice.balance.add(input.amount), version: { increment: 1 } },
      });
      await this.bump(tx, id);
      await this.access.record(actor, 'payment.released', 'payment', id, row.facilityId, meta, tx);
    });
  }

  /** Reverses a payment that did not happen, such as a returned cheque or a keying mistake. */
  async reverse(actor: Principal, id: string, version: number, reason: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, version);
      if (row.status !== 'RECORDED') throw rule('REVERSED', 'That payment was already reversed.');
      if (row.refunds.some((refund) => refund.status !== 'REJECTED')) {
        throw rule('HAS_REFUND', 'A payment with a refund cannot be reversed.');
      }
      await tx.payment.update({
        where: { id },
        data: {
          status: 'REVERSED',
          reversedById: actor.userId,
          reversedAt: new Date(),
          reversalReason: reason,
          version: { increment: 1 },
        },
      });
      for (const invoiceId of new Set(row.allocations.map((a) => a.invoiceId))) {
        const applied = sum(
          row.allocations.filter((a) => a.invoiceId === invoiceId).map((a) => a.amount),
        );
        if (applied.isZero()) continue;
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
        await tx.invoice.update({
          where: { id: invoiceId },
          data: { balance: invoice.balance.add(applied), version: { increment: 1 } },
        });
      }
      await postJournal(
        tx,
        {
          organizationId: row.organizationId,
          facilityId: row.facilityId,
          kind: 'PAYMENT_REVERSAL',
          sourceId: id,
          occurredOn: toDate(await this.access.today(actor)),
          currency: row.currency,
          memo: `Reversal of ${row.receiptNumber}`,
          userId: actor.userId,
        },
        [
          ['CASH', row.amount.neg()],
          ['RECEIVABLE', row.amount],
        ],
      );
      await this.access.record(actor, 'payment.reversed', 'payment', id, row.facilityId, meta, tx);
    });
  }

  // Refunds

  async refunds(actor: Principal, query: FinanceQuery) {
    const where: Prisma.RefundWhereInput = {
      payment: this.access.billing(actor),
      status: query.status as RefundStatus | undefined,
      ...(query.search ? { OR: [{ payment: { receiptNumber: contains(query.search) } }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.refund.findMany({
        where,
        include: { payment: { include: { resident: named } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.refund.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.requestedById, ...(row.decidedById ? [row.decidedById] : [])]),
    );
    const items: RefundEntry[] = rows.map((row) => ({
      id: row.id,
      paymentId: row.paymentId,
      receiptNumber: row.payment.receiptNumber,
      resident: residentName(row.payment.resident),
      amount: money(row.amount),
      currency: row.payment.currency,
      reason: row.reason,
      status: row.status,
      requestedBy: names(row.requestedById),
      requestedByMe: row.requestedById === actor.userId,
      decidedBy: row.decidedById ? names(row.decidedById) : null,
      paidOn: row.paidOn ? fromDate(row.paidOn) : null,
    }));
    return new Page(items, total, query);
  }

  async requestRefund(
    actor: Principal,
    paymentId: string,
    input: RefundRequestInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await this.locked(tx, actor, paymentId);
      if (available(payment).lt(input.amount)) {
        throw rule(
          'NOT_REFUNDABLE',
          'Only money not applied to an invoice can be refunded. Release it first.',
        );
      }
      const refund = await tx.refund.create({
        data: { ...input, paymentId, requestedById: actor.userId },
      });
      await this.access.record(
        actor,
        'refund.requested',
        'refund',
        refund.id,
        payment.facilityId,
        meta,
        tx,
      );
      return { id: refund.id };
    });
  }

  private async refund(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const found = await tx.refund.findFirst({
      where: { id, payment: this.access.billing(actor) },
    });
    if (!found) throw new NotFoundException('Refund not found.');
    const payment = await this.locked(tx, actor, found.paymentId);
    return { refund: await tx.refund.findUniqueOrThrow({ where: { id } }), payment };
  }

  async decideRefund(actor: Principal, id: string, input: FinanceDecisionInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { refund, payment } = await this.refund(tx, actor, id);
      if (refund.requestedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must decide a refund you requested.',
        });
      }
      if (refund.status !== 'REQUESTED') {
        throw rule('ALREADY_DECIDED', 'That refund was already decided.');
      }
      const status = input.approve ? 'APPROVED' : 'REJECTED';
      await tx.refund.update({
        where: { id },
        data: { status, decidedById: actor.userId, decidedAt: new Date() },
      });
      await this.access.record(
        actor,
        'refund.decided',
        'refund',
        id,
        payment.facilityId,
        meta,
        tx,
        { status },
      );
    });
  }

  /** Records that an approved refund has been paid back. */
  async payRefund(actor: Principal, id: string, input: RefundPaymentInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { refund, payment } = await this.refund(tx, actor, id);
      if (refund.status !== 'APPROVED') {
        throw rule('NOT_APPROVED', 'Only an approved refund can be paid.');
      }
      if (input.paidOn > (await this.access.today(actor))) {
        throw invalid('paidOn', 'Choose today or earlier.');
      }
      await tx.refund.update({
        where: { id },
        data: {
          status: 'PAID',
          method: input.method,
          reference: input.reference ?? null,
          paidOn: toDate(input.paidOn),
          paidById: actor.userId,
        },
      });
      await postJournal(
        tx,
        {
          organizationId: payment.organizationId,
          facilityId: payment.facilityId,
          kind: 'REFUND',
          sourceId: id,
          occurredOn: toDate(input.paidOn),
          currency: payment.currency,
          memo: `Refund of ${payment.receiptNumber}`,
          userId: actor.userId,
        },
        [
          ['RECEIVABLE', refund.amount],
          ['CASH', refund.amount.neg()],
        ],
      );
      await this.access.record(actor, 'refund.paid', 'refund', id, payment.facilityId, meta, tx);
    });
  }

  // Gateway

  gateway(): GatewayStatus {
    const provider = this.providers.configured();
    return {
      provider: provider?.name ?? null,
      methods: [...PAYMENT_METHODS, ...(provider ? ['ONLINE'] : [])],
    };
  }

  /** Starts a hosted checkout. The invoice changes only when the provider confirms payment. */
  async checkout(actor: Principal, invoiceId: string, input: CheckoutInput, meta: RequestMeta) {
    const provider = this.providers.configured();
    if (!provider) {
      throw rule('GATEWAY_NOT_CONFIGURED', 'No online payment gateway is configured.');
    }
    const invoice = await this.prisma.invoice.findFirst({
      where: { AND: [{ id: invoiceId }, this.access.billing(actor)] },
    });
    if (!invoice) throw new NotFoundException('Invoice not found.');
    if (invoice.status !== 'ISSUED' || invoice.balance.lt(input.amount)) {
      throw rule('OVER_ALLOCATION', 'That is more than the invoice owes.');
    }
    const id = randomUUID();
    const checkout = await provider.createCheckout({
      reference: id,
      amount: money(new Decimal(input.amount)),
      currency: invoice.currency,
      invoiceNumber: invoice.number!,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentTransaction.create({
        data: {
          id,
          organizationId: invoice.organizationId,
          invoiceId,
          provider: provider.name,
          providerReference: checkout.providerReference,
          amount: input.amount,
          currency: invoice.currency,
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'checkout.started',
        'payment_transaction',
        id,
        invoice.facilityId,
        meta,
        tx,
      );
    });
    return { id, url: checkout.url };
  }

  /** Processes a notification from the provider, once, after its signature is verified. */
  async notify(
    providerName: string,
    rawBody: Buffer | undefined,
    headers: IncomingHttpHeaders,
    meta: RequestMeta,
  ): Promise<{ outcome: string }> {
    const provider = this.providers.find(providerName);
    if (!provider) throw new NotFoundException('No such payment provider.');
    const notice = rawBody ? provider.verify(rawBody, headers) : null;
    if (!notice) {
      throw new UnauthorizedException({
        code: 'SIGNATURE_INVALID',
        message: 'The notification could not be verified.',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `webhook.${provider.name}.${notice.providerReference}`);
      const key = { provider_eventId: { provider: provider.name, eventId: notice.eventId } };
      if (await tx.webhookEvent.findUnique({ where: key })) return { outcome: 'DUPLICATE' };
      const done = async (outcome: string) => {
        await tx.webhookEvent.create({
          data: { provider: provider.name, eventId: notice.eventId, outcome },
        });
        return { outcome };
      };
      const attempt = await tx.paymentTransaction.findUnique({
        where: {
          provider_providerReference: {
            provider: provider.name,
            providerReference: notice.providerReference,
          },
        },
        include: { invoice: true },
      });
      if (!attempt) return done('UNKNOWN_TRANSACTION');
      if (attempt.status !== 'INITIATED') return done('ALREADY_COMPLETED');
      const matches =
        attempt.currency === notice.currency && attempt.amount.eq(new Decimal(notice.amount));
      if (notice.outcome === 'FAILED' || !matches) {
        await tx.paymentTransaction.update({
          where: { id: attempt.id },
          data: {
            status: 'FAILED',
            failureReason: matches
              ? (notice.reason ?? 'Declined').slice(0, 300)
              : 'The confirmed amount did not match the request.',
            completedAt: new Date(),
          },
        });
        return done(matches ? 'FAILED' : 'AMOUNT_MISMATCH');
      }
      const { invoice } = attempt;
      await this.access.lockAccount(tx, invoice.residentId);
      const facility = await tx.facility.findUniqueOrThrow({
        where: { id: invoice.facilityId },
      });
      const payment = await this.create(tx, {
        organizationId: invoice.organizationId,
        facilityId: invoice.facilityId,
        residentId: invoice.residentId,
        method: 'ONLINE',
        amount: attempt.amount,
        currency: attempt.currency,
        receivedOn: toDate(todayIn(facility.timezone)),
        reference: `${provider.name}:${notice.providerReference}`.slice(0, 80),
        payerName: invoice.payerName,
      });
      const current = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
      // Money already received is kept even if the invoice no longer owes it.
      const applied =
        current.status === 'ISSUED' ? Decimal.min(current.balance, attempt.amount) : null;
      if (applied?.gt(0)) {
        await this.apply(tx, null, payment.id, [{ invoiceId: current.id, amount: applied }]);
      }
      await tx.paymentTransaction.update({
        where: { id: attempt.id },
        data: { status: 'SUCCEEDED', paymentId: payment.id, completedAt: new Date() },
      });
      await this.audit.record(
        {
          category: 'FINANCE',
          action: 'payment.confirmed_by_gateway',
          resourceType: 'payment',
          resourceId: payment.id,
          organizationId: invoice.organizationId,
          facilityId: invoice.facilityId,
        },
        meta,
        tx,
      );
      return done('SUCCEEDED');
    });
  }
}
