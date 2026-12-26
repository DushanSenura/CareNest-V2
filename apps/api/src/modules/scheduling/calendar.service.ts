/**
 * One calendar drawn from appointments, shifts, therapy sessions, tasks and leave, limited to what
 * the caller may already see, plus the in-app reminders.
 */
import { Injectable } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { CalendarEvent, Reminder } from '@carenest/types';
import type { ScheduleCalendarQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { named, residentName } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { placeFilter, residentScope } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { TripsService } from '../transport/trips.service.js';
import { AppointmentsService } from './appointments.service.js';
import { ScheduleAccess } from './common.js';
import { localParts, zonedInstant } from './time.js';

const words = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^./, (first) => first.toUpperCase());
const facilityRef = { select: { name: true, timezone: true } } as const;
const endTime = (start: string, minutes: number) => {
  const total = Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + minutes;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
};

/** Escapes text and folds lines as iCalendar requires. */
const icsText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ScheduleAccess,
    private readonly appointments: AppointmentsService,
    private readonly audit: AuditService,
    private readonly trips: TripsService,
  ) {}

  async events(actor: Principal, query: ScheduleCalendarQuery): Promise<CalendarEvent[]> {
    const may = (permission: Permission) => actor.permissions.has(permission);
    const wants = (source: CalendarEvent['source']) => !query.source || query.source === source;
    const range = { gte: toDate(query.from), lte: toDate(query.to) };
    const mine = query.mine === 'true';
    const events: CalendarEvent[] = [];
    // A branch's own items, and those that belong to the whole facility.
    const inBranch = query.branchId
      ? { OR: [{ branchId: query.branchId }, { branchId: null }] }
      : {};

    if (wants('APPOINTMENT')) {
      // A day on either side covers every time zone; the local date decides membership.
      const rows = await this.prisma.appointment.findMany({
        where: {
          AND: [
            this.appointments.scope(actor),
            inBranch,
            {
              facilityId: query.facilityId,
              status: { not: 'CANCELLED' },
              startsAt: {
                gte: toDate(addDays(query.from, -1)),
                lt: toDate(addDays(query.to, 2)),
              },
            },
            mine ? { attendees: { some: { userId: actor.userId } } } : {},
          ],
        },
        include: { facility: facilityRef, resident: named },
        take: 1000,
      });
      for (const row of rows) {
        const start = localParts(row.startsAt, row.facility.timezone);
        if (start.date < query.from || start.date > query.to) continue;
        events.push({
          id: row.id,
          source: 'APPOINTMENT',
          date: start.date,
          startTime: start.time,
          endTime: localParts(row.endsAt, row.facility.timezone).time,
          title: row.title,
          detail: [
            words(row.category),
            row.resident ? residentName(row.resident).name : null,
            row.location,
          ]
            .filter(Boolean)
            .join(' · '),
          facility: row.facility.name,
          path: `appointments/${row.id}`,
          status: row.status,
        });
      }
    }

    if (wants('SHIFT')) {
      const all = may('shifts.read') && !mine;
      const rows = await this.prisma.shift.findMany({
        where: {
          ...(all ? this.access.place(actor) : { userId: actor.userId }),
          ...(query.facilityId ? { facilityId: query.facilityId } : {}),
          status: 'SCHEDULED',
          shiftDate: range,
          AND: [inBranch],
        },
        include: { facility: facilityRef, pattern: { select: { name: true } } },
        take: 2000,
      });
      const names = await namesOf(
        this.prisma,
        rows.flatMap((row) => (row.userId ? [row.userId] : [])),
      );
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'SHIFT',
          date: fromDate(row.shiftDate),
          startTime: row.startTime,
          endTime: row.endTime,
          title: `${row.pattern?.name ?? 'Shift'}: ${row.userId ? names(row.userId) : 'Open'}`,
          detail: row.note,
          facility: row.facility.name,
          path: 'shifts',
          status: row.userId ? 'SCHEDULED' : 'OPEN',
        });
      }
    }

    if (wants('THERAPY') && may('rehabilitation.read') && may('residents.read')) {
      const rows = await this.prisma.therapySession.findMany({
        where: {
          resident: {
            AND: [residentScope(actor), inBranch, { facilityId: query.facilityId }],
          },
          therapistId: mine ? actor.userId : undefined,
          status: { not: 'CANCELLED' },
          sessionDate: range,
        },
        include: { resident: { include: { facility: facilityRef } } },
        take: 1000,
      });
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'THERAPY',
          date: fromDate(row.sessionDate),
          startTime: row.startTime,
          endTime: endTime(row.startTime, row.durationMinutes),
          title: `Therapy: ${residentName(row.resident).name}`,
          detail: row.purpose,
          facility: row.resident.facility.name,
          path: 'therapy-sessions',
          status: row.status,
        });
      }
    }

    if (wants('TASK') && may('tasks.read')) {
      const where: Prisma.CareTaskWhereInput = {
        AND: [
          placeFilter(actor),
          inBranch,
          may('tasks.manage') && !mine ? {} : { assigneeId: actor.userId },
          { facilityId: query.facilityId, status: { not: 'CANCELLED' }, dueOn: range },
        ],
      };
      const rows = await this.prisma.careTask.findMany({ where, take: 1000 });
      const facilities = await this.prisma.facility.findMany({
        where: { id: { in: rows.map((row) => row.facilityId) } },
        select: { id: true, name: true },
      });
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'TASK',
          date: fromDate(row.dueOn),
          startTime: row.dueTime,
          endTime: null,
          title: row.title,
          detail: words(row.status),
          facility: facilities.find((f) => f.id === row.facilityId)?.name ?? '',
          path: `tasks/${row.id}`,
          status: row.status,
        });
      }
    }

    if (wants('ACTIVITY') && (may('activities.read') || may('activities.manage'))) {
      const { branchId } = actor.scope;
      const rows = await this.prisma.activity.findMany({
        where: {
          ...this.access.place(actor),
          ...(query.facilityId ? { facilityId: query.facilityId } : {}),
          ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
          status: { not: 'CANCELLED' },
          activityDate: range,
          AND: [
            inBranch,
            mine
              ? { OR: [{ leaderId: actor.userId }, { assistantIds: { has: actor.userId } }] }
              : {},
          ],
        },
        include: { facility: facilityRef },
        take: 1000,
      });
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'ACTIVITY',
          date: fromDate(row.activityDate),
          startTime: row.startTime,
          endTime: row.endTime,
          title: row.title,
          detail: [words(row.category), row.location].filter(Boolean).join(' · '),
          facility: row.facility.name,
          path: `activities/${row.id}`,
          status: row.status,
        });
      }
    }

    if (
      wants('TRIP') &&
      (may('transportation.read') || may('transportation.manage') || may('transportation.request'))
    ) {
      const rows = await this.prisma.trip.findMany({
        where: {
          AND: [
            this.trips.scope(actor),
            {
              facilityId: query.facilityId,
              status: { not: 'CANCELLED' },
              tripDate: range,
              ...(mine ? { driver: { userId: actor.userId } } : {}),
            },
          ],
        },
        include: { facility: facilityRef },
        take: 1000,
      });
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'TRIP',
          date: fromDate(row.tripDate),
          startTime: row.departTime,
          endTime: row.returnTime,
          title: `Trip ${row.reference}: ${row.destination}`,
          detail: row.purpose,
          facility: row.facility.name,
          path: `trips/${row.id}`,
          status: row.status,
        });
      }
    }

    if (wants('LEAVE')) {
      const all = may('leave.approve') && !mine;
      const rows = await this.prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startsOn: { lte: range.lte },
          endsOn: { gte: range.gte },
          employee: {
            ...(all ? this.access.place(actor) : { userId: actor.userId }),
            ...(query.facilityId ? { facilityId: query.facilityId } : {}),
            AND: [inBranch],
          },
        },
        include: { employee: { include: { user: true, facility: facilityRef } } },
        take: 500,
      });
      for (const row of rows) {
        const name = `${row.employee.user.firstName} ${row.employee.user.lastName}`;
        const first = fromDate(row.startsOn) > query.from ? fromDate(row.startsOn) : query.from;
        const last = fromDate(row.endsOn) < query.to ? fromDate(row.endsOn) : query.to;
        for (let day = first; day <= last; day = addDays(day, 1)) {
          events.push({
            id: `${row.id}:${day}`,
            source: 'LEAVE',
            date: day,
            startTime: null,
            endTime: null,
            title: `Leave: ${name}`,
            // The kind of leave stays with HR and the person.
            detail: null,
            facility: row.employee.facility.name,
            path: all ? 'leave' : 'my-work',
            status: row.status,
          });
        }
      }
    }
    // Work orders belong to a facility, so a chosen branch does not narrow them.
    if (wants('MAINTENANCE') && (may('maintenance.read') || may('maintenance.manage'))) {
      const rows = await this.prisma.workOrder.findMany({
        where: {
          ...this.access.place(actor),
          ...(query.facilityId ? { facilityId: query.facilityId } : {}),
          ...(mine ? { assigneeId: actor.userId } : {}),
          status: { not: 'CANCELLED' },
          dueOn: range,
        },
        include: { facility: facilityRef },
        take: 1000,
      });
      for (const row of rows) {
        events.push({
          id: row.id,
          source: 'MAINTENANCE',
          date: fromDate(row.dueOn),
          startTime: null,
          endTime: null,
          title: `${row.reference}: ${row.title}`,
          detail: words(row.kind),
          facility: row.facility.name,
          path: `work-orders/${row.id}`,
          status: row.status,
        });
      }
    }
    return events.sort(
      (a, b) =>
        a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''),
    );
  }

  /**
   * An iCalendar file for another calendar application. It leaves CareNest, so it carries only the
   * kind of event and its time: no names of residents or colleagues, and no notes.
   */
  async export(actor: Principal, query: ScheduleCalendarQuery, meta: RequestMeta) {
    const events = await this.events(actor, { ...query, mine: 'true' });
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId: actor.scope.organizationId ?? undefined },
      select: { name: true, timezone: true },
    });
    const stamp = (instant: Date) => instant.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CareNest//Schedule//EN'];
    const label = {
      APPOINTMENT: 'Appointment',
      SHIFT: 'Shift',
      THERAPY: 'Therapy session',
      TASK: 'Task due',
      LEAVE: 'Leave',
      ACTIVITY: 'Activity',
      TRIP: 'Transport',
      MAINTENANCE: 'Maintenance due',
    };
    for (const event of events) {
      const zone = facilities.find((f) => f.name === event.facility)?.timezone ?? 'UTC';
      lines.push('BEGIN:VEVENT', `UID:${event.id}@carenest`, `DTSTAMP:${stamp(new Date())}`);
      if (event.startTime) {
        const start = zonedInstant(event.date, event.startTime, zone);
        let end = zonedInstant(event.date, event.endTime ?? event.startTime, zone);
        if (end <= start) {
          end = event.endTime
            ? zonedInstant(addDays(event.date, 1), event.endTime, zone)
            : new Date(start.getTime() + 30 * 60_000);
        }
        lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`);
      } else {
        lines.push(
          `DTSTART;VALUE=DATE:${event.date.replace(/-/g, '')}`,
          `DTEND;VALUE=DATE:${addDays(event.date, 1).replace(/-/g, '')}`,
        );
      }
      lines.push(
        `SUMMARY:${icsText(`CareNest: ${label[event.source]}`)}`,
        `LOCATION:${icsText(event.facility)}`,
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR', '');
    await this.audit.record(
      {
        category: 'SCHEDULE',
        action: 'calendar.exported',
        resourceType: 'calendar',
        organizationId: actor.scope.organizationId,
        facilityId: actor.scope.facilityId,
        ...this.audit.actor(actor),
        metadata: { from: query.from, to: query.to, events: events.length },
      },
      meta,
    );
    return { fileName: `carenest-${query.from}-to-${query.to}.ics`, ics: lines.join('\r\n') };
  }

  /**
   * What needs attention soon: appointments, the next day's shifts and tasks due. Shown while
   * CareNest is open; nothing is emailed or pushed.
   */
  async reminders(actor: Principal): Promise<Reminder[]> {
    if (!actor.scope.organizationId) return [];
    const now = new Date();
    const soon = new Date(now.getTime() + 24 * 3_600_000);
    const week = new Date(now.getTime() + 8 * 24 * 3_600_000);
    const reminders: Reminder[] = [];

    const appointments = await this.prisma.appointment.findMany({
      where: {
        AND: [
          this.appointments.scope(actor),
          {
            status: 'SCHEDULED',
            endsAt: { gte: now },
            startsAt: { lte: week },
            OR: [{ attendees: { some: { userId: actor.userId } } }, { createdById: actor.userId }],
          },
        ],
      },
      include: { facility: facilityRef },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
    for (const row of appointments) {
      const lead = (row.remindMinutes ?? 24 * 60) * 60_000;
      if (row.startsAt.getTime() - lead > now.getTime()) continue;
      const start = localParts(row.startsAt, row.facility.timezone);
      reminders.push({
        id: row.id,
        kind: 'APPOINTMENT',
        title: row.title,
        at: row.startsAt.toISOString(),
        detail: `${start.date} ${start.time} · ${row.facility.name}`,
        path: `appointments/${row.id}`,
        overdue: false,
      });
    }

    const shifts = await this.prisma.shift.findMany({
      where: {
        userId: actor.userId,
        status: 'SCHEDULED',
        endsAt: { gte: now },
        startsAt: { lte: soon },
      },
      include: { facility: facilityRef },
      orderBy: { startsAt: 'asc' },
    });
    for (const row of shifts) {
      reminders.push({
        id: row.id,
        kind: 'SHIFT',
        title: 'Your shift',
        at: row.startsAt.toISOString(),
        detail: `${fromDate(row.shiftDate)} ${row.startTime} to ${row.endTime} · ${row.facility.name}`,
        path: 'shifts',
        overdue: false,
      });
    }

    if (actor.permissions.has('tasks.read')) {
      const today = nowIn('UTC').date;
      const tasks = await this.prisma.careTask.findMany({
        where: {
          assigneeId: actor.userId,
          status: { in: ['OPEN', 'IN_PROGRESS'] },
          dueOn: { lte: toDate(today) },
          ...placeFilter(actor),
        },
        orderBy: { dueOn: 'asc' },
        take: 50,
      });
      for (const row of tasks) {
        reminders.push({
          id: row.id,
          kind: 'TASK',
          title: row.title,
          at: null,
          detail: `Due ${fromDate(row.dueOn)}${row.dueTime ? ` ${row.dueTime}` : ''}`,
          path: `tasks/${row.id}`,
          overdue: fromDate(row.dueOn) < today,
        });
      }
    }
    return reminders;
  }
}
