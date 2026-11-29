import { Injectable } from '@nestjs/common';
import type { AuditEntry, AuditExport } from '@carenest/types';
import type { AuditQuery } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { AuditLog, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from './audit.service.js';

export const EXPORT_LIMIT = 5_000;

/** Neutralizes spreadsheet formulas and quotes every cell. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

/** Platform administrators see everything; others only events inside their own tenant. */
export function auditScope(principal: Principal): Prisma.AuditLogWhereInput {
  if (principal.role === 'SUPER_ADMIN') return {};
  const { organizationId, facilityId } = principal.scope;
  if (!organizationId) return { id: { in: [] } };
  return { organizationId, ...(facilityId ? { facilityId } : {}) };
}

@Injectable()
export class AuditQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Principal, query: AuditQuery): Promise<Page<AuditEntry>> {
    const where = this.where(actor, query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { sequence: query.sortOrder },
        ...pageArgs(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return new Page(await this.present(rows), total, query);
  }

  async export(actor: Principal, query: AuditQuery, meta: RequestMeta): Promise<AuditExport> {
    const rows = await this.prisma.auditLog.findMany({
      where: this.where(actor, query),
      orderBy: { sequence: 'desc' },
      take: EXPORT_LIMIT + 1,
    });
    const entries = await this.present(rows.slice(0, EXPORT_LIMIT));
    const header = [
      'Time (UTC)',
      'Actor',
      'Role',
      'Category',
      'Action',
      'Resource',
      'Resource ID',
      'Outcome',
      'Severity',
      'Address',
      'Request ID',
    ];
    const lines = entries.map((entry) => [
      entry.occurredAt,
      entry.actor?.email,
      entry.actorRole,
      entry.category,
      entry.action,
      entry.resourceType,
      entry.resourceId,
      entry.outcome,
      entry.severity,
      entry.ipAddress,
      entry.requestId,
    ]);
    await this.audit.record(
      {
        category: 'SECURITY',
        action: 'audit.exported',
        resourceType: 'audit_log',
        severity: 'WARNING',
        ...this.audit.actor(actor),
        organizationId: actor.scope.organizationId,
        facilityId: actor.scope.facilityId,
        metadata: { rows: entries.length },
      },
      meta,
    );
    return {
      filename: `carenest-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n'),
      rows: entries.length,
      truncated: rows.length > EXPORT_LIMIT,
    };
  }

  /** Adds the names behind actor IDs. */
  async present(rows: AuditLog[]): Promise<AuditEntry[]> {
    const ids = [...new Set(rows.flatMap((row) => (row.actorId ? [row.actorId] : [])))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    const actors = new Map(
      users.map((user) => [
        user.id,
        { id: user.id, email: user.email, name: `${user.firstName} ${user.lastName}` },
      ]),
    );
    return rows.map((row) => ({
      id: row.id,
      sequence: row.sequence.toString(),
      occurredAt: row.occurredAt.toISOString(),
      actor: (row.actorId && actors.get(row.actorId)) || null,
      actorRole: row.actorRole,
      category: row.category,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      outcome: row.outcome,
      severity: row.severity,
      requestId: row.requestId,
      ipAddress: row.ipAddress,
      metadata: row.metadata as Record<string, unknown>,
    }));
  }

  private where(actor: Principal, query: AuditQuery): Prisma.AuditLogWhereInput {
    const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined;
    return {
      AND: [
        auditScope(actor),
        {
          actorId: query.actorId,
          resourceId: query.resourceId,
          category: query.category,
          outcome: query.outcome,
          severity: query.severity,
          occurredAt: { gte: query.from ? new Date(query.from) : undefined, lte: to },
        },
        query.search
          ? { OR: [{ action: contains(query.search) }, { resourceType: contains(query.search) }] }
          : {},
      ],
    };
  }
}
