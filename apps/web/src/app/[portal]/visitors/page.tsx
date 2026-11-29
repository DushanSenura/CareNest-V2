'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Visitors } from '@/features/engagement/visitors';

export default function Page() {
  return (
    <RequireAccess anyOf={['visitors.read', 'visitors.manage']}>
      <Visitors />
    </RequireAccess>
  );
}
