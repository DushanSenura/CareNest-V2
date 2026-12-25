'use client';

import type { ComplianceEntry, TrainingRequirementEntry } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import { CREDENTIAL_KINDS, trainingRequirementSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

/** What the organization requires of its staff. */
export function RequirementsPanel() {
  const { user, can } = useUser();
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const [retiring, setRetiring] = useState<TrainingRequirementEntry | null>(null);
  const manages = can('training.manage') && !user.assignment.facility;
  const requirements = useQuery({
    queryKey: ['hr', 'training-requirements'],
    queryFn: ({ signal }) =>
      getData<TrainingRequirementEntry[]>('/hr/training-requirements', signal),
  });
  return (
    <Panel
      title="Mandatory requirements"
      action={
        manages && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add requirement
          </Button>
        )
      }
    >
      <Loaded query={requirements}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing is required yet" />
          ) : (
            <ul aria-label="Mandatory requirements" className="divide-y text-sm">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-muted-foreground">
                      {humanise(item.kind)} · {item.jobTitle ?? 'Every job title'}
                    </p>
                  </div>
                  {manages && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Remove requirement: ${item.name}`}
                      onClick={() => setRetiring(item)}
                    >
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {adding && (
        <EntityDialog
          title="Add requirement"
          description="A record meets it when the type and name match and it is current and verified."
          submitLabel="Save requirement"
          schema={trainingRequirementSchema}
          fields={[
            { name: 'kind', label: 'Type', type: 'select', options: choices(CREDENTIAL_KINDS) },
            { name: 'name', label: 'Name' },
            { name: 'jobTitle', label: 'Job title, or leave empty for everyone' },
          ]}
          defaults={{ kind: 'TRAINING', name: '', jobTitle: '' }}
          onSubmit={(body) => save('POST', '/hr/training-requirements', body, 'Requirement added.')}
          onClose={() => setAdding(false)}
        />
      )}
      {retiring && (
        <ConfirmDialog
          title="Remove requirement?"
          description={`${retiring.name} will no longer be checked. Training records are kept.`}
          action="Remove requirement"
          onConfirm={() =>
            save(
              'POST',
              `/hr/training-requirements/${retiring.id}/removal`,
              undefined,
              'Requirement removed.',
            )
          }
          onClose={() => setRetiring(null)}
        />
      )}
    </Panel>
  );
}

export function ComplianceList() {
  return (
    <ResourceList<ComplianceEntry>
      title="Outstanding requirements"
      headingLevel="h2"
      path="hr/training-requirements/compliance"
      searchLabel="Search by name"
      renderItem={(item) => (
        <article className="grid w-full gap-1.5 text-sm">
          <p className="font-medium">
            {item.employee.name} · {item.jobTitle}
          </p>
          <ul aria-label={`Outstanding for ${item.employee.name}`} className="flex flex-wrap gap-2">
            {item.gaps.map((gap) => (
              <li key={gap.requirementId}>
                <Badge tone={gap.state === 'UNVERIFIED' ? 'warning' : 'danger'}>
                  {gap.name}: {humanise(gap.state)}
                </Badge>
              </li>
            ))}
          </ul>
        </article>
      )}
    />
  );
}
