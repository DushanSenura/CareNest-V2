'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { PlatformBilling } from '@/features/platform/platform-billing';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  return (
    <div className="grid gap-4">
      <Link
        href={href('subscriptions')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All subscriptions
      </Link>
      <PlatformBilling id={id} />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess anyOf={['subscriptions.manage']}>
      <Detail />
    </RequireAccess>
  );
}
