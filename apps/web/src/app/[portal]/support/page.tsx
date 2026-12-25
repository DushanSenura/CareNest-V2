'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { SupportTickets } from '@/features/support/tickets';

export default function Page() {
  return (
    <RequireAccess anyOf={['support.use', 'support.manage']}>
      <SupportTickets />
    </RequireAccess>
  );
}
