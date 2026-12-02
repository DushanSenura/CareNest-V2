'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, Clock } from 'lucide-react';
import { Children, Fragment, isValidElement, type ReactNode, useId } from 'react';
import { cn } from '../lib/cn';
import { Label } from './field';
import { MenuContent } from './menu';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((child) => (typeof child === 'string' || typeof child === 'number' ? String(child) : ''))
    .join('');

/** Reads `<option>` children, so a native select can be swapped for this one without rewriting it. */
function optionsOf(children: ReactNode): SelectOption[] {
  return Children.toArray(children).flatMap((child): SelectOption[] => {
    if (!isValidElement(child)) return [];
    const props = child.props as { value?: unknown; children?: ReactNode; disabled?: boolean };
    if (child.type === Fragment) return optionsOf(props.children);
    if (child.type !== 'option') return [];
    const label = textOf(props.children);
    return [
      {
        value: props.value === undefined ? label : String(props.value),
        label,
        disabled: props.disabled,
      },
    ];
  });
}

const TRIGGER =
  'flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-surface px-3 text-left text-base text-foreground disabled:opacity-55 aria-invalid:border-danger data-[state=open]:border-primary sm:text-sm pointer-coarse:h-11';

/** What a change handler written for a native select reads: `event.target.value`. */
export interface SelectMenuChange {
  target: { value: string };
  currentTarget: { value: string };
}

export interface SelectMenuFieldProps {
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange?: (event: SelectMenuChange) => void;
  onValueChange?: (value: string) => void;
  /** The choices, as `<option>` elements. */
  children?: ReactNode;
  /** Or the choices, as data. */
  options?: SelectOption[];
  /** Shown when nothing, or the empty choice, is selected. */
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/**
 * A dropdown in the system's own style, in place of the browser's. It opens a menu below the
 * field, moves with the arrow keys, finds a choice by typing its first letters and closes with
 * Escape. It takes the same choices and the same change handler as a native select.
 */
export function SelectMenuField({
  label,
  hint,
  error,
  value,
  onChange,
  onValueChange,
  children,
  options: given,
  placeholder = 'Choose',
  disabled,
  id,
  className,
}: SelectMenuFieldProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const options = given ?? optionsOf(children);
  const chosen = options.find((option) => option.value === value);
  const described = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  const choose = (next: string) => {
    onValueChange?.(next);
    onChange?.({ target: { value: next }, currentTarget: { value: next } });
  };
  return (
    <div className={cn('grid min-w-0 gap-1.5', className)}>
      <Label id={`${fieldId}-label`} htmlFor={fieldId}>
        {label}
      </Label>
      <Dropdown.Root>
        <Dropdown.Trigger
          id={fieldId}
          type="button"
          disabled={disabled}
          aria-labelledby={`${fieldId}-label ${fieldId}-value`}
          aria-describedby={described}
          aria-invalid={error ? true : undefined}
          className={TRIGGER}
        >
          <span
            id={`${fieldId}-value`}
            className={cn(
              'min-w-0 truncate',
              (!chosen || chosen.value === '') && 'text-muted-foreground',
            )}
          >
            {chosen && chosen.value !== '' ? chosen.label : (chosen?.label ?? placeholder)}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </Dropdown.Trigger>
        <MenuContent
          align="start"
          className="max-h-72 min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
        >
          <Dropdown.RadioGroup value={value} onValueChange={choose} aria-label={label}>
            {options.map((option) => (
              <Dropdown.RadioItem
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-primary/10 data-[highlighted]:text-primary data-[state=checked]:font-medium"
              >
                <span className="min-w-0 break-words">{option.label}</span>
                <Dropdown.ItemIndicator>
                  <Check aria-hidden className="size-4 text-primary" />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </MenuContent>
      </Dropdown.Root>
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0'));

function Part({
  name,
  value,
  choices,
  onPick,
  disabled,
  invalid,
}: {
  name: string;
  value: string;
  choices: string[];
  onPick: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        type="button"
        disabled={disabled}
        // The name holds what is shown, so the spoken name matches the visible text.
        aria-label={`${name} ${value || '--'}`}
        aria-invalid={invalid ? true : undefined}
        className={cn(TRIGGER, 'w-20 justify-center tabular-nums')}
      >
        <span className={cn(!value && 'text-muted-foreground')}>{value || '--'}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Dropdown.Trigger>
      <MenuContent align="start" className="max-h-72 min-w-24 overflow-y-auto">
        <Dropdown.RadioGroup value={value} onValueChange={onPick} aria-label={name}>
          {choices.map((choice) => (
            <Dropdown.RadioItem
              key={choice}
              value={choice}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm tabular-nums outline-none select-none data-[highlighted]:bg-primary/10 data-[highlighted]:text-primary data-[state=checked]:font-medium"
            >
              {choice}
              <Dropdown.ItemIndicator>
                <Check aria-hidden className="size-4 text-primary" />
              </Dropdown.ItemIndicator>
            </Dropdown.RadioItem>
          ))}
        </Dropdown.RadioGroup>
      </MenuContent>
    </Dropdown.Root>
  );
}

export interface TimeFieldProps {
  label: string;
  /** `HH:MM` in 24-hour time, or empty. */
  value: string;
  onValueChange: (value: string) => void;
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** Offers a button that sets the time to now. Give the clock time to use. */
  now?: () => string;
  className?: string;
}

/**
 * A time of day in the system's own style: an hour menu and a minute menu, in 24-hour time. It
 * takes and gives `HH:MM`, so nothing depends on the browser's own time control.
 */
export function TimeField({
  label,
  value,
  onValueChange,
  hint,
  error,
  disabled,
  now,
  className,
}: TimeFieldProps) {
  const id = useId();
  const [hour = '', minute = ''] = /^\d\d:\d\d$/.test(value) ? value.split(':') : [];
  const described = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={described}
      className={cn('grid gap-1.5', className)}
    >
      <Label id={`${id}-label`}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Clock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <Part
          name={`${label}, hour`}
          value={hour}
          choices={HOURS}
          disabled={disabled}
          invalid={!!error}
          onPick={(next) => onValueChange(`${next}:${minute || '00'}`)}
        />
        <span aria-hidden className="text-muted-foreground">
          :
        </span>
        <Part
          name={`${label}, minutes`}
          value={minute}
          choices={MINUTES}
          disabled={disabled}
          invalid={!!error}
          onPick={(next) => onValueChange(`${hour || '00'}:${next}`)}
        />
        {now && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onValueChange(now())}
            className="min-h-10 rounded-md px-2 text-sm font-medium text-primary underline-offset-2 hover:underline disabled:opacity-55 pointer-coarse:min-h-11"
          >
            Now
          </button>
        )}
        {value && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`Clear ${label}`}
            onClick={() => onValueChange('')}
            className="min-h-10 rounded-md px-2 text-sm text-muted-foreground underline-offset-2 hover:underline disabled:opacity-55 pointer-coarse:min-h-11"
          >
            Clear
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
