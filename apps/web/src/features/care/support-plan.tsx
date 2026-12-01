'use client';

import type { ResidentSummary, SupportPlanEntry, SupportPlanView } from '@carenest/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CheckboxField,
  SelectField,
  TextareaField,
  TextField,
} from '@carenest/ui';
import {
  emptyAnswer,
  isAnswered,
  SUPPORT_PLAN_LEVELS,
  SUPPORT_SECTIONS,
  type SupportAnswer,
  type SupportAnswers,
  supportPlanSchema,
  type SupportSection,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { useSave } from '@/features/organizations/shared';
import { AllergyNotice } from '@/features/clinical/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const levelLabel = (value: string) =>
  SUPPORT_PLAN_LEVELS.find(([key]) => key === value)?.[1] ?? value;

const GROUPS = [...new Set(SUPPORT_SECTIONS.map((section) => section.group))];

/** One section's answers in words. */
export function SupportAnswerText({
  section,
  answer,
}: {
  section: SupportSection;
  answer: SupportAnswer;
}) {
  const chosen = section.options
    .filter(([value]) => answer.options.includes(value))
    .map(([, label]) => label);
  return (
    <div className="grid gap-0.5 text-sm break-words">
      <p className="font-medium">{section.title}</p>
      {(chosen.length > 0 || (section.level && answer.level !== 'NOT_ASSESSED')) && (
        <p className="text-muted-foreground">
          {[section.level && levelLabel(answer.level), ...chosen].filter(Boolean).join(' · ')}
        </p>
      )}
      {answer.detail && (
        <p>
          {section.detail}: {answer.detail}
        </p>
      )}
      {answer.service && (
        <p className="whitespace-pre-line">Service to be provided: {answer.service}</p>
      )}
    </div>
  );
}

function Approved({ plan }: { plan: SupportPlanEntry }) {
  const answered = SUPPORT_SECTIONS.filter((section) => isAnswered(plan.sections[section.key]));
  return (
    <div className="grid gap-3">
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Primary diagnosis</dt>
          <dd className="break-words">{plan.diagnosis || 'Not recorded'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Doctor</dt>
          <dd className="break-words">{plan.doctor || 'Not recorded'}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        Version {plan.number}. From {plan.effectiveFrom && formatDay(plan.effectiveFrom)}
        {plan.effectiveUntil && ` until ${formatDay(plan.effectiveUntil)}`}. Review on{' '}
        {formatDay(plan.reviewOn)}. Written by {plan.author}. Approved by {plan.approvedBy},{' '}
        {plan.approvedAt && formatDateTime(plan.approvedAt)}.
        {plan.clinicalBy && ` Clinical instructions confirmed by ${plan.clinicalBy}.`}
      </p>
      {answered.length === 0 ? (
        <p className="text-sm">No section has been completed.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {answered.map((section) => (
            <div key={section.key} className="rounded-lg border p-3">
              <SupportAnswerText section={section} answer={plan.sections[section.key]!} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Editor({ view, onClose }: { view: SupportPlanView; onClose: () => void }) {
  const save = useSave();
  const base = view.draft ?? view.current;
  const initial = () => ({
    doctor: base?.doctor ?? '',
    diagnosis: base?.diagnosis ?? '',
    reviewOn: view.draft?.reviewOn ?? '',
    sections: Object.fromEntries(
      SUPPORT_SECTIONS.map((section) => [
        section.key,
        base?.sections[section.key] ?? emptyAnswer(),
      ]),
    ) as SupportAnswers,
  });
  const [form, setForm] = useState(initial);
  const [changed, setChanged] = useState(false);
  const [from, setFrom] = useState(view.today);
  const [problem, setProblem] = useState('');
  const path = `/care/residents/${view.resident.id}/support-plan`;
  const run = useMutation({
    mutationFn: ([method, url, body, message]: ['PUT' | 'POST', string, unknown, string]) =>
      save(method, url, body, message),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const change = (patch: Partial<typeof form>) => {
    setForm((now) => ({ ...now, ...patch }));
    setChanged(true);
  };
  const answer = (key: string, patch: Partial<SupportAnswer>) =>
    change({ sections: { ...form.sections, [key]: { ...form.sections[key]!, ...patch } } });
  const may = (section: SupportSection) => (section.clinical ? view.may.clinical : view.may.write);

  const submit = () => {
    const body = { ...form, version: view.draft?.version ?? 0 };
    const checked = supportPlanSchema.safeParse(body);
    if (!checked.success) {
      setProblem(
        checked.error.issues.some((issue) => issue.path[0] === 'reviewOn')
          ? 'Enter the review date.'
          : 'Check what was entered.',
      );
      return;
    }
    setProblem('');
    run.mutate(['PUT', path, body, 'Draft saved.'], { onSuccess: () => setChanged(false) });
  };

  return (
    <div className="grid min-w-0 gap-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <TextField
          label="Primary diagnosis"
          maxLength={500}
          value={form.diagnosis}
          onChange={(event) => change({ diagnosis: event.target.value })}
        />
        <TextField
          label="Doctor"
          maxLength={160}
          value={form.doctor}
          onChange={(event) => change({ doctor: event.target.value })}
        />
        <TextField
          label="Review on"
          type="date"
          value={form.reviewOn}
          onChange={(event) => change({ reviewOn: event.target.value })}
        />
      </Card>
      {GROUPS.map((group) => (
        <section key={group} aria-label={group} className="grid gap-3">
          <h2 className="text-lg font-semibold">{group}</h2>
          <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
            {SUPPORT_SECTIONS.filter((section) => section.group === group).map((section) => {
              const value = form.sections[section.key]!;
              return (
                <Card key={section.key} className="p-4">
                  <fieldset disabled={!may(section)} className="grid min-w-0 gap-3">
                    <legend className="mb-2 font-semibold">{section.title}</legend>
                    {!may(section) && (
                      <p className="text-xs text-muted-foreground">
                        {section.clinical
                          ? 'A nurse or doctor changes this.'
                          : 'A care manager changes this.'}
                      </p>
                    )}
                    {section.level && (
                      <SelectField
                        label={`Assistance: ${section.title.toLowerCase()}`}
                        value={value.level}
                        onChange={(event) =>
                          answer(section.key, {
                            level: event.target.value as SupportAnswer['level'],
                          })
                        }
                      >
                        {SUPPORT_PLAN_LEVELS.map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </SelectField>
                    )}
                    {section.options.map(([option, label]) => (
                      <CheckboxField
                        key={option}
                        label={label}
                        checked={value.options.includes(option)}
                        onChange={(event) =>
                          answer(section.key, {
                            options: event.target.checked
                              ? [...value.options, option]
                              : value.options.filter((item) => item !== option),
                          })
                        }
                      />
                    ))}
                    {section.detail && (
                      <TextField
                        label={section.detail}
                        maxLength={300}
                        value={value.detail}
                        onChange={(event) => answer(section.key, { detail: event.target.value })}
                      />
                    )}
                    <TextareaField
                      label={`Service to be provided: ${section.title.toLowerCase()}`}
                      maxLength={1000}
                      value={value.service}
                      onChange={(event) => answer(section.key, { service: event.target.value })}
                    />
                  </fieldset>
                </Card>
              );
            })}
          </div>
        </section>
      ))}
      <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 grid gap-3 rounded-xl border bg-surface-elevated p-3 shadow-lg lg:bottom-4">
        {problem && <Alert tone="danger">{problem}</Alert>}
        {view.awaitingClinical && !changed && (
          <p className="text-sm font-medium">
            A nurse or doctor must confirm the clinical instructions before approval.
          </p>
        )}
        <div className="flex flex-wrap items-end justify-end gap-2">
          <Button variant="ghost" className="mr-auto" onClick={onClose}>
            Close editor
          </Button>
          <Button loading={run.isPending} disabled={!changed} onClick={submit}>
            Save draft
          </Button>
          {view.may.clinical && view.draft && view.awaitingClinical && (
            <Button
              variant="secondary"
              disabled={changed || run.isPending}
              onClick={() =>
                run.mutate([
                  'POST',
                  `${path}/clinical-signature`,
                  { version: view.draft!.version },
                  'Clinical instructions confirmed.',
                ])
              }
            >
              Confirm clinical instructions
            </Button>
          )}
          {view.may.approve && view.draft && (
            <>
              <TextField
                label="Applies from"
                type="date"
                min={view.today}
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
              <Button
                variant="secondary"
                disabled={changed || view.awaitingClinical || run.isPending}
                onClick={() =>
                  run.mutate(
                    [
                      'POST',
                      `${path}/approval`,
                      { version: view.draft!.version, effectiveFrom: from },
                      'Support plan approved.',
                    ],
                    { onSuccess: onClose },
                  )
                }
              >
                Approve plan
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Plan({ view }: { view: SupportPlanView }) {
  const [editing, setEditing] = useState(false);
  const { resident } = view;
  const mayEdit = view.may.write || view.may.clinical;
  const earlier = view.history.filter((plan) => plan.id !== view.current?.id);
  return (
    <div className="grid min-w-0 gap-4">
      <Card className="grid gap-2 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold break-words">{resident.name}</h2>
            <p className="text-sm break-words text-muted-foreground">
              {resident.reference} · Born {formatDay(resident.dateOfBirth)} ·{' '}
              {resident.room ? `Room ${resident.room}` : 'No room recorded'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view.draft && <Badge tone="warning">Draft not yet approved</Badge>}
            {view.current && view.current.reviewOn < view.today && (
              <Badge tone="danger">Review overdue</Badge>
            )}
            {mayEdit && !editing && (
              <Button onClick={() => setEditing(true)}>
                {view.draft ? 'Edit draft' : view.current ? 'Revise plan' : 'Write plan'}
              </Button>
            )}
          </div>
        </div>
        {resident.allergies && <AllergyNotice warning={resident.allergies} />}
      </Card>
      {editing ? (
        // Stays in place while saving, so that it can close itself once approved.
        <Editor view={view} onClose={() => setEditing(false)} />
      ) : (
        <>
          <Panel title="Plan in force">
            {view.current ? (
              <Approved plan={view.current} />
            ) : (
              <p className="text-sm text-muted-foreground">No approved support plan applies yet.</p>
            )}
          </Panel>
          {earlier.length > 0 && (
            <Panel title="Other approved versions">
              <ul className="grid gap-2">
                {earlier.map((plan) => (
                  <li key={plan.id}>
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
                        Version {plan.number}, from{' '}
                        {plan.effectiveFrom && formatDay(plan.effectiveFrom)}
                      </summary>
                      <Approved plan={plan} />
                    </details>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

/** Choose a resident, then read or write their Interim Support Plan. */
export function SupportPlan({ initial }: { initial: string }) {
  const [resident, setResident] = useState(initial);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search).trim();
  const residents = useQuery({
    queryKey: ['residents', 'support-plan', term],
    queryFn: ({ signal }) =>
      getData<ResidentSummary[]>(
        `/residents?pageSize=100&search=${encodeURIComponent(term)}`,
        signal,
      ),
  });
  const view = useQuery({
    queryKey: ['care', 'support-plan', resident],
    enabled: resident !== '',
    queryFn: ({ signal }) =>
      getData<SupportPlanView>(`/care/residents/${resident}/support-plan`, signal),
  });
  const rows = residents.data ?? [];
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <Card className="grid items-start gap-3 p-4 sm:grid-cols-2">
        <SelectField
          label="Resident"
          value={resident}
          onChange={(event) => setResident(event.target.value)}
        >
          <option value="" disabled>
            Choose a resident
          </option>
          {resident && !rows.some((row) => row.id === resident) && (
            <option value={resident}>The chosen resident</option>
          )}
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {row.firstName} {row.lastName} · {row.reference}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Find a resident"
          type="search"
          placeholder="Name or reference"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </Card>
      {resident && <Loaded query={view}>{(data) => <Plan key={resident} view={data} />}</Loaded>}
    </div>
  );
}
