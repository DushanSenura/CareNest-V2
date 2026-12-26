/**
 * Visitors and their visits. Only a name, an optional phone number and the relationship are kept:
 * no identity documents.
 */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { VisitEntry, VisitorEntry, VisitReport, VisitOptions } from '@carenest/types';
import type {
  CloseVisitInput,
  CreateVisitInput,
  DecideVisitInput,
  VisitorRestrictionInput,
  UpdateVisitorInput,
  DateRange,
  VisitQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { PaginationQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { addDays } from '../accommodation/state.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OCCUPYING, residentScope } from '../residents/access.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';

const include = {
  facility: { select: { id: true, name: true } },
  resident: named,
  visitor: true,
} satisfies Prisma.VisitInclude;
type Row = Prisma.VisitGetPayload<{ include: typeof include }>;

@Injectable()
export class VisitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly notifications: NotificationsService,
  ) {}

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(actor, action, 'visit', id, place, meta, tx, metadata, 'VISITOR');
  }

  private scope(actor: Principal): Prisma.VisitWhereInput {
    const { facilityId, branchId } = actor.scope;
    return {
      organizationId: organizationOf(actor),
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { resident: { branchId } } : {}),
    };
  }

  private residents(actor: Principal): Prisma.ResidentWhereInput {
    return { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] };
  }

  async options(actor: Principal): Promise<VisitOptions> {
    const facilities = await ownFacilities(this.prisma, actor);
    const [settings, residents] = await Promise.all([
      this.prisma.facilitySettings.findMany({
        where: { facilityId: { in: facilities.map((row) => row.id) } },
      }),
      this.prisma.resident.findMany({
        where: this.residents(actor),
        select: { ...named.select, facilityId: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 1000,
      }),
    ]);
    return {
      facilities: facilities.map(({ id, name, today }) => {
        const own = settings.find((row) => row.facilityId === id);
        return {
          id,
          name,
          today,
          visitingFrom: own?.visitingFrom ?? null,
          visitingTo: own?.visitingTo ?? null,
        };
      }),
      residents: residents.map((row) => ({ ...residentName(row), facilityId: row.facilityId })),
    };
  }

  /** Restrictions in force for a visitor, either to everyone or to this resident. */
  private restriction(db: Prisma.TransactionClient, visitorId: string, residentId: string) {
    return db.visitorRestriction.findFirst({
      where: { visitorId, liftedAt: null, OR: [{ residentId: null }, { residentId }] },
    });
  }

  private async assertNotRestricted(
    tx: Prisma.TransactionClient,
    visitorId: string,
    residentId: string,
  ) {
    if (await this.restriction(tx, visitorId, residentId)) {
      // Reception sees that visits are restricted; the reason is on the visitor's record.
      throw rule(
        'VISITOR_RESTRICTED',
        'A restriction prevents this visit. Check the visitor record and tell a manager.',
      );
    }
  }

  private async present(rows: Row[]): Promise<VisitEntry[]> {
    const restrictions = await this.prisma.visitorRestriction.findMany({
      where: { visitorId: { in: rows.map((row) => row.visitorId) }, liftedAt: null },
    });
    return rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      resident: residentName(row.resident),
      visitor: { id: row.visitor.id, name: row.visitor.name, phone: row.visitor.phone },
      relationship: row.relationship,
      purpose: row.purpose,
      visitDate: fromDate(row.visitDate),
      startTime: row.startTime,
      endTime: row.endTime,
      partySize: row.partySize,
      status: row.status,
      hoursOverride: row.hoursOverride,
      passNumber: row.passNumber,
      decisionNote: row.decisionNote,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      checkedOutAt: row.checkedOutAt?.toISOString() ?? null,
      restricted: restrictions.some(
        (item) =>
          item.visitorId === row.visitorId &&
          (!item.residentId || item.residentId === row.residentId),
      ),
      version: row.version,
    }));
  }

  async list(actor: Principal, query: VisitQuery) {
    const today = toDate(await this.access.todayFor(actor));
    const where: Prisma.VisitWhereInput = {
      AND: [
        this.scope(actor),
        { status: query.status, residentId: query.residentId },
        // Someone still on site belongs to today's list whenever they arrived.
        query.when === 'today' ? { OR: [{ visitDate: today }, { status: 'CHECKED_IN' }] } : {},
        query.when === 'upcoming' ? { visitDate: { gt: today } } : {},
        query.when === 'past' ? { visitDate: { lt: today } } : {},
        query.search
          ? {
              OR: [
                { visitor: { name: contains(query.search) } },
                { resident: { firstName: contains(query.search) } },
                { resident: { lastName: contains(query.search) } },
                { passNumber: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const direction = query.when === 'past' || !query.when ? 'desc' : 'asc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.visit.findMany({
        where,
        include,
        orderBy: [{ visitDate: direction }, { startTime: direction }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.visit.count({ where }),
    ]);
    return new Page(await this.present(rows), total, query);
  }

  async create(actor: Principal, input: CreateVisitInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const resident = await tx.resident.findFirst({
        where: { AND: [{ id: input.residentId, facilityId: place.id }, this.residents(actor)] },
      });
      if (!resident) throw invalid('residentId', 'Choose a current resident of this facility.');
      if (input.visitDate < place.today) throw invalid('visitDate', 'Choose today or later.');
      if (input.walkIn && input.visitDate !== place.today) {
        throw invalid('visitDate', 'A walk-in visit is for today.');
      }
      const settings = await tx.facilitySettings.findUnique({ where: { facilityId: place.id } });
      const outside =
        (!!settings?.visitingFrom && input.startTime < settings.visitingFrom) ||
        (!!settings?.visitingTo && input.endTime > settings.visitingTo);
      if (outside && !input.hoursOverride) {
        throw rule(
          'OUTSIDE_HOURS',
          `Visiting hours are ${settings?.visitingFrom ?? '00:00'} to ${
            settings?.visitingTo ?? '23:59'
          }. Say why this visit is allowed.`,
        );
      }
      const organizationId = place.organizationId;
      const visitor = input.visitorId
        ? await tx.visitor.findFirst({ where: { id: input.visitorId, organizationId } })
        : await tx.visitor.create({
            data: { organizationId, name: input.visitorName!, phone: input.visitorPhone ?? null },
          });
      if (!visitor) throw invalid('visitorId', 'Choose a visitor from the list.');
      await lock(tx, `visitor.${visitor.id}`);
      await this.assertNotRestricted(tx, visitor.id, resident.id);
      const clash = await tx.visit.findFirst({
        where: {
          visitorId: visitor.id,
          residentId: resident.id,
          visitDate: toDate(input.visitDate),
          status: { in: ['REQUESTED', 'APPROVED', 'CHECKED_IN'] },
          startTime: { lt: input.endTime },
          endTime: { gt: input.startTime },
        },
      });
      if (clash) throw rule('DUPLICATE_VISIT', 'That visit is already booked.');
      const row = await tx.visit.create({
        data: {
          organizationId,
          facilityId: place.id,
          residentId: resident.id,
          visitorId: visitor.id,
          relationship: input.relationship ?? null,
          purpose: input.purpose,
          visitDate: toDate(input.visitDate),
          startTime: input.startTime,
          endTime: input.endTime,
          partySize: input.partySize,
          hoursOverride: outside ? input.hoursOverride : null,
          createdById: actor.userId,
          ...(input.walkIn
            ? {
                status: 'CHECKED_IN',
                passNumber: await nextReference(tx, organizationId, 'VIS'),
                decidedById: actor.userId,
                checkedInAt: new Date(),
              }
            : {}),
        },
      });
      await this.record(
        actor,
        input.walkIn ? 'visit.walk_in' : 'visit.requested',
        row.id,
        { organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id, passNumber: row.passNumber };
    });
  }

  private async find(tx: Prisma.TransactionClient, actor: Principal, id: string, version: number) {
    const found = await tx.visit.findFirst({ where: { AND: [{ id }, this.scope(actor)] } });
    if (!found) throw new NotFoundException('Visit not found.');
    await lock(tx, `visitor.${found.visitorId}`);
    const row = await tx.visit.findUniqueOrThrow({
      where: { id },
      include: { resident: true, visitor: true },
    });
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  async decide(actor: Principal, id: string, input: DecideVisitInput, meta: RequestMeta) {
    const decided = await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version);
      if (row.status !== 'REQUESTED') throw rule('INVALID_STATE', 'That request was decided.');
      const approved = input.decision === 'APPROVED';
      if (approved) await this.assertNotRestricted(tx, row.visitorId, row.residentId);
      await tx.visit.update({
        where: { id },
        data: {
          status: input.decision,
          decidedById: actor.userId,
          decisionNote: input.note ?? null,
          passNumber: approved ? await nextReference(tx, row.organizationId, 'VIS') : null,
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'visit.decided', id, row, meta, tx, { status: input.decision });
      return row;
    });
    // A family member who booked through the portal hears the answer.
    if (decided.visitor.userId) {
      await this.notifications.send({
        userIds: [decided.visitor.userId],
        category: 'VISIT',
        title: 'Your visit request has an answer',
        path: `family/${decided.residentId}`,
      });
    }
  }

  async checkIn(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, version);
      if (row.status !== 'APPROVED') {
        throw rule('INVALID_STATE', 'Only an approved visit can be checked in.');
      }
      const { today } = await ownFacility(tx, actor, row.facilityId);
      if (fromDate(row.visitDate) !== today) {
        throw rule('WRONG_DAY', 'That visit is booked for another day.');
      }
      if (!(OCCUPYING as readonly string[]).includes(row.resident.status)) {
        throw rule('RESIDENCY_ENDED', 'That person is no longer a resident here.');
      }
      await this.assertNotRestricted(tx, row.visitorId, row.residentId);
      await tx.visit.update({
        where: { id },
        data: { status: 'CHECKED_IN', checkedInAt: new Date(), version: { increment: 1 } },
      });
      await this.record(actor, 'visit.checked_in', id, row, meta, tx);
    });
  }

  async checkOut(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, version);
      if (row.status !== 'CHECKED_IN') {
        throw rule('INVALID_STATE', 'That visitor is not checked in.');
      }
      await tx.visit.update({
        where: { id },
        data: { status: 'CHECKED_OUT', checkedOutAt: new Date(), version: { increment: 1 } },
      });
      await this.record(actor, 'visit.checked_out', id, row, meta, tx);
    });
  }

  async close(actor: Principal, id: string, input: CloseVisitInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version);
      if (input.status === 'NO_SHOW') {
        const { today } = await ownFacility(tx, actor, row.facilityId);
        if (row.status !== 'APPROVED' || fromDate(row.visitDate) > today) {
          throw rule('INVALID_STATE', 'Only an approved visit that was due can be a no-show.');
        }
      } else if (row.status !== 'REQUESTED' && row.status !== 'APPROVED') {
        throw rule('INVALID_STATE', 'That visit can no longer be cancelled.');
      }
      await tx.visit.update({
        where: { id },
        data: { status: input.status, decisionNote: input.note, version: { increment: 1 } },
      });
      await this.record(actor, 'visit.closed', id, row, meta, tx, { status: input.status });
    });
  }

  // Visitors

  async visitors(actor: Principal, query: PaginationQuery) {
    const organizationId = organizationOf(actor);
    const visits = this.scope(actor);
    const reach: Prisma.VisitorWhereInput = {
      organizationId,
      // Facility roles see people who have visited, or booked to visit, their facility.
      ...(actor.scope.facilityId ? { visits: { some: visits } } : {}),
    };
    const where: Prisma.VisitorWhereInput = {
      AND: [reach, query.search ? { name: contains(query.search) } : {}],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.visitor.findMany({
        where,
        include: {
          _count: { select: { visits: { where: visits } } },
          restrictions: { include: { resident: named }, orderBy: { createdAt: 'desc' } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.visitor.count({ where }),
    ]);
    const known = new Set(
      (
        await this.prisma.resident.findMany({
          where: residentScope(actor),
          select: { id: true },
        })
      ).map((row) => row.id),
    );
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => row.restrictions.map((item) => item.createdById)),
    );
    const items: VisitorEntry[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      consentOn: row.contactConsentOn ? fromDate(row.contactConsentOn) : null,
      consentNote: row.consentNote,
      visits: row._count.visits,
      restrictions: row.restrictions
        // A restriction about a resident outside the caller's reach is not theirs to read.
        .filter((item) => !item.residentId || known.has(item.residentId))
        .map((item) => ({
          id: item.id,
          resident: item.resident ? residentName(item.resident) : null,
          reason: item.reason,
          by: names(item.createdById),
          at: item.createdAt.toISOString(),
          lifted: item.liftedAt !== null,
        })),
    }));
    return new Page(items, total, query);
  }

  /** Corrects a profile. Without consent the contact details are removed. */
  async updateVisitor(actor: Principal, id: string, input: UpdateVisitorInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      const found = await tx.visitor.findFirst({
        where: {
          id,
          organizationId,
          ...(actor.scope.facilityId ? { visits: { some: this.scope(actor) } } : {}),
        },
      });
      if (!found) throw new NotFoundException('Visitor not found.');
      const today = await this.access.todayFor(actor);
      await tx.visitor.update({
        where: { id },
        data: {
          name: input.name,
          phone: input.contactConsent ? (input.phone ?? null) : null,
          contactConsentOn: input.contactConsent ? (found.contactConsentOn ?? toDate(today)) : null,
          consentNote: input.consentNote ?? null,
        },
      });
      await this.record(
        actor,
        'visitor.updated',
        id,
        // A visitor belongs to the organization, not to one facility.
        { organizationId, facilityId: (actor.scope.facilityId ?? null) as string },
        meta,
        tx,
      );
    });
  }

  /** Counts only: no visitor or resident is named. */
  async report(actor: Principal, range: DateRange): Promise<VisitReport> {
    const dates = { gte: toDate(range.from), lte: toDate(range.to) };
    const [rows, restrictionsAdded] = await this.prisma.$transaction([
      this.prisma.visit.findMany({
        where: { AND: [this.scope(actor), { visitDate: dates }] },
        select: { status: true, visitorId: true, checkedInAt: true, hoursOverride: true },
      }),
      this.prisma.visitorRestriction.count({
        where: {
          visitor: {
            organizationId: organizationOf(actor),
            ...(actor.scope.facilityId ? { visits: { some: this.scope(actor) } } : {}),
          },
          createdAt: { gte: dates.gte, lt: toDate(addDays(range.to, 1)) },
        },
      }),
    ]);
    return {
      ...range,
      visits: rows.length,
      checkedIn: rows.filter((row) => row.checkedInAt).length,
      visitors: new Set(rows.map((row) => row.visitorId)).size,
      outsideHours: rows.filter((row) => row.hoursOverride).length,
      restrictionsAdded,
      byStatus: [...new Set(rows.map((row) => row.status))].sort().map((status) => ({
        status,
        count: rows.filter((row) => row.status === status).length,
      })),
    };
  }

  async restrict(
    actor: Principal,
    visitorId: string,
    input: VisitorRestrictionInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      const visitor = await tx.visitor.findFirst({
        where: {
          id: visitorId,
          organizationId,
          ...(actor.scope.facilityId ? { visits: { some: this.scope(actor) } } : {}),
        },
      });
      if (!visitor) throw new NotFoundException('Visitor not found.');
      const resident = input.residentId
        ? await tx.resident.findFirst({
            where: { AND: [{ id: input.residentId }, residentScope(actor)] },
          })
        : null;
      if (input.residentId && !resident) throw invalid('residentId', 'Choose a resident.');
      await lock(tx, `visitor.${visitorId}`);
      const row = await tx.visitorRestriction.create({
        data: {
          visitorId,
          residentId: resident?.id ?? null,
          reason: input.reason,
          createdById: actor.userId,
        },
      });
      // Bookings the restriction forbids do not stay in the diary.
      const cancelled = await tx.visit.updateMany({
        where: {
          visitorId,
          residentId: resident?.id,
          status: { in: ['REQUESTED', 'APPROVED'] },
        },
        data: {
          status: 'CANCELLED',
          decisionNote: 'A visiting restriction was added.',
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        'visitor.restricted',
        row.id,
        {
          organizationId,
          facilityId: (resident?.facilityId ?? actor.scope.facilityId) as string,
        },
        meta,
        tx,
      );
      return { id: row.id, cancelled: cancelled.count };
    });
  }

  async lift(actor: Principal, id: string, note: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      const found = await tx.visitorRestriction.findFirst({
        where: {
          id,
          visitor: { organizationId },
          ...(actor.scope.facilityId
            ? {
                OR: [
                  { resident: residentScope(actor) },
                  { residentId: null, visitor: { visits: { some: this.scope(actor) } } },
                ],
              }
            : {}),
        },
        include: { resident: true },
      });
      if (!found) throw new NotFoundException('Restriction not found.');
      const changed = await tx.visitorRestriction.updateMany({
        where: { id, liftedAt: null },
        data: { liftedAt: new Date(), liftedById: actor.userId, liftedNote: note },
      });
      if (changed.count !== 1) throw rule('ALREADY_LIFTED', 'That restriction was already lifted.');
      await this.record(
        actor,
        'visitor.restriction_lifted',
        id,
        {
          organizationId,
          facilityId: (found.resident?.facilityId ?? actor.scope.facilityId) as string,
        },
        meta,
        tx,
      );
    });
  }
}
