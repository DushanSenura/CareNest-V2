/** Allergies, vital signs, approved limits and clinical escalations. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AllergyRecord,
  EscalationEntry,
  ThresholdEntry,
  VitalEntry,
  VitalFlag,
} from '@carenest/types';
import {
  type AcknowledgeEscalationInput,
  type CorrectVitalsInput,
  type CreateAllergyInput,
  type CreateEscalationInput,
  type CreateThresholdInput,
  type CreateVitalsInput,
  type EscalationQuery,
  type NoKnownAllergiesInput,
  type ResolveEscalationInput,
  type UpdateAllergyInput,
  VITAL_KEYS,
  type VitalQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { namesOf } from '../residents/records.js';
import { evaluate, type Limit } from './thresholds.js';

/** How far back a new measurement may be dated. Older values are history, not observations. */
const BACKDATE_MS = 7 * 86_400_000;
const CLOCK_SKEW_MS = 5 * 60_000;

const number = (value: Prisma.Decimal | number | null) => (value === null ? null : Number(value));

const vitalInclude = { resident: named } as const;
type VitalRow = Prisma.VitalSetGetPayload<{ include: typeof vitalInclude }>;
const escalationInclude = { resident: named } as const;
export type EscalationRow = Prisma.ClinicalEscalationGetPayload<{
  include: typeof escalationInclude;
}>;

