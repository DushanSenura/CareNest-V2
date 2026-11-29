/** The reception desk: today's picture, telephone calls and deliveries. */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { CallEntry, DeliveryEntry, ReceptionSummary } from '@carenest/types';
import type { CallInput, DeliveryInput, ReceptionQuery } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { OCCUPYING, residentScope } from '../residents/access.js';
import { ownFacilities, ownFacility } from '../residents/facility.js';
import { namesOf, toDate } from '../residents/records.js';

const facility = { select: { id: true, name: true } } as const;

@Injectable()
export class ReceptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  private async facilityIds(actor: Principal) {
    return (await ownFacilities(this.prisma, actor)).map((row) => row.id);
  }

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      'reception',
      id,
      place,
      meta,
      tx,
      undefined,
      'VISITOR',
    );
  }

  async summary(actor: Principal): Promise<ReceptionSummary> {
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((row) => row.id);
    const { branchId } = actor.scope;
    const visits: Prisma.VisitWhereInput = {
      facilityId: { in: ids },
      ...(branchId ? { resident: { branchId } } : {}),
    };
    const manages = actor.permissions.has('visitors.manage');
    const [today, onSite, waiting, calls, deliveries, settings] = await this.prisma.$transaction([
      this.prisma.visit.findMany({
        where: {
          ...(branchId ? { resident: { branchId } } : {}),
          OR: places.map((row) => ({ facilityId: row.id, visitDate: toDate(row.today) })),
        },
        select: { status: true },
      }),
      this.prisma.visit.count({ where: { ...visits, status: 'CHECKED_IN' } }),
      this.prisma.visit.count({ where: { ...visits, status: 'REQUESTED' } }),
      this.prisma.callLog.count({
        where: { facilityId: { in: ids }, followUpNeeded: true, followedUpAt: null },
      }),
      this.prisma.delivery.count({ where: { facilityId: { in: ids }, handedAt: null } }),
      this.prisma.facilitySettings.findMany({ where: { facilityId: { in: ids } } }),
    ]);
    const count = (status: string) => today.filter((row) => row.status === status).length;
    return {
      today: {
        expected: count('APPROVED'),
        onSite,
        departed: count('CHECKED_OUT'),
      },
      awaitingApproval: waiting,
      callsToFollowUp: manages ? calls : null,
      deliveriesWaiting: manages ? deliveries : null,
      visitingHours: places.map((place) => {
        const own = settings.find((row) => row.facilityId === place.id);
        return {
          facility: place.name,
          from: own?.visitingFrom ?? null,
          to: own?.visitingTo ?? null,
        };
      }),
    };
  }

  async calls(actor: Principal, query: ReceptionQuery) {
    const where: Prisma.CallLogWhereInput = {
      facilityId: { in: await this.facilityIds(actor) },
      ...(query.open === 'true' ? { followUpNeeded: true, followedUpAt: null } : {}),
      ...(query.search
        ? {
            OR: [
              { callerName: contains(query.search) },
              { subject: contains(query.search) },
              { forName: contains(query.search) },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.callLog.findMany({
        where,
        include: { facility },
        orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.callLog.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [
        row.recordedById,
        ...(row.followedUpById ? [row.followedUpById] : []),
      ]),
    );
    const items: CallEntry[] = rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      callerName: row.callerName,
      callerPhone: row.callerPhone,
      subject: row.subject,
      forName: row.forName,
      note: row.note,
      followUpNeeded: row.followUpNeeded,
      followedUp:
        row.followedUpById && row.followedUpAt
          ? { by: names(row.followedUpById), at: row.followedUpAt.toISOString() }
          : null,
      receivedBy: names(row.recordedById),
      receivedAt: row.receivedAt.toISOString(),
    }));
    return new Page(items, total, query);
  }

  async logCall(actor: Principal, input: CallInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const row = await tx.callLog.create({
        data: { ...input, organizationId: place.organizationId, recordedById: actor.userId },
      });
      await this.record(
        actor,
        'call.logged',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async followUp(actor: Principal, id: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.callLog.findFirst({
        where: { id, facilityId: { in: await this.facilityIds(actor) } },
      });
      if (!row) throw new NotFoundException('Call not found.');
      const changed = await tx.callLog.updateMany({
        where: { id, followUpNeeded: true, followedUpAt: null },
        data: { followedUpAt: new Date(), followedUpById: actor.userId },
      });
      if (changed.count !== 1) throw rule('NOTHING_TO_FOLLOW_UP', 'That call needs no follow-up.');
      await this.record(actor, 'call.followed_up', id, row, meta, tx);
    });
  }

  async deliveries(actor: Principal, query: ReceptionQuery) {
    const where: Prisma.DeliveryWhereInput = {
      facilityId: { in: await this.facilityIds(actor) },
      ...(query.open === 'true' ? { handedAt: null } : {}),
      ...(query.search
        ? {
            OR: [{ recipient: contains(query.search) }, { description: contains(query.search) }],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        include: { facility, resident: named },
        orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.delivery.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.receivedById, ...(row.handedById ? [row.handedById] : [])]),
    );
    const items: DeliveryEntry[] = rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      recipient: row.recipient,
      resident: row.resident ? residentName(row.resident) : null,
      description: row.description,
      carrier: row.carrier,
      receivedBy: names(row.receivedById),
      receivedAt: row.receivedAt.toISOString(),
      handed:
        row.handedTo && row.handedById && row.handedAt
          ? { to: row.handedTo, by: names(row.handedById), at: row.handedAt.toISOString() }
          : null,
    }));
    return new Page(items, total, query);
  }

  async receive(actor: Principal, input: DeliveryInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.residentId) {
        const found = await tx.resident.count({
          where: {
            AND: [
              { id: input.residentId, facilityId: place.id, status: { in: [...OCCUPYING] } },
              residentScope(actor),
            ],
          },
        });
        if (!found) throw invalid('residentId', 'Choose a current resident of this facility.');
      }
      const row = await tx.delivery.create({
        data: { ...input, organizationId: place.organizationId, receivedById: actor.userId },
      });
      await this.record(
        actor,
        'delivery.received',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async handOver(actor: Principal, id: string, handedTo: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.delivery.findFirst({
        where: { id, facilityId: { in: await this.facilityIds(actor) } },
      });
      if (!row) throw new NotFoundException('Delivery not found.');
      const changed = await tx.delivery.updateMany({
        where: { id, handedAt: null },
        data: { handedTo, handedAt: new Date(), handedById: actor.userId },
      });
      if (changed.count !== 1) throw rule('ALREADY_HANDED_OVER', 'That delivery was handed over.');
      await this.record(actor, 'delivery.handed_over', id, row, meta, tx);
    });
  }
}
