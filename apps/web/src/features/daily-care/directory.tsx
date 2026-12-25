'use client';

import type { DailyBoard, DailyBoardRow } from '@carenest/types';
import { Badge, Button, Card, EmptyState, Input, SelectMenuField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { queryString } from '@/components/tables/resource-list';
import { ProgressBar, ReportBadge } from '@/features/daily-reports/shared';
import { Loaded } from '@/features/platform/section';
import { usePlaces } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const PAGE_SIZE = 12;

/** The four states staff look for. They map onto the report's own states. */
const STATES = [
  ['ALL', 'All residents'],
  ['MISSING', 'Not started'],
  ['DRAFT', 'In progress'],
  ['REVIEW', 'Requires review'],
  ['FINALIZED', 'Finalized'],
] as const;

/** Initials stand in for a photograph, which is not held for the daily care list. */
function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
    >
      {initials}
    </span>
  );
}

function Card_({ row, onOpen }: { row: DailyBoardRow; onOpen: (id: string) => void }) {
  const { report, resident } = row;
  const outstanding = report?.outstanding;
  const place = [row.building, row.floor].filter(Boolean).join(' · ');
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row.id)}
        className="grid w-full gap-3 p-4 text-left transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.6fr)] @3xl:items-center @3xl:gap-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={resident.name} />
          <div className="min-w-0 text-sm">
            <p className="font-medium break-words">{resident.name}</p>
            <p className="break-words text-muted-foreground">{row.reference}</p>
            <p className="flex items-center gap-1 break-words text-muted-foreground">
              <BedDouble aria-hidden className="size-3.5 shrink-0" />
              {row.room ? `Room ${row.room}` : 'No bed'}
              {place && ` · ${place}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {report ? (
            <>
              <ReportBadge
                value={report.status}
                label={report.status === 'DRAFT' ? 'In progress' : undefined}
              />
              {report.reviewStatus === 'REVIEW_REQUIRED' && (
                <ReportBadge value="REVIEW_REQUIRED" label="Requires review" />
              )}
            </>
          ) : (
            <ReportBadge value="MISSING" label="Not started" />
          )}
        </div>
        <div className="grid min-w-0 gap-1 text-sm">
          {report ? (
            <ProgressBar
              percent={report.percent}
              label={`${report.percent ?? 0}% of required care`}
            />
          ) : (
            <p className="text-muted-foreground">No daily report started today.</p>
          )}
          {outstanding &&
            outstanding.pending + outstanding.overdue + outstanding.requiresReview > 0 && (
              <p className="flex flex-wrap gap-1.5">
                {outstanding.pending > 0 && (
                  <Badge tone="neutral">{outstanding.pending} to do</Badge>
                )}
                {outstanding.overdue > 0 && (
                  <Badge tone="warning">{outstanding.overdue} overdue</Badge>
                )}
                {outstanding.requiresReview > 0 && (
                  <Badge tone="danger">{outstanding.requiresReview} to review</Badge>
                )}
              </p>
            )}
          <p className="flex items-center gap-1 text-muted-foreground">
            <Clock aria-hidden className="size-3.5 shrink-0" />
            {row.lastActivity
              ? `Last recorded ${formatDateTime(row.lastActivity.at)} by ${row.lastActivity.by}`
              : 'Nothing recorded yet'}
          </p>
        </div>
      </button>
    </li>
  );
}

/**
 * Every current resident the caller may report on, with where today's care stands. Nobody needs an
 * assignment: choosing a resident opens their care for the day.
 */
export function ResidentDirectory({ onOpen }: { onOpen: (residentId: string) => void }) {
  const places = usePlaces();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('ALL');
  const [facilityId, setFacility] = useState('');
  const [branchId, setBranch] = useState('');
  const [buildingId, setBuilding] = useState('');
  const [floorId, setFloor] = useState('');
  const term = useDeferredValue(search).trim();
  const filters = queryString({ show, facilityId, branchId, buildingId, floorId, search: term });
  const [position, setPosition] = useState({ key: filters, page: 1 });
  const page = position.key === filters ? position.page : 1;
  const board = useQuery({
    queryKey: ['daily-reports', 'directory', filters, page],
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<DailyBoard>(`/daily-reports?${filters}&page=${page}&pageSize=${PAGE_SIZE}`, signal),
  });
  const facilities = places.data ?? [];
  const branches =
    facilities.find((item) => item.id === facilityId)?.branches ??
    (facilities.length === 1 ? facilities[0]!.branches : []);
  const buildings = board.data?.buildings ?? [];
  const floors = buildings.find((item) => item.id === buildingId)?.floors ?? [];
  const pages = board.data ? Math.max(1, Math.ceil(board.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="@container grid gap-4">
      <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
        <div className="grid gap-1.5 @xl:col-span-2 @4xl:col-span-3">
          <label htmlFor="directory-search" className="text-sm font-medium">
            Search by name, ID or room
          </label>
          <Input
            id="directory-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <SelectMenuField
          label="Status"
          value={show}
          onChange={(event) => setShow(event.target.value)}
        >
          {STATES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectMenuField>
        {facilities.length > 1 && (
          <SelectMenuField
            label="Facility"
            value={facilityId}
            onChange={(event) => {
              setFacility(event.target.value);
              setBranch('');
              setBuilding('');
              setFloor('');
            }}
          >
            <option value="">All facilities</option>
            {facilities.map((facility) => (
              <option key={facility.id} value={facility.id}>
                {facility.name}
              </option>
            ))}
          </SelectMenuField>
        )}
        {branches.length > 1 && (
          <SelectMenuField
            label="Branch"
            value={branchId}
            onChange={(event) => {
              setBranch(event.target.value);
              setBuilding('');
              setFloor('');
            }}
          >
            <option value="">All branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectMenuField>
        )}
        {buildings.length > 0 && (
          <SelectMenuField
            label="Building"
            value={buildingId}
            onChange={(event) => {
              setBuilding(event.target.value);
              setFloor('');
            }}
          >
            <option value="">All buildings</option>
            {buildings.map((building) => (
              <option key={building.id} value={building.id}>
                {building.name}
              </option>
            ))}
          </SelectMenuField>
        )}
        {floors.length > 0 && (
          <SelectMenuField
            label="Floor"
            value={floorId}
            onChange={(event) => setFloor(event.target.value)}
          >
            <option value="">All floors</option>
            {floors.map((floor) => (
              <option key={floor.id} value={floor.id}>
                {floor.name}
              </option>
            ))}
          </SelectMenuField>
        )}
      </div>
      <Loaded query={board}>
        {(data) => (
          <>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {data.counts.residents} residents today · {data.counts.notStarted} not started ·{' '}
              {data.counts.drafts} in progress
            </p>
            <Card>
              {data.rows.length === 0 ? (
                <EmptyState title="No residents match" />
              ) : (
                <ul className="divide-y" aria-label="Residents">
                  {data.rows.map((row) => (
                    <Card_ key={row.id} row={row} onOpen={onOpen} />
                  ))}
                </ul>
              )}
            </Card>
            {pages > 1 && (
              <nav aria-label="Resident pages" className="flex items-center justify-end gap-3">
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