@Injectable()
export class HealthRecordsService {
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
    metadata?: Record<string, string>,
  ) {
    return this.access.record(actor, action, type, id, place, meta, tx, metadata, 'CLINICAL');
  }

  // Allergies

  async allergies(actor: Principal, residentId: string): Promise<AllergyRecord> {
    await this.access.resident(actor, residentId);
    const [rows, events] = await this.prisma.$transaction([
      this.prisma.allergy.findMany({
        where: { residentId },
        orderBy: [{ status: 'asc' }, { severity: 'desc' }, { substance: 'asc' }],
      }),
      this.prisma.allergyEvent.findMany({
        where: { residentId },
        include: { allergy: { select: { substance: true } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    const names = await namesOf(this.prisma, [
      ...rows.map((r) => r.recordedById),
      ...events.map((e) => e.userId),
    ]);
    const active = rows.some((row) => row.status === 'ACTIVE');
    // "No known allergies" holds only while nothing about allergies has happened since.
    const latest = events[0];
    const noneKnown =
      !active && latest?.kind === 'NO_KNOWN_ALLERGIES'
        ? { by: names(latest.userId), at: latest.createdAt.toISOString() }
        : null;
    return {
      state: active ? 'RECORDED' : noneKnown ? 'NONE_KNOWN' : 'NOT_RECORDED',
      noneKnown,
      allergies: rows.map((row) => ({
        id: row.id,
        substance: row.substance,
        category: row.category,
        severity: row.severity,
        reaction: row.reaction,
        status: row.status,
        recordedBy: names(row.recordedById),
        updatedAt: row.updatedAt.toISOString(),
        version: row.version,
      })),
      history: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        substance: event.allergy?.substance ?? null,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
    };
  }

  async addAllergy(
    actor: Principal,
    residentId: string,
    input: CreateAllergyInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.current(actor, residentId);
    return this.prisma.$transaction(async (tx) => {
      // The database refuses a second active entry for the same substance.
      const row = await tx.allergy.create({
        data: { ...input, residentId, recordedById: actor.userId },
      });
      await tx.allergyEvent.create({
        data: {
          residentId,
          allergyId: row.id,
          kind: 'ADDED',
          detail: { severity: row.severity },
          userId: actor.userId,
        },
      });
      await this.log(actor, 'allergy.added', 'allergy', row.id, resident, meta, tx);
      return { id: row.id };
    });
  }

  async updateAllergy(
    actor: Principal,
    id: string,
    { version, note, ...changes }: UpdateAllergyInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.allergy.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Allergy not found.');
    const resident = await this.access.resident(actor, row.residentId);
    const kind =
      row.status === changes.status
        ? 'UPDATED'
        : changes.status === 'ACTIVE'
          ? 'REACTIVATED'
          : 'INACTIVATED';
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.allergy.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await tx.allergyEvent.create({
        data: {
          residentId: row.residentId,
          allergyId: id,
          kind,
          note,
          // What the entry said before, so nothing is silently lost.
          detail: {
            category: row.category,
            severity: row.severity,
            reaction: row.reaction,
            status: row.status,
          },
          userId: actor.userId,
        },
      });
      await this.log(actor, `allergy.${kind.toLowerCase()}`, 'allergy', id, resident, meta, tx);
    });
    return this.allergies(actor, row.residentId);
  }

  async confirmNoKnownAllergies(
    actor: Principal,
    residentId: string,
    input: NoKnownAllergiesInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.current(actor, residentId);
    await this.prisma.$transaction(async (tx) => {
      if (await tx.allergy.count({ where: { residentId, status: 'ACTIVE' } })) {
        throw rule('ALLERGIES_RECORDED', 'Active allergies are recorded for this resident.');
      }
      await tx.allergyEvent.create({
        data: { residentId, kind: 'NO_KNOWN_ALLERGIES', note: input.note, userId: actor.userId },
      });
      await this.log(actor, 'allergy.none_known', 'resident', residentId, resident, meta, tx);
    });
    return this.allergies(actor, residentId);
  }

  // Vital signs

  async vitals(actor: Principal, query: VitalQuery) {
    const where: Prisma.VitalSetWhereInput = {
      resident: this.access.residents(actor),
      residentId: query.residentId,
      // A corrected measurement is replaced by its correction.
      correctedBy: null,
      ...(query.flagged === 'true' ? { flagged: true } : {}),
      ...(query.search
        ? {
            AND: [
              {
                resident: {
                  OR: [
                    { firstName: contains(query.search) },
                    { lastName: contains(query.search) },
                    { reference: contains(query.search) },
                  ],
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.vitalSet.findMany({
        where,
        include: vitalInclude,
        orderBy: [{ takenAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.vitalSet.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((r) => r.recordedById),
    );
    return new Page(
      rows.map((row) => this.vital(row, names)),
      total,
      query,
    );
  }

  async addVitals(
    actor: Principal,
    residentId: string,
    input: CreateVitalsInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.current(actor, residentId);
    const takenAt = this.takenAt(input.takenAt);
    if (takenAt.getTime() < Date.now() - BACKDATE_MS) {
      throw invalid('takenAt', 'Measurements can be dated at most seven days back.');
    }
    return this.saveVitals(actor, resident, residentId, input, takenAt, meta, null);
  }

  async correctVitals(actor: Principal, id: string, input: CorrectVitalsInput, meta: RequestMeta) {
    const row = await this.prisma.vitalSet.findFirst({
      where: { id, resident: this.access.residents(actor) },
      include: { correctedBy: { select: { id: true } } },
    });
    if (!row) throw new NotFoundException('Measurement not found.');
    if (row.correctedBy) {
      throw rule('ALREADY_CORRECTED', 'Correct the latest version of this measurement.');
    }
    const resident = await this.access.resident(actor, row.residentId);
    return this.saveVitals(
      actor,
      resident,
      row.residentId,
      input,
      this.takenAt(input.takenAt),
      meta,
      { correctsId: id, correctionReason: input.reason },
    );
  }

  private takenAt(value: string) {
    const takenAt = new Date(value);
    if (takenAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
      throw invalid('takenAt', 'The time cannot be in the future.');
    }
    return takenAt;
  }

  private async saveVitals(
    actor: Principal,
    resident: { organizationId: string; facilityId: string },
    residentId: string,
    input: CreateVitalsInput,
    takenAt: Date,
    meta: RequestMeta,
    correction: { correctsId: string; correctionReason: string } | null,
  ) {
    const values = Object.fromEntries(VITAL_KEYS.map((key) => [key, input[key] ?? null]));
    return this.prisma.$transaction(async (tx) => {
      const limits = await this.limits(tx, resident.organizationId, residentId);
      const result = evaluate(values, limits);
      // The database refuses a second correction of the same measurement.
      const row = await tx.vitalSet.create({
        data: {
          ...values,
          ...correction,
          residentId,
          takenAt,
          note: input.note ?? null,
          flags: {
            items: result.flags,
            checked: result.checked,
          } as unknown as Prisma.InputJsonValue,
          flagged: result.flags.length > 0,
          recordedById: actor.userId,
        },
      });
      await this.log(
        actor,
        correction ? 'vitals.corrected' : 'vitals.recorded',
        'vital_set',
        row.id,
        resident,
        meta,
        tx,
      );
      return { id: row.id, ...result };
    });
  }

  private async limits(
    db: Prisma.TransactionClient,
    organizationId: string,
    residentId: string,
  ): Promise<Limit[]> {
    const rows = await db.vitalThreshold.findMany({
      where: { organizationId, status: 'APPROVED', OR: [{ residentId: null }, { residentId }] },
    });
    return rows.map((row) => ({
      residentId: row.residentId,
      measure: row.measure,
      severity: row.severity,
      low: number(row.low),
      high: number(row.high),
    }));
  }

  private vital(row: VitalRow, names: (id: string) => string): VitalEntry {
    const stored = row.flags as unknown as { items: VitalFlag[]; checked: boolean };
    return {
      id: row.id,
      resident: residentName(row.resident),
      takenAt: row.takenAt.toISOString(),
      systolic: row.systolic,
      diastolic: row.diastolic,
      heartRate: row.heartRate,
      temperature: number(row.temperature),
      respiratoryRate: row.respiratoryRate,
      oxygenSaturation: row.oxygenSaturation,
      bloodGlucose: number(row.bloodGlucose),
      weight: number(row.weight),
      pain: row.pain,
      note: row.note,
      flags: stored.items,
      checked: stored.checked,
      recordedBy: names(row.recordedById),
      recordedAt: row.recordedAt.toISOString(),
      correction: row.correctionReason ? { reason: row.correctionReason } : null,
    };
  }

  // Limits

  /** The organization's limits, and those of residents the caller can reach. */
  private thresholdScope(actor: Principal): Prisma.VitalThresholdWhereInput {
    return {
      organizationId: actor.scope.organizationId ?? '00000000-0000-0000-0000-000000000000',
      OR: [{ residentId: null }, { resident: this.access.residents(actor) }],
    };
  }

  async thresholds(actor: Principal): Promise<ThresholdEntry[]> {
    const rows = await this.prisma.vitalThreshold.findMany({
      where: this.thresholdScope(actor),
      include: { resident: named },
      orderBy: [{ status: 'asc' }, { measure: 'asc' }, { severity: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((r) => [r.proposedById, ...(r.approvedById ? [r.approvedById] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      resident: row.resident ? residentName(row.resident) : null,
      measure: row.measure,
      severity: row.severity,
      low: number(row.low),
      high: number(row.high),
      basis: row.basis,
      status: row.status,
      proposedBy: names(row.proposedById),
      approvedBy: row.approvedById ? names(row.approvedById) : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
    }));
  }

  async proposeThreshold(actor: Principal, input: CreateThresholdInput, meta: RequestMeta) {
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId) throw new ForbiddenException('Choose an organization role.');
    const resident = input.residentId ? await this.access.current(actor, input.residentId) : null;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.vitalThreshold.create({
        data: {
          organizationId: resident?.organizationId ?? organizationId,
          residentId: resident?.id ?? null,
          measure: input.measure,
          severity: input.severity,
          low: input.low ?? null,
          high: input.high ?? null,
          basis: input.basis,
          proposedById: actor.userId,
        },
      });
      await this.log(
        actor,
        'vital_threshold.proposed',
        'vital_threshold',
        row.id,
        { organizationId: row.organizationId, facilityId: resident?.facilityId ?? facilityId! },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  /** Approval replaces the limit previously approved for the same target. */
  async decideThreshold(
    actor: Principal,
    id: string,
    decision: 'approve' | 'retire',
    meta: RequestMeta,
  ) {
    const row = await this.prisma.vitalThreshold.findFirst({
      where: { AND: [{ id }, this.thresholdScope(actor)] },
    });
    if (!row) throw new NotFoundException('Limit not found.');
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const retire = { status: 'RETIRED', retiredAt: now, retiredById: actor.userId } as const;
      if (decision === 'approve') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.thresholds.${row.organizationId}`}))`;
        await tx.vitalThreshold.updateMany({
          where: {
            organizationId: row.organizationId,
            residentId: row.residentId,
            measure: row.measure,
            severity: row.severity,
            status: 'APPROVED',
          },
          data: retire,
        });
      }
      const updated = await tx.vitalThreshold.updateMany({
        where: {
          id,
          status: decision === 'approve' ? 'PROPOSED' : { in: ['PROPOSED', 'APPROVED'] },
        },
        data:
          decision === 'approve'
            ? { status: 'APPROVED', approvedAt: now, approvedById: actor.userId }
            : retire,
      });
      if (!updated.count) {
        throw rule('LIMIT_DECIDED', 'This limit can no longer be changed. Reload the list.');
      }
      await this.access.record(
        actor,
        decision === 'approve' ? 'vital_threshold.approved' : 'vital_threshold.retired',
        'vital_threshold',
        id,
        { organizationId: row.organizationId, facilityId: actor.scope.facilityId! },
        meta,
        tx,
        undefined,
        'CLINICAL',
      );
    });
    return this.thresholds(actor);
  }

  // Escalations

  async escalations(actor: Principal, query: EscalationQuery) {
    const where: Prisma.ClinicalEscalationWhereInput = {
      resident: this.access.residents(actor),
      residentId: query.residentId,
      status: query.status,
      ...(query.search ? { summary: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.clinicalEscalation.findMany({
        where,
        include: escalationInclude,
        // Open items first, then the most recent.
        orderBy: [{ status: 'asc' }, { raisedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.clinicalEscalation.count({ where }),
    ]);
    return new Page(await this.presentEscalations(rows), total, query);
  }

  async presentEscalations(rows: EscalationRow[]): Promise<EscalationEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((r) =>
        [r.raisedById, r.acknowledgedById, r.resolvedById].filter((id): id is string => !!id),
      ),
    );
    return rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      urgency: row.urgency,
      source: row.source,
      summary: row.summary,
      status: row.status,
      raisedBy: names(row.raisedById),
      raisedAt: row.raisedAt.toISOString(),
      acknowledged: row.acknowledgedAt
        ? {
            by: names(row.acknowledgedById!),
            at: row.acknowledgedAt.toISOString(),
            response: row.response ?? '',
          }
        : null,
      resolved: row.resolvedAt
        ? {
            by: names(row.resolvedById!),
            at: row.resolvedAt.toISOString(),
            resolution: row.resolution ?? '',
          }
        : null,
      version: row.version,
    }));
  }

  async escalate(actor: Principal, input: CreateEscalationInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, input.residentId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.clinicalEscalation.create({
        data: { ...input, raisedById: actor.userId },
      });
      await this.log(
        actor,
        'escalation.raised',
        'clinical_escalation',
        row.id,
        resident,
        meta,
        tx,
        { urgency: row.urgency },
      );
      return { id: row.id };
    });
  }

  async acknowledge(
    actor: Principal,
    id: string,
    input: AcknowledgeEscalationInput,
    meta: RequestMeta,
  ) {
    return this.moveEscalation(actor, id, input.version, 'OPEN', meta, {
      status: 'ACKNOWLEDGED',
      response: input.response,
      acknowledgedAt: new Date(),
      acknowledgedById: actor.userId,
    });
  }

  async resolve(actor: Principal, id: string, input: ResolveEscalationInput, meta: RequestMeta) {
    return this.moveEscalation(actor, id, input.version, 'ACKNOWLEDGED', meta, {
      status: 'RESOLVED',
      resolution: input.resolution,
      resolvedAt: new Date(),
      resolvedById: actor.userId,
    });
  }

  private async moveEscalation(
    actor: Principal,
    id: string,
    version: number,
    from: 'OPEN' | 'ACKNOWLEDGED',
    meta: RequestMeta,
    data: Prisma.ClinicalEscalationUncheckedUpdateManyInput & { status: string },
  ) {
    const row = await this.prisma.clinicalEscalation.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Escalation not found.');
    if (row.status !== from) {
      throw rule(
        'ESCALATION_STATE',
        from === 'OPEN'
          ? 'This escalation has already been acknowledged.'
          : 'Acknowledge the escalation before resolving it.',
      );
    }
    const resident = await this.access.resident(actor, row.residentId);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.clinicalEscalation.updateMany({
        where: { id, version, status: from },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.log(
        actor,
        `escalation.${data.status.toLowerCase()}`,
        'clinical_escalation',
        id,
        resident,
        meta,
        tx,
      );
    });
    return { id };
  }
}

const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });
