/** Enquiries, feedback, service requests and complaints from families, and the answers. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { FamilyRequestEntry } from '@carenest/types';
import type {
  FamilyReplyInput,
  FamilyRequestInput,
  FamilyRequestQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { placeFilter } from '../residents/access.js';
import { lock } from '../residents/facility.js';
import { namesOf } from '../residents/records.js';
import { FamilyAccess } from './access.js';

const include = {
  resident: { select: { ...named.select, facilityId: true } },
  replies: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.FamilyRequestInclude;

@Injectable()
export class FamilyRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly family: FamilyAccess,
    private readonly staff: StaffDirectory,
    private readonly notifications: NotificationsService,
  ) {}

  private handles(actor: Principal) {
    return actor.permissions.has('family_requests.handle');
  }

  /** Staff see their place's requests; family members their own, while they still have access. */
  private async scope(actor: Principal): Promise<Prisma.FamilyRequestWhereInput> {
    if (this.handles(actor)) return { resident: placeFilter(actor) };
    const links = await this.family.links(actor);
    return { userId: actor.userId, residentId: { in: links.map((link) => link.residentId) } };
  }

  async list(actor: Principal, query: FamilyRequestQuery) {
    const where: Prisma.FamilyRequestWhereInput = {
      AND: [
        await this.scope(actor),
        { status: query.status },
        query.search ? { subject: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.familyRequest.findMany({
        where,
        include,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.familyRequest.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.userId, ...row.replies.map((reply) => reply.userId)]),
    );
    const items: FamilyRequestEntry[] = rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      from: names(row.userId),
      kind: row.kind,
      subject: row.subject,
      message: row.message,
      status: row.status,
      replies: row.replies.map((reply) => ({
        id: reply.id,
        by: names(reply.userId),
        mine: reply.userId === actor.userId,
        message: reply.message,
        at: reply.createdAt.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  private async tellStaff(place: { organizationId: string; facilityId: string }) {
    const handlers = await this.prisma.user.findMany({
      where: this.staff.where(place.organizationId, place.facilityId, 'family_requests.handle'),
      select: { id: true },
      take: 30,
    });
    await this.notifications.send({
      userIds: handlers.map((row) => row.id),
      category: 'REQUEST',
      title: 'A family request is waiting',
      path: 'family-requests',
    });
  }

  async create(actor: Principal, input: FamilyRequestInput, meta: RequestMeta) {
    const link = (await this.family.links(actor)).find((l) => l.residentId === input.residentId);
    if (!link) throw invalid('residentId', 'Choose your relative.');
    const place = {
      organizationId: link.organizationId,
      facilityId: link.resident.facilityId,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.familyRequest.create({
        data: { ...input, organizationId: link.organizationId, userId: actor.userId },
      });
      await this.access.record(
        actor,
        'family.request_sent',
        'family_request',
        created.id,
        place,
        meta,
        tx,
        undefined,
        'FAMILY',
      );
      return created;
    });
    await this.tellStaff(place);
    return { id: row.id };
  }

  async reply(actor: Principal, id: string, input: FamilyReplyInput, meta: RequestMeta) {
    const scope = await this.scope(actor);
    const handles = this.handles(actor);
    const row = await this.prisma.$transaction(async (tx) => {
      const found = await tx.familyRequest.findFirst({
        where: { AND: [{ id }, scope] },
        include: { resident: true },
      });
      if (!found) throw new NotFoundException('Request not found.');
      await lock(tx, `family_request.${id}`);
      if (found.version !== input.version) throw new ConflictException(versionConflict());
      await tx.familyRequestReply.create({
        data: { requestId: id, userId: actor.userId, message: input.message },
      });
      await tx.familyRequest.update({
        where: { id },
        data: {
          // A family member writing again reopens a resolved matter.
          status: handles
            ? (input.status ?? 'IN_PROGRESS')
            : found.status === 'RESOLVED'
              ? 'OPEN'
              : found.status,
          version: { increment: 1 },
        },
      });
      await this.access.record(
        actor,
        'family.request_replied',
        'family_request',
        id,
        found.resident,
        meta,
        tx,
        undefined,
        'FAMILY',
      );
      return found;
    });
    if (handles) {
      await this.notifications.send({
        userIds: [row.userId],
        category: 'REQUEST',
        title: 'Your request has a reply',
        path: 'requests',
      });
    } else {
      await this.tellStaff(row.resident);
    }
  }
}
