'use client';

import type { RoundItem } from '@carenest/types';
import { Alert, Button, Dialog, DialogContent, TextareaField, TimeField } from '@carenest/ui';
import {
  COMMON_FIELDS,
  type RoundActivity,
  roundActivity,
  type RoundRecordInput,
} from '@carenest/validation';
import { useRef, useState } from 'react';
import { CategoryField, type FieldValue } from '@/features/daily-reports/fields';
import { useCareSave } from '@/features/offline/offline';
import { errorMessage } from '@/lib/api';
import { clockNow } from '@/lib/clock';

type Values = Record<string, FieldValue>;

/** Anything that gives no care needs a few words on why, so the next person knows. */
const NEEDS_REASON = ['DECLINED', 'UNABLE', 'REQUIRES_REVIEW'];

/**
 * A focused form for one activity: a side panel from the right on wide screens, a sheet from the
 * bottom on narrow ones. Only the fields of that activity are shown.
 */
export function RecordPanel({
  residentId,
  name,
  round,
  date,
  timezone,
  activity,
  item,
  onClose,
  onSaved,
}: {
  residentId: string;
  name: string;
  round: string;
  date: string;
  /** The facility's, whose clock the time is entered by. */
  timezone: string;
  activity: RoundActivity;
  /** The scheduled item it answers, with what the plan asks for. */
  item: RoundItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Values>({
    status: 'COMPLETED',
    service: item?.service ?? '',
  });
  const [note, setNote] = useState('');
  const [time, setTime] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  // The same content keeps its key, so that a retry after a lost answer records it once.
  const sent = useRef<{ body: string; key: string }>(undefined);
  const careSave = useCareSave();
  const given = ['COMPLETED', 'PARTIALLY_COMPLETED'].includes(String(values.status));
  const set = (field: string) => (value: FieldValue) =>
    setValues((current) => ({ ...current, [field]: value }));
  const common = COMMON_FIELDS.filter((field) => field.name !== 'assistance' || given);

  const submit = async () => {
    const own: Record<string, unknown> = {};
    for (const field of activity.fields) {
      const value = values[field.name];
      if (value === undefined || value === '') continue;
      if (Array.isArray(value) && value.length === 0) continue;
      own[field.name] = field.type === 'number' ? Number(value) : value;
    }
    const body = {
      round,
      date,
      activity: activity.key,
      status: values.status,
      assistance: given && values.assistance ? values.assistance : null,
      service: String(values.service ?? '').trim() || null,
      data: own,
      note: note.trim() || null,
      time: time || null,
    } as unknown as RoundRecordInput;
    setSaving(true);
    setErrors({});
    setFailure('');
    const content = JSON.stringify(body);
    if (sent.current?.body !== content) {
      sent.current = { body: content, key: crypto.randomUUID() };
    }
    try {
      await careSave(
        `/daily-reports/rounds/residents/${residentId}/records`,
        body,
        `${activity.title} recorded.`,
        sent.current.key,
      );
      onSaved();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const reason =
    NEEDS_REASON.includes(String(values.status)) && !note.trim() ? 'Say what happened' : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={activity.title}
        description={`${name}${item ? ` · planned ${item.time}` : ' · not scheduled'}`}
        className="sm:inset-y-0 sm:top-0 sm:right-0 sm:left-auto sm:h-dvh sm:max-h-none sm:max-w-md sm:translate-x-0 sm:translate-y-0 sm:rounded-none sm:rounded-l-xl"
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason) return setErrors({ note: reason });
            void submit();
          }}
        >
          {item?.instruction && (
            <Alert tone="info">
              <span className="font-medium">Care instruction: </span>
              {item.instruction}
            </Alert>
          )}
          {item?.planned && (
            <p className="text-sm text-muted-foreground">Planned assistance: {item.planned}</p>
          )}
          {common.map((field) => (
            <CategoryField
              key={field.name}
              field={field}
              value={values[field.name]}
              onChange={set(field.name)}
              error={errors[field.name]}
            />
          ))}
          {activity.fields.map((field) => (
            <CategoryField
              key={field.name}
              field={field}
              value={values[field.name]}
              onChange={set(field.name)}
              error={errors[field.name]}
            />
          ))}
          <TextareaField
            label={
              NEEDS_REASON.includes(String(values.status)) ? 'What happened' : 'Note (optional)'
            }
            value={note}
            onChange={(event) => setNote(event.target.value)}
            error={errors.note}
          />
          <TimeField
            label="Time it happened (optional)"
            value={time}
            onValueChange={setTime}
            now={() => clockNow(timezone)}
            hint="Empty is now."
          />
          {failure && <Alert tone="danger">{failure}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save record
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const activityOf = (key: string) => roundActivity(key);
