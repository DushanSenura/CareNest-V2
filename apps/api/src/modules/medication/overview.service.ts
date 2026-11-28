/** Dashboard counts and medication reports. */
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { MedicationReport, MedicationSummary } from '@carenest/types';
import type { ClinicalReportQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { CareAccess } from '../care/common.js';
import { toDate } from '../residents/records.js';
import { AdministrationService } from './administration.service.js';
import { MedicationAccess, medicationLabel, round } from './common.js';
import { StockService } from './stock.service.js';

@Injectable()
export class MedicationOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
    private readonly access: MedicationAccess,
    private readonly administration: AdministrationService,
    private readonly stock: StockService,
  ) {}

  async summary(actor: Principal): Promise<MedicationSummary> {
    const may = (permission: Permission) => actor.permissions.has(permission);
    const resident = this.care.residents(actor);
    const today = await this.care.todayFor(actor);

    let doses: MedicationSummary['doses'] = null;
    if (may('medications.administer')) {
      const schedule = await this.administration.schedule(actor, {});
      const slots = schedule.residents.flatMap((person) => person.doses);
      doses = {
        due: slots.filter((slot) => slot.state === 'DUE').length,
        overdue: slots.filter((slot) => slot.state === 'OVERDUE').length,
        exceptions: await this.prisma.medicationAdministration.count({
          where: {
            resident,
            correctedBy: null,
            outcome: { not: 'ADMINISTERED' },
            occurredAt: { gte: new Date(Date.now() - 86_400_000) },
          },
        }),
      };
    }

    let prescriptions: MedicationSummary['prescriptions'] = null;
    if (may('medications.read')) {
      const current = { resident, status: { in: ['ACTIVE' as const, 'ON_HOLD' as const] } };
      prescriptions = {
        unverified: await this.prisma.prescription.count({
          where: { ...current, verifiedAt: null },
        }),
        queried: await this.prisma.prescription.count({
          where: { ...current, openQuery: { not: null } },
        }),
        reviewDue: await this.prisma.prescription.count({
          where: { resident, status: 'ACTIVE', reviewOn: { lte: toDate(today) } },
        }),
      };
    }

    let pharmacy: MedicationSummary['pharmacy'] = null;
    if (may('medications.dispense')) {
      pharmacy = {
        openRequests: await this.prisma.dispenseRequest.count({
          where: { prescription: { resident }, status: 'OPEN' },
        }),
        dispensedToday: await this.prisma.dispensing.count({
          where: { prescription: { resident }, dispensedAt: { gte: toDate(today) } },
        }),
      };
    }

    let stock: MedicationSummary['stock'] = null;
    if (may('medication_stock.read')) {
      const count = async (expiry: 'expiring' | 'expired') =>
        (await this.stock.batches(actor, { page: 1, pageSize: 1, sortOrder: 'asc', expiry }))
          .pagination.totalItems;
      stock = {
        low: (await this.stock.levels(actor)).filter((level) => level.low).length,
        expiring: await count('expiring'),
        expired: await count('expired'),
      };
    }
    return { doses, prescriptions, pharmacy, stock };
  }

  private range({ from, to }: ClinicalReportQuery) {
    return { gte: toDate(from), lt: toDate(addDays(to, 1)) };
  }

  /** Counts only, with each part limited to what the caller's role may read. */
  async report(actor: Principal, query: ClinicalReportQuery): Promise<MedicationReport> {
    let administrations: MedicationReport['administrations'] = null;
    if (actor.permissions.has('medications.read')) {
      const rows = await this.prisma.medicationAdministration.groupBy({
        by: ['outcome'],
        where: {
          resident: this.care.residents(actor),
          correctedBy: null,
          scheduledDate: this.range(query),
        },
        _count: { _all: true },
        orderBy: { outcome: 'asc' },
      });
      administrations = rows.map((row) => ({ outcome: row.outcome, count: row._count._all }));
    }
    let movements: MedicationReport['movements'] = null;
    if (actor.permissions.has('medication_stock.read')) {
      const rows = await this.prisma.stockMovement.groupBy({
        by: ['kind'],
        where: { batch: this.stock.scope(actor), createdAt: this.range(query) },
        _count: { _all: true },
        _sum: { quantity: true },
        orderBy: { kind: 'asc' },
      });
      movements = rows.map((row) => ({
        kind: row.kind,
        count: row._count._all,
        quantity: round(Math.abs(Number(row._sum.quantity ?? 0))),
      }));
    }
    return { ...query, administrations, movements };
  }

  /** The stock ledger for a period. It names medicines and batches, never residents. */
  async export(actor: Principal, query: ClinicalReportQuery, meta: RequestMeta) {
    if (!actor.permissions.has('medication_stock.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Stock access is required.' });
    }
    const rows = await this.prisma.stockMovement.findMany({
      where: { batch: this.stock.scope(actor), createdAt: this.range(query) },
      include: { batch: { include: { medication: true, facility: true } } },
      orderBy: { createdAt: 'asc' },
      take: 20_000,
    });
    const header = ['Time', 'Facility', 'Medicine', 'Batch', 'Movement', 'Quantity', 'Balance'];
    const lines = rows.map((row) => [
      row.createdAt.toISOString(),
      row.batch.facility.name,
      medicationLabel(row.batch.medication),
      row.batch.batchNumber,
      row.kind,
      Number(row.quantity),
      Number(row.balanceAfter),
    ]);
    await this.prisma.$transaction((tx) =>
      this.access.record(
        actor,
        'stock.report_exported',
        'stock_report',
        `${query.from}_${query.to}`,
        { organizationId: actor.scope.organizationId!, facilityId: actor.scope.facilityId! },
        meta,
        tx,
        { rows: String(rows.length) },
      ),
    );
    return {
      fileName: `stock-movements-${query.from}-to-${query.to}.csv`,
      csv: [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
  }
}
