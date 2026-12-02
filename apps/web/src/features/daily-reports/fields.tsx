'use client';

import { CheckboxField, cn, SelectMenuField, TextField } from '@carenest/ui';
import type { DailyField } from '@carenest/validation';
import { Angry, CircleHelp, Frown, Laugh, Meh, type LucideIcon, Smile } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export type FieldValue = string | boolean | string[] | undefined;

const MOODS: Record<string, LucideIcon> = {
  HAPPY: Laugh,
  CONTENT: Smile,
  NEUTRAL: Meh,
  ANXIOUS: Frown,
  SAD: Frown,
  AGITATED: Angry,
  WITHDRAWN: Meh,
  UNABLE_TO_ASSESS: CircleHelp,
};

/** Outlines of the seven Bristol stool types, drawn on a 64 by 24 grid. */
const BRISTOL: Record<string, ReactNode> = {
  '1': [10, 22, 34, 48].map((x, i) => <circle key={x} cx={x} cy={i % 2 ? 15 : 10} r="4.5" />),
  '2': (
    <path d="M8 12c1-6 9-7 13-3 3-5 12-5 15 0 5-4 18-2 19 4s-8 8-14 5c-4 5-12 4-15 0-4 4-19 3-18-6Z" />
  ),
  '3': (
    <>
      <rect x="6" y="6" width="52" height="12" rx="6" />
      <path d="M20 6l3 5M34 18l2-5M46 6l-2 4" fill="none" stroke="var(--surface)" strokeWidth="2" />
    </>
  ),
  '4': <path d="M6 14c6-9 14-2 24-5s22-3 28 3c-4 8-14 3-26 6S12 21 6 14Z" />,
  '5': [
    [14, 12, 8],
    [33, 10, 7],
    [50, 14, 8],
  ].map(([x, y, r]) => <ellipse key={x} cx={x} cy={y} rx={r} ry={r! - 2} />),
  '6': (
    <path d="M8 16c-3-5 4-8 8-6 0-5 10-6 12-1 4-4 13-3 12 2 6-3 15 0 14 5s-12 5-20 4-23 2-26-4Z" />
  ),
  '7': <path d="M4 17c8-5 14 3 22-1s16-5 22 0 12-1 12 2-8 4-30 4S2 20 4 17Z" />,
};

