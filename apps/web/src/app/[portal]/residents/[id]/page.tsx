'use client';

import type { ResidentDetail, ResidentStatus } from '@carenest/types';
import { Alert, Button } from '@carenest/ui';
import {
  changeStatusSchema,
  dischargeResidentSchema,
  GENDERS,
  transferResidentSchema,
  updateResidentSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Siren } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { Tabs, type Tab } from '@/components/navigation/tabs';
import { ResidentAccommodationPanel } from '@/features/accommodation/resident-accommodation';
import {
  ResidentAssessments,
  ResidentCareRecords,
  ResidentPlans,
} from '@/features/care/resident-care';
import { RequireAccess } from '@/features/auth/require-access';
import { ResidentDailyReports } from '@/features/daily-reports/resident-panel';
import { useUser } from '@/features/auth/session';
import { ResidentPhoto } from '@/features/residents/photo';
import { ResidentActivation } from '@/features/residents/activation';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { AllergiesPanel, ResidentAllergyNotice } from '@/features/clinical/allergies';
import { HealthTimeline } from '@/features/clinical/health-timeline';
import { LabsList } from '@/features/clinical/labs';
import { RecordsList } from '@/features/clinical/records-list';
import { CLINICAL_READ } from '@/features/clinical/shared';
import { VitalsList } from '@/features/clinical/vitals';
import { EngagementProfilePanel } from '@/features/engagement/activities';
import { ResidentNutrition } from '@/features/meals/nutrition-record';
import { InvoicesList } from '@/features/finance/billing';
import { RaiseAlertDialog } from '@/features/incidents/emergencies';
import { AdministrationsList } from '@/features/medication/administration';
import { PrescriptionsList } from '@/features/medication/prescriptions';
import { IncidentsList } from '@/features/incidents/incidents';
import { EquipmentList } from '@/features/rehab/equipment';
import { RehabPlansList } from '@/features/rehab/plans';
import { SessionsList } from '@/features/rehab/sessions';
import { AppointmentsList } from '@/features/schedule/appointments';
import { DocumentsPanel } from '@/features/residents/documents-panel';
import { RegistrationRecord } from '@/features/residents/registration/record';
import { CareTeam, Consents, Contacts, Timeline } from '@/features/residents/resident-sections';
import {
  choices,
  Facts,
  formatDay,
  placeName,
  ResidentBadge,
  today,
  usePlaceFields,
} from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

/** Mirrors the server's lifecycle rules; the server decides. */
const NEXT: Partial<Record<ResidentStatus, ResidentStatus[]>> = {
  ACTIVE: ['TEMPORARILY_ABSENT', 'HOSPITALIZED', 'TRANSFERRED', 'DECEASED'],
  TEMPORARILY_ABSENT: ['ACTIVE', 'HOSPITALIZED', 'TRANSFERRED', 'DECEASED'],
  HOSPITALIZED: ['ACTIVE', 'TEMPORARILY_ABSENT', 'TRANSFERRED', 'DECEASED'],
  TRANSFERRED: ['ARCHIVED'],
  DISCHARGED: ['ARCHIVED'],
  DECEASED: ['ARCHIVED'],
};
const ENDED: ResidentStatus[] = ['TRANSFERRED', 'DISCHARGED', 'DECEASED', 'ARCHIVED'];

