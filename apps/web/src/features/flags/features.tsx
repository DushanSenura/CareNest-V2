'use client';

import type {
  FacilitySummary,
  FeatureChange,
  FeatureItem,
  FeaturesView,
  PlatformFeaturesView,
} from '@carenest/types';
import { Alert, CheckboxField, SelectField } from '@carenest/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useOptions } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const REASONS: Record<FeaturesView['features'][number]['reason'], string> = {
  default: 'on by default',
  platform: 'set by the platform',
  plan: 'not in the subscription plan',
  organization: 'set for the organization',
  facility: 'set for this facility',
  dependency: 'something it needs is off',
};

function useChange(path: string, message: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ to, body }: { to: string; body: unknown }) => send('PUT', `${path}/${to}`, body),
    onSuccess: async () => {
      toast.success(message);
      await queryClient.invalidateQueries({ queryKey: ['features'] });
      // What a person may open can change with it.
      await queryClient.invalidateQueries({ queryKey: ['auth'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}

function Description({ item }: { item: FeatureItem }) {
  return (
    <div className="min-w-0">
      <p className="font-medium">{item.label}</p>
      <p className="text-sm text-muted-foreground">
        {item.description}
        {item.needs.length > 0 && ` Needs ${item.needs.join(', ')}.`}
      </p>
    </div>
  );
}

const row = 'grid items-center gap-2 border-b py-3 last:border-b-0 sm:grid-cols-[1fr_15rem]';

function History({ path }: { path: string }) {
  const history = useQuery({
    queryKey: ['features', 'history', path],
    queryFn: ({ signal }) => getData<FeatureChange[]>(`${path}/history`, signal),
  });
  return (
    <Panel title="Change history">
      <Loaded query={history}>
        {(changes) =>
          changes.length ? (
            <ul className="grid gap-1 text-sm" aria-label="Feature changes">
              {changes.map((change) => (
                <li key={change.id}>
                  {formatDateTime(change.occurredAt)} · {change.actor ?? 'Unknown'} ·{' '}
                  {change.feature} · {change.change}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No changes yet.</p>
          )
        }
      </Loaded>
    </Panel>
  );
}

function PlatformFeatures() {
  const view = useQuery({
    queryKey: ['features', 'platform'],
    queryFn: ({ signal }) => getData<PlatformFeaturesView>('/platform/features', signal),
  });
  const change = useChange('/platform/features', 'Saved.');
  return (
    <>
      <Loaded query={view}>
        {(data) => (
          <>
            <Panel title="Across the platform">
              <ul>
                {data.features.map((feature) => (
                  <li key={feature.key} className={row}>
                    <Description item={feature} />
                    <SelectField
                      label={`${feature.label} availability`}
                      value={feature.state}
                      disabled={change.isPending}
                      onChange={(event) =>
                        change.mutate({ to: feature.key, body: { state: event.target.value } })
                      }
                    >
                      <option value="ON">On unless turned off</option>
                      <option value="OPT_IN">Off unless turned on</option>
                      <option value="OFF">Unavailable to everyone</option>
                    </SelectField>
                  </li>
                ))}
              </ul>
            </Panel>
            {data.plans.map((plan) => (
              <Panel key={plan.id} title={`Included in ${plan.name}`}>
                <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {data.features.map((feature) => (
                    <CheckboxField
                      key={feature.key}
                      label={feature.label}
                      checked={!plan.excluded.includes(feature.key)}
                      disabled={change.isPending}
                      onChange={(event) =>
                        change.mutate({
                          to: `plans/${plan.id}`,
                          body: {
                            excluded: event.target.checked
                              ? plan.excluded.filter((key) => key !== feature.key)
                              : [...plan.excluded, feature.key],
                          },
                        })
                      }
                    />
                  ))}
                </div>
              </Panel>
            ))}
          </>
        )}
      </Loaded>
      <History path="/platform/features" />
    </>
  );
}

function OrganizationFeatures() {
  const { user } = useUser();
  const own = user.assignment.facility;
  const [chosen, setChosen] = useState('');
  const facilityId = own?.id ?? chosen;
  const facilities = useOptions<FacilitySummary>('facilities', !own);
  const view = useQuery({
    queryKey: ['features', 'own', facilityId],
    queryFn: ({ signal }) =>
      getData<FeaturesView>(
        facilityId ? `/features?facilityId=${facilityId}` : '/features',
        signal,
      ),
  });
  const change = useChange('/features', 'Saved.');
  return (
    <>
      {own ? (
        <Alert tone="info">These choices apply to {own.name}.</Alert>
      ) : (
        <SelectField
          label="Choices for"
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="">The whole organization</option>
          {(facilities.data ?? []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </SelectField>
      )}
      <Panel title="Features">
        <Loaded query={view}>
          {(data) => (
            <ul>
              {data.features.map((feature) => (
                <li key={feature.key} className={row}>
                  <div>
                    <Description item={feature} />
                    <p className="text-sm">
                      <strong>{feature.enabled ? 'On' : 'Off'}</strong> · {REASONS[feature.reason]}
                    </p>
                  </div>
                  <SelectField
                    label={`${feature.label} choice`}
                    value={feature.choice ?? 'INHERIT'}
                    disabled={change.isPending || feature.reason === 'plan'}
                    onChange={(event) =>
                      change.mutate({
                        to: feature.key,
                        body: {
                          choice: event.target.value,
                          ...(facilityId ? { facilityId } : {}),
                        },
                      })
                    }
                  >
                    <option value="INHERIT">
                      {facilityId ? 'Same as the organization' : 'Platform default'}
                    </option>
                    <option value="ON">On</option>
                    <option value="OFF">Off</option>
                  </SelectField>
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </Panel>
      <History path="/features" />
    </>
  );
}

export function Features() {
  const { can } = useUser();
  return can('platform_settings.manage') ? <PlatformFeatures /> : <OrganizationFeatures />;
}
