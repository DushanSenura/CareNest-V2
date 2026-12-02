'use client';

import type { MorningView } from '@carenest/types';
import { Alert, Button, Card, cn } from '@carenest/ui';
import { UserRound } from 'lucide-react';
import { useState } from 'react';
import { AllergyNotice } from '@/features/clinical/shared';
import { EscalationDialog } from '@/features/clinical/escalations';
import { useUser } from '@/features/auth/session';
import { Countdown, ProgressBar, ReportBadge } from '@/features/daily-reports/shared';
import { formatDay } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';

/** Who this is and what staff must know before helping, read from the resident's records. */
export function ResidentHeader({ view, onEnd }: { view: MorningView; onEnd: () => void }) {
  const { resident, report, progress, window } = view;
  const needs = [
    ['Assistance', resident.careRequirements],
    ['Mobility', resident.mobilityNeeds],
    ['Diet', resident.dietaryRequirements],
  ].filter((item): item is [string, string] => !!item[1]);
  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <UserRound aria-hidden className="size-6" />
          </span>
          <div className="min-w-0 break-words">
            <h2 className="text-lg font-semibold">{resident.name}</h2>
            <p className="text-sm text-muted-foreground">
              {[
                resident.reference,
                `${resident.age} years`,
                resident.room ? `Room ${resident.room}` : 'No room assigned',
                resident.facility,
                resident.branch,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="text-sm text-muted-foreground">
              Care team: {resident.careTeam.join(', ') || 'none assigned'}
            </p>
          </div>
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          {report ? (
            <ReportBadge value={report.status} />
          ) : (
            <ReportBadge value="MISSING" label="Not Started" />
          )}
          <p className="text-sm text-muted-foreground">
            {formatDay(view.date)} · Morning {window.from}–{window.to}
          </p>
          {report && (
            <p className="text-sm text-muted-foreground">
              Last saved {formatDateTime(report.lastSavedAt)}
            </p>
          )}
          {report && !report.locked && <Countdown until={report.editableUntil} onEnd={onEnd} />}
        </div>
      </div>
      {resident.allergies && <AllergyNotice warning={resident.allergies} />}
      {needs.length > 0 && (
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {needs.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg border px-3 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ProgressBar
        percent={progress.percent}
        label={`Morning progress: ${progress.completed} of ${progress.applicable} required`}
      />
      {view.warnings.map((warning) => (
        <Alert key={warning} tone="info">
          {warning}
        </Alert>
      ))}
    </Card>
  );
}

export function SummaryPanel({
  view,
  jump,
}: {
  view: MorningView;
  jump: (section: string) => void;
}) {
  const { can } = useUser();
  const [shown, setShown] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const { progress, items } = view;
  const outstanding = items.filter(
    (item) => item.required && ['PENDING', 'OVERDUE'].includes(item.state),
  );
  const review = items.filter((item) => item.state === 'REQUIRES_REVIEW');
  const given = view.medications.filter((item) => item.outcome === 'ADMINISTERED').length;
  const list = (title: string, rows: typeof items, empty: string) => (
    <div className="grid gap-1">
      <h3 className="font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{empty}</p>
      ) : (
        <ul>
          {rows.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className="min-h-9 text-left text-primary hover:underline pointer-coarse:min-h-11"
                onClick={() => jump(item.section)}
              >
                {item.title}
                {item.state === 'OVERDUE' && ' (overdue)'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <aside aria-label="Morning summary" className="min-w-0 xl:self-start">
      <Button
        variant="secondary"
        className="w-full xl:hidden"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? 'Hide' : 'Show'} summary · {outstanding.length} outstanding
        {review.length > 0 && ` · ${review.length} to review`}
      </Button>
      <Card className={cn('mt-2 grid gap-4 p-4 text-sm xl:mt-0', !shown && 'hidden xl:grid')}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
          {(
            [
              ['Applicable', progress.applicable],
              ['Completed', progress.completed],
              ['Pending', progress.pending],
              ['Overdue', progress.overdue],
              ['Declined', progress.declined],
              ['Missed', progress.missed],
              ['To review', progress.requiresReview],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {list('Needs review', review, 'Nothing flagged.')}
        {list('Outstanding', outstanding, 'Nothing outstanding.')}
        <div>
          <h3 className="font-medium">Fluids this morning</h3>
          <p>{view.fluids.totalMl} ml</p>
        </div>
        <div>
          <h3 className="font-medium">Medicines and treatments</h3>
          <p>
            {view.medications.length
              ? `${given} of ${view.medications.length} given`
              : 'None scheduled'}
          </p>
        </div>
        <div>
          <h3 className="font-medium">Recent contributions</h3>
          {view.contributors.length === 0 ? (
            <p className="text-muted-foreground">None yet.</p>
          ) : (
            <ul>
              {view.contributors.map((person) => (
                <li key={person.name}>
                  {person.name} · {person.count} · {formatDateTime(person.lastAt)}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-muted-foreground">
          Urgent concerns are not handled by this form. Tell the nurse or follow the emergency plan
          now.
        </p>
        {can('clinical_escalations.create') && (
          <Button variant="danger" onClick={() => setEscalating(true)}>
            Escalate to a doctor
          </Button>
        )}
      </Card>
      {escalating && (
        <EscalationDialog residentId={view.residentId} onClose={() => setEscalating(false)} />
      )}
    </aside>
  );
}
