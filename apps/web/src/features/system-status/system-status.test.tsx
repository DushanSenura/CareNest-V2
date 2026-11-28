import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemStatus } from './system-status';

const meta = { requestId: 'r', timestamp: '2026-01-01T00:00:00.000Z' };

function renderWith(fetchImpl: () => Promise<Response>) {
  // The shared client captures nothing at import time, so a global stub is enough.
  vi.stubGlobal('fetch', vi.fn(fetchImpl));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

const reply = (body: unknown, status: number) => async () =>
  new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SystemStatus', () => {
  it('shows every service as operational', async () => {
    renderWith(
      reply(
        {
          success: true,
          data: {
            status: 'ready',
            dependencies: { database: 'up', cache: 'up', storage: 'up' },
          },
          meta,
        },
        200,
      ),
    );
    expect(await screen.findByText('All services are operational.')).toBeTruthy();
    expect(screen.getAllByText('Operational')).toHaveLength(3);
  });

  it('identifies the unavailable service from a 503 report', async () => {
    renderWith(
      reply(
        {
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Unavailable',
            details: {
              status: 'unavailable',
              dependencies: { database: 'down', cache: 'up', storage: 'up' },
            },
          },
          meta,
        },
        503,
      ),
    );
    expect(await screen.findByText('Some services are unavailable.')).toBeTruthy();
    expect(screen.getAllByText('Unavailable')).toHaveLength(1);
  });

  it('shows an error state when the server cannot be reached', async () => {
    renderWith(async () => {
      throw new TypeError('offline');
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Operational')).toBeNull();
  });
});
