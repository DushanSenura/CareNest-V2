'use client';

import type { IncidentSummary } from '@carenest/types';
import {
  createIncidentSchema,
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
} from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { localNow, type ResidentRef, State, toInstant } from '@/features/clinical/shared';
import { choices, FilterSelect } from '@/features/residents/shared';
import { send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { useSafetyFields } from './shared';

/** The form holds a local time; the shared schema receives the instant it stands for. */
const formSchema = z
  .object({
    facilityId: z.string({ error: 'Choose a facility' }).min(1, 'Choose a facility'),
    branchId: z.string().nullable(),
    residentId: z.string().nullable(),
    category: z.string({ error: 'Choose one' }).min(1, 'Choose one'),
    severity: z.string({ error: 'Choose one' }).min(1, 'Choose one'),
    occurredAt: z.string().min(1, 'Enter a date and time'),
    location: z.string(),
    description: z.string(),
    immediateAction: z.string(),
  })
  .transform((values) => ({
    ...values,
    occurredAt: values.occurredAt && toInstant(values.occurredAt),
  }))
  .superRefine((values, context) => {
    for (const issue of createIncidentSchema.safeParse(values).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

function ReportDialog({ residentId, onClose }: { residentId?: string; onClose: () => void }) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const place = useSafetyFields(residentId);
  const [now] = useState(localNow);
  if (!place.ready) return null;
  return (
    <EntityDialog
      title="Report an incident"
      description="What is reported cannot be edited later; add notes instead. For immediate help, raise an emergency alert and call."
      submitLabel="Submit report"
      schema={formSchema}
      fields={[
        ...place.fields,
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          placeholder: 'Choose one',
          options: choices(INCIDENT_CATEGORIES),
        },
        {
          name: 'severity',
          label: 'Severity',
          type: 'select',
          placeholder: 'Choose one',
          options: choices(INCIDENT_SEVERITIES),
        },
        { name: 'occurredAt', label: 'When it happened', type: 'datetime-local' },
        { name: 'location', label: 'Where it happened' },
        { name: 'description', label: 'What happened', type: 'textarea' },
        { name: 'immediateAction', label: 'What was done immediately', type: 'textarea' },
      ]}
      defaults={{
        ...place.defaults,
        category: null,
        severity: null,
        occurredAt: now,
        location: '',
        description: '',
        immediateAction: '',
      }}
      onSubmit={async (body) => {
        const created = await send<{ id: string; reference: string }>('POST', '/incidents', body);
        toast.success(`Incident ${created.reference} reported.`);
        await queryClient.invalidateQueries({ queryKey: ['incidents'] });
        router.push(`${href('incidents')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}

export function IncidentsList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <ResourceList<IncidentSummary>
        title="Incidents"
        headingLevel={headingLevel}
        path="incidents"
        searchLabel="Search by reference, place or resident"
        filters={{ status, category, residentId: resident?.id }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(INCIDENT_STATUSES)}
            />
            <FilterSelect
              label="Category"
              value={category}
              onChange={setCategory}
              all="Any category"
              options={choices(INCIDENT_CATEGORIES)}
            />
          </div>
        }
        create={
          can('incidents.create')
            ? { label: 'Report incident', onClick: () => setReporting(true) }
            : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('incidents')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.reference} · {humanise(item.category)}
              </Link>
              <p className="text-muted-foreground">
                {item.resident ? `${item.resident.name} · ` : ''}
                {item.location} · {item.facility.name} · {formatDateTime(item.occurredAt)} ·
                reported by {item.reportedBy}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              <State value={item.severity} />
              <State value={item.status} />
            </span>
          </div>
        )}
      />
      {reporting && <ReportDialog residentId={resident?.id} onClose={() => setReporting(false)} />}
    </>
  );
}
