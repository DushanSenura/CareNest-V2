'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Visits } from '@/features/engagement/visitors';

export default function Page() {
  return (
    <RequireAccess anyOf={['visitors.read', 'visitors.manage']}>
      <Visits />
    </RequireAccess>
  );
}
