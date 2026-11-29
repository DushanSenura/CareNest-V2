/** Whose money a finance role may see, and how finance actions are locked and audited. */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess } from '../care/common.js';
import { placeFilter } from '../residents/access.js';
import { lock, organizationOf, ownFacilities } from '../residents/facility.js';

@Injectable()
export class FinanceAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly care: CareAccess,
  ) {}

  /** Residents billed within the caller's place, including those whose residency has ended. */
  residents(actor: Principal): Prisma.ResidentWhereInput {
    return placeFilter(actor);
  }

  /** The organization and facility of records; branch roles are limited to their residents. */
  billing(actor: Principal) {
    const { facilityId, branchId } = actor.scope;
    return {
      organizationId: organizationOf(actor),
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { resident: { branchId } } : {}),
    };
  }

  place(actor: Principal) {
    const { facilityId } = actor.scope;
    return { organizationId: organizationOf(actor), ...(facilityId ? { facilityId } : {}) };
  }

  /** Payables, expenses and the ledger are for people who run the books. */
  seesBooks(actor: Principal) {
    return actor.permissions.has('expenses.manage') || actor.permissions.has('billing.manage');
  }

  /** The date at the first facility in reach, for figures that span several. */
  async today(actor: Principal): Promise<string> {
    const places = await ownFacilities(this.prisma, actor);
    return places[0]?.today ?? new Date().toISOString().slice(0, 10);
  }

  async resident(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const row = await tx.resident.findFirst({
      where: { AND: [{ id }, this.residents(actor)] },
      include: { facility: { select: { timezone: true } } },
    });
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  /** Serializes every change to what one resident owes or has paid. */
  lockAccount(tx: Prisma.TransactionClient, residentId: string) {
    return lock(tx, `billing.${residentId}`);
  }

  record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    facilityId: string | null,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    // Identifiers and states only: amounts and payer details stay in the financial records.
    return this.care.record(
      actor,
      action,
      resourceType,
      id,
      { organizationId: organizationOf(actor), facilityId: facilityId as string },
      meta,
      tx,
      metadata,
      'FINANCE',
    );
  }
}
