'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Calls } from '@/features/engagement/reception';

export default function Page() {
  return (
    <RequireAccess anyOf={['visitors.manage']}>
      <Calls />
    </RequireAccess>
  );
}
