'use client';

import type { AccessGrantEntry, OrganizationSummary } from '@carenest/types';
import { Button, Card, EmptyState } from '@carenest/ui';
import { accessGrantSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useOptions } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ReportBadge, ReportSections } from './shared';

export function ExceptionalAccess() {
  const { user } = useUser();
  const save = useSave();
  const asks = user.assignment.role === 'SUPER_ADMIN';
  const [asking, setAsking] = useState(false);
  const organizations = useOptions<OrganizationSummary>('organizations', asks);
  const grants = useQuery({
    queryKey: ['report-access-grants'],
    queryFn: ({ signal }) => getData<AccessGrantEntry[]>('/report-access-grants', signal),
  });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title="Exceptional access"
          description="A platform administrator may read one resident’s reports for 24 hours, only with a written reason and an organization administrator’s approval. Every use is audited."
        />
        {asks && (
          <Button onClick={() => setAsking(true)}>
            <Plus aria-hidden />
            Ask for access
          </Button>
        )}
      </div>
      <ReportSections />
      <Loaded query={grants}>
        {(rows) => (
          <Card>
            {rows.length === 0 ? (
              <EmptyState title="No access has been asked for" />
            ) : (
              <ul aria-label="Access requests" className="divide-y">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium break-words">
                        {row.resident} · {row.organization}
                      </p>
                      <p className="break-words">{row.reason}</p>
                      <p className="text-muted-foreground">
                        {row.requestedBy}, {formatDateTime(row.requestedAt)}
                        {row.decidedBy ? ` · decided by ${row.decidedBy}` : ''}
                        {row.active ? ` · ends ${formatDateTime(row.expiresAt!)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ReportBadge
                        value={row.status}
                        label={row.status === 'APPROVED' && !row.active ? 'Expired' : undefined}
                      />
                      {row.mayDecide && (
                        <>
                          <ActionButton
                            label="Approve"
                            name={row.resident}
                            path={`/report-access-grants/${row.id}/decision`}
                            body={{ decision: 'APPROVED' }}
                            message="Access approved for 24 hours."
                          />
                          <ActionButton
                            label="Deny"
                            name={row.resident}
                            path={`/report-access-grants/${row.id}/decision`}
                            body={{ decision: 'DENIED' }}
                            message="Access denied."
                          />
                        </>
                      )}
                      {(row.active || (asks && row.status === 'PENDING')) && (
                        <ActionButton
                          label={row.active ? 'End access' : 'Withdraw'}
                          name={row.resident}
                          path={`/report-access-grants/${row.id}/revocation`}
                          message="Access ended."
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </Loaded>
      {asking && (
        <EntityDialog
          systemControls
          title="Ask for access"
          submitLabel="Send request"
          schema={accessGrantSchema}
          fields={[
            {
              name: 'organizationId',
              label: 'Organization',
              type: 'select',
              placeholder: 'Choose an organization',
              options: (organizations.data ?? []).map((item) => ({
                value: item.id,
                label: item.name,
              })),
            },
            { name: 'residentReference', label: 'Resident reference' },
            { name: 'reason', label: 'Why access is needed', type: 'textarea' },
          ]}
          defaults={{ organizationId: null, residentReference: '', reason: '' }}
          onSubmit={(body) => save('POST', '/report-access-grants', body, 'Request sent.')}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
