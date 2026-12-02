'use client';

import type {
  AdmitResult,
  DuplicateMatch,
  FamilyLoginOutcome,
  RegistrationDetail,
} from '@carenest/types';
import { Alert, Badge, Button, Card, TextareaField } from '@carenest/ui';
import {
  admitSchema,
  applicationActionSchema,
  decisionSchema,
  duplicateReviewSchema,
  REGISTRATION_STEPS,
  type RegistrationStepKey,
} from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Download, Printer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { useSave } from '@/features/organizations/shared';
import { ConfirmationPanel } from '@/features/residents/confirmation';
import { Loaded, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { FamilyLogins } from './family-logins';
import { downloadRegistration, StepFacts } from './record';

function Duplicates({ registration }: { registration: RegistrationDetail }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const matches = useQuery({
    queryKey: ['registration', registration.id, 'duplicates', registration.version],
    queryFn: ({ signal }) =>
      getData<DuplicateMatch[]>(`/admissions/registrations/${registration.id}/duplicates`, signal),
  });
  const review = useMutation({
    mutationFn: () => {
      const body = duplicateReviewSchema.safeParse({ version: registration.version, note });
      if (!body.success) return Promise.reject(new Error(body.error.issues[0]!.message));
      return send(
        'POST',
        `/admissions/registrations/${registration.id}/duplicates/review`,
        body.data,
      );
    },
    onSuccess: async () => {
      toast.success('Review recorded.');
      await queryClient.invalidateQueries({ queryKey: ['registration', registration.id] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title="Possible existing records">
      <Loaded query={matches}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No record in this organization has the same identity number, or name and date of
              birth.
            </p>
          ) : (
            <div className="grid gap-3 text-sm">
              <ul className="divide-y">
                {items.map((item) => (
                  <li key={item.reference} className="py-2">
                    <p className="font-medium">
                      {item.reference} · {item.name ?? 'A record outside your location'}
                    </p>
                    <p className="text-muted-foreground">
                      {humanise(item.status)}
                      {item.dateOfBirth && ` · born ${formatDay(item.dateOfBirth)}`} · matched on{' '}
                      {item.matchedOn.join(' and ').toLowerCase()}
                    </p>
                  </li>
                ))}
              </ul>
              <p>
                If this is a returning resident, ask an administrator about readmission before going
                on. Records are never merged automatically.
              </p>
              {registration.duplicateReview ? (
                <Alert>
                  Reviewed by {registration.duplicateReview.by},{' '}
                  {formatDateTime(registration.duplicateReview.at)}:{' '}
                  {registration.duplicateReview.note}
                </Alert>
              ) : null}
              {registration.status === 'DRAFT' && (
                <>
                  <TextareaField
                    label="Why this is a separate registration"
                    maxLength={600}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <Button
                    variant="secondary"
                    className="justify-self-start"
                    loading={review.isPending}
                    onClick={() => review.mutate()}
                  >
                    Record review
                  </Button>
                </>
              )}
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}

function Actions({ registration }: { registration: RegistrationDetail }) {
  const { user, can, href } = useUser();
  const save = useSave();
  const [action, setAction] = useState<'submit' | 'approve' | 'admit' | 'withdraw' | null>(null);
  const [logins, setLogins] = useState<FamilyLoginOutcome[]>([]);
  const { status, version, id } = registration;
  const base = `/admissions/applications/${id}`;
  const mayWithdraw =
    can('admissions.create') &&
    (['DRAFT', 'SUBMITTED', 'ASSESSED'].includes(status) ||
      (status === 'APPROVED' && can('admissions.approve')));
  const close = () => setAction(null);
  const next: Partial<Record<typeof status, string>> = {
    DRAFT: 'Submit when the required information is complete.',
    SUBMITTED: 'Awaiting a clinical or care assessment on the admission record.',
    ASSESSED: 'Awaiting approval.',
    APPROVED: 'Approved. Complete the registration when the resident moves in.',
  };
  return (
    <Card className="grid gap-3 p-4">
      {next[status] && <p className="text-sm font-medium">{next[status]}</p>}
      <div className="flex flex-wrap gap-2">
        {status === 'DRAFT' && can('admissions.create') && (
          <Button disabled={registration.gaps.length > 0} onClick={() => setAction('submit')}>
            Submit for review
          </Button>
        )}
        {status === 'ASSESSED' && can('admissions.approve') && (
          <Button onClick={() => setAction('approve')}>Approve admission</Button>
        )}
        {status === 'APPROVED' && can('admissions.approve') && (
          <Button onClick={() => setAction('admit')}>Complete registration</Button>
        )}
        {can('admissions.read') && (
          <Button asChild variant="secondary">
            <Link href={`${href('admissions')}/${id}`}>
              {status === 'SUBMITTED' && can('assessments.create')
                ? 'Record assessment'
                : 'Admission record'}
            </Link>
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() =>
            void downloadRegistration(registration).catch((error) =>
              toast.error(errorMessage(error)),
            )
          }
        >
          <Download aria-hidden />
          Download PDF
        </Button>
        <Button variant="ghost" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print summary
        </Button>
        {mayWithdraw && (
          <Button variant="ghost" onClick={() => setAction('withdraw')}>
            Cancel registration
          </Button>
        )}
      </div>
      {(action === 'submit' || action === 'approve') && (
        <EntityDialog
          title={action === 'submit' ? 'Submit for review' : 'Approve admission'}
          description={
            action === 'submit'
              ? 'Submitting adds the person to Residents, awaiting admission. After that, only an Admin, Facility Manager or Branch Manager can edit.'
              : 'The resident can be admitted once approved.'
          }
          submitLabel={action === 'submit' ? 'Submit registration' : 'Approve'}
          schema={applicationActionSchema}
          fields={[{ name: 'note', label: 'Note (optional)' }]}
          defaults={{ note: '', version }}
          onSubmit={(body) =>
            save(
              'POST',
              `${base}/${action}`,
              body,
              action === 'submit' ? 'Registration submitted.' : 'Admission approved.',
            )
          }
          onClose={close}
        />
      )}
      {action === 'admit' && (
        <EntityDialog
          title="Complete registration"
          description={`Admits the resident today, ${formatDay(today())}, confirmed by ${user.firstName} ${user.lastName} (${roleLabel(user.assignment.role)}). Records the consents given, assigns the care team, allocates the chosen bed and creates the family logins asked for. Needs consent to care and a free place.`}
          submitLabel="Admit resident"
          schema={admitSchema}
          fields={[]}
          defaults={{ version }}
          onSubmit={async (body) => {
            const result = (await save('POST', `${base}/admit`, body, 'Resident admitted.')) as
              AdmitResult | undefined;
            if (result?.familyLogins?.length) setLogins(result.familyLogins);
          }}
          onClose={close}
        />
      )}
      {logins.length > 0 && (
        <Alert tone="success" aria-label="Family logins created">
          <p className="font-medium">Family logins</p>
          <p>
            Give each temporary password to the family member in person or by telephone. It is not
            shown again, and they must replace it when they first sign in.
          </p>
          <ul className="mt-2 grid gap-1">
            {logins.map((login) => (
              <li key={`${login.email}-${login.name}`} className="break-words">
                {login.name}
                {login.email && ` (${login.email})`}:{' '}
                {login.temporaryPassword ? (
                  <strong data-testid="temporary-password" className="break-all">
                    {login.temporaryPassword}
                  </strong>
                ) : (
                  <span>No account created. {login.skipped}</span>
                )}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {action === 'withdraw' && (
        <EntityDialog
          title="Cancel registration"
          description="This ends the registration and cannot be undone. Its records are kept."
          submitLabel="Cancel registration"
          schema={decisionSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/withdraw`, body, 'Registration cancelled.')}
          onClose={close}
        />
      )}
    </Card>
  );
}

function Confirmation({ registration }: { registration: RegistrationDetail }) {
  const { can, href } = useUser();
  const { resident } = registration;
  return (
    <Card className="grid animate-rise justify-items-center gap-3 p-6 text-center motion-reduce:animate-none">
      <CircleCheck aria-hidden className="size-10 text-success" />
      <h3 className="text-lg font-semibold">Registration complete</h3>
      <p className="text-sm text-muted-foreground">
        {resident?.reference} is admitted. Caregivers now find this resident on Daily care.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {resident && can('residents.read') && (
          <Button asChild>
            <Link href={`${href('residents')}/${resident.id}`}>View resident profile</Link>
          </Button>
        )}
        <Button asChild variant="secondary">
          <Link href={href('residents')}>Return to residents</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href={`${href('residents')}/register`}>Register another resident</Link>
        </Button>
      </div>
    </Card>
  );
}

export function Review({
  registration,
  onEdit,
}: {
  registration: RegistrationDetail;
  onEdit: (step: RegistrationStepKey) => void;
}) {
  return (
    <div className="grid min-w-0 gap-4">
      {registration.status === 'ADMITTED' && <Confirmation registration={registration} />}
      {registration.confirmation && <ConfirmationPanel confirmation={registration.confirmation} />}
      <Actions registration={registration} />
      {registration.resident && <FamilyLogins registration={registration} />}
      {registration.status === 'DRAFT' && <Duplicates registration={registration} />}
      {REGISTRATION_STEPS.filter((step) => registration.visible.includes(step.key)).map((step) => {
        const gaps = registration.gaps.filter((item) => item.step === step.key);
        const warnings = registration.warnings.filter((item) => item.step === step.key);
        return (
          <Panel
            key={step.key}
            title={step.title}
            action={
              registration.editable.includes(step.key) && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit section: ${step.title}`}
                  onClick={() => onEdit(step.key)}
                >
                  Edit section
                </Button>
              )
            }
          >
            <div className="grid gap-3">
              {(gaps.length > 0 || warnings.length > 0) && (
                <ul className="grid gap-1 text-sm">
                  {gaps.map((item) => (
                    <li key={item.message} className="flex flex-wrap items-center gap-2">
                      <Badge tone="danger">Missing</Badge>
                      {item.message}
                    </li>
                  ))}
                  {warnings.map((item) => (
                    <li key={item.message} className="flex flex-wrap items-center gap-2">
                      <Badge tone="warning">Pending</Badge>
                      {item.message}
                    </li>
                  ))}
                </ul>
              )}
              {(step.key === 'medical' || step.key === 'medication') && (
                <p className="text-sm font-medium">Not clinically verified.</p>
              )}
              <StepFacts step={step} registration={registration} />
            </div>
          </Panel>
        );
      })}
      <Panel title="Uploaded documents">
        {registration.documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents you can see.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {registration.documents.map((item) => (
              <li key={item.id} className="break-words">
                {item.title} · {humanise(item.category)}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
