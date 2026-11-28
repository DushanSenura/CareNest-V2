import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const meta = { requestId: 'r', timestamp: '2026-01-01T00:00:00.000Z' };
const response = (body: object, status = 200) =>
  new Response(JSON.stringify({ ...body, meta }), { status });

function setup(fetchImpl: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(fetchImpl);
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginForm />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const fill = () => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-value' } });
};
const button = () => screen.getByRole<HTMLButtonElement>('button', { name: /sign/i });
const submit = () => fireEvent.submit(button().closest('form')!);

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  replace.mockReset();
});

describe('LoginForm', () => {
  it('validates before sending anything', async () => {
    const fetchMock = setup(async () => response({ success: true, data: {} }));
    submit();
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy();
    expect(screen.getByText('Enter your password')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends one request however often the form is submitted', async () => {
    const fetchMock = setup(() => new Promise<Response>(() => {}));
    fill();
    submit();
    submit();
    await waitFor(() => expect(button().disabled).toBe(true));
    submit();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(button().textContent).toContain('Signing in');
  });

  it('allows another attempt after a failure', async () => {
    const fetchMock = setup(async () =>
      response(
        { success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Sign-in failed.' } },
        401,
      ),
    );
    fill();
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('Sign-in failed.');
    await waitFor(() => expect(button().disabled).toBe(false));
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends nothing while offline and recovers when the network returns', async () => {
    const fetchMock = setup(() => new Promise<Response>(() => {}));
    fill();
    setOnline(false);
    expect(screen.getByRole('status').textContent).toContain('You are offline');
    expect(button().disabled).toBe(true);
    submit();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();

    setOnline(true);
    expect(screen.queryByRole('status')).toBeNull();
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  });

  it('never writes credentials to browser storage', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setup(() => new Promise<Response>(() => {}));
    fill();
    fireEvent.click(screen.getByLabelText('Remember me'));
    submit();
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(write).not.toHaveBeenCalled();
  });
});
