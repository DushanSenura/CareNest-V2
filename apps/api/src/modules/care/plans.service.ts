/** Assessments, care plans, their review workflow, goals and templates. */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AssessmentEntry,
  CareActivityDetail,
  CarePlanDetail,
  CarePlanSummary,
  CareResident,
  CareTemplateDetail,
} from '@carenest/types';
import type {
  AssessmentRecordInput,
  CarePlanQuery,
  CreateCarePlanInput,
  CreateTemplateInput,
  GoalProgressInput,
  PlanActionInput,
  PlanReviewInput,
  ReturnPlanInput,
  UpdateCarePlanInput,
  UpdateTemplateInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CarePlanStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { CareAccess, named, residentName, rule } from './common.js';
import { nowIn } from './schedule.js';

const summaryInclude = {
  resident: { select: { ...named.select, facility: { select: { timezone: true } } } },
} as const;
const planInclude = {
  ...summaryInclude,
  goals: {
    include: { progress: { orderBy: { createdAt: 'desc' } } },
    orderBy: { position: 'asc' },
  },
  activities: { orderBy: { position: 'asc' } },
  reviews: { orderBy: { createdAt: 'desc' } },
} as const;

type SummaryRow = Prisma.CarePlanGetPayload<{ include: typeof summaryInclude }>;

const toSummary = (row: SummaryRow): CarePlanSummary => ({
  id: row.id,
  resident: residentName(row.resident),
  title: row.title,
  status: row.status,
  revision: row.revision,
  startsOn: fromDate(row.startsOn),
  reviewOn: fromDate(row.reviewOn),
  reviewOverdue:
    row.status === 'ACTIVE' && fromDate(row.reviewOn) < nowIn(row.resident.facility.timezone).date,
});

export const toActivity = (row: CareActivityDetail): CareActivityDetail => ({
  id: row.id,
  category: row.category,
  title: row.title,
  instructions: row.instructions,
  priority: row.priority,
  times: row.times,
  weekdays: row.weekdays,
});

/** Activity values copied between plans and templates, without identifiers. */
const copy = (items: Omit<CareActivityDetail, 'id'>[]) =>
  items.map(({ category, title, instructions, priority, times, weekdays }, position) => ({
    category,
    title,
    instructions,
    priority,
    times,
    weekdays,
    position,
  }));

const goalRows = (goals: UpdateCarePlanInput['goals']) =>
  goals.map((goal, position) => ({
    description: goal.description,
    targetOn: goal.targetOn ? toDate(goal.targetOn) : null,
    position,
  }));

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  /** Current residents within reach, for the choices on care forms. */
  async residents(actor: Principal): Promise<CareResident[]> {
    const rows = await this.prisma.resident.findMany({
      where: {
        AND: [
          this.access.residents(actor),
          {
            status: {
              in: ['PENDING_ADMISSION', 'ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'],
            },
          },
        ],
      },
      include: {
        carePlans: {
          where: { status: { in: ['DRAFT', 'PENDING_REVIEW'] } },
          select: { id: true },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return rows.map((row) => ({
      ...residentName(row),
      reference: row.reference,
      status: row.status,
      facilityId: row.facilityId,
      hasOpenPlan: row.carePlans.length > 0,
    }));
  }

  // Assessments

  async assessments(actor: Principal, residentId: string): Promise<AssessmentEntry[]> {
    await this.access.resident(actor, residentId);
    const rows = await this.prisma.careAssessment.findMany({
      where: { residentId },
      orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.assessedById),
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      assessedOn: fromDate(row.assessedOn),
      mobility: row.mobility,
      personalCare: row.personalCare,
      continence: row.continence,
      eating: row.eating,
      summary: row.summary,
      recommendations: row.recommendations,
      nextDueOn: row.nextDueOn && fromDate(row.nextDueOn),
      assessedBy: names(row.assessedById),
    }));
  }

  async assess(
    actor: Principal,
    residentId: string,
    { assessedOn, nextDueOn, ...input }: AssessmentRecordInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.current(actor, residentId);
    if (assessedOn > nowIn(resident.timezone).date) {
      throw this.invalid('assessedOn', 'The date is in the future.');
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.careAssessment.create({
        data: {
          ...input,
          residentId,
          assessedOn: toDate(assessedOn),
          nextDueOn: nextDueOn ? toDate(nextDueOn) : null,
          assessedById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'care.assessment_recorded',
        'assessment',
        row.id,
        resident,
        meta,
        tx,
        { residentId },
      );
      return { id: row.id };
    });
  }

  // Plans

  async list(actor: Principal, query: CarePlanQuery) {
    const terms = query.search?.split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.CarePlanWhereInput = {
      resident: this.access.residents(actor),
      status: query.status,
      residentId: query.residentId,
      AND: terms.map((term) => ({
        OR: [
          { title: contains(term) },
          { resident: { firstName: contains(term) } },
          { resident: { lastName: contains(term) } },
        ],
      })),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.carePlan.findMany({
        where,
        include: summaryInclude,
        orderBy: [{ reviewOn: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.carePlan.count({ where }),
    ]);
    return new Page(rows.map(toSummary), total, query);
  }

  async detail(actor: Principal, id: string): Promise<CarePlanDetail> {
    this.access.assertProfiles(actor);
    const row = await this.prisma.carePlan.findFirst({
      where: { id, resident: this.access.residents(actor) },
      include: planInclude,
    });
    if (!row) throw new NotFoundException('Care plan not found.');
    const history = await this.prisma.carePlan.findMany({
      where: { residentId: row.residentId },
      select: { id: true, revision: true, title: true, status: true },
      orderBy: { revision: 'desc' },
    });
    const names = await namesOf(this.prisma, [
      row.createdById,
      ...(row.approvedById ? [row.approvedById] : []),
      ...row.goals.flatMap((goal) => goal.progress.map((item) => item.recordedById)),
      ...row.reviews.map((item) => item.reviewedById),
    ]);
    return {
      ...toSummary(row),
      instructions: row.instructions,
      preferences: row.preferences,
      activatedOn: row.activatedOn && fromDate(row.activatedOn),
      endedOn: row.endedOn && fromDate(row.endedOn),
      returnNote: row.returnNote,
      createdBy: names(row.createdById),
      approvedBy: row.approvedById ? names(row.approvedById) : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      version: row.version,
      today: nowIn(row.resident.facility.timezone).date,
      goals: row.goals.map((goal) => ({
        id: goal.id,
        description: goal.description,
        targetOn: goal.targetOn && fromDate(goal.targetOn),
        progress: goal.progress.map((item) => ({
          id: item.id,
          rating: item.rating,
          note: item.note,
          by: names(item.recordedById),
          at: item.createdAt.toISOString(),
        })),
      })),
      activities: row.activities.map(toActivity),
      reviews: row.reviews.map((item) => ({
        id: item.id,
        outcome: item.outcome,
        notes: item.notes,
        nextReviewOn: item.nextReviewOn && fromDate(item.nextReviewOn),
        by: names(item.reviewedById),
        at: item.createdAt.toISOString(),
      })),
      history,
    };
  }

  async create(actor: Principal, input: CreateCarePlanInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, input.residentId);
    const template = input.templateId
      ? await this.prisma.careTemplate.findFirst({
          where: { id: input.templateId, organizationId: resident.organizationId, active: true },
          include: { activities: { orderBy: { position: 'asc' } } },
        })
      : null;
    if (input.templateId && !template) throw new NotFoundException('Template not found.');
    return this.prisma.$transaction(async (tx) => {
      await this.assertNoOpenPlan(tx, resident.id);
      const row = await tx.carePlan.create({
        data: {
          residentId: resident.id,
          title: input.title,
          startsOn: toDate(input.startsOn),
          reviewOn: toDate(input.reviewOn),
          revision: await this.nextRevision(tx, resident.id),
          createdById: actor.userId,
          activities: template ? { create: copy(template.activities) } : undefined,
        },
      });
      await this.access.record(
        actor,
        'care.plan_created',
        'care_plan',
        row.id,
        resident,
        meta,
        tx,
        {
          residentId: resident.id,
        },
      );
      return { id: row.id };
    });
  }

  /** Replaces the whole content of a draft. */
  async update(
    actor: Principal,
    id: string,
    { version, goals, activities, startsOn, reviewOn, ...fields }: UpdateCarePlanInput,
    meta: RequestMeta,
  ) {
    const { resident } = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, version, ['DRAFT'], {
        ...fields,
        startsOn: toDate(startsOn),
        reviewOn: toDate(reviewOn),
      });
      await tx.careGoal.deleteMany({ where: { planId: id } });
      await tx.careActivity.deleteMany({ where: { planId: id } });
      await tx.careGoal.createMany({
        data: goalRows(goals).map((row) => ({ ...row, planId: id })),
      });
      await tx.careActivity.createMany({
        data: copy(
          activities.map((item) => ({ ...item, instructions: item.instructions ?? null })),
        ).map((row) => ({ ...row, planId: id })),
      });
      await this.access.record(actor, 'care.plan_saved', 'care_plan', id, resident, meta, tx);
    });
  }

  async submit(actor: Principal, id: string, input: PlanActionInput, meta: RequestMeta) {
    const { plan, resident } = await this.find(actor, id);
    const activities = await this.prisma.careActivity.count({ where: { planId: plan.id } });
    const goals = await this.prisma.careGoal.count({ where: { planId: plan.id } });
    if (!activities || !goals) {
      throw rule('PLAN_INCOMPLETE', 'Add at least one goal and one care activity first.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, ['DRAFT'], {
        status: 'PENDING_REVIEW',
        submittedById: actor.userId,
        returnNote: null,
      });
      await this.access.record(actor, 'care.plan_submitted', 'care_plan', id, resident, meta, tx);
    });
  }

  async return(actor: Principal, id: string, input: ReturnPlanInput, meta: RequestMeta) {
    const { resident } = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, ['PENDING_REVIEW'], {
        status: 'DRAFT',
        returnNote: input.note,
      });
      await this.access.record(actor, 'care.plan_returned', 'care_plan', id, resident, meta, tx);
    });
  }

  /** Puts the plan in force from its start date or today, replacing the previous one. */
  async approve(actor: Principal, id: string, input: PlanActionInput, meta: RequestMeta) {
    const { plan, resident } = await this.find(actor, id);
    if (resident.status === 'PENDING_ADMISSION') {
      throw rule('NOT_ADMITTED', 'Admit the resident before the plan takes effect.');
    }
    if ([plan.createdById, plan.submittedById].includes(actor.userId)) {
      const required = await this.prisma.organizationSettings.count({
        where: { organizationId: resident.organizationId, carePlanSecondReview: true },
      });
      if (required) {
        throw rule('SECOND_REVIEWER', 'Someone other than its writer must approve this plan.');
      }
    }
    const today = nowIn(resident.timezone).date;
    const startsOn = fromDate(plan.startsOn);
    const activatedOn = toDate(startsOn > today ? startsOn : today);
    await this.prisma.$transaction(async (tx) => {
      // The previous plan covers every day up to the one the new plan starts.
      await tx.carePlan.updateMany({
        where: { residentId: plan.residentId, status: 'ACTIVE' },
        data: { status: 'SUPERSEDED', endedOn: activatedOn, version: { increment: 1 } },
      });
      await this.move(tx, id, input.version, ['PENDING_REVIEW'], {
        status: 'ACTIVE',
        activatedOn,
        approvedById: actor.userId,
        approvedAt: new Date(),
      });
      await this.access.record(actor, 'care.plan_approved', 'care_plan', id, resident, meta, tx);
    });
  }

  async review(actor: Principal, id: string, input: PlanReviewInput, meta: RequestMeta) {
    const { plan, resident } = await this.find(actor, id);
    const today = nowIn(resident.timezone).date;
    if (input.outcome === 'CONTINUE' && input.nextReviewOn! <= today) {
      throw this.invalid('nextReviewOn', 'The next review must be after today.');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.move(
        tx,
        id,
        input.version,
        ['ACTIVE'],
        input.outcome === 'CONTINUE'
          ? { reviewOn: toDate(input.nextReviewOn!) }
          : input.outcome === 'COMPLETE'
            ? { status: 'COMPLETED', endedOn: toDate(today) }
            : {},
      );
      await tx.carePlanReview.create({
        data: {
          planId: id,
          outcome: input.outcome,
          notes: input.notes,
          nextReviewOn: input.nextReviewOn ? toDate(input.nextReviewOn) : null,
          reviewedById: actor.userId,
        },
      });
      await this.access.record(actor, 'care.plan_reviewed', 'care_plan', id, resident, meta, tx, {
        outcome: input.outcome,
      });
      if (input.outcome !== 'REVISE') return { revisionId: null };

      await this.assertNoOpenPlan(tx, plan.residentId);
      const [goals, activities] = [
        await tx.careGoal.findMany({ where: { planId: id }, orderBy: { position: 'asc' } }),
        await tx.careActivity.findMany({ where: { planId: id }, orderBy: { position: 'asc' } }),
      ];
      const reviewOn = new Date(toDate(today).getTime() + 90 * 86_400_000);
      const next = await tx.carePlan.create({
        data: {
          residentId: plan.residentId,
          title: plan.title,
          instructions: plan.instructions,
          preferences: plan.preferences,
          startsOn: toDate(today),
          reviewOn,
          revision: await this.nextRevision(tx, plan.residentId),
          createdById: actor.userId,
          goals: {
            create: goals.map(({ description, targetOn, position }) => ({
              description,
              targetOn,
              position,
            })),
          },
          activities: { create: copy(activities) },
        },
      });
      return { revisionId: next.id };
    });
  }

  async progress(actor: Principal, goalId: string, input: GoalProgressInput, meta: RequestMeta) {
    const goal = await this.prisma.careGoal.findFirst({
      where: { id: goalId, plan: { resident: this.access.residents(actor) } },
      include: { plan: true },
    });
    if (!goal) throw new NotFoundException('Goal not found.');
    const resident = await this.access.current(actor, goal.plan.residentId);
    if (goal.plan.status !== 'ACTIVE') {
      throw rule('PLAN_NOT_ACTIVE', 'Progress is recorded on the plan in force.');
    }
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.careGoalProgress.create({
        data: { ...input, goalId, recordedById: actor.userId },
      });
      await this.access.record(
        actor,
        'care.progress_recorded',
        'care_goal',
        row.id,
        resident,
        meta,
        tx,
        { rating: input.rating },
      );
    });
  }

  // Templates

  async templates(actor: Principal): Promise<CareTemplateDetail[]> {
    const { organizationId } = actor.scope;
    if (!organizationId) return [];
    const rows = await this.prisma.careTemplate.findMany({
      where: { organizationId },
      include: { activities: { orderBy: { position: 'asc' } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      active: row.active,
      version: row.version,
      activities: row.activities.map(toActivity),
    }));
  }

  async createTemplate(actor: Principal, input: CreateTemplateInput, meta: RequestMeta) {
    const organizationId = this.organizationOf(actor);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.careTemplate.create({
        data: {
          organizationId,
          name: input.name,
          description: input.description,
          activities: {
            create: copy(
              input.activities.map((item) => ({
                ...item,
                instructions: item.instructions ?? null,
              })),
            ),
          },
        },
      });
      await this.templateAudit(actor, 'care.template_created', row.id, organizationId, meta, tx);
      return { id: row.id };
    });
  }

  async updateTemplate(
    actor: Principal,
    id: string,
    { version, activities, ...fields }: UpdateTemplateInput,
    meta: RequestMeta,
  ) {
    const organizationId = this.organizationOf(actor);
    if (!(await this.prisma.careTemplate.count({ where: { id, organizationId } }))) {
      throw new NotFoundException('Template not found.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.careTemplate.updateMany({
        where: { id, version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await tx.careTemplateActivity.deleteMany({ where: { templateId: id } });
      await tx.careTemplateActivity.createMany({
        data: copy(
          activities.map((item) => ({ ...item, instructions: item.instructions ?? null })),
        ).map((row) => ({ ...row, templateId: id })),
      });
      await this.templateAudit(actor, 'care.template_updated', id, organizationId, meta, tx);
    });
  }

  // Internals

  private async find(actor: Principal, id: string) {
    const plan = await this.prisma.carePlan.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!plan) throw new NotFoundException('Care plan not found.');
    return { plan, resident: await this.access.current(actor, plan.residentId) };
  }

  /** Advances the plan only if nobody else has changed it. */
  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: CarePlanStatus[],
    data: Prisma.CarePlanUncheckedUpdateManyInput,
  ) {
    const updated = await tx.carePlan.updateMany({
      where: { id, version, status: { in: from } },
      data: { ...data, version: { increment: 1 } },
    });
    if (updated.count === 1) return;
    const current = await tx.carePlan.findUnique({ where: { id }, select: { status: true } });
    if (current && !from.includes(current.status)) {
      throw rule('INVALID_TRANSITION', 'That is not possible at this stage of the plan.');
    }
    throw new ConflictException(versionConflict());
  }

  private async assertNoOpenPlan(tx: Prisma.TransactionClient, residentId: string) {
    const open = await tx.carePlan.count({
      where: { residentId, status: { in: ['DRAFT', 'PENDING_REVIEW'] } },
    });
    if (open) throw rule('PLAN_IN_PROGRESS', 'This resident already has a plan being prepared.');
  }

  private async nextRevision(tx: Prisma.TransactionClient, residentId: string) {
    const last = await tx.carePlan.aggregate({
      where: { residentId },
      _max: { revision: true },
    });
    return (last._max.revision ?? 0) + 1;
  }

  private organizationOf(actor: Principal): string {
    const { organizationId } = actor.scope;
    if (!organizationId) throw new NotFoundException('Template not found.');
    return organizationId;
  }

  private templateAudit(
    actor: Principal,
    action: string,
    id: string,
    organizationId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      'care_template',
      id,
      { organizationId, facilityId: actor.scope.facilityId! },
      meta,
      tx,
    );
  }

  private invalid(path: string, message: string) {
    return new BadRequestException({
      code: 'VALIDATION_FAILED',
      message,
      details: [{ path, message }],
    });
  }
}
