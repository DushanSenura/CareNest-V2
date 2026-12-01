import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RedirectSignedIn } from './redirect-signed-in';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const meta = { requestId: 'r', timestamp: '2026-01-01T00:00:00.000Z' };

function renderWith(body: unknown, status: number) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <RedirectSignedIn />
    </QueryClientProvider>,
  );
  return { client, fetchMock };
}

const signedIn = (mustChangePassword: boolean) => ({
  success: true,
  data: { mustChangePassword, assignment: { role: 'NURSE' } },
  meta,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  replace.mockReset();
});

describe('RedirectSignedIn', () => {
  it('opens the dashboard of the signed-in role', async () => {
    renderWith(signedIn(false), 200);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/nurse'));
  });

  it('asks for a new password first when one is required', async () => {
    renderWith(signedIn(true), 200);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/change-password'));
  });

  it('leaves a signed-out visitor on the sign-in page', async () => {
    const { client, fetchMock } = renderWith(
      { success: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in.' }, meta },
      401,
    );
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(replace).not.toHaveBeenCalled();
  });
});
