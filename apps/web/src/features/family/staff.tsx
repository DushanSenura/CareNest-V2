'use client';

import type {
  FamilyLinkEntry,
  FamilyLinkResult,
  FamilyOptions,
  FamilyUpdateEntry,
  Named,
  ShareableDocument,
} from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, EmptyState, SelectField } from '@carenest/ui';
import {
  createFamilyLinkSchema,
  createFamilyUpdateSchema,
  editFamilyUpdateSchema,
  FAMILY_BASES,
  FAMILY_SCOPES,
  FAMILY_UPDATE_KINDS,
  revokeFamilyLinkSchema,
  updateFamilyLinkSchema,
  withdrawFamilyUpdateSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

const BASIS_LABELS = {
  RESIDENT_CONSENT: 'The resident’s consent',
  LEGAL_AUTHORITY: 'Legal authority',
};

const basisFields: FieldConfig[] = [
  { name: 'relationship', label: 'Relationship to the resident' },
  {
    name: 'basis',
    label: 'Access is based on',
    type: 'select',
    options: FAMILY_BASES.map((value) => ({ value, label: BASIS_LABELS[value] })),
  },
  {
    name: 'basisNote',
    label: 'Legal authority or note',
    hint: 'Required for legal authority, for example the document that grants it.',
  },
  { name: 'scopes', label: 'What may be shared', type: 'checks', options: choices(FAMILY_SCOPES) },
  { name: 'expiresOn', label: 'Access ends after', type: 'date', hint: 'Leave empty for no end.' },
];

const basisShape = {
  relationship: z.string(),
  basis: z.string().nullable(),
  basisNote: z.string(),
  scopes: z.array(z.string()),
  expiresOn: z.string(),
};

export interface NewLinkPerson {
  firstName: string;
  lastName: string;
  email: string;
  relationship: string;
}

export function NewLink({
  residentId,
  person,
  onCreated,
  onClose,
}: {
  /** Given when the resident is already settled, as on a registration. */
  residentId?: string;
  person?: NewLinkPerson;
  onCreated: (password: string) => void;
  onClose: () => void;
}) {
  const save = useSave();
  const options = useRecords<FamilyOptions>('family-access/options');
  if (!options.data) return null;
  const { residents, accounts } = options.data;
  const toBody = (v: Record<string, unknown>) =>
    v.userId ? { ...v, email: null, firstName: null, lastName: null } : v;
  return (
    <EntityDialog
      title="Give a family member access"
      description="Record the resident’s consent to information sharing first, unless legal authority applies."
      submitLabel="Give access"
      schema={formSchema(
        {
          residentId: z.string().nullable(),
          userId: z.string().nullable(),
          firstName: z.string(),
          lastName: z.string(),
          email: z.string(),
          ...basisShape,
        },
        createFamilyLinkSchema,
        toBody,
      )}
      fields={[
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Choose a resident',
          hidden: () => !!residentId,
          options: residents.map((r) => ({
            value: r.id,
            label: r.sharingConsent ? r.name : `${r.name} (no sharing consent recorded)`,
          })),
        },
        {
          name: 'userId',
          label: 'Family account',
          type: 'select',
          placeholder: 'A new account',
          options: accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.email}` })),
        },
        { name: 'firstName', label: 'First name', hidden: (v) => !!v.userId },
        { name: 'lastName', label: 'Last name', hidden: (v) => !!v.userId },
        { name: 'email', label: 'Email', type: 'email', hidden: (v) => !!v.userId },
        ...basisFields,
      ]}
      defaults={{
        residentId: residentId ?? null,
        userId: null,
        firstName: person?.firstName ?? '',
        lastName: person?.lastName ?? '',
        email: person?.email ?? '',
        relationship: person?.relationship ?? '',
        basis: 'RESIDENT_CONSENT',
        basisNote: '',
        scopes: ['WELLBEING', 'VISITS'],
        expiresOn: '',
      }}
      onSubmit={async (values) => {
        const result = (await save(
          'POST',
          '/family-access/links',
          toBody(values as Record<string, unknown>),
          'Access given.',
        )) as FamilyLinkResult;
        if (result.temporaryPassword) onCreated(result.temporaryPassword);
      }}
      onClose={onClose}
    />
  );
}

function EditLink({ link, onClose }: { link: FamilyLinkEntry; onClose: () => void }) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: link.version });
  return (
    <EntityDialog
      title={`Change access: ${link.account.name}`}
      description={`For ${link.resident.name}`}
      submitLabel="Save changes"
      schema={formSchema(basisShape, updateFamilyLinkSchema, toBody)}
      fields={basisFields}
      defaults={{
        relationship: link.relationship,
        basis: link.basis,
        basisNote: link.basisNote ?? '',
        scopes: link.scopes,
        expiresOn: link.expiresOn ?? '',
      }}
      onSubmit={(values) =>
        save(
          'PUT',
          `/family-access/links/${link.id}`,
          toBody(values as Record<string, unknown>),
          'Access changed.',
        )
      }
      onClose={onClose}
    />
  );
}

function RevokeLink({ link, onClose }: { link: FamilyLinkEntry; onClose: () => void }) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: link.version });
  return (
    <EntityDialog
      title={`Revoke access: ${link.account.name}`}
      description={`They will no longer see anything about ${link.resident.name}.`}
      submitLabel="Revoke access"
      schema={formSchema({ reason: z.string() }, revokeFamilyLinkSchema, toBody)}
      fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
      defaults={{ reason: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/family-access/links/${link.id}/revocation`,
          toBody(values as Record<string, unknown>),
          'Access revoked.',
        )
      }
      onClose={onClose}
    />
  );
}

