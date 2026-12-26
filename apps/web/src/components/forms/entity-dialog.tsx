'use client';

import { ApiError } from '@carenest/api-client';
import {
  Alert,
  Button,
  CheckboxField,
  Dialog,
  DialogContent,
  SelectField,
  SelectMenuField,
  TextareaField,
  TextField,
  TimeField,
} from '@carenest/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { type FieldValues, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { errorMessage } from '@/lib/api';

export interface Option {
  value: string;
  label: string;
}

export interface FieldConfig {
  name: string;
  label: string;
  type?:
    | 'text'
    | 'email'
    | 'number'
    | 'tel'
    | 'date'
    | 'time'
    | 'datetime-local'
    | 'textarea'
    | 'select'
    | 'boolean'
    | 'checks';
  hint?: string;
  /** For selects. May depend on the other current values. */
  options?: Option[] | ((values: FieldValues) => Option[]);
  /** Label of the empty choice of a select. */
  placeholder?: string;
  hidden?: (values: FieldValues) => boolean;
  /** Fields to clear when this one changes. */
  resets?: string[];
}

export interface EntityDialogProps {
  title: string;
  description?: string;
  submitLabel: string;
  schema: z.ZodType<unknown, FieldValues>;
  fields: FieldConfig[];
  /** Must contain exactly the keys the schema accepts. */
  defaults: FieldValues;
  onSubmit: (values: unknown) => Promise<unknown>;
  /** The submit handler copes with having no connection itself. */
  offlineCapable?: boolean;
  /** For choices that must be loaded according to what has been entered. */
  onValuesChange?: (values: FieldValues) => void;
  /**
   * Draws choices and times with the system's own menus instead of the browser's. Off by
   * default, so forms elsewhere keep the native controls they were written for.
   */
  systemControls?: boolean;
  onClose: () => void;
}

/** Create and edit dialog validated with the same schema the API applies. */
export function EntityDialog(props: EntityDialogProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent title={props.title} description={props.description}>
        <EntityForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function EntityForm({
  schema,
  fields,
  defaults,
  onSubmit,
  offlineCapable,
  onClose,
  submitLabel,
  onValuesChange,
  systemControls,
}: EntityDialogProps) {
  const form = useForm<FieldValues>({
    resolver: zodResolver(schema as z.ZodType<FieldValues, FieldValues>),
    defaultValues: defaults,
  });
  const values = form.watch();
  useEffect(() => onValuesChange?.(values));
  const save = useMutation({
    mutationFn: onSubmit,
    networkMode: offlineCapable ? 'always' : 'online',
    onSuccess: onClose,
    onError: (error) => {
      if (!(error instanceof ApiError) || !Array.isArray(error.details)) return;
      for (const issue of error.details as { path?: string; message?: string }[]) {
        if (issue.path) form.setError(issue.path, { message: issue.message });
      }
    },
  });

  return (
    <form
      method="post"
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((data) => save.mutate(data))}
    >
      {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      {fields
        .filter((field) => !field.hidden?.(values))
        .map((field) => {
          const error = form.formState.errors[field.name]?.message as string | undefined;
          const registration =
            field.type === 'checks'
              ? ({} as never)
              : form.register(field.name, {
                  setValueAs: (value: unknown) => {
                    if (field.type === 'select') return value === '' ? null : value;
                    if (field.type === 'boolean') return value === true || value === 'true';
                    if (field.type === 'number') {
                      return value === '' || value === null ? null : Number(value);
                    }
                    return value ?? '';
                  },
                  onChange: () => field.resets?.forEach((name) => form.setValue(name, null)),
                });
          if (systemControls && field.type === 'time') {
            return (
              <TimeField
                key={field.name}
                label={field.label}
                hint={field.hint}
                error={error}
                value={String(values[field.name] ?? '')}
                onValueChange={(next) => form.setValue(field.name, next, { shouldDirty: true })}
              />
            );
          }
          if (systemControls && (field.type === 'select' || field.type === 'boolean')) {
            const options =
              typeof field.options === 'function' ? field.options(values) : (field.options ?? []);
            return (
              <SelectMenuField
                key={field.name}
                label={field.label}
                hint={field.hint}
                error={error}
                value={String(values[field.name] ?? '')}
                placeholder={field.placeholder}
                options={[
                  ...(field.placeholder !== undefined
                    ? [{ value: '', label: field.placeholder }]
                    : []),
                  ...options,
                ]}
                onValueChange={(next) => {
                  form.setValue(
                    field.name,
                    field.type === 'boolean' ? next === 'true' : next === '' ? null : next,
                    { shouldDirty: true },
                  );
                  field.resets?.forEach((name) => form.setValue(name, null));
                }}
              />
            );
          }
          if (field.type === 'select' || field.type === 'boolean') {
            const options =
              typeof field.options === 'function' ? field.options(values) : (field.options ?? []);
            return (
              <SelectField
                // Remount when options arrive so the stored value is selected.
                key={`${field.name}:${options.length}`}
                label={field.label}
                hint={field.hint}
                error={error}
                {...registration}
                defaultValue={String(form.getValues(field.name) ?? '')}
              >
                {field.placeholder !== undefined && <option value="">{field.placeholder}</option>}
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            );
          }
          if (field.type === 'checks') {
            const options =
              typeof field.options === 'function' ? field.options(values) : (field.options ?? []);
            const chosen = (values[field.name] ?? []) as string[];
            return (
              <fieldset key={field.name} className="grid gap-1">
                <legend className="text-sm font-medium">{field.label}</legend>
                <div className="grid sm:grid-cols-2">
                  {options.map((option) => (
                    <CheckboxField
                      key={option.value}
                      label={option.label}
                      checked={chosen.includes(option.value)}
                      onChange={(event) =>
                        form.setValue(
                          field.name,
                          event.target.checked
                            ? [...chosen, option.value]
                            : chosen.filter((value) => value !== option.value),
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
          if (field.type === 'textarea') {
            return (
              <TextareaField
                key={field.name}
                label={field.label}
                hint={field.hint}
                error={error}
                {...registration}
              />
            );
          }
          return (
            <TextField
              key={field.name}
              label={field.label}
              hint={field.hint}
              type={field.type ?? 'text'}
              error={error}
              {...registration}
            />
          );
        })}
      {/* Errors on fields that are not shown must still be visible. */}
      {Object.keys(form.formState.errors).some((key) => !fields.some((f) => f.name === key)) && (
        <Alert tone="danger">Some values are not valid. Close the dialog and try again.</Alert>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
