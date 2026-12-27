/** Supplier invoices and payments, expenses, the ledger and reconciliation. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ExpenseEntry,
  JournalEntry,
  ReconciliationEntry,
  SupplierInvoiceEntry,
  UnreconciledEntry,
} from '@carenest/types';
import type {
  ApprovePayableInput,
  DecideExpenseInput,
  ExpenseInput,
  FinanceQuery,
  PayExpenseInput,
  ReconciliationInput,
  ReconciliationQuery,
  SupplierInvoiceInput,
  SupplierPaymentInput,
  VoidPayableInput,
} from '@carenest/validation';
import { runOnce } from '../../common/idempotency.js';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ExpenseStatus, PayableStatus } from '../../generated/prisma/enums.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  addRecordDocument,
  archiveRecordDocument,
  findRecordDocument,
  listRecordDocuments,
  readRecordDocument,
  type RecordFile,
} from '../documents/record-documents.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock, organizationOf, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { Decimal, money, postJournal, sum } from './ledger.js';

const facility = { select: { id: true, name: true, timezone: true } } as const;
const payableInclude = {
  facility,
  supplier: { select: { id: true, name: true } },
  order: { include: { lines: true } },
  payments: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.SupplierInvoiceInclude;

const ownRecord = (message: string) => new ForbiddenException({ code: 'OWN_RECORD', message });

/** What has actually arrived on an order, at the ordered prices. */
const receivedValue = (lines: { received: Prisma.Decimal; unitPrice: Prisma.Decimal }[]) =>
  sum(lines.map((line) => line.received.mul(line.unitPrice).toDecimalPlaces(2)));

