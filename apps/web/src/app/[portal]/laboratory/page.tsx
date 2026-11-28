'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { LabsList } from '@/features/clinical/labs';

export default function Page() {
  return (
    <RequireAccess anyOf={['lab_requests.read']}>
      <LabsList />
    </RequireAccess>
  );
}
