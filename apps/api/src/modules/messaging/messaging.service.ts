/**
 * Conversations between colleagues, and between staff and a resident's family. Membership is
 * checked on every request, and a family member also needs a link that is still in force.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ROLE_DETAILS, type Role } from '@carenest/permissions';
import type {
  ConversationDetail,
  ConversationEntry,
  MessageEntry,
  MessagingOptions,
} from '@carenest/types';
import type { PaginationQuery, StartConversationInput } from '@carenest/validation';
import { randomUUID } from 'node:crypto';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { named, residentName, rule } from '../care/common.js';
import { inspectFile } from '../documents/files.js';
import { FamilyAccess } from '../family/access.js';
import { invalid } from '../hr/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { placeFilter } from '../residents/access.js';
import { organizationOf } from '../residents/facility.js';
import { namesOf } from '../residents/records.js';

const PAGE = 50;
const roleLabel = (key: string) => ROLE_DETAILS[key as Role]?.label ?? key;

export interface Attachment {
  originalname: string;
  buffer: Buffer;
}

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly staff: StaffDirectory,
    private readonly family: FamilyAccess,
  ) {}

  private isFamily(actor: Principal) {
    return actor.role === 'GUEST';
  }

  /** Colleagues the caller may write to: the same organization and an overlapping facility. */
  private colleagues(actor: Principal): Prisma.UserWhereInput {
    const organizationId = organizationOf(actor);
    const { facilityId } = actor.scope;
    return {
      status: 'ACTIVE',
      id: { not: actor.userId },
      assignments: {
        some: {
          organizationId,
          roleKey: { not: 'GUEST' },
          ...(facilityId ? { OR: [{ facilityId: null }, { facilityId }] } : {}),
        },
      },
    };
  }

  async options(actor: Principal): Promise<MessagingOptions> {
    const organizationId = organizationOf(actor);
    if (this.isFamily(actor)) {
      const links = await this.family.links(actor);
      return {
        people: [],
        departments: [],
        residents: links.map((link) => residentName(link.resident)),
      };
    }
    const { facilityId } = actor.scope;
    const [people, departments, residents] = await Promise.all([
      this.prisma.user.findMany({
        where: this.colleagues(actor),
        select: {
          ...named.select,
          assignments: { where: { organizationId }, select: { roleKey: true }, take: 1 },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 1000,
      }),
      this.prisma.department.findMany({
        where: { organizationId, status: 'ACTIVE', ...(facilityId ? { facilityId } : {}) },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      actor.permissions.has('family_requests.handle')
        ? this.prisma.resident.findMany({
            where: {
              AND: [placeFilter(actor), { familyLinks: { some: { status: 'ACTIVE' } } }],
            },
            select: named.select,
            orderBy: { lastName: 'asc' },
          })
        : [],
    ]);
    return {
      people: people.map((row) => ({
        ...residentName(row),
        role: roleLabel(row.assignments[0]?.roleKey ?? ''),
      })),
      departments,
      residents: residents.map(residentName),
    };
  }

  /** Conversations the caller belongs to and may still open. */
  private async scope(actor: Principal): Promise<Prisma.ConversationWhereInput> {
    const where: Prisma.ConversationWhereInput = {
      organizationId: organizationOf(actor),
      members: { some: { userId: actor.userId, leftAt: null } },
    };
    if (!this.isFamily(actor)) return where;
    const links = await this.family.links(actor);
    return {
      ...where,
      kind: 'FAMILY',
      residentId: { in: links.map((link) => link.residentId) },
    };
  }

  async list(actor: Principal, query: PaginationQuery) {
    const where: Prisma.ConversationWhereInput = {
      AND: [
        await this.scope(actor),
        query.search
          ? {
              OR: [
                { title: contains(query.search) },
                { messages: { some: { body: contains(query.search) } } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where,
        include: {
          resident: named,
          members: { where: { leftAt: null } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.conversation.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => row.members.map((member) => member.userId)),
    );
    const items: ConversationEntry[] = await Promise.all(
      rows.map(async (row) => {
        const mine = row.members.find((member) => member.userId === actor.userId);
        const last = row.messages[0];
        const others = row.members.filter((member) => member.userId !== actor.userId);
        return {
          id: row.id,
          kind: row.kind,
          title:
            row.kind === 'DIRECT'
              ? others.map((member) => names(member.userId)).join(', ') || row.title
              : row.title,
          resident: row.resident ? residentName(row.resident) : null,
          members: row.members.map((member) => names(member.userId)),
          lastMessage: last
            ? {
                by: names(last.senderId),
                body: (last.body || last.fileName || '').slice(0, 160),
                at: last.createdAt.toISOString(),
              }
            : null,
          unread: await this.prisma.message.count({
            where: {
              conversationId: row.id,
              senderId: { not: actor.userId },
              createdAt: mine?.lastReadAt ? { gt: mine.lastReadAt } : undefined,
            },
          }),
        };
      }),
    );
    return new Page(items, total, query);
  }

  private async find(actor: Principal, id: string) {
    const row = await this.prisma.conversation.findFirst({
      where: { AND: [{ id }, await this.scope(actor)] },
      include: { resident: named, members: { where: { leftAt: null } } },
    });
    if (!row) throw new NotFoundException('Conversation not found.');
    return row;
  }

  async detail(actor: Principal, id: string, before?: string): Promise<ConversationDetail> {
    const row = await this.find(actor, id);
    const messages = await this.prisma.message.findMany({
      where: {
        conversationId: id,
        ...(before ? { createdAt: { lt: new Date(before) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: PAGE + 1,
    });
    const shown = messages.slice(0, PAGE).reverse();
    const names = await namesOf(this.prisma, [
      ...row.members.map((member) => member.userId),
      ...shown.map((message) => message.senderId),
    ]);
    // Opening a conversation is what marks it read.
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: actor.userId } },
      data: { lastReadAt: new Date() },
    });
    await this.notifications.seen(actor.userId, `messages/${id}`);
    const others = row.members.filter((member) => member.userId !== actor.userId);
    return {
      id: row.id,
      kind: row.kind,
      title:
        row.kind === 'DIRECT'
          ? others.map((member) => names(member.userId)).join(', ') || row.title
          : row.title,
      resident: row.resident ? residentName(row.resident) : null,
      members: row.members.map((member) => ({
        id: member.userId,
        name: names(member.userId),
        readAt: member.lastReadAt?.toISOString() ?? null,
      })),
      messages: shown.map((message): MessageEntry => ({
        id: message.id,
        by: names(message.senderId),
        mine: message.senderId === actor.userId,
        body: message.body,
        file: message.fileName ? { name: message.fileName, sizeBytes: message.sizeBytes! } : null,
        at: message.createdAt.toISOString(),
      })),
      earlier: messages.length > PAGE,
    };
  }

  /** Who a new conversation includes, checked against what the caller may start. */
  private async members(actor: Principal, input: StartConversationInput) {
    const organizationId = organizationOf(actor);
    if (this.isFamily(actor)) {
      if (input.kind !== 'FAMILY') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'You can write to the care team about your relative.',
        });
      }
      const link = (await this.family.links(actor)).find(
        (row) => row.residentId === input.residentId,
      );
      if (!link) throw invalid('residentId', 'Choose your relative.');
      const handlers = await this.prisma.user.findMany({
        where: this.staff.where(organizationId, link.resident.facilityId, 'family_requests.handle'),
        select: { id: true },
        take: 30,
      });
      return {
        ids: handlers.map((row) => row.id),
        residentId: link.residentId,
        departmentId: null,
        title: input.title || `Family of ${residentName(link.resident).name}`,
      };
    }
    const chosen = [...new Set(input.memberIds)].filter((id) => id !== actor.userId);
    const colleagues = await this.prisma.user.findMany({
      where: { AND: [{ id: { in: chosen } }, this.colleagues(actor)] },
      select: { id: true },
    });
    if (colleagues.length !== chosen.length) {
      throw invalid('memberIds', 'Choose colleagues you work with.');
    }
    if (input.kind === 'FAMILY') {
      if (!actor.permissions.has('family_requests.handle')) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Your role does not write to families.',
        });
      }
      const resident = await this.prisma.resident.findFirst({
        where: { AND: [{ id: input.residentId! }, placeFilter(actor)] },
      });
      if (!resident) throw invalid('residentId', 'Choose a resident.');
      const relatives = await this.family.relativesOf(resident.id);
      if (relatives.length === 0) {
        throw rule('NO_FAMILY_ACCESS', 'No family member has access for this resident.');
      }
      return {
        ids: [...chosen, ...relatives],
        residentId: resident.id,
        departmentId: null,
        title: input.title || `Family of ${residentName(resident).name}`,
      };
    }
    if (input.kind === 'DEPARTMENT') {
      const department = await this.prisma.department.findFirst({
        where: {
          id: input.departmentId!,
          organizationId,
          ...(actor.scope.facilityId ? { facilityId: actor.scope.facilityId } : {}),
        },
        include: {
          employees: { where: { status: { in: ['ACTIVE', 'ONBOARDING'] } } },
        },
      });
      if (!department) throw invalid('departmentId', 'Choose a department.');
      const ids = department.employees
        .map((employee) => employee.userId)
        .filter((id) => id !== actor.userId);
      if (ids.length === 0) throw rule('EMPTY_DEPARTMENT', 'Nobody is in that department yet.');
      return {
        ids,
        residentId: null,
        departmentId: department.id,
        title: input.title || department.name,
      };
    }
    return {
      ids: chosen,
      residentId: null,
      departmentId: null,
      title: input.title || 'Direct message',
    };
  }

  async start(actor: Principal, input: StartConversationInput, meta: RequestMeta) {
    const { ids, title, residentId, departmentId } = await this.members(actor, input);
    if (ids.length === 0) throw rule('NO_RECIPIENT', 'There is nobody to write to.');
    const organizationId = organizationOf(actor);
    // A direct conversation between two people is reused.
    const existing =
      input.kind === 'DIRECT'
        ? await this.prisma.conversation.findFirst({
            where: {
              organizationId,
              kind: 'DIRECT',
              AND: [actor.userId, ids[0]!].map((userId) => ({
                members: { some: { userId, leftAt: null } },
              })),
            },
          })
        : null;
    const id = existing?.id ?? randomUUID();
    await this.prisma.$transaction(async (tx) => {
      if (!existing) {
        await tx.conversation.create({
          data: {
            id,
            organizationId,
            kind: input.kind,
            title,
            residentId,
            departmentId,
            createdById: actor.userId,
            members: {
              create: [...new Set([actor.userId, ...ids])].map((userId) => ({ userId })),
            },
          },
        });
        await this.audit.record(
          {
            category: 'COMMUNICATION',
            action: 'conversation.started',
            resourceType: 'conversation',
            resourceId: id,
            ...this.audit.actor(actor),
            organizationId,
            facilityId: actor.scope.facilityId,
            metadata: { kind: input.kind },
          },
          meta,
          tx,
        );
      }
      await this.write(tx, actor, id, { body: input.message });
    });
    await this.announce(actor, id);
    return { id };
  }

  private async write(
    tx: Prisma.TransactionClient,
    actor: Principal,
    conversationId: string,
    message: {
      body: string;
      fileName?: string;
      mimeType?: string;
      sizeBytes?: number;
      storageKey?: string;
    },
  ) {
    const row = await tx.message.create({
      data: { ...message, conversationId, senderId: actor.userId },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: row.createdAt },
    });
    await tx.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId: actor.userId } },
      data: { lastReadAt: row.createdAt },
    });
    return row;
  }

  /** Tells the other members, once until they have looked. */
  private async announce(actor: Principal, id: string) {
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId: id, leftAt: null, userId: { not: actor.userId } },
      select: { userId: true },
    });
    const path = `messages/${id}`;
    let ids = members.map((member) => member.userId);
    const conversation = await this.prisma.conversation.findUniqueOrThrow({ where: { id } });
    if (conversation.residentId) {
      // A relative whose access has ended hears nothing more.
      const [relatives, families] = await Promise.all([
        this.family.relativesOf(conversation.residentId),
        this.prisma.userRole.findMany({
          where: { userId: { in: ids }, roleKey: 'GUEST' },
          select: { userId: true },
        }),
      ]);
      const ended = new Set(
        families.map((row) => row.userId).filter((userId) => !relatives.includes(userId)),
      );
      ids = ids.filter((userId) => !ended.has(userId));
    }
    const waiting = await this.notifications.pending(ids, path);
    await this.notifications.send({
      userIds: ids.filter((userId) => !waiting.has(userId)),
      category: 'MESSAGE',
      title: 'You have a new message',
      path,
    });
  }

  async send(actor: Principal, id: string, body: string) {
    await this.find(actor, id);
    const row = await this.prisma.$transaction((tx) => this.write(tx, actor, id, { body }));
    await this.announce(actor, id);
    return { id: row.id };
  }

  async attach(actor: Principal, id: string, body: string, file: Attachment) {
    await this.find(actor, id);
    const { fileName, mimeType } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    const storageKey = `messages/${organizationOf(actor)}/${randomUUID()}`;
    await this.store(() => this.storage.put(storageKey, file.buffer, mimeType));
    try {
      const row = await this.prisma.$transaction((tx) =>
        this.write(tx, actor, id, {
          body,
          fileName,
          mimeType,
          sizeBytes: file.buffer.length,
          storageKey,
        }),
      );
      await this.announce(actor, id);
      return { id: row.id };
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async download(actor: Principal, conversationId: string, messageId: string) {
    await this.find(actor, conversationId);
    const row = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId, storageKey: { not: null } },
    });
    if (!row) throw new NotFoundException('File not found.');
    const stream = await this.store(() => this.storage.get(row.storageKey!));
    return { stream, fileName: row.fileName!, mimeType: row.mimeType!, size: row.sizeBytes! };
  }

  async leave(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (row.kind === 'DIRECT') {
      throw new ConflictException({
        code: 'CANNOT_LEAVE',
        message: 'A direct conversation cannot be left.',
      });
    }
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: actor.userId } },
      data: { leftAt: new Date() },
    });
  }

  private async store<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'File storage is unavailable. Try again shortly.',
      });
    }
  }
}
