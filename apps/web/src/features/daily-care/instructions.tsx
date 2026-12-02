'use client';

import type { InstructionsView } from '@carenest/types';
import { Alert, Badge, Button, Card, EmptyState, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { AllergyNotice } from '@/features/clinical/shared';
import { Loaded } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { ResidentChooser } from './resident-chooser';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const days = (list: number[]) =>
  list.length === 0 || list.length === 7
    ? 'Every day'
    : [...list]
        .sort()
        .map((day) => WEEKDAYS[day - 1])
        .join(', ');

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="grid gap-3 p-4 print:break-inside-avoid">
      <h3 className="font-medium">{title}</h3>
      {children}
    </Card>
  );
}

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <p className="text-sm break-words">
      <span className="font-medium">{label}:</span> {value}
    </p>
  );
}

function Instructions({ id }: { id: string }) {
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search).trim().toLowerCase();
  const view = useQuery({
    queryKey: ['daily-reports', 'instructions', id],
    queryFn: ({ signal }) =>
      getData<InstructionsView>(`/daily-reports/instructions/residents/${id}`, signal),
  });
  const has = (...parts: (string | null | undefined | string[])[]) =>
    !term || parts.flat().join(' ').toLowerCase().includes(term);

  return (
    <Loaded query={view}>
      {(data) => {
        const { essentials: know, support, diet, carePlan } = data;
        const groups = (support?.groups ?? [])
          .map((group) => ({
            ...group,
            sections: group.sections.filter((section) =>
              has(section.title, section.level, section.choices, section.detail, section.service),
            ),
          }))
          .filter((group) => group.sections.length > 0);
        const activities = (carePlan?.activities ?? []).filter((activity) =>
          has(activity.title, activity.category, activity.instructions),
        );
        const schedules = data.schedules.filter((item) =>
          has(item.title, item.reason, item.rounds),
        );
        const nothing =
          !know.allergies &&
          !know.careRequirements &&
          !know.mobilityNeeds &&
          !know.dietaryRequirements &&
          !support &&
          !diet &&
          !carePlan;
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold break-words">{data.resident.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {[
                    data.resident.reference,
                    `${data.resident.age} years`,
                    data.resident.room && `Room ${data.resident.room}`,
                    `Instructions in effect on ${formatDay(data.date)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Button variant="secondary" className="print:hidden" onClick={() => window.print()}>
                <Printer aria-hidden />
                Print
              </Button>
            </Card>
            {data.gaps.map((gap) => (
              <Alert key={gap} tone="info">
                {gap} Individual needs may be missing from what follows.
              </Alert>
            ))}
            <div className="print:hidden">
              <TextField
                label="Search the instructions"
                type="search"
                placeholder="For example dentures, walking frame or thickened"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {nothing ? (
              <Card className="p-4">
                <EmptyState
                  title="No instructions to show"
                  description="No plan has been written for this resident, or your role may not read them."
                />
              </Card>
            ) : (
              <>
                {(know.allergies ||
                  know.careRequirements ||
                  know.mobilityNeeds ||
                  know.dietaryRequirements) &&
                  has(
                    know.careRequirements,
                    know.mobilityNeeds,
                    know.dietaryRequirements,
                    'allergies know before',
                  ) && (
                    <Section title="Know before you help">
                      {know.allergies && <AllergyNotice warning={know.allergies} />}
                      <Fact label="Care needs" value={know.careRequirements} />
                      <Fact label="Mobility" value={know.mobilityNeeds} />
                      <Fact label="Diet" value={know.dietaryRequirements} />
                    </Section>
                  )}
                {diet &&
                  has(
                    'diet',
                    diet.texture,
                    diet.fluids,
                    diet.dietTypes,
                    diet.avoid,
                    diet.preferences,
                    diet.instructions,
                  ) && (
                    <Section title="Food and drink">
                      <Fact label="Texture" value={diet.texture} />
                      <Fact label="Fluids" value={diet.fluids} />
                      <Fact label="Diet" value={diet.dietTypes.join(', ')} />
                      <Fact label="Avoid" value={diet.avoid.join(', ')} />
                      <Fact label="Preferences" value={diet.preferences} />
                      <Fact label="Instructions" value={diet.instructions} />
                      <Fact label="Aims" value={diet.goals} />
                      <Fact
                        label="Fluid target"
                        value={diet.fluidTargetMl ? `${diet.fluidTargetMl} ml a day` : null}
                      />
                      <p className="text-xs text-muted-foreground">
                        Reviewed by {formatDay(diet.reviewOn)}.
                      </p>
                    </Section>
                  )}
                {support && groups.length > 0 && (
                  <Section title={`Support plan ${support.number}`}>
                    <p className="text-xs text-muted-foreground">
                      In effect from {formatDay(support.effectiveFrom)}.
                    </p>
                    {groups.map((group) => (
                      <div key={group.group} className="grid gap-2">
                        <h4 className="text-sm font-medium text-muted-foreground">{group.group}</h4>
                        <ul className="grid gap-2" aria-label={group.group}>
                          {group.sections.map((section) => (
                            <li key={section.key} className="rounded-lg border p-3 text-sm">
                              <p className="flex flex-wrap items-center gap-2 font-medium">
                                {section.title}
                                {section.level && <Badge tone="neutral">{section.level}</Badge>}
                                {section.clinical && <Badge tone="warning">Clinical</Badge>}
                              </p>
                              {section.choices.length > 0 && (
                                <p className="break-words">{section.choices.join(', ')}</p>
                              )}
                              <Fact label="Service" value={section.service} />
                              <Fact label="Note" value={section.detail} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </Section>
                )}
                {carePlan &&
                  (activities.length > 0 ||
                    has(carePlan.instructions, carePlan.preferences, carePlan.title)) && (
                    <Section title={`Care plan: ${carePlan.title}`}>
                      <Fact label="General" value={carePlan.instructions} />
                      <Fact label="Preferences" value={carePlan.preferences} />
                      {activities.length > 0 && (
                        <ul aria-label="Care plan activities" className="grid gap-2">
                          {activities.map((activity) => (
                            <li key={activity.id} className="rounded-lg border p-3 text-sm">
                              <p className="flex flex-wrap items-center gap-2 font-medium">
                                {activity.title}
                                <Badge tone="neutral">{activity.category}</Badge>
                                {activity.priority !== 'Routine' && (
                                  <Badge tone="warning">{activity.priority}</Badge>
                                )}
                              </p>
                              <p className="text-muted-foreground">
                                {activity.times.join(', ') || 'No set time'} ·{' '}
                                {days(activity.weekdays)}
                              </p>
                              {activity.instructions && (
                                <p className="break-words">{activity.instructions}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Revision {carePlan.revision}. Reviewed by {formatDay(carePlan.reviewOn)}.
                      </p>
                    </Section>
                  )}
                {schedules.length > 0 && (
                  <Section title="Care schedule">
                    <ul aria-label="Care schedule" className="grid gap-2 text-sm">
                      {schedules.map((item) => (
                        <li key={item.id} className="break-words">
                          <span className="font-medium">{item.title}</span>
                          {item.time && ` · ${item.time}`} · {days(item.weekdays)}
                          {item.rounds.length > 0 && ` · ${item.rounds.join(', ')}`}
                          {!item.enabled && ' · switched off'}
                          {item.enabled && !item.required && ' · optional'}
                          <span className="text-muted-foreground">
                            {' '}
                            · {item.scope === 'RESIDENT' ? 'This resident' : 'Whole facility'}
                            {item.reason && ` · ${item.reason}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                {term &&
                  groups.length === 0 &&
                  activities.length === 0 &&
                  schedules.length === 0 && (
                    <Card className="p-4">
                      <EmptyState title="Nothing matches that search" />
                    </Card>
                  )}
              </>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

/** How to help one resident: their needs, diet, support plan and care plan, read together. */
export function CareInstructions({ initial }: { initial: string | null }) {
  return <ResidentChooser initial={initial}>{(id) => <Instructions id={id} />}</ResidentChooser>;
}
