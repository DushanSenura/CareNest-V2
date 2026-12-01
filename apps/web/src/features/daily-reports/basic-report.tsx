'use client';

import type { DailyBoardRow, DailyEntryView, DailyReportDetail } from '@carenest/types';
import {
  Alert,
  Button,
  Card,
  Dialog,
  DialogContent,
  EmptyState,
  SelectField,
  TextareaField,
  TextField,
} from '@carenest/ui';
import { categoryInfo, dailyEntrySchema } from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AllergyNotice } from '@/features/clinical/shared';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useDayReports } from './day-check';
import { ReportBadge, useReport } from './shared';

const FIELDS = categoryInfo('BASIC').fields;

/** What the form holds: every field as typed, empty where nothing was said. */
type Values = Record<string, string>;

/** The newest basic report of the day that still stands. */
const latestOf = (report: DailyReportDetail | undefined, byId?: string): DailyEntryView | null =>
  report?.content.entries
    .filter(
      (entry) => entry.category === 'BASIC' && !entry.replaced && (!byId || entry.byId === byId),
    )
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))
    .at(-1) ?? null;

const valuesOf = (entry: DailyEntryView | null): Values => ({
  ...Object.fromEntries(FIELDS.map((field) => [field.name, String(entry?.data[field.name] ?? '')])),
  note: entry?.note ?? '',
});

const clockIn = (timezone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());

