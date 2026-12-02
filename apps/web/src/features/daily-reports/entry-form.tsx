'use client';

import { ApiError } from '@carenest/api-client';
import type { DailyReportDetail } from '@carenest/types';
import {
  Alert,
  Button,
  cn,
  SelectMenuField,
  TextareaField,
  TextField,
  TimeField,
} from '@carenest/ui';
import {
  categoryInfo,
  type DailyCategoryKey,
  type DailyDraftInput,
  type DailyEntryInput,
  dailyEntrySchema,
  fieldsOf,
  MORNING_ACTIVITIES,
} from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useSave } from '@/features/organizations/shared';
import { errorMessage, send } from '@/lib/api';
import { clockNow } from '@/lib/clock';
import { DraftsContext, type SaveState } from './drafts';
import { CategoryField, type FieldValue } from './fields';
import { reportKey } from './shared';

/** The amounts most often drunk, in millilitres. */
const QUICK_FLUID = [50, 100, 150, 200, 250];

/** How long typing must pause before the draft is saved. */
const PAUSE_MS = 1_500;

const STATES: Record<SaveState, string> = {
  clean: '',
  unsaved: 'Unsaved changes',
  saving: 'Saving',
  saved: 'All changes saved. Not yet part of the report.',
  failed: 'Draft could not be saved',
  offline: 'Connection unavailable. Changes are not saved.',
  locked: 'The report is locked',
};

const clockIn = (timezone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());

const blank = (timezone: string): DailyDraftInput => ({
  time: clockIn(timezone),
  data: {},
  note: '',
  followUp: '',
  reviewReason: '',
  correctsId: null,
});

const withPreset = (form: DailyDraftInput, preset?: Record<string, string>) =>
  preset ? { ...form, data: { ...form.data, ...preset } } : form;

