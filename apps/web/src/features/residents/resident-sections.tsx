'use client';

import type {
  CarerOption,
  ResidentContactDetail,
  ResidentDetail,
  TimelineEntry,
} from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  assignCarerSchema,
  CARE_ROLES,
  CONSENT_DECISIONS,
  CONSENT_TYPES,
  createContactSchema,
  recordConsentSchema,
  updateContactSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { History, Plus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { choices, formatDay, today } from './shared';

interface SectionProps {
  resident: ResidentDetail;
  /** The residency has ended, so nothing may be changed. */
  closed: boolean;
}

const contactFields: FieldConfig[] = [
  { name: 'name', label: 'Name' },
  { name: 'relationship', label: 'Relationship' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'isEmergency', label: 'Emergency contact', type: 'boolean', options: yesNo() },
  {
    name: 'isGuardian',
    label: 'Legal guardian or representative',
    type: 'boolean',
    options: yesNo(),
  },
  {
    name: 'legalAuthority',
    label: 'Legal authority',
    hint: 'For a guardian: for example a court order or power of attorney.',
  },
];

function yesNo() {
  return [
    { value: 'false', label: 'No' },
    { value: 'true', label: 'Yes' },
  ];
}

export function Contacts({ resident, closed }: SectionProps) {
  const { can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<ResidentContactDetail | 'new' | null>(null);
  const [removing, setRemoving] = useState<ResidentContactDetail | null>(null);
  const editable = can('residents.update') && !closed;
  const base = `/residents/${resident.id}/contacts`;
  return (
    <Panel
      title="Family and contacts"
      action={
        editable && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Add contact
          </Button>
        )
      }
    >
      {resident.contacts.length === 0 ? (
        <EmptyState icon={UserRound} title="No contacts recorded" />
      ) : (
        <ul aria-label="Contacts" className="divide-y">
          {resident.contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  {contact.name} · {contact.relationship}
                </p>
                <p className="text-muted-foreground break-words">
                  {[contact.phone, contact.email, contact.legalAuthority]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {contact.isEmergency && <Badge tone="warning">Emergency</Badge>}
                {contact.isGuardian && <Badge>Guardian</Badge>}
                {editable && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Edit ${contact.name}`}
                      onClick={() => setEditing(contact)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${contact.name}`}
                      onClick={() => setRemoving(contact)}
                    >
                      Remove
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <EntityDialog
          title={editing === 'new' ? 'Add contact' : 'Edit contact'}
          submitLabel="Save contact"
          schema={editing === 'new' ? createContactSchema : updateContactSchema}
          fields={contactFields}
          defaults={
            editing === 'new'
              ? {
                  name: '',
                  relationship: '',
                  phone: '',
                  email: '',
                  isEmergency: false,
                  isGuardian: false,
                  legalAuthority: '',
                }
              : {
                  name: editing.name,
                  relationship: editing.relationship,
                  phone: editing.phone ?? '',
                  email: editing.email ?? '',
                  isEmergency: editing.isEmergency,
                  isGuardian: editing.isGuardian,
                  legalAuthority: editing.legalAuthority ?? '',
                  version: editing.version,
                }
          }
          onSubmit={(body) =>
            editing === 'new'
              ? save('POST', base, body, 'Contact added.')
              : save('PATCH', `${base}/${editing.id}`, body, 'Contact saved.')
          }
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <ConfirmRemoval
          title={`Remove ${removing.name}?`}
          action="Remove contact"
          onConfirm={() =>
            save(
              'DELETE',
              `${base}/${removing.id}?version=${removing.version}`,
              undefined,
              'Contact removed.',
            )
          }
          onClose={() => setRemoving(null)}
        />
      )}
    </Panel>
  );
}

function ConfirmRemoval({
  title,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  action: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title={title}
      description="The record is kept in the history."
      action={action}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

export function Consents({ resident, closed }: SectionProps) {
  const { can } = useUser();
  const save = useSave();
  const [recording, setRecording] = useState(false);
  return (
    <Panel
      title="Consent"
      action={
        can('residents.update') &&
        !closed && (
          <Button size="sm" onClick={() => setRecording(true)}>
            <Plus aria-hidden />
            Record consent
          </Button>
        )
      }
    >
      {resident.consents.length === 0 ? (
        <EmptyState title="No consent decisions recorded" />
      ) : (
        <ul aria-label="Consent decisions" className="divide-y">
          {resident.consents.map((consent) => (
            <li key={consent.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium">{humanise(consent.type)}</p>
                <p className="text-muted-foreground break-words">
                  By {consent.givenBy}
                  {consent.relationship && ` (${consent.relationship})`} ·{' '}
                  {formatDay(consent.effectiveOn)} · recorded by {consent.recordedBy}
                </p>
                {consent.notes && <p className="text-muted-foreground">{consent.notes}</p>}
              </div>
              <div className="flex gap-2">
                <Badge tone={consent.decision === 'GRANTED' ? 'success' : 'danger'}>
                  {humanise(consent.decision)}
                </Badge>
                <Badge>{consent.current ? 'Current' : 'Earlier'}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
      {recording && (
        <EntityDialog
          title="Record consent"
          description="Records are permanent. A change of mind is recorded as a new decision."
          submitLabel="Record decision"
          schema={recordConsentSchema}
          fields={[
            { name: 'type', label: 'Consent to', type: 'select', options: choices(CONSENT_TYPES) },
            {
              name: 'decision',
              label: 'Decision',
              type: 'select',
              options: choices(CONSENT_DECISIONS),
            },
            { name: 'givenBy', label: 'Decided by' },
            { name: 'relationship', label: 'Relationship to the resident' },
            { name: 'effectiveOn', label: 'Date', type: 'date' },
            { name: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          defaults={{
            type: 'CARE',
            decision: 'GRANTED',
            givenBy: `${resident.firstName} ${resident.lastName}`,
            relationship: '',
            effectiveOn: today(),
            notes: '',
          }}
          onSubmit={(body) =>
            save('POST', `/residents/${resident.id}/consents`, body, 'Consent recorded.')
          }
          onClose={() => setRecording(false)}
        />
      )}
    </Panel>
  );
}

export function CareTeam({ resident, closed }: SectionProps) {
  const { can } = useUser();
  const save = useSave();
  const [assigning, setAssigning] = useState(false);
  const [ending, setEnding] = useState<ResidentDetail['assignments'][number] | null>(null);
  const editable = can('residents.assign_staff') && !closed;
  const carers = useQuery({
    queryKey: ['residents', resident.id, 'carers'],
    enabled: editable,
    queryFn: ({ signal }) => getData<CarerOption[]>(`/residents/${resident.id}/carers`, signal),
  });
  const holder: Record<string, string> = {
    PRIMARY_CAREGIVER: 'CAREGIVER',
    CAREGIVER: 'CAREGIVER',
    NURSE: 'NURSE',
    DOCTOR: 'DOCTOR',
    CARE_MANAGER: 'CARE_MANAGER',
    THERAPIST: 'PHYSIOTHERAPIST',
  };
  return (
    <Panel
      title="Care team"
      action={
        editable && (
          <Button size="sm" onClick={() => setAssigning(true)}>
            <Plus aria-hidden />
            Assign staff
          </Button>
        )
      }
    >
      {resident.assignments.length === 0 ? (
        <EmptyState title="Nobody is assigned" />
      ) : (
        <ul aria-label="Care team" className="divide-y">
          {resident.assignments.map((assignment) => (
            <li
              key={assignment.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <div className="text-sm">
                <p className="font-medium">{assignment.user.name}</p>
                <p className="text-muted-foreground">
                  {humanise(assignment.careRole)} · since {formatDateTime(assignment.startedAt)}
                </p>
              </div>
              {editable && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`End assignment of ${assignment.user.name}`}
                  onClick={() => setEnding(assignment)}
                >
                  End
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {assigning && (
        <EntityDialog
          title="Assign staff"
          description="Only people who hold the matching role at this facility are listed."
          submitLabel="Assign"
          schema={assignCarerSchema}
          fields={[
            {
              name: 'careRole',
              label: 'Care role',
              type: 'select',
              options: choices(CARE_ROLES),
              resets: ['userId'],
            },
            {
              name: 'userId',
              label: 'Staff member',
              type: 'select',
              placeholder: 'Choose a staff member',
              options: (values) =>
                (carers.data ?? [])
                  .filter((carer) => carer.role === holder[values.careRole as string])
                  .map((carer) => ({
                    value: carer.id,
                    label: `${carer.name} · ${roleLabel(carer.role)}`,
                  })),
            },
          ]}
          defaults={{ careRole: 'PRIMARY_CAREGIVER', userId: null }}
          onSubmit={(body) =>
            save('POST', `/residents/${resident.id}/assignments`, body, 'Staff member assigned.')
          }
          onClose={() => setAssigning(false)}
        />
      )}
      {ending && (
        <ConfirmRemoval
          title={`End the assignment of ${ending.user.name}?`}
          action="End assignment"
          onConfirm={() =>
            save(
              'DELETE',
              `/residents/${resident.id}/assignments/${ending.id}`,
              undefined,
              'Assignment ended.',
            )
          }
          onClose={() => setEnding(null)}
        />
      )}
    </Panel>
  );
}

export function Timeline({ residentId }: { residentId: string }) {
  const timeline = useQuery({
    queryKey: ['residents', residentId, 'timeline'],
    queryFn: ({ signal }) => getData<TimelineEntry[]>(`/residents/${residentId}/timeline`, signal),
  });
  return (
    <Panel title="Activity timeline">
      <Loaded query={timeline}>
        {(entries) =>
          entries.length === 0 ? (
            <EmptyState icon={History} title="Nothing has happened yet" />
          ) : (
            <ol aria-label="Timeline" className="divide-y">
              {entries.map((entry) => (
                <li key={entry.id} className="py-2.5 text-sm">
                  <p className="font-medium">{entry.title}</p>
                  <p className="text-muted-foreground break-words">
                    {[formatDateTime(entry.at), entry.actor, entry.detail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ol>
          )
        }
      </Loaded>
    </Panel>
  );
}
