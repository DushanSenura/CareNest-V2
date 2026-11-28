/** The medication administration record: the day's schedule, entries and corrections. */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { AdministrationEntry, MedicationSchedule } from '@carenest/types';
import type {
  AdministerInput,
  AdministrationQuery,
  CorrectAdministrationInput,
  ScheduleQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { nowIn, presentOn } from '../care/schedule.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import {
  courseOf,
  invalid,
  MedicationAccess,
  medicationRef,
  prescriptionInclude,
  type PrescriptionRow,
} from './common.js';
import {
  allergyMatches,
  asNeededRefusal,
  coursesCovers,
  doseState,
  dosesOn,
  EARLY_MINUTES,
  minutesOf,
} from './safety.js';

/** Doses may be recorded for today and this many days back. */
export const BACKDATE_DAYS = 1;
const CLOCK_SKEW_MS = 5 * 60_000;

const include = {
  resident: named,
  prescription: { include: { medication: true } },
} as const;
type Row = Prisma.MedicationAdministrationGetPayload<{ include: typeof include }>;

@Injectable()
export class AdministrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
    private readonly access: MedicationAccess,
  ) {}

  async schedule(actor: Principal, query: ScheduleQuery): Promise<MedicationSchedule> {
    const today = await this.care.todayFor(actor);
    const date = query.date ?? today;
    const rows = await this.prisma.prescription.findMany({
      where: {
        resident: {
          AND: [
            this.care.residents(actor),
            { id: query.residentId },
            { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
          ],
        },
        startsOn: { lte: toDate(date) },
        OR: [{ endsOn: null }, { endsOn: { gte: toDate(date) } }],
      },
      include: prescriptionInclude,
      orderBy: [{ medication: { name: 'asc' } }, { createdAt: 'asc' }],
      take: 2000,
    });
    if (query.residentId && rows.length === 0) await this.care.resident(actor, query.residentId);
    const residentIds = [...new Set(rows.map((row) => row.residentId))];
    const entries = await this.entries(
      await this.prisma.medicationAdministration.findMany({
        where: { residentId: { in: residentIds }, scheduledDate: toDate(date), correctedBy: null },
        include,
        orderBy: { occurredAt: 'asc' },
      }),
    );
    const prescriptions = await this.access.present(actor, rows);
    const warnings = await allergyWarnings(this.prisma, residentIds);
    const people = await this.prisma.resident.findMany({
      where: { id: { in: residentIds } },
      include: { statusHistory: true, facility: { select: { timezone: true } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    const residents = people.map((person) => {
      const now = nowIn(person.facility.timezone);
      const history = person.statusHistory.map((item) => ({
        toStatus: item.toStatus,
        effectiveOn: fromDate(item.effectiveOn),
        createdAt: item.createdAt,
      }));
      const away = !presentOn(history, date);
      const own = entries.filter((entry) => entry.resident.id === person.id);
      const doses: MedicationSchedule['residents'][number]['doses'] = [];
      const asNeeded: MedicationSchedule['residents'][number]['asNeeded'] = [];
      rows.forEach((row, index) => {
        if (row.residentId !== person.id) return;
        const prescription = prescriptions[index]!;
        const course = courseOf(row);
        if (row.asNeeded) {
          const given = own.filter(
            (entry) => entry.prescriptionId === row.id && !entry.scheduledTime,
          );
          if ((row.status === 'ACTIVE' && coursesCovers(course, date)) || given.length) {
            asNeeded.push({ prescription, given });
          }
          return;
        }
        // A held prescription expects nothing, but what was recorded stays visible.
        const expected = row.status === 'ON_HOLD' || away ? [] : dosesOn(course, date);
        const recorded = own
          .filter((entry) => entry.prescriptionId === row.id && entry.scheduledTime)
          .map((entry) => entry.scheduledTime!);
        for (const time of [...new Set([...expected, ...recorded])].sort()) {
          // After an amendment, an entry made under the earlier prescription fills the slot.
          const record =
            own.find(
              (entry) => entry.scheduledTime === time && entry.medication.id === row.medicationId,
            ) ?? null;
          if (record && record.prescriptionId !== row.id) continue;
          doses.push({
            prescription,
            scheduledTime: time,
            state: record?.outcome ?? doseState({ date, time }, now),
            record,
          });
        }
      });
      // Where a stopped prescription and its replacement expect the same dose, show it once.
      const distinct = doses.filter(
        (dose) =>
          dose.record ||
          dose.prescription.status === 'ACTIVE' ||
          !doses.some(
            (other) =>
              other !== dose &&
              other.prescription.status === 'ACTIVE' &&
              other.scheduledTime === dose.scheduledTime &&
              other.prescription.medication.id === dose.prescription.medication.id,
          ),
      );
      distinct.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
      return {
        resident: residentName(person),
        away,
        allergies: warnings(person.id),
        doses: distinct,
        asNeeded,
      };
    });
    return {
      date,
      today,
      open:
        actor.permissions.has('medications.administer') &&
        date <= today &&
        date >= addDays(today, -BACKDATE_DAYS),
      residents: residents.filter((r) => r.doses.length > 0 || r.asNeeded.length > 0),
    };
  }

  async list(actor: Principal, query: AdministrationQuery) {
    const where: Prisma.MedicationAdministrationWhereInput = {
      resident: this.care.residents(actor),
      residentId: query.residentId,
      prescriptionId: query.prescriptionId,
      outcome: query.exceptions === 'true' ? { not: 'ADMINISTERED' } : (query.outcome ?? undefined),
      correctedBy: null,
      ...(query.search
        ? {
            OR: [
              { resident: { firstName: contains(query.search) } },
              { resident: { lastName: contains(query.search) } },
              { prescription: { medication: { name: contains(query.search) } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.medicationAdministration.findMany({
        where,
        include,
        orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.medicationAdministration.count({ where }),
    ]);
    return new Page(await this.entries(rows), total, query);
  }

  async administer(actor: Principal, input: AdministerInput, key: string, meta: RequestMeta) {
    const { row, resident } = await this.prescription(actor, input.prescriptionId);
    return this.access.once(actor, key, 'administer', input, async (tx) => {
      // One medicine of one resident is recorded by one person at a time.
      await this.access.lock(tx, `supply.${row.residentId}.${row.medicationId}`);
      const current = await tx.prescription.findUniqueOrThrow({
        where: { id: row.id },
        include: prescriptionInclude,
      });
      const today = nowIn(resident.timezone).date;
      const date = input.scheduledDate;
      if (date > today || date < addDays(today, -BACKDATE_DAYS)) {
        throw rule('DATE_CLOSED', 'Doses can be recorded for today and yesterday only.');
      }
      const course = courseOf(current);
      // A dose that fell due while a prescription applied can still be written down after it
      // was amended or discontinued. As-needed doses cannot be started on a stopped one.
      const stopped = current.status === 'DISCONTINUED' || current.status === 'SUPERSEDED';
      if (
        current.status === 'ON_HOLD' ||
        (stopped && !input.scheduledTime) ||
        !coursesCovers(course, date)
      ) {
        throw rule('PRESCRIPTION_INACTIVE', 'This prescription does not apply on that day.');
      }
      if (input.scheduledTime) {
        if (!dosesOn(course, date).includes(input.scheduledTime)) {
          throw rule('NOT_SCHEDULED', 'No dose was scheduled at that time.');
        }
        const now = nowIn(resident.timezone);
        if (date === today && now.minutes < minutesOf(input.scheduledTime) - EARLY_MINUTES) {
          throw rule(
            'TOO_EARLY',
            `This dose can be recorded from ${EARLY_MINUTES} minutes before its time.`,
          );
        }
        const earlier = await tx.medicationAdministration.findFirst({
          where: {
            residentId: current.residentId,
            prescription: { medicationId: current.medicationId, asNeeded: false },
            scheduledDate: toDate(date),
            scheduledTime: input.scheduledTime,
            correctedBy: null,
          },
        });
        if (earlier) {
          throw rule('DOSE_ALREADY_RECORDED', 'This dose has already been recorded.');
        }
      } else if (!current.asNeeded) {
        throw invalid('scheduledTime', 'Choose the scheduled dose.');
      }
      const occurredAt = await this.check(tx, current, resident.status, date, input, null);
      if (input.outcome === 'ADMINISTERED' && current.endedAt && occurredAt > current.endedAt) {
        throw rule('PRESCRIPTION_INACTIVE', 'The prescription had stopped by that time.');
      }
      let escalationId: string | null = null;
      if (input.escalate && actor.permissions.has('clinical_escalations.create')) {
        const escalation = await tx.clinicalEscalation.create({
          data: {
            residentId: current.residentId,
            urgency: 'URGENT',
            source: 'MEDICATION',
            summary:
              `${current.medication.name}: ${input.outcome.toLowerCase()}. ${input.reason ?? ''}`.slice(
                0,
                2000,
              ),
            raisedById: actor.userId,
          },
        });
        escalationId = escalation.id;
      }
      const created = await tx.medicationAdministration.create({
        data: {
          prescriptionId: current.id,
          residentId: current.residentId,
          scheduledDate: toDate(date),
          scheduledTime: input.scheduledTime,
          outcome: input.outcome,
          occurredAt,
          dose: input.outcome === 'ADMINISTERED' ? input.dose : null,
          reason: input.reason ?? null,
          escalationId,
          recordedById: actor.userId,
        },
      });
      await this.log(actor, 'recorded', created.id, resident, meta, tx, input.outcome);
      return { id: created.id };
    });
  }

  async correct(
    actor: Principal,
    id: string,
    input: CorrectAdministrationInput,
    key: string,
    meta: RequestMeta,
  ) {
    const entry = await this.prisma.medicationAdministration.findFirst({
      where: { id, resident: this.care.residents(actor) },
    });
    if (!entry) throw new NotFoundException('Entry not found.');
    const { row, resident } = await this.prescription(actor, entry.prescriptionId);
    return this.access.once(actor, key, `correct.${id}`, input, async (tx) => {
      await this.access.lock(tx, `supply.${row.residentId}.${row.medicationId}`);
      if (await tx.medicationAdministration.count({ where: { correctsId: id } })) {
        throw rule('ALREADY_CORRECTED', 'Correct the latest version of this entry.');
      }
      const date = fromDate(entry.scheduledDate);
      const occurredAt = await this.check(
        tx,
        row,
        // The resident's presence at the time was settled when the entry was first made.
        'ACTIVE',
        date,
        { ...input, scheduledTime: entry.scheduledTime },
        id,
      );
      const created = await tx.medicationAdministration.create({
        data: {
          prescriptionId: entry.prescriptionId,
          residentId: entry.residentId,
          scheduledDate: entry.scheduledDate,
          scheduledTime: entry.scheduledTime,
          outcome: input.outcome,
          occurredAt,
          dose: input.outcome === 'ADMINISTERED' ? input.dose : null,
          reason: input.reason ?? null,
          escalationId: entry.escalationId,
          correctsId: id,
          correctionReason: input.correctionReason,
          recordedById: actor.userId,
        },
      });
      await this.log(actor, 'corrected', created.id, resident, meta, tx, input.outcome);
      return { id: created.id };
    });
  }

  /** The rules every recorded outcome must satisfy. Returns the time it happened. */
  private async check(
    tx: Prisma.TransactionClient,
    prescription: PrescriptionRow,
    residentStatus: string,
    date: string,
    input: CorrectAdministrationInput | AdministerInput,
    replacing: string | null,
  ): Promise<Date> {
    const scheduledTime = 'scheduledTime' in input ? input.scheduledTime : null;
    const occurredAt = new Date(input.occurredAt);
    if (occurredAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
      throw invalid('occurredAt', 'The time cannot be in the future.');
    }
    const happened = nowIn(prescription.resident.facility.timezone, occurredAt).date;
    if (happened < addDays(date, -1) || happened > addDays(date, 1)) {
      throw invalid('occurredAt', 'The time is too far from the day of the dose.');
    }
    if (input.outcome !== 'ADMINISTERED') return occurredAt;
    if (residentStatus !== 'ACTIVE') {
      throw rule('RESIDENT_AWAY', 'The resident is not recorded as present.');
    }
    const prescribed = Number(prescription.dose);
    if (input.dose! > prescribed) {
      throw rule('DOSE_TOO_HIGH', `The prescribed dose is ${prescribed}.`);
    }
    if (input.dose! < prescribed && !input.reason) {
      throw invalid('reason', 'Say why less than the prescribed dose was given.');
    }
    const allergies = await tx.allergy.findMany({
      where: { residentId: prescription.residentId, status: 'ACTIVE' },
    });
    const conflicts = allergyMatches(
      prescription.medication,
      allergies.map((allergy) => allergy.substance),
    );
    if (conflicts.length && !prescription.allergyOverride) {
      throw rule(
        'ALLERGY_CONFLICT',
        `Recorded allergy: ${conflicts.join(', ')}. Do not give it; contact the prescriber.`,
      );
    }
    if (prescription.asNeeded && !scheduledTime) {
      const given = await tx.medicationAdministration.findMany({
        where: {
          residentId: prescription.residentId,
          prescription: { medicationId: prescription.medicationId, asNeeded: true },
          outcome: 'ADMINISTERED',
          correctedBy: null,
          id: replacing ? { not: replacing } : undefined,
          occurredAt: {
            gte: new Date(occurredAt.getTime() - 3 * 86_400_000),
            lte: new Date(occurredAt.getTime() + 3 * 86_400_000),
          },
        },
        select: { occurredAt: true },
      });
      const refusal = asNeededRefusal(
        {
          maxPerDay: prescription.maxPerDay!,
          minHoursBetween: prescription.minHoursBetween,
        },
        given.map((item) => item.occurredAt),
        occurredAt,
      );
      if (refusal === 'LIMIT') {
        throw rule('PRN_LIMIT', `At most ${prescription.maxPerDay} doses are allowed in 24 hours.`);
      }
      if (refusal === 'TOO_SOON') {
        throw rule(
          'PRN_TOO_SOON',
          `Doses must be at least ${prescription.minHoursBetween} hours apart.`,
        );
      }
    }
    return occurredAt;
  }

  async entries(rows: Row[]): Promise<AdministrationEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.recordedById),
    );
    return rows.map((row) => ({
      id: row.id,
      prescriptionId: row.prescriptionId,
      resident: residentName(row.resident),
      medication: medicationRef(row.prescription.medication),
      scheduledDate: fromDate(row.scheduledDate),
      scheduledTime: row.scheduledTime,
      outcome: row.outcome,
      occurredAt: row.occurredAt.toISOString(),
      dose: row.dose === null ? null : Number(row.dose),
      reason: row.reason,
      recordedBy: names(row.recordedById),
      recordedAt: row.recordedAt.toISOString(),
      escalated: !!row.escalationId,
      correction: row.correctionReason ? { reason: row.correctionReason } : null,
    }));
  }

  private async prescription(actor: Principal, id: string) {
    const row = await this.prisma.prescription.findFirst({
      where: { id, resident: this.care.residents(actor) },
      include: prescriptionInclude,
    });
    if (!row) throw new NotFoundException('Prescription not found.');
    const resident = await this.care.resident(actor, row.residentId);
    return { row, resident };
  }

  private log(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    outcome: string,
  ) {
    return this.access.record(
      actor,
      `administration.${action}`,
      'medication_administration',
      id,
      place,
      meta,
      tx,
      { outcome },
    );
  }
}
