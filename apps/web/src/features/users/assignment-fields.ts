'use client';

import { isRole, MANAGEABLE_ROLES, ROLE_DETAILS } from '@carenest/permissions';
import type { BranchSummary, FacilitySummary, OrganizationSummary } from '@carenest/types';
import type { FieldValues } from 'react-hook-form';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { useOptions } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { usePlaces } from '@/features/residents/shared';

/** Role and place selectors limited to what the signed-in user may grant. */
export function useAssignmentFields() {
  const { user } = useUser();
  const { role, organization, facility, branch } = user.assignment;
  // Family accounts are created from family access, together with a resident link.
  const roles = isRole(role) ? MANAGEABLE_ROLES[role].filter((value) => value !== 'GUEST') : [];
  const platform = !organization;
  const organizations = useOptions<OrganizationSummary>('organizations', platform);
  // Platform administrators only create administrator accounts.
  const facilityList = useOptions<FacilitySummary>('facilities', platform && roles.length > 0);
  const branchList = useOptions<BranchSummary>('branches', platform && roles.length > 0);
  // Inside an organization, every role that creates accounts may read its own places; not every
  // such role may open the facility records.
  const places = usePlaces(!platform && roles.length > 0);
  const facilities = platform
    ? (facilityList.data ?? [])
    : (places.data ?? []).map(({ id, name }) => ({
        id,
        name,
        organizationId: organization.id,
      }));
  const branches = platform
    ? (branchList.data ?? [])
    : (places.data ?? []).flatMap((facility) =>
        facility.branches.map((item) => ({ ...item, facilityId: facility.id })),
      );

  const isPlatformRole = (values: FieldValues) => values.role === 'SUPER_ADMIN';
  const organizationOf = (values: FieldValues) =>
    (values.organizationId as string | null) ?? organization?.id;

  const fields: FieldConfig[] = [
    {
      name: 'role',
      label: 'Role',
      type: 'select',
      placeholder: 'Choose a role',
      options: roles.map((value) => ({ value, label: ROLE_DETAILS[value].label })),
    },
    {
      name: 'organizationId',
      label: 'Organization',
      type: 'select',
      placeholder: 'Choose an organization',
      options: (organizations.data ?? []).map((o) => ({ value: o.id, label: o.name })),
      hidden: (values) => !platform || isPlatformRole(values),
      resets: ['facilityId', 'branchId'],
    },
    {
      name: 'facilityId',
      label: 'Facility',
      type: 'select',
      placeholder: 'Whole organization',
      hint: 'Management and shared-service roles may cover a whole organization.',
      options: (values) =>
        facilities
          .filter((f) => f.organizationId === organizationOf(values))
          .map((f) => ({ value: f.id, label: f.name })),
      hidden: isPlatformRole,
      resets: ['branchId'],
    },
    {
      name: 'branchId',
      label: 'Branch',
      type: 'select',
      placeholder: 'All branches',
      hint: 'Branch Manager and Receptionist need a branch.',
      options: (values) =>
        branches
          .filter((b) => b.facilityId === values.facilityId)
          .map((b) => ({ value: b.id, label: b.name })),
      hidden: (values) => isPlatformRole(values) || !values.facilityId,
    },
  ];

  const defaults = {
    role: null,
    organizationId: organization?.id ?? null,
    facilityId: facility?.id ?? null,
    branchId: branch?.id ?? null,
  };
  return { fields, defaults, canCreate: roles.length > 0, facilities };
}
