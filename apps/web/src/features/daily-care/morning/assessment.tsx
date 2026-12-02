'use client';

import type { MorningResidentRow, MorningView } from '@carenest/types';
import { Alert, Button, Card, cn, EmptyState, SelectMenuField, TextField } from '@carenest/ui';
import { MORNING_SECTIONS, type MorningSectionKey } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Plus, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Loaded } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { Appear } from './activity-card';
import { ResidentHeader, SummaryPanel } from './overview';
import { type Addition, QuickAdd } from './quick-add';
import { ScheduleDialog } from './schedule-dialog';
import { SectionBody } from './sections';
import { type SaveState, useMorningForms } from './use-forms';

const STATES: Record<SaveState, string> = {
  clean: 'No unsaved changes',
  unsaved: 'Unsaved changes',
  saving: 'Saving changes',
  kept: 'Draft kept for you. Not yet in the report.',
  saved: 'All changes saved to the report',
  failed: 'Save failed',
  locked: 'Report locked',
};

/** Where a section stands, in a few words. */
function tally(view: MorningView, section: MorningSectionKey) {
  const items = view.items.filter((item) => item.section === section);
  const required = items.filter(
    (item) => item.required && !['NOT_APPLICABLE', 'NOT_SCHEDULED'].includes(item.state),
  );
  const done = required.filter((item) => item.state === 'COMPLETED').length;
  if (items.some((item) => item.state === 'REQUIRES_REVIEW')) return 'Needs review';
  if (items.some((item) => item.state === 'OVERDUE')) return `${done}/${required.length} · overdue`;
  if (required.length === 0) return 'Nothing required';
  return done === required.length ? 'Complete' : `${done}/${required.length}`;
}

function Workspace({ view, onEnd }: { view: MorningView; onEnd: () => void }) {
  const forms = useMorningForms(view);
  const [open, setOpen] = useState<MorningSectionKey | ''>('WAKE');
  const [adding, setAdding] = useState<Addition | null>(null);
  const [configuring, setConfiguring] = useState(false);
  const index = MORNING_SECTIONS.findIndex(([key]) => key === open);
  const waiting = Object.keys(forms.forms).length;
  const go = (section: string) => {
    setOpen(section as MorningSectionKey);
    requestAnimationFrame(() =>
      document.getElementById(`morning-${section}`)?.scrollIntoView({ block: 'nearest' }),
    );
  };
  const locked = view.report?.locked || forms.state === 'locked';

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <ResidentHeader view={view} onEnd={onEnd} />
      {locked && <Alert tone="info">This report is locked. It is shown as read only.</Alert>}
      {!locked && !view.may.write && (
        <Alert tone="info">
          {view.report
            ? 'Your role reads this report and does not write in it.'
            : 'No report yet. A caregiver or a manager starts it.'}
        </Alert>
      )}
      {(view.may.schedule || view.may.scheduleFacility) && (
        <div>
          <Button variant="secondary" onClick={() => setConfiguring(true)}>
            <CalendarClock aria-hidden />
            Care schedule
          </Button>
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_17rem]">
        <nav aria-label="Morning sections" className="hidden lg:block lg:self-start">
          <Card className="grid gap-1 p-2">
            {MORNING_SECTIONS.map(([key, title]) => (
              <button
                key={key}
                type="button"
                aria-current={open === key ? 'step' : undefined}
                onClick={() => setOpen(key)}
                className={cn(
                  'grid min-h-11 content-center rounded-lg px-3 py-1.5 text-left text-sm transition-colors motion-reduce:transition-none',
                  open === key ? 'bg-primary/10 text-primary' : 'hover:bg-primary/5',
                )}
              >
                <span className="font-medium">{title}</span>
                <span className="text-xs text-muted-foreground">{tally(view, key)}</span>
              </button>
            ))}
          </Card>
        </nav>

        <div className="grid min-w-0 content-start gap-3">
          {/* On a narrow screen the summary comes before the sections. */}
          <div className="xl:hidden">
            <SummaryPanel view={view} jump={go} />
          </div>
          {MORNING_SECTIONS.map(([key, title], number) => {
            const expanded = open === key;
            return (
              <section
                key={key}
                id={`morning-${key}`}
                aria-label={title}
                className={cn('grid min-w-0 scroll-mt-20 gap-3', !expanded && 'lg:hidden')}
              >
                <h2 className="hidden text-lg font-semibold lg:block">
                  {number + 1}. {title}
                </h2>
                <h2 className="lg:hidden">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? '' : key)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border bg-surface px-4 py-2 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {number + 1}. {title}
                      </span>
                      <span className="text-xs text-muted-foreground">{tally(view, key)}</span>
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        'size-5 shrink-0 transition-transform motion-reduce:transition-none',
                        expanded && 'rotate-180',
                      )}
                    />
                  </button>
                </h2>
                {expanded && (
                  <Appear className="min-w-0">
                    <fieldset disabled={locked} className="min-w-0">
                      <SectionBody
                        section={key}
                        view={view}
                        items={view.items.filter((item) => item.section === key)}
                        forms={forms}
                        add={setAdding}
                      />
                    </fieldset>
                  </Appear>
                )}
              </section>
            );
          })}
        </div>

        <div className="hidden xl:block">
          <SummaryPanel view={view} jump={go} />
        </div>
      </div>

      {/* Above the phone's bottom navigation. */}
      <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 grid gap-2 rounded-xl border bg-surface p-3 shadow-lg lg:bottom-4">
        {forms.problem && <Alert tone="danger">{forms.problem}</Alert>}
        <p
          role="status"
          className={cn(
            'text-sm',
            forms.state === 'failed' || forms.state === 'locked'
              ? 'font-medium text-danger'
              : 'text-muted-foreground',
          )}
        >
          {STATES[forms.state]}
          {forms.savedAt &&
            (forms.state === 'saved' || forms.state === 'kept') &&
            ` · ${formatDateTime(forms.savedAt)}`}
          {waiting > 0 && ` · ${waiting} not yet in the report`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={index <= 0}
            aria-label="Previous section"
            onClick={() => go(MORNING_SECTIONS[index - 1]![0])}
          >
            <ChevronLeft aria-hidden />
            <span className="hidden sm:inline">Previous section</span>
          </Button>
          <Button
            variant="secondary"
            disabled={index === MORNING_SECTIONS.length - 1}
            aria-label="Next section"
            onClick={() => go(MORNING_SECTIONS[index + 1]![0])}
          >
            <span className="hidden sm:inline">Next section</span>
            <ChevronRight aria-hidden />
          </Button>
          {view.may.write && (
            <>
              <Button
                variant="secondary"
                className="ml-auto"
                aria-label="Add observation"
                onClick={() => setAdding({ category: null })}
              >
                <Plus aria-hidden />
                <span className="hidden sm:inline">Add observation</span>
              </Button>
              <Button
                className="flex-1 sm:flex-none"
                loading={forms.state === 'saving'}
                disabled={!!locked || waiting === 0}
                onClick={() => void forms.saveAll()}
              >
                <Save aria-hidden />
                Save Draft
              </Button>
            </>
          )}
        </div>
      </div>

      {adding && (
        <QuickAdd
          view={view}
          addition={adding}
          ensureReport={forms.ensureReport}
          onClose={() => setAdding(null)}
        />
      )}
      {configuring && <ScheduleDialog view={view} onClose={() => setConfiguring(false)} />}
    </div>
  );
}

