'use client';

import { Skeleton } from '@carenest/ui';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { type ReactNode, Suspense, useEffect, useRef } from 'react';
import { useUser } from '@/features/auth/session';
import { roleOfPortal } from '@/features/navigation/config';

/**
 * One set of pages serves every role under its own prefix. Visiting another role's prefix moves
 * to the same page under the role in use. Data access is decided by the API, never by this path.
 */
export function PortalGate({ children }: { children: ReactNode }) {
  const { portal } = useParams<{ portal: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const { href } = useUser();
  const requested = roleOfPortal(portal);
  const own = href();
  const elsewhere = !!requested && own !== `/${portal}`;

  // The role changed while this page was open, rather than someone following another role's link.
  const previous = useRef(own);
  const switched = useRef(false);

  useEffect(() => {
    if (previous.current !== own) {
      previous.current = own;
      switched.current = true;
    }
    if (!elsewhere) {
      switched.current = false;
      return;
    }
    // A new role starts at its own dashboard.
    router.replace(switched.current ? own : `${own}${pathname.slice(portal.length + 1)}`);
  }, [elsewhere, own, pathname, portal, router]);

  if (elsewhere) return <Skeleton className="h-64" />;
  return <Suspense fallback={<Skeleton className="h-64" />}>{children}</Suspense>;
}