/** Radio buttons drawn as large tiles: reachable by keyboard and by touch. */
function Tiles({
  field,
  value,
  onChange,
  error,
  art,
  columns,
}: {
  field: DailyField;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  art?: (option: string) => ReactNode;
  columns: string;
}) {
  const name = useId();
  return (
    <fieldset className="grid gap-1.5" aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="mb-1.5 text-sm font-medium">
        {field.label}
        {!field.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </legend>
      <div className={cn('grid gap-2', columns)}>
        {field.options!.map(([option, label]) => (
          <label
            key={option}
            className="relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-surface px-3 py-2 text-sm transition-colors has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring motion-reduce:transition-none"
          >
            <input
              type="radio"
              name={name}
              className="size-4 shrink-0 accent-primary"
              checked={value === option}
              onChange={() => onChange(option)}
              // A second click clears an optional choice.
              onClick={() => !field.required && value === option && onChange('')}
            />
            {art?.(option)}
            <span className="min-w-0">{label}</span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${name}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Marks the chosen place on a plain figure. The list beside it is the control. */
function BodyFigure({ location, side }: { location: string; side: string }) {
  const spots: Record<string, [number, number]> = {
    HEAD: [50, 14],
    NECK: [50, 28],
    SHOULDER: [32, 36],
    ARM: [24, 56],
    ELBOW: [20, 70],
    HAND: [14, 100],
    CHEST: [50, 48],
    ABDOMEN: [50, 70],
    UPPER_BACK: [50, 44],
    LOWER_BACK: [50, 74],
    SACRUM: [50, 86],
    BUTTOCK: [42, 90],
    HIP: [36, 86],
    THIGH: [40, 112],
    KNEE: [40, 134],
    LOWER_LEG: [40, 154],
    ANKLE: [40, 174],
    HEEL: [39, 184],
    FOOT: [37, 188],
  };
  const spot = spots[location];
  // The figure faces the reader, so a resident's left is drawn on the right.
  const places = spot
    ? side === 'BOTH'
      ? [spot[0], 100 - spot[0]]
      : side === 'LEFT'
        ? [100 - Math.min(spot[0], 100 - spot[0])]
        : side === 'MIDDLE'
          ? [50]
          : [spot[0]]
    : [];
  return (
    <svg viewBox="0 0 100 200" aria-hidden className="h-48 w-24 shrink-0 text-muted-foreground">
      <g fill="currentColor" opacity={location === 'WHOLE_BODY' ? 0.5 : 0.18}>
        <circle cx="50" cy="14" r="11" />
        <path d="M44 26h12l16 8 8 36 8 32-8 3-10-33-6-18-1 40 1 22-5 40-2 34h-9l-2-68h-2l-2 68h-9l-2-34-5-40 1-22-1-40-6 18-10 33-8-3 8-32 8-36 16-8Z" />
      </g>
      {spot &&
        places.map((x) => (
          <circle key={x} cx={x} cy={spot[1]} r="6" className="fill-primary stroke-surface" />
        ))}
    </svg>
  );
}

export function CategoryField({
  field,
  value,
  onChange,
  error,
  side,
}: {
  field: DailyField;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
  error?: string;
  /** For the body figure. */
  side?: string;
}) {
  const optional = field.required ? '' : ' (optional)';
  if (field.name === 'bristol') {
    return (
      <Tiles
        field={field}
        value={String(value ?? '')}
        onChange={onChange}
        error={error}
        columns="sm:grid-cols-2"
        art={(option) => (
          <svg viewBox="0 0 64 24" aria-hidden className="h-6 w-16 shrink-0 fill-current">
            {BRISTOL[option]}
          </svg>
        )}
      />
    );
  }
  if (field.name === 'reportedMood' || field.name === 'observedMood') {
    return (
      <Tiles
        field={field}
        value={String(value ?? '')}
        onChange={onChange}
        error={error}
        columns="grid-cols-2 sm:grid-cols-4"
        art={(option) => {
          const Icon = MOODS[option] ?? CircleHelp;
          return <Icon aria-hidden className="size-5 shrink-0" />;
        }}
      />
    );
  }
  if (field.type === 'choice' && field.name !== 'location' && field.options!.length <= 7) {
    return (
      <Tiles
        field={field}
        value={String(value ?? '')}
        onChange={onChange}
        error={error}
        columns="grid-cols-2 sm:grid-cols-3"
      />
    );
  }
  if (field.type === 'choice' || field.type === 'yesno') {
    const options: [string, string][] =
      field.type === 'yesno'
        ? [
            ['true', 'Yes'],
            ['false', 'No'],
          ]
        : field.options!;
    const select = (
      <SelectMenuField
        label={field.label + optional}
        error={error}
        value={value === undefined ? '' : String(value)}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === '' ? undefined : field.type === 'yesno' ? next === 'true' : next);
        }}
      >
        <option value="">{field.type === 'yesno' ? 'Not recorded' : 'Choose'}</option>
        {options.map(([option, label]) => (
          <option key={option} value={option}>
            {label}
          </option>
        ))}
      </SelectMenuField>
    );
    if (field.name !== 'location') return select;
    return (
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">{select}</div>
        <BodyFigure location={String(value ?? '')} side={side ?? ''} />
      </div>
    );
  }
  if (field.type === 'multi') {
    const chosen = (value as string[] | undefined) ?? [];
    return (
      <fieldset className="grid gap-1">
        <legend className="text-sm font-medium">{field.label + optional}</legend>
        <div className="grid sm:grid-cols-2">
          {field.options!.map(([option, label]) => (
            <CheckboxField
              key={option}
              label={label}
              checked={chosen.includes(option)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...chosen, option]
                    : chosen.filter((item) => item !== option),
                )
              }
            />
          ))}
        </div>
        {error && (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        )}
      </fieldset>
    );
  }
  return (
    <TextField
      label={field.label + optional}
      hint={field.hint}
      error={error}
      type={field.type === 'number' ? 'number' : field.type === 'time' ? 'time' : 'text'}
      inputMode={field.type === 'number' ? 'numeric' : undefined}
      min={field.min}
      max={field.type === 'number' ? field.max : undefined}
      maxLength={field.type === 'text' ? (field.max ?? 500) : undefined}
      value={String(value ?? '')}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
