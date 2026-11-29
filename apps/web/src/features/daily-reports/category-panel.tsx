'use client';

import type { DailyCheckView, DailyReportDetail } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import { categoryInfo, type DailyCategoryKey, dailyMarkSchema } from '@carenest/validation';
import { CircleAlert, History } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';
import { EntryForm } from './entry-form';
import { categoryLines, entryText, ReportBadge, SHIFT_LABELS } from './shared';

/** Where a section's own records are kept, for the sections that read another module. */
const SOURCE: Partial<Record<DailyCategoryKey, [segment: string, label: string]>> = {
  VITALS: ['vitals', 'Record vital signs'],
  PERSONAL_CARE: ['daily-care', 'Open Daily care'],
  NUTRITION: ['meals', 'Open meals'],
  MEDICATION: ['medication-schedule', 'Open the medication record'],
  SAFETY: ['maintenance-requests', 'Report a fault'],
  HANDOVER: ['handover', 'Open handover'],
};
const SOURCE_PERMISSION = {
  vitals: 'vitals.read',
  'daily-care': 'daily_care.read',
  meals: 'meals.read',
  'medication-schedule': 'medications.read',
  'maintenance-requests': 'maintenance.request',
  handover: 'daily_care.read',
} as const;

function Check({
  report,
  check,
  editable,
}: {
  report: DailyReportDetail;
  check: DailyCheckView;
  editable: boolean;
}) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 text-sm">
        <p>
          <span className="font-medium tabular-nums">{check.time}</span> {check.title}
        </p>
        {check.reason && <p className="text-muted-foreground">{check.reason}</p>}
      </div>
      <div className="flex items-center gap-2">
        <ReportBadge value={check.state} />
        {editable && check.state !== 'COMPLETED' && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Not done: ${check.title} at ${check.time}`}
            onClick={() => setOpen(true)}
          >
            Not done
          </Button>
        )}
      </div>
      {open && (
        <EntityDialog
          title="Why was this not done?"
          description={`${check.time} ${check.title}`}
          submitLabel="Save"
          schema={formSchema(
            { status: z.string().nullable(), reason: z.string() },
            dailyMarkSchema,
            (values) => ({ checkKey: check.key, ...values }),
          )}
          fields={[
            {
              name: 'status',
              label: 'Result',
              type: 'select',
              options: [
                { value: 'DECLINED', label: 'The resident declined' },
                { value: 'NOT_APPLICABLE', label: 'Not applicable today' },
                { value: 'REQUIRES_REVIEW', label: 'Needs review' },
              ],
            },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ status: 'DECLINED', reason: '' }}
          onSubmit={(values) =>
            save(
              'POST',
              `/daily-reports/${report.id}/marks`,
              { checkKey: check.key, ...(values as object) },
              'Saved.',
            )
          }
          onClose={() => setOpen(false)}
        />
      )}
    </li>
  );
}

/** One section of the report: what was expected, what was recorded, and a form to add to it. */
export function CategoryPanel({
  report,
  category,
  shift,
  editable,
}: {
  report: DailyReportDetail;
  category: DailyCategoryKey;
  shift: string;
  /** False when an earlier revision is being read. */
  editable: boolean;
}) {
  const { user, can, href } = useUser();
  const [correcting, setCorrecting] = useState<
    DailyReportDetail['content']['entries'][number] | null
  >(null);
  const info = categoryInfo(category);
  const { entries, sources, checks } = categoryLines(report.content, category, shift);
  const adds = editable && report.may.add.includes(category);
  const source = SOURCE[category];
  const hydration = report.content.hydration;

  return (
    <section aria-labelledby="section-title" className="grid min-w-0 content-start gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="section-title" className="text-lg font-semibold">
          {info.title}
        </h2>
        {source && can(SOURCE_PERMISSION[source[0] as keyof typeof SOURCE_PERMISSION]) && (
          <Button asChild variant="secondary" size="sm">
            <Link href={href(source[0])}>{source[1]}</Link>
          </Button>
        )}
      </div>

      {category === 'HYDRATION' && (
        <Panel title="Fluid today">
          <p className="text-2xl font-semibold tabular-nums">
            {hydration.totalMl} ml
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {hydration.targetMl
                ? `of ${hydration.targetMl} ml (${hydration.percent}%)`
                : 'No individual target is set'}
            </span>
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {Object.entries(hydration.byShift).map(([key, value]) => (
              <div key={key}>
                <dt className="text-muted-foreground">{SHIFT_LABELS[key]}</dt>
                <dd className="font-medium tabular-nums">{value} ml</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      {checks.length > 0 && (
        <Panel title="Expected checks">
          <ul className="divide-y">
            {checks.map((check) => (
              <Check key={check.key} report={report} check={check} editable={adds} />
            ))}
          </ul>
        </Panel>
      )}

      {entries.length === 0 && sources.length === 0 ? (
        <EmptyState
          title="Nothing recorded"
          description={
            shift === 'ALL'
              ? 'This section has no record for the day.'
              : `This section has no record for the ${SHIFT_LABELS[shift]!.toLowerCase()}.`
          }
        />
      ) : (
        <ul aria-label={`${info.title}: records`} className="grid gap-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={`rounded-xl border bg-surface p-3 text-sm ${entry.replaced ? 'opacity-70' : ''}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold tabular-nums">{entry.time}</span> · {entry.by} (
                  {humanise(entry.role)})
                </p>
                <div className="flex flex-wrap gap-1">
                  {entry.replaced && <ReportBadge value="REPLACED" label="Replaced" />}
                  {entry.correctsId && <ReportBadge value="CORRECTION" label="Correction" />}
                  {entry.amendment && <ReportBadge value="AMENDMENT" label="Amendment" />}
                </div>
              </div>
              <p className={`mt-1 break-words ${entry.replaced ? 'line-through' : ''}`}>
                {entryText(category, entry.data)}
              </p>
              {entry.note && <p className="mt-1 break-words whitespace-pre-line">{entry.note}</p>}
              {entry.followUp && <p className="mt-1">Follow-up: {entry.followUp}</p>}
              {entry.reviewReason && (
                <p className="mt-1 flex gap-1.5 font-medium text-danger">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Review asked: {entry.reviewReason}
                </p>
              )}
              {adds && !entry.replaced && entry.byId === user.id && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  aria-label={`Correct the entry of ${entry.time}`}
                  onClick={() => setCorrecting(entry)}
                >
                  <History aria-hidden />
                  Correct
                </Button>
              )}
            </li>
          ))}
          {sources.map((item) => (
            <li key={`${item.kind}:${item.id}`} className="rounded-xl border p-3 text-sm">
              <p className="text-xs text-muted-foreground">
                {item.time && <span className="font-semibold tabular-nums">{item.time} · </span>}
                {humanise(item.kind)} record{item.by ? ` · ${item.by}` : ''}
              </p>
              <p className="mt-1 font-medium break-words">{item.title}</p>
              {item.detail && <p className="break-words whitespace-pre-line">{item.detail}</p>}
            </li>
          ))}
        </ul>
      )}

      {adds && (
        <EntryForm
          key={`${category}:${correcting?.id ?? 'new'}`}
          report={report}
          category={category}
          correcting={correcting}
          onDone={() => setCorrecting(null)}
        />
      )}
    </section>
  );
}
