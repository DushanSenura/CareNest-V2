'use client';

import type { EnquirySummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { createEnquirySchema, ENQUIRY_STATUSES, updateEnquirySchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { NewApplicationDialog } from '@/features/residents/application-form';
import {
  choices,
  EnquiryBadge,
  FilterSelect,
  placeName,
  usePlaceFields,
} from '@/features/residents/shared';
import { usePageParams } from '@/hooks/use-new-param';
import { formatDateTime } from '@/lib/format';

const fields: FieldConfig[] = [
  { name: 'prospectiveName', label: 'Name of the prospective resident' },
  { name: 'contactName', label: 'Person enquiring' },
  { name: 'relationship', label: 'Their relationship' },
  { name: 'contactPhone', label: 'Phone', type: 'tel' },
  { name: 'contactEmail', label: 'Email', type: 'email' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
];

function Enquiries() {
  const { can, href } = useUser();
  const save = useSave();
  const params = usePageParams();
  const place = usePlaceFields();
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<EnquirySummary | 'new' | null>(null);
  const [converting, setConverting] = useState<EnquirySummary | null>(null);
  const editable = can('admission_enquiries.manage');
  const editing = params.creating === 'enquiry' && editable ? 'new' : selected;
  const close = () => {
    setSelected(null);
    if (params.creating) params.clear();
  };

  return (
    <>
      <ResourceList<EnquirySummary>
        title="Admission enquiries"
        path="admissions/enquiries"
        searchLabel="Search by name or reference"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(ENQUIRY_STATUSES)}
          />
        }
        create={editable ? { label: 'New enquiry', onClick: () => setSelected('new') } : undefined}
        renderItem={(enquiry) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{enquiry.prospectiveName}</p>
              <p className="text-muted-foreground break-words">
                {enquiry.reference} · {placeName(enquiry)}
              </p>
              <p className="text-muted-foreground break-words">
                {[enquiry.contactName, enquiry.contactPhone, enquiry.contactEmail]
                  .filter(Boolean)
                  .join(' · ')}{' '}
                · {formatDateTime(enquiry.createdAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <EnquiryBadge status={enquiry.status} />
              {editable && enquiry.status !== 'CONVERTED' && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Update ${enquiry.reference}`}
                  onClick={() => setSelected(enquiry)}
                >
                  Update
                </Button>
              )}
              {can('admissions.create') &&
                (enquiry.status === 'OPEN' || enquiry.status === 'FOLLOW_UP') && (
                  <Button
                    size="sm"
                    aria-label={`Start application for ${enquiry.reference}`}
                    onClick={() => setConverting(enquiry)}
                  >
                    Start application
                  </Button>
                )}
              {enquiry.applicationId && can('admissions.read') && (
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`${href('admissions')}/${enquiry.applicationId}`}
                    aria-label={`Open application of ${enquiry.reference}`}
                  >
                    Application
                  </Link>
                </Button>
              )}
            </div>
          </>
        )}
      />
      {editing === 'new' && place.ready && (
        <EntityDialog
          title="New enquiry"
          submitLabel="Save enquiry"
          schema={createEnquirySchema}
          fields={[...place.fields, ...fields]}
          defaults={{
            ...place.defaults,
            prospectiveName: '',
            contactName: '',
            relationship: '',
            contactPhone: '',
            contactEmail: '',
            notes: '',
          }}
          onSubmit={(body) => save('POST', '/admissions/enquiries', body, 'Enquiry saved.')}
          onClose={close}
        />
      )}
      {editing && editing !== 'new' && (
        <EntityDialog
          title={`Update ${editing.reference}`}
          submitLabel="Save changes"
          schema={updateEnquirySchema}
          fields={[
            {
              name: 'status',
              label: 'Status',
              type: 'select',
              options: choices(['OPEN', 'FOLLOW_UP', 'CLOSED']),
            },
            ...fields,
          ]}
          defaults={{
            status: editing.status,
            prospectiveName: editing.prospectiveName,
            contactName: editing.contactName,
            relationship: editing.relationship ?? '',
            contactPhone: editing.contactPhone ?? '',
            contactEmail: editing.contactEmail ?? '',
            notes: editing.notes ?? '',
            version: editing.version,
          }}
          onSubmit={(body) =>
            save('PATCH', `/admissions/enquiries/${editing.id}`, body, 'Enquiry saved.')
          }
          onClose={close}
        />
      )}
      {converting && (
        <NewApplicationDialog enquiry={converting} onClose={() => setConverting(null)} />
      )}
    </>
  );
}

export default function EnquiriesPage() {
  return (
    <RequireAccess anyOf={['admissions.read', 'admission_enquiries.manage']}>
      <Enquiries />
    </RequireAccess>
  );
}