function Form({
  row,
  mayCreate,
  onDirty,
}: {
  row: DailyBoardRow;
  mayCreate: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const { user, can } = useUser();
  const queryClient = useQueryClient();
  const report = useReport(row.report?.id);
  const data = report.data;
  const saved = latestOf(data);
  // Only what was changed here is held, so that the rest follows what others save.
  const [edits, setEdits] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const values = { ...valuesOf(saved), ...edits };
  const dirty = Object.keys(edits).length > 0;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const contributes =
    can('daily_reports.add_care_entry') ||
    can('daily_reports.add_nursing_entry') ||
    can('daily_reports.add_medical_entry');
  const closed = data?.locked
    ? 'This report is locked. It is shown as read only.'
    : !contributes
      ? 'Your role reads this report and does not write in it.'
      : !row.report && !mayCreate
        ? 'No report yet. A caregiver or a manager starts it.'
        : '';
  const loading = !!row.report && !data;

  const change = (name: string, value: string) => setEdits((now) => ({ ...now, [name]: value }));

  const submit = async () => {
    setProblem('');
    setErrors({});
    setSaving(true);
    try {
      const id =
        row.report?.id ??
        (await send<{ id: string }>('POST', '/daily-reports', { residentId: row.id })).id;
      // Read as it is now, so that a save made meanwhile is built upon.
      const now = await getData<DailyReportDetail>(`/daily-reports/${id}`);
      const merged = { ...valuesOf(latestOf(now)), ...edits };
      const body = {
        category: 'BASIC' as const,
        time: clockIn(now.timezone),
        data: Object.fromEntries(
          FIELDS.filter((field) => merged[field.name] !== '').map((field) => [
            field.name,
            field.type === 'number' ? Number(merged[field.name]) : merged[field.name],
          ]),
        ),
        note: merged.note?.trim() || null,
        // One's own earlier entry is replaced; another person's stays beside the new one.
        correctsId: latestOf(now, user.id)?.id ?? null,
      };
      const checked = dailyEntrySchema.safeParse(body);
      if (!checked.success) {
        setErrors(
          Object.fromEntries(
            checked.error.issues.map((issue) => [String(issue.path.at(-1)), issue.message]),
          ),
        );
        setProblem('Fill in at least one item, and check the marked fields.');
        return;
      }
      await send('POST', `/daily-reports/${id}/entries`, body, {
        'idempotency-key': crypto.randomUUID(),
      });
      await queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
      setEdits({});
      toast.success('Report saved.');
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4">
      <form
        method="post"
        noValidate
        aria-label={`Daily report of ${row.resident.name}`}
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold break-words">{row.resident.name}</h2>
            <p className="text-sm break-words text-muted-foreground">
              {[row.reference, row.room && `Room ${row.room}`].filter(Boolean).join(' · ')}
            </p>
          </div>
          {row.report ? (
            <ReportBadge value={row.report.status} />
          ) : (
            <ReportBadge value="MISSING" label="Not Started" />
          )}
        </div>
        {data?.profile.allergies && <AllergyNotice warning={data.profile.allergies} />}
        {closed && <Alert tone="info">{closed}</Alert>}
        {problem && <Alert tone="danger">{problem}</Alert>}
        <fieldset disabled={!!closed || loading || saving} className="grid min-w-0 gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.map((field) =>
              field.type === 'number' ? (
                <TextField
                  key={field.name}
                  label={field.label}
                  type="number"
                  inputMode="numeric"
                  min={field.min}
                  max={field.max}
                  error={errors[field.name]}
                  value={values[field.name]}
                  onChange={(event) => change(field.name, event.target.value)}
                />
              ) : (
                <SelectField
                  key={field.name}
                  label={field.label}
                  error={errors[field.name]}
                  value={values[field.name]}
                  onChange={(event) => change(field.name, event.target.value)}
                >
                  <option value="">Not recorded</option>
                  {field.options!.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
              ),
            )}
          </div>
          <TextareaField
            label="Notes"
            maxLength={2000}
            value={values.note}
            onChange={(event) => change('note', event.target.value)}
          />
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="min-w-0 text-sm text-muted-foreground">
            {dirty
              ? 'Unsaved changes'
              : saved
                ? `Saved by ${saved.by}, ${formatDateTime(saved.recordedAt)}`
                : 'Nothing saved yet'}
          </p>
          <Button type="submit" loading={saving} disabled={!!closed || loading || !dirty}>
            <Save aria-hidden />
            Save report
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Choose a resident, then fill in their basic report of today. */
export function BasicReport({ date, initial }: { date: string; initial: string | null }) {
  const [chosen, setChosen] = useState(initial);
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const term = useDeferredValue(search).trim();
  const day = useDayReports(date);
  const found = useDayReports(date, term);
  const row =
    day.data?.rows.find((item) => item.id === chosen) ??
    found.data?.rows.find((item) => item.id === chosen) ??
    // Opens on the first resident until another is chosen.
    (chosen ? undefined : day.data?.rows[0]);

  const open = (id: string) => {
    setChosen(id);
    setDirty(false);
    window.history.replaceState(null, '', `?${new URLSearchParams({ resident: id })}`);
  };

  return (
    <Loaded query={day}>
      {(data) => {
        if (data.rows.length === 0) {
          return (
            <Card className="p-4">
              <EmptyState
                title="No residents to show"
                description="Residents appear here once they are admitted."
              />
            </Card>
          );
        }
        const matches = found.data?.rows ?? data.rows;
        const options =
          row && !matches.some((item) => item.id === row.id) ? [row, ...matches] : matches;
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="grid items-start gap-3 p-4 sm:grid-cols-2">
              <SelectField
                label="Resident"
                value={row?.id ?? ''}
                onChange={(event) =>
                  dirty ? setWaiting(event.target.value) : open(event.target.value)
                }
              >
                {!row && (
                  <option value="" disabled>
                    Choose a resident
                  </option>
                )}
                {options.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.resident.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Find a resident"
                type="search"
                placeholder="Name, reference, room or bed"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Card>
            {/* Keyed, so that nothing typed for one resident reaches another. */}
            {row && <Form key={row.id} row={row} mayCreate={data.mayCreate} onDirty={setDirty} />}
            {waiting && (
              <Dialog open onOpenChange={(shown) => !shown && setWaiting(null)}>
                <DialogContent
                  title="Unsaved changes"
                  description="What you typed has not been saved."
                >
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={() => setWaiting(null)}>
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        open(waiting);
                        setWaiting(null);
                      }}
                    >
                      Discard changes
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}
