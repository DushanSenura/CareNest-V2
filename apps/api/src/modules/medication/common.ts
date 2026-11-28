/** Access, idempotency, the stock ledger and presentation shared by the medication services. */
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { PrescriptionEntry } from '@carenest/types';
import { createHash } from 'node:crypto';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { StockMovementKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { canonicalJson } from '../audit-logs/audit.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { fromDate, namesOf } from '../residents/records.js';
import { allergyMatches, type Course } from './safety.js';

export const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

/** Quantities have two decimal places; this keeps sums free of binary rounding. */
export const round = (value: number) => Math.round(value * 100) / 100;

export const medicationLabel = (m: { name: string; strength: string; form: string }) =>
  `${m.name} ${m.strength} ${m.form.toLowerCase()}`;

export const medicationRef = (m: {
  id: string;
  name: string;
  strength: string;
  form: string;
  unit: string;
}) => ({ id: m.id, label: medicationLabel(m), unit: m.unit });

export const prescriptionInclude = {
  resident: {
    select: { ...named.select, facility: { select: { timezone: true } } },
  },
  medication: true,
} as const;
export type PrescriptionRow = Prisma.PrescriptionGetPayload<{
  include: typeof prescriptionInclude;
}>;

export const courseOf = (row: PrescriptionRow): Course => {
  const { timezone } = row.resident.facility;
  return {
    asNeeded: row.asNeeded,
    times: row.times,
    weekdays: row.weekdays,
    startsOn: fromDate(row.startsOn),
    endsOn: row.endsOn ? fromDate(row.endsOn) : null,
    written: nowIn(timezone, row.createdAt),
    ended: row.endedAt ? nowIn(timezone, row.endedAt) : null,
  };
};

const KEY = /^[A-Za-z0-9-]{8,80}$/;

@Injectable()
export class MedicationAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
  ) {}

  /** Serializes work on one subject until the transaction ends. */
  lock(tx: Prisma.TransactionClient, key: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.${key}`}))`;
  }

  /**
   * Runs a critical operation at most once per caller and key. A repeat of the same request returns
   * the first result; the same key with different content is refused.
   */
  async once<T extends Prisma.InputJsonObject>(
    actor: Principal,
    key: string | undefined,
    operation: string,
    body: unknown,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!key || !KEY.test(key)) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Send an Idempotency-Key header for this operation.',
      });
    }
    const requestHash = createHash('sha256')
      .update(canonicalJson({ operation, body }))
      .digest('hex');
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, `idempotency.${actor.userId}.${key}`);
      const earlier = await tx.idempotencyRecord.findUnique({
        where: { userId_key: { userId: actor.userId, key } },
      });
      if (earlier) {
        if (earlier.requestHash !== requestHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_MISMATCH',
            message: 'This request key was already used for something else.',
          });
        }
        return earlier.response as T;
      }
      const response = await work(tx);
      await tx.idempotencyRecord.create({
        data: { userId: actor.userId, key, requestHash, response },
      });
      return response;
    });
  }

  /** Changes a batch balance and writes the matching movement. Stock never goes below zero. */
  async move(
    tx: Prisma.TransactionClient,
    actor: Principal,
    batchId: string,
    quantity: number,
    kind: StockMovementKind,
    extra: { reason?: string | null; dispensingId?: string } = {},
  ) {
    const updated = await tx.medicationBatch.updateMany({
      where: { id: batchId, ...(quantity < 0 ? { quantity: { gte: -quantity } } : {}) },
      data: { quantity: { increment: quantity } },
    });
    if (!updated.count)
      throw rule('INSUFFICIENT_STOCK', 'There is not enough stock in that batch.');
    // The update holds the row lock, so this balance includes every earlier movement.
    const batch = await tx.medicationBatch.findUniqueOrThrow({ where: { id: batchId } });
    await tx.stockMovement.create({
      data: {
        batchId,
        kind,
        quantity,
        balanceAfter: batch.quantity,
        userId: actor.userId,
        ...extra,
      },
    });
    return batch;
  }

  /** Medicine held for each resident: dispensed, less returned and recorded as given. */
  async supply(
    db: Prisma.TransactionClient,
    residentIds: string[],
  ): Promise<(residentId: string, medicationId: string) => number> {
    const totals = new Map<string, number>();
    const add = (resident: string, medication: string, quantity: number) => {
      const key = `${resident}:${medication}`;
      totals.set(key, round((totals.get(key) ?? 0) + quantity));
    };
    const of = { select: { residentId: true, medicationId: true } } as const;
    const where = { prescription: { residentId: { in: residentIds } } };
    for (const row of await db.dispensing.findMany({
      where,
      include: { prescription: of, returns: true },
    })) {
      const returned = row.returns.reduce((sum, item) => sum + Number(item.quantity), 0);
      add(
        row.prescription.residentId,
        row.prescription.medicationId,
        Number(row.quantity) - returned,
      );
    }
    for (const row of await db.medicationAdministration.findMany({
      where: { ...where, outcome: 'ADMINISTERED', correctedBy: null },
      include: { prescription: of },
    })) {
      add(row.residentId, row.prescription.medicationId, -Number(row.dose));
    }
    return (resident, medication) => totals.get(`${resident}:${medication}`) ?? 0;
  }

  async present(
    actor: Principal,
    rows: PrescriptionRow[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<PrescriptionEntry[]> {
    const residentIds = [...new Set(rows.map((row) => row.residentId))];
    const warnings = await allergyWarnings(db, residentIds);
    const supply = await this.supply(db, residentIds);
    const names = await namesOf(
      db,
      rows.flatMap((row) =>
        [row.prescriberId, row.verifiedById, row.queriedById].filter((id): id is string => !!id),
      ),
    );
    const seesAllergies = actor.permissions.has('allergies.read');
    return rows.map((row) => {
      const today = nowIn(row.resident.facility.timezone).date;
      const warning = warnings(row.residentId);
      return {
        id: row.id,
        resident: residentName(row.resident),
        allergies: seesAllergies ? warning : null,
        allergyConflicts: seesAllergies
          ? allergyMatches(
              row.medication,
              warning.items.map((item) => item.substance),
            )
          : [],
        medication: medicationRef(row.medication),
        dose: Number(row.dose),
        route: row.route,
        asNeeded: row.asNeeded,
        times: row.times,
        weekdays: row.weekdays,
        indication: row.indication,
        maxPerDay: row.maxPerDay,
        minHoursBetween: row.minHoursBetween,
        instructions: row.instructions,
        startsOn: fromDate(row.startsOn),
        endsOn: row.endsOn ? fromDate(row.endsOn) : null,
        reviewOn: fromDate(row.reviewOn),
        reviewDue: row.status === 'ACTIVE' && fromDate(row.reviewOn) <= today,
        status: row.status,
        statusReason: row.statusReason,
        prescriber: names(row.prescriberId),
        allergyOverride: row.allergyOverride,
        verified: row.verifiedAt
          ? { by: names(row.verifiedById!), at: row.verifiedAt.toISOString() }
          : null,
        openQuery: row.openQuery ? { by: names(row.queriedById!), text: row.openQuery } : null,
        // Doses given without a recorded dispensing cannot make the holding negative.
        supply: Math.max(0, supply(row.residentId, row.medicationId)),
        version: row.version,
      };
    });
  }

  record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.care.record(
      actor,
      action,
      resourceType,
      resourceId,
      place,
      meta,
      tx,
      metadata,
      'MEDICATION',
    );
  }
}
