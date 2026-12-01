'use client';

import type { DailyBoard } from '@carenest/types';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { errorMessage, getData } from '@/lib/api';

/**
 * Starts today's report for a resident, or finds the one already started. It then opens the
 * report's page, unless the caller shows it itself.
 */
export function useStartReport(residentId: string, onStarted?: () => void) {
  const { href } = useUser();
  const save = useSave();
  const router = useRouter();
  return useMutation({
    mutationFn: () =>
      save('POST', '/daily-reports', { residentId }, 'Report ready.') as Promise<{ id: string }>,
    onSuccess: ({ id }) =>
      onStarted ? onStarted() : router.push(`${href('daily-reports')}/${id}`),
    onError: (error) => toast.error(errorMessage(error)),
  });
}

/** Where the reports of one day stand, for pages that list residents. */
export function useDayReports(date: string | undefined, search = '') {
  const { can } = useUser();
  return useQuery({
    queryKey: ['daily-reports', 'day', date, search],
    placeholderData: keepPreviousData,
    enabled: Boolean(date) && can('daily_reports.read'),
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<DailyBoard>(
        `/daily-reports?date=${date}&pageSize=100&search=${encodeURIComponent(search)}`,
        signal,
      ),
  });
}
