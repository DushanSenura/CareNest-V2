'use client';

import type { DailyReportDetail } from '@carenest/types';
import { Alert, Button, CheckboxField, SelectMenuField, TextareaField } from '@carenest/ui';
import {
  categoryInfo,
  type DailyCategoryKey,
  type DailyEntryInput,
  dailyAmendmentSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { useSave } from '@/features/organizations/shared';
import { errorMessage } from '@/lib/api';
import { EntryForm } from './entry-form';
import { categoryTitle, entryText } from './shared';

/**
 * An amendment to a locked report. It adds a revision; the earlier one stays as it was. A clinical
 * section can be changed only to carry out a correction asked for by someone who records it.
 */
export function AmendmentPanel({
  report,
  onClose,
}: {
  report: DailyReportDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const open = report.requests.filter((request) => request.status === 'OPEN');
  const [requestId, setRequestId] = useState('');
  const [category, setCategory] = useState('');
  const [entries, setEntries] = useState<DailyEntryInput[]>([]);
  const [replaces, setReplaces] = useState('');
  const [refresh, setRefresh] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  const request = open.find((item) => item.id === requestId);
  const allowed = report.visible.filter(
    (key) => !categoryInfo(key as DailyCategoryKey).clinical || request?.category === key,
  );
  const chosen = allowed.includes(category) ? (category as DailyCategoryKey) : null;
  const replaceable = report.content.entries.filter(
    (entry) => entry.category === chosen && !entry.replaced,
  );
  const body = {
    reason,
    entries,
    refresh,
    requestId: requestId || null,
    version: report.version,
  };
  const review = () => {
    const checked = dailyAmendmentSchema.safeParse(body);
    setProblem(checked.success ? '' : checked.error.issues[0]!.message);
    setConfirming(checked.success);
  };
  const submit = async () => {
    setSending(true);
    try {
      await save('POST', `/daily-reports/${report.id}/amendments`, body, 'Report amended.');
      onClose();
    } catch (error) {
      setProblem(errorMessage(error));
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-labelledby="amend-title" className="grid gap-4 rounded-xl border-2 p-4">
      <h2 id="amend-title" className="text-lg font-semibold">
        Amend this report
      </h2>
      <p className="text-sm text-muted-foreground">
        The present revision is kept unchanged. Your name, role, reason and the difference are
        recorded. Doses, prescriptions and signed notes are corrected in their own records, then
        taken into the report here.
      </p>
      {problem && <Alert tone="danger">{problem}</Alert>}
      {open.length > 0 && (
        <SelectMenuField
          label="Correction request (optional)"
          value={requestId}
          onChange={(event) => {
            setRequestId(event.target.value);
            setEntries([]);
            setConfirming(false);
          }}
        >
          <option value="">None</option>
          {open.map((item) => (
            <option key={item.id} value={item.id}>
              {categoryTitle(item.category)}: {item.correction} ({item.by})
            </option>
          ))}
        </SelectMenuField>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectMenuField
          label="Add or replace an observation in"
          value={chosen ?? ''}
          onChange={(event) => {
            setCategory(event.target.value);
            setReplaces('');
          }}
        >
          <option value="">Choose a section</option>
          {allowed.map((key) => (
            <option key={key} value={key}>
              {categoryTitle(key)}
            </option>
          ))}
        </SelectMenuField>
        {chosen && replaceable.length > 0 && (
          <SelectMenuField
            label="Entry it replaces (optional)"
            value={replaces}
            onChange={(event) => setReplaces(event.target.value)}
          >
            <option value="">None: add a new one</option>
            {replaceable.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.time} · {entryText(entry.category, entry.data)}
              </option>
            ))}
          </SelectMenuField>
        )}
      </div>
      {chosen && (
        <EntryForm
          key={`${chosen}:${replaces}`}
          report={report}
          category={chosen}
          correcting={replaceable.find((entry) => entry.id === replaces)}
          collect={(entry) => {
            setEntries((list) => [...list, entry]);
            setCategory('');
            setReplaces('');
            setConfirming(false);
          }}
          onDone={() => setReplaces('')}
        />
      )}
      {entries.length > 0 && (
        <ul aria-label="Changes to be made" className="grid gap-2">
          {entries.map((entry, index) => (
            <li
              key={index}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
            >
              <span className="min-w-0">
                <span className="font-medium">{categoryTitle(entry.category)}</span> · {entry.time}{' '}
                · {entryText(entry.category, entry.data)}
                {entry.correctsId ? ' (replaces an entry)' : ''}
              </span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Remove change ${index + 1}`}
                onClick={() => {
                  setEntries((list) => list.filter((_, i) => i !== index));
                  setConfirming(false);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <fieldset className="grid gap-1">
        <legend className="text-sm font-medium">
          Take these sections again from their source records
        </legend>
        <div className="grid sm:grid-cols-2">
          {report.visible.map((key) => (
            <CheckboxField
              key={key}
              label={categoryTitle(key)}
              checked={refresh.includes(key)}
              onChange={(event) => {
                setRefresh((list) =>
                  event.target.checked ? [...list, key] : list.filter((item) => item !== key),
                );
                setConfirming(false);
              }}
            />
          ))}
        </div>
      </fieldset>
      <TextareaField
        label="Reason for the amendment"
        maxLength={1000}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
          setConfirming(false);
        }}
      />
      {confirming && (
        <Alert>
          This creates revision {report.revision + 1} with {entries.length} observation
          {entries.length === 1 ? '' : 's'} and {refresh.length} section
          {refresh.length === 1 ? '' : 's'} taken again. It cannot be undone, only amended again.
        </Alert>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {confirming ? (
          <Button loading={sending} onClick={() => void submit()}>
            Confirm amendment
          </Button>
        ) : (
          <Button onClick={review}>Review amendment</Button>
        )}
      </div>
    </section>
  );
}
