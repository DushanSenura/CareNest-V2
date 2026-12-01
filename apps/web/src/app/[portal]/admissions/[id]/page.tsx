'use client';

import type { ApplicationDetail, ApplicationStatus } from '@carenest/types';
import { Alert, Button, cn } from '@carenest/ui';
import {
  admitSchema,
  applicationActionSchema,
  assessmentSchema,
  CARE_LEVELS,
  decisionSchema,
  RECOMMENDATIONS,
  updateApplicationSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import {
  applicantFields,
  careFields,
  contactPersonFields,
} from '@/features/residents/application-form';
import { ConfirmationPanel } from '@/features/residents/confirmation';
import { DeleteApplication } from '@/features/residents/delete-application';
import { roleLabel } from '@/features/navigation/config';
import { DocumentsPanel } from '@/features/residents/documents-panel';
import {
  ApplicationBadge,
  choices,
  Facts,
  formatDay,
  placeName,
  ResidentBadge,
  today,
} from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const STEPS: ApplicationStatus[] = ['DRAFT', 'SUBMITTED', 'ASSESSED', 'APPROVED', 'ADMITTED'];

function Progress({ status }: { status: ApplicationStatus }) {
  const reached = STEPS.indexOf(status);
  if (reached < 0) return null;
  return (
    <ol aria-label="Progress" className="flex flex-wrap gap-2 print:hidden">
      {STEPS.map((step, index) => (
        <li
          key={step}
          aria-current={index === reached ? 'step' : undefined}
          className={cn(
            'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
            index <= reached
              ? 'border-primary/50 bg-primary/10 text-primary'
              : 'text-muted-foreground',
          )}
        >
          {index < reached ? <Check aria-hidden className="size-3.5" /> : `${index + 1}.`}
          {humanise(step)}
        </li>
      ))}
    </ol>
  );
}

type Step = 'edit' | 'submit' | 'assess' | 'approve' | 'reject' | 'withdraw' | 'admit';

function Actions({ application }: { application: ApplicationDetail }) {
  const { user, can, href } = useUser();
  const save = useSave();
  const [step, setStep] = useState<Step | null>(null);
  const { status, version } = application;
  const base = `/admissions/applications/${application.id}`;
  const close = () => setStep(null);

  const buttons: [Step, string, boolean, ('primary' | 'secondary')?][] = [
    ['edit', 'Edit draft', status === 'DRAFT' && can('admissions.create')],
    ['submit', 'Submit', status === 'DRAFT' && can('admissions.create'), 'primary'],
    [
      'assess',
      'Record assessment',
      (status === 'SUBMITTED' || status === 'ASSESSED') && can('assessments.create'),
      'primary',
    ],
    ['approve', 'Approve', status === 'ASSESSED' && can('admissions.approve'), 'primary'],
    ['admit', 'Confirm admission', status === 'APPROVED' && can('admissions.approve'), 'primary'],
    [
      'reject',
      'Reject',
      (status === 'SUBMITTED' || status === 'ASSESSED') && can('admissions.approve'),
    ],
    [
      'withdraw',
      'Withdraw',
      can('admissions.create') &&
        (['DRAFT', 'SUBMITTED', 'ASSESSED'].includes(status) ||
          (status === 'APPROVED' && can('admissions.approve'))),
    ],
  ];

  const saved = {
    submit: 'Application submitted.',
    approve: 'Application approved.',
    reject: 'Application rejected.',
    withdraw: 'Application withdrawn.',
  };

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {buttons
        .filter(([, , shown]) => shown)
        .map(([key, label, , variant]) => (
          <Button key={key} variant={variant ?? 'secondary'} onClick={() => setStep(key)}>
            {label}
          </Button>
        ))}
      {can('residents.register') && (
        <Button asChild variant="secondary">
          <Link href={`${href('residents')}/register?id=${application.id}`}>Registration form</Link>
        </Button>
      )}
      <DeleteApplication
        application={{
          id: application.id,
          version,
          status,
          name: `${application.firstName} ${application.lastName}`,
          hasResident: !!application.resident,
        }}
      />
      <Button variant="ghost" onClick={() => window.print()}>
        <Printer aria-hidden />
        Print summary
      </Button>

      {step === 'edit' && (
        <EntityDialog
          title="Edit draft"
          submitLabel="Save draft"
          schema={updateApplicationSchema}
          fields={[
            ...applicantFields,
            ...(application.careRequirements !== undefined ? careFields : []),
            ...contactPersonFields,
          ]}
          defaults={{
            ...Object.fromEntries(
              [
                ...applicantFields,
                ...(application.careRequirements !== undefined ? careFields : []),
                ...contactPersonFields,
              ].map(({ name }) => [name, application[name as keyof ApplicationDetail] ?? '']),
            ),
            version,
          }}
          onSubmit={(body) => save('PATCH', base, body, 'Draft saved.')}
          onClose={close}
        />
      )}
      {(step === 'submit' || step === 'approve') && (
        <EntityDialog
          title={step === 'submit' ? 'Submit application' : 'Approve application'}
          description={
            step === 'submit'
              ? 'Submitting adds the person to Residents, awaiting admission. The application can no longer be edited here.'
              : 'The resident can be admitted once approved.'
          }
          submitLabel={step === 'submit' ? 'Submit application' : 'Approve application'}
          schema={applicationActionSchema}
          fields={[{ name: 'note', label: 'Note (optional)' }]}
          defaults={{ note: '', version }}
          onSubmit={(body) => save('POST', `${base}/${step}`, body, saved[step])}
          onClose={close}
        />
      )}
      {(step === 'reject' || step === 'withdraw') && (
        <EntityDialog
          title={step === 'reject' ? 'Reject application' : 'Withdraw application'}
          description="This ends the application and cannot be undone."
          submitLabel={step === 'reject' ? 'Reject application' : 'Withdraw application'}
          schema={decisionSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/${step}`, body, saved[step])}
          onClose={close}
        />
      )}
      {step === 'assess' && (
        <EntityDialog
          title="Record assessment"
          submitLabel="Save assessment"
          schema={assessmentSchema}
          fields={[
            { name: 'assessedOn', label: 'Assessment date', type: 'date' },
            {
              name: 'careLevel',
              label: 'Care level',
              type: 'select',
              options: choices(CARE_LEVELS),
            },
            {
              name: 'recommendation',
              label: 'Recommendation',
              type: 'select',
              options: choices(RECOMMENDATIONS),
            },
            { name: 'notes', label: 'Findings', type: 'textarea' },
          ]}
          defaults={{
            assessedOn: today(),
            careLevel: 'MEDIUM',
            recommendation: 'ACCEPT',
            notes: '',
            version,
          }}
          onSubmit={(body) => save('POST', `${base}/assessments`, body, 'Assessment recorded.')}
          onClose={close}
        />
      )}
      {step === 'admit' && (
        <EntityDialog
          title="Confirm admission"
          description={`The admission is dated today, ${formatDay(today())}, and recorded as confirmed by ${user.firstName} ${user.lastName} (${roleLabel(user.assignment.role)}). It needs a granted care consent and a free place.`}
          submitLabel="Admit resident"
          schema={admitSchema}
          fields={[]}
          defaults={{ version }}
          onSubmit={(body) => save('POST', `${base}/admit`, body, 'Resident admitted.')}
          onClose={close}
        />
      )}
    </div>
  );
}

function Application() {
  const { id } = useParams<{ id: string }>();
  const { can, href } = useUser();
  const query = useQuery({
    queryKey: ['admissions/applications', id],
    queryFn: ({ signal }) => getData<ApplicationDetail>(`/admissions/applications/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('admissions')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All applications
      </Link>
      <Loaded query={query}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <PageTitle
                  title={`${data.firstName} ${data.lastName}`}
                  description={`${data.reference} · ${placeName(data)}`}
                />
                <ApplicationBadge status={data.status} />
              </div>
              <Actions application={data} />
            </div>
            <Progress status={data.status} />
            {data.decisionReason && <Alert>Reason given: {data.decisionReason}</Alert>}
            {data.confirmation && <ConfirmationPanel confirmation={data.confirmation} />}
            {data.resident && (
              <Panel title="Resident record">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span>{data.resident.reference}</span>
                  <ResidentBadge status={data.resident.status} />
                  {can('residents.read') && (
                    <Link
                      href={`${href('residents')}/${data.resident.id}`}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline print:hidden"
                    >
                      Open resident record
                    </Link>
                  )}
                </div>
              </Panel>
            )}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel title="Applicant">
                <Facts
                  items={[
                    ['Preferred name', data.preferredName],
                    ['Date of birth', data.dateOfBirth && formatDay(data.dateOfBirth)],
                    ['Gender', humanise(data.gender)],
                    ['National identity number', data.nationalId],
                    ['Preferred language', data.preferredLanguage],
                    ['Enquiry', data.enquiry?.reference],
                  ]}
                />
              </Panel>
              <Panel title="Contact and arrangements">
                <Facts
                  items={[
                    ['Contact person', data.contactName],
                    ['Relationship', data.contactRelationship],
                    ['Phone', data.contactPhone],
                    ['Email', data.contactEmail],
                    ['Requested start', data.requestedStartOn && formatDay(data.requestedStartOn)],
                    ['Financial arrangement', data.financialArrangement],
                  ]}
                />
              </Panel>
              {data.careRequirements !== undefined && (
                <Panel title="Care needs">
                  <Facts
                    items={[
                      ['Care requirements', data.careRequirements],
                      ['Mobility needs', data.mobilityNeeds],
                      ['Dietary requirements', data.dietaryRequirements],
                    ]}
                  />
                </Panel>
              )}
              {data.assessments && (
                <Panel title="Assessments">
                  {data.assessments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Not assessed yet.</p>
                  ) : (
                    <ul aria-label="Assessments" className="divide-y text-sm">
                      {data.assessments.map((assessment) => (
                        <li key={assessment.id} className="py-2">
                          <p className="font-medium">
                            {humanise(assessment.recommendation)} · {humanise(assessment.careLevel)}{' '}
                            care
                          </p>
                          <p className="text-muted-foreground">
                            {assessment.assessedBy} · {formatDay(assessment.assessedOn)}
                          </p>
                          <p className="whitespace-pre-line">{assessment.notes}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              )}
            </div>
            {can('documents.read') && (
              <div className="print:hidden">
                <DocumentsPanel
                  path={`admissions/applications/${data.id}/documents`}
                  closed={data.status === 'REJECTED' || data.status === 'WITHDRAWN'}
                />
              </div>
            )}
            <Panel title="Admission history">
              <ol aria-label="Admission history" className="divide-y text-sm">
                {data.events.map((event) => (
                  <li key={event.id} className="py-2">
                    <span className="font-medium">{humanise(event.status)}</span>
                    <span className="text-muted-foreground">
                      {' '}
                      · {event.actor}
                      {event.role && ` (${roleLabel(event.role)})`} · {formatDateTime(event.at)}
                      {event.note && ` · ${event.note}`}
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function ApplicationPage() {
  return (
    <RequireAccess anyOf={['admissions.read']}>
      <Application />
    </RequireAccess>
  );
}
