import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ProtectedFrame } from '@/components/layouts/protected-frame';
import { roleOfPortal } from '@/features/navigation/config';
import { PortalGate } from '@/features/navigation/portal-gate';

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ portal: string }>;
}) {
  // Checked on the server so that unknown addresses answer 404.
  if (!roleOfPortal((await params).portal)) notFound();
  return (
    <ProtectedFrame>
      <PortalGate>{children}</PortalGate>
    </ProtectedFrame>
  );
}
