'use client';

import type { ReportListRow } from '@carenest/types';
import { Badge, Button, SelectMenuField, TextField } from '@carenest/ui';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { usePlaces } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';
import { formatDay } from '@/features/residents/shared';
import { ProgressBar, ReportBadge } from './shared';

const COPY = {
  SAVED: {
    title: 'Saved daily reports',
    description:
      'Reports that were saved when their day ended. A saved report is read only; changes are made as amendments.',
    search: 'Search saved reports by resident, reference or report',
  },
  DRAFT: {
    title: 'Draft daily reports',
    description:
      'Reports still being written. A draft can be added to until midnight, and is saved automatically after that.',
    search: 'Search draft reports by resident, reference or report',
  },
} as const;

function Row({ row, kind }: { row: ReportListRow; kind: 'SAVED' | 'DRAFT' }) {
  const { href } = useUser();
  return (
    <>
      <div className="min-w-0 text-sm">
        <p className="font-medium break-words">{row.resident.name}</p>
        <p className="break-words text-muted-foreground">
          {[row.residentReference, row.facility, `${formatDay(row.date)} · ${row.reference}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-muted-foreground">
          {kind === 'SAVED'
            ? `Saved ${row.savedAt ? formatDateTime(row.savedAt) : ''} · revision ${row.revision}`
            : `Last saved ${formatDateTime(row.lastSavedAt)} · ${row.contributors} ${
                row.contributors === 1 ? 'contributor' : 'contributors'
              }`}
          {' · '}
          {row.entries} {row.entries === 1 ? 'entry' : 'entries'}
        </p>
      </div>
      <div className="grid min-w-0 gap-1.5 sm:w-56">
        <div className="flex flex-wrap items-center gap-1.5">
          {row.awaitingSave ? (
            <Badge tone="warning">Day ended, waiting to be saved</Badge>
          ) : (
            <ReportBadge
              value={row.status}
              label={
                row.status === 'DRAFT' ? 'Draft' : row.status === 'AMENDED' ? 'Amended' : 'Saved'
              }
            />
          )}
          {row.reviewStatus !== 'NOT_REVIEWED' && <ReportBadge value={row.reviewStatus} />}
          {row.amendments > 0 && (
            <ReportBadge
              value="AMENDMENTS"
              label={`${row.amendments} amendment${row.amendments === 1 ? '' : 's'}`}
            />
          )}
        </div>
        <ProgressBar
          percent={row.percent}
          label={row.percent === null ? 'Checks' : `${row.percent}% of checks`}
        />
        {row.missed ? <p className="text-xs text-danger">{row.missed} missed</p> : null}
        {row.outstanding &&
          row.outstanding.pending + row.outstanding.overdue + row.outstanding.requiresReview >
            0 && (
            <p className="flex flex-wrap gap-1.5">
              {row.outstanding.pending > 0 && (
                <Badge tone="neutral">{row.outstanding.pending} to do</Badge>
              )}
              {row.outstanding.overdue > 0 && (
                <Badge tone="warning">{row.outstanding.overdue} overdue</Badge>
              )}
              {row.outstanding.requiresReview > 0 && (
                <Badge tone="danger">{row.outstanding.requiresReview} to review</Badge>
              )}
            </p>
          )}
      </div>
      <Button asChild variant="secondary">
        <Link
          href={`${href('daily-reports')}/${row.id}`}
          aria-label={`Open report: ${row.resident.name}, ${formatDay(row.date)}`}
        >
          Open report
        </Link>
      </Button>
    </>
  );
}

/** Reports across days, either the saved ones or the drafts. */
export function ReportList({
  kind,
  embedded = false,
}: {
  kind: 'SAVED' | 'DRAFT';
  /** Shown inside another page, which already has its own heading. */
  embedded?: boolean;
}) {
  const copy = COPY[kind];
  const { href } = useUser();
  const places = usePlaces();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [show, setShow] = useState('ALL');
  const [facilityId, setFacility] = useState('');
  const facilities = places.data ?? [];

  return (
    <div className="grid gap-4">
      <ResourceList<ReportListRow>
        title={copy.title}
        headingLevel={embedded ? 'h2' : 'h1'}
        path="daily-reports/list"
        searchLabel={copy.search}
        filters={{ kind, from, to, show, facilityId }}
        filterControls={
          <div className="flex flex-wrap items-end gap-2">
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
            <SelectMenuField
              label="Show"
              value={show}
              onChange={(event) => setShow(event.target.value)}
            >
              <option value="ALL">All</option>
              <option value="REVIEW">Review required</option>
              {kind === 'SAVED' && <option value="AMENDED">Amended</option>}
            </SelectMenuField>
            {facilities.length > 1 && (
              <SelectMenuField
                label="Facility"
                value={facilityId}
                onChange={(event) => setFacility(event.target.value)}
              >
                <option value="">All facilities</option>
                {facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </SelectMenuField>
            )}
          </div>
        }
        renderItem={(row) => <Row row={row} kind={kind} />}
      />
      <p className="text-sm text-muted-foreground">
        {copy.description} Without dates, the last 30 days are shown.{' '}
        <Link
          className="font-medium text-primary underline"
          href={href(kind === 'SAVED' ? 'daily-reports' : 'saved-reports')}
        >
          {kind === 'SAVED' ? 'See draft reports' : 'See saved reports'}
        </Link>
      </p>
    </div>
  );
}
