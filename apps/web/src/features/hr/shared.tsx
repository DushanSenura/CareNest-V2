'use client';

import type { EmployeeSummary, HrOptions } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { api, getData } from '@/lib/api';

export function useHrOptions(enabled = true) {
  return useQuery({
    queryKey: ['hr', 'options'],
    enabled,
    queryFn: ({ signal }) => getData<HrOptions>('/hr/options', signal),
  });
}

/** Employees to choose from in attendance and training forms. */
export function useEmployeeField(fixed?: string) {
  const employees = useQuery({
    queryKey: ['hr/employees', 'options'],
    enabled: !fixed,
    queryFn: async ({ signal }) =>
      (await api.request<EmployeeSummary[]>('/hr/employees?pageSize=100', { signal })).data,
  });
  const field: FieldConfig[] = fixed
    ? []
    : [
        {
          name: 'employeeId',
          label: 'Employee',
          type: 'select',
          placeholder: 'Choose an employee',
          options: (employees.data ?? []).map((e) => ({
            value: e.id,
            label: `${e.user.name} · ${e.number}`,
          })),
        },
      ];
  return {
    field,
    defaults: { employeeId: fixed ?? null },
    ready: !!fixed || employees.isSuccess,
  };
}

/** Whole and half days read naturally. */
export const dayCount = (value: number) => `${value} ${value === 1 ? 'day' : 'days'}`;

export const toLocalInput = (instant: string) => {
  const at = new Date(instant);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
