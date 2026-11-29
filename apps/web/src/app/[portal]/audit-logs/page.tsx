'use client';

import type { AuditEntry, AuditExport, ChainVerification } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, SelectField, TextField } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { Download, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { PageTitle } from '@/features/platform/section';
import { AuditTerminal } from '@/features/reporting/audit-terminal';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';

const FILTERS = {
  category: [
    'AUTH',
    'SECURITY',
    'ACCOUNT',
    'ORGANIZATION',
    'PLATFORM',
    'RESIDENT',
    'ADMISSION',
    'CLINICAL',
    'MEDICATION',
    'INCIDENT',
    'WORKFORCE',
    'PAYROLL',
    'SCHEDULE',
    'NUTRITION',
    'KITCHEN',
    'ENGAGEMENT',
    'VISITOR',
    'TRANSPORT',
    'INVENTORY',
    'PROCUREMENT',
    'MAINTENANCE',
    'FINANCE',
    'FAMILY',
    'COMMUNICATION',
    'REPORT',
  ],
  outcome: ['SUCCESS', 'FAILURE', 'DENIED'],
  severity: ['INFO', 'WARNING', 'CRITICAL'],
} as const;

const tone = { INFO: 'neutral', WARNING: 'warning', CRITICAL: 'danger' } as const;

function Details({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  const rows = [
    ['Time', formatDateTime(entry.occurredAt)],
    ['Actor', entry.actor ? `${entry.actor.name} (${entry.actor.email})` : 'System or unknown'],
    ['Role', entry.actorRole ? roleLabel(entry.actorRole) : '—'],
    ['Category', humanise(entry.category)],
    ['Resource', `${entry.resourceType} ${entry.resourceId ?? ''}`],
    ['Outcome', humanise(entry.outcome)],
    ['Severity', humanise(entry.severity)],
    ['Address', entry.ipAddress ?? '—'],
    ['Request ID', entry.requestId ?? '—'],
    ['Event ID', entry.id],
    ['Details', JSON.stringify(entry.metadata)],
  ];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={entry.action}>
        <dl className="grid gap-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[7rem_1fr] gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

function AuditLogs() {
  const { can } = useUser();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const set = (name: string, value: string) => setFilters((old) => ({ ...old, [name]: value }));

  const exportRows = useMutation({
    mutationFn: () =>
      send<AuditExport>(
        'POST',
        '/audit-logs/export',
        Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
      ),
    onSuccess: (result) => {
      downloadText(result.filename, result.csv, 'text/csv;charset=utf-8');
      toast.success(
        result.truncated
          ? `Exported the newest ${result.rows} events. Narrow the dates for the rest.`
          : `Exported ${result.rows} events.`,
      );
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const verify = useMutation({
    mutationFn: () => getData<ChainVerification>('/audit-logs/verify'),
  });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-end gap-2">
        {can('security.monitor') && (
          <Button variant="secondary" loading={verify.isPending} onClick={() => verify.mutate()}>
            <ShieldCheck aria-hidden />
            Verify integrity
          </Button>
        )}
        <Button
          variant="secondary"
          loading={exportRows.isPending}
          onClick={() => exportRows.mutate()}
        >
          <Download aria-hidden />
          Export CSV
        </Button>
      </div>
      {verify.error && <Alert tone="danger">{errorMessage(verify.error)}</Alert>}
      {verify.data && (
        <Alert tone={verify.data.brokenAt ? 'danger' : 'success'}>
          {verify.data.brokenAt
            ? `The audit chain does not verify from record ${verify.data.brokenAt}. Investigate now.`
            : `All ${verify.data.checked} audit records verify.`}
        </Alert>
      )}
      <ResourceList<AuditEntry>
        title="Audit events"
        headingLevel="h2"
        path="audit-logs"
        searchLabel="Search actions"
        filters={filters}
        filterControls={
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {Object.entries(FILTERS).map(([name, values]) => (
              <SelectField
                key={name}
                label={humanise(name)}
                value={filters[name] ?? ''}
                onChange={(event) => set(name, event.target.value)}
              >
                <option value="">All</option>
                {values.map((value) => (
                  <option key={value} value={value}>
                    {humanise(value)}
                  </option>
                ))}
              </SelectField>
            ))}
            {(['from', 'to'] as const).map((name) => (
              <TextField
                key={name}
                type="date"
                label={name === 'from' ? 'From (UTC)' : 'To (UTC)'}
                value={filters[name] ?? ''}
                onChange={(event) => set(name, event.target.value)}
              />
            ))}
          </div>
        }
        renderItem={(entry) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium break-all">{entry.action}</p>
              <p className="text-muted-foreground">
                {entry.actor?.name ?? 'System or unknown'} · {formatDateTime(entry.occurredAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {entry.outcome !== 'SUCCESS' && (
                <Badge tone="danger">{humanise(entry.outcome)}</Badge>
              )}
              <Badge tone={tone[entry.severity]}>{humanise(entry.severity)}</Badge>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Details of ${entry.action}, ${formatDateTime(entry.occurredAt)}`}
                onClick={() => setSelected(entry)}
              >
                Details
              </Button>
            </div>
          </>
        )}
      />
      {selected && <Details entry={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export default function AuditLogsPage() {
  return (
    <RequireAccess anyOf={['audit_logs.read']}>
      <div className="grid gap-4">
        <PageTitle title="Audit logs" />
        <Tabs
          label="Audit views"
          tabs={[
            { key: 'table', label: 'Table', content: <AuditLogs /> },
            { key: 'terminal', label: 'Terminal', content: <AuditTerminal /> },
          ]}
        />
      </div>
    </RequireAccess>
  );
}
