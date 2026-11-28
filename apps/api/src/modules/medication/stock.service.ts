/** Medication catalogue, batches, reorder levels and the stock movement ledger. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BatchEntry,
  MedicationEntry,
  StockLevelEntry,
  StockMovementEntry,
} from '@carenest/types';
import type {
  AdjustStockInput,
  BatchQuery,
  CreateMedicationInput,
  DisposeStockInput,
  MedicationQuery,
  MovementQuery,
  ReceiveStockInput,
  ReorderLevelInput,
  TransferStockInput,
  UpdateMedicationInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { resolvePlace } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { invalid, MedicationAccess, medicationLabel, medicationRef, round } from './common.js';

/** Stock expiring within this many days is shown as expiring. */
export const EXPIRING_DAYS = 30;

const batchInclude = {
  facility: { select: { id: true, name: true, timezone: true } },
  medication: true,
} as const;
type BatchRow = Prisma.MedicationBatchGetPayload<{ include: typeof batchInclude }>;

@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MedicationAccess,
  ) {}

  private organization(actor: Principal): string {
    const { organizationId } = actor.scope;
    if (!organizationId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Choose an organization role.' });
    }
    return organizationId;
  }

  /** Stock belongs to a facility; a branch role sees its facility's stock. */
  scope(actor: Principal) {
    const { facilityId } = actor.scope;
    return { organizationId: this.organization(actor), ...(facilityId ? { facilityId } : {}) };
  }

  // Catalogue

  async medications(actor: Principal, query: MedicationQuery) {
    const where: Prisma.MedicationWhereInput = {
      organizationId: this.organization(actor),
      active: query.active === undefined ? undefined : query.active === 'true',
      ...(query.search ? { name: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.medication.findMany({
        where,
        orderBy: [{ name: 'asc' }, { strength: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.medication.count({ where }),
    ]);
    const items: MedicationEntry[] = rows.map(
      ({ organizationId: _organization, createdAt: _created, updatedAt: _updated, ...item }) =>
        item,
    );
    return new Page(items, total, query);
  }

  async createMedication(actor: Principal, input: CreateMedicationInput, meta: RequestMeta) {
    const organizationId = this.organization(actor);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.medication.create({ data: { ...input, organizationId } });
      await this.log(actor, 'medication.created', 'medication', row.id, meta, tx);
      return { id: row.id };
    });
  }

  async updateMedication(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateMedicationInput,
    meta: RequestMeta,
  ) {
    const organizationId = this.organization(actor);
    const row = await this.prisma.medication.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { prescriptions: true, batches: true } } },
    });
    if (!row) throw new NotFoundException('Medicine not found.');
    const identity = ['name', 'strength', 'form', 'unit'] as const;
    // What a prescription or stock record refers to must keep meaning the same medicine.
    if (
      (row._count.prescriptions || row._count.batches) &&
      identity.some((key) => row[key] !== changes[key])
    ) {
      throw rule(
        'MEDICATION_IN_USE',
        'Name, strength, form and unit are fixed once used. Add a new medicine instead.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.medication.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.log(actor, 'medication.updated', 'medication', id, meta, tx);
    });
    return { id };
  }

  // Batches and movements

  async batches(actor: Principal, query: BatchQuery) {
    const today = new Date(new Date().toISOString().slice(0, 10));
    const soon = toDate(addDays(fromDate(today), EXPIRING_DAYS));
    const where: Prisma.MedicationBatchWhereInput = {
      AND: [
        this.scope(actor),
        { facilityId: query.facilityId, medicationId: query.medicationId },
        query.expiry === 'expired' ? { expiresOn: { lt: today }, quantity: { gt: 0 } } : {},
        query.expiry === 'expiring'
          ? { expiresOn: { gte: today, lte: soon }, quantity: { gt: 0 } }
          : {},
        query.inStock === 'true' ? { quantity: { gt: 0 } } : {},
        query.search
          ? {
              OR: [
                { batchNumber: contains(query.search) },
                { medication: { name: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.medicationBatch.findMany({
        where,
        include: batchInclude,
        // First to expire first.
        orderBy: [{ expiresOn: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.medicationBatch.count({ where }),
    ]);
    return new Page(
      rows.map((row) => this.batch(row)),
      total,
      query,
    );
  }

  private batch(row: BatchRow): BatchEntry {
    const today = nowIn(row.facility.timezone).date;
    const expiresOn = fromDate(row.expiresOn);
    return {
      id: row.id,
      facility: { id: row.facility.id, name: row.facility.name },
      medication: medicationRef(row.medication),
      batchNumber: row.batchNumber,
      expiresOn,
      expiry:
        expiresOn < today
          ? 'EXPIRED'
          : expiresOn <= addDays(today, EXPIRING_DAYS)
            ? 'EXPIRING'
            : 'OK',
      quantity: Number(row.quantity),
      supplier: row.supplier,
    };
  }

  async movements(actor: Principal, query: MovementQuery) {
    const where: Prisma.StockMovementWhereInput = {
      batch: {
        AND: [
          this.scope(actor),
          { facilityId: query.facilityId },
          query.search
            ? {
                OR: [
                  { batchNumber: contains(query.search) },
                  { medication: { name: contains(query.search) } },
                ],
              }
            : {},
        ],
      },
      batchId: query.batchId,
      kind: query.kind,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: { batch: { include: batchInclude } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.userId),
    );
    const items: StockMovementEntry[] = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      medication: medicationLabel(row.batch.medication),
      unit: row.batch.medication.unit,
      batchNumber: row.batch.batchNumber,
      facility: { id: row.batch.facility.id, name: row.batch.facility.name },
      quantity: Number(row.quantity),
      balanceAfter: Number(row.balanceAfter),
      reason: row.reason,
      by: names(row.userId),
      at: row.createdAt.toISOString(),
    }));
    return new Page(items, total, query);
  }

  /** Available stock per facility and medicine, with those at or below their reorder level first. */
  async levels(actor: Principal): Promise<StockLevelEntry[]> {
    const scope = this.scope(actor);
    const facilities = await this.prisma.facility.findMany({
      where: {
        organizationId: scope.organizationId,
        ...(actor.scope.facilityId ? { id: actor.scope.facilityId } : {}),
      },
      select: { id: true, name: true, timezone: true },
    });
    const batches = await this.prisma.medicationBatch.findMany({
      where: scope,
      include: { medication: true },
    });
    const levels = await this.prisma.medicationStockLevel.findMany({
      where: { medication: { organizationId: scope.organizationId } },
      include: { medication: true },
    });
    const entries = new Map<string, StockLevelEntry>();
    const entry = (
      facilityId: string,
      medication: Parameters<typeof medicationRef>[0],
    ): StockLevelEntry | null => {
      const facility = facilities.find((f) => f.id === facilityId);
      if (!facility) return null;
      const key = `${facilityId}:${medication.id}`;
      const found = entries.get(key) ?? {
        id: key,
        facility: { id: facility.id, name: facility.name },
        medication: medicationRef(medication),
        available: 0,
        expired: 0,
        reorderLevel: null,
        low: false,
      };
      entries.set(key, found);
      return found;
    };
    for (const batch of batches) {
      const target = entry(batch.facilityId, batch.medication);
      if (!target) continue;
      const zone = facilities.find((f) => f.id === batch.facilityId)!.timezone;
      const field = fromDate(batch.expiresOn) < nowIn(zone).date ? 'expired' : 'available';
      target[field] = round(target[field] + Number(batch.quantity));
    }
    for (const level of levels) {
      const target = entry(level.facilityId, level.medication);
      if (target) target.reorderLevel = Number(level.reorderLevel);
    }
    return [...entries.values()]
      .map((item) => ({
        ...item,
        low: item.reorderLevel !== null && item.available <= item.reorderLevel,
      }))
      .sort(
        (a, b) =>
          Number(b.low) - Number(a.low) || a.medication.label.localeCompare(b.medication.label),
      );
  }

  async setReorderLevel(actor: Principal, input: ReorderLevelInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(tx, actor, input.facilityId, actor.scope.branchId);
      await this.medicine(tx, place.organizationId, input.medicationId);
      const { facilityId, medicationId, reorderLevel } = input;
      await tx.medicationStockLevel.upsert({
        where: { facilityId_medicationId: { facilityId, medicationId } },
        create: { facilityId, medicationId, reorderLevel, updatedById: actor.userId },
        update: { reorderLevel, updatedById: actor.userId },
      });
      await this.access.record(
        actor,
        'stock.reorder_level_set',
        'medication',
        medicationId,
        place,
        meta,
        tx,
      );
    });
    return this.levels(actor);
  }

  receive(actor: Principal, input: ReceiveStockInput, key: string, meta: RequestMeta) {
    return this.access.once(actor, key, 'stock.receive', input, async (tx) => {
      const place = await resolvePlace(tx, actor, input.facilityId, actor.scope.branchId);
      const medicine = await this.medicine(tx, place.organizationId, input.medicationId);
      if (!medicine.active) throw invalid('medicationId', 'That medicine is no longer in use.');
      const { timezone } = await tx.facility.findUniqueOrThrow({
        where: { id: place.facilityId },
        select: { timezone: true },
      });
      if (input.expiresOn <= nowIn(timezone).date) {
        throw invalid('expiresOn', 'Expired stock cannot be received.');
      }
      const batch = await this.findOrOpenBatch(tx, {
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        medicationId: medicine.id,
        batchNumber: input.batchNumber,
        expiresOn: toDate(input.expiresOn),
        supplier: input.supplier ?? null,
      });
      await this.access.move(tx, actor, batch.id, input.quantity, 'RECEIVED', {
        reason: input.note ?? null,
      });
      await this.access.record(
        actor,
        'stock.received',
        'medication_batch',
        batch.id,
        place,
        meta,
        tx,
      );
      return { batchId: batch.id };
    });
  }

  /** A stock count: the difference from the recorded balance becomes an adjustment. */
  adjust(actor: Principal, id: string, input: AdjustStockInput, key: string, meta: RequestMeta) {
    return this.access.once(actor, key, `stock.adjust.${id}`, input, async (tx) => {
      const batch = await this.find(actor, id, tx);
      // Locks the batch, then confirms nobody moved stock since it was counted.
      const same = await tx.medicationBatch.updateMany({
        where: { id, quantity: input.expectedQuantity },
        data: { quantity: input.expectedQuantity },
      });
      if (!same.count) {
        throw rule('STOCK_CHANGED', 'The balance changed since you counted. Check and try again.');
      }
      const difference = round(input.countedQuantity - input.expectedQuantity);
      if (difference === 0) throw rule('NO_DIFFERENCE', 'The count matches the recorded balance.');
      await this.access.move(tx, actor, id, difference, 'ADJUSTMENT', { reason: input.reason });
      await this.access.record(actor, 'stock.adjusted', 'medication_batch', id, batch, meta, tx);
      return { batchId: id };
    });
  }

  dispose(actor: Principal, id: string, input: DisposeStockInput, key: string, meta: RequestMeta) {
    return this.access.once(actor, key, `stock.dispose.${id}`, input, async (tx) => {
      const batch = await this.find(actor, id, tx);
      await this.access.move(tx, actor, id, -input.quantity, 'DISPOSED', { reason: input.reason });
      await this.access.record(actor, 'stock.disposed', 'medication_batch', id, batch, meta, tx);
      return { batchId: id };
    });
  }

  /** Moves unexpired stock to another facility of the organization, in one step. */
  transfer(
    actor: Principal,
    id: string,
    input: TransferStockInput,
    key: string,
    meta: RequestMeta,
  ) {
    return this.access.once(actor, key, `stock.transfer.${id}`, input, async (tx) => {
      const batch = await this.find(actor, id, tx);
      const destination = await tx.facility.findFirst({
        where: {
          id: input.toFacilityId,
          organizationId: batch.organizationId,
          status: 'ACTIVE',
        },
      });
      if (!destination || destination.id === batch.facilityId) {
        throw invalid('toFacilityId', 'Choose another active facility.');
      }
      if (fromDate(batch.expiresOn) < nowIn(destination.timezone).date) {
        throw rule('BATCH_EXPIRED', 'Expired stock can only be disposed of.');
      }
      const target = await this.findOrOpenBatch(tx, {
        organizationId: batch.organizationId,
        facilityId: destination.id,
        medicationId: batch.medicationId,
        batchNumber: batch.batchNumber,
        expiresOn: batch.expiresOn,
        supplier: batch.supplier,
      });
      await this.access.move(tx, actor, id, -input.quantity, 'TRANSFER_OUT', {
        reason: `To ${destination.name}. ${input.reason}`.slice(0, 1000),
      });
      await this.access.move(tx, actor, target.id, input.quantity, 'TRANSFER_IN', {
        reason: `From ${batch.facility.name}. ${input.reason}`.slice(0, 1000),
      });
      await this.access.record(
        actor,
        'stock.transferred',
        'medication_batch',
        id,
        batch,
        meta,
        tx,
        { to: destination.id },
      );
      return { batchId: target.id };
    });
  }

  /** Facilities stock can be sent to. */
  destinations(actor: Principal) {
    return this.prisma.facility.findMany({
      where: { organizationId: this.organization(actor), status: 'ACTIVE' },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  private async findOrOpenBatch(
    tx: Prisma.TransactionClient,
    data: Omit<Prisma.MedicationBatchUncheckedCreateInput, 'quantity'> & { expiresOn: Date },
  ) {
    const { facilityId, medicationId, batchNumber } = data;
    await this.access.lock(tx, `batch.${facilityId}.${medicationId}.${batchNumber}`);
    const found = await tx.medicationBatch.findUnique({
      where: {
        facilityId_medicationId_batchNumber: { facilityId, medicationId, batchNumber },
      },
    });
    if (found && found.expiresOn.getTime() !== data.expiresOn.getTime()) {
      throw rule(
        'BATCH_MISMATCH',
        `Batch ${batchNumber} is recorded with expiry ${fromDate(found.expiresOn)}.`,
      );
    }
    // A new batch opens empty; its first movement gives it a balance.
    return found ?? tx.medicationBatch.create({ data: { ...data, quantity: 0 } });
  }

  private async medicine(tx: Prisma.TransactionClient, organizationId: string, id: string) {
    const row = await tx.medication.findFirst({ where: { id, organizationId } });
    if (!row) throw invalid('medicationId', 'Choose a medicine from the catalogue.');
    return row;
  }

  private async find(actor: Principal, id: string, db: Prisma.TransactionClient) {
    const row = await db.medicationBatch.findFirst({
      where: { id, ...this.scope(actor) },
      include: batchInclude,
    });
    if (!row) throw new NotFoundException('Batch not found.');
    return row;
  }

  private log(
    actor: Principal,
    action: string,
    type: string,
    id: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      type,
      id,
      { organizationId: this.organization(actor), facilityId: actor.scope.facilityId! },
      meta,
      tx,
    );
  }
}
