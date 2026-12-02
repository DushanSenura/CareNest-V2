'use client';

import type { ReportRoundRecord } from '@carenest/types';
import { Badge, Card, EmptyState } from '@carenest/ui';
import { CARE_ROUNDS } from '@carenest/validation';
import { humanise } from '@/lib/format';

const TONES: Record<string, 'warning' | 'danger'> = {
  PARTIALLY_COMPLETED: 'warning',
  DECLINED: 'warning',
  UNABLE: 'danger',
  REQUIRES_REVIEW: 'danger',
};

/** What was done in the care rounds of the day, as the report keeps it. */
export function RoundsPanel({
  records,
  shift,
}: {
  records: ReportRoundRecord[];
  /** `ALL`, or the part of the day chosen above the report. */
  shift: string;
}) {
  const shown = shift === 'ALL' ? records : records.filter((record) => record.round === shift);
  if (shown.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title="No care round records for this part of the day" />
      </Card>
    );
  }
  return (
    <Card className="grid gap-4 p-4">
      {CARE_ROUNDS.map(([key, title]) => {
        const list = shown.filter((record) => record.round === key);
        if (list.length === 0) return null;
        return (
          <section key={key} aria-label={`${title} round`} className="grid gap-2">
            <h3 className="font-medium">{title} round</h3>
            <ul className="divide-y text-sm">
              {list.map((record) => (
                <li key={record.id} className="grid gap-0.5 py-2">
                  <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                    <time className="tabular-nums">{record.time}</time> {record.title}
                    <Badge tone={TONES[record.status] ?? 'neutral'}>
                      {humanise(record.status)}
                    </Badge>
                    {record.clinical && <Badge tone="neutral">Clinical</Badge>}
                  </p>
                  {(record.assistance || record.service || record.planned) && (
                    <p className="text-muted-foreground">
                      {[
                        record.assistance && `${humanise(record.assistance)} assistance`,
                        record.planned && `${record.planned} planned`,
                        record.service && `Service: ${record.service}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {record.detail && <p className="break-words">{record.detail}</p>}
                  {record.note && (
                    <p className="break-words text-muted-foreground">{record.note}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {record.by}, {humanise(record.role)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}
