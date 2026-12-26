/**
 * What currently meets each rule. Alerts carry dates and references, not clinical content: the
 * detail is read where it is recorded, under that record's own permissions.
 */
import type { AlertKindName } from '@carenest/validation';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { nowIn } from '../care/schedule.js';
import { courseOf, prescriptionInclude } from '../medication/common.js';
import { dosesOn, doseState, minutesOf } from '../medication/safety.js';
import { fromDate, toDate } from '../residents/records.js';

export interface Match {
  facilityId: string;
  branchId?: string | null;
  residentId?: string | null;
  sourceId: string;
  detail: string;
  path: string;
}

export interface ScanContext {
  prisma: PrismaService;
  organizationId: string;
  /** Facility ID to time zone. */
  zones: Map<string, string>;
  now: Date;
  threshold: number;
}

/** Kinds that record something that happened: acknowledging closes them for good. */
export const ONCE: ReadonlySet<AlertKindName> = new Set(['VITAL_ABNORMAL', 'DAILY_CHECK_MISSED']);

const RECENT_DAYS = 7;
const TAKE = 500;
const minutesAgo = (context: ScanContext, minutes: number) =>
  new Date(context.now.getTime() - minutes * 60_000);
const facilitiesOf = (context: ScanContext) => ({ in: [...context.zones.keys()] });
const today = (context: ScanContext, facilityId: string) =>
  nowIn(context.zones.get(facilityId)!, context.now).date;
const dayDifference = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const who = { select: { facilityId: true, branchId: true } } as const;

type Finder = (context: ScanContext) => Promise<Match[]>;

