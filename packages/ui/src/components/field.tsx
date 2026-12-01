import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      // Form-filling extensions add attributes (such as `fdprocessedid`) before React hydrates.
      // This ignores differences on this element's own attributes only.
      suppressHydrationWarning
      type={type}
      className={cn(
        // 16px text on small screens prevents iOS zooming on focus.
        'h-10 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground placeholder:text-muted-foreground disabled:opacity-55 aria-invalid:border-danger sm:text-sm pointer-coarse:h-11',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('text-sm font-medium text-foreground', className)} {...props} />;
}

export type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  hint?: string;
  error?: string;
  /** A control positioned inside the right edge of the input. */
  trailing?: ReactNode;
  /** Decorative icon shown before the label. */
  labelIcon?: ReactNode;
  /** `lg` gives a taller control for focused, single-task screens. */
  controlSize?: 'md' | 'lg';
};

/** Labelled input with hint and error text wired up for assistive technology. */
export function TextField({
  label,
  hint,
  error,
  id,
  className,
  trailing,
  labelIcon,
  controlSize = 'md',
  ...props
}: TextFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={inputId} className={labelIcon ? 'flex items-center gap-2' : undefined}>
        {labelIcon}
        {label}
      </Label>
      <div className="relative">
        <Input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
          className={cn(
            'transition-[border-color,box-shadow] duration-150 focus-visible:border-ring',
            controlSize === 'lg' &&
              'h-13 rounded-xl px-4 text-base focus-visible:shadow-[0_0_0_4px_color-mix(in_srgb,var(--ring)_18%,transparent)] sm:text-base pointer-coarse:h-13',
            trailing && 'pr-12',
          )}
          {...props}
        />
        {trailing}
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
