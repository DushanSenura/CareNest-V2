'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { EscalationsList } from '@/features/clinical/escalations';

export default function Page() {
  return (
    <RequireAccess anyOf={['clinical_escalations.create', 'clinical_escalations.respond']}>
      <EscalationsList />
    </RequireAccess>
  );
}
