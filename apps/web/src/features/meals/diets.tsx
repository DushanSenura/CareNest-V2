'use client';

import type { DietRequirement } from '@carenest/types';
import { Badge } from '@carenest/ui';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { FilterSelect, formatDay } from '@/features/residents/shared';
import { humanise } from '@/lib/format';
import { DietTemplates } from './templates';

/** What each resident may eat: only what is needed to prepare and serve meals safely. */
export function DietRequirements() {
  const { can, href } = useUser();
  const [attention, setAttention] = useState('');
  const opens = can('nutrition.read');
  return (
    <div className="grid gap-4">
      <ResourceList<DietRequirement>
        title="Diet requirements"
        path="nutrition/requirements"
        searchLabel="Search by name"
        filters={{ attention }}
        filterControls={
          <FilterSelect
            label="Attention"
            value={attention}
            onChange={setAttention}
            all="Everyone"
            options={[
              { value: 'no-plan', label: 'No diet plan' },
              { value: 'review', label: 'Review due' },
            ]}
          />
        }
        renderItem={({ resident, room, facility, plan, allergies, profileNote }) => (
          <div className="grid w-full gap-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {opens ? (
                <Link
                  href={`${href('diets')}/${resident.id}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                >
                  {resident.name}
                </Link>
              ) : (
                <p className="font-medium">{resident.name}</p>
              )}
              <span className="flex flex-wrap gap-2">
                {!plan && <Badge tone="warning">No diet plan</Badge>}
                {plan?.reviewDue && <Badge tone="warning">Review due</Badge>}
              </span>
            </div>
            <p className="text-muted-foreground">
              {room ? `Room ${room} · ` : ''}
              {facility.name}
            </p>
            {allergies.state === 'RECORDED' ? (
              <p className="font-medium text-danger">
                Food allergies:{' '}
                {allergies.items
                  .map((a) => `${a.substance} (${humanise(a.severity).toLowerCase()})`)
                  .join(', ')}
              </p>
            ) : (
              <p className="text-muted-foreground">
                Food allergies:{' '}
                {allergies.state === 'NONE_KNOWN' ? 'none recorded' : 'not recorded'}
              </p>
            )}
            {plan && (
              <>
                <p>
                  {humanise(plan.texture)} food · {humanise(plan.fluids)} fluids
                  {plan.dietTypes.length > 0 && ` · ${plan.dietTypes.map(humanise).join(', ')}`}
                </p>
                {plan.avoid.length > 0 && <p>Avoid: {plan.avoid.join(', ')}</p>}
                {plan.intolerances.length > 0 && (
                  <p>Intolerances: {plan.intolerances.join(', ')}</p>
                )}
                {plan.culturalRequirements && (
                  <p>Religious and cultural: {plan.culturalRequirements}</p>
                )}
                {plan.feedingAssistance && (
                  <p>Feeding assistance: {humanise(plan.feedingAssistance)}</p>
                )}
                {plan.instructions && <p>Instructions: {plan.instructions}</p>}
                {plan.preferences && <p>Preferences: {plan.preferences}</p>}
                <p className="text-muted-foreground">Review on {formatDay(plan.reviewOn)}</p>
              </>
            )}
            {profileNote && <p className="text-muted-foreground">Profile note: {profileNote}</p>}
          </div>
        )}
      />
      {can('nutrition.manage') && <DietTemplates />}
    </div>
  );
}
