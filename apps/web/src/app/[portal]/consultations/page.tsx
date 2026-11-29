'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Consultations } from '@/features/remote-care/consultations';

export default function Page() {
  return (
    <RequireAccess anyOf={['telemedicine.read']}>
      <Consultations />
    </RequireAccess>
  );
}
