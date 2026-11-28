/** The physical estate: buildings, floors, room categories, rooms and beds. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BuildingLayout, FacilityLayout, RoomDetail, RoomTypeSummary } from '@carenest/types';
import type {
  AddBedInput,
  BedConditionInput,
  CleaningInput,
  CreateBuildingInput,
  CreateFloorInput,
  CreateRoomInput,
  CreateRoomTypeInput,
  InspectionInput,
  UpdateBuildingInput,
  UpdateRoomInput,
  UpdateRoomTypeInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { placeFilter, resolvePlace } from '../residents/access.js';
import { fromDate, namesOf, ref, toDate } from '../residents/records.js';
import { todayIn } from './state.js';
import { bedWithRoom, residentIdsIn, residentNames, roomInclude, toRoom, toStay } from './views.js';

const rule = (code: string, message: string) => new ConflictException({ code, message });

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** A facility drawn as buildings, floors, rooms and beds, with each bed's state today. */
  async layout(actor: Principal, facilityId: string): Promise<FacilityLayout> {
    const facility = await this.facility(actor, facilityId);
    const today = todayIn(facility.timezone);
    const { branchId } = actor.scope;
    const buildings = await this.prisma.building.findMany({
      where: { AND: [placeFilter(actor), { facilityId }] },
      include: {
        branch: { select: { id: true, name: true } },
        floors: {
          include: {
            rooms: {
              where: branchId ? { branchId } : {},
              include: roomInclude,
              orderBy: { number: 'asc' },
            },
          },
          orderBy: { level: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const nameOf = await residentNames(
      this.prisma,
      actor,
      residentIdsIn(buildings.flatMap((b) => b.floors.flatMap((floor) => floor.rooms))),
    );
    return {
      facility: { id: facility.id, name: facility.name },
      today,
      buildings: buildings.map((building): BuildingLayout => ({
        id: building.id,
        code: building.code,
        name: building.name,
        branch: ref(building.branch),
        status: building.status,
        version: building.version,
        floors: building.floors.map((floor) => ({
          id: floor.id,
          name: floor.name,
          level: floor.level,
          rooms: floor.rooms.map((room) => toRoom(room, today, nameOf)),
        })),
      })),
    };
  }

  async room(actor: Principal, id: string): Promise<RoomDetail> {
    const row = await this.prisma.room.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
      include: {
        ...roomInclude,
        facility: { select: { id: true, name: true, timezone: true } },
        floor: { include: { building: { select: { id: true, name: true } } } },
        inspections: { orderBy: [{ inspectedOn: 'desc' }, { createdAt: 'desc' }], take: 20 },
      },
    });
    if (!row) throw new NotFoundException('Room not found.');
    const history = await this.prisma.bedAllocation.findMany({
      where: { bed: { roomId: id } },
      include: bedWithRoom,
      orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      take: 30,
    });
    const today = todayIn(row.facility.timezone);
    const nameOf = await residentNames(this.prisma, actor, [
      ...residentIdsIn([row]),
      ...history.map((stay) => stay.residentId),
    ]);
    const people = await namesOf(
      this.prisma,
      row.inspections.map((item) => item.inspectedById),
    );
    return {
      ...toRoom(row, today, nameOf),
      facility: { id: row.facility.id, name: row.facility.name },
      building: row.floor.building,
      floor: row.floor.name,
      today,
      inspections: row.inspections.map((item) => ({
        id: item.id,
        inspectedOn: fromDate(item.inspectedOn),
        outcome: item.outcome,
        notes: item.notes,
        inspectedBy: people(item.inspectedById),
      })),
      history: history.map((stay) => toStay(stay, nameOf)),
    };
  }

  // Buildings and floors

  async createBuilding(actor: Principal, input: CreateBuildingInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      const row = await tx.building.create({
        data: { ...input, organizationId: at.organizationId, branchId: at.branchId },
      });
      await this.record(actor, 'building.created', 'building', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async updateBuilding(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateBuildingInput,
    meta: RequestMeta,
  ) {
    const row = await this.building(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.building.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'building.updated', 'building', id, row, meta, tx);
    });
  }

  async createFloor(actor: Principal, input: CreateFloorInput, meta: RequestMeta) {
    const building = await this.building(actor, input.buildingId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.floor.create({ data: input });
      await this.record(actor, 'floor.created', 'floor', row.id, building, meta, tx);
      return { id: row.id };
    });
  }

  // Room categories belong to the organization.

  async roomTypes(actor: Principal): Promise<RoomTypeSummary[]> {
    const { organizationId } = actor.scope;
    if (!organizationId) return [];
    const rows = await this.prisma.roomType.findMany({
      where: { organizationId },
      include: { _count: { select: { rooms: { where: placeFilter(actor) } } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      monthlyRate: row.monthlyRate?.toFixed(2) ?? null,
      currency: row.currency,
      rooms: row._count.rooms,
      version: row.version,
    }));
  }

  async createRoomType(actor: Principal, input: CreateRoomTypeInput, meta: RequestMeta) {
    const organizationId = this.organizationWide(actor);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.roomType.create({ data: { ...input, organizationId } });
      await this.record(actor, 'room_type.created', 'room_type', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async updateRoomType(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateRoomTypeInput,
    meta: RequestMeta,
  ) {
    const organizationId = this.organizationWide(actor);
    const row = await this.prisma.roomType.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException('Room category not found.');
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.roomType.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'room_type.updated', 'room_type', id, row, meta, tx);
    });
  }

  // Rooms and beds

  async createRoom(
    actor: Principal,
    { beds, floorId, ...input }: CreateRoomInput,
    meta: RequestMeta,
  ) {
    const floor = await this.prisma.floor.findFirst({
      where: { id: floorId, building: placeFilter(actor) },
      include: { building: true },
    });
    if (!floor) throw new NotFoundException('Floor not found.');
    const { building } = floor;
    await this.assertRoomType(building.organizationId, input.roomTypeId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.room.create({
        data: {
          ...input,
          floorId,
          organizationId: building.organizationId,
          facilityId: building.facilityId,
          branchId: building.branchId,
          beds: {
            create: Array.from({ length: beds }, (_, index) => ({
              label: String.fromCharCode(65 + index),
            })),
          },
        },
      });
      await this.record(actor, 'room.created', 'room', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async updateRoom(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateRoomInput,
    meta: RequestMeta,
  ) {
    const row = await this.findRoom(actor, id);
    await this.assertRoomType(row.organizationId, changes.roomTypeId);
    await this.prisma.$transaction(async (tx) => {
      if (!changes.inService && row.inService) {
        const occupied = await tx.bedAllocation.count({
          where: { endsOn: null, bed: { roomId: id } },
        });
        if (occupied) {
          throw rule('ROOM_OCCUPIED', 'Move the residents before taking the room out of service.');
        }
      }
      const updated = await tx.room.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'room.updated', 'room', id, row, meta, tx);
    });
  }

  async setCleaning(actor: Principal, id: string, input: CleaningInput, meta: RequestMeta) {
    const row = await this.findRoom(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.room.updateMany({
        where: { id, version: input.version },
        data: { cleaningStatus: input.cleaningStatus, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'room.cleaning_changed', 'room', id, row, meta, tx, {
        cleaningStatus: input.cleaningStatus,
      });
    });
  }

  async inspect(actor: Principal, id: string, input: InspectionInput, meta: RequestMeta) {
    const row = await this.findRoom(actor, id);
    if (input.inspectedOn > todayIn(row.facility.timezone)) {
      throw rule('DATE_IN_FUTURE', 'The inspection date is in the future.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.roomInspection.create({
        data: {
          ...input,
          inspectedOn: toDate(input.inspectedOn),
          roomId: id,
          inspectedById: actor.userId,
        },
      });
      await this.record(actor, 'room.inspected', 'room', id, row, meta, tx, {
        outcome: input.outcome,
      });
    });
  }

  async addBed(actor: Principal, roomId: string, input: AddBedInput, meta: RequestMeta) {
    const room = await this.findRoom(actor, roomId);
    return this.prisma.$transaction(async (tx) => {
      // A removed bed keeps its label, so putting it back revives the same record.
      const key = { roomId_label: { roomId, label: input.label } };
      const removed = await tx.bed.findUnique({ where: key });
      if (removed && !removed.archivedAt) {
        throw rule('ALREADY_EXISTS', 'The room already has a bed with that label.');
      }
      const bed = await tx.bed.upsert({
        where: key,
        create: { ...input, roomId },
        update: { archivedAt: null, condition: 'IN_SERVICE', version: { increment: 1 } },
      });
      await this.record(actor, 'bed.added', 'bed', bed.id, room, meta, tx);
      return { id: bed.id };
    });
  }

  async setBedCondition(
    actor: Principal,
    id: string,
    { version, condition, note }: BedConditionInput,
    meta: RequestMeta,
  ) {
    const { room } = await this.findBed(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.lockBed(tx, id);
      if (condition !== 'IN_SERVICE') await this.assertEmpty(tx, id);
      const updated = await tx.bed.updateMany({
        where: { id, version, archivedAt: null },
        data: { condition, conditionNote: note, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'bed.condition_changed', 'bed', id, room, meta, tx, { condition });
    });
  }

  async removeBed(actor: Principal, id: string, version: number, meta: RequestMeta) {
    const { room } = await this.findBed(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.lockBed(tx, id);
      await this.assertEmpty(tx, id);
      const reserved = await tx.bedReservation.count({
        where: {
          bedId: id,
          status: 'ACTIVE',
          endsOn: { gte: toDate(todayIn(room.facility.timezone)) },
        },
      });
      if (reserved) throw rule('BED_RESERVED', 'Cancel the reservation of this bed first.');
      const updated = await tx.bed.updateMany({
        where: { id, version, archivedAt: null },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'bed.removed', 'bed', id, room, meta, tx);
    });
  }

  // Internals

  private async facility(actor: Principal, id: string) {
    const { organizationId, facilityId } = actor.scope;
    const row =
      organizationId && (!facilityId || facilityId === id)
        ? await this.prisma.facility.findFirst({ where: { id, organizationId } })
        : null;
    if (!row) throw new NotFoundException('Facility not found.');
    return row;
  }

  private async building(actor: Principal, id: string) {
    const row = await this.prisma.building.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
    });
    if (!row) throw new NotFoundException('Building not found.');
    return row;
  }

  private async findRoom(actor: Principal, id: string) {
    const row = await this.prisma.room.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
      include: { facility: { select: { timezone: true } } },
    });
    if (!row) throw new NotFoundException('Room not found.');
    return row;
  }

  private async findBed(actor: Principal, id: string) {
    const bed = await this.prisma.bed.findFirst({
      where: { id, archivedAt: null, room: placeFilter(actor) },
      include: { room: { include: { facility: { select: { timezone: true } } } } },
    });
    if (!bed) throw new NotFoundException('Bed not found.');
    return bed;
  }

  /** The same lock the allocation service takes. */
  private lockBed(tx: Prisma.TransactionClient, id: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.bed.${id}`}))`;
  }

  private async assertEmpty(tx: Prisma.TransactionClient, bedId: string) {
    if (await tx.bedAllocation.count({ where: { bedId, endsOn: null } })) {
      throw rule('BED_OCCUPIED', 'Move the resident out of this bed first.');
    }
  }

  private async assertRoomType(organizationId: string, id: string | null | undefined) {
    if (!id) return;
    if (!(await this.prisma.roomType.count({ where: { id, organizationId } }))) {
      throw new NotFoundException('Room category not found.');
    }
  }

  private organizationWide(actor: Principal): string {
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId || facilityId) {
      throw new ForbiddenException({
        code: 'OUT_OF_SCOPE',
        message: 'Room categories are managed for the whole organization.',
      });
    }
    return organizationId;
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    place: { organizationId: string; facilityId?: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string>,
  ) {
    return this.audit.record(
      {
        category: 'ORGANIZATION',
        action,
        resourceType,
        resourceId,
        organizationId: place.organizationId,
        facilityId: place.facilityId ?? null,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
      tx,
    );
  }
}
