'use client';

import type { MorningItem, MorningView } from '@carenest/types';
import { Badge, Button, cn, TextField, TextareaField, TimeField } from '@carenest/ui';
import { type DailyDraftInput, morningActivity } from '@carenest/validation';
import { motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { useUser } from '@/features/auth/session';
import { CategoryField, type FieldValue } from '@/features/daily-reports/fields';
import { formatDateTime, humanise } from '@/lib/format';
import { clockNow } from '@/lib/clock';
import { entriesFor, formOf, type MorningForms } from './use-forms';

type Tone = 'neutral' | 'success' | 'warning' | 'danger';
const TONES: Record<string, Tone> = {
  COMPLETED: 'success',
  OVERDUE: 'warning',
  MISSED: 'danger',
  REQUIRES_REVIEW: 'danger',
};

export const StateBadge = ({ state }: { state: string }) => (
  <Badge tone={TONES[state] ?? 'neutral'}>{humanise(state)}</Badge>
);

/** Content that appears with a short movement, or at once for those who ask for less. */
export function Appear({ children, className }: { children: ReactNode; className?: string }) {
  const still = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={still ? false : { y: 6 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </motion.div>
  );
}

/** The frame of anything on the morning form: its name, standing and instruction. */
export function ItemFrame({
  item,
  children,
  actions,
}: {
  item: MorningItem;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li
      aria-label={item.title}
      className="grid min-w-0 gap-2 rounded-xl border bg-surface p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-medium break-words">
            {item.title}
            {item.time && <span className="text-muted-foreground"> · {item.time}</span>}
          </h3>
          <p className="text-xs text-muted-foreground">
            {item.required ? 'Required' : 'Optional'}
            {item.planned && ` · Planned: ${item.planned}`}
          </p>
        </div>
        <StateBadge state={item.state} />
      </div>
      {item.instruction && (
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm break-words">{item.instruction}</p>
      )}
      {item.detail && (
        <p className="text-sm break-words">
          {item.detail}
          {item.by && (
            <span className="text-muted-foreground">
              {' '}
              — {item.by}
              {item.recordedAt && `, ${formatDateTime(item.recordedAt)}`}
            </span>
          )}
        </p>
      )}
      {children}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </li>
  );
}

function Fields({
  timezone,
  activity,
  form,
  errors,
  onChange,
}: {
  timezone: string;
  activity: string;
  form: DailyDraftInput;
  errors: Record<string, string>;
  onChange: (form: DailyDraftInput) => void;
}) {
  const info = morningActivity(activity)!;
  const set = (name: string, value: FieldValue) => {
    const data = { ...form.data };
    if (value === undefined || value === '') delete data[name];
    else data[name] = value;
    onChange({ ...form, data });
  };
  return (
    <>
      {info.fields.map((field) => (
        <CategoryField
          key={field.name}
          field={field}
          value={form.data[field.name] as FieldValue}
          error={errors[field.name]}
          onChange={(value) => set(field.name, value)}
        />
      ))}
      <TimeField
        label="Actual time (optional)"
        hint="Empty uses the time you save."
        error={errors.time}
        value={form.time}
        now={() => clockNow(timezone)}
        onValueChange={(time) => onChange({ ...form, time })}
      />
      <TextareaField
        label="Additional observations (optional)"
        maxLength={2000}
        value={form.note}
        onChange={(event) => onChange({ ...form, note: event.target.value })}
      />
      <TextField
        label="Ask a nurse or doctor to look (optional)"
        hint="Say why. For anything urgent, tell someone now."
        maxLength={500}
        value={form.reviewReason}
        onChange={(event) => onChange({ ...form, reviewReason: event.target.value })}
      />
    </>
  );
}

/** One activity of the morning: what the plan asks, what was recorded, and the entry form. */
export function ActivityCard({
  view,
  item,
  forms,
  startOpen,
}: {
  view: MorningView;
  item: MorningItem;
  forms: MorningForms;
  startOpen?: boolean;
}) {
  const { user } = useUser();
  const key = item.key;
  const entries = entriesFor(view, key);
  const own = entries.filter((entry) => entry.byId === user.id).at(-1);
  const repeatable = forms.repeatable(key);
  const typed = forms.forms[key];
  const [opened, setOpened] = useState(!!startOpen && !own);
  const writable = view.may.write;
  const open = writable && (opened || !!typed);
  // An own entry is changed; an activity that repeats gets another.
  const base = formOf(key, repeatable ? null : own);
  return (
    <ItemFrame
      item={item}
      actions={
        writable &&
        !open && (
          <Button variant="secondary" size="sm" onClick={() => setOpened(true)}>
            {own ? (repeatable ? 'Record another' : 'Change my entry') : 'Record'}
          </Button>
        )
      }
    >
      {repeatable && entries.length > 1 && (
        <ul className="grid gap-1 text-sm text-muted-foreground">
          {entries.map((entry) => (
            <li key={entry.id}>
              {entry.time} · {entry.by}
              {entry.note && ` · ${entry.note}`}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Appear className={cn('grid gap-3 border-t pt-3')}>
          <Fields
            timezone={view.timezone}
            activity={key}
            form={typed ?? base}
            errors={forms.errors[key] ?? {}}
            onChange={(form) => forms.change(key, form)}
          />
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (typed) forms.discard(key);
                setOpened(false);
              }}
            >
              {typed ? 'Clear what I typed' : 'Close'}
            </Button>
          </div>
        </Appear>
      )}
    </ItemFrame>
  );
}
