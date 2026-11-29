'use client';

import type { ScheduleOptions } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';

/** Facilities, colleagues, residents and shift patterns for scheduling and HR forms. */
export function useScheduleOptions(enabled = true) {
  return useQuery({
    queryKey: ['schedule', 'options'],
    enabled,
    queryFn: ({ signal }) => getData<ScheduleOptions>('/schedule/options', signal),
  });
}

export function useOwnFacility() {
  const { user } = useUser();
  return user.context.facility?.id ?? user.assignment.facility?.id ?? null;
}

/** Reports the problems a shared API schema finds, under the matching form fields. */
export function mirror<T>(
  schema: z.ZodType,
  value: T,
  context: { addIssue: (issue: { code: 'custom'; path: string[]; message: string }) => void },
) {
  for (const issue of schema.safeParse(value).error?.issues ?? []) {
    context.addIssue({
      code: 'custom',
      path: issue.path.slice(0, 1).map(String),
      message: issue.message,
    });
  }
}

export const addDaysTo = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

/** The Monday of the week holding a day. */
export const weekStart = (day: string) =>
  addDaysTo(day, 1 - (new Date(`${day}T00:00:00Z`).getUTCDay() || 7));

export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const longDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