export const FINDERS: Record<AlertKindName, Finder> = {
  async CARE_TASK_OVERDUE(context) {
    const rows = await context.prisma.careTask.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: { in: ['OPEN', 'IN_PROGRESS'] },
        dueOn: { lte: toDate(addDays(context.now.toISOString().slice(0, 10), 1)) },
      },
      orderBy: { dueOn: 'asc' },
      take: TAKE,
    });
    return rows.flatMap((row) => {
      const now = nowIn(context.zones.get(row.facilityId)!, context.now);
      const due = row.dueTime ? minutesOf(row.dueTime) : 24 * 60;
      const late = dayDifference(fromDate(row.dueOn), now.date) * 1440 + now.minutes - due;
      if (late <= context.threshold) return [];
      return [
        {
          facilityId: row.facilityId,
          branchId: row.branchId,
          residentId: row.residentId,
          sourceId: row.id,
          detail: `Care task due ${fromDate(row.dueOn)}${row.dueTime ? ` at ${row.dueTime}` : ''}`,
          path: `tasks/${row.id}`,
        },
      ];
    });
  },

  async DAILY_CHECK_MISSED(context) {
    const since = addDays(context.now.toISOString().slice(0, 10), -RECENT_DAYS);
    const rows = await context.prisma.dailyResidentReport.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: { not: 'DRAFT' },
        missedCount: { gt: 0 },
        reportDate: { gte: toDate(since) },
      },
      take: TAKE,
    });
    return rows.map((row) => ({
      facilityId: row.facilityId,
      branchId: row.branchId,
      residentId: row.residentId,
      sourceId: row.id,
      detail: `${row.missedCount} daily checks missed on ${fromDate(row.reportDate)}`,
      path: `daily-reports/${row.id}`,
    }));
  },

  /** Today's and yesterday's doses that have no record. */
  async MEDICATION_OVERDUE(context) {
    const rows = await context.prisma.prescription.findMany({
      where: {
        status: 'ACTIVE',
        asNeeded: false,
        resident: {
          organizationId: context.organizationId,
          facilityId: facilitiesOf(context),
          status: 'ACTIVE',
        },
      },
      include: prescriptionInclude,
    });
    const people = await context.prisma.resident.findMany({
      where: { id: { in: rows.map((row) => row.residentId) } },
      select: { id: true, facilityId: true, branchId: true },
    });
    const place = new Map(people.map((person) => [person.id, person]));
    const recorded = await context.prisma.medicationAdministration.findMany({
      where: {
        residentId: { in: people.map((person) => person.id) },
        scheduledDate: { gte: toDate(addDays(context.now.toISOString().slice(0, 10), -2)) },
        correctedBy: null,
      },
      select: {
        scheduledDate: true,
        scheduledTime: true,
        prescription: { select: { residentId: true, medicationId: true } },
      },
    });
    const done = new Set(
      recorded.map(
        (r) =>
          `${r.prescription.residentId} ${r.prescription.medicationId} ${fromDate(r.scheduledDate!)} ${r.scheduledTime}`,
      ),
    );
    return rows.flatMap((row) => {
      const resident = place.get(row.residentId)!;
      const now = nowIn(row.resident.facility.timezone, context.now);
      return [addDays(now.date, -1), now.date].flatMap((date) =>
        dosesOn(courseOf(row), date).flatMap((time) => {
          const late = dayDifference(date, now.date) * 1440 + now.minutes - minutesOf(time);
          if (doseState({ date, time }, now) !== 'OVERDUE' || late <= context.threshold) return [];
          if (done.has(`${row.residentId} ${row.medicationId} ${date} ${time}`)) return [];
          return [
            {
              facilityId: resident.facilityId,
              branchId: resident.branchId,
              residentId: row.residentId,
              sourceId: `${row.id} ${date} ${time}`,
              detail: `Dose due ${date} at ${time} is not recorded`,
              path: 'medication-schedule',
            },
          ];
        }),
      );
    });
  },

  async VITAL_ABNORMAL(context) {
    const rows = await context.prisma.vitalSet.findMany({
      where: {
        flagged: true,
        correctedBy: null,
        recordedAt: { gte: minutesAgo(context, RECENT_DAYS * 1440) },
        resident: {
          organizationId: context.organizationId,
          facilityId: facilitiesOf(context),
        },
      },
      include: { resident: who },
      take: TAKE,
    });
    return rows.map((row) => ({
      ...row.resident,
      residentId: row.residentId,
      sourceId: row.id,
      detail: `Vital signs outside approved limits on ${row.takenAt.toISOString().slice(0, 10)}`,
      path: 'vitals',
    }));
  },

  async CLINICAL_ESCALATION(context) {
    const rows = await context.prisma.clinicalEscalation.findMany({
      where: {
        status: 'OPEN',
        raisedAt: { lte: minutesAgo(context, context.threshold) },
        resident: {
          organizationId: context.organizationId,
          facilityId: facilitiesOf(context),
        },
      },
      include: { resident: who },
      take: TAKE,
    });
    return rows.map((row) => ({
      ...row.resident,
      residentId: row.residentId,
      sourceId: row.id,
      detail: 'A clinical escalation has not been acknowledged',
      path: 'escalations',
    }));
  },

  async INCIDENT(context) {
    const rows = await context.prisma.incident.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: 'REPORTED',
        reportedAt: { lte: minutesAgo(context, context.threshold) },
      },
      take: TAKE,
    });
    return rows.map((row) => ({
      facilityId: row.facilityId,
      branchId: row.branchId,
      residentId: row.residentId,
      sourceId: row.id,
      detail: 'A reported incident is awaiting review',
      path: `incidents/${row.id}`,
    }));
  },

  async EMERGENCY(context) {
    const rows = await context.prisma.emergencyAlert.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: 'ACTIVE',
        acknowledgedAt: null,
        raisedAt: { lte: minutesAgo(context, context.threshold) },
      },
      take: TAKE,
    });
    return rows.map((row) => ({
      facilityId: row.facilityId,
      branchId: row.branchId,
      residentId: row.residentId,
      sourceId: row.id,
      detail: 'An internal emergency alert has not been acknowledged',
      path: `emergencies/${row.id}`,
    }));
  },

  async APPOINTMENT_UPCOMING(context) {
    const rows = await context.prisma.appointment.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: 'SCHEDULED',
        startsAt: { gt: context.now, lte: minutesAgo(context, -context.threshold) },
      },
      take: TAKE,
    });
    return rows.map((row) => ({
      facilityId: row.facilityId,
      branchId: row.branchId,
      residentId: row.residentId,
      sourceId: row.id,
      detail: `Appointment on ${row.startsAt.toISOString().slice(0, 10)}`,
      path: `appointments/${row.id}`,
    }));
  },

  async CERTIFICATION_EXPIRY(context) {
    const rows = await context.prisma.staffCredential.findMany({
      where: {
        status: 'COMPLETED',
        expiresOn: {
          lte: toDate(addDays(context.now.toISOString().slice(0, 10), context.threshold)),
        },
        employee: {
          organizationId: context.organizationId,
          facilityId: facilitiesOf(context),
          endedOn: null,
        },
      },
      include: { employee: who },
      orderBy: { expiresOn: 'asc' },
      take: TAKE,
    });
    return rows.map((row) => ({
      ...row.employee,
      sourceId: row.id,
      detail: `A staff certification expires ${fromDate(row.expiresOn!)}`,
      path: `staff/${row.employeeId}`,
    }));
  },

  async LOW_STOCK(context) {
    const levels = await context.prisma.reorderLevel.findMany({
      where: {
        facilityId: facilitiesOf(context),
        item: { organizationId: context.organizationId, active: true },
      },
      include: { item: { select: { name: true } } },
    });
    const lots = await context.prisma.stockLot.findMany({
      where: {
        itemId: { in: levels.map((level) => level.itemId) },
        location: { facilityId: facilitiesOf(context) },
      },
      select: { itemId: true, quantity: true, location: { select: { facilityId: true } } },
    });
    return levels.flatMap((level) => {
      const held = lots
        .filter((l) => l.itemId === level.itemId && l.location.facilityId === level.facilityId)
        .reduce((total, lot) => total + Number(lot.quantity), 0);
      if (held > Number(level.level)) return [];
      return [
        {
          facilityId: level.facilityId,
          sourceId: `${level.itemId} ${level.facilityId}`,
          detail: `Low stock: ${level.item.name}`.slice(0, 200),
          path: 'inventory-stock',
        },
      ];
    });
  },

  async MEDICATION_EXPIRY(context) {
    const rows = await context.prisma.medicationBatch.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        quantity: { gt: 0 },
        expiresOn: {
          lte: toDate(addDays(context.now.toISOString().slice(0, 10), context.threshold)),
        },
      },
      include: { medication: { select: { name: true } } },
      orderBy: { expiresOn: 'asc' },
      take: TAKE,
    });
    return rows.map((row) => ({
      facilityId: row.facilityId,
      sourceId: row.id,
      detail: `${row.medication.name} batch ${row.batchNumber} expires ${fromDate(row.expiresOn)}`,
      path: 'medication-stock',
    }));
  },

  async MAINTENANCE_DUE(context) {
    const latest = toDate(addDays(context.now.toISOString().slice(0, 10), context.threshold + 1));
    const orders = await context.prisma.workOrder.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: { in: ['OPEN', 'IN_PROGRESS', 'ON_HOLD'] },
        dueOn: { lte: latest },
      },
      take: TAKE,
    });
    const routines = await context.prisma.maintenanceSchedule.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        active: true,
        nextDueOn: { lte: latest },
      },
      take: TAKE,
    });
    const due = (facilityId: string, date: Date) =>
      fromDate(date) <= addDays(today(context, facilityId), context.threshold);
    return [
      ...orders
        .filter((row) => due(row.facilityId, row.dueOn))
        .map((row) => ({
          facilityId: row.facilityId,
          sourceId: row.id,
          detail: `Work order due ${fromDate(row.dueOn)}`,
          path: `work-orders/${row.id}`,
        })),
      ...routines
        .filter((row) => due(row.facilityId, row.nextDueOn))
        .map((row) => ({
          facilityId: row.facilityId,
          sourceId: `${row.id} ${fromDate(row.nextDueOn)}`,
          detail: `${row.title} due ${fromDate(row.nextDueOn)}`.slice(0, 200),
          path: 'maintenance-planning',
        })),
    ];
  },

  async INVOICE_OVERDUE(context) {
    const rows = await context.prisma.invoice.findMany({
      where: {
        organizationId: context.organizationId,
        facilityId: facilitiesOf(context),
        status: 'ISSUED',
        balance: { gt: 0 },
        dueOn: { lt: toDate(addDays(context.now.toISOString().slice(0, 10), 1)) },
      },
      include: { resident: { select: { branchId: true } } },
      orderBy: { dueOn: 'asc' },
      take: TAKE,
    });
    return rows.flatMap((row) =>
      dayDifference(fromDate(row.dueOn!), today(context, row.facilityId)) > context.threshold
        ? [
            {
              facilityId: row.facilityId,
              branchId: row.resident.branchId,
              residentId: row.residentId,
              sourceId: row.id,
              detail: `Invoice ${row.number} was due ${fromDate(row.dueOn!)}`,
              path: `invoices/${row.id}`,
            },
          ]
        : [],
    );
  },
};
