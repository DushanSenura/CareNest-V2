'use client';

import { cn, SelectField } from '@carenest/ui';
import { REGISTRATION_STEPS, type RegistrationStepKey } from '@carenest/validation';
import {
  Accessibility,
  Apple,
  BedDouble,
  Brain,
  Check,
  CircleAlert,
  ClipboardCheck,
  FileHeart,
  FileText,
  HeartHandshake,
  LogIn,
  type LucideIcon,
  Pill,
  UserRound,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { humanise } from '@/lib/format';

export type View = RegistrationStepKey | 'review';

export type StepStatus = 'open' | 'done' | 'missing' | 'error';

const ICONS: Record<View, LucideIcon> = {
  personal: UserRound,
  family: UsersRound,
  admission: LogIn,
  medical: FileHeart,
  medication: Pill,
  physical: Accessibility,
  mental: Brain,
  nutrition: Apple,
  accommodation: BedDouble,
  care: HeartHandshake,
  financial: Wallet,
  consent: FileText,
  review: ClipboardCheck,
};
export const titleOf = (key: View) =>
  REGISTRATION_STEPS.find((item) => item.key === key)?.title ?? 'Review & Registration';

interface Props {
  views: View[];
  view: View;
  statusOf: (key: View) => StepStatus;
  onSelect: (key: View) => void;
}

/** Progress, and on narrow screens the way to any step. */
export function StepPicker({ views, view, statusOf, done, onSelect }: Props & { done: number }) {
  const index = views.indexOf(view);
  return (
    <>
      <div className="grid gap-1 print:hidden">
        <p className="text-sm font-medium">
          Step {index + 1} of {views.length}: {titleOf(view)}
        </p>
        <progress
          aria-label="Sections completed"
          className="h-2 w-full accent-primary"
          max={views.length}
          value={done}
        />
      </div>
      <SelectField
        label="Go to step"
        className="lg:hidden print:hidden"
        value={view}
        onChange={(event) => onSelect(event.target.value as View)}
      >
        {views.map((key, at) => (
          <option key={key} value={key}>
            {at + 1}. {titleOf(key)}
            {statusOf(key) === 'done' ? ' ✓' : statusOf(key) === 'open' ? '' : ' (incomplete)'}
          </option>
        ))}
      </SelectField>
    </>
  );
}

/** The steps down the side of wide screens. */
export function StepList({ views, view, statusOf, onSelect }: Props) {
  return (
    <nav aria-label="Registration steps" className="sticky top-20 hidden lg:block print:hidden">
      <ol className="grid gap-1">
        {views.map((key, at) => {
          const status = statusOf(key);
          const Icon =
            status === 'done'
              ? Check
              : status === 'error' || status === 'missing'
                ? CircleAlert
                : ICONS[key];
          return (
            <li key={key}>
              <button
                type="button"
                aria-current={key === view ? 'step' : undefined}
                onClick={() => onSelect(key)}
                className={cn(
                  'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm transition-colors hover:bg-primary/5',
                  key === view && 'bg-primary/10 font-semibold',
                )}
              >
                <Icon
                  aria-hidden
                  className={cn(
                    'size-4 shrink-0',
                    status === 'done' && 'text-success',
                    (status === 'error' || status === 'missing') && 'text-danger',
                  )}
                />
                <span>
                  {at + 1}. {titleOf(key)}
                  {status !== 'open' && (
                    <span className="sr-only">
                      {' '}
                      ({status === 'done' ? 'completed' : humanise(status.toUpperCase())})
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
