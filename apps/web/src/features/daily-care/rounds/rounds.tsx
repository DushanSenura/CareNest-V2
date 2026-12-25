'use client';

import type { RoundItem, RoundView } from '@carenest/types';
import { Alert, Badge, Button, Card, cn, EmptyState } from '@carenest/ui';
import { CARE_ROUNDS, roundActivity } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bed,
  Clipboard,
  Coffee,
  Dumbbell,
  Droplets,
  Footprints,
  Hand,
  Heart,
  type LucideIcon,
  Moon,
  RefreshCw,
  Shield,
  Shirt,
  Smile,
  Sparkles,
  Stethoscope,
  Toilet,
  Users,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';
import { RecordSlotDialog } from '@/features/care/record-dialogs';
import { AllergyNotice } from '@/features/clinical/shared';
import { Loaded } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { Resident as MorningResident } from '../morning/assessment';
import { ResidentChooser } from '../resident-chooser';
import { RecordPanel } from './record-panel';

const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  toilet: Toilet,
  bed: Bed,
  footprints: Footprints,
  dumbbell: Dumbbell,
  users: Users,
  stethoscope: Stethoscope,
  clipboard: Clipboard,
  sparkles: Sparkles,
  smile: Smile,
  hand: Hand,
  shirt: Shirt,
  moon: Moon,
  heart: Heart,
  'refresh-cw': RefreshCw,
  droplets: Droplets,
  shield: Shield,
};

type Tone = 'neutral' | 'success' | 'warning' | 'danger';
const TONES: Record<string, Tone> = {
  COMPLETED: 'success',
  PARTIALLY_COMPLETED: 'warning',
  OVERDUE: 'warning',
  MISSED: 'danger',
  UNABLE: 'danger',
  REQUIRES_REVIEW: 'danger',
};
const STATE_LABELS: Record<string, string> = {
  UNABLE: 'Unable to complete',
  REQUIRES_REVIEW: 'Requires review',
};
const stateLabel = (state: string) => STATE_LABELS[state] ?? humanise(state);

