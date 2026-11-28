'use client';

import type { ClinicalRecordSummary } from '@carenest/types';
import { type ClinicalKind, RECORD_KINDS, type RecordField } from '@carenest/validation';
import { z } from 'zod';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { choices, today } from '@/features/residents/shared';

const text = z.string().trim();
const required = text.min(1, 'Required');

function formField(field: RecordField): z.ZodType {
  if (field.type === 'select') {
    return z.string({ error: 'Choose one' }).min(1, 'Choose one');
  }
  if (field.type === 'number') {
    return z.number({ error: 'Enter a number' }).int('Use a whole number').min(0).max(10);
  }
  return field.required ? required : text;
}

const dialogField = (field: RecordField): FieldConfig => ({
  name: field.name,
  label: field.label,
  type: field.type,
  ...(field.type === 'select'
    ? { options: choices(field.options!), placeholder: 'Choose one' }
    : {}),
});

export type RecordAction =
  | { mode: 'create'; kind: ClinicalKind; residentId: string }
  | { mode: 'edit' | 'amend'; record: ClinicalRecordSummary };

/** Writes a new record, edits a draft or amends a signed record, from the kind's definition. */
export function RecordDialog({ onClose, ...props }: RecordAction & { onClose: () => void }) {
  const { can } = useUser();
  const save = useSave();
  const record = props.mode === 'create' ? null : props.record;
  const kind = (record?.kind ?? (props as { kind: ClinicalKind }).kind) as ClinicalKind;
  const definition = RECORD_KINDS[kind];
  const current = record?.current;
  const asksReview = props.mode !== 'amend' && !can('medical_history.manage');

  const shape: Record<string, z.ZodType> = {
    title: required.max(160),
    occurredOn: z.iso.date('Enter a date'),
    ...Object.fromEntries(definition.fields.map((field) => [field.name, formField(field)])),
    body: required.max(8000),
    ...(asksReview ? { reviewRequested: z.boolean() } : {}),
    ...(props.mode === 'create' ? { save: z.enum(['DRAFT', 'SIGN'], 'Choose one') } : {}),
    ...(props.mode === 'amend' ? { reason: required.max(1000) } : {}),
  };

  const fields: FieldConfig[] = [
    { name: 'title', label: definition.titleLabel },
    { name: 'occurredOn', label: definition.dateLabel, type: 'date' },
    ...definition.fields.map(dialogField),
    { name: 'body', label: definition.bodyLabel, type: 'textarea' },
    ...(asksReview
      ? [
          {
            name: 'reviewRequested',
            label: 'Ask a doctor to review it',
            type: 'boolean' as const,
            options: [
              { value: 'false', label: 'No' },
              { value: 'true', label: 'Yes' },
            ],
          },
        ]
      : []),
    ...(props.mode === 'create'
      ? [
          {
            name: 'save',
            label: 'Save as',
            type: 'select' as const,
            placeholder: 'Choose one',
            hint: 'A signed record cannot be changed, only amended.',
            options: [
              { value: 'DRAFT', label: 'Draft, visible only to me' },
              { value: 'SIGN', label: 'Signed record' },
            ],
          },
        ]
      : []),
    ...(props.mode === 'amend'
      ? [{ name: 'reason', label: 'Reason for the amendment', type: 'textarea' as const }]
      : []),
  ];

  const defaults = {
    title: current?.title ?? '',
    occurredOn: current?.occurredOn ?? today(),
    ...Object.fromEntries(
      definition.fields.map((field) => [
        field.name,
        current?.data[field.name] ??
          (field.type === 'text' || field.type === 'textarea' ? '' : null),
      ]),
    ),
    body: current?.body ?? '',
    ...(asksReview ? { reviewRequested: record?.reviewRequested ?? false } : {}),
    ...(props.mode === 'create' ? { save: null } : {}),
    ...(props.mode === 'amend' ? { reason: '' } : {}),
  };
  // Empty optional dates arrive as null or ''.
  for (const field of definition.fields) {
    if (field.type === 'date' && !field.required) {
      shape[field.name] = z.string().nullable();
      (defaults as Record<string, unknown>)[field.name] ??= '';
    }
  }

  const verb = { create: 'New', edit: 'Edit', amend: 'Amend' }[props.mode];
  return (
    <EntityDialog
      title={`${verb} ${definition.label.toLowerCase()}`}
      description={
        props.mode === 'amend'
          ? 'The signed version is kept. This adds a new signed version.'
          : undefined
      }
      submitLabel={props.mode === 'amend' ? 'Sign amendment' : 'Save record'}
      schema={z.object(shape)}
      fields={fields}
      defaults={defaults}
      onSubmit={(values) => {
        const input = values as Record<string, unknown>;
        const content = {
          title: input.title,
          occurredOn: input.occurredOn,
          body: input.body,
          data: Object.fromEntries(
            definition.fields.map((field) => [field.name, input[field.name] ?? ''] as const),
          ),
        };
        const reviewRequested = (input.reviewRequested as boolean | undefined) ?? false;
        if (props.mode === 'create') {
          return save(
            'POST',
            `/clinical/residents/${props.residentId}/records`,
            { ...content, kind, reviewRequested, sign: input.save === 'SIGN' },
            input.save === 'SIGN' ? 'Record signed.' : 'Draft saved.',
          );
        }
        if (props.mode === 'edit') {
          return save(
            'PUT',
            `/clinical/records/${record!.id}`,
            {
              ...content,
              reviewRequested: asksReview ? reviewRequested : record!.reviewRequested,
              version: record!.version,
            },
            'Draft saved.',
          );
        }
        return save(
          'POST',
          `/clinical/records/${record!.id}/amendments`,
          { ...content, reason: input.reason, version: record!.version },
          'Amendment signed.',
        );
      }}
      onClose={onClose}
    />
  );
}
