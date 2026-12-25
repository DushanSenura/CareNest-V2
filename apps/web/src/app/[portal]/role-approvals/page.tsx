'use client';

import type { RoleApprovalSummary } from '@carenest/types';
import { Badge, Button, SelectField } from '@carenest/ui';
import { decideRoleApprovalSchema } from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useSave } from '@/features/organizations/shared';
import { formatDateTime, humanise } from '@/lib/format';

const ASKED_FOR = {
  CREATE_ACCOUNT: 'New account',
  ADD_ROLE: 'Another role',
  REPLACE_ROLE: 'Change of primary role',
} as const;

type Deciding = { request: RoleApprovalSummary; decision: 'APPROVE' | 'REJECT' } | null;

function RoleApprovals() {
  const save = useSave();
  const [status, setStatus] = useState('PENDING');
  const [deciding, setDeciding] = useState<Deciding>(null);

  return (
    <>
      <ResourceList<RoleApprovalSummary>
        title="Role approvals"
        path="role-approvals"
        searchLabel="Search by name or email"
        filters={{ status }}
        filterControls={
          <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="PENDING">Waiting</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Withdrawn</option>
          </SelectField>
        }
        renderItem={(request) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {request.name} · {request.roleLabel}
              </p>
              <p className="break-all text-muted-foreground">{request.email}</p>
              <p className="text-muted-foreground">
                {ASKED_FOR[request.kind]} · {request.place}
              </p>
              <p className="text-muted-foreground">
                Asked by {request.requestedBy}, {formatDateTime(request.requestedAt)}
                {request.decidedBy && ` · decided by ${request.decidedBy}`}
                {request.note && ` · ${request.note}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={request.status === 'PENDING' ? 'warning' : undefined}>
                {request.status === 'PENDING' ? 'Waiting' : humanise(request.status)}
              </Badge>
              {request.canDecide && (
                <>
                  <Button
                    size="sm"
                    aria-label={`Approve ${request.roleLabel} for ${request.name}`}
                    onClick={() => setDeciding({ request, decision: 'APPROVE' })}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Reject ${request.roleLabel} for ${request.name}`}
                    onClick={() => setDeciding({ request, decision: 'REJECT' })}
                  >
                    Reject
                  </Button>
                </>
              )}
              {request.mine && request.status === 'PENDING' && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Withdraw ${request.roleLabel} for ${request.name}`}
                  onClick={() =>
                    void save(
                      'POST',
                      `/role-approvals/${request.id}/cancellation`,
                      undefined,
                      'Request withdrawn.',
                    )
                  }
                >
                  Withdraw
                </Button>
              )}
            </div>
          </>
        )}
      />
      {deciding && (
        <EntityDialog
          title={deciding.decision === 'APPROVE' ? 'Approve this role' : 'Reject this role'}
          description={
            deciding.decision === 'APPROVE'
              ? `${deciding.request.name} will hold ${deciding.request.roleLabel} at ${deciding.request.place}. A new account receives a link to set its password.`
              : 'Nothing changes on the account.'
          }
          submitLabel={deciding.decision === 'APPROVE' ? 'Approve' : 'Reject'}
          schema={decideRoleApprovalSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ decision: deciding.decision, note: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/role-approvals/${deciding.request.id}/decision`,
              body,
              deciding.decision === 'APPROVE' ? 'Role approved.' : 'Request rejected.',
            )
          }
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  );
}

export default function RoleApprovalsPage() {
  return (
    <RequireAccess anyOf={['roles.assign']}>
      <RoleApprovals />
    </RequireAccess>
  );
}
