'use client';

import { Alert, Button } from '@carenest/ui';
import { ApiError } from '@carenest/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { create } from 'zustand';
import { useUser } from '@/features/auth/session';
import { useOnline } from '@/features/auth/use-online';
import { useSave } from '@/features/organizations/shared';
import { errorMessage, send } from '@/lib/api';
import { type Draft, draftsOf, keepDraft, refusal, removeDraft, wipeDrafts } from './drafts';

const useDrafts = create<{ drafts: Draft[] }>(() => ({ drafts: [] }));

async function reload(userId: string) {
  useDrafts.setState({ drafts: await draftsOf(userId) });
}

/**
 * Saves a care record or a checklist tick, keeping it on the device if there is no connection
 * and the organization allows that.
 */
export function useCareSave() {
  const { user } = useUser();
  const save = useSave();
  return useCallback(
    async (path: string, body: unknown, message: string, id: string = crypto.randomUUID()) => {
      const headers = { 'Idempotency-Key': id };
      if (!user.offlineCare) return save('POST', path, body, message, headers);
      if (navigator.onLine) {
        try {
          return await save('POST', path, body, message, headers);
        } catch (error) {
          // Only a missing answer is kept. A refusal is shown, as usual.
          if (!(error instanceof ApiError) || error.status !== 0) throw error;
        }
      }
      const refused = refusal(path, body);
      if (refused) throw new Error(refused);
      await keepDraft({ id, userId: user.id, path, body, createdAt: Date.now() });
      await reload(user.id);
      toast.info('Kept on this device. It will be sent when the connection returns.');
    },
    [save, user],
  );
}

/** Failures that say nothing about the entry itself. */
const isTemporary = (status: number) =>
  status === 0 || status === 401 || status === 429 || status >= 500;

const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 60_000;

/** Sends what is waiting. The server checks permission and every rule again, as for any request. */
function useSync() {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const busy = useRef(false);
  return useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      let sent = 0;
      for (const draft of await draftsOf(user.id)) {
        try {
          await send('POST', draft.path, draft.body, { 'Idempotency-Key': draft.id });
          await removeDraft(draft.id);
          sent += 1;
        } catch (error) {
          // No answer, a busy server or an ended session: leave it and try later.
          if (error instanceof ApiError && isTemporary(error.status)) break;
          await keepDraft({ ...draft, problem: errorMessage(error) });
        }
      }
      await reload(user.id);
      if (sent) {
        toast.success(`${sent} offline ${sent === 1 ? 'entry' : 'entries'} sent.`);
        await queryClient.invalidateQueries({ queryKey: ['care'] });
        await queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
      }
    } finally {
      busy.current = false;
    }
  }, [queryClient, user.id]);
}

/** Shows what is waiting and sends it when the connection returns. */
export function OfflineDrafts() {
  const { user } = useUser();
  const online = useOnline();
  const sync = useSync();
  const drafts = useDrafts((state) => state.drafts);

  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    // Turning the feature off clears what devices still hold.
    if (!user.offlineCare) {
      useDrafts.setState({ drafts: [] });
      void wipeDrafts();
      return;
    }
    void reload(user.id).then(() => (online ? sync() : undefined));
  }, [user.offlineCare, user.id, online, sync]);

  // A connection is often not usable the moment the browser reports it, so keep trying.
  const waiting = drafts.some((draft) => !draft.problem);
  useEffect(() => {
    if (!online || !waiting) return;
    let delay = FIRST_RETRY_MS;
    let timer: number;
    const retry = () => {
      timer = window.setTimeout(() => {
        void sync();
        delay = Math.min(delay * 2, LAST_RETRY_MS);
        retry();
      }, delay);
    };
    retry();
    return () => window.clearTimeout(timer);
  }, [online, waiting, sync]);

  if (!drafts.length) return null;
  return (
    <div className="mb-4 grid gap-2" role="region" aria-label="Offline entries">
      <Alert tone="info">
        {drafts.length === 1 ? '1 entry is' : `${drafts.length} entries are`} waiting on this
        device. Entries are removed after 24 hours, and when you sign out.
      </Alert>
      <ul className="grid gap-1 text-sm">
        {drafts.map((draft) => (
          <li key={draft.id} className="flex flex-wrap items-center gap-2">
            <span>
              {draft.path.startsWith('/care/task-items/') ? 'Checklist tick' : 'Care record'} from{' '}
              {new Date(draft.createdAt).toLocaleTimeString()}
              {draft.problem ? ` · Not accepted: ${draft.problem}` : ' · Waiting'}
            </span>
            {draft.problem && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online}
                  onClick={() => void sync()}
                >
                  Try again
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void removeDraft(draft.id).then(() => reload(user.id))}
                >
                  Discard
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
