'use client';

import type { MorningBowelMonth, MorningItem, MorningView } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import type { MorningSectionKey } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { RecordSlotDialog } from '@/features/care/record-dialogs';
import { VitalsDialog } from '@/features/clinical/vitals';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { ActivityCard, ItemFrame, StateBadge } from './activity-card';
import type { Addition } from './quick-add';
import { formOf, type MorningForms } from './use-forms';

export interface SectionProps {
  view: MorningView;
  items: MorningItem[];
  forms: MorningForms;
  add: (addition: Addition) => void;
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 rounded-xl border bg-surface p-3 text-sm sm:p-4">
      <h3 className="font-medium">{title}</h3>
      {children}
    </div>
  );
}

const Lines = ({ lines, empty }: { lines: string[]; empty: string }) =>
  lines.length ? (
    <ul className="grid gap-1">
      {lines.map((line, index) => (
        <li key={index} className="break-words">
          {line}
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-muted-foreground">{empty}</p>
  );

function Observe({
  view,
  add,
  label,
  addition,
}: Pick<SectionProps, 'view' | 'add'> & { label: string; addition: Addition }) {
  if (!view.may.write) return null;
  return (
    <div>
      <Button variant="secondary" size="sm" onClick={() => add(addition)}>
        {label}
      </Button>
    </div>
  );
}

const GROUPS = [
  ['BEFORE_BREAKFAST', 'Before breakfast'],
  ['WITH_BREAKFAST', 'With breakfast'],
  ['AFTER_BREAKFAST', 'After breakfast'],
  ['OTHER', 'Other morning times'],
] as const;

function Medicines({ view, treatment }: { view: MorningView; treatment: boolean }) {
  const list = view.medications.filter((item) => item.treatment === treatment);
  if (!list.length) {
    return (
      <p className="text-muted-foreground">
        No {treatment ? 'prescribed treatment' : 'medicine'} is scheduled this morning.
      </p>
    );
  }
  return (
    <>
      {GROUPS.map(([group, title]) => {
        const members = list.filter((item) => item.group === group);
        if (!members.length) return null;
        return (
          <div key={group} className="grid gap-1">
            <h4 className="font-medium text-muted-foreground">{title}</h4>
            <ul className="grid gap-2">
              {members.map((item) => (
                <li
                  key={`${item.id}:${item.time}`}
                  className="flex flex-wrap items-start justify-between gap-2 border-t pt-2"
                >
                  <div className="min-w-0 break-words">
                    <p className="font-medium">
                      {item.time} · {item.name}
                    </p>
                    <p>
                      {item.dose} · {item.route}
                      {item.instructions && ` · ${item.instructions}`}
                    </p>
                    {item.outcome && (
                      <p className="text-muted-foreground">
                        {item.administeredAt} · {item.by}
                      </p>
                    )}
                  </div>
                  <Badge
                    tone={
                      item.outcome === 'ADMINISTERED'
                        ? 'success'
                        : item.outcome
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {item.outcome ? humanise(item.outcome) : 'Scheduled'}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

function BowelMonth({ view }: { view: MorningView }) {
  const [shown, setShown] = useState(false);
  const month = view.date.slice(0, 7);
  const query = useQuery({
    queryKey: ['daily-reports', 'bowel', view.residentId, month],
    enabled: shown,
    queryFn: ({ signal }) =>
      getData<MorningBowelMonth>(
        `/daily-reports/morning/residents/${view.residentId}/bowel/${month}`,
        signal,
      ),
  });
  return (
    <Note title="Morning bowel chart of this month">
      <div>
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? 'Hide chart' : 'Show chart'}
        </Button>
      </div>
      {shown && (
        <Loaded query={query}>
          {(data) => (
            <>
              <p className="text-muted-foreground">
                A day without an observation is blank. It does not mean “not opened”.
              </p>
              <ul className="grid grid-cols-4 gap-1 sm:grid-cols-7">
                {data.days.map((day) => (
                  <li
                    key={day.date}
                    title={day.detail ?? undefined}
                    className="grid rounded-lg border px-2 py-1 text-center"
                  >
                    <span className="text-xs text-muted-foreground">
                      {Number(day.date.slice(8))}
                      <span className="sr-only"> {formatDay(day.date)}</span>
                    </span>
                    <span className="text-xs font-medium">
                      {day.status ? day.status.replace('_', ' ') : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Loaded>
      )}
    </Note>
  );
}

function Health({ view, add }: Pick<SectionProps, 'view' | 'add'>) {
  const [measuring, setMeasuring] = useState(false);
  const queryClient = useQueryClient();
  if (!view.health.length) {
    return (
      <Note title="No health check is scheduled">
        <p className="text-muted-foreground">
          Measurements appear here only when a nurse or doctor schedules them for this resident.
        </p>
      </Note>
    );
  }
  return (
    <>
      <ul className="grid gap-3">
        {view.health.map((check) => (
          <li key={check.key} className="grid gap-2 rounded-xl border bg-surface p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-medium">
                  {check.title} · {check.time}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {check.required ? 'Required' : 'Optional'} · recorded by a nurse or doctor
                  {check.measure === 'mood' && ' or in a wellbeing observation'}
                </p>
              </div>
              <StateBadge state={check.state} />
            </div>
            {check.observedAt && (
              <p className="text-sm">
                {check.value ? `${check.value} ${check.unit}` : 'Recorded'} · {check.observedAt}
                {check.by && ` · ${check.by}`}
              </p>
            )}
            {view.may.write && check.measure === 'mood' ? (
              <Observe
                view={view}
                add={add}
                label="Record wellbeing"
                addition={{ category: 'WELLBEING' }}
              />
            ) : (
              view.may.measure && (
                <div>
                  <Button variant="secondary" size="sm" onClick={() => setMeasuring(true)}>
                    Record measurement
                  </Button>
                </div>
              )
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        A measurement answers a check when taken within an hour of its time.
      </p>
      {measuring && (
        <VitalsDialog
          residentId={view.residentId}
          onClose={() => {
            setMeasuring(false);
            void queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
          }}
        />
      )}
    </>
  );
}

/** One section: its activities, and the records of other modules that belong with them. */
export function SectionBody({
  section,
  view,
  items,
  forms,
  add,
}: SectionProps & { section: MorningSectionKey }) {
  const { href } = useUser();
  const queryClient = useQueryClient();
  const [slot, setSlot] = useState<MorningItem | null>(null);
  const activities = items.filter((item) => item.kind === 'ACTIVITY');
  const carePlan = items.filter((item) => item.kind === 'CARE_PLAN');
  const only = activities.length === 1 && (section === 'WAKE' || section === 'HANDOVER');
  const find = (key: string) => items.find((item) => item.key === key);
  const breakfast = find('BREAKFAST');
  const snack = find('SNACK');
  const bowel = find('BOWEL');
  const diet = view.diet;

  return (
    <div className="grid min-w-0 gap-3">
      {section === 'WAKE' && (
        <Note title="Overnight record">
          <Lines lines={view.overnight} empty="Nothing was recorded about the night." />
        </Note>
      )}
      {section === 'BREAKFAST' && (
        <Note title="Dietary instructions">
          {view.resident.allergies?.items.length ? (
            <Alert tone="danger">
              Allergies: {view.resident.allergies.items.map((item) => item.substance).join(', ')}
            </Alert>
          ) : null}
          {diet ? (
            <Lines
              lines={[
                `Food texture: ${diet.texture}`,
                `Fluid consistency: ${diet.fluids}`,
                diet.dietTypes.length ? `Diet: ${diet.dietTypes.join(', ')}` : '',
                diet.avoid.length ? `Avoid: ${diet.avoid.join(', ')}` : '',
                diet.preferences ? `Preferences: ${diet.preferences}` : '',
                diet.instructions ? `Instructions: ${diet.instructions}` : '',
              ].filter(Boolean)}
              empty=""
            />
          ) : (
            <p>No approved dietary plan.</p>
          )}
          {view.support?.sections
            .filter((item) => ['diet', 'fluids', 'meal-assistance'].includes(item.key))
            .map((item) => (
              <p key={item.key}>
                Support plan, {item.title.toLowerCase()}:{' '}
                {[item.level, ...item.choices, item.detail, item.service]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ))}
          {view.menu.length > 0 && <p>On the breakfast menu: {view.menu.join(', ')}</p>}
        </Note>
      )}
      {section === 'MEDICATION' && (
        <>
          <Note title="Scheduled medicines">
            <Medicines view={view} treatment={false} />
          </Note>
          <Note title="Scheduled treatments">
            {view.support?.sections
              .filter((item) => ['medications', 'skin-eye'].includes(item.key))
              .map((item) => (
                <p key={item.key}>
                  Support plan, {item.title.toLowerCase()}:{' '}
                  {[...item.choices, item.detail, item.service].filter(Boolean).join(' · ')}
                </p>
              ))}
            <Medicines view={view} treatment />
          </Note>
          <p className="text-sm text-muted-foreground">
            Doses and treatments are recorded only in the medication record.{' '}
            {view.may.medications ? (
              <Link
                className="font-medium text-primary underline"
                href={href('medication-schedule')}
              >
                Open the medication schedule
              </Link>
            ) : (
              'This list is read only for your role.'
            )}
          </p>
        </>
      )}
      {section === 'HEALTH' && <Health view={view} add={add} />}
      {section === 'HANDOVER' && (
        <Note title="From this morning’s records">
          <Lines lines={view.summary} empty="Nothing recorded yet." />
          {view.may.write && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const form = forms.forms.HANDOVER ?? formOf('HANDOVER');
                  forms.change('HANDOVER', {
                    ...form,
                    data: { ...form.data, summary: view.summary.join(' ').slice(0, 1000) },
                  });
                }}
              >
                Copy into my handover
              </Button>
            </div>
          )}
        </Note>
      )}

      <ul className="grid min-w-0 gap-3">
        {breakfast && section === 'BREAKFAST' && (
          <ItemFrame
            item={breakfast}
            actions={
              view.may.write && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => add({ category: 'NUTRITION', preset: { meal: 'BREAKFAST' } })}
                >
                  Record breakfast
                </Button>
              )
            }
          />
        )}
        {snack && section === 'BREAKFAST' && (
          <ItemFrame
            item={snack}
            actions={
              view.may.write && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => add({ category: 'NUTRITION', preset: { meal: 'MORNING_SNACK' } })}
                >
                  Add snack
                </Button>
              )
            }
          />
        )}
        {activities.map((item) => (
          <ActivityCard key={item.key} view={view} item={item} forms={forms} startOpen={only} />
        ))}
        {bowel && section === 'TOILETING' && (
          <ItemFrame
            item={bowel}
            actions={
              view.may.write && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => add({ category: 'ELIMINATION', preset: { kind: 'BOWEL' } })}
                >
                  Record bowel observation
                </Button>
              )
            }
          />
        )}
        {carePlan.map((item) => (
          <ItemFrame
            key={item.key}
            item={item}
            actions={
              view.may.write &&
              view.may.care &&
              !item.recordedAt && (
                <Button variant="secondary" size="sm" onClick={() => setSlot(item)}>
                  Record care plan activity
                </Button>
              )
            }
          />
        ))}
      </ul>

      {section === 'BREAKFAST' && (
        <Note title="Fluids this morning">
          <p>
            {view.fluids.totalMl} ml recorded
            {view.fluids.targetMl
              ? ` · individual daily target ${view.fluids.targetMl} ml`
              : ' · no individual target'}
          </p>
          <Lines
            lines={view.fluids.records.map(
              (item) => `${item.time} · ${item.text}${item.by ? ` · ${item.by}` : ''}`,
            )}
            empty="No drink recorded."
          />
          <Observe view={view} add={add} label="Add drink" addition={{ category: 'HYDRATION' }} />
        </Note>
      )}
      {section === 'TOILETING' && <BowelMonth view={view} />}
      {section === 'SKIN_EYE' && (
        <>
          <Observe
            view={view}
            add={add}
            label="Add skin or wound observation"
            addition={{ category: 'SKIN' }}
          />
          <p className="text-sm text-muted-foreground">
            Prescribed creams, eye drops and dressings are listed under Medication and treatment.
          </p>
        </>
      )}
      {section === 'MOBILITY' && (
        <>
          {view.therapy.length > 0 && (
            <Note title="Therapy sessions">
              <Lines
                lines={view.therapy.map(
                  (item) =>
                    `${item.time} · ${item.purpose} · ${item.minutes} minutes · ${item.status}`,
                )}
                empty=""
              />
            </Note>
          )}
          <Observe
            view={view}
            add={add}
            label="Add mobility observation"
            addition={{ category: 'MOBILITY' }}
          />
        </>
      )}
      {section === 'ENVIRONMENT' && (
        <p className="text-sm text-muted-foreground">
          Report faults as{' '}
          <Link className="font-medium text-primary underline" href={href('maintenance-requests')}>
            a maintenance request
          </Link>{' '}
          and accidents or near misses as{' '}
          <Link className="font-medium text-primary underline" href={href('incidents')}>
            an incident
          </Link>
          .
        </p>
      )}
      {slot && (
        <RecordSlotDialog
          residentId={view.residentId}
          name={view.resident.name}
          date={view.date}
          slot={
            {
              activityId: slot.activityId!,
              dueTime: slot.time!,
              title: slot.title,
              category: 'OTHER',
            } as Parameters<typeof RecordSlotDialog>[0]['slot']
          }
          onClose={() => {
            setSlot(null);
            void queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
          }}
        />
      )}
    </div>
  );
}
