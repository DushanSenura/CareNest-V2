/** The asset register: identification, location, condition, transfer and retirement. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AssetDetail, AssetEntry } from '@carenest/types';
import type {
  AssetQuery,
  CreateAssetInput,
  RetireAssetInput,
  TransferAssetInput,
  UpdateAssetInput,
} from '@carenest/validation';
import QRCode from 'qrcode';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, rule } from '../care/common.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  addRecordDocument,
  archiveRecordDocument,
  findRecordDocument,
  listRecordDocuments,
  readRecordDocument,
  type RecordFile,
} from '../documents/record-documents.js';
import { invalid } from '../hr/common.js';
import { lock, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';

const day = (value: Date | null) => (value ? fromDate(value) : null);
const optionalDate = (value: string | null | undefined) => (value ? toDate(value) : null);

const include = {
  facility: { select: { id: true, name: true } },
  room: { select: { id: true, number: true } },
  supplier: { select: { id: true, name: true } },
  orders: { where: { kind: 'REPAIR' as const, status: 'IN_PROGRESS' as const }, take: 1 },
} satisfies Prisma.AssetInclude;
type Row = Prisma.AssetGetPayload<{ include: typeof include }>;

const present = (row: Row): AssetEntry => ({
  id: row.id,
  facility: row.facility,
  tag: row.tag,
  name: row.name,
  category: row.category,
  serialNumber: row.serialNumber,
  room: row.room ? { id: row.room.id, name: row.room.number } : null,
  location: row.location,
  supplier: row.supplier,
  purchasedOn: day(row.purchasedOn),
  purchaseCost: row.purchaseCost?.toFixed(2) ?? null,
  currency: row.currency,
  warrantyExpiresOn: day(row.warrantyExpiresOn),
  condition: row.condition,
  underRepair: row.orders.length > 0,
  retiredOn: day(row.retiredOn),
  note: row.note,
  assignedTo: row.assignedTo,
  disposalMethod: row.disposalMethod,
  version: row.version,
});

@Injectable()
export class AssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly storage: StorageService,
  ) {}

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      'asset',
      id,
      place,
      meta,
      tx,
      undefined,
      'MAINTENANCE',
    );
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    assetId: string,
    kind: string,
    note: string,
  ) {
    return tx.assetEvent.create({
      data: { assetId, kind, note: note.slice(0, 1000), userId: actor.userId },
    });
  }

  async list(actor: Principal, query: AssetQuery) {
    const places = query.facilityId
      ? [await ownFacility(this.prisma, actor, query.facilityId)]
      : await ownFacilities(this.prisma, actor);
    const soon = toDate(addDays(places[0]?.today ?? fromDate(new Date()), 60));
    const where: Prisma.AssetWhereInput = {
      AND: [
        { facilityId: { in: places.map((place) => place.id) }, category: query.category },
        query.state === 'retired' ? { retiredOn: { not: null } } : { retiredOn: null },
        query.state === 'attention'
          ? {
              OR: [
                { condition: { in: ['POOR', 'OUT_OF_ORDER'] } },
                { warrantyExpiresOn: { gte: toDate(places[0]!.today), lte: soon } },
              ],
            }
          : {},
        query.search
          ? {
              OR: [
                { tag: contains(query.search) },
                { name: contains(query.search) },
                { serialNumber: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.asset.findMany({
        where,
        include,
        orderBy: [{ name: 'asc' }, { tag: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.asset.count({ where }),
    ]);
    return new Page(rows.map(present), total, query);
  }

  private async find(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const places = await ownFacilities(tx, actor);
    const row = await tx.asset.findFirst({
      where: { id, facilityId: { in: places.map((place) => place.id) } },
      include,
    });
    if (!row) throw new NotFoundException('Asset not found.');
    return { row, today: places.find((place) => place.id === row.facilityId)!.today };
  }

  async detail(actor: Principal, id: string): Promise<AssetDetail> {
    const { row } = await this.find(this.prisma, actor, id);
    const [events, orders] = await this.prisma.$transaction([
      this.prisma.assetEvent.findMany({ where: { assetId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.workOrder.findMany({
        where: { assetId: id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);
    const names = await namesOf(
      this.prisma,
      events.map((event) => event.userId),
    );
    return {
      ...present(row),
      documents: await listRecordDocuments(this.prisma, { assetId: id }),
      // The tag only: scanning it reveals nothing about the facility or its people.
      qr: await QRCode.toDataURL(row.tag, { margin: 1, width: 240 }),
      events: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
      workOrders: orders.map((order) => ({
        id: order.id,
        reference: order.reference,
        title: order.title,
        status: order.status,
        dueOn: fromDate(order.dueOn),
      })),
    };
  }

  private async assertLinks(
    tx: Prisma.TransactionClient,
    place: { id: string; organizationId: string },
    input: { roomId?: string | null; supplierId?: string | null },
  ) {
    if (
      input.roomId &&
      !(await tx.room.count({ where: { id: input.roomId, facilityId: place.id } }))
    ) {
      throw invalid('roomId', 'Choose a room of this facility.');
    }
    if (
      input.supplierId &&
      !(await tx.supplier.count({
        where: { id: input.supplierId, organizationId: place.organizationId },
      }))
    ) {
      throw invalid('supplierId', 'Choose a supplier.');
    }
  }

  private data(input: Omit<CreateAssetInput, 'facilityId'>) {
    return {
      ...input,
      tag: input.tag.toUpperCase(),
      roomId: input.roomId ?? null,
      supplierId: input.supplierId ?? null,
      purchaseCost: input.purchaseCost ?? null,
      currency: input.currency ?? null,
      purchasedOn: optionalDate(input.purchasedOn),
      warrantyExpiresOn: optionalDate(input.warrantyExpiresOn),
    };
  }

  async create(actor: Principal, input: CreateAssetInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { facilityId, ...fields } = input;
      const place = await ownFacility(tx, actor, facilityId);
      await this.assertLinks(tx, place, fields);
      const row = await tx.asset.create({
        data: {
          ...this.data(fields),
          organizationId: place.organizationId,
          facilityId: place.id,
        },
      });
      await this.event(tx, actor, row.id, 'REGISTERED', `Registered at ${place.name}`);
      await this.record(
        actor,
        'asset.registered',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async update(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateAssetInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.find(tx, actor, id);
      if (row.retiredOn) throw rule('ASSET_RETIRED', 'A retired asset cannot change.');
      await this.assertLinks(tx, { id: row.facilityId, organizationId: row.organizationId }, input);
      const changed = await tx.asset.updateMany({
        where: { id, version },
        data: { ...this.data(input), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      const note =
        input.condition === row.condition
          ? 'Details updated'
          : `Condition changed from ${row.condition} to ${input.condition}`;
      await this.event(tx, actor, id, 'UPDATED', note);
      const holder = input.assignedTo ?? null;
      if (input.assignedTo !== undefined && holder !== row.assignedTo) {
        await this.event(
          tx,
          actor,
          id,
          'ASSIGNED',
          holder ? `Assigned to ${holder}` : `No longer assigned to ${row.assignedTo}`,
        );
      }
      await this.record(actor, 'asset.updated', id, row, meta, tx);
    });
  }

  async transfer(actor: Principal, id: string, input: TransferAssetInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      await this.find(tx, actor, id);
      await lock(tx, `asset.${id}`);
      const { row } = await this.find(tx, actor, id);
      if (row.retiredOn) throw rule('ASSET_RETIRED', 'A retired asset cannot move.');
      const to = await ownFacility(tx, actor, input.facilityId);
      await this.assertLinks(tx, to, input);
      if (to.id !== row.facilityId) {
        const open = await tx.workOrder.count({
          where: { assetId: id, status: { in: ['OPEN', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] } },
        });
        if (open) throw rule('WORK_OPEN', 'Finish the open work on this asset first.');
        // A routine belongs to the place it was planned for.
        await tx.maintenanceSchedule.updateMany({
          where: { assetId: id, active: true },
          data: { active: false, version: { increment: 1 } },
        });
      }
      const changed = await tx.asset.updateMany({
        where: { id, version: input.version },
        data: {
          facilityId: to.id,
          roomId: input.roomId ?? null,
          location: input.location ?? null,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.event(
        tx,
        actor,
        id,
        'TRANSFERRED',
        `Moved from ${row.facility.name} to ${to.name}: ${input.reason}`,
      );
      await this.record(
        actor,
        'asset.transferred',
        id,
        { organizationId: row.organizationId, facilityId: to.id },
        meta,
        tx,
      );
    });
  }

  async retire(actor: Principal, id: string, input: RetireAssetInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      await this.find(tx, actor, id);
      await lock(tx, `asset.${id}`);
      const { row, today } = await this.find(tx, actor, id);
      if (row.retiredOn) throw rule('ASSET_RETIRED', 'That asset is already retired.');
      const open = await tx.workOrder.count({
        where: { assetId: id, status: { in: ['OPEN', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] } },
      });
      if (open) throw rule('WORK_OPEN', 'Finish the open work on this asset first.');
      await tx.maintenanceSchedule.updateMany({
        where: { assetId: id, active: true },
        data: { active: false, version: { increment: 1 } },
      });
      const changed = await tx.asset.updateMany({
        where: { id, version: input.version },
        data: {
          retiredOn: toDate(today),
          disposalMethod: input.disposalMethod,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.event(tx, actor, id, 'RETIRED', `${input.disposalMethod}: ${input.reason}`);
      await this.record(actor, 'asset.retired', id, row, meta, tx);
    });
  }

  async addDocument(
    actor: Principal,
    id: string,
    title: string,
    file: RecordFile,
    meta: RequestMeta,
  ) {
    const { row } = await this.find(this.prisma, actor, id);
    return addRecordDocument(
      this.prisma,
      this.storage,
      { assetId: id, organizationId: row.organizationId },
      { title, file, uploadedById: actor.userId },
      async (tx) => {
        await this.event(tx, actor, id, 'DOCUMENT', `Added ${title}`);
        await this.record(actor, 'asset.document_added', id, row, meta, tx);
      },
    );
  }

  private async documentRow(actor: Principal, documentId: string) {
    const document = await findRecordDocument(this.prisma, documentId);
    if (!document.assetId) throw new NotFoundException('Document not found.');
    // Throws unless the asset is at one of the caller's facilities.
    const { row } = await this.find(this.prisma, actor, document.assetId);
    return { document, asset: row };
  }

  async downloadDocument(actor: Principal, documentId: string, meta: RequestMeta) {
    const { document, asset } = await this.documentRow(actor, documentId);
    const file = await readRecordDocument(this.storage, document);
    await this.prisma.$transaction((tx) =>
      this.record(actor, 'asset.document_downloaded', asset.id, asset, meta, tx),
    );
    return file;
  }

  async archiveDocument(actor: Principal, documentId: string, reason: string, meta: RequestMeta) {
    const { document, asset } = await this.documentRow(actor, documentId);
    await this.prisma.$transaction(async (tx) => {
      await archiveRecordDocument(tx, document.id, reason);
      await this.event(tx, actor, asset.id, 'DOCUMENT', `Archived ${document.title}: ${reason}`);
      await this.record(actor, 'asset.document_archived', asset.id, asset, meta, tx);
    });
  }
}
