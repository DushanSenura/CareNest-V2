import { describe, expect, it } from 'vitest';
import { createSessionClient } from './session-client';

const meta = { requestId: 'r', timestamp: '2026-01-01T00:00:00.000Z' };
const ok = () => new Response(JSON.stringify({ success: true, data: {}, meta }));
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), {
    status,
  });

function setup(responses: (() => Response)[], cookie: string | undefined = 'csrf-value') {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const client = createSessionClient({
    baseUrl: '/api',
    readCookie: () => cookie,
    lock: (work) => work(),
    wait: async () => {},
    fetch: async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers as Record<string, string> });
      const next = responses.shift();
      if (!next) throw new Error('unexpected request');
      return next();
    },
  });
  return { client, calls };
}

describe('session client', () => {
  it('sends the CSRF token', async () => {
    const { client, calls } = setup([ok]);
    await client.request('/x', { method: 'POST' });
    expect(calls[0]?.headers['x-csrf-token']).toBe('csrf-value');
  });

  it('renews an expired session once and repeats the request', async () => {
    const { client, calls } = setup([() => fail(401, 'UNAUTHENTICATED'), ok, ok]);
    await client.request('/x');
    expect(calls.map((c) => c.url)).toEqual(['/api/x', '/api/auth/refresh', '/api/x']);
  });

  it('shares one renewal between concurrent requests', async () => {
    const expired = () => fail(401, 'UNAUTHENTICATED');
    const { client, calls } = setup([expired, expired, ok, ok, ok]);
    await Promise.all([client.request('/a'), client.request('/b')]);
    expect(calls.filter((c) => c.url.endsWith('/refresh'))).toHaveLength(1);
  });

  it('waits out a refresh race with another tab', async () => {
    const { client } = setup([
      () => fail(401, 'UNAUTHENTICATED'),
      () => fail(409, 'REFRESH_IN_PROGRESS'),
      ok,
    ]);
    await expect(client.request('/x')).resolves.toBeTruthy();
  });

  it('reports the original error when renewal fails', async () => {
    const expired = () => fail(401, 'UNAUTHENTICATED');
    const { client, calls } = setup([expired, expired]);
    await expect(client.request('/x')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(calls).toHaveLength(2);
  });

  it('does not renew for other failures or without a session', async () => {
    const wrong = setup([() => fail(401, 'INVALID_CREDENTIALS')]);
    await expect(wrong.client.request('/auth/login')).rejects.toBeTruthy();
    const anonymous = setup([() => fail(401, 'UNAUTHENTICATED')], '');
    await expect(anonymous.client.request('/auth/me')).rejects.toBeTruthy();
    expect(wrong.calls.length + anonymous.calls.length).toBe(2);
  });
});
