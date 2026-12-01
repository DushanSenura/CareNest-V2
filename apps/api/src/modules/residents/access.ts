/**
 * Record- and field-level rules for residents and admissions. A record outside the caller's reach
 * behaves exactly like one that does not exist.
 */
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DocumentCategory } from '@carenest/types';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ResidentStatus } from '../../generated/prisma/enums.js';

/** Statuses that hold a place at a facility. */
export const OCCUPYING = ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] as const;
/** Statuses after the residency has ended. */
export const ENDED = ['TRANSFERRED', 'DISCHARGED', 'DECEASED', 'ARCHIVED'] as const;

export const isOccupying = (status: ResidentStatus) =>
  (OCCUPYING as readonly string[]).includes(status);

const NOTHING = { id: { in: [] as string[] } };

/** Organization, facility and branch of the role in use. Platform roles reach no resident. */
export function placeFilter(principal: Principal) {
  const { organizationId, facilityId, branchId } = principal.scope;
  if (!organizationId) return NOTHING;
  return {
    organizationId,
    ...(facilityId ? { facilityId } : {}),
    ...(branchId ? { branchId } : {}),
  };
}

export const seesProfiles = (principal: Principal) => principal.permissions.has('residents.read');

export function residentScope(principal: Principal): Prisma.ResidentWhereInput {
  const rules: Prisma.ResidentWhereInput[] = [placeFilter(principal)];
  // A caregiver reaches only the people currently assigned to them.
  if (principal.role === 'CAREGIVER') {
    rules.push({ assignments: { some: { userId: principal.userId, endedAt: null } } });
  }
  // The directory covers current residents only.
  if (!seesProfiles(principal)) rules.push({ status: { in: [...OCCUPYING] } });
  return { AND: rules };
}

/**
 * The current residents of a caregiver’s facility or branch, for the list only. It shows who
 * lives there; every record stays limited to `residentScope`.
 */
export const outlineScope = (principal: Principal): Prisma.ResidentWhereInput => ({
  AND: [placeFilter(principal), { status: { in: [...OCCUPYING] } }],
});

/** Care needs and assessments are not for reception. */
export const seesCareNeeds = (principal: Principal) =>
  principal.permissions.has('residents.read') || principal.permissions.has('assessments.read');

export function documentCategories(principal: Principal): DocumentCategory[] {
  const { permissions } = principal;
  const categories: DocumentCategory[] = ['ADMISSION', 'CONSENT', 'PHOTOGRAPH', 'OTHER'];
  if (permissions.has('medical_history.read')) categories.push('MEDICAL_REPORT');
  if (
    permissions.has('residents.update') ||
    permissions.has('admissions.approve') ||
    permissions.has('billing.read')
  ) {
    categories.push('IDENTIFICATION', 'FINANCIAL');
  }
  return categories;
}

/**
 * Whoever registers residents also gathers their identification and medical reports, for as long as
 * the application is undecided.
 */
export function applicationCategories(principal: Principal, status: string): DocumentCategory[] {
  const categories = documentCategories(principal);
  const open = ['DRAFT', 'SUBMITTED', 'ASSESSED', 'APPROVED'].includes(status);
  if (!open || !principal.permissions.has('residents.register')) return categories;
  return [...new Set<DocumentCategory>([...categories, 'IDENTIFICATION', 'MEDICAL_REPORT'])];
}

export interface Place {
  organizationId: string;
  facilityId: string;
  branchId: string | null;
  facilityName: string;
}

/**
 * Resolves a facility and branch chosen by the client against the caller's scope. The
 * organization always comes from the stored facility.
 */
export async function resolvePlace(
  db: Prisma.TransactionClient,
  principal: Principal,
  facilityId: string,
  branchId: string | null | undefined,
): Promise<Place> {
  const { organizationId, facilityId: ownFacility, branchId: ownBranch } = principal.scope;
  const facility =
    organizationId && (!ownFacility || ownFacility === facilityId)
      ? await db.facility.findFirst({ where: { id: facilityId, organizationId } })
      : null;
  if (!facility) throw new NotFoundException('Facility not found.');
  if (ownBranch && branchId !== ownBranch) {
    throw new ForbiddenException({ code: 'OUT_OF_SCOPE', message: 'Choose your own branch.' });
  }
  if (branchId) {
    const branch = await db.branch.findFirst({
      where: { id: branchId, facilityId, status: 'ACTIVE' },
    });
    if (!branch) throw new NotFoundException('Branch not found.');
  }
  if (facility.status !== 'ACTIVE') {
    throw new ForbiddenException({
      code: 'FACILITY_INACTIVE',
      message: 'That facility is not active.',
    });
  }
  return {
    organizationId: facility.organizationId,
    facilityId,
    branchId: branchId ?? null,
    facilityName: facility.name,
  };
}
