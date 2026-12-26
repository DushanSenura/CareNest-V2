'use client';

import { Alert, Button } from '@carenest/ui';
import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { create } from 'zustand';
import { useOnline } from '@/features/auth/use-online';
import { Panel } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';

/** The browser's own offer to install, kept until the person asks for it. */
interface InstallOffer extends Event {
  prompt: () => Promise<void>;
}

const usePwa = create<{ offer: InstallOffer | null; waiting: ServiceWorker | null }>(() => ({
  offer: null,
  waiting: null,
}));

const CHECK_MS = 60 * 60_000;

function useNewVersion(waiting: ServiceWorker | null) {
  return () => {
    // Reload once the new version has taken over, and only because it was asked for.
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
      once: true,
    });
    waiting?.postMessage({ type: 'SKIP_WAITING' });
  };
}

/** Registers the service worker and offers new versions. Mounted once for the whole app. */
export function ServiceWorkerRegistration() {
  const waiting = usePwa((state) => state.waiting);
  const update = useNewVersion(waiting);

  useEffect(() => {
    const offered = (event: Event) => {
      event.preventDefault();
      usePwa.setState({ offer: event as InstallOffer });
    };
    const installed = () => usePwa.setState({ offer: null });
    window.addEventListener('beforeinstallprompt', offered);
    window.addEventListener('appinstalled', installed);

    let timer: ReturnType<typeof setInterval> | undefined;
    // A development server changes constantly; caching it would only mislead.
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').then((registration) => {
        const check = () => {
          // The first installation has nothing to replace.
          if (registration.waiting && navigator.serviceWorker.controller) {
            usePwa.setState({ waiting: registration.waiting });
          }
        };
        check();
        registration.addEventListener('updatefound', () => {
          registration.installing?.addEventListener('statechange', check);
        });
        timer = setInterval(() => void registration.update().catch(() => undefined), CHECK_MS);
      });
    }
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeinstallprompt', offered);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    if (!waiting) return;
    toast.info('A new version of CareNest is ready.', {
      id: 'new-version',
      duration: Infinity,
      description: 'Save your work first: updating reloads the page.',
      action: { label: 'Update', onClick: update },
    });
  }, [waiting, update]);

  return null;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="mb-4">
      <Alert tone="danger">
        You are offline. What you see may be out of date. Unless offline care drafts are on for your
        organization, nothing can be saved until the connection returns.
      </Alert>
    </div>
  );
}

const STANDALONE = '(display-mode: standalone)';

function useInstalled() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(STANDALONE);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () =>
      window.matchMedia(STANDALONE).matches ||
      (navigator as { standalone?: boolean }).standalone === true,
    () => false,
  );
}

const isAppleTouch = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** Installation, version and what is kept on this device. */
export function ApplicationSettings() {
  const { offer, waiting } = usePwa();
  const installed = useInstalled();
  const online = useOnline();
  const update = useNewVersion(waiting);
  // Read after the first render: the server cannot know the device.
  const apple = useSyncExternalStore(
    () => () => undefined,
    isAppleTouch,
    () => false,
  );

  const clear = async () => {
    const names = await caches.keys();
    await Promise.all(
      names.filter((name) => name.startsWith('carenest-')).map((name) => caches.delete(name)),
    );
    toast.success('Stored application files removed.');
  };

  return (
    <Panel title="This application">
      <div className="grid gap-4">
        <Facts
          items={[
            ['Installed', installed ? 'Yes, running as an app' : 'No, running in the browser'],
            ['Connection', online ? 'Online' : 'Offline'],
            ['Update', waiting ? 'A new version is ready' : 'No update waiting'],
            ['Build', process.env.NEXT_PUBLIC_BUILD_ID ?? 'development'],
          ]}
        />
        <p className="text-sm text-muted-foreground">
          Only the application’s own files and an offline page are stored on this device. Records
          are never stored, and nothing is queued to be sent later.
        </p>
        {!installed && !offer && (
          <p className="text-sm text-muted-foreground">
            {apple
              ? 'To install on iPhone or iPad: open this page in Safari, choose Share, then Add to Home Screen.'
              : 'If your browser supports installing, its menu offers “Install app” or “Add to Home screen”.'}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!installed && offer && (
            <Button
              onClick={() => {
                void offer.prompt();
                usePwa.setState({ offer: null });
              }}
            >
              Install CareNest
            </Button>
          )}
          {waiting && <Button onClick={update}>Update now</Button>}
          <Button variant="secondary" onClick={() => void clear()}>
            Remove stored files
          </Button>
        </div>
      </div>
    </Panel>
  );
}
