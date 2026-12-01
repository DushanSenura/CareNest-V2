/**
 * Who sleeps where. Every change runs under locks on the bed and the resident, and the database
 * independently refuses overlapping stays and reservations.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BedCandidate, ResidentAccommodation } from '@carenest/types';
import type {
  AllocateInput,
  CancelReservationInput,
  EndAllocationInput,
  ReservationQuery,
  ReserveInput,
} from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { isOccupying, placeFilter, residentScope } from '../residents/access.js';
import { fromDate, toDate } from '../residents/records.js';
import { addDays, todayIn } from './state.js';
import { bedWithRoom, residentNames, toReservation, toStay } from './views.js';

const MAX_RESERVATION_DAYS = 366;

const rule = (code: string, message: string) => new ConflictException({ code, message });
const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

/** Locks are taken in a fixed order, so two requests cannot wait on each other. */
async function lock(tx: Prisma.TransactionClient, ...keys: string[]) {
  for (const key of keys.sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.${key}`}))`;
  }
}

@Injectable()
export class AllocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Residents who could be given this bed. */
  async candidates(actor: Principal, bedId: string): Promise<BedCandidate[]> {
    const bed = await this.bed(this.prisma, actor, bedId);
    const rows = await this.prisma.resident.findMany({
      where: {
        AND: [
          residentScope(actor),
          {
            facilityId: bed.room.facilityId,
            ...(bed.room.branchId ? { branchId: bed.room.branchId } : {}),
            status: {
              in: ['PENDING_ADMISSION', 'ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'],
            },
          },
        ],
      },
      include: {
        bedAllocations: {
          where: { endsOn: null },
          include: { bed: { include: { room: { select: { number: true } } } } },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return rows.map((row) => {
      const current = row.bedAllocations[0];
      return {
        id: row.id,
        name: `${row.firstName} ${row.lastName}`,
        reference: row.reference,
        status: row.status,
        currentBed: current ? `${current.bed.room.number} ${current.bed.label}` : null,
      };
    });
  }

  /** Places a resident in a bed. If they already have one, this moves them. */
  async allocate(actor: Principal, input: AllocateInput, meta: RequestMeta) {
    return this.prisma.$transaction((tx) => this.allocateIn(tx, actor, input, meta));
  }

  /** The same rules, as part of a larger decision such as completing an admission. */
  async allocateIn(
    tx: Prisma.TransactionClient,
    actor: Principal,
    input: AllocateInput,
    meta: RequestMeta,
  ) {
    const { bedId, residentId, startsOn } = input;
    await lock(tx, `bed.${bedId}`, `resident.${residentId}`);
    const bed = await this.bed(tx, actor, bedId);
    const resident = await this.resident(tx, actor, residentId, bed.room);
    const today = todayIn(bed.room.facility.timezone);
    if (!isOccupying(resident.status)) {
      throw rule('RESIDENT_NOT_PRESENT', 'Only admitted residents can be given a bed.');
    }
    this.assertUsable(bed);
    if (startsOn > today) {
      throw invalid('startsOn', 'To hold a bed for later, make a reservation.');
    }
    if (resident.admittedOn && startsOn < fromDate(resident.admittedOn)) {
      throw invalid('startsOn', 'The date is before the admission date.');
    }

    const current = await tx.bedAllocation.findFirst({
      where: { residentId, endsOn: null },
      include: { bed: { select: { roomId: true } } },
    });
    if (current?.bedId === bedId) {
      throw rule('ALREADY_THERE', 'The resident already has this bed.');
    }
    if (current) {
      if (!input.reason) throw invalid('reason', 'Say why the resident is moving.');
      if (startsOn < fromDate(current.startsOn)) {
        throw invalid('startsOn', 'The move is before the current stay began.');
      }
    }
    const after = toDate(startsOn);
    const overlapping = await tx.bedAllocation.findFirst({
      where: {
        OR: [
          { bedId, OR: [{ endsOn: null }, { endsOn: { gt: after } }] },
          { residentId, endsOn: { gt: after } },
        ],
      },
    });
    if (overlapping) {
      throw overlapping.bedId === bedId
        ? rule('BED_OCCUPIED', 'The bed is occupied for part of that time.')
        : rule('ALLOCATION_OVERLAP', 'The resident had another bed at that time.');
    }
    // Someone else's reservation blocks the bed unless this stay ends before it starts.
    const held = await tx.bedReservation.findFirst({
      where: {
        bedId,
        status: 'ACTIVE',
        residentId: { not: residentId },
        endsOn: { gte: toDate(today) },
        ...(input.temporary && input.expectedEndOn
          ? { startsOn: { lt: toDate(input.expectedEndOn) } }
          : {}),
      },
      orderBy: { startsOn: 'asc' },
    });
    if (held) {
      throw rule(
        'BED_RESERVED',
        `The bed is reserved from ${fromDate(held.startsOn)}. Choose another bed, or make a temporary stay that ends by then.`,
      );
    }

    if (current) {
      await tx.bedAllocation.update({
        where: { id: current.id },
        data: { endsOn: after, endReason: input.reason, endedById: actor.userId },
      });
      await this.needsCleaning(tx, current.bed.roomId);
    }
    const created = await tx.bedAllocation.create({
      data: {
        bedId,
        residentId,
        startsOn: after,
        temporary: input.temporary,
        expectedEndOn: input.expectedEndOn ? toDate(input.expectedEndOn) : null,
        reason: input.reason,
        movedFromId: current?.id,
        createdById: actor.userId,
      },
    });
    await tx.bedReservation.updateMany({
      where: { bedId, residentId, status: 'ACTIVE' },
      data: { status: 'FULFILLED', closedAt: new Date() },
    });
    await this.record(
      actor,
      current ? 'bed.resident_moved' : 'bed.allocated',
      created.id,
      bed.room,
      meta,
      tx,
      { bedId, residentId },
    );
    return { id: created.id };
  }

  async end(actor: Principal, id: string, input: EndAllocationInput, meta: RequestMeta) {
    const stay = await this.prisma.bedAllocation.findFirst({
      where: { id, bed: { room: placeFilter(actor) } },
      include: { bed: { include: { room: { include: { facility: true } } } } },
    });
    // The resident must also be within reach.
    const reachable =
      stay &&
      (await this.prisma.resident.count({
        where: { AND: [{ id: stay.residentId }, residentScope(actor)] },
      }));
    if (!stay || !reachable) throw new NotFoundException('Allocation not found.');
    const { room } = stay.bed;
    if (input.endedOn < fromDate(stay.startsOn)) {
      throw invalid('endedOn', 'This is before the stay began.');
    }
    if (input.endedOn > todayIn(room.facility.timezone)) {
      throw invalid('endedOn', 'The date is in the future.');
    }
    await this.prisma.$transaction(async (tx) => {
      await lock(tx, `bed.${stay.bedId}`, `resident.${stay.residentId}`);
      const ended = await tx.bedAllocation.updateMany({
        where: { id, endsOn: null },
        data: { endsOn: toDate(input.endedOn), endReason: input.reason, endedById: actor.userId },
      });
      if (ended.count !== 1) throw rule('ALREADY_ENDED', 'This stay has already ended.');
      await this.needsCleaning(tx, room.id);
      await this.record(actor, 'bed.released', id, room, meta, tx, {
        bedId: stay.bedId,
        residentId: stay.residentId,
      });
    });
  }

  async reserve(actor: Principal, input: ReserveInput, meta: RequestMeta) {
    const { bedId, residentId, startsOn, endsOn } = input;
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `bed.${bedId}`, `resident.${residentId}`);
      const bed = await this.bed(tx, actor, bedId);
      const resident = await this.resident(tx, actor, residentId, bed.room);
      const today = todayIn(bed.room.facility.timezone);
      if (resident.status !== 'PENDING_ADMISSION' && !isOccupying(resident.status)) {
        throw rule('RESIDENT_NOT_PRESENT', 'This residency has ended.');
      }
      this.assertUsable(bed);
      if (startsOn < today) throw invalid('startsOn', 'The date is in the past.');
      if (endsOn > addDays(startsOn, MAX_RESERVATION_DAYS - 1)) {
        throw invalid('endsOn', 'A reservation may last at most a year.');
      }
      const occupant = await tx.bedAllocation.findFirst({ where: { bedId, endsOn: null } });
      if (occupant?.residentId === residentId) {
        throw rule('ALREADY_THERE', 'The resident already has this bed.');
      }
      if (occupant && !(occupant.expectedEndOn && fromDate(occupant.expectedEndOn) <= startsOn)) {
        throw rule('BED_OCCUPIED', 'The bed is occupied and is not expected to be free by then.');
      }
      const clash = await tx.bedReservation.findFirst({
        where: {
          status: 'ACTIVE',
          OR: [{ bedId }, { residentId }],
          startsOn: { lte: toDate(endsOn) },
          endsOn: { gte: toDate(startsOn) },
        },
      });
      if (clash) {
        throw rule(
          'RESERVATION_OVERLAP',
          clash.bedId === bedId
            ? 'The bed is already reserved for part of that time.'
            : 'The resident already has a reservation for part of that time.',
        );
      }
      const created = await tx.bedReservation.create({
        data: {
          ...input,
          startsOn: toDate(startsOn),
          endsOn: toDate(endsOn),
          createdById: actor.userId,
        },
      });
      await this.record(actor, 'bed.reserved', created.id, bed.room, meta, tx, {
        bedId,
        residentId,
      });
      return { id: created.id };
    });
  }

  async cancel(
    actor: Principal,
    id: string,
    { reason }: CancelReservationInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.bedReservation.findFirst({
      where: { id, bed: { room: placeFilter(actor) } },
      include: { bed: { include: { room: true } } },
    });
    if (!row) throw new NotFoundException('Reservation not found.');
    await this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.bedReservation.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'CANCELLED', closedReason: reason, closedAt: new Date() },
      });
      if (cancelled.count !== 1) {
        throw rule('RESERVATION_CLOSED', 'This reservation is no longer active.');
      }
      await this.record(actor, 'bed.reservation_cancelled', id, row.bed.room, meta, tx, {
        bedId: row.bedId,
        residentId: row.residentId,
      });
    });
  }

  async reservations(actor: Principal, query: ReservationQuery) {
    const where: Prisma.BedReservationWhereInput = {
      status: query.status,
      bed: {
        room: {
          AND: [
            placeFilter(actor),
            { facilityId: query.facilityId },
            query.search ? { number: contains(query.search) } : {},
          ],
        },
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.bedReservation.findMany({
        where,
        include: bedWithRoom,
        orderBy: [{ startsOn: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.bedReservation.count({ where }),
    ]);
    const zones = await this.zones(rows.map((row) => row.bed.room.facility.id));
    const nameOf = await residentNames(
      this.prisma,
      actor,
      rows.map((row) => row.residentId),
    );
    return new Page(
      rows.map((row) => toReservation(row, todayIn(zones(row.bed.room.facility.id)), nameOf)),
      total,
      query,
    );
  }

  /** A resident's current bed, past stays and reservations. */
  async forResident(actor: Principal, residentId: string): Promise<ResidentAccommodation> {
    const resident = await this.prisma.resident.findFirst({
      where: { AND: [{ id: residentId }, residentScope(actor)] },
      include: { facility: { select: { timezone: true } } },
    });
    if (!resident) throw new NotFoundException('Resident not found.');
    const [stays, reservations] = await Promise.all([
      this.prisma.bedAllocation.findMany({
        where: { residentId },
        include: bedWithRoom,
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.bedReservation.findMany({
        where: { residentId },
        include: bedWithRoom,
        orderBy: { startsOn: 'desc' },
      }),
    ]);
    const nameOf = await residentNames(this.prisma, actor, [residentId]);
    const today = todayIn(resident.facility.timezone);
    const history = stays.map((row) => toStay(row, nameOf));
    return {
      current: history.find((stay) => stay.endsOn === null) ?? null,
      history,
      reservations: reservations.map((row) => toReservation(row, today, nameOf)),
    };
  }

  // Internals

  private async zones(ids: string[]) {
    const rows = await this.prisma.facility.findMany({
      where: { id: { in: ids } },
      select: { id: true, timezone: true },
    });
    const zones = new Map(rows.map((row) => [row.id, row.timezone]));
    return (id: string) => zones.get(id) ?? 'UTC';
  }

  private async bed(db: Prisma.TransactionClient, actor: Principal, id: string) {
    const bed = await db.bed.findFirst({
      where: { id, archivedAt: null, room: placeFilter(actor) },
      include: { room: { include: { facility: { select: { timezone: true } } } } },
    });
    if (!bed) throw new NotFoundException('Bed not found.');
    return bed;
  }

  /** The resident must be visible to the caller and belong where the room is. */
  private async resident(
    db: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    room: { facilityId: string; branchId: string | null },
  ) {
    const resident = await db.resident.findFirst({
      where: { AND: [{ id }, residentScope(actor)] },
    });
    if (!resident) throw new NotFoundException('Resident not found.');
    if (resident.facilityId !== room.facilityId) {
      throw rule('WRONG_FACILITY', 'Transfer the resident to this facility first.');
    }
    if (room.branchId && resident.branchId !== room.branchId) {
      throw rule('WRONG_BRANCH', 'The room belongs to another branch.');
    }
    return resident;
  }

  private assertUsable(bed: { condition: string; room: { inService: boolean } }) {
    if (bed.condition !== 'IN_SERVICE' || !bed.room.inService) {
      throw rule('BED_UNAVAILABLE', 'The bed is out of use.');
    }
  }

  private needsCleaning(tx: Prisma.TransactionClient, roomId: string) {
    return tx.room.update({
      where: { id: roomId },
      data: { cleaningStatus: 'NEEDS_CLEANING', version: { increment: 1 } },
    });
  }

  private record(
    actor: Principal,
    action: string,
    resourceId: string,
    room: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata: Record<string, string>,
  ) {
    return this.audit.record(
      {
        category: 'RESIDENT',
        action,
        resourceType: 'accommodation',
        resourceId,
        organizationId: room.organizationId,
        facilityId: room.facilityId,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
      tx,
    );
  }
}
