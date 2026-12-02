/** Care instructions: the plans that tell staff how to help one resident, read together. */
import { Injectable } from '@nestjs/common';
import type { InstructionsView, InstructionSection } from '@carenest/types';
import {
  MORNING_SCHEDULE_ITEMS,
  roundActivity,
  SUPPORT_PLAN_LEVELS,
  SUPPORT_SECTIONS,
  type SupportAnswers,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { planCovers } from '../care/schedule.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { fromDate, toDate } from '../residents/records.js';
import { DailyAccess, needsGrant } from './access.js';
import { databaseNow } from './reports.service.js';

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const titleOf = (key: string) =>
  MORNING_SCHEDULE_ITEMS.find(([item]) => item === key)?.[1] ??
  roundActivity(key)?.title ??
  words(key.replace('health:', 'Check '));

@Injectable()
export class DailyInstructionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  async view(actor: Principal, residentId: string, meta: RequestMeta): Promise<InstructionsView> {
    const resident = await this.access.resident(actor, residentId);
    const now = await databaseNow(this.prisma);
    const date = todayIn(resident.facility.timezone, now);
    const on = toDate(date);
    const may = (permission: Parameters<Principal['permissions']['has']>[0]) =>
      needsGrant(actor) || actor.permissions.has(permission);
    const plansVisible = may('care_plans.read');
    const dietVisible = may('diet_requirements.read') || may('nutrition.read');

    const [full, bed, support, diet, plans, schedules] = await Promise.all([
      this.prisma.resident.findUniqueOrThrow({ where: { id: residentId } }),
      this.prisma.bedAllocation.findFirst({
        where: { residentId, endsOn: null },
        include: { bed: { include: { room: true } } },
      }),
      plansVisible
        ? this.prisma.supportPlan.findFirst({
            where: {
              residentId,
              effectiveFrom: { lte: on },
              OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: on } }],
            },
            orderBy: { number: 'desc' },
          })
        : null,
      dietVisible
        ? this.prisma.dietPlan.findFirst({
            where: { residentId, status: 'ACTIVE', startsOn: { lte: on } },
            orderBy: { startsOn: 'desc' },
          })
        : null,
      plansVisible
        ? this.prisma.carePlan.findMany({
            where: { residentId, activatedOn: { lte: on } },
            include: { activities: { orderBy: { position: 'asc' } } },
          })
        : [],
      plansVisible
        ? this.prisma.dailyAssessmentSchedule.findMany({
            where: {
              facilityId: resident.facilityId,
              OR: [{ residentId: null }, { residentId }],
              effectiveFrom: { lte: on },
              AND: [{ OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: on } }] }],
            },
            orderBy: { createdAt: 'asc' },
          })
        : [],
    ]);
    const plan =
      plans.find((item) =>
        planCovers(
          {
            activatedOn: item.activatedOn && fromDate(item.activatedOn),
            endedOn: item.endedOn && fromDate(item.endedOn),
          },
          date,
        ),
      ) ?? null;

    const answers = support ? (support.sections as unknown as SupportAnswers) : null;
    const groups = new Map<string, InstructionSection[]>();
    for (const section of SUPPORT_SECTIONS) {
      const answer = answers?.[section.key];
      if (!answer) continue;
      const level =
        answer.level === 'NOT_ASSESSED'
          ? null
          : (SUPPORT_PLAN_LEVELS.find(([value]) => value === answer.level)?.[1] ?? null);
      const choices = section.options
        .filter(([value]) => answer.options.includes(value))
        .map(([, label]) => label);
      if (!level && !choices.length && !answer.detail && !answer.service) continue;
      groups.set(section.group, [
        ...(groups.get(section.group) ?? []),
        {
          key: section.key,
          title: section.title,
          level,
          choices,
          detail: answer.detail || null,
          service: answer.service || null,
          clinical: !!section.clinical,
        },
      ]);
    }

    const care = may('residents.read');
    const allergies = may('allergies.read')
      ? (await allergyWarnings(this.prisma, [residentId]))(residentId)
      : null;
    // The resident's own setting replaces the facility's for the same item.
    const own = new Set(schedules.filter((row) => row.residentId).map((row) => row.itemKey));
    const applying = schedules.filter((row) => row.residentId || !own.has(row.itemKey));

    const gaps = [
      plansVisible && !support && 'No Interim Support Plan is in effect.',
      plansVisible && !plan && 'No active care plan.',
      dietVisible && !diet && 'No approved dietary plan.',
      plan && plan.reviewOn < on && 'The care plan is overdue for review.',
      diet && diet.reviewOn < on && 'The dietary plan is overdue for review.',
    ].filter((value): value is string => !!value);

    await this.access.record(
      actor,
      'daily_report.instructions_viewed',
      'resident',
      residentId,
      resident,
      meta,
    );
    const born = fromDate(full.dateOfBirth);
    return {
      residentId,
      date,
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        room: bed ? `${bed.bed.room.number} · ${bed.bed.label}` : null,
        age:
          Number(date.slice(0, 4)) -
          Number(born.slice(0, 4)) -
          (date.slice(5) < born.slice(5) ? 1 : 0),
      },
      essentials: {
        allergies,
        careRequirements: care ? full.careRequirements : null,
        mobilityNeeds: care ? full.mobilityNeeds : null,
        dietaryRequirements: care || dietVisible ? full.dietaryRequirements : null,
      },
      support: support && {
        number: support.number,
        effectiveFrom: fromDate(support.effectiveFrom!),
        groups: [...groups].map(([group, sections]) => ({ group, sections })),
      },
      diet: diet && {
        texture: words(diet.texture),
        fluids: words(diet.fluids),
        dietTypes: diet.dietTypes.map(words),
        avoid: diet.avoid,
        preferences: diet.preferences,
        instructions: diet.instructions,
        goals: diet.goals,
        fluidTargetMl: diet.fluidTargetMl,
        reviewOn: fromDate(diet.reviewOn),
      },
      carePlan: plan && {
        title: plan.title,
        revision: plan.revision,
        reviewOn: fromDate(plan.reviewOn),
        instructions: plan.instructions,
        preferences: plan.preferences,
        activities: plan.activities.map((activity) => ({
          id: activity.id,
          title: activity.title,
          category: words(activity.category),
          priority: words(activity.priority),
          instructions: activity.instructions,
          times: [...activity.times].sort(),
          weekdays: activity.weekdays,
        })),
      },
      schedules: applying.map((row) => ({
        id: row.id,
        title: titleOf(row.itemKey),
        scope: row.residentId ? 'RESIDENT' : 'FACILITY',
        rounds: row.periods.map(words),
        time: row.times[0] ?? null,
        weekdays: row.weekdays,
        required: row.required,
        enabled: row.enabled,
        reason: row.reason,
      })),
      gaps,
      plansVisible,
    };
  }
}
