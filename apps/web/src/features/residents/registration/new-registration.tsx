'use client';

import { ApiError } from '@carenest/api-client';
import { Alert, Button, Card, SelectField } from '@carenest/ui';
import {
  createRegistrationSchema,
  REGISTRATION_STEP_KEYS,
  registrationStep,
  type RegistrationStepData,
  registrationStepSchemas,
} from '@carenest/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { PageTitle } from '@/features/platform/section';
import { usePlaces } from '@/features/residents/shared';
import { errorMessage, send } from '@/lib/api';
import { StepForm } from './step-form';
import { StepList, StepPicker, type StepStatus, type View } from './stepper';

/**
 * The blank form. A draft is created on the server the first time the user moves on or saves,
 * which needs the place and the resident's name.
 */
export function NewRegistration() {
  const { user, can, href } = useUser();
  const router = useRouter();
  const places = usePlaces();
  const facilities = places.data ?? [];
  const ownFacility = user.context.facility?.id ?? user.assignment.facility?.id;
  const ownBranch = user.context.branch?.id ?? user.assignment.branch?.id;
  const [chosenFacility, setFacility] = useState('');
  const [chosenBranch, setBranch] = useState('');
  const facilityId =
    chosenFacility || ownFacility || (facilities.length === 1 ? facilities[0]!.id : '');
  const branchId = chosenBranch || ownBranch || '';
  const [data, setData] = useState<RegistrationStepData>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Kept so that trying again carries on with the same draft rather than starting another.
  const [draftId, setDraftId] = useState('');
  const busy = useRef(false);
  const typed = Object.values(data).some(Boolean);

  useEffect(() => {
    if (!typed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [typed]);

  const views: View[] = [
    ...REGISTRATION_STEP_KEYS.filter(
      (key) => key !== 'financial' || can('billing.read') || can('admissions.approve'),
    ),
    'review',
  ];

  const create = async (next: View) => {
    const filled = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== '' && value !== false),
    );
    const place = createRegistrationSchema.safeParse({
      facilityId,
      branchId,
      firstName: filled.firstName ?? '',
      lastName: filled.lastName ?? '',
    });
    const step = registrationStepSchemas.personal.safeParse(filled);
    const issues = [...(place.error?.issues ?? []), ...(step.error?.issues ?? [])];
    setErrors(Object.fromEntries(issues.map((issue) => [issue.path.join('.'), issue.message])));
    if (!place.success || !step.success) {
      toast.error('Enter the facility and the resident’s first and last name to continue.');
      window.scrollTo({ top: 0 });
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    let id = draftId;
    try {
      if (!id) {
        id = (await send<{ id: string }>('POST', '/admissions/registrations', place.data)).id;
        setDraftId(id);
      }
      await send('PATCH', `/admissions/registrations/${id}/steps/personal`, {
        version: 1,
        data: filled,
      });
    } catch (error) {
      toast.error(errorMessage(error));
      // What was typed stays on screen to be saved again. A draft that has already moved on is
      // opened instead.
      if (!(error instanceof ApiError && error.code === 'VERSION_CONFLICT')) {
        busy.current = false;
        return setSaving(false);
      }
    }
    router.replace(`${href('residents')}/register?id=${id}&step=${next}`);
  };

  const statusOf = (key: View): StepStatus =>
    key === 'personal' && Object.keys(errors).length ? 'error' : 'open';
  const select = (key: View) => {
    if (key !== 'personal') void create(key);
  };
  const step = registrationStep('personal');

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title="Register new resident"
          description="A draft is saved when you move to the next step, and as you go after that."
        />
        {can('admissions.read') && (
          <Button variant="secondary" onClick={() => router.push(href('admissions'))}>
            Saved registrations
          </Button>
        )}
      </div>
      <StepPicker views={views} view="personal" statusOf={statusOf} done={0} onSelect={select} />
      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <StepList views={views} view="personal" statusOf={statusOf} onSelect={select} />
        <div className="grid min-w-0 animate-rise gap-4 motion-reduce:animate-none">
          <div>
            <h2 className="text-xl font-semibold">{step.title}</h2>
            <p className="text-sm text-muted-foreground">{step.description}</p>
          </div>
          {places.error && <Alert tone="danger">{errorMessage(places.error)}</Alert>}
          <Card className="grid gap-3 p-4 sm:grid-cols-2">
            <SelectField
              label="Facility *"
              error={errors.facilityId}
              value={facilityId}
              disabled={!!ownFacility || !!draftId}
              onChange={(event) => {
                setFacility(event.target.value);
                setBranch('');
              }}
            >
              <option value="">Choose a facility</option>
              {facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Branch"
              error={errors.branchId}
              value={branchId}
              disabled={!!ownBranch || !!draftId}
              onChange={(event) => setBranch(event.target.value)}
            >
              <option value="">No particular branch</option>
              {(facilities.find((item) => item.id === facilityId)?.branches ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectField>
          </Card>
          <StepForm
            step={step}
            data={data}
            errors={errors}
            choices={{ options: undefined, documents: [], names: {} }}
            onChange={setData}
          />
          <p className="text-sm text-muted-foreground">
            The photograph and other files can be uploaded once the draft is saved.
          </p>
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap justify-end gap-2 rounded-lg border bg-surface p-3 shadow-card lg:bottom-0">
            <Button variant="secondary" disabled={saving} onClick={() => void create('personal')}>
              Save draft
            </Button>
            <Button loading={saving} onClick={() => void create('family')}>
              Next step
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
