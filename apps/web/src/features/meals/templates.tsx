'use client';

import type { DietTemplateEntry } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  createDietTemplateSchema,
  DIET_TYPES,
  FLUID_THICKNESSES,
  FOOD_TEXTURES,
  updateDietTemplateSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export function useDietTemplates(enabled = true) {
  return useQuery({
    queryKey: ['nutrition', 'templates'],
    enabled,
    queryFn: ({ signal }) => getData<DietTemplateEntry[]>('/nutrition/templates', signal),
  });
}

const shape = {
  name: z.string(),
  texture: z.string(),
  fluids: z.string(),
  dietTypes: z.array(z.string()),
  instructions: z.string(),
  goals: z.string(),
  fluidTargetMl: z.number().nullable(),
  calorieTarget: z.number().nullable(),
  proteinTargetG: z.number().nullable(),
};

function TemplateDialog({
  template,
  onClose,
}: {
  template?: DietTemplateEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const values = {
    name: template?.name ?? '',
    texture: template?.texture ?? 'REGULAR',
    fluids: template?.fluids ?? 'THIN',
    dietTypes: template?.dietTypes ?? [],
    instructions: template?.instructions ?? '',
    goals: template?.goals ?? '',
    fluidTargetMl: template?.fluidTargetMl ?? null,
    calorieTarget: template?.calorieTarget ?? null,
    proteinTargetG: template?.proteinTargetG ?? null,
  };
  return (
    <EntityDialog
      title={template ? 'Edit plan template' : 'New plan template'}
      description="A starting point only. Each resident’s plan is still written and approved for them."
      submitLabel="Save template"
      schema={
        template
          ? formSchema(
              { ...shape, active: z.boolean(), version: z.number() },
              updateDietTemplateSchema,
            )
          : formSchema(shape, createDietTemplateSchema)
      }
      fields={[
        { name: 'name', label: 'Name' },
        {
          name: 'texture',
          label: 'Food texture',
          type: 'select',
          options: choices(FOOD_TEXTURES),
        },
        {
          name: 'fluids',
          label: 'Fluid thickness',
          type: 'select',
          options: choices(FLUID_THICKNESSES),
        },
        { name: 'dietTypes', label: 'Diets', type: 'checks', options: choices(DIET_TYPES) },
        { name: 'instructions', label: 'Instructions for serving', type: 'textarea' },
        { name: 'goals', label: 'Goals', type: 'textarea' },
        { name: 'fluidTargetMl', label: 'Daily fluid target (ml)', type: 'number' },
        { name: 'calorieTarget', label: 'Daily energy target (kcal)', type: 'number' },
        { name: 'proteinTargetG', label: 'Daily protein target (g)', type: 'number' },
        ...(template
          ? [
              {
                name: 'active',
                label: 'Status',
                type: 'boolean' as const,
                options: [
                  { value: 'true', label: 'In use' },
                  { value: 'false', label: 'Retired' },
                ],
              },
            ]
          : []),
      ]}
      defaults={
        template ? { ...values, active: template.active, version: template.version } : values
      }
      onSubmit={(body) =>
        save(
          template ? 'PUT' : 'POST',
          template ? `/nutrition/templates/${template.id}` : '/nutrition/templates',
          body,
          'Template saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function DietTemplates() {
  const templates = useDietTemplates();
  const [open, setOpen] = useState<{ template?: DietTemplateEntry } | null>(null);
  return (
    <Panel
      title="Plan templates"
      action={
        <Button variant="secondary" onClick={() => setOpen({})}>
          New template
        </Button>
      }
    >
      <Loaded query={templates}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="No plan templates" />
          ) : (
            <ul aria-label="Plan templates" className="divide-y text-sm">
              {rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{row.name}</span> · {humanise(row.texture)} food ·{' '}
                    {humanise(row.fluids)} fluids
                  </span>
                  <span className="flex items-center gap-2">
                    {!row.active && <Badge>Retired</Badge>}
                    <Button
                      variant="secondary"
                      aria-label={`Edit template: ${row.name}`}
                      onClick={() => setOpen({ template: row })}
                    >
                      Edit
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {open && <TemplateDialog {...open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}
