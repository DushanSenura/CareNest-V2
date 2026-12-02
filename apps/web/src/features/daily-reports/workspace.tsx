'use client';

import type { DailyReportDetail } from '@carenest/types';
import { Alert, Button, Card, cn } from '@carenest/ui';
import {
  categoryInfo,
  correctionRequestSchema,
  DAILY_CATEGORIES,
  DAILY_SHIFTS,
  type DailyCategoryKey,
  dailyReviewSchema,
} from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { Download, FilePenLine, Lock, TriangleAlert } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel, PanelLink } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { errorMessage } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';
import { AmendmentPanel } from './amendment';
import { CategoryPanel } from './category-panel';
import { RoundsPanel } from './rounds-panel';
import {
  categoryLines,
  categoryTitle,
  Countdown,
  entryText,
  ProgressBar,
  ReportBadge,
  SHIFT_LABELS,
  useReport,
} from './shared';

const SUMMARY = 'SUMMARY';
const ROUNDS = 'ROUNDS';

/** Every section in turn, in the words that were recorded. Nothing is interpreted or added. */
function Summary({ report, shift }: { report: DailyReportDetail; shift: string }) {
  return (
    <section aria-labelledby="summary-title" className="grid min-w-0 content-start gap-3">
      <h2 id="summary-title" className="text-lg font-semibold">
        Summary of the day
      </h2>
      {DAILY_CATEGORIES.filter((key) => report.visible.includes(key)).map((key) => {
        const { entries, sources, checks } = categoryLines(report.content, key, shift);
        const current = entries.filter((entry) => !entry.replaced);
        const open = checks.filter((check) => check.state !== 'COMPLETED');
        return (
          <Panel key={key} title={categoryTitle(key)}>
            {current.length + sources.length + checks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing recorded.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {current.map((entry) => (
                  <li key={entry.id} className="break-words">
                    <span className="font-medium tabular-nums">{entry.time}</span>{' '}
                    {[entryLine(key, entry), entry.by].join(' · ')}
                  </li>
                ))}
                {sources.map((item) => (
                  <li key={`${item.kind}:${item.id}`} className="break-words">
                    {item.time && <span className="font-medium tabular-nums">{item.time} </span>}
                    {[item.title, item.detail].filter(Boolean).join(' · ')}
                  </li>
                ))}
                {checks.length > 0 && (
                  <li className="text-muted-foreground">
                    Checks done: {checks.length - open.length} of {checks.length}
                    {open.length > 0 &&
                      `. Open: ${open
                        .map((c) => `${c.title} ${c.time} (${humanise(c.state).toLowerCase()})`)
                        .join(', ')}`}
                  </li>
                )}
              </ul>
            )}
          </Panel>
        );
      })}
    </section>
  );
}

const entryLine = (category: string, entry: DailyReportDetail['content']['entries'][number]) =>
  [entryText(category, entry.data), entry.note].filter(Boolean).join(' · ');

