/** Appointments: booking with conflict checks, rescheduling and outcomes. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AppointmentDetail, AppointmentEntry, BookingAvailability } from '@carenest/types';
import type {
  AppointmentQuery,
  BookingAvailabilityQuery,
  CloseAppointmentInput,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AppointmentEventKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { residentScope, resolvePlace } from '../residents/access.js';
import { namesOf, toDate } from '../residents/records.js';
import { ScheduleAccess } from './common.js';
import { localParts, shiftSpan, zonedInstant } from './time.js';

const include = {
  facility: { select: { id: true, name: true, timezone: true } },
  resident: named,
  attendees: true,
} as const;
export type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof include }>;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ScheduleAccess,
    private readonly audit: AuditService,
  ) {}

  private seesResidents(actor: Principal) {
    return (
      actor.permissions.has('residents.read') || actor.permissions.has('residents.read_directory')
    );
  }

  /**
   * Appointments of the caller's place about residents they may know of, plus any they attend or
   * booked. Appointments without a resident are visible to everyone who reads schedules.
   */
  scope(actor: Principal): Prisma.AppointmentWhereInput {
    const { branchId } = actor.scope;
    const reach: Prisma.AppointmentWhereInput[] = [{ residentId: null }];
    if (this.seesResidents(actor)) reach.push({ resident: residentScope(actor) });
    const schedules =
      actor.permissions.has('schedule.read') ||
      actor.permissions.has('schedule.manage') ||
      actor.permissions.has('appointments.manage');
    return {
      AND: [
        this.access.place(actor),
        branchId ? { OR: [{ branchId }, { branchId: null }] } : {},
        {
          OR: [
            ...(schedules ? reach : []),
            { attendees: { some: { userId: actor.userId } } },
            { createdById: actor.userId },
          ],
        },
      ],
    };
  }

  private mayManage(actor: Principal) {
    return actor.permissions.has('schedule.manage') || actor.permissions.has('appointments.manage');
  }

  async list(actor: Principal, query: AppointmentQuery) {
    const now = new Date();
    const where: Prisma.AppointmentWhereInput = {
      AND: [
        this.scope(actor),
        {
          status: query.status,
          category: query.category,
          residentId: query.residentId,
          transportRequired: query.transport === 'true' ? true : undefined,
        },
        query.mine === 'true' ? { attendees: { some: { userId: actor.userId } } } : {},
        query.when === 'upcoming' ? { endsAt: { gte: now } } : {},
        query.when === 'past' ? { endsAt: { lt: now } } : {},
        query.search ? { title: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where,
        include,
        orderBy: [{ startsAt: query.when === 'upcoming' ? 'asc' : 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return new Page(await this.present(actor, rows), total, query);
  }

  async present(actor: Principal, rows: AppointmentRow[]): Promise<AppointmentEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => row.attendees.map((a) => a.userId)),
    );
    return rows.map((row) => {
      const { timezone } = row.facility;
      const start = localParts(row.startsAt, timezone);
      // Notes and outcomes can be clinical, so they follow resident record access.
      const reads =
        !row.residentId ||
        actor.permissions.has('residents.read') ||
        row.createdById === actor.userId;
      return {
        id: row.id,
        facility: { id: row.facility.id, name: row.facility.name },
        resident: row.resident ? residentName(row.resident) : null,
        category: row.category,
        title: row.title,
        location: row.location,
        notes: reads ? row.notes : null,
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        date: start.date,
        startTime: start.time,
        endTime: localParts(row.endsAt, timezone).time,
        timezone,
        status: row.status,
        transportRequired: row.transportRequired,
        transportNote: row.transportNote,
        remindMinutes: row.remindMinutes,
        outcome: reads ? row.outcome : null,
        attendees: row.attendees.map((a) => ({ id: a.userId, name: names(a.userId) })),
        mayManage: this.mayManage(actor),
        version: row.version,
      };
    });
  }

  async detail(actor: Principal, id: string): Promise<AppointmentDetail> {
    const row = await this.find(actor, id);
    const [entry] = await this.present(actor, [row]);
    const events = await this.prisma.appointmentEvent.findMany({
      where: { appointmentId: id },
      orderBy: { createdAt: 'asc' },
    });
    const names = await namesOf(
      this.prisma,
      events.map((event) => event.userId),
    );
    const reads = entry!.notes !== null || !row.notes;
    return {
      ...entry!,
      events: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        note: reads ? event.note : null,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
    };
  }

  async create(actor: Principal, input: CreateAppointmentInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const resident = input.residentId
        ? this.seesResidents(actor)
          ? await tx.resident.findFirst({
              where: { AND: [{ id: input.residentId }, residentScope(actor)] },
            })
          : null
        : null;
      if (input.residentId && resident?.facilityId !== input.facilityId) {
        throw invalid('residentId', 'Choose a resident of this facility.');
      }
      const branchId = input.branchId ?? resident?.branchId ?? actor.scope.branchId ?? null;
      const place = await resolvePlace(tx, actor, input.facilityId, branchId);
      const { timezone } = await tx.facility.findUniqueOrThrow({
        where: { id: place.facilityId },
        select: { timezone: true },
      });
      const { date, startTime, endTime, attendeeIds, ...fields } = input;
      const startsAt = zonedInstant(date, startTime, timezone);
      const endsAt = zonedInstant(date, endTime, timezone);
      if (endsAt <= new Date()) throw invalid('date', 'Choose a time that has not passed.');
      const attendees = [...new Set(attendeeIds)];
      await this.assertFree(tx, {
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        residentId: resident?.id ?? null,
        attendees,
        date,
        startTime,
        endTime,
        startsAt,
        endsAt,
      });
      const row = await tx.appointment.create({
        data: {
          ...fields,
          organizationId: place.organizationId,
          facilityId: place.facilityId,
          branchId: place.branchId,
          residentId: resident?.id ?? null,
          startsAt,
          endsAt,
          createdById: actor.userId,
          attendees: { create: attendees.map((userId) => ({ userId })) },
        },
      });
      await this.event(tx, actor, row.id, 'BOOKED', null);
      await this.log(actor, 'booked', row, meta, tx);
      return { id: row.id };
    });
  }

  async update(actor: Principal, id: string, input: UpdateAppointmentInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    const { timezone } = row.facility;
    const { date, startTime, endTime, attendeeIds, reason, version, ...fields } = input;
    const startsAt = zonedInstant(date, startTime, timezone);
    const endsAt = zonedInstant(date, endTime, timezone);
    const moved =
      startsAt.getTime() !== row.startsAt.getTime() || endsAt.getTime() !== row.endsAt.getTime();
    if (moved && !reason) throw invalid('reason', 'Say why it is rescheduled.');
    if (moved && endsAt <= new Date()) {
      throw invalid('date', 'Choose a time that has not passed.');
    }
    const attendees = [...new Set(attendeeIds)];
    await this.prisma.$transaction(async (tx) => {
      await this.assertFree(tx, {
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        residentId: row.residentId,
        attendees,
        date,
        startTime,
        endTime,
        startsAt,
        endsAt,
        ignore: id,
      });
      const updated = await tx.appointment.updateMany({
        where: { id, version, status: 'SCHEDULED' },
        data: {
          ...fields,
          startsAt,
          endsAt,
          // A new time is reminded of again.
          ...(moved ? { remindedAt: null } : {}),
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await tx.appointmentAttendee.deleteMany({ where: { appointmentId: id } });
      await tx.appointmentAttendee.createMany({
        data: attendees.map((userId) => ({ appointmentId: id, userId })),
      });
      const before = localParts(row.startsAt, timezone);
      await this.event(
        tx,
        actor,
        id,
        moved ? 'RESCHEDULED' : 'UPDATED',
        moved ? `From ${before.date} ${before.time}. ${reason}` : null,
      );
      await this.log(actor, moved ? 'rescheduled' : 'updated', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async close(actor: Principal, id: string, input: CloseAppointmentInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    if (input.status !== 'CANCELLED' && row.startsAt > new Date()) {
      throw rule('NOT_STARTED', 'An appointment that has not started can only be cancelled.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.updateMany({
        where: { id, version: input.version, status: 'SCHEDULED' },
        data: { status: input.status, outcome: input.note, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.event(tx, actor, id, input.status, input.note);
      await this.log(actor, input.status.toLowerCase(), row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Where each colleague stands for a proposed time, to help choose attendees. */
  async availability(
    actor: Principal,
    { facilityId, date, startTime, endTime }: BookingAvailabilityQuery,
  ): Promise<BookingAvailability[]> {
    // Someone limited to a branch checks that branch and those who work across the facility.
    const { branchId } = actor.scope;
    const place = await resolvePlace(this.prisma, actor, facilityId, branchId);
    const { timezone } = await this.prisma.facility.findUniqueOrThrow({
      where: { id: place.facilityId },
      select: { timezone: true },
    });
    const span = shiftSpan(date, startTime, endTime, timezone);
    const staff = await this.prisma.user.findMany({
      where: {
        AND: [
          this.access.staff(place.organizationId, place.facilityId),
          branchId
            ? {
                assignments: {
                  some: {
                    organizationId: place.organizationId,
                    OR: [{ branchId: null }, { branchId }],
                  },
                },
              }
            : {},
        ],
      },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    const ids = staff.map((row) => row.id);
    const booked = await this.prisma.appointmentAttendee.findMany({
      where: {
        userId: { in: ids },
        appointment: {
          status: 'SCHEDULED',
          startsAt: { lt: span.endsAt },
          endsAt: { gt: span.startsAt },
        },
      },
      select: { userId: true },
    });
    const away = await this.prisma.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        startsOn: { lte: toDate(date) },
        endsOn: { gte: toDate(date) },
        employee: { userId: { in: ids } },
      },
      select: { employee: { select: { userId: true } } },
    });
    const rostered = await this.prisma.shift.findMany({
      where: {
        userId: { in: ids },
        status: 'SCHEDULED',
        startsAt: { lte: span.startsAt },
        endsAt: { gte: span.endsAt },
      },
      select: { userId: true },
    });
    const busy = new Set(booked.map((row) => row.userId));
    const leave = new Set(away.map((row) => row.employee.userId));
    const working = new Set(rostered.map((row) => row.userId));
    return staff.map((row) => ({
      id: row.id,
      name: `${row.firstName} ${row.lastName}`,
      state: busy.has(row.id)
        ? 'BOOKED'
        : leave.has(row.id)
          ? 'ON_LEAVE'
          : working.has(row.id)
            ? 'ON_SHIFT'
            : 'NOT_ROSTERED',
    }));
  }

  /** Neither the resident nor any attendee may already be booked for that time. */
  private async assertFree(
    tx: Prisma.TransactionClient,
    booking: {
      organizationId: string;
      facilityId: string;
      residentId: string | null;
      attendees: string[];
      date: string;
      startTime: string;
      endTime: string;
      startsAt: Date;
      endsAt: Date;
      ignore?: string;
    },
  ) {
    const { attendees, residentId } = booking;
    if (!(await this.access.areStaff(tx, booking.organizationId, booking.facilityId, attendees))) {
      throw invalid('attendeeIds', 'Choose colleagues who can work at this facility.');
    }
    const keys = [...attendees, ...(residentId ? [residentId] : [])].sort();
    for (const key of keys) await this.access.lock(tx, `appointment.${key}`);
    const overlapping: Prisma.AppointmentWhereInput = {
      status: 'SCHEDULED',
      id: booking.ignore ? { not: booking.ignore } : undefined,
      startsAt: { lt: booking.endsAt },
      endsAt: { gt: booking.startsAt },
    };
    if (residentId) {
      if (await tx.appointment.count({ where: { ...overlapping, residentId } })) {
        throw rule('RESIDENT_BUSY', 'The resident has another appointment at that time.');
      }
      const therapy = await tx.therapySession.findMany({
        where: { residentId, status: 'SCHEDULED', sessionDate: toDate(booking.date) },
      });
      const clash = therapy.some(
        (session) =>
          minutesOf(booking.startTime) < minutesOf(session.startTime) + session.durationMinutes &&
          minutesOf(session.startTime) < minutesOf(booking.endTime),
      );
      if (clash) {
        throw rule('RESIDENT_BUSY', 'The resident has a therapy session at that time.');
      }
    }
    if (attendees.length) {
      const busy = await tx.appointmentAttendee.findFirst({
        where: { userId: { in: attendees }, appointment: overlapping },
      });
      if (busy) {
        const names = await namesOf(tx, [busy.userId]);
        throw rule('ATTENDEE_BUSY', `${names(busy.userId)} has another appointment at that time.`);
      }
    }
  }

  private async find(actor: Principal, id: string) {
    const row = await this.prisma.appointment.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Appointment not found.');
    return row;
  }

  private async open(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (row.status !== 'SCHEDULED') {
      throw rule('APPOINTMENT_CLOSED', 'This appointment is already closed.');
    }
    return row;
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    appointmentId: string,
    kind: AppointmentEventKind,
    note: string | null,
  ) {
    return tx.appointmentEvent.create({
      data: { appointmentId, kind, note, userId: actor.userId },
    });
  }

  private log(
    actor: Principal,
    action: string,
    row: { id: string; organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'SCHEDULE',
        action: `appointment.${action}`,
        resourceType: 'appointment',
        resourceId: row.id,
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        ...this.audit.actor(actor),
      },
      meta,
      tx,
    );
  }
}
