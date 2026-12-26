/** Staff side of family access: who may see what, and what is published or shared. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type {
  FamilyLinkEntry,
  FamilyLinkResult,
  FamilyOptions,
  FamilyUpdateEntry,
  ShareableDocument,
} from '@carenest/types';
import type {
  CreateFamilyLinkInput,
  CreateFamilyUpdateInput,
  EditFamilyUpdateInput,
  FamilyLinkQuery,
  FamilyUpdateQuery,
  UpdateFamilyLinkInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CredentialService } from '../auth/credential.service.js';
import { PasswordService } from '../auth/password.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { documentCategories, ENDED, placeFilter, residentScope } from '../residents/access.js';
import { lock, organizationOf } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { SubscriptionLimits } from '../subscriptions/limits.js';
import { FamilyAccess, hasExpired } from './access.js';

const linkInclude = {
  resident: { select: { ...named.select, facility: { select: { timezone: true } } } },
  user: { select: { id: true, email: true, firstName: true, lastName: true, status: true } },
} satisfies Prisma.FamilyLinkInclude;

const updateInclude = {
  resident: { select: named.select },
  document: { select: { id: true, title: true } },
} satisfies Prisma.FamilyUpdateInclude;

@Injectable()
export class FamilyStaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly family: FamilyAccess,
    private readonly passwords: PasswordService,
    private readonly credentials: CredentialService,
    private readonly limits: SubscriptionLimits,
    private readonly notifications: NotificationsService,
  ) {}

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(actor, action, resourceType, id, place, meta, tx, metadata, 'FAMILY');
  }

  /** A resident of the caller's place; caregivers only those assigned to them. */
  private async resident(db: Prisma.TransactionClient, actor: Principal, id: string) {
    const row = await db.resident.findFirst({ where: { AND: [{ id }, residentScope(actor)] } });
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  // Links

  async options(actor: Principal): Promise<FamilyOptions> {
    const organizationId = organizationOf(actor);
    const [residents, accounts] = await Promise.all([
      this.prisma.resident.findMany({
        where: { AND: [placeFilter(actor), { status: { not: 'ARCHIVED' } }] },
        select: named.select,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 2000,
      }),
      this.prisma.user.findMany({
        where: { assignments: { some: { organizationId, roleKey: 'GUEST' } } },
        select: { ...named.select, email: true },
        orderBy: { firstName: 'asc' },
        take: 1000,
      }),
    ]);
    const ids = residents.map((row) => row.id);
    const [sharing, photographs] = await Promise.all([
      this.family.consents(ids, 'INFORMATION_SHARING'),
      this.family.consents(ids, 'PHOTOGRAPHY'),
    ]);
    return {
      residents: residents.map((row) => ({
        ...residentName(row),
        sharingConsent: sharing.has(row.id),
        photoConsent: photographs.has(row.id),
      })),
      accounts: accounts.map((row) => ({ ...residentName(row), email: row.email })),
    };
  }

  async links(actor: Principal, query: FamilyLinkQuery) {
    const where: Prisma.FamilyLinkWhereInput = {
      resident: placeFilter(actor),
      residentId: query.residentId,
      ...(query.search
        ? {
            OR: [
              { user: { email: contains(query.search) } },
              { user: { lastName: contains(query.search) } },
              { resident: { lastName: contains(query.search) } },
              { resident: { firstName: contains(query.search) } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.familyLink.findMany({
        where,
        include: linkInclude,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.familyLink.count({ where }),
    ]);
    const sharing = await this.family.consents(
      rows.map((row) => row.residentId),
      'INFORMATION_SHARING',
    );
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.createdById, ...(row.revokedById ? [row.revokedById] : [])]),
    );
    const items: FamilyLinkEntry[] = rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      account: {
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`,
        email: row.user.email,
        status: row.user.status,
      },
      relationship: row.relationship,
      basis: row.basis,
      basisNote: row.basisNote,
      scopes: row.scopes,
      expiresOn: row.expiresOn ? fromDate(row.expiresOn) : null,
      expired: hasExpired(row),
      status: row.status,
      effective:
        row.status === 'ACTIVE' &&
        !hasExpired(row) &&
        (row.basis === 'LEGAL_AUTHORITY' || sharing.has(row.residentId)),
      createdBy: names(row.createdById),
      createdAt: row.createdAt.toISOString(),
      revoked:
        row.revokedById && row.revokedAt
          ? {
              by: names(row.revokedById),
              at: row.revokedAt.toISOString(),
              reason: row.revokeReason ?? '',
            }
          : null,
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  private async assertBasis(
    tx: Prisma.TransactionClient,
    residentId: string,
    input: { basis: string; scopes: string[] },
  ) {
    if (
      input.basis === 'RESIDENT_CONSENT' &&
      !(await this.family.consents([residentId], 'INFORMATION_SHARING', tx)).has(residentId)
    ) {
      throw rule('CONSENT_REQUIRED', 'Record the resident’s consent to information sharing first.');
    }
    if (
      input.scopes.includes('PHOTOS') &&
      !(await this.family.consents([residentId], 'PHOTOGRAPHY', tx)).has(residentId)
    ) {
      throw rule('PHOTO_CONSENT_REQUIRED', 'Record the resident’s consent to photographs first.');
    }
  }

  async createLink(
    actor: Principal,
    input: CreateFamilyLinkInput,
    meta: RequestMeta,
  ): Promise<FamilyLinkResult> {
    const organizationId = organizationOf(actor);
    const temporaryPassword = input.userId ? null : this.passwords.temporary();
    const passwordHash = temporaryPassword ? await this.passwords.hash(temporaryPassword) : null;
    const result = await this.prisma.$transaction(async (tx) => {
      const resident = await this.resident(tx, actor, input.residentId);
      await lock(tx, `family.${resident.id}`);
      await this.assertBasis(tx, resident.id, input);
      let userId = input.userId ?? null;
      let created: { id: string; email: string; firstName: string } | null = null;
      if (userId) {
        const account = await tx.user.findFirst({
          where: { id: userId, assignments: { some: { organizationId, roleKey: 'GUEST' } } },
        });
        if (!account) throw invalid('userId', 'Choose a family account.');
      } else {
        const email = input.email!.toLowerCase();
        if (await tx.user.findUnique({ where: { email } })) {
          throw new ConflictException({
            code: 'EMAIL_IN_USE',
            message: 'An account already uses that email address.',
          });
        }
        await this.limits.assertCanAdd(tx, organizationId, 'users');
        created = await tx.user.create({
          data: {
            email,
            firstName: input.firstName!,
            lastName: input.lastName!,
            passwordHash: passwordHash!,
            mustChangePassword: true,
            assignments: {
              create: {
                isPrimary: true,
                roleKey: 'GUEST',
                organizationId,
                facilityId: resident.facilityId,
              },
            },
          },
          select: { id: true, email: true, firstName: true },
        });
        userId = created.id;
      }
      if (
        await tx.familyLink.findFirst({
          where: { userId, residentId: resident.id, status: 'ACTIVE' },
        })
      ) {
        throw rule('ALREADY_LINKED', 'That account already has access for this resident.');
      }
      const link = await tx.familyLink.create({
        data: {
          organizationId,
          userId,
          residentId: resident.id,
          relationship: input.relationship,
          basis: input.basis,
          basisNote: input.basisNote ?? null,
          scopes: [...new Set(input.scopes)],
          expiresOn: input.expiresOn ? toDate(input.expiresOn) : null,
          createdById: actor.userId,
        },
      });
      await this.record(
        actor,
        'family.access_granted',
        'family_link',
        link.id,
        resident,
        meta,
        tx,
        {
          residentId: resident.id,
          basis: input.basis,
        },
      );
      return { id: link.id, created };
    });
    if (result.created) await this.credentials.issueLink(result.created, 'EMAIL_VERIFICATION');
    return { id: result.id, temporaryPassword: result.created ? temporaryPassword : null };
  }

  private async link(tx: Prisma.TransactionClient, actor: Principal, id: string, version: number) {
    const row = await tx.familyLink.findFirst({
      where: { id, resident: placeFilter(actor) },
      include: { resident: true },
    });
    if (!row) throw new NotFoundException('Family access not found.');
    await lock(tx, `family.${row.residentId}`);
    if (row.version !== version) throw new ConflictException(versionConflict());
    if (row.status !== 'ACTIVE') throw rule('REVOKED', 'That access has been revoked.');
    return row;
  }

  async updateLink(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateFamilyLinkInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.link(tx, actor, id, version);
      await this.assertBasis(tx, row.residentId, input);
      const changed = await tx.familyLink.updateMany({
        where: { id, version },
        data: {
          ...input,
          basisNote: input.basisNote ?? null,
          scopes: [...new Set(input.scopes)],
          expiresOn: input.expiresOn ? toDate(input.expiresOn) : null,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'family.access_changed', 'family_link', id, row.resident, meta, tx, {
        scopes: input.scopes.join(','),
      });
    });
  }

  async revokeLink(
    actor: Principal,
    id: string,
    version: number,
    reason: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.link(tx, actor, id, version);
      await tx.familyLink.update({
        where: { id },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revokedById: actor.userId,
          revokeReason: reason,
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'family.access_revoked', 'family_link', id, row.resident, meta, tx);
    });
  }

  // Updates

  async updates(actor: Principal, query: FamilyUpdateQuery) {
    const where: Prisma.FamilyUpdateWhereInput = {
      resident: residentScope(actor),
      status: query.status,
      residentId: query.residentId,
      ...(query.search ? { title: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.familyUpdate.findMany({
        where,
        include: updateInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.familyUpdate.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.authorId, ...(row.publishedById ? [row.publishedById] : [])]),
    );
    const items: FamilyUpdateEntry[] = rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      kind: row.kind,
      title: row.title,
      body: row.body,
      photo: row.document ? { documentId: row.document.id, title: row.document.title } : null,
      status: row.status,
      author: names(row.authorId),
      authoredByMe: row.authorId === actor.userId,
      publishedBy: row.publishedById ? names(row.publishedById) : null,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      withdrawnNote: row.withdrawnNote,
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  /** Residents the caller may write about, without opening their records. */
  async writableResidents(actor: Principal) {
    const rows = await this.prisma.resident.findMany({
      where: { AND: [residentScope(actor), { status: { notIn: [...ENDED, 'ARCHIVED'] } }] },
      select: named.select,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 2000,
    });
    return rows.map(residentName);
  }

  /** Photographs of a resident that may accompany an update. */
  async photographs(actor: Principal, residentId: string) {
    await this.resident(this.prisma, actor, residentId);
    const consent = await this.family.consents([residentId], 'PHOTOGRAPHY');
    if (!consent.has(residentId)) return [];
    return this.prisma.residentDocument.findMany({
      where: { residentId, category: 'PHOTOGRAPH', archivedAt: null },
      select: { id: true, title: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private async assertPhoto(
    tx: Prisma.TransactionClient,
    residentId: string,
    input: { kind: string; documentId?: string | null },
  ) {
    if (input.kind === 'PHOTOS' && !input.documentId) {
      throw invalid('documentId', 'Choose a photograph.');
    }
    if (!input.documentId) return;
    if (input.kind !== 'PHOTOS') {
      throw invalid('documentId', 'Photographs are shared as a photograph update.');
    }
    const found = await tx.residentDocument.count({
      where: { id: input.documentId, residentId, category: 'PHOTOGRAPH', archivedAt: null },
    });
    if (!found) throw invalid('documentId', 'Choose a photograph of this resident.');
    if (!(await this.family.consents([residentId], 'PHOTOGRAPHY', tx)).has(residentId)) {
      throw rule('PHOTO_CONSENT_REQUIRED', 'The resident has not consented to photographs.');
    }
  }

  async draft(actor: Principal, input: CreateFamilyUpdateInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const resident = await this.resident(tx, actor, input.residentId);
      if ((ENDED as readonly string[]).includes(resident.status)) {
        throw rule('RESIDENCY_ENDED', 'This residency has ended.');
      }
      await this.assertPhoto(tx, resident.id, input);
      const row = await tx.familyUpdate.create({
        data: { ...input, documentId: input.documentId ?? null, authorId: actor.userId },
      });
      await this.record(
        actor,
        'family.update_drafted',
        'family_update',
        row.id,
        resident,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  private async update(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
  ) {
    const row = await tx.familyUpdate.findFirst({
      where: { id, resident: residentScope(actor) },
      include: { resident: true },
    });
    if (!row) throw new NotFoundException('Update not found.');
    await lock(tx, `family_update.${id}`);
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  async edit(
    actor: Principal,
    id: string,
    { version, ...input }: EditFamilyUpdateInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.update(tx, actor, id, version);
      if (row.status !== 'DRAFT') throw rule('NOT_DRAFT', 'Only a draft can be edited.');
      if (row.authorId !== actor.userId) {
        throw new ForbiddenException({
          code: 'NOT_AUTHOR',
          message: 'Only the author edits a draft.',
        });
      }
      await this.assertPhoto(tx, row.residentId, input);
      await tx.familyUpdate.update({
        where: { id },
        data: { ...input, documentId: input.documentId ?? null, version: { increment: 1 } },
      });
      await this.record(actor, 'family.update_edited', 'family_update', id, row.resident, meta, tx);
    });
  }

  async publish(actor: Principal, id: string, version: number, meta: RequestMeta) {
    const published = await this.prisma.$transaction(async (tx) => {
      const row = await this.update(tx, actor, id, version);
      if (row.status !== 'DRAFT') throw rule('NOT_DRAFT', 'Only a draft can be published.');
      if (row.authorId === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must publish an update you wrote.',
        });
      }
      // Health news is released only by someone who writes clinical records.
      if (row.kind === 'HEALTH' && !actor.permissions.has('clinical_notes.create' as Permission)) {
        throw new ForbiddenException({
          code: 'CLINICAL_APPROVAL_REQUIRED',
          message: 'A nurse or doctor must publish a health update.',
        });
      }
      await this.assertPhoto(tx, row.residentId, row);
      await tx.familyUpdate.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          publishedById: actor.userId,
          publishedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'family.update_published',
        'family_update',
        id,
        row.resident,
        meta,
        tx,
        { kind: row.kind },
      );
      return row;
    });
    await this.notifications.send({
      userIds: await this.family.relativesOf(published.residentId, published.kind),
      category: 'FAMILY_UPDATE',
      title: 'A new update has been shared with you',
      path: `family/${published.residentId}`,
    });
  }

  /** Takes a published update out of view, or discards a draft. */
  async withdraw(actor: Principal, id: string, version: number, note: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.update(tx, actor, id, version);
      if (row.status === 'WITHDRAWN') throw rule('WITHDRAWN', 'That update was withdrawn.');
      const own = row.status === 'DRAFT' && row.authorId === actor.userId;
      if (!own && !actor.permissions.has('family_updates.publish')) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Your role cannot withdraw this update.',
        });
      }
      await tx.familyUpdate.update({
        where: { id },
        data: {
          status: 'WITHDRAWN',
          withdrawnById: actor.userId,
          withdrawnNote: note,
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'family.update_withdrawn',
        'family_update',
        id,
        row.resident,
        meta,
        tx,
      );
    });
  }

  // Document sharing

  async documents(actor: Principal, residentId: string): Promise<ShareableDocument[]> {
    await this.resident(this.prisma, actor, residentId);
    const rows = await this.prisma.residentDocument.findMany({
      where: { residentId, archivedAt: null, category: { in: documentCategories(actor) } },
      include: { documentShares: { where: { revokedAt: null } } },
      orderBy: { createdAt: 'desc' },
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => row.documentShares.map((share) => share.sharedById)),
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      createdAt: row.createdAt.toISOString(),
      shared: row.documentShares[0]
        ? {
            by: names(row.documentShares[0].sharedById),
            at: row.documentShares[0].sharedAt.toISOString(),
          }
        : null,
    }));
  }

  /** A document in a category the caller may open, belonging to a resident in reach. */
  private async document(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const row = await tx.residentDocument.findFirst({
      where: {
        id,
        archivedAt: null,
        category: { in: documentCategories(actor) },
        resident: residentScope(actor),
      },
      include: { resident: true },
    });
    if (!row?.resident) throw new NotFoundException('Document not found.');
    await lock(tx, `share.${id}`);
    return { ...row, resident: row.resident };
  }

  async share(actor: Principal, documentId: string, meta: RequestMeta) {
    const shared = await this.prisma.$transaction(async (tx) => {
      const row = await this.document(tx, actor, documentId);
      if (
        row.category === 'PHOTOGRAPH' &&
        !(await this.family.consents([row.resident.id], 'PHOTOGRAPHY', tx)).has(row.resident.id)
      ) {
        throw rule('PHOTO_CONSENT_REQUIRED', 'The resident has not consented to photographs.');
      }
      if (await tx.documentShare.findFirst({ where: { documentId, revokedAt: null } })) {
        throw rule('ALREADY_SHARED', 'That document is already shared.');
      }
      await tx.documentShare.create({ data: { documentId, sharedById: actor.userId } });
      await this.record(
        actor,
        'family.document_shared',
        'document',
        documentId,
        row.resident,
        meta,
        tx,
        { category: row.category },
      );
      return row;
    });
    await this.notifications.send({
      userIds: await this.family.relativesOf(shared.resident.id, 'DOCUMENTS'),
      category: 'DOCUMENT',
      title: 'A document has been shared with you',
      path: `family/${shared.resident.id}`,
    });
  }

  async unshare(actor: Principal, documentId: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.document(tx, actor, documentId);
      const changed = await tx.documentShare.updateMany({
        where: { documentId, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: actor.userId },
      });
      if (!changed.count) throw rule('NOT_SHARED', 'That document is not shared.');
      await this.record(
        actor,
        'family.document_unshared',
        'document',
        documentId,
        row.resident,
        meta,
        tx,
      );
    });
  }
}