export function FamilyAccessAdmin() {
  const [creating, setCreating] = useState(false);
  const [password, setPassword] = useState('');
  const [editing, setEditing] = useState<FamilyLinkEntry | null>(null);
  const [revoking, setRevoking] = useState<FamilyLinkEntry | null>(null);
  return (
    <>
      <ResourceList<FamilyLinkEntry>
        title="Family access"
        path="family-access/links"
        searchLabel="Search by family member or resident"
        create={{ label: 'Give access', onClick: () => setCreating(true) }}
        renderItem={(link) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {link.account.name} → {link.resident.name}
              </p>
              <p className="break-all text-muted-foreground">
                {link.account.email} · {link.relationship} · {BASIS_LABELS[link.basis]}
              </p>
              <p className="text-muted-foreground">{link.scopes.map(humanise).join(', ')}</p>
              {link.expiresOn && (
                <p className="text-muted-foreground">Access ends after {link.expiresOn}</p>
              )}
              {link.revoked && (
                <p className="text-muted-foreground">
                  Revoked by {link.revoked.by}, {formatDateTime(link.revoked.at)}:{' '}
                  {link.revoked.reason}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {link.status === 'ACTIVE' && link.expired ? (
                <Badge tone="warning">Expired</Badge>
              ) : link.status === 'ACTIVE' && !link.effective ? (
                <Badge tone="warning">Consent not in force</Badge>
              ) : (
                <State value={link.status} />
              )}
              {link.status === 'ACTIVE' && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Change access of ${link.account.email}`}
                    onClick={() => setEditing(link)}
                  >
                    Change
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Revoke access of ${link.account.email}`}
                    onClick={() => setRevoking(link)}
                  >
                    Revoke
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      />
      {creating && <NewLink onCreated={setPassword} onClose={() => setCreating(false)} />}
      {editing && <EditLink link={editing} onClose={() => setEditing(null)} />}
      {revoking && <RevokeLink link={revoking} onClose={() => setRevoking(null)} />}
      {password && (
        <Dialog open onOpenChange={(open) => !open && setPassword('')}>
          <DialogContent
            title="New family account"
            description="This temporary password is shown only now."
          >
            <div className="grid gap-4">
              <Alert>
                Give it to the family member in person or by telephone. They must replace it when
                they first sign in.
              </Alert>
              <p className="rounded-lg border p-3 font-mono text-lg break-all">{password}</p>
              <div className="flex justify-end">
                <Button onClick={() => setPassword('')}>Done</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function usePhotographs(residentId: string | null) {
  return useRecords<{ id: string; title: string }[]>(
    `family-access/residents/${residentId}/photographs`,
    !!residentId,
  );
}

function UpdateDialog({
  update,
  onClose,
}: {
  update: FamilyUpdateEntry | null;
  onClose: () => void;
}) {
  const save = useSave();
  const residents = useRecords<Named[]>('family-access/residents');
  const [chosen, setChosen] = useState<string | null>(update?.resident.id ?? null);
  const photographs = usePhotographs(chosen);
  const toBody = (v: Record<string, unknown>) => ({
    ...v,
    documentId: v.kind === 'PHOTOS' ? v.documentId : null,
    ...(update ? { version: update.version } : {}),
  });
  if (!residents.data) return null;
  const fields: FieldConfig[] = [
    ...(update
      ? []
      : [
          {
            name: 'residentId',
            label: 'Resident',
            type: 'select' as const,
            placeholder: 'Choose a resident',
            options: residents.data.map((r) => ({ value: r.id, label: r.name })),
            resets: ['documentId'],
          },
        ]),
    {
      name: 'kind',
      label: 'Kind of update',
      type: 'select',
      options: choices(FAMILY_UPDATE_KINDS),
      hint: 'A health update must be published by a nurse or doctor.',
    },
    {
      name: 'documentId',
      label: 'Photograph',
      type: 'select',
      placeholder: 'Choose a photograph',
      hint: 'Only residents who consented to photographs have any to choose.',
      options: (photographs.data ?? []).map((p) => ({ value: p.id, label: p.title })),
      hidden: (v) => v.kind !== 'PHOTOS',
    },
    { name: 'title', label: 'Title' },
    {
      name: 'body',
      label: 'What the family will read',
      type: 'textarea',
      hint: 'Write for the family. Do not copy clinical notes.',
    },
  ];
  const shape = {
    kind: z.string().nullable(),
    documentId: z.string().nullable(),
    title: z.string(),
    body: z.string(),
  };
  return (
    <EntityDialog
      title={update ? 'Edit draft update' : 'Write a family update'}
      description="Another person publishes it before the family can see it."
      submitLabel="Save draft"
      schema={
        update
          ? formSchema(shape, editFamilyUpdateSchema, toBody)
          : formSchema(
              { residentId: z.string().nullable(), ...shape },
              createFamilyUpdateSchema,
              toBody,
            )
      }
      fields={fields}
      defaults={{
        ...(update ? {} : { residentId: null }),
        kind: update?.kind ?? 'WELLBEING',
        documentId: update?.photo?.documentId ?? null,
        title: update?.title ?? '',
        body: update?.body ?? '',
      }}
      onValuesChange={(values) => {
        if (!update && values.residentId !== chosen) setChosen(values.residentId as string);
      }}
      onSubmit={(values) =>
        save(
          update ? 'PUT' : 'POST',
          update ? `/family-access/updates/${update.id}` : '/family-access/updates',
          toBody(values as Record<string, unknown>),
          'Draft saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function Withdraw({ update, onClose }: { update: FamilyUpdateEntry; onClose: () => void }) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: update.version });
  return (
    <EntityDialog
      title={`Withdraw: ${update.title}`}
      description="The family will no longer see it."
      submitLabel="Withdraw update"
      schema={formSchema({ note: z.string() }, withdrawFamilyUpdateSchema, toBody)}
      fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
      defaults={{ note: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/family-access/updates/${update.id}/withdrawal`,
          toBody(values as Record<string, unknown>),
          'Update withdrawn.',
        )
      }
      onClose={onClose}
    />
  );
}

function Updates() {
  const { can } = useUser();
  const [status, setStatus] = useState('');
  const [writing, setWriting] = useState<{ update: FamilyUpdateEntry | null } | null>(null);
  const [withdrawing, setWithdrawing] = useState<FamilyUpdateEntry | null>(null);
  const publisher = can('family_updates.publish');
  return (
    <>
      <ResourceList<FamilyUpdateEntry>
        title="Updates"
        headingLevel="h2"
        path="family-access/updates"
        searchLabel="Search by title"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(['DRAFT', 'PUBLISHED', 'WITHDRAWN'])}
          />
        }
        create={
          can('family_updates.write')
            ? { label: 'Write update', onClick: () => setWriting({ update: null }) }
            : undefined
        }
        renderItem={(update) => (
          <>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{update.title}</p>
              <p className="text-muted-foreground">
                {update.resident.name} · {humanise(update.kind)} · by {update.author}
                {update.publishedBy ? ` · published by ${update.publishedBy}` : ''}
              </p>
              <p className="whitespace-pre-line">{update.body}</p>
              {update.withdrawnNote && (
                <p className="text-muted-foreground">Withdrawn: {update.withdrawnNote}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <State value={update.status} />
              {update.status === 'DRAFT' && update.authoredByMe && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit: ${update.title}`}
                  onClick={() => setWriting({ update })}
                >
                  Edit
                </Button>
              )}
              {update.status === 'DRAFT' && publisher && !update.authoredByMe && (
                <ActionButton
                  label="Publish"
                  name={update.title}
                  path={`/family-access/updates/${update.id}/publication`}
                  body={{ version: update.version }}
                  message="Update published."
                />
              )}
              {update.status !== 'WITHDRAWN' &&
                (publisher || (update.authoredByMe && update.status === 'DRAFT')) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Withdraw: ${update.title}`}
                    onClick={() => setWithdrawing(update)}
                  >
                    Withdraw
                  </Button>
                )}
            </div>
          </>
        )}
      />
      {writing && <UpdateDialog update={writing.update} onClose={() => setWriting(null)} />}
      {withdrawing && <Withdraw update={withdrawing} onClose={() => setWithdrawing(null)} />}
    </>
  );
}

function DocumentSharing() {
  const residents = useRecords<Named[]>('family-access/residents');
  const [residentId, setResidentId] = useState('');
  const documents = useRecords<ShareableDocument[]>(
    `family-access/residents/${residentId}/documents`,
    !!residentId,
  );
  return (
    <Panel title="Documents shared with families">
      <div className="grid gap-4">
        <SelectField
          label="Resident"
          value={residentId}
          onChange={(event) => setResidentId(event.target.value)}
        >
          <option value="">Choose a resident</option>
          {(residents.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
        {residentId && (
          <Loaded query={documents}>
            {(rows) =>
              rows.length === 0 ? (
                <EmptyState title="This resident has no documents you can share" />
              ) : (
                <ul aria-label="Resident documents" className="divide-y text-sm">
                  {rows.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="font-medium">{row.title}</p>
                        <p className="text-muted-foreground">
                          {humanise(row.category)}
                          {row.shared
                            ? ` · shared by ${row.shared.by}, ${formatDateTime(row.shared.at)}`
                            : ' · not shared'}
                        </p>
                      </div>
                      <ActionButton
                        label={row.shared ? 'Stop sharing' : 'Share'}
                        name={row.title}
                        path={`/family-access/documents/${row.id}/${row.shared ? 'unshare' : 'share'}`}
                        message={row.shared ? 'Sharing stopped.' : 'Document shared.'}
                      />
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        )}
      </div>
    </Panel>
  );
}

export function FamilyUpdates() {
  const { can } = useUser();
  const sharer = can('family_updates.publish') || can('family_access.manage');
  const writer = can('family_updates.write') || can('family_updates.publish');
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Family updates"
        description="What families are told and given. Nothing is visible until it is published or shared."
      />
      <Tabs
        label="Family updates"
        tabs={[
          ...(writer ? [{ key: 'updates', label: 'Updates', content: <Updates /> }] : []),
          ...(sharer
            ? [{ key: 'documents', label: 'Shared documents', content: <DocumentSharing /> }]
            : []),
        ]}
      />
    </div>
  );
}
