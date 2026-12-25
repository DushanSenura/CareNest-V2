'use client';

import { ApiError } from '@carenest/api-client';
import type { RegistrationDetail, RegistrationOptions } from '@carenest/types';
import { Alert, Button, Card } from '@carenest/ui';
import {
  REGISTRATION_STEPS,
  type RegistrationEntry,
  type RegistrationStepData,
  type RegistrationStepKey,
  registrationStepSchemas,
} from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useOnline } from '@/features/auth/use-online';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle } from '@/features/platform/section';
import { ApplicationBadge, formatDay, placeName } from '@/features/residents/shared';
import { api, errorMessage, getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { FamilyLogins } from './family-logins';
import { Review } from './review';
import { StepList, StepPicker, type StepStatus, type View } from './stepper';
import { ageOf, StepForm } from './step-form';
import { RegistrationDocuments } from './uploader';

/** Steps that gather files, and the category offered first. */
const UPLOADS = {
  personal: 'PHOTOGRAPH',
  family: 'IDENTIFICATION',
  medical: 'MEDICAL_REPORT',
  consent: 'CONSENT',
} as const;

const AUTOSAVE_MS = 5_000;

type SaveState = 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict';

/** Drops fields left empty, so that "not recorded" is never stored as an answer. */
function compact(data: RegistrationStepData): RegistrationStepData {
  const keep = (value: unknown) => value !== '' && value !== false && value !== undefined;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map(
            (entry) =>
              Object.fromEntries(
                Object.entries(entry).filter(([, item]) => keep(item)),
              ) as RegistrationEntry,
          )
        : value,
    ]),
  );
}

/**
 * Holds what has been typed until the server has it. Nothing is stored on the device. Saves run
 * one after another, because each needs the version the last one produced.
 */
function useDraft(registration: RegistrationDetail) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(
    () => registration.data as Partial<Record<RegistrationStepKey, RegistrationStepData>>,
  );
  const [errors, setErrors] = useState<
    Partial<Record<RegistrationStepKey, Record<string, string>>>
  >({});
  const [state, setState] = useState<SaveState>('saved');
  const [problem, setProblem] = useState('');
  const latest = useRef(values);
  const dirty = useRef(new Set<RegistrationStepKey>());
  const version = useRef(registration.version);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const [changes, setChanges] = useState(0);

  // Actions elsewhere on the page, such as submitting, also move the version on.
  useEffect(() => {
    version.current = Math.max(version.current, registration.version);
  }, [registration.version]);

  const change = (step: RegistrationStepKey, data: RegistrationStepData) => {
    latest.current = { ...latest.current, [step]: data };
    setValues(latest.current);
    dirty.current.add(step);
    setChanges((count) => count + 1);
    setState((current) => (current === 'conflict' ? current : 'unsaved'));
  };

  const flush = useCallback(async (): Promise<boolean> => {
    let ok = true;
    for (const step of [...dirty.current]) {
      const sent = latest.current[step] ?? {};
      const data = compact(sent);
      const checked = registrationStepSchemas[step].safeParse(data);
      const show = (issues: { path: string; message: string }[]) =>
        setErrors((all) => ({
          ...all,
          [step]: Object.fromEntries(issues.map((issue) => [issue.path, issue.message])),
        }));
      if (!checked.success) {
        show(
          checked.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        );
        setProblem('Correct the highlighted fields to save them.');
        setState('failed');
        ok = false;
        continue;
      }
      show([]);
      setState('saving');
      try {
        const saved = (
          await api.request<{ version: number }>(
            `/admissions/registrations/${registration.id}/steps/${step}`,
            { method: 'PATCH', body: { version: version.current, data } },
          )
        ).data;
        version.current = saved.version;
        // Something typed while saving stays to be saved.
        if (latest.current[step] === sent) dirty.current.delete(step);
      } catch (error) {
        const conflict = error instanceof ApiError && error.code === 'VERSION_CONFLICT';
        if (error instanceof ApiError && Array.isArray(error.details)) {
          show(error.details as { path: string; message: string }[]);
        }
        setProblem(errorMessage(error));
        setState(conflict ? 'conflict' : 'failed');
        return false;
      }
    }
    if (ok) {
      setProblem('');
      setState(dirty.current.size ? 'unsaved' : 'saved');
      await queryClient.invalidateQueries({ queryKey: ['registration', registration.id] });
    } else {
      // Another step may have saved since: that must not leave "Saving" showing.
      setState('failed');
    }
    return ok;
  }, [queryClient, registration.id]);

  const save = useCallback(() => {
    chain.current = chain.current.then(() => (dirty.current.size ? flush() : true));
    return chain.current;
  }, [flush]);

  // Saved a little after typing stops. A failure waits for the user rather than repeating.
  useEffect(() => {
    if (!changes) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [changes, save]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current.size) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      // Leaving by a link inside the application still saves.
      void save();
    };
  }, [save]);

  return { values, errors, state, problem, change, save };
}

function Summary({ registration }: { registration: RegistrationDetail }) {
  const personal = registration.data.personal ?? {};
  const guardian = (registration.data.family?.guardians as RegistrationEntry[] | undefined)?.[0];
  const age = ageOf(personal.dateOfBirth);
  const allergies =
    (registration.data.medication?.allergies as RegistrationEntry[] | undefined) ?? [];
  return (
    <Card className="grid gap-3 p-4 text-sm">
      <h2 className="font-semibold">Summary</h2>
      <p className="font-medium break-words">
        {String(personal.firstName ?? '')} {String(personal.lastName ?? '')}
        {age !== null && `, ${age}`}
      </p>
      <p className="text-muted-foreground">{placeName(registration)}</p>
      <p>
        Guardian: {guardian?.name ? `${guardian.name} ${guardian.phone ?? ''}` : 'Not yet recorded'}
      </p>
      {allergies.length > 0 && (
        <Alert tone="danger">
          Reported allergies, not verified:{' '}
          {allergies
            .map((item) => item.substance)
            .filter(Boolean)
            .join(', ')}
        </Alert>
      )}
      <p>{registration.gaps.length} required item(s) missing</p>
      <p>{registration.warnings.length} item(s) pending</p>
    </Card>
  );
}

