/** The family portal: only what each link allows, and every view of a resident recorded. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FamilyOverview, FamilyResidentSummary } from '@carenest/types';
import type { FamilyVisitInput } from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { FamilyScope } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { todayIn } from '../accommodation/state.js';
import { CareAccess, residentName, rule } from '../care/common.js';
import { PaymentProviders } from '../finance/gateway.js';
import { money } from '../finance/ledger.js';
import { invalid } from '../hr/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts } from '../scheduling/time.js';
import { type EffectiveLink, FamilyAccess } from './access.js';

const summary = (link: EffectiveLink): FamilyResidentSummary => ({
  resident: residentName(link.resident),
  facility: link.resident.facility.name,
  relationship: link.relationship,
  scopes: link.effective,
});

@Injectable()
export class FamilyPortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: CareAccess,
    private readonly family: FamilyAccess,
    private readonly staff: StaffDirectory,
    private readonly providers: PaymentProviders,
    private readonly notifications: NotificationsService,
  ) {}

  async residents(actor: Principal): Promise<FamilyResidentSummary[]> {
    return (await this.family.links(actor)).map(summary);
  }

  /** A resident the caller is linked to. Anyone else does not exist. */
  private async link(actor: Principal, residentId: string, needs?: FamilyScope) {
    const link = (await this.family.links(actor)).find((row) => row.residentId === residentId);
    if (!link) throw new NotFoundException('Resident not found.');
    if (needs && !link.effective.includes(needs)) {
      throw new ForbiddenException({
        code: 'NOT_SHARED',
        message: 'This has not been shared with you.',
      });
    }
    return link;
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    link: EffectiveLink,
    meta: RequestMeta,
  ) {
    return this.access.record(
      actor,
      action,
      resourceType,
      id,
      { organizationId: link.organizationId, facilityId: link.resident.facilityId },
      meta,
      undefined,
      { residentId: link.residentId },
      'FAMILY',
    );
  }

  async overview(actor: Principal, residentId: string, meta: RequestMeta): Promise<FamilyOverview> {
    const link = await this.link(actor, residentId);
    const may = (scope: FamilyScope) => link.effective.includes(scope);
    const { timezone } = link.resident.facility;
    const today = todayIn(timezone);
    const kinds = (['WELLBEING', 'CARE', 'HEALTH', 'ACTIVITIES', 'PHOTOS'] as const).filter(may);
    const [updates, settings, consents] = await Promise.all([
      this.prisma.familyUpdate.findMany({
        where: { residentId, status: 'PUBLISHED', kind: { in: kinds } },
        orderBy: { publishedAt: 'desc' },
        take: 50,
      }),
      this.prisma.facilitySettings.findUnique({
        where: { facilityId: link.resident.facilityId },
      }),
      this.prisma.residentConsent.findMany({
        where: { residentId },
        distinct: ['type'],
        orderBy: [{ type: 'asc' }, { effectiveOn: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    const appointments = may('APPOINTMENTS')
      ? await this.prisma.appointment.findMany({
          // Staff meetings and private notes never appear: only the person's own bookings.
          where: { residentId, status: 'SCHEDULED', endsAt: { gte: new Date() } },
          orderBy: { startsAt: 'asc' },
          take: 20,
        })
      : null;
    const activities = may('ACTIVITIES')
      ? await this.prisma.activityParticipant.findMany({
          where: { residentId, status: { in: ['ENROLLED', 'ATTENDED'] } },
          include: { activity: true },
          orderBy: { activity: { activityDate: 'desc' } },
          take: 20,
        })
      : null;
    const consultations = may('APPOINTMENTS')
      ? await this.prisma.consultation.findMany({
          where: {
            residentId,
            invitedUserId: actor.userId,
            status: { in: ['SCHEDULED', 'WAITING', 'IN_PROGRESS'] },
          },
          orderBy: { startsAt: 'asc' },
          take: 20,
        })
      : null;
    const clinicians = await namesOf(
      this.prisma,
      consultations?.map((row) => row.clinicianId) ?? [],
    );
    const visits = may('VISITS')
      ? await this.prisma.visit.findMany({
          where: {
            residentId,
            visitDate: { gte: toDate(today) },
            // Other people's visits are not the caller's business.
            visitor: { userId: actor.userId },
          },
          orderBy: [{ visitDate: 'asc' }, { startTime: 'asc' }],
        })
      : null;
    const [invoices, payments] = may('BILLING')
      ? await this.prisma.$transaction([
          this.prisma.invoice.findMany({
            where: { residentId, status: 'ISSUED' },
            include: { lines: { orderBy: { position: 'asc' } } },
            orderBy: { issuedOn: 'desc' },
            take: 36,
          }),
          this.prisma.payment.findMany({
            where: { residentId, status: 'RECORDED' },
            orderBy: { receivedOn: 'desc' },
            take: 36,
          }),
        ])
      : [null, null];
    const documents = may('DOCUMENTS')
      ? await this.prisma.documentShare.findMany({
          where: { revokedAt: null, document: { residentId, archivedAt: null } },
          include: { document: true },
          orderBy: { sharedAt: 'desc' },
        })
      : null;
    await this.record(actor, 'family.viewed', 'resident', residentId, link, meta);
    await this.notifications.seen(actor.userId, `family/${residentId}`);
    return {
      ...summary(link),
      visitingHours: {
        from: settings?.visitingFrom ?? null,
        to: settings?.visitingTo ?? null,
      },
      updates: updates.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        body: row.body,
        photoId: row.documentId,
        publishedAt: row.publishedAt!.toISOString(),
      })),
      appointments:
        appointments?.map((row) => {
          const start = localParts(row.startsAt, timezone);
          return {
            id: row.id,
            title: row.title,
            date: start.date,
            time: start.time,
            location: row.location,
          };
        }) ?? null,
      activities:
        activities?.map((row) => ({
          title: row.activity.title,
          date: fromDate(row.activity.activityDate),
          startTime: row.activity.startTime,
          status: row.activity.status === 'CANCELLED' ? 'CANCELLED' : row.status,
        })) ?? null,
      consultations:
        consultations?.map((row) => {
          const start = localParts(row.startsAt, timezone);
          return {
            id: row.id,
            date: start.date,
            time: start.time,
            clinician: clinicians(row.clinicianId),
            status: row.status,
          };
        }) ?? null,
      visits:
        visits?.map((row) => ({
          id: row.id,
          date: fromDate(row.visitDate),
          startTime: row.startTime,
          endTime: row.endTime,
          status: row.status,
          passNumber: row.passNumber,
          note: row.decisionNote,
          mine: true,
          version: row.version,
        })) ?? null,
      billing:
        invoices && payments
          ? {
              invoices: invoices.map((row) => ({
                id: row.id,
                number: row.number!,
                issuedOn: fromDate(row.issuedOn!),
                dueOn: fromDate(row.dueOn!),
                currency: row.currency,
                total: money(row.total),
                balance: money(row.balance),
                lines: [
                  ...row.lines.map((line) => ({
                    description: line.description,
                    amount: money(line.amount),
                  })),
                  // Line amounts are before tax, so the tax is shown for them to add up.
                  ...(row.taxTotal.isZero()
                    ? []
                    : [{ description: 'Tax', amount: money(row.taxTotal) }]),
                ],
              })),
              receipts: payments.map((row) => ({
                number: row.receiptNumber,
                receivedOn: fromDate(row.receivedOn),
                currency: row.currency,
                amount: money(row.amount),
                method: row.method,
              })),
              onlinePayment: !!this.providers.configured(),
            }
          : null,
      documents:
        documents?.map((share) => ({
          id: share.documentId,
          title: share.document.title,
          fileName: share.document.fileName,
          sharedAt: share.sharedAt.toISOString(),
        })) ?? null,
      consents: consents.map((row) => ({
        type: row.type,
        decision: row.decision,
        effectiveOn: fromDate(row.effectiveOn),
      })),
    };
  }

  /** A shared document, or the photograph of a published update. */
  async file(actor: Principal, documentId: string, meta: RequestMeta) {
    const links = await this.family.links(actor);
    const document = await this.prisma.residentDocument.findFirst({
      where: {
        id: documentId,
        archivedAt: null,
        residentId: { in: links.map((link) => link.residentId) },
      },
      include: {
        documentShares: { where: { revokedAt: null } },
        familyUpdates: { where: { status: 'PUBLISHED' } },
      },
    });
    const link = links.find((row) => row.residentId === document?.residentId);
    if (!document || !link) throw new NotFoundException('Document not found.');
    const photograph = document.category === 'PHOTOGRAPH';
    const viaShare =
      document.documentShares.length > 0 &&
      link.effective.includes('DOCUMENTS') &&
      // A shared photograph still needs the consent in force today.
      (!photograph ||
        (await this.family.consents([link.residentId], 'PHOTOGRAPHY')).has(link.residentId));
    const viaUpdate =
      photograph && document.familyUpdates.length > 0 && link.effective.includes('PHOTOS');
    if (!viaShare && !viaUpdate) throw new NotFoundException('Document not found.');
    let stream;
    try {
      stream = await this.storage.get(document.storageKey);
    } catch {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'File storage is unavailable. Try again shortly.',
      });
    }
    await this.record(actor, 'family.document_viewed', 'document', documentId, link, meta);
    return {
      stream,
      fileName: document.fileName,
      mimeType: document.mimeType,
      size: document.sizeBytes,
    };
  }

  /** A visit request that reception decides on. Family bookings stay within visiting hours. */
  async requestVisit(
    actor: Principal,
    residentId: string,
    input: FamilyVisitInput,
    meta: RequestMeta,
  ) {
    const link = await this.link(actor, residentId, 'VISITS');
    const { organizationId } = link;
    const { facilityId, facility } = link.resident;
    const today = todayIn(facility.timezone);
    if (input.visitDate < today) throw invalid('visitDate', 'Choose today or later.');
    const row = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.facilitySettings.findUnique({ where: { facilityId } });
      if (
        (settings?.visitingFrom && input.startTime < settings.visitingFrom) ||
        (settings?.visitingTo && input.endTime > settings.visitingTo)
      ) {
        throw rule(
          'OUTSIDE_HOURS',
          `Visiting hours are ${settings.visitingFrom ?? '00:00'} to ${
            settings.visitingTo ?? '23:59'
          }. Ask reception about other times.`,
        );
      }
      await lock(tx, `family_visit.${actor.userId}`);
      const user = await tx.user.findUniqueOrThrow({ where: { id: actor.userId } });
      const visitor =
        (await tx.visitor.findFirst({ where: { organizationId, userId: actor.userId } })) ??
        (await tx.visitor.create({
          data: {
            organizationId,
            userId: actor.userId,
            name: `${user.firstName} ${user.lastName}`,
            phone: user.phone,
          },
        }));
      await lock(tx, `visitor.${visitor.id}`);
      const restricted = await tx.visitorRestriction.findFirst({
        where: {
          visitorId: visitor.id,
          liftedAt: null,
          OR: [{ residentId: null }, { residentId }],
        },
      });
      if (restricted) {
        throw rule('VISITOR_RESTRICTED', 'This visit cannot be booked. Contact the facility.');
      }
      const clash = await tx.visit.findFirst({
        where: {
          visitorId: visitor.id,
          residentId,
          visitDate: toDate(input.visitDate),
          status: { in: ['REQUESTED', 'APPROVED', 'CHECKED_IN'] },
          startTime: { lt: input.endTime },
          endTime: { gt: input.startTime },
        },
      });
      if (clash) throw rule('DUPLICATE_VISIT', 'You already asked for that time.');
      const created = await tx.visit.create({
        data: {
          ...input,
          organizationId,
          facilityId,
          residentId,
          visitorId: visitor.id,
          relationship: link.relationship,
          visitDate: toDate(input.visitDate),
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'visit.requested_by_family',
        'visit',
        created.id,
        { organizationId, facilityId },
        meta,
        tx,
        undefined,
        'VISITOR',
      );
      return created;
    });
    const desk = await this.prisma.user.findMany({
      where: this.staff.where(organizationId, facilityId, 'visitors.manage'),
      select: { id: true },
      take: 20,
    });
    await this.notifications.send({
      userIds: desk.map((user) => user.id),
      category: 'VISIT',
      title: 'A visit request is waiting',
      path: 'visits',
    });
    return { id: row.id };
  }

  async cancelVisit(actor: Principal, id: string, version: number, meta: RequestMeta) {
    const links = await this.family.links(actor);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.visit.findFirst({
        where: {
          id,
          visitor: { userId: actor.userId },
          residentId: { in: links.map((link) => link.residentId) },
        },
      });
      if (!row) throw new NotFoundException('Visit not found.');
      await lock(tx, `visitor.${row.visitorId}`);
      if (row.status !== 'REQUESTED' && row.status !== 'APPROVED') {
        throw rule('INVALID_STATE', 'That visit can no longer be cancelled.');
      }
      const changed = await tx.visit.updateMany({
        where: { id, version },
        data: {
          status: 'CANCELLED',
          decisionNote: 'Cancelled by the family.',
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.access.record(
        actor,
        'visit.cancelled_by_family',
        'visit',
        id,
        row,
        meta,
        tx,
        undefined,
        'VISITOR',
      );
    });
  }
}
