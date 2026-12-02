'use client';

import type { MorningView } from '@carenest/types';
import {
  Alert,
  Button,
  CheckboxField,
  Dialog,
  DialogContent,
  SelectField,
  TextField,
} from '@carenest/ui';
import { MORNING_SCHEDULE_ITEMS, morningScheduleSchema } from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, send } from '@/lib/api';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dayText = (days: number[]) =>
  days.length === 7 ? 'Every day' : days.map((day) => DAYS[day - 1]!.slice(0, 3)).join(', ');

/** Which activities and health checks a resident's morning holds, beyond the plans' defaults. */
export function ScheduleDialog({ view, onClose }: { view: MorningView; onClose: () => void }) {
  const queryClient = useQueryClient();
  const base = `/daily-reports/morning/residents/${view.residentId}/schedules`;
  const items = MORNING_SCHEDULE_ITEMS.filter(
    ([key]) => !key.startsWith('health:') || view.may.scheduleHealth,
  );
  const [itemKey, setItem] = useState('');
  const [scope, setScope] = useState(view.may.schedule ? 'RESIDENT' : 'FACILITY');
  const [mode, setMode] = useState('REQUIRED');
  const [time, setTime] = useState(view.window.from);
  const [days, setDays] = useState([1, 2, 3, 4, 5, 6, 7]);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const body = {
      itemKey,
      scope,
      enabled: mode !== 'HIDDEN',
      required: mode === 'REQUIRED',
      time,
      weekdays: days,
      reason,
    };
    const checked = morningScheduleSchema.safeParse(body);
    if (!checked.success) {
      setProblem(checked.error.issues.map((issue) => issue.message).join('. '));
      return;
    }
    void run(() => send('POST', base, body), 'Schedule saved.');
  };

  return (
    <Dialog open onOpenChange={(shown) => !shown && onClose()}>
      <DialogContent
        title="Morning care schedule"
        description={`${view.resident.name}. A change applies from today; earlier reports keep what they had.`}
      >
        <div className="grid gap-4">
          {view.schedules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No individual setting. The support plan and defaults apply.
            </p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {view.schedules.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-2 border-b pb-2">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">
                      {row.title} · {row.time}
                    </p>
                    <p className="text-muted-foreground">
                      {row.enabled ? (row.required ? 'Required' : 'Optional') : 'Not shown'} ·{' '}
                      {dayText(row.weekdays)} ·{' '}
                      {row.scope === 'FACILITY' ? 'Facility default' : 'This resident'} ·{' '}
                      {row.reason} · {row.by}
                    </p>
                  </div>
                  {(row.scope === 'FACILITY' ? view.may.scheduleFacility : view.may.schedule) &&
                    (!row.itemKey.startsWith('health:') || view.may.scheduleHealth) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        aria-label={`End ${row.title}`}
                        onClick={() =>
                          void run(
                            () => send('POST', `${base}/${row.id}/end`, {}),
                            'Setting ended.',
                          )
                        }
                      >
                        End
                      </Button>
                    )}
                </li>
              ))}
            </ul>
          )}
          <form
            method="post"
            noValidate
            className="grid gap-3"
            aria-label="Add a setting"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {problem && <Alert tone="danger">{problem}</Alert>}
            <SelectField
              label="Activity or health check"
              value={itemKey}
              onChange={(event) => setItem(event.target.value)}
            >
              <option value="">Choose</option>
              {items.map(([key, label]) => (
                <option key={key} value={key}>
                  {key.startsWith('health:') ? `Health check: ${label}` : label}
                </option>
              ))}
            </SelectField>
            {view.may.schedule && view.may.scheduleFacility && (
              <SelectField
                label="Applies to"
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                <option value="RESIDENT">This resident</option>
                <option value="FACILITY">Every resident of the facility</option>
              </SelectField>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="On the chosen days"
                value={mode}
                onChange={(event) => setMode(event.target.value)}
              >
                <option value="REQUIRED">Required</option>
                <option value="OPTIONAL">Optional</option>
                <option value="HIDDEN">Never shown</option>
              </SelectField>
              <TextField
                label="Scheduled time"
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </div>
            <fieldset className="grid">
              <legend className="text-sm font-medium">Days (hidden on other days)</legend>
              <div className="grid grid-cols-2 sm:grid-cols-4">
                {DAYS.map((label, index) => (
                  <CheckboxField
                    key={label}
                    label={label}
                    checked={days.includes(index + 1)}
                    onChange={(event) =>
                      setDays(
                        event.target.checked
                          ? [...days, index + 1].sort()
                          : days.filter((day) => day !== index + 1),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
            <TextField
              label="Reason"
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                Save setting
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
