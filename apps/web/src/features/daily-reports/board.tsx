'use client';

import type { DailyBoard, DailyBoardRow } from '@carenest/types';
import { Button, Card, EmptyState, Input, SelectField, TextField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { queryString } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle } from '@/features/platform/section';
import { formatDay, usePlaces } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ReportBadge, ReportSections } from './shared';

const PAGE_SIZE = 20;
const SHOW = [
  ['ALL', 'All residents'],
  ['MISSING', 'No report'],
  ['DRAFT', 'Draft'],
  ['FINALIZED', 'Finalized'],
  ['AMENDED', 'Amended'],
  ['INCOMPLETE', 'Finalized with missed checks'],
  ['REVIEW', 'Review required'],
] as const;

function Row({ row, mayCreate, date }: { row: DailyBoardRow; mayCreate: boolean; date: string }) {
  const { href } = useUser();
  const save = useSave();
  const router = useRouter();
  const start = useMutation({
    mutationFn: () =>
      save('POST', '/daily-reports', { residentId: row.id }, 'Report ready.') as Promise<{
        id: string;
      }>,
    onSuccess: ({ id }) => router.push(`${href('daily-reports')}/${id}`),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const { report, resident } = row;
  return (
    <li className="grid gap-2 p-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_auto] @3xl:items-center @3xl:gap-4">
      <div className="min-w-0 text-sm">
        <p className="font-medium break-words">{resident.name}</p>
        <p className="break-words text-muted-foreground">
          {[row.reference, row.room && `Room ${row.room}`, row.branch ?? row.facility]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {report ? (
          <>
            <ReportBadge value={report.status} />
            {report.reviewStatus !== 'NOT_REVIEWED' && <ReportBadge value={report.reviewStatus} />}
            {report.amendments > 0 && (
              <ReportBadge
                value="AMENDMENTS"
                label={`${report.amendments} amendment${report.amendments === 1 ? '' : 's'}`}
              />
            )}
          </>
        ) : (
          <ReportBadge value="MISSING" label="No report" />
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {report
          ? [
              report.percent === null ? 'No checks' : `${report.percent}% of checks`,
              report.missed ? `${report.missed} missed` : null,
              `${report.contributors} contributor${report.contributors === 1 ? '' : 's'}`,
              `saved ${formatDateTime(report.lastSavedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')
          : 'Nothing is filled in for a missing report.'}
      </p>
      <div className="flex justify-start @3xl:justify-end">
        {report ? (
          <Button asChild variant="secondary">
            <Link
              href={`${href('daily-reports')}/${report.id}`}
              aria-label={`Open report: ${resident.name}, ${formatDay(date)}`}
            >
              Open report
            </Link>
          </Button>
        ) : (
          mayCreate && (
            <Button
              loading={start.isPending}
              aria-label={`Start report: ${resident.name}`}
              onClick={() => start.mutate()}
            >
              <Plus aria-hidden />
              Start report
            </Button>
          )
        )}
      </div>
    </li>
  );
}

/** One day: every resident in reach and where their report stands. */
export function DailyReportBoard() {
  const places = usePlaces();
  const [date, setDate] = useState('');
  const [show, setShow] = useState('ALL');
  const [facilityId, setFacility] = useState('');
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search).trim();
  const filters = queryString({ date, show, facilityId, search: term });
  const [position, setPosition] = useState({ key: filters, page: 1 });
  const page = position.key === filters ? position.page : 1;
  const board = useQuery({
    queryKey: ['daily-reports', 'board', filters, page],
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<DailyBoard>(`/daily-reports?${filters}&page=${page}&pageSize=${PAGE_SIZE}`, signal),
  });
  const facilities = places.data ?? [];
  const pages = board.data ? Math.max(1, Math.ceil(board.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="@container grid gap-4">
      <PageTitle
        title="Daily reports"
        description="One report for each resident each day. A report locks at midnight."
      />
      <ReportSections />
      <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4 @4xl:items-end">
        <div className="grid gap-1.5">
          <label htmlFor="report-search" className="text-sm font-medium">
            Search residents
          </label>
          <Input
            id="report-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <TextField
          label="Date"
          type="date"
          value={date || (board.data?.date ?? '')}
          onChange={(event) => setDate(event.target.value)}
        />
        <SelectField label="Show" value={show} onChange={(event) => setShow(event.target.value)}>
          {SHOW.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        {facilities.length > 1 && (
          <SelectField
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
          </SelectField>
        )}
      </div>
      <Loaded query={board}>
        {(data) => (
          <>
            <Card>
              {data.rows.length === 0 ? (
                <EmptyState title="No residents match" />
              ) : (
                <ul className="divide-y" aria-label="Reports for the day">
                  {data.rows.map((row) => (
                    <Row key={row.id} row={row} date={data.date} mayCreate={data.mayCreate} />
                  ))}
                </ul>
              )}
            </Card>
            {pages > 1 && (
              <nav aria-label="Report pages" className="flex items-center justify-end gap-3">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {pages} · {data.total} total
                </p>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Previous page"
                  disabled={page <= 1}
                  onClick={() => setPosition({ key: filters, page: page - 1 })}
                >
                  <ChevronLeft aria-hidden />
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Next page"
                  disabled={page >= pages}
                  onClick={() => setPosition({ key: filters, page: page + 1 })}
                >
                  <ChevronRight aria-hidden />
                </Button>
              </nav>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}