@Injectable()
export class PayablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
    private readonly storage: StorageService,
  ) {}

  // Supplier invoices

  async supplierInvoices(actor: Principal, query: FinanceQuery) {
    const today = await this.access.today(actor);
    const where: Prisma.SupplierInvoiceWhereInput = {
      ...this.access.place(actor),
      status: query.status as PayableStatus | undefined,
      ...(query.search
        ? {
            OR: [
              { number: contains(query.search) },
              { supplier: { name: contains(query.search) } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplierInvoice.findMany({
        where,
        include: payableInclude,
        orderBy: [{ dueOn: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.supplierInvoice.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.recordedById, ...(row.approvedById ? [row.approvedById] : [])]),
    );
    const items: SupplierInvoiceEntry[] = rows.map((row) => {
      const paid = sum(row.payments.map((payment) => payment.amount));
      const state =
        row.status !== 'APPROVED'
          ? row.status
          : paid.gte(row.amount)
            ? 'PAID'
            : fromDate(row.dueOn) < today
              ? 'OVERDUE'
              : paid.isZero()
                ? 'APPROVED'
                : 'PART_PAID';
      return {
        id: row.id,
        facility: { id: row.facility.id, name: row.facility.name },
        supplier: row.supplier,
        order: row.order
          ? {
              id: row.order.id,
              reference: row.order.reference,
              received: money(receivedValue(row.order.lines)),
            }
          : null,
        number: row.number,
        invoicedOn: fromDate(row.invoicedOn),
        dueOn: fromDate(row.dueOn),
        amount: money(row.amount),
        paid: money(paid),
        currency: row.currency,
        note: row.approvalNote ?? row.note,
        state,
        recordedBy: names(row.recordedById),
        recordedByMe: row.recordedById === actor.userId,
        approvedBy: row.approvedById ? names(row.approvedById) : null,
        approvedByMe: row.approvedById === actor.userId,
        payments: row.payments.map((payment) => ({
          id: payment.id,
          amount: money(payment.amount),
          method: payment.method,
          paidOn: fromDate(payment.paidOn),
        })),
        version: row.version,
      };
    });
    return new Page(items, total, query);
  }

  async recordSupplierInvoice(actor: Principal, input: SupplierInvoiceInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const supplier = await tx.supplier.findFirst({
        where: { id: input.supplierId, organizationId: place.organizationId },
      });
      if (!supplier) throw invalid('supplierId', 'Choose a supplier.');
      if (input.orderId) {
        const order = await tx.purchaseOrder.findFirst({
          where: { id: input.orderId, facilityId: place.id, supplierId: supplier.id },
        });
        if (!order || order.status === 'DRAFT' || order.status === 'CANCELLED') {
          throw invalid('orderId', 'Choose an approved order from this supplier.');
        }
        if (order.currency !== input.currency) {
          throw invalid('currency', `That order is in ${order.currency}.`);
        }
      }
      await lock(tx, `supplier_invoice.${supplier.id}.${input.number}`);
      if (
        await tx.supplierInvoice.findFirst({
          where: { supplierId: supplier.id, number: input.number, status: { not: 'VOID' } },
        })
      ) {
        throw rule('DUPLICATE_INVOICE', 'That supplier invoice is already recorded.');
      }
      const row = await tx.supplierInvoice.create({
        data: {
          ...input,
          orderId: input.orderId ?? null,
          note: input.note ?? null,
          organizationId: place.organizationId,
          invoicedOn: toDate(input.invoicedOn),
          dueOn: toDate(input.dueOn),
          recordedById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'supplier_invoice.recorded',
        'supplier_invoice',
        row.id,
        place.id,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  private async payable(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
  ) {
    const where = { id, ...this.access.place(actor) };
    if (!(await tx.supplierInvoice.findFirst({ where }))) {
      throw new NotFoundException('Supplier invoice not found.');
    }
    await lock(tx, `payable.${id}`);
    const row = await tx.supplierInvoice.findUniqueOrThrow({
      where: { id },
      include: payableInclude,
    });
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  async approveSupplierInvoice(
    actor: Principal,
    id: string,
    input: ApprovePayableInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.payable(tx, actor, id, input.version);
      if (row.recordedById === actor.userId) {
        throw ownRecord('Someone else must approve an invoice you recorded.');
      }
      if (row.status !== 'RECORDED') {
        throw rule('INVALID_STATE', 'That invoice is not waiting for approval.');
      }
      if (row.orderId && row.order) {
        await lock(tx, `payable_order.${row.orderId}`);
        const approved = await tx.supplierInvoice.findMany({
          where: { orderId: row.orderId, status: 'APPROVED' },
        });
        const billed = sum(approved.map((other) => other.amount)).add(row.amount);
        if (billed.gt(receivedValue(row.order.lines)) && !input.note) {
          throw rule(
            'EXCEEDS_RECEIPTS',
            'This bills more than has been received. Say why it is approved.',
          );
        }
      }
      await tx.supplierInvoice.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedById: actor.userId,
          approvedAt: new Date(),
          approvalNote: input.note ?? null,
          version: { increment: 1 },
        },
      });
      await postJournal(
        tx,
        {
          organizationId: row.organizationId,
          facilityId: row.facilityId,
          kind: 'SUPPLIER_INVOICE',
          sourceId: id,
          occurredOn: row.invoicedOn,
          currency: row.currency,
          memo: `${row.supplier.name} invoice ${row.number}`,
          userId: actor.userId,
        },
        [
          ['EXPENSE', row.amount],
          ['PAYABLE', row.amount.neg()],
        ],
      );
      await this.access.record(
        actor,
        'supplier_invoice.approved',
        'supplier_invoice',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  async voidSupplierInvoice(
    actor: Principal,
    id: string,
    input: VoidPayableInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.payable(tx, actor, id, input.version);
      if (row.status === 'VOID') throw rule('INVALID_STATE', 'That invoice is already void.');
      if (row.payments.length > 0) {
        throw rule('INVALID_STATE', 'A paid invoice cannot be voided.');
      }
      await tx.supplierInvoice.update({
        where: { id },
        data: { status: 'VOID', approvalNote: input.reason, version: { increment: 1 } },
      });
      if (row.status === 'APPROVED') {
        await postJournal(
          tx,
          {
            organizationId: row.organizationId,
            facilityId: row.facilityId,
            kind: 'SUPPLIER_INVOICE_VOID',
            sourceId: id,
            occurredOn: toDate(await this.access.today(actor)),
            currency: row.currency,
            memo: `Void ${row.supplier.name} invoice ${row.number}`,
            userId: actor.userId,
          },
          [
            ['EXPENSE', row.amount.neg()],
            ['PAYABLE', row.amount],
          ],
        );
      }
      await this.access.record(
        actor,
        'supplier_invoice.voided',
        'supplier_invoice',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  paySupplier(
    actor: Principal,
    key: string | undefined,
    id: string,
    input: SupplierPaymentInput,
    meta: RequestMeta,
  ) {
    const body = { id, ...input };
    return runOnce(this.prisma, actor.userId, key, 'supplier.pay', body, async (tx) => {
      const row = await this.payable(tx, actor, id, input.version);
      if (row.status !== 'APPROVED') {
        throw rule('INVALID_STATE', 'Only an approved invoice can be paid.');
      }
      if (row.approvedById === actor.userId) {
        throw ownRecord('Someone else must record payment of an invoice you approved.');
      }
      if (input.paidOn > (await this.access.today(actor))) {
        throw invalid('paidOn', 'Choose today or earlier.');
      }
      const remaining = row.amount.sub(sum(row.payments.map((payment) => payment.amount)));
      if (remaining.lt(input.amount)) {
        throw rule('OVER_PAYMENT', `Only ${money(remaining)} remains to be paid.`);
      }
      const payment = await tx.supplierPayment.create({
        data: {
          invoiceId: id,
          amount: input.amount,
          method: input.method,
          reference: input.reference ?? null,
          paidOn: toDate(input.paidOn),
          recordedById: actor.userId,
        },
      });
      await tx.supplierInvoice.update({ where: { id }, data: { version: { increment: 1 } } });
      await postJournal(
        tx,
        {
          organizationId: row.organizationId,
          facilityId: row.facilityId,
          kind: 'SUPPLIER_PAYMENT',
          sourceId: payment.id,
          occurredOn: toDate(input.paidOn),
          currency: row.currency,
          memo: `Paid ${row.supplier.name} invoice ${row.number}`,
          userId: actor.userId,
        },
        [
          ['PAYABLE', new Decimal(input.amount)],
          ['CASH', new Decimal(input.amount).neg()],
        ],
      );
      await this.access.record(
        actor,
        'supplier_invoice.paid',
        'supplier_invoice',
        id,
        row.facilityId,
        meta,
        tx,
      );
      return { id: payment.id };
    });
  }

  // Expenses

  async expenses(actor: Principal, query: FinanceQuery) {
    const where: Prisma.ExpenseWhereInput = {
      ...this.access.place(actor),
      status: query.status as ExpenseStatus | undefined,
      ...(query.search
        ? {
            OR: [
              { reference: contains(query.search) },
              { description: contains(query.search) },
              { payee: contains(query.search) },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        include: { facility },
        orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.expense.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.recordedById, ...(row.decidedById ? [row.decidedById] : [])]),
    );
    const items: ExpenseEntry[] = rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      facility: { id: row.facility.id, name: row.facility.name },
      category: row.category,
      description: row.description,
      payee: row.payee,
      amount: money(row.amount),
      currency: row.currency,
      spentOn: fromDate(row.spentOn),
      status: row.status,
      recordedBy: names(row.recordedById),
      recordedByMe: row.recordedById === actor.userId,
      decidedBy: row.decidedById ? names(row.decidedById) : null,
      decidedByMe: row.decidedById === actor.userId,
      decisionNote: row.decisionNote,
      paidOn: row.paidOn ? fromDate(row.paidOn) : null,
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  async recordExpense(actor: Principal, input: ExpenseInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.spentOn > place.today) throw invalid('spentOn', 'Choose today or earlier.');
      const row = await tx.expense.create({
        data: {
          ...input,
          organizationId: place.organizationId,
          reference: await nextReference(tx, place.organizationId, 'EXP'),
          spentOn: toDate(input.spentOn),
          recordedById: actor.userId,
        },
      });
      await this.access.record(actor, 'expense.recorded', 'expense', row.id, place.id, meta, tx);
      return { id: row.id, reference: row.reference };
    });
  }

  private async expense(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
  ) {
    if (!(await tx.expense.findFirst({ where: { id, ...this.access.place(actor) } }))) {
      throw new NotFoundException('Expense not found.');
    }
    await lock(tx, `expense.${id}`);
    const row = await tx.expense.findUniqueOrThrow({ where: { id } });
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  async decideExpense(actor: Principal, id: string, input: DecideExpenseInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.expense(tx, actor, id, input.version);
      if (row.recordedById === actor.userId) {
        throw ownRecord('Someone else must decide an expense you recorded.');
      }
      if (row.status !== 'RECORDED') throw rule('INVALID_STATE', 'That expense was decided.');
      const status = input.approve ? 'APPROVED' : 'REJECTED';
      await tx.expense.update({
        where: { id },
        data: {
          status,
          decidedById: actor.userId,
          decidedAt: new Date(),
          decisionNote: input.note ?? null,
          version: { increment: 1 },
        },
      });
      await this.access.record(actor, 'expense.decided', 'expense', id, row.facilityId, meta, tx, {
        status,
      });
    });
  }

  async payExpense(actor: Principal, id: string, input: PayExpenseInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.expense(tx, actor, id, input.version);
      if (row.status !== 'APPROVED') {
        throw rule('INVALID_STATE', 'Only an approved expense can be paid.');
      }
      if (row.decidedById === actor.userId) {
        throw ownRecord('Someone else must record payment of an expense you approved.');
      }
      if (input.paidOn > (await this.access.today(actor))) {
        throw invalid('paidOn', 'Choose today or earlier.');
      }
      await tx.expense.update({
        where: { id },
        data: {
          status: 'PAID',
          method: input.method,
          paymentRef: input.reference ?? null,
          paidOn: toDate(input.paidOn),
          paidById: actor.userId,
          version: { increment: 1 },
        },
      });
      await postJournal(
        tx,
        {
          organizationId: row.organizationId,
          facilityId: row.facilityId,
          kind: 'EXPENSE',
          sourceId: id,
          occurredOn: toDate(input.paidOn),
          currency: row.currency,
          memo: `${row.reference} ${row.payee}`,
          userId: actor.userId,
        },
        [
          ['EXPENSE', row.amount],
          ['CASH', row.amount.neg()],
        ],
      );
      await this.access.record(actor, 'expense.paid', 'expense', id, row.facilityId, meta, tx);
    });
  }

  // Ledger and reconciliation

  async journal(actor: Principal, query: FinanceQuery) {
    const where: Prisma.JournalWhereInput = {
      ...this.access.place(actor),
      ...(query.search ? { memo: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.journal.findMany({
        where,
        include: { lines: true, reconciled: true },
        orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.journal.count({ where }),
    ]);
    const items: JournalEntry[] = rows.map((row) => ({
      id: row.id,
      date: fromDate(row.occurredOn),
      kind: row.kind,
      memo: row.memo,
      currency: row.currency,
      lines: row.lines
        .sort((a, b) => b.amount.cmp(a.amount))
        .map((line) => ({
          account: line.account,
          debit: line.amount.gt(0) ? money(line.amount) : null,
          credit: line.amount.lt(0) ? money(line.amount.neg()) : null,
        })),
      reconciled: !!row.reconciled,
    }));
    return new Page(items, total, query);
  }

  private cashEntries(actor: Principal, currency: string): Prisma.JournalWhereInput {
    return {
      ...this.access.place(actor),
      currency,
      reconciled: null,
      lines: { some: { account: 'CASH' } },
    };
  }

  async unreconciled(actor: Principal, query: ReconciliationQuery): Promise<UnreconciledEntry[]> {
    const rows = await this.prisma.journal.findMany({
      where: { ...this.cashEntries(actor, query.currency), occurredOn: { lte: toDate(query.to) } },
      include: { lines: { where: { account: 'CASH' } } },
      orderBy: [{ occurredOn: 'asc' }, { createdAt: 'asc' }],
      take: 500,
    });
    return rows.map((row) => ({
      journalId: row.id,
      date: fromDate(row.occurredOn),
      kind: row.kind,
      memo: row.memo,
      amount: money(sum(row.lines.map((line) => line.amount))),
    }));
  }

  async reconciliations(actor: Principal): Promise<ReconciliationEntry[]> {
    const rows = await this.prisma.reconciliation.findMany({
      where: {
        organizationId: organizationOf(actor),
        // A facility role sees statements matched from its own entries.
        ...(actor.scope.facilityId
          ? { items: { every: { journal: { facilityId: actor.scope.facilityId } } } }
          : {}),
      },
      include: { _count: { select: { items: true } } },
      orderBy: [{ statementDate: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.userId),
    );
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      statementDate: fromDate(row.statementDate),
      currency: row.currency,
      statementAmount: money(row.statementAmount),
      matchedAmount: money(row.matchedAmount),
      difference: money(row.statementAmount.sub(row.matchedAmount)),
      note: row.note,
      entries: row._count.items,
      by: names(row.userId),
    }));
  }

  async reconcile(actor: Principal, input: ReconciliationInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      await lock(tx, `reconcile.${organizationId}`);
      const ids = [...new Set(input.journalIds)];
      const entries = await tx.journal.findMany({
        where: {
          ...this.cashEntries(actor, input.currency),
          id: { in: ids },
          occurredOn: { lte: toDate(input.statementDate) },
        },
        include: { lines: { where: { account: 'CASH' } } },
      });
      if (entries.length !== ids.length) {
        throw rule('ENTRY_UNAVAILABLE', 'Some entries are already matched or out of range.');
      }
      const matched = sum(entries.flatMap((row) => row.lines.map((line) => line.amount)));
      if (!matched.eq(input.statementAmount) && !input.note) {
        throw invalid('note', `The entries differ from the statement. Explain the difference.`);
      }
      const row = await tx.reconciliation.create({
        data: {
          organizationId,
          reference: input.reference,
          statementDate: toDate(input.statementDate),
          currency: input.currency,
          statementAmount: input.statementAmount,
          matchedAmount: matched,
          note: input.note ?? null,
          userId: actor.userId,
          items: { create: ids.map((journalId) => ({ journalId })) },
        },
      });
      await this.access.record(
        actor,
        'reconciliation.recorded',
        'reconciliation',
        row.id,
        actor.scope.facilityId ?? null,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  // Supplier invoice attachments

  private async ownInvoice(actor: Principal, id: string) {
    const row = await this.prisma.supplierInvoice.findFirst({
      where: { id, ...this.access.place(actor) },
    });
    if (!row) throw new NotFoundException('Supplier invoice not found.');
    return row;
  }

  async invoiceDocuments(actor: Principal, id: string) {
    await this.ownInvoice(actor, id);
    return listRecordDocuments(this.prisma, { supplierInvoiceId: id });
  }

  async addInvoiceDocument(
    actor: Principal,
    id: string,
    title: string,
    file: RecordFile,
    meta: RequestMeta,
  ) {
    const invoice = await this.ownInvoice(actor, id);
    return addRecordDocument(
      this.prisma,
      this.storage,
      { supplierInvoiceId: id, organizationId: invoice.organizationId },
      { title, file, uploadedById: actor.userId },
      (tx, documentId) =>
        this.access.record(
          actor,
          'supplier_invoice.document_added',
          'document',
          documentId,
          invoice.facilityId,
          meta,
          tx,
        ),
    );
  }

  private async invoiceDocument(actor: Principal, documentId: string) {
    const row = await findRecordDocument(this.prisma, documentId);
    if (!row.supplierInvoiceId) throw new NotFoundException('Document not found.');
    const invoice = await this.ownInvoice(actor, row.supplierInvoiceId);
    return { row, invoice };
  }

  async downloadInvoiceDocument(actor: Principal, documentId: string, meta: RequestMeta) {
    const { row, invoice } = await this.invoiceDocument(actor, documentId);
    const file = await readRecordDocument(this.storage, row);
    await this.prisma.$transaction((tx) =>
      this.access.record(
        actor,
        'supplier_invoice.document_downloaded',
        'document',
        documentId,
        invoice.facilityId,
        meta,
        tx,
      ),
    );
    return file;
  }

  async archiveInvoiceDocument(
    actor: Principal,
    documentId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const { invoice } = await this.invoiceDocument(actor, documentId);
    await this.prisma.$transaction(async (tx) => {
      await archiveRecordDocument(tx, documentId, reason);
      await this.access.record(
        actor,
        'supplier_invoice.document_archived',
        'document',
        documentId,
        invoice.facilityId,
        meta,
        tx,
      );
    });
    return { id: documentId };
  }

  // Expense attachments

  private async ownExpense(actor: Principal, id: string) {
    const row = await this.prisma.expense.findFirst({
      where: { id, ...this.access.place(actor) },
    });
    if (!row) throw new NotFoundException('Expense not found.');
    return row;
  }

  async expenseDocuments(actor: Principal, id: string) {
    await this.ownExpense(actor, id);
    return listRecordDocuments(this.prisma, { expenseId: id });
  }

  async addExpenseDocument(
    actor: Principal,
    id: string,
    title: string,
    file: RecordFile,
    meta: RequestMeta,
  ) {
    const expense = await this.ownExpense(actor, id);
    return addRecordDocument(
      this.prisma,
      this.storage,
      { expenseId: id, organizationId: expense.organizationId },
      { title, file, uploadedById: actor.userId },
      (tx, documentId) =>
        this.access.record(
          actor,
          'expense.document_added',
          'document',
          documentId,
          expense.facilityId,
          meta,
          tx,
        ),
    );
  }

  private async expenseDocument(actor: Principal, documentId: string) {
    const row = await findRecordDocument(this.prisma, documentId);
    if (!row.expenseId) throw new NotFoundException('Document not found.');
    const expense = await this.ownExpense(actor, row.expenseId);
    return { row, expense };
  }

  async downloadExpenseDocument(actor: Principal, documentId: string, meta: RequestMeta) {
    const { row, expense } = await this.expenseDocument(actor, documentId);
    const file = await readRecordDocument(this.storage, row);
    await this.prisma.$transaction((tx) =>
      this.access.record(
        actor,
        'expense.document_downloaded',
        'document',
        documentId,
        expense.facilityId,
        meta,
        tx,
      ),
    );
    return file;
  }

  async archiveExpenseDocument(
    actor: Principal,
    documentId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const { expense } = await this.expenseDocument(actor, documentId);
    await this.prisma.$transaction(async (tx) => {
      await archiveRecordDocument(tx, documentId, reason);
      await this.access.record(
        actor,
        'expense.document_archived',
        'document',
        documentId,
        expense.facilityId,
        meta,
        tx,
      );
    });
  }
}
