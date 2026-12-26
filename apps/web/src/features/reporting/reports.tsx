'use client';

import type { ReportCatalogue, ReportFile, ReportResult, SavedReportEntry } from '@carenest/types';
import { Alert, Button, EmptyState, SelectField, TextField } from '@carenest/ui';
import {
  createSavedReportSchema,
  REPORT_FORMATS,
  REPORT_SCHEDULES,
  updateSavedReportSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Printer, Save } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { Tabs } from '@/components/navigation/tabs';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadBase64, downloadFile } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';

const CHART_ROWS = 20;

/** One measure at a time as horizontal bars. The table below carries the same figures. */
function Chart({ result }: { result: ReportResult }) {
  const measures = result.columns.filter((c) => c.numeric);
  const labels = result.columns.filter((c) => !c.numeric);
  const [chosen, setChosen] = useState('');
  const measure = measures.find((m) => m.key === chosen) ?? measures[0];
  if (!measure || !result.rows.length) return null;
  const rows = result.rows.slice(0, CHART_ROWS);
  const most = Math.max(...rows.map((row) => Number(row[measure.key]) || 0), 0);
  return (
    <figure className="grid gap-3 print:hidden">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <figcaption className="text-sm font-medium">
          {measure.label}
          {result.rows.length > CHART_ROWS ? ` (first ${CHART_ROWS} rows)` : ''}
        </figcaption>
        {measures.length > 1 && (
          <SelectField
            label="Chart shows"
            value={measure.key}
            onChange={(event) => setChosen(event.target.value)}
          >
            {measures.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <ul className="grid gap-1.5">
        {rows.map((row, index) => {
          const name = labels.map((c) => row[c.key]).join(' · ');
          const value = Number(row[measure.key]) || 0;
          return (
            <li
              key={index}
              title={`${name}: ${value.toLocaleString()}`}
              className="grid grid-cols-[minmax(6rem,14rem)_1fr_auto] items-center gap-2 text-sm"
            >
              <span className="truncate text-muted-foreground">{name}</span>
              <span aria-hidden className="h-4">
                <span
                  className="block h-full rounded-r bg-primary"
                  style={{ width: `${most > 0 ? Math.max(0, (value / most) * 100) : 0}%` }}
                />
              </span>
              <span className="text-right tabular-nums">{value.toLocaleString()}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function Table({ result }: { result: ReportResult }) {
  if (!result.rows.length) return <EmptyState title="No figures for these dates" />;
  return (
    <div
      className="overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label={`${result.title} table`}
    >
      <table className="w-full text-sm">
        <caption className="sr-only">
          {result.title}, {result.from} to {result.to}
        </caption>
        <thead>
          <tr className="border-b text-left">
            {result.columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-2 py-2 font-medium ${column.numeric ? 'text-right' : ''}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {result.rows.map((row, index) => (
            <tr key={index}>
              {result.columns.map((column) => (
                <td
                  key={column.key}
                  className={`px-2 py-2 ${column.numeric ? 'text-right tabular-nums' : ''}`}
                >
                  {column.numeric ? Number(row[column.key]).toLocaleString() : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SaveDialog({
  reportKey,
  title,
  days,
  mayExport,
  onClose,
}: {
  reportKey: string;
  title: string;
  days: number;
  mayExport: boolean;
  onClose: () => void;
}) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ ...v, reportKey });
  return (
    <EntityDialog
      title="Save this report"
      description={
        mayExport
          ? 'Scheduled reports run at 06:00 UTC: daily, on Mondays, or on the first of the month.'
          : 'Your role cannot export, so saved reports are not scheduled.'
      }
      submitLabel="Save report"
      schema={formSchema(
        {
          name: z.string(),
          days: z.number().nullable(),
          format: z.string().nullable(),
          schedule: z.string().nullable(),
        },
        createSavedReportSchema,
        toBody,
      )}
      fields={[
        { name: 'name', label: 'Name' },
        { name: 'days', label: 'Days covered, ending on the day it runs', type: 'number' },
        { name: 'format', label: 'File format', type: 'select', options: choices(REPORT_FORMATS) },
        {
          name: 'schedule',
          label: 'Schedule',
          type: 'select',
          options: choices(mayExport ? REPORT_SCHEDULES : ['NONE']),
        },
      ]}
      defaults={{ name: title, days, format: 'CSV', schedule: 'NONE' }}
      onSubmit={(values) =>
        save('POST', '/reports/saved', toBody(values as Record<string, unknown>), 'Report saved.')
      }
      onClose={onClose}
    />
  );
}

function Run({ catalogue }: { catalogue: ReportCatalogue }) {
  // A dashboard link may name the report to open.
  const [key, setKey] = useState(() => {
    const wanted = new URLSearchParams(window.location.search).get('report');
    return catalogue.reports.find((r) => r.key === wanted)?.key ?? catalogue.reports[0]?.key ?? '';
  });
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const [facilityId, setFacility] = useState('');
  const [branch, setBranch] = useState('');
  const [saving, setSaving] = useState(false);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const valid = days >= 1 && days <= 366;
  const byBranch = !!catalogue.reports.find((r) => r.key === key)?.byBranch;
  const chosenFacility =
    facilityId || (catalogue.facilities.length === 1 ? catalogue.facilities[0]!.id : '');
  const branches = byBranch
    ? catalogue.branches.filter((b) => b.facilityId === chosenFacility)
    : [];
  // A branch counts only while its facility is chosen and the report is divided into branches.
  const branchId = branches.some((b) => b.id === branch) ? branch : '';
  const place = {
    ...(facilityId ? { facilityId } : {}),
    ...(branchId ? { branchId } : {}),
  };
  const query = new URLSearchParams({ from, to, ...place });
  const report = useQuery({
    queryKey: ['reports', key, query.toString()],
    enabled: valid && !!key,
    queryFn: ({ signal }) => getData<ReportResult>(`/reports/${key}?${query}`, signal),
  });
  const exporting = useMutation({
    mutationFn: (format: string) =>
      send<ReportFile>('POST', `/reports/${key}/export`, {
        from,
        to,
        format,
        ...place,
      }),
    onSuccess: (file) => {
      downloadBase64(file.fileName, file.content, file.mimeType);
      toast.success(`Exported ${file.rows} rows.`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const definition = catalogue.reports.find((r) => r.key === key);
  if (!definition) return <EmptyState title="Your role has no reports here" />;
  const groups = [...new Set(catalogue.reports.map((r) => r.group))];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <SelectField label="Report" value={key} onChange={(event) => setKey(event.target.value)}>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {catalogue.reports
                .filter((r) => r.group === group)
                .map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </SelectField>
        <TextField
          label="From"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <TextField
          label="To"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
        {catalogue.facilities.length > 1 && (
          <SelectField
            label="Facility"
            value={facilityId}
            onChange={(event) => setFacility(event.target.value)}
          >
            <option value="">All facilities</option>
            {catalogue.facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </SelectField>
        )}
        {branches.length > 1 && (
          <SelectField label="Branch" value={branchId} onChange={(e) => setBranch(e.target.value)}>
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      {!valid ? (
        <Alert>Choose a period of at most a year, with the start before the end.</Alert>
      ) : (
        <Panel
          title={definition.title}
          action={
            <div className="flex flex-wrap gap-2 print:hidden">
              {catalogue.mayExport &&
                REPORT_FORMATS.map((format) => (
                  <Button
                    key={format}
                    variant="secondary"
                    size="sm"
                    disabled={exporting.isPending}
                    onClick={() => exporting.mutate(format)}
                  >
                    <Download aria-hidden />
                    {format}
                  </Button>
                ))}
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer aria-hidden />
                Print
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSaving(true)}>
                <Save aria-hidden />
                Save report
              </Button>
            </div>
          }
        >
          <div className="grid gap-4">
            <p className="text-sm text-muted-foreground">{definition.description}</p>
            <Loaded query={report}>
              {(result) => (
                <>
                  <Chart key={result.key} result={result} />
                  <Table result={result} />
                  {result.note && <p className="text-sm text-muted-foreground">{result.note}</p>}
                </>
              )}
            </Loaded>
          </div>
        </Panel>
      )}
      {saving && (
        <SaveDialog
          reportKey={key}
          title={definition.title}
          days={valid ? days : 30}
          mayExport={catalogue.mayExport}
          onClose={() => setSaving(false)}
        />
      )}
    </div>
  );
}

function EditSaved({ saved, onClose }: { saved: SavedReportEntry; onClose: () => void }) {
  const save = useSave();
  const { can } = useUser();
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: saved.version });
  return (
    <EntityDialog
      title={`Change: ${saved.name}`}
      submitLabel="Save changes"
      schema={formSchema(
        {
          name: z.string(),
          days: z.number().nullable(),
          format: z.string().nullable(),
          schedule: z.string().nullable(),
          active: z.boolean(),
        },
        updateSavedReportSchema,
        toBody,
      )}
      fields={[
        { name: 'name', label: 'Name' },
        { name: 'days', label: 'Days covered', type: 'number' },
        { name: 'format', label: 'File format', type: 'select', options: choices(REPORT_FORMATS) },
        {
          name: 'schedule',
          label: 'Schedule',
          type: 'select',
          options: choices(can('reports.export') ? REPORT_SCHEDULES : ['NONE']),
        },
        {
          name: 'active',
          label: 'Schedule is on',
          type: 'boolean',
          options: [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'Paused' },
          ],
        },
      ]}
      defaults={{
        name: saved.name,
        days: saved.days,
        format: saved.format,
        schedule: saved.schedule,
        active: saved.active,
      }}
      onSubmit={(values) =>
        save(
          'PUT',
          `/reports/saved/${saved.id}`,
          toBody(values as Record<string, unknown>),
          'Saved report changed.',
        )
      }
      onClose={onClose}
    />
  );
}

function Saved() {
  const { can } = useUser();
  const saved = useRecords<SavedReportEntry[]>('reports/saved');
  const [editing, setEditing] = useState<SavedReportEntry | null>(null);
  return (
    <Panel title="Saved and scheduled reports">
      <Loaded query={saved}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="Nothing saved under this role yet" />
          ) : (
            <ul aria-label="Saved reports" className="divide-y text-sm">
              {rows.map((row) => (
                <li key={row.id} className="grid gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{row.name}</p>
                      <p className="text-muted-foreground">
                        {row.title} · {row.days} days · {row.format} ·{' '}
                        {row.schedule === 'NONE'
                          ? 'not scheduled'
                          : !row.active
                            ? 'schedule paused'
                            : `${humanise(row.schedule).toLowerCase()}, next ${
                                row.nextRunAt ? formatDateTime(row.nextRunAt) : '—'
                              }`}
                      </p>
                      {!row.runnable && (
                        <p className="text-danger">Your role can no longer run this report.</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {row.runnable && can('reports.export') && (
                        <ActionButton
                          label="Run now"
                          name={row.name}
                          path={`/reports/saved/${row.id}/run`}
                          message="Report run finished."
                        />
                      )}
                      <Button
                        variant="secondary"
                        aria-label={`Change: ${row.name}`}
                        onClick={() => setEditing(row)}
                      >
                        Change
                      </Button>
                    </div>
                  </div>
                  {row.runs.length > 0 && (
                    <ul aria-label={`Runs of ${row.name}`} className="grid gap-1 pl-3">
                      {row.runs.map((run) => (
                        <li key={run.id} className="flex flex-wrap items-center gap-2">
                          <State value={run.status} />
                          <span className="text-muted-foreground">
                            {formatDateTime(run.ranAt)}
                            {run.rows !== null ? ` · ${run.rows} rows` : ''}
                            {run.error ? ` · ${run.error}` : ''}
                          </span>
                          {run.fileName && can('reports.export') && (
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Download ${run.fileName}`}
                              onClick={() =>
                                downloadFile(`reports/runs/${run.id}/file`, run.fileName!).catch(
                                  (error) => toast.error(errorMessage(error)),
                                )
                              }
                            >
                              <Download aria-hidden />
                              Download
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && <EditSaved saved={editing} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

export function ReportCentre() {
  const catalogue = useRecords<ReportCatalogue>('reports');
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Report centre"
        description="Counts and totals within your role’s reach. Reports never list individual residents."
      />
      <Loaded query={catalogue}>
        {(data) => (
          <Tabs
            label="Reports"
            tabs={[
              { key: 'run', label: 'Run a report', content: <Run catalogue={data} /> },
              { key: 'saved', label: 'Saved', content: <Saved /> },
            ]}
          />
        )}
      </Loaded>
    </div>
  );
}
