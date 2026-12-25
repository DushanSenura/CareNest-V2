'use client';

import type { CredentialEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  createCredentialSchema,
  CREDENTIAL_KINDS,
  CREDENTIAL_STATUSES,
  updateCredentialSchema,
} from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay } from '@/features/residents/shared';
import { errorMessage } from '@/lib/api';
import { humanise } from '@/lib/format';
import { useEmployeeField } from './shared';

export const credentialText = (item: CredentialEntry) =>
  [
    humanise(item.kind),
    item.issuer,
    item.completedOn && `completed ${formatDay(item.completedOn)}`,
    item.expiresOn && `expires ${formatDay(item.expiresOn)}`,
    item.reference,
    item.verified && `verified by ${item.verified.by}`,
  ]
    .filter(Boolean)
    .join(' · ');

function CredentialDialog({
  employeeId,
  editing,
  onClose,
}: {
  employeeId?: string;
  editing?: CredentialEntry;
  onClose: () => void;
}) {
  const { can } = useUser();
  const save = useSave();
  const employee = useEmployeeField(editing?.employee.id ?? employeeId);
  if (!employee.ready) return null;
  const kinds = CREDENTIAL_KINDS.filter((kind) =>
    can(kind === 'TRAINING' || kind === 'COMPETENCY' ? 'training.manage' : 'certifications.manage'),
  );
  const fields: FieldConfig[] = [
    { name: 'name', label: 'Name' },
    { name: 'status', label: 'Status', type: 'select', options: choices(CREDENTIAL_STATUSES) },
    { name: 'issuer', label: 'Issued or run by' },
    { name: 'reference', label: 'Reference number' },
    { name: 'completedOn', label: 'Completed on', type: 'date' },
    { name: 'expiresOn', label: 'Expires on', type: 'date' },
    { name: 'note', label: 'Note', type: 'textarea' },
  ];
  const values = {
    name: editing?.name ?? '',
    status: editing?.status ?? 'COMPLETED',
    issuer: editing?.issuer ?? '',
    reference: editing?.reference ?? '',
    completedOn: editing?.completedOn ?? '',
    expiresOn: editing?.expiresOn ?? '',
    note: editing?.note ?? '',
    documentId: editing?.documentId ?? null,
  };
  return editing ? (
    <EntityDialog
      title={`Edit: ${editing.name}`}
      submitLabel="Save record"
      schema={updateCredentialSchema}
      fields={fields}
      defaults={{ ...values, version: editing.version }}
      onSubmit={(body) => save('PATCH', `/hr/credentials/${editing.id}`, body, 'Record saved.')}
      onClose={onClose}
    />
  ) : (
    <EntityDialog
      title="Add training or credential"
      submitLabel="Save record"
      schema={createCredentialSchema}
      fields={[
        ...employee.field,
        { name: 'kind', label: 'Type', type: 'select', options: choices(kinds) },
        ...fields,
      ]}
      defaults={{ ...employee.defaults, kind: kinds[0], ...values }}
      onSubmit={(body) => save('POST', '/hr/credentials', body, 'Record added.')}
      onClose={onClose}
    />
  );
}

export function CredentialsList({
  employeeId,
  headingLevel,
  title = 'Training and certifications',
}: {
  employeeId?: string;
  headingLevel?: 'h1' | 'h2';
  title?: string;
}) {
  const { user } = useUser();
  const save = useSave();
  const verify = useMutation({
    mutationFn: (item: CredentialEntry) =>
      save(
        'POST',
        `/hr/credentials/${item.id}/verification`,
        { version: item.version },
        'Record verified.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const [kind, setKind] = useState('');
  const [expiry, setExpiry] = useState('');
  const [dialog, setDialog] = useState<'new' | CredentialEntry | null>(null);
  return (
    <>
      <ResourceList<CredentialEntry>
        title={title}
        headingLevel={headingLevel}
        path="hr/credentials"
        searchLabel="Search by name or employee"
        filters={{ employeeId, kind, expiry }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Type"
              value={kind}
              onChange={setKind}
              all="Every type"
              options={choices(CREDENTIAL_KINDS)}
            />
            <FilterSelect
              label="Expiry"
              value={expiry}
              onChange={setExpiry}
              all="Any expiry"
              options={[
                { value: 'expiring', label: 'Expiring within 60 days' },
                { value: 'expired', label: 'Expired' },
              ]}
            />
          </div>
        }
        create={{ label: 'Add record', onClick: () => setDialog('new') }}
        renderItem={(item) => (
          <article className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {item.name}
                {!employeeId && ` · ${item.employee.name}`}
              </p>
              <p className="text-muted-foreground">{credentialText(item)}</p>
            </div>
            <span className="flex flex-wrap items-center gap-2">
              {(item.expiry === 'EXPIRING' || item.expiry === 'EXPIRED') && (
                <State value={item.expiry} />
              )}
              <State
                value={item.status === 'COMPLETED' ? 'OK' : 'UPCOMING'}
                label={humanise(item.status)}
              />
              {item.verified && <Badge tone="success">Verified</Badge>}
              {item.status === 'COMPLETED' &&
                !item.verified &&
                item.employee.name !== `${user.firstName} ${user.lastName}` && (
                  <Button
                    size="sm"
                    aria-label={`Verify: ${item.name}, ${item.employee.name}`}
                    disabled={verify.isPending}
                    onClick={() => verify.mutate(item)}
                  >
                    Verify
                  </Button>
                )}
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Edit: ${item.name}, ${item.employee.name}`}
                onClick={() => setDialog(item)}
              >
                Edit
              </Button>
            </span>
          </article>
        )}
      />
      {dialog && (
        <CredentialDialog
          employeeId={employeeId}
          editing={dialog === 'new' ? undefined : dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
