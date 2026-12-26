/** Alert rules, the alerts they raise, and who acknowledges them. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { AlertEntry, AlertRuleEntry } from '@carenest/types';
import {
  ALERT_INFO,
  ALERT_KINDS,
  type AlertKindName,
  type AlertQuery,
  type AlertRuleInput,
} from '@carenest/validation';
import { Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, rule as refuse } from '../care/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { lock, organizationOf } from '../residents/facility.js';
import { namesOf } from '../residents/records.js';
import { FINDERS, type Match, ONCE } from './sources.js';

/** Who sees, and is told of, each kind of alert. */
const AUDIENCE: Record<AlertKindName, Permission> = {
  CARE_TASK_OVERDUE: 'daily_care.read',
  DAILY_CHECK_MISSED: 'daily_reports.read_clinical',
  MEDICATION_OVERDUE: 'medications.administer',
  VITAL_ABNORMAL: 'vitals.read',
  CLINICAL_ESCALATION: 'clinical_escalations.respond',
  INCIDENT: 'incidents.review',
  EMERGENCY: 'emergencies.respond',
  APPOINTMENT_UPCOMING: 'appointments.manage',
  CERTIFICATION_EXPIRY: 'staff.manage',
  LOW_STOCK: 'inventory.manage',
  MEDICATION_EXPIRY: 'medication_stock.manage',
  MAINTENANCE_DUE: 'maintenance.manage',
  INVOICE_OVERDUE: 'billing.manage',
};
/** Who also hears of an alert nobody acknowledged. */
const escalationOf = (kind: AlertKindName): Permission =>
  ALERT_INFO[kind].clinical ? 'clinical_thresholds.approve' : 'facilities.manage';

/** Anyone who can be an alert's audience. */
export const ALERT_READERS = [
  ...new Set(ALERT_KINDS.flatMap((kind) => [AUDIENCE[kind], escalationOf(kind)])),
] as [Permission, ...Permission[]];

