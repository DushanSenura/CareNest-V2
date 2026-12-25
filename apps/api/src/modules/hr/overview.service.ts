/** Workforce dashboard counts and reports. */
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { HrReport, HrSummary } from '@carenest/types';
import type { HrReportQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { CareAccess } from '../care/common.js';
import { toDate } from '../residents/records.js';
import { HrAccess } from './common.js';
import { CREDENTIAL_WARNING_DAYS } from './records.service.js';
import { hoursOf } from './time.service.js';

/** A probation period ending within this many days, or already past, needs a decision. */
const PROBATION_WARNING_DAYS = 30;

@Injectable()
export class HrOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
    private readonly care: CareAccess,
  ) {}

  async summary(actor: Principal): Promise<HrSummary> {
    const may = (...permissions: Permission[]) =>
      permissions.some((permission) => actor.permissions.has(permission));
    const scope = this.access.scope(actor);
    const today = await this.care.todayFor(actor);
    const day = toDate(today);

    let employees: HrSummary['employees'] = null;
    if (may('staff.read')) {
      const count = (status?: 'ACTIVE' | 'ONBOARDING' | 'OFFBOARDING') =>
        this.prisma.employee.count({
          where: { AND: [scope, status ? { status } : { status: { not: 'OFFBOARDED' } }] },
        });
      employees = {
        total: await count(),
        active: await count('ACTIVE'),
        onboarding: await count('ONBOARDING'),
        offboarding: await count('OFFBOARDING'),
        probationDue: await this.prisma.employee.count({
          where: {
            AND: [
              scope,
              {
                status: { not: 'OFFBOARDED' },
                probationConfirmedOn: null,
                probationEndsOn: { lte: toDate(addDays(today, PROBATION_WARNING_DAYS)) },
              },
            ],
          },
        }),
      };
    }

    let todayCounts: HrSummary['today'] = null;
    if (may('attendance.read', 'attendance.manage')) {
      const { organizationId, facilityId } = actor.scope;
      todayCounts = {
        clockedIn: await this.prisma.attendanceEntry.count({
          where: { employee: scope, clockOut: null, superseded: false, voided: false },
        }),
        onLeave: await this.prisma.leaveRequest.count({
          where: {
            employee: scope,
            status: 'APPROVED',
            startsOn: { lte: day },
            endsOn: { gte: day },
          },
        }),
        rostered: await this.prisma.shift.count({
          where: {
            organizationId: organizationId ?? undefined,
            facilityId: facilityId ?? undefined,
            shiftDate: day,
            status: 'SCHEDULED',
            userId: { not: null },
          },
        }),
      };
    }

    const pendingLeave = may('leave.approve')
      ? await this.prisma.leaveRequest.count({ where: { employee: scope, status: 'PENDING' } })
      : null;

    let credentials: HrSummary['credentials'] = null;
    if (may('certifications.manage', 'training.manage')) {
      const base = { employee: scope, status: 'COMPLETED' as const };
      credentials = {
        expiring: await this.prisma.staffCredential.count({
          where: {
            ...base,
            expiresOn: { gte: day, lte: toDate(addDays(today, CREDENTIAL_WARNING_DAYS)) },
          },
        }),
        expired: await this.prisma.staffCredential.count({
          where: { ...base, expiresOn: { lt: day } },
        }),
      };
    }

    let payroll: HrSummary['payroll'] = null;
    if (may('payroll.read')) {
      const count = (status: 'DRAFT' | 'SUBMITTED' | 'APPROVED') =>
        this.prisma.payrollRun.count({
          where: { organizationId: this.access.organization(actor), status },
        });
      payroll = {
        draft: await count('DRAFT'),
        awaitingApproval: await count('SUBMITTED'),
        awaitingPayment: await count('APPROVED'),
      };
    }
    return { employees, today: todayCounts, pendingLeave, credentials, payroll };
  }

  /** Counts only: no person is named. */
  async report(actor: Principal, { from, to }: HrReportQuery): Promise<HrReport> {
    if (!actor.permissions.has('staff.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Staff access is required.' });
    }
    const scope = this.access.scope(actor);
    const current = await this.prisma.employee.findMany({
      where: { AND: [scope, { status: { not: 'OFFBOARDED' } }] },
      select: { category: true, department: { select: { name: true } } },
    });
    const tally = (values: string[]) => {
      const totals = new Map<string, number>();
      for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1);
      return [...totals].sort(([a], [b]) => a.localeCompare(b));
    };
    const entries = await this.prisma.attendanceEntry.findMany({
      where: {
        employee: scope,
        superseded: false,
        voided: false,
        workDate: { gte: toDate(from), lte: toDate(to) },
      },
      select: { clockIn: true, clockOut: true },
    });
    const leave = await this.prisma.leaveRequest.groupBy({
      by: ['type'],
      where: {
        employee: scope,
        status: 'APPROVED',
        startsOn: { gte: toDate(from), lte: toDate(to) },
      },
      _sum: { days: true },
      orderBy: { type: 'asc' },
    });
    const hours = entries.reduce(
      (sum, entry) => sum + (entry.clockOut ? hoursOf(entry.clockIn, entry.clockOut) : 0),
      0,
    );
    return {
      from,
      to,
      headcount: tally(current.map((e) => e.category)).map(([category, count]) => ({
        category,
        count,
      })),
      departments: tally(current.map((e) => e.department?.name ?? 'No department')).map(
        ([name, count]) => ({ name, count }),
      ),
      attendance: {
        entries: entries.length,
        hours: Math.round(hours * 100) / 100,
        open: entries.filter((entry) => !entry.clockOut).length,
      },
      leave: leave.map((row) => ({ type: row.type, days: Number(row._sum.days ?? 0) })),
    };
  }

  /** Hours worked by person, for payroll checking. Contains names, so it is audited. */
  async export(actor: Principal, query: HrReportQuery, meta: RequestMeta) {
    if (!actor.permissions.has('attendance.read') && !actor.permissions.has('attendance.manage')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Attendance access is required.',
      });
    }
    const rows = await this.prisma.attendanceEntry.findMany({
      where: {
        employee: this.access.scope(actor),
        superseded: false,
        voided: false,
        workDate: { gte: toDate(query.from), lte: toDate(query.to) },
      },
      include: { employee: { include: { user: true } } },
      orderBy: [{ workDate: 'asc' }, { clockIn: 'asc' }],
      take: 20_000,
    });
    const header = ['Employee number', 'Name', 'Date', 'Clock in', 'Clock out', 'Hours'];
    const lines = rows.map((row) => [
      row.employee.number,
      `${row.employee.user.firstName} ${row.employee.user.lastName}`,
      row.workDate.toISOString().slice(0, 10),
      row.clockIn.toISOString(),
      row.clockOut?.toISOString() ?? '',
      row.clockOut ? hoursOf(row.clockIn, row.clockOut) : '',
    ]);
    await this.access.record(
      actor,
      'attendance.report_exported',
      'attendance_report',
      `${query.from}_${query.to}`,
      { organizationId: this.access.organization(actor), facilityId: actor.scope.facilityId },
      meta,
      undefined,
      'WORKFORCE',
      { rows: String(rows.length) },
    );
    return {
      fileName: `attendance-${query.from}-to-${query.to}.csv`,
      csv: [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
  }
}
