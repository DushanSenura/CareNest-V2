'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { SessionsList } from '@/features/rehab/sessions';

export default function Page() {
  return (
    <RequireAccess anyOf={['rehabilitation.read']}>
      <SessionsList />
    </RequireAccess>
  );
}
