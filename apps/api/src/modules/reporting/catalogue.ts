/**
 * Every report the system can produce. Each is a fixed query returning counts and totals: no
 * report lists individuals, and nothing a caller sends becomes part of a query beyond the dates
 * and a facility inside their own scope.
 */
import type { Permission } from '@carenest/permissions';
import type { ReportColumn } from '@carenest/types';
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

export interface ReportContext {
  db: Prisma.TransactionClient;
  from: string;
  to: string;
  /** The caller's organization, narrowed to a facility and branch where their role is. */
  place: { organizationId: string; facilityId?: string; branchId?: string };
}

export interface ReportData {
  columns: ReportColumn[];
  rows: Record<string, string | number>[];
  note?: string;
}

export interface Report {
  key: string;
  title: string;
  group: string;
  description: string;
  /** Needed in addition to `reports.read`. */
  needs: Permission;
  /** The narrowest assignment the figures can be limited to. */
  level: 'platform' | 'organization' | 'facility' | 'branch';
  run(context: ReportContext): Promise<ReportData>;
}

const column = (key: string, label: string, numeric = false): ReportColumn => ({
  key,
  label,
  numeric,
});
const count = (key: string, label: string) => column(key, label, true);

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const amount = (value: number) => Math.round(value * 100) / 100;

/** Calendar dates, both inclusive. */
const days = (c: ReportContext) => ({ gte: toDate(c.from), lte: toDate(c.to) });
/** Instants within the dates, in UTC. */
const instants = (c: ReportContext) => ({
  gte: new Date(`${c.from}T00:00:00.000Z`),
  lte: new Date(`${c.to}T23:59:59.999Z`),
});

/** Facility only, for records that are not divided into branches. */
const site = ({ place }: ReportContext) => ({
  organizationId: place.organizationId,
  facilityId: place.facilityId,
});

/** Adds up `value` for each distinct combination of the key columns. */
export function tally<T>(
  items: T[],
  keys: (item: T) => Record<string, string>,
  values: (item: T) => Record<string, number>,
): Record<string, string | number>[] {
  const groups = new Map<string, Record<string, string | number>>();
  for (const item of items) {
    const key = keys(item);
    const id = JSON.stringify(key);
    const row = groups.get(id) ?? { ...key };
    for (const [name, value] of Object.entries(values(item))) {
      row[name] = amount(((row[name] as number | undefined) ?? 0) + value);
    }
    groups.set(id, row);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Object.keys(a)
        .map((name) => String(a[name]).localeCompare(String(b[name]), 'en', { numeric: true }))
        .find((order) => order !== 0) ?? 0,
  );
}

/** Ten-year bands; no one is identified by an exact age. */
export function ageBand(born: Date, on: Date): string {
  const age = Math.floor((on.getTime() - born.getTime()) / (365.25 * 86_400_000));
  if (age < 60) return 'Under 60';
  if (age >= 100) return '100 and over';
  const low = Math.floor(age / 10) * 10;
  return `${low}-${low + 9}`;
}

async function facilityNames(c: ReportContext) {
  const rows = await c.db.facility.findMany({
    where: { organizationId: c.place.organizationId, id: c.place.facilityId },
    select: { id: true, name: true },
  });
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return (id: string) => names.get(id) ?? '';
}

