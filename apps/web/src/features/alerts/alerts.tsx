'use client';

import type { AlertEntry, AlertRuleEntry } from '@carenest/types';
import { Badge, Button, SelectField } from '@carenest/ui';
import { ALERT_INFO, ALERT_KINDS, type AlertKindName, alertRuleSchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { formatDateTime } from '@/lib/format';

const kindLabel = (kind: string) => ALERT_INFO[kind as AlertKindName]?.label ?? kind;

function EditRule({ rule, onClose }: { rule: AlertRuleEntry; onClose: () => void }) {
  const save = useSave();
  const info = ALERT_INFO[rule.kind as AlertKindName];
  const toBody = (v: Record<string, unknown>) => ({
    enabled: v.enabled === 'yes',
    threshold: info.threshold ? v.threshold : 0,
    escalateAfterMinutes: v.escalateAfterMinutes ?? null,
    version: rule.version,
  });
  return (
    <EntityDialog
      title={info.label}
      description={
        info.clinical
          ? 'A clinical rule raises nothing until someone with clinical approval rights approves it. Changing it withdraws the approval.'
          : 'The timing is your organization’s choice.'
      }
      submitLabel="Save rule"
      schema={formSchema(
        {
          enabled: z.string().nullable(),
          threshold: z.number().nullable(),
          escalateAfterMinutes: z.number().nullable(),
        },
        alertRuleSchema,
        toBody,
      )}
      fields={[
        {
          name: 'enabled',
          label: 'Alert',
          type: 'select',
          options: [
            { value: 'no', label: 'Off' },
            { value: 'yes', label: 'On' },
          ],
        },
        {
          name: 'threshold',
          label: info.threshold ?? '',
          type: 'number',
          hidden: () => !info.threshold,
        },
        {
          name: 'escalateAfterMinutes',
          label: 'Escalate if not acknowledged after (minutes)',
          type: 'number',
          hint: 'Leave empty to never escalate.',
        },
      ]}
      defaults={{
        enabled: rule.enabled ? 'yes' : 'no',
        threshold: rule.version ? rule.threshold : null,
        escalateAfterMinutes: rule.escalateAfterMinutes,
      }}
      onSubmit={(values) =>
        save(
          'PUT',
          `/alerts/rules/${rule.kind}`,
          toBody(values as Record<string, unknown>),
          'Alert rule saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function ruleState(rule: AlertRuleEntry) {
  if (!rule.enabled) return <Badge>Off</Badge>;
  if (rule.active) return <Badge tone="success">On</Badge>;
  return <Badge tone="warning">Waiting for approval</Badge>;
}

function Rules() {
  const { user, can } = useUser();
  const rules = useRecords<AlertRuleEntry[]>('alerts/rules');
  const [editing, setEditing] = useState<AlertRuleEntry | null>(null);
  const mayEdit = can('facilities.manage') && !user.assignment.facility;
  return (
    <Panel title="Alert rules">
      <Loaded query={rules}>
        {(items) => (
          <ul aria-label="Alert rules" className="divide-y text-sm">
            {items.map((rule) => (
              <li
                key={rule.kind}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0">
                  <p className="font-medium">{kindLabel(rule.kind)}</p>
                  <p className="text-muted-foreground">
                    {[
                      rule.enabled &&
                        ALERT_INFO[rule.kind as AlertKindName].threshold &&
                        `${ALERT_INFO[rule.kind as AlertKindName].threshold}: ${rule.threshold}`,
                      rule.enabled &&
                        rule.escalateAfterMinutes &&
                        `Escalates after ${rule.escalateAfterMinutes} minutes`,
                      rule.approvedBy && `Approved by ${rule.approvedBy}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ruleState(rule)}
                  {rule.mayApprove && (
                    <ActionButton
                      label="Approve"
                      name={kindLabel(rule.kind)}
                      path={`/alerts/rules/${rule.kind}/approval`}
                      body={{ version: rule.version }}
                      message="Rule approved."
                    />
                  )}
                  {mayEdit && (
                    <Button
                      variant="secondary"
                      aria-label={`Set rule: ${kindLabel(rule.kind)}`}
                      onClick={() => setEditing(rule)}
                    >
                      Set rule
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      {editing && <EditRule rule={editing} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

export function AlertsPage() {
  const { can, href } = useUser();
  const [state, setState] = useState('');
  const [kind, setKind] = useState('');
  return (
    <div className="grid grid-cols-1 gap-4">
      <p className="text-sm text-muted-foreground">
        Alerts stay inside CareNest. They do not call anyone and do not contact emergency services.
      </p>
      <ResourceList<AlertEntry>
        title="Work alerts"
        path="alerts"
        searchLabel="Search alerts"
        filters={{ state, kind }}
        filterControls={
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="State" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">Not resolved</option>
              <option value="OPEN">Open</option>
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="RESOLVED">Resolved</option>
            </SelectField>
            <SelectField label="Kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Every kind</option>
              {ALERT_KINDS.map((value) => (
                <option key={value} value={value}>
                  {ALERT_INFO[value].label}
                </option>
              ))}
            </SelectField>
          </div>
        }
        renderItem={(alert) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{kindLabel(alert.kind)}</p>
              <p>{alert.detail}</p>
              <p className="text-muted-foreground">
                {[alert.resident, alert.facility, `Raised ${formatDateTime(alert.raisedAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {alert.acknowledged && (
                <p className="text-muted-foreground">
                  Acknowledged by {alert.acknowledged.by}, {formatDateTime(alert.acknowledged.at)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {alert.escalatedAt && <Badge tone="warning">Escalated</Badge>}
              <Link
                href={href(alert.path)}
                aria-label={`Open: ${alert.detail}`}
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
              >
                Open
              </Link>
              {alert.state === 'OPEN' && (
                <ActionButton
                  label="Acknowledge"
                  name={alert.detail}
                  path={`/alerts/${alert.id}/acknowledgement`}
                  message="Alert acknowledged."
                />
              )}
            </div>
          </>
        )}
      />
      {(can('facilities.manage') || can('clinical_thresholds.approve')) && <Rules />}
    </div>
  );
}
