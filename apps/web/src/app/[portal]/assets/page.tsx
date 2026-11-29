'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AssetsPage } from '@/features/maintenance/maintenance';

export default function Page() {
  return (
    <RequireAccess anyOf={['assets.read', 'assets.manage']}>
      <AssetsPage />
    </RequireAccess>
  );
}
