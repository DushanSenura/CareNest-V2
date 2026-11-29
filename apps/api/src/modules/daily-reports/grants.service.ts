/**
 * Exceptional access for a platform administrator: one resident, a written reason, approval by an
 * administrator of that organization, and 24 hours. Every step and every use is audited.
 */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AccessGrantEntry } from '@carenest/types';
import type { AccessGrantDecisionInput, AccessGrantInput } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { namesOf } from '../residents/records.js';
import { organizationOf } from '../residents/facility.js';
import { refused } from './reports.service.js';

const GRANT_MS = 24 * 3_600_000;
const include = {
  resident: { select: { reference: true, organization: { select: { name: true } } } },
} as const;
type Row = Prisma.ResidentAccessGrantGetPayload<{ include: typeof include }>;

@Injectable()
export class DailyGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly staff: StaffDirectory,
    private readonly notifications: NotificationsService,
  ) {}

  private reach(actor: Principal): Prisma.ResidentAccessGrantWhereInput {
    return actor.role === 'SUPER_ADMIN'
      ? { userId: actor.userId }
      : { organizationId: organizationOf(actor) };
  }

  private record(
    actor: Principal,
    action: string,
    row: { id: string; organizationId: string; residentId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action,
        resourceType: 'resident_access_grant',
        resourceId: row.id,
        severity: 'WARNING',
        organizationId: row.organizationId,
        ...this.audit.actor(actor),
        metadata: { residentId: row.residentId },
      },
      meta,
      tx,
    );
  }

  async list(actor: Principal): Promise<AccessGrantEntry[]> {
    const rows = await this.prisma.residentAccessGrant.findMany({
      where: this.reach(actor),
      include,
      orderBy: { requestedAt: 'desc' },
      take: 100,
    });
    const name = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.userId, row.decidedById ?? row.userId]),
    );
    return rows.map((row: Row) => ({
      id: row.id,
      organization: row.resident.organization.name,
      // The resident is named only by reference: asking for access reveals nothing.
      resident: row.resident.reference,
      requestedBy: name(row.userId),
      reason: row.reason,
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      decidedBy: row.decidedById ? name(row.decidedById) : null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      active: row.status === 'APPROVED' && !!row.expiresAt && row.expiresAt > new Date(),
      mayDecide: actor.role === 'ADMIN' && row.status === 'PENDING' && row.userId !== actor.userId,
    }));
  }

  async request(actor: Principal, input: AccessGrantInput, meta: RequestMeta) {
    if (actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only a platform administrator asks for exceptional access.',
      });
    }
    const resident = await this.prisma.resident.findUnique({
      where: {
        organizationId_reference: {
          organizationId: input.organizationId,
          reference: input.residentReference,
        },
      },
    });
    if (!resident) throw new NotFoundException('Resident not found.');
    const pending = await this.prisma.residentAccessGrant.findFirst({
      where: { userId: actor.userId, residentId: resident.id, status: 'PENDING' },
    });
    if (pending) throw refused('ALREADY_REQUESTED', 'A request for this resident is waiting.');
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.residentAccessGrant.create({
        data: {
          organizationId: resident.organizationId,
          residentId: resident.id,
          userId: actor.userId,
          reason: input.reason,
        },
      });
      await this.record(actor, 'access_grant.requested', created, meta, tx);
      return created;
    });
    const admins = await this.prisma.user.findMany({
      where: this.staff.where(resident.organizationId, null, 'daily_reports.grant_access'),
      select: { id: true },
    });
    await this.notifications.send({
      userIds: admins.map((user) => user.id).filter((id) => id !== actor.userId),
      category: 'REPORT',
      title: 'A platform administrator has asked for exceptional record access.',
      path: 'daily-reports/access',
    });
    return { id: row.id };
  }

  async decide(actor: Principal, id: string, input: AccessGrantDecisionInput, meta: RequestMeta) {
    if (actor.role !== 'ADMIN') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'An administrator of the organization decides this.',
      });
    }
    const row = await this.prisma.residentAccessGrant.findFirst({
      where: { id, organizationId: organizationOf(actor) },
    });
    if (!row) throw new NotFoundException('Request not found.');
    if (row.userId === actor.userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Another person must decide.' });
    }
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.residentAccessGrant.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: input.decision,
          decidedById: actor.userId,
          decidedAt: new Date(),
          expiresAt: input.decision === 'APPROVED' ? new Date(Date.now() + GRANT_MS) : null,
        },
      });
      if (!changed.count) throw refused('REQUEST_CLOSED', 'That request has already been decided.');
      await this.record(actor, `access_grant.${input.decision.toLowerCase()}`, row, meta, tx);
    });
    await this.notifications.send({
      userIds: [row.userId],
      category: 'REPORT',
      title: 'Your request for exceptional access has been decided.',
      path: 'daily-reports/access',
    });
    return { status: input.decision };
  }

  /** Ends access early, by the organization or by the person who holds it. */
  async revoke(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.prisma.residentAccessGrant.findFirst({
      where: { AND: [{ id }, this.reach(actor)] },
    });
    if (!row) throw new NotFoundException('Request not found.');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.residentAccessGrant.updateMany({
        where: { id, status: { in: ['PENDING', 'APPROVED'] } },
        data: { status: 'REVOKED', expiresAt: new Date() },
      });
      if (!changed.count) throw refused('REQUEST_CLOSED', 'That access has already ended.');
      await this.record(actor, 'access_grant.revoked', row, meta, tx);
    });
    return { status: 'REVOKED' };
  }
}
