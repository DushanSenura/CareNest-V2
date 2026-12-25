/** The Morning Session as staff work with it: one resident's morning of today. */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  MorningBowelMonth,
  MorningResidentRow,
  MorningScheduleEntry,
  MorningView,
} from '@carenest/types';
import {
  describeDailyData,
  MORNING_SCHEDULE_ITEMS,
  type MorningDraftInput,
  type MorningScheduleInput,
  SUPPORT_PLAN_LEVELS,
  SUPPORT_SECTIONS,
  type SupportAnswers,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { OCCUPYING } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts } from '../scheduling/time.js';
import { contributesAs, DailyAccess, maySee, mayReadItem } from './access.js';
import { buildContent, entriesOf } from './content.js';
import { loadMorning } from './morning-data.js';
import {
  bowelStatusOf,
  DEFAULT_WINDOW,
  morningProgress,
  summaryOf,
  within,
} from './morning-rules.js';
import { databaseNow, refused } from './reports.service.js';

const NO_REPORT = '00000000-0000-0000-0000-000000000000';
const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const forbidden = (message: string) => new ForbiddenException({ code: 'FORBIDDEN', message });
const titleOfItem = (key: string) =>
  MORNING_SCHEDULE_ITEMS.find(([item]) => item === key)?.[1] ?? key;

