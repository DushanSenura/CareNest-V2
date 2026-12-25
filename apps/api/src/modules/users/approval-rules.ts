/**
 * Who must agree to a privileged role, and who may. A grant waits for a second person whenever
 * there is one who could decide it. Where there is nobody else, such as an organization with a
 * single administrator, it applies at once and is recorded as such, so that no one is locked out.
 */
import {
  canManageRole,
  PRIVILEGED_ROLES,
  type Role,
  ROLE_DETAILS,
  ROLES,
} from '@carenest/permissions';
import type { RoleApprovalSummary } from '@carenest/types';
import type { Principal, TenantScope } from '../../common/security/principal.js';
import type { Prisma, RoleApproval } from '../../generated/prisma/client.js';
import { namesOf } from '../residents/records.js';

export const isPrivileged = (role: string) =>
  (PRIVILEGED_ROLES as readonly string[]).includes(role);

/** Whether a place lies inside a scope. */
export function within(scope: TenantScope, place: TenantScope): boolean {
  return (['organizationId', 'facilityId', 'branchId'] as const).every(
    (key) => !scope[key] || scope[key] === place[key],
  );
}

/** Whether someone matching `who` holds an open assignment that may grant this role there. */
export async function hasAuthority(
  db: Prisma.TransactionClient,
  who: Prisma.UserWhereInput,
  roleKey: Role,
  place: TenantScope,
): Promise<boolean> {
  const open = { status: 'ACTIVE' as const };
  const found = await db.user.findFirst({
    where: {
      AND: [
        who,
        { status: 'ACTIVE' },
        {
          assignments: {
            some: {
              testing: false,
              roleKey: { in: ROLES.filter((role) => canManageRole(role, roleKey)) },
              AND: [
                { OR: [{ organizationId: null }, { organizationId: place.organizationId }] },
                { OR: [{ facilityId: null }, { facilityId: place.facilityId }] },
                { OR: [{ branchId: null }, { branchId: place.branchId }] },
                { OR: [{ organizationId: null }, { organization: open }] },
                { OR: [{ facilityId: null }, { facility: open }] },
                { OR: [{ branchId: null }, { branch: open }] },
              ],
            },
          },
        },
      ],
    },
    select: { id: true },
  });
  return !!found;
}

/** A privileged grant, with someone other than its requester and its recipient able to decide. */
export async function needsSecondPerson(
  db: Prisma.TransactionClient,
  roleKey: Role,
  place: TenantScope,
  involved: string[],
): Promise<boolean> {
  return isPrivileged(roleKey) && hasAuthority(db, { id: { notIn: involved } }, roleKey, place);
}

export function mayDecide(actor: Principal, row: RoleApproval): boolean {
  return (
    row.status === 'PENDING' &&
    row.requestedById !== actor.userId &&
    row.userId !== actor.userId &&
    canManageRole(actor.role, row.roleKey as Role) &&
    within(actor.scope, row)
  );
}

export async function summariseApprovals(
  db: Prisma.TransactionClient,
  actor: Principal,
  rows: RoleApproval[],
): Promise<RoleApprovalSummary[]> {
  const ids = (pick: (row: RoleApproval) => string | null) =>
    rows.map(pick).filter((id): id is string => !!id);
  const select = { id: true, name: true } as const;
  const [organizations, facilities, branches, names] = await Promise.all([
    db.organization.findMany({
      where: { id: { in: ids((r) => r.organizationId) } },
      select,
    }),
    db.facility.findMany({ where: { id: { in: ids((r) => r.facilityId) } }, select }),
    db.branch.findMany({ where: { id: { in: ids((r) => r.branchId) } }, select }),
    namesOf(db, [...ids((r) => r.requestedById), ...ids((r) => r.decidedById)]),
  ]);
  const places = new Map(
    [...organizations, ...facilities, ...branches].map((unit) => [unit.id, unit.name]),
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    role: row.roleKey,
    roleLabel: ROLE_DETAILS[row.roleKey as Role].label,
    name: `${row.firstName} ${row.lastName}`,
    email: row.email,
    place:
      [row.organizationId, row.facilityId, row.branchId]
        .flatMap((id) => (id ? (places.get(id) ?? []) : []))
        .join(' · ') || 'Platform',
    requestedBy: names(row.requestedById),
    requestedAt: row.requestedAt.toISOString(),
    decidedBy: row.decidedById ? names(row.decidedById) : null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    note: row.decisionNote,
    mine: row.requestedById === actor.userId,
    canDecide: mayDecide(actor, row),
  }));
}
