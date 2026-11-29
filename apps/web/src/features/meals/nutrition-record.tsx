'use client';

import type { DietPlanEntry, NutritionRecord } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import {
  APPETITES,
  createDietPlanSchema,
  DIET_TYPES,
  dietReviewSchema,
  endDietPlanSchema,
  FLUID_THICKNESSES,
  FOOD_TEXTURES,
  NUTRITION_RISKS,
  nutritionAssessmentSchema,
  updateDietPlanSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema, toList } from '@/components/forms/actions';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay, today } from '@/features/residents/shared';
import { addDaysTo } from '@/features/schedule/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

const dietShape = {
  texture: z.string(),
  fluids: z.string(),
  dietTypes: z.array(z.string()),
  avoid: z.string(),
  preferences: z.string(),
  instructions: z.string(),
  goals: z.string(),
  fluidTargetMl: z.number().nullable(),
  startsOn: z.string(),
  reviewOn: z.string(),
};
const dietBody = (values: Record<string, unknown>) => ({
  ...values,
  avoid: toList(values.avoid),
});
const dietFields: FieldConfig[] = [
  { name: 'texture', label: 'Food texture', type: 'select', options: choices(FOOD_TEXTURES) },
  { name: 'fluids', label: 'Fluid thickness', type: 'select', options: choices(FLUID_THICKNESSES) },
  { name: 'dietTypes', label: 'Diets', type: 'checks', options: choices(DIET_TYPES) },
  { name: 'avoid', label: 'Foods to avoid', hint: 'Separate with commas.' },
  { name: 'instructions', label: 'Instructions for serving', type: 'textarea' },
  { name: 'preferences', label: 'Resident’s preferences', type: 'textarea' },
  { name: 'goals', label: 'Goals', type: 'textarea' },
  { name: 'fluidTargetMl', label: 'Daily fluid target (ml)', type: 'number' },
  { name: 'startsOn', label: 'Starts on', type: 'date' },
  { name: 'reviewOn', label: 'Review on', type: 'date' },
];

