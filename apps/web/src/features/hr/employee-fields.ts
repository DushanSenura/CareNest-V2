import type { EmployeeDetail, HrOptions } from '@carenest/types';
import { EMPLOYMENT_CATEGORIES } from '@carenest/validation';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { choices } from '@/features/residents/shared';

export function employeeFields(facilities: HrOptions['facilities']): FieldConfig[] {
  const at = (values: Record<string, unknown>) =>
    facilities.find((facility) => facility.id === values.facilityId);
  const options = (items: { id: string; name: string }[] = []) =>
    items.map((item) => ({ value: item.id, label: item.name }));
  return [
    {
      name: 'facilityId',
      label: 'Facility',
      type: 'select',
      placeholder: 'Choose a facility',
      options: options(facilities),
      resets: ['branchId', 'departmentId'],
    },
    {
      name: 'branchId',
      label: 'Branch',
      type: 'select',
      placeholder: 'No particular branch',
      options: (values) => options(at(values)?.branches),
    },
    {
      name: 'departmentId',
      label: 'Department',
      type: 'select',
      placeholder: 'No department',
      options: (values) => options(at(values)?.departments),
    },
    { name: 'jobTitle', label: 'Job title' },
    {
      name: 'category',
      label: 'Employment category',
      type: 'select',
      options: choices(EMPLOYMENT_CATEGORIES),
    },
    { name: 'startedOn', label: 'Start date', type: 'date' },
    { name: 'probationEndsOn', label: 'Probation ends, if any', type: 'date' },
    { name: 'nationalId', label: 'National identity number' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'address', label: 'Home address', type: 'textarea' },
    { name: 'emergencyContactName', label: 'Emergency contact' },
    { name: 'emergencyContactPhone', label: 'Emergency contact phone', type: 'tel' },
  ];
}

export const employeeDefaults = (employee?: EmployeeDetail) => ({
  facilityId: employee?.facility.id ?? null,
  branchId: employee?.branch?.id ?? null,
  departmentId: employee?.department?.id ?? null,
  jobTitle: employee?.jobTitle ?? '',
  category: employee?.category ?? 'FULL_TIME',
  startedOn: employee?.startedOn ?? '',
  probationEndsOn: employee?.private?.probationEndsOn ?? '',
  nationalId: employee?.private?.nationalId ?? '',
  phone: employee?.private?.phone ?? '',
  address: employee?.private?.address ?? '',
  emergencyContactName: employee?.private?.emergencyContactName ?? '',
  emergencyContactPhone: employee?.private?.emergencyContactPhone ?? '',
});
