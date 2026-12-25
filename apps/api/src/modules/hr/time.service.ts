/** Attendance, leave and the signed-in person's own working record. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AttendanceRecord, LeaveBalanceEntry, LeaveEntry, MyWork } from '@carenest/types';
import {
  type AttendanceQuery,
  type CancelLeaveInput,
  type ClockInput,
  type CorrectAttendanceInput,
  type CreateAttendanceInput,
  type DecideLeaveInput,
  type LeaveBalanceInput,
  type LeaveQuery,
  type RequestLeaveInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { employeeName, HrAccess, invalid, person } from './common.js';
import { leaveTypesOf } from './leave-types.service.js';
import { credentialEntries, reviewEntries, StaffRecordsService } from './records.service.js';

const CLOCK_SKEW_MS = 5 * 60_000;
const HOUR = 3_600_000;
const employee = { include: { user: person } } as const;
type AttendanceRow = Prisma.AttendanceEntryGetPayload<{ include: { employee: typeof employee } }>;
type LeaveRow = Prisma.LeaveRequestGetPayload<{ include: { employee: typeof employee } }>;

/** Closed hours of one entry, to two decimal places. */
export const hoursOf = (clockIn: Date, clockOut: Date) =>
  Math.round(((clockOut.getTime() - clockIn.getTime()) / HOUR) * 100) / 100;

const attendance = (row: AttendanceRow, names: (id: string) => string): AttendanceRecord => ({
  id: row.id,
  employee: employeeName(row.employee),
  workDate: fromDate(row.workDate),
  clockIn: row.clockIn.toISOString(),
  clockOut: row.clockOut?.toISOString() ?? null,
  hours: row.clockOut && !row.voided ? hoursOf(row.clockIn, row.clockOut) : null,
  source: row.source,
  note: row.note,
  voided: row.voided,
  corrected: !!row.correctsId,
  approved: row.approvedAt
    ? { by: names(row.approvedById!), at: row.approvedAt.toISOString() }
    : null,
});

async function attendanceEntries(db: Prisma.TransactionClient, rows: AttendanceRow[]) {
  const names = await namesOf(
    db,
    rows.flatMap((row) => (row.approvedById ? [row.approvedById] : [])),
  );
  return rows.map((row) => attendance(row, names));
}