export function RegistrationWizard({ registration }: { registration: RegistrationDetail }) {
  const { href } = useUser();
  const router = useRouter();
  const online = useOnline();
  const { values, errors, state, problem, change, save } = useDraft(registration);
  const views: View[] = [
    ...REGISTRATION_STEPS.map((step) => step.key).filter((key) =>
      registration.visible.includes(key),
    ),
    'review',
  ];
  const [view, setView] = useState<View>(() => {
    const asked = new URLSearchParams(window.location.search).get('step') as View | null;
    if (asked && views.includes(asked)) return asked;
    return registration.status === 'DRAFT' ? views[0]! : 'review';
  });
  const options = useQuery({
    queryKey: ['registration', registration.id, 'options'],
    queryFn: ({ signal }) =>
      getData<RegistrationOptions>(`/admissions/registrations/${registration.id}/options`, signal),
  });
  const index = views.indexOf(view);
  const step = REGISTRATION_STEPS.find((item) => item.key === view);
  const editable = !!step && registration.editable.includes(step.key);
  const closed = ['REJECTED', 'WITHDRAWN'].includes(registration.status);

  const statusOf = (key: View): StepStatus => {
    if (key === 'review') return registration.status === 'ADMITTED' ? 'done' : 'open';
    if (Object.keys(errors[key] ?? {}).length) return 'error';
    const started = Object.values(values[key] ?? {}).some((value) =>
      Array.isArray(value) ? value.length : value,
    );
    if (registration.gaps.some((gap) => gap.step === key)) return started ? 'missing' : 'open';
    return started ? 'done' : 'open';
  };
  const done = views.filter((key) => statusOf(key) === 'done').length;

  const go = (next: View) => {
    void save();
    setView(next);
    const query = new URLSearchParams({ id: registration.id, step: next });
    window.history.replaceState(null, '', `?${query}`);
    window.scrollTo({ top: 0 });
  };
  const exit = async () => {
    if (await save()) router.push(href('residents'));
    else toast.error('Some changes are not saved yet.');
  };

  const saveText = !online
    ? 'Connection unavailable'
    : {
        saved: `Saved ${formatDateTime(registration.updatedAt)}`,
        unsaved: 'Unsaved changes',
        saving: 'Saving…',
        failed: 'Save failed',
        conflict: 'Save failed',
      }[state];

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title="Register new resident"
            description={`${registration.reference} · ${placeName(registration)} · started ${formatDay(registration.createdAt.slice(0, 10))}`}
          />
          <ApplicationBadge status={registration.status} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {saveText}
          </p>
          <Button variant="secondary" onClick={() => void exit()}>
            Save &amp; exit
          </Button>
        </div>
      </div>
      {problem && (
        <Alert tone="danger" className="print:hidden">
          {problem}
          {state === 'conflict' && (
            <Button
              variant="secondary"
              size="sm"
              className="ml-2"
              onClick={() => window.location.reload()}
            >
              Reload the saved version
            </Button>
          )}
        </Alert>
      )}
      <StepPicker views={views} view={view} statusOf={statusOf} done={done} onSelect={go} />
      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] 2xl:grid-cols-[15rem_minmax(0,1fr)_17rem]">
        <StepList views={views} view={view} statusOf={statusOf} onSelect={go} />
        <div key={view} className="grid min-w-0 animate-rise gap-4 motion-reduce:animate-none">
          {step ? (
            <>
              <div>
                <h2 className="text-xl font-semibold">{step.title}</h2>
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </div>
              {!editable && <Alert>This step can no longer be changed by you.</Alert>}
              <Loaded query={options}>
                {(loaded) => (
                  <fieldset disabled={!editable} className="min-w-0">
                    <StepForm
                      step={step}
                      data={values[step.key] ?? {}}
                      errors={errors[step.key] ?? {}}
                      choices={{
                        options: loaded,
                        documents: registration.documents,
                        names: registration.names,
                      }}
                      onChange={(data) => change(step.key, data)}
                    />
                  </fieldset>
                )}
              </Loaded>
              {step.key === 'family' && <FamilyLogins registration={registration} />}
              {step.key in UPLOADS && (
                <RegistrationDocuments
                  key={step.key}
                  id={registration.id}
                  closed={closed || registration.status === 'ADMITTED'}
                  initial={UPLOADS[step.key as keyof typeof UPLOADS]}
                />
              )}
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold">Review &amp; Registration</h2>
              <Review registration={registration} onEdit={go} />
            </>
          )}
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap justify-between gap-2 rounded-lg border bg-surface p-3 shadow-card lg:bottom-0 print:hidden">
            <Button
              variant="secondary"
              disabled={index === 0}
              onClick={() => go(views[index - 1]!)}
            >
              Previous
            </Button>
            <div className="flex flex-wrap gap-2">
              {registration.editable.length > 0 && (
                <Button
                  variant="secondary"
                  loading={state === 'saving'}
                  onClick={() => void save()}
                >
                  Save draft
                </Button>
              )}
              {index < views.length - 1 && (
                <Button onClick={() => go(views[index + 1]!)}>Next step</Button>
              )}
            </div>
          </div>
        </div>
        <aside className="sticky top-20 hidden 2xl:block print:hidden">
          <Summary registration={registration} />
        </aside>
      </div>
    </div>
  );
}
