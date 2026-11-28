'use client';

import type {
  CareActivityDetail,
  CarePlanStatus,
  CarePriority,
  CareResident,
  SlotState,
} from '@carenest/types';
import { Badge } from '@carenest/ui';
import { careActivitySchema, CARE_CATEGORIES, CARE_PRIORITIES } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleSlash,
  Clock,
  type LucideIcon,
  TriangleAlert,
} from 'lucide-react';
import { z } from 'zod';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export function useCareResidents(enabled = true) {
  return useQuery({
    queryKey: ['care', 'residents'],
    enabled,
    queryFn: ({ signal }) => getData<CareResident[]>('/care/residents', signal),
  });
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger';

const SLOTS: Record<SlotState, { label: string; tone: Tone; icon: LucideIcon }> = {
  UPCOMING: { label: 'Later', tone: 'neutral', icon: CircleDashed },
  DUE: { label: 'Due now', tone: 'warning', icon: Clock },
  OVERDUE: { label: 'Overdue', tone: 'danger', icon: TriangleAlert },
  DONE: { label: 'Done', tone: 'success', icon: CircleCheck },
  PARTLY_DONE: { label: 'Partly done', tone: 'warning', icon: CircleMinus },
  REFUSED: { label: 'Refused', tone: 'warning', icon: CircleSlash },
  NOT_DONE: { label: 'Not done', tone: 'danger', icon: CircleSlash },
};

export function SlotBadge({ state }: { state: SlotState }) {
  const { label, tone, icon: Icon } = SLOTS[state];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}

const PLAN_TONES: Record<CarePlanStatus, Tone> = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  ACTIVE: 'success',
  SUPERSEDED: 'neutral',
  COMPLETED: 'neutral',
};

export const planStatusLabel = (status: CarePlanStatus) =>
  status === 'PENDING_REVIEW' ? 'Awaiting approval' : humanise(status);

export const PlanBadge = ({ status }: { status: CarePlanStatus }) => (
  <Badge tone={PLAN_TONES[status]}>{planStatusLabel(status)}</Badge>
);

export const PriorityBadge = ({ priority }: { priority: CarePriority }) =>
  priority === 'ROUTINE' ? null : (
    <Badge tone={priority === 'CRITICAL' ? 'danger' : 'warning'}>{humanise(priority)}</Badge>
  );

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function scheduleText({ times, weekdays }: Pick<CareActivityDetail, 'times' | 'weekdays'>) {
  const days =
    weekdays.length === 7
      ? 'Every day'
      : weekdays.map((day) => WEEKDAYS[day - 1]!.slice(0, 3)).join(', ');
  return `${days} at ${times.join(', ')}`;
}

// One care activity as a form: times typed as text, weekdays ticked.

export const activityFields: FieldConfig[] = [
  { name: 'title', label: 'Activity' },
  { name: 'category', label: 'Category', type: 'select', options: choices(CARE_CATEGORIES) },
  { name: 'priority', label: 'Priority', type: 'select', options: choices(CARE_PRIORITIES) },
  {
    name: 'times',
    label: 'Times',
    hint: '24-hour times separated by commas, such as 08:00, 14:00',
  },
  {
    name: 'weekdays',
    label: 'Days',
    type: 'checks',
    options: WEEKDAYS.map((label, index) => ({ value: String(index + 1), label })),
  },
  { name: 'instructions', label: 'Instructions', type: 'textarea' },
];

export const activityDefaults = (activity?: CareActivityDetail) => ({
  title: activity?.title ?? '',
  category: activity?.category ?? 'HYGIENE',
  priority: activity?.priority ?? 'ROUTINE',
  times: activity?.times.join(', ') ?? '08:00',
  weekdays: (activity?.weekdays ?? [1, 2, 3, 4, 5, 6, 7]).map(String),
  instructions: activity?.instructions ?? '',
});

const splitTimes = (value: string) => value.split(/[\s,;]+/).filter(Boolean);

export const activityShape = {
  title: z.string().trim().min(1, 'Required').max(160),
  category: z.enum(CARE_CATEGORIES),
  priority: z.enum(CARE_PRIORITIES),
  times: z
    .string()
    .refine(
      (value) =>
        splitTimes(value).length > 0 &&
        splitTimes(value).every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)),
      'Use 24-hour times, such as 08:00, 14:00',
    ),
  weekdays: z.array(z.string()).min(1, 'Choose at least one day'),
  instructions: z.string().max(1000),
};

export function toActivityInput(values: {
  title: string;
  category: (typeof CARE_CATEGORIES)[number];
  priority: (typeof CARE_PRIORITIES)[number];
  times: string;
  weekdays: string[];
  instructions: string;
}) {
  return careActivitySchema.parse({
    ...values,
    times: splitTimes(values.times),
    weekdays: values.weekdays.map(Number),
  });
}

export const activityFormSchema = z.object(activityShape).transform(toActivityInput);
