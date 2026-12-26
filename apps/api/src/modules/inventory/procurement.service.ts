import { addDays } from '../accommodation/state.js';
/**
 * Suppliers, purchase requests, purchase orders and goods received. The person who asks for or
 * prepares a purchase is never the one who approves it.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PurchaseOrderDetail,
  PurchaseOrderEntry,
  PurchaseRequestEntry,
  QuotationEntry,
  SupplierEntry,
  SupplierDetail,
  ProcurementReport,
} from '@carenest/types';
import type {
  ChooseQuotationInput,
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  CreateSupplierInput,
  DecideRequestInput,
  GoodsReceiptInput,
  PurchaseQuery,
  QuotationInput,
  SupplierReturnInput,
  UpdatePurchaseOrderInput,
  UpdateSupplierInput,
  DateRange,
  SupplierProductInput,
  SupplierContractInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PurchaseOrderStatus, PurchaseRequestStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { StockService } from './stock.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  addRecordDocument,
  archiveRecordDocument,
  findRecordDocument,
  listRecordDocuments,
  readRecordDocument,
  type RecordFile,
} from '../documents/record-documents.js';

const Decimal = Prisma.Decimal;
const day = (value: Date | null) => (value ? fromDate(value) : null);
const optionalDate = (value: string | null | undefined) => (value ? toDate(value) : null);
const facility = { select: { id: true, name: true } } as const;

const requestInclude = {
  facility,
  lines: true,
  orders: { where: { status: { not: 'CANCELLED' as const } } },
} satisfies Prisma.PurchaseRequestInclude;

const orderInclude = {
  facility,
  supplier: { select: { id: true, name: true } },
  lines: true,
  supplierInvoices: { where: { status: { not: 'VOID' as const } }, include: { payments: true } },
} satisfies Prisma.PurchaseOrderInclude;
type OrderRow = Prisma.PurchaseOrderGetPayload<{ include: typeof orderInclude }>;

const orderTotal = (lines: { quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }[]) =>
  lines.reduce(
    (sum, line) => sum.add(line.quantity.mul(line.unitPrice).toDecimalPlaces(2)),
    new Decimal(0),
  );

function invoiceState(invoices: OrderRow['supplierInvoices']): PurchaseOrderEntry['invoices'] {
  if (invoices.length === 0) return 'NONE';
  if (invoices.some((row) => row.status === 'RECORDED')) return 'RECORDED';
  const owed = invoices.reduce((sum, row) => sum.add(row.amount), new Decimal(0));
  const paid = invoices
    .flatMap((row) => row.payments)
    .reduce((sum, row) => sum.add(row.amount), new Decimal(0));
  if (paid.isZero()) return 'APPROVED';
  return paid.gte(owed) ? 'PAID' : 'PARTLY_PAID';
}
@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly stock: StockService,
    private readonly storage: StorageService,
  ) {}

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    facilityId: string | null,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(
      actor,
      action,
      resourceType,
      id,
      { organizationId: organizationOf(actor), facilityId: facilityId as string },
      meta,
      tx,
      metadata,
      'PROCUREMENT',
    );
  }

  private async facilityIds(actor: Principal) {
    return (await ownFacilities(this.prisma, actor)).map((row) => row.id);
  }

  // Suppliers

  async suppliers(actor: Principal): Promise<SupplierEntry[]> {
    const rows = await this.prisma.supplier.findMany({
      where: { organizationId: organizationOf(actor) },
      include: {
        orders: {
          where: {
            facilityId: { in: await this.facilityIds(actor) },
            status: { in: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] },
          },
          include: { lines: true, receipts: { orderBy: { receivedAt: 'desc' }, take: 1 } },
        },
      },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    const percent = (part: number, whole: number) =>
      whole ? Math.round((part / whole) * 100) : null;
    return rows.map((row) => {
      const finished = row.orders.filter((order) => order.status !== 'PARTIALLY_RECEIVED');
      const lines = finished.flatMap((order) => order.lines);
      const dated = row.orders.filter((order) => order.status === 'RECEIVED' && order.expectedOn);
      return {
        id: row.id,
        name: row.name,
        contactName: row.contactName,
        email: row.email,
        phone: row.phone,
        address: row.address,
        note: row.note,
        categories: row.categories,
        active: row.active,
        performance: {
          orders: row.orders.length,
          filledPercent: percent(
            lines.reduce((sum, line) => sum + Number(line.received), 0),
            lines.reduce((sum, line) => sum + Number(line.quantity), 0),
          ),
          onTimePercent: percent(
            dated.filter(
              (order) =>
                order.receipts[0] &&
                fromDate(order.receipts[0].receivedAt) <= fromDate(order.expectedOn!),
            ).length,
            dated.length,
          ),
        },
        version: row.version,
      };
    });
  }

  async createSupplier(actor: Principal, input: CreateSupplierInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.supplier.create({
        data: { ...input, organizationId: organizationOf(actor) },
      });
      await this.record(actor, 'supplier.created', 'supplier', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updateSupplier(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateSupplierInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const where = { id, organizationId: organizationOf(actor) };
      if (!(await tx.supplier.findFirst({ where }))) {
        throw new NotFoundException('Supplier not found.');
      }
      const changed = await tx.supplier.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'supplier.updated', 'supplier', id, null, meta, tx);
    });
  }

  private async supplier(actor: Principal, id: string) {
    const row = await this.prisma.supplier.findFirst({
      where: { id, organizationId: organizationOf(actor) },
    });
    if (!row) throw new NotFoundException('Supplier not found.');
    return row;
  }

  async supplierDetail(actor: Principal, id: string): Promise<SupplierDetail> {
    const row = await this.supplier(actor, id);
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((place) => place.id);
    const today = places[0]?.today ?? fromDate(new Date());
    const where = { supplierId: id, facilityId: { in: ids } };
    const [products, contracts, orders, returns, invoices] = await this.prisma.$transaction([
      this.prisma.supplierProduct.findMany({
        where: { supplierId: id, active: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.supplierContract.findMany({
        where: { supplierId: id },
        orderBy: { startsOn: 'desc' },
      }),
      this.prisma.purchaseOrder.findMany({
        where,
        include: { lines: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.supplierReturn.findMany({
        where: { order: where },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.supplierInvoice.findMany({
        where,
        orderBy: { invoicedOn: 'desc' },
        take: 50,
      }),
    ]);
    const history: SupplierDetail['history'] = [
      ...orders.map((order) => ({
        kind: 'ORDER' as const,
        id: order.id,
        reference: order.reference,
        date: fromDate(order.createdAt),
        status: order.status,
        amount: order.lines
          .reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPrice), 0)
          .toFixed(2),
        currency: order.currency,
      })),
      ...returns.map((item) => ({
        kind: 'RETURN' as const,
        id: item.id,
        reference: item.reference,
        date: fromDate(item.createdAt),
        status: 'RETURNED',
        amount: null,
        currency: null,
      })),
      ...invoices.map((invoice) => ({
        kind: 'INVOICE' as const,
        id: invoice.id,
        reference: invoice.number,
        date: fromDate(invoice.invoicedOn),
        status: invoice.status,
        amount: invoice.amount.toFixed(2),
        currency: invoice.currency,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    return {
      id: row.id,
      name: row.name,
      categories: row.categories,
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        supplierCode: product.supplierCode,
        itemId: product.itemId,
        unitPrice: product.unitPrice?.toFixed(2) ?? null,
        currency: product.currency,
      })),
      contracts: contracts.map((contract) => {
        const startsOn = fromDate(contract.startsOn);
        const endsOn = contract.endsOn ? fromDate(contract.endsOn) : null;
        return {
          id: contract.id,
          reference: contract.reference,
          title: contract.title,
          startsOn,
          endsOn,
          note: contract.note,
          state: startsOn > today ? 'UPCOMING' : endsOn && endsOn < today ? 'ENDED' : 'CURRENT',
        };
      }),
      documents: await listRecordDocuments(this.prisma, { supplierId: id }),
      history,
    };
  }

  async addProduct(actor: Principal, id: string, input: SupplierProductInput, meta: RequestMeta) {
    const supplier = await this.supplier(actor, id);
    return this.prisma.$transaction(async (tx) => {
      if (
        input.itemId &&
        !(await tx.inventoryItem.count({
          where: { id: input.itemId, organizationId: supplier.organizationId },
        }))
      ) {
        throw invalid('itemId', 'Choose an item.');
      }
      const row = await tx.supplierProduct.create({
        data: {
          supplierId: id,
          itemId: input.itemId ?? null,
          name: input.name,
          supplierCode: input.supplierCode ?? null,
          unitPrice: input.unitPrice ?? null,
          currency: typeof input.unitPrice === 'number' ? input.currency : null,
        },
      });
      await this.record(actor, 'supplier.product_added', 'supplier', id, null, meta, tx);
      return { id: row.id };
    });
  }

  async removeProduct(actor: Principal, id: string, productId: string, meta: RequestMeta) {
    await this.supplier(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.supplierProduct.updateMany({
        where: { id: productId, supplierId: id, active: true },
        data: { active: false },
      });
      if (changed.count !== 1) throw new NotFoundException('Product not found.');
      await this.record(actor, 'supplier.product_removed', 'supplier', id, null, meta, tx);
    });
  }

  async addContract(actor: Principal, id: string, input: SupplierContractInput, meta: RequestMeta) {
    await this.supplier(actor, id);
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `supplier.${id}`);
      if (
        await tx.supplierContract.count({ where: { supplierId: id, reference: input.reference } })
      ) {
        throw rule('DUPLICATE_CONTRACT', 'That reference is already recorded for this supplier.');
      }
      const row = await tx.supplierContract.create({
        data: {
          supplierId: id,
          reference: input.reference,
          title: input.title,
          startsOn: toDate(input.startsOn),
          endsOn: input.endsOn ? toDate(input.endsOn) : null,
          note: input.note ?? null,
        },
      });
      await this.record(actor, 'supplier.contract_added', 'supplier', id, null, meta, tx);
      return { id: row.id };
    });
  }

  async addDocument(
    actor: Principal,
    id: string,
    title: string,
    file: RecordFile,
    meta: RequestMeta,
  ) {
    const supplier = await this.supplier(actor, id);
    return addRecordDocument(
      this.prisma,
      this.storage,
      { supplierId: id, organizationId: supplier.organizationId },
      { title, file, uploadedById: actor.userId },
      (tx, documentId) =>
        this.record(actor, 'supplier.document_added', 'document', documentId, null, meta, tx),
    );
  }

  private async supplierDocumentRow(actor: Principal, documentId: string) {
    const row = await findRecordDocument(this.prisma, documentId);
    if (!row.supplierId || row.organizationId !== organizationOf(actor)) {
      throw new NotFoundException('Document not found.');
    }
    return row;
  }

  async downloadDocument(actor: Principal, documentId: string, meta: RequestMeta) {
    const row = await this.supplierDocumentRow(actor, documentId);
    const file = await readRecordDocument(this.storage, row);
    await this.prisma.$transaction((tx) =>
      this.record(actor, 'supplier.document_downloaded', 'document', row.id, null, meta, tx),
    );
    return file;
  }

  async archiveDocument(actor: Principal, documentId: string, reason: string, meta: RequestMeta) {
    const row = await this.supplierDocumentRow(actor, documentId);
    await this.prisma.$transaction(async (tx) => {
      await archiveRecordDocument(tx, row.id, reason);
      await this.record(actor, 'supplier.document_archived', 'document', row.id, null, meta, tx);
    });
  }

  /** Purchasing over a period, for the caller's facilities. */
  async report(actor: Principal, range: DateRange): Promise<ProcurementReport> {
    const ids = await this.facilityIds(actor);
    const created = { gte: toDate(range.from), lt: toDate(addDays(range.to, 1)) };
    const place = { facilityId: { in: ids } };
    const [requests, orders, deliveries, returns, invoices] = await this.prisma.$transaction([
      this.prisma.purchaseRequest.findMany({
        where: { ...place, createdAt: created },
        select: { status: true },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { ...place, createdAt: created },
        include: { lines: true, supplier: { select: { name: true } } },
      }),
      this.prisma.goodsReceipt.count({ where: { order: place, receivedAt: created } }),
      this.prisma.supplierReturn.count({ where: { order: place, createdAt: created } }),
      this.prisma.supplierInvoice.findMany({
        where: {
          ...place,
          status: { not: 'VOID' },
          invoicedOn: { gte: toDate(range.from), lte: toDate(range.to) },
        },
        include: { payments: true },
      }),
    ]);
    const counts = (rows: { status: string }[]) =>
      [...new Set(rows.map((row) => row.status))].sort().map((status) => ({
        status,
        count: rows.filter((row) => row.status === status).length,
      }));
    const bySupplier = new Map<string, ProcurementReport['bySupplier'][number]>();
    // Drafts and cancelled orders were never placed.
    for (const order of orders.filter((row) => !['DRAFT', 'CANCELLED'].includes(row.status))) {
      const key = `${order.supplierId}:${order.currency}`;
      const found = bySupplier.get(key) ?? {
        supplier: order.supplier.name,
        currency: order.currency,
        orders: 0,
        value: '0.00',
      };
      const value = order.lines.reduce(
        (sum, line) => sum + Number(line.quantity) * Number(line.unitPrice),
        0,
      );
      bySupplier.set(key, {
        ...found,
        orders: found.orders + 1,
        value: (Number(found.value) + value).toFixed(2),
      });
    }
    const money = (values: unknown[]) =>
      values.reduce<number>((sum, value) => sum + Number(value), 0).toFixed(2);
    return {
      ...range,
      requests: counts(requests),
      orders: counts(orders),
      deliveries,
      returns,
      bySupplier: [...bySupplier.values()].sort((a, b) => a.supplier.localeCompare(b.supplier)),
      expenses: [...new Set(invoices.map((row) => row.currency))].sort().map((currency) => {
        const rows = invoices.filter((row) => row.currency === currency);
        return {
          currency,
          invoiced: money(rows.map((row) => row.amount)),
          paid: money(rows.flatMap((row) => row.payments.map((payment) => payment.amount))),
        };
      }),
    };
  }

  // Purchase requests

  /** Buyers and approvers see every request of their place; others see their own. */
  private seesAll(actor: Principal) {
    return (
      actor.permissions.has('procurement.approve') || actor.permissions.has('procurement.manage')
    );
  }

  async requests(actor: Principal, query: PurchaseQuery) {
    const where: Prisma.PurchaseRequestWhereInput = {
      facilityId: { in: await this.facilityIds(actor) },
      requestedById: this.seesAll(actor) ? undefined : actor.userId,
      status: query.status as PurchaseRequestStatus | undefined,
      ...(query.search
        ? {
            OR: [
              { reference: contains(query.search) },
              { justification: contains(query.search) },
              { lines: { some: { description: contains(query.search) } } },
            ],
          }
        : {}),
    };
    const [rows, count] = await this.prisma.$transaction([
      this.prisma.purchaseRequest.findMany({
        where,
        include: requestInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.purchaseRequest.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.requestedById, ...(row.decidedById ? [row.decidedById] : [])]),
    );
    const items: PurchaseRequestEntry[] = rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      facility: row.facility,
      justification: row.justification,
      neededBy: day(row.neededBy),
      status: row.status,
      requestedBy: names(row.requestedById),
      requestedByMe: row.requestedById === actor.userId,
      decidedBy: row.decidedById ? names(row.decidedById) : null,
      decisionNote: row.decisionNote,
      lines: row.lines.map((line) => ({
        id: line.id,
        itemId: line.itemId,
        description: line.description,
        quantity: Number(line.quantity),
        estimatedCost: line.estimatedCost?.toFixed(2) ?? null,
      })),
      order: row.orders[0] ? { id: row.orders[0].id, reference: row.orders[0].reference } : null,
      createdAt: row.createdAt.toISOString(),
      version: row.version,
    }));
    return new Page(items, count, query);
  }

  private async assertItems(
    tx: Prisma.TransactionClient,
    organizationId: string,
    lines: { itemId?: string | null }[],
  ) {
    const ids = [...new Set(lines.flatMap((line) => (line.itemId ? [line.itemId] : [])))];
    const found = await tx.inventoryItem.count({ where: { id: { in: ids }, organizationId } });
    if (found !== ids.length) throw invalid('lines', 'Choose items from the catalogue.');
  }

  async createRequest(actor: Principal, input: CreatePurchaseRequestInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      await this.assertItems(tx, place.organizationId, input.lines);
      const row = await tx.purchaseRequest.create({
        data: {
          organizationId: place.organizationId,
          facilityId: place.id,
          reference: await nextReference(tx, place.organizationId, 'PR'),
          justification: input.justification,
          neededBy: optionalDate(input.neededBy),
          requestedById: actor.userId,
          lines: {
            create: input.lines.map((line) => ({
              itemId: line.itemId ?? null,
              description: line.description,
              quantity: line.quantity,
              estimatedCost: line.estimatedCost ?? null,
            })),
          },
        },
      });
      await this.record(
        actor,
        'purchase_request.submitted',
        'purchase_request',
        row.id,
        place.id,
        meta,
        tx,
      );
      return { id: row.id, reference: row.reference };
    });
  }

  private async request(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
  ) {
    const places = await ownFacilities(tx, actor);
    const found = await tx.purchaseRequest.findFirst({
      where: { id, facilityId: { in: places.map((place) => place.id) } },
    });
    if (!found) throw new NotFoundException('Purchase request not found.');
    await lock(tx, `purchase_request.${id}`);
    const row = await tx.purchaseRequest.findUniqueOrThrow({ where: { id } });
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  async decideRequest(actor: Principal, id: string, input: DecideRequestInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.request(tx, actor, id, input.version);
      if (row.requestedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must decide your own request.',
        });
      }
      if (row.status !== 'SUBMITTED') throw rule('INVALID_STATE', 'That request was decided.');
      await tx.purchaseRequest.update({
        where: { id },
        data: {
          status: input.decision,
          decidedById: actor.userId,
          decidedAt: new Date(),
          decisionNote: input.note ?? null,
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'purchase_request.decided',
        'purchase_request',
        id,
        row.facilityId,
        meta,
        tx,
        { status: input.decision },
      );
    });
  }

  async cancelRequest(
    actor: Principal,
    id: string,
    version: number,
    reason: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.request(tx, actor, id, version);
      const manages = actor.permissions.has('procurement.manage');
      if (!manages && row.requestedById !== actor.userId) {
        throw new NotFoundException('Purchase request not found.');
      }
      const allowed = manages ? ['SUBMITTED', 'APPROVED'] : ['SUBMITTED'];
      if (!allowed.includes(row.status)) {
        throw rule('INVALID_STATE', 'That request can no longer be cancelled.');
      }
      await tx.purchaseRequest.update({
        where: { id },
        data: { status: 'CANCELLED', decisionNote: reason, version: { increment: 1 } },
      });
      await this.record(
        actor,
        'purchase_request.cancelled',
        'purchase_request',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  // Purchase orders

  private async present(actor: Principal, rows: OrderRow[]): Promise<PurchaseOrderEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.createdById, ...(row.approvedById ? [row.approvedById] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      facility: row.facility,
      supplier: row.supplier,
      currency: row.currency,
      expectedOn: day(row.expectedOn),
      status: row.status,
      total: orderTotal(row.lines).toFixed(2),
      createdBy: names(row.createdById),
      createdByMe: row.createdById === actor.userId,
      approvedBy: row.approvedById ? names(row.approvedById) : null,
      invoices: invoiceState(row.supplierInvoices),
      version: row.version,
    }));
  }

  async orders(actor: Principal, query: PurchaseQuery) {
    const where: Prisma.PurchaseOrderWhereInput = {
      facilityId: { in: await this.facilityIds(actor) },
      status: query.status as PurchaseOrderStatus | undefined,
      ...(query.search
        ? {
            OR: [
              { reference: contains(query.search) },
              { supplier: { name: contains(query.search) } },
            ],
          }
        : {}),
    };
    const [rows, count] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: orderInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return new Page(await this.present(actor, rows), count, query);
  }

  async order(actor: Principal, id: string): Promise<PurchaseOrderDetail> {
    const row = await this.prisma.purchaseOrder.findFirst({
      where: { id, facilityId: { in: await this.facilityIds(actor) } },
      include: {
        ...orderInclude,
        request: { select: { id: true, reference: true } },
        receipts: { include: { lines: true }, orderBy: { receivedAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('Purchase order not found.');
    const [entry] = await this.present(actor, [row]);
    const items = await this.prisma.inventoryItem.findMany({
      where: { id: { in: row.lines.flatMap((line) => (line.itemId ? [line.itemId] : [])) } },
    });
    const names = await namesOf(
      this.prisma,
      row.receipts.map((receipt) => receipt.receivedById),
    );
    const sent = await this.returnsOf(row.id);
    return {
      ...entry!,
      ...sent,
      note: row.note,
      closeReason: row.closeReason,
      request: row.request,
      lines: row.lines.map((line) => {
        const item = items.find((candidate) => candidate.id === line.itemId);
        return {
          id: line.id,
          itemId: line.itemId,
          description: line.description,
          unit: item ? (item.purchaseUnit ?? item.unit) : null,
          quantity: Number(line.quantity),
          unitPrice: line.unitPrice.toFixed(2),
          received: Number(line.received),
        };
      }),
      receipts: row.receipts.map((receipt) => ({
        id: receipt.id,
        reference: receipt.reference,
        deliveryNote: receipt.deliveryNote,
        by: names(receipt.receivedById),
        at: receipt.receivedAt.toISOString(),
        lines: receipt.lines.map((line) => ({
          description:
            row.lines.find((candidate) => candidate.id === line.orderLineId)?.description ?? '',
          quantity: Number(line.quantity),
        })),
      })),
    };
  }

  private async assertSupplier(
    tx: Prisma.TransactionClient,
    organizationId: string,
    supplierId: string,
  ) {
    const found = await tx.supplier.count({
      where: { id: supplierId, organizationId, active: true },
    });
    if (!found) throw invalid('supplierId', 'Choose a current supplier.');
  }

  async createOrder(actor: Principal, input: CreatePurchaseOrderInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      await this.assertSupplier(tx, place.organizationId, input.supplierId);
      await this.assertItems(tx, place.organizationId, input.lines);
      if (input.requestId) {
        await lock(tx, `purchase_request.${input.requestId}`);
        const request = await tx.purchaseRequest.findFirst({
          where: { id: input.requestId, facilityId: place.id, status: 'APPROVED' },
        });
        if (!request) throw invalid('requestId', 'Choose an approved request of this facility.');
        await tx.purchaseRequest.update({
          where: { id: request.id },
          data: { status: 'ORDERED', version: { increment: 1 } },
        });
      }
      const row = await tx.purchaseOrder.create({
        data: {
          organizationId: place.organizationId,
          facilityId: place.id,
          reference: await nextReference(tx, place.organizationId, 'PO'),
          supplierId: input.supplierId,
          requestId: input.requestId ?? null,
          currency: input.currency,
          expectedOn: optionalDate(input.expectedOn),
          note: input.note ?? null,
          createdById: actor.userId,
          lines: { create: input.lines.map((line) => ({ ...line, itemId: line.itemId ?? null })) },
        },
      });
      await this.record(
        actor,
        'purchase_order.drafted',
        'purchase_order',
        row.id,
        place.id,
        meta,
        tx,
      );
      return { id: row.id, reference: row.reference };
    });
  }

  private async locked(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
    allowed: PurchaseOrderStatus[],
  ) {
    const places = await ownFacilities(tx, actor);
    const where = { id, facilityId: { in: places.map((place) => place.id) } };
    if (!(await tx.purchaseOrder.findFirst({ where }))) {
      throw new NotFoundException('Purchase order not found.');
    }
    await lock(tx, `purchase_order.${id}`);
    const row = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id },
      include: { lines: true },
    });
    if (row.version !== version) throw new ConflictException(versionConflict());
    if (!allowed.includes(row.status)) {
      throw rule('INVALID_STATE', 'That is not possible at this stage of the order.');
    }
    return { row, today: places.find((place) => place.id === row.facilityId)!.today };
  }

  async updateOrder(
    actor: Principal,
    id: string,
    { version, lines, ...input }: UpdatePurchaseOrderInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, version, ['DRAFT']);
      await this.assertSupplier(tx, row.organizationId, input.supplierId);
      await this.assertItems(tx, row.organizationId, lines);
      await tx.purchaseOrderLine.deleteMany({ where: { orderId: id } });
      await tx.purchaseOrderLine.createMany({
        data: lines.map((line) => ({ ...line, itemId: line.itemId ?? null, orderId: id })),
      });
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...input,
          note: input.note ?? null,
          expectedOn: optionalDate(input.expectedOn),
          // Whoever last wrote the order may not be the one who approves it.
          createdById: actor.userId,
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'purchase_order.updated',
        'purchase_order',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  async approveOrder(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, version, ['DRAFT']);
      if (row.createdById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must approve an order you prepared.',
        });
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedById: actor.userId,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'purchase_order.approved',
        'purchase_order',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  /** Cancels an order nothing arrived on, or closes one that will not be completed. */
  async closeOrder(
    actor: Principal,
    id: string,
    version: number,
    reason: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, version, [
        'DRAFT',
        'APPROVED',
        'PARTIALLY_RECEIVED',
      ]);
      const status = row.status === 'PARTIALLY_RECEIVED' ? 'CLOSED' : 'CANCELLED';
      await tx.purchaseOrder.update({
        where: { id },
        data: { status, closeReason: reason, version: { increment: 1 } },
      });
      if (status === 'CANCELLED' && row.requestId) {
        await tx.purchaseRequest.update({
          where: { id: row.requestId },
          data: { status: 'APPROVED', version: { increment: 1 } },
        });
      }
      await this.record(
        actor,
        'purchase_order.closed',
        'purchase_order',
        id,
        row.facilityId,
        meta,
        tx,
        { status },
      );
    });
  }

  async receive(actor: Principal, id: string, input: GoodsReceiptInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const places = await ownFacilities(tx, actor);
      const found = await tx.purchaseOrder.findFirst({
        where: { id, facilityId: { in: places.map((place) => place.id) } },
      });
      if (!found) throw new NotFoundException('Purchase order not found.');
      await lock(tx, `purchase_order.${id}`);
      // A delivery note already received is reported as such, even on a stale screen.
      if (
        await tx.goodsReceipt.findFirst({
          where: { orderId: id, deliveryNote: input.deliveryNote },
        })
      ) {
        throw rule('DUPLICATE_RECEIPT', 'That delivery note has already been received.');
      }
      const { row, today } = await this.locked(tx, actor, id, input.version, [
        'APPROVED',
        'PARTIALLY_RECEIVED',
      ]);
      const { row: place } = await this.stock.location(tx, actor, input.locationId);
      if (place.facilityId !== row.facilityId || !place.active) {
        throw invalid('locationId', 'Choose an open location of the ordering facility.');
      }
      if (new Set(input.lines.map((line) => line.orderLineId)).size !== input.lines.length) {
        throw invalid('lines', 'List each order line once. Receive another batch separately.');
      }
      const receipt = await tx.goodsReceipt.create({
        data: {
          orderId: id,
          reference: await nextReference(tx, row.organizationId, 'GRN'),
          deliveryNote: input.deliveryNote,
          receivedById: actor.userId,
          lines: {
            create: input.lines.map(({ orderLineId, quantity }) => ({ orderLineId, quantity })),
          },
        },
      });
      for (const arrived of input.lines) {
        const line = row.lines.find((candidate) => candidate.id === arrived.orderLineId);
        if (!line) throw invalid('lines', 'That line is not on this order.');
        const received = line.received.add(arrived.quantity);
        if (received.gt(line.quantity)) {
          throw rule('OVER_RECEIPT', `More ${line.description} than was ordered.`);
        }
        await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { received } });
        line.received = received;
        // A line without a catalogue item, such as a service, adds no stock.
        if (!line.itemId) continue;
        const item = await tx.inventoryItem.findUniqueOrThrow({ where: { id: line.itemId } });
        if (item.tracksExpiry && !arrived.expiresOn) {
          throw invalid('lines', `${item.name} needs an expiry date.`);
        }
        if (arrived.expiresOn && arrived.expiresOn < today) {
          throw rule('BATCH_EXPIRED', `${item.name} has already expired.`);
        }
        const cost = line.unitPrice.div(item.unitsPerPurchase).toDecimalPlaces(4);
        const lot = await this.stock.lotFor(
          tx,
          item.id,
          place.id,
          arrived.batchNumber,
          arrived.expiresOn ?? null,
          cost,
        );
        await this.stock.move(
          tx,
          actor,
          lot.id,
          new Decimal(arrived.quantity).mul(item.unitsPerPurchase).toDecimalPlaces(2),
          'RECEIVED',
          { reference: receipt.reference, goodsReceiptId: receipt.id, incomingCost: cost },
        );
      }
      const complete = row.lines.every((line) => line.received.gte(line.quantity));
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'goods.received',
        'goods_receipt',
        receipt.id,
        row.facilityId,
        meta,
        tx,
      );
      return { id: receipt.id, reference: receipt.reference };
    });
  }

  // Quotations

  private async quotable(tx: Prisma.TransactionClient, actor: Principal, requestId: string) {
    const places = await ownFacilities(tx, actor);
    const found = await tx.purchaseRequest.findFirst({
      where: { id: requestId, facilityId: { in: places.map((place) => place.id) } },
    });
    if (!found) throw new NotFoundException('Purchase request not found.');
    return { request: found, today: places.find((place) => place.id === found.facilityId)!.today };
  }

  async quotations(actor: Principal, requestId: string): Promise<QuotationEntry[]> {
    await this.quotable(this.prisma, actor, requestId);
    const rows = await this.prisma.purchaseQuotation.findMany({
      where: { requestId },
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: [{ currency: 'asc' }, { amount: 'asc' }, { createdAt: 'asc' }],
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.recordedById, ...(row.chosenById ? [row.chosenById] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      supplier: row.supplier,
      supplierReference: row.supplierReference,
      currency: row.currency,
      amount: row.amount.toFixed(2),
      validUntil: day(row.validUntil),
      note: row.note,
      recordedBy: names(row.recordedById),
      chosen: row.chosenById ? { by: names(row.chosenById), reason: row.chosenReason ?? '' } : null,
    }));
  }

  private assertOpen(status: PurchaseRequestStatus) {
    if (status !== 'SUBMITTED' && status !== 'APPROVED') {
      throw rule('INVALID_STATE', 'Quotations are closed for that request.');
    }
  }

  async addQuotation(
    actor: Principal,
    requestId: string,
    input: QuotationInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.quotable(tx, actor, requestId);
      await lock(tx, `purchase_request.${requestId}`);
      const { request } = await this.quotable(tx, actor, requestId);
      this.assertOpen(request.status);
      await this.assertSupplier(tx, request.organizationId, input.supplierId);
      const same = {
        requestId,
        supplierId: input.supplierId,
        supplierReference: input.supplierReference,
      };
      if (await tx.purchaseQuotation.findFirst({ where: same })) {
        throw rule('DUPLICATE_QUOTATION', 'That quotation is already recorded.');
      }
      const row = await tx.purchaseQuotation.create({
        data: {
          ...same,
          currency: input.currency,
          amount: input.amount,
          validUntil: optionalDate(input.validUntil),
          note: input.note ?? null,
          recordedById: actor.userId,
        },
      });
      await this.record(
        actor,
        'quotation.recorded',
        'purchase_quotation',
        row.id,
        request.facilityId,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async chooseQuotation(
    actor: Principal,
    id: string,
    input: ChooseQuotationInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.purchaseQuotation.findFirst({
        where: { id, request: { organizationId: organizationOf(actor) } },
      });
      if (!found) throw new NotFoundException('Quotation not found.');
      await this.quotable(tx, actor, found.requestId);
      await lock(tx, `purchase_request.${found.requestId}`);
      const { request, today } = await this.quotable(tx, actor, found.requestId);
      this.assertOpen(request.status);
      if (found.validUntil && fromDate(found.validUntil) < today) {
        throw rule('QUOTATION_EXPIRED', 'That quotation is no longer valid.');
      }
      await tx.purchaseQuotation.updateMany({
        where: { requestId: request.id, id: { not: id } },
        data: { chosenById: null, chosenAt: null, chosenReason: null },
      });
      await tx.purchaseQuotation.update({
        where: { id },
        data: { chosenById: actor.userId, chosenAt: new Date(), chosenReason: input.reason },
      });
      await this.record(
        actor,
        'quotation.chosen',
        'purchase_quotation',
        id,
        request.facilityId,
        meta,
        tx,
      );
    });
  }

  // Supplier returns

  /** Receipt movements of an order with what has already gone back against each. */
  private receivedOn(db: Prisma.TransactionClient, orderId: string) {
    return db.inventoryMovement.findMany({
      where: { kind: 'RECEIVED', goodsReceipt: { orderId } },
      include: { returns: true, lot: { include: { item: true, location: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  private async returnsOf(
    orderId: string,
  ): Promise<Pick<PurchaseOrderDetail, 'returnable' | 'returns'>> {
    const [movements, returns] = await Promise.all([
      this.receivedOn(this.prisma, orderId),
      this.prisma.supplierReturn.findMany({
        where: { orderId },
        include: {
          lines: { include: { movement: { include: { lot: { include: { item: true } } } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const names = await namesOf(
      this.prisma,
      returns.map((row) => row.returnedById),
    );
    return {
      returnable: movements.flatMap((movement) => {
        const left = movement.returns.reduce(
          (sum, line) => sum.sub(line.quantity),
          movement.quantity,
        );
        return left.gt(0)
          ? [
              {
                movementId: movement.id,
                description: movement.lot.item.name,
                batchNumber: movement.lot.batchNumber,
                location: movement.lot.location.name,
                unit: movement.lot.item.unit,
                quantity: Number(left),
              },
            ]
          : [];
      }),
      returns: returns.map((row) => ({
        id: row.id,
        reference: row.reference,
        reason: row.reason,
        supplierReference: row.supplierReference,
        by: names(row.returnedById),
        at: row.createdAt.toISOString(),
        lines: row.lines.map((line) => ({
          description: line.movement.lot.item.name,
          quantity: Number(line.quantity),
          unit: line.movement.lot.item.unit,
        })),
      })),
    };
  }

  /** Takes the goods out of stock. The order and its invoices are left as they were. */
  async returnToSupplier(
    actor: Principal,
    orderId: string,
    input: SupplierReturnInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const places = await ownFacilities(tx, actor);
      const where = { id: orderId, facilityId: { in: places.map((place) => place.id) } };
      if (!(await tx.purchaseOrder.findFirst({ where }))) {
        throw new NotFoundException('Purchase order not found.');
      }
      await lock(tx, `purchase_order.${orderId}`);
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: orderId } });
      if (new Set(input.lines.map((line) => line.movementId)).size !== input.lines.length) {
        throw invalid('lines', 'List each received batch once.');
      }
      const movements = await this.receivedOn(tx, orderId);
      const made = await tx.supplierReturn.create({
        data: {
          orderId,
          reference: await nextReference(tx, order.organizationId, 'SR'),
          reason: input.reason,
          supplierReference: input.supplierReference ?? null,
          returnedById: actor.userId,
        },
      });
      for (const line of input.lines) {
        const movement = movements.find((candidate) => candidate.id === line.movementId);
        if (!movement) throw invalid('lines', 'That was not received on this order.');
        const left = movement.returns.reduce(
          (sum, sent) => sum.sub(sent.quantity),
          movement.quantity,
        );
        if (left.lt(line.quantity)) {
          throw rule('OVER_RETURN', `More ${movement.lot.item.name} than is left to return.`);
        }
        await tx.supplierReturnLine.create({
          data: { returnId: made.id, movementId: movement.id, quantity: line.quantity },
        });
        await this.stock.move(
          tx,
          actor,
          movement.lotId,
          new Decimal(line.quantity).neg(),
          'SUPPLIER_RETURN',
          { reference: made.reference, reason: input.reason },
        );
      }
      await this.record(
        actor,
        'goods.returned',
        'supplier_return',
        made.id,
        order.facilityId,
        meta,
        tx,
      );
      return { id: made.id, reference: made.reference };
    });
  }
}
