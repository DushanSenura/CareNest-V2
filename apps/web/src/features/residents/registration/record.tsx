'use client';

import type { RegistrationDetail } from '@carenest/types';
import { Button } from '@carenest/ui';
import {
  describeRegistrationValue,
  REGISTRATION_STEPS,
  type RegistrationEntry,
  type RegistrationStep,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';

export async function downloadRegistration(registration: { id: string; reference: string }) {
  // Renews an expired session first: a plain link cannot do that.
  await getData('/auth/me');
  Object.assign(document.createElement('a'), {
    href: `/api/v1/admissions/registrations/${registration.id}/pdf`,
    download: `${registration.reference}-registration.pdf`,
  }).click();
}

/** What has been recorded in one step. Empty fields are left out. */
export function StepFacts({
  step,
  registration,
}: {
  step: RegistrationStep;
  registration: RegistrationDetail;
}) {
  const values = registration.data[step.key] ?? {};
  const blocks: { title: string; items: [string, string][] }[] = [];
  for (const { title, fields, list } of step.sections) {
    const items = (fields ?? []).map((field): [string, string] => [
      field.label,
      describeRegistrationValue(
        field,
        values[field.name] as string | boolean | undefined,
        registration.names,
      ),
    ]);
    if (items.some(([, text]) => text)) {
      blocks.push({ title, items: items.filter(([, text]) => text) });
    }
    if (!list) continue;
    ((values[list.name] as RegistrationEntry[] | undefined) ?? []).forEach((entry, index) => {
      blocks.push({
        title: `${list.label} ${index + 1}`,
        items: list.fields
          .map((field): [string, string] => [
            field.label,
            describeRegistrationValue(field, entry[field.name], registration.names),
          ])
          .filter(([, text]) => text),
      });
    });
  }
  if (!blocks.length) return <p className="text-sm text-muted-foreground">Nothing recorded.</p>;
  return (
    <div className="grid gap-4">
      {blocks.map((block) => (
        <div key={block.title} className="grid gap-2">
          <h3 className="text-sm font-semibold">{block.title}</h3>
          <Facts items={block.items} />
        </div>
      ))}
    </div>
  );
}

/** The intake gathered at registration, on the resident's record. */
export function RegistrationRecord({ residentId }: { residentId: string }) {
  const { can } = useUser();
  const query = useQuery({
    queryKey: ['registration', 'resident', residentId],
    queryFn: ({ signal }) =>
      getData<RegistrationDetail | null>(
        `/admissions/registrations/by-resident/${residentId}`,
        signal,
      ),
  });
  return (
    <Loaded query={query}>
      {(registration) =>
        !registration ? (
          <p className="text-sm text-muted-foreground">
            This resident was not registered through the registration form.
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {registration.reference} · Intake as supplied at registration. Medical, medication
                and allergy details here are not clinically verified.
              </p>
              {can('residents.register') && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void downloadRegistration(registration).catch((error) =>
                      toast.error(errorMessage(error)),
                    )
                  }
                >
                  <Download aria-hidden />
                  Registration PDF
                </Button>
              )}
            </div>
            {REGISTRATION_STEPS.filter((step) => registration.visible.includes(step.key)).map(
              (step) => (
                <Panel key={step.key} title={step.title}>
                  <StepFacts step={step} registration={registration} />
                </Panel>
              ),
            )}
          </div>
        )
      }
    </Loaded>
  );
}
