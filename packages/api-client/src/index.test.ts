import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './index.js';

const meta = { requestId: 'req-1', timestamp: '2026-01-01T00:00:00.000Z' };

function clientReturning(body: string, status = 200) {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(body, { status }));
  return { fetchMock, client: createApiClient({ baseUrl: '/api/v1', fetch: fetchMock }) };
}

describe('createApiClient', () => {
  it('returns the success envelope and sends cookies', async () => {
    const { client, fetchMock } = clientReturning(
      JSON.stringify({ success: true, data: { ok: 1 }, meta }),
    );
    await expect(client.request('/thing')).resolves.toMatchObject({ data: { ok: 1 } });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/thing',
      expect.objectContaining({ credentials: 'include', cache: 'no-store' }),
    );
  });

  it('throws a structured error for failure envelopes', async () => {
    const { client } = clientReturning(
      JSON.stringify({ success: false, error: { code: 'FORBIDDEN', message: 'No' }, meta }),
      403,
    );
    await expect(client.request('/thing')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
      requestId: 'req-1',
    });
  });

  it('rejects responses that are not an API envelope', async () => {
    const { client } = clientReturning('<html>proxy error</html>', 502);
    await expect(client.request('/thing')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 502,
    });
  });

  it('reports network failure as unconfirmed', async () => {
    const client = createApiClient({
      baseUrl: '',
      fetch: async () => {
        throw new TypeError('offline');
      },
    });
    const error = await client.request('/thing', { method: 'POST', body: {} }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
    expect(error.message).toContain('not been confirmed');
  });
});