function Overview({
  report,
  onRevision,
}: {
  report: DailyReportDetail;
  onRevision: (number: number | undefined) => void;
}) {
  const { progress, contributors, careTeam, hydration } = report.content;
  return (
    <div className="grid content-start gap-4">
      <Panel title="Progress">
        <ProgressBar percent={progress.percent} label="Checks completed" />
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          {(
            [
              ['Completed', progress.completed],
              ['Pending', progress.pending],
              ['Overdue', progress.overdue],
              ['Missed', progress.missed],
              ['Declined', progress.declined],
              ['For review', progress.requiresReview],
              ['Not applicable', progress.notApplicable],
              ['Fluid (ml)', hydration.totalMl],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Contributors">
        {contributors.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one has recorded anything yet.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {contributors.map((person) => (
              <li key={person.name} className="flex justify-between gap-2">
                <span className="min-w-0 break-words">
                  {person.name}
                  {person.role && (
                    <span className="text-muted-foreground"> · {humanise(person.role)}</span>
                  )}
                </span>
                <span className="tabular-nums">{person.count}</span>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-3 text-sm font-semibold">Care team</h3>
        <p className="text-sm text-muted-foreground">
          {careTeam.length ? careTeam.join(', ') : 'No one is assigned.'}
        </p>
      </Panel>
      {report.revisions.length > 0 && (
        <Panel title="History">
          <ol className="grid gap-3 text-sm">
            {report.revisions.map((item) => {
              const amendment = report.amendments.find((a) => a.revision === item.number);
              return (
                <li key={item.number} className="border-l-2 pl-3">
                  <button
                    type="button"
                    aria-current={report.revision === item.number}
                    className="min-h-11 text-left font-medium text-primary underline"
                    onClick={() =>
                      onRevision(
                        item.number === report.revisions.at(-1)!.number ? undefined : item.number,
                      )
                    }
                  >
                    Revision {item.number}: {item.number === 1 ? 'finalized' : 'amended'}
                  </button>
                  <p className="text-muted-foreground">
                    {item.by} · {formatDateTime(item.at)}
                  </p>
                  {amendment && (
                    <>
                      <p>
                        {humanise(amendment.role)}: {amendment.reason}
                      </p>
                      {amendment.changes.map((change) => (
                        <details key={change.category}>
                          <summary className="min-h-11 cursor-pointer content-center text-primary">
                            {categoryTitle(change.category)}: before and after
                          </summary>
                          <div className="grid gap-2 pb-2">
                            {(['before', 'after'] as const).map((side) => (
                              <div key={side}>
                                <p className="font-medium">{humanise(side)}</p>
                                {change[side].length ? (
                                  change[side].map((line, index) => (
                                    <p key={index} className="break-words">
                                      {line}
                                    </p>
                                  ))
                                ) : (
                                  <p className="text-muted-foreground">Nothing recorded</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      ))}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </Panel>
      )}
      {report.requests.length > 0 && (
        <Panel title="Correction requests">
          <ul className="grid gap-2 text-sm">
            {report.requests.map((request) => (
              <li key={request.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{categoryTitle(request.category)}</span>
                  <ReportBadge value={request.status} />
                </div>
                <p className="break-words">{request.correction}</p>
                <p className="text-muted-foreground">
                  {request.by}: {request.reason}
                </p>
                {request.resolution && <p>Answer: {request.resolution}</p>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function Workspace({
  report,
  onRevision,
  earlier,
  refetch,
}: {
  report: DailyReportDetail;
  onRevision: (number: number | undefined) => void;
  /** An earlier revision is being read. */
  earlier: boolean;
  refetch: () => void;
}) {
  const { user, href } = useUser();
  const save = useSave();
  const [shift, setShift] = useState('ALL');
  const [section, setSection] = useState<string>(report.may.add[0] ?? SUMMARY);
  const [dialog, setDialog] = useState<'review' | 'request' | null>(null);
  const [amending, setAmending] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { content, may } = report;
  const editable = !earlier && !report.locked;
  const sections = DAILY_CATEGORIES.filter((key) => report.visible.includes(key));
  const rounds = content.rounds ?? [];
  const current = (
    sections.includes(section as DailyCategoryKey) || (section === ROUNDS && rounds.length > 0)
      ? section
      : SUMMARY
  ) as DailyCategoryKey;

  const note = (key: string) => {
    if (key === ROUNDS) {
      const count = (shift === 'ALL' ? rounds : rounds.filter((item) => item.round === shift))
        .length;
      return { text: String(count), alert: false };
    }
    const { entries, sources, checks } = categoryLines(content, key, shift);
    const open = checks.filter((c) => ['OVERDUE', 'MISSED', 'REQUIRES_REVIEW'].includes(c.state));
    const count = entries.filter((e) => !e.replaced).length + sources.length;
    return {
      text: open.length ? `${open.length} open` : count ? String(count) : 'None',
      alert: open.length > 0,
    };
  };

  return (
    <div className="@container grid min-w-0 gap-4">
      {user.assignment.role === 'CAREGIVER' ? (
        <PanelLink href={`${href('daily-care')}?resident=${report.residentId}`}>
          Back to Daily care
        </PanelLink>
      ) : (
        <PanelLink href={href('daily-reports')}>All daily reports</PanelLink>
      )}
      <Card className="grid gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <PageTitle
            title={content.resident.name}
            description={[
              content.resident.reference,
              `${content.resident.age} years`,
              content.resident.room ? `Room ${content.resident.room}` : 'No room recorded',
              [report.facility, report.branch].filter(Boolean).join(', '),
            ].join(' · ')}
          />
          <div className="flex flex-wrap items-center gap-2">
            <ReportBadge value={report.status} />
            <ReportBadge value={report.review.status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-medium">
              {formatDay(report.date)} · {report.reference}
            </p>
            <p className="text-muted-foreground">Last saved {formatDateTime(report.lastSavedAt)}</p>
            {report.review.by && (
              <p className="text-muted-foreground">
                Reviewed by {report.review.by}
                {report.review.note ? `: ${report.review.note}` : ''}. A review is not a clinical
                sign-off.
              </p>
            )}
          </div>
          {report.locked ? (
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Lock aria-hidden className="size-4" />
              Locked. Changes need an amendment.
            </p>
          ) : (
            <Countdown until={report.editableUntil} onEnd={refetch} />
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {may.review && !earlier && (
            <Button variant="secondary" onClick={() => setDialog('review')}>
              Review
            </Button>
          )}
          {may.export && (
            <Button
              variant="secondary"
              onClick={() =>
                downloadFile(
                  `daily-reports/${report.id}/export${earlier ? `?revision=${report.revision}` : ''}`,
                  `${report.reference}.pdf`,
                ).catch((error) => toast.error(errorMessage(error)))
              }
            >
              <Download aria-hidden />
              Export PDF
            </Button>
          )}
          {may.requestCorrection && !earlier && (
            <Button variant="secondary" onClick={() => setDialog('request')}>
              Ask for a correction
            </Button>
          )}
          {may.amend && !earlier && !amending && (
            <Button onClick={() => setAmending(true)}>
              <FilePenLine aria-hidden />
              Amend report
            </Button>
          )}
        </div>
      </Card>
      {earlier && (
        <Alert>
          You are reading revision {report.revision}.{' '}
          <button type="button" className="underline" onClick={() => onRevision(undefined)}>
            Return to the current revision
          </button>
        </Alert>
      )}
      {content.alerts.length > 0 && (
        <section
          aria-label="Needs attention"
          className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
        >
          <h2 className="flex items-center gap-1.5 font-semibold">
            <TriangleAlert aria-hidden className="size-4" />
            Needs attention
          </h2>
          <ul className="mt-1 grid gap-0.5">
            {content.alerts.map((alert, index) => (
              <li key={index} className="break-words">
                {categoryTitle(alert.category)}: {alert.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      {amending && <AmendmentPanel report={report} onClose={() => setAmending(false)} />}

      <div role="group" aria-label="Part of the day" className="flex flex-wrap gap-1 print:hidden">
        {['ALL', ...DAILY_SHIFTS].map((key) => (
          <Button
            key={key}
            variant={shift === key ? 'primary' : 'secondary'}
            size="sm"
            aria-pressed={shift === key}
            onClick={() => setShift(key)}
          >
            {SHIFT_LABELS[key]}
          </Button>
        ))}
      </div>

      <div className="grid min-w-0 items-start gap-4 @3xl:grid-cols-[15rem_minmax(0,1fr)] @5xl:grid-cols-[15rem_minmax(0,1fr)_19rem]">
        <nav aria-label="Report sections" className="min-w-0 print:hidden">
          <ul className="grid grid-cols-2 gap-1 @xl:grid-cols-3 @3xl:grid-cols-1">
            {[SUMMARY, ...(rounds.length > 0 ? [ROUNDS] : []), ...sections].map((key) => {
              const state = key === SUMMARY ? null : note(key);
              const selected = current === key;
              return (
                <li key={key} className="min-w-0">
                  <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => {
                      setSection(key);
                      // On a narrow screen the section opens below the list.
                      if (window.matchMedia('(max-width: 48rem)').matches) {
                        panel.current?.scrollIntoView({ block: 'start' });
                      }
                    }}
                    className={cn(
                      'flex h-full min-h-11 w-full flex-wrap items-center justify-between gap-x-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors motion-reduce:transition-none',
                      selected
                        ? 'border-primary bg-surface font-medium ring-2 ring-primary'
                        : 'bg-surface hover:bg-primary/5',
                    )}
                  >
                    <span className="min-w-0">
                      {key === SUMMARY
                        ? 'Summary'
                        : key === ROUNDS
                          ? 'Care rounds'
                          : categoryTitle(key)}
                    </span>
                    {state && (
                      <span
                        className={cn(
                          'text-xs tabular-nums',
                          state.alert ? 'font-semibold text-danger' : 'text-muted-foreground',
                        )}
                      >
                        {state.text}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div ref={panel} className="grid min-w-0 scroll-mt-20">
          {(current as string) === SUMMARY ? (
            <Summary report={report} shift={shift} />
          ) : (current as string) === ROUNDS ? (
            <RoundsPanel records={rounds} shift={shift} />
          ) : (
            <CategoryPanel
              key={current}
              report={report}
              category={current}
              shift={shift}
              editable={editable}
            />
          )}
        </div>
        <div className="min-w-0 @3xl:col-span-2 @5xl:col-span-1">
          <Overview report={report} onRevision={onRevision} />
        </div>
      </div>

      {dialog === 'review' && (
        <EntityDialog
          systemControls
          title="Review this report"
          description="A note for colleagues. It changes no record and is not a clinical sign-off."
          submitLabel="Save review"
          schema={dailyReviewSchema}
          fields={[
            {
              name: 'status',
              label: 'Result',
              type: 'select',
              options: [
                { value: 'REVIEWED', label: 'Reviewed' },
                { value: 'REVIEW_REQUIRED', label: 'Needs further review' },
              ],
            },
            { name: 'note', label: 'Note', type: 'textarea' },
          ]}
          defaults={{ status: 'REVIEWED', note: '', version: report.version }}
          onSubmit={(body) =>
            save('POST', `/daily-reports/${report.id}/review`, body, 'Review saved.')
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'request' && (
        <CorrectionRequestDialog report={report} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function CorrectionRequestDialog({
  report,
  onClose,
}: {
  report: DailyReportDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const { can } = useUser();
  // Only the sections the role records.
  const options = report.visible
    .filter((key) =>
      categoryInfo(key as DailyCategoryKey).contributors.some((kind) =>
        can(`daily_reports.add_${kind}_entry`),
      ),
    )
    .map((key) => ({ value: key, label: categoryTitle(key) }));
  return (
    <EntityDialog
      systemControls
      title="Ask for a correction"
      description="A manager decides. The report is not changed until then."
      submitLabel="Send request"
      schema={formSchema(
        { category: z.string().nullable(), reason: z.string(), correction: z.string() },
        correctionRequestSchema,
      )}
      fields={[
        {
          name: 'category',
          label: 'Section',
          type: 'select',
          placeholder: 'Choose a section',
          options,
        },
        { name: 'correction', label: 'What it should say', type: 'textarea' },
        { name: 'reason', label: 'Why it is wrong', type: 'textarea' },
      ]}
      defaults={{ category: null, correction: '', reason: '' }}
      onSubmit={(body) =>
        save('POST', `/daily-reports/${report.id}/correction-requests`, body, 'Request sent.')
      }
      onClose={onClose}
    />
  );
}

export function DailyReportWorkspace({ id }: { id: string }) {
  const [revision, setRevision] = useState<number>();
  const report = useReport(id, revision);
  const queryClient = useQueryClient();
  const refetch = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ['daily-reports', id] }),
    [id, queryClient],
  );
  return (
    <Loaded query={report}>
      {(data) => (
        <Workspace
          key={data.id}
          report={data}
          earlier={revision !== undefined}
          onRevision={setRevision}
          refetch={refetch}
        />
      )}
    </Loaded>
  );
}
