'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Announcements } from '@/features/communication/announcements';

export default function Page() {
  return (
    <RequireAccess anyOf={['announcements.read', 'announcements.manage']}>
      <Announcements />
    </RequireAccess>
  );
}
