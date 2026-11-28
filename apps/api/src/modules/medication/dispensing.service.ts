/** Supply requests, dispensing from a batch to a resident, and returns. */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DispenseRequestEntry, DispensingEntry } from '@carenest/types';
import type {
  CancelRequestInput,
  DispenseInput,
  DispenseRequestInput,
  DispenseRequestQuery,
  DispensingQuery,
  ReturnMedicationInput,
} from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, residentName, rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { fromDate, namesOf } from '../residents/records.js';
import { invalid, MedicationAccess, medicationRef, prescriptionInclude, round } from './common.js';
import { allergyMatches } from './safety.js';

const requestInclude = { prescription: { include: prescriptionInclude } } as const;
const dispensingInclude = {
  prescription: { include: prescriptionInclude },
  batch: true,
  returns: { orderBy: { createdAt: 'asc' } },
} as const;

@Injectable()
export class DispensingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
    private readonly access: MedicationAccess,
  ) {}

  private prescriptions(actor: Principal, term?: string): Prisma.PrescriptionWhereInput {
    return {
      resident: this.care.residents(actor),
      ...(term
        ? {
            OR: [
              { medication: { name: contains(term) } },
              { resident: { firstName: contains(term) } },
              { resident: { lastName: contains(term) } },
            ],
          }
        : {}),
    };
  }

  async requests(actor: Principal, query: DispenseRequestQuery) {
    const where: Prisma.DispenseRequestWhereInput = {
      prescription: this.prescriptions(actor, query.search),
      status: query.status,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dispenseRequest.findMany({
        where,
        include: requestInclude,
        // Open requests first, oldest first.
        orderBy: [{ status: 'asc' }, { requestedAt: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.dispenseRequest.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.requestedById),
    );
    const items: DispenseRequestEntry[] = rows.map((row) => ({
      id: row.id,
      prescriptionId: row.prescriptionId,
      resident: residentName(row.prescription.resident),
      medication: medicationRef(row.prescription.medication),
      quantity: Number(row.quantity),
      note: row.note,
      status: row.status,
      requestedBy: names(row.requestedById),
      requestedAt: row.requestedAt.toISOString(),
      closeReason: row.closeReason,
    }));
    return new Page(items, total, query);
  }

  async request(actor: Principal, input: DispenseRequestInput, meta: RequestMeta) {
    const { row, resident } = await this.prescription(actor, input.prescriptionId);
    if (row.status !== 'ACTIVE') {
      throw rule(
        'PRESCRIPTION_INACTIVE',
        'Supply can only be requested for an active prescription.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await this.access.lock(tx, `request.${row.id}`);
      if (await tx.dispenseRequest.count({ where: { prescriptionId: row.id, status: 'OPEN' } })) {
        throw rule('REQUEST_OPEN', 'A request for this prescription is already waiting.');
      }
      const created = await tx.dispenseRequest.create({
        data: { ...input, note: input.note ?? null, requestedById: actor.userId },
      });
      await this.access.record(
        actor,
        'dispense_request.created',
        'dispense_request',
        created.id,
        resident,
        meta,
        tx,
      );
      return { id: created.id };
    });
  }

  async cancel(actor: Principal, id: string, input: CancelRequestInput, meta: RequestMeta) {
    const row = await this.prisma.dispenseRequest.findFirst({
      where: { id, prescription: this.prescriptions(actor) },
    });
    if (!row) throw new NotFoundException('Request not found.');
    if (row.requestedById !== actor.userId && !actor.permissions.has('medications.dispense')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only the requester or a pharmacist may cancel this request.',
      });
    }
    const { resident } = await this.prescription(actor, row.prescriptionId);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.dispenseRequest.updateMany({
        where: { id, status: 'OPEN' },
        data: {
          status: 'CANCELLED',
          closedAt: new Date(),
          closedById: actor.userId,
          closeReason: input.reason,
        },
      });
      if (!updated.count) throw rule('REQUEST_CLOSED', 'This request is already closed.');
      await this.access.record(
        actor,
        'dispense_request.cancelled',
        'dispense_request',
        id,
        resident,
        meta,
        tx,
      );
    });
    return { id };
  }

  async dispensings(actor: Principal, query: DispensingQuery) {
    const where: Prisma.DispensingWhereInput = {
      prescription: {
        AND: [this.prescriptions(actor, query.search), { residentId: query.residentId }],
      },
      prescriptionId: query.prescriptionId,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dispensing.findMany({
        where,
        include: dispensingInclude,
        orderBy: [{ dispensedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.dispensing.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.dispensedById, ...row.returns.map((r) => r.userId)]),
    );
    const items: DispensingEntry[] = rows.map((row) => ({
      id: row.id,
      prescriptionId: row.prescriptionId,
      resident: residentName(row.prescription.resident),
      medication: medicationRef(row.prescription.medication),
      batchNumber: row.batch.batchNumber,
      expiresOn: fromDate(row.batch.expiresOn),
      quantity: Number(row.quantity),
      returned: round(row.returns.reduce((sum, item) => sum + Number(item.quantity), 0)),
      returns: row.returns.map((item) => ({
        id: item.id,
        quantity: Number(item.quantity),
        restocked: item.restocked,
        reason: item.reason,
        by: names(item.userId),
        at: item.createdAt.toISOString(),
      })),
      note: row.note,
      dispensedBy: names(row.dispensedById),
      dispensedAt: row.dispensedAt.toISOString(),
    }));
    return new Page(items, total, query);
  }

  async dispense(actor: Principal, input: DispenseInput, key: string, meta: RequestMeta) {
    const { row, resident } = await this.prescription(actor, input.prescriptionId);
    return this.access.once(actor, key, 'dispense', input, async (tx) => {
      await this.access.lock(tx, `prescribing.${row.residentId}`);
      const current = await tx.prescription.findUniqueOrThrow({ where: { id: row.id } });
      if (current.status !== 'ACTIVE') {
        throw rule('PRESCRIPTION_INACTIVE', 'This prescription is not active.');
      }
      if (current.openQuery) {
        throw rule('QUERY_OPEN', 'The open query must be answered first.');
      }
      if (!current.verifiedAt) {
        throw rule('NOT_VERIFIED', 'Verify the prescription before dispensing.');
      }
      const today = nowIn(resident.timezone).date;
      if (current.endsOn && fromDate(current.endsOn) < today) {
        throw rule('COURSE_ENDED', 'The prescribed course has ended.');
      }
      // An allergy recorded since prescribing, with no reason given, stops supply.
      const allergies = await tx.allergy.findMany({
        where: { residentId: row.residentId, status: 'ACTIVE' },
      });
      const conflicts = allergyMatches(
        row.medication,
        allergies.map((allergy) => allergy.substance),
      );
      if (conflicts.length && !current.allergyOverride) {
        throw rule(
          'ALLERGY_CONFLICT',
          `Recorded allergy: ${conflicts.join(', ')}. Raise a query with the prescriber.`,
        );
      }
      const batch = await tx.medicationBatch.findFirst({
        where: {
          id: input.batchId,
          facilityId: resident.facilityId,
          medicationId: current.medicationId,
        },
      });
      if (!batch) {
        throw invalid('batchId', 'Choose a batch of this medicine at the resident’s facility.');
      }
      if (fromDate(batch.expiresOn) < today) {
        throw rule('BATCH_EXPIRED', 'This batch has expired and cannot be dispensed.');
      }
      if (input.requestId) {
        const closed = await tx.dispenseRequest.updateMany({
          where: { id: input.requestId, prescriptionId: row.id, status: 'OPEN' },
          data: { status: 'FULFILLED', closedAt: new Date(), closedById: actor.userId },
        });
        if (!closed.count) throw rule('REQUEST_CLOSED', 'That request is no longer open.');
      }
      const dispensing = await tx.dispensing.create({
        data: {
          prescriptionId: row.id,
          batchId: batch.id,
          requestId: input.requestId ?? null,
          quantity: input.quantity,
          note: input.note ?? null,
          dispensedById: actor.userId,
        },
      });
      await this.access.move(tx, actor, batch.id, -input.quantity, 'DISPENSED', {
        dispensingId: dispensing.id,
      });
      await this.access.record(
        actor,
        'medication.dispensed',
        'dispensing',
        dispensing.id,
        resident,
        meta,
        tx,
      );
      return { id: dispensing.id };
    });
  }

  /** Medicine coming back from a resident's supply, either restocked or destroyed. */
  async giveBack(
    actor: Principal,
    id: string,
    input: ReturnMedicationInput,
    key: string,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.dispensing.findFirst({
      where: { id, prescription: this.prescriptions(actor) },
      include: dispensingInclude,
    });
    if (!row) throw new NotFoundException('Dispensing record not found.');
    const { resident } = await this.prescription(actor, row.prescriptionId);
    return this.access.once(actor, key, `return.${id}`, input, async (tx) => {
      const { residentId, medicationId } = row.prescription;
      await this.access.lock(tx, `supply.${residentId}.${medicationId}`);
      const earlier = await tx.medicationReturn.findMany({ where: { dispensingId: id } });
      const returned = earlier.reduce((sum, item) => sum + Number(item.quantity), 0);
      const supply = await this.access.supply(tx, [residentId]);
      const most = Math.min(
        round(Number(row.quantity) - returned),
        supply(residentId, medicationId),
      );
      if (input.quantity > most) {
        throw rule('RETURN_TOO_LARGE', `At most ${Math.max(most, 0)} can be returned.`);
      }
      if (input.restock && fromDate(row.batch.expiresOn) < nowIn(resident.timezone).date) {
        throw rule('BATCH_EXPIRED', 'Expired medicine cannot go back into stock.');
      }
      await tx.medicationReturn.create({
        data: {
          dispensingId: id,
          quantity: input.quantity,
          restocked: input.restock,
          reason: input.reason,
          userId: actor.userId,
        },
      });
      const extra = { reason: input.reason, dispensingId: id };
      await this.access.move(tx, actor, row.batchId, input.quantity, 'RETURNED', extra);
      // Destroyed returns pass through the ledger so every unit is accounted for.
      if (!input.restock) {
        await this.access.move(tx, actor, row.batchId, -input.quantity, 'DISPOSED', extra);
      }
      await this.access.record(actor, 'medication.returned', 'dispensing', id, resident, meta, tx);
      return { id };
    });
  }

  private async prescription(actor: Principal, id: string) {
    const row = await this.prisma.prescription.findFirst({
      where: { AND: [{ id }, this.prescriptions(actor)] },
      include: prescriptionInclude,
    });
    if (!row) throw new NotFoundException('Prescription not found.');
    const resident = await this.care.resident(actor, row.residentId);
    return { row, resident };
  }
}
