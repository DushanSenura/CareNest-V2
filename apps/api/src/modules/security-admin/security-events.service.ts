import { Injectable, NotFoundException } from '@nestjs/common';
import type { BackupOverview, SecurityEventEntry, SecurityOverview } from '@carenest/types';
import type { SecurityQuery } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { auditScope } from '../audit-logs/audit-query.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { rule } from '../care/common.js';
import { namesOf } from '../residents/records.js';

const ACKNOWLEDGED = 'security.event_acknowledged';

@Injectable()
export class SecurityEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Audit entries worth a person's attention, inside the caller's tenant. */
  private events(actor: Principal): Prisma.AuditLogWhereInput {
    return {
      AND: [
        auditScope(actor),
        { action: { not: ACKNOWLEDGED } },
        {
          OR: [
            { category: 'SECURITY' },
            { outcome: { not: 'SUCCESS' } },
            { severity: { not: 'INFO' } },
          ],
        },
      ],
    };
  }

  private open(actor: Principal): Prisma.AuditLogWhereInput {
    return { AND: [this.events(actor), { acknowledgement: { is: null } }] };
  }

  async overview(actor: Principal): Promise<SecurityOverview> {
    const since = new Date(Date.now() - 86_400_000);
    const count = (where: Prisma.AuditLogWhereInput) =>
      this.prisma.auditLog.count({
        where: { AND: [auditScope(actor), { occurredAt: { gte: since } }, where] },
      });
    const [failedSignIns, lockouts, deniedRequests, exports, open] = await Promise.all([
      count({ action: 'auth.login_failed' }),
      count({ action: 'account.locked' }),
      count({ outcome: 'DENIED' }),
      count({ action: { in: ['audit.exported', 'report.exported'] } }),
      this.prisma.auditLog.count({ where: this.open(actor) }),
    ]);
    return { last24Hours: { failedSignIns, lockouts, deniedRequests, exports }, open };
  }

  async list(actor: Principal, query: SecurityQuery) {
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        query.state === 'open' ? this.open(actor) : this.events(actor),
        query.search ? { action: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { sequence: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const seen = await this.prisma.securityAcknowledgement.findMany({
      where: { auditId: { in: rows.map((row) => row.id) } },
    });
    const names = await namesOf(this.prisma, [
      ...rows.flatMap((row) => (row.actorId ? [row.actorId] : [])),
      ...seen.map((row) => row.userId),
    ]);
    const items: SecurityEventEntry[] = rows.map((row) => {
      const ack = seen.find((item) => item.auditId === row.id);
      return {
        id: row.id,
        occurredAt: row.occurredAt.toISOString(),
        actor: row.actorId ? names(row.actorId) : null,
        category: row.category,
        action: row.action,
        outcome: row.outcome,
        severity: row.severity,
        ipAddress: row.ipAddress,
        acknowledged: ack
          ? { by: names(ack.userId), at: ack.createdAt.toISOString(), note: ack.note }
          : null,
      };
    });
    return new Page(items, total, query);
  }

  async acknowledge(actor: Principal, id: string, note: string, meta: RequestMeta) {
    const event = await this.prisma.auditLog.findFirst({
      where: { AND: [{ id }, this.events(actor)] },
    });
    if (!event) throw new NotFoundException('Security event not found.');
    if (event.actorId === actor.userId) {
      throw rule('OWN_RECORD', 'Someone else must review an event about your own actions.');
    }
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.securityAcknowledgement.createMany({
        data: [{ auditId: id, note, userId: actor.userId }],
        skipDuplicates: true,
      });
      if (!created.count) throw rule('ALREADY_REVIEWED', 'That event has been reviewed.');
      await this.audit.record(
        {
          category: 'SECURITY',
          action: ACKNOWLEDGED,
          resourceType: 'audit_log',
          resourceId: id,
          ...this.audit.actor(actor),
          organizationId: event.organizationId,
          facilityId: event.facilityId,
        },
        meta,
        tx,
      );
    });
  }

  /** What the backup script has recorded. The application cannot start or restore a backup. */
  async backups(): Promise<BackupOverview> {
    const [jobs, lastGood, lastVerified] = await Promise.all([
      this.prisma.backupJob.findMany({ orderBy: { startedAt: 'desc' }, take: 20 }),
      this.prisma.backupJob.findFirst({
        where: { status: 'SUCCEEDED' },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.backupJob.findFirst({
        where: { verifiedAt: { not: null } },
        orderBy: { verifiedAt: 'desc' },
      }),
    ]);
    const since = (date: Date | null | undefined, unit: number) =>
      date ? Math.floor((Date.now() - date.getTime()) / unit) : null;
    return {
      ageHours: since(lastGood?.startedAt, 3_600_000),
      verifiedAgeDays: since(lastVerified?.verifiedAt, 86_400_000),
      jobs: jobs.map((job) => ({
        id: job.id,
        status: job.status,
        fileName: job.fileName,
        sizeBytes: job.sizeBytes === null ? null : Number(job.sizeBytes),
        sha256: job.sha256,
        startedAt: job.startedAt.toISOString(),
        finishedAt: job.finishedAt?.toISOString() ?? null,
        verifiedAt: job.verifiedAt?.toISOString() ?? null,
        verifyResult: job.verifyResult,
        error: job.error,
      })),
    };
  }
}
