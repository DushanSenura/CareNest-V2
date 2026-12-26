/** The daily checklist, care records, observations, the home summary and care reports. */
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuditExport,
  CareRecordEntry,
  CareReport,
  CareSummary,
  Checklist,
  ObservationEntry,
} from '@carenest/types';
import type {
  CareReportQuery,
  ChecklistQuery,
  CorrectCareInput,
  HistoryQuery,
  ObservationInput,
  RecordCareInput,
} from '@carenest/validation';
import { Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { runOnce } from '../../common/idempotency.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { addDays } from '../accommodation/state.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { placeFilter } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { CareAccess, named, residentName, rule } from './common.js';
import {
  BACKDATE_DAYS,
  count,
  emptyRow,
  nowIn,
  planCovers,
  presentOn,
  slotState,
  weekdayOf,
} from './schedule.js';

const recordInclude = { resident: named } as const;
type RecordRow = Prisma.CareRecordGetPayload<{ include: typeof recordInclude }>;

const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

/** Residents with the plans and history needed to say what was expected of any day. */
const scheduleInclude = (from: string, to: string) =>
  ({
    facility: { select: { timezone: true } },
    statusHistory: true,
    carePlans: {
      where: {
        activatedOn: { lte: toDate(to) },
        OR: [{ endedOn: null }, { endedOn: { gt: toDate(from) } }],
      },
      include: { activities: { orderBy: { position: 'asc' } } },
    },
  }) satisfies Prisma.ResidentInclude;

type Scheduled = Prisma.ResidentGetPayload<{ include: ReturnType<typeof scheduleInclude> }>;

/** The care a resident's plan expected on one day. Empty while they were away. */
function slotsOn(resident: Scheduled, day: string) {
  const history = resident.statusHistory.map((item) => ({
    ...item,
    effectiveOn: fromDate(item.effectiveOn),
  }));
  const present = presentOn(history, day);
  const plan = resident.carePlans.find((item) =>
    planCovers(
      {
        activatedOn: item.activatedOn && fromDate(item.activatedOn),
        endedOn: item.endedOn && fromDate(item.endedOn),
      },
      day,
    ),
  );
  const slots =
    present && plan
      ? plan.activities
          .filter((activity) => activity.weekdays.includes(weekdayOf(day)))
          .flatMap((activity) => activity.times.map((time) => ({ activity, time })))
          .sort((a, b) => a.time.localeCompare(b.time))
      : [];
  return { present, plan, slots };
}

@Injectable()
export class DailyCareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  async checklist(actor: Principal, query: ChecklistQuery): Promise<Checklist> {
    const scope: Prisma.ResidentWhereInput = {
      AND: [
        this.access.residents(actor),
        { id: query.residentId, facilityId: query.facilityId },
        { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
      ],
    };
    const first = await this.prisma.resident.findFirst({
      where: scope,
      select: { facility: { select: { timezone: true } } },
    });
    if (query.residentId && !first) await this.access.resident(actor, query.residentId);
    const today = nowIn(first?.facility.timezone ?? 'UTC').date;
    const date = query.date ?? today;
    const residents = await this.prisma.resident.findMany({
      where: scope,
      include: scheduleInclude(date, date),
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 200,
    });
    const records = await this.current(
      await this.prisma.careRecord.findMany({
        where: { residentId: { in: residents.map((r) => r.id) }, careDate: toDate(date) },
        include: recordInclude,
        orderBy: { recordedAt: 'asc' },
      }),
    );
    const allergies = actor.permissions.has('allergies.read')
      ? await allergyWarnings(
          this.prisma,
          residents.map((r) => r.id),
        )
      : null;
    return {
      date,
      today,
      open:
        actor.permissions.has('daily_care.create') &&
        date <= today &&
        (actor.permissions.has('daily_care.review') || date >= addDays(today, -BACKDATE_DAYS)),
      residents: residents.map((resident) => {
        const { present, plan, slots } = slotsOn(resident, date);
        const now = nowIn(resident.facility.timezone);
        const own = records.filter((record) => record.resident.id === resident.id);
        const used = new Set<string>();
        const list = slots.map(({ activity, time }) => {
          // A revised plan may carry the same care under a new identifier.
          const record =
            own.find((r) => r.activityId === activity.id && r.dueTime === time) ?? null;
          if (record) used.add(record.id);
          return {
            activityId: activity.id,
            dueTime: time,
            category: activity.category,
            title: activity.title,
            instructions: activity.instructions,
            priority: activity.priority,
            state: slotState({ date, time, outcome: record?.outcome }, now),
            record: record && this.entry(record),
          };
        });
        return {
          resident: residentName(resident),
          allergies: allergies?.(resident.id) ?? null,
          away: !present,
          instructions: plan?.instructions ?? null,
          preferences: plan?.preferences ?? null,
          slots: list,
          unscheduled: own.filter((r) => !used.has(r.id)).map((r) => this.entry(r)),
        };
      }),
    };
  }

  async create(actor: Principal, input: RecordCareInput, meta: RequestMeta, key?: string) {
    const resident = await this.access.current(actor, input.residentId);
    if (resident.status === 'PENDING_ADMISSION') {
      throw rule('NOT_ADMITTED', 'The resident has not been admitted.');
    }
    this.assertDate(actor, input.careDate, resident.timezone);
    let { category, title } = input;
    if (input.activityId) {
      const full = await this.prisma.resident.findUniqueOrThrow({
        where: { id: resident.id },
        include: scheduleInclude(input.careDate, input.careDate),
      });
      const slot = slotsOn(full, input.careDate).slots.find(
        (item) => item.activity.id === input.activityId && item.time === input.dueTime,
      );
      if (!slot) {
        throw rule('NOT_SCHEDULED', 'That care was not scheduled for this resident on that day.');
      }
      ({ category, title } = slot.activity);
    }
    const { activityId, dueTime, careDate, residentId, outcome, note, amount, followUp } = input;
    const write = async (tx: Prisma.TransactionClient) => {
      // The database refuses a second entry for the same slot.
      const row = await tx.careRecord.create({
        data: {
          residentId,
          activityId,
          dueTime,
          careDate: toDate(careDate),
          category: category!,
          title: title!,
          outcome,
          note,
          amount,
          followUp,
          recordedById: actor.userId,
        },
      });
      await this.access.record(actor, 'care.recorded', 'care_record', row.id, resident, meta, tx, {
        residentId,
        outcome,
      });
      return { id: row.id };
    };
    // A device sending an offline draft gives a key, so a lost answer never records care twice.
    return key
      ? runOnce(this.prisma, actor.userId, key, 'care.record', input, write)
      : this.prisma.$transaction(write);
  }

  /** Writes a new entry that replaces an earlier one, which stays visible in its history. */
  async correct(actor: Principal, id: string, input: CorrectCareInput, meta: RequestMeta) {
    const original = await this.prisma.careRecord.findFirst({
      where: { id, resident: this.access.residents(actor) },
      include: { correctedBy: { select: { id: true } } },
    });
    if (!original) throw new NotFoundException('Care record not found.');
    const resident = await this.access.current(actor, original.residentId);
    if (!actor.permissions.has('daily_care.review')) {
      if (original.recordedById !== actor.userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Only the author or a care reviewer can correct this entry.',
        });
      }
      this.assertDate(actor, fromDate(original.careDate), resident.timezone);
    }
    if (original.correctedBy) {
      throw rule('ALREADY_CORRECTED', 'This entry has already been corrected. Correct the newest.');
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.careRecord.create({
        data: {
          residentId: original.residentId,
          activityId: original.activityId,
          dueTime: original.dueTime,
          careDate: original.careDate,
          category: original.category,
          title: original.title,
          ...input,
          correctsId: id,
          recordedById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'care.record_corrected',
        'care_record',
        row.id,
        resident,
        meta,
        tx,
        { correctsId: id, outcome: input.outcome },
      );
      return { id: row.id };
    });
  }

  async history(actor: Principal, residentId: string, query: HistoryQuery) {
    await this.access.resident(actor, residentId);
    const where: Prisma.CareRecordWhereInput = {
      residentId,
      correctedBy: null,
      careDate: {
        gte: query.from ? toDate(query.from) : undefined,
        lte: query.to ? toDate(query.to) : undefined,
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.careRecord.findMany({
        where,
        include: recordInclude,
        orderBy: [{ careDate: 'desc' }, { recordedAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.careRecord.count({ where }),
    ]);
    // Earlier versions of the entries on this page.
    const all = await this.prisma.careRecord.findMany({
      where: { residentId, careDate: { in: rows.map((row) => row.careDate) } },
      include: recordInclude,
      orderBy: { recordedAt: 'asc' },
    });
    const current = new Map((await this.current(all)).map((row) => [row.id, row]));
    return new Page(
      rows.map((row) => this.entry(current.get(row.id)!)),
      total,
      query,
    );
  }

  // Observations

  async observations(actor: Principal, residentId: string): Promise<ObservationEntry[]> {
    await this.access.resident(actor, residentId);
    const rows = await this.prisma.careObservation.findMany({
      where: { residentId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.recordedById),
    );
    return rows.map((row) => ({
      id: row.id,
      category: row.category,
      note: row.note,
      concern: row.concern,
      recordedBy: names(row.recordedById),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async observe(actor: Principal, residentId: string, input: ObservationInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, residentId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.careObservation.create({
        data: { ...input, residentId, recordedById: actor.userId },
      });
      await this.access.record(
        actor,
        'care.observation_recorded',
        'observation',
        row.id,
        resident,
        meta,
        tx,
        { residentId },
      );
      return { id: row.id };
    });
  }

  // Summary

  async summary(actor: Principal): Promise<CareSummary> {
    const may = (permission: Parameters<Principal['permissions']['has']>[0]) =>
      actor.permissions.has(permission);
    const profiles = may('residents.read');
    const scope = this.access.residents(actor);
    const current: Prisma.ResidentWhereInput = {
      AND: [scope, { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } }],
    };
    const now = new Date();
    const soon = new Date(now.getTime() + 14 * 86_400_000);
    const open = { in: ['OPEN', 'IN_PROGRESS'] as ('OPEN' | 'IN_PROGRESS')[] };

    let plans: CareSummary['plans'] = null;
    if (profiles && may('care_plans.read')) {
      const plan = (where: Prisma.CarePlanWhereInput) =>
        this.prisma.carePlan.count({ where: { AND: [{ resident: scope }, where] } });
      plans = {
        active: await plan({ status: 'ACTIVE' }),
        awaitingApproval: await plan({ status: 'PENDING_REVIEW' }),
        reviewsDue: await plan({ status: 'ACTIVE', reviewOn: { lte: soon } }),
        residentsWithoutPlan: await this.prisma.resident.count({
          where: { AND: [current, { carePlans: { none: { status: 'ACTIVE' } } }] },
        }),
        assessmentsDue: may('assessments.read')
          ? await this.assessmentsDue(current, await this.access.todayFor(actor))
          : null,
      };
    }

    let today: CareSummary['today'] = null;
    if (profiles && may('daily_care.read')) {
      const list = await this.checklist(actor, {});
      const slots = list.residents.flatMap((resident) => resident.slots);
      today = {
        scheduled: slots.length,
        recorded: slots.filter((slot) => slot.record).length,
        overdue: slots.filter((slot) => slot.state === 'OVERDUE').length,
        concerns: await this.prisma.careObservation.count({
          where: {
            resident: scope,
            concern: true,
            createdAt: { gte: new Date(now.getTime() - 86_400_000) },
          },
        }),
      };
    }

    let tasks: CareSummary['tasks'] = null;
    if (may('tasks.read')) {
      const task = (where: Prisma.CareTaskWhereInput) =>
        this.prisma.careTask.count({
          where: {
            AND: [
              placeFilter(actor),
              may('tasks.manage') ? {} : { assigneeId: actor.userId },
              { status: open },
              where,
            ],
          },
        });
      tasks = {
        open: await task({}),
        overdue: await task({ dueOn: { lt: toDate(await this.access.todayFor(actor)) } }),
        mine: await task({ assigneeId: actor.userId }),
      };
    }

    const handoversToRead =
      profiles && may('daily_care.read')
        ? await this.prisma.handover.count({
            where: {
              AND: [
                placeFilter(actor),
                {
                  createdById: { not: actor.userId },
                  createdAt: { gte: new Date(now.getTime() - 2 * 86_400_000) },
                  acknowledgements: { none: { userId: actor.userId } },
                },
              ],
            },
          })
        : null;
    return { plans, today, tasks, handoversToRead };
  }

  /** Residents never assessed, or whose newest assessment has reached its next date. */
  private async assessmentsDue(where: Prisma.ResidentWhereInput, today: string) {
    const residents = await this.prisma.resident.findMany({
      where,
      select: {
        assessments: {
          select: { nextDueOn: true },
          orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
      },
    });
    return residents.filter(({ assessments: [latest] }) => {
      if (!latest) return true;
      return !!latest.nextDueOn && fromDate(latest.nextDueOn) <= today;
    }).length;
  }

  // Reports

  async report(actor: Principal, query: CareReportQuery): Promise<CareReport> {
    if (!actor.permissions.has('care_plans.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Care access is required.' });
    }
    const residents = await this.prisma.resident.findMany({
      where: { AND: [this.access.residents(actor), { facilityId: query.facilityId }] },
      include: scheduleInclude(query.from, query.to),
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    const records = await this.prisma.careRecord.findMany({
      where: {
        residentId: { in: residents.map((r) => r.id) },
        activityId: { not: null },
        correctedBy: null,
        careDate: { gte: toDate(query.from), lte: toDate(query.to) },
      },
    });
    const found = new Map(
      records.map((r) => [`${r.activityId}|${fromDate(r.careDate)}|${r.dueTime}`, r]),
    );
    const totals = emptyRow();
    const categories = new Map<string, CareReport['byCategory'][number]>();
    const byResident: CareReport['byResident'] = [];
    const exceptions: CareReport['exceptions'] = [];
    for (const resident of residents) {
      const row = { ...emptyRow(), resident: residentName(resident) };
      const now = nowIn(resident.facility.timezone);
      for (let day = query.from; day <= query.to; day = addDays(day, 1)) {
        for (const { activity, time } of slotsOn(resident, day).slots) {
          const record = found.get(`${activity.id}|${day}|${time}`);
          const state = slotState({ date: day, time, outcome: record?.outcome }, now);
          // Care that is not yet late says nothing about quality.
          if (state === 'DUE' || state === 'UPCOMING') continue;
          const outcome = record?.outcome ?? null;
          const category = categories.get(activity.category) ?? {
            ...emptyRow(),
            category: activity.category,
          };
          categories.set(activity.category, category);
          for (const target of [totals, row, category]) count(target, outcome);
          if (outcome !== 'DONE') {
            exceptions.push({
              resident: row.resident,
              careDate: day,
              title: `${activity.title} at ${time}`,
              outcome: outcome ?? 'NOT_DONE',
              note: record ? record.note : 'No entry was made.',
            });
          }
        }
      }
      if (row.scheduled) byResident.push(row);
    }
    return {
      from: query.from,
      to: query.to,
      totals,
      byCategory: [...categories.values()],
      byResident,
      exceptions: exceptions.sort((a, b) => b.careDate.localeCompare(a.careDate)).slice(0, 100),
    };
  }

  async export(actor: Principal, query: CareReportQuery, meta: RequestMeta): Promise<AuditExport> {
    const report = await this.report(actor, query);
    const header = [
      'Resident',
      'Scheduled',
      'Done',
      'Partly done',
      'Refused',
      'Not done',
      'No entry',
    ];
    const rows = report.byResident.map((row) => [
      row.resident.name,
      row.scheduled,
      row.done,
      row.partly,
      row.refused,
      row.notDone,
      row.unrecorded,
    ]);
    await this.access.record(
      actor,
      'care.report_exported',
      'report',
      `${query.from}_${query.to}`,
      {
        organizationId: actor.scope.organizationId!,
        facilityId: (query.facilityId ?? actor.scope.facilityId)!,
      },
      meta,
    );
    return {
      filename: `care-${query.from}-to-${query.to}.csv`,
      csv: [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n'),
      rows: rows.length,
      truncated: false,
    };
  }

  // Internals

  private assertDate(actor: Principal, careDate: string, timezone: string) {
    const today = nowIn(timezone).date;
    if (careDate > today) throw invalid('careDate', 'Care cannot be recorded in advance.');
    if (!actor.permissions.has('daily_care.review') && careDate < addDays(today, -BACKDATE_DAYS)) {
      throw invalid('careDate', 'That day is closed. Ask a care manager to make the entry.');
    }
  }

  /** Keeps the newest entry of each chain, carrying the earlier ones as its history. */
  private async current(rows: RecordRow[]) {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.recordedById),
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    const replaced = new Set(rows.map((row) => row.correctsId));
    return rows
      .filter((row) => !replaced.has(row.id))
      .map((row) => {
        const earlier: CareRecordEntry['earlier'] = [];
        for (let item = byId.get(row.correctsId ?? ''); item;) {
          earlier.push({
            outcome: item.outcome,
            note: item.note,
            recordedBy: names(item.recordedById),
            recordedAt: item.recordedAt.toISOString(),
          });
          item = byId.get(item.correctsId ?? '');
        }
        return { ...row, recordedBy: names(row.recordedById), earlier };
      });
  }

  private entry(
    row: RecordRow & { recordedBy: string; earlier: CareRecordEntry['earlier'] },
  ): CareRecordEntry {
    return {
      id: row.id,
      resident: residentName(row.resident),
      careDate: fromDate(row.careDate),
      dueTime: row.dueTime,
      category: row.category,
      title: row.title,
      outcome: row.outcome,
      note: row.note,
      amount: row.amount,
      followUp: row.followUp,
      recordedBy: row.recordedBy,
      recordedAt: row.recordedAt.toISOString(),
      correction: !!row.correctsId,
      earlier: row.earlier,
    };
  }
}
