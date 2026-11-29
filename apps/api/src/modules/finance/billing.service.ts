/** Charges, billing plans and profiles, invoices and adjustments. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BillingProfileEntry,
  ChargeEntry,
  FinanceOptions,
  InvoiceDetail,
  InvoiceEntry,
  InvoiceState,
  MoneyRow,
  PlanEntry,
} from '@carenest/types';
import type {
  AdjustmentInput,
  BillingProfileInput,
  CreateBillingPlanInput,
  CreateChargeInput,
  CreateInvoiceInput,
  FinanceDecisionInput,
  GenerateInvoicesInput,
  InvoiceQuery,
  PaginationQuery,
  UpdateBillingPlanInput,
  UpdateChargeInput,
  UpdateInvoiceInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ChargeCategory } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { OCCUPYING } from '../residents/access.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { type Amount, cents, Decimal, money, postJournal, sum, ZERO } from './ledger.js';

const day = (value: Date | null) => (value ? fromDate(value) : null);
const facility = { select: { id: true, name: true, timezone: true } } as const;

const invoiceInclude = { facility, resident: named } satisfies Prisma.InvoiceInclude;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

export function invoiceState(
  row: { status: string; total: Amount; balance: Amount; dueOn: Date | null },
  today: string,
): InvoiceState {
  if (row.status !== 'ISSUED') return row.status as 'DRAFT' | 'VOID';
  if (row.balance.isZero()) return 'PAID';
  if (row.dueOn && fromDate(row.dueOn) < today) return 'OVERDUE';
  return row.balance.lt(row.total) ? 'PART_PAID' : 'ISSUED';
}

export const byCurrency = (rows: { currency: string; amount: Amount }[]): MoneyRow[] =>
  [...new Set(rows.map((row) => row.currency))].sort().map((currency) => ({
    currency,
    amount: money(sum(rows.filter((row) => row.currency === currency).map((row) => row.amount))),
  }));

interface Line {
  description: string;
  category: ChargeCategory;
  quantity: Amount;
  unitAmount: Amount;
}
const priced = (lines: Line[]) =>
  lines.map((line, position) => ({
    ...line,
    position,
    amount: cents(line.quantity.mul(line.unitAmount)),
  }));

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
  ) {}

  async options(actor: Principal): Promise<FinanceOptions> {
    const facilities = await ownFacilities(this.prisma, actor);
    const organizationId = organizationOf(actor);
    const books = this.access.seesBooks(actor);
    const [residents, suppliers, orders] = await Promise.all([
      this.prisma.resident.findMany({
        where: this.access.residents(actor),
        select: { ...named.select, reference: true, facilityId: true, status: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 2000,
      }),
      books
        ? this.prisma.supplier.findMany({
            where: { organizationId },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : [],
      books
        ? this.prisma.purchaseOrder.findMany({
            where: {
              ...this.access.place(actor),
              status: { in: ['APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] },
            },
            select: { id: true, reference: true, supplierId: true, facilityId: true },
            orderBy: { createdAt: 'desc' },
            take: 500,
          })
        : [],
    ]);
    return {
      facilities: facilities.map(({ id, name, today }) => ({ id, name, today })),
      residents: residents.map((row) => ({
        ...residentName(row),
        reference: row.reference,
        facilityId: row.facilityId,
        current: (OCCUPYING as readonly string[]).includes(row.status),
      })),
      suppliers,
      orders,
    };
  }

  // Charges and plans

  async charges(actor: Principal): Promise<ChargeEntry[]> {
    const rows = await this.prisma.serviceCharge.findMany({
      where: { organizationId: organizationOf(actor) },
      orderBy: [{ active: 'desc' }, { code: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      unitAmount: money(row.unitAmount),
      currency: row.currency,
      active: row.active,
      version: row.version,
    }));
  }

  async createCharge(actor: Principal, input: CreateChargeInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.serviceCharge.create({
        data: { ...input, code: input.code.toUpperCase(), organizationId: organizationOf(actor) },
      });
      await this.access.record(actor, 'charge.created', 'service_charge', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updateCharge(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateChargeInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.serviceCharge.findFirst({
        where: { id, organizationId: organizationOf(actor) },
        include: { planLines: { take: 1 } },
      });
      if (!found) throw new NotFoundException('Charge not found.');
      if (found.currency !== input.currency && found.planLines.length > 0) {
        throw rule('CURRENCY_IN_USE', 'Billing plans use this charge in its currency.');
      }
      const changed = await tx.serviceCharge.updateMany({
        where: { id, version },
        data: { ...input, code: input.code.toUpperCase(), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.access.record(actor, 'charge.updated', 'service_charge', id, null, meta, tx);
    });
  }

  async plans(actor: Principal): Promise<PlanEntry[]> {
    const rows = await this.prisma.billingPlan.findMany({
      where: { organizationId: organizationOf(actor) },
      include: {
        lines: { include: { charge: true } },
        _count: { select: { profiles: { where: { active: true } } } },
      },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      currency: row.currency,
      lines: row.lines.map((line) => ({
        chargeId: line.chargeId,
        name: line.charge.name,
        quantity: money(line.quantity),
        unitAmount: money(line.charge.unitAmount),
      })),
      total: money(sum(row.lines.map((line) => cents(line.quantity.mul(line.charge.unitAmount))))),
      residents: row._count.profiles,
      active: row.active,
      version: row.version,
    }));
  }

  private async assertCharges(
    tx: Prisma.TransactionClient,
    organizationId: string,
    input: CreateBillingPlanInput,
  ) {
    const ids = input.lines.map((line) => line.chargeId);
    if (new Set(ids).size !== ids.length) throw invalid('lines', 'List each charge once.');
    const found = await tx.serviceCharge.count({
      where: { id: { in: ids }, organizationId, currency: input.currency },
    });
    if (found !== ids.length) {
      throw invalid('lines', 'Choose charges in the currency of the plan.');
    }
  }

  async createPlan(actor: Principal, input: CreateBillingPlanInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      await this.assertCharges(tx, organizationId, input);
      const row = await tx.billingPlan.create({
        data: {
          organizationId,
          name: input.name,
          currency: input.currency,
          lines: { create: input.lines },
        },
      });
      await this.access.record(actor, 'plan.created', 'billing_plan', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updatePlan(
    actor: Principal,
    id: string,
    { version, lines, ...input }: UpdateBillingPlanInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      const found = await tx.billingPlan.findFirst({
        where: { id, organizationId },
        include: { profiles: { take: 1 } },
      });
      if (!found) throw new NotFoundException('Billing plan not found.');
      if (found.currency !== input.currency && found.profiles.length > 0) {
        throw rule('CURRENCY_IN_USE', 'Residents are billed on this plan in its currency.');
      }
      await this.assertCharges(tx, organizationId, { ...input, lines });
      const changed = await tx.billingPlan.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await tx.billingPlanLine.deleteMany({ where: { planId: id } });
      await tx.billingPlanLine.createMany({
        data: lines.map((line) => ({ ...line, planId: id })),
      });
      await this.access.record(actor, 'plan.updated', 'billing_plan', id, null, meta, tx);
    });
  }

  // Accounts and profiles

  async profiles(actor: Principal, query: PaginationQuery) {
    const where: Prisma.ResidentWhereInput = {
      AND: [
        this.access.residents(actor),
        // Prospective residents without a profile are not billed yet.
        { OR: [{ status: { not: 'PENDING_ADMISSION' } }, { billingProfiles: { some: {} } }] },
        query.search
          ? {
              OR: [
                { firstName: contains(query.search) },
                { lastName: contains(query.search) },
                { reference: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resident.findMany({
        where,
        select: {
          ...named.select,
          reference: true,
          status: true,
          facility,
          billingProfiles: { include: { plan: true } },
          invoices: { where: { status: 'ISSUED', balance: { gt: 0 } } },
          payments: {
            where: { status: 'RECORDED' },
            include: { allocations: true, refunds: { where: { status: 'PAID' } } },
          },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.resident.count({ where }),
    ]);
    const items: BillingProfileEntry[] = rows.map((row) => {
      const profile = row.billingProfiles[0];
      return {
        id: row.id,
        resident: residentName(row),
        reference: row.reference,
        facility: { id: row.facility.id, name: row.facility.name },
        current: (OCCUPYING as readonly string[]).includes(row.status),
        profile: profile
          ? {
              planId: profile.planId,
              planName: profile.plan?.name ?? null,
              currency: profile.currency,
              payerName: profile.payerName,
              payerEmail: profile.payerEmail,
              payerAddress: profile.payerAddress,
              chargeRoom: profile.chargeRoom,
              discountPercent: money(profile.discountPercent),
              discountNote: profile.discountNote,
              dueDays: profile.dueDays,
              active: profile.active,
              version: profile.version,
            }
          : null,
        outstanding: byCurrency(
          row.invoices.map((invoice) => ({
            currency: invoice.currency,
            amount: invoice.balance,
          })),
        ),
        unallocated: byCurrency(
          row.payments
            .map((payment) => ({
              currency: payment.currency,
              amount: payment.amount
                .sub(sum(payment.allocations.map((a) => a.amount)))
                .sub(sum(payment.refunds.map((r) => r.amount))),
            }))
            .filter((entry) => !entry.amount.isZero()),
        ),
      };
    });
    return new Page(items, total, query);
  }

  async saveProfile(
    actor: Principal,
    residentId: string,
    { version, ...input }: BillingProfileInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const resident = await this.access.resident(tx, actor, residentId);
      await this.access.lockAccount(tx, residentId);
      if (input.planId) {
        const plan = await tx.billingPlan.findFirst({
          where: { id: input.planId, organizationId: resident.organizationId },
        });
        if (!plan) throw invalid('planId', 'Choose a billing plan.');
        if (plan.currency !== input.currency) {
          throw invalid('currency', `That plan is in ${plan.currency}.`);
        }
      }
      const found = await tx.billingProfile.findUnique({ where: { residentId } });
      if ((found?.version ?? 0) !== version) throw new ConflictException(versionConflict());
      const data = { ...input, planId: input.planId ?? null };
      await tx.billingProfile.upsert({
        where: { residentId },
        create: { ...data, residentId },
        update: { ...data, version: { increment: 1 } },
      });
      await this.access.record(
        actor,
        'billing_profile.saved',
        'billing_profile',
        residentId,
        resident.facilityId,
        meta,
        tx,
      );
    });
  }

  // Invoices

  private present(rows: InvoiceRow[]): InvoiceEntry[] {
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      resident: residentName(row.resident),
      facility: { id: row.facility.id, name: row.facility.name },
      state: invoiceState(
        row,
        new Intl.DateTimeFormat('en-CA', { timeZone: row.facility.timezone }).format(new Date()),
      ),
      currency: row.currency,
      total: money(row.total),
      balance: money(row.balance),
      recurringMonth: day(row.recurringMonth)?.slice(0, 7) ?? null,
      issuedOn: day(row.issuedOn),
      dueOn: day(row.dueOn),
      payerName: row.payerName,
      version: row.version,
    }));
  }

  async invoices(actor: Principal, query: InvoiceQuery) {
    const today = toDate(await this.access.today(actor));
    const { state } = query;
    const where: Prisma.InvoiceWhereInput = {
      AND: [
        this.access.billing(actor),
        { residentId: query.residentId },
        state === 'DRAFT' ? { status: 'DRAFT' } : {},
        state === 'VOID' ? { status: 'VOID' } : {},
        state === 'OUTSTANDING' ? { status: 'ISSUED', balance: { gt: 0 } } : {},
        state === 'OVERDUE' ? { status: 'ISSUED', balance: { gt: 0 }, dueOn: { lt: today } } : {},
        state === 'PAID' ? { status: 'ISSUED', balance: 0 } : {},
        query.search
          ? {
              OR: [
                { number: contains(query.search) },
                { payerName: contains(query.search) },
                { resident: { firstName: contains(query.search) } },
                { resident: { lastName: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        include: invoiceInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return new Page(this.present(rows), total, query);
  }

  async invoice(actor: Principal, id: string): Promise<InvoiceDetail> {
    const row = await this.prisma.invoice.findFirst({
      where: { AND: [{ id }, this.access.billing(actor)] },
      include: {
        ...invoiceInclude,
        resident: { select: { ...named.select, reference: true } },
        lines: { orderBy: { position: 'asc' } },
        adjustments: { orderBy: { createdAt: 'asc' } },
        allocations: { include: { payment: true }, orderBy: { createdAt: 'asc' } },
        transactions: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!row) throw new NotFoundException('Invoice not found.');
    const [entry] = this.present([row]);
    const names = await namesOf(this.prisma, [
      row.createdById,
      ...(row.issuedById ? [row.issuedById] : []),
      ...row.adjustments.flatMap((a) => [
        a.proposedById,
        ...(a.decidedById ? [a.decidedById] : []),
      ]),
    ]);
    return {
      ...entry!,
      residentReference: row.resident.reference,
      payerAddress: row.payerAddress,
      note: row.note,
      dueDays: row.dueDays,
      voidReason: row.voidReason,
      createdBy: names(row.createdById),
      issuedBy: row.issuedById ? names(row.issuedById) : null,
      lines: row.lines.map((line) => ({
        description: line.description,
        category: line.category,
        quantity: money(line.quantity),
        unitAmount: money(line.unitAmount),
        amount: money(line.amount),
      })),
      adjustments: row.adjustments.map((a) => ({
        id: a.id,
        kind: a.kind,
        amount: money(a.amount),
        reason: a.reason,
        status: a.status,
        proposedBy: names(a.proposedById),
        proposedByMe: a.proposedById === actor.userId,
        decidedBy: a.decidedById ? names(a.decidedById) : null,
      })),
      payments: row.allocations
        .filter((a) => a.payment.status === 'RECORDED')
        .map((a) => ({
          paymentId: a.paymentId,
          receiptNumber: a.payment.receiptNumber,
          amount: money(a.amount),
          at: a.createdAt.toISOString(),
        })),
      transactions: row.transactions.map((t) => ({
        id: t.id,
        provider: t.provider,
        amount: money(t.amount),
        status: t.status,
        at: t.createdAt.toISOString(),
      })),
    };
  }

  private lines(input: CreateInvoiceInput['lines']) {
    const lines = priced(
      input.map((line) => ({
        description: line.description,
        category: line.category,
        quantity: new Decimal(line.quantity),
        unitAmount: new Decimal(line.unitAmount),
      })),
    );
    const total = sum(lines.map((line) => line.amount));
    if (total.isNegative()) throw invalid('lines', 'Discounts exceed the charges.');
    return { lines, total };
  }

  async createInvoice(actor: Principal, input: CreateInvoiceInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const resident = await this.access.resident(tx, actor, input.residentId);
      const { lines, total } = this.lines(input.lines);
      const row = await tx.invoice.create({
        data: {
          organizationId: resident.organizationId,
          facilityId: resident.facilityId,
          residentId: resident.id,
          currency: input.currency,
          payerName: input.payerName,
          payerAddress: input.payerAddress ?? null,
          note: input.note ?? null,
          dueDays: input.dueDays,
          total,
          createdById: actor.userId,
          lines: { create: lines },
        },
      });
      await this.access.record(
        actor,
        'invoice.drafted',
        'invoice',
        row.id,
        row.facilityId,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  /** An invoice in reach, with its account locked, at the version the caller saw. */
  async locked(tx: Prisma.TransactionClient, actor: Principal, id: string, version?: number) {
    const where = { AND: [{ id }, this.access.billing(actor)] };
    const found = await tx.invoice.findFirst({ where });
    if (!found) throw new NotFoundException('Invoice not found.');
    await this.access.lockAccount(tx, found.residentId);
    const row = await tx.invoice.findUniqueOrThrow({
      where: { id },
      include: { facility: { select: { timezone: true } } },
    });
    if (version !== undefined && row.version !== version) {
      throw new ConflictException(versionConflict());
    }
    return row;
  }

  async updateInvoice(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateInvoiceInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, version);
      if (row.status !== 'DRAFT') {
        throw rule('INVOICE_FIXED', 'Only a draft can be edited. Adjust an issued invoice.');
      }
      const { lines, total } = this.lines(input.lines);
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceLine.createMany({
        data: lines.map((line) => ({ ...line, invoiceId: id })),
      });
      await tx.invoice.update({
        where: { id },
        data: {
          payerName: input.payerName,
          payerAddress: input.payerAddress ?? null,
          note: input.note ?? null,
          dueDays: input.dueDays,
          total,
          version: { increment: 1 },
        },
      });
      await this.access.record(actor, 'invoice.updated', 'invoice', id, row.facilityId, meta, tx);
    });
  }

  /**
   * Drafts the month's invoice for each resident of a facility with an active billing profile.
   * A whole month is charged; drafts are checked, and edited if needed, before they are issued.
   */
  async generate(actor: Principal, input: GenerateInvoicesInput, meta: RequestMeta) {
    return this.prisma.$transaction(
      async (tx) => {
        const place = await ownFacility(tx, actor, input.facilityId);
        const first = `${input.month}-01`;
        const last = addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);
        if (first > place.today) throw invalid('month', 'That month has not started.');
        await lock(tx, `invoices.${place.id}.${input.month}`);
        const residents = await tx.resident.findMany({
          where: {
            AND: [
              this.access.residents(actor),
              {
                facilityId: place.id,
                billingProfiles: { some: { active: true } },
                admittedOn: { lte: toDate(last) },
                OR: [{ status: { in: [...OCCUPYING] } }, { endedOn: { gte: toDate(first) } }],
                invoices: {
                  none: { recurringMonth: toDate(first), status: { not: 'VOID' } },
                },
              },
            ],
          },
          include: {
            billingProfiles: {
              include: { plan: { include: { lines: { include: { charge: true } } } } },
            },
            bedAllocations: {
              where: {
                startsOn: { lte: toDate(last) },
                OR: [{ endsOn: null }, { endsOn: { gt: toDate(first) } }],
              },
              orderBy: { startsOn: 'desc' },
              take: 1,
              include: { bed: { include: { room: { include: { roomType: true } } } } },
            },
          },
        });
        let created = 0;
        const skipped: string[] = [];
        for (const resident of residents) {
          const profile = resident.billingProfiles[0]!;
          const lines: Line[] = (profile.plan?.lines ?? []).map((line) => ({
            description: line.charge.name,
            category: line.charge.category,
            quantity: line.quantity,
            unitAmount: line.charge.unitAmount,
          }));
          const room = resident.bedAllocations[0]?.bed.room;
          if (profile.chargeRoom) {
            const type = room?.roomType;
            if (type?.monthlyRate?.gt(0) && type.currency === profile.currency) {
              lines.push({
                description: `Accommodation: ${type.name}, room ${room!.number}`,
                category: 'ACCOMMODATION',
                quantity: new Decimal(1),
                unitAmount: type.monthlyRate,
              });
            } else {
              // Billing an incomplete invoice would be worse than billing none.
              skipped.push(
                `${resident.firstName} ${resident.lastName}: no room rate in ${profile.currency}`,
              );
              continue;
            }
          }
          const gross = sum(lines.map((line) => cents(line.quantity.mul(line.unitAmount))));
          const discount = cents(gross.mul(profile.discountPercent).div(100));
          if (discount.gt(0)) {
            lines.push({
              description: `Discount ${money(profile.discountPercent)}%${
                profile.discountNote ? `: ${profile.discountNote}` : ''
              }`.slice(0, 200),
              category: 'OTHER',
              quantity: new Decimal(1),
              unitAmount: discount.neg(),
            });
          }
          const total = gross.sub(discount);
          if (!total.gt(0)) {
            skipped.push(`${resident.firstName} ${resident.lastName}: nothing to charge`);
            continue;
          }
          const row = await tx.invoice.create({
            data: {
              organizationId: place.organizationId,
              facilityId: place.id,
              residentId: resident.id,
              currency: profile.currency,
              recurringMonth: toDate(first),
              payerName: profile.payerName,
              payerAddress: profile.payerAddress,
              note: `Charges for ${input.month}`,
              dueDays: profile.dueDays,
              total,
              createdById: actor.userId,
              lines: { create: priced(lines) },
            },
          });
          await this.access.record(actor, 'invoice.drafted', 'invoice', row.id, place.id, meta, tx);
          created += 1;
        }
        return { created, skipped };
      },
      { timeout: 30_000 },
    );
  }

  async issue(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, version);
      if (row.status !== 'DRAFT') throw rule('NOT_DRAFT', 'Only a draft can be issued.');
      if (!row.total.gt(0)) throw rule('NOTHING_OWED', 'An invoice must charge something.');
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: row.facility.timezone,
      }).format(new Date());
      const number = await nextReference(tx, row.organizationId, 'INV');
      await tx.invoice.update({
        where: { id },
        data: {
          status: 'ISSUED',
          number,
          issuedOn: toDate(today),
          dueOn: toDate(addDays(today, row.dueDays)),
          issuedById: actor.userId,
          balance: row.total,
          version: { increment: 1 },
        },
      });
      await postJournal(
        tx,
        {
          organizationId: row.organizationId,
          facilityId: row.facilityId,
          kind: 'INVOICE',
          sourceId: id,
          occurredOn: toDate(today),
          currency: row.currency,
          memo: `Invoice ${number}`,
          userId: actor.userId,
        },
        [
          ['RECEIVABLE', row.total],
          ['REVENUE', row.total.neg()],
        ],
      );
      await this.access.record(actor, 'invoice.issued', 'invoice', id, row.facilityId, meta, tx);
    });
  }

  /** Discards a draft, or voids an issued invoice that nothing has been applied to. */
  async voidInvoice(
    actor: Principal,
    id: string,
    version: number,
    reason: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id, version);
      if (row.status === 'VOID') throw rule('ALREADY_VOID', 'That invoice is already void.');
      if (row.status === 'ISSUED') {
        const adjusted = await tx.financialAdjustment.count({
          where: { invoiceId: id, status: 'APPROVED' },
        });
        // Untouched means the whole total is still owed.
        if (adjusted || !row.balance.eq(row.total)) {
          throw rule(
            'INVOICE_IN_USE',
            'Money or adjustments are applied. Release them, or credit the invoice instead.',
          );
        }
      }
      await tx.financialAdjustment.updateMany({
        where: { invoiceId: id, status: 'PROPOSED' },
        data: { status: 'REJECTED', decidedById: actor.userId, decidedAt: new Date() },
      });
      await tx.invoice.update({
        where: { id },
        data: {
          status: 'VOID',
          balance: ZERO,
          voidedById: actor.userId,
          voidReason: reason,
          version: { increment: 1 },
        },
      });
      if (row.status === 'ISSUED') {
        await postJournal(
          tx,
          {
            organizationId: row.organizationId,
            facilityId: row.facilityId,
            kind: 'INVOICE_VOID',
            sourceId: id,
            occurredOn: toDate(await this.access.today(actor)),
            currency: row.currency,
            memo: `Void ${row.number}`,
            userId: actor.userId,
          },
          [
            ['RECEIVABLE', row.total.neg()],
            ['REVENUE', row.total],
          ],
        );
      }
      await this.access.record(actor, 'invoice.voided', 'invoice', id, row.facilityId, meta, tx);
    });
  }

  // Adjustments

  async propose(actor: Principal, invoiceId: string, input: AdjustmentInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, invoiceId);
      if (row.status !== 'ISSUED') {
        throw rule('NOT_ISSUED', 'Only an issued invoice is adjusted.');
      }
      if (input.kind !== 'DEBIT' && row.balance.lt(input.amount)) {
        throw rule('TOO_LARGE', 'That is more than is still owed.');
      }
      const adjustment = await tx.financialAdjustment.create({
        data: { ...input, invoiceId, proposedById: actor.userId },
      });
      await this.access.record(
        actor,
        'adjustment.proposed',
        'adjustment',
        adjustment.id,
        row.facilityId,
        meta,
        tx,
      );
      return { id: adjustment.id };
    });
  }

  async decide(actor: Principal, id: string, input: FinanceDecisionInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.financialAdjustment.findFirst({
        where: { id, invoice: this.access.billing(actor) },
      });
      if (!found) throw new NotFoundException('Adjustment not found.');
      const row = await this.locked(tx, actor, found.invoiceId);
      const adjustment = await tx.financialAdjustment.findUniqueOrThrow({ where: { id } });
      if (adjustment.proposedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must decide an adjustment you proposed.',
        });
      }
      if (adjustment.status !== 'PROPOSED') {
        throw rule('ALREADY_DECIDED', 'That adjustment was already decided.');
      }
      const { amount, kind } = adjustment;
      if (input.approve) {
        if (row.status !== 'ISSUED') throw rule('NOT_ISSUED', 'The invoice is not in force.');
        if (kind !== 'DEBIT' && row.balance.lt(amount)) {
          throw rule('TOO_LARGE', 'That is more than is still owed.');
        }
      }
      await tx.financialAdjustment.update({
        where: { id },
        data: {
          status: input.approve ? 'APPROVED' : 'REJECTED',
          decidedById: actor.userId,
          decidedAt: new Date(),
        },
      });
      if (input.approve) {
        const change = kind === 'DEBIT' ? amount : amount.neg();
        await tx.invoice.update({
          where: { id: row.id },
          data: { balance: row.balance.add(change), version: { increment: 1 } },
        });
        await postJournal(
          tx,
          {
            organizationId: row.organizationId,
            facilityId: row.facilityId,
            kind: 'ADJUSTMENT',
            sourceId: id,
            occurredOn: toDate(await this.access.today(actor)),
            currency: row.currency,
            memo: `${kind === 'WRITE_OFF' ? 'Write-off' : kind === 'DEBIT' ? 'Debit' : 'Credit'} on ${row.number}`,
            userId: actor.userId,
          },
          [
            ['RECEIVABLE', change],
            [kind === 'WRITE_OFF' ? 'BAD_DEBT' : 'REVENUE', change.neg()],
          ],
        );
      }
      await this.access.record(
        actor,
        'adjustment.decided',
        'adjustment',
        id,
        row.facilityId,
        meta,
        tx,
        { status: input.approve ? 'APPROVED' : 'REJECTED' },
      );
    });
  }
}
