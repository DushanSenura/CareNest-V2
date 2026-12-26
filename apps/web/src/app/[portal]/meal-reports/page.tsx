'use client';

import type { MealReport } from '@carenest/types';
import { Figures } from '@/components/dashboard/figures';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';

export default function Page() {
  return (
    <RequireAccess anyOf={['nutrition.read', 'kitchen.manage']}>
      <DateRangeReport<MealReport>
        title="Meal reports"
        description="Counts for the period. No resident is named."
        endpoint="/meals/report"
        queryKey="meals"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Meals">
              <Figures
                items={[
                  ['Delivered', data.meals.delivered],
                  ['Missed', data.meals.missed],
                  ['Refused', data.meals.refused],
                  ['Average eaten %', data.meals.averageIntake ?? 0],
                ]}
              />
              {data.meals.averageIntake === null && (
                <p className="mt-2 text-sm text-muted-foreground">No intake was recorded.</p>
              )}
            </Panel>
            {(data.wasteKilograms !== null || data.safety) && (
              <Panel title="Kitchen">
                <Figures
                  items={[
                    ...(data.wasteKilograms !== null
                      ? ([['Food waste (kg)', data.wasteKilograms]] as [string, number][])
                      : []),
                    ...(data.safety
                      ? ([
                          ['Safety checks', data.safety.checks],
                          ['Checks failed', data.safety.failed],
                        ] as [string, number][])
                      : []),
                  ]}
                />
              </Panel>
            )}
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
