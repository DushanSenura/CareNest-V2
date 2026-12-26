/**
 * The inventory catalogue, locations and the stock ledger. A balance changes only together with a
 * movement that explains it, and never goes below zero.
 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import type {
  CountEntry,
  InventoryMovementEntry,
  InventoryOptions,
  InventoryReport,
  InventorySummary,
  ItemEntry,
  LocationEntry,
  LotEntry,
} from '@carenest/types';
import type {
  CreateItemInput,
  CreateLocationInput,
  DateRange,
  ItemQuery,
  ItemReorderInput,
  OpeningStockInput,
  SaveCountInput,
  StartCountInput,
  StockAdjustmentInput,
  StockIssueInput,
  StockQuery,
  StockTransferInput,
  UpdateItemInput,
  UpdateLocationInput,
  KitchenTransferInput,
} from '@carenest/validation';
import { WRITE_OFF_KINDS } from '@carenest/validation';
import { runOnce } from '../../common/idempotency.js';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { InventoryMovementKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';

const Decimal = Prisma.Decimal;
type Amount = Prisma.Decimal;
const ZERO = new Decimal(0);
const total = (values: Amount[]) => values.reduce((sum, value) => sum.add(value), ZERO);
const worth = (lot: { quantity: Amount; unitCost: Amount }) => lot.quantity.mul(lot.unitCost);
const day = (value: Date | null) => (value ? fromDate(value) : null);

const facility = { select: { id: true, name: true } } as const;

@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  record(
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
      // A catalogue change names no facility.
      { organizationId: organizationOf(actor), facilityId: facilityId as string },
      meta,
      tx,
      metadata,
      'INVENTORY',
    );
  }

  private async reach(actor: Principal, facilityId?: string) {
    return facilityId
      ? [await ownFacility(this.prisma, actor, facilityId)]
      : ownFacilities(this.prisma, actor);
  }

  async options(actor: Principal): Promise<InventoryOptions> {
    const organizationId = organizationOf(actor);
    const facilities = await ownFacilities(this.prisma, actor);
    const [locations, items, suppliers] = await Promise.all([
      this.prisma.stockLocation.findMany({
        where: { facilityId: { in: facilities.map((row) => row.id) } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.inventoryItem.findMany({
        where: { organizationId, active: true },
        orderBy: { name: 'asc' },
        take: 2000,
      }),
      this.prisma.supplier.findMany({
        where: { organizationId, active: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      facilities: facilities.map(({ id, name, today }) => ({ id, name, today })),
      locations: locations.map(({ id, name, facilityId, kind, active }) => ({
        id,
        name,
        facilityId,
        kind,
        active,
      })),
      items: items.map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        unit: row.unit,
        purchaseUnit: row.purchaseUnit,
        unitsPerPurchase: Number(row.unitsPerPurchase),
        tracksExpiry: row.tracksExpiry,
      })),
      suppliers,
      ingredients: actor.permissions.has('inventory.manage')
        ? await this.prisma.ingredient.findMany({
            where: { organizationId, active: true },
            select: { id: true, name: true, unit: true },
            orderBy: { name: 'asc' },
          })
        : [],
    };
  }

  // Catalogue

  /** Every item with what is on hand at the facilities concerned. */
  private async holdings(
    actor: Principal,
    facilityIds: string[],
    where: Prisma.InventoryItemWhereInput,
  ) {
    const rows = await this.prisma.inventoryItem.findMany({
      where: { AND: [{ organizationId: organizationOf(actor) }, where] },
      include: {
        lots: {
          where: { location: { facilityId: { in: facilityIds } } },
          select: { quantity: true, unitCost: true, location: { select: { facilityId: true } } },
        },
        reorderLevels: { where: { facilityId: { in: facilityIds } } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 5000,
    });
    return rows.map((row) => {
      const onHand = total(row.lots.map((lot) => lot.quantity));
      // Low means low at any one facility, whatever the others hold.
      const low = row.reorderLevels.some((level) =>
        total(
          row.lots
            .filter((lot) => lot.location.facilityId === level.facilityId)
            .map((lot) => lot.quantity),
        ).lte(level.level),
      );
      return { row, onHand, low: row.active && low };
    });
  }

  async items(actor: Principal, query: ItemQuery) {
    const places = await this.reach(actor, query.facilityId);
    const all = await this.holdings(
      actor,
      places.map((place) => place.id),
      {
        category: query.category,
        ...(query.search
          ? {
              OR: [
                { name: contains(query.search) },
                { sku: contains(query.search) },
                { barcode: query.search },
              ],
            }
          : {}),
      },
    );
    const chosen = all.filter(
      (item) =>
        !query.stock ||
        (query.stock === 'low' ? item.low : item.row.active && item.onHand.isZero()),
    );
    const { skip, take } = pageArgs(query);
    const items: ItemEntry[] = chosen.slice(skip, skip + take).map(({ row, onHand, low }) => ({
      id: row.id,
      sku: row.sku,
      name: row.name,
      category: row.category,
      unit: row.unit,
      barcode: row.barcode,
      purchaseUnit: row.purchaseUnit,
      unitsPerPurchase: Number(row.unitsPerPurchase),
      tracksExpiry: row.tracksExpiry,
      active: row.active,
      onHand: Number(onHand),
      reorderLevel:
        places.length === 1 && row.reorderLevels[0] ? Number(row.reorderLevels[0].level) : null,
      low,
      version: row.version,
    }));
    return new Page(items, chosen.length, query);
  }

  async createItem(actor: Principal, input: CreateItemInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.inventoryItem.create({
        data: {
          ...input,
          sku: input.sku.toUpperCase(),
          organizationId: organizationOf(actor),
        },
      });
      await this.record(actor, 'item.created', 'inventory_item', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updateItem(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateItemInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.inventoryItem.findFirst({
        where: { id, organizationId: organizationOf(actor) },
        include: { lots: { take: 1 } },
      });
      if (!found) throw new NotFoundException('Item not found.');
      // Quantities already recorded would silently change meaning.
      if (found.unit !== input.unit && found.lots.length > 0) {
        throw rule('UNIT_IN_USE', 'The unit is used by stock and cannot change.');
      }
      const changed = await tx.inventoryItem.updateMany({
        where: { id, version },
        data: { ...input, sku: input.sku.toUpperCase(), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'item.updated', 'inventory_item', id, null, meta, tx);
    });
  }

  async locations(actor: Principal): Promise<LocationEntry[]> {
    const ids = (await ownFacilities(this.prisma, actor)).map((row) => row.id);
    const rows = await this.prisma.stockLocation.findMany({
      where: { facilityId: { in: ids } },
      include: { facility, lots: { where: { quantity: { gt: 0 } } } },
      orderBy: [{ facility: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      name: row.name,
      kind: row.kind,
      active: row.active,
      lots: row.lots.length,
      value: total(row.lots.map(worth)).toFixed(2),
      version: row.version,
    }));
  }

  async createLocation(actor: Principal, input: CreateLocationInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const row = await tx.stockLocation.create({
        data: { ...input, organizationId: place.organizationId },
      });
      await this.record(actor, 'location.created', 'stock_location', row.id, place.id, meta, tx);
      return { id: row.id };
    });
  }

  /** A location of a facility in reach. */
  async location(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const places = await ownFacilities(tx, actor);
    const row = await tx.stockLocation.findFirst({
      where: { id, facilityId: { in: places.map((place) => place.id) } },
    });
    if (!row) throw new NotFoundException('Location not found.');
    return { row, today: places.find((place) => place.id === row.facilityId)!.today };
  }

  async updateLocation(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateLocationInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.location(tx, actor, id);
      if (!input.active) {
        const held = await tx.stockLot.count({ where: { locationId: id, quantity: { gt: 0 } } });
        if (held) throw rule('LOCATION_NOT_EMPTY', 'Move the stock out before closing it.');
      }
      const changed = await tx.stockLocation.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'location.updated', 'stock_location', id, row.facilityId, meta, tx);
    });
  }

  async setReorderLevel(actor: Principal, input: ItemReorderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const item = await tx.inventoryItem.findFirst({
        where: { id: input.itemId, organizationId: place.organizationId },
      });
      if (!item) throw new NotFoundException('Item not found.');
      const key = { itemId_facilityId: { itemId: item.id, facilityId: place.id } };
      await tx.reorderLevel.upsert({
        where: key,
        create: input,
        update: { level: input.level },
      });
      await this.record(
        actor,
        'item.reorder_level_set',
        'inventory_item',
        item.id,
        place.id,
        meta,
        tx,
      );
    });
  }

  // The ledger

  /** Changes a lot and writes the movement. The lot is locked and read inside this call. */
  async move(
    tx: Prisma.TransactionClient,
    actor: Principal,
    lotId: string,
    change: Amount,
    kind: InventoryMovementKind,
    extra: {
      reason?: string | null;
      reference?: string | null;
      goodsReceiptId?: string;
      /** The cost of stock coming in, averaged with what is already held. */
      incomingCost?: Amount;
    } = {},
  ) {
    await lock(tx, `lot.${lotId}`);
    const lot = await tx.stockLot.findUniqueOrThrow({ where: { id: lotId } });
    const balance = lot.quantity.add(change);
    if (balance.isNegative()) {
      throw rule('INSUFFICIENT_STOCK', 'There is not enough stock in that batch.');
    }
    const { incomingCost, ...details } = extra;
    const unitCost =
      incomingCost && change.gt(0)
        ? worth(lot).add(change.mul(incomingCost)).div(balance).toDecimalPlaces(4)
        : lot.unitCost;
    await tx.stockLot.update({ where: { id: lotId }, data: { quantity: balance, unitCost } });
    await tx.inventoryMovement.create({
      data: {
        lotId,
        kind,
        quantity: change,
        balanceAfter: balance,
        unitCost: incomingCost ?? lot.unitCost,
        userId: actor.userId,
        ...details,
      },
    });
    return balance;
  }

  /** The lot for a batch at a location, created empty when it is new. */
  async lotFor(
    tx: Prisma.TransactionClient,
    itemId: string,
    locationId: string,
    batchNumber: string,
    expiresOn: string | null,
    unitCost: Amount,
  ) {
    await lock(tx, `batch.${itemId}.${locationId}.${batchNumber}`);
    const found = await tx.stockLot.findUnique({
      where: { itemId_locationId_batchNumber: { itemId, locationId, batchNumber } },
    });
    if (!found) {
      return tx.stockLot.create({
        data: {
          itemId,
          locationId,
          batchNumber,
          expiresOn: expiresOn ? toDate(expiresOn) : null,
          quantity: 0,
          unitCost,
        },
      });
    }
    if (day(found.expiresOn) === expiresOn) return found;
    // An emptied batch may be reused with a new expiry; stock in hand may not be relabelled.
    if (found.quantity.gt(0)) {
      throw rule('BATCH_MISMATCH', 'That batch is held with a different expiry date.');
    }
    return tx.stockLot.update({
      where: { id: found.id },
      data: { expiresOn: expiresOn ? toDate(expiresOn) : null },
    });
  }

  private async lot(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const places = await ownFacilities(tx, actor);
    const row = await tx.stockLot.findFirst({
      where: { id, location: { facilityId: { in: places.map((place) => place.id) } } },
      include: { location: true },
    });
    if (!row) throw new NotFoundException('Stock not found.');
    return { row, today: places.find((place) => place.id === row.location.facilityId)!.today };
  }

  opening(actor: Principal, key: string | undefined, input: OpeningStockInput, meta: RequestMeta) {
    return runOnce(this.prisma, actor.userId, key, 'stock.opening', input, async (tx) => {
      const { row: place, today } = await this.location(tx, actor, input.locationId);
      const item = await tx.inventoryItem.findFirst({
        where: { id: input.itemId, organizationId: place.organizationId },
      });
      if (!item) throw invalid('itemId', 'Choose an item.');
      if (!place.active) throw invalid('locationId', 'That location is closed.');
      if (item.tracksExpiry && !input.expiresOn) {
        throw invalid('expiresOn', 'This item needs an expiry date.');
      }
      if (input.expiresOn && input.expiresOn < today) {
        throw invalid('expiresOn', 'That stock has expired.');
      }
      const cost = new Decimal(input.unitCost);
      const lot = await this.lotFor(
        tx,
        item.id,
        place.id,
        input.batchNumber,
        input.expiresOn ?? null,
        cost,
      );
      await this.move(tx, actor, lot.id, new Decimal(input.quantity), 'OPENING', {
        reason: input.reason,
        incomingCost: cost,
      });
      await this.record(actor, 'stock.opened', 'stock_lot', lot.id, place.facilityId, meta, tx);
      return { id: lot.id };
    });
  }

  issue(actor: Principal, key: string | undefined, input: StockIssueInput, meta: RequestMeta) {
    return runOnce(this.prisma, actor.userId, key, 'stock.issue', input, async (tx) => {
      const { row, today } = await this.lot(tx, actor, input.lotId);
      if (WRITE_OFF_KINDS.includes(input.kind) && !actor.permissions.has('inventory.adjust')) {
        throw new ForbiddenException('Writing stock off needs the right to adjust stock.');
      }
      if (input.kind === 'EXPIRED' && !(row.expiresOn && fromDate(row.expiresOn) < today)) {
        throw rule('NOT_EXPIRED', 'That batch has not expired.');
      }
      if (input.kind === 'ISSUED' && row.expiresOn && fromDate(row.expiresOn) < today) {
        throw rule('BATCH_EXPIRED', 'Expired stock cannot be issued.');
      }
      const change = new Decimal(input.quantity).mul(input.kind === 'RETURNED' ? 1 : -1);
      await this.move(tx, actor, row.id, change, input.kind, { reason: input.reason });
      await this.record(
        actor,
        'stock.moved',
        'stock_lot',
        row.id,
        row.location.facilityId,
        meta,
        tx,
        { kind: input.kind },
      );
      return { id: row.id };
    });
  }

  /** The goods leave this ledger and enter the kitchen's, so neither counts them twice. */
  toKitchen(
    actor: Principal,
    key: string | undefined,
    input: KitchenTransferInput,
    meta: RequestMeta,
  ) {
    return runOnce(this.prisma, actor.userId, key, 'stock.to_kitchen', input, async (tx) => {
      const { row, today } = await this.lot(tx, actor, input.lotId);
      if (row.expiresOn && fromDate(row.expiresOn) < today) {
        throw rule('BATCH_EXPIRED', 'Expired stock cannot be issued.');
      }
      const { facilityId, organizationId } = row.location;
      const ingredient = await tx.ingredient.findFirst({
        where: { id: input.ingredientId, organizationId, active: true },
      });
      if (!ingredient) throw invalid('ingredientId', 'Choose an ingredient.');
      await this.move(tx, actor, row.id, new Decimal(input.quantity).mul(-1), 'ISSUED', {
        reason: input.reason,
        reference: 'KITCHEN',
      });
      await lock(tx, `kitchen.${facilityId}.${ingredient.id}`);
      const added = new Decimal(input.kitchenQuantity);
      const shelf = await tx.kitchenStock.upsert({
        where: { facilityId_ingredientId: { facilityId, ingredientId: ingredient.id } },
        create: { organizationId, facilityId, ingredientId: ingredient.id, quantity: added },
        update: { quantity: { increment: added } },
      });
      await tx.kitchenMovement.create({
        data: {
          stockId: shelf.id,
          kind: 'RECEIVED',
          quantity: added,
          balanceAfter: shelf.quantity,
          expiresOn: row.expiresOn,
          reason: input.reason,
          userId: actor.userId,
        },
      });
      await this.record(actor, 'stock.to_kitchen', 'stock_lot', row.id, facilityId, meta, tx);
      return { id: row.id };
    });
  }

  adjust(
    actor: Principal,
    key: string | undefined,
    input: StockAdjustmentInput,
    meta: RequestMeta,
  ) {
    return runOnce(this.prisma, actor.userId, key, 'stock.adjust', input, async (tx) => {
      const { row } = await this.lot(tx, actor, input.lotId);
      const change = new Decimal(input.quantity).mul(input.increase ? 1 : -1);
      await this.move(tx, actor, row.id, change, 'ADJUSTMENT', { reason: input.reason });
      await this.record(
        actor,
        'stock.adjusted',
        'stock_lot',
        row.id,
        row.location.facilityId,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  transfer(
    actor: Principal,
    key: string | undefined,
    input: StockTransferInput,
    meta: RequestMeta,
  ) {
    return runOnce(this.prisma, actor.userId, key, 'stock.transfer', input, async (tx) => {
      const { row } = await this.lot(tx, actor, input.lotId);
      const { row: to } = await this.location(tx, actor, input.toLocationId);
      if (to.id === row.locationId) throw invalid('toLocationId', 'Choose another location.');
      if (!to.active) throw invalid('toLocationId', 'That location is closed.');
      const quantity = new Decimal(input.quantity);
      const reference = `T-${row.id.slice(0, 8)}`;
      await this.move(tx, actor, row.id, quantity.neg(), 'TRANSFER_OUT', {
        reason: input.reason,
        reference,
      });
      const target = await this.lotFor(
        tx,
        row.itemId,
        to.id,
        row.batchNumber,
        day(row.expiresOn),
        row.unitCost,
      );
      await this.move(tx, actor, target.id, quantity, 'TRANSFER_IN', {
        reason: input.reason,
        reference,
        incomingCost: row.unitCost,
      });
      await this.record(
        actor,
        'stock.transferred',
        'stock_lot',
        row.id,
        row.location.facilityId,
        meta,
        tx,
      );
      return { id: target.id };
    });
  }

  async lots(actor: Principal, query: StockQuery) {
    const places = await ownFacilities(this.prisma, actor);
    const where: Prisma.StockLotWhereInput = {
      quantity: { gt: 0 },
      locationId: query.locationId,
      itemId: query.itemId,
      location: { facilityId: { in: places.map((place) => place.id) } },
      ...(query.search
        ? {
            OR: [
              { item: { name: contains(query.search) } },
              { item: { sku: contains(query.search) } },
              { batchNumber: contains(query.search) },
            ],
          }
        : {}),
    };
    const [rows, count] = await this.prisma.$transaction([
      this.prisma.stockLot.findMany({
        where,
        include: { item: true, location: { include: { facility } } },
        orderBy: [{ item: { name: 'asc' } }, { expiresOn: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.stockLot.count({ where }),
    ]);
    const items: LotEntry[] = rows.map((row) => {
      const today = places.find((place) => place.id === row.location.facilityId)!.today;
      return {
        id: row.id,
        item: { id: row.item.id, name: row.item.name, sku: row.item.sku, unit: row.item.unit },
        location: { id: row.locationId, name: row.location.name },
        facility: row.location.facility,
        batchNumber: row.batchNumber,
        expiresOn: day(row.expiresOn),
        expired: !!row.expiresOn && fromDate(row.expiresOn) < today,
        quantity: Number(row.quantity),
        unitCost: row.unitCost.toFixed(2),
        value: worth(row).toFixed(2),
      };
    });
    return new Page(items, count, query);
  }

  async movements(actor: Principal, query: StockQuery) {
    const places = await ownFacilities(this.prisma, actor);
    const where: Prisma.InventoryMovementWhereInput = {
      lot: {
        locationId: query.locationId,
        itemId: query.itemId,
        location: { facilityId: { in: places.map((place) => place.id) } },
        ...(query.search ? { item: { name: contains(query.search) } } : {}),
      },
    };
    const [rows, count] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        include: { lot: { include: { item: true, location: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.userId),
    );
    const items: InventoryMovementEntry[] = rows.map((row) => ({
      id: row.id,
      item: row.lot.item.name,
      unit: row.lot.item.unit,
      location: row.lot.location.name,
      batchNumber: row.lot.batchNumber,
      kind: row.kind,
      quantity: Number(row.quantity),
      balanceAfter: Number(row.balanceAfter),
      reason: row.reason,
      reference: row.reference,
      by: names(row.userId),
      at: row.createdAt.toISOString(),
    }));
    return new Page(items, count, query);
  }

  // Counts

  async counts(actor: Principal): Promise<CountEntry[]> {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.stockCount.findMany({
      where: { location: { facilityId: { in: places.map((place) => place.id) } } },
      include: {
        location: true,
        lines: { include: { lot: { include: { item: true } } } },
      },
      orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
      take: 30,
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.startedById, ...(row.closedById ? [row.closedById] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      location: { id: row.locationId, name: row.location.name },
      status: row.status,
      note: row.note,
      startedBy: names(row.startedById),
      startedAt: row.startedAt.toISOString(),
      closedBy: row.closedById ? names(row.closedById) : null,
      lines: row.lines
        .map((line) => ({
          lotId: line.lotId,
          item: line.lot.item.name,
          unit: line.lot.item.unit,
          batchNumber: line.lot.batchNumber,
          expected: Number(line.expected),
          counted: line.counted === null ? null : Number(line.counted),
        }))
        .sort((a, b) => a.item.localeCompare(b.item) || a.batchNumber.localeCompare(b.batchNumber)),
      version: row.version,
    }));
  }

  async startCount(actor: Principal, input: StartCountInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { row: place } = await this.location(tx, actor, input.locationId);
      await lock(tx, `count.${place.id}`);
      if (await tx.stockCount.findFirst({ where: { locationId: place.id, status: 'OPEN' } })) {
        throw rule('COUNT_OPEN', 'A count of that location is already under way.');
      }
      const lots = await tx.stockLot.findMany({
        where: { locationId: place.id, quantity: { gt: 0 } },
      });
      if (lots.length === 0) throw rule('NOTHING_TO_COUNT', 'That location holds no stock.');
      const row = await tx.stockCount.create({
        data: {
          locationId: place.id,
          note: input.note ?? null,
          startedById: actor.userId,
          lines: { create: lots.map((lot) => ({ lotId: lot.id, expected: lot.quantity })) },
        },
      });
      await this.record(
        actor,
        'stock_count.started',
        'stock_count',
        row.id,
        place.facilityId,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  private async openCount(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
  ) {
    const row = await tx.stockCount.findUnique({ where: { id }, include: { lines: true } });
    if (!row) throw new NotFoundException('Count not found.');
    const { row: place } = await this.location(tx, actor, row.locationId);
    await lock(tx, `count.${place.id}`);
    const current = await tx.stockCount.findUniqueOrThrow({
      where: { id },
      include: { lines: true },
    });
    if (current.version !== version) throw new ConflictException(versionConflict());
    if (current.status !== 'OPEN') throw rule('COUNT_CLOSED', 'That count is closed.');
    return { count: current, place };
  }

  async saveCount(actor: Principal, id: string, input: SaveCountInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { count, place } = await this.openCount(tx, actor, id, input.version);
      for (const line of input.lines) {
        if (!count.lines.some((row) => row.lotId === line.lotId)) {
          throw invalid('lines', 'That batch is not part of this count.');
        }
        await tx.stockCountLine.update({
          where: { countId_lotId: { countId: id, lotId: line.lotId } },
          data: { counted: line.counted },
        });
      }
      await tx.stockCount.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.record(actor, 'stock_count.saved', 'stock_count', id, place.facilityId, meta, tx);
    });
  }

  async postCount(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { count, place } = await this.openCount(tx, actor, id, version);
      if (count.lines.some((line) => line.counted === null)) {
        throw rule('COUNT_INCOMPLETE', 'Enter every counted quantity first.');
      }
      for (const line of count.lines) {
        await lock(tx, `lot.${line.lotId}`);
        const lot = await tx.stockLot.findUniqueOrThrow({ where: { id: line.lotId } });
        // Applying a difference measured against an old balance would corrupt it.
        if (!lot.quantity.eq(line.expected)) {
          throw rule(
            'STOCK_MOVED',
            'Stock moved after this count started. Cancel it and count again.',
          );
        }
        const difference = line.counted!.sub(line.expected);
        if (!difference.isZero()) {
          await this.move(tx, actor, line.lotId, difference, 'COUNT', {
            reason: count.note ?? 'Stock count',
            reference: `C-${id.slice(0, 8)}`,
          });
        }
      }
      await tx.stockCount.update({
        where: { id },
        data: {
          status: 'POSTED',
          closedById: actor.userId,
          closedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'stock_count.posted', 'stock_count', id, place.facilityId, meta, tx);
    });
  }

  async cancelCount(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { place } = await this.openCount(tx, actor, id, version);
      await tx.stockCount.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          closedById: actor.userId,
          closedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'stock_count.cancelled',
        'stock_count',
        id,
        place.facilityId,
        meta,
        tx,
      );
    });
  }

  // Overview

  async summary(actor: Principal): Promise<InventorySummary> {
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((place) => place.id);
    const soon = toDate(addDays(places[0]?.today ?? fromDate(new Date()), 60));
    const holdings = await this.holdings(actor, ids, { active: true });
    const [expiringSoon, incomingOrders, pendingRequests] = await this.prisma.$transaction([
      this.prisma.stockLot.count({
        where: {
          location: { facilityId: { in: ids } },
          quantity: { gt: 0 },
          expiresOn: { lte: soon },
        },
      }),
      this.prisma.purchaseOrder.count({
        where: { facilityId: { in: ids }, status: { in: ['APPROVED', 'PARTIALLY_RECEIVED'] } },
      }),
      this.prisma.purchaseRequest.count({
        where: { facilityId: { in: ids }, status: 'SUBMITTED' },
      }),
    ]);
    return {
      items: holdings.length,
      lowStock: holdings.filter((item) => item.low).length,
      outOfStock: holdings.filter((item) => item.onHand.isZero()).length,
      expiringSoon,
      incomingOrders,
      pendingRequests,
      value: total(holdings.flatMap((item) => item.row.lots.map(worth))).toFixed(2),
    };
  }

  async report(actor: Principal, range: DateRange): Promise<InventoryReport> {
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((place) => place.id);
    const soon = toDate(addDays(places[0]?.today ?? range.to, 60));
    const [movements, lots] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where: {
          lot: { location: { facilityId: { in: ids } } },
          createdAt: { gte: toDate(range.from), lt: toDate(addDays(range.to, 1)) },
        },
        select: { kind: true, quantity: true, unitCost: true },
      }),
      this.prisma.stockLot.findMany({
        where: { location: { facilityId: { in: ids } }, quantity: { gt: 0 } },
        include: { item: true, location: true },
        orderBy: { expiresOn: 'asc' },
      }),
    ]);
    const kinds = [...new Set(movements.map((row) => row.kind))].sort();
    const categories = [...new Set(lots.map((lot) => lot.item.category))].sort();
    return {
      ...range,
      value: total(lots.map(worth)).toFixed(2),
      movements: kinds.map((kind) => {
        const rows = movements.filter((row) => row.kind === kind);
        return {
          kind,
          count: rows.length,
          value: total(rows.map((row) => row.quantity.mul(row.unitCost))).toFixed(2),
        };
      }),
      byCategory: categories.map((category) => ({
        category,
        value: total(lots.filter((lot) => lot.item.category === category).map(worth)).toFixed(2),
      })),
      expiring: lots
        .filter((lot) => lot.expiresOn && lot.expiresOn <= soon)
        .map((lot) => ({
          item: lot.item.name,
          location: lot.location.name,
          quantity: Number(lot.quantity),
          expiresOn: fromDate(lot.expiresOn!),
        })),
    };
  }
}