@Injectable()
export class DailyMorningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  /** Current residents the caller may record a morning for: any in their place of work. */
  async residents(actor: Principal): Promise<MorningResidentRow[]> {
    const rows = await this.prisma.resident.findMany({
      where: { AND: [this.access.residents(actor), { status: { in: [...OCCUPYING] } }] },
      include: {
        bedAllocations: {
          where: { endsOn: null },
          include: { bed: { include: { room: true } } },
          take: 1,
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return rows.map((row) => {
      const bed = row.bedAllocations[0]?.bed;
      return {
        id: row.id,
        name: residentName(row).name,
        reference: row.reference,
        room: bed ? `${bed.room.number} · ${bed.label}` : null,
      };
    });
  }

  async view(actor: Principal, residentId: string, meta: RequestMeta): Promise<MorningView> {
    const resident = await this.access.morningResident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const date = todayIn(timezone, now);
    const report = await this.prisma.dailyResidentReport.findUnique({
      where: { residentId_reportDate: { residentId, reportDate: toDate(date) } },
    });
    const day = { id: report?.id ?? NO_REPORT, residentId, date, timezone };
    const content = await buildContent(this.prisma, day, now, false);
    const entries = await entriesOf(this.prisma, day);
    const morning = await loadMorning(this.prisma, day, entries, now, false);
    const { window } = morning;
    const may = (permission: Parameters<Principal['permissions']['has']>[0]) =>
      actor.permissions.has(permission);
    const full = await this.prisma.resident.findUniqueOrThrow({
      where: { id: residentId },
      include: { branch: { select: { name: true } } },
    });
    const diet = await this.prisma.dietPlan.findFirst({
      where: { residentId, status: 'ACTIVE', startsOn: { lte: toDate(date) } },
      orderBy: { startsOn: 'desc' },
    });
    const menu = await this.prisma.menu.findFirst({
      where: {
        facilityId: resident.facilityId,
        menuDate: toDate(date),
        approvedAt: { not: null },
      },
      include: { items: { where: { period: 'BREAKFAST' }, include: { recipe: true } } },
    });
    const draft = report
      ? await this.prisma.dailyEntryDraft.findUnique({
          where: {
            reportId_userId_category_period: {
              reportId: report.id,
              userId: actor.userId,
              category: 'MORNING',
              period: '',
            },
          },
        })
      : null;
    const open = !report || (report.status === 'DRAFT' && now < report.editableUntil);
    const contributes = (['care', 'nursing', 'medical'] as const).some((kind) =>
      contributesAs(actor, kind),
    );

    const fluidRecords = [
      ...content.entries
        .filter(
          (e) =>
            e.category === 'HYDRATION' && !e.replaced && !e.data.refused && within(e.time, window),
        )
        .map((e) => ({
          time: e.time,
          text: describeDailyData(e.category, e.data),
          ml: Number(e.data.consumedMl) || 0,
          by: e.by,
        })),
      ...content.sources
        .filter((s) => s.fluidMl && within(s.time, window))
        .map((s) => ({
          time: s.time!,
          text: `${s.title} · ${s.fluidMl} ml`,
          ml: s.fluidMl!,
          by: s.by,
        })),
      ...(content.rounds ?? [])
        .filter((r) => r.fluidMl && within(r.time, window))
        .map((r) => ({
          time: r.time,
          text: `${r.title} · ${r.fluidMl} ml`,
          ml: r.fluidMl!,
          by: r.by,
        })),
    ].sort((a, b) => a.time.localeCompare(b.time));
    const totalMl = fluidRecords.reduce((sum, item) => sum + item.ml, 0);

    const shown = entries.filter(
      (e) =>
        maySee(actor, e.category) &&
        (e.category === 'MORNING' || e.category === 'HANDOVER' || within(e.time, window)),
    );
    const people = new Map<string, { name: string; count: number; lastAt: string }>();
    for (const entry of shown) {
      const person = people.get(entry.byId) ?? { name: entry.by, count: 0, lastAt: '' };
      person.count += 1;
      if (entry.recordedAt > person.lastAt) person.lastAt = entry.recordedAt;
      people.set(entry.byId, person);
    }
    const scheduleNames = await namesOf(
      this.prisma,
      morning.scheduleRows.map((row) => row.createdById),
    );
    const items = morning.items.map((item) =>
      mayReadItem(actor, item) ? item : { ...item, detail: null },
    );
    const support = morning.support;
    const warnings = [
      !support &&
        'No Interim Support Plan is in effect. General morning activities are shown; individual needs are unknown.',
      !diet &&
        'No approved dietary plan. Check dietary needs with a nurse before serving food or drink.',
      !morning.plan && 'No active care plan.',
      support &&
        ['SOME', 'FULL'].includes(
          (support.sections as unknown as SupportAnswers).showering?.level ?? '',
        ) &&
        !morning.scheduleRows.some((row) => row.itemKey === 'BATHING') &&
        'Bathing days are not set. Bathing is shown every day as optional.',
    ].filter((value): value is string => !!value);

    await this.access.record(
      actor,
      'daily_report.morning_viewed',
      'resident',
      residentId,
      resident,
      meta,
    );
    const born = fromDate(full.dateOfBirth);
    const allergies = may('allergies.read')
      ? (await allergyWarnings(this.prisma, [residentId]))(residentId)
      : null;
    const care = may('residents.read');
    const facility = await this.prisma.facility.findUniqueOrThrow({
      where: { id: resident.facilityId },
    });
    return {
      residentId,
      date,
      timezone,
      window,
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        age:
          Number(date.slice(0, 4)) -
          Number(born.slice(0, 4)) -
          (date.slice(5) < born.slice(5) ? 1 : 0),
        facility: facility.name,
        branch: full.branch?.name ?? null,
        room: content.resident.room,
        careTeam: content.careTeam,
        careRequirements: care ? full.careRequirements : null,
        mobilityNeeds: care ? full.mobilityNeeds : null,
        dietaryRequirements: care ? full.dietaryRequirements : null,
        allergies,
      },
      report: report && {
        id: report.id,
        status: report.status,
        locked: !open,
        lastSavedAt: report.updatedAt.toISOString(),
        editableUntil: report.editableUntil.toISOString(),
      },
      draft: draft && {
        forms: (draft.value as unknown as MorningDraftInput).forms,
        savedAt: draft.savedAt.toISOString(),
      },
      items,
      progress: morningProgress(morning.items),
      warnings,
      support: support && {
        number: support.number,
        effectiveFrom: fromDate(support.effectiveFrom!),
        sections: SUPPORT_SECTIONS.flatMap((section) => {
          const answer = (support.sections as unknown as SupportAnswers)[section.key];
          if (!answer) return [];
          const level =
            answer.level === 'NOT_ASSESSED'
              ? null
              : SUPPORT_PLAN_LEVELS.find(([value]) => value === answer.level)![1];
          const choices = section.options
            .filter(([value]) => answer.options.includes(value))
            .map(([, label]) => label);
          if (!level && !choices.length && !answer.detail && !answer.service) return [];
          return [
            {
              key: section.key,
              title: section.title,
              level,
              choices,
              detail: answer.detail || null,
              service: answer.service || null,
            },
          ];
        }),
      },
      diet: diet && {
        texture: words(diet.texture),
        fluids: words(diet.fluids),
        dietTypes: diet.dietTypes.map(words),
        avoid: diet.avoid,
        preferences: diet.preferences,
        instructions: diet.instructions,
        fluidTargetMl: diet.fluidTargetMl,
      },
      menu: [
        ...new Set([
          ...morning.meals.map((order) => order.recipe.name),
          ...(menu?.items.map((item) => item.recipe.name) ?? []),
        ]),
      ],
      overnight: await this.overnight(actor, residentId, date, window.from, timezone),
      entries: shown,
      fluids: {
        totalMl,
        targetMl: diet?.fluidTargetMl ?? null,
        records: fluidRecords.map(({ time, text, by }) => ({ time, text, by })),
      },
      medications: morning.medications,
      therapy: may('rehabilitation.read')
        ? morning.therapy
        : morning.therapy.map((item) => ({ ...item, purpose: 'Therapy session' })),
      health: may('vitals.read')
        ? morning.health
        : morning.health.map((check) => ({ ...check, value: null })),
      summary: summaryOf(items, totalMl),
      contributors: [...people.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
      schedules: morning.scheduleRows.map((row): MorningScheduleEntry => ({
        id: row.id,
        itemKey: row.itemKey,
        title: titleOfItem(row.itemKey),
        scope: row.residentId ? 'RESIDENT' : 'FACILITY',
        enabled: row.enabled,
        required: row.required,
        time: row.times[0] ?? window.from,
        weekdays: row.weekdays,
        reason: row.reason,
        from: fromDate(row.effectiveFrom),
        by: scheduleNames(row.createdById),
      })),
      may: {
        write: open && contributes && (!!report || may('daily_reports.create')),
        schedule: may('daily_reports.schedule'),
        scheduleHealth: may('support_plans.write_clinical'),
        scheduleFacility: may('facility_settings.manage'),
        measure: may('vitals.create'),
        care: may('daily_care.create'),
        medications: may('medications.read'),
      },
    };
  }

  /** What earlier entries say about the night. They are shown, not copied. */
  private async overnight(
    actor: Principal,
    residentId: string,
    date: string,
    morningFrom: string,
    timezone: string,
  ) {
    const rows = await this.prisma.dailyReportEntry.findMany({
      where: {
        correctedBy: null,
        report: {
          residentId,
          reportDate: { in: [toDate(addDays(date, -1)), toDate(date)] },
        },
      },
      orderBy: { observedAt: 'asc' },
    });
    return rows.flatMap((row) => {
      const at = localParts(row.observedAt, timezone);
      const data = row.data as Record<string, unknown>;
      const atNight =
        (at.date === date && at.time < morningFrom) || (at.date < date && at.time >= '21:00');
      const sleep =
        row.category === 'SLEEP' || (row.category === 'BASIC' && data.sleep !== undefined);
      if (!(atNight || sleep) || !maySee(actor, row.category)) return [];
      const text = [describeDailyData(row.category, data), row.note].filter(Boolean).join(' · ');
      return [`${at.date === date ? 'Today' : 'Yesterday'} ${at.time} · ${text}`];
    });
  }

  /** The morning bowel observations of a month. A day without one stays blank. */
  async bowel(actor: Principal, residentId: string, month: string): Promise<MorningBowelMonth> {
    const resident = await this.access.morningResident(actor, residentId);
    if (!maySee(actor, 'ELIMINATION')) throw forbidden('Your role cannot read this record.');
    const settings = await this.prisma.facilitySettings.findUnique({
      where: { facilityId: resident.facilityId },
    });
    const window =
      settings?.morningFrom && settings.morningTo
        ? { from: settings.morningFrom, to: settings.morningTo }
        : DEFAULT_WINDOW;
    const start = `${month}-01`;
    const next = new Date(`${start}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const rows = await this.prisma.dailyReportEntry.findMany({
      where: {
        category: 'ELIMINATION',
        correctedBy: null,
        report: { residentId, reportDate: { gte: toDate(start), lt: next } },
      },
      include: { report: { select: { reportDate: true, timezone: true } } },
      orderBy: { observedAt: 'asc' },
    });
    const found = new Map<string, { status: string; detail: string }>();
    for (const row of rows) {
      const data = row.data as Record<string, unknown>;
      const status = bowelStatusOf(data);
      const time = localParts(row.observedAt, row.report.timezone).time;
      if (!status || !within(time, window)) continue;
      const date = fromDate(row.report.reportDate);
      // Opened at any time of the morning outweighs "not opened", and either outweighs a later
      // "not observed" or "unknown".
      const rank = (value: string) => (value === 'BO' ? 2 : value === 'BNO' ? 1 : 0);
      const earlier = found.get(date);
      if (earlier && rank(earlier.status) > rank(status)) continue;
      found.set(date, { status, detail: `${time} · ${describeDailyData(row.category, data)}` });
    }
    const days: MorningBowelMonth['days'] = [];
    for (let date = start; date < fromDate(next); date = addDays(date, 1)) {
      days.push({
        date,
        status: found.get(date)?.status ?? null,
        detail: found.get(date)?.detail ?? null,
      });
    }
    return { month, days };
  }

  private mayConfigure(actor: Principal, itemKey: string, facilityWide: boolean) {
    if (facilityWide) {
      if (!actor.permissions.has('facility_settings.manage')) {
        throw forbidden('A facility administrator sets the facility’s morning schedule.');
      }
    } else if (!actor.permissions.has('daily_reports.schedule')) {
      throw forbidden('Your role does not set care schedules.');
    }
    if (itemKey.startsWith('health:') && !actor.permissions.has('support_plans.write_clinical')) {
      throw forbidden('A nurse or doctor sets clinical monitoring.');
    }
  }

  /** Replaces the setting that applied until now; earlier reports keep it. */
  async addSchedule(
    actor: Principal,
    residentId: string,
    input: MorningScheduleInput,
    meta: RequestMeta,
  ) {
    const facilityWide = input.scope === 'FACILITY';
    this.mayConfigure(actor, input.itemKey, facilityWide);
    const resident = await this.access.resident(actor, residentId);
    const today = toDate(todayIn(resident.facility.timezone));
    const same: Prisma.DailyAssessmentScheduleWhereInput = {
      facilityId: resident.facilityId,
      residentId: facilityWide ? null : residentId,
      itemKey: input.itemKey,
      effectiveUntil: null,
      // A measurement may be asked for several times a morning.
      ...(input.itemKey.startsWith('health:') ? { times: { has: input.time } } : {}),
    };
    return this.prisma.$transaction(async (tx) => {
      await tx.dailyAssessmentSchedule.updateMany({
        where: same,
        data: { effectiveUntil: today },
      });
      const row = await tx.dailyAssessmentSchedule.create({
        data: {
          organizationId: resident.organizationId,
          facilityId: resident.facilityId,
          residentId: facilityWide ? null : residentId,
          itemKey: input.itemKey,
          periods: ['MORNING'],
          times: [input.time],
          weekdays: input.weekdays,
          frequency: 'WEEKDAYS',
          required: input.required,
          enabled: input.enabled,
          effectiveFrom: today,
          reason: input.reason,
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'daily_report.schedule_added',
        'daily_assessment_schedule',
        row.id,
        resident,
        meta,
        tx,
        { residentId: facilityWide ? null : residentId, item: input.itemKey },
      );
      return { id: row.id };
    });
  }

  async endSchedule(actor: Principal, residentId: string, id: string, meta: RequestMeta) {
    const resident = await this.access.resident(actor, residentId);
    const row = await this.prisma.dailyAssessmentSchedule.findFirst({
      where: {
        id,
        facilityId: resident.facilityId,
        OR: [{ residentId: null }, { residentId }],
      },
    });
    if (!row) throw new NotFoundException('Setting not found.');
    this.mayConfigure(actor, row.itemKey, row.residentId === null);
    if (row.effectiveUntil) throw refused('ALREADY_ENDED', 'This setting has already ended.');
    await this.prisma.$transaction(async (tx) => {
      await tx.dailyAssessmentSchedule.update({
        where: { id },
        data: { effectiveUntil: toDate(todayIn(resident.facility.timezone)) },
      });
      await this.access.record(
        actor,
        'daily_report.schedule_ended',
        'daily_assessment_schedule',
        id,
        resident,
        meta,
        tx,
        { residentId: row.residentId, item: row.itemKey },
      );
    });
    return { ended: true };
  }
}