function DietDialog({
  residentId,
  plan,
  copyOf,
  onClose,
}: {
  residentId: string;
  /** A draft being edited. */
  plan?: DietPlanEntry;
  /** The plan in force, which a new draft starts from. */
  copyOf?: DietPlanEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const from = plan ?? copyOf;
  const defaults = {
    texture: from?.texture ?? 'REGULAR',
    fluids: from?.fluids ?? 'THIN',
    dietTypes: from?.dietTypes ?? [],
    avoid: from?.avoid.join(', ') ?? '',
    preferences: from?.preferences ?? '',
    instructions: from?.instructions ?? '',
    goals: from?.goals ?? '',
    fluidTargetMl: from?.fluidTargetMl ?? null,
    startsOn: plan?.startsOn ?? today(),
    reviewOn: plan?.reviewOn ?? addDaysTo(today(), 90),
  };
  return (
    <EntityDialog
      title={plan ? 'Edit draft diet plan' : 'Draft a diet plan'}
      description="A draft changes nothing until it is put in force."
      submitLabel="Save draft"
      schema={
        plan
          ? formSchema({ ...dietShape, version: z.number() }, updateDietPlanSchema, dietBody)
          : formSchema(dietShape, createDietPlanSchema, dietBody)
      }
      fields={dietFields}
      defaults={plan ? { ...defaults, version: plan.version } : defaults}
      onSubmit={(values) =>
        save(
          plan ? 'PUT' : 'POST',
          plan ? `/nutrition/plans/${plan.id}` : `/nutrition/residents/${residentId}/plans`,
          dietBody(values as Record<string, unknown>),
          'Draft saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function AssessmentDialog({ residentId, onClose }: { residentId: string; onClose: () => void }) {
  const save = useSave();
  return (
    <EntityDialog
      title="Nutritional assessment"
      description="An assessment cannot be changed afterwards. Record a new one to correct it."
      submitLabel="Save assessment"
      schema={formSchema(
        {
          assessedOn: z.string(),
          weightKg: z.number().nullable(),
          heightCm: z.number().nullable(),
          appetite: z.string(),
          risk: z.string(),
          swallowing: z.string(),
          findings: z.string(),
          goals: z.string(),
          nextDueOn: z.string(),
        },
        nutritionAssessmentSchema,
      )}
      fields={[
        { name: 'assessedOn', label: 'Assessed on', type: 'date' },
        { name: 'weightKg', label: 'Weight (kg)', type: 'number' },
        { name: 'heightCm', label: 'Height (cm)', type: 'number' },
        { name: 'appetite', label: 'Appetite', type: 'select', options: choices(APPETITES) },
        {
          name: 'risk',
          label: 'Nutritional risk',
          type: 'select',
          hint: 'Your professional judgement; nothing is calculated.',
          options: choices(NUTRITION_RISKS),
        },
        { name: 'swallowing', label: 'Swallowing', type: 'textarea' },
        { name: 'findings', label: 'Findings', type: 'textarea' },
        { name: 'goals', label: 'Goals', type: 'textarea' },
        { name: 'nextDueOn', label: 'Next assessment due', type: 'date' },
      ]}
      defaults={{
        assessedOn: today(),
        weightKg: null,
        heightCm: null,
        appetite: 'GOOD',
        risk: 'LOW',
        swallowing: '',
        findings: '',
        goals: '',
        nextDueOn: addDaysTo(today(), 90),
      }}
      onSubmit={(values) =>
        save('POST', `/nutrition/residents/${residentId}/assessments`, values, 'Assessment saved.')
      }
      onClose={onClose}
    />
  );
}

type Open =
  | { kind: 'assess' }
  | { kind: 'draft'; plan?: DietPlanEntry; copyOf?: DietPlanEntry }
  | { kind: 'review' | 'end'; plan: DietPlanEntry };

function PlanFacts({ plan }: { plan: DietPlanEntry }) {
  return (
    <Facts
      items={[
        ['Food texture', humanise(plan.texture)],
        ['Fluids', humanise(plan.fluids)],
        ['Diets', plan.dietTypes.map(humanise).join(', ') || 'None'],
        ['Avoid', plan.avoid.join(', ') || 'Nothing listed'],
        ['Instructions', plan.instructions],
        ['Preferences', plan.preferences],
        ['Goals', plan.goals],
        ['Daily fluid target', plan.fluidTargetMl && `${plan.fluidTargetMl} ml`],
        ['Starts', formatDay(plan.startsOn)],
        ['Review on', formatDay(plan.reviewOn)],
        ['Written by', plan.author],
        ['Put in force by', plan.approved?.by ?? 'Not yet'],
      ]}
    />
  );
}

function Record({ record }: { record: NutritionRecord }) {
  const { can } = useUser();
  const save = useSave();
  const [open, setOpen] = useState<Open | null>(null);
  const manages = can('nutrition.manage');
  const { id } = record.resident;
  const draft = record.plans.find((p) => p.status === 'DRAFT');
  const active = record.plans.find((p) => p.status === 'ACTIVE');
  const past = record.plans.filter((p) => p !== draft && p !== active);
  const { intake } = record;
  const button = (label: string, next: Open) => (
    <Button variant="secondary" onClick={() => setOpen(next)}>
      {label}
    </Button>
  );
  return (
    <div className="grid gap-4">
      {manages && (
        <div className="flex flex-wrap gap-2">
          {button('New assessment', { kind: 'assess' })}
          {!draft && button('Draft diet plan', { kind: 'draft', copyOf: active })}
        </div>
      )}
      {record.profileNote && <p className="text-sm">Resident profile note: {record.profileNote}</p>}
      <Panel title="Diet plan in force">
        {active ? (
          <div className="grid gap-3">
            <PlanFacts plan={active} />
            {active.reviews.length > 0 && (
              <ul aria-label="Diet plan reviews" className="divide-y border-t text-sm">
                {active.reviews.map((review) => (
                  <li key={review.id} className="py-2">
                    <p>{review.note}</p>
                    <p className="text-muted-foreground">
                      {review.by} · next review {formatDay(review.nextReviewOn)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {manages && (
              <div className="flex flex-wrap gap-2">
                {button('Record review', { kind: 'review', plan: active })}
                {button('End plan', { kind: 'end', plan: active })}
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="No diet plan is in force" />
        )}
      </Panel>
      {draft && (
        <Panel title="Draft diet plan">
          <div className="grid gap-3">
            <PlanFacts plan={draft} />
            {manages && (
              <div className="flex flex-wrap gap-2">
                {button('Edit draft', { kind: 'draft', plan: draft })}
                <ActionButton
                  label="Put in force"
                  path={`/nutrition/plans/${draft.id}/activation`}
                  body={{ version: draft.version }}
                  message="The diet plan is in force."
                />
                {button('Discard draft', { kind: 'end', plan: draft })}
              </div>
            )}
          </div>
        </Panel>
      )}
      <Panel title="Meals in the last seven days">
        <Figures
          items={[
            ['Delivered', intake.meals],
            ['Missed', intake.missed],
            ['Average eaten %', intake.averagePercent ?? 0],
            ['Fluid with meals (ml)', intake.fluidMl],
          ]}
        />
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Weight">
          {record.weights.length === 0 ? (
            <EmptyState title="No weight recorded" />
          ) : (
            <ul aria-label="Weight history" className="divide-y text-sm">
              {record.weights.map((row, index) => (
                <li key={index} className="flex justify-between gap-3 py-2">
                  <span>{formatDay(row.takenOn)}</span>
                  <span className="font-medium tabular-nums">{row.kilograms} kg</span>
                  <span className="text-muted-foreground">
                    {row.source === 'VITALS' ? 'Vital signs' : 'Assessment'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Assessments">
          {record.assessments.length === 0 ? (
            <EmptyState title="No assessment yet" />
          ) : (
            <ul aria-label="Nutritional assessments" className="divide-y text-sm">
              {record.assessments.map((row) => (
                <li key={row.id} className="grid gap-1 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{formatDay(row.assessedOn)}</p>
                    <State value={row.risk} label={`${humanise(row.risk)} risk`} />
                  </div>
                  <p>{row.findings}</p>
                  <p className="text-muted-foreground">
                    Appetite {humanise(row.appetite).toLowerCase()}
                    {row.bmi && ` · BMI ${row.bmi}`}
                    {row.swallowing && ` · Swallowing: ${row.swallowing}`} · {row.assessedBy}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {past.length > 0 && (
        <Panel title="Earlier plans">
          <ul aria-label="Earlier diet plans" className="divide-y text-sm">
            {past.map((plan) => (
              <li key={plan.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {formatDay(plan.startsOn)} · {humanise(plan.texture)} · {plan.endNote ?? 'Ended'}
                </span>
                <State value={plan.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {open?.kind === 'assess' && (
        <AssessmentDialog residentId={id} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'draft' && (
        <DietDialog
          residentId={id}
          plan={open.plan}
          copyOf={open.copyOf}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'review' && (
        <EntityDialog
          title="Review diet plan"
          submitLabel="Save review"
          schema={dietReviewSchema}
          fields={[
            { name: 'note', label: 'Review findings', type: 'textarea' },
            { name: 'nextReviewOn', label: 'Next review', type: 'date' },
          ]}
          defaults={{
            note: '',
            nextReviewOn: addDaysTo(today(), 90),
            version: open.plan.version,
          }}
          onSubmit={(body) =>
            save('POST', `/nutrition/plans/${open.plan.id}/reviews`, body, 'Review saved.')
          }
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'end' && (
        <EntityDialog
          title={open.plan.status === 'DRAFT' ? 'Discard draft' : 'End diet plan'}
          submitLabel="Confirm"
          schema={endDietPlanSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ note: '', version: open.plan.version }}
          onSubmit={(body) =>
            save('POST', `/nutrition/plans/${open.plan.id}/ending`, body, 'Diet plan ended.')
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function useNutritionRecord(residentId: string) {
  return useQuery({
    queryKey: ['nutrition', residentId],
    queryFn: ({ signal }) => getData<NutritionRecord>(`/nutrition/residents/${residentId}`, signal),
  });
}

export function ResidentNutrition({ residentId }: { residentId: string }) {
  const record = useNutritionRecord(residentId);
  return <Loaded query={record}>{(data) => <Record record={data} />}</Loaded>;
}
