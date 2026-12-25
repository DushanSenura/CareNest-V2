/** Shift patterns, rosters with conflict detection, availability and swaps. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AvailabilityEntry,
  CoverageWarning,
  Roster,
  ScheduleOptions,
  ShiftBatchResult,
  ShiftEntry,
  ShiftPatternEntry,
  ShiftSwapEntry,
  WorkloadEntry,
} from '@carenest/types';
import type {
  AnswerSwapInput,
  AvailabilityInput,
  CancelShiftInput,
  CreateShiftPatternInput,
  CreateShiftsInput,
  DecideSwapInput,
  RequestSwapInput,
  RosterQuery,
  UpdateShiftInput,
  UpdateShiftPatternInput,
} from '@carenest/validation';
import { randomUUID } from 'node:crypto';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { residentName, rule } from '../care/common.js';
import { nowIn, weekdayOf } from '../care/schedule.js';
import { invalid } from '../hr/common.js';
import { placeFilter, residentScope, resolvePlace } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { person, ScheduleAccess } from './common.js';
import { isOvernight, shiftSpan } from './time.js';

const include = {
  facility: { select: { id: true, name: true, timezone: true } },
  branch: { select: { id: true, name: true } },
  pattern: { select: { id: true, name: true } },
  swaps: { where: { status: { in: ['PENDING_COLLEAGUE', 'PENDING_APPROVAL'] } } },
} satisfies Prisma.ShiftInclude;
type ShiftRow = Prisma.ShiftGetPayload<{ include: typeof include }>;

const REASONS = {
  SHIFT_CLASH: 'Already rostered at that time.',
  ON_LEAVE: 'On approved leave.',
  UNAVAILABLE: 'Marked as unavailable.',
  LEFT: 'No longer employed on that day.',
} as const;
type Refusal = keyof typeof REASONS;

@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ScheduleAccess,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private tell(userIds: (string | null)[], title: string, actor: Principal) {
    return this.notifications.send({
      userIds: userIds.filter((id): id is string => !!id && id !== actor.userId),
      category: 'STAFF',
      title,
      path: 'shifts',
    });
  }

  private log(
    actor: Principal,
    action: string,
    type: string,
    id: string,
    place: { organizationId: string; facilityId?: string | null },
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'SCHEDULE',
        action,
        resourceType: type,
        resourceId: id,
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        ...this.audit.actor(actor),
      },
      meta,
      tx,
    );
  }

  /** Facilities, colleagues, residents and shift patterns for scheduling forms. */
  async options(actor: Principal): Promise<ScheduleOptions> {
    if (!actor.scope.organizationId) {
      return { facilities: [], staff: [], residents: [], patterns: [] };
    }
    const organizationId = this.access.organization(actor);
    const { facilityId, branchId } = actor.scope;
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId, status: 'ACTIVE', ...(facilityId ? { id: facilityId } : {}) },
      select: {
        id: true,
        name: true,
        timezone: true,
        departments: {
          where: { status: 'ACTIVE' },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
        branches: {
          where: { status: 'ACTIVE', ...(branchId ? { id: branchId } : {}) },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const staff = await this.prisma.user.findMany({
      where: this.access.staff(organizationId, facilityId),
      select: {
        ...person.select,
        assignments: { where: { organizationId }, select: { facilityId: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    const mayName =
      actor.permissions.has('residents.read') || actor.permissions.has('residents.read_directory');
    const residents = mayName
      ? await this.prisma.resident.findMany({
          where: {
            AND: [
              residentScope(actor),
              { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
            ],
          },
          select: { ...person.select, facilityId: true },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          take: 1000,
        })
      : [];
    return {
      facilities,
      staff: staff.map((row) => ({
        ...residentName(row),
        facilityId: row.assignments.some((a) => a.facilityId === null)
          ? null
          : (row.assignments[0]?.facilityId ?? null),
      })),
      residents: residents.map((row) => ({ ...residentName(row), facilityId: row.facilityId })),
      patterns: await this.patterns(actor),
    };
  }

  /** Who is carrying how much between two days, for whoever plans the roster. */
  async workload(actor: Principal, query: RosterQuery): Promise<WorkloadEntry[]> {
    const range = { gte: toDate(query.from), lte: toDate(query.to) };
    const shifts = await this.prisma.shift.findMany({
      where: {
        AND: [
          this.scope(actor),
          {
            facilityId: query.facilityId,
            status: 'SCHEDULED',
            userId: { not: null },
            shiftDate: range,
          },
        ],
      },
      select: { userId: true, startsAt: true, endsAt: true, startTime: true, endTime: true },
    });
    const tasks = await this.prisma.careTask.groupBy({
      by: ['assigneeId'],
      where: {
        AND: [
          placeFilter(actor),
          {
            facilityId: query.facilityId,
            assigneeId: { not: null },
            status: { in: ['OPEN', 'IN_PROGRESS'] },
            dueOn: range,
          },
        ],
      },
      _count: true,
    });
    const users = [
      ...new Set([...shifts.map((row) => row.userId!), ...tasks.map((row) => row.assigneeId!)]),
    ];
    const names = await namesOf(this.prisma, users);
    return users
      .map((id) => {
        const own = shifts.filter((row) => row.userId === id);
        const minutes = own.reduce(
          (sum, row) => sum + (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000,
          0,
        );
        return {
          id,
          name: names(id),
          shifts: own.length,
          hours: Math.round((minutes / 60) * 100) / 100,
          nights: own.filter((row) => isOvernight(row.startTime, row.endTime)).length,
          openTasks: tasks.find((row) => row.assigneeId === id)?._count ?? 0,
        };
      })
      .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
  }

  // Patterns

  async patterns(actor: Principal): Promise<ShiftPatternEntry[]> {
    const rows = await this.prisma.shiftPattern.findMany({
      where: this.access.place(actor),
      include: { facility: { select: { id: true, name: true } } },
      orderBy: [{ facilityId: 'asc' }, { startTime: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      name: row.name,
      kind: row.kind,
      startTime: row.startTime,
      endTime: row.endTime,
      requiredStaff: row.requiredStaff,
      active: row.active,
      version: row.version,
    }));
  }

  async createPattern(actor: Principal, input: CreateShiftPatternInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(tx, actor, input.facilityId, actor.scope.branchId);
      const row = await tx.shiftPattern.create({
        data: { ...input, organizationId: place.organizationId },
      });
      await this.log(actor, 'shift_pattern.created', 'shift_pattern', row.id, place, meta, tx);
      return { id: row.id };
    });
  }

  async updatePattern(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateShiftPatternInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.shiftPattern.findFirst({
      where: { id, ...this.access.place(actor) },
    });
    if (!row) throw new NotFoundException('Shift pattern not found.');
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftPattern.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.log(actor, 'shift_pattern.updated', 'shift_pattern', id, row, meta, tx);
    });
    return { id };
  }

  // Roster

  /** Without roster rights, a person sees only their own shifts. */
  private scope(actor: Principal): Prisma.ShiftWhereInput {
    if (!actor.permissions.has('shifts.read')) return { userId: actor.userId };
    const { branchId } = actor.scope;
    return {
      ...this.access.place(actor),
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
    };
  }

  async roster(actor: Principal, query: RosterQuery): Promise<Roster> {
    const rows = await this.prisma.shift.findMany({
      where: {
        AND: [
          this.scope(actor),
          {
            facilityId: query.facilityId,
            userId: query.mine === 'true' ? actor.userId : undefined,
            status: 'SCHEDULED',
            shiftDate: { gte: toDate(query.from), lte: toDate(query.to) },
          },
        ],
      },
      include,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 3000,
    });
    const coverage =
      actor.permissions.has('shifts.read') && query.mine !== 'true'
        ? await this.coverage(actor, query, rows)
        : [];
    return {
      from: query.from,
      to: query.to,
      shifts: await this.present(actor, rows),
      coverage,
    };
  }

  /** Today and later days where a pattern has fewer people than it asks for. */
  private async coverage(
    actor: Principal,
    query: RosterQuery,
    rows: ShiftRow[],
  ): Promise<CoverageWarning[]> {
    const patterns = await this.prisma.shiftPattern.findMany({
      where: {
        AND: [
          this.access.place(actor),
          { facilityId: query.facilityId, active: true, requiredStaff: { gt: 0 } },
        ],
      },
      include: { facility: { select: { id: true, name: true, timezone: true } } },
    });
    const warnings: CoverageWarning[] = [];
    for (const pattern of patterns) {
      const today = nowIn(pattern.facility.timezone).date;
      for (
        let day = query.from > today ? query.from : today;
        day <= query.to;
        day = addDays(day, 1)
      ) {
        const assigned = rows.filter(
          (row) => row.patternId === pattern.id && fromDate(row.shiftDate) === day && row.userId,
        ).length;
        if (assigned < pattern.requiredStaff) {
          warnings.push({
            facility: { id: pattern.facility.id, name: pattern.facility.name },
            date: day,
            pattern: pattern.name,
            assigned,
            required: pattern.requiredStaff,
          });
        }
      }
    }
    return warnings.sort((a, b) => a.date.localeCompare(b.date));
  }

  private async present(actor: Principal, rows: ShiftRow[]): Promise<ShiftEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [
        ...(row.userId ? [row.userId] : []),
        ...row.swaps.map((swap) => swap.toUserId),
      ]),
    );
    return rows.map((row) => {
      const swap = row.swaps[0];
      return {
        id: row.id,
        facility: { id: row.facility.id, name: row.facility.name },
        branch: row.branch,
        pattern: row.pattern,
        date: fromDate(row.shiftDate),
        startTime: row.startTime,
        endTime: row.endTime,
        overnight: isOvernight(row.startTime, row.endTime),
        user: row.userId ? { id: row.userId, name: names(row.userId) } : null,
        status: row.status,
        note: row.note,
        mine: row.userId === actor.userId,
        swap: swap ? { id: swap.id, to: names(swap.toUserId), status: swap.status } : null,
        version: row.version,
      };
    });
  }

  /** Why a person cannot work a span, or null when they can. */
  private async refusal(
    tx: Prisma.TransactionClient,
    userId: string,
    day: string,
    span: { startsAt: Date; endsAt: Date },
    options: { ignoreShiftId?: string; overrideAvailability: boolean },
  ): Promise<Refusal | null> {
    const clash = await tx.shift.count({
      where: {
        userId,
        status: 'SCHEDULED',
        id: options.ignoreShiftId ? { not: options.ignoreShiftId } : undefined,
        startsAt: { lt: span.endsAt },
        endsAt: { gt: span.startsAt },
      },
    });
    if (clash) return 'SHIFT_CLASH';
    const employee = await tx.employee.findUnique({ where: { userId } });
    if (employee) {
      if (
        employee.status === 'OFFBOARDED' ||
        (employee.endedOn && day > fromDate(employee.endedOn))
      ) {
        return 'LEFT';
      }
      const onLeave = await tx.leaveRequest.count({
        where: {
          employeeId: employee.id,
          status: 'APPROVED',
          startsOn: { lte: toDate(day) },
          endsOn: { gte: toDate(day) },
        },
      });
      if (onLeave) return 'ON_LEAVE';
    }
    if (!options.overrideAvailability) {
      const unavailable = await tx.availability.count({
        where: {
          userId,
          kind: 'UNAVAILABLE',
          startsOn: { lte: toDate(day) },
          endsOn: { gte: toDate(day) },
        },
      });
      if (unavailable) return 'UNAVAILABLE';
    }
    return null;
  }

  /** Creates what can be rostered and reports, day by day, what could not. */
  async create(
    actor: Principal,
    input: CreateShiftsInput,
    meta: RequestMeta,
  ): Promise<ShiftBatchResult> {
    const rostered = new Set<string>();
    const batch = await this.prisma.$transaction(
      async (tx) => {
        const place = await resolvePlace(tx, actor, input.facilityId, input.branchId);
        const { timezone } = await tx.facility.findUniqueOrThrow({
          where: { id: place.facilityId },
          select: { timezone: true },
        });
        if (input.from < nowIn(timezone).date) {
          throw invalid('from', 'Roster today or a later day.');
        }
        if (
          input.patternId &&
          !(await tx.shiftPattern.count({
            where: { id: input.patternId, facilityId: place.facilityId, active: true },
          }))
        ) {
          throw invalid('patternId', 'Choose a pattern of this facility.');
        }
        const userIds = [...new Set(input.userIds)];
        if (!(await this.access.areStaff(tx, place.organizationId, place.facilityId, userIds))) {
          throw invalid('userIds', 'Choose colleagues who can work at this facility.');
        }
        // Locks are taken in one order, so two rosters cannot wait on each other.
        for (const userId of [...userIds].sort()) await this.access.lock(tx, `shift.${userId}`);
        const names = await namesOf(tx, userIds);
        const result: ShiftBatchResult = { created: 0, skipped: [] };
        const seriesId = input.until > input.from ? randomUUID() : null;
        for (let day = input.from; day <= input.until; day = addDays(day, 1)) {
          if (!input.weekdays.includes(weekdayOf(day))) continue;
          const span = shiftSpan(day, input.startTime, input.endTime, timezone);
          for (const userId of userIds.length ? userIds : [null]) {
            const refused = userId ? await this.refusal(tx, userId, day, span, input) : null;
            if (refused) {
              result.skipped.push({ date: day, user: names(userId!), reason: REASONS[refused] });
              continue;
            }
            await tx.shift.create({
              data: {
                organizationId: place.organizationId,
                facilityId: place.facilityId,
                branchId: place.branchId,
                patternId: input.patternId ?? null,
                shiftDate: toDate(day),
                startTime: input.startTime,
                endTime: input.endTime,
                ...span,
                userId,
                note: input.note ?? null,
                seriesId,
                createdById: actor.userId,
              },
            });
            result.created += 1;
            if (userId) rostered.add(userId);
          }
        }
        if (result.created) {
          await this.log(
            actor,
            'shift.rostered',
            'shift_series',
            seriesId ?? input.from,
            place,
            meta,
            tx,
          );
        }
        return result;
      },
      { timeout: 30_000 },
    );
    await this.tell([...rostered], 'You have been added to the roster', actor);
    return batch;
  }

  async update(actor: Principal, id: string, input: UpdateShiftInput, meta: RequestMeta) {
    const row = await this.changeable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const day = fromDate(row.shiftDate);
      const span = shiftSpan(day, input.startTime, input.endTime, row.facility.timezone);
      const userId = input.userId ?? null;
      if (userId) {
        if (!(await this.access.areStaff(tx, row.organizationId, row.facilityId, [userId]))) {
          throw invalid('userId', 'Choose a colleague who can work at this facility.');
        }
        await this.access.lock(tx, `shift.${userId}`);
        const refused = await this.refusal(tx, userId, day, span, {
          ignoreShiftId: id,
          overrideAvailability: input.overrideAvailability,
        });
        if (refused) throw rule(refused, REASONS[refused]);
      }
      await this.move(tx, id, input.version, {
        userId,
        startTime: input.startTime,
        endTime: input.endTime,
        ...span,
        note: input.note ?? null,
      });
      // A swap agreed for the earlier arrangement no longer stands.
      await this.cancelSwaps(tx, id, actor);
      await this.log(actor, 'shift.changed', 'shift', id, row, meta, tx);
    });
    await this.tell([row.userId, input.userId ?? null], 'Your shifts have changed', actor);
    return { id };
  }

  async cancel(actor: Principal, id: string, input: CancelShiftInput, meta: RequestMeta) {
    const row = await this.changeable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, { status: 'CANCELLED', note: input.reason });
      await this.cancelSwaps(tx, id, actor);
      await this.log(actor, 'shift.cancelled', 'shift', id, row, meta, tx);
    });
    await this.tell([row.userId], 'One of your shifts was cancelled', actor);
    return { id };
  }

  private async changeable(actor: Principal, id: string) {
    const row = await this.prisma.shift.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Shift not found.');
    if (row.status !== 'SCHEDULED') throw rule('SHIFT_CANCELLED', 'This shift is cancelled.');
    if (fromDate(row.shiftDate) < nowIn(row.facility.timezone).date) {
      throw rule('SHIFT_PAST', 'A past shift cannot be changed.');
    }
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.ShiftUncheckedUpdateManyInput,
  ) {
    const updated = await tx.shift.updateMany({
      where: { id, version, status: 'SCHEDULED' },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  private cancelSwaps(tx: Prisma.TransactionClient, shiftId: string, actor: Principal) {
    return tx.shiftSwap.updateMany({
      where: { shiftId, status: { in: ['PENDING_COLLEAGUE', 'PENDING_APPROVAL'] } },
      data: { status: 'CANCELLED', decidedAt: new Date(), decidedById: actor.userId },
    });
  }

  // Availability

  async availability(actor: Principal): Promise<AvailabilityEntry[]> {
    const organizationId = this.access.organization(actor);
    const colleagues = actor.permissions.has('shifts.read')
      ? { user: this.access.staff(organizationId, actor.scope.facilityId) }
      : null;
    const recent = toDate(addDays(new Date().toISOString().slice(0, 10), -1));
    // Colleagues' entries have no relation to filter on, so their IDs are resolved first.
    const visible = colleagues
      ? (await this.prisma.user.findMany({ where: colleagues.user, select: { id: true } })).map(
          (row) => row.id,
        )
      : [actor.userId];
    const rows = await this.prisma.availability.findMany({
      where: {
        organizationId,
        userId: { in: [...visible, actor.userId] },
        endsOn: { gte: recent },
      },
      orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.userId),
    );
    return rows.map((row) => ({
      id: row.id,
      user: { id: row.userId, name: names(row.userId) },
      kind: row.kind,
      startsOn: fromDate(row.startsOn),
      endsOn: fromDate(row.endsOn),
      note: row.note,
      mine: row.userId === actor.userId,
    }));
  }

  async addAvailability(actor: Principal, input: AvailabilityInput) {
    const organizationId = this.access.organization(actor);
    const row = await this.prisma.availability.create({
      data: {
        organizationId,
        userId: actor.userId,
        kind: input.kind,
        startsOn: toDate(input.startsOn),
        endsOn: toDate(input.endsOn),
        note: input.note ?? null,
      },
    });
    return { id: row.id };
  }

  async removeAvailability(actor: Principal, id: string) {
    const removed = await this.prisma.availability.deleteMany({
      where: { id, userId: actor.userId },
    });
    if (!removed.count) throw new NotFoundException('Entry not found.');
    return { id };
  }

  // Swaps

  async swaps(actor: Principal): Promise<ShiftSwapEntry[]> {
    const manages = actor.permissions.has('shifts.manage');
    const rows = await this.prisma.shiftSwap.findMany({
      where: {
        OR: [
          { requestedById: actor.userId },
          { toUserId: actor.userId },
          ...(manages ? [{ shift: this.access.place(actor) }] : []),
        ],
      },
      include: { shift: { include: { facility: { select: { name: true } } } } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.requestedById, row.toUserId]),
    );
    return rows.map((row) => {
      const open = row.status === 'PENDING_COLLEAGUE' || row.status === 'PENDING_APPROVAL';
      return {
        id: row.id,
        shift: {
          id: row.shiftId,
          date: fromDate(row.shift.shiftDate),
          startTime: row.shift.startTime,
          endTime: row.shift.endTime,
          facility: row.shift.facility.name,
        },
        from: { id: row.requestedById, name: names(row.requestedById) },
        to: { id: row.toUserId, name: names(row.toUserId) },
        note: row.note,
        status: row.status,
        decisionNote: row.decisionNote,
        can: {
          answer: row.status === 'PENDING_COLLEAGUE' && row.toUserId === actor.userId,
          decide:
            row.status === 'PENDING_APPROVAL' &&
            manages &&
            row.requestedById !== actor.userId &&
            row.toUserId !== actor.userId,
          cancel: open && row.requestedById === actor.userId,
        },
      };
    });
  }

  async requestSwap(actor: Principal, input: RequestSwapInput, meta: RequestMeta) {
    const shift = await this.prisma.shift.findFirst({
      where: { id: input.shiftId, userId: actor.userId, status: 'SCHEDULED' },
    });
    if (!shift) throw new NotFoundException('You can offer only your own scheduled shifts.');
    if (shift.startsAt <= new Date()) {
      throw rule('SHIFT_PAST', 'This shift has already started.');
    }
    const requested = await this.prisma.$transaction(async (tx) => {
      if (
        input.toUserId === actor.userId ||
        !(await this.access.areStaff(tx, shift.organizationId, shift.facilityId, [input.toUserId]))
      ) {
        throw invalid('toUserId', 'Choose a colleague who can work at this facility.');
      }
      await this.access.lock(tx, `swap.${shift.id}`);
      if (
        await tx.shiftSwap.count({
          where: {
            shiftId: shift.id,
            status: { in: ['PENDING_COLLEAGUE', 'PENDING_APPROVAL'] },
          },
        })
      ) {
        throw rule('SWAP_OPEN', 'A swap for this shift is already waiting.');
      }
      const row = await tx.shiftSwap.create({
        data: {
          shiftId: shift.id,
          requestedById: actor.userId,
          toUserId: input.toUserId,
          note: input.note ?? null,
        },
      });
      await this.log(actor, 'shift_swap.requested', 'shift_swap', row.id, shift, meta, tx);
      return { id: row.id };
    });
    await this.tell([input.toUserId], 'A colleague asked you to take a shift', actor);
    return requested;
  }

  async answerSwap(actor: Principal, id: string, { accept }: AnswerSwapInput, meta: RequestMeta) {
    const row = await this.prisma.shiftSwap.findFirst({
      where: { id, toUserId: actor.userId },
      include: { shift: true },
    });
    if (!row) throw new NotFoundException('Swap not found.');
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftSwap.updateMany({
        where: { id, status: 'PENDING_COLLEAGUE' },
        data: { status: accept ? 'PENDING_APPROVAL' : 'REJECTED', respondedAt: new Date() },
      });
      if (!updated.count) throw rule('SWAP_CLOSED', 'This swap is no longer waiting for you.');
      await this.log(
        actor,
        accept ? 'shift_swap.accepted' : 'shift_swap.declined',
        'shift_swap',
        id,
        row.shift,
        meta,
        tx,
      );
    });
    await this.tell(
      [row.requestedById],
      accept ? 'Your shift swap was accepted and awaits approval' : 'Your shift swap was declined',
      actor,
    );
    return { id };
  }

  async decideSwap(actor: Principal, id: string, input: DecideSwapInput, meta: RequestMeta) {
    const row = await this.prisma.shiftSwap.findFirst({
      where: { id, shift: this.access.place(actor) },
      include: { shift: { include: { facility: { select: { timezone: true } } } } },
    });
    if (!row) throw new NotFoundException('Swap not found.');
    if (row.requestedById === actor.userId || row.toUserId === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_SWAP',
        message: 'Someone not involved in the swap must decide it.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftSwap.updateMany({
        where: { id, status: 'PENDING_APPROVAL' },
        data: {
          status: input.approve ? 'APPROVED' : 'REJECTED',
          decisionNote: input.note ?? null,
          decidedAt: new Date(),
          decidedById: actor.userId,
        },
      });
      if (!updated.count) throw rule('SWAP_CLOSED', 'This swap is not waiting for a decision.');
      if (input.approve) {
        const { shift } = row;
        await this.access.lock(tx, `shift.${row.toUserId}`);
        const refused = await this.refusal(tx, row.toUserId, fromDate(shift.shiftDate), shift, {
          ignoreShiftId: shift.id,
          overrideAvailability: true,
        });
        if (refused) throw rule(refused, REASONS[refused]);
        const moved = await tx.shift.updateMany({
          where: { id: shift.id, userId: row.requestedById, status: 'SCHEDULED' },
          data: { userId: row.toUserId, version: { increment: 1 } },
        });
        if (!moved.count) throw rule('SHIFT_CHANGED', 'The shift has changed since the request.');
      }
      await this.log(
        actor,
        input.approve ? 'shift_swap.approved' : 'shift_swap.refused',
        'shift_swap',
        id,
        row.shift,
        meta,
        tx,
      );
    });
    await this.tell(
      [row.requestedById, row.toUserId],
      input.approve ? 'A shift swap was approved' : 'A shift swap was refused',
      actor,
    );
    return { id };
  }

  async withdrawSwap(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.prisma.shiftSwap.findFirst({
      where: { id, requestedById: actor.userId },
      include: { shift: true },
    });
    if (!row) throw new NotFoundException('Swap not found.');
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.shiftSwap.updateMany({
        where: { id, status: { in: ['PENDING_COLLEAGUE', 'PENDING_APPROVAL'] } },
        data: { status: 'CANCELLED', decidedAt: new Date(), decidedById: actor.userId },
      });
      if (!updated.count) throw rule('SWAP_CLOSED', 'This swap is already closed.');
      await this.log(actor, 'shift_swap.withdrawn', 'shift_swap', id, row.shift, meta, tx);
    });
    return { id };
  }
}
