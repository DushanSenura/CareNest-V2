'use client';

import type { CorrectionRequestEntry } from '@carenest/types';
import { Button, SelectMenuField } from '@carenest/ui';
import { correctionRejectionSchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { formatDay } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';
import { categoryTitle, ReportBadge, ReportSections } from './shared';

export function CorrectionRequests() {
  const { can, href } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('OPEN');
  const [declining, setDeclining] = useState<CorrectionRequestEntry | null>(null);
  const decides = can('daily_reports.amend_finalized');
  return (
    <div className="grid gap-4">
      <ReportSections />
      <ResourceList<CorrectionRequestEntry>
        title="Correction requests"
        path="daily-reports/correction-requests"
        searchLabel="Search requests"
        filters={{ status }}
        filterControls={
          <SelectMenuField
            label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="OPEN">Open</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="">All</option>
          </SelectMenuField>
        }
        renderItem={(item) => (
          <>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium break-words">
                {item.resident} · {formatDay(item.date)} · {categoryTitle(item.category)}
              </p>
              <p className="break-words">{item.correction}</p>
              <p className="break-words text-muted-foreground">
                {item.by}, {formatDateTime(item.at)}: {item.reason}
              </p>
              {item.resolution && <p className="break-words">Answer: {item.resolution}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ReportBadge value={item.status} />
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`${href('daily-reports')}/${item.reportId}`}
                  aria-label={`Open report: ${item.resident}, ${formatDay(item.date)}`}
                >
                  Open report
                </Link>
              </Button>
              {decides && item.status === 'OPEN' && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Decline the request for ${item.resident}`}
                  onClick={() => setDeclining(item)}
                >
                  Decline
                </Button>
              )}
            </div>
          </>
        )}
      />
      {declining && (
        <EntityDialog
          systemControls
          title="Decline this correction"
          description="To approve it, open the report and amend it with this request."
          submitLabel="Decline request"
          schema={correctionRejectionSchema}
          fields={[
            { name: 'resolution', label: 'Answer to the person who asked', type: 'textarea' },
          ]}
          defaults={{ resolution: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/daily-reports/correction-requests/${declining.id}/rejection`,
              body,
              'Request declined.',
            )
          }
          onClose={() => setDeclining(null)}
        />
      )}
    </div>
  );
}
