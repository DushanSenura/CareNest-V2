'use client';

import type { FacilitySummary, PlatformHealth, PlatformOverview } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { getData } from '@/lib/api';

/** Server data for the platform pages. Components receive it; they do not fetch their own. */
export function usePlatformOverview() {
  return useQuery({
    queryKey: ['platform', 'overview'],
    queryFn: ({ signal }) => getData<PlatformOverview>('/platform/overview', signal),
  });
}

export function usePlatformHealth() {
  return useQuery({
    queryKey: ['platform', 'health'],
    queryFn: ({ signal }) => getData<PlatformHealth>('/platform/health', signal),
    refetchInterval: 30_000,
  });
}

export const FACILITY_PREVIEW = 4;

export function useFacilityPreview() {
  return useQuery({
    queryKey: ['facilities', 'preview'],
    queryFn: ({ signal }) =>
      getData<FacilitySummary[]>(`/facilities?pageSize=${FACILITY_PREVIEW}`, signal),
  });
}
