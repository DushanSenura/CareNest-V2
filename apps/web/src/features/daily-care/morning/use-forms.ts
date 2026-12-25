'use client';

import { ApiError } from '@carenest/api-client';
import type { DailyEntryView, MorningView } from '@carenest/types';
import {
  type DailyDraftInput,
  dailyEntrySchema,
  fieldsOf,
  morningActivity,
} from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, send } from '@/lib/api';

export type SaveState = 'clean' | 'unsaved' | 'saving' | 'kept' | 'saved' | 'failed' | 'locked';
export type Forms = Record<string, DailyDraftInput>;

/** How long typing must pause before the draft is saved. */
const PAUSE_MS = 1_500;

export const clockIn = (timezone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

/** The standing entries of an activity, oldest first. */
export const entriesFor = (view: MorningView, activity: string): DailyEntryView[] =>
  view.entries
    .filter(
      (entry) =>
        entry.category === 'MORNING' && !entry.replaced && entry.data.activity === activity,
    )
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

/** A form to start from: empty, or an own entry that is being changed. */
export const formOf = (activity: string, entry?: DailyEntryView | null): DailyDraftInput => ({
  time: entry?.time ?? '',
  data: { ...(entry?.data as DailyDraftInput['data'] | undefined), activity },
  note: entry?.note ?? '',
  followUp: entry?.followUp ?? '',
  reviewReason: entry?.reviewReason ?? '',
  correctsId: entry?.id ?? null,
});

function toEntry(form: DailyDraftInput, timezone: string) {
  const data: Record<string, unknown> = { activity: form.data.activity };
  for (const field of fieldsOf('MORNING', form.data)) {
    const value = form.data[field.name];
    if (value === undefined || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    data[field.name] = field.type === 'number' ? Number(value) : value;
  }
  return {
    category: 'MORNING' as const,
    // Left empty, the time is the time of saving.
    time: form.time || clockIn(timezone),
    data,
    note: form.note.trim() || null,
    followUp: form.followUp.trim() || null,
    reviewReason: form.reviewReason.trim() || null,
    correctsId: form.correctsId,
  };
}

/**
 * What has been typed for one resident's morning. It is kept as a private draft on the server
 * while typing, never in the browser, and enters the report when Save Draft is pressed.
 */
export function useMorningForms(view: MorningView) {
  const queryClient = useQueryClient();
  const [forms, setForms] = useState<Forms>(() => (view.draft?.forms as Forms | undefined) ?? {});
  const [state, setState] = useState<SaveState>(view.draft ? 'kept' : 'clean');
  const [savedAt, setSavedAt] = useState<string | null>(view.draft?.savedAt ?? null);
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({});
  const [problem, setProblem] = useState('');
  const latest = useRef(forms);
  const dirty = useRef(false);
  const report = useRef(view.report?.id ?? null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // One key for the same content, so that a repeated press records it once. The body is kept with
  // it: a time left empty must not move on between the attempt and the retry.
  const keys = useRef(new Map<string, { once: string; body: ReturnType<typeof toEntry> }>());

  const put = (next: Forms) => {
    latest.current = next;
    setForms(next);
  };

  /** Today's report, started if nobody has yet. */
  const ensureReport = useCallback(async () => {
    report.current ??= (
      await send<{ id: string }>('POST', '/daily-reports', { residentId: view.residentId })
    ).id;
    return report.current;
  }, [view.residentId]);

  /** One request at a time, in the order they were asked for. */
  const queue = useCallback(<T>(work: () => Promise<T>) => {
    const result = chain.current.then(work);
    chain.current = result.catch(() => undefined);
    return result;
  }, []);

  const writeDraft = useCallback(async () => {
    // Nothing to keep and no report yet: none is started for it.
    if (!report.current && Object.keys(latest.current).length === 0) {
      dirty.current = false;
      return;
    }
    const id = await ensureReport();
    // Cleared before sending, so that anything typed while it is on its way is saved next.
    dirty.current = false;
    try {
      await send('PUT', `/daily-reports/${id}/morning-draft`, { forms: latest.current });
    } catch (error) {
      dirty.current = true;
      throw error;
    }
  }, [ensureReport]);

  const fail = useCallback((error: unknown) => {
    setState(error instanceof ApiError && error.code === 'REPORT_LOCKED' ? 'locked' : 'failed');
    setProblem(errorMessage(error));
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    return queue(async () => {
      if (!dirty.current) return;
      setState('saving');
      try {
        await writeDraft();
        setProblem('');
        setSavedAt(new Date().toISOString());
        setState(dirty.current ? 'unsaved' : 'kept');
      } catch (error) {
        fail(error);
      }
    });
  }, [fail, queue, writeDraft]);

  const schedule = () => {
    dirty.current = true;
    setState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), PAUSE_MS);
  };

  const change = (key: string, form: DailyDraftInput) => {
    keys.current.delete(key);
    put({ ...latest.current, [key]: form });
    schedule();
  };

  const discard = (key: string) => {
    put(without(latest.current, key));
    setErrors((now) => without(now, key));
    schedule();
  };

  /** Records every complete form in today's report. Incomplete ones stay in the draft. */
  const saveAll = () => {
    clearTimeout(timer.current);
    return queue(async () => {
      const found: typeof errors = {};
      setProblem('');
      setState('saving');
      try {
        const id = await ensureReport();
        for (const [key, form] of Object.entries(latest.current)) {
          const body = keys.current.get(key)?.body ?? toEntry(form, view.timezone);
          const checked = dailyEntrySchema.safeParse(body);
          if (!checked.success) {
            found[key] = Object.fromEntries(
              checked.error.issues.map((issue) => [String(issue.path.at(-1)), issue.message]),
            );
            continue;
          }
          const once = keys.current.get(key)?.once ?? crypto.randomUUID();
          keys.current.set(key, { once, body });
          try {
            await send('POST', `/daily-reports/${id}/entries`, body, { 'idempotency-key': once });
          } catch (error) {
            // One refused activity does not hold back the others.
            if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
              throw error;
            }
            if (error.code === 'REPORT_LOCKED') throw error;
            keys.current.delete(key);
            found[key] = { form: error.message };
            continue;
          }
          keys.current.delete(key);
          // Anything typed meanwhile stays.
          if (latest.current[key] === form) {
            put(without(latest.current, key));
          }
        }
        await writeDraft();
        setSavedAt(new Date().toISOString());
        const left = Object.keys(found).length;
        setState(dirty.current ? 'unsaved' : left ? 'kept' : 'saved');
        if (left) {
          const refusals = Object.values(found).flatMap((item) => item.form ?? []);
          setProblem(
            [
              `${left} ${left === 1 ? 'activity is' : 'activities are'} kept in your draft and not in the report yet. Check the marked fields.`,
              ...refusals,
            ].join(' '),
          );
        }
      } catch (error) {
        fail(error);
      } finally {
        setErrors(found);
        await queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
      }
    });
  };

  // Leaving the resident or the tab keeps what was typed.
  useEffect(() => () => void flush(), [flush]);
  const atRisk = state === 'unsaved' || state === 'saving' || state === 'failed';
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  return {
    forms,
    state,
    savedAt,
    errors,
    problem,
    change,
    discard,
    saveAll,
    flush,
    ensureReport,
    repeatable: (key: string) => !!morningActivity(key)?.repeatable,
  };
}

export type MorningForms = ReturnType<typeof useMorningForms>;
