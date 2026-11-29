'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AiDrafts } from '@/features/remote-care/ai-drafts';

export default function Page() {
  return (
    <RequireAccess anyOf={['ai.use']}>
      <AiDrafts />
    </RequireAccess>
  );
}
