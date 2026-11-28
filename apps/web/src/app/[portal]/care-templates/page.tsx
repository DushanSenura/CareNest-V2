'use client';

import type { CareTemplateDetail } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import { createTemplateSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ListChecks, Plus } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import {
  activityDefaults,
  activityFields,
  activityFormSchema,
  activityShape,
  scheduleText,
  toActivityInput,
} from '@/features/care/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { getData } from '@/lib/api';

/** A new template starts with its first activity. */
const newTemplateSchema = z
  .object({
    name: z.string().trim().min(1, 'Required').max(160),
    description: z.string().max(400),
    ...activityShape,
    title: activityShape.title,
  })
  .transform(({ name, description, ...activity }) =>
    createTemplateSchema.parse({ name, description, activities: [toActivityInput(activity)] }),
  );

const bodyOf = (template: CareTemplateDetail) => ({
  name: template.name,
  description: template.description,
  active: template.active,
  activities: template.activities.map(
    ({ category, title, instructions, priority, times, weekdays }) => ({
      category,
      title,
      instructions,
      priority,
      times,
      weekdays,
    }),
  ),
  version: template.version,
});

type Editing =
  | { kind: 'activity'; template: CareTemplateDetail; index: number | null }
  | { kind: 'remove'; template: CareTemplateDetail; index: number }
  | { kind: 'retire'; template: CareTemplateDetail };

function Templates() {
  const save = useSave();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const templates = useQuery({
    queryKey: ['care', 'templates'],
    queryFn: ({ signal }) => getData<CareTemplateDetail[]>('/care/templates', signal),
  });
  const put = (template: CareTemplateDetail, change: object) =>
    save(
      'PUT',
      `/care/templates/${template.id}`,
      { ...bodyOf(template), ...change },
      'Template saved.',
    );
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle
          title="Care plan templates"
          description="Starting points for new plans. Changing a template changes no existing plan."
        />
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New template
        </Button>
      </div>
      <Loaded query={templates}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState icon={ListChecks} title="No templates yet" />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {items.map((template) => (
                <Panel
                  key={template.id}
                  title={template.name}
                  action={!template.active && <Badge>Retired</Badge>}
                >
                  {template.description && (
                    <p className="mb-2 text-sm text-muted-foreground">{template.description}</p>
                  )}
                  <ul aria-label={`Activities of ${template.name}`} className="divide-y text-sm">
                    {template.activities.map((activity, index) => (
                      <li
                        key={activity.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{activity.title}</p>
                          <p className="text-muted-foreground">{scheduleText(activity)}</p>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Edit ${activity.title} in ${template.name}`}
                            onClick={() => setEditing({ kind: 'activity', template, index })}
                          >
                            Edit
                          </Button>
                          {template.activities.length > 1 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${activity.title} from ${template.name}`}
                              onClick={() => setEditing({ kind: 'remove', template, index })}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Add activity to ${template.name}`}
                      onClick={() => setEditing({ kind: 'activity', template, index: null })}
                    >
                      Add activity
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${template.active ? 'Retire' : 'Restore'} ${template.name}`}
                      onClick={() => setEditing({ kind: 'retire', template })}
                    >
                      {template.active ? 'Retire' : 'Restore'}
                    </Button>
                  </div>
                </Panel>
              ))}
            </div>
          )
        }
      </Loaded>
      {creating && (
        <EntityDialog
          title="New template"
          description="Name it and add its first activity."
          submitLabel="Create template"
          schema={newTemplateSchema}
          fields={[
            { name: 'name', label: 'Template name' },
            { name: 'description', label: 'Description' },
            ...activityFields,
          ]}
          defaults={{ name: '', description: '', ...activityDefaults() }}
          onSubmit={(body) => save('POST', '/care/templates', body, 'Template created.')}
          onClose={() => setCreating(false)}
        />
      )}
      {editing?.kind === 'activity' && (
        <EntityDialog
          title={editing.index === null ? 'Add care activity' : 'Edit care activity'}
          submitLabel="Save activity"
          schema={activityFormSchema}
          fields={activityFields}
          defaults={activityDefaults(
            editing.index === null ? undefined : editing.template.activities[editing.index],
          )}
          onSubmit={(values) => {
            const activities: unknown[] = bodyOf(editing.template).activities;
            return put(editing.template, {
              activities:
                editing.index === null
                  ? [...activities, values]
                  : activities.map((old, index) => (index === editing.index ? values : old)),
            });
          }}
          onClose={close}
        />
      )}
      {editing?.kind === 'remove' && (
        <ConfirmDialog
          title="Remove this activity?"
          description="Existing care plans are not affected."
          action="Remove"
          onConfirm={() =>
            put(editing.template, {
              activities: bodyOf(editing.template).activities.filter(
                (_, index) => index !== editing.index,
              ),
            })
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'retire' && (
        <ConfirmDialog
          title={`${editing.template.active ? 'Retire' : 'Restore'} ${editing.template.name}?`}
          description="Retired templates cannot start new plans."
          action="Confirm"
          onConfirm={() => put(editing.template, { active: !editing.template.active })}
          onClose={close}
        />
      )}
    </div>
  );
}

export default function CareTemplatesPage() {
  return (
    <RequireAccess anyOf={['care_plans.create']}>
      <Templates />
    </RequireAccess>
  );
}
