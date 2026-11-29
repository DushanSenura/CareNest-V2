'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { FamilyRequests } from '@/features/family/requests';

export default function Page() {
  return (
    <RequireAccess anyOf={['family_requests.handle']}>
      <FamilyRequests />
    </RequireAccess>
  );
}
