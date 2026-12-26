/** Six months of counts for the home dashboard, limited to what the caller may read. */
import type { Permission } from '@carenest/permissions';
import type { TrendSeries } from '@carenest/types';
import type { Principal } from '../../common/security/principal.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { toDate } from '../residents/records.js';

export const TREND_MONTHS = 6;

interface Place {
  organizationId: string;
  facilityId?: string;
  branchId?: string;
}
interface Point {
  on: Date;
  value?: number;
  /** Separates one measure into several series, as money is by currency. */
  split?: string;
}
interface Source {
  key: string;
  title: string;
  report: string;
  needs: Permission;
  /** False for records that are not divided into branches. */
  byBranch: boolean;
  load(db: PrismaService, place: Place, since: Date): Promise<Point[]>;
}

const site = ({ organizationId, facilityId }: Place) => ({ organizationId, facilityId });

const SOURCES: Source[] = [
  {
    key: 'admissions',
    title: 'Residents admitted',
    report: 'resident.admissions',
    needs: 'residents.read',
    byBranch: true,
    async load(db, place, since) {
      const rows = await db.resident.findMany({
        where: { ...place, admittedOn: { gte: since } },
        select: { admittedOn: true },
      });
      return rows.map((row) => ({ on: row.admittedOn! }));
    },
  },
  {
    key: 'incidents',
    title: 'Incidents',
    report: 'care.incidents',
    needs: 'incidents.read',
    byBranch: true,
    async load(db, place, since) {
      const rows = await db.incident.findMany({
        where: { ...place, occurredAt: { gte: since } },
        select: { occurredAt: true },
      });
      return rows.map((row) => ({ on: row.occurredAt }));
    },
  },
  {
    key: 'care',
    title: 'Care records',
    report: 'care.records',
    needs: 'daily_care.read',
    byBranch: true,
    async load(db, place, since) {
      const rows = await db.careRecord.groupBy({
        by: ['careDate'],
        where: { resident: place, careDate: { gte: since }, correctedBy: null },
        _count: { _all: true },
      });
      return rows.map((row) => ({ on: row.careDate, value: row._count._all }));
    },
  },
  {
    key: 'observations',
    title: 'Vital signs outside limits',
    report: 'care.observations',
    needs: 'vitals.read',
    byBranch: true,
    async load(db, place, since) {
      const rows = await db.vitalSet.findMany({
        where: { resident: place, takenAt: { gte: since }, flagged: true, correctedBy: null },
        select: { takenAt: true },
      });
      return rows.map((row) => ({ on: row.takenAt }));
    },
  },
  {
    key: 'leave',
    title: 'Approved leave days',
    report: 'workforce.leave',
    needs: 'staff.read',
    byBranch: true,
    async load(db, place, since) {
      const rows = await db.leaveRequest.findMany({
        where: { employee: place, startsOn: { gte: since }, status: 'APPROVED' },
        select: { startsOn: true, days: true },
      });
      return rows.map((row) => ({ on: row.startsOn, value: Number(row.days) }));
    },
  },
  {
    key: 'receipts',
    title: 'Money received',
    report: 'finance.receipts',
    needs: 'billing.read',
    byBranch: false,
    async load(db, place, since) {
      const rows = await db.payment.findMany({
        where: { ...site(place), status: 'RECORDED', receivedOn: { gte: since } },
        select: { receivedOn: true, amount: true, currency: true },
      });
      return rows.map((row) => ({
        on: row.receivedOn,
        value: Number(row.amount),
        split: row.currency,
      }));
    },
  },
  {
    key: 'maintenance',
    title: 'Work orders raised',
    report: 'operations.maintenance',
    needs: 'maintenance.read',
    byBranch: false,
    async load(db, place, since) {
      const rows = await db.workOrder.findMany({
        where: { ...site(place), createdAt: { gte: since } },
        select: { createdAt: true },
      });
      return rows.map((row) => ({ on: row.createdAt }));
    },
  },
];

export const TREND_READERS = [...new Set(SOURCES.map((source) => source.needs))] as [
  Permission,
  ...Permission[],
];

/** The months ending with the current one (UTC), oldest first. */
export function recentMonths(now: Date, count = TREND_MONTHS): string[] {
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - index), 1))
      .toISOString()
      .slice(0, 7),
  );
}

export async function trends(
  db: PrismaService,
  actor: Principal,
  now = new Date(),
): Promise<TrendSeries[]> {
  const { organizationId, facilityId, branchId } = actor.scope;
  if (!organizationId) return [];
  const place: Place = {
    organizationId,
    facilityId: facilityId ?? undefined,
    branchId: branchId ?? undefined,
  };
  const months = recentMonths(now);
  const since = toDate(`${months[0]}-01`);
  const allowed = SOURCES.filter(
    (source) => actor.permissions.has(source.needs) && (source.byBranch || !branchId),
  );
  const mayReport = actor.permissions.has('reports.read');
  const series = await Promise.all(
    allowed.map(async (source) => {
      const points = await source.load(db, place, since);
      const splits = [...new Set(points.map((point) => point.split ?? ''))].sort();
      return (splits.length ? splits : ['']).map((split) => ({
        key: split ? `${source.key}-${split}` : source.key,
        title: split ? `${source.title} (${split})` : source.title,
        report: mayReport ? source.report : null,
        points: months.map((month) => ({
          month,
          value:
            Math.round(
              points
                .filter(
                  (p) => (p.split ?? '') === split && p.on.toISOString().slice(0, 7) === month,
                )
                .reduce((total, p) => total + (p.value ?? 1), 0) * 100,
            ) / 100,
        })),
      }));
    }),
  );
  return series.flat();
}
