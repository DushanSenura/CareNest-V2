'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PrescriptionsList } from '@/features/medication/prescriptions';

export default function Page() {
  return (
    <RequireAccess anyOf={['medications.read']}>
      <PrescriptionsList />
    </RequireAccess>
  );
}
