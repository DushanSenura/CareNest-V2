/** Prescribing, authorized changes, pharmacy verification, queries and medication review. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PrescriptionDetail } from '@carenest/types';
import type {
  AmendPrescriptionInput,
  CreatePrescriptionInput,
  PrescriptionActionInput,
  PrescriptionNoteInput,
  PrescriptionQuery,
  PrescriptionReviewInput,
  PrescriptionStatusInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrescriptionEventKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, type CareSubject, rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { namesOf, toDate } from '../residents/records.js';
import {
  invalid,
  MedicationAccess,
  medicationLabel,
  prescriptionInclude,
  type PrescriptionRow,
} from './common.js';
import { allergyMatches } from './safety.js';

type Terms = Omit<CreatePrescriptionInput, 'residentId'>;
const CURRENT = ['ACTIVE', 'ON_HOLD'] as const;

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
    private readonly access: MedicationAccess,
  ) {}

  private scope(actor: Principal): Prisma.PrescriptionWhereInput {
    return { resident: this.care.residents(actor) };
  }

  async list(actor: Principal, query: PrescriptionQuery) {
    const today = toDate(await this.care.todayFor(actor));
    const attention: Prisma.PrescriptionWhereInput =
      query.attention === 'unverified'
        ? { status: { in: [...CURRENT] }, verifiedAt: null }
        : query.attention === 'queried'
          ? { status: { in: [...CURRENT] }, openQuery: { not: null } }
          : query.attention === 'review'
            ? { status: 'ACTIVE', reviewOn: { lte: today } }
            : {};
    const where: Prisma.PrescriptionWhereInput = {
      AND: [
        this.scope(actor),
        { residentId: query.residentId, status: query.status },
        attention,
        query.search
          ? {
              OR: [
                { medication: { name: contains(query.search) } },
                { resident: { firstName: contains(query.search) } },
                { resident: { lastName: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.prescription.findMany({
        where,
        include: prescriptionInclude,
        // Current prescriptions first.
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.prescription.count({ where }),
    ]);
    return new Page(await this.access.present(actor, rows), total, query);
  }

  async detail(actor: Principal, id: string): Promise<PrescriptionDetail> {
    const row = await this.find(actor, id);
    const [entry] = await this.access.present(actor, [row]);
    const events = await this.prisma.prescriptionEvent.findMany({
      where: { prescriptionId: id },
      orderBy: { createdAt: 'asc' },
    });
    const replacement = await this.prisma.prescription.findUnique({
      where: { replacesId: id },
      select: { id: true },
    });
    const names = await namesOf(
      this.prisma,
      events.map((event) => event.userId),
    );
    return {
      ...entry!,
      events: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
      replaces: row.replacesId,
      replacedBy: replacement?.id ?? null,
    };
  }

  /** The active medicines a prescriber can choose from. */
  catalogue(actor: Principal) {
    const { organizationId } = actor.scope;
    return this.prisma.medication.findMany({
      where: { organizationId: organizationId ?? undefined, active: true },
      select: { id: true, name: true, strength: true, form: true, unit: true },
      orderBy: [{ name: 'asc' }, { strength: 'asc' }],
      take: 1000,
    });
  }

  async create(
    actor: Principal,
    { residentId, ...terms }: CreatePrescriptionInput,
    meta: RequestMeta,
  ) {
    const resident = await this.care.current(actor, residentId);
    if (resident.status === 'PENDING_ADMISSION') {
      throw rule('NOT_ADMITTED', 'The resident has not been admitted.');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.access.lock(tx, `prescribing.${residentId}`);
      const id = await this.write(tx, actor, resident, terms, null, meta);
      return { id };
    });
  }

  /** A change to what is prescribed replaces the prescription, keeping the earlier one. */
  async amend(
    actor: Principal,
    id: string,
    { reason, version, ...terms }: AmendPrescriptionInput,
    meta: RequestMeta,
  ) {
    const row = await this.find(actor, id);
    const resident = await this.care.current(actor, row.residentId);
    return this.prisma.$transaction(async (tx) => {
      await this.access.lock(tx, `prescribing.${row.residentId}`);
      await this.move(tx, id, version, [...CURRENT], {
        status: 'SUPERSEDED',
        statusReason: reason,
        endedAt: new Date(),
        openQuery: null,
      });
      await this.event(tx, actor, id, 'AMENDED', reason);
      await this.closeRequests(tx, actor, id, 'The prescription was amended.');
      const next = await this.write(tx, actor, resident, terms, id, meta);
      return { id: next };
    });
  }

  private async write(
    tx: Prisma.TransactionClient,
    actor: Principal,
    resident: CareSubject,
    terms: Terms,
    replacesId: string | null,
    meta: RequestMeta,
  ) {
    const medication = await tx.medication.findFirst({
      where: { id: terms.medicationId, organizationId: resident.organizationId, active: true },
    });
    if (!medication) throw invalid('medicationId', 'Choose a medicine from the catalogue.');
    const today = nowIn(resident.timezone).date;
    if (terms.endsOn && terms.endsOn < today) {
      throw invalid('endsOn', 'The course has already ended.');
    }
    const duplicate = await tx.prescription.count({
      where: {
        residentId: resident.id,
        medicationId: medication.id,
        asNeeded: terms.asNeeded,
        status: { in: [...CURRENT] },
      },
    });
    if (duplicate) {
      throw rule(
        'DUPLICATE_PRESCRIPTION',
        `${medicationLabel(medication)} is already prescribed. Amend that prescription.`,
      );
    }
    const allergies = await tx.allergy.findMany({
      where: { residentId: resident.id, status: 'ACTIVE' },
    });
    const conflicts = allergyMatches(
      medication,
      allergies.map((allergy) => allergy.substance),
    );
    if (conflicts.length && !terms.allergyOverride) {
      throw new ConflictException({
        code: 'ALLERGY_CONFLICT',
        message: `Recorded allergy: ${conflicts.join(', ')}. Choose another medicine, or give a clinical reason to prescribe it.`,
        details: [
          { path: 'allergyOverride', message: `Recorded allergy: ${conflicts.join(', ')}` },
        ],
      });
    }
    const { startsOn, endsOn, reviewOn, allergyOverride, ...fields } = terms;
    const row = await tx.prescription.create({
      data: {
        ...fields,
        // Unused fields stay empty whichever kind of prescription this is.
        weekdays: terms.asNeeded ? [] : [...new Set(terms.weekdays)].sort(),
        times: [...terms.times].sort(),
        maxPerDay: terms.asNeeded ? terms.maxPerDay : null,
        minHoursBetween: terms.asNeeded ? terms.minHoursBetween : null,
        residentId: resident.id,
        prescriberId: actor.userId,
        startsOn: toDate(startsOn),
        endsOn: endsOn ? toDate(endsOn) : null,
        reviewOn: toDate(reviewOn),
        allergyOverride: conflicts.length ? allergyOverride : null,
        replacesId,
      },
    });
    await this.event(tx, actor, row.id, 'PRESCRIBED', null);
    if (conflicts.length) {
      await this.event(
        tx,
        actor,
        row.id,
        'ALLERGY_OVERRIDE',
        `${conflicts.join(', ')}: ${allergyOverride}`.slice(0, 2000),
      );
    }
    await this.log(actor, replacesId ? 'amended' : 'created', row.id, resident, meta, tx);
    return row.id;
  }

  async setStatus(actor: Principal, id: string, input: PrescriptionStatusInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    const resident = await this.care.resident(actor, row.residentId);
    if (!(CURRENT as readonly string[]).includes(row.status)) {
      throw rule('PRESCRIPTION_CLOSED', 'This prescription can no longer be changed.');
    }
    if (row.status === input.status) {
      throw rule('PRESCRIPTION_STATE', 'The prescription already has that status.');
    }
    const kind =
      input.status === 'ACTIVE' ? 'RESUMED' : input.status === 'ON_HOLD' ? 'HELD' : 'DISCONTINUED';
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, [row.status as 'ACTIVE' | 'ON_HOLD'], {
        status: input.status,
        statusReason: input.reason,
        ...(input.status === 'DISCONTINUED' ? { endedAt: new Date(), openQuery: null } : {}),
      });
      if (input.status !== 'ACTIVE') {
        await this.closeRequests(tx, actor, id, `The prescription was ${kind.toLowerCase()}.`);
      }
      await this.event(tx, actor, id, kind, input.reason);
      await this.log(actor, kind.toLowerCase(), id, resident, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Pharmacy verification, required before anything is dispensed. */
  async verify(
    actor: Principal,
    id: string,
    { version }: PrescriptionActionInput,
    meta: RequestMeta,
  ) {
    const row = await this.openPrescription(actor, id);
    if (row.prescriberId === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_PRESCRIPTION',
        message: 'Someone other than the prescriber must verify it.',
      });
    }
    if (row.verifiedAt) throw rule('ALREADY_VERIFIED', 'This prescription is already verified.');
    if (row.openQuery) {
      throw rule('QUERY_OPEN', 'Wait for the prescriber to answer the open query.');
    }
    return this.act(actor, row, version, 'VERIFIED', null, meta, {
      verifiedAt: new Date(),
      verifiedById: actor.userId,
    });
  }

  /** Asks the prescriber to clarify. Dispensing stops until the query is answered. */
  async query(actor: Principal, id: string, input: PrescriptionNoteInput, meta: RequestMeta) {
    const row = await this.openPrescription(actor, id);
    if (row.prescriberId === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_PRESCRIPTION',
        message: 'Amend your own prescription instead.',
      });
    }
    if (row.openQuery) throw rule('QUERY_OPEN', 'A query is already open.');
    return this.act(actor, row, input.version, 'QUERY_RAISED', input.note, meta, {
      openQuery: input.note,
      queriedById: actor.userId,
      // A queried prescription needs verifying again.
      verifiedAt: null,
      verifiedById: null,
    });
  }

  async answer(actor: Principal, id: string, input: PrescriptionNoteInput, meta: RequestMeta) {
    const row = await this.openPrescription(actor, id);
    if (!row.openQuery) throw rule('NO_QUERY', 'There is no query to answer.');
    return this.act(actor, row, input.version, 'QUERY_ANSWERED', input.note, meta, {
      openQuery: null,
      queriedById: null,
    });
  }

  async review(actor: Principal, id: string, input: PrescriptionReviewInput, meta: RequestMeta) {
    const row = await this.openPrescription(actor, id);
    const resident = await this.care.resident(actor, row.residentId);
    if (input.nextReviewOn <= nowIn(resident.timezone).date) {
      throw invalid('nextReviewOn', 'Choose a later day.');
    }
    return this.act(actor, row, input.version, 'REVIEWED', input.note, meta, {
      reviewOn: toDate(input.nextReviewOn),
    });
  }

  private async act(
    actor: Principal,
    row: PrescriptionRow,
    version: number,
    kind: PrescriptionEventKind,
    note: string | null,
    meta: RequestMeta,
    data: Prisma.PrescriptionUncheckedUpdateManyInput,
  ) {
    const resident = await this.care.resident(actor, row.residentId);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, row.id, version, [...CURRENT], data);
      await this.event(tx, actor, row.id, kind, note);
      await this.log(actor, kind.toLowerCase(), row.id, resident, meta, tx);
    });
    return this.detail(actor, row.id);
  }

  private async find(actor: Principal, id: string) {
    const row = await this.prisma.prescription.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include: prescriptionInclude,
    });
    if (!row) throw new NotFoundException('Prescription not found.');
    return row;
  }

  private async openPrescription(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (!(CURRENT as readonly string[]).includes(row.status)) {
      throw rule('PRESCRIPTION_CLOSED', 'This prescription can no longer be changed.');
    }
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: ('ACTIVE' | 'ON_HOLD')[],
    data: Prisma.PrescriptionUncheckedUpdateManyInput,
  ) {
    const updated = await tx.prescription.updateMany({
      where: { id, version, status: { in: from } },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  private closeRequests(
    tx: Prisma.TransactionClient,
    actor: Principal,
    prescriptionId: string,
    reason: string,
  ) {
    return tx.dispenseRequest.updateMany({
      where: { prescriptionId, status: 'OPEN' },
      data: {
        status: 'CANCELLED',
        closedAt: new Date(),
        closedById: actor.userId,
        closeReason: reason,
      },
    });
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    prescriptionId: string,
    kind: PrescriptionEventKind,
    note: string | null,
  ) {
    return tx.prescriptionEvent.create({
      data: { prescriptionId, kind, note, userId: actor.userId },
    });
  }

  private log(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(actor, `prescription.${action}`, 'prescription', id, place, meta, tx);
  }
}
