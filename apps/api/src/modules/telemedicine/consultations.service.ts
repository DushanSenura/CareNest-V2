import { hasExpired } from '../family/access.js';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ConsultationEntry, ConsultationOptions } from '@carenest/types';
import type {
  CompleteConsultationInput,
  ConsultationQuery,
  ConsultationStatusInput,
  CreateConsultationInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ConsultationStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { FamilyAccess } from '../family/access.js';
import { invalid } from '../hr/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isOccupying, OCCUPYING, placeFilter, residentScope } from '../residents/access.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { VideoProviders } from './video.js';

const include = {
  resident: { select: { ...named.select, facility: { select: { timezone: true } } } },
} satisfies Prisma.ConsultationInclude;

const refuse = (message: string) => new ForbiddenException({ code: 'FORBIDDEN', message });

@Injectable()
export class ConsultationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly staff: StaffDirectory,
    private readonly family: FamilyAccess,
    private readonly notifications: NotificationsService,
    private readonly video: VideoProviders,
  ) {}

  private scope(actor: Principal): Prisma.ConsultationWhereInput {
    return { resident: placeFilter(actor) };
  }

  async options(actor: Principal): Promise<ConsultationOptions> {
    const residents = await this.prisma.resident.findMany({
      where: { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] },
      select: named.select,
      orderBy: { lastName: 'asc' },
      take: 1000,
    });
    const { organizationId, facilityId } = actor.scope;
    const clinicians = organizationId
      ? await this.prisma.user.findMany({
          where: this.staff.where(organizationId, facilityId, 'telemedicine.consult'),
          select: named.select,
          orderBy: { lastName: 'asc' },
          take: 200,
        })
      : [];
    const links = await this.prisma.familyLink.findMany({
      where: {
        status: 'ACTIVE',
        residentId: { in: residents.map((r) => r.id) },
        scopes: { has: 'APPOINTMENTS' },
      },
      include: {
        user: { select: named.select },
        resident: { select: { facility: { select: { timezone: true } } } },
      },
    });
    return {
      residents: residents.map(residentName),
      clinicians: clinicians.map(residentName),
      relatives: links
        .filter((link) => !hasExpired(link))
        .map((link) => ({ ...residentName(link.user), residentId: link.residentId })),
      videoAvailable: !!this.video.configured(),
    };
  }

  async list(actor: Principal, query: ConsultationQuery) {
    const where: Prisma.ConsultationWhereInput = {
      AND: [
        this.scope(actor),
        { status: query.status },
        query.search
          ? {
              OR: [
                { reason: contains(query.search) },
                { resident: { lastName: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.consultation.findMany({
        where,
        include,
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.consultation.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.clinicianId, ...(row.invitedUserId ? [row.invitedUserId] : [])]),
    );
    const items: ConsultationEntry[] = rows.map((row) => {
      const start = localParts(row.startsAt, row.resident.facility.timezone);
      const mine = row.clinicianId === actor.userId;
      return {
        id: row.id,
        resident: residentName(row.resident),
        clinician: { id: row.clinicianId, name: names(row.clinicianId) },
        date: start.date,
        startTime: start.time,
        durationMinutes: (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000,
        reason: row.reason,
        status: row.status,
        invited: row.invitedUserId ? names(row.invitedUserId) : null,
        consent: row.consentAt
          ? { by: row.consentBy ?? '', at: row.consentAt.toISOString() }
          : null,
        notes: mine || actor.permissions.has('clinical_notes.read') ? row.notes : null,
        followUpOn: row.followUpOn ? fromDate(row.followUpOn) : null,
        cancelReason: row.cancelReason,
        mine,
        version: row.version,
      };
    });
    return new Page(items, total, query);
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
      'consultation',
      id,
      place,
      meta,
      tx,
      undefined,
      'CLINICAL',
    );
  }

  async create(actor: Principal, input: CreateConsultationInput, meta: RequestMeta) {
    const resident = await this.prisma.resident.findFirst({
      where: { AND: [{ id: input.residentId }, residentScope(actor)] },
      include: { facility: { select: { timezone: true } } },
    });
    if (!resident || !isOccupying(resident.status)) {
      throw invalid('residentId', 'Choose a current resident.');
    }
    if (!(await this.staff.has(resident, input.clinicianId, 'telemedicine.consult'))) {
      throw invalid('clinicianId', 'Choose a clinician who covers that facility.');
    }
    const startsAt = zonedInstant(input.date, input.startTime, resident.facility.timezone);
    if (startsAt.getTime() < Date.now()) throw invalid('date', 'Choose a time still to come.');
    const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60_000);
    const invited = input.invitedUserId ?? null;
    if (
      invited &&
      !(await this.family.relativesOf(resident.id, 'APPOINTMENTS')).includes(invited)
    ) {
      throw invalid('invitedUserId', 'That person has no access to this resident’s appointments.');
    }
    const row = await this.prisma.$transaction(async (tx) => {
      await lock(tx, `consultation.${input.clinicianId}`);
      const busy = await tx.consultation.findFirst({
        where: {
          clinicianId: input.clinicianId,
          status: { in: ['SCHEDULED', 'WAITING', 'IN_PROGRESS'] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });
      if (busy) throw rule('CLINICIAN_BUSY', 'The clinician has a consultation at that time.');
      const created = await tx.consultation.create({
        data: {
          organizationId: resident.organizationId,
          facilityId: resident.facilityId,
          residentId: resident.id,
          clinicianId: input.clinicianId,
          startsAt,
          endsAt,
          reason: input.reason,
          invitedUserId: invited,
          createdById: actor.userId,
        },
      });
      await this.record(actor, 'consultation.scheduled', created.id, resident, meta, tx);
      return created;
    });
    if (input.clinicianId !== actor.userId) {
      await this.notifications.send({
        userIds: [input.clinicianId],
        category: 'VISIT',
        title: 'A consultation has been booked with you',
        path: 'consultations',
      });
    }
    if (invited) {
      await this.notifications.send({
        userIds: [invited],
        category: 'VISIT',
        title: 'You have been invited to a consultation',
        path: `family/${resident.id}`,
      });
    }
    return { id: row.id };
  }

  /** Locks a consultation for a change, checking the version and state it may start from. */
  private async change(
    actor: Principal,
    id: string,
    version: number,
    from: ConsultationStatus[],
    meta: RequestMeta,
    action: string,
    data: (row: Prisma.ConsultationGetPayload<object>) => Prisma.ConsultationUpdateInput,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.consultation.findFirst({
        where: { AND: [{ id }, this.scope(actor)] },
      });
      if (!found) throw new NotFoundException('Consultation not found.');
      await lock(tx, `consultation.${found.clinicianId}`);
      const row = await tx.consultation.findUniqueOrThrow({ where: { id } });
      if (row.version !== version) throw new ConflictException(versionConflict());
      if (!from.includes(row.status)) {
        throw rule('INVALID_STATE', 'The consultation is no longer at that stage.');
      }
      await tx.consultation.update({
        where: { id },
        data: { ...data(row), version: { increment: 1 } },
      });
      await this.record(actor, action, id, row, meta, tx);
    });
  }

  consent(actor: Principal, id: string, consentBy: string, version: number, meta: RequestMeta) {
    return this.change(
      actor,
      id,
      version,
      ['SCHEDULED'],
      meta,
      'consultation.consent_recorded',
      () => ({ consentBy, consentAt: new Date() }),
    );
  }

  move(actor: Principal, id: string, input: ConsultationStatusInput, meta: RequestMeta) {
    const from: Record<ConsultationStatusInput['status'], ConsultationStatus[]> = {
      WAITING: ['SCHEDULED'],
      IN_PROGRESS: ['WAITING'],
      NO_SHOW: ['SCHEDULED', 'WAITING'],
    };
    return this.change(
      actor,
      id,
      input.version,
      from[input.status],
      meta,
      `consultation.${input.status.toLowerCase()}`,
      (row) => {
        const clinician = row.clinicianId === actor.userId;
        if (input.status === 'IN_PROGRESS' && !clinician) {
          throw refuse('Only the clinician starts the consultation.');
        }
        if (!clinician && !actor.permissions.has('telemedicine.manage')) {
          throw refuse('Your role cannot change this consultation.');
        }
        if (input.status === 'WAITING' && !row.consentAt) {
          throw rule('CONSENT_REQUIRED', 'Record consent to the consultation first.');
        }
        if (input.status === 'NO_SHOW' && row.startsAt.getTime() > Date.now()) {
          throw rule('INVALID_STATE', 'The consultation is not due yet.');
        }
        return {
          status: input.status,
          ...(input.status === 'IN_PROGRESS' ? { startedAt: new Date() } : {}),
        };
      },
    );
  }

  complete(actor: Principal, id: string, input: CompleteConsultationInput, meta: RequestMeta) {
    return this.change(
      actor,
      id,
      input.version,
      ['IN_PROGRESS'],
      meta,
      'consultation.completed',
      (row) => {
        if (row.clinicianId !== actor.userId) {
          throw refuse('Only the clinician writes the consultation notes.');
        }
        return {
          status: 'COMPLETED',
          notes: input.notes,
          followUpOn: input.followUpOn ? toDate(input.followUpOn) : null,
          completedAt: new Date(),
        };
      },
    );
  }

  cancel(actor: Principal, id: string, reason: string, version: number, meta: RequestMeta) {
    return this.change(
      actor,
      id,
      version,
      ['SCHEDULED', 'WAITING'],
      meta,
      'consultation.cancelled',
      (row) => {
        if (row.clinicianId !== actor.userId && !actor.permissions.has('telemedicine.manage')) {
          throw refuse('Your role cannot cancel this consultation.');
        }
        return { status: 'CANCELLED', cancelReason: reason };
      },
    );
  }
}
