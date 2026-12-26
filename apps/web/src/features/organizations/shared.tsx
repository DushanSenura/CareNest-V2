'use client';

import type { OperationalStatus } from '@carenest/types';
import { Badge } from '@carenest/ui';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { send } from '@/lib/api';
import { humanise } from '@/lib/format';

export const contactFields: FieldConfig[] = [
  { name: 'addressLine', label: 'Address' },
  { name: 'contactEmail', label: 'Contact email', type: 'email' },
  { name: 'contactPhone', label: 'Contact phone', type: 'tel' },
];

export const statusField: FieldConfig = {
  name: 'status',
  label: 'Status',
  type: 'select',
  hint: 'Inactive and suspended units block sign-in for the accounts assigned to them.',
  options: [
    { value: 'ACTIVE', label: 'Active' },
    { value: 'INACTIVE', label: 'Inactive' },
    { value: 'SUSPENDED', label: 'Suspended' },
  ],
};

export function contactDefaults(unit?: {
  addressLine: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}) {
  return {
    addressLine: unit?.addressLine ?? '',
    contactEmail: unit?.contactEmail ?? '',
    contactPhone: unit?.contactPhone ?? '',
  };
}

export function StatusBadge({ status }: { status: OperationalStatus | 'ACTIVE' | 'SUSPENDED' }) {
  const tone = status === 'ACTIVE' ? 'success' : status === 'SUSPENDED' ? 'danger' : 'warning';
  return <Badge tone={tone}>{humanise(status)}</Badge>;
}

/** Saves a record, refreshes every list that may show it, and confirms to the user. */
export function useSave() {
  const queryClient = useQueryClient();
  return async (
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body: unknown,
    /** The confirmation, or how to word it from what the server answered. */
    message: string | ((result: unknown) => string),
    headers?: Record<string, string>,
  ) => {
    const result = await send(method, path, body, headers);
    toast.success(typeof message === 'function' ? message(result) : message);
    await Promise.all(
      [
        'organizations',
        'facilities',
        'branches',
        'users',
        'role-approvals',
        'support-tickets',
        'search',
        'platform',
        'subscriptions/plans',
        'subscriptions/organizations',
        'operations',
        'accommodation',
        'accommodation/reservations',
        'care',
        'care/plans',
        'care/tasks',
        'care/handovers',
        'operations/departments',
        'operations/services',
        'residents',
        'admissions/applications',
        'admissions/enquiries',
      ].map(async (key) => {
        // A first load still in flight began before this change and would show old data.
        await queryClient.cancelQueries({ queryKey: [key] });
        await queryClient.invalidateQueries({ queryKey: [key] });
      }),
    );
    // Clinical and safety lists are keyed by their paths, so they are matched by prefix.
    const predicate = ({ queryKey }: { queryKey: readonly unknown[] }) =>
      [
        'clinical',
        'rehab',
        'incidents',
        'emergencies',
        'medication',
        'hr',
        'me',
        'payroll',
        'schedule',
        'appointments',
        'calendar',
        'reminders',
        'nutrition',
        'meals',
        'kitchen',
        'alerts',
        'activities',
        'visits',
        'visitors',
        'reception',
        'transport',
        'inventory',
        'procurement',
        'assets',
        'maintenance',
        'finance',
        'subscriptions',
        'family',
        'family-access',
        'family-requests',
        'conversations',
        'announcements',
        'notifications',
        'reports',
        'security',
        'access-reviews',
        'consultations',
        'devices',
        'ai',
        'test-roles',
        'daily-reports',
        'report-access-grants',
        'registration',
      ].includes(String(queryKey[0]).split('/')[0]!);
    await queryClient.cancelQueries({ predicate });
    await queryClient.invalidateQueries({ predicate });
    return result;
  };
}

/** Words the confirmation of a role change that may have to wait for a second person. */
export const roleMessage = (done: string) => (result: unknown) =>
  (result as { pendingApproval?: unknown } | null)?.pendingApproval
    ? 'Sent for approval. Another administrator must approve it.'
    : done;
