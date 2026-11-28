'use client';

import type { Permission } from '@carenest/permissions';
import { EmptyState } from '@carenest/ui';
import { ShieldX } from 'lucide-react';
import type { ReactNode } from 'react';
import { useUser } from './session';

/** Explains a refusal instead of showing a page whose requests would all fail. */
export function RequireAccess({ anyOf, children }: { anyOf: Permission[]; children: ReactNode }) {
  const { can } = useUser();
  if (anyOf.some(can)) return children;
  return (
    <EmptyState
      icon={ShieldX}
      title="You do not have access to this page"
      description="Ask your administrator if you think you should."
    />
  );
}