function ActivityCard({
  item,
  may,
  onRecord,
  onPlan,
}: {
  item: RoundItem;
  may: boolean;
  onRecord: () => void;
  onPlan: () => void;
}) {
  const Icon = ICONS[item.icon] ?? Clipboard;
  const plan = item.kind === 'CARE_PLAN';
  return (
    <li
      aria-label={item.title}
      className="grid min-w-0 gap-2 rounded-xl border bg-surface p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Icon aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-medium break-words">
              {item.title}
              <span className="text-muted-foreground"> · {item.time}</span>
            </h3>
            <p className="text-xs text-muted-foreground">
              {item.source}
              {!item.required && ' · optional'}
              {item.planned && ` · ${item.planned} planned`}
            </p>
          </div>
        </div>
        <Badge tone={TONES[item.state] ?? 'neutral'}>{stateLabel(item.state)}</Badge>
      </div>
      {item.service && <p className="text-sm">Service: {item.service}</p>}
      {item.instruction && (
        <p className="rounded-lg bg-primary/5 p-2 text-sm break-words">{item.instruction}</p>
      )}
      {item.detail && <p className="text-sm break-words text-muted-foreground">{item.detail}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {item.lastRecordedAt
            ? `Last recorded ${formatDateTime(item.lastRecordedAt)} by ${item.by}${
                item.records > 1 ? ` · ${item.records} records` : ''
              }`
            : 'Not recorded yet'}
        </p>
        {may && (
          <Button
            variant={item.state === 'PENDING' || item.state === 'OVERDUE' ? 'primary' : 'secondary'}
            size="sm"
            aria-label={`${item.records ? 'Record again' : 'Record'}: ${item.title}`}
            onClick={plan ? onPlan : onRecord}
          >
            {item.records ? 'Record again' : 'Record'}
          </Button>
        )}
      </div>
    </li>
  );
}

function Round({ view }: { view: RoundView }) {
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState<{ key: string } | null>(null);
  const [slot, setSlot] = useState<RoundItem | null>(null);
  // What was recorded shows in every view of the day: rounds, summary, timeline and charts.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
  const { progress } = view;
  const definition = recording ? roundActivity(recording.key) : undefined;

  return (
    <div className="grid min-w-0 gap-4">
      {view.warnings.map((warning) => (
        <Alert key={warning} tone="info">
          {warning}
        </Alert>
      ))}
      {!view.open && <Alert tone="info">This day is closed. It is shown as read only.</Alert>}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {progress.percent === null
          ? 'Nothing is required in this round.'
          : `${progress.completed} of ${progress.applicable} required done · ${progress.pending} to do${
              progress.overdue ? ` · ${progress.overdue} overdue` : ''
            }${progress.missed ? ` · ${progress.missed} missed` : ''}`}
      </p>
      {view.items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Nothing is scheduled in this round" />
        </Card>
      ) : (
        <ul aria-label="Scheduled care" className="grid gap-3">
          {view.items.map((item) => (
            <ActivityCard
              key={item.key}
              item={item}
              may={
                view.may.write &&
                (!item.clinical || view.may.clinical) &&
                // A care plan activity is recorded on its own calendar day, while that day lasts.
                (item.kind !== 'CARE_PLAN' || item.date === view.today)
              }
              onRecord={() => setRecording({ key: item.key })}
              onPlan={() => setSlot(item)}
            />
          ))}
        </ul>
      )}
      {view.may.write && view.unscheduled.length > 0 && (
        <Card className="grid gap-2 p-4">
          <h3 className="font-medium">Record other care</h3>
          <p className="text-sm text-muted-foreground">
            Care that is not scheduled can always be recorded.
          </p>
          <div className="flex flex-wrap gap-2">
            {view.unscheduled
              .filter((item) => !item.clinical || view.may.clinical)
              .map((item) => {
                const Icon = ICONS[item.icon] ?? Clipboard;
                return (
                  <Button
                    key={item.key}
                    variant="secondary"
                    size="sm"
                    onClick={() => setRecording({ key: item.key })}
                  >
                    <Icon aria-hidden />
                    {item.title}
                  </Button>
                );
              })}
          </div>
        </Card>
      )}
      {view.records.length > 0 && (
        <Card className="grid gap-2 p-4">
          <h3 className="font-medium">Recorded in this round</h3>
          <ul className="divide-y text-sm" aria-label="Round records">
            {view.records.map((record) => (
              <li key={record.id} className="grid gap-0.5 py-2">
                <p className="font-medium break-words">
                  {record.title} · {stateLabel(record.status)}
                </p>
                <p className="text-muted-foreground">
                  {record.time} · {record.by}
                  {record.assistance && ` · ${humanise(record.assistance)}`}
                </p>
                {record.detail && <p className="break-words">{record.detail}</p>}
                {record.note && <p className="break-words text-muted-foreground">{record.note}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {definition && recording && (
        <RecordPanel
          key={recording.key}
          residentId={view.residentId}
          name={view.resident.name}
          round={view.round}
          date={view.date}
          timezone={view.timezone}
          activity={definition}
          item={view.items.find((item) => item.key === recording.key) ?? null}
          onClose={() => setRecording(null)}
          onSaved={() => {
            setRecording(null);
            void refresh();
          }}
        />
      )}
      {slot?.activityId && (
        <RecordSlotDialog
          residentId={view.residentId}
          name={view.resident.name}
          date={slot.date ?? view.date}
          slot={
            {
              activityId: slot.activityId,
              dueTime: slot.time,
              title: slot.title,
              category: slot.category ?? 'OTHER',
            } as Parameters<typeof RecordSlotDialog>[0]['slot']
          }
          onClose={() => {
            setSlot(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

/** One resident's day in four rounds. The morning keeps its own, fuller working view. */
function Workspace({ id }: { id: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const view = useQuery({
    queryKey: ['daily-reports', 'rounds', id, chosen],
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<RoundView>(
        `/daily-reports/rounds/residents/${id}${chosen ? `?round=${chosen}` : ''}`,
        signal,
      ),
  });
  return (
    <Loaded query={view}>
      {(data) => (
        <div className="grid min-w-0 gap-4">
          <Card className="grid gap-1 p-4">
            <h2 className="text-lg font-semibold break-words">{data.resident.name}</h2>
            <p className="text-sm text-muted-foreground">
              {[data.resident.reference, data.resident.room && `Room ${data.resident.room}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {data.resident.allergies && <AllergyNotice warning={data.resident.allergies} />}
            {data.resident.dietaryRequirements && (
              <p className="text-sm">Diet: {data.resident.dietaryRequirements}</p>
            )}
            {data.resident.mobilityNeeds && (
              <p className="text-sm">Mobility: {data.resident.mobilityNeeds}</p>
            )}
          </Card>
          <div
            role="group"
            aria-label="Care rounds"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {CARE_ROUNDS.map(([key, title]) => {
              const summary = data.rounds.find((item) => item.round === key);
              const selected = data.round === key;
              const now = data.current.round === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setChosen(key)}
                  className={cn(
                    'grid gap-0.5 rounded-xl border p-3 text-left',
                    selected ? 'border-primary bg-primary/10' : 'bg-surface hover:bg-primary/5',
                  )}
                >
                  <span className="flex items-center justify-between gap-2 font-medium">
                    {title}
                    {now && <Badge tone="success">Now</Badge>}
                  </span>
                  <span
                    className={cn(
                      'text-xs',
                      selected ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {summary ? `${summary.from}–${summary.to}` : ''}
                  </span>
                  <span
                    className={cn(
                      'text-xs',
                      selected ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {summary?.progress.percent === null || !summary
                      ? 'Nothing required'
                      : `${summary.progress.completed}/${summary.progress.applicable} done`}
                  </span>
                </button>
              );
            })}
          </div>
          {data.round === 'MORNING' ? (
            <MorningResident key={id} id={id} />
          ) : (
            <Round key={`${data.round}-${data.date}`} view={data} />
          )}
        </div>
      )}
    </Loaded>
  );
}

/** Choose a resident, then work through the rounds of the day. */
export function CareRounds({ initial }: { initial: string | null }) {
  return <ResidentChooser initial={initial}>{(id) => <Workspace id={id} />}</ResidentChooser>;
}
