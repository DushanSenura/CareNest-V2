import { isPushService } from '@carenest/validation';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';

const jobSchema = z.object({
  endpoint: z.string().refine(isPushService),
  p256dh: z.string(),
  auth: z.string(),
  path: z.string().startsWith('/').max(200),
});

export interface PushSender {
  send(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
  ): Promise<unknown>;
}

/** The subscription no longer exists; the API removes it when it sees this. */
export const GONE = 'GONE';

export function createPushProcessor(sender: PushSender) {
  return async function processPushJob(job: { data: unknown }): Promise<void> {
    const parsed = jobSchema.safeParse(job.data);
    // Retrying cannot make a malformed job valid.
    if (!parsed.success) throw new UnrecoverableError('INVALID');
    const { endpoint, p256dh, auth, path } = parsed.data;
    // Shown on lock screens, so it says nothing about anybody.
    const payload = JSON.stringify({
      title: 'CareNest',
      body: 'Something is waiting for you. Open CareNest to read it.',
      path,
    });
    try {
      await sender.send({ endpoint, keys: { p256dh, auth } }, payload);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) throw new UnrecoverableError(GONE);
      // The library's errors carry the address, which must not reach the logs.
      throw new Error(`Push service refused the message (${status ?? 'no response'})`);
    }
  };
}
