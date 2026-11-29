'use client';

import type { PushState } from '@carenest/types';
import { Alert, Button } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRecords } from '@/components/forms/record-list';
import { useSave } from '@/features/organizations/shared';
import { Loaded } from '@/features/platform/section';
import { errorMessage } from '@/lib/api';

const supported = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/** The worker, or null where this build has none (development) or the browser cannot. */
async function registration() {
  if (!supported()) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

const keyBytes = (value: string) =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const encoded = (buffer: ArrayBuffer | null) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer ?? new ArrayBuffer(0))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

/** Turns push on or off for the browser in use. */
export function PushDevice() {
  const state = useRecords<PushState>('notifications/push');
  const save = useSave();
  const here = useQuery({
    queryKey: ['push', 'this-browser'],
    queryFn: async () => !!(await (await registration())?.pushManager.getSubscription()),
  });

  const turnOn = useMutation({
    mutationFn: async (publicKey: string) => {
      const worker = await registration();
      if (!worker) throw new Error('This browser cannot receive push notifications here.');
      if ((await Notification.requestPermission()) !== 'granted') {
        throw new Error('The browser did not allow notifications. Change this in its settings.');
      }
      const subscription = await worker.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      });
      await save(
        'POST',
        '/notifications/push',
        {
          endpoint: subscription.endpoint,
          p256dh: encoded(subscription.getKey('p256dh')),
          auth: encoded(subscription.getKey('auth')),
        },
        'Push notifications are on for this browser.',
      );
      await here.refetch();
    },
  });
  const turnOff = useMutation({
    mutationFn: async () => {
      const subscription = await (await registration())?.pushManager.getSubscription();
      if (!subscription) return;
      await save(
        'POST',
        '/notifications/push/removal',
        { endpoint: subscription.endpoint },
        'Push notifications are off for this browser.',
      );
      await subscription.unsubscribe();
      await here.refetch();
    },
  });
  const failure = turnOn.error ?? turnOff.error;

  return (
    <Loaded query={state}>
      {(data) => (
        <div className="grid gap-2 text-sm">
          {failure && <Alert tone="danger">{errorMessage(failure)}</Alert>}
          {!data.available ? (
            <p className="text-muted-foreground">
              Push notifications are not set up on this installation.
            </p>
          ) : (
            <>
              <p className="text-muted-foreground">
                Push messages say only that something is waiting. They stop when you sign out or
                your sign-in expires. Receiving on {data.devices}{' '}
                {data.devices === 1 ? 'browser' : 'browsers'}.
              </p>
              <div>
                {here.data ? (
                  <Button
                    variant="secondary"
                    loading={turnOff.isPending}
                    onClick={() => turnOff.mutate()}
                  >
                    Turn off push on this browser
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    loading={turnOn.isPending}
                    onClick={() => turnOn.mutate(data.publicKey!)}
                  >
                    Turn on push on this browser
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Loaded>
  );
}
