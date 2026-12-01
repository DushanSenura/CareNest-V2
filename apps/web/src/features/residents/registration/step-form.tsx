'use client';

import type { RegistrationDetail, RegistrationOptions } from '@carenest/types';
import { Button, Card, CheckboxField, SelectField, TextareaField, TextField } from '@carenest/ui';
import {
  bodyMassIndex,
  MAX_REGISTRATION_ENTRIES,
  registrationOptionLabel,
  type RegistrationEntry,
  type RegistrationField,
  type RegistrationStep,
  type RegistrationStepData,
  type RegistrationValue,
} from '@carenest/validation';
import { Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';

export interface Choices {
  options: RegistrationOptions | undefined;
  documents: RegistrationDetail['documents'];
  /** Names of what is already saved, shown even if it can no longer be chosen. */
  names: Record<string, string>;
}

/** Whole years between a birth date and today. */
export function ageOf(dateOfBirth: unknown): number | null {
  if (typeof dateOfBirth !== 'string' || !dateOfBirth) return null;
  const born = new Date(`${dateOfBirth}T00:00:00`);
  const now = new Date();
  const had =
    now.getMonth() > born.getMonth() ||
    (now.getMonth() === born.getMonth() && now.getDate() >= born.getDate());
  const age = now.getFullYear() - born.getFullYear() - (had ? 0 : 1);
  return Number.isFinite(age) && age >= 0 ? age : null;
}

function Field({
  field,
  value,
  entry,
  error,
  choices,
  onChange,
}: {
  field: RegistrationField;
  value: RegistrationValue | undefined;
  /** The list entry holding the field, if any. */
  entry: RegistrationEntry | undefined;
  error: string | undefined;
  choices: Choices;
  onChange: (value: RegistrationValue) => void;
}) {
  const listId = useId();
  const text = typeof value === 'string' ? value : '';
  const wide = field.wide ? 'sm:col-span-2' : undefined;
  const label = field.required ? `${field.label} *` : field.label;
  const common = { label, error, hint: field.hint, className: wide };

  if (field.type === 'checkbox') {
    return (
      <CheckboxField
        label={field.label}
        className={wide}
        checked={value === true}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  }
  if (field.type === 'textarea') {
    return (
      <TextareaField
        {...common}
        maxLength={field.max}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (['select', 'bed', 'staff', 'document'].includes(field.type)) {
    const options =
      field.type === 'select'
        ? field.options!.map((item) => ({ value: item, label: registrationOptionLabel(item) }))
        : field.type === 'bed'
          ? (choices.options?.beds ?? []).map((bed) => ({ value: bed.id, label: bed.label }))
          : field.type === 'staff'
            ? (choices.options?.staff ?? [])
                .filter((person) => person.careRole === entry?.careRole)
                .map((person) => ({ value: person.userId, label: person.name }))
            : choices.documents.map((item) => ({ value: item.id, label: item.title }));
    const missing = text && !options.some((option) => option.value === text);
    return (
      <SelectField {...common} value={text} onChange={(event) => onChange(event.target.value)}>
        {/* Nothing is chosen on the user's behalf. */}
        <option value="">
          {field.type === 'staff' && !entry?.careRole ? 'Choose a care role first' : 'Not recorded'}
        </option>
        {missing && <option value={text}>{choices.names[text] ?? 'No longer available'}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
    );
  }
  return (
    <>
      <TextField
        {...common}
        type={field.type === 'number' ? 'text' : field.type}
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        maxLength={field.max}
        list={field.suggestions ? listId : undefined}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
      {field.suggestions && (
        <datalist id={listId}>
          {field.suggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      )}
    </>
  );
}

export function StepForm({
  step,
  data,
  errors,
  choices,
  onChange,
}: {
  step: RegistrationStep;
  data: RegistrationStepData;
  /** Keyed by dotted path, as the server names them. */
  errors: Record<string, string>;
  choices: Choices;
  onChange: (data: RegistrationStepData) => void;
}) {
  const age = ageOf(data.dateOfBirth);
  const bmi = bodyMassIndex(data.heightCm, data.weightKg);
  return (
    <div className="grid min-w-0 gap-4">
      {step.sections.map(({ title, description, fields, list }) => {
        const entries = list ? ((data[list.name] as RegistrationEntry[] | undefined) ?? []) : [];
        const setEntries = (next: RegistrationEntry[]) => onChange({ ...data, [list!.name]: next });
        return (
          <Card key={title} className="grid min-w-0 gap-3 p-4">
            <div>
              <h3 className="font-semibold">{title}</h3>
              {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </div>
            {fields && (
              <div className="grid items-start gap-3 sm:grid-cols-2">
                {fields.map((field) => (
                  <Field
                    key={field.name}
                    field={field}
                    value={data[field.name] as RegistrationValue | undefined}
                    entry={undefined}
                    error={errors[field.name]}
                    choices={choices}
                    onChange={(value) => onChange({ ...data, [field.name]: value })}
                  />
                ))}
              </div>
            )}
            {fields?.some((field) => field.name === 'dateOfBirth') && age !== null && (
              <p className="text-sm text-muted-foreground">Age: {age} years</p>
            )}
            {fields?.some((field) => field.name === 'weightKg') && bmi !== null && (
              <p className="text-sm text-muted-foreground">
                Body mass index from the figures above: {bmi}
              </p>
            )}
            {list && (
              <>
                {entries.map((entry, index) => (
                  <fieldset
                    key={index}
                    className="grid min-w-0 animate-rise gap-3 rounded-lg border p-3 motion-reduce:animate-none"
                  >
                    <legend className="px-1 text-sm font-semibold">
                      {list.label} {index + 1}
                    </legend>
                    <div className="grid items-start gap-3 sm:grid-cols-2">
                      {list.fields.map((field) => (
                        <Field
                          key={field.name}
                          field={field}
                          value={entry[field.name]}
                          entry={entry}
                          error={errors[`${list.name}.${index}.${field.name}`]}
                          choices={choices}
                          onChange={(value) =>
                            setEntries(
                              entries.map((item, at) => {
                                if (at !== index) return item;
                                const next = { ...item, [field.name]: value };
                                // The staff offered depend on the role.
                                if (field.name === 'careRole') next.userId = '';
                                return next;
                              }),
                            )
                          }
                        />
                      ))}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="justify-self-start"
                      aria-label={`Remove ${list.item} ${index + 1}`}
                      onClick={() => setEntries(entries.filter((_, at) => at !== index))}
                    >
                      <Trash2 aria-hidden />
                      Remove
                    </Button>
                  </fieldset>
                ))}
                {entries.length < MAX_REGISTRATION_ENTRIES && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => setEntries([...entries, {}])}
                  >
                    <Plus aria-hidden />
                    Add {list.item}
                  </Button>
                )}
              </>
            )}
          </Card>
        );
      })}
    </div>
  );
}