export function Resident({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['daily-reports', 'morning', id],
    refetchInterval: 60_000,
    // The draft is read when the resident is opened, not from an earlier visit.
    gcTime: 0,
    queryFn: ({ signal }) => getData<MorningView>(`/daily-reports/morning/residents/${id}`, signal),
  });
  return (
    <Loaded query={query}>
      {(view) => <Workspace view={view} onEnd={() => void query.refetch()} />}
    </Loaded>
  );
}

/** The Morning Session of today: choose a resident, then work through it. */
export function MorningAssessment({ initial }: { initial: string | null }) {
  const [chosen, setChosen] = useState(initial);
  const [search, setSearch] = useState('');
  const residents = useQuery({
    queryKey: ['daily-reports', 'morning-residents'],
    queryFn: ({ signal }) =>
      getData<MorningResidentRow[]>('/daily-reports/morning/residents', signal),
  });
  const first = residents.data?.[0]?.id;
  // The resident shown first stays shown, even if the list changes while they are filled in.
  if (!chosen && first) setChosen(first);
  // The address brings the same resident back after a reload.
  useEffect(() => {
    if (chosen)
      window.history.replaceState(null, '', `?${new URLSearchParams({ resident: chosen })}`);
  }, [chosen]);
  return (
    <Loaded query={residents}>
      {(rows) => {
        if (rows.length === 0) {
          return (
            <Card className="p-4">
              <EmptyState
                title="No residents to show"
                description="Current residents of your place of work appear here."
              />
            </Card>
          );
        }
        const current = rows.find((row) => row.id === chosen) ?? rows[0]!;
        const words = search.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = rows.filter((row) =>
          words.every((word) =>
            `${row.name} ${row.reference} ${row.room ?? ''}`.toLowerCase().includes(word),
          ),
        );
        const options = matches.includes(current) ? matches : [current, ...matches];
        return (
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <Card className="grid items-start gap-3 p-4 sm:grid-cols-2">
              <SelectMenuField
                label="Resident"
                value={current.id}
                onChange={(event) => setChosen(event.target.value)}
              >
                {options.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </SelectMenuField>
              <TextField
                label="Find a resident"
                type="search"
                placeholder="Name, reference, room or bed"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Card>
            {/* Keyed, so that nothing typed for one resident reaches another. */}
            <Resident key={current.id} id={current.id} />
          </div>
        );
      }}
    </Loaded>
  );
}
