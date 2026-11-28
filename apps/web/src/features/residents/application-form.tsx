'use client';

import type { ApplicationSummary, EnquirySummary } from '@carenest/types';
import { createApplicationSchema, GENDERS } from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { send } from '@/lib/api';
import { choices, usePlaceFields } from './shared';

export const applicantFields: FieldConfig[] = [
  { name: 'firstName', label: 'First name' },
  { name: 'lastName', label: 'Last name' },
  { name: 'preferredName', label: 'Preferred name' },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  { name: 'gender', label: 'Gender', type: 'select', options: choices(GENDERS) },
  { name: 'nationalId', label: 'National identity number' },
  { name: 'preferredLanguage', label: 'Preferred language' },
];
export const careFields: FieldConfig[] = [
  { name: 'careRequirements', label: 'Care requirements', type: 'textarea' },
  { name: 'mobilityNeeds', label: 'Mobility needs', type: 'textarea' },
  { name: 'dietaryRequirements', label: 'Dietary requirements', type: 'textarea' },
];
export const contactPersonFields: FieldConfig[] = [
  { name: 'contactName', label: 'Contact person' },
  { name: 'contactRelationship', label: 'Their relationship' },
  { name: 'contactPhone', label: 'Contact phone', type: 'tel' },
  { name: 'contactEmail', label: 'Contact email', type: 'email' },
  { name: 'requestedStartOn', label: 'Requested start date', type: 'date' },
  { name: 'financialArrangement', label: 'Financial arrangement', type: 'textarea' },
];

/** Starts a draft with the essentials; the rest is completed on the application page. */
export function NewApplicationDialog({
  enquiry,
  onClose,
}: {
  enquiry?: EnquirySummary;
  onClose: () => void;
}) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const place = usePlaceFields();
  // The starting values depend on the facilities, so wait for them.
  if (!place.ready) return null;
  const [firstName = '', ...rest] = enquiry?.prospectiveName.split(' ') ?? [];
  return (
    <EntityDialog
      title="New application"
      description="Saved as a draft. You can complete it later."
      submitLabel="Save draft"
      schema={createApplicationSchema}
      fields={[
        ...place.fields,
        { name: 'firstName', label: 'First name' },
        { name: 'lastName', label: 'Last name' },
      ]}
      defaults={{
        ...place.defaults,
        ...(enquiry
          ? {
              facilityId: enquiry.facility.id,
              branchId: enquiry.branch?.id ?? place.defaults.branchId,
              enquiryId: enquiry.id,
              contactName: enquiry.contactName,
              contactRelationship: enquiry.relationship ?? '',
              contactPhone: enquiry.contactPhone ?? '',
              contactEmail: enquiry.contactEmail ?? '',
            }
          : {}),
        firstName,
        lastName: rest.join(' '),
      }}
      onSubmit={async (body) => {
        const created = await send<ApplicationSummary>('POST', '/admissions/applications', body);
        toast.success(`Application ${created.reference} saved.`);
        await queryClient.invalidateQueries({ queryKey: ['admissions/applications'] });
        await queryClient.invalidateQueries({ queryKey: ['admissions/enquiries'] });
        router.push(`${href('admissions')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}