function Actions({ resident }: { resident: ResidentDetail }) {
  const { can } = useUser();
  const save = useSave();
  const place = usePlaceFields();
  const [open, setOpen] = useState<'edit' | 'status' | 'transfer' | 'discharge' | null>(null);
  const next = NEXT[resident.status] ?? [];
  const present = ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'].includes(resident.status);
  const base = `/residents/${resident.id}`;
  const close = () => setOpen(null);
  const { version } = resident;
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {can('residents.update') && (
        <Button variant="secondary" onClick={() => setOpen('edit')}>
          Edit details
        </Button>
      )}
      {can('residents.change_status') && (
        <>
          {next.length > 0 && (
            <Button variant="secondary" onClick={() => setOpen('status')}>
              Change status
            </Button>
          )}
          {present && (
            <>
              <Button variant="secondary" onClick={() => setOpen('transfer')}>
                Transfer
              </Button>
              <Button variant="secondary" onClick={() => setOpen('discharge')}>
                Discharge
              </Button>
            </>
          )}
        </>
      )}
      <ResidentActivation resident={resident} size="md" />

      {open === 'edit' && (
        <EntityDialog
          title="Edit resident"
          submitLabel="Save changes"
          schema={updateResidentSchema}
          fields={[
            { name: 'firstName', label: 'First name' },
            { name: 'lastName', label: 'Last name' },
            { name: 'preferredName', label: 'Preferred name' },
            { name: 'dateOfBirth', label: 'Date of birth', type: 'date' },
            { name: 'gender', label: 'Gender', type: 'select', options: choices(GENDERS) },
            { name: 'nationalId', label: 'National identity number' },
            { name: 'preferredLanguage', label: 'Preferred language' },
            { name: 'phone', label: 'Phone', type: 'tel' },
            { name: 'careRequirements', label: 'Care requirements', type: 'textarea' },
            { name: 'mobilityNeeds', label: 'Mobility needs', type: 'textarea' },
            { name: 'dietaryRequirements', label: 'Dietary requirements', type: 'textarea' },
          ]}
          defaults={{
            firstName: resident.firstName,
            lastName: resident.lastName,
            preferredName: resident.preferredName ?? '',
            dateOfBirth: resident.dateOfBirth,
            gender: resident.gender,
            nationalId: resident.nationalId ?? '',
            preferredLanguage: resident.preferredLanguage ?? '',
            phone: resident.phone ?? '',
            careRequirements: resident.careRequirements ?? '',
            mobilityNeeds: resident.mobilityNeeds ?? '',
            dietaryRequirements: resident.dietaryRequirements ?? '',
            version,
          }}
          onSubmit={(body) => save('PATCH', base, body, 'Resident saved.')}
          onClose={close}
        />
      )}
      {open === 'status' && (
        <EntityDialog
          title="Change status"
          description="Deceased and transferred end the residency and the staff assignments."
          submitLabel="Change status"
          schema={changeStatusSchema}
          fields={[
            { name: 'status', label: 'New status', type: 'select', options: choices(next) },
            { name: 'effectiveOn', label: 'Effective date', type: 'date' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ status: next[0], effectiveOn: today(), reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/status`, body, 'Status changed.')}
          onClose={close}
        />
      )}
      {open === 'transfer' && (
        <EntityDialog
          title="Transfer resident"
          description="Moving to another facility ends the current staff assignments."
          submitLabel="Transfer resident"
          schema={transferResidentSchema}
          fields={[
            ...place.fields,
            { name: 'effectiveOn', label: 'Effective date', type: 'date' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{
            facilityId: resident.facility.id,
            branchId: resident.branch?.id ?? null,
            effectiveOn: today(),
            reason: '',
            version,
          }}
          onSubmit={(body) => save('POST', `${base}/transfer`, body, 'Resident transferred.')}
          onClose={close}
        />
      )}
      {open === 'discharge' && (
        <EntityDialog
          title="Discharge resident"
          description="This ends the residency. The record becomes read-only."
          submitLabel="Confirm discharge"
          schema={dischargeResidentSchema}
          fields={[
            { name: 'dischargedOn', label: 'Discharge date', type: 'date' },
            { name: 'destination', label: 'Destination' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
            { name: 'summary', label: 'Handover summary', type: 'textarea' },
          ]}
          defaults={{ dischargedOn: today(), destination: '', reason: '', summary: '', version }}
          onSubmit={(body) => save('POST', `${base}/discharge`, body, 'Resident discharged.')}
          onClose={close}
        />
      )}
    </div>
  );
}

function Profile({ resident }: { resident: ResidentDetail }) {
  const { can, href } = useUser();
  const closed = ENDED.includes(resident.status);
  const [raising, setRaising] = useState(false);
  const section = { resident, closed };
  const careProps = {
    residentId: resident.id,
    name: `${resident.firstName} ${resident.lastName}`,
    closed,
  };
  const person = { id: resident.id, name: careProps.name, open: !closed };
  const tabs: (Tab | false)[] = [
    {
      key: 'overview',
      label: 'Overview',
      content: (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Care needs">
            <Facts
              items={[
                ['Care requirements', resident.careRequirements],
                ['Mobility needs', resident.mobilityNeeds],
                ['Dietary requirements', resident.dietaryRequirements],
              ]}
            />
            {can('allergies.read') && <ResidentAllergyNotice residentId={resident.id} />}
          </Panel>
          <Panel title="Residency">
            <Facts
              items={[
                ['Facility', resident.facility.name],
                ['Branch', resident.branch?.name],
                ['Admitted', resident.admittedOn && formatDay(resident.admittedOn)],
                ...(resident.endedOn
                  ? [['Ended', formatDay(resident.endedOn)] as [string, string]]
                  : []),
              ]}
            />
            {resident.discharge && (
              <div className="mt-4 border-t pt-3">
                <h3 className="mb-2 text-sm font-semibold">Discharge</h3>
                <Facts
                  items={[
                    ['Date', formatDay(resident.discharge.dischargedOn)],
                    ['Destination', resident.discharge.destination],
                    ['Reason', resident.discharge.reason],
                    ['Handover summary', resident.discharge.summary],
                  ]}
                />
              </div>
            )}
            {resident.applications.map((application) => (
              <Link
                key={application.id}
                href={`${href('admissions')}/${application.id}`}
                className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
              >
                Admission {application.reference}
              </Link>
            ))}
          </Panel>
        </div>
      ),
    },
    {
      key: 'personal',
      label: 'Personal',
      content: (
        <Panel title="Personal information">
          <Facts
            items={[
              ['First name', resident.firstName],
              ['Last name', resident.lastName],
              ['Preferred name', resident.preferredName],
              ['Date of birth', formatDay(resident.dateOfBirth)],
              ['Gender', humanise(resident.gender)],
              ['Preferred language', resident.preferredLanguage],
              ['Phone', resident.phone],
              ...(resident.nationalId !== undefined
                ? [['National identity number', resident.nationalId] as [string, string | null]]
                : []),
            ]}
          />
        </Panel>
      ),
    },
    can('allergies.read') && {
      key: 'allergies',
      label: 'Allergies',
      content: <AllergiesPanel residentId={resident.id} closed={closed} />,
    },
    CLINICAL_READ.some(can) && {
      key: 'records',
      label: 'Clinical records',
      content: <RecordsList resident={person} headingLevel="h2" />,
    },
    can('medications.read') && {
      key: 'medication',
      label: 'Medication',
      content: (
        <div className="grid gap-6">
          <PrescriptionsList resident={person} headingLevel="h2" />
          <AdministrationsList resident={person} headingLevel="h2" />
        </div>
      ),
    },
    (can('schedule.read') || can('appointments.manage') || can('schedule.manage')) && {
      key: 'appointments',
      label: 'Appointments',
      content: <AppointmentsList resident={person} headingLevel="h2" />,
    },
    can('vitals.read') && {
      key: 'vitals',
      label: 'Vital signs',
      content: <VitalsList resident={person} headingLevel="h2" />,
    },
    can('lab_requests.read') && {
      key: 'laboratory',
      label: 'Laboratory',
      content: <LabsList resident={person} headingLevel="h2" />,
    },
    can('rehabilitation.read') && {
      key: 'rehabilitation',
      label: 'Rehabilitation',
      content: (
        <div className="grid gap-6">
          <RehabPlansList resident={person} headingLevel="h2" />
          <SessionsList resident={person} headingLevel="h2" />
          <EquipmentList resident={person} headingLevel="h2" />
        </div>
      ),
    },
    can('incidents.read') && {
      key: 'incidents',
      label: 'Incidents',
      content: <IncidentsList resident={person} headingLevel="h2" />,
    },
    (CLINICAL_READ.some(can) || can('vitals.read')) && {
      key: 'health-timeline',
      label: 'Health timeline',
      content: <HealthTimeline residentId={resident.id} />,
    },
    can('care_plans.read') && {
      key: 'care-plans',
      label: 'Care plans',
      content: (
        <div className="grid gap-3">
          <Button asChild variant="secondary" className="justify-self-start">
            <Link href={`${href('care-plans/support-plan')}?resident=${careProps.residentId}`}>
              Interim support plan
            </Link>
          </Button>
          <ResidentPlans {...careProps} />
        </div>
      ),
    },
    (can('daily_care.read') || can('observations.read')) && {
      key: 'daily-care',
      label: 'Daily care',
      content: <ResidentCareRecords {...careProps} />,
    },
    can('daily_reports.read') && {
      key: 'daily-reports',
      label: 'Daily reports',
      content: <ResidentDailyReports residentId={resident.id} closed={closed} />,
    },
    can('assessments.read') && {
      key: 'assessments',
      label: 'Assessments',
      content: <ResidentAssessments {...careProps} />,
    },
    can('nutrition.read') && {
      key: 'nutrition',
      label: 'Nutrition',
      content: <ResidentNutrition residentId={resident.id} />,
    },
    can('activities.read') && {
      key: 'activities',
      label: 'Activities',
      content: <EngagementProfilePanel residentId={resident.id} />,
    },
    can('billing.read') && {
      key: 'billing',
      label: 'Billing',
      content: <InvoicesList residentId={resident.id} />,
    },
    {
      key: 'accommodation',
      label: 'Accommodation',
      content: <ResidentAccommodationPanel residentId={resident.id} />,
    },
    { key: 'contacts', label: 'Family and contacts', content: <Contacts {...section} /> },
    { key: 'consent', label: 'Consent', content: <Consents {...section} /> },
    { key: 'team', label: 'Care team', content: <CareTeam {...section} /> },
    can('documents.read') && {
      key: 'documents',
      label: 'Documents',
      content: <DocumentsPanel path={`residents/${resident.id}/documents`} closed={closed} />,
    },
    {
      key: 'registration',
      label: 'Registration',
      content: <RegistrationRecord residentId={resident.id} />,
    },
    { key: 'timeline', label: 'Timeline', content: <Timeline residentId={resident.id} /> },
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title={`${resident.firstName} ${resident.lastName}`}
            description={`${resident.reference} · ${placeName(resident)}`}
          />
          <ResidentBadge status={resident.status} />
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {can('emergencies.raise') && !closed && (
            <Button variant="danger" onClick={() => setRaising(true)}>
              <Siren aria-hidden />
              Emergency alert
            </Button>
          )}
          <Actions resident={resident} />
        </div>
      </div>
      <ResidentPhoto resident={resident} closed={closed} />
      {resident.status === 'PENDING_ADMISSION' && (
        <Alert>
          Awaiting admission. Record the care consent, then confirm the admission on the
          application.
        </Alert>
      )}
      <Tabs label="Resident record" tabs={tabs.filter((tab) => !!tab)} />
      {raising && <RaiseAlertDialog residentId={resident.id} onClose={() => setRaising(false)} />}
    </>
  );
}

function Resident() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const resident = useQuery({
    queryKey: ['residents', id],
    queryFn: ({ signal }) => getData<ResidentDetail>(`/residents/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('residents')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All residents
      </Link>
      <Loaded query={resident}>{(data) => <Profile resident={data} />}</Loaded>
    </div>
  );
}

export default function ResidentPage() {
  return (
    <RequireAccess anyOf={['residents.read']}>
      <Resident />
    </RequireAccess>
  );
}