@Injectable()
export class TimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
    private readonly records: StaffRecordsService,
  ) {}

  // Own record

  async myWork(actor: Principal): Promise<MyWork> {
    const own = actor.scope.organizationId ? await this.access.own(actor) : null;
    if (!own) {
      return {
        employee: null,
        openEntry: null,
        recentAttendance: [],
        balances: [],
        leave: [],
        reviews: [],
        credentials: [],
      };
    }
    const rows = await this.prisma.attendanceEntry.findMany({
      where: { employeeId: own.id, superseded: false },
      include: { employee },
      orderBy: { clockIn: 'desc' },
      take: 20,
    });
    const open = rows.find((row) => !row.clockOut && !row.voided);
    const leave = await this.prisma.leaveRequest.findMany({
      where: { employeeId: own.id },
      include: { employee },
      orderBy: { startsOn: 'desc' },
      take: 50,
    });
    const reviews = await this.prisma.performanceReview.findMany({
      where: { employeeId: own.id, status: { not: 'DRAFT' } },
      include: { employee },
      orderBy: { periodTo: 'desc' },
    });
    const credentials = await this.prisma.staffCredential.findMany({
      where: { employeeId: own.id },
      include: { employee },
      orderBy: { createdAt: 'desc' },
    });
    return {
      employee: {
        id: own.id,
        number: own.number,
        jobTitle: own.jobTitle,
        status: own.status,
      },
      openEntry: open ? { id: open.id, clockIn: open.clockIn.toISOString() } : null,
      recentAttendance: await attendanceEntries(this.prisma, rows),
      balances: await this.balancesOf(own.id, new Date().getUTCFullYear()),
      leave: await this.leaveEntries(actor, leave),
      reviews: await reviewEntries(this.prisma, reviews),
      credentials: await credentialEntries(this.prisma, credentials),
    };
  }

  async clockIn(actor: Principal, input: ClockInput, meta: RequestMeta) {
    const own = await this.access.requireOwn(actor);
    if (own.status !== 'ACTIVE' && own.status !== 'ONBOARDING' && own.status !== 'OFFBOARDING') {
      throw rule('EMPLOYMENT_STATE', 'Your employment status does not allow clocking in.');
    }
    const { timezone } = await this.prisma.facility.findUniqueOrThrow({
      where: { id: own.facilityId },
      select: { timezone: true },
    });
    return this.prisma.$transaction(async (tx) => {
      if (await tx.attendanceEntry.count({ where: this.openOf(own.id) })) {
        throw rule('ALREADY_CLOCKED_IN', 'You are already clocked in.');
      }
      const now = new Date();
      const row = await tx.attendanceEntry.create({
        data: {
          employeeId: own.id,
          workDate: toDate(nowIn(timezone, now).date),
          clockIn: now,
          source: 'SELF',
          note: input.note ?? null,
          recordedById: actor.userId,
        },
      });
      await this.access.record(actor, 'attendance.clock_in', 'attendance', row.id, own, meta, tx);
      return { id: row.id };
    });
  }

  async clockOut(actor: Principal, meta: RequestMeta) {
    const own = await this.access.requireOwn(actor);
    const open = await this.prisma.attendanceEntry.findFirst({ where: this.openOf(own.id) });
    if (!open) throw rule('NOT_CLOCKED_IN', 'You are not clocked in.');
    const now = new Date();
    if (now.getTime() - open.clockIn.getTime() > 24 * HOUR) {
      throw rule(
        'ENTRY_TOO_LONG',
        'This entry is more than a day old. Ask HR to correct it before clocking out.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.attendanceEntry.updateMany({
        where: { id: open.id, clockOut: null },
        data: { clockOut: now },
      });
      if (!updated.count) throw rule('NOT_CLOCKED_IN', 'You are not clocked in.');
      await this.access.record(actor, 'attendance.clock_out', 'attendance', open.id, own, meta, tx);
    });
    return { id: open.id };
  }

  private openOf(employeeId: string): Prisma.AttendanceEntryWhereInput {
    return { employeeId, clockOut: null, superseded: false, voided: false };
  }

  // Attendance management

  async attendanceList(actor: Principal, query: AttendanceQuery) {
    const where: Prisma.AttendanceEntryWhereInput = {
      AND: [
        { employee: this.access.scope(actor), superseded: false, employeeId: query.employeeId },
        {
          workDate: {
            gte: query.from ? toDate(query.from) : undefined,
            lte: query.to ? toDate(query.to) : undefined,
          },
        },
        query.open === 'true' ? { clockOut: null, voided: false } : {},
        query.search
          ? {
              employee: {
                user: {
                  OR: [{ firstName: contains(query.search) }, { lastName: contains(query.search) }],
                },
              },
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.attendanceEntry.findMany({
        where,
        include: { employee },
        orderBy: [{ clockIn: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.attendanceEntry.count({ where }),
    ]);
    return new Page(await attendanceEntries(this.prisma, rows), total, query);
  }

  async addAttendance(actor: Principal, input: CreateAttendanceInput, meta: RequestMeta) {
    const owner = await this.access.employee(actor, input.employeeId);
    this.access.assertNotSelf(actor, owner);
    this.assertPast(input);
    return this.prisma.$transaction(async (tx) => {
      if (!input.clockOut && (await tx.attendanceEntry.count({ where: this.openOf(owner.id) }))) {
        throw rule('ALREADY_CLOCKED_IN', 'An entry is already open for this person.');
      }
      await this.assertNoOverlap(tx, owner.id, input);
      const row = await tx.attendanceEntry.create({
        data: {
          employeeId: owner.id,
          workDate: toDate(input.workDate),
          clockIn: new Date(input.clockIn),
          clockOut: input.clockOut ? new Date(input.clockOut) : null,
          note: input.note,
          source: 'MANUAL',
          recordedById: actor.userId,
        },
      });
      await this.access.record(actor, 'attendance.added', 'attendance', row.id, owner, meta, tx);
      return { id: row.id };
    });
  }

  async correctAttendance(
    actor: Principal,
    id: string,
    input: CorrectAttendanceInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.attendanceEntry.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Attendance entry not found.');
    this.access.assertNotSelf(actor, row.employee);
    this.assertPast(input);
    return this.prisma.$transaction(async (tx) => {
      const retired = await tx.attendanceEntry.updateMany({
        where: { id, superseded: false },
        data: { superseded: true },
      });
      if (!retired.count) {
        throw rule('ALREADY_CORRECTED', 'Correct the latest version of this entry.');
      }
      if (!input.voided) await this.assertNoOverlap(tx, row.employeeId, input);
      const created = await tx.attendanceEntry.create({
        data: {
          employeeId: row.employeeId,
          workDate: toDate(input.workDate),
          clockIn: new Date(input.clockIn),
          clockOut: input.clockOut ? new Date(input.clockOut) : null,
          note: input.note,
          voided: input.voided,
          source: 'MANUAL',
          correctsId: id,
          recordedById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'attendance.corrected',
        'attendance',
        created.id,
        row.employee,
        meta,
        tx,
      );
      return { id: created.id };
    });
  }

  private assertPast(input: { clockIn: string; clockOut?: string | null }) {
    const limit = Date.now() + CLOCK_SKEW_MS;
    if (Date.parse(input.clockIn) > limit) {
      throw invalid('clockIn', 'The time cannot be in the future.');
    }
    if (input.clockOut && Date.parse(input.clockOut) > limit) {
      throw invalid('clockOut', 'The time cannot be in the future.');
    }
  }

  /** Two entries for the same hours would be paid twice. */
  private async assertNoOverlap(
    tx: Prisma.TransactionClient,
    employeeId: string,
    input: { clockIn: string; clockOut?: string | null },
  ) {
    const from = new Date(input.clockIn);
    const to = input.clockOut ? new Date(input.clockOut) : new Date();
    const clash = await tx.attendanceEntry.count({
      where: {
        employeeId,
        superseded: false,
        voided: false,
        clockIn: { lt: to },
        clockOut: { gt: from },
      },
    });
    if (clash) throw rule('ATTENDANCE_OVERLAP', 'Another entry already covers some of that time.');
  }

  // Leave

  async leave(actor: Principal, query: LeaveQuery) {
    const where: Prisma.LeaveRequestWhereInput = {
      employee: this.access.scope(actor),
      employeeId: query.employeeId,
      status: query.status,
      ...(query.search
        ? {
            AND: [
              {
                employee: {
                  user: {
                    OR: [
                      { firstName: contains(query.search) },
                      { lastName: contains(query.search) },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.leaveRequest.findMany({
        where,
        include: { employee },
        orderBy: [{ status: 'asc' }, { startsOn: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.leaveRequest.count({ where }),
    ]);
    return new Page(await this.leaveEntries(actor, rows), total, query);
  }

  private async leaveEntries(actor: Principal, rows: LeaveRow[]): Promise<LeaveEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => (row.decidedById ? [row.decidedById] : [])),
    );
    const entries: LeaveEntry[] = [];
    for (const row of rows) {
      const rosteredShifts = await this.prisma.shift.count({
        where: {
          userId: row.employee.userId,
          status: 'SCHEDULED',
          shiftDate: { gte: row.startsOn, lte: row.endsOn },
        },
      });
      entries.push({
        id: row.id,
        employee: employeeName(row.employee),
        type: row.type,
        startsOn: fromDate(row.startsOn),
        endsOn: fromDate(row.endsOn),
        days: Number(row.days),
        reason: row.reason,
        status: row.status,
        decision: row.decidedAt
          ? {
              by: names(row.decidedById!),
              at: row.decidedAt.toISOString(),
              note: row.decisionNote,
            }
          : null,
        rosteredShifts,
        documentId: row.documentId,
        mine: row.employee.userId === actor.userId,
        version: row.version,
      });
    }
    return entries;
  }

  async requestLeave(actor: Principal, input: RequestLeaveInput, meta: RequestMeta) {
    const own = await this.access.requireOwn(actor);
    if (own.status === 'OFFBOARDED') {
      throw rule('EMPLOYMENT_ENDED', 'Your employment has ended.');
    }
    await this.assertLeaveType(own.organizationId, input.type);
    const startsOn = toDate(input.startsOn);
    const endsOn = toDate(input.endsOn);
    return this.prisma.$transaction(async (tx) => {
      const clash = await tx.leaveRequest.count({
        where: {
          employeeId: own.id,
          status: { in: ['PENDING', 'APPROVED'] },
          startsOn: { lte: endsOn },
          endsOn: { gte: startsOn },
        },
      });
      if (clash) throw rule('LEAVE_OVERLAP', 'You already have leave covering some of those days.');
      const row = await tx.leaveRequest.create({
        data: { ...input, startsOn, endsOn, reason: input.reason ?? null, employeeId: own.id },
      });
      await this.access.record(actor, 'leave.requested', 'leave_request', row.id, own, meta, tx);
      return { id: row.id };
    });
  }

  /** The person adds evidence, such as a medical note, to their own waiting request. */
  async attachLeaveDocument(
    actor: Principal,
    id: string,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
  ) {
    const row = await this.ownLeave(actor, id);
    if (row.status !== 'PENDING') {
      throw rule('LEAVE_DECIDED', 'Documents can be added only while the request is waiting.');
    }
    const input = { category: 'OTHER' as const, title: 'Leave supporting document' };
    await this.records.store(actor, row.employee, input, file, meta, async (tx, documentId) => {
      const updated = await tx.leaveRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { documentId },
      });
      if (!updated.count) throw rule('LEAVE_DECIDED', 'This request is already decided.');
    });
    return { id };
  }

  async decideLeave(actor: Principal, id: string, input: DecideLeaveInput, meta: RequestMeta) {
    const row = await this.findLeave(actor, id);
    this.access.assertNotSelf(actor, row.employee);
    if (row.status !== 'PENDING') throw rule('LEAVE_DECIDED', 'This request is already decided.');
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.leave.${row.employeeId}`}))`;
      // An entitlement cannot be exceeded. Unpaid leave has none unless one was set.
      if (input.decision === 'APPROVED') {
        const balances = await this.balancesOf(row.employeeId, row.startsOn.getUTCFullYear(), tx);
        const balance = balances.find((item) => item.type === row.type);
        if (balance && balance.remaining !== null && Number(row.days) > balance.remaining) {
          throw rule(
            'LEAVE_BALANCE',
            `Only ${balance.remaining} days of this leave remain for the year.`,
          );
        }
      }
      await this.moveLeave(tx, id, input.version, 'PENDING', {
        status: input.decision,
        decisionNote: input.note ?? null,
        decidedAt: new Date(),
        decidedById: actor.userId,
      });
      await this.access.record(
        actor,
        `leave.${input.decision.toLowerCase()}`,
        'leave_request',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  /** The person may withdraw a waiting request or leave not yet begun; approvers may cancel. */
  async cancelLeave(
    actor: Principal,
    id: string,
    { version }: CancelLeaveInput,
    meta: RequestMeta,
    asApprover: boolean,
  ) {
    const row = asApprover ? await this.findLeave(actor, id) : await this.ownLeave(actor, id);
    if (row.status !== 'PENDING' && row.status !== 'APPROVED') {
      throw rule('LEAVE_DECIDED', 'This request can no longer be cancelled.');
    }
    if (
      !asApprover &&
      row.status === 'APPROVED' &&
      fromDate(row.startsOn) <= new Date().toISOString().slice(0, 10)
    ) {
      throw rule('LEAVE_STARTED', 'Leave that has begun can be changed only by HR.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.moveLeave(tx, id, version, row.status as 'PENDING' | 'APPROVED', {
        status: 'CANCELLED',
      });
      await this.access.record(
        actor,
        'leave.cancelled',
        'leave_request',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  private async findLeave(actor: Principal, id: string) {
    const row = await this.prisma.leaveRequest.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Leave request not found.');
    return row;
  }

  private async ownLeave(actor: Principal, id: string) {
    const own = await this.access.requireOwn(actor);
    const row = await this.prisma.leaveRequest.findFirst({
      where: { id, employeeId: own.id },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Leave request not found.');
    return row;
  }

  private async moveLeave(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: 'PENDING' | 'APPROVED',
    data: Prisma.LeaveRequestUncheckedUpdateManyInput,
  ) {
    const updated = await tx.leaveRequest.updateMany({
      where: { id, version, status: from },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  async balances(actor: Principal, employeeId: string) {
    await this.access.employee(actor, employeeId);
    return this.balancesOf(employeeId, new Date().getUTCFullYear());
  }

  async setBalance(
    actor: Principal,
    employeeId: string,
    input: LeaveBalanceInput,
    meta: RequestMeta,
  ) {
    const owner = await this.access.employee(actor, employeeId);
    this.access.assertNotSelf(actor, owner);
    const { year, type, entitledDays } = input;
    await this.assertLeaveType(owner.organizationId, type);
    await this.prisma.$transaction(async (tx) => {
      await tx.leaveBalance.upsert({
        where: { employeeId_year_type: { employeeId, year, type } },
        create: { employeeId, year, type, entitledDays, setById: actor.userId },
        update: { entitledDays, setById: actor.userId },
      });
      await this.access.record(actor, 'leave.balance_set', 'employee', employeeId, owner, meta, tx);
    });
    return this.balancesOf(employeeId, year);
  }

  private async assertLeaveType(organizationId: string, code: string) {
    const types = await leaveTypesOf(this.prisma, organizationId);
    if (!types.some((type) => type.code === code && type.active)) {
      throw invalid('type', 'Choose a type of leave.');
    }
  }

  /**
   * A person's own figure for the year, otherwise the organization's default for the kind where it
   * applies to their employment category. CareNest assumes no statutory figures.
   */
  private async balancesOf(
    employeeId: string,
    year: number,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<LeaveBalanceEntry[]> {
    const person = await db.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: { organizationId: true, category: true },
    });
    const entitled = await db.leaveBalance.findMany({ where: { employeeId, year } });
    const requests = await db.leaveRequest.findMany({
      where: {
        employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        startsOn: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) },
      },
    });
    const types = await leaveTypesOf(db, person.organizationId);
    return types
      .map((type) => {
        const set = entitled.find((item) => item.type === type.code);
        const applies =
          type.active && (!type.categories.length || type.categories.includes(person.category));
        const days = set ? Number(set.entitledDays) : applies ? type.defaultDays : null;
        const total = (status: 'PENDING' | 'APPROVED') =>
          requests
            .filter((item) => item.type === type.code && item.status === status)
            .reduce((sum, item) => sum + Number(item.days), 0);
        const approved = total('APPROVED');
        return {
          type: type.code,
          year,
          entitled: days,
          approved,
          pending: total('PENDING'),
          remaining: days === null ? null : days - approved,
        };
      })
      .filter((item) => item.entitled !== null || item.approved || item.pending);
  }
}
