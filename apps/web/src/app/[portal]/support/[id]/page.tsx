'use client';

import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { SupportTicket } from '@/features/support/ticket';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAccess anyOf={['support.use', 'support.manage']}>
      <SupportTicket id={id} />
    </RequireAccess>
  );
}
