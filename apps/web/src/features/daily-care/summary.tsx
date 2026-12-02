'use client';

import type { SummaryAttention, SummaryView } from '@carenest/types';
import { Alert, Badge, Button, Card, EmptyState, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Copy, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ProgressBar } from '@/features/daily-reports/shared';
import { Loaded } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { ResidentChooser } from './resident-chooser';

const LEVELS: Record<SummaryAttention['level'], { label: string; tone: 'danger' | 'warning' }> = {
  REVIEW: { label: 'Needs review', tone: 'danger' },
  MISSED: { label: 'Missed', tone: 'danger' },
  OVERDUE: { label: 'Overdue', tone: 'warning' },
  DECLINED: { label: 'Declined', tone: 'warning' },
  ALERT: { label: 'Alert', tone: 'danger' },
};

const addDays = (date: string, count: number) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + count);
  return next.toISOString().slice(0, 10);
};

function Names({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <p className="text-sm break-words">
      <span className="font-medium">{label}:</span> {items.join(', ')}
    </p>
  );
}

function Summary({ id }: { id: string }) {
  const [date, setDate] = useState('');
  const view = useQuery({
    queryKey: ['daily-reports', 'summary', id, date],
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<SummaryView>(
        `/daily-reports/summary/residents/${id}${date ? `?date=${date}` : ''}`,
        signal,
      ),
  });
  return (
    <Loaded query={view}>
      {(data) => {
        const copy = async () => {
          try {
            await navigator.clipboard.writeText(data.lines.join('\n'));
            toast.success('Summary copied.');
          } catch {
            toast.error('The summary could not be copied.');
          }
        };
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="grid gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold break-words">{data.resident.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {[
                      data.resident.reference,
                      `${data.resident.age} years`,
                      data.resident.room && `Room ${data.resident.room}`,
                      formatDay(data.date),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                  <Button variant="secondary" onClick={() => void copy()}>
                    <Copy aria-hidden />
                    Copy summary
                  </Button>
                  <Button variant="secondary" onClick={() => window.print()}>
                    <Printer aria-hidden />
                    Print
                  </Button>
                </div>
              </div>
              <ProgressBar percent={data.overall.percent} label="Required care done" />
              <p className="text-sm text-muted-foreground">
                {data.overall.applicable
                  ? `${data.overall.completed} of ${data.overall.applicable} required items`
                  : 'Nothing required was scheduled.'}
                {data.locked !== null && (data.locked ? ' · Report locked' : ' · Report open')}
              </p>
            </Card>
            <div className="flex flex-wrap items-end gap-2 print:hidden">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Previous day"
                onClick={() => setDate(addDays(data.date, -1))}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <TextField
                label="Day"
                type="date"
                max={data.today}
                value={data.date}
                onChange={(event) => setDate(event.target.value)}
              />
              <Button
                variant="secondary"
                size="icon"
                aria-label="Next day"
                disabled={data.date >= data.today}
                onClick={() => setDate(addDays(data.date, 1))}
              >
                <ChevronRight aria-hidden />
              </Button>
              {data.date !== data.today && (
                <Button variant="ghost" onClick={() => setDate('')}>
                  Today
                </Button>
              )}
            </div>

            <Card className="grid gap-2 p-4">
              <h3 className="font-medium">Needs attention</h3>
              {data.attention.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing needs attention.</p>
              ) : (
                <ul aria-label="Needs attention" className="grid gap-2">
                  {data.attention.map((item, index) => (
                    <li key={index} className="flex flex-wrap items-start gap-2 text-sm">
                      <Badge tone={LEVELS[item.level].tone}>{LEVELS[item.level].label}</Badge>
                      <span className="min-w-0 break-words">
                        {item.time && `${item.time} · `}
                        {item.text}
                        <span className="text-muted-foreground"> · {item.source}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <div className="grid gap-3 sm:grid-cols-2">
              {data.rounds.map((round) => (
                <Card key={round.round} className="grid content-start gap-2 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-medium">{round.title}</h3>
                    <span className="text-xs text-muted-foreground">
                      {round.from}–{round.to}
                    </span>
                  </div>
                  <ProgressBar
                    percent={round.progress.percent}
                    label={`${round.progress.completed} of ${round.progress.applicable} done`}
                  />
                  <Names label="Outstanding" items={round.outstanding} />
                  <Names label="Declined or not possible" items={round.declined} />
                  <Names label="Needs review" items={round.review} />
                </Card>
              ))}
            </div>

            <Card className="grid gap-2 p-4">
              <h3 className="font-medium">Food and fluids</h3>
              <p className="text-sm">
                Fluids:{' '}
                {data.intake.fluidMl
                  ? `${data.intake.fluidMl} ml${data.intake.targetMl ? ` of ${data.intake.targetMl} ml` : ''}`
                  : 'none recorded'}
              </p>
              {data.intake.meals.length === 0 ? (
                <p className="text-sm text-muted-foreground">No meals are scheduled.</p>
              ) : (
                <ul aria-label="Meals" className="grid gap-1 text-sm">
                  {data.intake.meals.map((meal) => (
                    <li key={`${meal.meal}-${meal.time}`} className="break-words">
                      <span className="font-medium">{meal.meal}</span>
                      {meal.time && ` · ${meal.time}`} · {humanise(meal.state)}
                      {meal.detail && (
                        <span className="text-muted-foreground"> · {meal.detail}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="grid gap-2 p-4">
              <h3 className="font-medium">Handover notes</h3>
              {data.handover.length === 0 ? (
                <EmptyState title="No handover notes yet" />
              ) : (
                <ul aria-label="Handover notes" className="grid gap-2 text-sm">
                  {data.handover.map((item, index) => (
                    <li key={index} className="break-words">
                      <span className="text-muted-foreground">
                        {item.time}
                        {item.by && ` · ${item.by}`} · {item.source}
                      </span>
                      <br />
                      {item.text}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {data.contributors.length > 0 && (
              <Alert tone="info">
                Recorded by{' '}
                {data.contributors.map((person) => `${person.name} (${person.count})`).join(', ')}.
              </Alert>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

/** A resident's day at a glance: what was done, what was not, and what to tell the next shift. */
export function DailySummary({ initial }: { initial: string | null }) {
  return <ResidentChooser initial={initial}>{(id) => <Summary id={id} />}</ResidentChooser>;
}
