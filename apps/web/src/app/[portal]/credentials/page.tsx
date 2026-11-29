'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { CredentialsList } from '@/features/hr/credentials';

export default function CredentialsPage() {
  return (
    <RequireAccess anyOf={['training.manage', 'certifications.manage']}>
      <CredentialsList />
    </RequireAccess>
  );
}