const isActive = (row: { kind: AlertKindName; enabled: boolean; approvedById: string | null }) =>
  row.enabled && (!ALERT_INFO[row.kind].clinical || !!row.approvedById);

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
    private readonly staff: StaffDirectory,
    private readonly notifications: NotificationsService,
  ) {}

  // Rules

  async rules(actor: Principal): Promise<AlertRuleEntry[]> {
    const rows = await this.prisma.alertRule.findMany({
      where: { organizationId: organizationOf(actor) },
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => (row.approvedById ? [row.approvedById] : [])),
    );
    return ALERT_KINDS.map((kind) => {
      const row = rows.find((item) => item.kind === kind);
      return {
        kind,
        enabled: row?.enabled ?? false,
        threshold: row?.threshold ?? 0,
        escalateAfterMinutes: row?.escalateAfterMinutes ?? null,
        approvedBy: row?.approvedById ? names(row.approvedById) : null,
        active: !!row && isActive(row),
        mayApprove:
          !!row?.enabled &&
          ALERT_INFO[kind].clinical &&
          !row.approvedById &&
          row.updatedById !== actor.userId &&
          actor.permissions.has('clinical_thresholds.approve'),
        version: row?.version ?? 0,
      };
    });
  }

  /** Any change to a clinical rule withdraws its approval. */
  async saveRule(
    actor: Principal,
    kind: AlertKindName,
    { version, ...input }: AlertRuleInput,
    meta: RequestMeta,
  ) {
    if (actor.scope.facilityId) {
      throw refuse('ORGANIZATION_ONLY', 'Only an organization administrator changes alert rules.');
    }
    const organizationId = organizationOf(actor);
    await this.prisma.$transaction(async (tx) => {
      await lock(tx, `alerts.${organizationId}`);
      const found = await tx.alertRule.findUnique({
        where: { organizationId_kind: { organizationId, kind } },
      });
      if ((found?.version ?? 0) !== version) throw new ConflictException(versionConflict());
      const data = {
        ...input,
        escalateAfterMinutes: input.escalateAfterMinutes ?? null,
        updatedById: actor.userId,
        approvedById: null,
        approvedAt: null,
      };
      const row = await tx.alertRule.upsert({
        where: { organizationId_kind: { organizationId, kind } },
        create: { organizationId, kind, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      if (!isActive(row)) await this.close(tx, organizationId, kind);
      await this.record(actor, 'alert_rule.saved', 'alert_rule', row.id, null, meta, tx);
    });
  }

  async approveRule(actor: Principal, kind: AlertKindName, version: number, meta: RequestMeta) {
    const organizationId = organizationOf(actor);
    await this.prisma.$transaction(async (tx) => {
      await lock(tx, `alerts.${organizationId}`);
      const row = await tx.alertRule.findUnique({
        where: { organizationId_kind: { organizationId, kind } },
      });
      if (!row?.enabled || !ALERT_INFO[kind].clinical) {
        throw refuse('NOTHING_TO_APPROVE', 'That rule needs no approval.');
      }
      if (row.version !== version) throw new ConflictException(versionConflict());
      if (row.updatedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must approve a rule you set.',
        });
      }
      await tx.alertRule.update({
        where: { id: row.id },
        data: { approvedById: actor.userId, approvedAt: new Date(), version: { increment: 1 } },
      });
      await this.record(actor, 'alert_rule.approved', 'alert_rule', row.id, null, meta, tx);
    });
  }

  /** A rule that no longer runs leaves nothing waiting. */
  private close(tx: Prisma.TransactionClient, organizationId: string, kind: AlertKindName) {
    return tx.alert.updateMany({
      where: { organizationId, kind, resolvedAt: null },
      data: { resolvedAt: new Date() },
    });
  }

  // Alerts

  private visible(actor: Principal): Prisma.AlertWhereInput {
    const { facilityId, branchId } = actor.scope;
    const may = ALERT_KINDS.filter((kind) => actor.permissions.has(AUDIENCE[kind]));
    const escalated = ALERT_KINDS.filter((kind) => actor.permissions.has(escalationOf(kind)));
    return {
      organizationId: organizationOf(actor),
      ...(facilityId ? { facilityId } : {}),
      AND: [
        branchId ? { OR: [{ branchId: null }, { branchId }] } : {},
        { OR: [{ kind: { in: may } }, { kind: { in: escalated }, escalatedAt: { not: null } }] },
      ],
    };
  }

  async list(actor: Principal, query: AlertQuery) {
    const states: Record<string, Prisma.AlertWhereInput> = {
      OPEN: { resolvedAt: null, acknowledgedAt: null },
      ACKNOWLEDGED: { resolvedAt: null, acknowledgedAt: { not: null } },
      RESOLVED: { resolvedAt: { not: null } },
    };
    const base = this.visible(actor);
    const where: Prisma.AlertWhereInput = {
      ...base,
      AND: [
        ...(base.AND as Prisma.AlertWhereInput[]),
        query.state ? states[query.state]! : { resolvedAt: null },
        { kind: query.kind },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.alert.findMany({
        where,
        orderBy: [{ raisedAt: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.alert.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => (row.acknowledgedById ? [row.acknowledgedById] : [])),
    );
    const residents = await this.prisma.resident.findMany({
      where: { id: { in: rows.flatMap((row) => (row.residentId ? [row.residentId] : [])) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const facilities = await this.prisma.facility.findMany({
      where: { id: { in: rows.map((row) => row.facilityId) } },
      select: { id: true, name: true },
    });
    const items: AlertEntry[] = rows.map((row) => {
      const resident = residents.find((person) => person.id === row.residentId);
      return {
        id: row.id,
        kind: row.kind,
        detail: row.detail,
        resident: resident ? `${resident.firstName} ${resident.lastName}` : null,
        facility: facilities.find((place) => place.id === row.facilityId)?.name ?? '',
        path: row.path,
        state: row.resolvedAt ? 'RESOLVED' : row.acknowledgedAt ? 'ACKNOWLEDGED' : 'OPEN',
        raisedAt: row.raisedAt.toISOString(),
        escalatedAt: row.escalatedAt?.toISOString() ?? null,
        acknowledged:
          row.acknowledgedById && row.acknowledgedAt
            ? { by: names(row.acknowledgedById), at: row.acknowledgedAt.toISOString() }
            : null,
      };
    });
    return new Page(items, total, query);
  }

  async acknowledge(actor: Principal, id: string, meta: RequestMeta) {
    const base = this.visible(actor);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.alert.findFirst({ where: { ...base, id } });
      if (!row) throw new NotFoundException('Alert not found.');
      const now = new Date();
      const changed = await tx.alert.updateMany({
        where: { id, acknowledgedAt: null, resolvedAt: null },
        data: {
          acknowledgedById: actor.userId,
          acknowledgedAt: now,
          resolvedAt: ONCE.has(row.kind) ? now : null,
        },
      });
      if (changed.count !== 1) throw refuse('ALREADY_HANDLED', 'That alert was already handled.');
      await this.record(actor, 'alert.acknowledged', 'alert', id, row.facilityId, meta, tx);
    });
  }

  // The clock

  /** Raises, resolves and escalates. Safe to run from several instances at once. */
  async scan(now = new Date()): Promise<{ raised: number; escalated: number }> {
    const rules = await this.prisma.alertRule.findMany({ where: { enabled: true } });
    let raised = 0;
    for (const item of rules.filter(isActive)) {
      try {
        raised += await this.run(item, now);
      } catch (error) {
        this.logger.error(
          `Alert rule ${item.kind} failed: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    return { raised, escalated: await this.escalate(rules.filter(isActive), now) };
  }

  private async run(
    item: { organizationId: string; kind: AlertKindName; threshold: number },
    now: Date,
  ): Promise<number> {
    const { organizationId, kind, threshold } = item;
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId, archivedAt: null },
      select: { id: true, timezone: true },
    });
    const matches = await FINDERS[kind]({
      prisma: this.prisma,
      organizationId,
      zones: new Map(facilities.map((row) => [row.id, row.timezone])),
      now,
      threshold,
    });
    const fresh = await this.prisma.$transaction(async (tx) => {
      await lock(tx, `alerts.${organizationId}`);
      const known = await tx.alert.findMany({
        where: {
          organizationId,
          kind,
          // Something that happened is raised once ever; a condition may come back.
          ...(ONCE.has(kind)
            ? { sourceId: { in: matches.map((m) => m.sourceId) } }
            : { resolvedAt: null }),
        },
        select: { id: true, sourceId: true, resolvedAt: true },
      });
      const seen = new Set(known.map((row) => row.sourceId));
      const added = matches.filter((match) => !seen.has(match.sourceId));
      if (added.length) {
        await tx.alert.createMany({
          data: added.map((match) => ({ ...match, organizationId, kind, raisedAt: now })),
        });
      }
      if (!ONCE.has(kind)) {
        const current = new Set(matches.map((match) => match.sourceId));
        await tx.alert.updateMany({
          where: {
            id: { in: known.filter((row) => !current.has(row.sourceId)).map((row) => row.id) },
          },
          data: { resolvedAt: now },
        });
      }
      return added;
    });
    await this.tell(organizationId, AUDIENCE[kind], fresh, ALERT_INFO[kind].label);
    return fresh.length;
  }

  private async escalate(
    rules: { organizationId: string; kind: AlertKindName; escalateAfterMinutes: number | null }[],
    now: Date,
  ): Promise<number> {
    let count = 0;
    for (const item of rules) {
      if (!item.escalateAfterMinutes) continue;
      const where = {
        organizationId: item.organizationId,
        kind: item.kind,
        resolvedAt: null,
        acknowledgedAt: null,
        escalatedAt: null,
        raisedAt: { lte: new Date(now.getTime() - item.escalateAfterMinutes * 60_000) },
      };
      const rows = await this.prisma.alert.findMany({ where, take: 500 });
      const claimed: Match[] = [];
      for (const row of rows) {
        const changed = await this.prisma.alert.updateMany({
          where: { id: row.id, escalatedAt: null },
          data: { escalatedAt: now },
        });
        if (changed.count) claimed.push(row);
      }
      count += claimed.length;
      await this.tell(
        item.organizationId,
        escalationOf(item.kind),
        claimed,
        `Escalated: ${ALERT_INFO[item.kind].label.toLowerCase()}`,
      );
    }
    return count;
  }

  /** One notice to each person, however many alerts there are. */
  private async tell(
    organizationId: string,
    permission: Permission,
    matches: Match[],
    title: string,
  ) {
    const facilityIds = [...new Set(matches.map((match) => match.facilityId))];
    const people = new Set<string>();
    for (const facilityId of facilityIds) {
      const users = await this.prisma.user.findMany({
        where: this.staff.where(organizationId, facilityId, permission),
        select: { id: true },
      });
      users.forEach((user) => people.add(user.id));
    }
    const waiting = await this.notifications.pending([...people], 'alerts');
    await this.notifications.send({
      userIds: [...people].filter((id) => !waiting.has(id)),
      category: 'ALERT',
      title,
      path: 'alerts',
    });
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    facilityId: string | null,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.care.record(
      actor,
      action,
      resourceType,
      id,
      { organizationId: organizationOf(actor), facilityId: facilityId as string },
      meta,
      tx,
    );
  }
}
