/** Approving recorded time, and comparing a month of it with the roster. */
import { Injectable } from '@nestjs/common';
import type { AttendanceMonth } from '@carenest/types';
import type { AttendanceApprovalInput, AttendanceMonthQuery } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { rule } from '../care/common.js';
import { fromDate, toDate } from '../residents/records.js';
import { employeeName, HrAccess, person } from './common.js';
import { hoursOf } from './time.service.js';

interface Entry {
  workDate: Date;
  clockIn: Date;
  clockOut: Date | null;
  approvedAt: Date | null;
}
interface Rostered {
  day: string;
  startsAt: Date;
  endsAt: Date;
}

const minutes = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / 60_000);

/**
 * A rostered shift counts once it has begun. Time counts towards it when the two overlap; no
 * grace period is assumed, so any whole minute late or early is reported.
 */
export function compareWithRoster(
  entries: Entry[],
  shifts: Rostered[],
  onLeave: (day: string) => boolean,
  now: Date,
) {
  const totals = {
    rosteredShifts: 0,
    lateArrivals: 0,
    lateMinutes: 0,
    earlyDepartures: 0,
    earlyMinutes: 0,
    absences: 0,
    overtimeMinutes: 0,
  };
  for (const shift of shifts) {
    if (shift.startsAt > now || onLeave(shift.day)) continue;
    totals.rosteredShifts += 1;
    const worked = entries.filter(
      (entry) => entry.clockIn < shift.endsAt && (entry.clockOut ?? now) > shift.startsAt,
    );
    if (!worked.length) {
      if (shift.endsAt <= now) totals.absences += 1;
      continue;
    }
    const arrived = new Date(Math.min(...worked.map((entry) => entry.clockIn.getTime())));
    const late = minutes(shift.startsAt, arrived);
    if (late > 0) {
      totals.lateArrivals += 1;
      totals.lateMinutes += late;
    }
    // Someone still clocked in has not left.
    if (shift.endsAt > now || worked.some((entry) => !entry.clockOut)) continue;
    const left = new Date(Math.max(...worked.map((entry) => entry.clockOut!.getTime())));
    const early = minutes(left, shift.endsAt);
    if (early > 0) {
      totals.earlyDepartures += 1;
      totals.earlyMinutes += early;
    }
  }
  // Time worked outside any shift, counted only for entries that belong to a rostered shift.
  for (const entry of entries) {
    if (!entry.clockOut) continue;
    const overlaps = shifts.map((shift) =>
      Math.max(
        0,
        Math.min(entry.clockOut!.getTime(), shift.endsAt.getTime()) -
          Math.max(entry.clockIn.getTime(), shift.startsAt.getTime()),
      ),
    );
    const inside = overlaps.reduce((sum, value) => sum + value, 0);
    if (!inside) continue;
    const outside = entry.clockOut.getTime() - entry.clockIn.getTime() - inside;
    totals.overtimeMinutes += Math.max(0, Math.floor(outside / 60_000));
  }
  return totals;
}

@Injectable()
export class AttendanceReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
  ) {}

  /** Approves closed entries. Nobody approves their own; a corrected entry needs it again. */
  async approve(actor: Principal, { ids }: AttendanceApprovalInput, meta: RequestMeta) {
    const wanted = [...new Set(ids)];
    const rows = await this.prisma.attendanceEntry.findMany({
      where: { id: { in: wanted }, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (rows.length !== wanted.length) {
      throw rule('ENTRY_UNAVAILABLE', 'Some of those entries are no longer available.');
    }
    for (const row of rows) {
      this.access.assertNotSelf(actor, row.employee);
      if (row.superseded || row.voided || !row.clockOut) {
        throw rule('NOT_APPROVABLE', 'Only a finished, current entry can be approved.');
      }
    }
    const waiting = rows.filter((row) => !row.approvedAt);
    await this.prisma.$transaction(async (tx) => {
      for (const row of waiting) {
        const updated = await tx.attendanceEntry.updateMany({
          where: { id: row.id, superseded: false, approvedAt: null },
          data: { approvedAt: new Date(), approvedById: actor.userId },
        });
        if (!updated.count) throw rule('ENTRY_UNAVAILABLE', 'An entry changed. Try again.');
        await this.access.record(
          actor,
          'attendance.approved',
          'attendance',
          row.id,
          row.employee,
          meta,
          tx,
        );
      }
    });
    return { approved: waiting.length };
  }

  async month(actor: Principal, query: AttendanceMonthQuery) {
    const from = `${query.month}-01`;
    const [year = 0, month = 0] = query.month.split('-').map(Number);
    const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const where: Prisma.EmployeeWhereInput = {
      AND: [
        this.access.scope(actor),
        {
          id: query.employeeId,
          startedOn: { lte: toDate(to) },
          OR: [{ endedOn: null }, { endedOn: { gte: toDate(from) } }],
        },
        query.search
          ? {
              user: {
                OR: [{ firstName: contains(query.search) }, { lastName: contains(query.search) }],
              },
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        include: { user: person },
        orderBy: [{ number: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.employee.count({ where }),
    ]);
    const items: AttendanceMonth[] = [];
    for (const row of rows) {
      const entries = await this.prisma.attendanceEntry.findMany({
        // A night shift on the last day can be clocked against the next one.
        where: {
          employeeId: row.id,
          superseded: false,
          voided: false,
          workDate: { gte: toDate(addDays(from, -1)), lte: toDate(addDays(to, 1)) },
        },
      });
      const shifts = await this.prisma.shift.findMany({
        where: {
          organizationId: row.organizationId,
          userId: row.userId,
          status: 'SCHEDULED',
          shiftDate: { gte: toDate(from), lte: toDate(to) },
        },
      });
      const leave = await this.prisma.leaveRequest.findMany({
        where: {
          employeeId: row.id,
          status: 'APPROVED',
          startsOn: { lte: toDate(to) },
          endsOn: { gte: toDate(from) },
        },
      });
      const own = entries.filter((entry) => {
        const day = fromDate(entry.workDate);
        return day >= from && day <= to;
      });
      const comparison = compareWithRoster(
        entries,
        shifts.map((shift) => ({
          day: fromDate(shift.shiftDate),
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
        })),
        (day) =>
          leave.some((item) => fromDate(item.startsOn) <= day && fromDate(item.endsOn) >= day),
        new Date(),
      );
      const { overtimeMinutes } = compareWithRoster(
        own,
        shifts.map((shift) => ({
          day: fromDate(shift.shiftDate),
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
        })),
        () => false,
        new Date(),
      );
      items.push({
        id: row.id,
        employee: employeeName(row),
        daysWorked: new Set(own.map((entry) => fromDate(entry.workDate))).size,
        hours:
          Math.round(
            own.reduce(
              (sum, entry) => sum + (entry.clockOut ? hoursOf(entry.clockIn, entry.clockOut) : 0),
              0,
            ) * 100,
          ) / 100,
        unapproved: own.filter((entry) => !entry.approvedAt).length,
        ...comparison,
        overtimeMinutes,
      });
    }
    return new Page(items, total, query);
  }
}
