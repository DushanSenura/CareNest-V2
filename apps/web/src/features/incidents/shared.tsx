'use client';

import type { EmergencyOptions } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';

/** Facilities, branches and residents an incident or alert can concern. */
export function useSafetyOptions() {
  return useQuery({
    queryKey: ['emergencies', 'options'],
    queryFn: ({ signal }) => getData<EmergencyOptions>('/emergencies/options', signal),
  });
}

export function useSafetyFields(residentId?: string) {
  const { user } = useUser();
  const options = useSafetyOptions();
  const facilities = options.data?.facilities ?? [];
  const residents = options.data?.residents ?? [];
  const fixed = residents.find((person) => person.id === residentId);
  const own = user.context.facility?.id ?? user.assignment.facility?.id;
  const ownBranch = user.context.branch?.id ?? user.assignment.branch?.id;
  const fields: FieldConfig[] = [
    {
      name: 'facilityId',
      label: 'Facility',
      type: 'select',
      placeholder: 'Choose a facility',
      options: facilities.map((facility) => ({ value: facility.id, label: facility.name })),
      resets: ['branchId', 'residentId'],
    },
    {
      name: 'residentId',
      label: 'Resident involved',
      type: 'select',
      placeholder: 'No particular resident',
      options: (values) =>
        residents
          .filter((person) => person.facilityId === values.facilityId)
          .map((person) => ({ value: person.id, label: person.name })),
    },
    {
      name: 'branchId',
      label: 'Branch',
      type: 'select',
      placeholder: ownBranch ? 'Choose your branch' : 'The resident’s, or none',
      options: (values) =>
        (facilities.find((f) => f.id === values.facilityId)?.branches ?? []).map((branch) => ({
          value: branch.id,
          label: branch.name,
        })),
    },
  ];
  return {
    fields,
    defaults: {
      facilityId: fixed?.facilityId ?? own ?? (facilities.length === 1 ? facilities[0]!.id : null),
      residentId: residentId ?? null,
      branchId: ownBranch ?? null,
    },
    ready: options.isSuccess,
  };
}