export const REPORTS: readonly Report[] = [
  {
    key: 'platform.organizations',
    title: 'Organizations',
    group: 'Platform',
    description: 'Each organization with its facilities and accounts, as of now.',
    needs: 'platform.monitor',
    level: 'platform',
    async run({ db }) {
      const rows = await db.organization.findMany({
        select: {
          name: true,
          status: true,
          _count: { select: { facilities: true, userRoles: true } },
        },
        orderBy: { name: 'asc' },
      });
      return {
        columns: [
          column('organization', 'Organization'),
          column('status', 'Status'),
          count('facilities', 'Facilities'),
          count('assignments', 'Role assignments'),
        ],
        rows: rows.map((row) => ({
          organization: row.name,
          status: words(row.status),
          facilities: row._count.facilities,
          assignments: row._count.userRoles,
        })),
      };
    },
  },
  {
    key: 'platform.accounts',
    title: 'Accounts by role',
    group: 'Platform',
    description: 'Role assignments across the platform, as of now.',
    needs: 'platform.monitor',
    level: 'platform',
    async run({ db }) {
      const rows = await db.userRole.findMany({
        select: { roleKey: true, user: { select: { status: true } } },
      });
      return {
        columns: [
          column('role', 'Role'),
          count('active', 'Active'),
          count('suspended', 'Suspended'),
        ],
        rows: tally(
          rows,
          (row) => ({ role: words(row.roleKey) }),
          (row) => ({
            active: row.user.status === 'ACTIVE' ? 1 : 0,
            suspended: row.user.status === 'ACTIVE' ? 0 : 1,
          }),
        ),
      };
    },
  },
  {
    key: 'platform.security',
    title: 'Security activity',
    group: 'Platform',
    description: 'Refused and critical events recorded each day.',
    needs: 'platform.monitor',
    level: 'platform',
    async run(c) {
      const rows = await c.db.auditLog.findMany({
        where: {
          occurredAt: instants(c),
          OR: [{ outcome: { not: 'SUCCESS' } }, { severity: 'CRITICAL' }],
        },
        select: { occurredAt: true, outcome: true, severity: true },
      });
      return {
        columns: [
          column('date', 'Date (UTC)'),
          count('denied', 'Denied'),
          count('failed', 'Failed'),
          count('critical', 'Critical'),
        ],
        rows: tally(
          rows,
          (row) => ({ date: row.occurredAt.toISOString().slice(0, 10) }),
          (row) => ({
            denied: row.outcome === 'DENIED' ? 1 : 0,
            failed: row.outcome === 'FAILURE' ? 1 : 0,
            critical: row.severity === 'CRITICAL' ? 1 : 0,
          }),
        ),
        note: 'Days with no such events are not listed.',
      };
    },
  },
  {
    key: 'platform.subscriptions',
    title: 'Subscriptions',
    group: 'Platform',
    description: 'Current subscriptions by plan, as of now.',
    needs: 'platform.monitor',
    level: 'platform',
    async run({ db }) {
      const rows = await db.organizationSubscription.findMany({
        where: { supersededAt: null },
        select: { status: true, plan: { select: { name: true } } },
      });
      return {
        columns: [
          column('plan', 'Plan'),
          column('status', 'Status'),
          count('organizations', 'Organizations'),
        ],
        rows: tally(
          rows,
          (row) => ({ plan: row.plan.name, status: words(row.status) }),
          () => ({ organizations: 1 }),
        ),
      };
    },
  },
  {
    key: 'resident.census',
    title: 'Resident census',
    group: 'Resident',
    description: 'Residents by facility and status, as of now.',
    needs: 'residents.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.resident.findMany({
        where: { ...c.place, status: { not: 'ARCHIVED' } },
        select: { facilityId: true, status: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('status', 'Status'),
          count('residents', 'Residents'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.facilityId), status: words(row.status) }),
          () => ({ residents: 1 }),
        ),
      };
    },
  },
  {
    key: 'resident.admissions',
    title: 'Admission applications',
    group: 'Resident',
    description: 'Applications started in the period, by where they stand now.',
    needs: 'admissions.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.admissionApplication.findMany({
        where: { ...c.place, createdAt: instants(c) },
        select: { facilityId: true, status: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('status', 'Status'),
          count('applications', 'Applications'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.facilityId), status: words(row.status) }),
          () => ({ applications: 1 }),
        ),
      };
    },
  },
  {
    key: 'resident.occupancy',
    title: 'Bed occupancy',
    group: 'Resident',
    description: 'Beds and current residents by facility, as of now.',
    needs: 'rooms.read',
    level: 'facility',
    async run(c) {
      const facility = await facilityNames(c);
      const beds = await c.db.bed.findMany({
        where: { archivedAt: null, room: { floor: { building: site(c) } } },
        select: {
          condition: true,
          room: { select: { floor: { select: { building: { select: { facilityId: true } } } } } },
          allocations: { where: { endsOn: null }, select: { id: true } },
        },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          count('beds', 'Beds'),
          count('occupied', 'Occupied'),
          count('available', 'Free and usable'),
        ],
        rows: tally(
          beds,
          (bed) => ({ facility: facility(bed.room.floor.building.facilityId) }),
          (bed) => ({
            beds: 1,
            occupied: bed.allocations.length ? 1 : 0,
            available: !bed.allocations.length && bed.condition === 'IN_SERVICE' ? 1 : 0,
          }),
        ),
      };
    },
  },
  {
    key: 'care.records',
    title: 'Daily care delivered',
    group: 'Clinical and care',
    description: 'Care records in the period, by kind of care and outcome.',
    needs: 'daily_care.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.careRecord.findMany({
        // A corrected record is counted once, as its correction.
        where: { resident: c.place, careDate: days(c), correctedBy: null },
        select: { category: true, outcome: true },
      });
      return {
        columns: [
          column('category', 'Care'),
          column('outcome', 'Outcome'),
          count('records', 'Records'),
        ],
        rows: tally(
          rows,
          (row) => ({ category: words(row.category), outcome: words(row.outcome) }),
          () => ({ records: 1 }),
        ),
      };
    },
  },
  {
    key: 'care.incidents',
    title: 'Incidents',
    group: 'Clinical and care',
    description: 'Incidents that occurred in the period, by kind, severity and state.',
    needs: 'incidents.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.incident.findMany({
        where: { ...c.place, occurredAt: instants(c) },
        select: { category: true, severity: true, status: true },
      });
      return {
        columns: [
          column('category', 'Kind'),
          column('severity', 'Severity'),
          column('status', 'State'),
          count('incidents', 'Incidents'),
        ],
        rows: tally(
          rows,
          (row) => ({
            category: words(row.category),
            severity: words(row.severity),
            status: words(row.status),
          }),
          () => ({ incidents: 1 }),
        ),
      };
    },
  },
  {
    key: 'care.medication',
    title: 'Medication rounds',
    group: 'Clinical and care',
    description: 'Administration outcomes for doses scheduled in the period.',
    needs: 'medications.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.medicationAdministration.findMany({
        where: { resident: c.place, scheduledDate: days(c), correctedBy: null },
        select: { outcome: true },
      });
      return {
        columns: [column('outcome', 'Outcome'), count('doses', 'Doses')],
        rows: tally(
          rows,
          (row) => ({ outcome: words(row.outcome) }),
          () => ({ doses: 1 }),
        ),
        note: 'Doses with no record yet are not counted.',
      };
    },
  },
  {
    key: 'care.tasks',
    title: 'Tasks',
    group: 'Clinical and care',
    description: 'Tasks due in the period, by priority and state.',
    needs: 'tasks.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.careTask.findMany({
        where: { ...c.place, dueOn: days(c) },
        select: { priority: true, status: true },
      });
      return {
        columns: [
          column('priority', 'Priority'),
          column('status', 'State'),
          count('tasks', 'Tasks'),
        ],
        rows: tally(
          rows,
          (row) => ({ priority: words(row.priority), status: words(row.status) }),
          () => ({ tasks: 1 }),
        ),
      };
    },
  },
  {
    key: 'workforce.headcount',
    title: 'Headcount',
    group: 'Workforce',
    description: 'Employees by facility, employment type and status, as of now.',
    needs: 'staff.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.employee.findMany({
        where: c.place,
        select: { facilityId: true, category: true, status: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('category', 'Employment'),
          column('status', 'Status'),
          count('people', 'People'),
        ],
        rows: tally(
          rows,
          (row) => ({
            facility: facility(row.facilityId),
            category: words(row.category),
            status: words(row.status),
          }),
          () => ({ people: 1 }),
        ),
      };
    },
  },
  {
    key: 'workforce.shifts',
    title: 'Shift cover',
    group: 'Workforce',
    description: 'Published and draft shifts in the period, and how many have someone.',
    needs: 'shifts.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.shift.findMany({
        where: { ...c.place, shiftDate: days(c), status: { not: 'CANCELLED' } },
        select: { facilityId: true, userId: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          count('shifts', 'Shifts'),
          count('filled', 'Filled'),
          count('open', 'Unfilled'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.facilityId) }),
          (row) => ({ shifts: 1, filled: row.userId ? 1 : 0, open: row.userId ? 0 : 1 }),
        ),
      };
    },
  },
  {
    key: 'workforce.leave',
    title: 'Leave',
    group: 'Workforce',
    description: 'Leave starting in the period, by type and decision.',
    needs: 'staff.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.leaveRequest.findMany({
        where: { employee: c.place, startsOn: days(c) },
        select: { type: true, status: true, days: true },
      });
      return {
        columns: [
          column('type', 'Type'),
          column('status', 'Decision'),
          count('requests', 'Requests'),
          count('days', 'Days'),
        ],
        rows: tally(
          rows,
          (row) => ({ type: words(row.type), status: words(row.status) }),
          (row) => ({ requests: 1, days: Number(row.days) }),
        ),
      };
    },
  },
  {
    key: 'workforce.payroll',
    title: 'Payroll totals',
    group: 'Workforce',
    description: 'Totals of payroll runs whose period ends in the dates chosen.',
    needs: 'payroll.read',
    level: 'organization',
    async run(c) {
      const runs = await c.db.payrollRun.findMany({
        where: {
          organizationId: c.place.organizationId,
          periodTo: days(c),
          status: { not: 'CANCELLED' },
        },
        orderBy: { periodTo: 'asc' },
      });
      const totals = await c.db.payrollLine.groupBy({
        by: ['runId'],
        where: { runId: { in: runs.map((run) => run.id) } },
        _count: { _all: true },
        _sum: { gross: true, deductions: true, net: true, employerContributions: true },
      });
      return {
        columns: [
          column('run', 'Payroll run'),
          column('status', 'State'),
          column('currency', 'Currency'),
          count('people', 'People'),
          count('gross', 'Gross'),
          count('deductions', 'Deductions'),
          count('net', 'Net'),
          count('employer', 'Employer contributions'),
        ],
        rows: runs.map((run) => {
          const sum = totals.find((row) => row.runId === run.id);
          return {
            run: run.label,
            status: words(run.status),
            currency: run.currency,
            people: sum?._count._all ?? 0,
            gross: Number(sum?._sum.gross ?? 0),
            deductions: Number(sum?._sum.deductions ?? 0),
            net: Number(sum?._sum.net ?? 0),
            employer: Number(sum?._sum.employerContributions ?? 0),
          };
        }),
      };
    },
  },
  {
    key: 'operations.visits',
    title: 'Visits',
    group: 'Operations',
    description: 'Visits dated in the period, by facility and state.',
    needs: 'visitors.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.visit.findMany({
        where: {
          ...site(c),
          visitDate: days(c),
          ...(c.place.branchId ? { resident: { branchId: c.place.branchId } } : {}),
        },
        select: { facilityId: true, status: true, partySize: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('status', 'State'),
          count('visits', 'Visits'),
          count('people', 'People'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.facilityId), status: words(row.status) }),
          (row) => ({ visits: 1, people: row.partySize }),
        ),
      };
    },
  },
  {
    key: 'operations.activities',
    title: 'Activity participation',
    group: 'Operations',
    description: 'Activities held in the period and who took part, by kind.',
    needs: 'activities.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.activity.findMany({
        where: { ...c.place, activityDate: days(c), status: { not: 'CANCELLED' } },
        select: { category: true, participants: { select: { status: true } } },
      });
      return {
        columns: [
          column('category', 'Kind'),
          count('activities', 'Activities'),
          count('places', 'Places taken'),
          count('attended', 'Attended'),
        ],
        rows: tally(
          rows,
          (row) => ({ category: words(row.category) }),
          (row) => ({
            activities: 1,
            places: row.participants.length,
            attended: row.participants.filter((p) => p.status === 'ATTENDED').length,
          }),
        ),
      };
    },
  },
  {
    key: 'operations.transport',
    title: 'Transport',
    group: 'Operations',
    description: 'Trips dated in the period, by state.',
    needs: 'transportation.read',
    level: 'facility',
    async run(c) {
      const rows = await c.db.trip.findMany({
        where: { ...site(c), tripDate: days(c) },
        select: { status: true, passengers: true, wheelchairRequired: true },
      });
      return {
        columns: [
          column('status', 'State'),
          count('trips', 'Trips'),
          count('passengers', 'Passengers'),
          count('wheelchair', 'Needing a wheelchair space'),
        ],
        rows: tally(
          rows,
          (row) => ({ status: words(row.status) }),
          (row) => ({
            trips: 1,
            passengers: row.passengers,
            wheelchair: row.wheelchairRequired ? 1 : 0,
          }),
        ),
      };
    },
  },
  {
    key: 'operations.maintenance',
    title: 'Maintenance work',
    group: 'Operations',
    description: 'Work orders raised in the period, by priority and state.',
    needs: 'maintenance.read',
    level: 'facility',
    async run(c) {
      const rows = await c.db.workOrder.findMany({
        where: { ...site(c), createdAt: instants(c) },
        select: { priority: true, status: true },
      });
      return {
        columns: [
          column('priority', 'Priority'),
          column('status', 'State'),
          count('orders', 'Work orders'),
        ],
        rows: tally(
          rows,
          (row) => ({ priority: words(row.priority), status: words(row.status) }),
          () => ({ orders: 1 }),
        ),
      };
    },
  },
  {
    key: 'operations.stock',
    title: 'Stock movements',
    group: 'Operations',
    description: 'Value of stock moved in the period, by category and kind of movement.',
    needs: 'inventory.read',
    level: 'facility',
    async run(c) {
      const rows = await c.db.inventoryMovement.findMany({
        where: { createdAt: instants(c), lot: { location: site(c) } },
        select: {
          kind: true,
          quantity: true,
          unitCost: true,
          lot: { select: { item: { select: { category: true } } } },
        },
      });
      return {
        columns: [
          column('category', 'Category'),
          column('kind', 'Movement'),
          count('movements', 'Movements'),
          count('value', 'Value at cost'),
        ],
        rows: tally(
          rows,
          (row) => ({ category: row.lot.item.category, kind: words(row.kind) }),
          (row) => ({
            movements: 1,
            value: Math.abs(Number(row.quantity)) * Number(row.unitCost),
          }),
        ),
        note: 'Values are at purchase cost in the currency each lot was bought in.',
      };
    },
  },
  {
    key: 'finance.invoices',
    title: 'Invoicing',
    group: 'Financial',
    description: 'Invoices issued in the period and what is still owed on them.',
    needs: 'billing.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.invoice.findMany({
        where: {
          ...site(c),
          status: 'ISSUED',
          issuedOn: days(c),
          ...(c.place.branchId ? { resident: { branchId: c.place.branchId } } : {}),
        },
        select: { issuedOn: true, currency: true, total: true, balance: true },
      });
      return {
        columns: [
          column('month', 'Month'),
          column('currency', 'Currency'),
          count('invoices', 'Invoices'),
          count('invoiced', 'Invoiced'),
          count('outstanding', 'Outstanding now'),
        ],
        rows: tally(
          rows,
          (row) => ({
            month: row.issuedOn!.toISOString().slice(0, 7),
            currency: row.currency,
          }),
          (row) => ({
            invoices: 1,
            invoiced: Number(row.total),
            outstanding: Number(row.balance),
          }),
        ),
      };
    },
  },
  {
    key: 'finance.receipts',
    title: 'Money received',
    group: 'Financial',
    description: 'Payments received in the period, by month and method.',
    needs: 'billing.read',
    level: 'branch',
    async run(c) {
      const rows = await c.db.payment.findMany({
        where: {
          ...site(c),
          status: 'RECORDED',
          receivedOn: days(c),
          ...(c.place.branchId ? { resident: { branchId: c.place.branchId } } : {}),
        },
        select: { receivedOn: true, currency: true, method: true, amount: true },
      });
      return {
        columns: [
          column('month', 'Month'),
          column('method', 'Method'),
          column('currency', 'Currency'),
          count('payments', 'Payments'),
          count('amount', 'Amount'),
        ],
        rows: tally(
          rows,
          (row) => ({
            month: row.receivedOn.toISOString().slice(0, 7),
            method: words(row.method),
            currency: row.currency,
          }),
          (row) => ({ payments: 1, amount: Number(row.amount) }),
        ),
        note: 'Reversed payments are left out; refunds are not deducted.',
      };
    },
  },
  {
    key: 'finance.expenses',
    title: 'Expenses',
    group: 'Financial',
    description: 'Expenses dated in the period, by category and decision.',
    needs: 'billing.read',
    level: 'facility',
    async run(c) {
      const rows = await c.db.expense.findMany({
        where: { ...site(c), spentOn: days(c) },
        select: { category: true, status: true, currency: true, amount: true },
      });
      return {
        columns: [
          column('category', 'Category'),
          column('status', 'State'),
          column('currency', 'Currency'),
          count('expenses', 'Expenses'),
          count('amount', 'Amount'),
        ],
        rows: tally(
          rows,
          (row) => ({
            category: words(row.category),
            status: words(row.status),
            currency: row.currency,
          }),
          (row) => ({ expenses: 1, amount: Number(row.amount) }),
        ),
      };
    },
  },
  {
    key: 'resident.demographics',
    title: 'Resident demographics',
    group: 'Resident',
    description: 'Current residents by age band and gender, as of now.',
    needs: 'residents.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.resident.findMany({
        where: { ...c.place, status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
        select: { facilityId: true, gender: true, dateOfBirth: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('age', 'Age'),
          column('gender', 'Gender'),
          count('residents', 'Residents'),
        ],
        rows: tally(
          rows,
          (row) => ({
            facility: facility(row.facilityId),
            age: ageBand(row.dateOfBirth, new Date()),
            gender: words(row.gender),
          }),
          () => ({ residents: 1 }),
        ),
      };
    },
  },
  {
    key: 'resident.rooms',
    title: 'Room and bed availability',
    group: 'Resident',
    description: 'Rooms and their beds by facility and room type, as of now.',
    needs: 'rooms.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rooms = await c.db.room.findMany({
        where: c.place,
        select: {
          facilityId: true,
          inService: true,
          roomType: { select: { name: true } },
          beds: {
            where: { archivedAt: null },
            select: {
              condition: true,
              allocations: { where: { endsOn: null }, select: { id: true } },
            },
          },
        },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('type', 'Room type'),
          count('rooms', 'Rooms'),
          count('beds', 'Beds'),
          count('occupied', 'Occupied'),
          count('available', 'Free and usable'),
        ],
        rows: tally(
          rooms,
          (room) => ({
            facility: facility(room.facilityId),
            type: room.roomType?.name ?? 'No type',
          }),
          (room) => ({
            rooms: 1,
            beds: room.beds.length,
            occupied: room.beds.filter((bed) => bed.allocations.length).length,
            available: room.inService
              ? room.beds.filter((bed) => !bed.allocations.length && bed.condition === 'IN_SERVICE')
                  .length
              : 0,
          }),
        ),
      };
    },
  },
  {
    key: 'care.plans',
    title: 'Care plan progress',
    group: 'Clinical and care',
    description: 'Progress notes recorded against care goals in the period, by rating.',
    needs: 'care_plans.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.careGoalProgress.findMany({
        where: { createdAt: instants(c), goal: { plan: { resident: c.place } } },
        select: {
          rating: true,
          goalId: true,
          goal: { select: { plan: { select: { resident: { select: { facilityId: true } } } } } },
        },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('rating', 'Progress'),
          count('notes', 'Progress notes'),
        ],
        rows: tally(
          rows,
          (row) => ({
            facility: facility(row.goal.plan.resident.facilityId),
            rating: words(row.rating),
          }),
          () => ({ notes: 1 }),
        ),
      };
    },
  },
  {
    key: 'care.daily',
    title: 'Daily care completion',
    group: 'Clinical and care',
    description: 'Daily resident reports for the dates, with missed checks.',
    needs: 'daily_reports.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.dailyResidentReport.findMany({
        where: { ...c.place, reportDate: days(c) },
        select: { facilityId: true, status: true, missedCount: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('status', 'State'),
          count('reports', 'Reports'),
          count('withMissed', 'With missed checks'),
          count('missed', 'Checks missed'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.facilityId), status: words(row.status) }),
          (row) => ({
            reports: 1,
            withMissed: row.missedCount ? 1 : 0,
            missed: row.missedCount ?? 0,
          }),
        ),
        note: 'Missed checks are counted once a report is finalized.',
      };
    },
  },
  {
    key: 'care.observations',
    title: 'Clinical observations',
    group: 'Clinical and care',
    description: 'Vital sign sets taken in the period, and how many were outside limits.',
    needs: 'vitals.read',
    level: 'branch',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.vitalSet.findMany({
        where: { resident: c.place, takenAt: instants(c), correctedBy: null },
        select: { flagged: true, resident: { select: { facilityId: true } } },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          count('sets', 'Sets recorded'),
          count('flagged', 'Outside approved limits'),
        ],
        rows: tally(
          rows,
          (row) => ({ facility: facility(row.resident.facilityId) }),
          (row) => ({ sets: 1, flagged: row.flagged ? 1 : 0 }),
        ),
      };
    },
  },
  {
    key: 'care.pharmacy',
    title: 'Pharmacy stock',
    group: 'Clinical and care',
    description: 'Medicine held by facility, with expired batches, as of now.',
    needs: 'medication_stock.read',
    level: 'facility',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.medicationBatch.findMany({
        where: { ...site(c), quantity: { gt: 0 } },
        select: {
          facilityId: true,
          quantity: true,
          expiresOn: true,
          medication: { select: { name: true, strength: true, unit: true } },
        },
      });
      const today = toDate(new Date().toISOString().slice(0, 10));
      return {
        columns: [
          column('facility', 'Facility'),
          column('medicine', 'Medicine'),
          column('unit', 'Unit'),
          count('held', 'In date'),
          count('expired', 'Expired'),
        ],
        rows: tally(
          rows,
          (row) => ({
            facility: facility(row.facilityId),
            medicine: `${row.medication.name} ${row.medication.strength}`,
            unit: row.medication.unit,
          }),
          (row) => ({
            held: row.expiresOn >= today ? Number(row.quantity) : 0,
            expired: row.expiresOn < today ? Number(row.quantity) : 0,
          }),
        ),
      };
    },
  },
  {
    key: 'operations.meals',
    title: 'Meals and intake',
    group: 'Operations',
    description: 'Meal orders for the dates, by period and outcome.',
    needs: 'nutrition.read',
    level: 'facility',
    async run(c) {
      const facility = await facilityNames(c);
      const rows = await c.db.mealOrder.findMany({
        where: { ...site(c), mealDate: days(c) },
        select: { facilityId: true, period: true, status: true, refused: true },
      });
      return {
        columns: [
          column('facility', 'Facility'),
          column('period', 'Meal'),
          column('status', 'State'),
          count('orders', 'Orders'),
          count('refused', 'Refused'),
        ],
        rows: tally(
          rows,
          (row) => ({
            facility: facility(row.facilityId),
            period: words(row.period),
            status: words(row.status),
          }),
          (row) => ({ orders: 1, refused: row.refused ? 1 : 0 }),
        ),
      };
    },
  },
  {
    key: 'operations.procurement',
    title: 'Procurement',
    group: 'Operations',
    description: 'Purchase orders raised in the period, by supplier and state.',
    needs: 'inventory.read',
    level: 'facility',
    async run(c) {
      const rows = await c.db.purchaseOrder.findMany({
        where: { ...site(c), createdAt: instants(c) },
        select: {
          status: true,
          currency: true,
          supplier: { select: { name: true } },
          lines: { select: { quantity: true, unitPrice: true } },
        },
      });
      return {
        columns: [
          column('supplier', 'Supplier'),
          column('status', 'State'),
          column('currency', 'Currency'),
          count('orders', 'Orders'),
          count('value', 'Ordered value'),
        ],
        rows: tally(
          rows,
          (row) => ({
            supplier: row.supplier.name,
            status: words(row.status),
            currency: row.currency,
          }),
          (row) => ({
            orders: 1,
            value: row.lines.reduce(
              (total, line) => total + Number(line.quantity) * Number(line.unitPrice),
              0,
            ),
          }),
        ),
      };
    },
  },
  {
    key: 'finance.performance',
    title: 'Financial performance',
    group: 'Financial',
    description: 'Invoiced, received and approved expenses for each month and currency.',
    needs: 'billing.read',
    level: 'facility',
    async run(c) {
      const [invoices, payments, expenses] = await Promise.all([
        c.db.invoice.findMany({
          where: { ...site(c), status: 'ISSUED', issuedOn: days(c) },
          select: { issuedOn: true, currency: true, total: true },
        }),
        c.db.payment.findMany({
          where: { ...site(c), status: 'RECORDED', receivedOn: days(c) },
          select: { receivedOn: true, currency: true, amount: true },
        }),
        c.db.expense.findMany({
          where: { ...site(c), status: 'APPROVED', spentOn: days(c) },
          select: { spentOn: true, currency: true, amount: true },
        }),
      ]);
      const entry = (on: Date, currency: string, values: [number, number, number]) => ({
        month: on.toISOString().slice(0, 7),
        currency,
        values,
      });
      return {
        columns: [
          column('month', 'Month'),
          column('currency', 'Currency'),
          count('invoiced', 'Invoiced'),
          count('received', 'Received'),
          count('expenses', 'Approved expenses'),
          count('net', 'Received less expenses'),
        ],
        rows: tally(
          [
            ...invoices.map((r) => entry(r.issuedOn!, r.currency, [Number(r.total), 0, 0])),
            ...payments.map((r) => entry(r.receivedOn, r.currency, [0, Number(r.amount), 0])),
            ...expenses.map((r) => entry(r.spentOn, r.currency, [0, 0, Number(r.amount)])),
          ],
          (row) => ({ month: row.month, currency: row.currency }),
          ({ values: [invoiced, received, spent] }) => ({
            invoiced,
            received,
            expenses: spent,
            net: received - spent,
          }),
        ),
        note: 'A cash view, not an accounting statement: refunds and payroll are not deducted.',
      };
    },
  },
];
