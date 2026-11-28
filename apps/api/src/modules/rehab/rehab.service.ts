/** Rehabilitation plans, therapy sessions, progress and assistive equipment. */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  EquipmentEntry,
  RehabPlanDetail,
  RehabPlanSummary,
  RehabSummary,
  TherapySessionEntry,
} from '@carenest/types';
import type {
  ActivateRehabPlanInput,
  AssignEquipmentInput,
  CloseRehabPlanInput,
  CreateRehabPlanInput,
  CreateSessionInput,
  EquipmentQuery,
  RehabPlanQuery,
  RehabProgressInput,
  ReturnEquipmentInput,
  SessionOutcomeInput,
  TherapySessionQuery,
  UpdateRehabPlanInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';

const planInclude = { resident: named } as const;
const detailInclude = {
  resident: named,
  goals: {
    orderBy: { position: 'asc' },
    include: { progress: { orderBy: { createdAt: 'desc' } } },
  },
  exercises: { orderBy: { position: 'asc' } },
} as const;
const sessionInclude = { resident: named, plan: { select: { id: true, title: true } } } as const;
type PlanRow = Prisma.RehabPlanGetPayload<{ include: typeof planInclude }>;
type SessionRow = Prisma.TherapySessionGetPayload<{ include: typeof sessionInclude }>;

const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

@Injectable()
export class RehabService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  private log(
    actor: Principal,
    action: string,
    type: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(actor, action, type, id, place, meta, tx, undefined, 'CLINICAL');
  }

  private search(term: string | undefined): Prisma.ResidentWhereInput {
    return term
      ? {
          OR: [
            { firstName: contains(term) },
            { lastName: contains(term) },
            { reference: contains(term) },
          ],
        }
      : {};
  }

  private reachable(actor: Principal, term?: string): Prisma.ResidentWhereInput {
    return { AND: [this.access.residents(actor), this.search(term)] };
  }

  // Plans

  async plans(actor: Principal, query: RehabPlanQuery) {
    const where: Prisma.RehabPlanWhereInput = {
      resident: this.reachable(actor, query.search),
      residentId: query.residentId,
      status: query.status,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.rehabPlan.findMany({
        where,
        include: planInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.rehabPlan.count({ where }),
    ]);
    return new Page(await this.presentPlans(actor, rows), total, query);
  }

  private async presentPlans(actor: Principal, rows: PlanRow[]): Promise<RehabPlanSummary[]> {
    const today = await this.access.todayFor(actor);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.createdById),
    );
    return rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      title: row.title,
      status: row.status,
      startsOn: fromDate(row.startsOn),
      reviewOn: fromDate(row.reviewOn),
      reviewOverdue: row.status === 'ACTIVE' && fromDate(row.reviewOn) < today,
      createdBy: names(row.createdById),
    }));
  }

  async plan(actor: Principal, id: string): Promise<RehabPlanDetail> {
    const row = await this.prisma.rehabPlan.findFirst({
      where: { id, resident: this.access.residents(actor) },
      include: detailInclude,
    });
    if (!row) throw new NotFoundException('Rehabilitation plan not found.');
    const [summary] = await this.presentPlans(actor, [row]);
    const names = await namesOf(this.prisma, [
      ...(row.approvedById ? [row.approvedById] : []),
      ...row.goals.flatMap((goal) => goal.progress.map((p) => p.recordedById)),
    ]);
    return {
      ...summary!,
      precautions: row.precautions,
      approved: row.approvedAt
        ? { by: names(row.approvedById!), at: row.approvedAt.toISOString() }
        : null,
      closingNote: row.closingNote,
      goals: row.goals.map((goal) => ({
        id: goal.id,
        description: goal.description,
        target: goal.target,
        progress: goal.progress.map((entry) => ({
          id: entry.id,
          rating: entry.rating,
          note: entry.note,
          by: names(entry.recordedById),
          at: entry.createdAt.toISOString(),
        })),
      })),
      exercises: row.exercises.map(({ id: exerciseId, name, instructions, frequency }) => ({
        id: exerciseId,
        name,
        instructions,
        frequency,
      })),
      version: row.version,
    };
  }

  /** One draft per resident, optionally starting from an earlier plan's goals and exercises. */
  async createPlan(
    actor: Principal,
    { residentId, copyFromId, startsOn, reviewOn, ...fields }: CreateRehabPlanInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.current(actor, residentId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, `rehab.${residentId}`);
      if (await tx.rehabPlan.count({ where: { residentId, status: 'DRAFT' } })) {
        throw rule('PLAN_IN_PROGRESS', 'A draft plan already exists for this resident.');
      }
      const source = copyFromId
        ? await tx.rehabPlan.findFirst({
            where: { id: copyFromId, residentId },
            include: { goals: true, exercises: true },
          })
        : null;
      if (copyFromId && !source) throw invalid('copyFromId', 'Choose a plan of this resident.');
      const row = await tx.rehabPlan.create({
        data: {
          ...fields,
          residentId,
          startsOn: toDate(startsOn),
          reviewOn: toDate(reviewOn),
          createdById: actor.userId,
          goals: {
            create: source?.goals.map(({ position, description, target }) => ({
              position,
              description,
              target,
            })),
          },
          exercises: {
            create: source?.exercises.map(({ position, name, instructions, frequency }) => ({
              position,
              name,
              instructions,
              frequency,
            })),
          },
        },
      });
      await this.log(actor, 'rehab_plan.created', 'rehab_plan', row.id, resident, meta, tx);
      return { id: row.id };
    });
  }

  async updatePlan(
    actor: Principal,
    id: string,
    { version, goals, exercises, startsOn, reviewOn, ...fields }: UpdateRehabPlanInput,
    meta: RequestMeta,
  ) {
    const { row, resident } = await this.findPlan(actor, id, 'DRAFT');
    await this.prisma.$transaction(async (tx) => {
      await this.movePlan(tx, row.id, version, 'DRAFT', {
        ...fields,
        startsOn: toDate(startsOn),
        reviewOn: toDate(reviewOn),
      });
      // A draft has no progress yet, so its contents can simply be replaced.
      await tx.rehabGoal.deleteMany({ where: { planId: id } });
      await tx.rehabExercise.deleteMany({ where: { planId: id } });
      await tx.rehabGoal.createMany({
        data: goals.map((goal, position) => ({ ...goal, position, planId: id })),
      });
      await tx.rehabExercise.createMany({
        data: exercises.map((exercise, position) => ({ ...exercise, position, planId: id })),
      });
      await this.log(actor, 'rehab_plan.updated', 'rehab_plan', id, resident, meta, tx);
    });
    return this.plan(actor, id);
  }

  async activatePlan(
    actor: Principal,
    id: string,
    { version }: ActivateRehabPlanInput,
    meta: RequestMeta,
  ) {
    const { row, resident } = await this.findPlan(actor, id, 'DRAFT');
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, `rehab.${row.residentId}`);
      if (!(await tx.rehabGoal.count({ where: { planId: id } }))) {
        throw rule('PLAN_INCOMPLETE', 'Add at least one goal before starting the plan.');
      }
      if (await tx.rehabPlan.count({ where: { residentId: row.residentId, status: 'ACTIVE' } })) {
        throw rule('ACTIVE_PLAN_EXISTS', 'Complete or discontinue the plan in force first.');
      }
      await this.movePlan(tx, id, version, 'DRAFT', {
        status: 'ACTIVE',
        approvedAt: new Date(),
        approvedById: actor.userId,
      });
      await this.log(actor, 'rehab_plan.activated', 'rehab_plan', id, resident, meta, tx);
    });
    return this.plan(actor, id);
  }

  async closePlan(actor: Principal, id: string, input: CloseRehabPlanInput, meta: RequestMeta) {
    const found = await this.findPlan(actor, id);
    const { row, resident } = found;
    if (row.status !== 'ACTIVE' && row.status !== 'DRAFT') {
      throw rule('PLAN_CLOSED', 'This plan is already closed.');
    }
    if (row.status === 'DRAFT' && input.outcome === 'COMPLETED') {
      throw rule('PLAN_NOT_STARTED', 'A draft can only be discontinued.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.movePlan(tx, id, input.version, row.status as 'DRAFT' | 'ACTIVE', {
        status: input.outcome,
        closingNote: input.note,
        endedAt: new Date(),
      });
      await tx.therapySession.updateMany({
        where: {
          planId: id,
          status: 'SCHEDULED',
          sessionDate: { gt: toDate(nowIn(resident.timezone).date) },
        },
        data: { status: 'CANCELLED', notes: 'The plan was closed.', version: { increment: 1 } },
      });
      await this.log(
        actor,
        `rehab_plan.${input.outcome.toLowerCase()}`,
        'rehab_plan',
        id,
        resident,
        meta,
        tx,
      );
    });
    return this.plan(actor, id);
  }

  async progress(actor: Principal, goalId: string, input: RehabProgressInput, meta: RequestMeta) {
    const goal = await this.prisma.rehabGoal.findFirst({
      where: { id: goalId, plan: { resident: this.access.residents(actor) } },
      include: { plan: true },
    });
    if (!goal) throw new NotFoundException('Goal not found.');
    if (goal.plan.status !== 'ACTIVE') {
      throw rule('PLAN_NOT_ACTIVE', 'Progress is recorded against a plan in force.');
    }
    const resident = await this.access.current(actor, goal.plan.residentId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.rehabProgress.create({
        data: { ...input, goalId, recordedById: actor.userId },
      });
      await this.log(actor, 'rehab_progress.recorded', 'rehab_goal', goalId, resident, meta, tx);
      return { id: row.id };
    });
  }

  private async findPlan(actor: Principal, id: string, status?: 'DRAFT') {
    const row = await this.prisma.rehabPlan.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Rehabilitation plan not found.');
    if (status && row.status !== status) {
      throw rule('PLAN_LOCKED', 'Only a draft plan can be changed. Start a new one to revise it.');
    }
    const resident = status
      ? await this.access.current(actor, row.residentId)
      : await this.access.resident(actor, row.residentId);
    return { row, resident };
  }

  private async movePlan(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: 'DRAFT' | 'ACTIVE',
    data: Prisma.RehabPlanUncheckedUpdateManyInput,
  ) {
    const updated = await tx.rehabPlan.updateMany({
      where: { id, version, status: from },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  /** Serializes decisions that depend on what else exists. */
  private lock(tx: Prisma.TransactionClient, key: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.${key}`}))`;
  }

  // Therapy sessions

  async sessions(actor: Principal, query: TherapySessionQuery) {
    const today = toDate(await this.access.todayFor(actor));
    const where: Prisma.TherapySessionWhereInput = {
      resident: this.reachable(actor, query.search),
      residentId: query.residentId,
      status: query.status,
      sessionDate:
        query.when === 'today'
          ? today
          : query.when === 'upcoming'
            ? { gt: today }
            : query.when === 'past'
              ? { lt: today }
              : undefined,
    };
    const direction = query.when === 'past' || !query.when ? 'desc' : 'asc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.therapySession.findMany({
        where,
        include: sessionInclude,
        orderBy: [{ sessionDate: direction }, { startTime: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.therapySession.count({ where }),
    ]);
    return new Page(await this.presentSessions(rows), total, query);
  }

  private async presentSessions(rows: SessionRow[]): Promise<TherapySessionEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.therapistId),
    );
    return rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      plan: row.plan,
      sessionDate: fromDate(row.sessionDate),
      startTime: row.startTime,
      durationMinutes: row.durationMinutes,
      therapist: names(row.therapistId),
      purpose: row.purpose,
      status: row.status,
      notes: row.notes,
      painBefore: row.painBefore,
      painAfter: row.painAfter,
      version: row.version,
    }));
  }

  /** The person booking the session leads it. Neither they nor the resident can be double-booked. */
  async createSession(actor: Principal, input: CreateSessionInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, input.residentId);
    if (input.sessionDate < nowIn(resident.timezone).date) {
      throw invalid('sessionDate', 'Choose today or a later day.');
    }
    return this.prisma.$transaction(async (tx) => {
      if (input.planId) {
        const plan = await tx.rehabPlan.count({
          where: { id: input.planId, residentId: input.residentId, status: 'ACTIVE' },
        });
        if (!plan) throw invalid('planId', 'Choose the plan in force for this resident.');
      }
      await this.lock(tx, `therapy.${input.sessionDate}`);
      const booked = await tx.therapySession.findMany({
        where: {
          sessionDate: toDate(input.sessionDate),
          status: 'SCHEDULED',
          OR: [{ therapistId: actor.userId }, { residentId: input.residentId }],
        },
      });
      const start = minutes(input.startTime);
      const end = start + input.durationMinutes;
      const clash = booked.some(
        (other) =>
          start < minutes(other.startTime) + other.durationMinutes &&
          minutes(other.startTime) < end,
      );
      if (clash) {
        throw rule('SESSION_CLASH', 'You or the resident already have a session at that time.');
      }
      const row = await tx.therapySession.create({
        data: {
          ...input,
          sessionDate: toDate(input.sessionDate),
          therapistId: actor.userId,
          createdById: actor.userId,
        },
      });
      await this.log(
        actor,
        'therapy_session.booked',
        'therapy_session',
        row.id,
        resident,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async recordOutcome(
    actor: Principal,
    id: string,
    { version, ...outcome }: SessionOutcomeInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.therapySession.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Session not found.');
    if (row.status !== 'SCHEDULED') {
      throw rule('SESSION_RECORDED', 'This session has already been recorded.');
    }
    const resident = await this.access.resident(actor, row.residentId);
    if (
      outcome.status !== 'CANCELLED' &&
      fromDate(row.sessionDate) > nowIn(resident.timezone).date
    ) {
      throw rule('SESSION_IN_FUTURE', 'A future session can only be cancelled.');
    }
    await this.prisma.$transaction(async (tx) => {
      const attended = outcome.status === 'ATTENDED';
      const updated = await tx.therapySession.updateMany({
        where: { id, version, status: 'SCHEDULED' },
        data: {
          status: outcome.status,
          notes: outcome.notes,
          painBefore: attended ? (outcome.painBefore ?? null) : null,
          painAfter: attended ? (outcome.painAfter ?? null) : null,
          recordedAt: new Date(),
          recordedById: actor.userId,
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.log(actor, 'therapy_session.recorded', 'therapy_session', id, resident, meta, tx);
    });
    return { id };
  }

  // Assistive equipment

  async equipment(actor: Principal, query: EquipmentQuery) {
    const where: Prisma.AssistiveEquipmentWhereInput = {
      resident: this.access.residents(actor),
      residentId: query.residentId,
      returnedOn:
        query.returned === 'true' ? { not: null } : query.returned === 'false' ? null : undefined,
      ...(query.search ? { item: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.assistiveEquipment.findMany({
        where,
        include: { resident: named },
        orderBy: [{ assignedOn: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.assistiveEquipment.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((r) => [r.assignedById, ...(r.returnedById ? [r.returnedById] : [])]),
    );
    const items: EquipmentEntry[] = rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      item: row.item,
      identifier: row.identifier,
      instructions: row.instructions,
      assignedOn: fromDate(row.assignedOn),
      assignedBy: names(row.assignedById),
      returned: row.returnedOn
        ? {
            on: fromDate(row.returnedOn),
            note: row.returnNote ?? '',
            by: names(row.returnedById!),
          }
        : null,
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  async assign(actor: Principal, input: AssignEquipmentInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, input.residentId);
    if (input.assignedOn > nowIn(resident.timezone).date) {
      throw invalid('assignedOn', 'The date cannot be in the future.');
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.assistiveEquipment.create({
        data: { ...input, assignedOn: toDate(input.assignedOn), assignedById: actor.userId },
      });
      await this.log(
        actor,
        'equipment.assigned',
        'assistive_equipment',
        row.id,
        resident,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async giveBack(actor: Principal, id: string, input: ReturnEquipmentInput, meta: RequestMeta) {
    const row = await this.prisma.assistiveEquipment.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Equipment record not found.');
    if (row.returnedOn) throw rule('ALREADY_RETURNED', 'This equipment was already returned.');
    const resident = await this.access.resident(actor, row.residentId);
    if (
      input.returnedOn < fromDate(row.assignedOn) ||
      input.returnedOn > nowIn(resident.timezone).date
    ) {
      throw invalid('returnedOn', 'Choose a day between assignment and today.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.assistiveEquipment.updateMany({
        where: { id, version: input.version, returnedOn: null },
        data: {
          returnedOn: toDate(input.returnedOn),
          returnNote: input.note,
          returnedById: actor.userId,
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.log(actor, 'equipment.returned', 'assistive_equipment', id, resident, meta, tx);
    });
    return { id };
  }

  async summary(actor: Principal): Promise<RehabSummary> {
    const resident = this.access.residents(actor);
    const today = await this.access.todayFor(actor);
    const todayRows = await this.prisma.therapySession.findMany({
      where: { resident, sessionDate: toDate(today) },
      include: sessionInclude,
      orderBy: { startTime: 'asc' },
      take: 50,
    });
    const goals = await this.prisma.rehabGoal.findMany({
      where: { plan: { resident, status: 'ACTIVE' } },
      include: { progress: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    const progress = { ON_TRACK: 0, AT_RISK: 0, NOT_PROGRESSING: 0, ACHIEVED: 0 };
    for (const goal of goals) {
      const latest = goal.progress[0];
      if (latest) progress[latest.rating] += 1;
    }
    // A referral stays open until its latest signed version says otherwise.
    const referrals = await this.prisma.clinicalRecord.findMany({
      where: { resident, kind: 'REHAB_REFERRAL', signedAt: { not: null } },
      include: { versions: { orderBy: { number: 'desc' }, take: 1 } },
      take: 1000,
    });
    return {
      activePlans: await this.prisma.rehabPlan.count({ where: { resident, status: 'ACTIVE' } }),
      plansDueReview: await this.prisma.rehabPlan.count({
        where: { resident, status: 'ACTIVE', reviewOn: { lte: toDate(today) } },
      }),
      sessionsToday: await this.presentSessions(todayRows),
      sessionsAwaitingOutcome: await this.prisma.therapySession.count({
        where: { resident, status: 'SCHEDULED', sessionDate: { lt: toDate(today) } },
      }),
      openReferrals: referrals.filter(
        (row) => (row.versions[0]!.data as { state?: string }).state === 'OPEN',
      ).length,
      equipmentOut: await this.prisma.assistiveEquipment.count({
        where: { resident, returnedOn: null },
      }),
      progress,
    };
  }
}
