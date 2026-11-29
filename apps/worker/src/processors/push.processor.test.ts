import { describe, expect, it, vi } from 'vitest';
import { createPushProcessor, GONE } from './push.processor.js';

const job = {
  data: {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: 'p'.repeat(87),
    auth: 'a'.repeat(22),
    path: '/nurse/notifications',
  },
};

describe('push processor', () => {
  it('sends a message that names nobody', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    await createPushProcessor({ send })(job);
    const [subscription, payload] = send.mock.calls[0]!;
    expect(subscription.endpoint).toBe(job.data.endpoint);
    expect(JSON.parse(payload)).toEqual({
      title: 'CareNest',
      body: 'Something is waiting for you. Open CareNest to read it.',
      path: '/nurse/notifications',
    });
  });

  it.each([
    'http://fcm.googleapis.com/x',
    'https://localhost/x',
    'https://169.254.169.254/latest',
    'https://fcm.googleapis.com.example.net/x',
    'https://fcm.googleapis.com:8080/x',
    'https://user:pw@fcm.googleapis.com/x',
  ])('refuses to post to %s', async (endpoint) => {
    const send = vi.fn();
    await expect(
      createPushProcessor({ send })({ data: { ...job.data, endpoint } }),
    ).rejects.toThrow('INVALID');
    expect(send).not.toHaveBeenCalled();
  });

  it('reports a subscription that is gone, and hides the address from other errors', async () => {
    const failing = (statusCode: number) =>
      createPushProcessor({
        send: () => Promise.reject(Object.assign(new Error(job.data.endpoint), { statusCode })),
      })(job);
    await expect(failing(410)).rejects.toThrow(GONE);
    await expect(failing(500)).rejects.toThrow('Push service refused the message (500)');
  });
});
