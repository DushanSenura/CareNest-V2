'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AdministrationsList } from '@/features/medication/administration';

export default function Page() {
  return (
    <RequireAccess anyOf={['medications.read']}>
      <AdministrationsList />
    </RequireAccess>
  );
}
