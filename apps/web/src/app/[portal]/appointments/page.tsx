'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AppointmentsList } from '@/features/schedule/appointments';

export default function AppointmentsPage() {
  return (
    <RequireAccess anyOf={['schedule.read', 'schedule.manage', 'appointments.manage']}>
      <AppointmentsList />
    </RequireAccess>
  );
}
