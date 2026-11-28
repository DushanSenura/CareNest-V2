'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** `?new=…` opens a creation dialog (used by quick actions); `?q=…` pre-fills a list search. */
export function usePageParams() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  return {
    creating: params.get('new'),
    query: params.get('q') ?? '',
    clear: () => router.replace(pathname, { scroll: false }),
  };
}
