/** Dietary requirements, nutrition assessments and individual diet plans. */
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import type {
  DietPlanEntry,
  DietRequirement,
  DietTemplateEntry,
  NutritionRecord,
} from '@carenest/types';
import type {
  ActivateDietPlanInput,
  CreateDietPlanInput,
  DietRequirementQuery,
  DietReviewInput,
  CreateDietTemplateInput,
  NutritionEntryInput,
  UpdateDietTemplateInput,
  EndDietPlanInput,
  NutritionAssessmentInput,
  UpdateDietPlanInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { CareAccess, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock, organizationOf } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { Diners, dinerSelect, foodAllergies, roomOf } from './diners.js';
import { bodyMassIndex } from './safety.js';

const day = (value: Date | null) => (value ? fromDate(value) : null);
const amount = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

@Injectable()
export class NutritionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly diners: Diners,
  ) {}

  async requirements(actor: Principal, query: DietRequirementQuery) {
    const today = await this.access.todayFor(actor);
    const where: Prisma.ResidentWhereInput = {
      AND: [
        this.diners.where(actor),
        query.facilityId ? { facilityId: query.facilityId } : {},
        query.attention === 'no-plan' ? { dietPlans: { none: { status: 'ACTIVE' } } } : {},
        query.attention === 'review'
          ? { dietPlans: { some: { status: 'ACTIVE', reviewOn: { lte: toDate(today) } } } }
          : {},
        query.search
          ? {
              OR: [{ firstName: contains(query.search) }, { lastName: contains(query.search) }],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resident.findMany({
        where,
        select: dinerSelect,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.resident.count({ where }),
    ]);
    const allergies = await foodAllergies(
      this.prisma,
      rows.map((row) => row.id),
    );
    const items: DietRequirement[] = rows.map((row) => {
      const plan = row.dietPlans[0];
      return {
        id: row.id,
        resident: residentName(row),
        facility: row.facility,
        room: roomOf(row),
        profileNote: row.dietaryRequirements,
        plan: plan
          ? {
              texture: plan.texture,
              fluids: plan.fluids,
              dietTypes: plan.dietTypes,
              avoid: plan.avoid,
              preferences: plan.preferences,
              instructions: plan.instructions,
              intolerances: plan.intolerances,
              culturalRequirements: plan.culturalRequirements,
              feedingAssistance: plan.feedingAssistance,
              reviewOn: fromDate(plan.reviewOn),
              reviewDue: fromDate(plan.reviewOn) <= today,
            }
          : null,
        allergies: allergies(row.id),
      };
    });
    return new Page(items, total, query);
  }

  async record(actor: Principal, residentId: string): Promise<NutritionRecord> {
    const subject = await this.access.resident(actor, residentId);
    const since = toDate(addDays(todayIn(subject.timezone), -6));
    const [resident, plans, assessments, vitals, meals, entries] = await this.prisma.$transaction([
      this.prisma.resident.findUniqueOrThrow({ where: { id: residentId } }),
      this.prisma.dietPlan.findMany({
        where: { residentId },
        include: { reviews: { orderBy: { createdAt: 'desc' } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.nutritionAssessment.findMany({
        where: { residentId },
        orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
      this.prisma.vitalSet.findMany({
        // A corrected set is no longer evidence of anything.
        where: { residentId, weight: { not: null } },
        orderBy: { takenAt: 'desc' },
        take: 100,
      }),
      this.prisma.mealOrder.findMany({
        where: { residentId, mealDate: { gte: since }, status: { in: ['DELIVERED', 'MISSED'] } },
      }),
      this.prisma.nutritionEntry.findMany({
        where: { residentId, occurredOn: { gte: since } },
        orderBy: [{ occurredOn: 'desc' }, { occurredTime: 'desc' }],
        take: 200,
      }),
    ]);
    const corrected = new Set(
      (
        await this.prisma.vitalSet.findMany({
          where: { residentId, correctsId: { not: null } },
          select: { correctsId: true },
        })
      ).map((row) => row.correctsId),
    );
    const names = await namesOf(this.prisma, [
      ...plans.flatMap((plan) => [
        plan.authorId,
        ...(plan.approvedById ? [plan.approvedById] : []),
        ...plan.reviews.map((review) => review.reviewedById),
      ]),
      ...assessments.map((row) => row.assessedById),
      ...entries.map((row) => row.recordedById),
    ]);
    const weights: NutritionRecord['weights'] = [
      ...assessments.flatMap((row) =>
        row.weightKg === null
          ? []
          : [
              {
                takenOn: fromDate(row.assessedOn),
                kilograms: Number(row.weightKg),
                source: 'ASSESSMENT' as const,
              },
            ],
      ),
      ...vitals
        .filter((row) => !corrected.has(row.id))
        .map((row) => ({
          takenOn: todayIn(subject.timezone, row.takenAt),
          kilograms: Number(row.weight),
          source: 'VITALS' as const,
        })),
    ].sort((a, b) => b.takenOn.localeCompare(a.takenOn));
    const eaten = meals.flatMap((meal) =>
      meal.status === 'DELIVERED' && meal.intakePercent !== null ? [meal.intakePercent] : [],
    );
    const today = todayIn(subject.timezone);
    const days = Array.from({ length: 7 }, (_, back) => {
      const date = addDays(today, -back);
      const served = meals.filter((meal) => fromDate(meal.mealDate) === date);
      const drinks = [...served, ...entries.filter((row) => fromDate(row.occurredOn) === date)]
        .map((row) => row.fluidMl)
        .filter((value) => value !== null);
      return {
        date,
        // Nothing recorded is not the same as nothing drunk.
        fluidMl: drinks.length ? drinks.reduce((sum, value) => sum + value, 0) : null,
        missed: served.filter((meal) => meal.status === 'MISSED' && !meal.refused).length,
        refused: served.filter((meal) => meal.refused).length,
      };
    });
    const missed = days.reduce((sum, row) => sum + row.missed, 0);
    const refused = days.reduce((sum, row) => sum + row.refused, 0);
    const recent = weights.filter((row) => row.takenOn >= addDays(today, -30));
    const [latest, earliest] = [recent[0], recent.at(-1)];
    const weightChange =
      latest && earliest && latest.takenOn !== earliest.takenOn
        ? {
            from: earliest.takenOn,
            to: latest.takenOn,
            kilograms: Math.round((latest.kilograms - earliest.kilograms) * 10) / 10,
            percent: Math.round((latest.kilograms / earliest.kilograms - 1) * 1000) / 10,
          }
        : null;
    const target = plans.find((plan) => plan.status === 'ACTIVE')?.fluidTargetMl;
    const notices: string[] = [];
    if (target) {
      // Today is not over, so it is not judged.
      const full = days.slice(1);
      const below = full.filter((row) => row.fluidMl !== null && row.fluidMl < target).length;
      const blank = full.filter((row) => row.fluidMl === null).length;
      if (below)
        notices.push(`Recorded fluid was below ${target} ml on ${below} of the last 6 days.`);
      if (blank) notices.push(`No fluid was recorded on ${blank} of the last 6 days.`);
    }
    if (refused) notices.push(`Meals refused in the last seven days: ${refused}.`);
    if (missed) notices.push(`Meals missed in the last seven days: ${missed}.`);
    return {
      days,
      entries: entries.map((row) => ({
        id: row.id,
        kind: row.kind,
        date: fromDate(row.occurredOn),
        time: row.occurredTime,
        detail: row.detail,
        fluidMl: row.fluidMl,
        by: names(row.recordedById),
      })),
      weightChange,
      notices,
      resident: residentName(resident),
      profileNote: resident.dietaryRequirements,
      plans: plans.map((plan): DietPlanEntry => ({
        id: plan.id,
        status: plan.status,
        texture: plan.texture,
        fluids: plan.fluids,
        dietTypes: plan.dietTypes,
        avoid: plan.avoid,
        preferences: plan.preferences,
        instructions: plan.instructions,
        goals: plan.goals,
        fluidTargetMl: plan.fluidTargetMl,
        intolerances: plan.intolerances,
        culturalRequirements: plan.culturalRequirements,
        feedingAssistance: plan.feedingAssistance,
        calorieTarget: plan.calorieTarget,
        proteinTargetG: plan.proteinTargetG,
        nutrientTargets: plan.nutrientTargets,
        startsOn: fromDate(plan.startsOn),
        reviewOn: fromDate(plan.reviewOn),
        author: names(plan.authorId),
        approved:
          plan.approvedById && plan.approvedAt
            ? { by: names(plan.approvedById), at: plan.approvedAt.toISOString() }
            : null,
        endNote: plan.endNote,
        reviews: plan.reviews.map((review) => ({
          id: review.id,
          note: review.note,
          nextReviewOn: fromDate(review.nextReviewOn),
          by: names(review.reviewedById),
          at: review.createdAt.toISOString(),
        })),
        version: plan.version,
      })),
      assessments: assessments.map((row) => ({
        id: row.id,
        assessedOn: fromDate(row.assessedOn),
        weightKg: amount(row.weightKg),
        heightCm: amount(row.heightCm),
        bmi: bodyMassIndex(amount(row.weightKg), amount(row.heightCm)),
        appetite: row.appetite,
        risk: row.risk,
        swallowing: row.swallowing,
        findings: row.findings,
        goals: row.goals,
        nextDueOn: day(row.nextDueOn),
        assessedBy: names(row.assessedById),
      })),
      weights: weights.slice(0, 50),
      intake: {
        meals: meals.filter((meal) => meal.status === 'DELIVERED').length,
        averagePercent: eaten.length
          ? Math.round(eaten.reduce((sum, value) => sum + value, 0) / eaten.length)
          : null,
        fluidMl: days.reduce((sum, row) => sum + (row.fluidMl ?? 0), 0),
        missed,
        refused,
      },
    };
  }

  async assess(
    actor: Principal,
    residentId: string,
    { assessedOn, nextDueOn, ...input }: NutritionAssessmentInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const subject = await this.access.current(actor, residentId, tx);
      if (assessedOn > todayIn(subject.timezone)) {
        throw invalid('assessedOn', 'The assessment cannot be in the future.');
      }
      const row = await tx.nutritionAssessment.create({
        data: {
          ...input,
          residentId,
          assessedOn: toDate(assessedOn),
          nextDueOn: nextDueOn ? toDate(nextDueOn) : null,
          assessedById: actor.userId,
        },
      });
      await this.audit(actor, 'nutrition.assessed', row.id, subject, meta, tx);
      return { id: row.id };
    });
  }

  async addEntry(
    actor: Principal,
    residentId: string,
    { occurredOn, ...input }: NutritionEntryInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Carers may only record for the people they look after.
      const reachable = await tx.resident.findFirst({
        where: { AND: [this.diners.where(actor), { id: residentId }] },
        select: { id: true },
      });
      if (!reachable) throw new NotFoundException('Resident not found.');
      const subject = await this.access.current(actor, residentId, tx);
      if (occurredOn > todayIn(subject.timezone)) {
        throw invalid('occurredOn', 'This cannot be in the future.');
      }
      const row = await tx.nutritionEntry.create({
        data: {
          ...input,
          residentId,
          occurredOn: toDate(occurredOn),
          recordedById: actor.userId,
        },
      });
      await this.audit(actor, 'nutrition.entry_recorded', row.id, subject, meta, tx);
      return { id: row.id };
    });
  }

  async templates(actor: Principal): Promise<DietTemplateEntry[]> {
    const rows = await this.prisma.dietPlanTemplate.findMany({
      where: { organizationId: organizationOf(actor) },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    return rows.map(({ organizationId: _, createdAt: __, ...row }) => row);
  }

  async saveTemplate(
    actor: Principal,
    input: CreateDietTemplateInput | UpdateDietTemplateInput,
    meta: RequestMeta,
    id?: string,
  ) {
    const organizationId = organizationOf(actor);
    return this.prisma.$transaction(async (tx) => {
      const taken = await tx.dietPlanTemplate.findFirst({
        where: {
          organizationId,
          name: { equals: input.name, mode: 'insensitive' },
          ...(id ? { id: { not: id } } : {}),
        },
      });
      if (taken) throw rule('NAME_TAKEN', 'A template with that name exists.');
      let saved = id;
      if (id) {
        const { version, ...data } = input as UpdateDietTemplateInput;
        const changed = await tx.dietPlanTemplate.updateMany({
          where: { id, organizationId, version },
          data: { ...data, version: { increment: 1 } },
        });
        if (changed.count !== 1) throw new ConflictException(versionConflict());
      } else {
        saved = (await tx.dietPlanTemplate.create({ data: { ...input, organizationId } })).id;
      }
      await this.audit(
        actor,
        'diet_template.saved',
        saved!,
        // An organization-wide change names no facility.
        { organizationId, facilityId: (actor.scope.facilityId ?? null) as string },
        meta,
        tx,
      );
      return { id: saved! };
    });
  }

  private audit(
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
      'nutrition',
      id,
      place,
      meta,
      tx,
      undefined,
      'NUTRITION',
    );
  }

  private dates<T extends { startsOn: string; reviewOn: string }>(input: T) {
    return { ...input, startsOn: toDate(input.startsOn), reviewOn: toDate(input.reviewOn) };
  }

  async createPlan(
    actor: Principal,
    residentId: string,
    input: CreateDietPlanInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const subject = await this.access.current(actor, residentId, tx);
      await lock(tx, `diet.${residentId}`);
      if (await tx.dietPlan.findFirst({ where: { residentId, status: 'DRAFT' } })) {
        throw rule('DRAFT_EXISTS', 'Finish or discard the draft already being prepared.');
      }
      const plan = await tx.dietPlan.create({
        data: { ...this.dates(input), residentId, authorId: actor.userId },
      });
      await this.audit(actor, 'diet_plan.drafted', plan.id, subject, meta, tx);
      return { id: plan.id };
    });
  }

  /** The plan, its resident (who must still be here) and a lock on both. */
  private async plan(actor: Principal, id: string, version: number, tx: Prisma.TransactionClient) {
    const found = await tx.dietPlan.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!found) throw new NotFoundException('Diet plan not found.');
    await lock(tx, `diet.${found.residentId}`);
    const plan = await tx.dietPlan.findUniqueOrThrow({ where: { id } });
    const subject = await this.access.current(actor, plan.residentId, tx);
    if (plan.version !== version) throw new ConflictException(versionConflict());
    return { plan, subject };
  }

  async updatePlan(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateDietPlanInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { plan, subject } = await this.plan(actor, id, version, tx);
      if (plan.status !== 'DRAFT') {
        throw rule('PLAN_FIXED', 'A plan in force cannot be edited. Draft a new one.');
      }
      await tx.dietPlan.update({
        where: { id },
        data: { ...this.dates(input), authorId: actor.userId, version: { increment: 1 } },
      });
      await this.audit(actor, 'diet_plan.updated', id, subject, meta, tx);
    });
  }

  async activate(
    actor: Principal,
    id: string,
    { version }: ActivateDietPlanInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { plan, subject } = await this.plan(actor, id, version, tx);
      if (plan.status !== 'DRAFT') throw rule('NOT_DRAFT', 'Only a draft can be put in force.');
      if (fromDate(plan.reviewOn) <= todayIn(subject.timezone)) {
        throw rule('REVIEW_PASSED', 'Set a review date after today first.');
      }
      await tx.dietPlan.updateMany({
        where: { residentId: plan.residentId, status: 'ACTIVE' },
        data: {
          status: 'SUPERSEDED',
          endedAt: new Date(),
          endNote: 'Replaced by a newer plan.',
          version: { increment: 1 },
        },
      });
      await tx.dietPlan.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          approvedById: actor.userId,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.audit(actor, 'diet_plan.activated', id, subject, meta, tx);
    });
  }

  async review(
    actor: Principal,
    id: string,
    { version, note, nextReviewOn }: DietReviewInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { plan, subject } = await this.plan(actor, id, version, tx);
      if (plan.status !== 'ACTIVE') throw rule('NOT_ACTIVE', 'Only a plan in force is reviewed.');
      if (nextReviewOn <= todayIn(subject.timezone)) {
        throw invalid('nextReviewOn', 'Choose a date after today.');
      }
      await tx.dietPlanReview.create({
        data: { planId: id, note, nextReviewOn: toDate(nextReviewOn), reviewedById: actor.userId },
      });
      await tx.dietPlan.update({
        where: { id },
        data: { reviewOn: toDate(nextReviewOn), version: { increment: 1 } },
      });
      await this.audit(actor, 'diet_plan.reviewed', id, subject, meta, tx);
    });
  }

  async end(actor: Principal, id: string, { version, note }: EndDietPlanInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { plan, subject } = await this.plan(actor, id, version, tx);
      if (plan.status !== 'DRAFT' && plan.status !== 'ACTIVE') {
        throw rule('PLAN_CLOSED', 'That plan has already ended.');
      }
      await tx.dietPlan.update({
        where: { id },
        data: { status: 'ENDED', endedAt: new Date(), endNote: note, version: { increment: 1 } },
      });
      await this.audit(actor, 'diet_plan.ended', id, subject, meta, tx);
    });
  }
}
