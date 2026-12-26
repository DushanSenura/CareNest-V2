/** Activities and events, who takes part, their preferences and approved restrictions. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ActivityDetail,
  ActivityEntry,
  ActivityOptions,
  EngagementProfile,
  EngagementReport,
} from '@carenest/types';
import type {
  ActivityProfileInput,
  ActivityQuery,
  ActivityRestrictionInput,
  CloseActivityInput,
  CreateActivityInput,
  DateRange,
  EnrolInput,
  ParticipationInput,
  UpdateActivityInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ActivityCategory } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { OCCUPYING, placeFilter, residentScope, resolvePlace } from '../residents/access.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';

/** Statuses that take one of an activity's places. */
const TAKES_PLACE = ['ENROLLED', 'ATTENDED', 'ABSENT'] as const;

const include = {
  facility: { select: { id: true, name: true, timezone: true } },
  participants: { select: { status: true } },
} satisfies Prisma.ActivityInclude;
type Row = Prisma.ActivityGetPayload<{ include: typeof include }>;

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly notifications: NotificationsService,
  ) {}

  /** Tells whoever leads or supports an activity that it changed, without naming residents. */
  private async tellStaff(actor: Principal, id: string, title: string) {
    const row = await this.prisma.activity.findUniqueOrThrow({
      where: { id },
      select: { leaderId: true, assistantIds: true },
    });
    await this.notifications.send({
      userIds: [row.leaderId, ...row.assistantIds].filter(
        (user): user is string => !!user && user !== actor.userId,
      ),
      category: 'STAFF',
      title,
      path: 'activities',
    });
  }

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(
      actor,
      action,
      'activity',
      id,
      place,
      meta,
      tx,
      metadata,
      'ENGAGEMENT',
    );
  }

  /** Activities of the caller's facility; branch roles also see facility-wide ones. */
  scope(actor: Principal): Prisma.ActivityWhereInput {
    const { facilityId, branchId } = actor.scope;
    return {
      organizationId: organizationOf(actor),
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
    };
  }

  /** Current residents the caller may involve. */
  private residents(actor: Principal): Prisma.ResidentWhereInput {
    return { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] };
  }

  private async resident(db: Prisma.TransactionClient, actor: Principal, id: string) {
    const row = await db.resident.findFirst({
      where: { AND: [{ id }, this.residents(actor)] },
    });
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  async options(actor: Principal): Promise<ActivityOptions> {
    const facilities = await ownFacilities(this.prisma, actor);
    const organizationId = organizationOf(actor);
    const [residents, staff] = await Promise.all([
      this.prisma.resident.findMany({
        where: this.residents(actor),
        select: { ...named.select, facilityId: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 1000,
      }),
      actor.permissions.has('activities.manage')
        ? this.prisma.userRole.findMany({
            where: {
              organizationId,
              roleKey: { notIn: ['GUEST', 'RESIDENT', 'FAMILY_MEMBER'] },
              user: { status: 'ACTIVE' },
              ...(actor.scope.facilityId
                ? { OR: [{ facilityId: null }, { facilityId: actor.scope.facilityId }] }
                : {}),
            },
            select: { facilityId: true, user: { select: named.select } },
          })
        : [],
    ]);
    return {
      facilities: facilities.map(({ id, name, today }) => ({ id, name, today })),
      residents: residents.map((row) => ({ ...residentName(row), facilityId: row.facilityId })),
      staff: [
        ...new Map(
          staff.map((row) => [
            row.user.id,
            { ...residentName(row.user), facilityId: row.facilityId },
          ]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  private async present(rows: Row[]): Promise<ActivityEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [...row.assistantIds, ...(row.leaderId ? [row.leaderId] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      facility: { id: row.facility.id, name: row.facility.name },
      title: row.title,
      category: row.category,
      description: row.description,
      activityDate: fromDate(row.activityDate),
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location,
      capacity: row.capacity,
      resources: row.resources,
      leader: row.leaderId ? { id: row.leaderId, name: names(row.leaderId) } : null,
      assistants: row.assistantIds.map((id) => ({ id, name: names(id) })),
      status: row.status,
      outcome: row.outcome,
      enrolled: row.participants.filter((p) =>
        (TAKES_PLACE as readonly string[]).includes(p.status),
      ).length,
      attended: row.participants.filter((p) => p.status === 'ATTENDED').length,
      version: row.version,
    }));
  }

  async list(actor: Principal, query: ActivityQuery) {
    const today = toDate(await this.access.todayFor(actor));
    const where: Prisma.ActivityWhereInput = {
      AND: [
        this.scope(actor),
        { status: query.status, category: query.category },
        query.residentId
          ? {
              participants: {
                some: { residentId: query.residentId, resident: residentScope(actor) },
              },
            }
          : {},
        query.when === 'upcoming' ? { activityDate: { gte: today } } : {},
        query.when === 'past' ? { activityDate: { lt: today } } : {},
        query.search ? { title: contains(query.search) } : {},
      ],
    };
    const direction = query.when === 'upcoming' ? 'asc' : 'desc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({
        where,
        include,
        orderBy: [{ activityDate: direction }, { startTime: direction }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.activity.count({ where }),
    ]);
    return new Page(await this.present(rows), total, query);
  }

  private async find(db: Prisma.TransactionClient, actor: Principal, id: string) {
    const row = await db.activity.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Activity not found.');
    return row;
  }

  async detail(actor: Principal, id: string): Promise<ActivityDetail> {
    const row = await this.find(this.prisma, actor, id);
    const [entry] = await this.present([row]);
    const participants = await this.prisma.activityParticipant.findMany({
      // Names only of residents the caller may know of.
      where: { activityId: id, resident: residentScope(actor) },
      include: { resident: named },
      orderBy: { resident: { lastName: 'asc' } },
    });
    const names = await namesOf(
      this.prisma,
      participants.map((p) => p.recordedById),
    );
    return {
      ...entry!,
      participants: participants.map((p) => ({
        resident: residentName(p.resident),
        status: p.status,
        engagement: p.engagement,
        enjoyment: p.enjoyment,
        feedback: p.feedback,
        recordedBy: names(p.recordedById),
      })),
    };
  }

  private async assertLeader(
    tx: Prisma.TransactionClient,
    organizationId: string,
    facilityId: string,
    leaderId: string | null | undefined,
    field = 'leaderId',
  ) {
    if (!leaderId) return;
    const found = await tx.user.count({
      where: {
        id: leaderId,
        status: 'ACTIVE',
        assignments: {
          some: {
            organizationId,
            roleKey: { notIn: ['GUEST', 'RESIDENT', 'FAMILY_MEMBER'] },
            OR: [{ facilityId: null }, { facilityId }],
          },
        },
      },
    });
    if (!found) throw invalid(field, 'Choose a member of staff of this facility.');
  }

  async create(actor: Principal, input: CreateActivityInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(
        tx,
        actor,
        input.facilityId,
        input.branchId ?? actor.scope.branchId,
      );
      const { today } = await ownFacility(tx, actor, place.facilityId);
      if (input.activityDate < today) throw invalid('activityDate', 'Choose today or later.');
      await this.assertLeader(tx, place.organizationId, place.facilityId, input.leaderId);
      for (const helper of input.assistantIds) {
        await this.assertLeader(tx, place.organizationId, place.facilityId, helper, 'assistantIds');
      }
      const row = await tx.activity.create({
        data: {
          ...input,
          branchId: place.branchId,
          organizationId: place.organizationId,
          activityDate: toDate(input.activityDate),
          createdById: actor.userId,
        },
      });
      await this.record(
        actor,
        'activity.planned',
        row.id,
        { organizationId: place.organizationId, facilityId: place.facilityId },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  /** A planned activity, locked against concurrent enrolment. */
  private async planned(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    await this.find(tx, actor, id);
    await lock(tx, `activity.${id}`);
    const row = await this.find(tx, actor, id);
    if (row.status !== 'PLANNED') {
      throw rule('ACTIVITY_CLOSED', 'That activity is closed and can no longer change.');
    }
    return row;
  }

  async update(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateActivityInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.planned(tx, actor, id);
      const { today } = await ownFacility(tx, actor, row.facilityId);
      if (input.activityDate !== fromDate(row.activityDate) && input.activityDate < today) {
        throw invalid('activityDate', 'Choose today or later.');
      }
      const taken = row.participants.filter((p) =>
        (TAKES_PLACE as readonly string[]).includes(p.status),
      ).length;
      if (input.capacity && input.capacity < taken) {
        throw invalid('capacity', `${taken} places are already taken.`);
      }
      if (input.category !== row.category) {
        const enrolled = await tx.activityParticipant.findMany({
          where: { activityId: id, status: 'ENROLLED' },
          select: { residentId: true },
        });
        const restricted = await tx.activityRestriction.count({
          where: {
            residentId: { in: enrolled.map((p) => p.residentId) },
            liftedAt: null,
            categories: { has: input.category },
          },
        });
        if (restricted > 0) {
          throw rule('RESTRICTED', 'Someone enrolled is restricted from that kind of activity.');
        }
      }
      await this.assertLeader(tx, row.organizationId, row.facilityId, input.leaderId);
      for (const helper of input.assistantIds) {
        await this.assertLeader(tx, row.organizationId, row.facilityId, helper, 'assistantIds');
      }
      const changed = await tx.activity.updateMany({
        where: { id, version },
        data: { ...input, activityDate: toDate(input.activityDate), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'activity.updated', id, row, meta, tx);
    });
    await this.tellStaff(actor, id, 'An activity you lead or support was changed');
  }

  async close(
    actor: Principal,
    id: string,
    { version, status, outcome }: CloseActivityInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.planned(tx, actor, id);
      if (status === 'COMPLETED') {
        const { today } = await ownFacility(tx, actor, row.facilityId);
        if (fromDate(row.activityDate) > today) {
          throw rule('TOO_EARLY', 'That activity has not happened yet.');
        }
        if (row.participants.some((p) => p.status === 'ENROLLED')) {
          throw rule('ATTENDANCE_MISSING', 'Record who attended before completing it.');
        }
      }
      const changed = await tx.activity.updateMany({
        where: { id, version },
        data: { status, outcome, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'activity.closed', id, row, meta, tx, { status });
    });
    if (status === 'CANCELLED') {
      await this.tellStaff(actor, id, 'An activity you lead or support was cancelled');
    }
  }

  private async assertAllowed(
    tx: Prisma.TransactionClient,
    residentId: string,
    category: ActivityCategory,
  ) {
    const restriction = await tx.activityRestriction.findFirst({
      where: { residentId, liftedAt: null, categories: { has: category } },
    });
    if (restriction) {
      throw rule('RESTRICTED', `A clinical restriction applies: ${restriction.reason}`);
    }
  }

  private async assertRoom(tx: Prisma.TransactionClient, activity: Row, residentId: string) {
    if (!activity.capacity) return;
    const taken = await tx.activityParticipant.count({
      where: {
        activityId: activity.id,
        residentId: { not: residentId },
        status: { in: [...TAKES_PLACE] },
      },
    });
    if (taken >= activity.capacity) throw rule('ACTIVITY_FULL', 'Every place is taken.');
  }

  async enrol(actor: Principal, id: string, input: EnrolInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const activity = await this.planned(tx, actor, id);
      const resident = await this.resident(tx, actor, input.residentId);
      if (resident.facilityId !== activity.facilityId) {
        throw invalid('residentId', 'Choose a resident of this facility.');
      }
      await lock(tx, `engagement.${resident.id}`);
      await this.assertAllowed(tx, resident.id, activity.category);
      const profile = await tx.activityProfile.findUnique({ where: { residentId: resident.id } });
      const declines = profile?.declines.includes(activity.category) ?? false;
      if (declines && !input.preferenceOverride) {
        throw rule(
          'PREFERENCE',
          'This resident prefers not to join this kind of activity. Say why they are enrolled.',
        );
      }
      const key = { activityId_residentId: { activityId: id, residentId: resident.id } };
      const existing = await tx.activityParticipant.findUnique({ where: key });
      if (existing && (TAKES_PLACE as readonly string[]).includes(existing.status)) {
        throw rule('ALREADY_ENROLLED', 'This resident is already on the list.');
      }
      await this.assertRoom(tx, activity, resident.id);
      const data = {
        status: 'ENROLLED' as const,
        engagement: null,
        enjoyment: null,
        feedback: declines
          ? `Enrolled despite preference: ${input.preferenceOverride}`.slice(0, 1000)
          : null,
        recordedById: actor.userId,
      };
      await tx.activityParticipant.upsert({
        where: key,
        create: { ...data, activityId: id, residentId: resident.id },
        update: data,
      });
      await this.record(actor, 'activity.enrolled', id, activity, meta, tx, {
        residentId: resident.id,
      });
    });
  }

  async participation(
    actor: Principal,
    id: string,
    residentId: string,
    input: ParticipationInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const activity = await this.planned(tx, actor, id);
      await this.resident(tx, actor, residentId);
      await lock(tx, `engagement.${residentId}`);
      const key = { activityId_residentId: { activityId: id, residentId } };
      const existing = await tx.activityParticipant.findUnique({ where: key });
      if (!existing) throw new NotFoundException('That resident is not on the list.');
      if (input.status === 'ATTENDED' || input.status === 'ABSENT') {
        const { today } = await ownFacility(tx, actor, activity.facilityId);
        if (fromDate(activity.activityDate) > today) {
          throw rule('TOO_EARLY', 'Attendance is recorded on the day or afterwards.');
        }
      }
      if (input.status === 'ENROLLED' || input.status === 'ATTENDED') {
        // Attendance of someone already on the list is a record of fact; joining again is not.
        if (!(TAKES_PLACE as readonly string[]).includes(existing.status)) {
          throw rule('NOT_ENROLLED', 'Enrol this resident again first.');
        }
        if (input.status === 'ENROLLED')
          await this.assertAllowed(tx, residentId, activity.category);
      }
      const attended = input.status === 'ATTENDED';
      await tx.activityParticipant.update({
        where: key,
        data: {
          status: input.status,
          engagement: attended ? (input.engagement ?? null) : null,
          enjoyment: attended ? (input.enjoyment ?? null) : null,
          feedback: input.feedback ?? existing.feedback,
          recordedById: actor.userId,
        },
      });
      await this.record(actor, 'activity.participation_recorded', id, activity, meta, tx, {
        residentId,
        status: input.status,
      });
    });
  }

  // Preferences and restrictions

  async profile(actor: Principal, residentId: string): Promise<EngagementProfile> {
    await this.resident(this.prisma, actor, residentId);
    const [profile, restrictions, history] = await this.prisma.$transaction([
      this.prisma.activityProfile.findUnique({ where: { residentId } }),
      this.prisma.activityRestriction.findMany({
        where: { residentId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.activityParticipant.findMany({
        where: { residentId },
        include: { activity: true },
        orderBy: { activity: { activityDate: 'desc' } },
        take: 50,
      }),
    ]);
    const names = await namesOf(
      this.prisma,
      restrictions.flatMap((row) => [
        row.approvedById,
        ...(row.liftedById ? [row.liftedById] : []),
      ]),
    );
    return {
      interests: profile?.interests ?? null,
      declines: profile?.declines ?? [],
      consentNote: profile?.consentNote ?? null,
      restrictions: restrictions.map((row) => ({
        id: row.id,
        categories: row.categories,
        reason: row.reason,
        approvedBy: names(row.approvedById),
        at: row.createdAt.toISOString(),
        lifted:
          row.liftedById && row.liftedAt
            ? {
                by: names(row.liftedById),
                at: row.liftedAt.toISOString(),
                note: row.liftedNote ?? '',
              }
            : null,
      })),
      history: history.map((row) => ({
        activityId: row.activityId,
        title: row.activity.title,
        date: fromDate(row.activity.activityDate),
        status: row.status,
        engagement: row.engagement,
      })),
    };
  }

  async saveProfile(
    actor: Principal,
    residentId: string,
    input: ActivityProfileInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const resident = await this.resident(tx, actor, residentId);
      const data = { ...input, updatedById: actor.userId };
      await tx.activityProfile.upsert({
        where: { residentId },
        create: { ...data, residentId },
        update: data,
      });
      await this.record(actor, 'activity.preferences_saved', residentId, resident, meta, tx);
    });
  }

  async restrict(
    actor: Principal,
    residentId: string,
    input: ActivityRestrictionInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const resident = await this.access.current(actor, residentId, tx);
      await lock(tx, `engagement.${residentId}`);
      const row = await tx.activityRestriction.create({
        data: { ...input, residentId, approvedById: actor.userId },
      });
      // Anyone already signed up for what is now restricted comes off the list.
      const withdrawn = await tx.activityParticipant.updateMany({
        where: {
          residentId,
          status: 'ENROLLED',
          activity: { status: 'PLANNED', category: { in: input.categories } },
        },
        data: {
          status: 'WITHDRAWN',
          feedback: 'Withdrawn: a clinical restriction was added.',
          recordedById: actor.userId,
        },
      });
      await this.record(actor, 'activity.restriction_added', row.id, resident, meta, tx);
      return { id: row.id, withdrawn: withdrawn.count };
    });
  }

  async lift(actor: Principal, id: string, note: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.activityRestriction.findFirst({
        where: { id, resident: this.access.residents(actor) },
      });
      if (!found) throw new NotFoundException('Restriction not found.');
      const resident = await this.access.current(actor, found.residentId, tx);
      const changed = await tx.activityRestriction.updateMany({
        where: { id, liftedAt: null },
        data: { liftedAt: new Date(), liftedById: actor.userId, liftedNote: note },
      });
      if (changed.count !== 1) throw rule('ALREADY_LIFTED', 'That restriction was already lifted.');
      await this.record(actor, 'activity.restriction_lifted', id, resident, meta, tx);
    });
  }

  async report(actor: Principal, range: DateRange): Promise<EngagementReport> {
    const where: Prisma.ActivityWhereInput = {
      AND: [
        this.scope(actor),
        { activityDate: { gte: toDate(range.from), lte: toDate(range.to) } },
        { status: { not: 'CANCELLED' } },
      ],
    };
    const [activities, residents] = await this.prisma.$transaction([
      this.prisma.activity.findMany({
        where,
        select: {
          category: true,
          participants: {
            where: { status: 'ATTENDED' },
            select: { residentId: true, enjoyment: true },
          },
        },
      }),
      this.prisma.resident.findMany({
        where: { AND: [placeFilter(actor), { status: { in: [...OCCUPYING] } }] },
        select: { id: true },
      }),
    ]);
    const attended = activities.flatMap((row) => row.participants);
    const involved = new Set(attended.map((row) => row.residentId));
    const ratings = attended.flatMap((row) => (row.enjoyment ? [row.enjoyment] : []));
    const categories = [...new Set(activities.map((row) => row.category))].sort();
    return {
      ...range,
      activities: activities.length,
      attendances: attended.length,
      residentsInvolved: involved.size,
      residentsWithout: residents.filter((row) => !involved.has(row.id)).length,
      byCategory: categories.map((category) => {
        const rows = activities.filter((row) => row.category === category);
        return {
          category,
          held: rows.length,
          attended: rows.reduce((sum, row) => sum + row.participants.length, 0),
        };
      }),
      averageEnjoyment: ratings.length
        ? Math.round((ratings.reduce((sum, v) => sum + v, 0) / ratings.length) * 10) / 10
        : null,
    };
  }
}
