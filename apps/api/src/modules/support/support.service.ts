/**
 * Support tickets. A person sees their own. Organization administrators handle those of their
 * organization; platform administrators see only their own and those passed to them, because a
 * ticket raised inside an organization may mention its residents.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SupportTicketDetail, SupportTicketSummary } from '@carenest/types';
import type {
  SupportCloseInput,
  SupportEscalateInput,
  SupportQuery,
  SupportReplyInput,
  SupportTicketInput,
  SupportUpdateInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma, SupportTicket } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { invalid } from '../hr/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { namesOf } from '../residents/records.js';

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The tickets the caller handles. Null when they handle none. */
  private handled(actor: Principal): Prisma.SupportTicketWhereInput | null {
    if (!actor.permissions.has('support.manage')) return null;
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId) {
      return { OR: [{ escalatedAt: { not: null } }, { organizationId: null }] };
    }
    return { organizationId, ...(facilityId ? { facilityId } : {}) };
  }

  private async find(actor: Principal, id: string) {
    const handled = this.handled(actor);
    const row = await this.prisma.supportTicket.findFirst({
      where: {
        id,
        OR: [
          { userId: actor.userId, organizationId: actor.scope.organizationId },
          ...(handled ? [handled] : []),
        ],
      },
    });
    if (!row) throw new NotFoundException('Ticket not found.');
    const manage = handled
      ? (await this.prisma.supportTicket.count({ where: { AND: [{ id }, handled] } })) === 1
      : false;
    return { row, manage };
  }

  private async summaries(rows: SupportTicket[]): Promise<SupportTicketSummary[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.userId, ...(row.assigneeId ? [row.assigneeId] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      category: row.category,
      priority: row.priority,
      status: row.status,
      subject: row.subject,
      from: names(row.userId),
      assignee: row.assigneeId ? names(row.assigneeId) : null,
      escalated: !!row.escalatedAt,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async list(actor: Principal, query: SupportQuery) {
    let scope: Prisma.SupportTicketWhereInput = {
      userId: actor.userId,
      organizationId: actor.scope.organizationId,
    };
    if (query.view === 'managed') {
      const handled = this.handled(actor);
      if (!handled) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You do not handle tickets.' });
      }
      scope = handled;
    }
    const where: Prisma.SupportTicketWhereInput = {
      AND: [
        scope,
        query.status ? { status: query.status } : {},
        query.priority ? { priority: query.priority } : {},
        query.search ? { subject: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.supportTicket.count({ where }),
    ]);
    return new Page(await this.summaries(rows), total, query);
  }

  /** Accounts that can handle a ticket of this organization and facility. */
  private async handlers(ticket: {
    organizationId: string | null;
    facilityId: string | null;
    escalatedAt: Date | null;
  }) {
    const platform = !ticket.organizationId || !!ticket.escalatedAt;
    return this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        assignments: {
          some: platform
            ? { roleKey: 'SUPER_ADMIN' }
            : {
                roleKey: 'ADMIN',
                organizationId: ticket.organizationId,
                OR: [{ facilityId: null }, { facilityId: ticket.facilityId }],
              },
        },
      },
      select: { id: true },
      take: 100,
    });
  }

  private notify(userIds: string[], title: string, id: string) {
    return this.notifications.send({
      userIds,
      category: 'SUPPORT',
      title,
      path: `support/${id}`,
    });
  }

  private record(
    actor: Principal,
    action: string,
    ticket: { id: string; organizationId: string | null; facilityId: string | null },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'COMMUNICATION',
        action,
        resourceType: 'support_ticket',
        resourceId: ticket.id,
        ...this.audit.actor(actor),
        organizationId: ticket.organizationId,
        facilityId: ticket.facilityId,
      },
      meta,
      tx,
    );
  }

  async create(actor: Principal, input: SupportTicketInput, meta: RequestMeta) {
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ...input,
          organizationId: actor.scope.organizationId,
          facilityId: actor.scope.facilityId,
          userId: actor.userId,
        },
      });
      await this.record(actor, 'support.ticket_created', created, meta, tx);
      return created;
    });
    const handlers = await this.handlers(row);
    await this.notify(
      handlers.map((user) => user.id).filter((userId) => userId !== actor.userId),
      'There is a new support request',
      row.id,
    );
    return { id: row.id };
  }

  async detail(actor: Principal, id: string): Promise<SupportTicketDetail> {
    const { row, manage } = await this.find(actor, id);
    const [entries, handlers] = await Promise.all([
      this.prisma.supportTicketEntry.findMany({
        where: { ticketId: id, ...(manage ? {} : { kind: { not: 'NOTE' } }) },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      manage ? this.handlers(row) : Promise.resolve([]),
    ]);
    const names = await namesOf(this.prisma, [
      ...entries.map((entry) => entry.userId),
      ...handlers.map((user) => user.id),
    ]);
    const [summary] = await this.summaries([row]);
    const open = row.status !== 'CLOSED';
    return {
      ...summary!,
      description: row.description,
      version: row.version,
      assigneeId: row.assigneeId,
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        message: entry.message,
        internal: entry.kind === 'NOTE',
        by: names(entry.userId),
        mine: entry.userId === actor.userId,
        at: entry.createdAt.toISOString(),
      })),
      may: {
        manage,
        reply: open,
        close: open && row.userId === actor.userId,
        escalate: open && manage && !!actor.scope.organizationId && !row.escalatedAt,
      },
      assignees: handlers.map((user) => ({ id: user.id, name: names(user.id) })),
    };
  }

  /** Writes a change once: a stale version or a closed ticket changes nothing. */
  private async change(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.SupportTicketUncheckedUpdateManyInput,
  ) {
    const changed = await tx.supportTicket.updateMany({
      where: { id, version, status: { not: 'CLOSED' } },
      data: { ...data, version: { increment: 1 } },
    });
    if (changed.count !== 1) throw new ConflictException(versionConflict());
  }

  async reply(actor: Principal, id: string, input: SupportReplyInput, meta: RequestMeta) {
    const { row, manage } = await this.find(actor, id);
    if (input.internal && !manage) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Only handlers add notes.' });
    }
    const fromRaiser = row.userId === actor.userId;
    // An answer from the person who raised it brings a waiting or resolved ticket back.
    const reopens = fromRaiser && (row.status === 'WAITING' || row.status === 'RESOLVED');
    await this.prisma.$transaction(async (tx) => {
      await this.change(tx, id, input.version, reopens ? { status: 'OPEN' } : {});
      await tx.supportTicketEntry.create({
        data: {
          ticketId: id,
          userId: actor.userId,
          kind: input.internal ? 'NOTE' : 'REPLY',
          message: input.message,
        },
      });
      await this.record(actor, 'support.ticket_replied', row, meta, tx);
    });
    if (input.internal) return;
    if (!fromRaiser) {
      await this.notify([row.userId], 'There is a reply to your support request', id);
    } else {
      const to = row.assigneeId
        ? [row.assigneeId]
        : (await this.handlers(row)).map((user) => user.id);
      await this.notify(
        to.filter((userId) => userId !== actor.userId),
        'A support request has a new reply',
        id,
      );
    }
  }

  async update(actor: Principal, id: string, input: SupportUpdateInput, meta: RequestMeta) {
    const { row, manage } = await this.find(actor, id);
    if (!manage) throw new NotFoundException('Ticket not found.');
    if (input.assigneeId && input.assigneeId !== row.assigneeId) {
      const handlers = await this.handlers(row);
      if (!handlers.some((user) => user.id === input.assigneeId)) {
        throw invalid('assigneeId', 'Choose someone who handles this ticket.');
      }
    }
    const changes = [
      input.status !== row.status && `Status: ${row.status} to ${input.status}`,
      input.priority !== row.priority && `Priority: ${row.priority} to ${input.priority}`,
      input.assigneeId !== row.assigneeId && (input.assigneeId ? 'Assigned' : 'Assignment removed'),
    ].filter(Boolean);
    if (!changes.length) return;
    await this.prisma.$transaction(async (tx) => {
      await this.change(tx, id, input.version, {
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId,
      });
      await tx.supportTicketEntry.create({
        data: { ticketId: id, userId: actor.userId, kind: 'CHANGE', message: changes.join('. ') },
      });
      await this.record(actor, 'support.ticket_updated', row, meta, tx);
    });
    if (input.status !== row.status && row.userId !== actor.userId) {
      await this.notify([row.userId], 'Your support request has been updated', id);
    }
  }

  async escalate(actor: Principal, id: string, input: SupportEscalateInput, meta: RequestMeta) {
    const { row, manage } = await this.find(actor, id);
    if (!manage || !actor.scope.organizationId) {
      throw new NotFoundException('Ticket not found.');
    }
    if (row.escalatedAt) {
      throw new ConflictException({
        code: 'ALREADY_ESCALATED',
        message: 'The platform team already has this ticket.',
      });
    }
    const escalatedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.change(tx, id, input.version, { escalatedAt, assigneeId: null });
      await tx.supportTicketEntry.create({
        data: { ticketId: id, userId: actor.userId, kind: 'ESCALATION', message: input.reason },
      });
      await this.record(actor, 'support.ticket_escalated', row, meta, tx);
    });
    const handlers = await this.handlers({ ...row, escalatedAt });
    await this.notify(
      handlers.map((user) => user.id),
      'A support request was passed to the platform team',
      id,
    );
  }

  async close(actor: Principal, id: string, input: SupportCloseInput, meta: RequestMeta) {
    const { row } = await this.find(actor, id);
    if (row.userId !== actor.userId) throw new NotFoundException('Ticket not found.');
    await this.prisma.$transaction(async (tx) => {
      await this.change(tx, id, input.version, { status: 'CLOSED' });
      await tx.supportTicketEntry.create({
        data: {
          ticketId: id,
          userId: actor.userId,
          kind: 'CHANGE',
          message: 'Closed by the person who raised it',
        },
      });
      await this.record(actor, 'support.ticket_closed', row, meta, tx);
    });
  }
}
