/**
 * Who may reach a report, and which parts of it. A platform administrator reaches nothing without
 * an approved, unexpired grant for that resident.
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { DailyContent, DailyReportDetail, MorningItem } from '@carenest/types';
import {
  categoryInfo,
  type Contributor,
  DAILY_CATEGORIES,
  type DailyCategoryKey,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { outlineScope, residentScope } from '../residents/access.js';
import { progressOf } from './rules.js';

const CONTRIBUTORS = {
  care: 'daily_reports.add_care_entry',
  nursing: 'daily_reports.add_nursing_entry',
  medical: 'daily_reports.add_medical_entry',
} as const;

export const contributesAs = (actor: Principal, kind: Contributor) =>
  actor.permissions.has(CONTRIBUTORS[kind]);

export const mayAdd = (actor: Principal, category: DailyCategoryKey) =>
  categoryInfo(category).contributors.some((kind) => contributesAs(actor, kind));

/** Whether the caller reaches residents only through a grant. */
export const needsGrant = (actor: Principal) => actor.role === 'SUPER_ADMIN';

export function maySee(actor: Principal, category: string): boolean {
  const key = category as DailyCategoryKey;
  return (
    // Everything a grant opens, including clinical sections, is audited.
    needsGrant(actor) ||
    actor.permissions.has('daily_reports.read_clinical') ||
    !categoryInfo(key).clinical ||
    mayAdd(actor, key)
  );
}

export const visibleCategories = (actor: Principal) =>
  DAILY_CATEGORIES.filter((category) => maySee(actor, category));

/** Whether the detail behind a morning item follows from a record the caller may read. */
export function mayReadItem(actor: Principal, item: MorningItem): boolean {
  if (item.kind === 'BOWEL') return maySee(actor, 'ELIMINATION');
  if (needsGrant(actor)) return true;
  if (item.kind === 'MEDICATION') return actor.permissions.has('medications.read');
  if (item.kind === 'THERAPY') return actor.permissions.has('rehabilitation.read');
  return true;
}

/** The content as the caller may read it. Overall progress still counts every check. */
export function filterContent(actor: Principal, content: DailyContent): DailyContent {
  const open = (category: string) => maySee(actor, category);
  const entries = content.entries.filter((entry) => open(entry.category));
  const sources = content.sources.filter(
    (item) =>
      open(item.category) &&
      (!item.requires ||
        needsGrant(actor) ||
        actor.permissions.has(item.requires as Parameters<Principal['permissions']['has']>[0])),
  );
  const people = new Set([...entries.map((e) => e.byId), ...sources.map((s) => s.byId)]);
  const everyone = new Set([
    ...content.entries.map((e) => e.byId),
    ...content.sources.map((s) => s.byId),
  ]);
  return {
    ...content,
    entries,
    sources,
    // A check in a hidden section shows only that it exists and where it stands.
    checks: content.checks.map((check) =>
      open(check.category)
        ? check
        : { ...check, title: categoryInfo(check.category as DailyCategoryKey).title, reason: null },
    ),
    progress: progressOf(content.checks),
    contributors:
      people.size === everyone.size
        ? content.contributors
        : content.contributors.filter((person) =>
            [...entries, ...sources, ...(content.rounds ?? []).filter((r) => !r.clinical)].some(
              (item) => item.by === person.name,
            ),
          ),
    alerts: content.alerts.filter((alert) => open(alert.category)),
    // Clinical care recorded in a round follows the permission to read clinical detail.
    rounds: content.rounds?.filter(
      (record) =>
        !record.clinical ||
        needsGrant(actor) ||
        actor.permissions.has('daily_reports.read_clinical') ||
        contributesAs(actor, 'nursing') ||
        contributesAs(actor, 'medical'),
    ),
    morning: content.morning && {
      ...content.morning,
      items: content.morning.items.map((item) =>
        mayReadItem(actor, item)
          ? {
              ...item,
              // The support plan's words follow the care plan's permission.
              instruction:
                needsGrant(actor) || actor.permissions.has('care_plans.read')
                  ? item.instruction
                  : null,
            }
          : {
              ...item,
              title:
                item.kind === 'MEDICATION'
                  ? 'Scheduled medication'
                  : item.kind === 'THERAPY'
                    ? 'Therapy session'
                    : item.title,
              instruction: null,
              detail: null,
            },
      ),
    },
  };
}

export function filterChanges(
  actor: Principal,
  changes: DailyReportDetail['amendments'][number]['changes'],
) {
  return changes.filter((change) => maySee(actor, change.category));
}

@Injectable()
export class DailyAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Residents whose reports the caller may open. For daily reports a caregiver needs no assignment:
   * every current resident of their facility or branch is theirs to report on.
   */
  residents(actor: Principal): Prisma.ResidentWhereInput {
    if (actor.role === 'CAREGIVER') return { OR: [residentScope(actor), outlineScope(actor)] };
    if (!needsGrant(actor)) return residentScope(actor);
    return {
      residentAccessGrants: {
        some: { userId: actor.userId, status: 'APPROVED', expiresAt: { gt: new Date() } },
      },
    };
  }

  /** The Morning Session follows the same reach as the report: no assignment is needed. */
  async morningResident(actor: Principal, id: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.resident.findFirst({
      where: { AND: [{ id }, this.residents(actor)] },
      include: { facility: { select: { timezone: true, name: true } } },
    });
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  async resident(actor: Principal, id: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.resident.findFirst({
      where: { AND: [{ id }, this.residents(actor)] },
      include: { facility: { select: { timezone: true, name: true } } },
    });
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  async report(actor: Principal, id: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.dailyResidentReport.findFirst({
      where: { id, resident: this.residents(actor) },
    });
    if (!row) throw new NotFoundException('Report not found.');
    return row;
  }

  record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    // Identifiers and states only: never what was observed or written.
    metadata?: Record<string, string | null>,
  ) {
    return this.audit.record(
      {
        category: 'CLINICAL',
        action,
        resourceType,
        resourceId,
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        ...this.audit.actor(actor),
        severity: needsGrant(actor) ? 'WARNING' : 'INFO',
        metadata,
      },
      meta,
      tx,
    );
  }
}