/** What was typed, as the API expects it: empty fields left out and numbers as numbers. */
export function toEntry(category: DailyCategoryKey, form: DailyDraftInput) {
  const data: Record<string, unknown> = {};
  // A morning activity names itself; its fields follow from that.
  if (category === 'MORNING') data.activity = form.data.activity;
  for (const field of fieldsOf(category, form.data)) {
    const value = form.data[field.name];
    if (value === undefined || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    data[field.name] = field.type === 'number' ? Number(value) : value;
  }
  return {
    category,
    time: form.time,
    data,
    note: form.note.trim() || null,
    followUp: form.followUp.trim() || null,
    reviewReason: form.reviewReason.trim() || null,
    correctsId: form.correctsId,
  };
}

/**
 * Records one observation. While it is typed it is kept as a private draft on the server: nothing
 * is stored in the browser, and nothing enters the report until it is recorded.
 */
export function EntryForm({
  report,
  category,
  correcting,
  onDone,
  collect,
  preset,
}: {
  report: DailyReportDetail;
  category: DailyCategoryKey;
  /** An own entry to replace. */
  correcting?: DailyReportDetail['content']['entries'][number] | null;
  onDone?: () => void;
  /** In an amendment, entries are gathered and sent together, without drafts. */
  collect?: (entry: DailyEntryInput) => void;
  /** Answers already known from where the form was opened, such as which meal. */
  preset?: Record<string, string>;
}) {
  const info = categoryInfo(category);
  const queryClient = useQueryClient();
  const save = useSave();
  const stored = collect ? undefined : report.drafts.find((d) => d.category === category);
  const [form, setForm] = useState<DailyDraftInput>(() =>
    correcting
      ? {
          time: correcting.time,
          data: correcting.data as DailyDraftInput['data'],
          note: correcting.note ?? '',
          followUp: correcting.followUp ?? '',
          reviewReason: correcting.reviewReason ?? '',
          correctsId: correcting.id,
        }
      : withPreset(
          (stored?.value as DailyDraftInput | undefined) ?? blank(report.timezone),
          preset,
        ),
  );
  const [state, setState] = useState<SaveState>(stored && !correcting ? 'saved' : 'clean');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const [recording, setRecording] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<DailyDraftInput | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  // The same key for the same content, so that a repeated press records it once.
  const key = useRef<string | null>(null);
  const draftPath = `/daily-reports/${report.id}/drafts/${category}`;

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const value = pending.current;
    if (!value) return chain.current;
    pending.current = null;
    // One save at a time, in the order they were typed.
    chain.current = chain.current.then(async () => {
      if (!navigator.onLine) {
        pending.current ??= value;
        setState('offline');
        return;
      }
      setState('saving');
      try {
        const saved = await send<{ savedAt: string }>('PUT', draftPath, value);
        queryClient.setQueryData<DailyReportDetail>(reportKey(report.id), (old) =>
          old
            ? {
                ...old,
                drafts: [
                  ...old.drafts.filter((d) => d.category !== category),
                  { category, value, savedAt: saved.savedAt },
                ],
              }
            : old,
        );
        setState(pending.current ? 'unsaved' : 'saved');
      } catch (error) {
        if (error instanceof ApiError && error.code === 'REPORT_LOCKED') {
          setState('locked');
          return;
        }
        pending.current ??= value;
        setState(error instanceof ApiError && error.status === 0 ? 'offline' : 'failed');
      }
    });
    return chain.current;
  }, [category, draftPath, queryClient, report.id]);

  const drafts = useContext(DraftsContext);
  const shared = collect ? null : drafts;
  useEffect(() => {
    if (!shared) return;
    shared.set(category, {
      state,
      flush,
      drop: () => {
        clearTimeout(timer.current);
        pending.current = null;
      },
      saved: () => pending.current === null,
    });
    return () => shared.remove(category);
  }, [shared, category, state, flush]);

  // Leaving the section keeps what was typed.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [flush]);
  const atRisk = state === 'unsaved' || state === 'failed' || state === 'offline';
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  const change = (patch: Partial<DailyDraftInput>) => {
    const next = { ...form, ...patch };
    setForm(next);
    key.current = null;
    if (collect) return;
    pending.current = next;
    setState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), PAUSE_MS);
  };
  const set = (name: string, value: FieldValue) => {
    const data = { ...form.data };
    if (value === undefined) delete data[name];
    else data[name] = value;
    change({ data });
  };

  const reset = () => {
    clearTimeout(timer.current);
    pending.current = null;
    setForm(blank(report.timezone));
    setErrors({});
    setProblem('');
    setState('clean');
    key.current = null;
  };

  const record = async () => {
    setProblem('');
    const body = toEntry(category, form);
    const checked = dailyEntrySchema.safeParse(body);
    if (!checked.success) {
      setErrors(
        Object.fromEntries(
          checked.error.issues.map((issue) => [String(issue.path.at(-1)), issue.message]),
        ),
      );
      setProblem('Check the marked fields.');
      return;
    }
    setErrors({});
    if (collect) {
      collect(body as DailyEntryInput);
      reset();
      onDone?.();
      return;
    }
    setRecording(true);
    // A draft save arriving afterwards would bring the form back.
    clearTimeout(timer.current);
    pending.current = null;
    await chain.current;
    try {
      key.current ??= crypto.randomUUID();
      await save('POST', `/daily-reports/${report.id}/entries`, body, 'Recorded.', {
        'idempotency-key': key.current,
      });
      reset();
      onDone?.();
    } catch (error) {
      setProblem(errorMessage(error));
      setState('unsaved');
      pending.current = form;
    } finally {
      setRecording(false);
    }
  };

  const discard = async () => {
    reset();
    onDone?.();
    if (collect) return;
    try {
      await chain.current;
      await save('DELETE', draftPath, undefined, 'Draft discarded.');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <form
      method="post"
      noValidate
      aria-label={`${correcting ? 'Correct' : 'Add to'} ${info.title.toLowerCase()}`}
      className="grid gap-4 rounded-xl border bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void record();
      }}
    >
      <h3 className="font-semibold">
        {correcting ? `Correct the entry of ${correcting.time}` : 'New observation'}
      </h3>
      {info.guidance && <p className="text-sm text-muted-foreground">{info.guidance}</p>}
      {problem && <Alert tone="danger">{problem}</Alert>}
      <TimeField
        label="Time observed"
        hint={`Facility time (${report.timezone})`}
        error={errors.time}
        value={form.time}
        now={() => clockNow(report.timezone)}
        onValueChange={(time) => change({ time })}
      />
      {category === 'MORNING' && (
        <SelectMenuField
          label="Activity"
          error={errors.activity}
          value={String(form.data.activity ?? '')}
          onChange={(event) => change({ data: { activity: event.target.value } })}
        >
          <option value="">Choose</option>
          {MORNING_ACTIVITIES.map((activity) => (
            <option key={activity.key} value={activity.key}>
              {activity.title}
            </option>
          ))}
        </SelectMenuField>
      )}
      {fieldsOf(category, form.data)
        .filter((field) => !field.professional || report.may.add.includes('VITALS'))
        .map((field) => (
          <div key={field.name} className="grid gap-2">
            <CategoryField
              field={field}
              value={form.data[field.name] as FieldValue}
              side={String(form.data.side ?? '')}
              error={errors[field.name]}
              onChange={(value) => set(field.name, value)}
            />
            {category === 'HYDRATION' && field.name === 'consumedMl' && (
              <div role="group" aria-label="Quick amounts" className="flex flex-wrap gap-2">
                {QUICK_FLUID.map((amount) => (
                  <Button
                    key={amount}
                    variant="secondary"
                    aria-pressed={Number(form.data.consumedMl) === amount}
                    onClick={() => set('consumedMl', String(amount))}
                  >
                    {amount} ml
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}
      <TextareaField
        label="Note (optional)"
        maxLength={2000}
        value={form.note}
        onChange={(event) => change({ note: event.target.value })}
      />
      <details className="grid gap-3">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-primary">
          Follow-up or review
        </summary>
        <div className="grid gap-3">
          <TextField
            label="Follow-up needed (optional)"
            maxLength={1000}
            value={form.followUp}
            onChange={(event) => change({ followUp: event.target.value })}
          />
          <TextField
            label="Ask a nurse or doctor to look (optional)"
            hint="Say why. For anything urgent, tell someone now."
            maxLength={500}
            value={form.reviewReason}
            onChange={(event) => change({ reviewReason: event.target.value })}
          />
        </div>
      </details>
      {!collect && (
        <p
          role="status"
          className={cn(
            'min-h-5 text-sm',
            state === 'failed' || state === 'offline' || state === 'locked'
              ? 'font-medium text-danger'
              : 'text-muted-foreground',
          )}
        >
          {STATES[state]}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {(state !== 'clean' || correcting) && (
          <Button variant="secondary" onClick={() => void discard()}>
            {correcting ? 'Cancel' : 'Discard'}
          </Button>
        )}
        {/* Where the page has one Save Draft for every section, a second is not needed. */}
        {!collect && !drafts && (
          <Button
            variant="secondary"
            disabled={state === 'locked'}
            onClick={() => {
              pending.current = form;
              void flush();
            }}
          >
            Save draft
          </Button>
        )}
        <Button type="submit" loading={recording} disabled={state === 'locked'}>
          {collect ? 'Add to amendment' : 'Record in report'}
        </Button>
      </div>
    </form>
  );
}
